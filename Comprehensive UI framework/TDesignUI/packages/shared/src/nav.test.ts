import { describe, expect, it } from 'vitest';
import { safeBackTarget } from './nav';

describe('safeBackTarget', () => {
  it('列表地址带 query 时原样回，筛选与页码都保住', () => {
    expect(safeBackTarget('/tickets?keyword=a&page=2', '/tickets')).toBe(
      '/tickets?keyword=a&page=2',
    );
    expect(safeBackTarget('/customers?sort=title&order=desc', '/customers')).toBe(
      '/customers?sort=title&order=desc',
    );
  });

  it('没有 from 或 from 不是字符串时回落到列表首页', () => {
    expect(safeBackTarget(undefined, '/tickets')).toBe('/tickets');
    expect(safeBackTarget('', '/tickets')).toBe('/tickets');
    expect(safeBackTarget(['/tickets?page=2'], '/tickets')).toBe('/tickets');
    expect(safeBackTarget(42, '/tickets')).toBe('/tickets');
  });

  it('外站、别的路由、前缀相同的路由一律不认', () => {
    expect(safeBackTarget('https://evil.com/tickets', '/tickets')).toBe('/tickets');
    expect(safeBackTarget('//evil.com/tickets', '/tickets')).toBe('/tickets');
    expect(safeBackTarget('/tickets-other?page=1', '/tickets')).toBe('/tickets');
    expect(safeBackTarget('/tickets/1', '/tickets')).toBe('/tickets');
    expect(safeBackTarget('/customers?page=1', '/tickets')).toBe('/tickets');
    expect(safeBackTarget('/tickets?next=//evil.com', '/tickets')).toBe('/tickets');
  });
});
