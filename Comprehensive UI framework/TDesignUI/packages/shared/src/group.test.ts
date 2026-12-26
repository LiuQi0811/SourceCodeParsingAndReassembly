import { describe, expect, it } from 'vitest';
import { groupRows } from './group';

interface Row {
  id: string;
  status: string;
}

const statusOf = (row: Row) => ({ key: row.status, label: row.status.toUpperCase() });

describe('groupRows', () => {
  it('按取值分块，块与块内都保持原顺序（不抢排序的活）', () => {
    const rows: Row[] = [
      { id: '1', status: 'doing' },
      { id: '2', status: 'open' },
      { id: '3', status: 'doing' },
    ];
    const groups = groupRows(rows, statusOf);
    expect(groups.map((group) => group.key)).toEqual(['doing', 'open']);
    expect(groups[0].rows.map((row) => row.id)).toEqual(['1', '3']);
    expect(groups[1].rows.map((row) => row.id)).toEqual(['2']);
  });

  it('组名取该组第一行：同一 key 两种组名时不在一块里挂两个名字', () => {
    const rows: Row[] = [
      { id: '1', status: 'doing' },
      { id: '2', status: 'DOING' },
    ];
    const groups = groupRows(rows, (row) => ({ key: row.status.toLowerCase(), label: row.status }));
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('doing');
    expect(groups[0].rows).toHaveLength(2);
  });

  it('空表给空数组，不给一个空块', () => {
    expect(groupRows([] as Row[], statusOf)).toEqual([]);
  });
});
