import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { windowManager } from './browser-window-manager.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 13,
    category: 'WebFetch',
    name: 'openBrowserWindow',
    doc: 'Open an Electron browser window and return windowId; subsequently use injectJS(windowId, code) to control the page. Custom id can be passed for easy management.',
    params: 'url: string, options?: { id?: string; width?: number; height?: number }',
    returns: 'Promise<any>',
  },
];

class OpenBrowserWindowTool extends Tool {
  constructor() {
    super(
      'openBrowserWindow',
      'Open an Electron browser window and return { windowId, message }; pass the returned windowId to injectJS(windowId, code) to inject JS for debugging',
      {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The URL to open' },
          id: { type: 'string', description: 'Custom window ID (optional); generated automatically when omitted' },
          width: { type: 'number', description: 'Window width in pixels, defaults to 1200' },
          height: { type: 'number', description: 'Window height in pixels, defaults to 800' }
        },
        required: ['url'],
        additionalProperties: false
      },
      'openBrowserWindow(url, options?)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { url, id, width, height } = params;
    const options: { width?: number; height?: number } = {};
    if (width) options.width = width;
    if (height) options.height = height;
    const windowId = windowManager.openWindow(id || null, url, options);
    return ToolResult.success({ windowId, message: `Window opened, ID: ${windowId}, URL: ${url}` });
  }
}

/** JsRunner 沙箱注入：定义 globalThis.openBrowserWindow。 */
export function bootstrap(__call: any): void {
  (globalThis as any).openBrowserWindow = async function (url: any, options: any) {
    options = options || {};
    return await __call('openBrowserWindow', {
      url: url,
      id: options.id,
      width: options.width,
      height: options.height,
    });
  };
}

export { OpenBrowserWindowTool };
