import { describe, expect, it } from 'vitest';
import {
  BILLS_STORAGE_KEY,
  BILLS_STORAGE_VERSION,
  createBillStore,
  formatAmount,
  statusLabel,
  statusTheme,
  type Bill,
  type BillSnapshot,
} from './bills';

const sample: Bill[] = [
  {
    id: 'B-1',
    title: '服务费',
    customer: 'A',
    amount: 100000,
    status: 'paid',
    dueDate: '2026-01-10',
  },
  {
    id: 'B-2',
    title: '订阅费',
    customer: 'B',
    amount: 250000,
    status: 'pending',
    dueDate: '2026-12-01',
  },
  {
    id: 'B-3',
    title: '定制开发',
    customer: 'C',
    amount: 50000,
    status: 'overdue',
    dueDate: '2026-11-01',
  },
];

/** 记录推送次数的订阅工具 */
function track(store: ReturnType<typeof createBillStore>) {
  const seen: BillSnapshot[] = [];
  const stop = store.subscribe((snapshot) => seen.push(snapshot));
  return { seen, stop };
}

describe('初始快照', () => {
  it('默认全量、筛选为 all，汇总把未收与已收分开算', () => {
    const store = createBillStore(sample);
    const snapshot = store.get();
    expect(snapshot.filter).toBe('all');
    expect(snapshot.totalItems).toBe(3);
    expect(snapshot.matchedCount).toBe(3);
    // 未收 = 待收 + 逾期，已收只算 paid
    expect(snapshot.summary.pendingAmount).toBe(300000);
    expect(snapshot.summary.paidAmount).toBe(100000);
    expect(snapshot.summary.overdueCount).toBe(1);
  });

  it('初始数据是拷贝：外部数组改了不影响 store', () => {
    const source = sample.map((bill) => ({ ...bill }));
    const store = createBillStore(source);
    source[0]!.amount = 999;
    expect(store.get().items[0]!.amount).toBe(100000);
  });
});

describe('setFilter', () => {
  it('过滤后 items 只剩对应状态，汇总仍按全量算', () => {
    const store = createBillStore(sample);
    store.setFilter('overdue');
    const snapshot = store.get();
    expect(snapshot.items.map((bill) => bill.id)).toEqual(['B-3']);
    expect(snapshot.matchedCount).toBe(1);
    expect(snapshot.totalItems).toBe(3);
    expect(snapshot.summary.pendingAmount).toBe(300000);
  });

  it('设成同一个值不广播；换值才广播', () => {
    const store = createBillStore(sample);
    const { seen } = track(store);
    store.setFilter('all');
    expect(seen.length).toBe(0);
    store.setFilter('paid');
    expect(seen.length).toBe(1);
    expect(seen[0]!.filter).toBe('paid');
  });

  it('退订后不再收到推送', () => {
    const store = createBillStore(sample);
    const { seen, stop } = track(store);
    stop();
    store.setFilter('paid');
    expect(seen.length).toBe(0);
  });
});

describe('markPaid', () => {
  it('把待收改为已收，金额从待收转入已收，并广播一次', () => {
    const store = createBillStore(sample);
    const { seen } = track(store);
    expect(store.markPaid('B-2')).toBe(true);
    expect(store.get().items.find((bill) => bill.id === 'B-2')!.status).toBe('paid');
    expect(store.get().summary.pendingAmount).toBe(50000);
    expect(store.get().summary.paidAmount).toBe(350000);
    expect(seen.length).toBe(1);
  });

  it('已收款再标记返回 false，且不广播', () => {
    const store = createBillStore(sample);
    const { seen } = track(store);
    expect(store.markPaid('B-1')).toBe(false);
    expect(seen.length).toBe(0);
  });

  it('逾期账单也可以标记为已收', () => {
    const store = createBillStore(sample);
    expect(store.markPaid('B-3')).toBe(true);
    expect(store.get().summary.overdueCount).toBe(0);
  });

  it('不存在的编号返回 false', () => {
    const store = createBillStore(sample);
    expect(store.markPaid('B-404')).toBe(false);
  });
});

describe('reset', () => {
  it('恢复初始数据与筛选，并广播', () => {
    const store = createBillStore(sample);
    const { seen } = track(store);
    store.setFilter('paid');
    store.markPaid('B-3');
    store.reset();
    expect(store.get().filter).toBe('all');
    expect(store.get().items.find((bill) => bill.id === 'B-3')!.status).toBe('overdue');
    expect(seen.length).toBe(3); // setFilter + markPaid + reset
  });
});

describe('文案与格式化', () => {
  it('状态文案与颜色映射', () => {
    expect(statusLabel('all')).toBe('全部账单');
    expect(statusLabel('pending')).toBe('待收款');
    expect(statusLabel('paid')).toBe('已收款');
    expect(statusLabel('overdue')).toBe('已逾期');
    expect(statusTheme('paid')).toBe('success');
    expect(statusTheme('pending')).toBe('warning');
    expect(statusTheme('overdue')).toBe('danger');
  });

  it('分转元：千分位、两位小数、负数', () => {
    expect(formatAmount(0)).toBe('¥0.00');
    expect(formatAmount(5)).toBe('¥0.05');
    expect(formatAmount(123456)).toBe('¥1,234.56');
    expect(formatAmount(1520000)).toBe('¥15,200.00');
    expect(formatAmount(-123456)).toBe('-¥1,234.56');
  });
});

/** 假存储：能塞坏数据，也能模拟写不进去 */
function makeFakeStorage(seed: Record<string, string> = {}, failWrite = false) {
  const data: Record<string, string> = { ...seed };
  return {
    data,
    storage: {
      getItem: (key: string) => (key in data ? data[key] : null),
      setItem: (key: string, value: string) => {
        if (failWrite) throw new Error('QuotaExceededError');
        data[key] = value;
      },
      removeItem: (key: string) => {
        delete data[key];
      },
    },
  };
}

describe('落盘与恢复', () => {
  it('标记已收之后刷新页面，状态还是已收（新 store 读到的是存储里的数据）', () => {
    const fake = makeFakeStorage();
    const first = createBillStore(sample, { storage: fake.storage });
    first.markPaid('B-2');

    const reopened = createBillStore(sample, { storage: fake.storage });
    expect(reopened.get().items.find((bill) => bill.id === 'B-2')!.status).toBe('paid');
    expect(reopened.get().summary.paidAmount).toBe(350000);
  });

  it('reset 把种子数据写回存储', () => {
    const fake = makeFakeStorage();
    const store = createBillStore(sample, { storage: fake.storage });
    store.markPaid('B-2');
    store.reset();

    const reopened = createBillStore(sample, { storage: fake.storage });
    expect(reopened.get().items.map((bill) => bill.status)).toEqual(['paid', 'pending', 'overdue']);
  });

  it('存储里的 JSON 坏了就退回种子数据', () => {
    const fake = makeFakeStorage({ [BILLS_STORAGE_KEY]: '{broken' });
    const store = createBillStore(sample, { storage: fake.storage });
    expect(store.get().totalItems).toBe(3);
    expect(store.get().summary.paidAmount).toBe(100000);
  });

  it('版本号不一致就丢弃（改结构后不会读到旧字段）', () => {
    const fake = makeFakeStorage({
      [BILLS_STORAGE_KEY]: JSON.stringify({ version: 999, value: sample }),
    });
    const store = createBillStore(sample, { storage: fake.storage });
    expect(store.get().items.find((bill) => bill.id === 'B-2')!.status).toBe('pending');
  });

  it('结构不对（状态值非法）也丢弃', () => {
    const bad = [{ ...sample[0]!, status: 'refunded' }];
    const fake = makeFakeStorage({
      [BILLS_STORAGE_KEY]: JSON.stringify({ version: BILLS_STORAGE_VERSION, value: bad }),
    });
    const store = createBillStore(sample, { storage: fake.storage });
    expect(store.get().totalItems).toBe(3);
  });

  it('空数组不算有效数据，仍用种子', () => {
    const fake = makeFakeStorage({
      [BILLS_STORAGE_KEY]: JSON.stringify({ version: BILLS_STORAGE_VERSION, value: [] }),
    });
    expect(createBillStore(sample, { storage: fake.storage }).get().totalItems).toBe(3);
  });

  it('写不进去（配额满）不影响标记已收', () => {
    const fake = makeFakeStorage({}, true);
    const store = createBillStore(sample, { storage: fake.storage });
    expect(() => store.markPaid('B-2')).not.toThrow();
    expect(store.get().summary.paidAmount).toBe(350000);
  });

  it('显式传 null 存储时不落盘', () => {
    const store = createBillStore(sample, { storage: null });
    store.markPaid('B-2');
    expect(createBillStore(sample, { storage: null }).get().summary.paidAmount).toBe(100000);
  });
});
