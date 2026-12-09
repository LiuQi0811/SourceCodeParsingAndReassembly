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
  setSession: (token: string, user: AuthUser) => void;
  /** 退出登录；reason 是给页面看的提示文案 */
  logout: (reason?: string) => void;
  /** 有没有这个权限；支持 `tickets:*` 这种前缀通配与全局 `*` */
  can: (permission: string) => boolean;
  canAny: (permissions: readonly string[]) => boolean;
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
}

function isPersistedSession(value: unknown): value is PersistedSession {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.token === 'string' && record.token !== '' && isAuthUser(record.user);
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

  const persisted = readPersisted(storage, storageKey, version, isPersistedSession);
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
    setSession: (token, user) => {
      if (!token) return;
      snapshot = { status: 'authenticated', user, token, reason: '' };
      writePersisted<PersistedSession>(storage, storageKey, version, { token, user });
      emit();
    },
    logout: (reason = '') => {
      const changed = snapshot.status !== 'anonymous' || reason !== '';
      snapshot = { status: 'anonymous', user: null, token: '', reason };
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
  };
}

export interface SignInInput {
  username: string;
  password: string;
}

export interface SignInResult {
  token: string;
  user: AuthUser;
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
  return { token, user };
}

/** 登录 = 请求 + 存会话，页面只关心成功与否 */
export async function signIn(
  store: AuthStore,
  input: SignInInput,
  path = '/auth/login',
): Promise<AuthUser> {
  const result = await requestSignIn(input, path);
  store.setSession(result.token, result.user);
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
  store.setSession(snapshot.token, payload);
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
 * 把登录态接到请求层：token 同步到 Authorization 头，收到 401 直接被动登出。
 * 应用要在 configureApi 之后调一次（生成的 store 也依赖这个顺序）。
 */
export function connectAuthToApi(store: AuthStore): void {
  setApiToken(store.get().token || null);
  store.subscribe((next) => setApiToken(next.token || null));
  configureApi({
    onUnauthorized: () => store.logout('登录已过期，请重新登录'),
  });
}
