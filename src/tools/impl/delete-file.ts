import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { isProtectedPath } from '../../infra/protected-paths.js';
import fs from 'node:fs';
import path from 'node:path';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 10,
    category: 'Delete',
    name: 'deleteFile',
    types: [
      '/** Return value of deleteFile */',
      'interface FileDeleteResult {',
      '  message: string;',
      '  /** Absolute path of the deleted file */',
      '  path: string;',
      '}',
    ].join('\n'),
    doc: 'Permanently delete a single file (irreversible, cannot delete folders), returns { message, path }; confirm the path before deleting.',
    params: 'filePath: string',
    returns: 'Promise<FileDeleteResult>',
  },
];

/**
 * 文件删除工具
 * 用于删除指定的文件（不可恢复）
 */
class DeleteFileTool extends Tool {
  constructor() {
    super(
      'deleteFile',
      'Delete a file permanently (not recoverable, use with care). Returns { message, path }, where path is the absolute path of the deleted file.',
      {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Relative path (from the project directory) of the file to delete' }
        },
        required: ['filePath']
      },
      'deleteFile(filePath)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { filePath, projectDir } = params;
    if (!filePath) {
      return ToolResult.error('Missing parameter filePath');
    }

    // 解析绝对路径
    let absolutePath = filePath;
    if (!path.isAbsolute(absolutePath) && projectDir) {
      absolutePath = path.join(projectDir, filePath);
    } else if (!path.isAbsolute(absolutePath)) {
      absolutePath = path.resolve(filePath);
    }

    // 受保护路径检查（禁止删除快照/记忆数据）
    const guard = isProtectedPath(absolutePath);
    if (guard) return ToolResult.error('Delete failed: Target path is protected — ' + guard);

    try {
      // 检查文件是否存在
      await fs.promises.access(absolutePath, fs.constants.F_OK);
      // 检查是否为文件（不是目录）
      const stat = await fs.promises.stat(absolutePath);
      if (!stat.isFile()) {
        return ToolResult.error(`Path is not a file: ${absolutePath}`);
      }
      // 删除文件
      await fs.promises.unlink(absolutePath);
      return ToolResult.success({ message: `File deleted: ${absolutePath}`, path: absolutePath });
    } catch (err: any) {
      return ToolResult.error(`Failed to delete file: ${err.message}`);
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.deleteFile。 */
export function bootstrap(__call: any): void {
  (globalThis as any).deleteFile = async function (filePath: any) {
    return await __call('deleteFile', { filePath: filePath });
  };
}

export { DeleteFileTool };
