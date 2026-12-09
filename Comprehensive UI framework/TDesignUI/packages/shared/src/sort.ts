// 排序项的可见性收口：列都看不见了，就不该还按它排。
// 只认 key，不认识具体业务 —— 传进来的 allowedKeys 由页面按当前可见列算出来
// （字段级读权限会把整列摘掉，这里顺带把链接里遗留的排序也摘掉）。

/** 只保留 key 落在 allowedKeys 里的排序项，顺序不变 */
export function sanitizeSorts<T extends { key: string }>(
  sorts: readonly T[],
  allowedKeys: readonly string[],
): T[] {
  const allowed = new Set(allowedKeys);
  return sorts.filter((sort) => allowed.has(sort.key));
}
