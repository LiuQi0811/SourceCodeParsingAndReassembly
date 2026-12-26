import { describe, expect, it } from 'vitest';
import { computeTotals, formatTotal, isTotalKind, totalLabel } from './total';
import type { TotalField } from './total';

const fields: TotalField[] = [
  { key: 'hours', kind: 'sum' },
  { key: 'creditLimit', kind: 'sum' },
  { key: 'creditUsed', kind: 'avg' },
];

describe('列合计', () => {
  it('求和与平均各算一段：数字串也认，非数字的行整行跳过', () => {
    const rows = [
      { hours: 3.5, creditLimit: 2000000, creditUsed: 1200000 },
      { hours: '6', creditLimit: 800000, creditUsed: 300000 },
      { hours: '', creditLimit: null, creditUsed: undefined },
      { hours: 'abc', creditLimit: 120000, creditUsed: 0 },
    ];
    const totals = computeTotals(rows, fields);
    expect(totals.hours).toBe(9.5);
    expect(totals.creditLimit).toBe(2920000);
    // 平均只按有值的三条算：空值不参与，否则「没填」会把平均拉低
    expect(totals.creditUsed).toBe((1200000 + 300000 + 0) / 3);
  });

  it('求和没有行时回 0，平均没有行时回 null（两件事）', () => {
    const totals = computeTotals([], fields);
    expect(totals.hours).toBe(0);
    expect(totals.creditLimit).toBe(0);
    expect(totals.creditUsed).toBeNull();
  });

  it('只声明了哪个字段就算哪个：没声明的键不出现在结果里', () => {
    const totals = computeTotals([{ hours: 2, creditLimit: 9 }], [{ key: 'hours', kind: 'sum' }]);
    expect(Object.keys(totals)).toEqual(['hours']);
  });

  it('格式化：千分位、最多两位、尾零收掉、没有样本写 —', () => {
    expect(formatTotal(0)).toBe('0');
    expect(formatTotal(9.5)).toBe('9.5');
    expect(formatTotal(3.5 + 6)).toBe('9.5');
    expect(formatTotal(2920000)).toBe('2,920,000');
    expect(formatTotal(1200.456)).toBe('1,200.46');
    expect(formatTotal(-1500)).toBe('-1,500');
    expect(formatTotal(null)).toBe('—');
    expect(formatTotal(Number.NaN)).toBe('—');
  });

  it('label 把「全部」写出来：分页时这一行算的是全部命中行', () => {
    expect(totalLabel(6)).toBe('全部 6 条合计');
    expect(totalLabel(0)).toBe('合计');
    expect(totalLabel(3, 'Total')).toBe('全部 3 条Total');
  });

  it('口径守卫只认 sum / avg', () => {
    expect(isTotalKind('sum')).toBe(true);
    expect(isTotalKind('avg')).toBe(true);
    expect(isTotalKind('count')).toBe(false);
    expect(isTotalKind(1)).toBe(false);
  });
});
