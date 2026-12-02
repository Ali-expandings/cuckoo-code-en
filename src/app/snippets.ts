/**
 * 快捷提示词（Snippets）管理
 *
 * 存储：~/.cuckoo/snippets.json（用户级，所有项目通用）
 * 可用环境变量 CUCKOO_HOME 覆盖（测试隔离）。
 *
 * 数据模型：
 *   { id: string, name: string, content: string, autoSend: boolean }
 *
 * 首次读写时若文件不存在，写入 3 条默认提示词。
 * 之后完全由用户掌控（可增/删/改）。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export interface Snippet {
  id: string;
  name: string;
  content: string;
  autoSend: boolean;
}

/** 用户级目录（可用 CUCKOO_HOME 覆盖，供测试隔离） */
function getUserDir(): string {
  const override = process.env.CUCKOO_HOME;
  return override ? override : path.join(os.homedir(), '.cuckoo');
}

function getSnippetsFile(): string {
  return path.join(getUserDir(), 'snippets.json');
}

/** 三条默认提示词（原文取自旧 overlay 实现） */
function defaultSnippets(): Snippet[] {
  return [
    {
      id: 'default-gen-doc',
      name: 'Generate project description',
      content: 'Generate a claude.md-like project description file based on the current project, and place it at .cuckoo/CUCKOO.md in the current project',
      autoSend: true,
    },
    {
      id: 'default-immersive',
      name: 'Immersive chat',
      content: 'From now on, check with me on every question you have -- and on every choice you would otherwise make without asking. Ask me one question at a time, wait for my answer, then ask the next one. Give me options to pick from, and always include an "other" option. Thanks!',
      autoSend: true,
    },
    {
      id: 'default-continue',
      name: 'Stuck? Click me',
      content: 'Got stuck earlier, please continue. Love you',
      autoSend: true,
    },
  ];
}

/** 校验并规整单条 snippet */
function normalizeSnippet(raw: any): Snippet | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const content = typeof raw.content === 'string' ? raw.content : '';
  if (!name || !content.trim()) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : 'snip-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    name,
    content,
    autoSend: raw.autoSend !== false, // 默认 true
  };
}

/**
 * 读取全部 snippets。
 * 文件不存在 → 写入 3 条默认并返回。
 */
function listSnippets(): Snippet[] {
  const file = getSnippetsFile();
  try {
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (Array.isArray(raw)) {
        const list = raw.map(normalizeSnippet).filter(Boolean) as Snippet[];
        return list;
      }
    }
  } catch (err: any) {
    console.error('[Snippets] Failed to read:', err.message);
  }
  // 首次：写入默认
  const defaults = defaultSnippets();
  saveSnippets(defaults);
  return defaults;
}

/** 整体覆盖写入 */
function saveSnippets(list: any): boolean {
  const file = getSnippetsFile();
  try {
    const arr = Array.isArray(list) ? list : [];
    const clean = arr.map(normalizeSnippet).filter(Boolean) as Snippet[];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(clean, null, 2), 'utf-8');
    console.log('[Snippets] Written:', file);
    return true;
  } catch (err: any) {
    console.error('[Snippets] Failed to write:', err.message);
    return false;
  }
}

export { listSnippets, saveSnippets, getSnippetsFile, defaultSnippets };
