import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { exec } from 'node:child_process';
import path from 'node:path';
import { decodeOutput, normalizeCommand } from '../../infra/decode-output.js';
import { isDangerous, DANGEROUS_CMDS } from '../../infra/dangerous-commands.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 7,
    category: 'Command execution',
    name: 'bash',
    types: [
      '/** bash options */',
      'interface BashOptions {',
      '  /** Command purpose description (clear, concise, active voice, 5-10 words) */',
      '  description?: string;',
      '  /** Working directory (relative path based on project root directory), default is project root directory */',
      '  workdir?: string;',
      '  /** Timeout in milliseconds, default 30000 */',
      '  timeoutMs?: number;',
      '}',
    ].join('\n'),
    doc: [
      'Execute shell command (use cmd.exe on Windows), returns stdout + [stderr] + status flag.',
      'Each call is a brand new shell: cwd/variables/functions are not retained, use workdir instead of cd; non-zero exits do not throw exceptions, reported as [exit code: N]; long outputs are truncated to the tail. Dangerous commands will be rejected by security policies and throw exceptions.',
    ].join('\n'),
    params: 'command: string, options?: BashOptions',
    returns: 'Promise<string>',
  },
];

/**
 * JsRunner 沙箱注入：定义 globalThis.bash。
 * 源码经 scripts/build-tool-api.mjs 提取（.toString()），组装进 JsRunner 的 BOOTSTRAP。
 * 必须在沙箱内自包含（只能引用 __call）。
 */
export function bootstrap(__call: any): void {
  (globalThis as any).bash = async function (command: any, options: any) {
    options = options || {};
    return await __call('bash', {
      command: command,
      description: options.description,
      workdir: options.workdir || options.cwd,
      timeoutMs: options.timeoutMs || options.timeout,
    });
  };
}

/**
 * Bash 执行工具 - 最小移植 dsh 风格。
 * 非零退出正常返回，附 [exit code] 标记；输出纯文本。
 */
class BashTool extends Tool {
  constructor() {
    super(
      'bash', 'Run a bash command. A non-zero exit is returned with an [exit code] marker and is not treated as an error.',
      {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The shell command to run'
          },
          description: {
            type: 'string',
            description: 'What the command is for'
          },
          workdir: {
            type: 'string',
            description: 'Working directory (relative paths resolve against the project root), defaults to the project root'
          },
          timeoutMs: {
            type: 'number',
            description: 'Timeout in milliseconds, defaults to 30000',
            default: 30000
          }
        },
        required: ['command'],
        additionalProperties: false
      },
      'bash(command, options?)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { command, description, workdir, timeoutMs, projectDir } = params;

    try {
      if (!command || typeof command !== 'string') {
        return ToolResult.error('invalid command: expected a non-empty string');
      }

      const trimmed = normalizeCommand(command.trim());
      if (!trimmed) {
        return ToolResult.error('invalid command: expected a non-empty string');
      }

      // 危险命令检查（统一检测：按 shell 控制符分段逐段匹配）
      if (isDangerous(trimmed)) {
        return ToolResult.error('Command rejected by the safety policy (dangerous command): ' + trimmed);
      }

      // 确定工作目录
      let workDir: string;
      if (workdir) {
        const normalized = workdir.replace(/\//g, path.sep);
        workDir = path.isAbsolute(normalized)
          ? normalized
          : (projectDir ? path.join(projectDir, normalized) : path.resolve(normalized));
      } else if (projectDir) {
        workDir = projectDir;
      } else {
        workDir = process.env.USERPROFILE || process.env.HOME || 'C:\\';
      }

      const timeout = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 30000;

      console.log('[BashTool] Running command: ' + trimmed + ', cwd=' + workDir);

      return await new Promise<ToolResult>((resolve) => {
        exec(
          trimmed,
          { cwd: workDir, timeout, maxBuffer: 1024 * 1024, windowsHide: true, encoding: 'buffer' },
          (error, stdout, stderr) => {
            const out = decodeOutput(stdout);
            const err = decodeOutput(stderr);

            // dsh 风格渲染
            let body = out;
            if (err && err.length > 0) {
              if (body.length > 0 && !body.endsWith('\n')) body += '\n';
              body += '[stderr]\n' + err;
            }
            if (body.length === 0) body = '(no output)';

            const markers: string[] = [];
            if (error) {
              if ((error as any).killed) {
                markers.push('[timed out after ' + timeout + 'ms]');
              } else if (typeof (error as any).code === 'number') {
                markers.push('[exit code: ' + (error as any).code + ']');
              } else {
                markers.push('[exit code: 1]');
              }
            }

            if (markers.length > 0) {
              if (!body.endsWith('\n')) body += '\n';
              body += markers.join('\n');
            }

            resolve(ToolResult.success(body));
          }
        );
      });
    } catch (err: any) {
      return ToolResult.error('Command execution threw: ' + err.message);
    }
  }
}

export { BashTool, DANGEROUS_CMDS };
