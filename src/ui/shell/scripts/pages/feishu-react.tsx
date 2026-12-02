/**
 * 飞书同步页（React 版）
 *
 * 迁移自 pages/feishu.ts：
 * - 配置（App ID/Secret/启用）
 * - 本窗口绑定的飞书群
 * - 推送内容选项
 */
import { createElement, useState, useEffect, useCallback } from 'react';
import { api, ckAlert } from '../shared.js';

interface FeishuCfg { appId?: string; appSecret?: string; hasSecret?: boolean; enabled?: boolean; pushUserMessage?: boolean; pushAiReply?: boolean; pushToolStatus?: boolean; pushToolName?: boolean; }
interface Chat { chatId: string; name: string; }
interface Binding { chatId?: string; chatName?: string; }

/** 开关行（多个开关并列时用紧凑样式） */
function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return createElement('div', { className: 'ck-set-field ck-set-toggle' },
    createElement('span', { className: 'ck-set-key' }, label),
    createElement('label', { className: 'ck-switch' },
      createElement('input', { type: 'checkbox', checked, onChange: (e: any) => onChange(e.target.checked) }),
      createElement('span', { className: 'ck-switch-track' }),
    ),
  );
}

/** 飞书同步页 */
export function FeishuPage() {
  const [cfg, setCfg] = useState<FeishuCfg>({});
  const [status, setStatus] = useState<{ status: string; detail: string }>({ status: '', detail: '' });
  const [chats, setChats] = useState<Chat[]>([]);
  const [binding, setBinding] = useState<Binding>({});

  const loadBinding = useCallback(async () => {
    if (!api.getFeishuBinding) return;
    try {
      const b = await api.getFeishuBinding();
      if (api.listFeishuChats) {
        const lr = await api.listFeishuChats();
        setChats((lr && lr.success && lr.chats) || []);
      }
      setBinding(b || {});
    } catch (_) { /* ignore */ }
  }, []);

  const load = useCallback(async () => {
    if (!api.getFeishuConfig) return;
    try {
      const r = await api.getFeishuConfig();
      if (r && r.success) {
        setCfg(r.config || {});
        setStatus({ status: r.status || '', detail: r.statusDetail || '' });
      }
      await loadBinding();
    } catch (_) { /* ignore */ }
  }, [loadBinding]);

  useEffect(() => { load(); }, [load]);

  const save = useCallback(async () => {
    if (!api.saveFeishuConfig) return;
    try {
      const r = await api.saveFeishuConfig(cfg as any);
      if (r && r.success) { await load(); } else { await ckAlert((r && r.error) || 'Save failed'); }
    } catch (e: any) { await ckAlert('Save failed: ' + (e.message || e)); }
  }, [cfg, load]);

  const savePush = useCallback(async () => {
    if (!api.saveFeishuConfig) return;
    try {
      const r = await api.saveFeishuConfig({ pushUserMessage: !!cfg.pushUserMessage, pushAiReply: !!cfg.pushAiReply, pushToolStatus: !!cfg.pushToolStatus, pushToolName: !!cfg.pushToolName } as any);
      if (!(r && r.success)) await ckAlert((r && r.error) || 'Save failed');
    } catch (e: any) { await ckAlert('Save failed: ' + (e.message || e)); }
  }, [cfg]);

  const onBind = useCallback(async (chatId: string) => {
    if (!api.bindFeishuChat) return;
    const chat = chats.find((c) => c.chatId === chatId);
    try { await api.bindFeishuChat(chatId, chat ? chat.name : ''); await loadBinding(); } catch (_) { /* ignore */ }
  }, [chats, loadBinding]);

  const onUnbind = useCallback(async () => {
    if (!api.bindFeishuChat) return;
    try { await api.bindFeishuChat('', ''); await loadBinding(); } catch (_) { /* ignore */ }
  }, [loadBinding]);

  const onDisconnect = useCallback(async () => {
    const anyApi = api as any;
    if (!anyApi.disconnectFeishu) return;
    try { await anyApi.disconnectFeishu(); } catch (_) { /* ignore */ }
    await load();
  }, [load]);

  const statusLabel = status.status === 'connected' ? 'Connected' : status.status === 'connecting' ? 'Connecting...' : status.status === 'error' ? ('Error:' + (status.detail || '')) : 'Not connected';

  return createElement('div', { className: 'ck-tab ck-tab-active' },
    createElement('div', { className: 'ck-card' },
      createElement('div', { className: 'ck-set-group-title' }, 'Feishu sync'),
      createElement('p', { className: 'ck-about-tip' }, 'Not configured yet?',
        createElement('a', { href: '#', style: { color: 'var(--ck-primary)', cursor: 'pointer', textDecoration: 'underline' }, onClick: (e: any) => { e.preventDefault(); if (api.openFeishuSetup) api.openFeishuSetup(); } }, 'View step-by-step configuration guide →')),
      createElement('div', { className: 'ck-set-field' },
        createElement('span', { className: 'ck-set-key' }, 'App ID'),
        createElement('input', { type: 'text', className: 'ck-set-input', placeholder: 'cli_xxxxxx', value: cfg.appId || '', onChange: (e: any) => setCfg({ ...cfg, appId: e.target.value }) }),
      ),
      createElement('div', { className: 'ck-set-field' },
        createElement('span', { className: 'ck-set-key' }, 'App Secret'),
        createElement('input', { type: 'password', className: 'ck-set-input', placeholder: cfg.hasSecret ? '(Saved, leave blank to keep unchanged)' : 'Enter the app\'s App Secret', value: cfg.appSecret || '', onChange: (e: any) => setCfg({ ...cfg, appSecret: e.target.value }) }),
      ),
      createElement(ToggleRow, { label: 'Enable Feishu Sync', checked: !!cfg.enabled, onChange: (v) => setCfg({ ...cfg, enabled: v }) }),
      createElement('div', { className: 'ck-actions' },
        createElement('button', { className: 'ck-btn ck-btn-primary', onClick: save }, 'Save and Connect'),
        createElement('button', { className: 'ck-btn ck-btn-secondary', onClick: onDisconnect }, 'Disconnect'),
      ),
      createElement('div', { className: 'fs-status' },
        createElement('span', { className: 'fs-dot' + (status.status === 'connected' ? ' connected' : status.status === 'error' ? ' error' : status.status === 'connecting' ? ' connecting' : '') }),
        createElement('span', { className: 'ck-set-key' }, statusLabel),
      ),
    ),
    createElement('div', { className: 'ck-card' },
      createElement('div', { className: 'ck-set-group-title' }, 'Feishu group bound to this window'),
      createElement('p', { className: 'ck-about-tip' }, 'Add the bot to a Feishu group, and select it here.', createElement('strong', null, 'Bind each window to its own group'), ', so conversations do not interfere with each other.'),
      createElement('div', { className: 'ck-set-field' },
        createElement('span', { className: 'ck-set-key' }, 'Feishu group'),
        createElement('select', { className: 'ck-set-input', value: binding.chatId || '', onChange: (e: any) => onBind(e.target.value) },
          createElement('option', { value: '' }, '(Unbound —— Feishu function disabled for this window)'),
          ...chats.map((c) => createElement('option', { key: c.chatId, value: c.chatId }, c.name)),
        ),
      ),
      createElement('div', { className: 'ck-actions' },
        createElement('button', { className: 'ck-btn ck-btn-secondary', onClick: loadBinding }, 'Refresh group list'),
        createElement('button', { className: 'ck-btn ck-btn-secondary', onClick: onUnbind }, 'Unbind'),
      ),
      createElement('div', { className: 'fs-status' },
        createElement('span', { className: 'ck-set-key' }, (binding && binding.chatId) ? ('Bound:' + (binding.chatName || binding.chatId)) : 'Unbound'),
      ),
    ),
    createElement('div', { className: 'ck-card' },
      createElement('div', { className: 'ck-set-group-title' }, 'Push content (Cuckoo → Feishu)'),
      createElement(ToggleRow, { label: 'User message', checked: cfg.pushUserMessage !== false, onChange: (v) => setCfg({ ...cfg, pushUserMessage: v }) }),
      createElement(ToggleRow, { label: 'AI reply', checked: cfg.pushAiReply !== false, onChange: (v) => setCfg({ ...cfg, pushAiReply: v }) }),
      createElement(ToggleRow, { label: 'Tool call status', checked: cfg.pushToolStatus !== false, onChange: (v) => setCfg({ ...cfg, pushToolStatus: v }) }),
      createElement(ToggleRow, { label: 'Include tool name in tool status (off by default, for privacy)', checked: cfg.pushToolName === true, onChange: (v) => setCfg({ ...cfg, pushToolName: v }) }),
      createElement('div', { className: 'ck-actions' }, createElement('button', { className: 'ck-btn ck-btn-primary', onClick: savePush }, 'Save push settings')),
    ),
    createElement('div', { className: 'ck-card' },
      createElement('div', { className: 'ck-set-group-title' }, 'Receive (Feishu -> Cuckoo)'),
      createElement('p', { className: 'ck-about-tip' }, 'Send messages in the', createElement('strong', null, 'bound group'), '(can @ or send directly), and they will be delivered to', createElement('strong', null, 'this window'), 'to the AI.', createElement('br'), 'One group corresponds to only one window; windows without a bound group will neither push nor receive.'),
    ),
  );
}
