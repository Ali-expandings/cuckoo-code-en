/**
 * MCP 管理浮动面板：列表渲染、配置加载/保存、打开/关闭
 * 由 events.ts 拆分而来（P4.5），逻辑保持不变。
 */
import { showToast, showConfirmDialog } from '../panel.js';

/** 加载配置到 JSON 框（只显示用户级，不混项目级） */
async function loadMcpConfigToJson() {
  const res = await (window as any).electronAPI.listMcpServers({ scope: 'user' });
  const servers = res && res.success ? res.servers : [];
  // 转成主流 mcpServers 格式
  const mcpServers: Record<string, any> = {};
  for (const s of servers) {
    const def: any = {};
    if (s.type === 'http') {
      if (s.url) def.url = s.url;
      if (s.headers) def.headers = s.headers;
    } else {
      if (s.command) def.command = s.command;
      if (s.args && s.args.length) def.args = s.args;
      if (s.env) def.env = s.env;
    }
    mcpServers[s.name] = def;
  }
  const jsonInput = document.getElementById('cuckoo-mcp-json');
  if (jsonInput) (jsonInput as any).value = JSON.stringify({ mcpServers }, null, 2);
}

/** 渲染 MCP server 列表 */
async function renderMcpList() {
  const list = document.getElementById('cuckoo-mcp-list');
  if (!list) return;
  try {
    const res = await (window as any).electronAPI.listMcpServers();
    const servers = res && res.success ? res.servers : [];
    if (!servers || servers.length === 0) {
      list.innerHTML = '<div class="cuckoo-session-empty">No MCP servers</div>';
      return;
    }
    list.innerHTML = servers.map((s: any) => {
      const status = s.connected ? 'Connected' : (s.enabled ? 'Not connected' : 'Disabled');
      const statusColor = s.connected ? '#4ade80' : (s.enabled ? '#ffc107' : '#5d6280');
      // 来源标记：项目级 / 用户级
      const srcLabel = s.source === 'project' ? 'Project' : 'User';
      const srcColor = s.source === 'project' ? '#8b93ff' : '#5d6280';
      return '<div class="cuckoo-window-item cuckoo-mcp-item" data-mcp-name="' + s.name + '">' +
        '<span class="cuckoo-window-name">' + s.name + '</span>' +
        '<span style="font-size:10px;padding:1px 5px;border-radius:4px;background:' + srcColor + '33;color:' + srcColor + ';flex-shrink:0;margin-left:6px;">' + srcLabel + '</span>' +
        '<span class="cuckoo-mcp-dot" style="width:8px;height:8px;border-radius:50%;background:' + statusColor + ';flex-shrink:0;margin-left:auto;" title="' + status + '"></span>' +
      '</div>';
    }).join('');

    list.querySelectorAll('.cuckoo-mcp-item').forEach(el => {
      el.addEventListener('click', async () => {
        const name = (el as any).dataset.mcpName;
        const server = servers.find((s: any) => s.name === name);
        if (!server) return;

        // 点击后立即显示 loading
        const dot = el.querySelector('.cuckoo-mcp-dot');
        if (dot) (dot as any).style.background = '#ffc107';
        (el as any).style.pointerEvents = 'none';

        try {
          if (server.connected || server.enabled) {
            // 已连接或已启用 → 断开/禁用
            await (window as any).electronAPI.disableMcpServer(name);
            showToast('Disconnected ' + name, 2000);
          } else {
            // 未启用 → 连接
            await (window as any).electronAPI.enableMcpServer(name);
            showToast('Connected ' + name, 2000);
          }
          await renderMcpList();
          await loadMcpConfigToJson();
        } catch (err: any) {
          showToast('Operation failed: ' + (err.message || err), 3000);
          await renderMcpList();
        }
      });
    });
  } catch (err) {
    list.innerHTML = '<div class="cuckoo-session-empty">Failed to load</div>';
  }
}

/** 打开 MCP 管理面板 */
function openMcpManager() {
  const panel = document.getElementById('cuckoo-mcp-manager');
  if (panel) {
    panel.classList.remove('cuckoo-hidden');
    renderMcpList();
    loadMcpConfigToJson();
  }
}

/** 关闭 MCP 管理面板 */
function closeMcpManager() {
  const panel = document.getElementById('cuckoo-mcp-manager');
  if (panel) panel.classList.add('cuckoo-hidden');
}

/**
 * 保存 MCP 配置（校验 → 删除旧 server → upsert → 询问是否通知 AI）
 * @param sendToChat 发送消息到聊天的函数（由 events 注入，避免跨层依赖）
 */
async function handleMcpSave(sendToChat: any) {
  const jsonInput = document.getElementById('cuckoo-mcp-json');
  if (!jsonInput || !(jsonInput as any).value.trim()) {
    showToast('Please enter a configuration', 3000);
    return;
  }
  try {
    const parsed = JSON.parse((jsonInput as any).value);
    if (!parsed.mcpServers || typeof parsed.mcpServers !== 'object') {
      showToast('Invalid config format: an mcpServers object is required', 3000);
      return;
    }

    // 校验每个 server 定义是否完整合法（发现错误立即中止，不删旧配置、不覆盖编辑框）
    for (const [name, def] of Object.entries(parsed.mcpServers) as [string, any][]) {
      if (!def || typeof def !== 'object' || Array.isArray(def)) {
        showToast('Configuration error: definition of server "' + name + '" must be an object', 4000);
        return;
      }
      const hasUrl = def.url !== undefined;
      const hasCommand = def.command !== undefined;
      if (hasUrl) {
        if (typeof def.url !== 'string' || !def.url.trim()) {
          showToast('Configuration error: url of server "' + name + '" must be a non-empty string', 4000);
          return;
        }
        if (hasCommand) {
          showToast('Configuration error: server "' + name + '" cannot specify both url and command', 4000);
          return;
        }
      } else if (hasCommand) {
        if (typeof def.command !== 'string' || !def.command.trim()) {
          showToast('Configuration error: command of server "' + name + '" must be a non-empty string', 4000);
          return;
        }
      } else {
        showToast('Configuration error: server "' + name + '" is missing command or url', 4000);
        return;
      }
      if (def.args !== undefined && !Array.isArray(def.args)) {
        showToast('Configuration error: args of server "' + name + '" must be an array', 4000);
        return;
      }
      if (def.env !== undefined && (typeof def.env !== 'object' || def.env === null || Array.isArray(def.env))) {
        showToast('Configuration error: env of server "' + name + '" must be an object', 4000);
        return;
      }
      if (def.headers !== undefined && (typeof def.headers !== 'object' || def.headers === null || Array.isArray(def.headers))) {
        showToast('Configuration error: headers of server "' + name + '" must be an object', 4000);
        return;
      }
    }

    // 先删除 JSON 里不存在的旧 server（只针对用户级，避免误删项目级）
    const oldRes = await (window as any).electronAPI.listMcpServers({ scope: 'user' });
    const oldServers = (oldRes && oldRes.success && oldRes.servers) || [];
    const newNames = new Set(Object.keys(parsed.mcpServers));
    for (const old of oldServers) {
      if (!newNames.has(old.name)) {
        await (window as any).electronAPI.removeMcpServer(old.name);
      }
    }

    // 逐个 upsert 新配置
    for (const [name, def] of Object.entries(parsed.mcpServers) as [string, any][]) {
      const server = {
        name,
        type: def && def.url ? 'http' : 'stdio',
        command: def && def.command,
        args: def && def.args || [],
        url: def && def.url,
        headers: def && def.headers,
        env: def && def.env,
      };
      await (window as any).electronAPI.upsertMcpServer(server);
    }
    showToast('Configuration saved', 2200);
    await renderMcpList();
    await loadMcpConfigToJson();
    // 询问用户是否将 MCP 更新通知发给 AI（不自动发送）
    try {
      const confirmed = await showConfirmDialog(
        'MCP configuration saved.\n\nTell the AI that the config changed?\n(Make sure the AI is not busy with something else right now.)',
        { okText: 'Send', showCancel: true, cancelText: 'Cancel' }
      );
      if (!confirmed) return;

      const res = await (window as any).electronAPI.getMcpTools();
      const tools = res && res.success ? res.tools : [];
      const serverNames = Array.from(new Set(tools.map((t: any) => t.server)));
      let msg = '[MCP configuration updated]\n\n';
      if (serverNames.length === 0) {
        msg += 'There are currently no connected MCP servers.';
      } else {
        msg += 'Available MCP servers:' + serverNames.join('、') + '。\n';
        msg += 'When you need them, call mcpListServers() for an overview or mcpGetTools(serverName) for a specific server\'s tools.';
      }
      sendToChat(msg, 'MCP info', 300);
    } catch (err: any) {
      console.error('[Cuckoo Code] Failed to send MCP info:', err);
    }
  } catch (err: any) {
    showToast('Save failed: ' + (err.message || err), 3000);
  }
}

export { loadMcpConfigToJson, renderMcpList, openMcpManager, closeMcpManager, handleMcpSave };
