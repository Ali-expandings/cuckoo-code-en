/**
 * Provider 运行时字段校验（D14）
 * TS 类型运行时被擦除，"必须实现接口"的真正强制靠此函数。
 * 内置与自定义 provider 都必须通过。
 */
import type { Provider } from './types.js';

/** 校验 provider；返回错误描述，通过返回 null */
export function validateProvider(p: any): string | null {
  if (!p || typeof p !== 'object') return 'must be an object';
  if (!p.id || typeof p.id !== 'string') return 'missing id';
  if (!p.name || typeof p.name !== 'string') return 'missing name';
  if (!p.homeUrl || typeof p.homeUrl !== 'string') return 'missing homeUrl';
  if (!p.sessionUrlBase || typeof p.sessionUrlBase !== 'string') return 'Missing sessionUrlBase';
  if (typeof p.matchesUrl !== 'function') return 'missing matchesUrl method';
  if (typeof p.extractSessionId !== 'function') return 'missing extractSessionId method';
  return null;
}

/** 校验并断言（不通过则抛错），返回原对象 */
export function assertProvider(p: any): Provider {
  const err = validateProvider(p);
  if (err) throw new Error(err);
  return p as Provider;
}
