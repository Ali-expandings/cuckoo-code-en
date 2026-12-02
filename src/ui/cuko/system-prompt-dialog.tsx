/**
 * [261109-8ms69z-cuko-api] 查看会话首轮注入的系统提示词
 * 此文件属于 Cuko API 独立工作窗口需求，详细设计见：
 * docs/requirements/261109-8ms69z-cuko-api.md
 */
import React, { useEffect, useState } from 'react';

export interface SystemPromptDialogProps {
  sessionId: string;
  sessionTitle: string;
  onClose: () => void;
}

export const SystemPromptDialog: React.FC<SystemPromptDialogProps> = ({
  sessionId,
  sessionTitle,
  onClose,
}) => {
  const [prompt, setPrompt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const api = (window as any).cukoAPI;
    Promise.resolve(api?.getSystemPrompt?.(sessionId))
      .then((r: any) => {
        if (cancelled) return;
        if (r && r.success) setPrompt(r.prompt || '');
        else setError(r?.error || 'Failed to read');
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message || 'Failed to read');
      });
    return () => { cancelled = true; };
  }, [sessionId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async () => {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Copy failed, please select text manually');
    }
  };

  return (
    <div
      className="text-foreground fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="System prompt"
        className="bg-background flex max-h-[80vh] w-full max-w-3xl flex-col rounded-xl border p-5 shadow-xl"
      >
        <h2 className="text-sm font-medium">System prompt</h2>
        <p className="text-muted-foreground mt-1 truncate text-xs" title={sessionTitle}>
          Provider session ID for session "{sessionTitle}" full prompt injected in the first round
        </p>

        <div className="bg-muted/20 mt-3 min-h-[120px] flex-1 overflow-auto rounded-lg border p-3">
          {error ? (
            <p className="text-destructive text-xs">{error}</p>
          ) : prompt === null ? (
            <p className="text-muted-foreground text-xs">Loading...</p>
          ) : prompt ? (
            <pre className="font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">{prompt}</pre>
          ) : (
            <p className="text-muted-foreground text-xs leading-relaxed">
              No system prompt has been injected into this session yet. It is only injected on the "first conversation + bound workspace";
              if no workspace is selected in the first round, or if the session is continued from the Provider side, this will be empty.
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-muted-foreground/70 text-xs">{prompt ? prompt.length + ' chars' : ''}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={copy}
              disabled={!prompt}
              className="border-border text-foreground hover:bg-muted h-8 rounded-md border bg-transparent px-3 text-xs transition-colors disabled:opacity-50"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="bg-primary text-primary-foreground hover:bg-primary/90 h-8 rounded-md px-3 text-xs transition-colors"
            >
              Off
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
