import { describe, expect, it } from 'vitest';
import {
  COLUMN_WIDTH_MAX,
  COLUMN_WIDTH_MIN,
  clampColumnWidth,
  normalizeColumnOrder,
  readColumnView,
  toColumnViewQuery,
  toQueryString,
} from './columnView';

const KEYS = ['title', 'amount', 'status'];

describe('列视图状态：URL 读写', () => {
  it('没有任何视图参数时返回 null，交给调用方回落本机存储', () => {
    expect(readColumnView({}, KEYS)).toBeNull();
    expect(readColumnView({ page: '2', sort: 'amount:desc' }, KEYS)).toBeNull();
  });

  it('读 URL：未知列、重复列丢掉，宽度夹到 64–640 并取整', () => {
    const view = readColumnView(
      {
        hide: 'amount,nope,amount',
        cols: 'status,title',
        widths: 'title:200.4,status:9999,nope:120,amount:12',
      },
      KEYS,
    );
    expect(view).not.toBeNull();
    expect(view!.hidden).toEqual(['amount']);
    // 声明过的排前面，剩下的按 spec 原序补末尾
    expect(view!.order).toEqual(['status', 'title', 'amount']);
    expect(view!.widths).toEqual({
      title: 200,
      status: COLUMN_WIDTH_MAX,
      amount: COLUMN_WIDTH_MIN,
    });
  });

  it('写 URL：默认视图不带脏参数，只有偏离默认才出现 hide / cols / widths', () => {
    const base = { hidden: [], order: [...KEYS], widths: {} };
    expect(toColumnViewQuery(base, KEYS)).toEqual({});

    expect(
      toColumnViewQuery(
        { hidden: ['status'], order: ['amount', 'title', 'status'], widths: { title: 240 } },
        KEYS,
      ),
    ).toEqual({ hide: 'status', cols: 'amount,title,status', widths: 'title:240' });
  });

  it('往返：写出去的参数读回来还是同一张视图', () => {
    const view = {
      hidden: ['amount'],
      order: ['status', 'title', 'amount'],
      widths: { title: 240 },
    };
    const query = toColumnViewQuery(view, KEYS);
    expect(readColumnView(query, KEYS)).toEqual(view);
  });

  it('顺序表对齐当前列：新列补末尾，删掉的列自动消失', () => {
    expect(normalizeColumnOrder(['status', 'gone', 'title'], KEYS)).toEqual([
      'status',
      'title',
      'amount',
    ]);
    expect(clampColumnWidth(10)).toBe(COLUMN_WIDTH_MIN);
    expect(clampColumnWidth(1000)).toBe(COLUMN_WIDTH_MAX);
  });

  it('规范化查询串与参数顺序无关：比较 URL 与界面状态时不因顺序误判', () => {
    expect(toQueryString({ hide: 'status', cols: 'amount,title,status' })).toBe(
      toQueryString({ cols: 'amount,title,status', hide: 'status' }),
    );
    expect(toQueryString({ keyword: '中文 空格' })).toContain('keyword=%E4%B8%AD%E6%96%87%20');
  });
});
