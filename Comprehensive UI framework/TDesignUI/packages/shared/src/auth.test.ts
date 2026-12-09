import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, configureApi, setApiToken } from './api';
import {
  AUTH_STORAGE_KEY,
  allows,
  connectAuthToApi,
  createAuthStore,
  hasPermission,
  refreshSession,
  requestSignIn,
  signIn,
  signOut,
  type AuthUser,
} from './auth';
import type { KeyValueStorage } from './theme';

function memoryStorage(seed: Record<string, string> = {}): KeyValueStorage & {
  dump: () => Record<string, string>;
} {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

const admin: AuthUser = {
  id: 'u-1',
  name: '管理员',
  roles: ['admin'],
  permissions: ['tickets:read', 'tickets:write'],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function resetApi(): void {
  configureApi({ baseUrl: '', headers: {}, onUnauthorized: undefined });
}

afterEach(resetApi);

describe('权限匹配', () => {
  it('精确相等才通过', () => {
    expect(hasPermission(['tickets:read'], 'tickets:read')).toBe(true);
    expect(hasPermission(['tickets:read'], 'tickets:write')).toBe(false);
  });

  it('支持前缀通配与全局通配', () => {
    expect(hasPermission(['tickets:*'], 'tickets:write')).toBe(true);
    expect(hasPermission(['tickets:*'], 'bills:write')).toBe(false);
    expect(hasPermission(['*'], 'anything')).toBe(true);
  });

  it('前缀不能误伤同名前缀的其他资源', () => {
    expect(hasPermission(['ticket:*'], 'tickets:write')).toBe(false);
  });
});

describe('页面权限口径', () => {
  it('没配后端时不做拦截，纯前端演示照样能改', () => {
    const store = createAuthStore({ storage: memoryStorage() });
    expect(allows(store.get(), 'tickets:write')).toBe(true);
  });

  it('配了后端就按用户权限判，未登录一律拒绝', () => {
    configureApi({ baseUrl: 'https://api.test' });
    const store = createAuthStore({ storage: memoryStorage() });
    expect(allows(store.get(), 'tickets:write')).toBe(false);

    store.setSession('t-1', { ...admin, permissions: ['tickets:read'] });
    expect(allows(store.get(), 'tickets:write')).toBe(false);
    store.setSession('t-2', admin);
    expect(allows(store.get(), 'tickets:write')).toBe(true);
  });
});

describe('authStore', () => {
  it('默认是未登录，can 一律 false', () => {
    const store = createAuthStore({ storage: memoryStorage() });
    expect(store.get()).toEqual({ status: 'anonymous', user: null, token: '', reason: '' });
    expect(store.can('tickets:read')).toBe(false);
  });

  it('登录后写内存并落盘，重新建 store 仍是登录态', () => {
    const storage = memoryStorage();
    const store = createAuthStore({ storage });
    store.setSession('token-1', admin);

    expect(store.get().status).toBe('authenticated');
    expect(store.can('tickets:write')).toBe(true);
    expect(store.canAny(['bills:write', 'tickets:read'])).toBe(true);

    const revived = createAuthStore({ storage });
    expect(revived.get().token).toBe('token-1');
    expect(revived.get().user?.name).toBe('管理员');
  });

  it('退出清掉落盘，并带上被动登出原因', () => {
    const storage = memoryStorage();
    const store = createAuthStore({ storage });
    store.setSession('token-1', admin);
    store.logout('登录已过期，请重新登录');

    expect(store.get()).toEqual({
      status: 'anonymous',
      user: null,
      token: '',
      reason: '登录已过期，请重新登录',
    });
    expect(storage.dump()[AUTH_STORAGE_KEY]).toBeUndefined();
    expect(createAuthStore({ storage }).get().status).toBe('anonymous');
  });

  it('落盘结构被手改坏时当作没登录', () => {
    const storage = memoryStorage({
      [AUTH_STORAGE_KEY]: JSON.stringify({ version: 1, value: { token: 'x', user: { id: 1 } } }),
    });
    const store = createAuthStore({ storage });
    expect(store.get().status).toBe('anonymous');
  });

  it('版本不符的旧会话会被丢弃', () => {
    const storage = memoryStorage({
      [AUTH_STORAGE_KEY]: JSON.stringify({ version: 0, value: { token: 'x', user: admin } }),
    });
    expect(createAuthStore({ storage }).get().status).toBe('anonymous');
  });

  it('空 token 不当作登录成功', () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('', admin);
    expect(store.get().status).toBe('anonymous');
  });

  it('订阅能收到状态变化，取消后不再收到', () => {
    const store = createAuthStore({ storage: memoryStorage() });
    const seen: string[] = [];
    const stop = store.subscribe((next) => seen.push(next.status));
    store.setSession('token-1', admin);
    stop();
    store.logout();
    expect(seen).toEqual(['authenticated']);
  });
});

describe('登录请求', () => {
  it('只认 { token, user } 回包，结构不对直接报错', async () => {
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => jsonResponse({ ok: true }),
    });
    await expect(requestSignIn({ username: 'a', password: 'b' })).rejects.toThrow('没有 token');

    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => jsonResponse({ token: 't-1', user: { id: 'u' } }),
    });
    await expect(requestSignIn({ username: 'a', password: 'b' })).rejects.toThrow('user 结构不对');
  });

  it('signIn 成功即写入会话', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    const fetchImpl = vi.fn(async () => jsonResponse({ token: 't-9', user: admin }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    const user = await signIn(store, { username: 'admin', password: 'admin' });
    expect(user.name).toBe('管理员');
    expect(store.get().token).toBe('t-9');
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://api.test/auth/login');
  });

  it('signOut 后端失败也照样清本地', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-1', admin);
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => new Response('', { status: 500 }),
    });

    await signOut(store);
    expect(store.get().status).toBe('anonymous');
  });
});

describe('刷新会话', () => {
  it('token 不变、只换 user，订阅者收到新权限', async () => {
    const storage = memoryStorage();
    const store = createAuthStore({ storage });
    store.setSession('t-1', admin);
    const seen: string[][] = [];
    store.subscribe((next) => seen.push([...(next.user?.permissions ?? [])]));

    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async (input) => {
        expect(String(input)).toBe('https://api.test/auth/me');
        return jsonResponse({
          id: 'u-1',
          name: '管理员',
          roles: ['admin'],
          permissions: ['tickets:read', 'customers:read', 'customers:credit'],
        });
      },
    });

    const user = await refreshSession(store);
    expect(user.permissions).toContain('customers:credit');
    expect(store.get().token).toBe('t-1');
    expect(store.get().user?.permissions).toContain('customers:credit');
    expect(seen.at(-1)).toContain('customers:credit');
    // 新权限同样落盘：换页签重新打开也认
    expect(JSON.parse(String(storage.dump()[AUTH_STORAGE_KEY])).value.user.permissions).toContain(
      'customers:credit',
    );
  });

  it('没登录不发请求；回包结构不对直接报错，旧会话保持不变', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    const fetchImpl = vi.fn(async () => jsonResponse({ id: 'u-1' }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    await expect(refreshSession(store)).rejects.toThrow('当前没有登录');
    expect(fetchImpl).not.toHaveBeenCalled();

    store.setSession('t-1', admin);
    await expect(refreshSession(store)).rejects.toThrow('user 结构不对');
    expect(store.get().user?.permissions).toEqual(['tickets:read', 'tickets:write']);
  });
});

describe('connectAuthToApi', () => {
  it('把 token 同步到 Authorization，401 时被动登出', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-1', admin);
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(String(input));
      const headers = new Headers(init?.headers);
      if (headers.get('Authorization') === 'Bearer t-1') {
        return new Response('', { status: 401 });
      }
      return jsonResponse({ ok: true });
    });
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    connectAuthToApi(store);

    await api.get('/tickets').catch(() => undefined);
    expect(store.get().status).toBe('anonymous');
    expect(store.get().reason).toContain('登录已过期');
  });

  it('主动退出后请求不再带 Authorization', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    const headers: Array<string | null> = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      headers.push(new Headers(init?.headers).get('Authorization'));
      return jsonResponse({ ok: true });
    });
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    connectAuthToApi(store);

    store.setSession('t-1', admin);
    await api.get('/tickets');
    store.logout();
    await api.get('/tickets');

    expect(headers[0]).toBe('Bearer t-1');
    expect(headers[1]).toBeNull();
    setApiToken(null);
  });
});
