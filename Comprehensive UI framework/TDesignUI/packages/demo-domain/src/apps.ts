// 应用列表领域：数据、筛选、分页、统计、文案全在这里，两端只负责渲染
import type { Unsubscribe } from '@tdesignui/shared';

export type AppStatus = 'online' | 'offline' | 'building';
export type AppCategory = '电商' | '中台' | '工具' | '营销';
export const ALL = '全部' as const;
export type CategoryFilter = AppCategory | typeof ALL;
export type StatusFilter = AppStatus | typeof ALL;

/** 分类与状态的合法取值：表单选项、校验规则、筛选选项都从这两个数组派生，不允许多写一份 */
export const APP_CATEGORIES: readonly AppCategory[] = ['电商', '中台', '工具', '营销'];
export const APP_STATUSES: readonly AppStatus[] = ['online', 'offline', 'building'];

export interface AppItem {
  id: string;
  name: string;
  owner: string;
  category: AppCategory;
  status: AppStatus;
  updatedAt: string;
}

/** 新建应用时需要用户填写的那部分 */
export type AppInput = Pick<AppItem, 'name' | 'owner' | 'category' | 'status'>;

export const APP_CATALOG: readonly AppItem[] = [
  {
    id: 'A-1001',
    name: '交易中台',
    owner: '张立',
    category: '中台',
    status: 'online',
    updatedAt: '2026-11-26',
  },
  {
    id: 'A-1002',
    name: '商品详情页',
    owner: '李雯',
    category: '电商',
    status: 'online',
    updatedAt: '2026-11-24',
  },
  {
    id: 'A-1003',
    name: '优惠券中心',
    owner: '王卓',
    category: '营销',
    status: 'building',
    updatedAt: '2026-11-27',
  },
  {
    id: 'A-1004',
    name: '订单履约台',
    owner: '赵敏',
    category: '电商',
    status: 'offline',
    updatedAt: '2026-11-12',
  },
  {
    id: 'A-1005',
    name: '权限管理控制台',
    owner: '陈屿',
    category: '中台',
    status: 'online',
    updatedAt: '2026-11-20',
  },
  {
    id: 'A-1006',
    name: '数据看板',
    owner: '孙可',
    category: '工具',
    status: 'online',
    updatedAt: '2026-11-25',
  },
  {
    id: 'A-1007',
    name: '活动落地页生成器',
    owner: '周然',
    category: '营销',
    status: 'building',
    updatedAt: '2026-11-28',
  },
  {
    id: 'A-1008',
    name: '接口调试工具',
    owner: '吴迪',
    category: '工具',
    status: 'offline',
    updatedAt: '2026-10-30',
  },
  {
    id: 'A-1009',
    name: '会员成长体系',
    owner: '郑岚',
    category: '营销',
    status: 'online',
    updatedAt: '2026-11-21',
  },
  {
    id: 'A-1010',
    name: '库存同步服务',
    owner: '冯真',
    category: '中台',
    status: 'offline',
    updatedAt: '2026-11-05',
  },
];

export const CATEGORY_OPTIONS: readonly CategoryFilter[] = [ALL, ...APP_CATEGORIES];
export const STATUS_OPTIONS: readonly StatusFilter[] = [ALL, ...APP_STATUSES];

export interface AppFilter {
  keyword: string;
  category: CategoryFilter;
  status: StatusFilter;
}

export const DEFAULT_FILTER: AppFilter = {
  keyword: '',
  category: ALL,
  status: ALL,
};

export function statusLabel(status: AppStatus): string {
  const labels: Record<AppStatus, string> = {
    online: '已上线',
    offline: '已下线',
    building: '构建中',
  };
  return labels[status];
}

/** 供 TDesign Tag 的 theme 用：两端组件库接受同一组取值 */
export function statusTheme(status: AppStatus): 'success' | 'default' | 'warning' {
  const themes: Record<AppStatus, 'success' | 'default' | 'warning'> = {
    online: 'success',
    offline: 'default',
    building: 'warning',
  };
  return themes[status];
}

/** 日期戳统一由 core 生成，保证两端写入的格式一模一样 */
export function formatDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function filterLabel(filter: StatusFilter): string {
  return filter === ALL ? '全部状态' : statusLabel(filter);
}

export function matchApp(item: AppItem, filter: AppFilter): boolean {
  const keyword = filter.keyword.trim().toLowerCase();
  const hitKeyword =
    keyword === '' ||
    item.name.toLowerCase().includes(keyword) ||
    item.id.toLowerCase().includes(keyword) ||
    item.owner.toLowerCase().includes(keyword);
  const hitCategory = filter.category === ALL || item.category === filter.category;
  const hitStatus = filter.status === ALL || item.status === filter.status;
  return hitKeyword && hitCategory && hitStatus;
}

export function filterApps(items: readonly AppItem[], filter: AppFilter): AppItem[] {
  return items.filter((item) => matchApp(item, filter));
}

export interface PageResult<T> {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): PageResult<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: items.slice(start, start + pageSize),
    page: safePage,
    pageSize,
    total,
    totalPages,
  };
}

export function summarizeApps(items: readonly AppItem[]): Record<AppStatus, number> {
  const summary: Record<AppStatus, number> = { online: 0, offline: 0, building: 0 };
  items.forEach((item) => {
    summary[item.status] += 1;
  });
  return summary;
}

/** 从现有编号里取最大序号（内部用，1000 是保底起点） */
function highestSeq(items: readonly AppItem[]): number {
  return items.reduce((acc, item) => {
    const num = Number.parseInt(item.id.replace(/^A-/, ''), 10);
    return Number.isNaN(num) ? acc : Math.max(acc, num);
  }, 1000);
}

/** 全新一批数据时用：取现有最大序号 +1，避免硬编码下一个 id */
export function nextAppId(items: readonly AppItem[]): string {
  return `A-${highestSeq(items) + 1}`;
}

export type AppListStatus = 'loading' | 'ready' | 'error';
/** 异步数据源：真实项目里是 http 调用，测试里是一个断言函数 */
export type AppSource = () => Promise<readonly AppItem[]>;

export interface AppListSnapshot {
  filter: AppFilter;
  page: number;
  pageSize: number;
  result: PageResult<AppItem>;
  summary: Record<AppStatus, number>;
  totalItems: number;
  status: AppListStatus;
  /** 仅 status === 'error' 时有值，直接可展示 */
  error: string;
}

export interface AppListStore {
  get: () => AppListSnapshot;
  subscribe: (listener: (snapshot: AppListSnapshot) => void) => Unsubscribe;
  names: (excludeId?: string) => string[];
  setKeyword: (keyword: string) => void;
  setCategory: (category: CategoryFilter) => void;
  setStatus: (status: StatusFilter) => void;
  setPage: (page: number) => void;
  reset: () => void;
  addApp: (input: AppInput, today?: Date) => AppItem;
  /** 改一条已有应用：编号与位置不变，updatedAt 刷新为今天；找不到返回 null */
  updateApp: (id: string, input: AppInput, today?: Date) => AppItem | null;
  removeApp: (id: string) => boolean;
  /** 有数据源时可用：重新拉取；成功返回 true。并发调用时后发起的胜出 */
  refresh: () => Promise<boolean>;
}

/**
 * 列表状态机：筛选条件、页码、派生结果都在这里算。
 * 两端只订阅快照，不重复实现筛选/分页/统计逻辑。
 * 传了 source 就进入「远端模式」：初始 loading，由 refresh 填充数据。
 */
export function createAppListStore(
  initialItems: readonly AppItem[] = APP_CATALOG,
  pageSize = 4,
  source?: AppSource,
): AppListStore {
  let list: AppItem[] = source ? [] : [...initialItems];
  let filter: AppFilter = { ...DEFAULT_FILTER };
  let page = 1;
  let status: AppListStatus = source ? 'loading' : 'ready';
  let error = '';
  // 并发 refresh 时只认最后一次：旧响应回来直接丢弃
  let ticket = 0;
  // 编号计数器只增不减：删掉最大编号后再新建，也不会复活旧编号
  let seq = highestSeq(initialItems) + 1;
  const listeners = new Set<(snapshot: AppListSnapshot) => void>();

  const build = (): AppListSnapshot => {
    const filtered = filterApps(list, filter);
    const result = paginate(filtered, page, pageSize);
    page = result.page;
    return {
      filter: { ...filter },
      page: result.page,
      pageSize,
      result,
      summary: summarizeApps(filtered),
      totalItems: list.length,
      status,
      error,
    };
  };

  let snapshot = build();
  const emit = () => {
    snapshot = build();
    listeners.forEach((listener) => listener(snapshot));
  };

  const resetPage = () => {
    page = 1;
  };

  return {
    get: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    names: (excludeId) => list.filter((item) => item.id !== excludeId).map((item) => item.name),
    setKeyword: (keyword) => {
      filter = { ...filter, keyword };
      resetPage();
      emit();
    },
    setCategory: (category) => {
      filter = { ...filter, category };
      resetPage();
      emit();
    },
    setStatus: (status) => {
      filter = { ...filter, status };
      resetPage();
      emit();
    },
    setPage: (next) => {
      page = next;
      emit();
    },
    reset: () => {
      filter = { ...DEFAULT_FILTER };
      resetPage();
      emit();
    },
    addApp: (input, today = new Date()) => {
      const item: AppItem = {
        id: `A-${seq}`,
        name: input.name.trim(),
        owner: input.owner.trim(),
        category: input.category,
        status: input.status,
        updatedAt: formatDate(today),
      };
      seq += 1;
      list = [item, ...list];
      resetPage();
      emit();
      return item;
    },
    updateApp: (id, input, today = new Date()) => {
      const index = list.findIndex((item) => item.id === id);
      if (index === -1) {
        return null;
      }
      // 编号、位置都不动；只替换用户能改的四个字段，日期按今天刷新
      const item: AppItem = {
        id: list[index].id,
        name: input.name,
        owner: input.owner,
        category: input.category,
        status: input.status,
        updatedAt: formatDate(today),
      };
      list = [...list.slice(0, index), item, ...list.slice(index + 1)];
      emit();
      return item;
    },
    removeApp: (id) => {
      const index = list.findIndex((item) => item.id === id);
      if (index === -1) {
        return false;
      }
      list = [...list.slice(0, index), ...list.slice(index + 1)];
      // 不重置页码：删除后 build() 会把超出总页数的页码自动回夹
      emit();
      return true;
    },
    refresh: async () => {
      if (!source) return true;
      ticket += 1;
      const current = ticket;
      status = 'loading';
      error = '';
      emit();
      try {
        const next = await source();
        if (current !== ticket) return false;
        list = [...next];
        // 远端数据可能自带更大编号，计数器跟着抬上去，避免新增时撞号
        seq = Math.max(seq, highestSeq(next) + 1);
        status = 'ready';
        emit();
        return true;
      } catch (cause) {
        if (current !== ticket) return false;
        status = 'error';
        // 失败保留旧数据：界面上还能看到上次的结果 + 一条错误提示
        error = cause instanceof Error ? cause.message : String(cause);
        emit();
        return false;
      }
    },
  };
}
