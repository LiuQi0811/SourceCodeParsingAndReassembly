import { describe, expect, it } from 'vitest';
import { sanitizeSorts } from './sort';

describe('排序项可见性', () => {
  it('只留可见列，顺序不变', () => {
    const sorts = [
      { key: 'name', order: 'asc' as const },
      { key: 'creditLimit', order: 'desc' as const },
      { key: 'status', order: 'asc' as const },
    ];
    expect(sanitizeSorts(sorts, ['name', 'status', 'updatedAt'])).toEqual([
      { key: 'name', order: 'asc' },
      { key: 'status', order: 'asc' },
    ]);
  });

  it('allowedKeys 为空就一条都不留', () => {
    expect(sanitizeSorts([{ key: 'name', order: 'asc' as const }], [])).toEqual([]);
  });

  it('全都看得见时原样返回（不复制、不改顺序）', () => {
    const sorts = [
      { key: 'name', order: 'asc' as const },
      { key: 'status', order: 'desc' as const },
    ];
    expect(sanitizeSorts(sorts, ['name', 'status'])).toEqual(sorts);
  });
});
