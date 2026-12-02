/**
 * [261109-8ms69z-cuko-api] 「如何接入 Cuko API」说明弹窗
 * 此文件属于 Cuko API 独立工作窗口需求，详细设计见：
 * docs/requirements/261109-8ms69z-cuko-api.md
 *
 * 入口在 Cuko 设置页的 Provider 列表下方；内容包含协议速览、
 * 三步接入说明、可直接复制给 AI 的开发提示词，以及完整的
 * docs/protocols/cuko-api-v1.md（构建时以文本内联，随文档更新）。
 */
import { useEffect, useState } from 'react';
// @ts-expect-error .md 由 esbuild 的 text loader 处理（见 scripts/build-shell.mjs / build-cuko.mjs）
import CUKO_PROTOCOL_DOC from '../../../../../docs/protocols/cuko-api-v1.md';

export const CUKO_AI_PROMPT = [
  'You are a Stateful Provider developer. Please implement a server compatible with Cuko API v1 (any language, Node.js + TypeScript or Python FastAPI recommended) for the Cuckoo Code Cuko window to connect to.',
  '',
  '## Required APIs',
  '1) GET /v1/models',
  '   - Return { "data": [{ "id": "...", "name": "..." }] }',
  '   - Optional Bearer auth: Authorization: Bearer <token>',
  '',
  '2) POST /v1/responses（SSE，Content-Type: text/event-stream）',
  '   Request body:',
  '   {',
  '     "cuckSessionId": "cuck_xxx",',
  '     "providerSessionId": "prov_xxx",   // Omitted on first request',
  '     "model": "...",',
  '     "requestId": "req_xxx",            // Idempotency key',
  '     "type": "user",                    // Top-level: user / tool / compress',
  '     "input": [ ... ]',
  '   }',
  '',
  '   Top-level type distinguishes request source (independent of input elements):',
  '   - "user"     User input',
  '   - "tool"     Tool execution result (reply/script output)',
  '   - "compress" History compact when switching models',
  '',
  '   Input element types:',
  '   - { "type": "text", "text": "..." }      Text (user input, tool results, and system prompt segments are all text)',
  '   - { "type": "file", "filename", "mimeType", "data": "base64" } Attachment',
  '',
  '## Sessions and Events',
  '- First request (without providerSessionId) creates a session; the first event: message frame must return providerSessionId.',
  '- Subsequent requests carry providerSessionId to continue.',
  '- event: message  data: { "output": ["incremental text"], "think": "optional thinking", "providerSessionId": "first frame/change only" }',
  '- event: done     data: { "finishReason": "stop", "usage": { "input_tokens", "output_tokens", "total_tokens" } }',
  '- event: error    data: { "code": "...", "message": "..." }',
  '- The server must maintain the model context for each cuckSessionId/providerSessionId.',
  '',
  '## History Compact (type: "compress")',
  '- When switching models, Cuckoo will send a type: "compress" request without providerSessionId.',
  '- input is the compacted history: one text element per message, with text starting with "User:", "Assistant:", or "Tool:".',
  '- Please use this content to rebuild context for the new model and return a new providerSessionId; the returned body will be displayed to the user.',
  '- Tool results involving edit/deleteFile are retained; other tool results are replaced with placeholder text.',
  '',
  '## Other Requirements',
  '- Idempotency: Record requestId, and return idempotency_conflict for duplicate requests.',
  '- Error codes: authentication_required / provider_unavailable / rate_limit_exceeded / invalid_request / request_timeout / idempotency_conflict / internal_error.',
  '- Supports multi-session concurrency, with states isolated per session.',
  '- Provides startup instructions and a curl self-test script.',
  '',
  'For the complete protocol definition, see the repository docs/protocols/cuko-api-v1.md. Please directly output fully runnable code and running instructions.',
].join('\n');

const panelStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '820px',
  maxHeight: '86vh',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  background: 'var(--ck-bg)',
  color: 'var(--ck-text)',
  border: '1px solid var(--ck-border)',
  borderRadius: '12px',
  padding: '20px',
  boxShadow: '0 12px 48px rgba(0,0,0,.35)',
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '13px',
  fontWeight: 600,
  color: 'var(--ck-text)',
  marginBottom: '6px',
};

const mutedStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--ck-text-2)',
  lineHeight: 1.7,
};

const codeBlockStyle: React.CSSProperties = {
  margin: 0,
  overflow: 'auto',
  padding: '12px',
  borderRadius: '8px',
  border: '1px solid var(--ck-border)',
  background: 'var(--ck-bg-2)',
  color: 'var(--ck-text-2)',
  fontSize: '11.5px',
  lineHeight: 1.65,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
};

const copyButtonStyle: React.CSSProperties = {
  height: '28px',
  padding: '0 12px',
  fontSize: '12px',
  borderRadius: '6px',
  border: '1px solid var(--ck-border)',
  background: 'transparent',
  color: 'var(--ck-text)',
  cursor: 'pointer',
  flex: '0 0 auto',
};

export function CukoIntegrationDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'guide' | 'doc'>('guide');
  const [copied, setCopied] = useState(false);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copyText = async (text: string, onDone: (v: boolean) => void) => {
    setError('');
    try {
      await navigator.clipboard.writeText(text);
      onDone(true);
      setTimeout(() => onDone(false), 1500);
    } catch {
      setError('Copy failed, please select text manually');
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9500,
        background: 'rgba(0,0,0,.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="How to Integrate Cuko API" style={panelStyle}>
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--ck-text)' }}>How to Integrate Cuko API</div>
          <div style={{ ...mutedStyle, marginTop: '4px' }}>
            Cuko connects to <b>Stateful Provider</b>: Context is maintained by your server, and Cuckoo is only responsible for sending incremental input and displaying streaming results.
          </div>
        </div>

        <div style={{ display: 'flex', gap: '4px', background: 'var(--ck-bg-3)', borderRadius: '8px', padding: '4px', alignSelf: 'flex-start' }}>
          {[
            { key: 'guide' as const, label: 'Integration Guide' },
            { key: 'doc' as const, label: 'API Documentation' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '12.5px',
                background: tab === item.key ? 'var(--ck-bg)' : 'transparent',
                color: tab === item.key ? 'var(--ck-text)' : 'var(--ck-text-2)',
                fontWeight: tab === item.key ? 600 : 400,
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '14px', paddingRight: '4px' }}>
          {tab === 'guide' ? (
            <>
              <div>
                <div style={sectionTitleStyle}>Three-Step Integration</div>
                <ol style={{ ...mutedStyle, margin: 0, paddingLeft: '18px' }}>
                  <li>Implement <code>GET /v1/models</code> and <code>POST /v1/responses</code>(SSE) interfaces;</li>
                  <li>Start the service and confirm the listen address (example:{' '}<code>http://127.0.0.1:3000</code>）；</li>
                  <li>Return to this page -{'>'} "Add Model Provider" -{'>'} Enter API address -{'>'} "Fetch Available Models" -{'>'} Save.</li>
                </ol>
              </div>

              <div>
                <div style={sectionTitleStyle}>API Overview</div>
                <div style={mutedStyle}>
                  <div>· First request does not include <code>providerSessionId</code>, the server must return it in the first frame; subsequent requests include it to continue the session.</div>
                  <div>· The outer request <code>type</code> distinguishes sources:{' '}<code>user</code>(user input),{' '}<code>tool</code>(tool result),{' '}<code>compress</code>(history compact);<code>input</code> elements are uniformly <code>text</code> / <code>file</code>。</div>
                  <div>· Switching models sends a <code>type: "compress"</code> history compact request to rebuild the context for the new model.</div>
                  <div>· Events:{' '}<code>event: message</code> / <code>event: done</code>(with usage) / <code>event: error</code>。</div>
                  <div>· For the complete protocol, see the "API Documentation" tab (source file <code>docs/protocols/cuko-api-v1.md</code>）。</div>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <div style={sectionTitleStyle}>Development prompt for AI</div>
                  <button type="button" onClick={() => copyText(CUKO_AI_PROMPT, setCopied)} style={copyButtonStyle}>
                    {copied ? 'Copied' : 'Copy prompt'}
                  </button>
                </div>
                <pre style={{ ...codeBlockStyle, maxHeight: '34vh' }}>{CUKO_AI_PROMPT}</pre>
                {error && <div style={{ color: 'var(--ck-danger)', fontSize: '12px', marginTop: '4px' }}>{error}</div>}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minHeight: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={sectionTitleStyle}>Cuko API v1 Interface Documentation</div>
                <button type="button" onClick={() => copyText(CUKO_PROTOCOL_DOC, setCopiedDoc)} style={copyButtonStyle}>
                  {copiedDoc ? 'Copied' : 'Copy documentation'}
                </button>
              </div>
              <div style={mutedStyle}>From repository docs/protocols/cuko-api-v1.md (inlined at build time, updated with documentation).</div>
              <pre style={{ ...codeBlockStyle, maxHeight: '52vh', minHeight: '38vh' }}>{CUKO_PROTOCOL_DOC}</pre>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            type="button"
            className="ck-btn ck-btn-ghost"
            style={{ flex: '0 0 auto', width: 'auto', height: '32px', padding: '0 16px', marginLeft: 'auto' }}
            onClick={onClose}
          >
            Off
          </button>
        </div>
      </div>
    </div>
  );
}
