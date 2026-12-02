import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 17,
    category: 'MCP',
    name: 'mcpListServers',
    doc: 'List configured MCP servers (enabled/connection status, tool count); call before using MCP.',
    params: '',
    returns: 'Promise<string>',
  },
  {
    order: 18,
    category: 'MCP',
    name: 'mcpGetTools',
    doc: 'View tools and parameters of the specified MCP server; confirm before calling mcpCall.',
    params: 'serverName: string',
    returns: 'Promise<string>',
  },
];

/**
 * MCP 查询工具 - 列出已配置的 MCP server
 */
class McpListServersTool extends Tool {
  constructor() {
    super(
      'mcpListServers',
      'List all configured MCP servers (including enabled status, connection status, and tool count)',
      {
        type: 'object',
        properties: {},
        required: []
      },
      'mcpListServers()'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const projectDir = (params && params.projectDir) || null;
    const windowId = (params && typeof params.currentWindowId === 'number') ? params.currentWindowId : null;
    try {
      // 惰性加载 MCP client（避免 tools 模块加载期依赖 electron）
      const mcpClient = await import('../../mcp/client.js');
      const servers = mcpClient.listConfiguredServers(projectDir);
      if (servers.length === 0) {
        return ToolResult.success('No MCP servers are currently configured.');
      }
      const lines: string[] = [];
      for (const s of servers) {
        const status = !s.enabled ? 'Disabled' : (s.connected ? 'Connected' : 'Not connected');
        lines.push('- ' + s.name + ' [' + (s.source || 'user') + '/' + s.type + '] ' + status + ', tool count: ' + s.toolCount);
        if (s.connected) {
          try {
            const serverTools = await mcpClient.getToolsByServer(s.name, projectDir, windowId);
            for (const t of serverTools) lines.push('  - ' + t.name);
          } catch (_) {}
        }
      }
      return ToolResult.success(lines.join('\n'));
    } catch (err: any) {
      return ToolResult.error('Failed to get MCP server list: ' + (err.message || String(err)));
    }
  }
}

/**
 * MCP 查询工具 - 查看指定 server 的工具列表
 */
class McpGetToolsTool extends Tool {
  constructor() {
    super(
      'mcpGetTools',
      'View the list of tools provided by the specified MCP server (including descriptions and parameters)',
      {
        type: 'object',
        properties: {
          server: { type: 'string', description: 'MCP server name' }
        },
        required: ['server']
      },
      'mcpGetTools(serverName)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { server, projectDir, currentWindowId } = params;
    if (!server || typeof server !== 'string') {
      return ToolResult.error('server cannot be empty');
    }
    const winId = typeof currentWindowId === 'number' ? currentWindowId : null;
    try {
      // 惰性加载 MCP client（避免 tools 模块加载期依赖 electron）
      const mcpClient = await import('../../mcp/client.js');
      const tools = await mcpClient.getToolsByServer(server, projectDir || null, winId);
      if (tools.length === 0) {
        return ToolResult.success('server "' + server + '" provided no tools.');
      }
      const lines = tools.map((t: any) => {
        let line = '- **' + t.name + '**' + (t.description ? ' - ' + t.description : '');
        const schema = t.inputSchema && t.inputSchema.properties;
        if (schema && Object.keys(schema).length > 0) {
          const props = Object.entries(schema).map(([k, v]: [string, any]) => {
            return k + ': ' + (v.type || 'any') + (v.description ? ' (' + v.description + ')' : '');
          });
          line += '\n  args: ' + props.join(', ');
        }
        return line;
      });
      return ToolResult.success(server + ' tool list:\n\n' + lines.join('\n'));
    } catch (err: any) {
      return ToolResult.error('Failed to get tool list for "' + server + '": ' + (err.message || String(err)));
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.mcpListServers / globalThis.mcpGetTools。 */
export function bootstrap(__call: any): void {
  (globalThis as any).mcpListServers = async function () {
    return await __call('mcpListServers', {});
  };
  (globalThis as any).mcpGetTools = async function (serverName: any) {
    return await __call('mcpGetTools', { server: serverName });
  };
}

export { McpListServersTool, McpGetToolsTool };
