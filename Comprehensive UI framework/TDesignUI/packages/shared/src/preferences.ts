// 账号偏好：存在后端、跟着登录用户走（列设置这种「我的视角」不该绑在这台机器上）。
// 没配后端 / 没登录 / 接口不存在，一律当作「没存过」，调用方回落到本机存储——
// 同步失败绝不能把页面拦住，界面永远先能用。
import { api, hasApiBackend } from './api';
import { isHttpError } from './http';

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

/*
 * 共享区里的「一条」按版本写（If-Match CAS）。
 * 为什么不满足于上面那个整份写：它是「先读、再改、再写」三步，
 * 两个人同时发布**不同的**视图时，各自手里那份都不含对方的条目，后写的那份把对方抹掉，
 * 而双方都以为自己成功了 —— 前端再怎么比 rev 也补不上这个窗口。
 * 这里把比较与写入交给服务端在同一个请求里做：赢的拿到新 rev，输的拿到 409 与对方那一条。
 */
export interface SharedViewConflictRow {
  /** 这条视图的名字 */
  name: string;
  /** 谁改的；服务端没给就是空串 */
  ownerName: string;
  /** 什么时候改的（服务端时间，精确到秒） */
  at: string;
  /** 409 但服务端说这条已经没了（被撤掉），还是「被别人改成了新的一版」 */
  gone: boolean;
}

export type SharedViewWriteOutcome =
  | { ok: true; rev: number }
  /** conflict 非空表示 409（版本对不上）；为 null 表示别的失败（没权限、断网、没后端） */
  | { ok: false; conflict: { rev: number; row: unknown } | null };

/** 把 409 回包里的那一条读成人话：缺字段一律给空串，界面不显示 undefined */
export function readConflictRow(row: unknown): SharedViewConflictRow {
  if (!row || typeof row !== 'object') {
    return { name: '', ownerName: '', at: '', gone: true };
  }
  const record = row as Record<string, unknown>;
  return {
    name: typeof record.name === 'string' ? record.name : '',
    ownerName: typeof record.ownerName === 'string' ? record.ownerName : '',
    at: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    gone: false,
  };
}

const SHARED_VIEW_PATH = '/shared-views';

function readConflictPayload(body: unknown): { rev: number; row: unknown } | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  if (typeof record.rev !== 'number') return null;
  return { rev: record.rev, row: record.row ?? null };
}

/**
 * 写共享区里的某一条。
 * `rev` 是「我以为这条现在是第几版」：新建传 0，改已有的传读到的那个数。
 */
export async function writeSharedView(
  key: string,
  version: number,
  id: string,
  view: { name: string; search: string; pinned: boolean },
  rev: number,
): Promise<SharedViewWriteOutcome> {
  if (!hasApiBackend()) return { ok: false, conflict: null };
  try {
    const result = await api.put<unknown>(
      `${SHARED_VIEW_PATH}/${encodeURIComponent(key)}/${encodeURIComponent(id)}`,
      { version, view },
      { headers: { 'If-Match': String(rev) } },
    );
    const saved = result && typeof result === 'object' ? (result as Record<string, unknown>) : {};
    return { ok: true, rev: typeof saved.rev === 'number' ? saved.rev : rev + 1 };
  } catch (error) {
    // 只有 409 才算「有人抢先一步」，其余（403 没权限、断网、后端没实现）都当普通失败
    if (isHttpError(error) && error.status === 409) {
      const conflict = readConflictPayload(error.body);
      return { ok: false, conflict: conflict ?? { rev, row: null } };
    }
    return { ok: false, conflict: null };
  }
}

/** 撤掉共享区里的某一条，同样按版本：撤的是不是我看到的那一版，得先对上 */
export async function deleteSharedView(
  key: string,
  id: string,
  rev: number,
): Promise<SharedViewWriteOutcome> {
  if (!hasApiBackend()) return { ok: false, conflict: null };
  try {
    await api.del<unknown>(
      `${SHARED_VIEW_PATH}/${encodeURIComponent(key)}/${encodeURIComponent(id)}`,
      undefined,
      { headers: { 'If-Match': String(rev) } },
    );
    return { ok: true, rev: 0 };
  } catch (error) {
    if (isHttpError(error) && error.status === 409) {
      const conflict = readConflictPayload(error.body);
      return { ok: false, conflict: conflict ?? { rev, row: null } };
    }
    return { ok: false, conflict: null };
  }
}
