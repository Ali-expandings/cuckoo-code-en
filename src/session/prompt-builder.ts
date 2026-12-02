/**
 * 系统提示词组装：读取模板、填充占位符、拼装 MCP/平台/项目章节
 * 由 project-context.ts 拆分而来（P4.5）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { getProvider } from '../providers/registry.js';
import * as mcpClient from '../mcp/client.js';
import { resolveSrc, resolveToolSpec } from '../infra/paths.js';
import { registry as toolRegistry } from '../tools/index.js';
import { scanSkills, buildSkillsSection } from '../skills/index.js';
import { scanAgents, buildAgentsSection } from '../agents/index.js';
import { scanRules, getUnscopedRules, buildUnscopedRulesSection } from '../rules/index.js';
// 直接引 roots 子模块（不走 plugins 的 barrel），避免把整个插件模块图拉进来
import { getPluginScanRoots } from '../plugins/roots.js';
import type { PluginScanRoots } from '../plugins/roots.js';
// DSH 插件注册的提示词段（C4）
import { getPromptSections as getDshPromptSections } from '../plugins/dsh-compat/prompt-sections.js';

// 提示词模板目录（D20：锚定应用根，与 dist 结构解耦）
const PROMPT_DIR = resolveSrc('prompt');

// [261105-uw877b] 用户自定义模板（存 SQLite 通用设置）。
// settings-store 在 app 层，本模块在 session 层——依赖铁律禁止 session → app，
// 因此由 app/entry.ts 注入读取函数（与 injectSettingReader 同套路）。
let promptSettingReader: ((key: string) => string | undefined) | null = null;

/** 注入通用设置读取函数（app 启动时调用一次） */
function injectPromptSettingReader(fn: (key: string) => string | undefined): void {
  promptSettingReader = fn;
}

/** 自定义模板的 SQLite 键（按平台分开存） */
function customTemplateKey(providerId: string): string {
  return 'cuckoo-system-prompt-template:' + providerId;
}

/** 读自定义模板；未设置或空白返回空串 */
function getCustomTemplate(providerId: string): string {
  if (!promptSettingReader || !providerId) return '';
  try {
    const v = promptSettingReader(customTemplateKey(providerId));
    return (v && v.trim()) ? v : '';
  } catch (_) {
    return '';
  }
}

/**
 * 读取平台提示词模板。
 * 优先级：0) 用户自定义（SQLite，261105-uw877b）  1) provider.getPromptTemplate()  2) src/prompt/{id}.md  3) src/prompt/default.md
 * @returns { content, path }，失败时 content 为空串并带 message
 */
function loadTemplate(providerId: string): { content: string; path: string; error?: string } {
  const provider = getProvider(providerId);
  let templateContent = '';
  let templatePath = '';

  // [261105-uw877b] 最高优先级：用户自定义模板（SQLite 通用设置，按平台分开）
  const custom = getCustomTemplate(providerId);
  if (custom) {
    return { content: custom, path: '(custom:sqlite)' };
  }

  if (provider && typeof provider.getPromptTemplate === 'function') {
    try {
      const fromMethod = provider.getPromptTemplate();
      if (fromMethod && typeof fromMethod === 'string' && fromMethod.trim()) {
        templateContent = fromMethod;
        templatePath = '(provider.getPromptTemplate)';
      }
    } catch (err: any) {
      console.warn('[Cuckoo Code] provider.getPromptTemplate failed:', err.message);
    }
  }

  if (!templateContent && providerId) {
    const candidate = path.join(PROMPT_DIR, providerId + '.md');
    if (fs.existsSync(candidate)) templatePath = candidate;
  }

  if (!templateContent && templatePath) {
    try {
      templateContent = fs.readFileSync(templatePath, 'utf-8');
    } catch (err: any) {
      return { content: '', path: templatePath, error: 'Failed to read the prompt template: ' + err.message };
    }
  }

  if (!templateContent) {
    templatePath = path.join(PROMPT_DIR, 'default.md');
    try {
      templateContent = fs.readFileSync(templatePath, 'utf-8');
      console.warn('[Cuckoo Code] No platform template found, using the default template:', templatePath);
    } catch (err: any) {
      return { content: '', path: templatePath, error: 'Failed to read the default prompt template: ' + err.message };
    }
  }

  return { content: templateContent, path: templatePath };
}

/** 生成平台信息章节（OS/arch/命令差异） */
function buildPlatformInfo(): string {
  const platform = process.platform;
  const arch = process.arch;
  if (platform === 'win32') {
    return '- Operating System: Windows (' + arch + ')\n  - bash uses cmd.exe (Windows commands: cd / dir / echo %cd% / type / findstr)\n  - pwsh uses PowerShell (Get-Location / $env:VAR / Get-ChildItem)\n  - Path separator is backslash \\, relative paths passed to tools must uniformly use forward slash /';
  }
  if (platform === 'darwin') {
    return '- Operating System: macOS (' + arch + ')\n  - bash uses zsh/bash (Unix commands: pwd / ls / cat / grep)\n  - Path separator is forward slash /';
  }
  return '- Operating System: Linux (' + arch + ')\n  - bash uses bash (Unix commands: pwd / ls / cat / grep)\n  - Path separator is forward slash /';
}

/** 生成 MCP 能力章节 */
function buildMcpSection(selectedDir: string | null): string {
  const enabledMcpServers = mcpClient.listConfiguredServers(selectedDir).filter(s => s.enabled);
  const mcpServerList = enabledMcpServers.length
    ? enabledMcpServers.map(s => '- ' + s.name + '（' + s.type + '，' + (s.connected ? 'Connected' : 'Not connected') + ', tool count ' + s.toolCount + '）').join('\n')
    : '(Currently no configured and enabled MCP servers)';
  const mcpCwd = mcpClient.getDefaultMcpCwd();
  const mcpCwdLine = mcpCwd
    ? 'MCP child process working directory (cwd): ' + mcpCwd + '\nNote: Paths returned by MCP tools (such as screenshots, downloads) are mostly relative paths, and actual files are located under this cwd. If you need to read/upload these files (such as attachFile), please concatenate this cwd with the relative path using / to pass an absolute path, for example: ' + mcpCwd + '/page-xxx.png'
    : 'MCP child process working directory (cwd): Undetermined (inherits parent process). Please refer to the actual return values for relative paths returned by MCP tools.';

  return [
    '## MCP capabilities',
    '',
    'This app supports MCP (Model Context Protocol) external tool extensions.',
    '',
    mcpCwdLine,
    '',
    'Currently configured and enabled MCP servers:',
    mcpServerList,
    '',
    '**Mandatory workflow for using MCP (must be followed)**:',
    '1. First call mcpListServers() to see which servers exist and whether they are connected',
    '2. **Before calling any tool, you must first call mcpGetTools(server) to view the tool list and parameters for that server** (each tool\'s name, description, parameter names/types are here). Different servers/versions may have different parameter names, and guessing parameters from memory is extremely prone to failure.',
    '3. Call via mcpCall(server, tool, args) according to the accurate parameters returned by mcpGetTools',
    '4. Carefully read errors returned by tools (usually indicating the reason for failure, such as missing parameters or expired references), adjust accordingly and retry',
    '',
    'Note: an MCP server may be disconnected or disabled; the live result of mcpListServers() is authoritative.',
    '',
    'If you need to use a certain MCP (such as browser automation, database access, etc.), you can prompt the user to install and configure the corresponding MCP server.'
  ].join('\n');
}

/**
 * 读取项目介绍（CUCKOO.md），无则返回空串。
 * 优先新路径 `.cuckoo/CUCKOO.md`，兼容旧路径 `.cuckooCode/CUCKOO.md`。
 */
function readProjectIntro(selectedDir: string): string {
  const candidates = [
    path.join(selectedDir, '.cuckoo', 'CUCKOO.md'),
    path.join(selectedDir, '.cuckooCode', 'CUCKOO.md'),
  ];
  const cuckooMdPath = candidates.find((p) => fs.existsSync(p));
  if (!cuckooMdPath) return '';
  try {
    const content = fs.readFileSync(cuckooMdPath, 'utf-8');
    console.log('[Cuckoo Code] Read CUCKOO.md content:', cuckooMdPath);
    return content;
  } catch (err: any) {
    console.error('[Cuckoo Code] Failed to read CUCKOO.md:', err.message);
    return '';
  }
}

/**
 * 组装完整的系统提示词。
 * @param opts { providerId, selectedDir, isCompaction }
 * @returns { prompt, error? }，error 存在时 prompt 为空
 */
function buildPrompt(opts: { providerId: string; selectedDir: string; isCompaction?: boolean }): { prompt: string; error?: string } {
  const { providerId, selectedDir, isCompaction } = opts;

  const tpl = loadTemplate(providerId);
  if (tpl.error) return { prompt: '', error: tpl.error };
  console.log('[Cuckoo Code] Prompt template loaded:', tpl.path);

  // 工具 API 类型定义（从 d.ts 文件读取，避免与模板重复维护）
  let toolApiTypes = '';
  try {
    toolApiTypes = fs.readFileSync(resolveToolSpec(), 'utf-8');
  } catch (err) { /* 找不到时保持空串 */ }
  if (!toolApiTypes) {
    console.error('[Cuckoo Code] Failed to read cuckoo-tools.d.ts:', resolveToolSpec());
  }

  // [261101-lzrtxr] {{TOOLS_LIST}} 已废弃（与 {{TOOL_API_TYPES}} 重复），保留占位符以兼容自定义模板
  const toolsDescription = '';
  // C4：DSH 插件注册的提示词段（与工具 section 合并）
  let dshSections = '';
  try {
    const secs = getDshPromptSections();
    if (secs.length > 0) dshSections = secs.map((s) => s.text).join('\n\n');
  } catch (_) { /* ignore */ }
  const toolSections = toolRegistry.getFormattedPromptSections();
  const merged = dshSections ? (toolSections + '\n\n' + dshSections) : toolSections;
  // [261101-lzrtxr] 标题写进值里：无插件 section 时不留空标题
  const promptSections = merged.trim() ? ('## Tool Usage Guide\n' + merged) : '';

  // 后台异步连接已启用的 MCP server，不阻塞初始化（按当前项目）
  mcpClient.connectEnabledServers(selectedDir).catch((err: any) => {
    console.error('[MCP] Connection during initialization failed:', err.message);
  });

  const mcpSection = buildMcpSection(selectedDir);
  const platformInfo = buildPlatformInfo();
  const projectIntro = readProjectIntro(selectedDir);
  const projectIntroSection = projectIntro ? '---\n## Project overview\n' + projectIntro : '';
  // 已安装插件贡献的扫描根。
  // 由本层居中传递：scanner 不 import plugins，plugins 不 import scanner，两边无依赖环。
  let pluginRoots: PluginScanRoots = { skillDirs: [], agentDirs: [], ruleDirs: [], mcpFiles: [] };
  try {
    pluginRoots = getPluginScanRoots();
  } catch (err: any) {
    console.warn('[Cuckoo Code] Failed to read plugin scan root:', err && err.message ? err.message : String(err));
  }

  const skillsSection = buildSkillsSection(scanSkills(selectedDir, pluginRoots.skillDirs));
  const agentsSection = buildAgentsSection(scanAgents(selectedDir, pluginRoots.agentDirs));
  // 无 paths 的规则：始终注入（「## 项目规则」章节）
  const rulesSection = buildUnscopedRulesSection(getUnscopedRules(scanRules(selectedDir, pluginRoots.ruleDirs)));

  const placeholders: Record<string, string> = {
    '{{TOOL_API_TYPES}}': toolApiTypes,
    '{{TOOLS_LIST}}': toolsDescription,
    '{{TOOL_SECTIONS}}': promptSections,
    '{{PLATFORM_INFO}}': platformInfo,
    '{{PROJECT_DIR}}': selectedDir,
    '{{PROJECT_INTRO_SECTION}}': projectIntroSection,
    '{{MCP_SECTION}}': mcpSection,
    '{{SKILLS_SECTION}}': skillsSection,
    '{{AGENTS_SECTION}}': agentsSection,
    '{{PROJECT_RULES_SECTION}}': rulesSection,
  };
  let combined = tpl.content;
  for (const [key, value] of Object.entries(placeholders)) {
    combined = combined.split(key).join(value);
  }


  // 压缩后初始化：末尾追加提示，让 AI 接着之前的工作继续
  if (isCompaction) {
    combined += '\n\n---\n\nPlease continue your previous work';
  }

  return { prompt: combined };
}

export { PROMPT_DIR, loadTemplate, buildPrompt, injectPromptSettingReader, customTemplateKey, getCustomTemplate };
