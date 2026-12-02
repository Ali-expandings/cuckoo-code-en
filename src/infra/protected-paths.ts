/**
 * 受保护路径（用户数据目录）
 *
 * `~/.cuckoo/` 下的存档类数据不应被文件工具（write/edit/deleteFile）直接修改：
 *  - `snapshots/`：快照存档，语义上"冻结"，只能通过快照功能管理
 *  - `memories.json`：用户记忆，应通过 remember/forgetMemory 工具管理
 *
 * 本模块供 tools 层调用（infra 是最底层，无依赖违规）。
 * 注意：bash/pwsh 无法可靠拦截（任意命令），这是黑名单固有局限。
 */
import path from 'node:path';
import os from 'node:os';

/** 用户数据目录（可用 CUCKOO_HOME 覆盖，供测试隔离） */
function getUserDir(): string {
  const override = process.env.CUCKOO_HOME;
  return override ? override : path.join(os.homedir(), '.cuckoo');
}

/**
 * 判断绝对路径是否属于受保护路径。
 * @param absPath 已解析的绝对路径
 * @returns 命中时返回原因（中文），否则 null
 */
function isProtectedPath(absPath: string): string | null {
  if (!absPath || typeof absPath !== 'string') return null;
  const normalized = path.resolve(absPath);
  const snapshotsDir = path.resolve(path.join(getUserDir(), 'snapshots'));
  const memoriesFile = path.resolve(path.join(getUserDir(), 'memories.json'));

  if (normalized === snapshotsDir || normalized.startsWith(snapshotsDir + path.sep)) {
    return 'Snapshot archive folder (protected, modification or deletion via file tools is prohibited; please use the snapshot management feature)';
  }
  if (normalized === memoriesFile) {
    return 'User memory data (protected, please use remember/forgetMemory tool)';
  }
  return null;
}

export { isProtectedPath, getUserDir };
