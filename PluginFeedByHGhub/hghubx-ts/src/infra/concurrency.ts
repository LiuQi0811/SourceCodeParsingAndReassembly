/**
 * 并发工具（手写，零依赖）
 *
 * mapLimit：限制并发数地映射，结果顺序与输入一致；
 * 不追求吞吐极限，只要把"331 次串行子进程"变成"6 路并行"就够。
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const concurrency = Math.max(1, Math.min(limit, items.length || 1));
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runners = new Array(concurrency).fill(null).map(async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });

  await Promise.all(runners);
  return results;
}