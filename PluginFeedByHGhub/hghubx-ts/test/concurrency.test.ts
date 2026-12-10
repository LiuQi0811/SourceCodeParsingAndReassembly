import { test } from "node:test";
import assert from "node:assert/strict";
import { mapLimit } from "../src/infra/concurrency.ts";

test("并发上限生效，且结果顺序与输入一致", async () => {
  let running = 0;
  let peak = 0;
  const items = Array.from({ length: 12 }, (_, i) => i);
  const results = await mapLimit(items, 3, async (item) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 5));
    running -= 1;
    return item * 10;
  });
  assert.ok(peak <= 3, `峰值并发 ${peak} 超过上限 3`);
  assert.deepEqual(results, items.map((i) => i * 10));
});

test("空数组与 limit 大于元素数都能正常返回", async () => {
  assert.deepEqual(await mapLimit([], 4, async (x) => x), []);
  assert.deepEqual(await mapLimit([1, 2], 99, async (x) => x + 1), [2, 3]);
});
