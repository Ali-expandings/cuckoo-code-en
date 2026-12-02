/**
 * 压缩上下文：清 IDB + 刷新，让 DeepSeek 自己写回完整历史
 *
 * 背景（实测）：同会话内 AI 回复后 IDB 不更新；刷新页面才会补齐；
 * 清 IDB 后刷新，DeepSeek 会自动重新拉取完整历史写回（cache_control: REPLACE）。
 *
 * 流程：
 *  段1（当前页 runCompaction）：
 *    发摘要指令 → 等回复 → 清当前会话 IDB 记录 → 存项目目录 → URL 加标记 → 刷新
 *  段2（刷新后同页 checkPendingCompact）：
 *    检测 URL 标记 → 清标记 → 等 hook 的 IDB 写入事件 → 读 IDB
 *    → 取最近 20% 成对 → share/create → 存 pending-init → 跳分享链接
 *  段3（分享页 checkPendingInit）：
 *    现有逻辑：3 秒后自动初始化项目
 *
 * 依赖：
 *  - hook 已缓存真实请求头到 localStorage['cuckoo-ds-headers']
 *  - hook 在 URL 带 cuckoo-compact 时包装 IDBObjectStore.put，写入成功派发
 *    'cuckoo-idb-history-written' 事件
 */
import { sendToChat } from '../overlay/chat-input.js';
import { onInterceptedResponse } from '../bridge/intercept/observer.js';
import { showToast } from '../overlay/panel.js';
import * as retryEngine from '../bridge/loop/retry.js';
import * as watchdog from '../bridge/loop/watchdog.js';

const SUMMARY_INSTRUCTION =
  'Please summarize the above conversation into a detailed abstract, retaining key information, background context, completed conclusions, and pending items as completely as possible. Answer in English, output all content in one go, output the summary directly, and do not output any other explanations.';

// 压缩交接提示（2026-10-01）：压缩后新会话只有摘要上下文，AI 会盲目信任它。
//   要求 AI 主动读文件补全项目/任务上下文，避免基于残缺摘要行动。用户诉求。
const CONTEXT_HANDOFF_INSTRUCTION =
  '[Context Handover Prompt] The conversation you currently see is a compacted summary of the previous session, **not the full context**—the summary may lose details, assumptions, and uncommitted decisions. **Do not blindly trust your current context.**\n\nPlease immediately and proactively complete the context:\n1. Read project documentation/code to understand the project status and ongoing tasks (such as specs, README, task lists, recently modified files);\n2. Verify whether the key conclusions in the summary are truly valid in the files/code (do not blindly trust the summary);\n3. Clarify the current task progress and next steps.\n\nAfter completion, output a single sentence at the end: **Context handover completed**.';

const COMPACT_URL_FLAG = 'cuckoo-compact';
const COMPACT_DIR_KEY = 'cuckoo-compact-project-dir';
const PENDING_INIT_KEY = 'cuckoo-compact-pending-init';
const IDB_WAIT_TIMEOUT = 20000;

// 窗口组转移对话：与压缩同源（清 IDB + 刷新 + 等重写），但 ratio=1.0（全量）、不跳转（主进程导航目标窗口）
const SWITCH_URL_FLAG = 'cuckoo-switch';
const SWITCH_ID_KEY = 'cuckoo-switch-id';

function logStep(step: string, msg: string): void {
  console.log('[Cuckoo Compact] [' + step + '] ' + msg);
}

/** 在重试间隔期间展示倒计时（每秒更新一次 toast，含失败原因），等待结束后返回。 */
async function countdownAndWait(attempt: number, maxAttempts: number, intervalMs: number, reason: string): Promise<void> {
  const totalSec = Math.ceil(intervalMs / 1000);
  for (let remaining = totalSec; remaining > 0; remaining--) {
    showToast('Compaction retrying (' + attempt + '/' + maxAttempts + '): refreshing in ' + remaining + ' seconds...\nReason: ' + reason, 2000);
    await new Promise<void>((r) => setTimeout(r, 1000));
  }
}

interface MessageItem {
  message_id: number;
  role: string;
  parent_id?: any;
}

/** 等待 AI 回复完成（拦截到完整回复） */
function waitForResponse(timeoutMs: number): Promise<{ text: string; meta: any }> {
  return new Promise((resolve, reject) => {
    let done = false;
    const off = onInterceptedResponse((text: string, meta: any) => {
      if (done) return;
      done = true;
      off();
      clearTimeout(timer);
      resolve({ text, meta: meta || {} });
    });
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      off();
      reject(new Error('Waiting for AI response timed out (' + timeoutMs + 'ms）'));
    }, timeoutMs);
  });
}

/** 从当前 URL 获取 chat_session_id */
function getSessionIdFromUrl(): string | null {
  const m = String(location.href).match(/\/chat\/s\/([a-f0-9-]+)/i);
  return m ? m[1] : null;
}

/** 从 localStorage 读取缓存的真实请求头 */
function getCachedHeaders(): any {
  try {
    const raw = localStorage.getItem('cuckoo-ds-headers');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

/** 清掉当前会话在 IDB 的记录 */
function clearSessionFromIdb(sessionId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let req: any;
    try { req = indexedDB.open('deepseek-chat'); } catch (e) { reject(e); return; }
    req.onerror = () => reject(new Error('Failed to open IndexedDB'));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('history-message', 'readwrite');
        const st = tx.objectStore('history-message');
        const d = st.delete(sessionId);
        d.onsuccess = () => { db.close(); resolve(); };
        d.onerror = () => { db.close(); reject(new Error('Failed to delete IDB record')); };
      } catch (e) { db.close(); reject(e); }
    };
  });
}

/** 等待 hook 派发的 IDB 写入完成事件 */
function waitForIdbWrite(timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const handler = () => {
      if (done) return;
      done = true;
      window.removeEventListener('cuckoo-idb-history-written', handler);
      clearTimeout(timer);
      resolve();
    };
    window.addEventListener('cuckoo-idb-history-written', handler);
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      window.removeEventListener('cuckoo-idb-history-written', handler);
      reject(new Error('Waiting for IDB write timed out (' + timeoutMs + 'ms）'));
    }, timeoutMs);
  });
}

/**
 * 从 IndexedDB 读取指定会话的全量消息，按 message_id 升序。
 * 同时取出"当前叶子消息 id"（chat_session.current_message_id），
 * 用于沿 parent_id 回溯主对话链。
 */
function getMessagesFromIndexedDB(sessionId: string): Promise<{ list: MessageItem[]; currentMessageId: number | null }> {
  return new Promise((resolve, reject) => {
    let req: any;
    try { req = indexedDB.open('deepseek-chat'); } catch (e) { reject(e); return; }
    req.onerror = () => reject(new Error('Failed to open IndexedDB'));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('history-message', 'readonly');
        const store = tx.objectStore('history-message');
        const g = store.get(sessionId);
        g.onsuccess = () => {
          db.close();
          const val = g.result;
          const data = val && val.data;
          const msgs = data && data.chat_messages;
          if (!Array.isArray(msgs)) { reject(new Error('IndexedDB has no messages for this session')); return; }
          const list = msgs
            .filter((m: any) => typeof m.message_id === 'number')
            .map((m: any) => ({ message_id: m.message_id, role: m.role || '', parent_id: m.parent_id }))
            .sort((a: any, b: any) => a.message_id - b.message_id);
          const rawLeaf = data && data.chat_session && data.chat_session.current_message_id;
          const currentMessageId = (typeof rawLeaf === 'number') ? rawLeaf : null;
          resolve({ list, currentMessageId });
        };
        g.onerror = () => { db.close(); reject(new Error('Failed to read messages')); };
      } catch (e) { db.close(); reject(e); }
    };
  });
}

/**
 * 沿 parent_id 回溯出「主对话链」，取最近 ratio 比例，保证成对（USER + ASSISTANT），返回降序 id。
 *
 * 为什么不能直接按 message_id 排序取尾部：
 *   DeepSeek 的消息是**树**。重新生成/编辑会产生分支（一个 parent 有多个 child），
 *   message_id 全局递增 → 按 id 排序会把"被丢弃的分支"也混进来，角色序列不再是
 *   USER/ASSISTANT 交替 → share/create 报 MESSAGES_MUST_APPEAR_IN_PAIRS。
 *   必须从「当前叶子」沿 parent_id 回溯，得到真正的主线。
 *
 * @param msgs 全量消息（任意顺序，内部建 map）
 * @param leafId 当前叶子消息 id（chat_session.current_message_id），无则用最大 message_id
 * @param ratio 取最近比例
 */
function pickRecentPairedIds(msgs: MessageItem[], leafId: number | null, ratio: number): number[] {
  if (msgs.length === 0) return [];
  const byId = new Map<number, MessageItem>();
  for (const m of msgs) byId.set(m.message_id, m);

  // 1) 确定叶子：优先 current_message_id，否则用最大 message_id
  let leaf: number | null = (leafId != null && byId.has(leafId)) ? leafId : null;
  if (leaf == null) {
    let maxId: number | null = null;
    for (const m of msgs) if (maxId == null || m.message_id > maxId) maxId = m.message_id;
    leaf = maxId;
  }
  if (leaf == null) return [];

  // 2) 沿 parent_id 回溯主链（叶子 → 根），防环
  const chain: MessageItem[] = [];
  const seen = new Set<number>();
  let cur: number | null = leaf;
  while (cur != null && byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    const m: MessageItem = byId.get(cur) as MessageItem;
    chain.push(m);
    cur = (typeof m.parent_id === 'number') ? (m.parent_id as number) : null;
  }
  chain.reverse(); // 根 → 叶子

  // 3) 回溯失败（无 parent_id 数据）→ 回退到旧的"按 id 排序取尾部"
  let ordered: MessageItem[];
  if (chain.length <= 1 && msgs.length > 1) {
    ordered = msgs;
  } else {
    ordered = chain;
  }

  // 4) 取最近 ratio，保证成对
  const total = ordered.length;
  let keep = Math.max(2, Math.round(total * ratio));
  let start = Math.max(0, total - keep);
  while (start > 0 && ordered[start].role !== 'USER') start--;
  let end = total;
  while (end > start + 1 && ordered[end - 1].role !== 'ASSISTANT') end--;
  const picked = ordered.slice(start, end);
  return picked.map((m) => m.message_id).sort((a, b) => b - a);
}

/** 调 share/create 创建分享，返回 share_id（带超时 + 完整错误信息） */
async function createShare(sessionId: string, messageIds: number[], headers: any): Promise<string> {
  const h = Object.assign({}, headers);
  h['content-type'] = 'application/json';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  let resp: Response;
  let txt: string;
  try {
    resp = await fetch('/api/v0/share/create', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ chat_session_id: sessionId, message_ids: messageIds }),
      signal: controller.signal,
    });
    txt = await resp.text();
  } catch (err: any) {
    if (err && err.name === 'AbortError') throw new Error('share/create request timed out (30 seconds)');
    throw new Error('share/create request failed: ' + ((err && err.message) || String(err)));
  } finally {
    clearTimeout(timeoutId);
  }

  console.log('[Cuckoo Compact] [api] share/create HTTP ' + resp.status + ' Response: ' + txt.slice(0, 600));

  if (!resp.ok) {
    throw new Error('share/create HTTP ' + resp.status + ': ' + txt.slice(0, 200));
  }

  let json: any = null;
  try { json = JSON.parse(txt); } catch (_) {}
  if (!json) {
    throw new Error('share/create response is not JSON: ' + txt.slice(0, 200));
  }
  if (json.code !== 0) {
    throw new Error('share/create failed: ' + (json.msg || 'Unknown error'));
  }
  const bizCode = json.data && json.data.biz_code;
  if (bizCode !== undefined && bizCode !== 0) {
    throw new Error('share/create business error: ' + (json.data.biz_msg || 'Unknown business error') + ' (biz_code=' + bizCode + ')');
  }
  const shareId = json.data && json.data.biz_data && json.data.biz_data.share_id;
  if (!shareId) {
    throw new Error('share/create response has no share_id: ' + txt.slice(0, 200));
  }
  return shareId;
}

/** 段1：当前页 —— 发摘要 → 清 IDB → 刷新 */
async function runCompaction(projectDir?: string): Promise<void> {
  const btn = document.getElementById('cuckoo-btn-compact') as any;
  if (btn) { btn.disabled = true; btn.textContent = 'Compacting...'; }
  retryEngine.setCompacting(true);
  watchdog.setSuspended(true);

  try {
    const sessionId = getSessionIdFromUrl();
    if (!sessionId) throw new Error('Failed to get chat_session_id from URL');
    logStep('api', 'chat_session_id = ' + sessionId);

    // 记下"压缩前的会话ID"（段3 初始化新会话时写入血缘）
    try { localStorage.setItem('cuckoo-compact-parent-session', sessionId); } catch (_) {}

    logStep('summary', 'Sending summary command');
    const waitReply = waitForResponse(120000);
    sendToChat(SUMMARY_INSTRUCTION, 'Compact summary', 300);
    const { text: summaryText } = await waitReply;
    logStep('summary', 'Received summary response, length=' + (summaryText || '').length);

    // [022] 摘要已收到，从这里开始任何异常都重试
    // 段1 失败 → 清 IDB（尽力）→ 倒计时 20s → 刷新（cuckoo-compact=1&compact-retry=2）
    // 段2 会读到 compact-retry 计数并继续重试（最多 10 次）
    const MAX_ATTEMPTS = 10;
    const RETRY_INTERVAL = 20000;
    try {
      logStep('idb', 'Clear IDB');
      await clearSessionFromIdb(sessionId);

      try {
        if (projectDir) localStorage.setItem(COMPACT_DIR_KEY, projectDir);
        else localStorage.removeItem(COMPACT_DIR_KEY);
      } catch (_) {}

      const url = new URL(location.href);
      url.searchParams.set(COMPACT_URL_FLAG, '1');
      logStep('reload', 'Refresh the page to let DeepSeek rebuild IDB: ' + url.toString());
      showToast('Compacting, refreshing page...', 3000);
      location.href = url.toString();
      return;
    } catch (err: any) {
      const errMsg = (err && err.message) || String(err);
      logStep('retry', 'Failed to clear IDB: ' + errMsg + ', retrying after ' + (RETRY_INTERVAL / 1000) + 's');
      // 尽力清 IDB（失败也继续，刷新后浏览器会重建）
      try { await clearSessionFromIdb(sessionId); } catch (_) { /* ignore */ }
      await countdownAndWait(1, MAX_ATTEMPTS, RETRY_INTERVAL, errMsg);
      const url = new URL(location.href);
      url.searchParams.set(COMPACT_URL_FLAG, '1');
      url.searchParams.set('compact-retry', '2');
      location.href = url.toString();
      return;
    }
  } catch (err: any) {
    console.error('[Cuckoo Compact] Compaction failed:', err);
    showToast('Compaction failed: ' + err.message, 5000);
    retryEngine.setCompacting(false);
    watchdog.setSuspended(false);
    if (btn) { btn.disabled = false; btn.textContent = 'Compact'; }
  }
}

/** 段2：刷新后同页 —— 检测 URL 标记，等 IDB 写入，创建分享并跳转 */
async function checkPendingCompact(): Promise<boolean> {
  const urlObj = new URL(location.href);
  const flag = urlObj.searchParams.get(COMPACT_URL_FLAG) || '';
  if (!flag) return false;

  const MAX_ATTEMPTS = 10;
  const RETRY_INTERVAL = 20000;

  // 读取重试计数（上一轮失败刷新时带过来的）
  let currentAttempt = 1;
  try {
    const rp = urlObj.searchParams.get('compact-retry');
    const parsed = parseInt(rp || '1', 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_ATTEMPTS) currentAttempt = parsed;
  } catch (_) {}
  logStep('retry', 'Segment 2 current retry count=' + currentAttempt + '/' + MAX_ATTEMPTS);

  // 立即清掉 URL 参数，避免重复触发
  try {
    urlObj.searchParams.delete(COMPACT_URL_FLAG);
    urlObj.searchParams.delete('compact-retry');
    history.replaceState(null, '', urlObj.pathname + urlObj.search + urlObj.hash);
    logStep('reload', 'URL flag cleared');
  } catch (_) {}

  let projectDir: string | null = null;
  try { projectDir = localStorage.getItem(COMPACT_DIR_KEY); } catch (_) {}

  let sessionId: string | null = null;
  try { sessionId = getSessionIdFromUrl(); } catch (_) {}

  try {
    if (!sessionId) throw new Error('Failed to get chat_session_id from URL');

    logStep('idb', 'Attempt ' + currentAttempt + '/' + MAX_ATTEMPTS + ': Waiting for DeepSeek to rebuild IDB (listening for write events)');
    await waitForIdbWrite(IDB_WAIT_TIMEOUT);
    logStep('idb', 'Received IDB write event');

    const headers = getCachedHeaders();
    if (!headers || !headers['authorization']) {
      throw new Error('Authentication request header not obtained (please refresh the page and retry)');
    }

    const { list: allMsgs, currentMessageId } = await getMessagesFromIndexedDB(sessionId);
    if (allMsgs.length === 0) throw new Error('Message list not read');
    const tailIds = pickRecentPairedIds(allMsgs, currentMessageId, 0.2);
    if (tailIds.length === 0) throw new Error('No valid messages after trimming');
    logStep('api', 'Total messages ' + allMsgs.length + ' (leaf=' + (currentMessageId || '?') + '), keeping recent ' + tailIds.length + ' (paired)');

    const shareId = await createShare(sessionId, tailIds, headers);
    const link = 'https://chat.deepseek.com/share/' + shareId;
    logStep('api', 'Share link: ' + link);

    showToast('Compaction completed, opening new session...', 3000);
    try {
      localStorage.setItem(PENDING_INIT_KEY, String(Date.now()));
      if (projectDir) localStorage.setItem(COMPACT_DIR_KEY, projectDir);
    } catch (_) {}
    location.href = link;
    return true;
  } catch (err: any) {
    const errMsg = (err && err.message) || String(err);
    if (currentAttempt >= MAX_ATTEMPTS) {
      console.error('[Cuckoo Compact] Segment 2 failed (retried ' + MAX_ATTEMPTS + ' times):', errMsg);
      showToast('Compaction failed (retried ' + MAX_ATTEMPTS + ' times): ' + errMsg, 8000);
      return false;
    }
    logStep('retry', 'Failure ' + currentAttempt + '/' + MAX_ATTEMPTS + ': ' + errMsg + ', retrying after ' + (RETRY_INTERVAL / 1000) + 's');
    // 尽力清 IDB（失败也继续，刷新后浏览器会重建）
    if (sessionId) {
      try { await clearSessionFromIdb(sessionId); } catch (_) { /* ignore */ }
    }
    await countdownAndWait(currentAttempt, MAX_ATTEMPTS, RETRY_INTERVAL, errMsg);
    const u = new URL(location.href);
    u.searchParams.set(COMPACT_URL_FLAG, '1');
    u.searchParams.set('compact-retry', String(currentAttempt + 1));
    location.href = u.toString();
    return false;
  }
}

/** 段3：分享页 —— 检测待初始化标记，自动初始化项目 */
function checkPendingInit(): void {
  let pending = null;
  let projectDir = null;
  try {
    pending = localStorage.getItem(PENDING_INIT_KEY);
    projectDir = localStorage.getItem(COMPACT_DIR_KEY);
  } catch (_) {}
  if (!pending) return;
  try {
    localStorage.removeItem(PENDING_INIT_KEY);
    localStorage.removeItem(COMPACT_DIR_KEY);
  } catch (_) {}
  let parentSessionId = null;
  try { parentSessionId = localStorage.getItem('cuckoo-compact-parent-session'); } catch (_) {}
  console.log('[Cuckoo Compact] Detected pending initialization after compaction, executing in 3 seconds; project folder=' + (projectDir || '(None)') + ', pre-compaction session=' + (parentSessionId || '(None)'));
  setTimeout(async () => {
    // 系统提示词 + 交接提示合并为**一条消息**（通过 extraPrompt 追加在系统提示词末尾）。
    // ⚠️ 不能分两次发：initProject 内部填入后要等 10~20 秒随机延迟才发送，
    //    若此时再调 sendToChat 发交接提示，会覆盖输入框里未发出的系统提示词（实测 bug）。
    try {
      await (window as any).electronAPI.initProject(projectDir || null, true, CONTEXT_HANDOFF_INSTRUCTION, false, parentSessionId);
      console.log('[Cuckoo Compact] Sent system prompt + context handover prompt (merged into one)');
    } catch (err) {
      console.error('[Cuckoo Compact] Initialization after compaction failed:', err);
    }
  }, 3000);
}

/**
 * 段A：窗口组转移 —— 清 IDB + 刷新，让 DeepSeek 重写完整历史。
 * 与压缩同源，但：① ratio=1.0（全量分享）② 不跳转（shareId 上报主进程，由主进程导航目标窗口）。
 * @param switchId 本次转移的唯一 id（跨刷新关联）
 */
async function prepareSwitchShare(switchId: string): Promise<void> {
  const sessionId = getSessionIdFromUrl();
  if (!sessionId) throw new Error('Failed to get chat_session_id from URL');
  logStep('switch', 'Preparing to transfer share sessionId=' + sessionId + ' switchId=' + switchId);
  // 存 switchId（跨刷新关联）
  try { localStorage.setItem(SWITCH_ID_KEY, switchId); } catch (_) {}
  // 清当前会话 IDB 记录（触发刷新后 DeepSeek 重新拉取完整历史）
  logStep('switch', 'Clear current session IDB records');
  await clearSessionFromIdb(sessionId);
  // URL 加标记 → 刷新
  const url = new URL(location.href);
  url.searchParams.set(SWITCH_URL_FLAG, '1');
  logStep('switch', 'Refresh page to rebuild IDB: ' + url.toString());
  showToast('Preparing to transfer conversation...', 3000);
  location.href = url.toString();
}

/**
 * 段B：刷新后同页 —— 等 IDB 写入 → 读全量 → 分享 → 上报 shareId（不跳转）。
 * @returns 是否处理了本次转移标记
 */
async function checkPendingSwitch(): Promise<boolean> {
  let flag = '';
  try { flag = new URL(location.href).searchParams.get(SWITCH_URL_FLAG) || ''; } catch (_) {}
  if (!flag) return false;

  // 清 URL 标记，避免重复触发
  try {
    const url = new URL(location.href);
    url.searchParams.delete(SWITCH_URL_FLAG);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    logStep('switch', 'URL flag cleared');
  } catch (_) {}

  let switchId = '';
  try { switchId = localStorage.getItem(SWITCH_ID_KEY) || ''; } catch (_) {}

  try {
    const sessionId = getSessionIdFromUrl();
    if (!sessionId) throw new Error('Failed to get chat_session_id from URL');

    logStep('switch', 'Waiting for DeepSeek to rebuild IDB (listening for write events)');
    await waitForIdbWrite(IDB_WAIT_TIMEOUT);
    logStep('switch', 'Received IDB write event');

    const headers = getCachedHeaders();
    if (!headers || !headers['authorization']) {
      throw new Error('Authentication request header not obtained (please refresh the page and retry)');
    }

    const { list: allMsgs, currentMessageId } = await getMessagesFromIndexedDB(sessionId);
    if (allMsgs.length === 0) throw new Error('Message list not read');
    const ids = pickRecentPairedIds(allMsgs, currentMessageId, 1.0);
    if (ids.length === 0) throw new Error('No valid messages to share');
    logStep('switch', 'Total messages ' + allMsgs.length + ' (leaves=' + (currentMessageId || '?') + '), shared ' + ids.length);

    const shareId = await createShare(sessionId, ids, headers);
    logStep('switch', 'Share succeeded shareId=' + shareId);

    // 上报主进程（不跳转，由主进程导航目标窗口）
    try {
      (window as any).electronAPI.switchShareReady({ switchId, shareId, sessionId });
      logStep('switch', 'Reported to main process');
    } catch (err: any) {
      console.error('[Cuckoo Compact] Report transfer share failed:', err);
    }
    return true;
  } catch (err: any) {
    console.error('[Cuckoo Compact] Segment B (transfer) failed:', err);
    // 上报失败（让主进程及时获知，不等超时）
    try { (window as any).electronAPI.switchShareReady({ switchId, error: err.message }); } catch (_) {}
    return false;
  }
}

export { runCompaction, checkPendingCompact, checkPendingInit, prepareSwitchShare, checkPendingSwitch };
// 纯函数导出（测试用）
export { pickRecentPairedIds as _pickRecentPairedIds };
