import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { normalizeLineEndings, detectLineEndings } from '../../infra/eol.js';
import { isProtectedPath } from '../../infra/protected-paths.js';
import fs from 'node:fs';
import path from 'node:path';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 4,
    category: 'File read/write',
    name: 'edit',
    doc: [
      'Replace literal oldString with newString in an existing UTF-8 text file.',
      'oldString must be the original file text (can span multiple lines), pay attention to whitespace and indentation; defaults to requiring a unique match, provide longer context or replaceAll: true when it appears multiple times.',
      'Prefer edit for localized changes, do not rewrite whole files; use dryRun for preview before batch replacement.',
    ].join('\n'),
    params: 'filePath: string, oldString: string, newString: string, replaceAll?: boolean, dryRun?: boolean',
    returns: 'Promise<string>',
  },
];

/**
 * 校验 edit 参数（对齐 dsh parseEditArgs）：
 * - filePath trim 后非空
 * - oldString 非空
 * - oldString !== newString（避免 no-op）
 */
function parseEditArgs(filePath: any, oldString: any, newString: any, replaceAll: any, dryRun: any) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new Error('filePath must be a non-empty string');
  }
  if (typeof oldString !== 'string' || oldString.length === 0) {
    throw new Error('oldString must be a non-empty string');
  }
  if (typeof newString !== 'string') {
    throw new Error('newString must be a string');
  }
  if (oldString === newString) {
    throw new Error('oldString and newString must differ');
  }
  return {
    filePath,
    oldString,
    newString,
    replaceAll: replaceAll === true,
    dryRun: dryRun === true,
  };
}

/**
 * 构建「LF 归一文本 → 原文索引」映射，用于局部替换时定位原始区间。
 * 每个归一字符记录其在原文中的起始下标与长度（CRLF 占 2，其余占 1）。
 */
function buildNormIndexMap(raw: string): { norm: string; start: number[]; len: number[] } {
  const start: number[] = [];
  const len: number[] = [];
  let norm = '';
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '\r' && raw[i + 1] === '\n') {
      norm += '\n';
      start.push(i);
      len.push(2);
      i += 2;
    } else {
      norm += raw[i];
      start.push(i);
      len.push(1);
      i += 1;
    }
  }
  return { norm, start, len };
}

/** 找出 needle 在 haystack 中所有出现的起始下标（非重叠）。 */
function findOccurrencePositions(haystack: string, needle: string): number[] {
  if (needle.length === 0) return [];
  const out: number[] = [];
  let idx = 0;
  while (true) {
    const found = haystack.indexOf(needle, idx);
    if (found === -1) break;
    out.push(found);
    idx = found + needle.length;
  }
  return out;
}

/** 统计 needle 在 haystack 中出现的次数（非重叠）。 */
function countOccurrences(haystack: string, needle: string): number {
  return findOccurrencePositions(haystack, needle).length;
}

/** 把 LF 归一文本中的下标换算成 1-based 行号。 */
function lineNumberOf(norm: string, pos: number): number {
  let line = 1;
  for (let i = 0; i < pos; i++) {
    if (norm[i] === '\n') line++;
  }
  return line;
}

/**
 * 在保留原文换行符的前提下替换 oldNorm → newNorm。
 * 只改写命中区间，未编辑区域逐字节保留；newText 的行尾风格跟随被替换处的原风格。
 * @param raw 原文
 * @param oldNorm LF 归一的待替换文本
 * @param newNorm LF 归一的替换文本
 * @param replaceAll 是否替换全部命中
 * @returns 替换后的完整文本
 */
function applyEditPreservingEol(raw: string, oldNorm: string, newNorm: string, replaceAll: boolean, dominantEol: 'LF' | 'CRLF' = 'LF'): string {
  const { norm, start, len } = buildNormIndexMap(raw);
  const positions: number[] = [];
  let idx = 0;
  while (true) {
    const found = norm.indexOf(oldNorm, idx);
    if (found === -1) break;
    positions.push(found);
    idx = found + oldNorm.length;
  }
  if (positions.length === 0) return raw;
  const targets = replaceAll ? positions : [positions[0]];
  let out = raw;
  // 从后往前替换，避免前面的改动影响后面的下标
  for (let k = targets.length - 1; k >= 0; k--) {
    const p = targets[k];
    const oStart = start[p];
    const lastK = p + oldNorm.length - 1;
    const oEnd = start[lastK] + len[lastK];
    const matched = raw.slice(oStart, oEnd);
    // 匹配文本含 CRLF → 新文本用 CRLF；纯 LF → 用 LF；不含换行 → 跟随文件主导格式
    const eol: 'LF' | 'CRLF' = matched.includes('\r\n') ? 'CRLF' : (matched.includes('\n') ? 'LF' : dominantEol);
    const newText = eol === 'CRLF' ? newNorm.replace(/\n/g, '\r\n') : newNorm;
    out = out.slice(0, oStart) + newText + out.slice(oEnd);
  }
  return out;
}

/** 替换成功的确认消息（中文，含实际替换处数）。 */
function formatEditOutput(displayPath: string, replaceAll: boolean, occurrences: number = 1): string {
  const n = replaceAll ? occurrences : 1;
  return 'Updated ' + displayPath + ', replaced ' + n + ' occurrences.';
}

/**
 * dry-run 预览输出：不写文件，只返回将要替换的信息。
 */
function formatDryRunOutput(displayPath: string, oldString: string, newString: string, occurrences: number, replaceAll: boolean): string {
  const action = replaceAll
    ? 'Will replace all ' + occurrences + ' occurrences'
    : 'would replace 1 occurrence';
  return '[Preview] File unmodified. ' + displayPath + ': ' + action + '. Old content ' + JSON.stringify(oldString) + ' -> New content ' + JSON.stringify(newString);
}

/**
 * edit 工具 - 仿照 dsh 的 edit。
 * 对现有 UTF-8 文本文件做精确字符串替换。
 */
class EditTool extends Tool {
  constructor() {
    super(
      'edit',
      'Perform precise replacement on existing UTF-8 text files (oldString -> newString). By default oldString must match uniquely; set replaceAll for multiple matches.',
      {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description: 'Path of the file to edit (relative paths resolve against the project root, or use an absolute path)'
          },
          oldString: {
            type: 'string',
            description: 'The literal text to replace; must match the file content exactly'
          },
          newString: {
            type: 'string',
            description: 'The literal replacement text. Use an empty string to delete the match'
          },
          replaceAll: {
            type: 'boolean',
            description: 'Whether to replace all matches. Default is false; when false oldString must match uniquely',
            default: false
          },
          dryRun: {
            type: 'boolean',
            description: 'Preview only, without writing. When true it reports how many occurrences would be replaced and leaves the file untouched',
            default: false
          }
        },
        required: ['filePath', 'oldString', 'newString'],
        additionalProperties: false
      },
      'edit(filePath, oldString, newString, replaceAll?, dryRun?)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { filePath, oldString, newString, replaceAll, dryRun, projectDir } = params;

    try {
      const input = parseEditArgs(filePath, oldString, newString, replaceAll, dryRun);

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
      if (guard) return ToolResult.error('Edit failed: Target path is protected - ' + guard);

      // 文件存在性与类型检查
      if (!fs.existsSync(resolvedPath)) {
        return ToolResult.error('File does not exist: ' + resolvedPath);
      }
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) {
        return ToolResult.error('Not a file: ' + resolvedPath);
      }

      // 读取原始内容，在 LF 世界匹配（oldString / newString 归一成 LF）
      const raw = fs.readFileSync(resolvedPath, 'utf-8');
      const content = normalizeLineEndings(raw);
      const oldNorm = normalizeLineEndings(input.oldString);
      const newNorm = normalizeLineEndings(input.newString);

      const positions = findOccurrencePositions(content, oldNorm);
      const occurrences = positions.length;
      if (occurrences === 0) {
        return ToolResult.error(
          'Text to replace not found. The most common reason is whitespace/indentation mismatch with the original text - please copy the original text read by read and try again. File path: ' + resolvedPath
        );
      }
      if (occurrences > 1 && !input.replaceAll) {
        const lines = positions.slice(0, 3).map((p) => lineNumberOf(content, p));
        const more = positions.length > 3 ? ' etc.' : '';
        return ToolResult.error(
          'oldString appears ' + occurrences + ' times in the file (line ' + lines.join('、') + ' ' + more + '). To replace all, set replaceAll: true; to replace only one of them, please provide a longer unique snippet (more context).'
        );
      }

      // dry-run：只预览，不写文件
      if (input.dryRun) {
        console.log('[EditTool] dry-run preview:', resolvedPath, 'would replace', occurrences, 'occurrences');
        return ToolResult.success(formatDryRunOutput(input.filePath, input.oldString, input.newString, occurrences, input.replaceAll));
      }

      // 写回：只改写命中区间，未编辑区域的行尾原样保留
      const newContent = applyEditPreservingEol(raw, oldNorm, newNorm, input.replaceAll, detectLineEndings(raw));
      fs.writeFileSync(resolvedPath, newContent, 'utf-8');

      console.log('[EditTool] Edited:', resolvedPath, 'Replace', occurrences, 'occurrences');
      return ToolResult.success(formatEditOutput(input.filePath, input.replaceAll, occurrences));
    } catch (err: any) {
      return ToolResult.error('Failed to edit the file: ' + err.message);
    }
  }
}

/** JsRunner 沙箱注入：定义 globalThis.edit。 */
export function bootstrap(__call: any): void {
  (globalThis as any).edit = async function (filePath: any, oldString: any, newString: any, replaceAll: any, dryRun: any) {
    return await __call('edit', {
      filePath: filePath,
      oldString: oldString,
      newString: newString,
      replaceAll: replaceAll === true,
      dryRun: dryRun === true,
    });
  };
}

export { EditTool, parseEditArgs, formatEditOutput, formatDryRunOutput, applyEditPreservingEol, buildNormIndexMap, countOccurrences, findOccurrencePositions, lineNumberOf };
