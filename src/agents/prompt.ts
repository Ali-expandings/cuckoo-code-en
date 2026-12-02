/**
 * 生成系统提示词里的「可用子代理」章节
 *
 * 渐进式披露：只展示 name + description，让主对话知道有哪些代理可委派。
 * 主对话通过 runAgent(name, task) 调用（工具描述里说明用法）。
 */
import type { AgentMeta } from './types.js';

/** 拼单条代理的展示文本 */
function formatAgentLine(a: AgentMeta): string {
  return '- ' + a.name + '：' + a.description;
}

/**
 * 生成「可用子代理」章节。无代理时返回空串（不占用提示词）。
 * @param agents 代理列表
 */
export function buildAgentsSection(agents: AgentMeta[]): string {
  const list = agents || [];
  if (list.length === 0) return '';
  const lines: string[] = [];
  lines.push('## Available subagents (Agents)');
  lines.push('');
  lines.push('When a task is suitable for delegation, use runAgent(name, task) to assign it to the corresponding subagent;');
  lines.push('Subagents complete in an independent context and return only the result summary to you.');
  lines.push('Suitable for delegation: large-scale search/analysis, independent subtasks, to avoid polluting the current context.');
  lines.push('');
  for (const a of list) lines.push(formatAgentLine(a));
  lines.push('');
  return lines.join('\n');
}
