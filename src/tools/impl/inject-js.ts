import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { windowManager } from './browser-window-manager.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 14,
    category: 'WebFetch',
    name: 'injectJS',
    doc: 'Inject JS into the specified window and return execution results (supports expressions or async function bodies, top-level await available); throws an exception on execution error.',
    params: 'windowId: string, code: string',
    returns: 'Promise<any>',
  },
];

class InjectJSTool extends Tool {
  constructor() {
    super(
      'injectJS',
      'Inject JS into a window and return the result (the code is wrapped as async, so await and return are supported)',
      {
        type: 'object',
        properties: {
          windowId: { type: 'string', description: 'Target window ID' },
          code: { type: 'string', description: 'The JS to inject (await/return supported; the return value is passed back to the AI)' }
        },
        required: ['windowId', 'code'],
        additionalProperties: false
      },
      'injectJS(windowId, code)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { windowId, code } = params;
    const result = await windowManager.injectJS(windowId, code);
    return ToolResult.success(result);
  }
}

/** JsRunner 沙箱注入：定义 globalThis.injectJS。 */
export function bootstrap(__call: any): void {
  (globalThis as any).injectJS = async function (windowId: any, code: any) {
    return await __call('injectJS', { windowId: windowId, code: code });
  };
}

export { InjectJSTool };
