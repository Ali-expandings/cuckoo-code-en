/**
 * 设置（居中模态，feat/022-dsh-compat-c7）
 *
 * 点击活动栏"设置"→ 居中模态打开（遮罩 + 880x640 对话框）。
 * - 左导航：内置分类 + 插件分类（settings.section）
 * - 右内容：当前选中分类
 * - 底部：恢复默认（保存改为自动：改动后 500ms 防抖保存）
 * - 关闭：右上 ✕ / ESC / 点遮罩
 */
import { createElement, Component, useState, useEffect, useCallback, useRef } from 'react';
import { api, ckAlert, ckConfirm } from '../shared.js';
import { useSlot, specLabel, renderPluginElement } from '../use-slot.js';
import { SlotErrorBoundary } from '../components/slot-error-boundary.js';
import { useHideAiView } from '../use-hide-ai-view.js';
import { Select } from '../components/select.js';
import { SettingRow } from '../components/setting-row.js';
import { CukoSettings, CukoPromptSettings } from './settings-cuko.js';
import { DEFAULT_JS_RESULT_PHRASES, DEFAULT_JS_RESULT_ITEM_TEMPLATES } from '../../../../overlay/js-result-phrases.js';
import { DEFAULT_CONTINUE_PROMPTS } from '../../../../infra/continue-prompt-pool.js';
import {
  DEFAULT_READ_HEADER_FULL, DEFAULT_READ_HEADER_PARTIAL,
  DEFAULT_READ_FOOTER_FULL, DEFAULT_READ_FOOTER_PARTIAL, DEFAULT_READ_FOOTER_CAPPED,
  DEFAULT_GLOB_FOOTER_FULL, DEFAULT_GLOB_FOOTER_TRUNCATED,
  DEFAULT_WRITE_FOOTER_CREATE, DEFAULT_WRITE_FOOTER_UPDATE,
} from '../../../../infra/read-header-templates.js';
import * as echarts from 'echarts';

const SETTINGS_SLOT = 'settings.section';

const THEME_BUILTINS: [string, string][] = [['system', 'Follow system'], ['light', 'Light'], ['dark', 'Dark']];

/** 设置内容区错误边界：单个分类渲染崩溃不影响整个设置面板（左导航仍可用） */
class SettingsErrorBoundary extends Component<{ children?: any }, { err: string | null }> {
  constructor(props: any) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(e: any) { return { err: (e && e.message) ? e.message : String(e) }; }
  componentDidCatch(e: any) { console.error('[settings] Category rendering crashed', e); }
  render() {
    if (this.state.err) {
      return createElement('div', { style: { padding: '20px', color: 'var(--ck-danger)', fontSize: '13px', lineHeight: 1.6 } },
        createElement('div', { style: { fontWeight: 600, marginBottom: '8px' } }, 'This category failed to render'),
        createElement('div', null, this.state.err),
        createElement('div', { style: { marginTop: '12px', color: 'var(--ck-text-2)', fontSize: '12px' } }, 'You can switch to another category to continue, or restart the app.'),
      );
    }
    return (this as any).props.children;
  }
}

function RefreshIcon() {
  return createElement('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' },
    createElement('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }), createElement('path', { d: 'M21 3v6h-6' }));
}

/** 开关卡（WorkBuddy 风格：标题 + 描述 + 大开关，整块可点） */
function ToggleRow({ label, desc, checked, onChange }: { label: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return createElement('div', { className: 'ck-switch-card', onClick: () => onChange(!checked) },
    createElement('div', { className: 'ck-switch-text' },
      createElement('div', { className: 'ck-switch-label' }, label),
      desc ? createElement('div', { className: 'ck-switch-desc' }, desc) : null,
    ),
    createElement('label', { className: 'ck-switch ck-switch-lg', onClick: (e: any) => e.stopPropagation() },
      createElement('input', { type: 'checkbox', checked, onChange: (e: any) => onChange(e.target.checked) }),
      createElement('span', { className: 'ck-switch-track' }),
    ),
  );
}


/** [261031-x7k9p2] 用量统计图表组件 */
function UsageStats() {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInst = useRef<any>(null);
  const reqIdRef = useRef(0);
  const [granularity, setGranularity] = useState<'day'|'hour'|'minute'>('day');
  const [loading, setLoading] = useState(false);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<string>('');

  const getDefaultStart = () => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    const pad = (n: number) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const getDefaultEnd = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  };

  const [startTime, setStartTime] = useState<string>(getDefaultStart());
  const [endTime, setEndTime] = useState<string>(getDefaultEnd());

  useEffect(() => {
    if (api.listProfiles) {
      api.listProfiles().then((res: any) => {
        if (res && res.success && res.profiles) {
          setProfiles(res.profiles);
        }
      }).catch(() => {});
    }
  }, []);

  const loadData = useCallback(async (g: 'day'|'hour'|'minute', pId: string, sTime: string, eTime: string) => {
    if (!api.getUsageStats) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const startStr = sTime.replace('T', ' ') + ':00';
      const endStr = eTime.replace('T', ' ') + ':59';

      const res = await api.getUsageStats({ granularity: g, startTime: startStr, endTime: endStr, profileId: pId || null });
      // 竞态保护：只认最后一次请求的响应，过期响应直接丢弃
      if (reqId !== reqIdRef.current) return;
      if (!chartInst.current) return;
      if (!res || !res.success) {
        chartInst.current.clear(); // 查询失败也清空，避免残留旧数据
        return;
      }
      if (res.success) {
        const rawData = res.data || [];
        // 前端补齐缺失的时间段，避免 category 轴把稀疏数据挤在一起
        const startMs = new Date(startStr.replace(/-/g, '/')).getTime(); // 兼容各平台
        const endMs = new Date(endStr.replace(/-/g, '/')).getTime();
        let stepMs = 86400000;
        if (g === 'hour') stepMs = 3600000;
        else if (g === 'minute') stepMs = 60000;

        const dataMap = new Map();
        rawData.forEach((d: any) => dataMap.set(d.time_label, d));

        const fullData: any[] = [];
        const pad = (n: number) => String(n).padStart(2, '0');
        let count = 0;
        const MAX_POINTS = 15000; // 防卡死，最多 1.5 万个点

        for (let t = startMs; t <= endMs && count < MAX_POINTS; t += stepMs) {
          count++;
          const d = new Date(t);
          let label = '';
          if (g === 'day') {
            label = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
          } else if (g === 'hour') {
            label = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}`;
          } else {
            label = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
          }
          const row = dataMap.get(label) || { send_count: 0, reply_count: 0, diff_token: 0 };
          fullData.push({
            time_label: label,
            send_count: row.send_count || 0,
            reply_count: row.reply_count || 0,
            diff_token: row.diff_token || 0
          });
        }

        if (fullData.length === 0) {
          chartInst.current.clear();
          return;
        }

        const xData = fullData.map((d: any) => {
          if (g === 'day') return d.time_label.slice(5); // MM-DD
          if (g === 'hour') return d.time_label.slice(5) + ':00'; // MM-DD HH:00
          return d.time_label.slice(5); // MM-DD HH:mm
        });
        const sendData = fullData.map((d: any) => d.send_count);
        const replyData = fullData.map((d: any) => d.reply_count);
        const tokenData = fullData.map((d: any) => d.diff_token);

        const cs = getComputedStyle(document.documentElement);
        const textColor = cs.getPropertyValue('--ck-text').trim() || '#333';
        const dimColor = cs.getPropertyValue('--ck-text-dim').trim() || '#666';
        const borderColor = cs.getPropertyValue('--ck-border').trim() || '#eee';
        const bgColor = cs.getPropertyValue('--ck-bg').trim() || '#fff';

        chartInst.current.setOption({
          tooltip: { 
            trigger: 'axis',
            backgroundColor: bgColor,
            borderColor: borderColor,
            textStyle: { color: textColor }
          },
          legend: { 
            data: ['Sent messages', 'Replies', 'Tokens Consumed'], 
            textStyle: { color: textColor },
            top: 0,
            right: 10
          },
          grid: { left: '3%', right: '4%', bottom: '3%', top: '40px', containLabel: true },
          xAxis: { type: 'category', data: xData, axisLabel: { color: dimColor, hideOverlap: true } },
          yAxis: [
            { type: 'value', axisLabel: { color: dimColor }, splitLine: { lineStyle: { color: borderColor } } },
            { type: 'value', axisLabel: { color: dimColor }, splitLine: { show: false } }
          ],
          series: [
            { name: 'Sent messages', type: 'line', smooth: true, data: sendData, itemStyle: { color: '#3b82f6' } },
            { name: 'Replies', type: 'line', smooth: true, data: replyData, itemStyle: { color: '#10b981' } },
            { name: 'Tokens Consumed', type: 'line', smooth: true, yAxisIndex: 1, data: tokenData, itemStyle: { color: '#f59e0b' } }
          ]
        });
      }
    } catch (_) {
      if (reqId === reqIdRef.current) chartInst.current?.clear();
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  // 图表生命周期：只在挂载/卸载时初始化与销毁（不在筛选变化时重建）
  useEffect(() => {
    if (!chartRef.current) return;
    chartInst.current = echarts.init(chartRef.current);
    const handleResize = () => chartInst.current?.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chartInst.current?.dispose();
      chartInst.current = null;
    };
  }, []);

  // 数据加载：筛选条件变化时重新查询
  useEffect(() => {
    loadData(granularity, selectedProfile, startTime, endTime);
  }, [granularity, selectedProfile, startTime, endTime, loadData]);

  return createElement('div', { className: 'ck-card', style: { height: '500px', display: 'flex', flexDirection: 'column' } },
    createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '15px' } },
      createElement('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        createElement('span', { style: { fontSize: '13px', color: 'var(--ck-text)' } }, 'Time range:'),
        createElement('input', { type: 'datetime-local', className: 'ck-set-input ck-set-input-sm', style: { width: 'auto' }, value: startTime, onChange: (e: any) => setStartTime(e.target.value) }),
        createElement('span', { style: { color: 'var(--ck-text-dim)' } }, 'to'),
        createElement('input', { type: 'datetime-local', className: 'ck-set-input ck-set-input-sm', style: { width: 'auto' }, value: endTime, onChange: (e: any) => setEndTime(e.target.value) }),
        createElement('div', { style: { flex: 1 } }),
        createElement(Select, {
          value: selectedProfile,
          options: [
            { value: '', label: 'All windows' },
            ...profiles.map((p: any) => ({ value: p.id, label: p.name || 'Unnamed window' }))
          ],
          onChange: (v: string) => setSelectedProfile(v)
        })
      ),
      createElement('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        createElement('div', { style: { display: 'flex', gap: '8px' } },
          createElement('button', { className: 'ck-btn ' + (granularity === 'day' ? 'ck-btn-primary' : ''), onClick: () => setGranularity('day'), disabled: loading }, 'Daily'),
          createElement('button', { className: 'ck-btn ' + (granularity === 'hour' ? 'ck-btn-primary' : ''), onClick: () => setGranularity('hour'), disabled: loading }, 'Hourly'),
          createElement('button', { className: 'ck-btn ' + (granularity === 'minute' ? 'ck-btn-primary' : ''), onClick: () => setGranularity('minute'), disabled: loading }, 'Minutely')
        ),
        createElement('span', { style: { fontSize: '12px', color: 'var(--ck-text-dim)' } }, '(Left axis: Message count, Right axis: Token consumption)')
      )
    ),
    createElement('div', { ref: chartRef, style: { flex: 1, minHeight: 0 } })
  );
}

/** 设置全屏模态 */
export function SettingsModal({ onClose }: { onClose: () => void }) {
  useHideAiView();

  const [data, setData] = useState<any>(null);
  const [themes, setThemes] = useState<[string, string][]>(THEME_BUILTINS);
  const [theme, setTheme] = useState('system');
  const [active, setActive] = useState((window as any).cukoAPI ? 'cuko-api' : 'appearance');

  const pluginSections = useSlot(SETTINGS_SLOT);

  // 自动保存：数据变化后防抖保存（500ms）
  const saveTimer = useRef<any>(null);
  const dirtyRef = useRef(false);   // 是否"用户改动过"（初始加载不触发保存）
  const [savedTip, setSavedTip] = useState('');
  // 日志（仅打包版有意义；开发版提示"由 start.js 写日志"）
  const [logInfo, setLogInfo] = useState<{ enabled: boolean; dir: string; file: string; size: number } | null>(null);

  // [261105-uw877b] 系统提示词模板（按平台，存 SQLite 通用设置）
  const [promptProviders, setPromptProviders] = useState<Array<{ id: string; name: string }>>([]);
  const [promptProviderId, setPromptProviderId] = useState('');
  const [promptBuiltin, setPromptBuiltin] = useState('');
  const [promptText, setPromptText] = useState('');
  const [promptDirty, setPromptDirty] = useState(false);
  const [promptSaving, setPromptSaving] = useState(false);
  const [promptTip, setPromptTip] = useState('');
  const promptLoadedRef = useRef(false);

  const load = useCallback(async () => {
    if (!api.getSettings) { setData({}); return; }
    try {
      const r = await api.getSettings();
      if (r && r.success && r.data) { 
        dirtyRef.current = false; 
        setData(r.data); 
      } else { 
        console.error('Failed to get settings:', r?.error);
        setData({}); 
      }
    } catch (err: any) { 
      console.error('Error getting settings:', err);
      setData({}); 
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // 日志信息加载（每次切到 logs 分类时刷新）
  const loadLogInfo = useCallback(async () => {
    if (!api.getLogInfo) return;
    try {
      const r = await api.getLogInfo();
      if (r && r.success) setLogInfo({ enabled: r.enabled, dir: r.dir, file: r.file, size: r.size });
    } catch (_) { /* ignore */ }
  }, []);
  useEffect(() => { if (active === 'logs') loadLogInfo(); }, [active, loadLogInfo]);

  // [261105-uw877b] 首次进入「系统提示词」分类时拉取平台列表 + 模板内容
  useEffect(() => {
    if (active !== 'system-prompt' || promptLoadedRef.current) return;
    promptLoadedRef.current = true;
    (async () => {
      const anyApi = api as any;
      if (typeof anyApi.getPromptTemplate !== 'function') return;
      try {
        const r = await anyApi.getPromptTemplate('');
        if (!r || !r.success) return;
        const list = (r.providers || []) as Array<{ id: string; name: string }>;
        setPromptProviders(list);
        if (list.length === 0) return;
        const first = list[0].id;
        const r2 = await anyApi.getPromptTemplate(first);
        if (r2 && r2.success) {
          setPromptProviderId(first);
          setPromptBuiltin(r2.builtin || '');
          setPromptText(r2.custom || r2.builtin || '');
          setPromptDirty(false);
        }
      } catch (_) { /* ignore */ }
    })();
  }, [active]);

  // 自动保存：data 变化 + 用户改过 → 防抖保存
  useEffect(() => {
    const saveFn = api.saveSettings;
    if (!data || !dirtyRef.current || !saveFn) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const r = await saveFn(data);
        if (r && r.success) { setSavedTip('Saved'); setTimeout(() => setSavedTip(''), 1500); }
        else { setSavedTip('Save failed'); }
      } catch (_) { setSavedTip('Save failed'); }
    }, 500);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [data]);

  // 主题
  useEffect(() => {
    const anyApi = api as any;
    if (typeof anyApi.themeGet === 'function') {
      anyApi.themeGet().then((r: any) => {
        if (r && r.success && r.snapshot) {
          const opts: [string, string][] = THEME_BUILTINS.slice();
          for (const t of (r.snapshot.themes || [])) { if (t && t.id && t.id !== 'light' && t.id !== 'dark') opts.push([t.id, t.id]); }
          setThemes(opts);
          setTheme(r.snapshot.preference || 'system');
        }
      }).catch(() => {});
    }
  }, []);

  // ESC 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onThemeChange = useCallback((v: string) => {
    setTheme(v);
    const anyApi = api as any;
    if (typeof anyApi.themeSet === 'function') anyApi.themeSet(v).catch(() => {});
  }, []);

  const setField = useCallback((key: string, v: any) => {
    dirtyRef.current = true;
    setData((d: any) => ({ ...d, [key]: v }));
  }, []);

  // [261105-uw877b] 切换平台 → 拉该平台的 builtin / custom
  const onPromptProviderChange = useCallback(async (pid: string) => {
    const anyApi = api as any;
    if (typeof anyApi.getPromptTemplate !== 'function') return;
    setPromptProviderId(pid);
    setPromptTip('');
    try {
      const r = await anyApi.getPromptTemplate(pid);
      if (r && r.success) {
        setPromptBuiltin(r.builtin || '');
        setPromptText(r.custom || r.builtin || '');
        setPromptDirty(false);
      }
    } catch (_) { /* ignore */ }
  }, []);

  // [261105-uw877b] 保存当前平台模板（写 SQLite 通用设置）
  const onPromptSave = useCallback(async () => {
    const anyApi = api as any;
    if (typeof anyApi.saveSharedSettings !== 'function' || !promptProviderId) return;
    setPromptSaving(true);
    try {
      const key = 'cuckoo-system-prompt-template:' + promptProviderId;
      const r = await anyApi.saveSharedSettings({ [key]: promptText });
      if (r && r.success) {
        setPromptDirty(false);
        setPromptTip('Saved');
        setTimeout(() => setPromptTip(''), 1500);
      } else {
        setPromptTip('Save failed');
      }
    } catch (_) { setPromptTip('Save failed'); }
    setPromptSaving(false);
  }, [promptProviderId, promptText]);

  // [261105-uw877b] 恢复内置（删 SQLite 键）
  const onPromptReset = useCallback(async () => {
    const anyApi = api as any;
    if (typeof anyApi.resetSharedSettings !== 'function' || !promptProviderId) return;
    if (!(await ckConfirm('Are you sure you want to restore built-in templates? Current custom content will be lost.'))) return;
    try {
      const key = 'cuckoo-system-prompt-template:' + promptProviderId;
      const r = await anyApi.resetSharedSettings([key]);
      if (r && r.success) {
        setPromptText(promptBuiltin);
        setPromptDirty(false);
        setPromptTip('Restored built-in');
        setTimeout(() => setPromptTip(''), 1500);
      }
    } catch (_) { /* ignore */ }
  }, [promptProviderId, promptBuiltin]);

  const reset = useCallback(async () => {
    const anyApi = api as any;
    if (!anyApi.resetSettings) return;
    if (!(await ckConfirm('Are you sure you want to restore default settings?'))) return;
    try {
      const r = await anyApi.resetSettings();
      if (r && r.success && r.data) { dirtyRef.current = false; setData(r.data); }
    } catch (_) { /* ignore */ }
  }, []);

  // [022] 对齐 DSH 契约：settings.section slot 的 close() = 关闭整个设置面板
  // 原实现误做成"切回外观 tab"，导致插件（dsh-tasks 等）点「打开对话」后 Modal 还在
  // 详见 docs/dsh-compat-decisions.md 9.1 + 真机验证发现
  const closePluginSection = useCallback(() => { onClose(); }, [onClose]);

  const numVal = (key: string) => (data && (data[key] === null || data[key] === undefined)) ? '' : (data ? data[key] : '');

  // 数据未就绪时，只显示"加载中"（保持全屏壳）
  const loading = data === null;

  // 关键：data 为 null 时提前返回，避免下面的 builder 访问 data.xxx 崩溃
  if (loading) {
    return createElement('div', { className: 'ck-settings-mask', onClick: (e: any) => { if (e.target === e.currentTarget) onClose(); } },
      createElement('div', { className: 'ck-settings-dialog', onClick: (e: any) => e.stopPropagation() },
        createElement('div', { className: 'ck-settings-head' },
          createElement('div', { style: { flex: 1 } }),
          createElement('button', { className: 'ck-settings-close', title: 'Close (ESC)', onClick: onClose }, '✕'),
        ),
        createElement('div', { className: 'ck-set-layout' },
          createElement('div', { className: 'ck-set-nav' }),
          createElement('div', { className: 'ck-set-content' }, createElement('div', { className: 'ck-list-empty' }, 'Loading...')),
        ),
      ),
    );
  }

  // ===== 内置分类内容 =====
  const appearance = createElement('div', { className: 'ck-card' },
    createElement(SettingRow, { label: 'Theme', desc: 'Select UI theme (System / Light / Dark)' },
      createElement(Select, {
        value: theme,
        options: themes.map(([v, label]) => ({ value: v, label })),
        onChange: onThemeChange,
      }),
    ),
  );

  const retry = createElement('div', { className: 'ck-card' },
    createElement(ToggleRow, { label: 'Enable automatic retry', desc: 'Automatically retry when AI response fails (according to counts and intervals below)', checked: data.retryEnabled !== false, onChange: (v) => setField('retryEnabled', v) }),
    createElement(SettingRow, { label: 'Normal failure interval (seconds)', desc: 'Waiting time between two retries (random range)' },
      createElement('div', { className: 'ck-set-inline' },
        createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 1, value: numVal('retryDelayMin'), onChange: (e: any) => setField('retryDelayMin', parseFloat(e.target.value) || 0) }),
        createElement('span', { className: 'ck-set-sep' }, 'to'),
        createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 1, value: numVal('retryDelayMax'), onChange: (e: any) => setField('retryDelayMax', parseFloat(e.target.value) || 0) }),
      ),
    ),
    createElement(SettingRow, { label: 'Normal failure retry count', desc: 'Negative number = infinite retry' },
      createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', step: 1, value: numVal('retryCount'), onChange: (e: any) => setField('retryCount', parseInt(e.target.value, 10) || 0) })),
    createElement(SettingRow, { label: 'Frequent operation retry interval (seconds)', desc: 'Waiting time when hitting "Frequently operated"' },
      createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 1, value: numVal('retry429Delay'), onChange: (e: any) => setField('retry429Delay', parseFloat(e.target.value) || 0) })),
    createElement(SettingRow, { label: 'Frequently operated retry count', desc: 'Negative number = infinite retry' },
      createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', step: 1, value: numVal('retry429Count'), onChange: (e: any) => setField('retry429Count', parseInt(e.target.value, 10) || 0) })),
    createElement(SettingRow, { label: 'Retry after AI response timeout (seconds)', desc: 'Retry if AI response is silent for longer than this duration' },
      createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 1, value: numVal('xhrIdleTimeout'), onChange: (e: any) => setField('xhrIdleTimeout', parseFloat(e.target.value) || 0) })),
    createElement(SettingRow, { label: 'Timeout retry count', desc: 'Negative number = infinite retry' },
      createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', step: 1, value: numVal('watchdogCount'), onChange: (e: any) => setField('watchdogCount', parseInt(e.target.value, 10) || 0) })),
  );

  const sendDelay = createElement('div', { className: 'ck-card' },
    createElement(SettingRow, { label: 'Send delay range (seconds)', desc: 'Random delay before sending message (simulate human operation)' },
      createElement('div', { className: 'ck-set-inline' },
        createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 0.1, value: numVal('sendDelayMin'), onChange: (e: any) => setField('sendDelayMin', parseFloat(e.target.value) || 0) }),
        createElement('span', { className: 'ck-set-sep' }, 'to'),
        createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 0.1, value: numVal('sendDelayMax'), onChange: (e: any) => setField('sendDelayMax', parseFloat(e.target.value) || 0) }),
      ),
    ),
  );

  const attachDelay = createElement('div', { className: 'ck-card' },
    createElement(SettingRow, { label: 'Upload check wait (seconds)', desc: 'Duration to wait for detection after attachment upload (range)' },
      createElement('div', { className: 'ck-set-inline' },
        createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 0.1, value: numVal('attachDelayMin'), onChange: (e: any) => setField('attachDelayMin', parseFloat(e.target.value) || 0) }),
        createElement('span', { className: 'ck-set-sep' }, 'to'),
        createElement('input', { type: 'number', className: 'ck-set-input ck-set-input-sm', min: 0, step: 0.1, value: numVal('attachDelayMax'), onChange: (e: any) => setField('attachDelayMax', parseFloat(e.target.value) || 0) }),
      ),
    ),
  );

  const security = createElement('div', { className: 'ck-card' },
    createElement(ToggleRow, { label: 'Deny webFetch access to intranet/local addresses', desc: 'When enabled, webFetch rejects intranet, loopback, and reserved addresses (SSRF prevention). Disabled by default (local projects can be accessed).', checked: data.ssrfGuard === true, onChange: (v) => setField('ssrfGuard', v) }),
  );

  const aiIntercept = createElement('div', { className: 'ck-card' },
    createElement('div', { className: 'ck-set-row-col' },
      createElement('div', { className: 'ck-set-row-label' }, 'Interception regex (one per line)'),
      createElement('div', { className: 'ck-set-row-desc' }, 'If any matches, it is considered an XML tool call, and the AI will be prompted to use cuckoo code blocks instead. Supports regular expressions, case-insensitive.'),
      createElement('textarea', { className: 'ck-set-textarea', rows: 8, value: data.aiInterceptPatterns || '', onChange: (e: any) => setField('aiInterceptPatterns', e.target.value) }),
    ),
  );

  // [261101-ym9l98] 工具结果回传文案两个池（头部文案 + 脚本标题模板），同分类上下排列
  const jsResultPhrases = createElement('div', { className: 'ck-card' },
    createElement('div', { className: 'ck-set-row-col' },
      createElement('div', { className: 'ck-set-row-label' }, 'Tool result response phrase pool (one per line)'),
      createElement('div', { className: 'ck-set-row-desc' },
        'After executing the AI\'s tool call, pick one at random as the message header when sending back the result. {n} will be replaced with the current script count; built-in text is used when the pool is empty.'),
      createElement('textarea', {
        className: 'ck-set-textarea', rows: 10,
        value: data.jsResultPhrases || '',
        onChange: (e: any) => setField('jsResultPhrases', e.target.value),
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end' } },
        createElement('button', { className: 'ck-btn', onClick: () => setField('jsResultPhrases', DEFAULT_JS_RESULT_PHRASES.join('\n')) }, 'Fill in built-in defaults'),
        createElement('button', { className: 'ck-btn', onClick: () => setField('jsResultPhrases', '') }, 'Clear'),
      ),
    ),
    createElement('div', { className: 'ck-set-row-col', style: { marginTop: '16px' } },
      createElement('div', { className: 'ck-set-row-label' }, 'Script title template pool (one per line)'),
      createElement('div', { className: 'ck-set-row-desc' },
        'The title line for each script segment in the sent-back result, the entire line is the final output, and the same batch of scripts shares a template. Replace {i} with the sequence number (starting from 1). There are two writing methods: 1. Separate success and failure with |, such as "Code block {i} is done, succeeded, take a look|Code block {i} failed, needs fixing"; 2. Use {r} for success/failure in a single sentence. Built-in templates are used when the pool is empty.'),
      createElement('textarea', {
        className: 'ck-set-textarea', rows: 10,
        value: data.jsResultItemTemplates || '',
        onChange: (e: any) => setField('jsResultItemTemplates', e.target.value),
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end' } },
        createElement('button', { className: 'ck-btn', onClick: () => setField('jsResultItemTemplates', DEFAULT_JS_RESULT_ITEM_TEMPLATES.join('\n')) }, 'Fill in built-in defaults'),
        createElement('button', { className: 'ck-btn', onClick: () => setField('jsResultItemTemplates', '') }, 'Clear'),
      ),
    ),
  );

  /**
   * 生成一个「每行一条」的模板池编辑块（label + 说明 + textarea + 填入/清空）。
   * [261101-ym9l98] 多个 footer 池共用，避免重复 8 行 JSX。
   */
  const makeFooterBlock = (field: string, label: string, placeholders: string, defaults: string[]) =>
    createElement('div', { className: 'ck-set-row-col', style: { marginTop: '16px' } },
      createElement('div', { className: 'ck-set-row-label' }, label + '(One per line)'),
      createElement('div', { className: 'ck-set-row-desc' },
        'Placeholder: ' + placeholders + '; built-in templates are used when the pool is empty.'),
      createElement('textarea', {
        className: 'ck-set-textarea', rows: 6,
        value: data[field] || '',
        onChange: (e: any) => setField(field, e.target.value),
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end' } },
        createElement('button', { className: 'ck-btn', onClick: () => setField(field, defaults.join('\n')) }, 'Fill in built-in defaults'),
        createElement('button', { className: 'ck-btn', onClick: () => setField(field, '') }, 'Clear'),
      ),
    );

  // [261101-ym9l98] 「让 AI 继续」统一池（重试/看门狗/手动催/格式纠正 共用）
  const continuePrompt = createElement('div', { className: 'ck-card' },
    makeFooterBlock('continuePrompt', '"Let AI continue" prompt pool', 'No placeholder', DEFAULT_CONTINUE_PROMPTS),
    createElement('div', { className: 'ck-set-row-desc', style: { marginTop: '8px', opacity: 0.75 } },
      'Used for: automatic retry on request failure, prompting to continue on response timeout, manual "stuck" button, AI outputting tool calls in XML/JSON format. Picks one randomly from the pool each time it sends.'),
  );

  // [261101-ym9l98] read 工具输出格式（首行两套池 + 结尾三套池）
  const readHeader = createElement('div', { className: 'ck-card' },
    createElement('div', { className: 'ck-set-row-col' },
      createElement('div', { className: 'ck-set-row-label' }, 'First line when reading the complete file (one per line)'),
      createElement('div', { className: 'ck-set-row-desc' },
        'First line used when read reaches the end of the file. Replace {path} with the file path, and {total} with the total number of lines; built-in templates are used when the pool is empty.'),
      createElement('textarea', {
        className: 'ck-set-textarea', rows: 8,
        value: data.readHeaderFull || '',
        onChange: (e: any) => setField('readHeaderFull', e.target.value),
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end' } },
        createElement('button', { className: 'ck-btn', onClick: () => setField('readHeaderFull', DEFAULT_READ_HEADER_FULL.join('\n')) }, 'Fill in built-in defaults'),
        createElement('button', { className: 'ck-btn', onClick: () => setField('readHeaderFull', '') }, 'Clear'),
      ),
    ),
    createElement('div', { className: 'ck-set-row-col', style: { marginTop: '16px' } },
      createElement('div', { className: 'ck-set-row-label' }, 'First line when reading partially (one per line)'),
      createElement('div', { className: 'ck-set-row-desc' },
        'First line used when the file is not fully read. {path} for path, {start} for start line, {end} for end line, {total} for total lines, {rest} for remaining lines; built-in templates are used when the pool is empty.'),
      createElement('textarea', {
        className: 'ck-set-textarea', rows: 8,
        value: data.readHeaderPartial || '',
        onChange: (e: any) => setField('readHeaderPartial', e.target.value),
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end' } },
        createElement('button', { className: 'ck-btn', onClick: () => setField('readHeaderPartial', DEFAULT_READ_HEADER_PARTIAL.join('\n')) }, 'Fill in built-in defaults'),
        createElement('button', { className: 'ck-btn', onClick: () => setField('readHeaderPartial', '') }, 'Clear'),
      ),
    ),
    makeFooterBlock('readFooterFull', 'Ending when reading the entire file', '{total} total lines', DEFAULT_READ_FOOTER_FULL),
    makeFooterBlock('readFooterPartial', 'Ending when the file is not fully read', '{start} start line, {end} end line, {total} total lines, {next} next segment start line number (please wrap in offset=)', DEFAULT_READ_FOOTER_PARTIAL),
    makeFooterBlock('readFooterCapped', 'Ending when output bytes exceed the limit and are truncated', '{start} start line, {end} end line, {next} next segment start line number (please wrap in offset=)', DEFAULT_READ_FOOTER_CAPPED),
  );

  // [261101-ym9l98] glob 结尾模板
  const globFooter = createElement('div', { className: 'ck-card' },
    makeFooterBlock('globFooterFull', 'Ending when not truncated', '{count} matching files', DEFAULT_GLOB_FOOTER_FULL),
    makeFooterBlock('globFooterTruncated', 'Ending when results are truncated', '{shown} shown count, {total} total count', DEFAULT_GLOB_FOOTER_TRUNCATED),
  );

  // [261101-ym9l98] write 结尾模板（新建 / 覆盖更新两套池）
  const writeFooter = createElement('div', { className: 'ck-card' },
    makeFooterBlock('writeFooterCreate', 'Confirmation when creating a new file', '{path} file path', DEFAULT_WRITE_FOOTER_CREATE),
    makeFooterBlock('writeFooterUpdate', 'Confirmation when overwriting an existing file', '{path} file path', DEFAULT_WRITE_FOOTER_UPDATE),
  );

  // ===== 日志分类（仅打包版有用）=====
  const formatSize = (n: number) => n < 1024 ? n + ' B' : n < 1024 * 1024 ? (n / 1024).toFixed(1) + ' KB' : (n / 1024 / 1024).toFixed(2) + ' MB';
  const toggleLog = async (v: boolean) => {
    if (!api.setLogEnabled) return;
    try {
      const r = await api.setLogEnabled(v);
      if (r && r.success) { await loadLogInfo(); }
    } catch (_) { /* ignore */ }
  };
  const onDeleteLogs = async () => {
    if (!api.deleteLogs) return;
    const ok = await ckConfirm('Are you sure you want to clear all logs?');
    if (!ok) return;
    try {
      const r = await api.deleteLogs();
      if (r && r.success) { await loadLogInfo(); setSavedTip('Logs cleared'); setTimeout(() => setSavedTip(''), 1500); }
    } catch (_) { /* ignore */ }
  };
  const onOpenLogDir = async () => {
    if (!api.openLogDir) return;
    try { await api.openLogDir(); } catch (_) { /* ignore */ }
  };

  const logs = createElement('div', { className: 'ck-card' },
    createElement('div', { className: 'ck-set-row-desc', style: { marginBottom: '10px', opacity: 0.75 } },
      'When enabled, the program will write logs of the main process + renderer process to local files for troubleshooting. Only effective in packaged versions (development logs are automatically written by start.js).'),
    createElement(ToggleRow, {
      label: 'Enable logging',
      desc: 'Takes effect immediately when enabled, no restart required',
      checked: !!(logInfo && logInfo.enabled),
      onChange: (v) => toggleLog(v),
    }),
    createElement(SettingRow, { label: 'Log file', desc: logInfo ? 'Size ' + formatSize(logInfo.size) : 'Loading...' },
      createElement('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
        createElement('input', { type: 'text', className: 'ck-set-input', readOnly: true, value: logInfo ? logInfo.file : '' }),
        createElement('button', { className: 'ck-btn', onClick: onOpenLogDir, style: { whiteSpace: 'nowrap' } }, 'Open folder'),
      ),
    ),
    createElement(SettingRow, { label: 'Clear logs', desc: 'Delete all current log files (does not affect switch state)' },
      createElement('button', { className: 'ck-btn ck-btn-danger', onClick: onDeleteLogs }, 'Clear'),
    ),
  );

  // [261105-uw877b] 系统提示词模板编辑块
  const systemPrompt = createElement('div', { className: 'ck-card' },
    createElement(SettingRow, { label: 'Platform', desc: 'Store one template per platform (built-in / user imported / plugin contributed)' },
      createElement(Select, {
        value: promptProviderId,
        options: promptProviders.map((p) => ({ value: p.id, label: p.name })),
        onChange: (v: string) => onPromptProviderChange(v),
      }),
    ),
    createElement('div', { className: 'ck-set-row-col', style: { marginTop: '16px' } },
      createElement('div', { className: 'ck-set-row-label' }, 'System prompt template'),
      createElement('div', { className: 'ck-set-row-desc' },
        'The initial system prompt sent to the AI for the current platform. Placeholders (such as {{PLATFORM_INFO}}, {{TOOL_API_TYPES}}, {{MCP_SECTION}}, {{PROJECT_DIR}}) are automatically replaced upon sending, please do not delete. Leave blank or click'),
      createElement('textarea', {
        className: 'ck-set-textarea',
        style: { minHeight: '360px', fontFamily: 'monospace', fontSize: '12.5px', lineHeight: 1.5 },
        value: promptText,
        onChange: (e: any) => { setPromptText(e.target.value); setPromptDirty(true); },
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end', alignItems: 'center' } },
        promptTip ? createElement('span', { style: { color: 'var(--ck-text-dim)', fontSize: '12px', marginRight: '8px' } }, promptTip) : null,
        createElement('button', { className: 'ck-btn', onClick: () => { setPromptText(promptBuiltin); setPromptDirty(true); } }, 'Fill in built-in template'),
        createElement('button', { className: 'ck-btn ck-btn-danger', onClick: onPromptReset }, 'Restore defaults'),
        createElement('button', { className: 'ck-btn ck-btn-primary', disabled: !promptDirty || promptSaving, onClick: onPromptSave }, promptSaving ? 'Saving...' : 'Save'),
      ),
    ),
  );

  const isCuko = !!(window as any).cukoAPI;
  const NAV: [string, string][] = [
    ['cuko-api', 'Cuko API'], // 针对 Cuko 独立窗口的模型配置
    ['cuko-prompt', 'System prompt'], // Cuko 专属：只改 cuko.md 对应模板，不选 provider
    ['appearance', 'Appearance'],
    ['security', 'Network security'], // Cuko 窗口也需要这个
    ...(isCuko ? [] : [
      ['system-prompt', 'System prompt'],  // [261105-uw877b]
      ['retry', 'Auto retry on failure'],
      ['send', 'Send delay'],
      ['attach', 'Attachment upload interval'],
      ['ai-intercept', 'AI Reply Interception'],
      ['js-result-phrases', 'Tool Result Reply'],   // [261101-ym9l98]
      ['read-header', 'File Read Format'],          // [261101-ym9l98]
      ['glob-footer', 'File Search Format'],          // [261101-ym9l98]
      ['write-footer', 'File Write Format'],         // [261101-ym9l98]
      ['logs', 'Log'],
      ['usage', 'Usage Statistics'],
    ] as [string, string][])
  ];

  // 当前分类标题（右侧内容区顶部显示）
  let pageTitle = '';
  const navHit = NAV.find(([id]) => id === active);
  if (navHit) pageTitle = navHit[1];
  else if (active.startsWith('plugin:')) {
    const key = active.slice('plugin:'.length);
    const item = pluginSections.find((s: any) => (s.pluginId + ':' + s.id) === key);
    if (item) pageTitle = specLabel(item.spec, item.id);
  }

  let content: any = null;
  if (loading && active !== 'cuko-api') content = createElement('div', { className: 'ck-list-empty' }, 'Loading...');
  else if (active === 'cuko-api') content = createElement(CukoSettings);
  else if (active === 'cuko-prompt') content = createElement(CukoPromptSettings);
  else if (active === 'appearance') content = appearance;
  else if (active === 'system-prompt') content = systemPrompt;
  else if (active === 'retry') content = createElement('div', null, retry, continuePrompt);
  else if (active === 'send') content = sendDelay;
  else if (active === 'attach') content = attachDelay;
  else if (active === 'security') content = security;
  else if (active === 'ai-intercept') content = aiIntercept;
  else if (active === 'js-result-phrases') content = jsResultPhrases;
  else if (active === 'read-header') content = readHeader;
  else if (active === 'glob-footer') content = globFooter;
  else if (active === 'write-footer') content = writeFooter;
  else if (active === 'logs') content = logs;
  else if (active === 'usage') content = createElement(UsageStats);
  else if (active.startsWith('plugin:')) {
    const key = active.slice('plugin:'.length);
    const item = pluginSections.find((s: any) => (s.pluginId + ':' + s.id) === key);
    if (item && item.Component) {
      // 合并：插件注入的 props（spec.inject）+ 壳提供的（close/t/wide）+ renderSlot
      const el = renderPluginElement(item, { close: closePluginSection, wide: true });
      // key：按分类 id，切换时强制重建错误边界（否则残留 err 状态 → 切回不显示）
      content = createElement('div', { className: 'ck-set-plugin-content', key: 'plugin:' + key },
        createElement(SlotErrorBoundary, { key: 'eb:' + key, label: 'Plugin Settings' }, el));
    } else {
      content = createElement('div', { className: 'ck-list-empty' }, 'Plugin settings unavailable');
    }
  }

  // 外层遮罩（点遮罩关闭）+ 内层居中对话框
  return createElement('div', { className: 'ck-settings-mask', onClick: (e: any) => { if (e.target === e.currentTarget) onClose(); } },
    createElement('div', { className: 'ck-settings-dialog', onClick: (e: any) => e.stopPropagation() },
      // 顶栏（只有关闭按钮）
      createElement('div', { className: 'ck-settings-head' },
        createElement('div', { style: { flex: 1 } }),
        createElement('button', { className: 'ck-settings-close', title: 'Close (ESC)', onClick: onClose }, '✕'),
      ),
      // 主体：左导航 + 右内容
      createElement('div', { className: 'ck-set-layout' },
        createElement('div', { className: 'ck-set-nav' },
          ...NAV.map(([id, label]) => createElement('button', {
            key: id, className: 'ck-set-nav-item' + (active === id ? ' active' : ''), onClick: () => setActive(id),
          }, label)),
          pluginSections.length > 0 ? createElement('div', { className: 'ck-set-nav-sep' }) : null,
          pluginSections.length > 0 ? createElement('div', { className: 'ck-set-nav-title' }, 'Plugins') : null,
          ...pluginSections.map((s: any) => {
            const id = 'plugin:' + s.pluginId + ':' + s.id;
            const label = specLabel(s.spec, s.id);
            return createElement('button', {
              key: id, className: 'ck-set-nav-item' + (active === id ? ' active' : ''), title: label,
              onClick: () => setActive(id),
            }, label);
          }),
          // 底部浮动：恢复默认（margin-top:auto 推到最下）
          createElement('div', { className: 'ck-set-nav-foot' },
            createElement('button', { className: 'ck-set-nav-reset', disabled: loading, onClick: reset }, 'Restore defaults'),
          ),
        ),
        createElement('div', { className: 'ck-set-content' },
          pageTitle ? createElement('div', { className: 'ck-set-page-title' }, pageTitle) : null,
          createElement(SettingsErrorBoundary, { key: active }, content),
        ),
      ),
      // 顶栏下方显示"已保存"提示（自动保存状态）
      savedTip ? createElement('div', { className: 'ck-settings-saved ck-settings-saved-top' }, savedTip) : null,
    ),
  );
}
