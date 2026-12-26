// 工单中心领域：由 npm run gen:feature 生成，重新生成会覆盖同名文件
// 数据、筛选、分页、统计、校验都在这里；两端页面只负责声明，不重复业务规则
import {
  HttpError,
  formatDate,
  dayDelta,
  paginate,
  parseCsv,
  readFieldErrors,
  toCsv,
  computeTotals,
  type TotalField,
  type PageResult,
  type Translate,
  type Unsubscribe,
} from '@tdesignui/shared';
import {
  DEFAULT_CUSTOMER_FILTER,
  type CustomerFilter,
  type CustomerItem,
  type CustomerQuery,
} from './customers.gen';

export const TICKET_ALL = '全部' as const;

/** 优先级的合法取值：类型、选项、筛选、校验都从这一份派生 */
export const TICKET_PRIORITY_OPTIONS = [
  { value: 'p0', label: 'P0 紧急', theme: 'danger' },
  { value: 'p1', label: 'P1 高', theme: 'warning' },
  { value: 'p2', label: 'P2 普通', theme: 'default' },
] as const;

export type TicketPriority = (typeof TICKET_PRIORITY_OPTIONS)[number]['value'];

/** 状态的合法取值：类型、选项、筛选、校验都从这一份派生 */
export const TICKET_STATUS_OPTIONS = [
  { value: 'open', label: '待处理', theme: 'warning' },
  { value: 'doing', label: '处理中', theme: 'primary' },
  { value: 'done', label: '已完成', theme: 'success' },
] as const;

export type TicketStatus = (typeof TICKET_STATUS_OPTIONS)[number]['value'];

export interface TicketItem {
  id: string;
  title: string;
  owner: string;
  priority: TicketPriority;
  status: TicketStatus;
  hours: number;
  dueAt: string;
  customerId: string;
  ccCustomerIds: string;
  note: string;
  attachments: string;
  updatedAt: string;
}

/** 新建 / 修改时需要用户填写的那部分 */
export type TicketInput = Pick<
  TicketItem,
  | 'title'
  | 'owner'
  | 'priority'
  | 'status'
  | 'hours'
  | 'dueAt'
  | 'customerId'
  | 'ccCustomerIds'
  | 'note'
  | 'attachments'
>;

/** 一条处理流水：谁、在什么时候、把哪个字段从什么改成了什么 */
export interface TicketActivity {
  id: string;
  /** 服务端记下的时间，形如 2026-12-22 15:04:33 */
  at: string;
  /** 操作人姓名；服务端认不出账号时可能为空串 */
  actor: string;
  /** 变了哪个字段（字段 key，展示时查字典换成中文） */
  field: string;
  /** 改之前的值；新建时为空串 */
  from: string;
  /** 改之后的值 */
  to: string;
}

/** 详情页最多显示几条：再多就该去翻审计日志了，这块只讲「最近」 */
export const TICKET_ACTIVITY_LIMIT = 6;

export const TICKET_CATALOG: readonly TicketItem[] = [
  {
    id: 'T-3001',
    title: '订单导出按钮点了没反应',
    owner: '张立',
    priority: 'p0',
    status: 'open',
    hours: 6,
    dueAt: '2026-12-03',
    customerId: 'C-1001',
    ccCustomerIds: 'C-1004',
    note: '线上复现，导出接口 502',
    attachments: '',
    updatedAt: '2026-11-28',
  },
  {
    id: 'T-3002',
    title: '优惠券列表分页跳错页',
    owner: '李雯',
    priority: 'p1',
    status: 'doing',
    hours: 3.5,
    dueAt: '2026-12-05',
    customerId: 'C-1002',
    ccCustomerIds: '',
    note: '',
    attachments: '',
    updatedAt: '2026-11-27',
  },
  {
    id: 'T-3003',
    title: '商品详情页图片加载慢',
    owner: '王卓',
    priority: 'p2',
    status: 'doing',
    hours: 8,
    dueAt: '2026-12-10',
    customerId: 'C-1003',
    ccCustomerIds: 'C-1006',
    note: '首屏图片没走 CDN',
    attachments: '',
    updatedAt: '2026-11-26',
  },
  {
    id: 'T-3004',
    title: '会员等级文案错误',
    owner: '赵敏',
    priority: 'p1',
    status: 'done',
    hours: 1,
    dueAt: '2026-11-30',
    customerId: 'C-1004',
    ccCustomerIds: 'C-1001',
    note: '已改为「黄金会员」',
    attachments: '',
    updatedAt: '2026-11-22',
  },
  {
    id: 'T-3005',
    title: '库存同步偶发失败',
    owner: '陈屿',
    priority: 'p0',
    status: 'open',
    hours: 12,
    dueAt: '2026-12-02',
    customerId: 'C-1005',
    ccCustomerIds: '',
    note: 'MQ 重试三次后丢弃',
    attachments: '',
    updatedAt: '2026-11-25',
  },
  {
    id: 'T-3006',
    title: '权限变更后菜单未刷新',
    owner: '孙可',
    priority: 'p2',
    status: 'done',
    hours: 2,
    dueAt: '2026-11-29',
    customerId: 'C-1006',
    ccCustomerIds: 'C-1003',
    note: '',
    attachments: '',
    updatedAt: '2026-11-18',
  },
];

export type TicketPriorityFilter = TicketPriority | typeof TICKET_ALL;
export const TICKET_PRIORITY_FILTER_OPTIONS: readonly TicketPriorityFilter[] = [
  TICKET_ALL,
  'p0',
  'p1',
  'p2',
];

export type TicketStatusFilter = TicketStatus | typeof TICKET_ALL;
export const TICKET_STATUS_FILTER_OPTIONS: readonly TicketStatusFilter[] = [
  TICKET_ALL,
  'open',
  'doing',
  'done',
];

export interface TicketFilter {
  keyword: string;
  priority: TicketPriorityFilter;
  status: TicketStatusFilter;
  /** 客户：只在链接里出现，空串不限 */
  customerId: string;
  /** 逾期：'' 不限，'1' 只看已过截止日还没做完的 */
  overdue: string;
}

export const DEFAULT_TICKET_FILTER: TicketFilter = {
  keyword: '',
  priority: TICKET_ALL,
  status: TICKET_ALL,
  customerId: '',
  overdue: '',
};

/** 抄送客户的候选查询：跟主客户的客户等级一致，并且只列合作状态「合作中」 */
export function ccCustomerIdsCascadeQuery(
  parent: Pick<CustomerItem, 'level'> | null,
): CustomerQuery {
  const filter: CustomerFilter = {
    ...DEFAULT_CUSTOMER_FILTER,
    status: ['active'],
  };
  if (parent) {
    filter.level = parent.level;
  }
  return { ...filter, page: 1, pageSize: 100 };
}

/** 可排序的列：编号与每个字段都能排，表头点一下循环 升序 → 降序 → 取消 */
export type TicketSortKey =
  | 'id'
  | 'title'
  | 'owner'
  | 'priority'
  | 'status'
  | 'hours'
  | 'dueAt'
  | 'customerId'
  | 'ccCustomerIds'
  | 'note';
export const TICKET_SORT_KEYS: readonly TicketSortKey[] = [
  'id',
  'title',
  'owner',
  'priority',
  'status',
  'hours',
  'dueAt',
  'customerId',
  'ccCustomerIds',
  'note',
];

/** 底部合计要算的字段：spec 里的 total 声明；空数组表示这个业务不出合计行 */
export const TICKET_TOTAL_FIELDS: readonly TotalField[] = [{ key: 'hours', kind: 'sum' }];

export type TicketSortOrder = 'asc' | 'desc';

/** 排序的一项：列 + 方向。空数组表示按数据源原序（新增的排最后） */
export interface TicketSort {
  key: TicketSortKey;
  order: TicketSortOrder;
}

/** 多列排序：数组顺序就是比较顺序，前一项相同才看下一项 */
export type TicketSortList = readonly TicketSort[];

/** 一项比较：数字按大小，其余按中文本地化；空串永远沉底，与升降序无关 */
function compareTicketBy(entry: TicketSort): (a: TicketItem, b: TicketItem) => number {
  const direction = entry.order === 'asc' ? 1 : -1;
  return (left: TicketItem, right: TicketItem): number => {
    const a = left[entry.key];
    const b = right[entry.key];
    if (typeof a === 'number' && typeof b === 'number') {
      return (a - b) * direction;
    }
    const textA = String(a ?? '');
    const textB = String(b ?? '');
    // 空值不分升降序，一律沉到最后：没填的字段不该占住第一屏
    if (textA === '' || textB === '') {
      return textA === textB ? 0 : textA === '' ? 1 : -1;
    }
    return textA.localeCompare(textB, 'zh-Hans-CN') * direction;
  };
}

/**
 * 排序：按 sort 数组从左到右逐项比较，全部相同才用编号兜底保证稳定。
 * 单列也走这里（传一个对象或只含一项的数组）；本地模式在分页前排，
 * 远端模式把 `sorts`（`列:方向` 逗号串）交给后端，语义与这里一致。
 */
export function sortTickets(
  items: readonly TicketItem[],
  sort: TicketSort | TicketSortList | null,
): TicketItem[] {
  const entries: readonly TicketSort[] = !sort ? [] : Array.isArray(sort) ? sort : [sort];
  if (entries.length === 0) return [...items];
  const comparators = entries.map((entry) => compareTicketBy(entry));
  return [...items].sort((left, right) => {
    for (const compare of comparators) {
      const delta = compare(left, right);
      if (delta !== 0) return delta;
    }
    return left.id.localeCompare(right.id);
  });
}

/** URL 里的列表状态：筛选 + 页码 + 排序，刷新/分享/前进后退都靠它还原 */
export interface TicketUrlState extends TicketFilter {
  page: number;
  /** 每页条数；老链接没有这个参数，缺省就是默认档 */
  pageSize?: number;
  sorts: TicketSort[];
}

/** 排序串：`列:方向` 逗号分隔，例 `hours:desc,title:asc`；非法列、重复列直接丢掉 */
export function parseTicketSorts(raw: string, legacyOrder = ''): TicketSort[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const sorts: TicketSort[] = [];
  for (const part of raw.split(',')) {
    const [key, order] = part.split(':');
    if (!(TICKET_SORT_KEYS as readonly string[]).includes(key) || seen.has(key)) continue;
    seen.add(key);
    sorts.push({
      key: key as TicketSortKey,
      order: (order || legacyOrder) === 'desc' ? 'desc' : 'asc',
    });
  }
  return sorts;
}

/** 写回排序串：与 parse 对称，单列也照样输出 `hours:asc` */
export function toTicketSortsParam(sorts: TicketSortList): string {
  return sorts.map((entry) => `${entry.key}:${entry.order}`).join(',');
}

function urlText(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw : '';
}

/** 从路由 query 还原：非法枚举、非正整数页码一律回默认，坏链接不进坏状态 */
export function readTicketUrlState(query: Record<string, unknown>): TicketUrlState {
  const page = Number(urlText(query.page));
  return {
    keyword: urlText(query.keyword).trim(),
    priority: (TICKET_PRIORITY_FILTER_OPTIONS as readonly string[]).includes(
      urlText(query.priority),
    )
      ? (urlText(query.priority) as TicketPriorityFilter)
      : TICKET_ALL,
    status: (TICKET_STATUS_FILTER_OPTIONS as readonly string[]).includes(urlText(query.status))
      ? (urlText(query.status) as TicketStatusFilter)
      : TICKET_ALL,
    customerId: urlText(query.customerId).trim(),
    overdue: urlText(query.overdue).trim() === '1' ? '1' : '',
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: normalizeTicketPageSize(Number(urlText(query.pageSize))),
    sorts: parseTicketSorts(urlText(query.sort), urlText(query.order)),
  };
}

/** 写回 URL：只带非默认值，链接短，默认视图不带脏参数 */
export function toTicketUrlQuery(state: TicketUrlState): Record<string, string> {
  const query: Record<string, string> = {};
  if (state.keyword) query.keyword = state.keyword;
  if (state.priority !== TICKET_ALL) query.priority = state.priority;
  if (state.status !== TICKET_ALL) query.status = state.status;
  if (state.customerId) query.customerId = state.customerId;
  if (state.overdue) query.overdue = state.overdue;
  if (state.sorts.length > 0) query.sort = toTicketSortsParam(state.sorts);
  if (state.page > 1) query.page = String(state.page);
  if (state.pageSize && state.pageSize !== TICKET_PAGE_SIZE) {
    query.pageSize = String(state.pageSize);
  }
  return query;
}

/** 规范化查询串（键排序）：两端都用它判断「URL 与 store 是否一致」 */
export function toTicketUrlSearch(state: TicketUrlState): string {
  const query = toTicketUrlQuery(state);
  return Object.keys(query)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key])}`)
    .join('&');
}

/**
 * 把列表那一屏的查询串还原成一份查询（详情页算相邻记录用）。
 * 筛选与排序都照抄，页码固定 1、条数给足：这里要的是「那一屏的整个顺序」，不是分页。
 * 查询串坏了不该让详情页打不开 —— 认不出的参数按默认值处理，等于没筛。
 */
export function ticketQueryFromSearch(search: string, pageSize = 200): TicketQuery {
  const query: Record<string, unknown> = {};
  // 传进来的可能是完整路径（列表给的 `route.fullPath`：/tickets?status=open），
  // 也可能只是查询串（?status=open 或 status=open）—— 只认问号后面那一段
  const mark = search.indexOf('?');
  const raw = mark >= 0 ? search.slice(mark + 1) : search.replace(/^\?/, '');
  for (const [key, value] of new URLSearchParams(raw)) {
    query[key] = value;
  }
  const state = readTicketUrlState(query);
  const sorts = toTicketSortsParam(state.sorts);
  const filter: Record<string, unknown> = { ...DEFAULT_TICKET_FILTER };
  for (const key of Object.keys(filter)) {
    const value = (state as unknown as Record<string, unknown>)[key];
    if (value !== undefined) filter[key] = value;
  }
  return {
    ...(filter as unknown as TicketFilter),
    ...(sorts ? { sorts } : {}),
    page: 1,
    pageSize,
  };
}

/** 一个账号最多存这么多视图，超了丢最老的 */
export const TICKET_VIEW_LIMIT = 20;
/** 视图偏好的键与版本：跟着登录账号走，结构变了靠版本号丢弃旧值 */
export const TICKET_VIEW_PREF_KEY = 'views:tickets';
export const TICKET_VIEW_PREF_VERSION = 1;

export interface TicketView {
  id: string;
  name: string;
  /** 查询串，不带问号；应用视图就是把它塞回路由 */
  search: string;
  /** 置顶：排在最前面、上移下移不跨这条线；旧数据里没有这个键就是未置顶 */
  pinned: boolean;
}

/** 读账号上的视图：不是数组、条目不成形、名字为空或太长的一律丢掉 */
export function parseTicketViews(raw: unknown): TicketView[] {
  if (!Array.isArray(raw)) return [];
  const views: TicketView[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (views.length >= TICKET_VIEW_LIMIT) break;
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    if (name === '' || name.length > 30) continue;
    const id = typeof record.id === 'string' && record.id.trim() !== '' ? record.id.trim() : name;
    if (seen.has(id)) continue;
    seen.add(id);
    const search = typeof record.search === 'string' ? record.search.replace(/^\?/, '') : '';
    views.push({ id, name, search, pinned: record.pinned === true });
  }
  return views;
}

/** 别人共享出来的一条：结构同一份视图，多了共享者，以及「是不是我发的」 */
export interface TicketSharedView extends TicketView {
  /** 发布者的账号 id；旧数据或真后端没给就是空串 */
  owner: string;
  /** 发布者的显示名，没给就空串（页面回落到一句「同事共享的视图」） */
  ownerName: string;
  /** 这条是我发布的：只有这种情况才给「取消共享」 */
  mine: boolean;
  /**
   * 这条在共享区里的版本号：发布 / 再发布一次各加一，取消共享就把这条带走。
   * 共享区是整份写的一张表，有了它才能判断「我要动的这条，还是我读到的那一版吗」
   */
  rev: number;
}

/**
 * 读共享区：结构校验交给视图那一套（坏条目照样丢），再按 id 回查 owner。
 * 为什么按 id 回查而不是按下标：校验会丢掉坏条目，两边的下标对不上。
 */
export function parseTicketSharedViews(raw: unknown, viewerId: string): TicketSharedView[] {
  const sources = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'object' || item === null) continue;
      const record = item as Record<string, unknown>;
      if (typeof record.id === 'string') sources.set(record.id, record);
    }
  }
  return parseTicketViews(raw).map((view) => {
    const source = sources.get(view.id) ?? {};
    const owner = typeof source.owner === 'string' ? source.owner : '';
    const ownerName = typeof source.ownerName === 'string' ? source.ownerName : '';
    // 旧数据里没有 rev（都是 0），版本校验对它们只会更宽松，不会把人挡在门外
    const rev = typeof source.rev === 'number' && Number.isFinite(source.rev) ? source.rev : 0;
    return { ...view, owner, ownerName, mine: owner !== '' && owner === viewerId, rev };
  });
}

/** 存一个视图：同一个 id 覆盖旧的，并把刚存的挪到最前面（置顶状态沿用旧的） */
export function upsertTicketView(views: readonly TicketView[], view: TicketView): TicketView[] {
  const existing = views.find((item) => item.id === view.id);
  const others = views.filter((item) => item.id !== view.id);
  const saved = { ...view, pinned: existing?.pinned ?? view.pinned };
  return [saved, ...others].slice(0, TICKET_VIEW_LIMIT);
}

/** 置顶 / 取消置顶：置顶的排前面，组内保持原顺序；本来就是这个状态、id 不存在时原样返回 */
export function pinTicketView(
  views: readonly TicketView[],
  id: string,
  pinned: boolean,
): TicketView[] {
  const found = views.find((item) => item.id === id);
  if (!found || found.pinned === pinned) return [...views];
  const next = views.map((item) => (item.id === id ? { ...item, pinned } : item));
  return [...next.filter((item) => item.pinned), ...next.filter((item) => !item.pinned)];
}

export function removeTicketView(views: readonly TicketView[], id: string): TicketView[] {
  return views.filter((item) => item.id !== id);
}

/** 改名：只换名字、不动顺序；空名、超长或撞上别人名字时原样返回 */
export function renameTicketView(
  views: readonly TicketView[],
  id: string,
  name: string,
): TicketView[] {
  const trimmed = name.trim();
  if (trimmed === '' || trimmed.length > 30) return [...views];
  if (!views.some((item) => item.id === id)) return [...views];
  if (views.some((item) => item.id !== id && item.name === trimmed)) return [...views];
  return views.map((item) => (item.id === id ? { ...item, name: trimmed } : item));
}

/** 挪一位：-1 上移、+1 下移；到边界、跨置顶线或找不到 id 就原样返回 */
export function moveTicketView(
  views: readonly TicketView[],
  id: string,
  offset: number,
): TicketView[] {
  const from = views.findIndex((item) => item.id === id);
  const to = from + Math.sign(offset);
  if (from < 0 || to < 0 || to >= views.length || offset === 0) return [...views];
  // 不跨「置顶 / 未置顶」这条线：跨过去等于顺序跟分组打架，看着像丢了置顶
  if (views[from].pinned !== views[to].pinned) return [...views];
  const next = [...views];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** 拿当前筛选拼一个视图名：「合作中、已暂停」这种，一眼能认出存的是什么。传 t 就出当前语言，不传按中文兜底 */
export function describeTicketFilter(filter: TicketFilter, t?: Translate): string {
  const parts: string[] = [];
  const keyword = filter.keyword.trim();
  if (keyword !== '')
    parts.push(t ? t('tickets.ui.viewNameKeyword', { keyword }) : `搜索“${keyword}”`);
  if (filter.priority !== TICKET_ALL)
    parts.push(
      t ? t('tickets.enum.priority.' + filter.priority) : ticketPriorityLabel(filter.priority),
    );
  if (filter.status !== TICKET_ALL)
    parts.push(t ? t('tickets.enum.status.' + filter.status) : ticketStatusLabel(filter.status));
  return parts.length > 0 ? parts.join(' · ') : t ? t('tickets.ui.viewNameAll') : '全部工单';
}

const PRIORITY_META = new Map(
  TICKET_PRIORITY_OPTIONS.map((option) => [option.value, option] as const),
);

export function ticketPriorityLabel(value: TicketPriority): string {
  return PRIORITY_META.get(value)?.label ?? value;
}

const STATUS_META = new Map(TICKET_STATUS_OPTIONS.map((option) => [option.value, option] as const));

export function ticketStatusLabel(value: TicketStatus): string {
  return STATUS_META.get(value)?.label ?? value;
}

/** 供 TDesign Tag 的 theme 用：取值集合与 ui-kit 的 TagTheme 一致 */
export function ticketStatusTheme(
  value: TicketStatus,
): 'default' | 'primary' | 'success' | 'warning' | 'danger' {
  return STATUS_META.get(value)?.theme ?? 'default';
}

/**
 * dueAt 是否已逾期：早于今天（按日历天，不看时分秒），且 status 不在 done。
 * 没填日期、或日期不成形一律不算逾期 —— 宁可漏报，也别把一片空值标成红的。
 * `today` 可注入，单测与截图才不会隔一天变一个结果。
 */
export function isTicketOverdue(item: TicketItem, today: Date = new Date()): boolean {
  if ((['done'] as readonly string[]).includes(item.status)) return false;
  return dayDelta(item.dueAt, today).kind === 'overdue';
}

export function matchTicket(item: TicketItem, filter: TicketFilter): boolean {
  const keyword = filter.keyword.trim().toLowerCase();
  const hitKeyword =
    keyword === '' ||
    item.id.toLowerCase().includes(keyword) ||
    item.title.toLowerCase().includes(keyword) ||
    item.owner.toLowerCase().includes(keyword) ||
    item.note.toLowerCase().includes(keyword);
  const hitPriority = filter.priority === TICKET_ALL || item.priority === filter.priority;
  const hitStatus = filter.status === TICKET_ALL || item.status === filter.status;
  const hitCustomerId = filter.customerId === '' || item.customerId === filter.customerId;
  const hitOverdue = filter.overdue === '' || isTicketOverdue(item);
  return hitKeyword && hitPriority && hitStatus && hitCustomerId && hitOverdue;
}

export function filterTickets(items: readonly TicketItem[], filter: TicketFilter): TicketItem[] {
  return items.filter((item) => matchTicket(item, filter));
}

export function summarizeTickets(items: readonly TicketItem[]): Record<TicketStatus, number> {
  const summary = { open: 0, doing: 0, done: 0 } as Record<TicketStatus, number>;
  items.forEach((item) => {
    summary[item.status] += 1;
  });
  return summary;
}

function highestTicketSeq(items: readonly TicketItem[]): number {
  return items.reduce((acc, item) => {
    const num = Number.parseInt(item.id.replace(/^T-/, ''), 10);
    return Number.isNaN(num) ? acc : Math.max(acc, num);
  }, 3000);
}

export function nextTicketId(items: readonly TicketItem[]): string {
  return `T-${highestTicketSeq(items) + 1}`;
}

export type TicketListStatus = 'loading' | 'ready' | 'error';
/** 查询参数：筛选项 + 分页 + 排序串（`列:方向` 逗号分隔），服务端分页时原样带给后端 */
export type TicketQuery = TicketFilter & { page: number; pageSize: number; sorts?: string };
/** 一页结果：total 是筛选后的总条数；summary 可选，给了就把顶部统计当真 */
export type TicketPage = {
  rows: readonly TicketItem[];
  total: number;
  summary?: Record<TicketStatus, number>;
  /** 列合计：按合计字段算的值，键是字段名；没给就是后端还没支持，前端显示不出来 */
  totals?: Record<string, number | null>;
};
/** 数据源：整页由它给。数据量小的时候自己 slice 一下传进来，语义与后端一致 */
export type TicketSource = (query: TicketQuery) => Promise<TicketPage>;
/** 服务端导出：同样的筛选与排序，但不分页，一次给全量 */
/** 导出查询：和列表同一套筛选与排序，但不带分页 */
export type TicketExportQuery = Omit<TicketQuery, 'page' | 'pageSize'>;
export type TicketExportSource = (query: TicketExportQuery) => Promise<TicketItem[]>;
/** 一列：key 是字段名，label 是屏幕上的中文表头 */
export type TicketCsvColumn = { key: string; label: string };
/** 后台导出的进度：总行数与已经处理到第几条，页面拿它显示「正在导出 320 / 1400」 */
export type TicketExportProgress = { processed: number; total: number };
/** 页面在导出这段时间里能听能停：进度回报、以及「取消」只在这一个任务的生命周期里有效 */
export interface TicketExportJobHooks {
  onProgress?: (progress: TicketExportProgress) => void;
  shouldCancel?: () => boolean;
}
/** 服务端出 CSV：列与顺序由页面给，跟屏幕一致；返回文件正文，出不了文件就回 null（取消也是 null） */
export type TicketCsvSource = (
  query: TicketExportQuery,
  columns: readonly TicketCsvColumn[],
  ids: readonly string[],
  hooks?: TicketExportJobHooks,
) => Promise<string | null>;
/** 批量改字段：只开放枚举（状态/优先级这类），避免一次批量把人名、工时也改掉 */
export type TicketBatchPatch = Partial<Pick<TicketInput, 'priority' | 'status'>>;
/** 单条改字段：比批量宽——每一个可写字段都能改。「撤回某条处理记录」改的可能是标题、工时、日期，不是只有枚举 */
export type TicketPatch = Partial<TicketInput>;
/** 写一条的选项：force = 人已经看过 409，明确要用自己这版覆盖对方的改动 */
export interface TicketWriteOptions {
  force?: boolean;
}
/** 写操作：真实项目里是 POST / PUT / DELETE，测试里是断言函数；不传就是纯本地演示 */
export type TicketWriter = {
  /** 返回后端落库后的那条（编号以服务端为准）；后端不回 body 就返回 null，用本地编号兜底 */
  create: (input: TicketInput) => Promise<TicketItem | null>;
  update: (
    id: string,
    input: TicketInput,
    expectedUpdatedAt?: string,
    force?: boolean,
  ) => Promise<TicketItem | null>;
  remove: (id: string) => Promise<unknown>;
  /** 批量删除：后端有批量接口才给；不传就逐条调 remove，语义与单条一致 */
  removeMany?: (ids: string[]) => Promise<unknown>;
  /** 批量改字段：后端有 PATCH /<集合> 才给；不传就逐条 patchOne */
  patchMany?: (
    ids: string[],
    patch: TicketBatchPatch,
    expected?: Record<string, string>,
  ) => Promise<unknown>;
  patchOne?: (id: string, patch: TicketPatch, expectedUpdatedAt?: string) => Promise<unknown>;
  /** 批量导入：后端有 POST /<集合>/import 才给；不传就在本地逐条落地 */
  importMany?: (rows: TicketImportRow[]) => Promise<TicketImportReceipt>;
};

export interface TicketSnapshot {
  filter: TicketFilter;
  page: number;
  pageSize: number;
  /** 当前排序；null 是按数据源原序 */
  sort: TicketSort[];
  result: PageResult<TicketItem>;
  summary: Record<TicketStatus, number>;
  /** summary 是不是完整统计：远端只回当前页时为 false，页面据此显示「—」而不是 0 */
  summaryKnown: boolean;
  /** 列合计：跟着筛选走的全部命中行，不是当前页；键是字段名 */
  totals: Record<string, number | null>;
  /** totals 是否有真数：样例模式自己算，远端没回就是 false（页面据此不出合计行） */
  totalsKnown: boolean;
  totalItems: number;
  status: TicketListStatus;
  /** 仅 status === 'error' 时有值，直接可展示 */
  error: string;
  /** 错误旁边给去处：被谁引用着就列出那几条（「工单 T-1」→ 对面列表按编号筛），空数组就不显示 */
  errorLinks: { label: string; href: string }[];
  /** 单条编辑撞上 409 时记下是哪条、服务端怎么说；页面据此自动重读，成功写一次就清掉 */
  conflict: { id: string; message: string } | null;
  /** 冲突行：单条 409 是这一条，批量里被服务端拒掉的可能有几条；列表拿它给行加标记 */
  conflictIds: string[];
  /** 正在保存的行：乐观更新已经上屏、请求还没回来；列表让这些行看起来在忙 */
  savingIds: string[];
  /** 服务端 422 的字段级错误：弹层按字段标红，改动哪个字段就把哪个清掉 */
  fieldErrors: Record<string, string>;
}

/**
 * 删不掉的 409：服务端带着 `code: "record_referenced"` 和一句「谁还在用」，这句话要原样给人看；
 * 不是这种 409（版本撞车、别的冲突）就当没有，交给上层按「可以覆盖」处理。
 */
function readReferencedMessage(cause: unknown): string {
  if (!(cause instanceof HttpError) || cause.status !== 409) return '';
  const body = cause.body as { code?: unknown; message?: unknown } | null;
  if (!body || body.code !== 'record_referenced') return '';
  return typeof body.message === 'string' ? body.message : '';
}

/**
 * 版本撞车时后端把原因写在 body.message 里（「这条已被别人改过（服务端 …）」），
 * 这句比 HTTP 层那句「PUT … 失败：HTTP 409」值得给人看，没说就退回后者的短说法。
 */
function readConflictMessage(cause: unknown): string {
  if (!(cause instanceof HttpError)) return '';
  const body = cause.body as { message?: unknown } | null;
  return body && typeof body.message === 'string' ? body.message : '';
}

/**
 * 同一个 409 里的 `references`：谁在用、各自哪几条。这里把它翻成「可点的去处」——
 * 文案只告诉你「3 个工单在用」，点进去才知道是哪 3 个；链接按编号走对面列表的搜索参数。
 * 只认结构完整的段（有 resource 与 ids），最多列 8 条，再多就靠那句总述。
 */
function readReferencedLinks(cause: unknown): { label: string; href: string }[] {
  if (!(cause instanceof HttpError) || cause.status !== 409) return [];
  const body = cause.body as {
    code?: unknown;
    references?: { resource?: unknown; resourceTitle?: unknown; ids?: unknown }[];
  } | null;
  if (!body || body.code !== 'record_referenced') return [];
  if (!Array.isArray(body.references)) return [];
  const links: { label: string; href: string }[] = [];
  for (const part of body.references) {
    if (!part || typeof part.resource !== 'string' || !Array.isArray(part.ids)) continue;
    const title = typeof part.resourceTitle === 'string' ? part.resourceTitle : part.resource;
    for (const raw of part.ids) {
      if (typeof raw !== 'string' && typeof raw !== 'number') continue;
      const id = String(raw);
      links.push({
        label: `${title} ${id}`,
        // 直接进对面那条记录的详情：引用通常就写在这个页面的关联字段上，改完就能删
        href: `/${part.resource}/${encodeURIComponent(id)}`,
      });
      if (links.length >= 8) return links;
    }
  }
  return links;
}

export interface TicketListStore {
  get: () => TicketSnapshot;
  subscribe: (listener: (snapshot: TicketSnapshot) => void) => Unsubscribe;
  names: (excludeId?: string) => string[];
  setKeyword: (keyword: string) => void;
  setPriority: (value: TicketPriorityFilter) => void;
  setStatus: (value: TicketStatusFilter) => void;
  /** 逾期：'' 不限，'1' 只看已过截止日还没做完的 */
  setOverdue: (value: string) => void;
  setPage: (page: number) => void;
  /** 换每页条数：只认 5 / 10 / 20 / 50，换档回到第 1 页 */
  setPageSize: (pageSize: number) => void;
  /** 点表头：同一列 升序 → 降序 → 取消；换一列从升序开始。排序变化回到第 1 页 */
  /** additive=true 是 Shift 点表头：追加 / 改向 / 去掉这一列，其余列顺序不动 */
  setSort: (key: TicketSortKey, additive?: boolean) => void;
  reset: () => void;
  /** 从 URL 状态还原：筛选 + 页码 + 排序一次到位，只拉一次，不经过三次 setter */
  restore: (state: TicketUrlState) => void;
  addTicket: (input: TicketInput, today?: Date) => Promise<TicketItem | null>;
  /** 改一条已有记录：编号与位置不变，updatedAt 刷新为今天；失败或找不到返回 null */
  updateTicket: (
    id: string,
    input: TicketInput,
    options?: TicketWriteOptions,
  ) => Promise<TicketItem | null>;
  /** 删一条：远端写失败返回 false，本地数据保持原样 */
  removeTicket: (id: string) => Promise<boolean>;
  /**
   * 批量删除：有批量接口就一次请求，没有或后端 404 时逐条退回；
   * 全部成功才返回 true，任何一条失败都整理成 false（错误文案在 snapshot.error）。
   */
  removeTickets: (ids: string[]) => Promise<boolean>;
  /**
   * 批量改枚举字段：有批量接口就一次 PATCH，后端 404 时逐条退回；
   * 本地模式直接改内存并刷新「更新」日期；任何一条失败返回 false，本地不动。
   */
  patchTickets: (ids: string[], patch: TicketBatchPatch) => Promise<boolean>;
  /** 有数据源时可用：重新拉取；成功返回 true。并发调用时后发起的胜出 */
  refresh: () => Promise<boolean>;
  /**
   * 导出用：当前筛选下的全部记录。
   * 有 exportSource 就一次请求拿全量（不受前端上限约束）；
   * 否则本地直接筛，或按 100 条分页拉全（兜底上限 2000 条）。
   */
  exportRows: () => Promise<TicketItem[]>;
  /**
   * 服务端出 CSV：把「列与顺序」一起发给后端，拿回文件正文。
   * 没配后端、后端不给文本、请求失败、或者人按了取消都返回 null —— 页面退回自己拼。
   */
  exportCsv: (
    columns: readonly TicketCsvColumn[],
    ids?: readonly string[],
    hooks?: TicketExportJobHooks,
  ) => Promise<string | null>;
  /**
   * 批量导入：一批草稿一次交过去，回执说清收了几条、哪几行被拒。
   * 有 importMany 就一次请求（服务端逐行收，部分成功也算成功）；
   * 没有就本地逐条落地、编号自己排，纯演示也能把整个流程走完。
   */
  importTickets: (rows: TicketImportRow[]) => Promise<TicketImportReceipt>;
}

/** 每页条数的可选档位：URL 校验与下拉框共用一份 */
export const TICKET_PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;

/** 每页条数默认值：页面、store、单测都用这一份 */
export const TICKET_PAGE_SIZE = 5;

/** 只认档位里的值：链接里手改成 7 当没写，回落到默认 */
export function normalizeTicketPageSize(value: number): number {
  return (TICKET_PAGE_SIZE_OPTIONS as readonly number[]).includes(value) ? value : TICKET_PAGE_SIZE;
}

/** 导出上限：超过就只给前这么多条，界面据此提示收窄筛选 */
export const TICKET_EXPORT_LIMIT = 2000;

/** 写权限名：页面据此决定新建 / 编辑 / 删除按钮是否出现 */
export const TICKET_PERMISSION_WRITE = 'tickets:write';

/** 读权限名：别的业务把这张表当关联字段时，先看有没有权限再拉候选项 */
export const TICKET_PERMISSION_READ = 'tickets:read';

/** 字段级写权限：表里的字段只有拥有对应权限的账号能改，没列出的字段谁都能改 */
export const TICKET_FIELD_WRITE_PERMISSIONS: Readonly<Record<string, string>> = {
  note: 'tickets:note',
};

/** 字段级读权限：表里的字段只有拥有对应权限的账号能看到（列表、详情、导出都不给） */
export const TICKET_FIELD_READ_PERMISSIONS: Readonly<Record<string, string>> = {};

/**
 * 列表状态机：筛选条件、页码、派生结果都在这里算。
 * 两端只订阅快照，不重复实现筛选/分页/统计逻辑。
 * 传了 source 就是「远端模式」：筛选/翻页直接查服务端，本地不再过滤；
 * 不传就是「本地模式」：全量数据在内存里筛，适合演示与小数据量。
 * 传了 writer 就是「先写远端、成功再改本地」：界面不会出现写一半的状态。
 */
export function createTicketListStore(
  initialItems: readonly TicketItem[] = TICKET_CATALOG,
  pageSize = TICKET_PAGE_SIZE,
  source?: TicketSource,
  writer?: TicketWriter,
  /** 服务端导出：给了就一次请求拿全量，没给就退回分页拉全（受前端上限保护） */
  exportSource?: TicketExportSource,
  /** 服务端出 CSV：给了就把列与顺序交给后端，拿不回文本时页面自己拼 */
  csvSource?: TicketCsvSource,
): TicketListStore {
  let list: TicketItem[] = [...initialItems];
  // 远端模式下的「当前页」：rows 只放这一页，total 是筛选后的总数
  let remoteRows: TicketItem[] = [];
  let remoteTotal = 0;
  let remoteSummary: Record<TicketStatus, number> | null = null;
  // 服务端带来的列合计：与 remoteTotal 同一时刻的口径，不要在前端拿当前页重算
  let remoteTotals: Record<string, number | null> | null = null;
  let filter: TicketFilter = { ...DEFAULT_TICKET_FILTER };
  let page = 1;
  let size = normalizeTicketPageSize(pageSize);
  let sort: TicketSort[] = [];
  // 排序串只在非空时才带给后端：`sort=` 空值会让某些后端报错
  const sortQuery = () => (sort.length > 0 ? { sorts: toTicketSortsParam(sort) } : {});
  let status: TicketListStatus = source ? 'loading' : 'ready';
  let error = '';
  // 错误旁边的去处：被引用的那几条记录的链接，只在「删不掉」时才有内容
  let errorLinks: { label: string; href: string }[] = [];
  // 最近一次单条编辑的 409：页面拿它决定「刷新到最新」还是只报一句错
  let conflict: { id: string; message: string } | null = null;
  // 冲突行：单条 409 是这一条，批量可能几条一起；列表据此给行加标记
  let conflictIds: string[] = [];
  // 正在保存的行：请求挂起时才有内容，成功或失败都清空
  let savingIds: string[] = [];
  // 服务端 422 的字段级错误：只对最近一次写失败有效，改字段或写成功就清
  let fieldErrors: Record<string, string> = {};
  // 见过的版本号：跨页选中时没打开过的页也知道「我手上是哪一版」，批量不至于盲写
  const seenVersions = new Map<string, string>();
  // 并发 refresh 时只认最后一次：旧响应回来直接丢弃
  let ticket = 0;
  // 编号计数器只增不减：删掉最大编号后再新建，也不会复活旧编号
  let seq = highestTicketSeq(initialItems) + 1;
  const listeners = new Set<(snapshot: TicketSnapshot) => void>();

  const build = (): TicketSnapshot => {
    if (source) {
      // 远端模式：rows / total 由服务端给，本地再筛一遍就只剩当前页了
      const total = remoteTotal;
      const totalPages = Math.max(1, Math.ceil(total / size));
      // 加载中不夹页：restore 指定的页码要原样发给服务端，等回包再按真实 total 校正
      if (status !== 'loading') {
        page = Math.min(Math.max(page, 1), totalPages);
      }
      return {
        filter: { ...filter },
        page,
        pageSize: size,
        sort: sort.map((entry) => ({ ...entry })),
        result: { rows: [...remoteRows], page, pageSize: size, total, totalPages },
        summary: remoteSummary ?? summarizeTickets([]),
        summaryKnown: remoteSummary !== null,
        totals: remoteTotals ?? {},
        totalsKnown: remoteTotals !== null,
        totalItems: total,
        status,
        error,
        conflict,
        conflictIds: [...conflictIds],
        savingIds: [...savingIds],
        fieldErrors: { ...fieldErrors },
        errorLinks: errorLinks.map((link) => ({ ...link })),
      };
    }
    const filtered = filterTickets(list, filter);
    const result = paginate(sortTickets(filtered, sort), page, size);
    page = result.page;
    return {
      filter: { ...filter },
      page: result.page,
      pageSize: size,
      sort: sort.map((entry) => ({ ...entry })),
      result,
      summary: summarizeTickets(filtered),
      summaryKnown: true,
      totals: computeTotals(filtered, TICKET_TOTAL_FIELDS),
      totalsKnown: true,
      totalItems: list.length,
      status,
      error,
      conflict,
      conflictIds: [...conflictIds],
      savingIds: [...savingIds],
      fieldErrors: { ...fieldErrors },
      errorLinks: errorLinks.map((link) => ({ ...link })),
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

  // 拉一页：成功替换当前页，失败保留旧数据，只更新错误文案
  const load = async (): Promise<boolean> => {
    if (!source) return true;
    ticket += 1;
    const current = ticket;
    status = 'loading';
    error = '';
    errorLinks = [];
    emit();
    try {
      const next = await source({
        ...filter,
        page,
        pageSize: size,
        ...sortQuery(),
      });
      if (current !== ticket) return false;
      remoteRows = [...next.rows];
      remoteTotal = next.total;
      remoteSummary = next.summary ?? null;
      remoteTotals = next.totals ?? null;
      // 顺手记住这一版：批量改的时候拿它当「我手上是哪一版」，跨页选中也不至于盲写
      for (const row of next.rows) seenVersions.set(row.id, row.updatedAt);
      // 服务端可能给了更大的编号，计数器跟着抬上去，避免新增时撞号
      seq = Math.max(seq, highestTicketSeq(next.rows) + 1);
      status = 'ready';
      emit();
      return true;
    } catch (cause) {
      if (current !== ticket) return false;
      status = 'error';
      error = cause instanceof Error ? cause.message : String(cause);
      errorLinks = [];
      emit();
      return false;
    }
  };

  // 筛选项变了先刷新列表；关键字是逐字输入的，压一下再发请求
  let keywordTimer: ReturnType<typeof setTimeout> | null = null;
  const reloadSoon = () => {
    if (!source) return;
    if (keywordTimer) clearTimeout(keywordTimer);
    keywordTimer = setTimeout(() => {
      keywordTimer = null;
      void load();
    }, 250);
  };
  const reloadNow = () => {
    if (!source) return;
    if (keywordTimer) {
      clearTimeout(keywordTimer);
      keywordTimer = null;
    }
    void load();
  };

  // 远端写成功：清掉上一次的失败提示与冲突标记，界面回到可用状态
  const okWrite = () => {
    error = '';
    errorLinks = [];
    conflict = null;
    conflictIds = [];
    savingIds = [];
    fieldErrors = {};
    if (status === 'error') status = 'ready';
  };
  // 远端写失败：本地数据一行不动，把原因交给页面（列表 Alert + 弹层内提示）
  const failWrite = (cause: unknown): null => {
    // 422：服务端逐字段说哪里不合格，弹层直接标在对应输入框上（改哪个字段就清哪个）
    fieldErrors =
      cause instanceof HttpError && cause.status === 422 ? readFieldErrors(cause.body) : {};
    // 409 有两种：版本撞车（可以覆盖），和「这条还被别的记录引用」（覆盖不了，得先改引用方）
    const referenced = readReferencedMessage(cause);
    errorLinks = referenced ? readReferencedLinks(cause) : [];
    if (referenced) {
      // 服务端已经说清是谁在用，原样交给用户；这时候弹「仍然保存我的」只会帮倒忙
      error = referenced;
    } else if (cause instanceof HttpError && cause.status === 409) {
      error = '这条已被别人改过；可以点「仍然保存我的」覆盖，或刷新后再改';
    } else if (Object.keys(fieldErrors).length > 0) {
      // 逐字段都写清楚了，就别在顶部再喊一遍方法和地址
      error = '';
    } else {
      error = cause instanceof Error ? cause.message : String(cause);
    }
    status = 'error';
    savingIds = [];
    emit();
    return null;
  };

  // 单条删除：批量删除在没有批量接口时也走它，语义与返回值与以前一致
  const removeOne = async (id: string): Promise<boolean> => {
    const rows = source ? remoteRows : list;
    const index = rows.findIndex((item) => item.id === id);
    if (index === -1) {
      return false;
    }
    if (writer) {
      try {
        await writer.remove(id);
      } catch (cause) {
        failWrite(cause);
        return false;
      }
    }
    okWrite();
    if (source) {
      // 远端模式：删完重新取这一页（总数、页码回夹都交给服务端结果）
      await load();
      return true;
    }
    list = [...list.slice(0, index), ...list.slice(index + 1)];
    // 不重置页码：删除后 build() 会把超出总页数的页码自动回夹
    emit();
    return true;
  };

  // 没有批量接口时的退路：逐条删，任何一条失败就把整体标成失败
  const runEach = async (ids: string[]): Promise<boolean> => {
    let ok = true;
    for (const id of ids) ok = (await removeOne(id)) && ok;
    return ok;
  };

  // 批量改字段的本地落法：枚举值替换 + 刷新「更新」日期，编号与位置不动
  const applyPatchLocal = (ids: string[], patch: TicketBatchPatch, today = new Date()) => {
    const wanted = new Set(ids);
    const stamp = formatDate(today);
    list = list.map((item) =>
      wanted.has(item.id) ? { ...item, ...patch, updatedAt: stamp } : item,
    );
  };

  // 批量回包里的冲突清单：字段不认识就当没有，别让一次成功的批量变成报错
  const readConflicts = (receipt: unknown): string[] => {
    if (!receipt || typeof receipt !== 'object') return [];
    const { conflicts } = receipt as { conflicts?: unknown };
    if (!Array.isArray(conflicts)) return [];
    return conflicts
      .map((item) => (item && typeof item === 'object' ? (item as { id?: unknown }).id : null))
      .filter((id): id is string => typeof id === 'string');
  };

  // 没有批量接口时的退路：一条一条 PATCH；纯本地演示（writer 各方法都空转）也走这里落地
  const runPatchEach = async (ids: string[], patch: TicketBatchPatch): Promise<boolean> => {
    if (writer?.patchOne) {
      for (const id of ids) {
        try {
          // 有版本号就带上：这条被别人改过时后端会拦下来，而不是闷头覆盖
          await writer.patchOne(id, patch, seenVersions.get(id));
        } catch (cause) {
          failWrite(cause);
          return false;
        }
      }
      okWrite();
    }
    if (source) {
      await load();
      return true;
    }
    applyPatchLocal(ids, patch);
    emit();
    return true;
  };

  return {
    get: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    names: (excludeId) =>
      (source ? remoteRows : list)
        .filter((item) => item.id !== excludeId)
        .map((item) => item.title),
    setKeyword: (keyword) => {
      filter = { ...filter, keyword };
      resetPage();
      emit();
      reloadSoon();
    },
    setPriority: (value) => {
      filter = { ...filter, priority: value };
      resetPage();
      emit();
      reloadNow();
    },
    setStatus: (value) => {
      filter = { ...filter, status: value };
      resetPage();
      emit();
      reloadNow();
    },
    setOverdue: (value) => {
      // 只认 '1'：'2' 之类的脏值当没选，免得链接里手改一个数就把列表筛空
      filter = { ...filter, overdue: value === '1' ? '1' : '' };
      resetPage();
      emit();
      reloadNow();
    },
    setPage: (next) => {
      page = next;
      emit();
      reloadNow();
    },
    setPageSize: (next) => {
      if (!(TICKET_PAGE_SIZE_OPTIONS as readonly number[]).includes(next)) return;
      if (next === size) return;
      size = normalizeTicketPageSize(next);
      resetPage();
      emit();
      reloadNow();
    },
    setSort: (key, additive = false) => {
      const index = sort.findIndex((entry) => entry.key === key);
      if (additive) {
        // Shift 点表头：加一列；已有列升 → 降 → 去掉，其余列顺序不动
        if (index === -1) sort = [...sort, { key, order: 'asc' }];
        else if (sort[index].order === 'asc')
          sort = sort.map((entry, i) => (i === index ? { key, order: 'desc' as const } : entry));
        else sort = sort.filter((_, i) => i !== index);
      } else {
        // 普通点击：只留这一列，升 → 降 → 取消
        const only = sort.length === 1 && sort[0].key === key ? sort[0] : null;
        sort = !only
          ? [{ key, order: 'asc' }]
          : only.order === 'asc'
            ? [{ key, order: 'desc' }]
            : [];
      }
      resetPage();
      emit();
      reloadNow();
    },
    reset: () => {
      // 隐藏筛选是「你正在看哪家的工单」这层上下文，重置筛选不该把它一起抹掉
      filter = { ...DEFAULT_TICKET_FILTER, customerId: filter.customerId };
      sort = [];
      resetPage();
      emit();
      reloadNow();
    },
    restore: (state) => {
      filter = {
        keyword: state.keyword,
        priority: state.priority,
        status: state.status,
        customerId: state.customerId,
        overdue: state.overdue,
      };
      page = Math.max(1, state.page);
      if (state.pageSize) size = normalizeTicketPageSize(state.pageSize);
      sort = state.sorts.map((entry) => ({ ...entry }));
      // 远端模式直接走 load：它先把 status 置 loading，build 才不会拿旧 total 把页码夹回去
      if (source) {
        void load();
      } else {
        emit();
      }
    },
    addTicket: async (input, today = new Date()) => {
      let remote: TicketItem | null = null;
      if (writer) {
        try {
          remote = await writer.create(input);
        } catch (cause) {
          return failWrite(cause);
        }
      }
      okWrite();
      const local: TicketItem = {
        id: `T-${seq}`,
        title: input.title.trim(),
        owner: input.owner.trim(),
        priority: input.priority,
        status: input.status,
        hours: input.hours,
        dueAt: input.dueAt,
        customerId: input.customerId,
        ccCustomerIds: input.ccCustomerIds,
        note: input.note.trim(),
        attachments: input.attachments,
        updatedAt: formatDate(today),
      };
      // 后端给了就以后端那条为准（编号、日期以服务端为准），没给就用本地编号
      const item: TicketItem = remote ? { ...local, ...remote } : local;
      seq = Math.max(seq + 1, highestTicketSeq([item]) + 1);
      resetPage();
      if (source) {
        // 远端模式：列表以服务端为准，回第一页重新取
        await load();
        return item;
      }
      list = [item, ...list];
      emit();
      return item;
    },
    updateTicket: async (id, input, options: TicketWriteOptions = {}) => {
      // force：人已经看过 409，明确要用自己这版覆盖对方先提交的改动
      const force = options?.force === true;
      const rows = source ? remoteRows : list;
      const index = rows.findIndex((item) => item.id === id);
      if (index === -1) {
        return null;
      }
      // 乐观更新：先把这一行改给用户看，请求回来再以服务端那条为准；失败整行回滚
      const base = rows[index];
      const optimistic: TicketItem = {
        ...base,
        title: input.title.trim(),
        owner: input.owner.trim(),
        priority: input.priority,
        status: input.status,
        hours: input.hours,
        dueAt: input.dueAt,
        customerId: input.customerId,
        ccCustomerIds: input.ccCustomerIds,
        note: input.note.trim(),
        attachments: input.attachments,
        updatedAt: formatDate(new Date()),
      };
      if (source) {
        remoteRows = [...remoteRows.slice(0, index), optimistic, ...remoteRows.slice(index + 1)];
        // 请求还在路上：这一行标成「保存中」，慢网下别让人以为已经存好了
        savingIds = [id];
        emit();
      }
      let remote: TicketItem | null = null;
      if (writer) {
        try {
          // 带上打开这一行时的版本号：服务端发现被改过回 409，而不是悄悄覆盖别人的改动
          // force 就不要版本号：人已经看过冲突，明确要用自己这版覆盖对方
          remote = await writer.update(id, input, force ? undefined : base.updatedAt, force);
        } catch (cause) {
          // 409 单独记一笔：页面拿到它就知道该刷新这一条，而不是只弹一句错
          if (cause instanceof HttpError && cause.status === 409) {
            conflict = { id, message: readConflictMessage(cause) || cause.message };
            conflictIds = [id];
          }
          // 回滚到请求前那行，再把原因交给页面（列表 Alert + 弹层内提示）
          if (source) {
            const undone = remoteRows.findIndex((item) => item.id === id);
            if (undone !== -1) {
              remoteRows = [...remoteRows.slice(0, undone), base, ...remoteRows.slice(undone + 1)];
            }
            // 撞过版本再看一眼：这条现在该显示服务端那份，而不是停在请求前
            if (conflict && conflict.id === id) {
              await load();
            }
          }
          return failWrite(cause);
        }
      }
      okWrite();
      // 编号、位置都不动；后端给了就以后端那条为准，没给就用乐观那份
      const item: TicketItem = remote ? { ...optimistic, ...remote } : optimistic;
      if (source) {
        await load();
        return item;
      }
      list = [...list.slice(0, index), item, ...list.slice(index + 1)];
      emit();
      return item;
    },
    removeTicket: removeOne,
    removeTickets: async (ids) => {
      if (ids.length === 0) return true;
      // 有批量接口就一次请求；后端没实现（404）或没配 writer 就逐条退回去
      if (writer?.removeMany) {
        try {
          await writer.removeMany(ids);
        } catch (cause) {
          const missing = cause instanceof HttpError && cause.status === 404;
          if (!missing) {
            failWrite(cause);
            return false;
          }
          return runEach(ids);
        }
        okWrite();
        if (source) {
          await load();
          return true;
        }
        const drop = new Set(ids);
        list = list.filter((item) => !drop.has(item.id));
        emit();
        return true;
      }
      return runEach(ids);
    },
    patchTickets: async (ids, patch) => {
      if (ids.length === 0) return true;
      // 一批在飞：先标成「保存中」，回包（成功或被拒）再一起清
      savingIds = [...ids];
      emit();
      // 有批量接口就一次 PATCH；后端没实现（404）或没给 writer 就逐条退回去
      if (writer?.patchMany) {
        // 逐条带上我手上的版本号：别人先改过的那几条服务端可以拒，不用整批一刀切
        const expected: Record<string, string> = {};
        for (const id of ids) {
          const seen = seenVersions.get(id);
          if (seen) expected[id] = seen;
        }
        let receipt: unknown;
        try {
          receipt = await writer.patchMany(ids, patch, expected);
        } catch (cause) {
          const missing = cause instanceof HttpError && cause.status === 404;
          if (!missing) {
            failWrite(cause);
            return false;
          }
          return runPatchEach(ids, patch);
        }
        // 回包里挑出被拒的编号：写成功的照旧，被拒的标出来并说清改了几条
        const rejected = readConflicts(receipt);
        if (rejected.length > 0) {
          okWrite();
          if (source) {
            await load();
          } else {
            applyPatchLocal(ids, patch);
            emit();
          }
          conflictIds = rejected;
          error = `改了 ${ids.length - rejected.length} 条；${rejected.length} 条被别人改过，先没动它们，列表已刷新成最新`;
          status = 'error';
          emit();
          return true;
        }
        okWrite();
        if (source) {
          await load();
          return true;
        }
        applyPatchLocal(ids, patch);
        emit();
        return true;
      }
      return runPatchEach(ids, patch);
    },
    refresh: async () => {
      if (!source) return true;
      return load();
    },
    exportRows: async () => {
      // 服务端导出：筛选、排序都由后端算，一次拿全量，不占前端内存
      if (exportSource) {
        return exportSource({
          ...filter,
          ...sortQuery(),
        });
      }
      // 本地模式：全量在内存里，按当前筛选与排序算一遍就好
      if (!source) return sortTickets(filterTickets(list, filter), sort);
      // 远端模式：按 100 条翻页拉全，拉够 total 或碰上限就停
      const picked: TicketItem[] = [];
      const step = 100;
      for (let next = 1; picked.length < TICKET_EXPORT_LIMIT; next += 1) {
        const result = await source({
          ...filter,
          page: next,
          pageSize: step,
          ...sortQuery(),
        });
        picked.push(...result.rows);
        if (result.rows.length === 0 || picked.length >= result.total) break;
      }
      return picked.slice(0, TICKET_EXPORT_LIMIT);
    },
    exportCsv: async (columns, ids = [], hooks) => {
      if (!csvSource) return null;
      try {
        return await csvSource({ ...filter, ...sortQuery() }, columns, ids, hooks);
      } catch {
        // 后端不给文件（404 / 旧版仍回 JSON / 网络抖动）都不算失败：页面会自己拼
        return null;
      }
    },
    importTickets: async (rows) => {
      if (writer?.importMany) {
        let receipt;
        try {
          receipt = await writer.importMany(rows);
        } catch (cause) {
          // 整批没发出去：把所有行都标成失败，界面才知道该重试而不是当成了
          failWrite(cause);
          const message = cause instanceof Error ? cause.message : String(cause);
          return {
            created: [],
            errors: rows.map((row) => ({ line: row.line, field: '', message })),
          };
        }
        okWrite();
        if (source) {
          await load();
        } else if (receipt.created.length > 0) {
          // 本地模式但写了远端：服务端收下的那几条照样进内存，别只刷新一个空的列表
          list = [...receipt.created, ...list];
          resetPage();
          emit();
        }
        return receipt;
      }
      // 纯本地演示：编号自己排、更新日期给今天，与一条条新建的结果一致
      const stamp = formatDate(new Date());
      const created = rows.map((row) => {
        const item = { id: `T-${seq++}`, ...row.input, updatedAt: stamp };
        return item as TicketItem;
      });
      if (created.length > 0) {
        list = [...created, ...list];
        resetPage();
        emit();
      }
      return { created, errors: [] };
    },
  };
}

export interface TicketDraft {
  title: string;
  owner: string;
  priority: TicketPriority;
  status: TicketStatus;
  hours: string;
  dueAt: string;
  customerId: string;
  ccCustomerIds: string;
  note: string;
  attachments: string;
}

export type TicketDraftErrors = Partial<Record<keyof TicketDraft, string>>;

export const TICKET_TITLE_MIN = 2;
export const TICKET_TITLE_MAX = 30;
export const TICKET_OWNER_MAX = 10;
export const TICKET_NOTE_MAX = 200;
export const TICKET_HOURS_MIN = 0.5;
export const TICKET_HOURS_MAX = 999;

export function createEmptyTicketDraft(): TicketDraft {
  return {
    title: '',
    owner: '',
    priority: 'p0',
    status: 'open',
    hours: '',
    dueAt: '',
    customerId: '',
    ccCustomerIds: '',
    note: '',
    attachments: '[]',
  };
}

/**
 * 校验规则：required / min / max、「名称不重复」以及 spec.rules 的跨字段条件都在这里，页面只负责什么时候显示。
 * existingNames 要排除正在编辑的那条，否则不改名也会被判重名。
 * related 是跨实体规则要看的关联记录字段：弹层保存前取回来，取不到这条规则就不判。
 */

/**
 * 跨实体规则要看的关联记录字段：key 是关联字段名，value 是「记录编号 → 那条记录上的那几列」。
 * 单选关联里只会有选中的那一份；多选关联里是选中的每一份（取不到的那条不在里面）。
 * 由弹层在保存前取回来（一条都取不回来这条规则本地不判，服务端仍会拦）。
 */
export type TicketRelatedFacts = Partial<
  Record<'customerId' | 'ccCustomerIds', Record<string, Record<string, string>>>
>;

/** 校验消息的中文兜底模版：{label} / {min} / {max} / {value} 由参数填 */
const VALIDATION_FALLBACK = {
  required: '{label}不能为空',
  lengthRange: '{label}需要 {min}-{max} 个字',
  tooLong: '{label}最多 {max} 个字',
  tooShort: '{label}至少 {min} 个字',
  notNumber: '{label}得填数字',
  numberRange: '{label}需要在 {min}-{max} 之间',
  numberTooBig: '{label}不能大于 {max}',
  numberTooSmall: '{label}不能小于 {min}',
  dateFormat: '{label}要写成 2026-12-01 这种格式',
  duplicate: '{label}「{value}」已存在',
} as const;

export type TicketValidationKey = keyof typeof VALIDATION_FALLBACK;
/** 只要「键 + 参数 → 句子」这一种翻译函数；shared 的 Translator 天然兼容，不引它免得循环依赖 */
export type TicketValidationTranslator = (
  key: string,
  params?: Record<string, string | number>,
) => string;

const VALIDATION_LABELS: Record<string, string> = {
  title: '工单标题',
  owner: '负责人',
  priority: '优先级',
  status: '状态',
  hours: '预计工时（小时）',
  dueAt: '截止日期',
  customerId: '客户',
  ccCustomerIds: '抄送客户',
  note: '处理备注',
  attachments: '附件',
};

function fillTemplate(template: string, params: Record<string, string | number>): string {
  // 只替换 {name} 这样的占位；参数里没有的原样留着，漏了参数一眼看得出来
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

/**
 * 一条校验消息：句子在字典里（<key>.validation.<键>），字段名也在字典里（<key>.field.<字段>），
 * 领域层只负责说「哪一句、带什么参数」。没给 translator 就用中文兜底模版。
 */
function validationMessage(
  t: TicketValidationTranslator | undefined,
  key: TicketValidationKey,
  labelKey: string,
  params: Record<string, string | number> = {},
): string {
  const data = {
    label: t ? t(`tickets.field.${labelKey}`) : VALIDATION_LABELS[labelKey],
    ...params,
  };
  return t ? t(`tickets.validation.${key}`, data) : fillTemplate(VALIDATION_FALLBACK[key], data);
}

/** 跨字段规则的那句话：spec 写什么就说什么，传了 t 按原句（<key>.rule.<原句>）查译文 */
function ruleMessage(t: TicketValidationTranslator | undefined, zh: string): string {
  return t ? t(`tickets.rule.${zh}`) : zh;
}

export function validateTicketDraft(
  draft: TicketDraft,
  existingNames: readonly string[] = [],
  related: TicketRelatedFacts = {},
  t?: TicketValidationTranslator,
): TicketDraftErrors {
  const errors: TicketDraftErrors = {};
  const title = draft.title.trim();
  if (title === '') {
    errors.title = validationMessage(t, 'required', 'title');
  } else if (title.length < TICKET_TITLE_MIN || title.length > TICKET_TITLE_MAX) {
    errors.title = validationMessage(t, 'lengthRange', 'title', { min: 2, max: 30 });
  } else if (existingNames.includes(title)) {
    errors.title = validationMessage(t, 'duplicate', 'title', { value: title });
  }
  const owner = draft.owner.trim();
  if (owner === '') {
    errors.owner = validationMessage(t, 'required', 'owner');
  } else if (owner.length > TICKET_OWNER_MAX) {
    errors.owner = validationMessage(t, 'tooLong', 'owner', { max: 10 });
  }
  const note = draft.note.trim();
  if (note.length > TICKET_NOTE_MAX) {
    errors.note = validationMessage(t, 'tooLong', 'note', { max: 200 });
  }
  const hours = draft.hours.trim();
  if (hours === '') {
    errors.hours = validationMessage(t, 'required', 'hours');
  } else if (hours !== '' && !Number.isFinite(Number(hours))) {
    errors.hours = validationMessage(t, 'notNumber', 'hours');
  } else if (
    hours !== '' &&
    (Number(hours) < TICKET_HOURS_MIN || Number(hours) > TICKET_HOURS_MAX)
  ) {
    errors.hours = validationMessage(t, 'numberRange', 'hours', { min: 0.5, max: 999 });
  }
  const dueAt = draft.dueAt.trim();
  if (dueAt === '') {
    errors.dueAt = validationMessage(t, 'required', 'dueAt');
  } else if (dueAt !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
    errors.dueAt = validationMessage(t, 'dateFormat', 'dueAt');
  }
  // 超过 8 小时的工单要写清楚处理备注
  if (
    !errors.note &&
    draft.note.trim() === '' &&
    draft.hours.trim() !== '' &&
    Number(draft.hours) > 8
  ) {
    errors.note = ruleMessage(t, '超过 8 小时的工单要写清楚处理备注');
  }
  // P0 工单或工时超过 12 小时，要写清楚处理备注
  if (
    !errors.note &&
    draft.note.trim() === '' &&
    (draft.priority === 'p0' || (draft.hours.trim() !== '' && Number(draft.hours) >= 12))
  ) {
    errors.note = ruleMessage(t, 'P0 工单或工时超过 12 小时，要写清楚处理备注');
  }
  // 战略客户的工单要写清楚交付风险
  if (
    !errors.note &&
    draft.note.trim() === '' &&
    related.customerId?.[draft.customerId]?.['level'] === 'strategic'
  ) {
    errors.note = ruleMessage(t, '战略客户的工单要写清楚交付风险');
  }
  // 抄送了战略客户，要写清楚对客户的交代
  if (
    !errors.note &&
    draft.note.trim() === '' &&
    Object.values(related.ccCustomerIds ?? {}).some((item) => item?.['level'] === 'strategic')
  ) {
    errors.note = ruleMessage(t, '抄送了战略客户，要写清楚对客户的交代');
  }
  // 抄送的客户全是战略客户，截止日期不能晚于 2026-12-15
  if (
    !errors.dueAt &&
    Object.values(related.ccCustomerIds ?? {}).length > 0 &&
    Object.values(related.ccCustomerIds ?? {}).every((item) => item?.['level'] === 'strategic')
  ) {
    if (dueAt === '' || dueAt > '2026-12-15')
      errors.dueAt = ruleMessage(t, '抄送的客户全是战略客户，截止日期不能晚于 2026-12-15');
  }
  // P0 工单至少排 3 小时
  if (!errors.hours && draft.priority === 'p0') {
    if (hours === '' || Number(hours) < 3) errors.hours = ruleMessage(t, 'P0 工单至少排 3 小时');
  }
  // 已完成的工单截止日期不能晚于 2026-12-20
  if (!errors.dueAt && draft.status === 'done') {
    if (dueAt === '' || dueAt > '2026-12-20')
      errors.dueAt = ruleMessage(t, '已完成的工单截止日期不能晚于 2026-12-20');
  }
  // 已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注
  if (
    !errors.note &&
    draft.note.trim() === '' &&
    ((draft.status === 'done' && draft.priority === 'p1') ||
      (draft.status === 'done' && draft.hours.trim() !== '' && Number(draft.hours) <= 2))
  ) {
    errors.note = ruleMessage(t, '已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注');
  }
  return errors;
}

export function isTicketDraftValid(errors: TicketDraftErrors): boolean {
  return Object.keys(errors).length === 0;
}

/** 草稿（全是字符串）→ 领域输入；数字字段在这里转成 number，别把 `'3'` 写进数据 */
export function toTicketInput(draft: TicketDraft): TicketInput {
  return {
    title: draft.title.trim(),
    owner: draft.owner.trim(),
    priority: draft.priority,
    status: draft.status,
    hours: draft.hours.trim() === '' ? 0 : Number(draft.hours.trim()),
    dueAt: draft.dueAt.trim(),
    customerId: draft.customerId.trim(),
    ccCustomerIds: draft.ccCustomerIds.trim(),
    note: draft.note.trim(),
    attachments: draft.attachments.trim(),
  };
}

export function toTicketDraft(item: TicketItem): TicketDraft {
  return {
    title: item.title ?? '',
    owner: item.owner ?? '',
    priority: item.priority,
    status: item.status,
    hours: String(item.hours ?? ''),
    dueAt: item.dueAt ?? '',
    customerId: item.customerId ?? '',
    ccCustomerIds: item.ccCustomerIds ?? '',
    note: item.note ?? '',
    attachments: item.attachments ?? '',
  };
}

/** 可导入的列：表单能填的字段都能从文件进来，顺序就是模板里的列序 */
export const TICKET_IMPORT_COLUMNS: readonly string[] = [
  'title',
  'owner',
  'priority',
  'status',
  'hours',
  'dueAt',
  'customerId',
  'ccCustomerIds',
  'note',
];

/** 一次最多收这么多行：再多该走后台任务，同步导入只会让人干等 */
export const TICKET_IMPORT_LIMIT = 500;

/** 一行的问题：行号从 2 起（第 1 行是表头），field 是字段 key，message 可以直接展示 */
export interface TicketCsvIssue {
  line: number;
  field: string;
  message: string;
}

/** 一批要导入的行：line 是文件里的行号，回错误时带着它，用户才知道去改第几行 */
export type TicketImportRow = { line: number; input: TicketInput };

/** 导入回执：收下的按输入顺序给，被拒的带行号与原因 */
export interface TicketImportReceipt {
  created: TicketItem[];
  errors: TicketCsvIssue[];
}

/** 解析结果：能用的草稿按文件顺序排，问题按行号排，ignored 是表头里没认出来的列 */
export interface TicketCsvParseResult {
  rows: { line: number; draft: TicketDraft }[];
  issues: TicketCsvIssue[];
  ignored: string[];
}

/** 解析选项：t 决定表头与句子用哪种语言；关系列给了候选表才能把名字换回编号 */
export interface TicketCsvParseOptions {
  t?: Translate;
  /** 已有记录的显示名：判重名用，传进来才能在第一行就拦住，而不是等服务端 422 */
  existingNames?: readonly string[];
  /** 关系列的候选：编号直接认，名字按这张表反查；没给的列只认编号 */
  relations?: Partial<Record<string, readonly { value: string; label: string }[]>>;
  limit?: number;
}

/** 表头 → 字段：认字段名、当前语言的列名、spec 里的中文列名三种写法，中英文件都能读 */
/*** 列名里常带单位或注释（「预计工时（小时）」），人手写表头时基本会省掉——去掉括号那段也算一个别名 */
const TICKET_IMPORT_ALIASES: readonly { key: string; names: readonly string[] }[] = [
  { key: 'title', names: ['title', '工单标题'] },
  { key: 'owner', names: ['owner', '负责人'] },
  { key: 'priority', names: ['priority', '优先级'] },
  { key: 'status', names: ['status', '状态'] },
  { key: 'hours', names: ['hours', '预计工时（小时）', '预计工时'] },
  { key: 'dueAt', names: ['dueAt', '截止日期'] },
  { key: 'customerId', names: ['customerId', '客户'] },
  { key: 'ccCustomerIds', names: ['ccCustomerIds', '抄送客户'] },
  { key: 'note', names: ['note', '处理备注'] },
];

/** 枚举列的可选值：导入时中文标签与取值本身都认，导出的文件能原样转回来 */
const TICKET_IMPORT_ENUMS: Record<string, readonly { value: string; label: string }[]> = {
  priority: TICKET_PRIORITY_OPTIONS,
  status: TICKET_STATUS_OPTIONS,
};

/** 表头 → 字段 key；认不出返回空串（那一列跳过，列名记进 ignored 给一句提示） */
function ticketImportKeyOf(header: string, t?: Translate): string {
  const text = header.trim();
  if (text === '') return '';
  for (const entry of TICKET_IMPORT_ALIASES) {
    if (entry.key === text || entry.names.includes(text)) return entry.key;
    if (t && t('tickets.field.' + entry.key) === text) return entry.key;
  }
  return '';
}

/** 枚举格：标签、取值、当前语言的标签都认；null 与空串不同——一个要报错，一个是不填 */
function ticketImportEnumOf(field: string, raw: string, t?: Translate): string | null {
  const text = raw.trim();
  if (text === '') return '';
  for (const option of TICKET_IMPORT_ENUMS[field] ?? []) {
    if (option.value === text || option.label === text) return option.value;
    if (t && t('tickets.enum.' + field + '.' + option.value) === text) return option.value;
  }
  return null;
}

/** 关系格：编号直接认，名字按候选表反查；多选用逗号 / 顿号分开，任何一项换不出来就整格算错 */
function ticketImportRelation(
  raw: string,
  options: readonly { value: string; label: string }[],
): string | null {
  const parts = raw
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');
  if (parts.length === 0) return '';
  const picked: string[] = [];
  for (const part of parts) {
    const hit = options.find((option) => option.value === part || option.label === part);
    if (hit) {
      if (!picked.includes(hit.value)) picked.push(hit.value);
      continue;
    }
    // 候选表里没有：看着像编号就先收下（服务端还会再校验一次），否则这一格算错
    const looksLikeId = /^[A-Z]{1,4}-[0-9]+$/.test(part);
    if (looksLikeId) {
      if (!picked.includes(part)) picked.push(part);
      continue;
    }
    return null;
  }
  return picked.join(',');
}

/** 模板的列名：当前语言一行，与识别表头同一套写法 */
export function ticketImportHeaders(t?: Translate): string[] {
  return TICKET_IMPORT_COLUMNS.map((key) => {
    const found = TICKET_IMPORT_ALIASES.find((entry) => entry.key === key);
    if (t) {
      const label = t('tickets.field.' + key);
      if (label !== key) return label;
    }
    return found ? found.names[1] : key;
  });
}

/** 模板正文：表头 + 一行示例；示例按字段类型给最朴素的值，导入前改掉或删掉 */
export function ticketImportTemplate(t?: Translate): string {
  const sample = TICKET_IMPORT_COLUMNS.map((key) => {
    if (key === 'title') return '示例';
    if (key === 'owner') return '示例';
    if (key === 'priority') return 'p0';
    if (key === 'status') return 'open';
    if (key === 'hours') return '1';
    if (key === 'dueAt') return '2026-12-31';
    if (key === 'customerId') return '';
    if (key === 'ccCustomerIds') return '';
    if (key === 'note') return '示例';
    return '';
  });
  return toCsv([ticketImportHeaders(t), sample]);
}

/**
 * 解析一份 CSV：表头认列，逐行拼草稿、跑与弹层同一套校验。
 * 有问题的行不进 rows —— 界面上「能导入的 N 行」与「有问题的 M 行」是两份清单，
 * 不是让人自己猜哪几行能过。批内重名也在这一层拦：前一行占了名字，后一行现在就该报。
 */
export function parseTicketCsv(
  text: string,
  options: TicketCsvParseOptions = {},
): TicketCsvParseResult {
  const { t, existingNames = [], relations = {}, limit = TICKET_IMPORT_LIMIT } = options;
  const table = parseCsv(text);
  const issues: TicketCsvIssue[] = [];
  const ignored: string[] = [];
  const rows: { line: number; draft: TicketDraft }[] = [];
  if (table.length === 0) return { rows, issues, ignored };
  const header = table[0].map((cell) => ticketImportKeyOf(cell, t));
  // 一格都没认出来：不是按我们的列名做的表。说清要哪些列，别让下面每一行都报一遍必填
  if (header.every((key) => key === '')) {
    issues.push({
      line: 1,
      field: '',
      message: t
        ? t('tickets.ui.importNoHeader', {
            columns: ticketImportHeaders(t).join(t('tickets.ui.listSeparator')),
          })
        : '第一行得是表头，需要的列：' + ticketImportHeaders().join('、'),
    });
    return { rows, issues, ignored };
  }
  table[0].forEach((cell, index) => {
    const name = cell.trim();
    if (name !== '' && header[index] === '' && !ignored.includes(name)) ignored.push(name);
  });
  const names = new Set(existingNames.map((item) => item.trim()));
  for (let index = 1; index < table.length; index += 1) {
    const line = index + 1;
    if (rows.length >= limit) {
      issues.push({
        line,
        field: '',
        message: t
          ? t('tickets.ui.importLimit', { limit })
          : '一次最多 ' + limit + ' 行，后面的没读',
      });
      break;
    }
    const draft = createEmptyTicketDraft();
    const cells = table[index];
    const rowIssues: TicketCsvIssue[] = [];
    for (let column = 0; column < header.length; column += 1) {
      const key = header[column];
      const raw = (cells[column] ?? '').trim();
      if (key === '' || raw === '') continue;
      if (key === 'title') {
        draft.title = raw;
        continue;
      }
      if (key === 'owner') {
        draft.owner = raw;
        continue;
      }
      if (key === 'priority') {
        const value = ticketImportEnumOf('priority', raw, t);
        if (value === null) {
          rowIssues.push({
            line,
            field: key,
            message: t
              ? t('tickets.ui.importBadEnum', { value: raw, field: t('tickets.field.priority') })
              : raw + ' 不是「' + '优先级' + '」的取值',
          });
        } else draft.priority = value as TicketPriority;
        continue;
      }
      if (key === 'status') {
        const value = ticketImportEnumOf('status', raw, t);
        if (value === null) {
          rowIssues.push({
            line,
            field: key,
            message: t
              ? t('tickets.ui.importBadEnum', { value: raw, field: t('tickets.field.status') })
              : raw + ' 不是「' + '状态' + '」的取值',
          });
        } else draft.status = value as TicketStatus;
        continue;
      }
      if (key === 'hours') {
        draft.hours = raw;
        continue;
      }
      if (key === 'dueAt') {
        draft.dueAt = raw;
        continue;
      }
      if (key === 'customerId') {
        const value = ticketImportRelation(raw, relations.customerId ?? []);
        if (value === null) {
          rowIssues.push({
            line,
            field: key,
            message: t
              ? t('tickets.ui.importBadRelation', {
                  value: raw,
                  field: t('tickets.field.customerId'),
                })
              : raw + ' 找不到对应的「' + '客户' + '」',
          });
        } else draft.customerId = value;
        continue;
      }
      if (key === 'ccCustomerIds') {
        const value = ticketImportRelation(raw, relations.ccCustomerIds ?? []);
        if (value === null) {
          rowIssues.push({
            line,
            field: key,
            message: t
              ? t('tickets.ui.importBadRelation', {
                  value: raw,
                  field: t('tickets.field.ccCustomerIds'),
                })
              : raw + ' 找不到对应的「' + '抄送客户' + '」',
          });
        } else draft.ccCustomerIds = value;
        continue;
      }
      if (key === 'note') {
        draft.note = raw;
        continue;
      }
    }
    // 格子里已经有错（枚举写错、客户找不到）就不跑整行校验：必填的报错会盖掉更要紧的那一句
    if (rowIssues.length > 0) {
      issues.push(...rowIssues);
      continue;
    }
    const errors = validateTicketDraft(draft, [...names], {}, t);
    const fieldIssues = Object.entries(errors).map(([field, message]) => ({
      line,
      field,
      message: String(message),
    }));
    if (fieldIssues.length > 0) {
      issues.push(...fieldIssues);
      continue;
    }
    names.add(draft.title.trim());
    rows.push({ line, draft });
  }
  return { rows, issues, ignored };
}
