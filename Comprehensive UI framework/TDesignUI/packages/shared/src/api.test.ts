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
  configureApi({ baseUrl: '', headers: {}, onUnauthorized: undefined });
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
