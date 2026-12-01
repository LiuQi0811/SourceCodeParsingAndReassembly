// 分页是领域无关的：任何列表都用同一套「页码回夹 + 总数 / 总页数」算法
// 放在 shared 里，领域包与代码生成的 feature 都 import 这里，不再各写一份

export interface PageResult<T> {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): PageResult<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  // 页码越界就回夹到合法范围：删除条目后停在空页的情况由这里兜住
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: items.slice(start, start + pageSize),
    page: safePage,
    pageSize,
    total,
    totalPages,
  };
}

/**
 * 从后端返回里抠出「行数组」：裸数组、rows / list / items / data / records 都认。
 * 认不出来就返回空数组 —— 字段名对不上时页面看到的是空态，而不是崩在 undefined.map。
 */
export function readRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    for (const key of ['rows', 'list', 'items', 'data', 'records']) {
      const value = record[key];
      if (Array.isArray(value)) return value;
      if (value && typeof value === 'object') {
        const nested = readRows(value);
        if (nested.length > 0) return nested;
      }
    }
  }
  return [];
}

/** 总数：total / totalCount / count，数字字符串也接受；都没有就用 fallback（通常是 rows.length） */
export function readTotal(payload: unknown, fallback: number): number {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    for (const key of ['total', 'totalCount', 'count']) {
      const value = record[key];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
      }
    }
  }
  return fallback;
}
