import { describe, expect, it } from 'vitest';
import { paginate, readRows, readTotal } from './paging';

const items = Array.from({ length: 10 }, (_, index) => index + 1);

describe('paginate', () => {
  it('按页码切出一页，并带总页数', () => {
    const first = paginate(items, 1, 4);
    expect(first.rows).toEqual([1, 2, 3, 4]);
    expect(first.total).toBe(10);
    expect(first.totalPages).toBe(3);
  });

  it('最后一页可以不满', () => {
    expect(paginate(items, 3, 4).rows).toEqual([9, 10]);
  });

  it('页码越界回夹到合法范围', () => {
    expect(paginate(items, 99, 4).page).toBe(3);
    expect(paginate(items, 0, 4).page).toBe(1);
  });

  it('空列表也算一页，rows 为空', () => {
    const empty = paginate([], 1, 4);
    expect(empty.rows).toEqual([]);
    expect(empty.totalPages).toBe(1);
    expect(empty.page).toBe(1);
  });
});

describe('readRows', () => {
  it('裸数组直接用', () => {
    expect(readRows([1, 2])).toEqual([1, 2]);
  });

  it('认 rows / list / items / data / records', () => {
    expect(readRows({ rows: [1] })).toEqual([1]);
    expect(readRows({ list: [2] })).toEqual([2]);
    expect(readRows({ items: [3] })).toEqual([3]);
    expect(readRows({ data: [4] })).toEqual([4]);
    expect(readRows({ records: [5] })).toEqual([5]);
  });

  it('再套一层也认', () => {
    expect(readRows({ data: { rows: ['a'] } })).toEqual(['a']);
  });

  it('认不出来就返回空数组，不抛错', () => {
    expect(readRows(null)).toEqual([]);
    expect(readRows({ foo: 'bar' })).toEqual([]);
  });
});

describe('readTotal', () => {
  it('total / totalCount / count 都认，字符串数字也认', () => {
    expect(readTotal({ total: 12 }, 0)).toBe(12);
    expect(readTotal({ totalCount: '12' }, 0)).toBe(12);
    expect(readTotal({ count: 5 }, 0)).toBe(5);
  });

  it('没有就用 fallback', () => {
    expect(readTotal({ rows: [] }, 3)).toBe(3);
    expect(readTotal(undefined, 7)).toBe(7);
  });
});
