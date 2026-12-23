// 请求层：只依赖 fetch，不引 axios。超时、错误归一、query 拼装都在这里，两端共用。
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue>;

export interface RequestOptions {
  method?: HttpMethod;
  query?: QueryParams;
  /** 对象会被 JSON.stringify 并自动带 Content-Type；字符串原样发送 */
  body?: unknown;
  /**
   * 原样交给 fetch 的请求体（Blob / ArrayBuffer / FormData）：不 stringify、不碰 Content-Type。
   * 上传文件走这个口，body 那套 JSON 约定管不了二进制。
   */
  rawBody?: BodyInit;
  headers?: Record<string, string>;
  /** 调用方自己的取消信号，会与超时信号合并 */
  signal?: AbortSignal;
  /** 单次请求覆盖默认超时；<= 0 表示不超时 */
  timeoutMs?: number;
}

export type HttpErrorKind = 'http' | 'timeout' | 'abort' | 'network' | 'parse';

export class HttpError extends Error {
  readonly kind: HttpErrorKind;
  /** 仅 kind === 'http' 时有值 */
  readonly status: number;
  readonly url: string;
  /** 服务端返回的响应体（尽力解析，可能为 undefined） */
  readonly body: unknown;

  constructor(params: {
    kind: HttpErrorKind;
    message: string;
    url: string;
    status?: number;
    body?: unknown;
  }) {
    super(params.message);
    this.name = 'HttpError';
    this.kind = params.kind;
    this.status = params.status ?? 0;
    this.url = params.url;
    this.body = params.body;
  }
}

export function isHttpError(value: unknown): value is HttpError {
  return value instanceof HttpError;
}

/**
 * 从错误响应体里取出「字段 → 一句话」的映射：
 * `{ errors: { title: '…' } }`、`{ fields: {…} }`、`{ errors: [{ field, message }] }` 都认。
 * 只保留非空文案，字段名与文案都 trim；拿不到就返回空对象（界面按整体错误处理）。
 */
export function readFieldErrors(body: unknown): Record<string, string> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const bag = body as Record<string, unknown>;
  const source = bag.errors ?? bag.fields;
  const result: Record<string, string> = {};
  const put = (key: unknown, value: unknown) => {
    if (typeof key !== 'string' || typeof value !== 'string') return;
    const field = key.trim();
    const message = value.trim();
    if (field && message) result[field] = message;
  };
  if (Array.isArray(source)) {
    for (const item of source) {
      if (item && typeof item === 'object') {
        const row = item as Record<string, unknown>;
        put(row.field ?? row.key ?? row.name, row.message ?? row.msg ?? row.error);
      }
    }
  } else if (source && typeof source === 'object') {
    for (const [key, value] of Object.entries(source as Record<string, unknown>)) put(key, value);
  }
  return result;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** 拼 query：跳过 undefined / null，其余用 encodeURIComponent，不依赖 URLSearchParams 的顺序 */
export function buildQuery(query?: QueryParams): string {
  if (!query) return '';
  const parts: string[] = [];
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  });
  return parts.join('&');
}

/** 拼 URL：避免 baseUrl 结尾与 path 开头重复斜杠；query 为空时不追加问号 */
export function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const qs = buildQuery(query);
  const suffix = qs ? `?${qs}` : '';
  // 没有 baseUrl 时 path 自带完整地址，不能补前导斜杠
  if (baseUrl === '') return `${path}${suffix}`;
  const base = baseUrl.replace(/\/+$/, '');
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}${suffix}`;
}

export interface HttpClientOptions {
  /** 例如 https://api.example.com；不传则 path 必须自带完整地址 */
  baseUrl?: string;
  timeoutMs?: number;
  /** 每个请求都会带上的头，可被单次请求覆盖 */
  headers?: Record<string, string>;
  /** 测试时注入假 fetch */
  fetchImpl?: typeof fetch;
}

export interface HttpClient {
  request: <T>(path: string, options?: RequestOptions) => Promise<T>;
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) => Promise<T>;
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
  put: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
  del: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) => Promise<T>;
}

/** 响应体：204/205 或空 body 返回 undefined；JSON 解析失败抛 parse 错误 */
async function readBody(response: Response, url: string): Promise<unknown> {
  if (response.status === 204 || response.status === 205) return undefined;
  const text = await response.text();
  if (text === '') return undefined;
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('json')) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError({ kind: 'parse', message: `响应不是合法 JSON：${url}`, url });
  }
}

function describe(method: HttpMethod, url: string): string {
  return `${method} ${url}`;
}

export function createHttpClient(options: HttpClientOptions = {}): HttpClient {
  const baseUrl = options.baseUrl ?? '';
  const defaultTimeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const defaultHeaders = options.headers ?? {};
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request<T>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const method = requestOptions.method ?? 'GET';
    const url = buildUrl(baseUrl, path, requestOptions.query);
    const timeoutMs = requestOptions.timeoutMs ?? defaultTimeout;

    const controller = new AbortController();
    const cleanups: Array<() => void> = [];
    let timedOut = false;

    const callerSignal = requestOptions.signal;
    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort();
      } else {
        const onAbort = () => controller.abort();
        callerSignal.addEventListener('abort', onAbort);
        cleanups.push(() => callerSignal.removeEventListener('abort', onAbort));
      }
    }

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : undefined;

    const headers: Record<string, string> = { ...defaultHeaders, ...requestOptions.headers };
    let body: BodyInit | undefined;
    if (requestOptions.rawBody !== undefined) {
      // 二进制 / FormData 原样发：Content-Type 由调用方给（FormData 交给 fetch 自己拼 boundary）
      body = requestOptions.rawBody;
    } else if (requestOptions.body !== undefined) {
      if (typeof requestOptions.body === 'string') {
        body = requestOptions.body;
      } else {
        headers['Content-Type'] ??= 'application/json';
        body = JSON.stringify(requestOptions.body);
      }
    }

    try {
      const response = await fetchImpl(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await readBody(response, url).catch(() => undefined);
        throw new HttpError({
          kind: 'http',
          message: `${describe(method, url)} 失败：HTTP ${response.status}`,
          url,
          status: response.status,
          body: detail,
        });
      }

      return (await readBody(response, url)) as T;
    } catch (error) {
      // 已经是归一化过的错误，原样抛出（parse / http）
      if (error instanceof HttpError) throw error;
      if (timedOut) {
        throw new HttpError({
          kind: 'timeout',
          message: `${describe(method, url)} 超时（${timeoutMs}ms）`,
          url,
        });
      }
      if (callerSignal?.aborted) {
        throw new HttpError({ kind: 'abort', message: `${describe(method, url)} 已取消`, url });
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new HttpError({
        kind: 'network',
        message: `${describe(method, url)} 网络失败：${reason}`,
        url,
      });
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      cleanups.forEach((fn) => fn());
    }
  }

  return {
    request,
    get: (path, requestOptions) => request(path, { ...requestOptions, method: 'GET' }),
    post: (path, body, requestOptions) =>
      request(path, { ...requestOptions, method: 'POST', body }),
    put: (path, body, requestOptions) => request(path, { ...requestOptions, method: 'PUT', body }),
    patch: (path, body, requestOptions) =>
      request(path, { ...requestOptions, method: 'PATCH', body }),
    del: (path, requestOptions) => request(path, { ...requestOptions, method: 'DELETE' }),
  };
}
