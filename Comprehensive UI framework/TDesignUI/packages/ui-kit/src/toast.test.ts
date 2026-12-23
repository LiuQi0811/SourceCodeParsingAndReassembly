import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissToast, pushToast, subscribeToasts, type ToastItem } from './toast';

// 队列是模块级的单例：每个用例前后都得把它清空，否则上一条会跟着下一条一起冒出来
function snapshot(): ToastItem[] {
  let seen: ToastItem[] = [];
  const stop = subscribeToasts((items) => {
    seen = items;
  });
  stop();
  return seen;
}

function drain(): void {
  for (const item of snapshot()) dismissToast(item.id);
}

describe('写操作回执队列', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drain();
  });

  afterEach(() => {
    drain();
    vi.useRealTimers();
  });

  it('推一条：订阅者立刻拿到文本与语气', () => {
    pushToast('已保存「示例」');
    const items = snapshot();
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe('已保存「示例」');
    expect(items[0].tone).toBe('success');
  });

  it('3 秒自己退场：到时前还在，到时后没了', () => {
    pushToast('已删除「示例」');
    vi.advanceTimersByTime(2999);
    expect(snapshot()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(snapshot()).toHaveLength(0);
  });

  it('连点也不糊屏：只留最近 4 条', () => {
    for (let i = 1; i <= 6; i += 1) pushToast(`第 ${i} 条`);
    const items = snapshot();
    expect(items).toHaveLength(4);
    expect(items.map((item) => item.text)).toEqual(['第 3 条', '第 4 条', '第 5 条', '第 6 条']);
  });

  it('点一下就提前关掉，不必等 TTL', () => {
    pushToast('导出完成');
    const [first] = snapshot();
    dismissToast(first.id);
    expect(snapshot()).toHaveLength(0);
  });

  it('退订之后不再收到新回执', () => {
    const seen: ToastItem[][] = [];
    const stop = subscribeToasts((items) => seen.push(items));
    pushToast('还没退订');
    stop();
    pushToast('退订之后');
    expect(seen).toHaveLength(2);
    expect(seen[1]).toHaveLength(1);
    expect(snapshot().map((item) => item.text)).toEqual(['还没退订', '退订之后']);
  });
});
