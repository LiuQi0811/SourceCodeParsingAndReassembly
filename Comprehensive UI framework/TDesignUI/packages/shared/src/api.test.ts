import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, apiBaseUrl, configureApi, hasApiBackend, setApiToken } from './api';
import { HttpError } from './http';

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

describe('configureApi', () => {
  it('没配 baseUrl 就当作没有后端', () => {
    resetApi();
    expect(hasApiBackend()).toBe(false);
    expect(apiBaseUrl()).toBe('');
  });

  it('配了 baseUrl 后请求拼到地址前面，query 也带上', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ rows: [] }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });
    expect(hasApiBackend()).toBe(true);

    await api.get('/tickets', { query: { page: 1, keyword: '' } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://api.test/tickets?page=1&keyword=');
  });

  it('401 清掉鉴权头并回调一次，错误照样抛给调用方', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => new Response('', { status: 401 }));
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl,
      onUnauthorized,
      headers: { Authorization: 'Bearer old' },
    });

    await expect(api.get('/me')).rejects.toBeInstanceOf(HttpError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    fetchImpl.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await api.get('/me');
    const lastInit = fetchImpl.mock.calls.at(-1)?.[1] as RequestInit;
    expect((lastInit.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('setApiToken 加上 Bearer 头，清空后不再发送', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    setApiToken('tk-1');
    await api.get('/me');
    let init = fetchImpl.mock.calls.at(-1)?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tk-1');

    setApiToken(null);
    await api.get('/me');
    init = fetchImpl.mock.calls.at(-1)?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('POST 会把对象序列化并带 Content-Type', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: 'T-1' }));
    configureApi({ baseUrl: 'https://api.test', fetchImpl });

    await api.post('/tickets', { title: '导出没反应' });
    const init = fetchImpl.mock.calls.at(-1)?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"title":"导出没反应"}');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });
});

describe('401 静默续期', () => {
  it('续期成功后重放原请求，不踢人也不回调 onUnauthorized', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(jsonResponse({ id: 'T-1', title: '导出没反应' }));
    const onUnauthorized = vi.fn();
    let calls = 0;
    const recoverUnauthorized = vi.fn(async () => {
      calls += 1;
      setApiToken('tk-new');
      return true;
    });
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl,
      onUnauthorized,
      recoverUnauthorized,
      headers: { Authorization: 'Bearer tk-old' },
    });

    await expect(api.get<{ id: string }>('/tickets/T-1')).resolves.toEqual({
      id: 'T-1',
      title: '导出没反应',
    });
    expect(recoverUnauthorized).toHaveBeenCalledTimes(1);
    expect(calls).toBe(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
    // 重放必须带上换到的新 token，说明 client 是重建后的
    const replay = fetchImpl.mock.calls.at(-1)?.[1] as RequestInit;
    expect((replay.headers as Record<string, string>).Authorization).toBe('Bearer tk-new');
  });

  it('每个请求最多自救一次：重放又 401 就登出', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }));
    const onUnauthorized = vi.fn();
    const recoverUnauthorized = vi.fn(async () => true);
    configureApi({ baseUrl: 'https://api.test', fetchImpl, onUnauthorized, recoverUnauthorized });

    await expect(api.get('/me')).rejects.toBeInstanceOf(HttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(recoverUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('续不回来就照旧回调 onUnauthorized', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }));
    const onUnauthorized = vi.fn();
    const recoverUnauthorized = vi.fn(async () => false);
    configureApi({ baseUrl: 'https://api.test', fetchImpl, onUnauthorized, recoverUnauthorized });

    await expect(api.get('/me')).rejects.toBeInstanceOf(HttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('续期自己报错也按续不回来处理，不会把原错误吞掉', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }));
    const onUnauthorized = vi.fn();
    configureApi({
      baseUrl: 'https://api.test',
      fetchImpl,
      onUnauthorized,
      recoverUnauthorized: async () => {
        throw new Error('网络断了');
      },
    });

    await expect(api.get('/me')).rejects.toBeInstanceOf(HttpError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('skipRecover 的请求不触发续期（换凭证自己用）', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }));
    const onUnauthorized = vi.fn();
    const recoverUnauthorized = vi.fn(async () => true);
    configureApi({ baseUrl: 'https://api.test', fetchImpl, onUnauthorized, recoverUnauthorized });

    await expect(
      api.post('/auth/refresh', { refreshToken: 'rt-1' }, { skipRecover: true }),
    ).rejects.toBeInstanceOf(HttpError);
    expect(recoverUnauthorized).not.toHaveBeenCalled();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
