// 把「内存状态」落到 localStorage 的通用工具。
// 三条底线：读不到 / 数据被手改坏 / 版本过期，都退回默认值而不是让页面崩；
// 写不进去（配额满、隐私模式）只返回 false，不影响当前操作。
import { resolveStorage, type KeyValueStorage } from './theme';

/** 落盘时套一层壳：版本号 + 值。以后结构变了，靠版本号决定丢弃还是迁移 */
export interface PersistedPayload<T> {
  version: number;
  value: T;
}

function isPayload(value: unknown): value is PersistedPayload<unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.version === 'number' && 'value' in record;
}

/**
 * 读一份落盘状态。`guard` 负责校验 value 的真实结构 —— 它是最后一道防线：
 * 手改过的 localStorage、别的应用同名前缀的数据，都会被这里拦掉。
 */
export function readPersisted<T>(
  storage: KeyValueStorage | null,
  key: string,
  version: number,
  guard: (value: unknown) => value is T,
): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isPayload(parsed) || parsed.version !== version) return null;
    return guard(parsed.value) ? parsed.value : null;
  } catch {
    // JSON 坏了、storage 被禁用：当作没存过
    return null;
  }
}

/** 写一份落盘状态。返回是否真的写进去了（配额满时为 false，调用方可忽略） */
export function writePersisted<T>(
  storage: KeyValueStorage | null,
  key: string,
  version: number,
  value: T,
): boolean {
  if (!storage) return false;
  try {
    const payload: PersistedPayload<T> = { version, value };
    storage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** 删掉落盘状态：用于「恢复默认」，避免下次启动又读到旧数据 */
export function clearPersisted(storage: KeyValueStorage | null, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem?.(key);
  } catch {
    // 没删掉也不影响：下次读取会走版本 / 结构校验
  }
}

/** 归一化的默认存储：浏览器里就是 localStorage，测试里显式传假对象 */
export function defaultStorage(): KeyValueStorage | null {
  return resolveStorage();
}
