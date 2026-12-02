import { Tool } from '../core/Tool.js';
import type { ToolApiMeta } from '../core/Tool.js';
import { ToolResult } from '../core/ToolResult.js';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { decodeOutput, injectEncodingToBody } from '../../infra/decode-output.js';
import { isDangerous, DANGEROUS_CMDS } from '../../infra/dangerous-commands.js';

// ========== D12：API 契约元数据（构建期生成 api.d.ts）==========
export const apiMetas: ToolApiMeta[] = [
  {
    order: 8,
    category: 'Command execution',
    name: 'pwsh',
    types: [
      '/** Options for pwsh */',
      'interface PwshOptions {',
      '  /** Command purpose description (clear, concise, active voice, 5-10 words) */',
      '  description?: string;',
      '  /** Working directory (relative path based on project root directory), default is project root directory */',
      '  workdir?: string;',
      '  /** Timeout in milliseconds, default 30000 */',
      '  timeoutMs?: number;',
      '}',
    ].join('\n'),
    doc: [
      'Executes a PowerShell command (powershell -NoProfile -Command), returning stdout + [stderr] + status flag.',
      'Each call is a brand new process: state is not preserved, use workdir instead of cd; paths use Windows native format, environment variables use $env:NAME; non-zero exits are reported as [exit code: N], and long output is truncated to the tail.',
      'Explicitly add -Encoding UTF8 when reading and writing files; PowerShell 5.1 UTF8 has a BOM, for BOM-sensitive content use [IO.File]::WriteAllText(path, content, [System.Text.UTF8Encoding]::new($false)).',
    ].join('\n'),
    params: 'command: string, options?: PwshOptions',
    returns: 'Promise<string>',
  },
];

// 危险命令列表统一由 infra/dangerous-commands 提供（含 PowerShell 特有项）。
// 保留本别名仅为向后兼容既有引用；请勿在此另立一份列表。
const DANGEROUS_PWSH_CMDS = DANGEROUS_CMDS;

/**
 * pwsh 执行工具 - 仿照 dsh 的 pwsh 最小移植。
 * 使用 powershell -NoProfile -Command 执行命令。
 * 非零退出正常返回，附 [exit code] 标记；输出纯文本。
 */
class PwshTool extends Tool {
  constructor() {
    super(
      'pwsh',
      'Run a PowerShell command (powershell -NoProfile -Command). A non-zero exit is returned with an [exit code] marker and is not treated as an error.',
      {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The PowerShell command to run'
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
      'pwsh(command, options?)'
    );
  }

  async execute(params: any): Promise<ToolResult> {
    const { command, description, workdir, timeoutMs, projectDir } = params;

    try {
      if (!command || typeof command !== 'string') {
        return ToolResult.error('invalid command: expected a non-empty string');
      }

      const trimmed = command.trim();
      if (!trimmed) {
        return ToolResult.error('invalid command: expected a non-empty string');
      }

      // 危险命令检查（统一检测：按 shell 控制符分段逐段匹配）
      if (isDangerous(trimmed)) {
        return ToolResult.error('Command rejected by the safety policy (dangerous command): ' + trimmed);
      }

      // 编码修正：给 Get-Content / Set-Content / Out-File / Add-Content 补 -Encoding UTF8
      // Windows PowerShell 5.1 默认按 ANSI(GBK) 读写文件，会导致中文乱码
      const finalCommand = injectEncodingToBody(trimmed);
      if (finalCommand !== trimmed) {
        console.log('[PwshTool] Injected -Encoding UTF8:', finalCommand);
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

      console.log('[PwshTool] Running command: ' + finalCommand + ', cwd=' + workDir);

      return await new Promise<ToolResult>((resolve) => {
        execFile(
          'powershell',
          ['-NoProfile', '-Command', finalCommand],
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

/** JsRunner 沙箱注入：定义 globalThis.pwsh。 */
export function bootstrap(__call: any): void {
  (globalThis as any).pwsh = async function (command: any, options: any) {
    options = options || {};
    return await __call('pwsh', {
      command: command,
      description: options.description,
      workdir: options.workdir || options.cwd,
      timeoutMs: options.timeoutMs || options.timeout,
    });
  };
}

export { PwshTool, DANGEROUS_PWSH_CMDS };
