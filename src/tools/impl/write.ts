import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { normalizeLineEndings, detectLineEndings, restoreLineEndings } from '../../infra/eol.js';
import {
  WRITE_FOOTER_CREATE_KEY, WRITE_FOOTER_UPDATE_KEY,
  DEFAULT_WRITE_FOOTER_CREATE, DEFAULT_WRITE_FOOTER_UPDATE,
  pickAndRender,
} from '../../infra/read-header-templates.js';
import { readSettingRaw } from './read.js';
import { isProtectedPath } from '../../infra/protected-paths.js';
import fs from 'node:fs';
import path from 'node:path';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 3,
    category: 'File read/write',
    name: 'write',
    doc: [
      'Create or completely overwrite a UTF-8 text file.',
      'Existing files will be overwritten: read before overwriting, use edit preferentially for partial modifications; content must be the original text of the file, do not include line numbers/footers from read output.',
    ].join('\n'),
    params: 'filePath: string, content: string',
    returns: 'Promise<string>',
  },
];

/**
 * 校验 write 参数：
 * - filePath 必须是非空字符串
 * - content 允许为空字符串（写空文件是合法的）
 */
function parseWriteArgs(filePath: any, content: any): { filePath: string; content: string } {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new Error('filePath must be a non-empty string');
  }
  if (typeof content !== 'string') {
    throw new Error('content must be a string');
  }
  return { filePath, content };
}

/**
 * 输出走模板池（新建 / 更新两套），只回报路径，不回显内容。
 * 池来自通用设置（主进程内存），未配置时回退内置默认。
 */
function formatWriteOutput(displayPath: string, operation: string): string {
  const isCreate = operation === 'create';
  const key = isCreate ? WRITE_FOOTER_CREATE_KEY : WRITE_FOOTER_UPDATE_KEY;
  const fallback = isCreate ? DEFAULT_WRITE_FOOTER_CREATE : DEFAULT_WRITE_FOOTER_UPDATE;
  const raw = readSettingRaw(key);
  const pool = raw === undefined
    ? fallback
    : (raw.split('\n').map((s) => s.trim()).filter(Boolean).length > 0
        ? raw.split('\n').map((s) => s.trim()).filter(Boolean)
        : fallback);
  return pickAndRender(pool, fallback, { path: displayPath });
}

/**
 * write 工具 - 仿照 dsh 的 write。
 * 创建或完全覆盖 UTF-8 文本文件。
 */
class WriteTool extends Tool {
  constructor() {
    super(
      'write',
      'Create or completely overwrite a UTF-8 text file. Returns a confirmation message (including file path).',
      {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description: 'Path of the file to write (relative paths resolve against the project root, or use an absolute path)'
          },
          content: {
            type: 'string',
            description: 'The complete UTF-8 text content. An empty string is legitimate (writes an empty file)'
          }
        },
        required: ['filePath', 'content'],
        additionalProperties: false
      },
      'write(filePath, content)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { filePath, content, projectDir } = params;

    try {
      const input = parseWriteArgs(filePath, content);

      // 路径解析：相对路径基于 projectDir
      const normalizedPath = input.filePath.replace(/\//g, path.sep);
      let resolvedPath = normalizedPath;
      if (!path.isAbsolute(normalizedPath) && projectDir) {
        resolvedPath = path.join(projectDir, normalizedPath);
      } else if (!path.isAbsolute(normalizedPath)) {
        resolvedPath = path.resolve(normalizedPath);
      }

      // 受保护路径检查（禁止改快照/记忆数据）
      const guard = isProtectedPath(resolvedPath);
      if (guard) return ToolResult.error('Write failed: Target path is protected — ' + guard);

      // 检查路径是否为目录
      if (fs.existsSync(resolvedPath)) {
        const stat = fs.statSync(resolvedPath);
        if (stat.isDirectory()) {
          return ToolResult.error('Write failed: the target path is a directory, not a file: ' + resolvedPath);
        }
      }

      // 判断是 create 还是 update（最小移植不读 before/after）
      const exists = fs.existsSync(resolvedPath);
      const operation = exists ? 'update' : 'create';

      // 换行符策略（dsh 方案）：
      //  - 已有文件：跟随其主导换行符（不改变文件风格）
      //  - 新文件：LF
      const contentLf = normalizeLineEndings(input.content);
      let finalContent = contentLf;
      if (exists) {
        const lineEndings = detectLineEndings(fs.readFileSync(resolvedPath, 'utf-8'));
        finalContent = restoreLineEndings(contentLf, lineEndings);
      }

      // 确保目录存在
      const dir = path.dirname(resolvedPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // 写文件
      fs.writeFileSync(resolvedPath, finalContent, 'utf-8');

      console.log('[WriteTool] ' + (operation === 'create' ? 'Created' : 'Updated') + ':', resolvedPath);
      return ToolResult.success(formatWriteOutput(input.filePath, operation));
    } catch (err: any) {
      return ToolResult.error('Failed to write the file: ' + err.message);
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.write。 */
export function bootstrap(__call: any): void {
  (globalThis as any).write = async function (filePath: any, content: any) {
    return await __call('write', { filePath: filePath, content: content });
  };
}

export { WriteTool, parseWriteArgs, formatWriteOutput };
