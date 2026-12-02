import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 15,
    category: 'Upload attachment',
    name: 'attachFile',
    doc: 'Upload a local file as an attachment to the current input box (without sending), to be sent with the next message. Suitable for binary files that read cannot handle such as PDF/Word/Excel/PPT/images; text files should use read preferentially. Only a single existing file is supported, up to 30MB.',
    params: 'filePath: string',
    returns: 'Promise<{ fileName: string; size: number; message: string }>',
  },
];

const require = createRequire(import.meta.url);
const { BrowserWindow } = require('electron');

// 上传文件大小上限（30MB），避免超大文件拖垮内存与注入脚本
const MAX_FILE_SIZE = 30 * 1024 * 1024;

// 上传成功后等待附件 chip 出现的超时
const UPLOAD_TIMEOUT_MS = 15000;

// 常见扩展名 → MIME 映射（兜底 application/octet-stream）
const MIME_MAP: Record<string, string> = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.json': 'application/json',
  '.json5': 'application/json',
  '.xml': 'application/xml',
  '.yaml': 'text/yaml',
  '.yml': 'text/yaml',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.ts': 'text/typescript',
  '.tsx': 'text/typescript',
  '.jsx': 'text/javascript',
  '.py': 'text/x-python',
  '.java': 'text/x-java',
  '.c': 'text/x-c',
  '.h': 'text/x-c',
  '.cpp': 'text/x-c++',
  '.cc': 'text/x-c++',
  '.hpp': 'text/x-c++',
  '.cs': 'text/x-csharp',
  '.go': 'text/x-go',
  '.rs': 'text/x-rust',
  '.php': 'text/x-php',
  '.rb': 'text/x-ruby',
  '.sh': 'text/x-sh',
  '.bat': 'text/x-bat',
  '.cmd': 'text/x-bat',
  '.sql': 'text/x-sql',
  '.log': 'text/plain',
  '.ini': 'text/plain',
  '.conf': 'text/plain',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip',
};

/**
 * 解析文件路径：绝对路径原样返回；相对路径基于 projectDir（无则基于 cwd）。
 * @param filePath
 * @param projectDir
 * @returns 绝对路径
 */
function resolveFilePath(filePath: any, projectDir: string | null): string {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('filePath must be a non-empty string');
  }
  const normalized = filePath.replace(/\//g, path.sep);
  if (path.isAbsolute(normalized)) return normalized;
  if (projectDir) return path.join(projectDir, normalized);
  return path.resolve(normalized);
}

/**
 * 按扩展名推断 MIME 类型，未知扩展名返回 application/octet-stream。
 */
function guessMimeType(fileName: string): string {
  const ext = path.extname(fileName || '').toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

/**
 * 生成注入到页面的上传脚本（在主 world 执行，使用标准 DOM API）。
 * @param base64 文件内容的 base64
 * @param fileName 文件名
 * @param mimeType MIME 类型
 * @param timeoutMs 等待附件出现的超时
 * @param waitMs 触发 change 后先等待的时间（附件上传间隔）
 * @returns IIFE 代码字符串
 */
function buildInjectCode(base64: string, fileName: string, mimeType: string, timeoutMs: number, waitMs: number): string {
  return (
    '(async () => {\n  try {\n    const b64 = ' + JSON.stringify(base64) + ';\n    const fileName = ' + JSON.stringify(fileName) + ';\n    const mimeType = ' + JSON.stringify(mimeType) + ';\n    const timeoutMs = ' + JSON.stringify(timeoutMs) + ';\n    const waitMs = ' + JSON.stringify(waitMs) + ';\n    const bin = atob(b64);\n    const bytes = new Uint8Array(bin.length);\n    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);\n    const file = new File([bytes], fileName, { type: mimeType });\n    const input = document.querySelector(\'input[type=file]\');\n    if (!input) return { success: false, error: \'File upload input box not found\' };\n    const dt = new DataTransfer();\n    dt.items.add(file);\n    input.files = dt.files;\n    input.dispatchEvent(new Event(\'change\', { bubbles: true }));\n    function fileVisible() {\n      let node = input;\n      for (let d = 0; d < 12 && node; d++) {\n        if (node.innerText && node.innerText.includes(fileName)) return true;\n        node = node.parentElement;\n      }\n      return false;\n    }\n    await new Promise((r) => setTimeout(r, waitMs));\n    if (fileVisible()) return { success: true, fileName: fileName };\n    const deadline = Date.now() + timeoutMs;\n    while (Date.now() < deadline) {\n      await new Promise((r) => setTimeout(r, 300));\n      if (fileVisible()) {\n        return { success: true, fileName: fileName };\n      }\n    }\n    return { success: false, error: \'Upload timeout, no attachment detected\' };\n  } catch (err) {\n    return { success: false, error: err && err.message ? err.message : String(err) };\n  }\n})()'
  );
}

class AttachFileTool extends Tool {
  constructor() {
    super(
      'attachFile',
      'When you need to answer based on file contents that cannot be read with read (binary files such as PDF, Word, Excel, PPT, images, etc.), or when you need to show a file to the user, proactively use this tool to upload the file as an attachment to the input box—no need to wait for the user to explicitly say "upload". Typical scenarios: the user provides the path of such a file and asks for analysis, describes a file for you to view, or you generate a file you want to give to the user. After uploading, the file will be sent along with the next message, and you can then answer based on its content. If you only need to check if a file exists or read its text content, use read/glob instead, do not upload.',
      {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'File path to upload (relative to project root directory or absolute path)' }
        },
        required: ['filePath'],
        additionalProperties: false
      },
      'attachFile(filePath)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { filePath, projectDir, currentWindowId, windowId, attachDelayMin, attachDelayMax } = params || {};
    let absPath: string;
    try {
      absPath = resolveFilePath(filePath, projectDir || null);
    } catch (err: any) {
      return ToolResult.error(err.message);
    }

    const targetWindowId = currentWindowId !== undefined && currentWindowId !== null ? currentWindowId : windowId;
    if (targetWindowId === undefined || targetWindowId === null) {
      return ToolResult.error('Missing window context, unable to locate current conversation window');
    }
    const win = BrowserWindow.fromId(targetWindowId);
    if (!win || win.isDestroyed()) {
      return ToolResult.error('Current conversation window does not exist or is closed');
    }
    // AI 页面位于窗口的 WebContentsView 中（壳窗口自身的 webContents 是地址栏页面）
    const childViews = (win.contentView && win.contentView.children) || [];
    const pageView = childViews.find((v: any) => v && v.webContents && !v.webContents.isDestroyed());
    const pageWc = pageView ? pageView.webContents : null;
    if (!pageWc) {
      return ToolResult.error('Conversation page view not found');
    }

    let stat;
    try {
      stat = fs.statSync(absPath);
    } catch (err) {
      return ToolResult.error('File does not exist or cannot be accessed: ' + absPath);
    }
    if (!stat.isFile()) {
      return ToolResult.error('Target is not a file: ' + absPath);
    }
    if (stat.size > MAX_FILE_SIZE) {
      return ToolResult.error('File exceeds the ' + Math.round(MAX_FILE_SIZE / 1024 / 1024) + 'MB limit: ' + absPath);
    }

    let buffer;
    try {
      buffer = fs.readFileSync(absPath);
    } catch (err: any) {
      return ToolResult.error('Failed to read the file: ' + err.message);
    }

    const fileName = path.basename(absPath);
    const mimeType = guessMimeType(fileName);
    const base64 = buffer.toString('base64');
    const minDelay = Number.isFinite(attachDelayMin) ? attachDelayMin : 500;
    const maxDelay = Number.isFinite(attachDelayMax) ? attachDelayMax : 1000;
    const waitMs = maxDelay > minDelay ? Math.floor(Math.random() * (maxDelay - minDelay)) + minDelay : minDelay;
    const code = buildInjectCode(base64, fileName, mimeType, UPLOAD_TIMEOUT_MS, waitMs);

    let result;
    try {
      result = await pageWc.executeJavaScript(code, true);
    } catch (err: any) {
      return ToolResult.error('Failed to inject upload script: ' + (err.message || String(err)));
    }
    if (!result || result.success !== true) {
      return ToolResult.error((result && result.error) || 'Upload failed');
    }

    return ToolResult.success({
      fileName: result.fileName,
      size: stat.size,
      message: 'Attachment uploaded to input box: ' + result.fileName
    });
  }
}

/** JsRunner 沙箱注入：定义 globalThis.attachFile。 */
export function bootstrap(__call: any): void {
  (globalThis as any).attachFile = async function (filePath: any) {
    return await __call('attachFile', { filePath: filePath });
  };
}

export { AttachFileTool, resolveFilePath, guessMimeType, buildInjectCode };
