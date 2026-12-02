/**
 * goalDone 工具 —— 目标模式的显式结束动作
 *
 * AI 在 /goal 目标全部完成后调用本工具，主进程直接向该窗口的 harness 视图
 * 推送 goal-done 事件收束目标。取代旧版"回复末尾输出 [[GOAL_DONE]] 文本标记"
 * 的约定——文本标记靠模型自律，漏输出则目标永不收束，只能靠无进展兜底停表。
 */
import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';

/**
 * 推送"目标完成"事件到该窗口的 harness 视图（由 app 层注入，避免 tools → app 的反向依赖）。
 * @returns { success, error? }
 */
export type GoalDonePusher = (windowId: number) => { success: boolean; error?: string };

let _pushGoalDone: GoalDonePusher | null = null;

/** 由 app 层注入实现 */
export function injectGoalDonePusher(fn: GoalDonePusher): void {
  _pushGoalDone = fn;
}

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 9.5,
    category: 'Task management',
    name: 'goalDone',
    doc: 'Declare that the /goal automated multi-round task has been fully completed and end the advancement; call only when all requirements of the goal are truly completed, summarize in the main text before calling. Do not call in ordinary conversation.',
    params: '',
    returns: 'Promise<string>',
  },
];

class GoalDoneTool extends Tool {
  constructor() {
    super(
      'goalDone',
      'Declare that the current goal (automated multi-round task set by /goal) has been fully completed, and end the automatic advancement of the goal. Call only when all requirements of the goal are truly completed; give a completion summary in the main text before calling. Do not call this tool in non-goal mode ordinary conversations.',
      {
        type: 'object',
        properties: {},
        additionalProperties: false
      },
      'goalDone()'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { currentWindowId, windowId } = params || {};
    const targetWindowId = currentWindowId !== undefined && currentWindowId !== null ? currentWindowId : windowId;
    if (targetWindowId === undefined || targetWindowId === null) {
      return ToolResult.error('Missing window context, unable to locate current conversation window');
    }
    if (!_pushGoalDone) return ToolResult.error('Goal completion pusher not initialized');
    const r = _pushGoalDone(targetWindowId);
    if (!r || !r.success) {
      return ToolResult.error(r && r.error ? r.error : 'Failed to push goal completion event');
    }
    console.log('[GoalDoneTool] AI has declared goal completion (window ' + targetWindowId + '）');
    return ToolResult.success({ message: 'Goal completed, automatic advancement ended.' });
  }
}

/** JsRunner 沙箱注入：定义 globalThis.goalDone。 */
export function bootstrap(__call: any): void {
  (globalThis as any).goalDone = async function () {
    return await __call('goalDone', {});
  };
}

export { GoalDoneTool };
