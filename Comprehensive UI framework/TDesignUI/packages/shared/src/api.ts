// 全局 API 配置：应用启动时 `configureApi` 调一次，领域包只关心「请求哪个路径」。
// 关键取舍：没配 baseUrl 就当作「没有后端」，领域包回落到内置样例数据 —— 演示不用起服务。
import { createHttpClient, HttpError, type HttpClient, type RequestOptions } from './http';

export interface ApiConfig {
  /** 例如 https://api.example.com；留空表示没有后端 */
  baseUrl?: string;
  timeoutMs?: number;
  /** 每个请求都会带上的头（鉴权、租户号之类） */
  headers?: Record<string, string>;
  /** 收到 401 时的回调：跳登录页由应用决定，这里不碰路由 */
  onUnauthorized?: (error: HttpError) => void;
  /** 测试注入假 fetch */
  fetchImpl?: typeof fetch;
}

let current: ApiConfig = {};
let client: HttpClient = createHttpClient();

/** 合并配置并重建客户端；可以多次调用，后调用的覆盖先前的同名字段 */
export function configureApi(next: ApiConfig = {}): void {
  current = { ...current, ...next };
  client = createHttpClient({
    baseUrl: current.baseUrl ?? '',
    timeoutMs: current.timeoutMs,
    headers: current.headers,
    fetchImpl: current.fetchImpl,
  });
}

export function apiBaseUrl(): string {
  return current.baseUrl ?? '';
}

/** 有没有配后端：领域包用它决定「请求接口」还是「用样例数据」 */
export function hasApiBackend(): boolean {
  return apiBaseUrl().trim() !== '';
}

/** 设置 / 清除鉴权头；传 null 就是退出登录 */
export function setApiToken(token: string | null): void {
  const headers = { ...(current.headers ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else {
    delete headers.Authorization;
  }
  configureApi({ headers });
}

/** 统一出口：401 先清 token 再交回应用处理，其他错误原样抛（调用方按 HttpError 判） */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await client.request<T>(path, options);
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      setApiToken(null);
      current.onUnauthorized?.(error);
    }
    throw error;
  }
}

export const api = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  del: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'DELETE', body }),
};
