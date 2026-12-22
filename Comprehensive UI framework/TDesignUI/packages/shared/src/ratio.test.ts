import { describe, expect, it } from 'vitest';
import { catalog, translate } from './i18n';
import { amountWithRatio, formatNumberCell, ratioOf, ratioText } from './ratio';

const t = (key: string, params?: Record<string, string | number>) =>
  translate(catalog, 'zh-CN', key, params);
const en = (key: string, params?: Record<string, string | number>) =>
  translate(catalog, 'en-US', key, params);

describe('ratioOf', () => {
  it('没超就是占额，超了就是超额，都取整数百分比', () => {
    expect(ratioOf(1_200_000, 2_000_000)).toEqual({ kind: 'usage', percent: 60 });
    expect(ratioOf(4_200_000, 3_000_000)).toEqual({ kind: 'over', percent: 140 });
    expect(ratioOf(0, 800_000)).toEqual({ kind: 'usage', percent: 0 });
  });

  it('四舍五入到整数：60.7% 读作 61%', () => {
    expect(ratioOf(607, 1000).percent).toBe(61);
  });

  it('分母为 0 / 缺失 / 不是有限数一律 unknown，不产出 Infinity%', () => {
    expect(ratioOf(10, 0)).toEqual({ kind: 'unknown', percent: 0 });
    expect(ratioOf(10, null)).toEqual({ kind: 'unknown', percent: 0 });
    expect(ratioOf(Number.NaN, 100)).toEqual({ kind: 'unknown', percent: 0 });
    expect(ratioOf(undefined, 100)).toEqual({ kind: 'unknown', percent: 0 });
  });
});

describe('ratioText', () => {
  it('两种处境各一句话，中英都给', () => {
    expect(ratioText({ kind: 'usage', percent: 60 }, t)).toBe('占额 60%');
    expect(ratioText({ kind: 'over', percent: 12 }, t)).toBe('超额 12%');
    expect(ratioText({ kind: 'usage', percent: 60 }, en)).toBe('60% of limit');
    expect(ratioText({ kind: 'unknown', percent: 0 }, t)).toBe('—');
  });
});

describe('amountWithRatio', () => {
  it('原值带千分位，后面跟一句人话', () => {
    expect(amountWithRatio(1_200_000, 2_000_000, t)).toBe('1,200,000 · 占额 60%');
    expect(amountWithRatio(4_200_000, 3_000_000, t)).toBe('4,200,000 · 超额 140%');
    expect(amountWithRatio(1_200_000, 2_000_000, en)).toBe('1,200,000 · 60% of limit');
  });

  it('原值没有就只给一个「—」，不拼一个孤零零的分隔点', () => {
    expect(amountWithRatio(null, 2_000_000, t)).toBe('—');
    expect(amountWithRatio(undefined, 2_000_000, t)).toBe('—');
  });
});

describe('formatNumberCell', () => {
  it('列表里的数字格与详情页同一个写法：千分位', () => {
    expect(formatNumberCell(2_000_000)).toBe('2,000,000');
    expect(formatNumberCell(0)).toBe('0');
    expect(formatNumberCell(-1200)).toBe('-1,200');
  });

  it('空值 / 坏值给空串，不在表格里印出 null 或 NaN', () => {
    expect(formatNumberCell(null)).toBe('');
    expect(formatNumberCell(undefined)).toBe('');
    expect(formatNumberCell(Number.NaN)).toBe('');
  });
});
