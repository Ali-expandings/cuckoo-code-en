import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';

// ========== D12：API 契约元数据 ==========
export const apiMetas: ToolApiMeta[] = [];

/** 设置当前会话标题的实现（由 app 层注入，避免 tools → app 反向依赖） */
export type SessionTitleSetter = (args: { windowId: number; title: string }) => Promise<{ success: boolean; error?: string }>;

let _setter: SessionTitleSetter | null = null;

/** 由 app 层注入 */
export function injectSessionTitleSetter(fn: SessionTitleSetter): void {
  _setter = fn;
}

class NameConversationTool extends Tool {
  constructor() {
    super(
      'nameConversation',
      'Give the current conversation a short title for easy identification in the workspace list.',
      {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Conversation title (short, recommended under 20 characters)' },
        },
        required: ['title'],
        additionalProperties: false,
      },
      'nameConversation(title)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { title, currentWindowId } = params;
    if (typeof currentWindowId !== 'number') return ToolResult.error('Missing window context');
    const t = String(title || '').trim();
    if (!t) return ToolResult.error('Title is empty');
    if (!_setter) return ToolResult.error('Conversation title setter not initialized');
    try {
      const r = await _setter({ windowId: currentWindowId, title: t });
      if (!r || !r.success) return ToolResult.error((r && r.error) || 'Settings failed');
      return ToolResult.success({ message: 'Conversation has been named:' + t });
    } catch (err: any) {
      return ToolResult.error('Failed to set conversation title: ' + err.message);
    }
  }
}

/** JsRunner 沙箱注入 */
export function bootstrap(__call: any): void {
  (globalThis as any).nameConversation = async function (title: any) {
    return await __call('nameConversation', { title: title });
  };
}

export { NameConversationTool };
