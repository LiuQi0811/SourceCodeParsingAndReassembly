<script lang="ts" setup>
import {
  BatchHistoryDrawer,
  ConflictNotice,
  ListPage,
  SavedViews,
  TagPicker,
  Toasts,
  pushToast,
} from '@tdesignui/ui-kit/vue';
import TicketFormDialog from '../components/gen/TicketFormDialog.vue';
import { useI18n } from '../i18n';
import type {
  FormSelectOption,
  FormSelectSearch,
  FormSelectCascade,
  BatchHistoryEntry,
  ListAction,
  ListBatchAction,
  ListCellEditing,
  ListCellError,
  ListColumn,
  QueryField,
  StatItem,
} from '@tdesignui/ui-kit/contract';
import {
  TICKET_ALL,
  TICKET_PRIORITY_FILTER_OPTIONS,
  TICKET_STATUS_FILTER_OPTIONS,
  ticketListStore,
  TICKET_EXPORT_LIMIT,
  TICKET_PAGE_SIZE_OPTIONS,
  TICKET_TOTAL_FIELDS,
  TICKET_PERMISSION_WRITE,
  TICKET_VIEW_PREF_KEY,
  TICKET_VIEW_PREF_VERSION,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  getCustomer,
  ccCustomerIdsCascadeQuery,
  describeTicketFilter,
  parseTicketCsv,
  parseTicketSharedViews,
  parseTicketViews,
  fetchTicketBatches,
  getTicket,
  latestTicketBatch,
  patchTicket,
  pinTicketView,
  readTicketUrlState,
  removeTicketView,
  renameTicketView,
  moveTicketView,
  takeTicketBatch,
  toTicketInput,
  toTicketUrlQuery,
  toTicketUrlSearch,
  undoTicketBatch,
  upsertTicketView,
  ticketStatusTheme,
  ticketImportTemplate,
  type TicketCsvIssue,
  type TicketCsvParseResult,
  TICKET_PRIORITY_OPTIONS,
  TICKET_STATUS_OPTIONS,
  type TicketBatchPatch,
  type TicketBatchSummary,
  type TicketPatch,
  type TicketInput,
  type TicketItem,
  type TicketSharedView,
  type TicketSortKey,
  type TicketSnapshot,
  type TicketUrlState,
  type TicketView,
  type TicketPriorityFilter,
  type TicketStatusFilter,
} from '@tdesignui/demo-domain';
import {
  attachmentSummary,
  allows,
  buildScreenPreset,
  clearPersisted,
  clearRemotePreference,
  columnViewPreferenceKey,
  copyText,
  csvStamp,
  defaultStorage,
  downloadCsv,
  formatNumberCell,
  formatTotal,
  hasApiBackend,
  isColumnWidth,
  normalizeColumnOrder,
  parseScreenPreset,
  readColumnView,
  readPersisted,
  readRemotePreference,
  readSharedPreference,
  serializeScreenPreset,
  toColumnView,
  toColumnViewQuery,
  toCsv,
  toQueryString,
  writePersisted,
  writeRemotePreference,
  writeSharedView,
  deleteSharedView,
  readConflictRow,
  type ColumnView,
  type KeyValueStorage,
} from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

// 列表状态机来自领域包的共享单例：同一页面里的增删改查都订阅这一份状态
const store = ticketListStore;
const snapshot = ref(store.get());
const router = useRouter();
const route = useRoute();
// 页面级文案走字典（键由 spec 生成，见 <key>.messages.gen.ts）：切语言时模板里的 t 会重算
// locale 单独取一份：存视图的默认名是在 computed 里拼的，得让它跟着语言重算
const { t, locale } = useI18n();
onUnmounted(store.subscribe((next) => void (snapshot.value = next)));

const urlStateOf = (state: TicketSnapshot): TicketUrlState => ({
  ...state.filter,
  page: state.page,
  pageSize: state.pageSize,
  sorts: state.sort,
});

// 链接带过来的客户：查得到名字就写名字，查不到就写编号
const scopeName = computed(() => {
  const value = snapshot.value.filter.customerId;
  return value ? customerIdLabel(value) : '';
});
const clearScope = () => void router.push('/tickets');

// 表头点一下：同一列 升序 → 降序 → 取消；换列从升序开始，页码回 1
const onSortChange = (key: string, additive?: boolean) =>
  store.setSort(key as TicketSortKey, additive);

// URL 是列表状态的落点：进页面先按链接还原（刷新/分享都能复现），之后筛选与翻页再写回去
store.restore(readTicketUrlState(route.query));
watch(snapshot, (next) => {
  // 已经不在本页就别往回写：否则会把刚跳过去那条路由的地址改成本页的
  if (route.name !== 'tickets') return;
  const nextState = urlStateOf(next);
  if (toTicketUrlSearch(nextState) === toTicketUrlSearch(readTicketUrlState(route.query))) return;
  void router.replace({ query: { ...toTicketUrlQuery(nextState), ...viewQuery() } });
});
// 浏览器前进/后退改的是 URL：对得上就不动，对不上才让 store 跟上
watch(
  () => route.query,
  (query) => {
    // 同一页才认这个 query：切到别的页面时别拿它的参数去改本页 store
    if (route.name !== 'tickets') return;
    const next = readTicketUrlState(query);
    if (toTicketUrlSearch(next) !== toTicketUrlSearch(urlStateOf(snapshot.value))) {
      store.restore(next);
    }
    // 列设置也随链接走：后退到带另一组列参数的历史记录时，列跟着换
    const view = readColumnView(query, columnKeys.value);
    if (view) applyColumnView(view);
  },
);

// 按钮级权限：没配后端的演示模式一律放行，配了后端就看登录用户的 permissions
const auth = useAuth();
const canWrite = computed(() => allows(auth.value, TICKET_PERMISSION_WRITE));

// 关联字段的候选项：没有目标表的读权限就不请求，列表与表单只显示编号
const customerIdOptions = ref<FormSelectOption[]>([]);
const customerIdLabel = (id: string) =>
  customerIdOptions.value.find((option) => option.value === id)?.label ??
  (id || t('tickets.ui.emptyCell'));

const ccCustomerIdsOptions = ref<FormSelectOption[]>([]);
const ccCustomerIdsLabel = (ids: string) =>
  ids === ''
    ? t('tickets.ui.emptyCell')
    : ids
        .split(',')
        .map((id) => ccCustomerIdsOptions.value.find((option) => option.value === id)?.label ?? id)
        .join(t('tickets.ui.listSeparator'));

onMounted(async () => {
  if (allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    const page = await fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 100 });
    customerIdOptions.value = page.rows.map((row) => ({ value: row.id, label: row.name }));
    ccCustomerIdsOptions.value = page.rows.map((row) => ({ value: row.id, label: row.name }));
  }
});

// 关联字段的远程搜索：敲字后才请求（一次最多 20 条），没有目标表的读权限就不给搜
const relationSearches = computed<Record<string, FormSelectSearch>>(() => {
  const searches: Record<string, FormSelectSearch> = {};
  if (allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    searches.customerId = {
      run: async (keyword: string) => {
        const page = await fetchCustomers({
          ...DEFAULT_CUSTOMER_FILTER,
          page: 1,
          pageSize: 20,
          keyword,
        });
        return page.rows.map((row) => ({ value: row.id, label: row.name }));
      },
      placeholder: t('tickets.form.customerId.searchPlaceholder'),
      emptyHint: t('tickets.form.customerId.searchEmpty'),
    };
  }
  if (allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    searches.ccCustomerIds = {
      run: async (keyword: string) => {
        const page = await fetchCustomers({
          ...DEFAULT_CUSTOMER_FILTER,
          page: 1,
          pageSize: 20,
          keyword,
        });
        return page.rows.map((row) => ({ value: row.id, label: row.name }));
      },
      placeholder: t('tickets.form.ccCustomerIds.searchPlaceholder'),
      emptyHint: t('tickets.form.ccCustomerIds.searchEmpty'),
    };
  }
  return searches;
});

// 级联候选：主字段变了才重新取；收窄条件由 <字段>CascadeQuery 在领域层拼好
const relationCascades = computed<Record<string, FormSelectCascade>>(() => {
  const cascades: Record<string, FormSelectCascade> = {};
  if (allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    cascades.ccCustomerIds = {
      dependsOn: 'customerId',
      load: async (parentId: string) => {
        const parent = parentId === '' ? null : await getCustomer(parentId);
        if (parentId !== '' && !parent) return [];
        const page = await fetchCustomers(ccCustomerIdsCascadeQuery(parent));
        // 主客户自己不算「抄送对象」
        return page.rows
          .filter((row) => row.id !== parentId)
          .map((row) => ({ value: row.id, label: row.name }));
      },
    };
  }
  return cascades;
});

// 概览条只讲「这批数据长什么样」：总量加状态分布。
// 不再报「匹配结果 N」：远端模式下 totalItems 本身就是筛选后的总数，两块并排等于同一个数字说两遍；
// 筛选命中多少条，分页脚注「共 N 条」已经交代过
const stats = computed<StatItem[]>(() => {
  const { totalItems, summary, summaryKnown } = snapshot.value;
  return [
    {
      key: 'total',
      label: t('tickets.stat.total'),
      value: totalItems,
      unit: t('tickets.stat.unit'),
      theme: 'primary',
    },
    {
      key: 'open',
      label: t('tickets.enum.status.open'),
      value: summaryKnown ? summary['open'] : '—',
      theme: 'warning',
      statusKey: 'open',
    },
    {
      key: 'doing',
      label: t('tickets.enum.status.doing'),
      value: summaryKnown ? summary['doing'] : '—',
      theme: 'primary',
      statusKey: 'doing',
    },
    {
      key: 'done',
      label: t('tickets.enum.status.done'),
      value: summaryKnown ? summary['done'] : '—',
      theme: 'success',
      statusKey: 'done',
    },
  ];
});

const priorityText = (value: string) =>
  value === TICKET_ALL
    ? t('tickets.ui.allOf', { label: t('tickets.field.priority') })
    : t(`tickets.enum.priority.${value}`);

const statusText = (value: string) =>
  value === TICKET_ALL
    ? t('tickets.ui.allOf', { label: t('tickets.field.status') })
    : t(`tickets.enum.status.${value}`);

const filters = computed<QueryField[]>(() => {
  const { keyword } = snapshot.value.filter;
  return [
    { key: 'keyword', type: 'input', value: keyword, placeholder: t('tickets.keywordHint') },
    {
      key: 'priority',
      type: 'tags',
      label: t('tickets.field.priority'),
      options: TICKET_PRIORITY_FILTER_OPTIONS,
      value: snapshot.value.filter.priority,
      text: priorityText,
    },
    {
      key: 'status',
      type: 'tags',
      label: t('tickets.field.status'),
      options: TICKET_STATUS_FILTER_OPTIONS,
      value: snapshot.value.filter.status,
      text: statusText,
    },

    {
      // 逾期不是字段等值：两档，'1' 才算筛。放在条件最后一格，因为它筛的是一段时间的结论
      key: 'overdue',
      type: 'tags',
      label: t('tickets.field.dueAt'),
      // TagPicker 的 options 是值数组，中文由 text 回调给（与枚举筛选同一套写法）
      options: ['', '1'],
      value: snapshot.value.filter.overdue,
      text: (value: string) =>
        value === '1' ? t('tickets.ui.overdueOnly') : t('tickets.ui.overdueAll'),
    },
  ];
});

// 列名与枚举标签都走 t()：切语言要重新求值，所以是 computed 而不是常量数组
// 宽度按字段类型给默认值（见 columnWidthOf），名称 / 备注这类长文本列留空吃剩余宽度
const columns = computed<ListColumn<TicketItem>[]>(() => [
  { key: 'id', label: t('tickets.col.id'), width: '92px' },
  { key: 'title', label: t('tickets.field.title') },
  { key: 'owner', label: t('tickets.field.owner'), width: '130px' },
  {
    key: 'priority',
    label: t('tickets.field.priority'),
    width: '96px',
    groupable: true,
    text: (row) => priorityText(row.priority),
    inlineEdit: {
      type: 'select',
      // 候选标签与列里那套同一个 priorityText()，切语言时一起变
      options: TICKET_PRIORITY_OPTIONS.map((option) => ({
        value: option.value,
        label: priorityText(option.value),
      })),
      valueOf: (row) => row.priority,
    },
  },
  {
    key: 'status',
    label: t('tickets.field.status'),
    width: '96px',
    groupable: true,
    tag: (row) => ({ text: statusText(row.status), theme: ticketStatusTheme(row.status) }),
    inlineEdit: {
      type: 'select',
      // 候选标签与列里那套同一个 statusText()，切语言时一起变
      options: TICKET_STATUS_OPTIONS.map((option) => ({
        value: option.value,
        label: statusText(option.value),
      })),
      valueOf: (row) => row.status,
    },
  },
  {
    key: 'hours',
    label: t('tickets.field.hours'),
    width: '154px',
    align: 'right',
    text: (row) => formatNumberCell(row.hours),
    inlineEdit: {
      type: 'number',
      min: 0.5,
      max: 999,
      step: 0.5,
      // 给的是没格式化的数：千分位塞进 number 框会被浏览器判成空
      valueOf: (row) => String(row.hours),
    },
  },
  { key: 'dueAt', label: t('tickets.field.dueAt'), width: '118px' },
  {
    key: 'customerId',
    label: t('tickets.field.customerId'),
    width: '172px',
    text: (row) => customerIdLabel(row.customerId),
  },
  {
    key: 'ccCustomerIds',
    label: t('tickets.field.ccCustomerIds'),
    width: '172px',
    text: (row) => ccCustomerIdsLabel(row.ccCustomerIds),
  },
  { key: 'note', label: t('tickets.field.note') },
  {
    key: 'attachments',
    label: t('tickets.field.attachments'),
    width: '118px',
    text: (row) =>
      attachmentSummary(row.attachments, {
        count: (count) => t('tickets.ui.attachmentCount', { count }),
        empty: t('tickets.ui.noAttachment'),
      }),
  },
  { key: 'updatedAt', label: t('tickets.col.updatedAt'), width: '112px' },
]);

// 服务端认识的列：导出交给后端时只送这些 key。手写层追加的派生列（工时档这种）
// 是在页面里按行算出来的，后端既没这个字段也没这段逻辑，一列都不能混进去。
const SPEC_COLUMN_KEYS = new Set<string>([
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
  'attachments',
  'updatedAt',
]);

// 没有写权限就不给操作列：按钮看得见却点了报错，比不显示更糟
const actions = computed<ListAction<TicketItem>[]>(() =>
  canWrite.value
    ? [
        { key: 'edit', label: t('tickets.action.edit'), theme: 'primary', variant: 'text' },
        {
          key: 'delete',
          label: t('tickets.action.delete'),
          theme: 'danger',
          variant: 'text',
          confirm: (row) => t('tickets.action.deleteConfirm', { name: row.title }),
        },
      ]
    : [],
);

const rowKey = (row: TicketItem) => row.id;

/*
 * 手写层扩展点：额外列 / 额外操作由手写层以 props 传进来，生成物不用改。
 * 导出 CSV 也按合并后的列走，表头、页面、文件三处一致。
 */
const props = defineProps<{
  extraColumns?: ListColumn<TicketItem>[];
  extraActions?: ListAction<TicketItem>[];
}>();
// 每个字段都能排序：表头只回传列 key，升序/降序/取消由 store 决定，导出列照旧
const allColumns = computed(() =>
  [...columns.value, ...(props.extraColumns ?? [])].map((column) => ({
    ...column,
    sortable: true,
  })),
);
const allActions = computed(() => [...actions.value, ...(props.extraActions ?? [])]);

// 合计行：只给这一屏真看得见的列 —— 额度那列没权限时，不能靠一行「总额」把人绕过去
const summaryRow = computed(() => {
  if (TICKET_TOTAL_FIELDS.length === 0 || !snapshot.value.totalsKnown) {
    return undefined;
  }
  const visible = new Set(allColumns.value.map((column) => column.key));
  const cells: Record<string, string> = {};
  for (const field of TICKET_TOTAL_FIELDS) {
    if (visible.has(field.key)) cells[field.key] = formatTotal(snapshot.value.totals[field.key]);
  }
  if (Object.keys(cells).length === 0) return undefined;
  return {
    label: t('tickets.ui.total'),
    hint: t('tickets.ui.totalHint', { count: snapshot.value.result.total }),
    cells,
  };
});

/*
 * 列设置：勾掉的列不渲染、顺序可调、宽度可拖。状态有两个落点——
 * 链接里（分享/刷新都能复现同一张表）与本机存储（没带视图参数的链接沿用上次）。
 * 至少留一列——全藏起来只剩空表，用户会以为坏了。
 */
const COLUMN_STORAGE_KEY = 'tds-columns:tickets';
const COLUMN_ORDER_KEY = 'tds-column-order:tickets';
const COLUMN_WIDTH_KEY = 'tds-col-widths:tickets';
const columnStorage = defaultStorage();
const isKeyList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
// 记录下来的列宽：只认 64–640 的数字，手改的怪值当没存（组件本身也会夹在这个区间）
const isWidthMap = (value: unknown): value is Record<string, number> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((item) => isColumnWidth(item));
const columnKeys = computed(() => allColumns.value.map((column) => column.key));

// 链接优先：带 hide / cols / widths 就以链接为准；没带就沿用本机记住的
const storedView: ColumnView = {
  hidden: readPersisted<string[]>(columnStorage, COLUMN_STORAGE_KEY, 1, isKeyList) ?? [],
  order: readPersisted<string[]>(columnStorage, COLUMN_ORDER_KEY, 1, isKeyList) ?? [],
  widths:
    readPersisted<Record<string, number>>(columnStorage, COLUMN_WIDTH_KEY, 1, isWidthMap) ?? {},
};
const initialView: ColumnView = readColumnView(route.query, columnKeys.value) ?? {
  hidden: storedView.hidden,
  order: normalizeColumnOrder(storedView.order, columnKeys.value),
  widths: storedView.widths,
  group: '',
};
const hiddenColumns = ref<string[]>(initialView.hidden);
const columnOrder = ref<string[]>(initialView.order);
const columnWidths = ref<Record<string, number>>(initialView.widths);
// 按哪一列分组：空串是不分组。它跟列设置一起进出链接与账号偏好（同一屏长什么样）
const groupBy = ref(initialView.group ?? '');
// 收起来的那几块：只活在这一屏里，不进链接——「我先收起来看看」不是要分享的状态
const collapsedGroups = ref<string[]>([]);
// 能当分组轴的列：由 spec 里标了 group 的字段决定，页面不写死列名
const groupableColumns = computed(() => allColumns.value.filter((column) => column.groupable));
const visibleColumns = computed(() =>
  allColumns.value.filter((column) => !hiddenColumns.value.includes(column.key)),
);

// 当前的列设置 → URL 参数；全默认时是空对象，链接保持干净
function viewQuery(): Record<string, string> {
  return toColumnViewQuery(
    {
      hidden: hiddenColumns.value,
      order: columnOrder.value,
      widths: columnWidths.value,
      group: groupBy.value,
    },
    columnKeys.value,
  );
}

function applyColumnView(view: ColumnView) {
  if (toQueryString(toColumnViewQuery(view, columnKeys.value)) === toQueryString(viewQuery()))
    return;
  hiddenColumns.value = view.hidden;
  columnOrder.value = view.order;
  columnWidths.value = view.widths;
  groupBy.value = view.group ?? '';
}

// 换分组轴：收起过的块一律展开——换了轴，那些键已经不是同一块了
function setGroup(key: string) {
  if (groupBy.value === key) return;
  groupBy.value = key;
  collapsedGroups.value = [];
  rememberView();
}

function toggleGroup(key: string, collapsed: boolean) {
  collapsedGroups.value = collapsed
    ? [...collapsedGroups.value, key]
    : collapsedGroups.value.filter((item) => item !== key);
}

/*
 * 列设置跟着账号走：链接 > 远端（按登录用户）> 本机存储 > 默认。
 * 本机存储还在（没登录/没后端时它就是唯一的落点），远端只负责跨设备一致。
 */
const COLUMN_VIEW_KEY = columnViewPreferenceKey('tickets');
// 用户手动改过就别让晚到的远端值盖掉（网络慢时也以手上这次为准）
let viewTouched = false;

async function loadRemoteView() {
  // 链接带了视图参数就是链接为准，别拿账号上的旧值盖掉别人分享的那张表
  if (readColumnView(route.query, columnKeys.value)) return;
  const view = toColumnView(await readRemotePreference(COLUMN_VIEW_KEY, 1), columnKeys.value);
  if (view && !viewTouched) applyColumnView(view);
}

// 面板底部的同步状态：只在真正动作之后出现，进页面就挂一句话是噪音
const columnHint = ref('');

// 改列设置：本机照旧写，再顺手同步到账号上；同步失败只丢这次同步，界面照旧
function rememberView() {
  viewTouched = true;
  void writeRemotePreference(COLUMN_VIEW_KEY, 1, {
    hidden: hiddenColumns.value,
    order: columnOrder.value,
    widths: columnWidths.value,
    // 分组也记在账号上：换台机器打开，同一屏还是按同一列切着
    group: groupBy.value,
  }).then((synced) => {
    // 没配后端、没登录、接口挂了：对用户都是同一件事——这份设置只活在这台机器上
    columnHint.value = synced ? '已同步到账号' : '仅保存在本机';
  });
}

// 恢复默认：本机三键与远端一起清，再套回默认视图（URL 上的 hide / cols / widths 随之消失）
async function resetColumnView() {
  viewTouched = true;
  clearPersisted(columnStorage, COLUMN_STORAGE_KEY);
  clearPersisted(columnStorage, COLUMN_ORDER_KEY);
  clearPersisted(columnStorage, COLUMN_WIDTH_KEY);
  const remoteCleared = await clearRemotePreference(COLUMN_VIEW_KEY);
  columnHint.value = remoteCleared ? '恢复默认 · 账号已同步' : '恢复默认 · 仅本机';
  applyColumnView({
    hidden: [],
    order: normalizeColumnOrder([], columnKeys.value),
    widths: {},
    group: '',
  });
}

// 挂载即拉一次：远端存过就换成那组列，没存过就保持本机
void loadRemoteView();

function toggleColumn(key: string) {
  const hiding = !hiddenColumns.value.includes(key);
  if (hiding && visibleColumns.value.length <= 1) return;
  hiddenColumns.value = hiding
    ? [...hiddenColumns.value, key]
    : hiddenColumns.value.filter((item) => item !== key);
  writePersisted(columnStorage, COLUMN_STORAGE_KEY, 1, hiddenColumns.value);
  rememberView();
}

function moveColumn(key: string, offset: -1 | 1) {
  // 换的是「看得见的邻居」：藏起来的列不参与调序，否则点了箭头画面不动
  const visibleKeys = columnOrder.value.filter((item) => !hiddenColumns.value.includes(item));
  const from = visibleKeys.indexOf(key);
  const target = visibleKeys[from + offset];
  if (from < 0 || !target) return;
  const next = [...columnOrder.value];
  next[next.indexOf(key)] = target;
  next[next.indexOf(target)] = key;
  columnOrder.value = next;
  writePersisted(columnStorage, COLUMN_ORDER_KEY, 1, next);
  rememberView();
}

function resizeColumn(key: string, width: number) {
  columnWidths.value = { ...columnWidths.value, [key]: width };
  writePersisted(columnStorage, COLUMN_WIDTH_KEY, 1, columnWidths.value);
  rememberView();
}

// 列设置一改就写回链接：同一张表分享出去，别人打开看到的是同一组列、列宽与分组
watch(
  [hiddenColumns, columnOrder, columnWidths, groupBy],
  () => {
    const query = { ...toTicketUrlQuery(urlStateOf(snapshot.value)), ...viewQuery() };
    if (router.resolve({ query }).fullPath === route.fullPath) return;
    void router.replace({ query });
  },
  { deep: true },
);

/*
 * 视图：把「眼前这一屏」存成一段查询串，按账号同步。
 * 查询串本身已经带着筛选、排序和列设置，所以应用视图就是换一条链接。
 */
const VIEWS_KEY = TICKET_VIEW_PREF_KEY;
// 视图比较不看页码（存的时候也去掉）：同一组条件翻到第 3 页仍然算同一条视图
function normalizeSearch(search: string): string {
  const query = new URLSearchParams(search);
  query.delete('page');
  const keys = [...new Set(query.keys())].sort();
  return keys
    .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(query.get(key) ?? ''))
    .join('&');
}
const views = ref<TicketView[]>([]);
const viewHint = ref('');
const currentSearch = computed(() => normalizeSearch(route.fullPath.split('?')[1] ?? ''));
const activeView = computed(() =>
  views.value.find((view) => normalizeSearch(view.search) === currentSearch.value),
);
// 存视图时输入框的默认名：store 不是响应式的，所以跟着 URL（currentSearch）和语言重算
const defaultViewName = computed(() => {
  // t 是闭包、computed 认不出它依赖语言，显式读一下 locale
  void currentSearch.value;
  void locale.value;
  return describeTicketFilter(store.get().filter, t);
});

void readRemotePreference(VIEWS_KEY, TICKET_VIEW_PREF_VERSION).then((raw) => {
  views.value = parseTicketViews(raw);
});

/*
 * 共享视图：这个集合大家都能看见的那一份，存在集合级偏好里（端点与个人偏好不同）。
 * 读只要登录，写要集合写权限——没有权限就照实说「共享失败」，不假装发布成功。
 */
const sharedViews = ref<TicketSharedView[]>([]);
// 自己那条视图命中当前筛选时先算自己的：自己发布出去的视图不该被当成「只能套用」的共享条
const activeSharedView = computed(() =>
  activeView.value
    ? undefined
    : sharedViews.value.find((view) => normalizeSearch(view.search) === currentSearch.value),
);
// 只说「同事共享」太含糊：知道是谁就点名，不知道才退回那句通用说明
const sharedHintText = computed(() =>
  activeSharedView.value?.ownerName
    ? t('tickets.ui.sharedBy', { name: activeSharedView.value.ownerName })
    : t('tickets.ui.sharedHint'),
);

function loadSharedViews() {
  const viewerId = auth.value.user?.id ?? '';
  void readSharedPreference(VIEWS_KEY, TICKET_VIEW_PREF_VERSION).then((raw) => {
    sharedViews.value = parseTicketSharedViews(raw, viewerId);
  });
}
loadSharedViews();

/*
 * 发布 / 取消共享都按条写，带 If-Match（CAS）：共享区是所有人共用的一张表。
 * 从前是「读远端 → 只动我这条 → 整份写回」，版本比较在前端：
 * 两个人同时发布**不同的**两条时，各自手里那份都不含对方那条，后写的把对方抹掉，双方都以为成功。
 * 现在比较与写入由服务端在同一个请求里完成 —— 我输了就拿到 409，连同他那一条。
 */
interface SharedConflictState {
  /** 哪一条视图（服务端没给名字就用本地那个） */
  label: string;
  /** 谁、什么时候改的；这条已经被撤掉时是空串 */
  meta: string;
  /** 服务端现在的版本号：点「覆盖 / 照样撤」时拿它重发 */
  rev: number;
  /** 别人把这条撤掉了，而不是改成了新版 */
  gone: boolean;
  /** 我刚才想干的是发布还是撤回：两件事撞车后的说法不一样 */
  intent: 'publish' | 'unpublish';
}

const sharedConflict = ref<SharedConflictState | null>(null);
const sharedConflictId = ref('');
const sharedConflictBusy = ref(false);

const sharedConflictTexts = computed(() => {
  const state = sharedConflict.value;
  const gone = state?.gone === true;
  // 撤回撞车不该说「覆盖会把他的改动盖掉」：我要的是撤掉，按钮也就不能叫「用我这版覆盖」
  const unshare = state?.intent === 'unpublish';
  return {
    title: t(`tickets.ui.${gone ? 'viewCasGoneTitle' : 'viewCasTitle'}`),
    hint: t(
      `tickets.ui.${gone ? 'viewCasGoneHint' : unshare ? 'viewCasUnshareHint' : 'viewCasHint'}`,
    ),
    keepMine: t(`tickets.ui.${unshare ? 'viewCasUnshareAnyway' : 'viewCasKeepMine'}`),
    keeping: t('tickets.ui.viewCasKeeping'),
    discard: t('tickets.ui.viewCasDiscard'),
  };
});

/** 就地记下这次撞车，并把共享区刷成他那版：放弃时屏幕上得是他改后的样子 */
function raiseSharedConflict(
  id: string,
  label: string,
  rev: number,
  row: unknown,
  intent: 'publish' | 'unpublish',
) {
  const info = readConflictRow(row);
  sharedConflictId.value = id;
  sharedConflict.value = {
    label: info.name || label,
    meta: info.gone ? '' : [info.ownerName, info.at].filter(Boolean).join(' · '),
    rev,
    gone: info.gone,
    intent,
  };
  viewHint.value = '';
  loadSharedViews();
}

const sharedViewPayload = (view: TicketView) => ({
  name: view.name,
  search: view.search,
  pinned: view.pinned,
});

async function publishView(id: string) {
  const view = views.value.find((item) => item.id === id);
  if (!view) return;
  const known = sharedViews.value.find((item) => item.id === id);
  const outcome = await writeSharedView(
    VIEWS_KEY,
    TICKET_VIEW_PREF_VERSION,
    id,
    sharedViewPayload(view),
    known?.rev ?? 0,
  );
  if (outcome.ok) {
    sharedConflict.value = null;
    viewHint.value = t('tickets.ui.sharedOn');
    loadSharedViews();
    return;
  }
  if (outcome.conflict) {
    raiseSharedConflict(id, view.name, outcome.conflict.rev, outcome.conflict.row, 'publish');
    return;
  }
  viewHint.value = t('tickets.ui.sharedFail');
}

async function unpublishView(id: string) {
  const known = sharedViews.value.find((item) => item.id === id);
  const outcome = await deleteSharedView(VIEWS_KEY, id, known?.rev ?? 0);
  if (outcome.ok) {
    sharedConflict.value = null;
    viewHint.value = t('tickets.ui.sharedOff');
    loadSharedViews();
    return;
  }
  if (outcome.conflict) {
    raiseSharedConflict(
      id,
      known?.name ?? '',
      outcome.conflict.rev,
      outcome.conflict.row,
      'unpublish',
    );
    return;
  }
  viewHint.value = t('tickets.ui.sharedFail');
}

/**
 * 撞车之后仍然照我的意思办：拿 409 给的 rev 再发一次。
 * 这是明确的二次决定 —— 发布撞车就是「用我这版覆盖」，撤回撞车就是「照样撤掉」。
 */
async function keepMySharedVersion() {
  const id = sharedConflictId.value;
  const view = views.value.find((item) => item.id === id);
  if (!id || !view) {
    sharedConflict.value = null;
    return;
  }
  const intent = sharedConflict.value?.intent ?? 'publish';
  const rev = sharedConflict.value?.rev ?? 0;
  sharedConflictBusy.value = true;
  const outcome =
    intent === 'unpublish'
      ? await deleteSharedView(VIEWS_KEY, id, rev)
      : await writeSharedView(
          VIEWS_KEY,
          TICKET_VIEW_PREF_VERSION,
          id,
          sharedViewPayload(view),
          rev,
        );
  sharedConflictBusy.value = false;
  if (outcome.ok) {
    sharedConflict.value = null;
    viewHint.value = t(`tickets.ui.${intent === 'unpublish' ? 'sharedOff' : 'sharedOn'}`);
    loadSharedViews();
    return;
  }
  if (outcome.conflict) {
    raiseSharedConflict(id, view.name, outcome.conflict.rev, outcome.conflict.row, intent);
    return;
  }
  viewHint.value = t('tickets.ui.sharedFail');
}

/** 放弃：不写，收起提示条，屏幕上是刚刷下来的他那版 */
function dropSharedConflict() {
  sharedConflict.value = null;
  viewHint.value = t('tickets.ui.viewCasDropped');
}

function persistViews(next: TicketView[]) {
  views.value = next;
  void writeRemotePreference(VIEWS_KEY, TICKET_VIEW_PREF_VERSION, next).then((synced) => {
    viewHint.value = synced ? '视图已同步到账号' : '视图这次只存在本页，未同步到账号';
  });
}

// 存当前这屏：默认名按筛选拼，用户改了就用改的；同名就覆盖旧的
function saveView(name?: string) {
  const nextName = (name ?? '').trim() || describeTicketFilter(store.get().filter, t);
  const existing = views.value.find((view) => view.name === nextName);
  persistViews(
    upsertTicketView(views.value, {
      id: existing?.id ?? 'view-' + String(Date.now()),
      name: nextName,
      search: currentSearch.value,
      // 同名覆盖时不把置顶状态丢掉：存一次等于更新这条视图，不是新建
      pinned: existing?.pinned ?? false,
    }),
  );
}

// 改名：只换名字、顺序不动；空名 / 超长 / 撞名由领域层原样退回
function renameView(id: string, name: string) {
  persistViews(renameTicketView(views.value, id, name));
}

// 置顶：置顶的排前面、组内顺序不动；跟着账号同步
function pinView(id: string, pinned: boolean) {
  persistViews(pinTicketView(views.value, id, pinned));
}

// 挪一位：到边界不动，顺序按账号同步
function moveView(id: string, offset: number) {
  persistViews(moveTicketView(views.value, id, offset));
}

function applyView(id: string) {
  const view = views.value.find((item) => item.id === id);
  if (!view) return;
  void router.replace({ query: Object.fromEntries(new URLSearchParams(view.search)) });
}

function removeView() {
  if (!activeView.value) return;
  persistViews(removeTicketView(views.value, activeView.value.id));
}

/*
 * 多选与导出：勾选状态留在页面（列表组件只回传主键），跨页也能攒；
 * 批量删除按主键走一次请求（本页以外的选中行同样生效），导出直接借列定义的表头与取值函数；
 * 改筛选条件会清空选择——选中的行已经不在结果里，留着只会删错人。
 */
const selectedKeys = ref<string[]>([]);
const batchActions = computed<ListBatchAction[]>(() =>
  canWrite.value
    ? [
        {
          key: 'delete',
          label: t('tickets.ui.batchDelete'),
          theme: 'danger',
          variant: 'outline',
          confirm: (count) => t('tickets.ui.batchDeleteConfirm', { count }),
        },
        // 只开放枚举字段：一次批量把人名、工时也改掉，后果比改错状态严重
        {
          key: 'batch-edit',
          label: t('tickets.ui.batchEdit'),
          variant: 'outline',
        },
      ]
    : [],
);

async function onBatchAction(key: string, rows: TicketItem[], keys: string[]) {
  if (!canWrite.value) return;
  if (key !== 'delete' && key !== 'batch-edit') return;
  // 勾选跨页也能攒，所以按主键办；一次批量请求，后端没有批量接口时 store 自己退回逐条
  const ids = keys.length > 0 ? [...keys] : rows.map((row) => row.id);
  if (key === 'batch-edit') {
    batchTargets.value = ids;
    batchError.value = '';
    resetBatchDrafts();
    batchVisible.value = true;
    return;
  }
  const ok = await store.removeTickets(ids);
  if (ok) {
    selectedKeys.value = [];
    // 批量删除一次动好几条：改完立刻报条数，人不用回表里数少了几个
    pushToast(t('tickets.ui.batchDeleted', { count: ids.length }));
  }
}

/*
 * 批量改：只开放枚举字段，一次能挑好几个字段各给一个值，落库仍然是一次 PATCH；
 * 成功才清空勾选，失败把错误留在弹层里，方便改完重试。
 */
const batchVisible = ref(false);
const batchSaving = ref(false);
const batchError = ref('');
const batchTargets = ref<string[]>([]);
const batchFields = computed(() => [
  {
    key: 'priority',
    label: t('tickets.field.priority'),
    options: TICKET_PRIORITY_OPTIONS,
    text: (value: string) => t('tickets.enum.priority.' + value),
  },
  {
    key: 'status',
    label: t('tickets.field.status'),
    options: TICKET_STATUS_OPTIONS,
    text: (value: string) => t('tickets.enum.status.' + value),
  },
]);

// 「改动清单」：一行一个字段 + 一个值，默认一行，还能再加 —— 同一批里「优先级和状态一起改」
// 是真需求，逼人开两次弹层只会让第二次忘掉第一次的勾选。
interface BatchDraft {
  key: string;
  value: string;
}

const batchDrafts = ref<BatchDraft[]>([]);

function batchFieldOf(key: string) {
  return batchFields.value.find((item) => item.key === key);
}

// 字段名与取值文案都从这里取，切语言时整块跟着换
function batchFieldLabel(key: string): string {
  return batchFieldOf(key)?.label ?? key;
}

function batchChoicesOf(key: string): string[] {
  const field = batchFieldOf(key);
  return field ? field.options.map((option) => option.value) : [];
}

function batchTextOf(key: string): (value: string) => string {
  const field = batchFieldOf(key);
  return field ? field.text : (value: string) => value;
}

// 打开弹层时重置成「第一个字段 + 它的第一档」：上一次改到一半的残留不该跟着进来
function resetBatchDrafts() {
  const first = batchFields.value[0];
  batchDrafts.value = first ? [{ key: first.key, value: batchChoicesOf(first.key)[0] ?? '' }] : [];
}

// 这一行能选哪些字段：没被别的行占用的（同一个字段在一批里改两个值没有意义）
function batchDraftFieldKeys(index: number): string[] {
  const taken = new Set(
    batchDrafts.value.filter((_, at) => at !== index).map((draft) => draft.key),
  );
  return batchFields.value.filter((field) => !taken.has(field.key)).map((field) => field.key);
}

function batchDraftChoices(index: number): string[] {
  return batchChoicesOf(batchDrafts.value[index]?.key ?? '');
}

function batchDraftText(index: number): (value: string) => string {
  return batchTextOf(batchDrafts.value[index]?.key ?? '');
}

// 换字段就把值落到那一档的第一项：不然「改成」还挂着上一个字段的值，看着像已选好
function pickBatchDraftField(index: number, key: string) {
  const draft = batchDrafts.value[index];
  if (!draft) return;
  draft.key = key;
  draft.value = batchChoicesOf(key)[0] ?? '';
}

function pickBatchDraftValue(index: number, value: string) {
  const draft = batchDrafts.value[index];
  if (draft) draft.value = value;
}

function addBatchDraft() {
  const taken = new Set(batchDrafts.value.map((draft) => draft.key));
  const next = batchFields.value.find((field) => !taken.has(field.key));
  if (!next) return;
  batchDrafts.value.push({ key: next.key, value: batchChoicesOf(next.key)[0] ?? '' });
}

function removeBatchDraft(index: number) {
  // 至少留一行：清单空了，这个弹层就没有可确认的东西了
  if (batchDrafts.value.length > 1) batchDrafts.value.splice(index, 1);
}

/*
 * 撤回这一批：把每条改回它原来的取值。抄旧值必须发生在发请求之前，
 * 而且只有「本页看得见的那几条」抄得到 —— 跨页选中的行不在手上。
 */
interface BatchUndoRow {
  id: string;
  updatedAt: string;
  patch: Record<string, string>;
}

// 一批待撤回的改动：改了哪几个字段、每条原来的值是什么
interface BatchUndoState {
  changes: BatchDraft[];
  /** 服务端那张操作单的编号：有它就让服务端去退，换台电脑也撤得动 */
  batchId?: string;
  rows: BatchUndoRow[];
}

/*
 * 撤回窗口跟着标签页走：刷新之后还该撤得动，关掉这一页就该忘掉。
 * 落 sessionStorage 而不是 localStorage ——「半小时后回来还能撤」不是这里的承诺；
 * 也不跨标签页共享，一个窗口里撤的东西不该从另一个窗口点。
 */
const BATCH_UNDO_KEY = 'tds-batch-undo:tickets';
const BATCH_UNDO_VERSION = 1;

function undoWindow(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // 隐私模式禁用了 storage：没有窗口就等于不提供撤回，不影响改
    return null;
  }
}

// 读回来的东西要验一遍结构：手改过的、老版本的，一律当没存过
function isBatchUndoState(value: unknown): value is BatchUndoState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Record<string, unknown>;
  if (!Array.isArray(state.changes) || !Array.isArray(state.rows)) return false;
  if (state.changes.length === 0 || state.rows.length === 0) return false;
  if (state.batchId !== undefined && typeof state.batchId !== 'string') return false;
  return state.rows.every((row) => {
    if (typeof row !== 'object' || row === null) return false;
    const one = row as Record<string, unknown>;
    return (
      typeof one.id === 'string' &&
      typeof one.updatedAt === 'string' &&
      typeof one.patch === 'object' &&
      one.patch !== null
    );
  });
}

const batchUndo = ref<BatchUndoState | null>(
  readPersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, isBatchUndoState),
);
const batchUndoing = ref(false);

// 一改就落盘、一撤或一点「知道了」就擦掉：窗口期里刷新不会把「还能撤」弄丢
function rememberBatchUndo(next: BatchUndoState | null) {
  batchUndo.value = next;
  if (next) writePersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, next);
  else clearPersisted(undoWindow(), BATCH_UNDO_KEY);
}

function undoRowsFor(ids: string[], changes: BatchDraft[]): BatchUndoRow[] {
  const out: BatchUndoRow[] = [];
  for (const row of snapshot.value.result.rows) {
    if (!ids.includes(row.id)) continue;
    const patch: Record<string, string> = {};
    for (const change of changes) {
      patch[change.key] = String((row as unknown as Record<string, unknown>)[change.key] ?? '');
    }
    out.push({ id: row.id, updatedAt: row.updatedAt, patch });
  }
  return out;
}

// 标题跟着清单走：一个字段就说字段名，好几个就说条数
const batchHeaderText = computed(() => {
  if (batchDrafts.value.length === 1) {
    return t('tickets.ui.batchHeader', {
      label: batchFieldLabel(batchDrafts.value[0]?.key ?? ''),
    });
  }
  return t('tickets.ui.batchHeaderMany', { count: batchDrafts.value.length });
});

async function applyBatchPatch() {
  if (batchDrafts.value.length === 0) {
    batchError.value = t('tickets.ui.batchPickValue');
    return;
  }
  // 有任何一行没选值就整批不动：改一半比不改更难查
  if (batchDrafts.value.some((draft) => draft.value === '')) {
    batchError.value = t('tickets.ui.batchPickValue');
    return;
  }
  const patch: Record<string, string> = {};
  for (const draft of batchDrafts.value) patch[draft.key] = draft.value;
  // 改之前把每条这一版的旧值抄下来：本地没有服务端回执时还得靠它
  const snapshotRows = undoRowsFor(batchTargets.value, batchDrafts.value);
  batchSaving.value = true;
  batchError.value = '';
  const ok = await store.patchTickets(batchTargets.value, patch as TicketBatchPatch);
  // 服务端把「谁改的、每条改前改后」记成一张操作单，改完立刻取走：有它就能跨设备撤
  const receipt = takeTicketBatch();
  batchSaving.value = false;
  if (!ok) {
    batchError.value = store.get().error ?? t('tickets.ui.batchFailed');
    return;
  }
  batchVisible.value = false;
  selectedKeys.value = [];
  // 优先用服务端的操作单；老后端不回执、或跨页选中的行本地抄不到旧值，就退回老规矩
  rememberBatchUndo(
    receipt
      ? {
          batchId: receipt.id,
          changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
          rows: receipt.rows.map((row) => ({
            id: row.id,
            updatedAt: row.updatedAt,
            patch: row.before,
          })),
        }
      : snapshotRows.length === batchTargets.value.length
        ? { changes: batchDrafts.value.map((draft) => ({ ...draft })), rows: snapshotRows }
        : null,
  );
  pushToast(t('tickets.ui.batchUpdated', { count: batchTargets.value.length }));
}

/*
 * 批量改的撤回：刚改完的那一批，可以整批退回去。
 * 撤的方式是逐条单条 PATCH 并把当时那一版 updatedAt 带上 —— 期间被人改过的那条会被 409 拦住，
 * 不动它，最后报「撤了几条、几条被人改过」。批量接口没有反向语义，只有单条带版本才退得安全。
 */
async function undoBatch() {
  const undo = batchUndo.value;
  if (!undo || batchUndoing.value) return;
  batchUndoing.value = true;
  // 有服务端操作单就让它退：它按每条「当前值是否还等于当时改成的值」逐行比对，
  // 前端不用一条条 GET + PATCH，换台电脑也退得动
  if (undo.batchId) {
    try {
      const result = await undoTicketBatch(undo.batchId);
      batchUndoing.value = false;
      rememberBatchUndo(null);
      await store.refresh();
      pushToast(
        result.skipped === 0
          ? t('tickets.ui.batchUndoDone', { count: result.reverted })
          : t('tickets.ui.batchUndoPartial', {
              done: result.reverted,
              skipped: result.skipped,
            }),
      );
    } catch (error) {
      batchUndoing.value = false;
      // 单子过期、已经被撤过、或者网络断：回执留着，人点「知道了」就行，别悄悄清掉
      pushToast(
        t('tickets.ui.batchUndoFailed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    return;
  }
  let done = 0;
  let skipped = 0;
  for (const row of undo.rows) {
    // 逐条问一下现在这一版是哪个：批量改完的行可能已经不在当前筛选里（状态一改就走了），
    // 拿不到最新版本就没法安全地退，只能跳过
    let now: TicketItem | null = null;
    try {
      now = await getTicket(row.id);
    } catch {
      now = null;
    }
    // 只看我们改过的那几个字段：还等于我们改成的值，才说明这段时间没人动过它
    const untouched =
      now !== null &&
      undo.changes.every(
        (change) =>
          String((now as unknown as Record<string, unknown>)[change.key] ?? '') === change.value,
      );
    if (!now || !untouched) {
      // 别人改过、或这条已经不在了：不动它，别把别人的改动盖回去
      skipped += 1;
      continue;
    }
    try {
      await patchTicket(row.id, row.patch as TicketPatch, now.updatedAt);
      done += 1;
    } catch {
      skipped += 1;
    }
  }
  batchUndoing.value = false;
  // 撤完了就把窗口关掉：这批已经退回去，再点一次没有意义
  rememberBatchUndo(null);
  await store.refresh();
  pushToast(
    skipped === 0
      ? t('tickets.ui.batchUndoDone', { count: done })
      : t('tickets.ui.batchUndoPartial', { done, skipped }),
  );
}

/*
 * 换台电脑、关过标签页再进来：本地 sessionStorage 里没有回执，但服务端还记着我刚改的那一批。
 * 只补一句回执，不自动改数据 —— 撤不撤还是人点。
 */
async function restoreBatchUndo() {
  if (batchUndo.value || !hasApiBackend()) return;
  const receipt = await latestTicketBatch();
  if (!receipt) return;
  rememberBatchUndo({
    batchId: receipt.id,
    changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
    rows: receipt.rows.map((row) => ({ id: row.id, updatedAt: row.updatedAt, patch: row.before })),
  });
}

// 进页面就问一次：本地没记住回执时，靠服务端那张「刚改完的单子」把入口找回来
void restoreBatchUndo();

// 清单里的几行拼成一句人话：字段名与取值都走字典，切语言时这句也跟着变
const batchUndoSummary = computed(() =>
  (batchUndo.value?.changes ?? [])
    .map((change) => batchFieldLabel(change.key) + ' ' + batchTextOf(change.key)(change.value))
    .join('、'),
);

/*
 * 操作单历史：右抽屉里列出「我刚改过什么」——哪一批、改了几条、把哪几列改成了什么、
 * 还能不能退。这是回执之外的第二个入口：回执只讲「刚改的那一批」，回执关掉之后就靠这里翻。
 * 数据每次都现拉：单子会过期、会被别处撤掉，缓存一份只会让人对着旧状态点。
 */
const batchHistoryOpen = ref(false);
const batchHistoryLoading = ref(false);
const batchHistoryRows = ref<TicketBatchSummary[]>([]);
const batchHistoryUndoing = ref('');

// 抽屉里的文案全走字典：组件本身不认语言，切语言时这边重新求值
const batchHistoryTexts = computed(() => ({
  title: t('tickets.ui.batchHistoryTitle'),
  hint: t('tickets.ui.batchHistoryHint'),
  empty: t('tickets.ui.batchHistoryEmpty'),
  close: t('tickets.ui.batchHistoryClose'),
  undo: t('tickets.ui.batchUndo'),
  undoing: t('tickets.ui.batchUndoing'),
  reverted: t('tickets.ui.batchHistoryReverted'),
  expired: t('tickets.ui.batchHistoryExpired'),
  count: t('tickets.ui.batchHistoryCount'),
}));

async function loadBatchHistory() {
  batchHistoryLoading.value = true;
  batchHistoryRows.value = await fetchTicketBatches();
  batchHistoryLoading.value = false;
}

async function openBatchHistory() {
  batchHistoryOpen.value = true;
  await loadBatchHistory();
}

// 一行一张单子：字段名与取值都翻成人话，与回执条同一套写法
const batchHistoryEntries = computed<BatchHistoryEntry[]>(() =>
  batchHistoryRows.value.map((one) => ({
    id: one.id,
    createdAt: one.createdAt,
    count: one.count,
    changes: one.changes.map((change) => ({
      label: batchFieldLabel(change.key),
      value: batchTextOf(change.key)(change.value),
    })),
    rowIds: one.rowIds,
    reverted: one.reverted,
    expired: one.expired,
  })),
);

/** 从历史里撤一张：与回执条那条走同一个接口，撤完把列表和抽屉一起刷新 */
async function undoBatchFromHistory(id: string) {
  if (batchHistoryUndoing.value !== '') return;
  batchHistoryUndoing.value = id;
  try {
    const result = await undoTicketBatch(id);
    // 撤的就是回执条上那一批：回执也该收起来了，别让人再点一次
    if (batchUndo.value?.batchId === id) rememberBatchUndo(null);
    await store.refresh();
    await loadBatchHistory();
    pushToast(
      result.skipped === 0
        ? t('tickets.ui.batchUndoDone', { count: result.reverted })
        : t('tickets.ui.batchUndoPartial', {
            done: result.reverted,
            skipped: result.skipped,
          }),
    );
  } catch (error) {
    // 单子过期、已经被撤过、或网络断：抽屉留着，人看得到原因
    pushToast(
      t('tickets.ui.batchUndoFailed', {
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
  } finally {
    batchHistoryUndoing.value = '';
  }
}

/*
 * 整屏预置：把这一屏（筛选、关键字、页码、排序、列显示/顺序/宽度）打成一段可粘贴的 JSON。
 * 不生成站内链接 —— 换个环境（5173 / 5180 / 线上）就点不开；查询串与环境无关，
 * 谁在哪台机器上粘都能落到自己那一份后端上。粘贴侧整段交给路由，页面本来就从 URL 读状态。
 */
const presetVisible = ref(false);
const presetText = ref('');
const presetError = ref('');

async function copyScreenPreset() {
  const preset = buildScreenPreset(window.location.search);
  if (!preset) {
    pushToast(t('tickets.ui.presetEmpty'));
    return;
  }
  const text = serializeScreenPreset(preset);
  if (await copyText(text)) {
    pushToast(t('tickets.ui.presetCopied'));
    return;
  }
  // 剪贴板不可用（内网 http、权限被拒、远程桌面）：把这一段摆出来让人自己选走
  presetText.value = text;
  presetError.value = '';
  presetVisible.value = true;
}

function openPresetPaste() {
  presetText.value = '';
  presetError.value = '';
  presetVisible.value = true;
}

function applyScreenPreset() {
  const preset = parseScreenPreset(presetText.value);
  if (!preset) {
    presetError.value = t('tickets.ui.presetInvalid');
    return;
  }
  presetVisible.value = false;
  // 直接拼串：重复键（多选筛选）原样保留，交给页面自己的 URL 解析
  void router.replace(`${route.path}?${preset.query}`);
  pushToast(t('tickets.ui.presetApplied'));
}

// 导出的是「当前筛选下的全部」：本地直接筛，远端由 store 按 100 条翻页拉全
const exportHint = ref('');
// 后台任务慢，得让人看得见它在动、也能停下：这两个状态只在导出这段时间里有意义
const exporting = ref(false);
const exportCancelled = ref(false);

function cancelExport() {
  // 只是立个旗子：真正的 DELETE 由正在轮询的这次导出顺手发，页面不用两处都管任务 id
  exportCancelled.value = true;
  exportHint.value = '正在取消…';
}

async function exportCsv() {
  exporting.value = true;
  exportCancelled.value = false;
  try {
    await runExport();
  } finally {
    exporting.value = false;
  }
}

async function runExport() {
  // 后台任务要等一会儿才出文件：先给一句「正在导出」，不然点了像没反应
  exportHint.value = '正在导出…';
  // 有后端就先让后端出文件：列与顺序跟着屏幕走，选中行也一起交过去
  const columns = visibleColumns.value.map((column) => ({
    key: column.key,
    label: column.label,
  }));
  // 页面追加的派生列服务端不认识：只要屏幕上还留着这种列，就整份留在本地拼
  const allServerKnown = visibleColumns.value.every((column) => SPEC_COLUMN_KEYS.has(column.key));
  if (allServerKnown && hasApiBackend()) {
    const text = await store.exportCsv(columns, [...selectedKeys.value], {
      onProgress: (progress) => {
        exportHint.value = `正在导出… ${progress.processed} / ${progress.total}`;
      },
      shouldCancel: () => exportCancelled.value,
    });
    if (text) {
      exportHint.value = '';
      downloadCsv(`tickets-${csvStamp()}.csv`, text);
      return;
    }
    // 人按了取消，任务也让服务端停了：这时候悄悄退到本地拼一份，等于取消没生效
    if (exportCancelled.value) {
      exportHint.value = '已取消导出';
      return;
    }
  }
  let rows: TicketItem[];
  try {
    rows = await store.exportRows();
  } catch (cause) {
    exportHint.value = cause instanceof Error ? cause.message : '导出失败，请稍后重试';
    return;
  }
  // 本地这条路没在等后台，先把「正在导出」收掉，后面的提示按实际情况写
  exportHint.value = '';
  // 服务端导出不分页、也不受前端上限约束；只有本地分页兜底时才可能截断
  if (!hasApiBackend() && rows.length >= TICKET_EXPORT_LIMIT) {
    exportHint.value = `超过 2000 条，只导出了前 2000 条，请缩小筛选范围`;
  }
  // 派生列（手写层加的「工时档」这种）服务端不认识，文件只能在本地拼：得说清楚是谁出的
  const localOnly = visibleColumns.value.filter((column) => !SPEC_COLUMN_KEYS.has(column.key));
  if (hasApiBackend() && localOnly.length > 0) {
    exportHint.value = `「${localOnly.map((column) => column.label).join('、')}」服务端算不了，这份文件由本地拼出`;
  }
  const picked =
    selectedKeys.value.length > 0
      ? rows.filter((row) => selectedKeys.value.includes(row.id))
      : rows;
  // 导出只按「看得见的列」走：藏起来又出现在文件里，用户会以为导错了表
  const header = visibleColumns.value.map((column) => column.label);
  const body = picked.map((row) =>
    visibleColumns.value.map((column) =>
      column.tag
        ? column.tag(row).text
        : column.text
          ? column.text(row)
          : String((row as unknown as Record<string, unknown>)[column.key] ?? ''),
    ),
  );
  downloadCsv(`tickets-${csvStamp()}.csv`, toCsv([header, ...body]));
}

/*
 * CSV 导入：选文件 → 先在本地把「能导入的」与「有问题的」分开 → 只把能导入的交上去。
 * 校验跑的是与弹层同一套 validate（领域层 parse 里做的）：必填、字数、重名与手工新建一致；
 * 服务端还会再过一遍唯一键与字段权限，拒掉的连行号回来。
 */
const importVisible = ref(false);
const importFileName = ref('');
const importResult = ref<TicketCsvParseResult | null>(null);
const importIssues = ref<{ key: string; line: number; message: string }[]>([]);
const importSaving = ref(false);

function resetImport() {
  importFileName.value = '';
  importResult.value = null;
  importIssues.value = [];
}

function openImport() {
  importVisible.value = true;
  resetImport();
}

function closeImport() {
  importVisible.value = false;
  resetImport();
}

// 一条问题 = 行号 + 句子；句子自己带着字段名（字典里那句），不再拼一遍「字段：」
function toImportIssues(issues: TicketCsvIssue[]) {
  return issues.map((issue, index) => ({
    key: String(issue.line) + '-' + index,
    line: issue.line,
    message: issue.message,
  }));
}

async function pickImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // 清空 value：改完文件再选同一个，change 才会再触发
  input.value = '';
  if (!file) return;
  importFileName.value = file.name;
  const text = await file.text();
  const parsed = parseTicketCsv(text, {
    t,
    // 判重名只拿得到当前页：批内重名这一层自己拦，跨页重名交给服务端 422
    existingNames: snapshot.value.result.rows.map((row) => row.title),
    relations: { customerId: customerIdOptions.value, ccCustomerIds: ccCustomerIdsOptions.value },
  });
  importResult.value = parsed;
  importIssues.value = toImportIssues(parsed.issues);
}

function downloadImportTemplate() {
  downloadCsv(`tickets-template.csv`, ticketImportTemplate(t));
}

async function confirmImport() {
  const parsed = importResult.value;
  if (!parsed || parsed.rows.length === 0) return;
  importSaving.value = true;
  try {
    const receipt = await store.importTickets(
      parsed.rows.map((row) => ({ line: row.line, input: toTicketInput(row.draft) })),
    );
    if (receipt.errors.length > 0) {
      // 部分成功：收下的已经进列表，被拒的那几行留在弹层里 —— 两边的数都不让人猜
      importIssues.value = toImportIssues(receipt.errors);
      importResult.value = { ...parsed, rows: [] };
      pushToast(
        receipt.created.length > 0
          ? t('tickets.ui.importPartial', {
              ok: receipt.created.length,
              bad: receipt.errors.length,
            })
          : t('tickets.ui.importFailed'),
      );
      return;
    }
    pushToast(t('tickets.ui.importDone', { count: receipt.created.length }));
    closeImport();
  } finally {
    importSaving.value = false;
  }
}

function onFilter(key: string, value: string) {
  // 换条件等于换结果集，之前的勾选不再对应眼前的行
  selectedKeys.value = [];
  if (key === 'keyword') store.setKeyword(value);
  else if (key === 'priority') store.setPriority(value as TicketPriorityFilter);
  else if (key === 'status') store.setStatus(value as TicketStatusFilter);

  // 逾期不是字段等值：交给 store 自己认 '1'，脏值在那一层就被挡掉
  else if (key === 'overdue') store.setOverdue(value);
}

function onFilterReset() {
  selectedKeys.value = [];
  store.reset();
}

// 概览条与筛选是同一个状态：点「处理中」那格等于把状态筛成处理中，再点一次退回全部
function onStatSelect(statusKey: string) {
  const on = (store.get().filter.status as string) === statusKey;
  onFilter('status', on ? TICKET_ALL : statusKey);
}

async function onAction(key: string, row: TicketItem) {
  if (!canWrite.value) return;
  if (key === 'edit') openEdit(row);
  else if (key === 'delete') {
    const ok = await store.removeTicket(row.id);
    // 删掉的行不该继续占着勾选，否则批量栏的条数与实际不符
    if (ok) {
      selectedKeys.value = selectedKeys.value.filter((id) => id !== row.id);
      // 删除不可逆，成没成得当面说清：名字取这一行的名称字段
      pushToast(t('tickets.ui.deleted', { name: String(row.title ?? '') }));
    }
  }
}

/*
 * 新建 / 编辑共用同一个弹层（生成的 components/gen/TicketFormDialog.vue）：
 * 页面只管「打开哪一条」和「保存成功后关掉」，字段、草稿与校验都在弹层里。
 */
const dialogVisible = ref(false);
const editing = ref<TicketItem | null>(null);
// 重名检查要排除自己：弹层拿到的名字列表里不该有正在编辑的这条
// 先读一下 snapshot：store 是普通对象，不碰响应式值的话，列表加载完这里也不会重算
const dialogNames = computed(() => {
  void snapshot.value;
  return store.names(editing.value?.id ?? '');
});
const relationOptions = computed<Record<string, FormSelectOption[]>>(() => ({
  customerId: customerIdOptions.value,
  ccCustomerIds: ccCustomerIdsOptions.value,
}));
// 远端写失败时弹层不关：草稿还在，提示在上方，改完可以直接重试
const saving = ref(false);
const saveError = ref('');
// 撞过 409 的那份草稿（覆盖保存用）；不是同一条的冲突不算
const pendingInput = ref<TicketInput | null>(null);
const FORCE_ACTION = computed(() => ({
  label: t('tickets.ui.forceSave'),
  note: t('tickets.ui.forceSaveNote'),
}));
const forceAction = computed(() => (pendingInput.value ? FORCE_ACTION.value : undefined));
// 列表页自带的零碎文案：整包交给组件，切语言时 computed 跟着 t 重算
const listTexts = computed(() => ({
  loading: t('tickets.ui.loading'),
  loadFailed: t('tickets.ui.loadFailed'),
  retry: t('tickets.ui.retry'),
  usedByPrefix: t('tickets.ui.usedByPrefix'),
  selectedCount: t('tickets.ui.selectedCount'),
  clearSelection: t('tickets.ui.clearSelection'),
  columnSettings: t('tickets.ui.columnSettings'),
  moveUp: t('tickets.ui.moveUp'),
  moveDown: t('tickets.ui.moveDown'),
  columnReset: t('tickets.ui.columnReset'),
  columnResize: t('tickets.ui.columnResize'),
  operations: t('tickets.ui.operations'),
  pager: t('tickets.ui.pager'),
  saving: t('tickets.ui.saving'),
  conflict: t('tickets.ui.conflict'),
  conflictTitle: t('tickets.ui.conflictTitle'),
  searchShortcut: t('tickets.ui.searchShortcut'),
  share: t('tickets.ui.share'),
  shareDone: t('tickets.ui.shareDone'),
  shareFail: t('tickets.ui.shareFail'),
  cellEditHint: t('tickets.ui.cellEditHint'),
}));

/*
 * 就地改一格：只改这一行的一个字段，发的是「把这一行原样带回 + 这一格新值」的更新，
 * 与弹层保存同一个接口、同一套乐观锁（带上这行的 updatedAt）。
 * 只读字段原样带回不会被服务端拦（字段级权限只拦「值真的变了」的字段）。
 */
const cellEditing = ref<ListCellEditing | null>(null);
const cellSaving = ref(false);
const cellError = ref<ListCellError | null>(null);

/** 行 → 提交体：把这一行搬成一份输入，再把要改的那一格换掉 */
function cellInputOf(row: TicketItem, key: string, value: string): TicketInput {
  return {
    title: key === 'title' ? value : row.title,
    owner: key === 'owner' ? value : row.owner,
    priority: key === 'priority' ? value : row.priority,
    status: key === 'status' ? value : row.status,
    hours: key === 'hours' ? Number(value) : row.hours,
    dueAt: key === 'dueAt' ? value : row.dueAt,
    customerId: key === 'customerId' ? value : row.customerId,
    ccCustomerIds: key === 'ccCustomerIds' ? value : row.ccCustomerIds,
    note: key === 'note' ? value : row.note,
    attachments: key === 'attachments' ? value : row.attachments,
  } as unknown as TicketInput;
}

function openCellEdit(row: TicketItem, key: string) {
  // 没写权限就不给进：让控件弹出来再报 403，比没有这个动作更糟
  if (!canWrite.value) return;
  cellError.value = null;
  cellEditing.value = { rowKey: rowKey(row), key };
}

function cancelCellEdit() {
  cellEditing.value = null;
  cellError.value = null;
}

async function commitCellEdit(row: TicketItem, key: string, value: string) {
  const cell = cellEditing.value;
  if (!cell || cellSaving.value) return;
  if (value === String((row as unknown as Record<string, unknown>)[key] ?? '')) {
    cancelCellEdit();
    return;
  }
  cellSaving.value = true;
  cellError.value = null;
  const result = await store.updateTicket(row.id, cellInputOf(row, key, value));
  cellSaving.value = false;
  if (!result) {
    const state = store.get();
    // 422：这一格自己的毛病（比如工时超范围），把话挂回格子上
    const mine = state.fieldErrors[key];
    // 409：别人先改了这条，列表已经刷新成最新，这一格也跟着回到他那一版
    const message = mine || state.conflict?.message || state.error || t('tickets.ui.cellFailed');
    cellError.value = { rowKey: cell.rowKey, key, message };
    pushToast(message);
    return;
  }
  cellEditing.value = null;
  pushToast(t('tickets.ui.cellSaved'));
}

/*
 * 「复制链接」：把这一屏的地址（筛选、排序、列设置、页码都在 URL 上）交给剪贴板。
 * 返回复制成功与否，按钮旁边那句回执由组件自己排。
 */
async function shareView(): Promise<boolean> {
  return copyText(window.location.href);
}

function openCreate() {
  if (!canWrite.value) return;
  editing.value = null;
  pendingInput.value = null;
  saveError.value = '';
  dialogVisible.value = true;
}

function openEdit(row: TicketItem) {
  editing.value = row;
  pendingInput.value = null;
  saveError.value = '';
  dialogVisible.value = true;
}

function closeDialog() {
  dialogVisible.value = false;
  editing.value = null;
  pendingInput.value = null;
  saveError.value = '';
}

async function save(input: TicketInput, force = false) {
  if (saving.value) return;
  saving.value = true;
  saveError.value = '';
  const target = editing.value;
  const result = target
    ? force
      ? await store.updateTicket(target.id, pendingInput.value ?? input, { force: true })
      : await store.updateTicket(target.id, input)
    : await store.addTicket(input);
  saving.value = false;

  if (!result) {
    // 409：store 记下了是哪条冲突；把草稿留着，等人决定要不要覆盖
    const conflict = store.get().conflict;
    if (target && conflict && conflict.id === target.id) {
      pendingInput.value = force ? (pendingInput.value ?? input) : input;
      saveError.value = t('tickets.ui.conflictHint');
      return;
    }
    // 422 逐字段都标在输入框下面了，顶部就别再来一句笼统的「保存失败」
    const state = store.get();
    saveError.value =
      state.error || (Object.keys(state.fieldErrors).length > 0 ? '' : t('tickets.ui.saveFailed'));
    return;
  }
  // 成功也得回一句：弹层一关就什么都不说，人分不清是成了还是悄悄失败了
  pushToast(
    t(target ? 'tickets.ui.saved' : 'tickets.ui.created', {
      name: String(input.title ?? ''),
    }),
  );
  closeDialog();
}

// 「仍然保存我的」：用的是撞冲突时的草稿，不是弹层里可能被改过的那份
function saveAnyway(input: TicketInput) {
  void save(pendingInput.value ?? input, true);
}
</script>

<template>
  <ListPage
    :title="t('tickets.title')"
    :subtitle="t('tickets.subtitle')"
    :stats="stats"
    :stats-title="t('tickets.ui.overview')"
    :stat-active="snapshot.filter.status"
    :query="filters"
    :query-title="t('tickets.ui.filters')"
    :filter-reset-label="t('tickets.ui.resetFilters')"
    :list-title="t('tickets.listTitle')"
    :columns="allColumns"
    :summary-row="summaryRow"
    :rows="snapshot.result.rows"
    :row-key="rowKey"
    :actions="allActions"
    :page="snapshot.page"
    :page-size="snapshot.pageSize"
    :page-size-options="TICKET_PAGE_SIZE_OPTIONS"
    :total="snapshot.result.total"
    :status="snapshot.status"
    :error="snapshot.error"
    :error-links="snapshot.errorLinks"
    :empty-text="t('tickets.emptyText')"
    row-clickable
    :conflict-keys="snapshot.conflictIds"
    :saving-keys="snapshot.savingIds"
    selectable
    :selected-keys="selectedKeys"
    :batch-actions="batchActions"
    :sorts="snapshot.sort"
    :hidden-columns="hiddenColumns"
    :column-order="columnOrder"
    :column-widths="columnWidths"
    :column-hint="columnHint"
    :on-share="shareView"
    :texts="listTexts"
    :cell-editing="cellEditing"
    :cell-saving="cellSaving"
    :cell-error="cellError"
    :group-by="groupBy"
    :collapsed-groups="collapsedGroups"
    @cell-edit="openCellEdit"
    @cell-commit="commitCellEdit"
    @cell-cancel="cancelCellEdit"
    @group-toggle="toggleGroup"
    @error-link="(link) => router.push(link.href)"
    @sort-change="onSortChange"
    @column-toggle="toggleColumn"
    @column-move="moveColumn"
    @column-resize="resizeColumn"
    @column-reset="resetColumnView"
    @selection-change="(keys) => (selectedKeys = keys)"
    @batch-action="onBatchAction"
    @row-click="
      (row) => router.push({ path: '/tickets/' + row.id, query: { from: route.fullPath } })
    "
    @filter-change="onFilter"
    @filter-reset="onFilterReset"
    @stat-select="onStatSelect"
    @page-change="store.setPage"
    @page-size-change="store.setPageSize"
    @retry="store.refresh()"
    @action="onAction"
  >
    <template #actions>
      <t-button v-if="canWrite" theme="primary" @click="openCreate">{{
        t('tickets.ui.create')
      }}</t-button>
      <t-button variant="outline" :loading="exporting" @click="exportCsv">{{
        t('tickets.ui.export')
      }}</t-button>
      <t-button v-if="canWrite" variant="outline" @click="openImport">{{
        t('tickets.ui.import')
      }}</t-button>
      <t-button v-if="exporting" variant="text" size="small" @click="cancelExport">{{
        t('tickets.ui.cancelExport')
      }}</t-button>
      <span v-if="exportHint" class="tds-hint">{{ exportHint }}</span>
    </template>

    <!-- 链接带过来的客户：查询条上没有这一格，在这儿说明白，并给一条回全体的出口 -->
    <template v-if="scopeName" #scope>
      <span class="tds-scope__text">{{ t('tickets.ui.scopeNote', { name: scopeName }) }}</span>
      <button type="button" class="tds-scope__clear" @click="clearScope">
        {{ t('tickets.ui.scopeClear') }}
      </button>
    </template>
    <!-- 刚改完的那一批：说明改成了什么，并给一条整批退回的出口 -->
    <template v-if="batchUndo" #notice>
      <span class="tds-notice__text">
        {{
          t('tickets.ui.batchUndoText', { count: batchUndo.rows.length, summary: batchUndoSummary })
        }}
      </span>
      <button type="button" class="tds-notice__action" :disabled="batchUndoing" @click="undoBatch">
        {{ batchUndoing ? t('tickets.ui.batchUndoing') : t('tickets.ui.batchUndo') }}
      </button>
      <button type="button" class="tds-notice__dismiss" @click="rememberBatchUndo(null)">
        {{ t('tickets.ui.batchUndoDismiss') }}
      </button>
    </template>
    <template #toolbar>
      <SavedViews
        :views="views"
        :shared-views="sharedViews"
        :active-id="activeView?.id ?? ''"
        :active-shared-id="activeSharedView?.id ?? ''"
        :default-name="defaultViewName"
        :placeholder="t('tickets.ui.viewPlaceholder')"
        :save-label="t('tickets.ui.saveView')"
        :rename-label="t('tickets.ui.renameView')"
        :pin-label="t('tickets.ui.pinView')"
        :unpin-label="t('tickets.ui.unpinView')"
        :move-up-label="t('tickets.ui.moveUp')"
        :move-down-label="t('tickets.ui.moveDown')"
        :delete-label="t('tickets.ui.deleteView')"
        :share-label="t('tickets.ui.shareView')"
        :unshare-label="t('tickets.ui.unshareView')"
        :shared-hint="sharedHintText"
        :hint="viewHint"
        @apply="applyView"
        @save="saveView"
        @rename="renameView"
        @pin="pinView"
        @move="moveView"
        @remove="removeView"
        @publish="publishView"
        @unpublish="unpublishView"
      />
      <!-- 分组：按哪一列把这一屏切成几块。它跟列设置一起进链接，分享出去也是同一屏 -->
      <label class="tds-group-picker">
        <span class="tds-group-picker-label">{{ t('tickets.ui.groupBy') }}</span>
        <select
          class="tds-group-picker-select"
          :value="groupBy"
          @change="setGroup(($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ t('tickets.ui.groupNone') }}</option>
          <option v-for="column in groupableColumns" :key="column.key" :value="column.key">
            {{ column.label }}
          </option>
        </select>
      </label>
      <!-- 整屏预置：把这一屏发给同事，或套用同事发来的那一段 -->
      <div class="tds-preset">
        <button type="button" class="tds-preset-btn" @click="copyScreenPreset">
          {{ t('tickets.ui.presetCopy') }}
        </button>
        <button type="button" class="tds-preset-btn" @click="openPresetPaste">
          {{ t('tickets.ui.presetPaste') }}
        </button>
        <!-- 操作单历史：回执关掉之后，改过什么还从这里翻得到 -->
        <button type="button" class="tds-preset-btn" @click="openBatchHistory">
          {{ t('tickets.ui.batchHistory') }}
        </button>
      </div>
    </template>
    <!-- 共享视图撞车：一条要人做选择的提示，不是飘一下就没的 toast -->
    <template #above>
      <ConflictNotice
        :conflict="sharedConflict"
        :texts="sharedConflictTexts"
        :busy="sharedConflictBusy"
        @keep-mine="keepMySharedVersion"
        @discard="dropSharedConflict"
      />
    </template>
  </ListPage>

  <BatchHistoryDrawer
    :open="batchHistoryOpen"
    :rows="batchHistoryEntries"
    :loading="batchHistoryLoading"
    :undoing-id="batchHistoryUndoing"
    :texts="batchHistoryTexts"
    @close="batchHistoryOpen = false"
    @undo="undoBatchFromHistory"
  />

  <TicketFormDialog
    :visible="dialogVisible"
    :item="editing"
    :names="dialogNames"
    :relation-options="relationOptions"
    :relation-searches="relationSearches"
    :relation-cascades="relationCascades"
    :submitting="saving"
    :error="saveError"
    :field-errors="snapshot.fieldErrors"
    :secondary="forceAction"
    hint="编号与列表顺序不变，保存后更新日期刷新为今天"
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />

  <t-dialog
    v-model:visible="batchVisible"
    :header="batchHeaderText"
    :width="560"
    :confirm-btn="{ content: t('tickets.ui.batchConfirm'), loading: batchSaving }"
    @confirm="applyBatchPatch"
  >
    <p class="tds-hint">{{ t('tickets.ui.batchHint', { count: batchTargets.length }) }}</p>
    <!-- 改动清单：列头说清两列是什么，每行一对「字段 + 值」；只有一个枚举字段时字段列不出现 -->
    <div class="tds-batch-rows">
      <div class="tds-batch-row is-head" aria-hidden="true">
        <span v-if="batchFields.length > 1" class="tds-batch-cell is-field">{{
          t('tickets.ui.batchField')
        }}</span>
        <span class="tds-batch-cell is-value">{{ t('tickets.ui.batchValue') }}</span>
        <span v-if="batchDrafts.length > 1" class="tds-batch-remove"></span>
      </div>
      <div v-for="(draft, index) in batchDrafts" :key="index" class="tds-batch-row">
        <div v-if="batchFields.length > 1" class="tds-batch-cell is-field">
          <TagPicker
            :label="''"
            :options="batchDraftFieldKeys(index)"
            :selected="draft.key"
            :text="(value) => batchFieldLabel(value)"
            inline
            @pick="(value) => pickBatchDraftField(index, value)"
          />
        </div>
        <div class="tds-batch-cell is-value">
          <TagPicker
            :label="''"
            :options="batchDraftChoices(index)"
            :selected="draft.value"
            :text="batchDraftText(index)"
            inline
            @pick="(value) => pickBatchDraftValue(index, value)"
          />
        </div>
        <button
          v-if="batchDrafts.length > 1"
          type="button"
          class="tds-batch-remove"
          @click="removeBatchDraft(index)"
        >
          {{ t('tickets.ui.batchRemove') }}
        </button>
      </div>
    </div>
    <button
      v-if="batchDrafts.length < batchFields.length"
      type="button"
      class="tds-batch-add"
      @click="addBatchDraft"
    >
      {{ t('tickets.ui.batchAdd') }}
    </button>
    <p v-if="batchError" class="tds-field-error" role="alert">{{ batchError }}</p>
  </t-dialog>

  <!-- CSV 导入：先看清哪些行能进、哪些行有问题，再一次性提交能进的那些 -->
  <t-dialog
    v-model:visible="importVisible"
    :header="t('tickets.ui.importTitle')"
    :footer="false"
    width="620px"
  >
    <div class="tds-import">
      <p class="tds-import-hint">{{ t('tickets.ui.importHint') }}</p>
      <div class="tds-import-bar">
        <label class="tds-import-pick">
          <input type="file" accept=".csv,text/csv" @change="pickImportFile" />
          <span>{{ t('tickets.ui.importPick') }}</span>
        </label>
        <t-button variant="text" size="small" @click="downloadImportTemplate">{{
          t('tickets.ui.importTemplate')
        }}</t-button>
        <span class="tds-import-note">{{ t('tickets.ui.importTemplateHint') }}</span>
      </div>
      <p v-if="importFileName" class="tds-import-file">
        {{ t('tickets.ui.importPicked', { name: importFileName }) }}
      </p>
      <template v-if="importResult">
        <div class="tds-import-summary">
          <span v-if="importResult.rows.length > 0" class="tds-import-ready">{{
            t('tickets.ui.importReady', { count: importResult.rows.length })
          }}</span>
          <span v-if="importIssues.length > 0" class="tds-import-bad">
            {{ t('tickets.ui.importIssues', { count: importIssues.length }) }}
          </span>
        </div>
        <p v-if="importResult.ignored.length > 0" class="tds-import-ignored">
          {{
            t('tickets.ui.importIgnored', {
              columns: importResult.ignored.join(t('tickets.ui.listSeparator')),
            })
          }}
        </p>
        <ol v-if="importIssues.length > 0" class="tds-import-issues">
          <li v-for="issue in importIssues" :key="issue.key">
            <span class="tds-import-line">{{
              t('tickets.ui.importLine', { line: issue.line })
            }}</span>
            <span class="tds-import-message">{{ issue.message }}</span>
          </li>
        </ol>
        <p v-else-if="importResult.rows.length === 0" class="tds-import-empty">
          {{ t('tickets.ui.importEmpty') }}
        </p>
      </template>
      <p v-else class="tds-import-idle">{{ t('tickets.ui.importIdle') }}</p>
      <div class="tds-import-footer">
        <t-button variant="outline" @click="closeImport">{{ t('tickets.ui.cancel') }}</t-button>
        <t-button
          theme="primary"
          :loading="importSaving"
          :disabled="importResult === null || importResult.rows.length === 0"
          @click="confirmImport"
        >
          {{ t('tickets.ui.importConfirm', { count: importResult?.rows.length ?? 0 }) }}
        </t-button>
      </div>
    </div>
  </t-dialog>

  <!-- 整屏预置：贴一段同事发来的文本，套用到这一屏 -->
  <t-dialog
    v-model:visible="presetVisible"
    :header="t('tickets.ui.presetTitle')"
    :footer="false"
    width="560px"
  >
    <div class="tds-preset-panel">
      <p class="tds-preset-hint">{{ t('tickets.ui.presetHint') }}</p>
      <textarea
        v-model="presetText"
        class="tds-preset-input"
        rows="5"
        spellcheck="false"
        :placeholder="t('tickets.ui.presetPlaceholder')"
      />
      <p v-if="presetError" class="tds-field-error" role="alert">{{ presetError }}</p>
      <div class="tds-preset-footer">
        <t-button variant="outline" @click="presetVisible = false">{{
          t('tickets.ui.cancel')
        }}</t-button>
        <t-button theme="primary" @click="applyScreenPreset">{{
          t('tickets.ui.presetApply')
        }}</t-button>
      </div>
    </div>
  </t-dialog>

  <!-- 写操作的回执容器：保存 / 删除 / 批量改完都在这里出声音 -->
  <Toasts />
</template>
