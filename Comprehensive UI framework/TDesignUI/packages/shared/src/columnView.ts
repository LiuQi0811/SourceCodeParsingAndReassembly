// 列表「视图状态」：哪些列藏着、什么顺序、多宽。放在 shared 里，
// 因为它跟业务无关，也跟框架无关——两端页面只需要把 URL 里的三个参数读出来写回去。

/** 列宽下限 / 上限（px）：拖成一条缝点不回来，也不允许无限宽 */
export const COLUMN_WIDTH_MIN = 64;
export const COLUMN_WIDTH_MAX = 640;

/** 一张表的视图状态；keys 是当前 spec 的全部列，读的时候用来剔除已删除的列 */
export interface ColumnView {
  /** 藏起来的列 key */
  hidden: string[];
  /** 列顺序：声明过的在前，没声明的按 spec 原序补齐 */
  order: string[];
  /** 拖过的列宽（px），没拖过的列不在表里 */
  widths: Record<string, number>;
  /**
   * 按哪一列分组（列 key）；空串 = 不分组。
   * 它跟显隐 / 顺序 / 列宽是同一类东西：一屏长什么样，不是查询条件——
   * 所以跟着视图一起存、一起进链接，刷新和分享都能复现同一块块。
   */
  group?: string;
}

/** 列宽只认 64–640 的整数；手改的怪值当没存 */
export function clampColumnWidth(width: number): number {
  return Math.round(Math.min(COLUMN_WIDTH_MAX, Math.max(COLUMN_WIDTH_MIN, width)));
}

export function isColumnWidth(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= COLUMN_WIDTH_MIN &&
    value <= COLUMN_WIDTH_MAX
  );
}

/** 顺序表对齐当前列：丢掉已删除的、去重，新加的列按 spec 顺序补在末尾 */
export function normalizeColumnOrder(order: readonly string[], keys: readonly string[]): string[] {
  const known = new Set(keys);
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const key of order) {
    if (!known.has(key) || seen.has(key)) continue;
    seen.add(key);
    kept.push(key);
  }
  return [...kept, ...keys.filter((key) => !seen.has(key))];
}

function textOf(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw : '';
}

/**
 * 从 URL query 还原列设置：没有任何视图参数时返回 null，
 * 调用方据此回落到本机存储（旧链接、第一次访问都走这条路）。
 */
export function readColumnView(
  query: Record<string, unknown>,
  keys: readonly string[],
): ColumnView | null {
  const rawHidden = textOf(query.hide);
  const rawOrder = textOf(query.cols);
  const rawWidths = textOf(query.widths);
  const rawGroup = textOf(query.group);
  if (!rawHidden && !rawOrder && !rawWidths && !rawGroup) return null;

  const known = new Set(keys);
  const hidden = [
    ...new Set(
      rawHidden
        .split(',')
        .map((key) => key.trim())
        .filter((key) => known.has(key)),
    ),
  ];

  const widths: Record<string, number> = {};
  for (const part of rawWidths.split(',')) {
    const [key, value] = part.split(':');
    const width = Number(value);
    if (!key || !known.has(key) || !Number.isFinite(width)) continue;
    widths[key] = clampColumnWidth(width);
  }

  return {
    hidden,
    order: normalizeColumnOrder(rawOrder ? rawOrder.split(',') : [], keys),
    widths,
    // 链接里写的是已删除的列就当没分组，别让一张表永久停在「分不出组」的状态
    group: known.has(rawGroup) ? rawGroup : '',
  };
}

/**
 * 从任意 JSON 还原列设置（账号偏好、手写层存的视图都走这里）。
 * 结构与 URL 参数同一套规则：未知列丢掉、顺序补齐、列宽夹到区间；
 * 三段一个都没给就当「没存过」，返回 null 让调用方回落到本机存储。
 */
export function toColumnView(value: unknown, keys: readonly string[]): ColumnView | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const rawHidden = record.hidden;
  const rawOrder = record.order;
  const rawWidths = record.widths;
  const rawGroup = record.group;
  if (
    !Array.isArray(rawHidden) &&
    !Array.isArray(rawOrder) &&
    typeof rawWidths !== 'object' &&
    typeof rawGroup !== 'string'
  ) {
    return null;
  }

  const known = new Set(keys);
  const hidden = Array.isArray(rawHidden)
    ? [
        ...new Set(
          rawHidden.filter((key): key is string => typeof key === 'string' && known.has(key)),
        ),
      ]
    : [];

  const widths: Record<string, number> = {};
  if (typeof rawWidths === 'object' && rawWidths !== null && !Array.isArray(rawWidths)) {
    for (const [key, width] of Object.entries(rawWidths as Record<string, unknown>)) {
      if (!known.has(key) || !isColumnWidth(width)) continue;
      widths[key] = clampColumnWidth(width);
    }
  }

  return {
    hidden,
    order: normalizeColumnOrder(
      Array.isArray(rawOrder)
        ? rawOrder.filter((key): key is string => typeof key === 'string')
        : [],
      keys,
    ),
    widths,
    group: typeof rawGroup === 'string' && known.has(rawGroup) ? rawGroup : '',
  };
}

/** 账号偏好的键：按业务（fileBase）分开存，两张表互不覆盖 */
export function columnViewPreferenceKey(fileBase: string): string {
  return `column-view:${fileBase}`;
}

/**
 * 写回 URL：只写非默认值，默认视图的链接保持干净。
 * `group` 与列设置同一档：不分组就别在链接里留个空参数。
 */
export function toColumnViewQuery(
  view: ColumnView,
  keys: readonly string[],
): Record<string, string> {
  const query: Record<string, string> = {};
  const hidden = view.hidden.filter((key) => keys.includes(key));
  if (hidden.length > 0) query.hide = hidden.join(',');

  const order = normalizeColumnOrder(view.order, keys);
  if (order.join(',') !== keys.join(',')) query.cols = order.join(',');

  const widths = keys.flatMap((key) => {
    const width = view.widths[key];
    return Number.isFinite(width) ? [`${key}:${clampColumnWidth(width)}`] : [];
  });
  if (widths.length > 0) query.widths = widths.join(',');

  if (view.group && keys.includes(view.group)) query.group = view.group;

  return query;
}

/** 规范化查询串（键排序）：比较 URL 与界面状态是否一致时用 */
export function toQueryString(query: Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key])}`)
    .join('&');
}
