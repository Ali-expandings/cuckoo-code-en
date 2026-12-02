import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 16,
    category: 'MCP',
    name: 'mcpCall',
    doc: 'Call MCP server tools; query available capabilities first using mcpListServers / mcpGetTools before use.',
    params: 'server: string, tool: string, args?: Record<string, unknown>',
    returns: 'Promise<string>',
  },
];

/**
 * MCP 调用工具 - 让 AI 通过 mcpCall 调用外部 MCP server 的工具。
 */
class McpCallTool extends Tool {
  constructor() {
    super(
      'mcpCall',
      'Call a tool provided by an MCP server. Pass the server name, the tool name and the arguments.',
      {
        type: 'object',
        properties: {
          server: { type: 'string', description: 'MCP server name' },
          tool: { type: 'string', description: 'Name of the tool to call' },
          args: { type: 'object', description: 'Tool arguments object' }
        },
        required: ['server', 'tool'],
        additionalProperties: false
      },
      'mcpCall(server, tool, args)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { server, tool, args, projectDir, currentWindowId } = params;
    try {
      if (!server || typeof server !== 'string') {
        return ToolResult.error('server cannot be empty');
      }
      if (!tool || typeof tool !== 'string') {
        return ToolResult.error('tool cannot be empty');
      }
      const winId = typeof currentWindowId === 'number' ? currentWindowId : null;
      // 惰性加载 MCP client（避免 tools 模块加载期依赖 electron）
      const mcpClient = await import('../../mcp/client.js');
      const result = await mcpClient.callMcpTool(server, tool, args || {}, projectDir || null, winId);

      // 提取纯文本内容
      const content = result.content || [];
      let text = '';
      let hasNonText = false;
      for (const item of content) {
        if (item && item.type === 'text' && typeof item.text === 'string') {
          text += (text ? '\n' : '') + item.text;
        } else if (item) {
          hasNonText = true;
        }
      }

      if (result.isError) {
        // 错误友好化：把错误信息作为失败返回
        const errText = text || 'The MCP tool returned an error';
        return ToolResult.error(server + '.' + tool + ': ' + errText);
      }

      // 成功：返回纯文本，若有非文本内容则附带提示
      return ToolResult.success(text);
    } catch (err: any) {
      return ToolResult.error('MCP call failed: ' + (err.message || String(err)));
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.mcpCall。 */
export function bootstrap(__call: any): void {
  (globalThis as any).mcpCall = async function (server: any, tool: any, args: any) {
    return await __call('mcpCall', { server: server, tool: tool, args: args || {} });
  };
}

export { McpCallTool };
