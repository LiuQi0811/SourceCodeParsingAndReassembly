/**
 * 详情页「返回列表」的落点。
 *
 * 列表状态本来就在 URL 里，从筛选后的列表点进详情时把 `?from=<列表完整地址>` 带上，
 * 返回时原样回去，筛选、页码、排序都不用重新点一遍。
 *
 * 只接受指回同一个列表的地址：`from` 是 URL 参数，谁都能改，不能拿它当跳板去外站或别的路由。
 */
export function safeBackTarget(from: unknown, fallback: string): string {
  if (typeof from !== 'string' || from === '') return fallback;
  const base = fallback.split('?')[0] ?? fallback;
  if (!from.startsWith(base)) return fallback;
  const rest = from.slice(base.length);
  // /tickets?id=1 可以，/tickets-other、/tickets/1 不行
  if (rest !== '' && !rest.startsWith('?')) return fallback;
  // 协议相对地址（//evil.com）会被浏览器当外站
  if (from.includes('//')) return fallback;
  return from;
}
