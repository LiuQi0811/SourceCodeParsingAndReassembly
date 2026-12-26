// 列表分组：按某一列的取值把当前页的行分成几块。
// 放 shared 而不是 ui-kit 里，因为它是纯逻辑——两端实现只管把结果摆到表格里，
// 到底按什么分组、组名叫什么，全由列定义回答。

/** 一块：同一个取值的行，加上给人看的组名 */
export interface RowGroup<T> {
  /** 分组键（列的原值）：折叠状态、DOM key 都用它 */
  key: string;
  /** 组名（已翻译的文案）：取值是 `doing` 时这里是「处理中」 */
  label: string;
  rows: T[];
}

/**
 * 按取值分组，**保持行原来的先后**：输入什么顺序，块与块内都不重排。
 * 这样上层那套排序仍然说了算——分组只是「切几刀」，不是「重新排一遍」。
 * 组名取该组第一行的那个：同一个 key 在两行上给出不同组名只可能是翻译没对齐，
 * 这时按第一行的说法统一，避免同一块里出现两个组名。
 */
export function groupRows<T>(
  rows: readonly T[],
  keyOf: (row: T) => { key: string; label: string },
): RowGroup<T>[] {
  const groups: RowGroup<T>[] = [];
  const index = new Map<string, RowGroup<T>>();
  for (const row of rows) {
    const { key, label } = keyOf(row);
    const existing = index.get(key);
    if (existing) {
      existing.rows.push(row);
      continue;
    }
    const group: RowGroup<T> = { key, label, rows: [row] };
    index.set(key, group);
    groups.push(group);
  }
  return groups;
}
