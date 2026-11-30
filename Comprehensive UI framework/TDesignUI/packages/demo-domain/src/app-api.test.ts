import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@tdesignui/shared';
import { isAppItem, parseAppsPayload, createAppApi, APP_DATA_PATH } from './app-api';

const validItem = {
  id: 'A-2001',
  name: '交易中台',
  owner: '张立',
  category: '中台',
  status: 'online',
  updatedAt: '2026-11-30',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('isAppItem', () => {
  it('字段齐全且取值合法才算数', () => {
    expect(isAppItem(validItem)).toBe(true);
    expect(isAppItem({ ...validItem, category: '不存在' })).toBe(false);
    expect(isAppItem({ ...validItem, status: 'broken' })).toBe(false);
    expect(isAppItem({ ...validItem, id: 123 })).toBe(false);
    expect(isAppItem(null)).toBe(false);
  });
});

describe('parseAppsPayload', () => {
  it('非数组直接拒绝', () => {
    expect(() => parseAppsPayload({ rows: [] })).toThrow('期望数组');
  });

  it('有一条不合法就整体拒绝，并指出第几条', () => {
    expect(() => parseAppsPayload([validItem, { ...validItem, status: 'x' }])).toThrow('第 2 条');
  });

  it('全部合法时原样返回', () => {
    const rows = parseAppsPayload([validItem]);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe('交易中台');
  });
});

describe('createAppApi', () => {
  it('请求固定路径并把 payload 校验后返回', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return jsonResponse([validItem]);
    }) as unknown as typeof fetch;

    const api = createAppApi(createHttpClient({ fetchImpl }));
    const rows = await api.fetchApps();

    expect(calls[0]).toBe(APP_DATA_PATH);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('A-2001');
  });

  it('payload 不合法时抛错，错误信息里能定位到条目', async () => {
    const fetchImpl = (async () =>
      jsonResponse([validItem, { ...validItem, owner: 42 }])) as unknown as typeof fetch;
    const api = createAppApi(createHttpClient({ fetchImpl }));

    await expect(api.fetchApps()).rejects.toThrow('第 2 条');
  });

  it('把 signal 透传给底层请求', async () => {
    const controller = new AbortController();
    let receivedSignal = false;
    const fetchImpl = (async (_input: RequestInfo | URL, init: RequestInit = {}) => {
      receivedSignal = Boolean(init.signal);
      return jsonResponse([validItem]);
    }) as unknown as typeof fetch;

    const api = createAppApi(createHttpClient({ fetchImpl }));
    await api.fetchApps(controller.signal);
    expect(receivedSignal).toBe(true);
  });
});
