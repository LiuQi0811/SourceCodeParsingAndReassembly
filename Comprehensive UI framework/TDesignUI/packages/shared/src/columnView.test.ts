import { describe, expect, it } from 'vitest';
import {
  COLUMN_WIDTH_MAX,
  COLUMN_WIDTH_MIN,
  clampColumnWidth,
  columnViewPreferenceKey,
  normalizeColumnOrder,
  readColumnView,
  toColumnView,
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
      group: 'status',
    };
    const query = toColumnViewQuery(view, KEYS);
    expect(readColumnView(query, KEYS)).toEqual(view);
  });

  it('分组跟着视图走：链接里带 group 才分，指向已删除的列就当没分', () => {
    expect(readColumnView({ group: 'status' }, KEYS)!.group).toBe('status');
    expect(readColumnView({ group: 'gone' }, KEYS)!.group).toBe('');
    // 只有 group 也算「存过一屏」，不能回落到本机存储把分组弄丢
    expect(readColumnView({ group: 'amount' }, KEYS)).not.toBeNull();

    const withGroup = { hidden: [], order: [...KEYS], widths: {}, group: 'status' };
    expect(toColumnViewQuery(withGroup, KEYS)).toEqual({ group: 'status' });
    // 不分组（空串 / 未给）就不在链接里留空参数
    expect(toColumnViewQuery({ ...withGroup, group: '' }, KEYS)).toEqual({});
    expect(toColumnViewQuery({ hidden: [], order: [...KEYS], widths: {} }, KEYS)).toEqual({});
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

describe('列视图状态：从账号偏好还原', () => {
  it('未知列、坏列宽一律丢掉，顺序按当前列补齐', () => {
    const view = toColumnView(
      { hidden: ['amount', 'nope', 'amount'], order: ['status', 'gone'], widths: { title: 99.6 } },
      KEYS,
    );
    expect(view).not.toBeNull();
    expect(view!.hidden).toEqual(['amount']);
    expect(view!.order).toEqual(['status', 'title', 'amount']);
    expect(view!.widths).toEqual({ title: 100 });
  });

  it('结构不对就当没存过：返回 null 让调用方回落本机存储', () => {
    expect(toColumnView(null, KEYS)).toBeNull();
    expect(toColumnView('hide=amount', KEYS)).toBeNull();
    expect(toColumnView(['amount'], KEYS)).toBeNull();
    expect(toColumnView({}, KEYS)).toBeNull();
    expect(toColumnView({ pages: 2 }, KEYS)).toBeNull();
  });

  it('偏好键按业务分开，两张表互不覆盖', () => {
    expect(columnViewPreferenceKey('tickets')).toBe('column-view:tickets');
    expect(columnViewPreferenceKey('customers')).not.toBe(columnViewPreferenceKey('tickets'));
  });

  it('账号里存的分组也认：列不在了就当没分，别把人锁在一张分不出组的表里', () => {
    expect(toColumnView({ group: 'status' }, KEYS)!.group).toBe('status');
    expect(toColumnView({ group: 'gone' }, KEYS)!.group).toBe('');
    expect(
      toColumnView({ hidden: [], order: [...KEYS], widths: {}, group: 'amount' }, KEYS)!.group,
    ).toBe('amount');
  });
});
