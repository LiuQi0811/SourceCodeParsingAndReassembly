// 账单中心的领域逻辑：状态机、筛选、金额汇总、落盘都在这，两端页面只负责渲染。
// 金额一律用「分」存整数，格式化时才转元 —— 浮点相加在账单上是事故。
import {
  defaultStorage,
  readPersisted,
  writePersisted,
  type KeyValueStorage,
  type Listenable,
} from '@tdesignui/shared';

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

/** 落盘的键与版本：改结构时把版本 +1，旧数据会被自动丢弃而不是读出错误字段 */
export const BILLS_STORAGE_KEY = 'tds-bills';
export const BILLS_STORAGE_VERSION = 1;

export interface BillStoreOptions {
  /** 存储实现；不传则用默认的 localStorage（Node 环境下自动为 null） */
  storage?: KeyValueStorage | null;
  storageKey?: string;
  version?: number;
}

export interface BillStore extends Listenable<BillSnapshot> {
  get(): BillSnapshot;
  /** 切换筛选；同一个值不重复广播 */
  setFilter(filter: BillFilter): void;
  /** 标记为已收款；已收款或找不到返回 false，且不广播 */
  markPaid(id: string): boolean;
  /** 回到初始数据，并把种子数据写回存储（演示用，接真后端后可删） */
  reset(): void;
}

function cloneBill(bill: Bill): Bill {
  return {
    id: bill.id,
    title: bill.title,
    customer: bill.customer,
    amount: bill.amount,
    status: bill.status,
    dueDate: bill.dueDate,
  };
}

/** 落盘数据的最后一道校验：手改过 localStorage、结构漂移都会在这里被拦下 */
function isBill(value: unknown): value is Bill {
  if (typeof value !== 'object' || value === null) return false;
  const bill = value as Record<string, unknown>;
  return (
    typeof bill.id === 'string' &&
    typeof bill.title === 'string' &&
    typeof bill.customer === 'string' &&
    typeof bill.amount === 'number' &&
    Number.isFinite(bill.amount) &&
    typeof bill.dueDate === 'string' &&
    typeof bill.status === 'string' &&
    (BILL_STATUSES as readonly string[]).includes(bill.status)
  );
}

function isBillList(value: unknown): value is Bill[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => isBill(item));
}

export function createBillStore(
  initial: readonly Bill[] = SEED_BILLS,
  options: BillStoreOptions = {},
): BillStore {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const storageKey = options.storageKey ?? BILLS_STORAGE_KEY;
  const version = options.version ?? BILLS_STORAGE_VERSION;

  const seed = initial.map(cloneBill);
  const stored = readPersisted<Bill[]>(storage, storageKey, version, isBillList);
  let items = (stored ?? seed).map(cloneBill);
  let filter: BillFilter = ALL_BILLS;
  const listeners = new Set<(snapshot: BillSnapshot) => void>();

  /** 每次改数据后都把当前列表写回存储：写不进去（配额满）也不影响当前操作 */
  function persist() {
    writePersisted(storage, storageKey, version, items.map(cloneBill));
  }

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
      persist();
      broadcast();
      return true;
    },
    reset() {
      items = seed.map(cloneBill);
      filter = ALL_BILLS;
      persist();
      broadcast();
    },
  };
}

/** 应用里用的共享单例：两端页面拿到的是同一份状态 */
export const billStore = createBillStore();
