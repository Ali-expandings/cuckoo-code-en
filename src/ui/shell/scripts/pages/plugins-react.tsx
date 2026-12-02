/**
 * 插件页（React 版）
 *
 * 迁移自 pages/plugins.ts（506 行）：
 * - 已安装插件（开关/配置/卸载）
 * - 市场（GitHub topic:cuckoo-plugin）
 * - DSH 插件（npm 安装/启停/卸载）
 */
import { createElement, useState, useEffect, useCallback } from 'react';
import { api, ckAlert, ckConfirm, ckPrompt } from '../shared.js';

interface InstalledPlugin { id: string; name?: string; description?: string; version?: string; repo?: string; enabled?: boolean; hasConfig?: boolean; contributes?: any; }
interface MarketItem { id: string; description?: string; language?: string; stars?: number; license?: string; archived?: boolean; defaultBranch?: string; pushedAt?: string; updatedAt?: string; }
interface DshPlugin { id: string; name?: string; description?: string; version?: string; enabled?: boolean; }

const I = {
  install: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  update: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  plus: 'M12 5v14M5 12h14',
};
function Svg({ d, cls }: { d: string; cls?: string }) {
  return createElement('svg', { className: cls, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, createElement('path', { d }));
}

function isNewer(a: any, b: any): boolean {
  if (!a || !b) return false;
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x > y) return true; if (x < y) return false; }
  return false;
}
function hasExec(c: any): boolean { return !!(c && ((c.providers && c.providers.length > 0) || c.mcp || (c.scripts && c.scripts.length > 0))); }
function contribSummary(c: any): string {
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

/** 元信息行 */
function Meta({ pairs }: { pairs: any[] }) {
  const cells = pairs.filter(Boolean);
  if (!cells.length) return null;
  return createElement('div', { className: 'ck-plugin-meta' },
    cells.map((c, i) => createElement('span', { key: i, style: { display: 'contents' } }, i > 0 ? createElement('span', { className: 'sep' }, '·') : null, createElement('span', null, c))));
}

/** 已安装插件项 */
function InstalledItem({ p, onToggle, onUninstall, onConfig }: { p: InstalledPlugin; onToggle: (v: boolean) => void; onUninstall: () => void; onConfig: () => void }) {
  const exec = hasExec(p.contributes);
  const meta: any[] = [];
  if (p.version) meta.push('v' + p.version);
  if (p.repo) meta.push(p.repo);
  const contrib = contribSummary(p.contributes);
  if (contrib) meta.push(contrib);
  return createElement('div', { className: 'ck-plugin-item' },
    createElement('div', { className: 'ck-plugin-head' },
      createElement('span', { className: 'ck-plugin-name' }, p.name || p.id),
      exec ? createElement('span', { className: 'ck-plugin-badge update', title: 'Contains executable content' }, 'Contains executable') : null,
      createElement('div', { className: 'ck-plugin-switch-row' },
        createElement('span', { className: 'ck-plugin-switch-label' }, p.enabled ? 'Enabled' : 'Disabled'),
        createElement('label', { className: 'ck-switch' },
          createElement('input', { type: 'checkbox', checked: !!p.enabled, onChange: (e: any) => onToggle(e.target.checked) }),
          createElement('span', { className: 'ck-switch-track' }),
        ),
      ),
      createElement('div', { className: 'ck-plugin-actions' },
        p.hasConfig ? createElement('button', { className: 'ck-snip-icon-btn', title: 'Configure', onClick: onConfig }, '⚙') : createElement('span', { className: 'ck-snip-icon-btn ck-snip-icon-placeholder' }),
        createElement('button', { className: 'ck-snip-icon-btn danger', title: 'Uninstall', onClick: onUninstall }, createElement(Svg, { d: I.trash })),
      ),
    ),
    createElement('div', { className: 'ck-plugin-desc' }, p.description || '(No description)'),
    createElement(Meta, { pairs: meta }),
  );
}

/** 市场条目 */
function MarketCard({ it, state, remote, onInstall }: { it: MarketItem; state: string; remote: any; onInstall: (upgrade: boolean) => void }) {
  const badges: any[] = [];
  if (it.archived) badges.push(createElement('span', { key: 'a', className: 'ck-plugin-badge archived', title: 'Repository is archived, may no longer be maintained' }, 'Archived'));
  if (state === 'installed') badges.push(createElement('span', { key: 'i', className: 'ck-plugin-badge on' }, 'Installed'));
  if (state === 'update') badges.push(createElement('span', { key: 'u', className: 'ck-plugin-badge update' }, 'Updatable'));
  let action: any = null;
  if (state === 'none') action = createElement('button', { className: 'ck-snip-icon-btn', title: 'Install', onClick: () => onInstall(false) }, createElement(Svg, { d: I.install }));
  else if (state === 'update') action = createElement('button', { className: 'ck-snip-icon-btn', title: 'Update to latest', onClick: () => onInstall(true) }, createElement(Svg, { d: I.update }));
  let req: any = null;
  if (remote && remote.ok) {
    const bits: string[] = [];
    if (remote.version) bits.push('Plugin v' + remote.version);
    if (remote.minAppVersion) bits.push('Requires Cuckoo Code ≥ ' + remote.minAppVersion);
    if (bits.length) req = createElement('div', { className: 'ck-plugin-req' }, bits.join(' · '));
  } else if (remote && remote.error) req = createElement('div', { className: 'ck-plugin-req err' }, 'Cannot read plugin.json:' + remote.error);
  return createElement('div', { className: 'ck-plugin-item' },
    createElement('div', { className: 'ck-plugin-head' },
      createElement('span', { className: 'ck-plugin-name', title: it.id }, it.id),
      ...badges,
      createElement('div', { className: 'ck-plugin-actions' }, action),
    ),
    createElement('div', { className: 'ck-plugin-desc' }, it.description || '(No description)'),
    createElement(Meta, { pairs: [it.language, it.stars ? '★ ' + it.stars : '', it.license, (it.pushedAt || it.updatedAt || '').slice(0, 10)] }),
    req,
  );
}

/** 插件页 */
export function PluginsPage() {
  const [installed, setInstalled] = useState<InstalledPlugin[] | null>(null);
  const [market, setMarket] = useState<MarketItem[]>([]);
  const [marketNotice, setMarketNotice] = useState('');
  const [marketRemote, setMarketRemote] = useState<Record<string, any>>({});
  const [installedMap, setInstalledMap] = useState<Record<string, any>>({});
  const [dsh, setDsh] = useState<DshPlugin[] | null>(null);
  const anyApi = api as any;

  const loadInstalled = useCallback(async () => {
    if (!api.listInstalledPlugins) { setInstalled([]); return; }
    try { const r = await api.listInstalledPlugins(); setInstalled((r && r.success ? r.plugins : []) || []); } catch (_) { setInstalled([]); }
  }, []);

  const loadMarket = useCallback(async (force?: boolean) => {
    if (!anyApi.pluginMarketList) { setMarket([]); return; }
    setMarketNotice('');
    try {
      const r = await anyApi.pluginMarketList({ force: !!force });
      if (!r || !r.success) { setMarket([]); setMarketNotice((r && r.error) || 'Load failed'); return; }
      setMarket(r.items || []);
      setInstalledMap((r && r.installed) || {});
      setMarketNotice((r && r.error) || '');
      // 异步补远端 manifest
      const targets = (r.items || []).filter((it: any) => it.defaultBranch).map((it: any) => ({ repo: it.id, branch: it.defaultBranch }));
      if (targets.length && anyApi.pluginMarketRemote) {
        anyApi.pluginMarketRemote(targets).then((rr: any) => { if (rr && rr.success) setMarketRemote(rr.remote || {}); }).catch(() => {});
      }
    } catch (_) { setMarket([]); }
  }, [anyApi]);

  const loadDsh = useCallback(async () => {
    if (typeof anyApi.cuckooPluginList !== 'function') { setDsh([]); return; }
    try { const r = await anyApi.cuckooPluginList(); setDsh((r && r.success ? r.plugins : []) || []); } catch (_) { setDsh([]); }
  }, [anyApi]);

  const loadAll = useCallback(async () => { await loadInstalled(); await loadMarket(false); await loadDsh(); }, [loadInstalled, loadMarket, loadDsh]);
  useEffect(() => { loadAll(); }, [loadAll]);

  const onToggleInstalled = useCallback(async (p: InstalledPlugin, v: boolean) => {
    if (v && hasExec(p.contributes)) {
      const lines: string[] = (p.contributes.providers || []).map((f: string) => '· providers/' + f + '(Will be executed via require)');
      if (p.contributes.mcp) lines.push('· MCP server in mcp.json (will start subprocess)');
      const ok = await ckConfirm('Enable "' + (p.name || p.id) + '"?\n\nThis plugin contains executable content and will run third-party code on your machine when enabled:\n\n' + lines.join('\n'), 'Enable plugin');
      if (!ok) return;
    }
    if (!api.pluginSetEnabled) return;
    const r: any = await api.pluginSetEnabled(p.id, v);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Operation failed'); return; }
    loadInstalled();
  }, [loadInstalled]);

  const onUninstallInstalled = useCallback(async (p: InstalledPlugin) => {
    if (!(await ckConfirm('Are you sure you want to uninstall the plugin "' + p.id + '"?\n\nThe plugin folder and its enabled state will be deleted.', 'Uninstall plugin'))) return;
    if (!api.pluginUninstall) return;
    const r: any = await api.pluginUninstall(p.id);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Uninstall failed'); return; }
    loadAll();
  }, [loadAll]);

  const onConfig = useCallback(async (id: string) => {
    if (typeof anyApi.pluginConfigGet !== 'function') { await ckAlert('Configuration interface not available'); return; }
    const r = await anyApi.pluginConfigGet(id);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Failed to read configuration'); return; }
    const schema = r.schema || {}; const values = r.values || {};
    const keys = Object.keys(schema);
    if (keys.length === 0) { await ckAlert('This plugin has no configuration options'); return; }
    // 简化：用 prompt 逐项输入（后续可做专门表单）
    const out: any = {};
    for (const k of keys) {
      const f = schema[k] || {};
      if (f.type === 'boolean') {
        const v = await ckConfirm((f.label || k) + ' ? (OK=on, Cancel=off)', 'Plugin configuration');
        out[k] = v;
      } else {
        const def = values[k] !== undefined ? values[k] : (f.default !== undefined ? f.default : '');
        const v = await ckPrompt({ title: (f.label || k), placeholder: f.description || '', value: String(def) });
        if (v === null) return;
        out[k] = f.type === 'number' ? Number(v) : v;
      }
    }
    const sr = await anyApi.pluginConfigSet(id, out);
    if (!sr || !sr.success) { await ckAlert((sr && sr.error) || 'Save failed'); return; }
    await ckAlert('Saved. Takes effect after restart or reload (some plugins take effect immediately).', 'Configuration saved');
  }, [anyApi]);

  const onInstallMarket = useCallback(async (it: MarketItem, isUpgrade: boolean) => {
    const remote = marketRemote[it.id];
    const what = isUpgrade ? 'Update' : 'Install';
    const lines: string[] = [it.id];
    if (it.description) lines.push(it.description);
    if (remote && remote.ok) { if (remote.version) lines.push('Version: v' + remote.version); }
    const ok = await ckConfirm('Are you sure you want to ' + what + ' this plugin?\n\n' + lines.join('\n') + '\n\nIt is disabled by default after installation, and you need to turn on the switch in "Installed" to take effect.', what + ' Plugins');
    if (!ok) return;
    if (!api.pluginInstall) return;
    const r: any = await api.pluginInstall(it.id, it.defaultBranch || '', !!isUpgrade);
    if (!r || !r.success) { await ckAlert((r && r.error) || (what + ' Failed'), what + ' Failed'); return; }
    await ckAlert((r.upgraded ? 'Updated:' : 'Installed:') + ((r.plugin && r.plugin.name) || it.id), r.upgraded ? 'Update completed' : 'Installation completed');
    loadAll();
  }, [marketRemote, loadAll]);

  const onToggleDsh = useCallback(async (p: DshPlugin, v: boolean) => {
    const r = await anyApi.cuckooPluginToggle(p.id, v);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Operation failed'); return; }
    loadDsh();
  }, [anyApi, loadDsh]);

  const onUninstallDsh = useCallback(async (p: DshPlugin) => {
    if (!(await ckConfirm('Are you sure you want to uninstall the plugin "' + p.id + '"?\n(Tools will be removed after restart)'))) return;
    const r = await anyApi.cuckooPluginUninstall(p.id);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Uninstall failed'); return; }
    loadDsh();
  }, [anyApi, loadDsh]);

  const onInstallDsh = useCallback(async () => {
    if (typeof anyApi.cuckooPluginInstall !== 'function') return;
    const pkgName = await ckPrompt({ title: 'Install DSH plugin', placeholder: 'npm package name, e.g. @scope/dsh-plugin-xxx', value: '' });
    if (!pkgName) return;
    const r = await anyApi.cuckooPluginInstall(pkgName);
    if (!r || !r.success) { await ckAlert((r && r.error) || 'Installation failed', 'Installation failed'); return; }
    const tools = (r.tools || []).join(', ');
    await ckAlert('Installed: ' + (r.pluginName || r.id) + '\nTool: ' + (tools || '(None)') + '\n\nRestart the app for tools to take effect.', 'Installation completed');
    loadDsh();
  }, [anyApi, loadDsh]);

  const marketState = (it: MarketItem): string => {
    const inst = installedMap[it.id];
    if (!inst) return 'none';
    const remote = marketRemote[it.id];
    if (remote && remote.ok && remote.version) return isNewer(remote.version, inst.version) ? 'update' : 'installed';
    if (it.pushedAt && inst.installedAt) { const p = Date.parse(it.pushedAt); const i = Date.parse(inst.installedAt); if (Number.isFinite(p) && Number.isFinite(i) && p > i) return 'update'; }
    return 'installed';
  };

  const instList = installed || [];
  const dshList = dsh || [];

  return createElement('div', { className: 'ck-tab ck-tab-active' },
    // 已安装
    createElement('div', { className: 'ck-actions' },
      createElement('span', { className: 'ck-set-group-title', style: { flex: 1 } }, 'Installed plugins'),
      createElement('button', { className: 'ck-icon-btn', title: 'Open plugin folder', onClick: async () => { if (api.pluginOpenDir) { const r: any = await api.pluginOpenDir(); if (r && !r.success) await ckAlert(r.error || 'Failed to open folder'); } } }, createElement(Svg, { d: I.folder })),
      createElement('button', { className: 'ck-icon-btn', title: 'Refresh (re-search marketplace)', onClick: () => loadMarket(true) }, createElement(Svg, { d: I.refresh })),
    ),
    createElement('div', { className: 'ck-list' },
      installed === null ? createElement('div', { className: 'ck-list-empty' }, 'Loading...')
        : instList.length === 0 ? createElement('div', { className: 'ck-list-empty' }, 'No plugins installed yet', createElement('br'), 'Install from the marketplace below')
        : instList.map((p) => createElement(InstalledItem, { key: p.id, p, onToggle: (v: boolean) => onToggleInstalled(p, v), onUninstall: () => onUninstallInstalled(p), onConfig: () => onConfig(p.id) })),
    ),
    // 市场
    createElement('div', { className: 'ck-actions' },
      createElement('span', { className: 'ck-set-group-title', style: { flex: 1 } }, 'Marketplace'),
      createElement('span', { className: 'ck-snip-badge', title: 'Sole search source' }, 'topic:cuckoo-plugin'),
    ),
    createElement('div', { className: 'ck-list' },
      market.length === 0
        ? createElement('div', { className: 'ck-list-empty' }, marketNotice || 'No plugins', createElement('br'), createElement('br'), 'Tag your repository with ', createElement('b', null, 'cuckoo-plugin'), ' topic，', createElement('br'), 'and it will appear here')
        : market.map((it) => createElement(MarketCard, { key: it.id, it, state: marketState(it), remote: marketRemote[it.id], onInstall: (u: boolean) => onInstallMarket(it, u) })),
    ),
  );
}
