/**
 * 生成系统提示词里的「可用技能」章节
 *
 * 渐进式披露：只展示 name + description(+when_to_use)，路径给出 SKILL.md 绝对路径，
 * 由 AI 按需 read 全文。description 与 when_to_use 合计截断 1536 字符（对齐 Claude Code）。
 */
import type { SkillMeta } from './types.js';

/** description + when_to_use 合计上限（对齐 Claude Code） */
const DESC_LIMIT = 1536;

/** 拼单条技能的展示文本（name：description） */
function formatSkillLine(s: SkillMeta): string {
  let desc = s.description;
  if (s.whenToUse) desc += '; Applicable scenarios:' + s.whenToUse;
  if (desc.length > DESC_LIMIT) desc = desc.slice(0, DESC_LIMIT) + '…';
  return '- ' + s.name + '：' + desc + '\n  Path:' + s.skillPath;
}

/**
 * 生成「可用技能」章节。无技能时返回空串。
 * @param skills 技能列表
 */
export function buildSkillsSection(skills: SkillMeta[]): string {
  const list = skills || [];
  const lines: string[] = [];
  lines.push('## Available Skills');
  lines.push('');
  if (list.length > 0) {
    lines.push('When a task is related to a skill, you must first use read to read the full SKILL.md file, and then follow the instructions inside.');
    lines.push('If a skill comes with scripts, run them using bash/pwsh according to the instructions in SKILL.md (with the path relative to that skill\'s folder).');
    lines.push('If the SKILL.md content is truncated, continue reading using the offset parameter of read.');
    lines.push('');
    for (const s of list) lines.push(formatSkillLine(s));
  } else {
    lines.push('(No installed skills currently)');
  }
  lines.push('');
  lines.push('If you need a certain skill (such as domain-specific workflows/guidelines/scripts), you can prompt the user to install it—this app supports skills.');
  lines.push('');
  return lines.join('\n');
}
