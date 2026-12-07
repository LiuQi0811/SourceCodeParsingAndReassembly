import { describe, expect, it, vi } from 'vitest';
import {
  HttpError,
  buildQuery,
  buildUrl,
  createHttpClient,
  isHttpError,
  readFieldErrors,
} from './http';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function textResponse(text: string, status = 200, contentType = 'text/plain'): Response {
  return new Response(text, { status, headers: { 'content-type': contentType } });
}

/** 记录调用的假 fetch */
function recordingFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { calls, impl };
}

/** 永远不返回的 fetch，用于超时/取消场景：只有 signal 被 abort 时才拒绝 */
const hangingFetch = ((_input: RequestInfo | URL, init: RequestInit = {}) =>
  new Promise<Response>((_resolve, reject) => {
    const signal = init.signal;
    signal?.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    });
  })) as unknown as typeof fetch;

describe('buildQuery', () => {
  it('跳过 undefined / null，布尔和数字转字符串，中文要编码', () => {
    expect(
      buildQuery({ page: 2, active: true, empty: undefined, nil: null, keyword: '交易 中台' }),
    ).toBe('page=2&active=true&keyword=%E4%BA%A4%E6%98%93%20%E4%B8%AD%E5%8F%B0');
  });

  it('全部为空时返回空串', () => {
    expect(buildQuery({ a: undefined })).toBe('');
    expect(buildQuery()).toBe('');
  });
});

describe('buildUrl', () => {
  it('baseUrl 尾斜杠与 path 头斜杠合并，只留一个', () => {
    expect(buildUrl('https://api.example.com/', '/apps')).toBe('https://api.example.com/apps');
    expect(buildUrl('https://api.example.com', 'apps')).toBe('https://api.example.com/apps');
  });

  it('没有 query 时不追加问号', () => {
    expect(buildUrl('https://api.example.com', '/apps', {})).toBe('https://api.example.com/apps');
  });

  it('baseUrl 为空时按绝对地址处理', () => {
    expect(buildUrl('', 'https://other.example.com/x')).toBe('https://other.example.com/x');
  });
});

describe('createHttpClient', () => {
  it('GET 返回解析后的 JSON，URL 带上 baseUrl 与 query', async () => {
    const { calls, impl } = recordingFetch(() => jsonResponse({ total: 3 }));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    const data = await client.get<{ total: number }>('/apps', { query: { page: 1 } });

    expect(data.total).toBe(3);
    expect(calls[0].url).toBe('https://api.example.com/apps?page=1');
    expect(calls[0].init.method).toBe('GET');
  });

  it('对象 body 自动 JSON.stringify 并带 Content-Type', async () => {
    const { calls, impl } = recordingFetch(() => jsonResponse({ id: 'A-1011' }));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    await client.post('/apps', { name: '新应用' });

    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.body).toBe('{"name":"新应用"}');
    expect((calls[0].init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json',
    );
  });

  it('字符串 body 原样发送，且不覆盖调用方指定的 Content-Type', async () => {
    const { calls, impl } = recordingFetch(() => textResponse('ok'));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    await client.post('/raw', 'a=1', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    expect(calls[0].init.body).toBe('a=1');
    expect((calls[0].init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    );
  });

  it('默认头会被单次请求覆盖', async () => {
    const { calls, impl } = recordingFetch(() => jsonResponse({}));
    const client = createHttpClient({
      baseUrl: 'https://api.example.com',
      headers: { 'X-Trace': 'default', 'X-Keep': 'kept' },
      fetchImpl: impl,
    });

    await client.get('/x', { headers: { 'X-Trace': 'override' } });

    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['X-Trace']).toBe('override');
    expect(headers['X-Keep']).toBe('kept');
  });

  it('204 无响应体返回 undefined', async () => {
    const { impl } = recordingFetch(() => new Response(null, { status: 204 }));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    await expect(client.del('/apps/A-1001')).resolves.toBeUndefined();
  });

  it('非 2xx 抛 HttpError，带上 status 与解析后的 body', async () => {
    const { impl } = recordingFetch(() => jsonResponse({ message: '不存在' }, 404));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    const error = await client.get('/apps/A-9999').catch((value: unknown) => value);

    expect(isHttpError(error)).toBe(true);
    expect((error as HttpError).kind).toBe('http');
    expect((error as HttpError).status).toBe(404);
    expect((error as HttpError).body).toEqual({ message: '不存在' });
  });

  it('错误响应不是 JSON 时 body 退化成文本', async () => {
    const { impl } = recordingFetch(() => textResponse('boom', 500));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    const error = await client.get('/x').catch((value: unknown) => value);

    expect((error as HttpError).status).toBe(500);
    expect((error as HttpError).body).toBe('boom');
  });

  it('声明 JSON 但内容非法时抛 parse 错误', async () => {
    const { impl } = recordingFetch(() => textResponse('{oops', 200, 'application/json'));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    const error = await client.get('/x').catch((value: unknown) => value);

    expect((error as HttpError).kind).toBe('parse');
  });

  it('网络异常归一成 network', async () => {
    const impl = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    const error = await client.get('/x').catch((value: unknown) => value);

    expect((error as HttpError).kind).toBe('network');
    expect((error as HttpError).message).toContain('fetch failed');
  });

  it('超时归一成 timeout，并带上实际生效的毫秒数', async () => {
    vi.useFakeTimers();
    try {
      const client = createHttpClient({
        baseUrl: 'https://api.example.com',
        timeoutMs: 1000,
        fetchImpl: hangingFetch,
      });

      const pending = client.get('/slow');
      const assertion = expect(pending).rejects.toMatchObject({
        kind: 'timeout',
        message: expect.stringContaining('GET https://api.example.com/slow 超时（1000ms）'),
      });
      await vi.advanceTimersByTimeAsync(1000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('单次请求可以覆盖默认超时', async () => {
    vi.useFakeTimers();
    try {
      const client = createHttpClient({
        baseUrl: 'https://api.example.com',
        timeoutMs: 500,
        fetchImpl: hangingFetch,
      });

      const pending = client.get('/slow', { timeoutMs: 2000 });
      const assertion = expect(pending).rejects.toMatchObject({
        kind: 'timeout',
        message: expect.stringContaining('2000ms'),
      });
      await vi.advanceTimersByTimeAsync(2000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('调用方取消归一成 abort', async () => {
    const controller = new AbortController();
    const client = createHttpClient({
      baseUrl: 'https://api.example.com',
      fetchImpl: hangingFetch,
    });

    const pending = client.get('/slow', { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ kind: 'abort' });
  });

  it('快捷方法的 method 正确', async () => {
    const { calls, impl } = recordingFetch(() => jsonResponse({}));
    const client = createHttpClient({ baseUrl: 'https://api.example.com', fetchImpl: impl });

    await client.put('/x', {});
    await client.patch('/x', {});
    await client.del('/x');

    expect(calls.map((call) => call.init.method)).toEqual(['PUT', 'PATCH', 'DELETE']);
  });

  it('isHttpError 只认 HttpError 实例', () => {
    expect(isHttpError(new HttpError({ kind: 'network', message: 'x', url: '/x' }))).toBe(true);
    expect(isHttpError(new Error('x'))).toBe(false);
    expect(isHttpError(undefined)).toBe(false);
  });

  it('readFieldErrors 认对象、数组两种字段级错误，空值与非字符串一律丢掉', () => {
    expect(readFieldErrors({ errors: { title: ' 已经有人在用了 ', owner: '  ' } })).toEqual({
      title: '已经有人在用了',
    });
    expect(readFieldErrors({ fields: { name: '重名' } })).toEqual({ name: '重名' });
    expect(
      readFieldErrors({
        errors: [
          { field: 'title', message: '重名' },
          { key: 'hours', msg: '不是数字' },
          { field: 'note' },
        ],
      }),
    ).toEqual({ title: '重名', hours: '不是数字' });
    expect(readFieldErrors(null)).toEqual({});
    expect(readFieldErrors('boom')).toEqual({});
    expect(readFieldErrors({ message: '只有整体错误' })).toEqual({});
  });
});
