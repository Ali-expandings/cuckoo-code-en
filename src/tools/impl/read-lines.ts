import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import fs from 'node:fs';
import path from 'node:path';
import { stripBom } from '../../infra/decode-output.js';
import { READ_LIMIT, parseReadArgs, buildWindow } from './read.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 2,
    category: 'File read/write',
    name: 'readLines',
    types: [
      '/** Single line data returned by readLines */',
      'interface ReadLine {',
      '  /** 1-based line number */',
      '  number: number;',
      '  /** Line text (excluding newline characters) */',
      '  text: string;',
      '}',
      '',
      '/** Return result of readLines */',
      'interface ReadLinesResult {',
      '  /** Line data within the window */',
      '  lines: ReadLine[];',
      '  /** Total number of lines in the file */',
      '  totalLines: number;',
      '  /** Starting line number for this call */',
      '  offset: number;',
      '  /** Whether it was truncated due to the byte limit */',
      '  truncatedByBytes: boolean;',
      '}',
    ].join('\n'),
    doc: 'Reads a UTF-8 text file and returns a structured array of lines (number/text), suitable for batch processing in memory; use read for viewing content only.',
    params: 'filePath: string, options?: ReadOptions',
    returns: 'Promise<ReadLinesResult>',
  },
];

/**
 * readLines 工具 - 返回结构化行数据（数组），供 AI 在内存中精确处理。
 * 与 read 的区别：
 * - read 返回纯文本 envelope（给 AI "看"）
 * - readLines 返回结构化数组（给 AI "程序处理"）
 */
class ReadLinesTool extends Tool {
  constructor() {
    super(
      'readLines',
      'Read a UTF-8 text file and return a structured array of lines so the AI can process it precisely in memory. Supports offset/limit for large files.',
      {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description: 'Path of the file to read (relative paths resolve against the project root, or use an absolute path)'
          },
          offset: {
            type: 'number',
            description: '1-based starting line number, defaults to 1'
          },
          limit: {
            type: 'number',
            description: 'Maximum number of lines to return, default ' + READ_LIMIT + ', upper limit ' + READ_LIMIT
          }
        },
        required: ['filePath'],
        additionalProperties: false
      },
      'readLines(filePath, options?)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { filePath, offset, limit, projectDir } = params;

    try {
      const input = parseReadArgs(filePath, offset, limit);

      // 路径解析：相对路径基于 projectDir
      const normalizedPath = String(filePath).replace(/\//g, path.sep);
      let resolvedPath = normalizedPath;
      if (!path.isAbsolute(normalizedPath) && projectDir) {
        resolvedPath = path.join(projectDir, normalizedPath);
      } else if (!path.isAbsolute(normalizedPath)) {
        resolvedPath = path.resolve(normalizedPath);
      }

      // 文件存在性与类型检查
      if (!fs.existsSync(resolvedPath)) {
        return ToolResult.error('File does not exist: ' + resolvedPath);
      }
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) {
        return ToolResult.error('Not a file: ' + resolvedPath);
      }

      // 读取整个文件内容
      // stripBom：PowerShell 写的 UTF-8 文件带 BOM，读回时首字符是看不见的 \uFEFF
      const content = stripBom(fs.readFileSync(resolvedPath, 'utf-8'));
      const window = buildWindow(content, {
        offset: input.offset,
        limit: input.limit,
        maxLineLength: 2000,
        maxBytes: 50 * 1024,
      }, filePath);

      console.log('[ReadLinesTool] Read:', resolvedPath, 'offset=' + input.offset, 'limit=' + input.limit, 'totalLines=' + window.totalLines);

      // 返回结构化数据：lines 数组 + 元信息
      return ToolResult.success({
        lines: window.lines,
        totalLines: window.totalLines,
        offset: input.offset,
        truncatedByBytes: window.truncatedByBytes,
      });
    } catch (err: any) {
      return ToolResult.error('Failed to read the file: ' + err.message);
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.readLines。 */
export function bootstrap(__call: any): void {
  (globalThis as any).readLines = async function (filePath: any, options: any) {
    options = options || {};
    return await __call('readLines', {
      filePath: filePath,
      offset: options.offset,
      limit: options.limit,
    });
  };
}

export { ReadLinesTool };
