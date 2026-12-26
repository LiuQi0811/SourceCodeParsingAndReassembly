// 数据源：配了后端地址才会被 store 用上（见 customers-store.ts），没配就是纯样例演示
import {
  api,
  HttpError,
  hasApiBackend,
  readRows,
  readTotal,
  type QueryParams,
} from '@tdesignui/shared';
import {
  CUSTOMER_ALL,
  CUSTOMER_CATALOG,
  CUSTOMER_LEVEL_OPTIONS,
  CUSTOMER_STATUS_OPTIONS,
  type CustomerInput,
  type CustomerItem,
  type CustomerBatchPatch,
  type CustomerPatch,
  type CustomerPage,
  type CustomerQuery,
  type CustomerExportQuery,
  type CustomerCsvColumn,
  type CustomerExportJobHooks,
  type CustomerImportRow,
  type CustomerImportReceipt,
} from './customers.gen';

/** 后端路径：按自己的接口改这一行，页面不用动 */
export const CUSTOMER_API_PATH = '/customers';

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  return value === null || value === undefined ? '' : String(value);
}

/** 后端可能把数字给成字符串（表单提交、DECIMAL 序列化都常见），这里统一兜成 number */
function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asEnum<T extends string>(
  value: unknown,
  options: readonly { value: T }[],
  fallback: T,
): T {
  return options.some((option) => option.value === value) ? (value as T) : fallback;
}

/** 附件在库里是一段 JSON 串；后端直接给数组也认，统一兜成串，别让页面拿到 [object Object] */
function asAttachments(value: unknown): string {
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? JSON.stringify(value) : '[]';
}

/** 后端字段名 / 类型对不上时按默认值兜住，别让页面拿到 undefined */
export function toCustomerItem(raw: unknown): CustomerItem {
  const record = (raw ?? {}) as Record<string, unknown>;
  return {
    id: asText(record.id),
    name: asText(record.name),
    owner: asText(record.owner),
    note: asText(record.note),
    signedAt: asText(record.signedAt),
    contracts: asAttachments(record.contracts),
    creditLimit: asNumber(record.creditLimit),
    usedCredit: asNumber(record.usedCredit),
    level: asEnum(record.level, CUSTOMER_LEVEL_OPTIONS, 'strategic'),
    status: asEnum(record.status, CUSTOMER_STATUS_OPTIONS, 'active'),
    updatedAt: asText(record.updatedAt),
  };
}

/** 列表筛选 → 查询串：「全部」是界面占位词，不属于后端语义，发请求时直接省掉 */
function toCustomerQuery(query: CustomerQuery): QueryParams {
  const params: QueryParams = {
    page: query.page,
    pageSize: query.pageSize,
    keyword: query.keyword,
  };
  if (query.level !== CUSTOMER_ALL) params.level = query.level;
  if (query.status.length > 0) params.status = query.status.join(',');
  // 区间：空串等于不限，只把有值的那一头发出去（后端按 <key>From / <key>To 认）
  if (query.creditLimitFrom) params.creditLimitFrom = query.creditLimitFrom;
  if (query.creditLimitTo) params.creditLimitTo = query.creditLimitTo;
  // 区间：空串等于不限，只把有值的那一头发出去（后端按 <key>From / <key>To 认）
  if (query.signedAtFrom) params.signedAtFrom = query.signedAtFrom;
  if (query.signedAtTo) params.signedAtTo = query.signedAtTo;

  // 排序交给后端：本地模式在分页前排，远端模式必须由服务端按同一规则排好再切页
  // 多列排序用一个参数：sorts=hours:desc,title:asc（与 URL 同一套写法）
  if (query.sorts) params.sorts = query.sorts;
  return params;
}

/**
 * 拉一页：query 原样进查询串，回包用 readRows / readTotal 容错。
 * 后端额外给 summary（各状态计数）就用它，这样服务端分页时顶部统计才是全量口径。
 */
export async function fetchCustomers(query?: CustomerQuery): Promise<CustomerPage> {
  const payload = await api.get<unknown>(
    CUSTOMER_API_PATH,
    query ? { query: toCustomerQuery(query) } : undefined,
  );
  const rows = readRows(payload).map(toCustomerItem);
  return {
    rows,
    total: readTotal(payload, rows.length),
    summary: readCustomerSummary(payload),
    // 后端没回 totals 时给 undefined：页面据此不出合计行，而不是显示一列 0
    totals: readCustomerTotals(payload),
  };
}

/**
 * 服务端导出：同一套筛选与排序，但不分页——一次拿回全部命中行。
 * 列定义仍留在页面，表头与屏幕一致；后端没有 /export 时 store 会退回分页拉全。
 */
export async function exportCustomers(query: CustomerExportQuery): Promise<CustomerItem[]> {
  const params = toCustomerQuery({ ...query, page: 1, pageSize: 1 });
  delete params.page;
  delete params.pageSize;
  const payload = await api.get<unknown>(`${CUSTOMER_API_PATH}/export`, { query: params });
  return readRows(payload).map(toCustomerItem);
}

/**
 * 服务端出 CSV：列与顺序跟着页面走（`key:中文表头` 逗号串，两段各自 URL 编码），筛选与排序照旧。
 * 同步出口嫌数据太大（413）时自动转后台任务：轮询到完成再取文件，页面拿到的仍是同一份文本。
 * 返回文件正文（不含 BOM，由下载那一层加）；后端还是回 JSON / 任务超时 / 人按了取消都返回 null，页面自己拼。
 */
export async function exportCustomersCsv(
  query: CustomerExportQuery,
  columns: readonly CustomerCsvColumn[],
  ids: readonly string[] = [],
  hooks: CustomerExportJobHooks = {},
): Promise<string | null> {
  const params: QueryParams = { ...toCustomerQuery({ ...query, page: 1, pageSize: 1 }) };
  delete params.page;
  delete params.pageSize;
  if (columns.length > 0) {
    // 表头是用户看得见的字，可能带逗号、冒号：每一格各自编码，分隔符才不会被当成内容
    params.columns = columns
      .map((column) => `${encodeURIComponent(column.key)}:${encodeURIComponent(column.label)}`)
      .join(',');
  }
  // 只导勾选的那几条：id 也交给后端筛，页面不用先把全量拉下来
  if (ids.length > 0) params.ids = ids.join(',');
  let payload: unknown;
  try {
    payload = await api.get<unknown>(`${CUSTOMER_API_PATH}/export`, {
      query: params,
      headers: { Accept: 'text/csv' },
    });
  } catch (cause) {
    // 413 是「这份文件太大，同步出不来」，不是失败：换成任务再等一次
    if (cause instanceof HttpError && cause.status === 413) {
      return exportCustomersCsvJob(params, hooks);
    }
    throw cause;
  }
  return typeof payload === 'string' ? payload : null;
}

/** 后台导出的轮询节奏：400ms 一问，最多等 15 秒；超时就当服务端没出文件，页面退回本地拼 */
const CUSTOMER_EXPORT_JOB_POLL_MS = 400;
const CUSTOMER_EXPORT_JOB_WAIT_MS = 15000;

function waitExportJobTick(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 后台任务协议：`POST /<集合>/export-jobs` 建任务（查询串与同步出口同一套）→
 * `GET /export-jobs/<id>` 轮 status（顺带回总行数与已处理行数）→ `GET /export-jobs/<id>/file` 取文本。
 * 页面按了取消就走 `DELETE /export-jobs/<id>`，不等文件了；取消失败只当任务还在后台跑完，不报错。
 */
async function exportCustomersCsvJob(
  params: QueryParams,
  hooks: CustomerExportJobHooks,
): Promise<string | null> {
  const created = await api.post<unknown>(`${CUSTOMER_API_PATH}/export-jobs`, undefined, {
    query: params,
  });
  const id = String((created as { id?: unknown } | null)?.id ?? '');
  if (!id) return null;
  const jobPath = `/export-jobs/${encodeURIComponent(id)}`;
  const deadline = Date.now() + CUSTOMER_EXPORT_JOB_WAIT_MS;
  while (Date.now() < deadline) {
    await waitExportJobTick(CUSTOMER_EXPORT_JOB_POLL_MS);
    // 先看人是不是按了取消：这一轮就不再问状态，也不去取文件
    if (hooks.shouldCancel?.()) {
      await cancelExportJob(jobPath);
      return null;
    }
    const job = await api.get<unknown>(jobPath);
    const status = String((job as { status?: unknown } | null)?.status ?? '');
    if (status === 'failed' || status === 'cancelled') return null;
    readExportJobProgress(job, hooks);
    if (status !== 'done') continue;
    const file = await api.get<unknown>(`${jobPath}/file`, {
      headers: { Accept: 'text/csv' },
    });
    return typeof file === 'string' ? file : null;
  }
  return null;
}

/** 进度只是给人看的：服务端没给或者给得不整（老版本后端）就当这一步没有，不影响取文件 */
function readExportJobProgress(job: unknown, hooks: CustomerExportJobHooks): void {
  if (!hooks.onProgress) return;
  const record = job as { processed?: unknown; total?: unknown } | null;
  const processed = Number(record?.processed);
  const total = Number(record?.total);
  if (!Number.isFinite(processed) || !Number.isFinite(total) || total <= 0) return;
  hooks.onProgress({ processed: Math.max(0, Math.min(processed, total)), total });
}

/** 取消是尽力而为：服务端不认这个动词或者任务已经清掉，页面也不该因此多出一行报错 */
async function cancelExportJob(jobPath: string): Promise<void> {
  try {
    await api.del<unknown>(jobPath);
  } catch {
    // 失败等同「任务还在后台跑完」，页面上已经不再等它了
  }
}

function readCustomerSummary(payload: unknown): CustomerPage['summary'] {
  const raw = (payload as { summary?: unknown } | null)?.summary;
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const pick = (key: string): number => {
    const value = Number(record[key]);
    return Number.isFinite(value) ? value : 0;
  };
  return { active: pick('active'), pending: pick('pending'), paused: pick('paused') };
}

/** 列合计：后端回的是「键 → 数字」的表；一个能用的都没读到就当它没给（页面不出合计行） */
function readCustomerTotals(payload: unknown): CustomerPage['totals'] {
  const raw = (payload as { totals?: unknown } | null)?.totals;
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const totals: Record<string, number | null> = {};
  let seen = 0;
  for (const [key, value] of Object.entries(record)) {
    if (value === null) {
      totals[key] = null;
      seen += 1;
      continue;
    }
    const num = Number(value);
    if (!Number.isFinite(num)) continue;
    totals[key] = num;
    seen += 1;
  }
  return seen === 0 ? undefined : totals;
}

/** 新增：body 用领域包的 Input（页面已经 trim 过）；后端回 body 就用它，不回就返回 null */
export async function createCustomer(input: CustomerInput): Promise<CustomerItem | null> {
  const payload = await api.post<unknown>(CUSTOMER_API_PATH, input);
  return payload ? toCustomerItem(payload) : null;
}

export async function updateCustomer(
  id: string,
  input: CustomerInput,
  expectedUpdatedAt?: string,
  force = false,
): Promise<CustomerItem | null> {
  // 带上打开这行时的 updatedAt：后端发现被别人改过会回 409，前端据此回滚
  // force 是「我用我的版本覆盖」：显式要求不看版本号，409 之后由人再点一次
  const payload = await api.put<unknown>(
    `${CUSTOMER_API_PATH}/${encodeURIComponent(id)}`,
    force ? { ...input, force: true } : expectedUpdatedAt ? { ...input, expectedUpdatedAt } : input,
  );
  return payload ? toCustomerItem(payload) : null;
}

export async function removeCustomer(id: string): Promise<void> {
  await api.del<unknown>(`${CUSTOMER_API_PATH}/${encodeURIComponent(id)}`);
}

/**
 * 批量删除：DELETE <path> + body { ids }，一次请求删一批。
 * 后端没实现（404）由 store 决定退回逐条，这里不兜。
 */
export async function removeCustomers(ids: string[]): Promise<number> {
  const payload = await api.del<{ deleted?: number } | undefined>(`${CUSTOMER_API_PATH}`, { ids });
  return payload?.deleted ?? ids.length;
}

/**
 * 批量改字段：PATCH <path> + body { ids, patch }，只带要改的枚举字段。
 * 与批量删除同一条约定：后端 404 时由 store 退回逐条，这里不兜。
 * 带上 expected（编号 → 客户端手上的 updatedAt）时后端逐条校验，对不上的回在 conflicts 里。
 */
/**
 * 批量改的服务端回执：一张可撤的操作单。
 * 撤回不再靠前端手里抄的旧值 —— 关掉标签页、换台电脑，只要单子还在（服务端按人存 24 小时）就能退。
 */
export type CustomerBatchReceipt = {
  id: string;
  createdAt: string;
  changes: Array<{ key: string; value: string }>;
  rows: Array<{ id: string; updatedAt: string; before: Record<string, string> }>;
};

/** 服务端回的操作单只信结构、不信内容：字段不对就整张不认，退回本地抄旧值的老路 */
function toCustomerBatchReceipt(value: unknown): CustomerBatchReceipt | null {
  if (!value || typeof value !== 'object') return null;
  const one = value as Record<string, unknown>;
  if (typeof one.id !== 'string' || !Array.isArray(one.changes) || !Array.isArray(one.rows)) {
    return null;
  }
  const changes = one.changes.flatMap((item) => {
    const change = item as Record<string, unknown> | null;
    return typeof change?.key === 'string' && typeof change?.value === 'string'
      ? [{ key: change.key, value: change.value }]
      : [];
  });
  if (changes.length === 0) return null;
  const rows = one.rows.flatMap((item) => {
    const row = item as Record<string, unknown> | null;
    if (typeof row?.id !== 'string' || !row.before || typeof row.before !== 'object') return [];
    return [
      {
        id: row.id,
        updatedAt: String(row.updatedAt ?? ''),
        before: row.before as Record<string, string>,
      },
    ];
  });
  if (rows.length === 0) return null;
  return { id: one.id, createdAt: String(one.createdAt ?? ''), changes, rows };
}

export type CustomerBatchResult = {
  updated: number;
  missing: number;
  conflicts: Array<{ id: string; updatedAt: string }>;
  /** 有它就优先用服务端的操作单撤回；老后端不回这个字段，退回本地抄旧值 */
  batch?: CustomerBatchReceipt;
};

/**
 * 最近一次批量改拿回来的操作单。
 * 放在模块里而不是 store 状态里：页面改完马上取一次，取完就清 ——
 * 它不是要长期订阅的数据，混进 snapshot 只会让所有列表页多渲染一次。
 */
let lastBatchReceipt: CustomerBatchReceipt | null = null;

/** 取走刚那张操作单（取一次就清）：没有就返回 null，页面退回本地抄旧值的老路 */
export function takeCustomerBatch(): CustomerBatchReceipt | null {
  const one = lastBatchReceipt;
  lastBatchReceipt = null;
  return one;
}

export async function patchCustomers(
  ids: string[],
  patch: CustomerBatchPatch,
  expected?: Record<string, string>,
): Promise<CustomerBatchResult> {
  const payload = await api.patch<Partial<CustomerBatchResult> | undefined>(
    `${CUSTOMER_API_PATH}`,
    expected ? { ids, patch, expected, receipt: true } : { ids, patch, receipt: true },
  );
  const batch = toCustomerBatchReceipt(payload?.batch);
  lastBatchReceipt = batch;
  return {
    updated: payload?.updated ?? ids.length,
    missing: payload?.missing ?? 0,
    conflicts: payload?.conflicts ?? [],
    ...(batch ? { batch } : {}),
  };
}

/**
 * 最近一张还能撤的操作单：本地 sessionStorage 里没有回执时（换了设备、关过标签页）从这里找回。
 * 没有后端、或后端没实现（404）都返回 null —— 撤回入口就不出现，不拿一个会失败的按钮吊人。
 */
export async function latestCustomerBatch(): Promise<CustomerBatchReceipt | null> {
  if (!hasApiBackend()) return null;
  try {
    const payload = await api.get<{ batch?: unknown }>(`${CUSTOMER_API_PATH}/batches/latest`);
    return toCustomerBatchReceipt(payload?.batch);
  } catch {
    return null;
  }
}

/** 撤一张操作单：服务端逐行比对「还等于当时改成的值」才退回，别人动过的跳过 */
export async function undoCustomerBatch(
  batchId: string,
): Promise<{ reverted: number; skipped: number }> {
  const payload = await api.post<{ reverted?: number; skipped?: number } | undefined>(
    `${CUSTOMER_API_PATH}/batches/${encodeURIComponent(batchId)}/undo`,
    {},
  );
  return { reverted: payload?.reverted ?? 0, skipped: payload?.skipped ?? 0 };
}

/**
 * 一张操作单的概览：历史抽屉里的一行。
 * 与回执的区别是它不带 before / after 的全量值 —— 抽屉只回答
 * 「哪一批、改了几条、把哪几列改成了什么、还能不能退」。
 */
export type CustomerBatchSummary = {
  id: string;
  createdAt: string;
  count: number;
  changes: Array<{ key: string; value: string }>;
  rowIds: string[];
  reverted: boolean;
  expired: boolean;
};

/** 服务端回的单子概览只信结构：id 不对就整张不认，缺的字段给安全默认值 */
function toCustomerBatchSummary(value: unknown): CustomerBatchSummary | null {
  if (!value || typeof value !== 'object') return null;
  const one = value as Record<string, unknown>;
  if (typeof one.id !== 'string' || one.id === '') return null;
  const changes = Array.isArray(one.changes)
    ? one.changes.flatMap((item) => {
        const change = item as Record<string, unknown> | null;
        return typeof change?.key === 'string' && typeof change?.value === 'string'
          ? [{ key: change.key, value: change.value }]
          : [];
      })
    : [];
  const rowIds = Array.isArray(one.rowIds)
    ? one.rowIds.flatMap((id) => (typeof id === 'string' ? [id] : []))
    : [];
  const count = Number(one.count);
  return {
    id: one.id,
    createdAt: String(one.createdAt ?? ''),
    count: Number.isFinite(count) ? count : rowIds.length,
    changes,
    rowIds,
    reverted: one.reverted === true,
    expired: one.expired === true,
  };
}

/**
 * 操作单历史：自己名下最近几批（含已撤回、已过期），最近的在前。
 * 没有后端、或后端没实现（404）都给空表 —— 抽屉照样打得开，写一句「还没有批量改过」就够，
 * 不拿一个注定空的列表唬人。
 */
export async function fetchCustomerBatches(): Promise<CustomerBatchSummary[]> {
  if (!hasApiBackend()) return [];
  try {
    const payload = await api.get<unknown>(`${CUSTOMER_API_PATH}/batches`);
    return readRows(payload)
      .map(toCustomerBatchSummary)
      .filter((one): one is CustomerBatchSummary => one !== null);
  } catch {
    return [];
  }
}

/** 逐条改一条：批量接口不存在时 store 用它退回，详情页撤回一条流水也走这里；带版本号时后端照样会拦 */
export async function patchCustomer(
  id: string,
  patch: CustomerPatch,
  expectedUpdatedAt?: string,
): Promise<unknown> {
  return api.patch<unknown>(
    `${CUSTOMER_API_PATH}/${encodeURIComponent(id)}`,
    expectedUpdatedAt ? { ...patch, expectedUpdatedAt } : patch,
  );
}

/**
 * 按编号取一条：详情页用。
 * 没配后端就从样例里找，配了就 GET /<path>/:id；404 当成「不存在」而不是错误。
 */
export async function getCustomer(id: string): Promise<CustomerItem | null> {
  if (!hasApiBackend()) return CUSTOMER_CATALOG.find((item) => item.id === id) ?? null;
  try {
    const payload = await api.get<unknown>(`${CUSTOMER_API_PATH}/${encodeURIComponent(id)}`);
    return payload ? toCustomerItem(payload) : null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/**
 * 批量导入：POST /<path>/import + { rows }，一次交一批。
 * 服务端逐行校验唯一键与字段级权限：能收的收下、拒掉的连同行号回来。
 * 回包里 created 缺失或不是一个数组时当「一条都没收」，但错误照常读 —— 别让人以为成功。
 */
export async function importCustomers(rows: CustomerImportRow[]): Promise<CustomerImportReceipt> {
  const payload = await api.post<unknown>(`${CUSTOMER_API_PATH}/import`, { rows });
  const record = (payload ?? {}) as { created?: unknown; errors?: unknown };
  const created = readRows(record.created).map(toCustomerItem);
  const errors = Array.isArray(record.errors)
    ? record.errors.map((item) => {
        const row = (item ?? {}) as Record<string, unknown>;
        return {
          line: Number.isFinite(Number(row.line)) ? Number(row.line) : 0,
          field: asText(row.field),
          message: asText(row.message),
        };
      })
    : [];
  return { created, errors };
}
