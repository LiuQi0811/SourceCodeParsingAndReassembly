// 两个数字的比值：「已用 1,200,000 / 授信 2,000,000」这件事，人想知道的是「占到多少」。
// 与 date.ts 同一个套路：纯函数算出结论，句子从字典里取，界面只负责拼。

import type { Translate } from './i18n';

/** 比值的三态：还没用（0 也算）、正常占用、超了。`unknown` 表示分母没有或不合法 */
export type RatioKind = 'usage' | 'over' | 'unknown';

export interface Ratio {
  kind: RatioKind;
  /** 整数百分比；超了也是正数（超额 12% 里的 12），`unknown` 时为 0 */
  percent: number;
}

/**
 * part / whole 的百分比。分母 <= 0 或不是有限数一律 `unknown` ——
 * 授信额度为 0 时「占额 Infinity%」比「—」更难读。
 * 四舍五入到整数：摘要里没人需要 60.7%。
 */
export function ratioOf(part: number | null | undefined, whole: number | null | undefined): Ratio {
  if (typeof part !== 'number' || !Number.isFinite(part)) return { kind: 'unknown', percent: 0 };
  if (typeof whole !== 'number' || !Number.isFinite(whole) || whole <= 0)
    return { kind: 'unknown', percent: 0 };
  const percent = Math.round((part / whole) * 100);
  return percent > 100 ? { kind: 'over', percent } : { kind: 'usage', percent };
}

/** 比值翻成一句话：占额 60% / 超额 12%；没有分母就退回「—」 */
export function ratioText(ratio: Ratio, t: Translate): string {
  if (ratio.kind === 'unknown') return t('ratio.none');
  if (ratio.kind === 'over') return t('ratio.over', { n: ratio.percent });
  return t('ratio.usage', { n: ratio.percent });
}

/**
 * 表格里一个数字格该长什么样：千分位、空值靠 `''` 而不是 `null` / `undefined`。
 * 详情页早就用 `toLocaleString('zh-CN')`，列表格是同一张表里的同一列数据，
 * 两处对同一个数说两种样子（`2000000` vs `2,000,000`）会被读成两个数。
 */
export function formatNumberCell(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN') : '';
}

/**
 * 「原值 + 百分比」：`1,200,000 · 占额 60%`。数字走千分位，和字段区里同一个写法 ——
 * 摘要与表格里的 2,000,000 得看起来是同一个数。
 */
export function amountWithRatio(
  part: number | null | undefined,
  whole: number | null | undefined,
  t: Translate,
): string {
  const ratio = ratioOf(part, whole);
  if (typeof part !== 'number' || !Number.isFinite(part)) return t('ratio.none');
  return `${part.toLocaleString('zh-CN')} · ${ratioText(ratio, t)}`;
}
