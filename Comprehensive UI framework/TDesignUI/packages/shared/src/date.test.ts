import { describe, expect, it } from 'vitest';
import { dateWithDelta, dayDelta, dayDeltaText, formatDate } from './date';
import { translate } from './i18n';
import { catalog } from './i18n';

const t = (key: string, params?: Record<string, string | number>) =>
  translate(catalog, 'zh-CN', key, params);
const en = (key: string, params?: Record<string, string | number>) =>
  translate(catalog, 'en-US', key, params);

const TODAY = new Date(2026, 11, 22);

describe('dayDelta', () => {
  it('差几天：前一天是逾期，后一天是剩几天，同一天是今天', () => {
    expect(dayDelta('2026-12-19', TODAY)).toEqual({ kind: 'overdue', days: 3 });
    expect(dayDelta('2026-12-22', TODAY)).toEqual({ kind: 'today', days: 0 });
    expect(dayDelta('2026-12-25', TODAY)).toEqual({ kind: 'upcoming', days: 3 });
  });

  it('跨月跨年按日历天数算', () => {
    expect(dayDelta('2026-11-30', TODAY)).toEqual({ kind: 'overdue', days: 22 });
    expect(dayDelta('2027-01-01', TODAY)).toEqual({ kind: 'upcoming', days: 10 });
  });

  it('只认日期头：带时刻的 ISO 串不会因为时区差一天', () => {
    expect(dayDelta('2026-12-22T23:30:00+08:00', TODAY)).toEqual({ kind: 'today', days: 0 });
  });

  it('空值和乱写一律 unknown，不抛错', () => {
    for (const value of ['', null, undefined, '明天', '2026-13-01x'])
      expect(dayDelta(value, TODAY).kind).not.toBe('overdue');
    expect(dayDelta(null, TODAY)).toEqual({ kind: 'unknown', days: 0 });
    expect(dayDelta('', TODAY)).toEqual({ kind: 'unknown', days: 0 });
  });
});

describe('dayDeltaText', () => {
  it('三种处境各一句话，中英都给', () => {
    expect(dayDeltaText({ kind: 'overdue', days: 3 }, t)).toBe('逾期 3 天');
    expect(dayDeltaText({ kind: 'today', days: 0 }, t)).toBe('今天到期');
    expect(dayDeltaText({ kind: 'upcoming', days: 3 }, t)).toBe('剩 3 天');
    expect(dayDeltaText({ kind: 'overdue', days: 3 }, en)).toBe('3 days overdue');
    expect(dayDeltaText({ kind: 'unknown', days: 0 }, t)).toBe('—');
  });
});

describe('dateWithDelta', () => {
  it('原值与人话都留着，中间一个分隔点', () => {
    expect(dateWithDelta('2026-12-02', t, TODAY)).toBe('2026-12-02 · 逾期 20 天');
    expect(dateWithDelta('2026-12-25', t, TODAY)).toBe('2026-12-25 · 剩 3 天');
    expect(dateWithDelta('2026-12-25', en, TODAY)).toBe('2026-12-25 · 3 days left');
  });

  it('空值不拼一个孤零零的分隔点', () => {
    expect(dateWithDelta('', t, TODAY)).toBe('—');
    expect(dateWithDelta(null, t, TODAY)).toBe('—');
  });
});

describe('formatDate', () => {
  it('月日补零，输出 YYYY-MM-DD', () => {
    expect(formatDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(formatDate(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('不传参数就是今天', () => {
    const now = new Date();
    const expected = `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}-${`${now.getDate()}`.padStart(2, '0')}`;
    expect(formatDate()).toBe(expected);
  });
});
