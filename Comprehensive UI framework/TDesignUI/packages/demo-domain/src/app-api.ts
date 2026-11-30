// 应用数据接口：校验 + 调用，全部是纯逻辑，方便两端共用同一套判定
import { createHttpClient, type HttpClient } from '@tdesignui/shared';
import {
  APP_CATEGORIES,
  APP_STATUSES,
  type AppCategory,
  type AppItem,
  type AppStatus,
} from './apps';

/** 演示用静态数据，真实项目换成自己的接口路径 */
export const APP_DATA_PATH = '/apps.json';

function isCategory(value: unknown): value is AppCategory {
  return typeof value === 'string' && APP_CATEGORIES.includes(value as AppCategory);
}

function isStatus(value: unknown): value is AppStatus {
  return typeof value === 'string' && APP_STATUSES.includes(value as AppStatus);
}

/** 单条校验：字段齐全且分类/状态取值合法才算数 */
export function isAppItem(value: unknown): value is AppItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.owner === 'string' &&
    typeof item.updatedAt === 'string' &&
    isCategory(item.category) &&
    isStatus(item.status)
  );
}

/** 整体校验：不是数组或有一条不合法就整体拒绝，并指出出错位置 */
export function parseAppsPayload(payload: unknown): AppItem[] {
  if (!Array.isArray(payload)) {
    throw new Error('应用数据格式错误：期望数组');
  }
  const rows = payload as unknown[];
  rows.forEach((row, index) => {
    if (!isAppItem(row)) {
      throw new Error(`应用数据第 ${index + 1} 条不合法：${JSON.stringify(row)}`);
    }
  });
  return rows as AppItem[];
}

export interface AppApi {
  fetchApps: (signal?: AbortSignal) => Promise<AppItem[]>;
}

export function createAppApi(client: HttpClient): AppApi {
  return {
    fetchApps: async (signal) => {
      const payload = await client.request<unknown>(APP_DATA_PATH, { signal });
      return parseAppsPayload(payload);
    },
  };
}

/** 默认实例：同源请求，演示环境由 Vite 的 publicDir 提供 apps.json */
export const appApi = createAppApi(createHttpClient());
