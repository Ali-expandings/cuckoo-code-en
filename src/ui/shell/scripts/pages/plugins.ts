/**
 * 插件页：市场（GitHub topic:cuckoo-plugin 唯一搜索源）+ 已安装（开关/卸载）。
 * 安全边界见 src/plugins/installer.ts：repo/branch 严格校验、解压防路径穿越、
 * 落盘前校验清单、可执行内容需显式启用授权。
 */
// ===== 插件 =====
import { api, ckAlert, ckConfirm, ckPrompt, escapeHtml, escapeAttr } from '../shared.js';

// 市场唯一搜索源是 GitHub topic:cuckoo-plugin。
// 搜索为空就如实显示空状态 —— 不做关键词兜底、不做官方精选清单。
let pluginMarketItems: any[] = [];
let pluginMarketNotice = '';
// repo → 已安装摘要（来自市场接口）；repo → 远端 plugin.json（来自 remote 接口）
let pluginInstalled: Record<string, any> = {};
let pluginRemote: Record<string, any> = {};

const ICON_INSTALL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>';
const ICON_UPDATE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';

export async function loadPlugins(): Promise<void> {
  await loadInstalledPlugins();
  await loadPluginMarket(false);
  await loadCuckooPlugins();
}

function pluginContribSummary(c: any): string {
  if (!c) return '';
  const parts: string[] = [];
  if (c.skills && c.skills.length) parts.push('Skills ' + c.skills.length);
  if (c.agents && c.agents.length) parts.push('Proxy ' + c.agents.length);
  if (c.rules && c.rules.length) parts.push('Rules ' + c.rules.length);
  if (c.mcp) parts.push('MCP');
  if (c.providers && c.providers.length) parts.push('Executable ' + c.providers.length);
  if (c.scripts && c.scripts.length) parts.push('Web script ' + c.scripts.length);
  return parts.join(' · ');
}

/** 是否含可执行内容（providers / MCP / 网页脚本）—— 决定启用时是否需要警告 */
function pluginHasExec(c: any): boolean {
  if (!c) return false;
  return !!((c.providers && c.providers.length > 0) || c.mcp || (c.scripts && c.scripts.length > 0));
}

/** 版本比较：a 比 b 新则返回 true。非数字段一律当 0，非法输入返回 false。 */
function isNewerVersion(a: any, b: any): boolean {
  if (!a || !b) return false;
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

/**
 * 市场条目相对已安装版本的状态：'none'（未装）/ 'installed' / 'update'。
 * 优先用远端 plugin.json 的精确版本；拿不到时回退到"仓库在安装之后推送过"的启发式。
 */
function pluginUpdateState(it: any): string {
  const inst = pluginInstalled[it.id];
  if (!inst) return 'none';
  const remote = pluginRemote[it.id];
  if (remote && remote.ok && remote.version) {
    return isNewerVersion(remote.version, inst.version) ? 'update' : 'installed';
  }
  if (it.pushedAt && inst.installedAt) {
    const pushed = Date.parse(it.pushedAt);
    const installed = Date.parse(inst.installedAt);
    if (Number.isFinite(pushed) && Number.isFinite(installed) && pushed > installed) return 'update';
  }
  return 'installed';
}

/** 元信息行（语言 · star · 许可证 · 日期） */
function pluginMetaHtml(pairs: any[]): string {
  const cells: string[] = [];
  pairs.forEach((p) => {
    if (p) cells.push('<span>' + p + '</span>');
  });
  if (!cells.length) return '';
  return '<div class="ck-plugin-meta">' + cells.join('<span class="sep">·</span>') + '</div>';
}

async function loadInstalledPlugins(): Promise<void> {
  const listEl = document.getElementById('plugin-installed-list');
  if (!listEl || !api.listInstalledPlugins) return;
  try {
    const r = await api.listInstalledPlugins();
    const plugins: any[] = (r && r.success) ? r.plugins : [];
    if (!plugins.length) {
      listEl.innerHTML = '<div class="ck-list-empty">No plugins installed yet<br>Install from the marketplace below</div>';
      return;
    }
    listEl.innerHTML = plugins.map((p) => {
      const hasExec = pluginHasExec(p.contributes);
      // 开关：插件的总开关。开启后技能/代理/规则/MCP/可执行内容全部生效。
      const swTitle = hasExec
        ? 'When enabled: skills/agents/rules + MCP + executable content all take effect'
        : 'When enabled: skills/agents/rules all take effect';
      const sw = '<label class="ck-switch" title="' + escapeAttr(swTitle) + '">' +
        '<input type="checkbox" data-toggle="' + escapeAttr(p.id) + '"' + (p.enabled ? ' checked' : '') + ' />' +
        '<span class="ck-switch-track"></span></label>';

      const meta: string[] = [];
      if (p.version) meta.push('v' + escapeHtml(p.version));
      if (p.repo) meta.push(escapeHtml(p.repo));
      const contrib = pluginContribSummary(p.contributes);
      if (contrib) meta.push(escapeHtml(contrib));

      return '<div class="ck-plugin-item" data-plugin="' + escapeAttr(p.id) + '">' +
        '<div class="ck-plugin-head">' +
          '<span class="ck-plugin-name">' + escapeHtml(p.name || p.id) + '</span>' +
          (hasExec ? '<span class="ck-plugin-badge update" title="Contains executable content">Contains executable</span>' : '') +
          '<div class="ck-plugin-switch-row">' +
            '<span class="ck-plugin-switch-label">' + (p.enabled ? 'Enabled' : 'Disabled') + '</span>' +
            sw +
          '</div>' +
          '<div class="ck-plugin-actions">' +
            (p.hasConfig ? '<button class="ck-snip-icon-btn" data-config="' + escapeAttr(p.id) + '" title="Configure">⚙</button>' : '<span class="ck-snip-icon-btn ck-snip-icon-placeholder" aria-hidden="true"></span>') +
            '<button class="ck-snip-icon-btn danger" data-uninstall="' + escapeAttr(p.id) + '" title="Uninstall">' +
              ICON_TRASH +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="ck-plugin-desc">' + escapeHtml(p.description || '(No description)') + '</div>' +
        pluginMetaHtml(meta) +
      '</div>';
    }).join('');

    // 配置按钮：弹简单配置表单（按 schema 渲染）
    listEl.querySelectorAll('[data-config]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = (btn as any).dataset.config;
        await openPluginConfig(id);
      });
    });

    listEl.querySelectorAll('[data-uninstall]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = (btn as any).dataset.uninstall;
        if (!(await ckConfirm('Are you sure you want to uninstall the plugin "' + id + '"?\n\nThe plugin folder and its enabled state will be deleted.', 'Uninstall plugin'))) return;
        if (!api.pluginUninstall) return;
        const r = await api.pluginUninstall(id);
        if (!r || !r.success) { await ckAlert((r && r.error) || 'Uninstall failed'); return; }
        await loadPlugins();
      });
    });

    // 开关：启用含可执行内容的插件时先警告（那会在本机运行第三方代码）
    listEl.querySelectorAll('[data-toggle]').forEach((input) => {
      input.addEventListener('change', async () => {
        const id = (input as any).dataset.toggle;
        const p = plugins.filter((x) => x.id === id)[0];
        const turnOn = (input as any).checked;

        if (turnOn && p && pluginHasExec(p.contributes)) {
          const lines = (p.contributes.providers || []).map((f: string) => {
            return '· providers/' + f + '(Will be executed via require)';
          });
          if (p.contributes.mcp) lines.push('· MCP server in mcp.json (will start subprocess)');
          const ok = await ckConfirm(
            'Enable "' + (p.name || id) + '"?\n\nThis plugin contains executable content and will run third-party code on your machine when enabled:\n\n' + lines.join('\n'),
            'Enable plugin'
          );
          if (!ok) { (input as any).checked = false; return; }
        }

        if (!api.pluginSetEnabled) return;
        const r = await api.pluginSetEnabled(id, turnOn);
        if (!r || !r.success) {
          (input as any).checked = !turnOn; // 失败回滚，避免 UI 与真实状态不一致
          await ckAlert((r && r.error) || 'Operation failed');
          return;
        }
        await loadInstalledPlugins();
      });
    });
  } catch (_) {
    listEl.innerHTML = '<div class="ck-list-empty">failed to load</div>';
  }
}

/** 渲染市场列表（数据来自 pluginMarketItems / pluginInstalled / pluginRemote） */
function renderPluginMarket(): void {
  const listEl = document.getElementById('plugin-market-list');
  if (!listEl) return;
  const notice = pluginMarketNotice
    ? '<div class="ck-list-empty">' + escapeHtml(pluginMarketNotice) + '</div>'
    : '';
  if (!pluginMarketItems.length) {
    // 空就是空：如实告知，并给出可执行的下一步
    listEl.innerHTML = notice +
      '<div class="ck-list-empty">No plugins<br><br>Tag your repository with the <b>cuckoo-plugin</b> topic,<br>and it will appear here</div>';
    return;
  }
  listEl.innerHTML = notice + pluginMarketItems.map(marketCardHtml).join('');
  listEl.querySelectorAll('[data-install]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = (btn as any).dataset.install;
      const it = pluginMarketItems.filter((x) => x.id === id)[0];
      if (it) await installPluginFromMarket(it, (btn as any).dataset.upgrade === '1');
    });
  });
}

function marketCardHtml(it: any): string {
  const state = pluginUpdateState(it);
  const remote = pluginRemote[it.id];

  let badges = '';
  if (it.archived) badges += '<span class="ck-plugin-badge archived" title="Repository archived, may no longer be maintained">Archived</span>';
  if (state === 'installed') badges += '<span class="ck-plugin-badge on">Installed</span>';
  if (state === 'update') badges += '<span class="ck-plugin-badge update">Updatable</span>';

  // 已安装且无更新 → 不给操作按钮（避免重复安装把用户已改过的内容覆盖掉）
  let action = '';
  if (state === 'none') {
    action = '<button class="ck-snip-icon-btn" data-install="' + escapeAttr(it.id) + '" title="Install">' +
      ICON_INSTALL + '</button>';
  } else if (state === 'update') {
    action = '<button class="ck-snip-icon-btn" data-install="' + escapeAttr(it.id) + '" data-upgrade="1" title="Update to latest">' +
      ICON_UPDATE + '</button>';
  }

  // 版本要求：搜索接口不返回这些，靠远端 plugin.json 补（没拿到就不显示）
  let req = '';
  if (remote && remote.ok) {
    const bits: string[] = [];
    if (remote.version) bits.push('Plugin v' + escapeHtml(remote.version));
    if (remote.minAppVersion) bits.push('Requires Cuckoo Code ≥ ' + escapeHtml(remote.minAppVersion));
    if (bits.length) req = '<div class="ck-plugin-req">' + bits.join(' · ') + '</div>';
  } else if (remote && remote.error) {
    req = '<div class="ck-plugin-req err">Failed to read plugin.json:' + escapeHtml(remote.error) + '</div>';
  }

  return '<div class="ck-plugin-item" data-repo="' + escapeAttr(it.id) + '">' +
    '<div class="ck-plugin-head">' +
      '<span class="ck-plugin-name" title="' + escapeAttr(it.id) + '">' + escapeHtml(it.id) + '</span>' +
      badges +
      '<div class="ck-plugin-actions">' + action + '</div>' +
    '</div>' +
    '<div class="ck-plugin-desc">' + escapeHtml(it.description || '(No description)') + '</div>' +
    pluginMetaHtml([
      it.language ? escapeHtml(it.language) : '',
      it.stars ? '★ ' + it.stars : '',
      it.license ? escapeHtml(it.license) : '',
      (it.pushedAt || it.updatedAt || '').slice(0, 10),
    ]) +
    req +
  '</div>';
}

async function loadPluginMarket(force: boolean): Promise<void> {
  const listEl = document.getElementById('plugin-market-list');
  if (!listEl || !api.pluginMarketList) return;
  listEl.innerHTML = '<div class="ck-list-empty">Loading...</div>';
  try {
    const r = await api.pluginMarketList({ force: !!force });
    if (!r || !r.success) {
      pluginMarketItems = [];
      pluginMarketNotice = (r && r.error) || 'Load failed';
      renderPluginMarket();
      return;
    }
    pluginMarketItems = r.items || [];
    pluginInstalled = (r && r.installed) || {};
    pluginMarketNotice = (r && r.error) || '';
    renderPluginMarket();
    // 搜索接口不返回插件版本/兼容要求，异步补齐后再渲染一次
    loadRemoteManifests();
  } catch (_) {
    listEl.innerHTML = '<div class="ck-list-empty">failed to load</div>';
  }
}

/** 批量拉远端 plugin.json（版本 / 最低应用版本），并据此判定「可更新」 */
async function loadRemoteManifests(): Promise<void> {
  if (!api.pluginMarketRemote) return;
  const targets = pluginMarketItems
    .filter((it) => it.defaultBranch)
    .map((it) => ({ repo: it.id, branch: it.defaultBranch }));
  if (!targets.length) return;
  try {
    const r = await api.pluginMarketRemote(targets);
    if (!r || !r.success) return;
    pluginRemote = r.remote || {};
    renderPluginMarket();
  } catch (_) { /* 补信息失败不影响主列表 */ }
}

async function installPluginFromMarket(item: any, isUpgrade: boolean): Promise<void> {
  const remote = pluginRemote[item.id];
  const what = isUpgrade ? 'Update' : 'Install';

  const lines: string[] = [item.id];
  if (item.description) lines.push(item.description);
  if (remote && remote.ok) {
    if (remote.version) lines.push('Version: v' + remote.version);
    if (remote.minAppVersion) lines.push('Requires Cuckoo Code ≥ ' + remote.minAppVersion);
  }

  const ok = await ckConfirm(
    'Are you sure you want to ' + what + ' this plugin?\n\n' + lines.join('\n') + '\n\nOnce installed, it is disabled by default. You need to turn it on in "Installed" for it to take effect.',
    what + ' Plugins'
  );
  if (!ok) return;

  if (!api.pluginInstall) return;
  const r = await api.pluginInstall(item.id, item.defaultBranch, !!isUpgrade);
  if (!r || !r.success) {
    await ckAlert((r && r.error) || (what + ' Failed'), what + ' Failed');
    return;
  }
  const msg = (r.upgraded ? 'Updated:' : 'Installed:') + ((r.plugin && r.plugin.name) || item.id);
  await ckAlert(msg + '\n\nDisabled by default. Its skills / agents / rules / MCP / executable content will only take effect after turning on the switch in "Installed".', r.upgraded ? 'Update completed' : 'Installation completed');
  await loadPlugins();
}

document.getElementById('plugin-refresh')?.addEventListener('click', () => loadPluginMarket(true));

document.getElementById('plugin-open-dir')?.addEventListener('click', async () => {
  if (!api.pluginOpenDir) return;
  const r = await api.pluginOpenDir();
  if (r && !r.success) await ckAlert(r.error || 'Failed to open folder');
});

/** 打开插件配置弹窗（按 schema 渲染简单表单） */
async function openPluginConfig(pluginId: string): Promise<void> {
  const apiAny: any = api as any;
  if (!apiAny || typeof apiAny.pluginConfigGet !== 'function') {
    await ckAlert('Configuration interface not available');
    return;
  }
  const r = await apiAny.pluginConfigGet(pluginId);
  if (!r || !r.success) { await ckAlert((r && r.error) || 'Failed to read configuration'); return; }
  const schema = r.schema || {};
  const values = r.values || {};
  const keys = Object.keys(schema);
  if (keys.length === 0) { await ckAlert('This plugin has no configuration options'); return; }

  // 用 ck-dialog 的 mask 手动构建表单
  const mask = document.getElementById('ck-dialog');
  const titleEl = document.getElementById('ck-dialog-title');
  const msgEl = document.getElementById('ck-dialog-msg');
  const okBtn = document.getElementById('ck-dialog-ok');
  const cancelBtn = document.getElementById('ck-dialog-cancel');
  if (!mask || !titleEl || !msgEl || !okBtn || !cancelBtn) return;

  titleEl.textContent = 'Plugin configuration:' + pluginId;
  // 加宽弹窗（原 ck-dialog 只有 280px，放不下表单）
  const dlg = mask.querySelector('.ck-dialog') as any;
  if (dlg) { dlg.__oldMaxWidth = dlg.style.maxWidth; dlg.style.maxWidth = '420px'; dlg.style.width = '380px'; }
  msgEl.innerHTML = '';
  const inputs: Record<string, any> = {};
  for (const k of keys) {
    const f = schema[k] || {};
    const row = document.createElement('div');
    row.style.cssText = 'margin:10px 0;display:flex;flex-direction:column;gap:4px';
    const lab = document.createElement('label');
    lab.textContent = (f.label || k) + (f.description ? '（' + f.description + '）' : '');
    lab.style.cssText = 'font-size:12px;color:var(--ck-text-2)';
    let inp: any;
    if (f.type === 'boolean') {
      inp = document.createElement('input');
      inp.type = 'checkbox';
      inp.checked = values[k] !== undefined ? !!values[k] : !!f.default;
      inp.style.cssText = 'align-self:flex-start';
    } else if (f.type === 'number') {
      inp = document.createElement('input');
      inp.type = 'number';
      inp.value = values[k] !== undefined ? values[k] : (f.default !== undefined ? f.default : '');
      inp.style.cssText = 'width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid var(--ck-border-strong);border-radius:6px;background:var(--ck-surface);color:var(--ck-text);font-size:12px';
    } else {
      inp = document.createElement('input');
      inp.type = 'text';
      inp.value = values[k] !== undefined ? values[k] : (f.default !== undefined ? f.default : '');
      inp.style.cssText = 'width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid var(--ck-border-strong);border-radius:6px;background:var(--ck-surface);color:var(--ck-text);font-size:12px';
    }
    inputs[k] = { inp, type: f.type };
    row.appendChild(lab); row.appendChild(inp);
    msgEl.appendChild(row);
  }
  cancelBtn.classList.remove('cuckoo-hidden');

  const cleanup = () => {
    mask.classList.add('cuckoo-hidden');
    // 恢复弹窗宽度
    const d2 = mask.querySelector('.ck-dialog') as any;
    if (d2) { d2.style.maxWidth = d2.__oldMaxWidth || ''; d2.style.width = ''; }
    okBtn.removeEventListener('click', onOk);
    cancelBtn.removeEventListener('click', onCancel);
  };
  const onOk = async () => {
    cleanup();
    const out: any = {};
    for (const k of Object.keys(inputs)) {
      const { inp, type } = inputs[k];
      if (type === 'boolean') out[k] = !!inp.checked;
      else if (type === 'number') out[k] = Number(inp.value);
      else out[k] = String(inp.value);
    }
    const sr = await apiAny.pluginConfigSet(pluginId, out);
    if (!sr || !sr.success) { await ckAlert((sr && sr.error) || 'Save failed'); return; }
    await ckAlert('Saved. Takes effect after restart or reload (some plugins take effect immediately).', 'Configuration saved');
  };
  const onCancel = () => { cleanup(); };
  okBtn.addEventListener('click', onOk);
  cancelBtn.addEventListener('click', onCancel);
  mask.classList.remove('cuckoo-hidden');
}

// ===== Cuckoo 插件（DSH 兼容）=====
function ckpRenderItem(p: any): string {
  const on = !!p.enabled;
  return '<div class="ck-list-item" data-id="' + escapeAttr(p.id) + '">' +
    '<div class="ck-list-main">' +
      '<div class="ck-list-title">' + escapeHtml(p.name || p.id) +
        (p.version ? ' <span class="ck-plugin-ver">v' + escapeHtml(p.version) + '</span>' : '') +
      '</div>' +
      (p.description ? '<div class="ck-list-desc">' + escapeHtml(p.description) + '</div>' : '') +
      '<div class="ck-plugin-meta"><span>' + escapeHtml(p.id) + '</span></div>' +
    '</div>' +
    '<label class="ck-switch" title="' + (on ? 'Enabled' : 'Disabled') + '">' +
      '<input type="checkbox" class="ckp-toggle" ' + (on ? 'checked' : '') + ' />' +
      '<span class="ck-switch-track"></span>' +
    '</label>' +
    '<button class="ck-icon-btn ckp-del" title="Uninstall">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>' +
    '</button>' +
  '</div>';
}

export async function loadCuckooPlugins(): Promise<void> {
  const listEl = document.getElementById('ckp-list');
  const apiAny: any = api as any;
  if (!listEl || typeof apiAny.cuckooPluginList !== 'function') return;
  try {
    const r = await apiAny.cuckooPluginList();
    const plugins: any[] = (r && r.success) ? (r.plugins || []) : [];
    if (plugins.length === 0) {
      listEl.innerHTML = '<div class="ck-list-empty">No DSH plugins (click + to install)</div>';
      return;
    }
    listEl.innerHTML = plugins.map(ckpRenderItem).join('');
    listEl.querySelectorAll('.ck-list-item').forEach((el: any) => {
      const id = el.getAttribute('data-id');
      const toggle = el.querySelector('.ckp-toggle') as any;
      const del = el.querySelector('.ckp-del') as any;
      if (toggle) {
        toggle.addEventListener('change', async () => {
          const r2 = await apiAny.cuckooPluginToggle(id, !!toggle.checked);
          if (!r2 || !r2.success) { await ckAlert((r2 && r2.error) || 'Operation failed'); toggle.checked = !toggle.checked; }
        });
      }
      if (del) {
        del.addEventListener('click', async () => {
          if (!(await ckConfirm('Are you sure you want to uninstall the plugin "' + id + '"?\n(Tools will be removed after restart)'))) return;
          const r2 = await apiAny.cuckooPluginUninstall(id);
          if (!r2 || !r2.success) { await ckAlert((r2 && r2.error) || 'Uninstall failed'); return; }
          await loadCuckooPlugins();
        });
      }
    });
  } catch (_) {
    listEl.innerHTML = '<div class="ck-list-empty">failed to load</div>';
  }
}

document.getElementById('ckp-install-btn')?.addEventListener('click', async () => {
  const apiAny: any = api as any;
  if (typeof apiAny.cuckooPluginInstall !== 'function') return;
  const pkgName = await ckPrompt({ title: 'Install DSH plugin', placeholder: 'npm package name, e.g. @scope/dsh-plugin-xxx', value: '' });
  if (!pkgName) return;
  const btn = document.getElementById('ckp-install-btn') as any;
  if (btn) btn.disabled = true;
  try {
    const r = await apiAny.cuckooPluginInstall(pkgName);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Installation failed', 'Installation failed'); return; }
    const tools = (r.tools || []).join(', ');
    await ckAlert('Installed: ' + (r.pluginName || r.id) + '\nTool: ' + (tools || '(None)') + '\n\nRestart the app for tools to take effect.', 'Installation completed');
    await loadCuckooPlugins();
  } finally {
    if (btn) btn.disabled = false;
  }
});

document.getElementById('ckp-open-dir')?.addEventListener('click', async () => {
  const apiAny: any = api as any;
  if (typeof apiAny.cuckooPluginOpenDir !== 'function') return;
  const r = await apiAny.cuckooPluginOpenDir();
  if (r && !r.success) await ckAlert(r.error || 'Failed to open folder');
});
// ===== Cuckoo 插件（结束） =====

// ===== 插件（结束） =====
