import { createElement, useState, useEffect } from 'react';
import { Select } from '../components/select.js';
import { api, ckConfirm } from '../shared.js';
import { CukoIntegrationDialog } from './cuko-integration.js';

// ================= [261123-q4h7tn-cuko-openai] OpenAI 请求参数 + 模型卡片 =================

const DEEPSEEK_DISABLE_PARAMS = '{"thinking":{"type":"disabled"}}';
const PRESET_LEVELS = [
  { id: 'off', value: '' },
  { id: 'low', value: 'low' },
  { id: 'high', value: 'high' },
  { id: 'max', value: 'max' },
];
// [261123-q4h7tn-cuko-openai] 协议显示名（只在已知非空时调用）
const protocolLabel = (p: 'openai' | 'cuko' | null) => (p === 'openai' ? 'OpenAI Chat Completions' : 'Cuko API');
const linkBtnStyle = { background: 'none', border: 'none', color: 'var(--ck-text-2)', fontSize: '12px', cursor: 'pointer', padding: 0 };
const fullInput = { width: '100%', boxSizing: 'border-box' as const };
const fieldLabel = (text: string) => createElement('div', { style: { fontSize: '13px', marginBottom: '8px', color: 'var(--ck-text)' } }, text);
const fieldHint = (text: string) => createElement('div', { style: { fontSize: '12px', marginTop: '4px', color: 'var(--ck-text-2)' } }, text);
const errLine = (msg: string) => (msg ? createElement('div', { style: { color: 'var(--ck-danger)', fontSize: 12, marginTop: 4 } }, msg) : null);

function jsonError(text: any): string {
  const t = String(text || '').trim();
  if (!t) return '';
  try {
    const v = JSON.parse(t);
    return v && typeof v === 'object' && !Array.isArray(v) ? '' : 'Must be a JSON object';
  } catch (e: any) {
    return 'JSON format incorrect:' + (e?.message || '');
  }
}

function toPositiveInt(text: any): number | undefined {
  const n = Number(String(text || '').trim());
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function OpenAiParams({ provider, onChange }: { provider: any; onChange: (p: any) => void }) {
  const area = (key: string, placeholder: string) => createElement('textarea', {
    className: 'ck-set-textarea',
    style: { ...fullInput, minHeight: '64px', fontFamily: 'monospace', fontSize: '12px' },
    placeholder,
    value: provider[key] || '',
    onChange: (e: any) => onChange({ ...provider, [key]: e.target.value }),
  });
  return createElement('div', { style: { marginBottom: '24px', padding: '16px', border: '1px solid var(--ck-border)', borderRadius: '8px', background: 'var(--ck-bg)' } },
    createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' } },
      createElement('div', { style: { fontSize: '13px', fontWeight: 500, color: 'var(--ck-text)' } }, 'OpenAI request parameters'),
      createElement('button', {
        style: linkBtnStyle,
        onClick: () => onChange({ ...provider, reasoningField: 'reasoning_effort', disableReasoningParams: DEEPSEEK_DISABLE_PARAMS }),
      }, 'Fill in DeepSeek recommended configuration'),
    ),
    createElement('div', { style: { marginBottom: '12px' } },
      fieldLabel('Reasoning effort field name'),
      createElement('input', { className: 'ck-set-input', style: fullInput, placeholder: 'reasoning_effort', value: provider.reasoningField || '', onChange: (e: any) => onChange({ ...provider, reasoningField: e.target.value }) }),
      fieldHint('Selected reasoning level, its API parameter value will be written to this field; leave blank = reasoning_effort'),
    ),
    createElement('div', { style: { marginBottom: '12px' } },
      fieldLabel('Disable reasoning parameter (JSON)'),
      area('disableReasoningParams', DEEPSEEK_DISABLE_PARAMS),
      errLine(jsonError(provider.disableReasoningParams)),
      fieldHint('Merged into the request body when selecting the off level. DeepSeek thinks by default, you need to fill in this section to turn it off'),
    ),
    createElement('div', null,
      fieldLabel('Extra request parameters (JSON)'),
      area('extraParams', '{"temperature": 0.3}'),
      errLine(jsonError(provider.extraParams)),
      fieldHint('Will be merged into the request body on every request; model / messages / stream cannot be overridden'),
    ),
  );
}

function ModelCard({ model, onChange, onRemove }: { model: any; onChange: (m: any) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const apiMeta = model.apiMeta || {};
  const user = model.userMeta || {};
  const eff: any = { ...apiMeta };
  for (const k of Object.keys(user)) {
    if (user[k] !== undefined && user[k] !== null) eff[k] = user[k];
  }
  const setUser = (patch: any) => {
    const next: any = { ...user, ...patch };
    for (const k of Object.keys(next)) {
      if (next[k] === undefined || next[k] === '') delete next[k];
    }
    onChange({ ...model, userMeta: next, name: next.name || apiMeta.name || model.id });
  };
  const levels: any[] = Array.isArray(eff.reasoningLevels) ? eff.reasoningLevels : [];
  const enabled = !!eff.reasoningEnabled;
  const setLevels = (next: any[]) => setUser({ reasoningLevels: next });
  const toggleReasoning = (on: boolean) => {
    if (on && levels.length === 0) setUser({ reasoningEnabled: true, reasoningLevels: PRESET_LEVELS.map((l) => ({ ...l })), defaultEffort: 'high' });
    else setUser({ reasoningEnabled: on });
  };
  const mods: any[] = Array.isArray(eff.inputModalities) ? eff.inputModalities : ['text'];
  const badge = model.source === 'manual' ? 'Manual' : model.listed === false ? 'API did not return' : '';
  const numberInput = (key: string) => createElement('input', {
    className: 'ck-set-input',
    style: fullInput,
    type: 'number',
    value: user[key] ?? '',
    placeholder: apiMeta[key] ? String(apiMeta[key]) + '(API value)' : 'Not set',
    onChange: (e: any) => setUser({ [key]: toPositiveInt(e.target.value) }),
  });

  return createElement('div', { style: { background: 'var(--ck-bg)', border: '1px solid var(--ck-border)', borderRadius: '8px', padding: '8px 12px', marginBottom: '8px' } },
    createElement('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
      createElement('button', { style: linkBtnStyle, title: open ? 'Collapse' : 'Expand', onClick: () => setOpen(!open) }, open ? '▾' : '▸'),
      createElement('input', { className: 'ck-set-input', style: { flex: 1 }, placeholder: 'Model ID', value: model.id || '', disabled: !model._key, onChange: (e: any) => onChange({ ...model, id: e.target.value.trim() }) }),
      createElement('input', { className: 'ck-set-input', style: { flex: 1 }, placeholder: apiMeta.name || model.id || 'Display name', value: user.name || '', onChange: (e: any) => setUser({ name: e.target.value }) }),
      badge ? createElement('span', { style: { fontSize: '12px', color: 'var(--ck-text-2)', whiteSpace: 'nowrap' } }, badge) : null,
      createElement('button', { style: { ...linkBtnStyle, color: 'var(--ck-danger)' }, onClick: onRemove }, 'Delete'),
    ),
    open ? createElement('div', { style: { marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' } },
      createElement('div', { style: { display: 'flex', gap: '12px' } },
        createElement('div', { style: { flex: 1 } }, fieldLabel('Context window'), numberInput('contextWindow')),
        createElement('div', { style: { flex: 1 } }, fieldLabel('Max output tokens'), numberInput('maxTokens')),
      ),
      createElement('div', null,
        fieldLabel('Input type (not active yet)'),
        createElement('div', { style: { display: 'flex', gap: '16px', fontSize: '13px', color: 'var(--ck-text)' } },
          createElement('label', null, createElement('input', { type: 'checkbox', checked: true, disabled: true }), ' Text'),
          createElement('label', null, createElement('input', { type: 'checkbox', checked: mods.includes('image'), onChange: (e: any) => setUser({ inputModalities: e.target.checked ? ['text', 'image'] : ['text'] }) }), ' Image'),
        ),
      ),
      createElement('div', null,
        createElement('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--ck-text)', marginBottom: '8px' } },
          createElement('input', { type: 'checkbox', checked: enabled, onChange: (e: any) => toggleReasoning(e.target.checked) }),
          'Reasoning level (thinking effort)',
        ),
        enabled ? createElement('div', null,
          createElement('div', { style: { display: 'flex', gap: '8px', fontSize: '12px', color: 'var(--ck-text-2)', marginBottom: '4px' } },
            createElement('div', { style: { flex: 1 } }, 'Level'),
            createElement('div', { style: { flex: 1 } }, 'API parameter value (leave blank = use level name)'),
            createElement('div', { style: { width: '96px' } }, ''),
          ),
          ...levels.map((l: any, i: number) => createElement('div', { key: i, style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' } },
            createElement('input', { className: 'ck-set-input', style: { flex: 1 }, placeholder: 'Level name', value: l.id || '', onChange: (e: any) => setLevels(levels.map((x: any, j: number) => (j === i ? { ...x, id: e.target.value.trim() } : x))) }),
            createElement('input', { className: 'ck-set-input', style: { flex: 1 }, disabled: l.id === 'off', placeholder: l.id === 'off' ? 'Close thinking' : (l.id ? 'Leave blank to send ' + l.id : 'API parameter value'), value: l.value || '', onChange: (e: any) => setLevels(levels.map((x: any, j: number) => (j === i ? { ...x, value: e.target.value } : x))) }),
            createElement('label', { style: { width: '48px', fontSize: '12px', color: 'var(--ck-text-2)', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' } },
              createElement('input', { type: 'radio', checked: eff.defaultEffort === l.id, onChange: () => setUser({ defaultEffort: l.id }) }),
              'Default',
            ),
            createElement('button', { style: { ...linkBtnStyle, width: '40px' }, onClick: () => setLevels(levels.filter((_: any, j: number) => j !== i)) }, 'Delete'),
          )),
          createElement('div', { style: { fontSize: '12px', color: 'var(--ck-text-2)', marginTop: '4px' } }, 'When the API parameter value is left blank, the actual value sent is the level name itself (e.g., sending "reasoning_effort":"low" for low level). It only needs to be filled when the interface requires a different value (e.g., when the level is named high and needs to send "high-effort").'),
          createElement('button', { style: linkBtnStyle, onClick: () => setLevels([...levels, { id: '', value: '' }]) }, '+ Add level'),
        ) : null,
      ),
      Object.keys(user).length > 0
        ? createElement('button', { style: { ...linkBtnStyle, alignSelf: 'flex-start' }, onClick: () => onChange({ ...model, userMeta: {}, name: apiMeta.name || model.id }) }, 'Restore defaults (discard modifications for this model)')
        : null,
    ) : null,
  );
}

export function CukoSettings() {
  const [cukoProviders, setCukoProviders] = useState<any[]>([]);
  const [cukoEditing, setCukoEditing] = useState(false);
  const [cukoLoading, setCukoLoading] = useState(false);
  const [cukoErr, setCukoErr] = useState('');
  // [261123-q4h7tn-cuko-openai] 「获取模型」时顺带推断的协议：只用来提示，不自动改用户的选择
  const [protocolGuess, setProtocolGuess] = useState<'openai' | 'cuko' | null>(null);
  // 当前地址 / 密钥是否已经探过协议（推断不出结果也算探过）；换地址或密钥时重置
  const [protocolProbed, setProtocolProbed] = useState(false);
  // [261123-q4h7tn-cuko-openai] 系统加密是否可用（不可用时拒绝保存密钥，不静默存明文）
  const [enc, setEnc] = useState<{ available: boolean; backend: string; reason: string } | null>(null);
  const [tip, setTip] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  
  // 市场相关状态
  const [showMarket, setShowMarket] = useState(false);
  const [marketItems, setMarketItems] = useState<any[]>([]);
  const [marketLoading, setMarketLoading] = useState(false);

  // 当前正在编辑的表单数据
  // [261123-q4h7tn-cuko-openai] apiKey 用 undefined 表示「不修改」：界面永远不回显明文，
  // 保存时该字段缺省 = 保持库里原密文；空串才是「清除密钥」。
  const [editProvider, setEditProvider] = useState<any>({
    id: '', name: '', baseUrl: 'http://127.0.0.1:3000', apiKey: undefined, protocol: 'cuko', models: []
  });

  const showTip = (msg: string) => {
    setTip(msg);
    setTimeout(() => setTip(''), 2000);
  };

  const loadMarket = async () => {
    setMarketLoading(true);
    try {
      if ((window as any).cukoAPI && (window as any).cukoAPI.marketList) {
        const res = await (window as any).cukoAPI.marketList('cuko-api');
        if (res.success) setMarketItems(res.items || []);
        else showTip(res.error || 'Search failed');
      } else {
        showTip('Current environment does not support the market');
      }
    } catch (e: any) { showTip('Search failed: ' + e.message); }
    setMarketLoading(false);
  };

  const loadProviders = async () => {
    if (!(window as any).cukoAPI) return;
    try {
      const list = await (window as any).cukoAPI.listProviders();
      setCukoProviders(list);
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    loadProviders();
    // [261123-q4h7tn-cuko-openai] 查一次系统加密可用性（Linux 无密钥环时要提示）
    const anyApi = window as any;
    if (anyApi.cukoAPI && typeof anyApi.cukoAPI.getEncryptionStatus === 'function') {
      anyApi.cukoAPI.getEncryptionStatus()
        .then((r: any) => { if (r && r.success) setEnc({ available: !!r.available, backend: String(r.backend || ''), reason: String(r.reason || '') }); })
        .catch(() => {});
    }
  }, []);

  // [261123-q4h7tn-cuko-openai] 改走主进程：不受跨域限制；地址带不带 /v1 都行；保留已改过的模型设置
  const fetchModels = async () => {
    setCukoLoading(true);
    setCukoErr('');
    try {
      const res = await (window as any).cukoAPI.fetchModels({ baseUrl: editProvider.baseUrl, providerId: editProvider.id, apiKey: editProvider.apiKey || '', models: editProvider.models || [] });
      if (!res || !res.success) throw new Error((res && res.error) || 'Failed to get');
      setEditProvider((prev: any) => ({ ...prev, models: res.models || [] }));
      setProtocolGuess(res.protocolGuess === 'openai' || res.protocolGuess === 'cuko' ? res.protocolGuess : null);
      setProtocolProbed(true);
      showTip('Fetched ' + res.count + ' models');
    } catch (e: any) {
      setCukoErr(e.message || 'Failed to get');
      setProtocolGuess(null);
    } finally {
      setCukoLoading(false);
    }
  };

  // [261123-q4h7tn-cuko-openai] 当前所选协议（脏值一律按 cuko）与「接口返回更像哪个」的一致性
  const curProtocol: 'openai' | 'cuko' = editProvider.protocol === 'openai' ? 'openai' : 'cuko';
  const protocolGuessMismatch = !!protocolGuess && protocolGuess !== curProtocol;

  const saveProvider = async () => {
    if (!editProvider.id || !editProvider.name || !editProvider.baseUrl) {
      setCukoErr('Please fill in the complete Provider ID, name, and address');
      return;
    }
    // [261123-q4h7tn-cuko-openai] 保存前确认协议：
    // 1) 没点过「获取可用模型」就主动探一次接口（只为判断协议，不改模型列表、不弹「已获取 n 个模型」）
    // 2) 推断结果与所选不一致就弹窗问一次；只提示，最终以用户选择为准
    let guess: 'openai' | 'cuko' | null = protocolGuess;
    if (!protocolProbed) {
      try {
        const probe = await (window as any).cukoAPI.fetchModels({ baseUrl: editProvider.baseUrl, providerId: editProvider.id, apiKey: editProvider.apiKey || '', models: [] });
        if (probe && probe.success) {
          guess = probe.protocolGuess === 'openai' || probe.protocolGuess === 'cuko' ? probe.protocolGuess : null;
        }
      } catch {
        // 探测失败不拦保存：用户可能只想先把地址和密钥存下来
        guess = null;
      }
      setProtocolProbed(true);
      setProtocolGuess(guess);
    }
    if (guess && guess !== curProtocol) {
      const ok = await ckConfirm(
        [
          'The format returned by the interface looks more like the "' + protocolLabel(guess) + '" protocol, but "' + protocolLabel(curProtocol) + '" is currently selected.',
          '',
          'Selecting the wrong protocol will cause message sending to fail and make the cause very difficult to trace.',
          '. Click "Cancel" to go back and change the protocol',
          '. Confirm the selection is correct, and click "OK" to save as usual',
        ].join('\n'),
        'Confirm API protocol',
      );
      if (!ok) return;
    }
    try {
      // [261123-q4h7tn-cuko-openai] 密钥语义：没动过就不传该字段（保持库里原密文）；
      // 传空串表示清除；传新值由主进程加密后入库。界面永远不接触明文密文。
      const payload: any = { ...editProvider };
      if (payload.apiKey === undefined || payload.apiKey === null) delete payload.apiKey;
      const res = await (window as any).cukoAPI.saveProvider(payload);
      if (!res.success) throw new Error(res.error || 'Unknown error');
      await loadProviders();
      setCukoEditing(false);
      setProtocolGuess(null);
      setProtocolProbed(false);
      // 密钥已落库，清掉表单里的临时值，避免下次打开时误以为还没保存
      setEditProvider((prev: any) => ({ ...prev, apiKey: undefined }));
      const ignored = Array.isArray(res.ignoredKeys) && res.ignoredKeys.length ? '(Ignored fields that cannot be overwritten:' + res.ignoredKeys.join('、') + '）' : '';
      showTip('Configuration saved ' + ignored);
    } catch (e: any) {
      setCukoErr('Save failed: ' + e.message);
    }
  };

  const deleteProvider = async (id: string) => {
    try {
      await (window as any).cukoAPI.deleteProvider(id);
      await loadProviders();
    } catch (e) { console.error(e); }
  };

  const openEdit = (provider?: any) => {
    if (provider) {
      // [261123-q4h7tn-cuko-openai] 不再回显明文密钥：apiKey 置空表示「不修改」，
      // 用户真要换密钥才在输入框里输入；点「清除密钥」则传空串
      setEditProvider({ ...provider, apiKey: undefined, models: provider.models || [] });
    } else {
      setEditProvider({
        id: 'cuko-provider-' + Date.now().toString(36),
        name: 'Stateful Provider',
        baseUrl: 'http://127.0.0.1:3000',
        apiKey: undefined,
        protocol: 'cuko',
        models: []
      });
    }
    setCukoErr('');
    setCukoEditing(true);
  };

  // [261123-q4h7tn-cuko-openai] 模型目录编辑
  const updateModel = (idx: number, next: any) => {
    setEditProvider((prev: any) => ({ ...prev, models: (prev.models || []).map((m: any, i: number) => (i === idx ? next : m)) }));
  };
  const removeModel = (idx: number) => {
    setEditProvider((prev: any) => ({ ...prev, models: (prev.models || []).filter((_: any, i: number) => i !== idx) }));
  };
  const addManualModel = () => {
    setEditProvider((prev: any) => ({ ...prev, models: [...(prev.models || []), { id: '', name: '', apiMeta: {}, userMeta: {}, source: 'manual', listed: true, _key: 'manual-' + Date.now().toString(36) }] }));
  };

  const cardStyle = {
    display: 'flex', flexDirection: 'column' as const, gap: 16,
    padding: '16px 20px', background: 'var(--ck-bg-2)', border: '1px solid var(--ck-border)',
    borderRadius: '12px', marginBottom: '16px'
  };

  // ===== 市场视图 =====
  // 这里只做「展示 + 跳转」：市场不替用户落任何配置，
  // 用户去仓库 README 自己看怎么部署、怎么填地址/密钥，再回来手动添加。
  if (showMarket) {
    return createElement('div', { style: { maxWidth: '640px' } },
      createElement('div', { style: { display: 'flex', alignItems: 'center', marginBottom: '16px' } },
        createElement('button', { className: 'ck-btn ck-btn-ghost', onClick: () => setShowMarket(false) }, '< Back'),
        createElement('div', { style: { marginLeft: '16px', fontSize: '16px', fontWeight: 500 } }, 'Cuko API Market (topic:cuko-api)')
      ),
      createElement('div', { style: { fontSize: '12px', color: 'var(--ck-text-2)', marginBottom: '12px' } },
        'Click the repository to enter the GitHub homepage, deploy it yourself according to its README, and then return to the previous page to click "Add Model Provider" and fill in the address.'),
      marketLoading ? createElement('div', { style: { textAlign: 'center', padding: '20px' } }, 'Loading...') :
      marketItems.length === 0 ? createElement('div', { style: { textAlign: 'center', padding: '20px', color: 'var(--ck-text-2)' } }, 'No matching repositories. Tag a repository with the cuko-api topic to make it appear here.') :
      marketItems.map((it: any) => {
        const repoUrl = it.url || ('https://github.com/' + it.id);
        const openRepo = () => {
          if (typeof (api as any).openExternal === 'function') (api as any).openExternal(repoUrl);
          else window.open(repoUrl, '_blank');
        };
        return createElement('div', {
          key: it.id,
          style: { ...cardStyle, cursor: 'pointer' },
          title: 'Visit GitHub homepage:' + repoUrl,
          onClick: openRepo,
        },
          createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 } },
            createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 } },
              createElement('div', { style: { fontSize: '14px', fontWeight: 500, color: 'var(--ck-text)' } }, it.id),
              createElement('div', { style: { fontSize: '12px', color: 'var(--ck-text-2)' } }, it.description || 'No description'),
              createElement('div', { style: { fontSize: '12px', color: 'var(--ck-text-2)' } }, 'Star: ' + (it.stars || 0) + ' . Updated: ' + (it.updatedAt || '').slice(0, 10))
            ),
            createElement('button', {
              className: 'ck-btn ck-btn-primary',
              style: {
                flex: '0 0 auto',        // .ck-btn 默认 flex:1 会撑满整行
                width: 'auto',
                padding: '5px 14px',
                fontSize: '12px',
                letterSpacing: 0,
                whiteSpace: 'nowrap' as const,
              },
              onClick: (e: any) => { e.stopPropagation(); openRepo(); }
            }, 'Go to GitHub')
          )
        );
      })
    );
  }

  // ===== 列表视图 =====
  if (!cukoEditing) {
    return createElement('div', { style: { maxWidth: '640px' } },
      tip ? createElement('div', { style: { color: 'var(--ck-primary)', fontSize: 12, marginBottom: 8 } }, tip) : null,
      ...cukoProviders.map((p: any) =>
        createElement('div', { key: p.id, style: cardStyle },
          createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
            createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                createElement('span', { style: { fontSize: '14px', fontWeight: 500, color: 'var(--ck-text)' } }, p.name)
              ),
              createElement('div', { style: { fontSize: '12px', color: 'var(--ck-text-2)' } }, p.baseUrl)
            ),
            createElement('div', { style: { display: 'flex', gap: 8 } },
              createElement('button', { className: 'ck-btn ck-btn-ghost', style: { height: '32px', padding: '0 16px', fontSize: '13px' }, onClick: () => openEdit(p) }, 'Edit'),
              createElement('button', { className: 'ck-btn ck-btn-ghost', style: { height: '32px', padding: '0 16px', fontSize: '13px', color: 'var(--ck-danger)' }, onClick: () => deleteProvider(p.id) }, 'Delete')
            )
          )
        )
      ),
      createElement('div', {
        style: { ...cardStyle, alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed', cursor: 'pointer', color: 'var(--ck-text-2)', fontSize: '13px', background: 'transparent', marginBottom: 0 },
        onClick: () => openEdit()
      }, '+ Add Model Provider'),
      createElement('button', {
        style: {
          width: '100%', height: '40px', marginTop: '16px', borderRadius: '10px',
          border: '1px solid var(--ck-border)', background: 'var(--ck-bg-2)',
          color: 'var(--ck-text)', fontSize: '13px', cursor: 'pointer'
        },
        onClick: () => { setShowMarket(true); loadMarket(); }
      }, 'Discover Cuko API Market'),
      createElement('button', {
        style: {
          width: '100%', height: '40px', marginTop: '8px', borderRadius: '10px',
          border: '1px solid var(--ck-border)', background: 'var(--ck-bg-2)',
          color: 'var(--ck-text)', fontSize: '13px', cursor: 'pointer'
        },
        onClick: () => setShowGuide(true)
      }, 'How to Integrate Cuko API'),
      showGuide ? createElement(CukoIntegrationDialog, { onClose: () => setShowGuide(false) }) : null
    );
  }

  // ===== 表单视图 =====
  return createElement('div', { style: { maxWidth: '640px' } },
    tip ? createElement('div', { style: { color: 'var(--ck-primary)', fontSize: 12, marginBottom: 8 } }, tip) : null,
    createElement('div', { style: { background: 'var(--ck-bg-2)', border: '1px solid var(--ck-border)', borderRadius: '12px', padding: '24px' } },
      createElement('div', { style: { display: 'flex', background: 'var(--ck-bg-3)', borderRadius: '8px', padding: '4px', marginBottom: '16px', width: 'fit-content' } },
        createElement('button', { style: { padding: '6px 16px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--ck-text-2)', fontSize: '13px' }, onClick: () => showTip('This feature is not yet available') }, 'Third-party model provider'),
        createElement('button', { style: { padding: '6px 16px', borderRadius: '6px', border: 'none', background: 'var(--ck-bg)', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', cursor: 'default', fontWeight: 500, fontSize: '13px', color: 'var(--ck-text)' } }, 'Custom model API')
      ),
      createElement('div', { style: { fontSize: '13px', color: 'var(--ck-text-2)', marginBottom: '20px' } }, 'To connect to a relay, self-hosted service, or other interface, you need to fill in the API address, protocol, and model.'),

      createElement('div', { style: { marginBottom: '16px' } },
        createElement('div', { style: { fontSize: '13px', marginBottom: '8px', color: 'var(--ck-text)' } }, 'Provider ID'),
        createElement('input', { className: 'ck-set-input', style: { width: '100%', boxSizing: 'border-box' as const }, placeholder: 'cuko-provider', value: editProvider.id, disabled: true })
      ),
      createElement('div', { style: { marginBottom: '16px' } },
        createElement('div', { style: { fontSize: '13px', marginBottom: '8px', color: 'var(--ck-text)' } }, 'Display name'),
        createElement('input', { className: 'ck-set-input', style: { width: '100%', boxSizing: 'border-box' as const }, placeholder: 'Stateful Provider', value: editProvider.name, onChange: (e: any) => setEditProvider({ ...editProvider, name: e.target.value }) })
      ),
      createElement('div', { style: { marginBottom: '16px' } },
        createElement('div', { style: { fontSize: '13px', marginBottom: '8px', color: 'var(--ck-text)' } }, 'API address'),
        createElement('input', { className: 'ck-set-input', style: { width: '100%', boxSizing: 'border-box' as const }, placeholder: editProvider.protocol === 'openai' ? 'https://api.deepseek.com/v1' : 'http://127.0.0.1:3000', value: editProvider.baseUrl, onChange: (e: any) => { setEditProvider({ ...editProvider, baseUrl: e.target.value }); setProtocolGuess(null); setProtocolProbed(false); } })
      ),
      createElement('div', { style: { marginBottom: '16px' } },
        createElement('div', { style: { fontSize: '13px', marginBottom: '8px', color: 'var(--ck-text)' } }, 'API protocol'),
        createElement(Select, {
          value: editProvider.protocol === 'openai' ? 'openai' : 'cuko',
          options: [{ value: 'cuko', label: 'Cuko API (SSE)' }, { value: 'openai', label: 'OpenAI Chat Completions' }],
          onChange: (v: string) => setEditProvider({ ...editProvider, protocol: v }),
        }),
        // [261123-q4h7tn-cuko-openai] 接口返回与所选协议不一致时在下方提示（只提示，不自动改；判断不一定准）
        protocolGuessMismatch
          ? createElement('div', { style: { marginTop: '8px', padding: '8px 10px', borderRadius: '6px', background: 'rgba(255,193,7,.12)', border: '1px solid rgba(255,193,7,.4)', fontSize: '12px', lineHeight: 1.6, color: 'var(--ck-text)' } },
            createElement('div', null, 'The model list returned by the API looks more like the "' + protocolLabel(protocolGuess) + '" protocol, but the current selection is "' + protocolLabel(curProtocol) + '".'),
            createElement('div', { style: { color: 'var(--ck-text-2)', marginTop: '4px' } }, 'If sending a message results in an error, this is likely selected incorrectly.'),
            createElement('div', { style: { display: 'flex', gap: '12px', marginTop: '6px' } },
              createElement('button', { style: linkBtnStyle, onClick: () => setEditProvider({ ...editProvider, protocol: protocolGuess }) }, 'Change to ' + protocolLabel(protocolGuess)),
              createElement('button', { style: linkBtnStyle, onClick: () => setProtocolGuess(null) }, 'Ignore'),
            ),
          )
          : null,
      ),
      createElement('div', { style: { marginBottom: '24px' } },
        createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' } },
          createElement('div', { style: { fontSize: '13px', color: 'var(--ck-text)' } }, 'API Key'),
          editProvider.apiKeySet
            ? createElement('button', {
                style: { ...linkBtnStyle, color: 'var(--ck-danger)' },
                // 点清除后同时把「已保存」标记去掉，否则按钮和占位符还在，看着像没清掉
                onClick: () => { setEditProvider({ ...editProvider, apiKey: '', apiKeySet: false, apiKeyMask: '', apiKeyReadable: true }); setProtocolGuess(null); setProtocolProbed(false); },
              }, 'Clear Key')
            : null,
        ),
        createElement('input', {
          className: 'ck-set-input',
          style: { width: '100%', boxSizing: 'border-box' as const },
          type: 'password',
          placeholder: editProvider.apiKeySet
            ? 'Saved ' + (editProvider.apiKeyMask || '') + ', leave blank to keep unchanged'
            : 'Enter API Key',
          value: editProvider.apiKey === undefined ? '' : editProvider.apiKey,
          onChange: (e: any) => { setEditProvider({ ...editProvider, apiKey: e.target.value }); setProtocolGuess(null); setProtocolProbed(false); },
        }),
        // 已保存但解不开（换机器 / 密钥环变了）
        editProvider.apiKeySet && editProvider.apiKeyReadable === false
          ? createElement('div', { style: { fontSize: '12px', marginTop: '4px', color: 'var(--ck-danger)' } }, 'The saved key cannot be decrypted on the current machine (the machine or system keyring may have changed), please re-enter it.')
          : null,
        // [261123-q4h7tn-cuko-openai] 加密可用性提示：不可用时拒绝保存密钥，绝不静默存明文
        enc
          ? (enc.available
              ? createElement('div', { style: { fontSize: '12px', marginTop: '4px', color: 'var(--ck-text-2)' } }, 'The key is saved using system encryption (' + (enc.backend === 'dpapi' ? 'Windows DPAPI' : enc.backend === 'keychain' ? 'macOS Keychain' : 'Linux ' + enc.backend) + '), will not be written to disk in plain text, and will not be displayed in the interface.')
              : createElement('div', { style: { fontSize: '12px', marginTop: '4px', color: 'var(--ck-danger)' } }, 'The machine cannot securely save the key: ' + (enc.reason || 'System encryption unavailable') + '. Saving the key will be rejected at this time.'))
          : null,
      ),

      editProvider.protocol === 'openai' ? createElement(OpenAiParams, { provider: editProvider, onChange: setEditProvider }) : null,
      createElement('div', { style: { marginBottom: '24px' } },
        createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' } },
          createElement('div', { style: { fontSize: '13px', color: 'var(--ck-text)' } }, 'Model catalog'),
          createElement('div', { style: { display: 'flex', gap: '12px' } },
            createElement('button', { style: linkBtnStyle, onClick: addManualModel }, '+ Add Model'),
            createElement('button', { style: linkBtnStyle, onClick: fetchModels, disabled: cukoLoading }, cukoLoading ? 'Fetching...' : 'Fetch Available Models')
          )
        ),
        cukoErr ? createElement('div', { style: { color: 'var(--ck-danger)', fontSize: 12, marginBottom: 8 } }, cukoErr) : null,
        createElement('div', { style: { border: '1px dashed var(--ck-border)', borderRadius: '8px', padding: '12px' } },
          (!editProvider.models || editProvider.models.length === 0) ? createElement('div', { style: { color: 'var(--ck-text-2)', fontSize: '12px', textAlign: 'center' as const } }, 'No models yet, please click the top right to fetch') :
          editProvider.models.map((m: any, idx: number) =>
            createElement(ModelCard, { key: m._key || m.id || 'idx-' + idx, model: m, onChange: (next: any) => updateModel(idx, next), onRemove: () => removeModel(idx) })
          )
        )
      ),

      createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '12px' } },
        createElement('button', { className: 'ck-btn ck-btn-ghost', onClick: () => setCukoEditing(false) }, 'Cancel'),
        createElement('button', { className: 'ck-btn ck-btn-primary', style: { background: 'var(--ck-text)', color: 'var(--ck-bg)' }, onClick: saveProvider }, 'Save Configuration')
      )
    )
  );
}

// ===== Cuko API 系统提示词（左侧导航独立页签，固定 providerId = 'cuko'）=====
const CUKO_PROMPT_KEY = 'cuckoo-system-prompt-template:cuko';

export function CukoPromptSettings() {
  const [text, setText] = useState('');
  const [builtin, setBuiltin] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tip, setTip] = useState('');

  const showTip = (msg: string) => {
    setTip(msg);
    setTimeout(() => setTip(''), 1800);
  };

  const load = async () => {
    const anyApi = api as any;
    if (typeof anyApi.getPromptTemplate !== 'function') return;
    try {
      const r = await anyApi.getPromptTemplate('cuko');
      if (r && r.success) {
        setBuiltin(r.builtin || '');
        // 有自定义就用自定义，否则展示内置模板供参考
        setText(r.custom || r.builtin || '');
        setDirty(false);
      }
    } catch (_) { /* ignore */ }
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    const anyApi = api as any;
    if (typeof anyApi.saveSharedSettings !== 'function') return;
    setSaving(true);
    try {
      const r = await anyApi.saveSharedSettings({ [CUKO_PROMPT_KEY]: text });
      if (r && r.success) { setDirty(false); showTip('Saved'); }
      else showTip('Save failed');
    } catch (_) { showTip('Save failed'); }
    setSaving(false);
  };

  const reset = async () => {
    const anyApi = api as any;
    if (typeof anyApi.resetSharedSettings !== 'function') return;
    try {
      const r = await anyApi.resetSharedSettings([CUKO_PROMPT_KEY]);
      if (r && r.success) {
        setText(builtin);
        setDirty(false);
        showTip('Restored built-in');
      }
    } catch (_) { /* ignore */ }
  };

  return createElement('div', { className: 'ck-card' },
    createElement('div', { className: 'ck-set-row-col' },
      createElement('div', { className: 'ck-set-row-label' }, 'Cuko API System Prompt'),
      createElement('div', { className: 'ck-set-row-desc' },
        'Cuko API system prompt sent to the AI during the first conversation. Placeholders (such as {{PLATFORM_INFO}}, {{TOOL_API_TYPES}}, {{MCP_SECTION}}, {{PROJECT_DIR}}) are automatically replaced when sending, please do not delete them. Leave blank or click "Restore built-in" to use src/prompt/cuko.md.'),
      createElement('textarea', {
        className: 'ck-set-textarea',
        style: { minHeight: '420px', fontFamily: 'monospace', fontSize: '12.5px', lineHeight: 1.5 },
        value: text,
        onChange: (e: any) => { setText(e.target.value); setDirty(true); },
      }),
      createElement('div', { className: 'ck-set-inline', style: { marginTop: '8px', justifyContent: 'flex-end', alignItems: 'center' } },
        tip ? createElement('span', { style: { color: 'var(--ck-text-dim)', fontSize: '12px', marginRight: '8px' } }, tip) : null,
        createElement('button', { className: 'ck-btn', onClick: () => { setText(builtin); setDirty(true); } }, 'Fill in built-in template'),
        createElement('button', { className: 'ck-btn ck-btn-danger', onClick: reset }, 'Restore built-in'),
        createElement('button', { className: 'ck-btn ck-btn-primary', disabled: !dirty || saving, onClick: save }, saving ? 'Saving...' : 'Save'),
      )
    )
  );
}
