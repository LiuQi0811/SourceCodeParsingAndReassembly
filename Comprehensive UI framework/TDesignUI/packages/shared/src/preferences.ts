// 账号偏好：存在后端、跟着登录用户走（列设置这种「我的视角」不该绑在这台机器上）。
// 没配后端 / 没登录 / 接口不存在，一律当作「没存过」，调用方回落到本机存储——
// 同步失败绝不能把页面拦住，界面永远先能用。
import { api, hasApiBackend } from './api';

/** 存进去的壳与落盘一致：版本号 + 值，结构变了靠版本号丢弃旧值 */
interface PreferencePayload {
  version: number;
  value: unknown;
}

const PREFERENCE_PATH = '/me/preferences';

function isPayload(value: unknown): value is PreferencePayload {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.version === 'number' && 'value' in record;
}

/**
 * 读一份账号偏好。没后端、没存过（404）、登录失效、网络失败都返回 null。
 * 值不做结构校验：调用方手里的守卫（`toColumnView` 这类）才是最后一道防线。
 */
export async function readRemotePreference(key: string, version: number): Promise<unknown | null> {
  if (!hasApiBackend()) return null;
  try {
    const payload = await api.get<unknown>(`${PREFERENCE_PATH}/${encodeURIComponent(key)}`);
    if (!isPayload(payload) || payload.version !== version) return null;
    return payload.value;
  } catch {
    return null;
  }
}

/** 写一份账号偏好。失败只返回 false，不抛：本机存储已经写了，同步失败不该弹错 */
export async function writeRemotePreference(
  key: string,
  version: number,
  value: unknown,
): Promise<boolean> {
  if (!hasApiBackend()) return false;
  try {
    await api.put<unknown>(`${PREFERENCE_PATH}/${encodeURIComponent(key)}`, { version, value });
    return true;
  } catch {
    return false;
  }
}

/** 删掉一份账号偏好（「恢复默认」用）。同样失败只返回 false，不抛 */
export async function clearRemotePreference(key: string): Promise<boolean> {
  if (!hasApiBackend()) return false;
  try {
    await api.del<unknown>(`${PREFERENCE_PATH}/${encodeURIComponent(key)}`);
    return true;
  } catch {
    return false;
  }
}

/*
 * 集合级共享偏好：不属于某一个人，而是「这个集合大家都能看见的那一份」。
 * 共享视图就存在这里。读不需要额外权限（登录即可），写要求对该集合有写权限——
 * 否则谁都能改别人看到的默认视角。
 */
const SHARED_PREFERENCE_PATH = '/shared-preferences';

/** 读一份共享偏好。没后端、没存过（404）、网络失败都回 null，读不到就当没有 */
export async function readSharedPreference(key: string, version: number): Promise<unknown | null> {
  if (!hasApiBackend()) return null;
  try {
    const payload = await api.get<unknown>(`${SHARED_PREFERENCE_PATH}/${encodeURIComponent(key)}`);
    if (!isPayload(payload) || payload.version !== version) return null;
    return payload.value;
  } catch {
    return null;
  }
}

/** 写一份共享偏好。403（没集合写权限）与其他失败一样只回 false，不抛 */
export async function writeSharedPreference(
  key: string,
  version: number,
  value: unknown,
): Promise<boolean> {
  if (!hasApiBackend()) return false;
  try {
    await api.put<unknown>(`${SHARED_PREFERENCE_PATH}/${encodeURIComponent(key)}`, {
      version,
      value,
    });
    return true;
  } catch {
    return false;
  }
}

/** 清掉一份共享偏好（最后一条共享视图被取消共享时用） */
export async function clearSharedPreference(key: string): Promise<boolean> {
  if (!hasApiBackend()) return false;
  try {
    await api.del<unknown>(`${SHARED_PREFERENCE_PATH}/${encodeURIComponent(key)}`);
    return true;
  } catch {
    return false;
  }
}
