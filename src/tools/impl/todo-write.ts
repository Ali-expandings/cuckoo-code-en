import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 9,
    category: 'Task management',
    name: 'todoWrite',
    types: [
      '/** Todo item status */',
      "type TodoStatus = 'pending' | 'in_progress' | 'completed';",
      '',
      '/** todo item */',
      'interface TodoItem {',
      '  /** Task content, short imperative sentence */',
      '  content: string;',
      '  /** pending | in_progress | completed */',
      '  status: TodoStatus;',
      '}',
    ].join('\n'),
    doc: 'Record and update the structured task list of the current work: send the full list and replace the old list each time, at most one in_progress; mark as completed immediately upon completion, and simple single-step tasks can be skipped.',
    params: 'todos: TodoItem[]',
    returns: 'Promise<string>',
  },
];

// 对齐 dsh STATUSES
const STATUSES = ['pending', 'in_progress', 'completed'];

interface TodoItem {
  content: string;
  status: string;
}

interface TodoCounts {
  pending: number;
  inProgress: number;
  completed: number;
}

/**
 * 对齐 dsh toTodoList：校验并规范化 todo 列表。
 * - content trim 后非空
 * - content 不重复
 * - 串行模式：最多一条 in_progress
 */
function parseTodoList(todos: any, allowParallelInProgress: boolean): TodoItem[] {
  if (!Array.isArray(todos)) {
    throw new Error('todos must be an array');
  }
  const result: TodoItem[] = [];
  const seen = new Set<string>();
  let active = 0;
  for (const item of todos) {
    if (typeof item !== 'object' || item === null) {
      throw new Error('invalid todo: item must be an object');
    }
    const content = String(item.content || '').trim();
    if (content.length === 0) {
      throw new Error('invalid todo: content must be a non-empty string');
    }
    if (seen.has(content)) {
      throw new Error('invalid todos: duplicate content ' + JSON.stringify(content));
    }
    seen.add(content);
    if (!STATUSES.includes(item.status)) {
      throw new Error('invalid todo status: ' + item.status + ' (expected pending/in_progress/completed)');
    }
    if (item.status === 'in_progress') active++;
    result.push({ content, status: item.status });
  }
  if (!allowParallelInProgress && active > 1) {
    throw new Error('invalid todos: at most one task may be in_progress (got ' + active + ')');
  }
  return result;
}

/**
 * 对齐 dsh render：返回统计确认消息。
 */
function formatTodoOutput(counts: TodoCounts): string {
  return 'Updated todo list: ' + counts.pending + ' pending, ' + counts.inProgress + ' in progress, ' + counts.completed + ' completed.';
}

/**
 * todo_write 工具 - 仿照 dsh 的 todo_write。
 * 全量替换待办列表。串行模式：最多一条 in_progress。
 */
class TodoWriteTool extends Tool {
  constructor() {
    super(
      'todoWrite',
      'Record and update a structured task list for the current work. Send the complete list every time; it replaces the previous one (no partial updates). Use it to plan multi-step work and show progress.',
      {
        type: 'object',
        properties: {
          todos: {
            type: 'array',
            description: 'The complete task list, replacing any previous list.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                content: {
                  type: 'string',
                  description: 'Task content, a short imperative phrase'
                },
                status: {
                  type: 'string',
                  enum: ['pending', 'in_progress', 'completed'],
                  description: 'pending (not started) | in_progress (running) | completed (done)'
                }
              },
              required: ['content', 'status']
            }
          }
        },
        required: ['todos'],
        additionalProperties: false
      },
      'todoWrite(todos)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { todos, projectDir } = params;

    try {
      // 串行模式：allowParallelInProgress = false
      const list = parseTodoList(todos, false);

      const count = (status: string) => list.filter(t => t.status === status).length;
      const counts: TodoCounts = {
        pending: count('pending'),
        inProgress: count('in_progress'),
        completed: count('completed'),
      };

      // 无持久化，仅在内存中短暂存储（可选）
      if (!(globalThis as any).__cuckooTodos) (globalThis as any).__cuckooTodos = [];
      (globalThis as any).__cuckooTodos = list;

      console.log('[TodoWriteTool] Todo list updated:', JSON.stringify(counts));
      return ToolResult.success(formatTodoOutput(counts));
    } catch (err: any) {
      return ToolResult.error('Failed to update the todo list: ' + err.message);
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.todoWrite。 */
export function bootstrap(__call: any): void {
  (globalThis as any).todoWrite = async function (todos: any) {
    return await __call('todoWrite', { todos: todos });
  };
}

export { TodoWriteTool, parseTodoList, formatTodoOutput, STATUSES };
