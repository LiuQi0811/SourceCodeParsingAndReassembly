import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, configureApi, setApiToken } from './api';
import {
  AUTH_STORAGE_KEY,
  allows,
  connectAuthToApi,
  createAuthStore,
  hasPermission,
  refreshAccessToken,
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
  configureApi({
    baseUrl: '',
    headers: {},
    onUnauthorized: undefined,
    recoverUnauthorized: undefined,
  });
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

  it('续期凭证随会话落盘，重开页签还拿得到', () => {
    const storage = memoryStorage();
    const store = createAuthStore({ storage });
    store.setSession('token-1', admin, 'rt-1');
    expect(store.getRefreshToken()).toBe('rt-1');
    expect(createAuthStore({ storage }).getRefreshToken()).toBe('rt-1');

    // 只回新 access token 时旧 refresh 不能丢
    store.setSession('token-2', admin);
    expect(store.getRefreshToken()).toBe('rt-1');

    store.logout();
    expect(store.getRefreshToken()).toBe('');
  });

  it('老会话没有续期凭证也照样能用，只是不能静默续期', () => {
    const storage = memoryStorage({
      [AUTH_STORAGE_KEY]: JSON.stringify({ version: 1, value: { token: 't-old', user: admin } }),
    });
    const store = createAuthStore({ storage });
    expect(store.get().status).toBe('authenticated');
    expect(store.getRefreshToken()).toBe('');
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

  it('登录回包带 refreshToken 时一起存下', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => jsonResponse({ token: 't-9', user: admin, refreshToken: 'rt-9' }),
    });

    await signIn(store, { username: 'admin', password: 'admin' });
    expect(store.getRefreshToken()).toBe('rt-9');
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

describe('静默续期', () => {
  it('拿 refresh token 换新的一对，并把轮换后的凭证存回去', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-old', admin, 'rt-old');
    const bodies: string[] = [];
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async (_input, init) => {
        bodies.push(String(init?.body ?? ''));
        return jsonResponse({
          token: 't-new',
          user: { ...admin, permissions: ['tickets:read'] },
          refreshToken: 'rt-new',
        });
      },
    });

    await expect(refreshAccessToken(store)).resolves.toBe(true);
    expect(bodies[0]).toBe('{"refreshToken":"rt-old"}');
    expect(store.get().token).toBe('t-new');
    expect(store.getRefreshToken()).toBe('rt-new');
    expect(store.get().user?.permissions).toEqual(['tickets:read']);
  });

  it('后端只回 token 时沿用原来的 user 与 refresh token', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-old', admin, 'rt-old');
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => jsonResponse({ token: 't-new' }),
    });

    await expect(refreshAccessToken(store)).resolves.toBe(true);
    expect(store.get().user?.id).toBe('u-1');
    expect(store.getRefreshToken()).toBe('rt-old');
  });

  it('没有续期凭证、回包不对、接口报错，都返回 false 且不动会话', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-1', admin);
    const fetchImpl = vi.fn(async () => jsonResponse({ token: 't-2' }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    await expect(refreshAccessToken(store)).resolves.toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();

    store.setSession('t-1', admin, 'rt-1');
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => jsonResponse({ ok: true }),
    });
    await expect(refreshAccessToken(store)).resolves.toBe(false);

    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async () => new Response('', { status: 401 }),
    });
    await expect(refreshAccessToken(store)).resolves.toBe(false);
    expect(store.get().token).toBe('t-1');
  });

  it('续期请求本身不带 skipRecover 之外的重放：401 不再递归续期', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-old', admin, 'rt-old');
    let refreshCalls = 0;
    connectAuthToApi(store, {
      refreshPath: '/auth/refresh',
      expiredReason: '登录已过期',
    });
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async (input) => {
        expect(String(input)).toBe('https://api.test/auth/refresh');
        refreshCalls += 1;
        return new Response('', { status: 401 });
      },
    });

    await expect(refreshAccessToken(store)).resolves.toBe(false);
    expect(refreshCalls).toBe(1);
  });
});

describe('connectAuthToApi', () => {
  it('401 先静默续期再重放，成功后不登出', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-old', admin, 'rt-old');
    const seen: Array<{ url: string; auth: string | null; body: string }> = [];
    connectAuthToApi(store);
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async (input, init) => {
        const url = String(input);
        const auth = new Headers(init?.headers).get('Authorization');
        seen.push({ url, auth, body: String(init?.body ?? '') });
        if (url.endsWith('/auth/refresh')) {
          return jsonResponse({ token: 't-new', user: admin, refreshToken: 'rt-new' });
        }
        // 旧 token 一律 401，新 token 才给数据
        if (auth !== 'Bearer t-new') return new Response('', { status: 401 });
        return jsonResponse({ rows: [{ id: 'T-1' }] });
      },
    });

    await expect(api.get('/tickets')).resolves.toEqual({ rows: [{ id: 'T-1' }] });
    expect(store.get().status).toBe('authenticated');
    expect(store.get().token).toBe('t-new');
    expect(seen.map((entry) => entry.url)).toEqual([
      'https://api.test/tickets',
      'https://api.test/auth/refresh',
      'https://api.test/tickets',
    ]);
    // 续期请求仍会带上那个刚过期的 Authorization；服务端在 /auth/refresh 上只认 body 里的 refreshToken
    expect(seen[1]?.auth).toBe('Bearer t-old');
    expect(seen[1]?.body).toBe('{"refreshToken":"rt-old"}');
    expect(seen[2]?.auth).toBe('Bearer t-new');
  });

  it('并发多个 401 只换一次凭证', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-old', admin, 'rt-old');
    connectAuthToApi(store);
    let refreshCalls = 0;
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          refreshCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 5));
          return jsonResponse({ token: 't-new', user: admin, refreshToken: 'rt-new' });
        }
        const auth = new Headers(init?.headers).get('Authorization');
        return auth === 'Bearer t-new'
          ? jsonResponse({ ok: true })
          : new Response('', { status: 401 });
      },
    });

    await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(refreshCalls).toBe(1);
    expect(store.get().status).toBe('authenticated');
  });

  it('没有续期凭证时仍按老规矩被动登出', async () => {
    const store = createAuthStore({ storage: memoryStorage() });
    store.setSession('t-old', admin);
    connectAuthToApi(store);
    const fetchImpl = vi.fn(async () => new Response('', { status: 401 }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    await expect(api.get('/tickets')).rejects.toBeTruthy();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(store.get().status).toBe('anonymous');
    expect(store.get().reason).toContain('登录已过期');
  });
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
