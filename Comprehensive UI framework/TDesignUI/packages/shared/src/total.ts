/**
 * 列合计：把「这一屏一共多少钱 / 多少小时 / 平均多少」算在一个纯函数里。
 *
 * 为什么放 shared：两端页面要显示同一句话（`合计 12,300` / `平均 3.2`），
 * 而算法本身与框架无关 —— 远端模式由后端按同一套字段算好带回来，
 * 样例模式在前端用同一个函数算，两边数字才对得上。
 *
 * @author LiuQi
 */

/** 支持的合计口径：求和、平均值。计数用列表的 total，不重复算 */
export type TotalKind = 'sum' | 'avg';

export const TOTAL_KINDS: readonly TotalKind[] = ['sum', 'avg'];

export function isTotalKind(value: unknown): value is TotalKind {
  return typeof value === 'string' && (TOTAL_KINDS as readonly string[]).includes(value);
}

/** 一个要合计的字段：列 key + 口径。由 spec 声明，生成器抄进领域包 */
export interface TotalField {
  key: string;
  kind: TotalKind;
}

/**
 * 按字段口径算合计。
 *
 * 口径细节（也是与后端对齐的部分）：
 * - 取值不是有限数字的行整行跳过 —— 空值不参与平均，否则「没填工时」会把平均拉低；
 * - `sum` 一条都没有时回 0（0 元是真的 0 元）；
 * - `avg` 一条都没有时回 `null` —— 「平均没有」和「平均 0」是两件事，页面据此显示 `—`；
 * - 不四舍五入，原样的浮点交出去，格式化归展示层（`formatTotal`）。
 */
export function computeTotals<T extends object>(
  rows: readonly T[],
  fields: readonly TotalField[],
): Record<string, number | null> {
  const totals: Record<string, number | null> = {};
  for (const field of fields) {
    let sum = 0;
    let count = 0;
    for (const row of rows) {
      // 行是各业务的接口类型（没有索引签名），这里只按字段名取值，不关心它长什么样
      const raw = (row as Record<string, unknown>)[field.key];
      const value = typeof raw === 'number' ? raw : Number(raw);
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(value)) continue;
      sum += value;
      count += 1;
    }
    if (field.kind === 'avg') {
      totals[field.key] = count === 0 ? null : sum / count;
    } else {
      totals[field.key] = sum;
    }
  }
  return totals;
}

/**
 * 把合计写成一句人话：千分位，最多两位小数，`3.50` 收成 `3.5`、`12000` 写成 `12,000`。
 * `null`（平均值没有样本）回 `—`，与列表里「没数据」的写法一致。
 */
export function formatTotal(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  const [whole, fraction] = rounded.toFixed(2).split('.');
  const head = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const tail = fraction.replace(/0+$/, '');
  return tail ? `${head}.${tail}` : head;
}

/**
 * 合计行的 label：`全部 6 条合计` / `合计`（条数未知时）。
 * 为什么强调「全部」：服务端分页时这一行跟着筛选走、算的是全部命中行，不是当前页
 * —— 不写清就会有人拿它当本页小计去核。
 */
export function totalLabel(count: number, word = '合计'): string {
  return count > 0 ? `全部 ${count} 条${word}` : word;
}
