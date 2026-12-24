import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureApi } from './api';
import {
  clearRemotePreference,
  clearSharedPreference,
  readRemotePreference,
  readSharedPreference,
  writeRemotePreference,
  writeSharedPreference,
} from './preferences';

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

describe('账号偏好', () => {
  it('没配后端就返回 null / false，一次请求都不发', async () => {
    const fetchImpl = vi.fn();
    configureApi({ baseUrl: '', fetchImpl });

    expect(await readRemotePreference('column-view:tickets', 1)).toBeNull();
    expect(await writeRemotePreference('column-view:tickets', 1, { hidden: [] })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('读到同版本的值就原样交出来，键拼进路径', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ version: 1, value: { hidden: ['note'] } }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    expect(await readRemotePreference('column-view:tickets', 1)).toEqual({ hidden: ['note'] });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'https://api.test/me/preferences/column-view%3Atickets',
    );
  });

  it('版本不符、结构不对、没存过（404）都当作没存过', async () => {
    const staleVersion = vi.fn(async () =>
      jsonResponse({ version: 2, value: { hidden: ['note'] } }),
    );
    configureApi({ baseUrl: 'https://api.test', fetchImpl: staleVersion });
    expect(await readRemotePreference('k', 1)).toBeNull();

    const notFound = vi.fn(async () => jsonResponse({ message: '没有存过' }, 404));
    configureApi({ baseUrl: 'https://api.test', fetchImpl: notFound });
    expect(await readRemotePreference('k', 1)).toBeNull();

    const broken = vi.fn(async () => jsonResponse({ value: 1 }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl: broken });
    expect(await readRemotePreference('k', 1)).toBeNull();
  });

  it('写偏好发 PUT，体里带版本号；失败不抛只返回 false', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ saved: true }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    expect(await writeRemotePreference('column-view:tickets', 1, { hidden: ['note'] })).toBe(true);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('PUT');
    expect(init.body).toBe('{"version":1,"value":{"hidden":["note"]}}');

    const failing = vi.fn(async () => jsonResponse({ message: '没有 tickets:write 权限' }, 403));
    configureApi({ baseUrl: 'https://api.test', fetchImpl: failing });
    expect(await writeRemotePreference('k', 1, { hidden: [] })).toBe(false);
  });

  it('恢复默认发 DELETE；失败不抛只返回 false，没后端零请求', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    expect(await clearRemotePreference('column-view:tickets')).toBe(true);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('DELETE');

    const failing = vi.fn(async () => jsonResponse({ message: '没有这个接口' }, 404));
    configureApi({ baseUrl: 'https://api.test', fetchImpl: failing });
    expect(await clearRemotePreference('k')).toBe(false);

    const noBackend = vi.fn();
    configureApi({ baseUrl: '', fetchImpl: noBackend });
    expect(await clearRemotePreference('k')).toBe(false);
    expect(noBackend).not.toHaveBeenCalled();
  });
});

describe('集合级共享偏好', () => {
  it('读走 /shared-preferences，键同样编码进路径；404 与版本不符都算没有', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ version: 1, value: [{ id: 'v-1' }] }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    expect(await readSharedPreference('views:tickets', 1)).toEqual([{ id: 'v-1' }]);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'https://api.test/shared-preferences/views%3Atickets',
    );

    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: vi.fn(async () => jsonResponse({ message: '没有存过' }, 404)),
    });
    expect(await readSharedPreference('views:tickets', 1)).toBeNull();

    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: vi.fn(async () => jsonResponse({ version: 9, value: [] })),
    });
    expect(await readSharedPreference('views:tickets', 1)).toBeNull();
  });

  it('写走 PUT；403（没有集合写权限）只回 false，不假装发布成功', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ saved: true }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    expect(await writeSharedPreference('views:tickets', 1, [])).toBe(true);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('PUT');

    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl: vi.fn(async () => jsonResponse({ message: '没有 tickets:write 权限' }, 403)),
    });
    expect(await writeSharedPreference('views:tickets', 1, [])).toBe(false);
  });

  it('清共享走 DELETE；没后端一次请求都不发', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    expect(await clearSharedPreference('views:tickets')).toBe(true);
    expect((fetchImpl.mock.calls[0]?.[1] as RequestInit).method).toBe('DELETE');

    const noBackend = vi.fn();
    configureApi({ baseUrl: '', fetchImpl: noBackend });
    expect(await clearSharedPreference('views:tickets')).toBe(false);
    expect(noBackend).not.toHaveBeenCalled();
  });
});
