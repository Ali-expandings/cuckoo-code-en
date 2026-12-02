/**
 * [261109-8ms69z-cuko-api] 切换模型确认弹窗
 * 此文件属于 Cuko API 独立工作窗口需求，详细设计见：
 * docs/requirements/261109-8ms69z-cuko-api.md
 *
 * 有历史消息时切模型，需要把历史对话发给新模型重建上下文，
 * 这些 token 对新模型都是未命中缓存的，先让用户确认。
 */
import React, { useEffect, useState } from 'react';

export interface ModelSwitchDialogProps {
  targetLabel: string;
  messageCount: number;
  onCancel: () => void;
  /** 抛错会在弹窗里内联展示 */
  onConfirm: () => Promise<void>;
}

export const ModelSwitchDialog: React.FC<ModelSwitchDialogProps> = ({
  targetLabel,
  messageCount,
  onCancel,
  onConfirm,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (e: any) {
      setError(e?.message || 'Switch failed, please retry');
      setBusy(false);
    }
  };

  return (
    <div
      className="text-foreground fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Switch Model"
        className="bg-background w-full max-w-md rounded-xl border p-5 shadow-xl"
      >
        <h2 className="text-sm font-medium">Switch Model</h2>
        <p className="text-muted-foreground mt-1 text-xs">
          About to switch to "{targetLabel}」
        </p>

        <div className="border-border/60 bg-muted/20 mt-3 rounded-lg border p-3 text-xs leading-relaxed">
          <p>
            Current session already has <span className="text-foreground font-medium">{messageCount}</span> messages.
            After switching, the system will send the conversation history to the new model to rebuild the context.
          </p>
          <p className="mt-2">
            These contents are all{' '}<span className="text-foreground font-medium">uncached tokens</span>{' '}for the new model,
            which may consume more resources (AI thinking content and some tool execution results will be omitted).
          </p>
        </div>

        {error && <p className="text-destructive mt-2 text-xs">{error}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="border-border text-foreground hover:bg-muted h-8 rounded-md border bg-transparent px-3 text-xs transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className="bg-primary text-primary-foreground hover:bg-primary/90 h-8 rounded-md px-3 text-xs transition-colors disabled:opacity-50"
          >
            {busy ? 'Synchronizing history...' : 'Confirm switch'}
          </button>
        </div>
      </div>
    </div>
  );
};
