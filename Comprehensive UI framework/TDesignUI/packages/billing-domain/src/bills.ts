// 账单中心的领域逻辑：状态机、筛选、金额汇总都在这，两端页面只负责渲染。
// 金额一律用「分」存整数，格式化时才转元 —— 浮点相加在账单上是事故。
import type { Listenable } from '@tdesignui/shared';

export type BillStatus = 'pending' | 'paid' | 'overdue';
export type BillFilter = BillStatus | 'all';

export const BILL_STATUSES: readonly BillStatus[] = ['pending', 'paid', 'overdue'];
export const ALL_BILLS: BillFilter = 'all';

export interface Bill {
  id: string;
  title: string;
  customer: string;
  /** 金额，单位「分」 */
  amount: number;
  status: BillStatus;
  /** 到期日，yyyy-MM-dd */
  dueDate: string;
}

export interface BillSummary {
  /** 未收清（待收 + 逾期）的金额合计 */
  pendingAmount: number;
  paidAmount: number;
  overdueCount: number;
}

export interface BillSnapshot {
  filter: BillFilter;
  /** 按当前筛选过滤后的账单 */
  items: Bill[];
  matchedCount: number;
  totalItems: number;
  summary: BillSummary;
}

export const SEED_BILLS: readonly Bill[] = [
  {
    id: 'B-1001',
    title: '三月平台服务费',
    customer: '星辰电商',
    amount: 128000,
    status: 'paid',
    dueDate: '2026-03-31',
  },
  {
    id: 'B-1002',
    title: '数据看板订阅（年）',
    customer: '云海物流',
    amount: 960000,
    status: 'pending',
    dueDate: '2026-12-20',
  },
  {
    id: 'B-1003',
    title: '定制报表开发',
    customer: '南岸零售',
    amount: 415000,
    status: 'overdue',
    dueDate: '2026-11-10',
  },
  {
    id: 'B-1004',
    title: '接口调用套餐（月）',
    customer: '青柠教育',
    amount: 238000,
    status: 'pending',
    dueDate: '2026-12-05',
  },
  {
    id: 'B-1005',
    title: '私有化部署支持',
    customer: '北辰制造',
    amount: 1520000,
    status: 'paid',
    dueDate: '2026-09-30',
  },
  {
    id: 'B-1006',
    title: '短信通道费用',
    customer: '海棠出行',
    amount: 46000,
    status: 'overdue',
    dueDate: '2026-11-25',
  },
];

/** 筛选区的选项顺序：全部在前，其余按状态声明顺序 */
export const FILTER_OPTIONS: readonly BillFilter[] = [ALL_BILLS, ...BILL_STATUSES];

export function statusLabel(status: BillFilter): string {
  switch (status) {
    case 'paid':
      return '已收款';
    case 'overdue':
      return '已逾期';
    case 'pending':
      return '待收款';
    default:
      return '全部账单';
  }
}

export function statusTheme(status: BillStatus): 'success' | 'warning' | 'danger' {
  if (status === 'paid') return 'success';
  if (status === 'overdue') return 'danger';
  return 'warning';
}

/** 分 → 「¥1,234.56」，负数也能正确展示 */
export function formatAmount(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const yuan = Math.floor(abs / 100).toLocaleString('zh-CN');
  const fen = String(abs % 100).padStart(2, '0');
  return `${sign}¥${yuan}.${fen}`;
}

function summarize(items: readonly Bill[]): BillSummary {
  const summary: BillSummary = { pendingAmount: 0, paidAmount: 0, overdueCount: 0 };
  for (const bill of items) {
    if (bill.status === 'paid') summary.paidAmount += bill.amount;
    else summary.pendingAmount += bill.amount;
    if (bill.status === 'overdue') summary.overdueCount += 1;
  }
  return summary;
}

function matches(bill: Bill, filter: BillFilter): boolean {
  return filter === ALL_BILLS || bill.status === filter;
}

export interface BillStore extends Listenable<BillSnapshot> {
  get(): BillSnapshot;
  /** 切换筛选；同一个值不重复广播 */
  setFilter(filter: BillFilter): void;
  /** 标记为已收款；已收款或找不到返回 false，且不广播 */
  markPaid(id: string): boolean;
  /** 回到初始数据（演示用，接真后端后可删） */
  reset(): void;
}

export function createBillStore(initial: readonly Bill[] = SEED_BILLS): BillStore {
  const seed = initial.map((bill) => ({ ...bill }));
  let items = seed.map((bill) => ({ ...bill }));
  let filter: BillFilter = ALL_BILLS;
  const listeners = new Set<(snapshot: BillSnapshot) => void>();

  function snapshot(): BillSnapshot {
    const filtered = items.filter((bill) => matches(bill, filter));
    return {
      filter,
      items: filtered,
      matchedCount: filtered.length,
      totalItems: items.length,
      summary: summarize(items),
    };
  }

  let current = snapshot();

  function broadcast() {
    current = snapshot();
    for (const listener of listeners) listener(current);
  }

  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setFilter(next) {
      if (next === filter) return;
      filter = next;
      broadcast();
    },
    markPaid(id) {
      const bill = items.find((item) => item.id === id);
      if (!bill || bill.status === 'paid') return false;
      bill.status = 'paid';
      broadcast();
      return true;
    },
    reset() {
      items = seed.map((bill) => ({ ...bill }));
      filter = ALL_BILLS;
      broadcast();
    },
  };
}

/** 应用里用的共享单例：两端页面拿到的是同一份状态 */
export const billStore = createBillStore();
