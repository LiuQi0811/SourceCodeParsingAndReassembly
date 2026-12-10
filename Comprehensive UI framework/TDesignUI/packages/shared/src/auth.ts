// 登录态：一个纯状态机 + 一份落盘 + 一个权限判断，不碰路由、不碰框架。
// 路由守卫与登录页都只读这一份状态，所以「有没有登录」「能不能点这个按钮」两端结论一定一致。
import { api, configureApi, hasApiBackend, setApiToken } from './api';
import { clearPersisted, defaultStorage, readPersisted, writePersisted } from './storage';
import type { KeyValueStorage } from './theme';

export const AUTH_STORAGE_KEY = 'tds-auth';
export const AUTH_STORAGE_VERSION = 1;

/** 登录用户：roles 只用于展示，真正的开关是 permissions */
export interface AuthUser {
  id: string;
  name: string;
  roles: readonly string[];
  permissions: readonly string[];
}

export type AuthStatus = 'anonymous' | 'authenticated';

export interface AuthSnapshot {
  status: AuthStatus;
  user: AuthUser | null;
  /** 空串表示没登录；`connectAuthToApi` 拿它同步 Authorization 头 */
  token: string;
  /** 被动登出的原因（401 / 过期）；主动退出为 ''，登录页据此给提示 */
  reason: string;
}

export interface AuthStore {
  get: () => AuthSnapshot;
  subscribe: (listener: (snapshot: AuthSnapshot) => void) => () => void;
  /** 登录成功后调一次：写内存 + 落盘 + 通知订阅者 */
  setSession: (token: string, user: AuthUser, refreshToken?: string) => void;
  /** 续期凭证：只给 refreshToken() 用，不进快照（页面拿到也没用，还容易误存） */
  getRefreshToken: () => string;
  /** 退出登录；reason 是给页面看的提示文案 */
  logout: (reason?: string) => void;
  /** 有没有这个权限；支持 `tickets:*` 这种前缀通配与全局 `*` */
  can: (permission: string) => boolean;
  canAny: (permissions: readonly string[]) => boolean;
  /**
   * 重新读落盘会话，把别的标签页做的改动（登录 / 换了 token / 退出）接到本页。
   * 返回是否采纳了不同的会话——续期前先调它，能省掉一次多余（且危险）的轮换。
   */
  sync: () => boolean;
  /** 跨标签页续期锁：抢到返回 true，别的页还持着（且没过期）返回 false */
  lockRefresh: (ttlMs?: number) => boolean;
  /** 释放续期锁：只删自己上的那把，别人的锁不动 */
  releaseRefresh: () => void;
}

export interface AuthStoreOptions {
  storageKey?: string;
  version?: number;
  storage?: KeyValueStorage | null;
}

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    Array.isArray(record.roles) &&
    Array.isArray(record.permissions) &&
    record.roles.every((role) => typeof role === 'string') &&
    record.permissions.every((permission) => typeof permission === 'string')
  );
}

interface PersistedSession {
  token: string;
  user: AuthUser;
  /** 老版本会话里没有这个字段：照样认，只是不能静默续期，401 时会退回登录页 */
  refreshToken?: string;
}

function isPersistedSession(value: unknown): value is PersistedSession {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  const refreshOk = record.refreshToken === undefined || typeof record.refreshToken === 'string';
  return (
    typeof record.token === 'string' && record.token !== '' && isAuthUser(record.user) && refreshOk
  );
}

/**
 * 跨标签页续期锁：refresh token 是轮换的，两个标签页同时拿同一个去换，
 * 后到的那次必然 401，还会把先换到的新会话一起作废——表现就是「明明没退，突然全掉线」。
 * 锁落在同一个 storage 里，抢到的那页去换，其他页等它换完直接读结果。
 */
interface RefreshLock {
  owner: string;
  expiresAt: number;
}

const REFRESH_LOCK_SUFFIX = ':refresh-lock';
const REFRESH_LOCK_TTL_MS = 10_000;
const REFRESH_WAIT_MS = 4_000;
const REFRESH_WAIT_STEP_MS = 50;

function isRefreshLock(value: unknown): value is RefreshLock {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.owner === 'string' && typeof record.expiresAt === 'number';
}

/** 权限匹配：`*` 全通、`tickets:*` 通配同前缀，其余要求完全相等 */
export function hasPermission(granted: readonly string[], permission: string): boolean {
  return granted.some((grant) => {
    if (grant === '*') return true;
    if (grant === permission) return true;
    return grant.endsWith(':*') && permission.startsWith(`${grant.slice(0, -1)}`);
  });
}

/**
 * 页面判断「这个按钮能不能点」的统一口径：
 * 没配后端（纯前端演示）不做权限拦截，配了后端就按登录用户的 permissions 判。
 */
export function allows(snapshot: AuthSnapshot, permission: string): boolean {
  if (!hasApiBackend()) return true;
  return hasPermission(snapshot.user?.permissions ?? [], permission);
}

export function createAuthStore(options: AuthStoreOptions = {}): AuthStore {
  const storageKey = options.storageKey ?? AUTH_STORAGE_KEY;
  const version = options.version ?? AUTH_STORAGE_VERSION;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  // 续期锁另存一把键：锁的是「谁在换凭证」，跟会话本身分开，过期了也不影响登录态
  const lockKey = `${storageKey}${REFRESH_LOCK_SUFFIX}`;
  const owner = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const persisted = readPersisted(storage, storageKey, version, isPersistedSession);
  let refreshToken = persisted?.refreshToken ?? '';
  let snapshot: AuthSnapshot = persisted
    ? { status: 'authenticated', user: persisted.user, token: persisted.token, reason: '' }
    : { status: 'anonymous', user: null, token: '', reason: '' };
  const listeners = new Set<(next: AuthSnapshot) => void>();

  const emit = () => listeners.forEach((listener) => listener(snapshot));

  return {
    get: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setSession: (token, user, nextRefreshToken) => {
      if (!token) return;
      // 不传 refreshToken 时保留原来的：续期接口可能只回新 access token
      if (nextRefreshToken !== undefined) refreshToken = nextRefreshToken;
      snapshot = { status: 'authenticated', user, token, reason: '' };
      writePersisted<PersistedSession>(storage, storageKey, version, { token, user, refreshToken });
      emit();
    },
    getRefreshToken: () => refreshToken,
    logout: (reason = '') => {
      const changed = snapshot.status !== 'anonymous' || reason !== '';
      snapshot = { status: 'anonymous', user: null, token: '', reason };
      refreshToken = '';
      clearPersisted(storage, storageKey);
      if (changed) emit();
    },
    can: (permission) => {
      const { status, user } = snapshot;
      return status === 'authenticated' && !!user && hasPermission(user.permissions, permission);
    },
    canAny: (permissions) => {
      const { status, user } = snapshot;
      if (status !== 'authenticated' || !user) return false;
      return permissions.some((permission) => hasPermission(user.permissions, permission));
    },
    sync: () => {
      const next = readPersisted(storage, storageKey, version, isPersistedSession);
      if (!next) {
        // 别的标签页退出了：本页也退，否则这边还拿着一个已经作废的 token 到处请求
        if (snapshot.status !== 'authenticated') return false;
        snapshot = { status: 'anonymous', user: null, token: '', reason: '' };
        refreshToken = '';
        emit();
        return true;
      }
      const same =
        next.token === snapshot.token &&
        JSON.stringify(next.user) === JSON.stringify(snapshot.user ?? null) &&
        (next.refreshToken ?? '') === refreshToken;
      if (same) return false;
      // 老会话没存 refreshToken 时保留内存里那个，避免「同步一下就丢了续期能力」
      refreshToken = next.refreshToken ?? refreshToken;
      snapshot = { status: 'authenticated', user: next.user, token: next.token, reason: '' };
      emit();
      return true;
    },
    lockRefresh: (ttlMs = REFRESH_LOCK_TTL_MS) => {
      // 没有 storage 就没有第二个标签页，锁直接算抢到
      if (!storage) return true;
      const current = readPersisted(storage, lockKey, version, isRefreshLock);
      if (current && current.owner !== owner && current.expiresAt > Date.now()) return false;
      return writePersisted<RefreshLock>(storage, lockKey, version, {
        owner,
        expiresAt: Date.now() + ttlMs,
      });
    },
    releaseRefresh: () => {
      if (!storage) return;
      const current = readPersisted(storage, lockKey, version, isRefreshLock);
      if (current && current.owner === owner) clearPersisted(storage, lockKey);
    },
  };
}

export interface SignInInput {
  username: string;
  password: string;
}

export interface SignInResult {
  token: string;
  user: AuthUser;
  /** 续期凭证：有了它 access token 过期才能静默换新的，没有就还是过期即登出 */
  refreshToken?: string;
}

/**
 * 登录请求本身：只认 `{ token, user }` 这种回包形状。
 * 怎么存、存哪儿由 authStore 决定，这样换登录接口（扫码 / SSO）只改这一层。
 */
export async function requestSignIn(
  input: SignInInput,
  path = '/auth/login',
): Promise<SignInResult> {
  const payload = await api.post<unknown>(path, input);
  const record = (payload ?? {}) as Record<string, unknown>;
  const token = typeof record.token === 'string' ? record.token : '';
  const user = record.user;
  if (!token) {
    throw new Error('登录失败：响应里没有 token');
  }
  if (!isAuthUser(user)) {
    throw new Error('登录失败：响应里的 user 结构不对');
  }
  const refreshToken = typeof record.refreshToken === 'string' ? record.refreshToken : undefined;
  return { token, user, refreshToken };
}

/** 登录 = 请求 + 存会话，页面只关心成功与否 */
export async function signIn(
  store: AuthStore,
  input: SignInInput,
  path = '/auth/login',
): Promise<AuthUser> {
  const result = await requestSignIn(input, path);
  store.setSession(result.token, result.user, result.refreshToken);
  return result.user;
}

/**
 * 刷新会话：拿当前 token 重新问一次后端「我是谁」。
 * token 不变、只换 user —— 角色、显示名、权限都可能被后台改过，
 * 所以这里不动登录态，写完就通知订阅者，页面的列、按钮、只读态自然重算。
 * 401 交给 onUnauthorized 统一被动登出，这里只管成功路径与回包校验。
 */
export async function refreshSession(store: AuthStore, path = '/auth/me'): Promise<AuthUser> {
  const snapshot = store.get();
  if (snapshot.status !== 'authenticated' || !snapshot.token) {
    throw new Error('刷新权限失败：当前没有登录');
  }
  const payload = await api.get<unknown>(path);
  if (!isAuthUser(payload)) {
    throw new Error('刷新权限失败：响应里的 user 结构不对');
  }
  // 这一趟里可能撞过 401 并已经续了期：写回时用「现在」的 token，
  // 否则会把刚换到的新凭证又盖回那个已经作废的旧 token，下一脚请求重新 401，无限刷新。
  store.setSession(store.get().token || snapshot.token, payload);
  return payload;
}

/** 退出：先请求通知后端（失败也照常清本地，不能让用户卡在登录态） */
export async function signOut(store: AuthStore, path = '/auth/logout'): Promise<void> {
  if (hasApiBackend()) {
    try {
      await api.post<unknown>(path);
    } catch {
      // 后端不认这个 token 也无所谓，本地必须退掉
    }
  }
  store.logout();
}

/**
 * 静默续期：拿 refresh token 换一对新凭证（access + 新的 refresh）。
 * 成功返回 true 并就地更新会话，请求层负责把原先 401 的那个请求重放一次；
 * 失败返回 false —— 调用方按「没救回来」处理，走正常登出。
 * 自身用 skipRecover：续期接口再 401 说明 refresh token 也废了，不能递归重放。
 */
export interface RefreshOptions {
  /** 锁的租期：抢到锁的页面崩了，超过这个时间别的页可以接手 */
  lockTtlMs?: number;
  /** 别的标签页正在续期时最多等多久 */
  waitMs?: number;
  /** 等待期间多久看一眼落盘的新 token */
  waitStepMs?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * 静默续期：拿 refresh token 换一对新凭证（access + 新的 refresh）。
 * 成功返回 true 并就地更新会话，请求层负责把原先 401 的那个请求重放一次；
 * 失败返回 false —— 调用方按「没救回来」处理，走正常登出。
 * 自身用 skipRecover：续期接口再 401 说明 refresh token 也废了，不能递归重放。
 *
 * 多标签页：先看落盘有没有被别的页换过（换过就直接重放，省一次轮换），
 * 再抢锁——抢不到就等那一页换完，绝不并发拿同一个 refresh token 去换。
 */
export async function refreshAccessToken(
  store: AuthStore,
  path = '/auth/refresh',
  options: RefreshOptions = {},
): Promise<boolean> {
  const {
    lockTtlMs = REFRESH_LOCK_TTL_MS,
    waitMs = REFRESH_WAIT_MS,
    waitStepMs = REFRESH_WAIT_STEP_MS,
  } = options;
  const before = store.get();
  if (before.status !== 'authenticated') return false;
  const usedToken = before.token;

  // 这一页也可能是「后知后觉」的那页：别的标签页早就换过了，直接跟上
  if (store.sync()) {
    const synced = store.get();
    if (synced.status !== 'authenticated') return false;
    if (synced.token !== usedToken) return true;
  }
  if (!store.getRefreshToken()) return false;

  if (!store.lockRefresh(lockTtlMs)) {
    for (let waited = 0; waited < waitMs; waited += waitStepMs) {
      await sleep(waitStepMs);
      if (store.sync() && store.get().token !== usedToken) return true;
    }
    // 占着锁的那页既没换成也没放开：这边按失败处理，交给上层登出
    return false;
  }

  try {
    // 抢到锁之后再读一次凭证：等锁的这段时间里可能刚被别的页轮换过
    const refreshToken = store.getRefreshToken();
    if (!refreshToken) return false;
    const payload = await api.post<unknown>(path, { refreshToken }, { skipRecover: true });
    const record = (payload ?? {}) as Record<string, unknown>;
    const token = typeof record.token === 'string' ? record.token : '';
    if (!token) return false;
    // 后端可以只回 token（user 没变），也可以顺手把改了权限的 user 一起回
    const user = isAuthUser(record.user) ? record.user : store.get().user;
    if (!user) return false;
    const nextRefreshToken =
      typeof record.refreshToken === 'string' ? record.refreshToken : undefined;
    store.setSession(token, user, nextRefreshToken);
    return true;
  } catch {
    return false;
  } finally {
    store.releaseRefresh();
  }
}

/**
 * 把登录态接到请求层：token 同步到 Authorization 头；
 * 收到 401 先试一次静默续期并重放，续不回来才被动登出。
 * 应用要在 configureApi 之后调一次（生成的 store 也依赖这个顺序）。
 */
export interface ConnectAuthOptions {
  /** 续期接口，默认 /auth/refresh */
  refreshPath?: string;
  /** 续不回来时的提示文案 */
  expiredReason?: string;
}

export function connectAuthToApi(store: AuthStore, options: ConnectAuthOptions = {}): void {
  const { refreshPath = '/auth/refresh', expiredReason = '登录已过期，请重新登录' } = options;
  setApiToken(store.get().token || null);
  store.subscribe((next) => setApiToken(next.token || null));
  // 单飞：一页上并发好几个 401 时只换一次凭证。refresh token 是轮换的，
  // 真发两次第二次必然失效，还会把刚换到的新会话一起带走。
  let inflight: Promise<boolean> | null = null;
  configureApi({
    recoverUnauthorized: () => {
      if (!hasApiBackend() || !store.getRefreshToken()) return Promise.resolve(false);
      inflight ??= refreshAccessToken(store, refreshPath).finally(() => {
        inflight = null;
      });
      return inflight;
    },
    onUnauthorized: () => store.logout(expiredReason),
  });
}
