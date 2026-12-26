import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Button, Dialog } from 'tdesign-react';
import {
  BatchHistoryDrawer,
  ConflictNotice,
  ListPage,
  SavedViews,
  TagPicker,
  Toasts,
  pushToast,
} from '@tdesignui/ui-kit/react';
import { TicketFormDialog } from '../components/gen/TicketFormDialog';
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
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../useAuth';

/** 工单中心：数据、筛选、分页、校验全部来自领域包，这里只声明「有哪些列、哪些字段」 */
export interface TicketsPageProps {
  /** 手写层扩展点：追加到生成列之后，导出 CSV 也一起带上 */
  extraColumns?: ListColumn<TicketItem>[];
  /** 手写层扩展点：追加到「修改 / 删除」之后，权限判断仍由调用方负责 */
  extraActions?: ListAction<TicketItem>[];
}

export default function TicketsPage({ extraColumns = [], extraActions = [] }: TicketsPageProps) {
  const store = ticketListStore;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [snapshot, setSnapshot] = useState(() => store.get());

  const urlStateOf = (state: TicketSnapshot): TicketUrlState => ({
    ...state.filter,
    page: state.page,
    pageSize: state.pageSize,
    sorts: state.sort,
  });
  useEffect(() => store.subscribe(setSnapshot), [store]);

  // 首次进页面：远端模式下 store 起手就是 loading，URL 又是默认值时上面的还原不会触发请求，
  // 没人推这一把就一直转圈（实测 React 首屏空白，Vue 靠无条件 restore 躲过了）
  useEffect(() => {
    if (store.get().status === 'loading') void store.refresh();
  }, [store]);

  // URL 是列表状态的落点：进页面/前进后退先按链接还原
  useEffect(() => {
    const next = readTicketUrlState(Object.fromEntries(searchParams));
    if (toTicketUrlSearch(next) === toTicketUrlSearch(urlStateOf(store.get()))) return;
    store.restore(next);
  }, [searchParams, store]);

  // 筛选与翻页写回 URL（replace：不往历史里堆每一步输入）
  useEffect(() => {
    // 取 store 的当前值，不用本次渲染的 snapshot：restore 刚改完页码/条数，
    // 渲染里的那份还是上一帧，照着写回会把链接里的 pageSize 冲掉（实测复现过）
    const nextState = urlStateOf(store.get());
    const current = toTicketUrlSearch(readTicketUrlState(Object.fromEntries(searchParams)));
    if (toTicketUrlSearch(nextState) === current) return;
    // 列设置参数不在领域状态里，写回筛选时原样带上，别被冲掉
    const query = toTicketUrlQuery(nextState);
    for (const key of ['hide', 'cols', 'widths']) {
      const value = searchParams.get(key);
      if (value !== null) query[key] = value;
    }
    setSearchParams(query, { replace: true });
  }, [snapshot, searchParams, setSearchParams, store]);

  // 详情页的「返回列表」要回到这一屏：把当前查询串一起带过去，from 由详情页决定是否认
  const backTo = (path: string) => {
    const query = searchParams.toString();
    return query === '' ? '' : `?from=${encodeURIComponent(path + '?' + query)}`;
  };

  // 页面级文案走字典（键由 spec 生成，见 <key>.messages.gen.ts）：语言一变组件重渲染，t 跟着换
  const { t } = useI18n();

  // 列表页自带的零碎文案：整包交给组件，切语言时组件重渲染就换掉（不 memo，代价就一个对象）
  const listTexts = {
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
  };

  /*
   * 就地改一格：与弹层保存同一个接口、同一套乐观锁（带上这行的 updatedAt）。
   * 只读字段原样带回不会被服务端拦（字段级权限只拦「值真的变了」的字段）。
   */
  const [cellEditing, setCellEditing] = useState<ListCellEditing | null>(null);
  const [cellSaving, setCellSaving] = useState(false);
  const [cellError, setCellError] = useState<ListCellError | null>(null);

  /** 行 → 提交体：把这一行搬成一份输入，再把要改的那一格换掉 */
  const cellInputOf = (row: TicketItem, key: string, value: string): TicketInput =>
    ({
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
    }) as unknown as TicketInput;

  const openCellEdit = (row: TicketItem, key: string) => {
    // 没写权限就不给进：控件弹出来再报 403，比没有这个动作更糟
    if (!canWrite) return;
    setCellError(null);
    setCellEditing({ rowKey: row.id, key });
  };

  const cancelCellEdit = () => {
    setCellEditing(null);
    setCellError(null);
  };

  const commitCellEdit = async (row: TicketItem, key: string, value: string) => {
    if (!cellEditing || cellSaving) return;
    if (value === String((row as unknown as Record<string, unknown>)[key] ?? '')) {
      cancelCellEdit();
      return;
    }
    setCellSaving(true);
    setCellError(null);
    const result = await store.updateTicket(row.id, cellInputOf(row, key, value));
    setCellSaving(false);
    if (!result) {
      const state = store.get();
      // 422 是这一格自己的毛病（比如工时超范围）；409 是别人先改了这条
      const message =
        state.fieldErrors[key] ||
        state.conflict?.message ||
        state.error ||
        t('tickets.ui.cellFailed');
      setCellError({ rowKey: row.id, key, message });
      pushToast(message);
      return;
    }
    setCellEditing(null);
    pushToast(t('tickets.ui.cellSaved'));
  };

  /*
   * 「复制链接」：把这一屏的地址（筛选、排序、列设置、页码都在 URL 上）交给剪贴板。
   * 返回复制成功与否，按钮旁边那句回执由组件自己排。
   */
  const shareView = async (): Promise<boolean> => copyText(window.location.href);

  // 按钮级权限：没配后端的演示模式一律放行，配了后端就看登录用户的 permissions
  const auth = useAuth();
  const canWrite = allows(auth, TICKET_PERMISSION_WRITE);

  // 关联字段的候选项：没有目标表的读权限就不请求，列表与表单只显示编号
  const [customerIdOptions, setCustomerIdOptions] = useState<FormSelectOption[]>([]);
  const customerIdLabel = (id: string) =>
    customerIdOptions.find((option) => option.value === id)?.label ??
    (id || t('tickets.ui.emptyCell'));
  const [ccCustomerIdsOptions, setCcCustomerIdsOptions] = useState<FormSelectOption[]>([]);
  const ccCustomerIdsLabel = (ids: string) =>
    ids === ''
      ? t('tickets.ui.emptyCell')
      : ids
          .split(',')
          .map((id) => ccCustomerIdsOptions.find((option) => option.value === id)?.label ?? id)
          .join(t('tickets.ui.listSeparator'));
  const canReadCustomerId = allows(auth, CUSTOMER_PERMISSION_READ);
  const canReadCcCustomerIds = allows(auth, CUSTOMER_PERMISSION_READ);
  useEffect(() => {
    let alive = true;
    if (canReadCustomerId || canReadCcCustomerIds) {
      void fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 100 }).then((page) => {
        const options = page.rows.map((row) => ({ value: row.id, label: row.name }));
        if (!alive) return;
        if (canReadCustomerId) setCustomerIdOptions(options);
        if (canReadCcCustomerIds) setCcCustomerIdsOptions(options);
      });
    }
    return () => {
      alive = false;
    };
  }, [canReadCustomerId, canReadCcCustomerIds]);

  // 关联字段的远程搜索：敲字后才请求（一次最多 20 条），没有目标表的读权限就不给搜
  const relationSearches: Record<string, FormSelectSearch> = {};
  if (allows(auth, CUSTOMER_PERMISSION_READ)) {
    relationSearches.customerId = {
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
  if (allows(auth, CUSTOMER_PERMISSION_READ)) {
    relationSearches.ccCustomerIds = {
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

  // 级联候选：主字段变了才重新取；收窄条件由 <字段>CascadeQuery 在领域层拼好
  const relationCascades: Record<string, FormSelectCascade> = {};
  if (allows(auth, CUSTOMER_PERMISSION_READ)) {
    relationCascades.ccCustomerIds = {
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

  const stats: StatItem[] = [
    {
      key: 'total',
      label: t('tickets.stat.total'),
      value: snapshot.totalItems,
      unit: t('tickets.stat.unit'),
      theme: 'primary',
    },
    {
      key: 'open',
      label: t('tickets.enum.status.open'),
      value: snapshot.summaryKnown ? snapshot.summary['open'] : '—',
      theme: 'warning',
      statusKey: 'open',
    },
    {
      key: 'doing',
      label: t('tickets.enum.status.doing'),
      value: snapshot.summaryKnown ? snapshot.summary['doing'] : '—',
      theme: 'primary',
      statusKey: 'doing',
    },
    {
      key: 'done',
      label: t('tickets.enum.status.done'),
      value: snapshot.summaryKnown ? snapshot.summary['done'] : '—',
      theme: 'success',
      statusKey: 'done',
    },
  ];

  const priorityText = (value: string) =>
    value === TICKET_ALL
      ? t('tickets.ui.allOf', { label: t('tickets.field.priority') })
      : t(`tickets.enum.priority.${value}`);

  const statusText = (value: string) =>
    value === TICKET_ALL
      ? t('tickets.ui.allOf', { label: t('tickets.field.status') })
      : t(`tickets.enum.status.${value}`);

  const filters: QueryField[] = [
    {
      key: 'keyword',
      type: 'input',
      value: snapshot.filter.keyword,
      placeholder: t('tickets.keywordHint'),
    },
    {
      key: 'priority',
      type: 'tags',
      label: t('tickets.field.priority'),
      options: TICKET_PRIORITY_FILTER_OPTIONS,
      value: snapshot.filter.priority,
      text: priorityText,
    },
    {
      key: 'status',
      type: 'tags',
      label: t('tickets.field.status'),
      options: TICKET_STATUS_FILTER_OPTIONS,
      value: snapshot.filter.status,
      text: statusText,
    },

    {
      // 逾期不是字段等值：两档，'1' 才算筛。放在条件最后一格，因为它筛的是一段时间的结论
      key: 'overdue',
      type: 'tags',
      label: t('tickets.field.dueAt'),
      // React 这侧 TagPicker 的 options 是值数组，中文由 text 回调给（Vue 那边直接给 {value,label}）
      options: ['', '1'],
      value: snapshot.filter.overdue,
      text: (value: string) =>
        value === '1' ? t('tickets.ui.overdueOnly') : t('tickets.ui.overdueAll'),
    },
  ];

  // 列名与枚举标签都走 t()：这份数组每次渲染重建，切语言自然跟着换（不用 useMemo）
  // 宽度按字段类型给默认值（见 columnWidthOf），名称 / 备注这类长文本列留空吃剩余宽度
  const columns: ListColumn<TicketItem>[] = [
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
  ];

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
  const actions: ListAction<TicketItem>[] = canWrite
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
    : [];

  // 手写层扩展点：追加进来的列/操作与生成物合并，导出 CSV 也按合并后的列走
  const allColumns = [...columns, ...extraColumns].map((column) => ({
    ...column,
    sortable: true,
  }));
  const allActions = [...actions, ...extraActions];

  // 合计行：只给这一屏真看得见的列 —— 额度那列没权限时，不能靠一行「总额」把人绕过去
  const summaryRow = useMemo(() => {
    if (TICKET_TOTAL_FIELDS.length === 0 || !snapshot.totalsKnown) return undefined;
    const visible = new Set(allColumns.map((column) => column.key));
    const cells: Record<string, string> = {};
    for (const field of TICKET_TOTAL_FIELDS) {
      if (visible.has(field.key)) cells[field.key] = formatTotal(snapshot.totals[field.key]);
    }
    if (Object.keys(cells).length === 0) return undefined;
    return {
      label: t('tickets.ui.total'),
      hint: t('tickets.ui.totalHint', { count: snapshot.result.total }),
      cells,
    };
  }, [snapshot, allColumns, t]);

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
  const columnKeys = allColumns.map((column) => column.key);

  // 链接优先：带 hide / cols / widths 就以链接为准；没带就沿用本机记住的
  const storedView: ColumnView = {
    hidden: readPersisted<string[]>(columnStorage, COLUMN_STORAGE_KEY, 1, isKeyList) ?? [],
    order: readPersisted<string[]>(columnStorage, COLUMN_ORDER_KEY, 1, isKeyList) ?? [],
    widths:
      readPersisted<Record<string, number>>(columnStorage, COLUMN_WIDTH_KEY, 1, isWidthMap) ?? {},
  };
  const initialView: ColumnView = readColumnView(Object.fromEntries(searchParams), columnKeys) ?? {
    hidden: storedView.hidden,
    order: normalizeColumnOrder(storedView.order, columnKeys),
    widths: storedView.widths,
    group: '',
  };
  const [hiddenColumns, setHiddenColumns] = useState<string[]>(initialView.hidden);
  const [columnOrder, setColumnOrder] = useState<string[]>(initialView.order);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(initialView.widths);
  // 按哪一列分组：空串是不分组。它跟列设置一起进出链接与账号偏好（同一屏长什么样）
  const [groupBy, setGroupBy] = useState<string>(initialView.group ?? '');
  // 收起来的那几块：只活在这一屏里，不进链接——「我先收起来看看」不是要分享的状态
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  // 能当分组轴的列：由 spec 里标了 group 的字段决定，页面不写死列名
  const groupableColumns = allColumns.filter((column) => column.groupable);
  const visibleColumns = allColumns.filter((column) => !hiddenColumns.includes(column.key));

  const viewQuery = () =>
    toColumnViewQuery(
      { hidden: hiddenColumns, order: columnOrder, widths: columnWidths, group: groupBy },
      columnKeys,
    );

  const applyColumnView = (view: ColumnView) => {
    if (toQueryString(toColumnViewQuery(view, columnKeys)) === toQueryString(viewQuery())) return;
    setHiddenColumns(view.hidden);
    setColumnOrder(view.order);
    setColumnWidths(view.widths);
    setGroupBy(view.group ?? '');
  };

  // 换分组轴：收起过的块一律展开——换了轴，那些键已经不是同一块了
  const setGroup = (key: string) => {
    if (groupBy === key) return;
    setGroupBy(key);
    setCollapsedGroups([]);
    rememberView({ hidden: hiddenColumns, order: columnOrder, widths: columnWidths, group: key });
  };

  const toggleGroup = (key: string, collapsed: boolean) => {
    setCollapsedGroups((current) =>
      collapsed ? [...current, key] : current.filter((item) => item !== key),
    );
  };

  /*
   * 列设置跟着账号走：链接 > 远端（按登录用户）> 本机存储 > 默认。
   * 本机存储还在（没登录/没后端时它就是唯一的落点），远端只负责跨设备一致。
   */
  const COLUMN_VIEW_KEY = columnViewPreferenceKey('tickets');
  // 用户手动改过就别让晚到的远端值盖掉（网络慢时也以手上这次为准）
  const viewTouched = useRef(false);
  // 面板底部的同步状态：只在真正动作之后出现
  const [columnHint, setColumnHint] = useState('');

  // 挂载即拉一次：远端存过就换成那组列，没存过就保持本机
  useEffect(() => {
    let alive = true;
    void (async () => {
      // 链接带了视图参数就是链接为准，别拿账号上的旧值盖掉别人分享的那张表
      if (readColumnView(Object.fromEntries(searchParams), columnKeys)) return;
      const view = toColumnView(await readRemotePreference(COLUMN_VIEW_KEY, 1), columnKeys);
      if (alive && view && !viewTouched.current) applyColumnView(view);
    })();
    return () => {
      alive = false;
    };
    // 远端偏好只在挂载时拉一次：它是「我上次的视角」，不是实时数据
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 改列设置：本机照旧写，再顺手同步到账号上；同步失败只丢这次同步，界面照旧
  const rememberView = (view: ColumnView) => {
    viewTouched.current = true;
    void writeRemotePreference(COLUMN_VIEW_KEY, 1, view).then((synced) => {
      // 没配后端、没登录、接口挂了：对用户都是同一件事——这份设置只活在这台机器上
      setColumnHint(synced ? '已同步到账号' : '仅保存在本机');
    });
  };

  // 恢复默认：本机三键与远端一起清，再套回默认视图（URL 上的 hide / cols / widths 随之消失）
  const resetColumnView = async () => {
    viewTouched.current = true;
    clearPersisted(columnStorage, COLUMN_STORAGE_KEY);
    clearPersisted(columnStorage, COLUMN_ORDER_KEY);
    clearPersisted(columnStorage, COLUMN_WIDTH_KEY);
    const remoteCleared = await clearRemotePreference(COLUMN_VIEW_KEY);
    setColumnHint(remoteCleared ? '恢复默认 · 账号已同步' : '恢复默认 · 仅本机');
    applyColumnView({
      hidden: [],
      order: normalizeColumnOrder([], columnKeys),
      widths: {},
      group: '',
    });
  };

  // URL → 列设置：前进/后退或换一条带列参数的链接时，列跟着换
  useEffect(() => {
    const view = readColumnView(Object.fromEntries(searchParams), columnKeys);
    // 这里就是要用 URL 覆盖本地列状态：effect 是唯一的 URL→state 入口
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (view) applyColumnView(view);
    // columnKeys 由 allColumns 派生，applyColumnView 每次渲染新建：只在 URL 变时重跑
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // 列设置一改就写回链接（replace：不往历史里堆每一步拖拽）
  useEffect(() => {
    // 同样取 store 当前值，避免用上一帧的 snapshot 覆盖刚写进链接的 pageSize
    const query = { ...toTicketUrlQuery(urlStateOf(store.get())), ...viewQuery() };
    if (toQueryString(Object.fromEntries(searchParams)) === toQueryString(query)) return;
    setSearchParams(query, { replace: true });
    // 列设置之外的依赖都是稳定的 store/路由句柄
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hiddenColumns,
    columnOrder,
    columnWidths,
    groupBy,
    snapshot,
    searchParams,
    setSearchParams,
    store,
  ]);

  /*
   * 视图：把「眼前这一屏」存成一段查询串，按账号同步。
   * 查询串本身已经带着筛选、排序和列设置，所以应用视图就是换一条链接。
   */
  const VIEWS_KEY = TICKET_VIEW_PREF_KEY;
  // 视图比较不看页码（存的时候也去掉）：同一组条件翻到第 3 页仍然算同一条视图
  const normalizeSearch = (search: string) => {
    const query = new URLSearchParams(search);
    query.delete('page');
    const keys = [...new Set(query.keys())].sort();
    return keys
      .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(query.get(key) ?? ''))
      .join('&');
  };
  const [views, setViews] = useState<TicketView[]>([]);
  const [viewHint, setViewHint] = useState('');
  const currentSearch = normalizeSearch(searchParams.toString());
  const activeView = views.find((view) => normalizeSearch(view.search) === currentSearch);
  // 存视图时输入框的默认名：跟着筛选走，用户想改就改
  const defaultViewName = describeTicketFilter(store.get().filter, t);

  useEffect(() => {
    let alive = true;
    void readRemotePreference(VIEWS_KEY, TICKET_VIEW_PREF_VERSION).then((raw) => {
      if (alive) setViews(parseTicketViews(raw));
    });
    return () => {
      alive = false;
    };
    // 视图是「我上次存的那几条」，只在挂载时拉一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistViews = (next: TicketView[]) => {
    setViews(next);
    void writeRemotePreference(VIEWS_KEY, TICKET_VIEW_PREF_VERSION, next).then((synced) => {
      setViewHint(synced ? '视图已同步到账号' : '视图这次只存在本页，未同步到账号');
    });
  };

  // 存当前这屏：默认名按筛选拼，用户改了就用改的；同名就覆盖旧的
  const saveView = (name?: string) => {
    const nextName = (name ?? '').trim() || describeTicketFilter(store.get().filter, t);
    const existing = views.find((view) => view.name === nextName);
    persistViews(
      upsertTicketView(views, {
        id: existing?.id ?? 'view-' + String(Date.now()),
        name: nextName,
        search: currentSearch,
        // 同名覆盖时不把置顶状态丢掉：存一次等于更新这条视图，不是新建
        pinned: existing?.pinned ?? false,
      }),
    );
  };

  // 改名：只换名字、顺序不动；空名 / 超长 / 撞名由领域层原样退回
  const renameView = (id: string, name: string) => {
    persistViews(renameTicketView(views, id, name));
  };

  // 置顶：置顶的排前面、组内顺序不动；跟着账号同步
  const pinView = (id: string, pinned: boolean) => {
    persistViews(pinTicketView(views, id, pinned));
  };

  // 挪一位：到边界不动，顺序按账号同步
  const moveView = (id: string, offset: number) => {
    persistViews(moveTicketView(views, id, offset));
  };

  const applyView = (id: string) => {
    const view = views.find((item) => item.id === id);
    if (!view) return;
    setSearchParams(new URLSearchParams(view.search), { replace: true });
  };

  const removeView = () => {
    if (!activeView) return;
    persistViews(removeTicketView(views, activeView.id));
  };

  /*
   * 共享视图：这个集合大家都能看见的那一份，存在集合级偏好里（端点与个人偏好不同）。
   * 读只要登录，写要集合写权限——没有权限就照实说「共享失败」，不假装发布成功。
   */
  const [sharedViews, setSharedViews] = useState<TicketSharedView[]>([]);
  // 自己那条视图命中当前筛选时先算自己的：自己发布出去的视图不该被当成「只能套用」的共享条
  const activeSharedView = activeView
    ? undefined
    : sharedViews.find((view) => normalizeSearch(view.search) === currentSearch);
  // 只说「同事共享」太含糊：知道是谁就点名，不知道才退回那句通用说明
  const sharedHintText = activeSharedView?.ownerName
    ? t('tickets.ui.sharedBy', { name: activeSharedView.ownerName })
    : t('tickets.ui.sharedHint');

  const loadSharedViews = () => {
    const viewerId = auth.user?.id ?? '';
    void readSharedPreference(VIEWS_KEY, TICKET_VIEW_PREF_VERSION).then((raw) => {
      setSharedViews(parseTicketSharedViews(raw, viewerId));
    });
  };

  useEffect(() => {
    loadSharedViews();
    // 共享区是「大家的那几条」：挂载拉一次，发布或撤回之后自己再拉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * 发布 / 取消共享都按条写，带 If-Match（CAS）：共享区是所有人共用的一张表。
   * 从前是「读远端 → 只动我这条 → 整份写回」，版本比较在前端：
   * 两个人同时发布**不同的**两条时，各自手里那份都不含对方那条，后写的把对方抹掉，双方都以为成功。
   * 现在比较与写入由服务端在同一个请求里完成 —— 我输了就拿到 409，连同他那一条。
   */
  interface SharedConflictState {
    label: string;
    meta: string;
    rev: number;
    gone: boolean;
    /** 我刚才想干的是发布还是撤回：两件事撞车后的说法不一样 */
    intent: 'publish' | 'unpublish';
  }

  const [sharedConflict, setSharedConflict] = useState<SharedConflictState | null>(null);
  const [sharedConflictId, setSharedConflictId] = useState('');
  const [sharedConflictBusy, setSharedConflictBusy] = useState(false);

  const sharedConflictGone = sharedConflict?.gone === true;
  // 撤回撞车不该说「覆盖会把他的改动盖掉」：我要的是撤掉，按钮也就不能叫「用我这版覆盖」
  const sharedConflictUnshare = sharedConflict?.intent === 'unpublish';
  const sharedConflictTexts = {
    title: t(`tickets.ui.${sharedConflictGone ? 'viewCasGoneTitle' : 'viewCasTitle'}`),
    hint: t(
      `tickets.ui.${sharedConflictGone ? 'viewCasGoneHint' : sharedConflictUnshare ? 'viewCasUnshareHint' : 'viewCasHint'}`,
    ),
    keepMine: t(`tickets.ui.${sharedConflictUnshare ? 'viewCasUnshareAnyway' : 'viewCasKeepMine'}`),
    keeping: t('tickets.ui.viewCasKeeping'),
    discard: t('tickets.ui.viewCasDiscard'),
  };

  /** 就地记下这次撞车，并把共享区刷成他那版：放弃时屏幕上得是他改后的样子 */
  const raiseSharedConflict = (
    id: string,
    label: string,
    rev: number,
    row: unknown,
    intent: 'publish' | 'unpublish',
  ) => {
    const info = readConflictRow(row);
    setSharedConflictId(id);
    setSharedConflict({
      label: info.name || label,
      meta: info.gone ? '' : [info.ownerName, info.at].filter(Boolean).join(' · '),
      rev,
      gone: info.gone,
      intent,
    });
    setViewHint('');
    loadSharedViews();
  };

  const sharedViewPayload = (view: TicketView) => ({
    name: view.name,
    search: view.search,
    pinned: view.pinned,
  });

  const publishView = async (id: string) => {
    const view = views.find((item) => item.id === id);
    if (!view) return;
    const known = sharedViews.find((item) => item.id === id);
    const outcome = await writeSharedView(
      VIEWS_KEY,
      TICKET_VIEW_PREF_VERSION,
      id,
      sharedViewPayload(view),
      known?.rev ?? 0,
    );
    if (outcome.ok) {
      setSharedConflict(null);
      setViewHint(t('tickets.ui.sharedOn'));
      loadSharedViews();
      return;
    }
    if (outcome.conflict) {
      raiseSharedConflict(id, view.name, outcome.conflict.rev, outcome.conflict.row, 'publish');
      return;
    }
    setViewHint(t('tickets.ui.sharedFail'));
  };

  const unpublishView = async (id: string) => {
    const known = sharedViews.find((item) => item.id === id);
    const outcome = await deleteSharedView(VIEWS_KEY, id, known?.rev ?? 0);
    if (outcome.ok) {
      setSharedConflict(null);
      setViewHint(t('tickets.ui.sharedOff'));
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
    setViewHint(t('tickets.ui.sharedFail'));
  };

  /**
   * 撞车之后仍然照我的意思办：拿 409 给的 rev 再发一次。
   * 这是明确的二次决定 —— 发布撞车就是「用我这版覆盖」，撤回撞车就是「照样撤掉」。
   */
  const keepMySharedVersion = async () => {
    const view = views.find((item) => item.id === sharedConflictId);
    if (!sharedConflictId || !view) {
      setSharedConflict(null);
      return;
    }
    const intent = sharedConflict?.intent ?? 'publish';
    const rev = sharedConflict?.rev ?? 0;
    setSharedConflictBusy(true);
    const outcome =
      intent === 'unpublish'
        ? await deleteSharedView(VIEWS_KEY, sharedConflictId, rev)
        : await writeSharedView(
            VIEWS_KEY,
            TICKET_VIEW_PREF_VERSION,
            sharedConflictId,
            sharedViewPayload(view),
            rev,
          );
    setSharedConflictBusy(false);
    if (outcome.ok) {
      setSharedConflict(null);
      setViewHint(t(`tickets.ui.${intent === 'unpublish' ? 'sharedOff' : 'sharedOn'}`));
      loadSharedViews();
      return;
    }
    if (outcome.conflict) {
      raiseSharedConflict(
        sharedConflictId,
        view.name,
        outcome.conflict.rev,
        outcome.conflict.row,
        intent,
      );
      return;
    }
    setViewHint(t('tickets.ui.sharedFail'));
  };

  /** 放弃：不写，收起提示条，屏幕上是刚刷下来的他那版 */
  const dropSharedConflict = () => {
    setSharedConflict(null);
    setViewHint(t('tickets.ui.viewCasDropped'));
  };

  const toggleColumn = (key: string) => {
    const hiding = !hiddenColumns.includes(key);
    if (hiding && visibleColumns.length <= 1) return;
    const next = hiding ? [...hiddenColumns, key] : hiddenColumns.filter((item) => item !== key);
    setHiddenColumns(next);
    writePersisted(columnStorage, COLUMN_STORAGE_KEY, 1, next);
    rememberView({ hidden: next, order: columnOrder, widths: columnWidths, group: groupBy });
  };

  const moveColumn = (key: string, offset: -1 | 1) => {
    // 换的是「看得见的邻居」：藏起来的列不参与调序，否则点了箭头画面不动
    const visibleKeys = columnOrder.filter((item) => !hiddenColumns.includes(item));
    const from = visibleKeys.indexOf(key);
    const target = visibleKeys[from + offset];
    if (from < 0 || !target) return;
    const next = [...columnOrder];
    next[next.indexOf(key)] = target;
    next[next.indexOf(target)] = key;
    setColumnOrder(next);
    writePersisted(columnStorage, COLUMN_ORDER_KEY, 1, next);
    rememberView({ hidden: hiddenColumns, order: next, widths: columnWidths, group: groupBy });
  };

  const resizeColumn = (key: string, width: number) => {
    const next = { ...columnWidths, [key]: width };
    setColumnWidths(next);
    writePersisted(columnStorage, COLUMN_WIDTH_KEY, 1, next);
    rememberView({ hidden: hiddenColumns, order: columnOrder, widths: next, group: groupBy });
  };

  /*
   * 多选与导出：勾选状态留在页面（列表组件只回传主键），跨页也能攒；
   * 批量删除按主键走一次请求（本页以外的选中行同样生效），导出直接借列定义的表头与取值函数；
   * 改筛选条件会清空选择——选中的行已经不在结果里，留着只会删错人。
   */
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const batchActions: ListBatchAction[] = canWrite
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
    : [];

  const onBatchAction = async (key: string, picked: TicketItem[], keys: string[]) => {
    if (!canWrite) return;
    if (key !== 'delete' && key !== 'batch-edit') return;
    // 勾选跨页也能攒，所以按主键办；一次批量请求，后端没有批量接口时 store 自己退回逐条
    const ids = keys.length > 0 ? [...keys] : picked.map((row) => row.id);
    if (key === 'batch-edit') {
      setBatchTargets(ids);
      setBatchError('');
      // 清单要在这里重置：这两个函数定义在下面，事件发生时早就初始化好了
      resetBatchDrafts();
      setBatchVisible(true);
      return;
    }
    const ok = await store.removeTickets(ids);
    if (ok) {
      setSelectedKeys([]);
      // 批量删除一次动好几条：改完立刻报条数，人不用回表里数少了几个
      pushToast(t('tickets.ui.batchDeleted', { count: ids.length }));
    }
  };

  /*
   * 批量改：只开放枚举字段，一次能挑好几个字段各给一个值，落库仍然是一次 PATCH；
   * 成功才清空勾选，失败把错误留在弹层里，方便改完重试。
   */
  const [batchVisible, setBatchVisible] = useState(false);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [batchTargets, setBatchTargets] = useState<string[]>([]);
  const batchFields = [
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
  ];

  // 「改动清单」：一行一个字段 + 一个值，默认一行，还能再加 —— 同一批里「优先级和状态一起改」
  // 是真需求，逼人开两次弹层只会让第二次忘掉第一次的勾选。
  interface BatchDraft {
    key: string;
    value: string;
  }

  const [batchDrafts, setBatchDrafts] = useState<BatchDraft[]>([]);

  const batchFieldOf = (key: string) => batchFields.find((item) => item.key === key);

  // 字段名与取值文案都从这里取，切语言时整块跟着换
  const batchFieldLabel = (key: string): string => batchFieldOf(key)?.label ?? key;

  const batchChoicesOf = (key: string): string[] =>
    batchFieldOf(key)?.options.map((option) => option.value) ?? [];

  const batchTextOf = (key: string) => batchFieldOf(key)?.text ?? ((value: string) => value);

  // 打开弹层时重置成「第一个字段 + 它的第一档」：上一次改到一半的残留不该跟着进来
  const resetBatchDrafts = () => {
    const first = batchFields[0];
    setBatchDrafts(first ? [{ key: first.key, value: batchChoicesOf(first.key)[0] ?? '' }] : []);
  };

  // 这一行能选哪些字段：没被别的行占用的（同一个字段在一批里改两个值没有意义）
  const batchDraftFieldKeys = (index: number): string[] => {
    const taken = new Set(batchDrafts.filter((_, at) => at !== index).map((draft) => draft.key));
    return batchFields.filter((field) => !taken.has(field.key)).map((field) => field.key);
  };

  const batchDraftChoices = (index: number): string[] =>
    batchChoicesOf(batchDrafts[index]?.key ?? '');

  const batchDraftText = (index: number) => batchTextOf(batchDrafts[index]?.key ?? '');

  // 换字段就把值落到那一档的第一项：不然「改成」还挂着上一个字段的值，看着像已选好
  const pickBatchDraftField = (index: number, key: string) => {
    setBatchDrafts((drafts) =>
      drafts.map((draft, at) =>
        at === index ? { key, value: batchChoicesOf(key)[0] ?? '' } : draft,
      ),
    );
  };

  const pickBatchDraftValue = (index: number, value: string) => {
    setBatchDrafts((drafts) =>
      drafts.map((draft, at) => (at === index ? { ...draft, value } : draft)),
    );
  };

  const addBatchDraft = () => {
    setBatchDrafts((drafts) => {
      const taken = new Set(drafts.map((draft) => draft.key));
      const next = batchFields.find((field) => !taken.has(field.key));
      return next
        ? [...drafts, { key: next.key, value: batchChoicesOf(next.key)[0] ?? '' }]
        : drafts;
    });
  };

  const removeBatchDraft = (index: number) => {
    // 至少留一行：清单空了，这个弹层就没有可确认的东西了
    setBatchDrafts((drafts) =>
      drafts.length > 1 ? drafts.filter((_, at) => at !== index) : drafts,
    );
  };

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

  const undoWindow = (): KeyValueStorage | null => {
    try {
      return typeof window === 'undefined' ? null : window.sessionStorage;
    } catch {
      // 隐私模式禁用了 storage：没有窗口就等于不提供撤回，不影响改
      return null;
    }
  };

  // 读回来的东西要验一遍结构：手改过的、老版本的，一律当没存过
  const isBatchUndoState = (value: unknown): value is BatchUndoState => {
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
  };

  const [batchUndo, setBatchUndo] = useState<BatchUndoState | null>(() =>
    readPersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, isBatchUndoState),
  );

  // 一改就落盘、一撤或一点「知道了」就擦掉：窗口期里刷新不会把「还能撤」弄丢
  const rememberBatchUndo = (next: BatchUndoState | null) => {
    setBatchUndo(next);
    if (next) writePersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, next);
    else clearPersisted(undoWindow(), BATCH_UNDO_KEY);
  };

  const [batchUndoing, setBatchUndoing] = useState(false);

  const undoRowsFor = (ids: string[], changes: BatchDraft[]): BatchUndoRow[] => {
    const out: BatchUndoRow[] = [];
    for (const row of snapshot.result.rows) {
      if (!ids.includes(row.id)) continue;
      const patch: Record<string, string> = {};
      for (const change of changes) {
        patch[change.key] = String((row as unknown as Record<string, unknown>)[change.key] ?? '');
      }
      out.push({ id: row.id, updatedAt: row.updatedAt, patch });
    }
    return out;
  };

  // 标题跟着清单走：一个字段就说字段名，好几个就说条数
  const batchHeaderText =
    batchDrafts.length === 1
      ? t('tickets.ui.batchHeader', { label: batchFieldLabel(batchDrafts[0]?.key ?? '') })
      : t('tickets.ui.batchHeaderMany', { count: batchDrafts.length });

  const applyBatchPatch = async () => {
    // 有任何一行没选值就整批不动：改一半比不改更难查
    if (batchDrafts.length === 0 || batchDrafts.some((draft) => draft.value === '')) {
      setBatchError(t('tickets.ui.batchPickValue'));
      return;
    }
    const patch: Record<string, string> = {};
    for (const draft of batchDrafts) patch[draft.key] = draft.value;
    // 改之前把每条这一版的旧值抄下来：本地没有服务端回执时还得靠它
    const snapshotRows = undoRowsFor(batchTargets, batchDrafts);
    setBatchSaving(true);
    setBatchError('');
    const ok = await store.patchTickets(batchTargets, patch as TicketBatchPatch);
    // 服务端把「谁改的、每条改前改后」记成一张操作单，改完立刻取走：有它就能跨设备撤
    const receipt = takeTicketBatch();
    setBatchSaving(false);
    if (!ok) {
      setBatchError(store.get().error ?? t('tickets.ui.batchFailed'));
      return;
    }
    setBatchVisible(false);
    setSelectedKeys([]);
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
        : snapshotRows.length === batchTargets.length
          ? { changes: batchDrafts.map((draft) => ({ ...draft })), rows: snapshotRows }
          : null,
    );
    pushToast(t('tickets.ui.batchUpdated', { count: batchTargets.length }));
  };

  /*
   * 批量改的撤回：刚改完的那一批，可以整批退回去。
   * 服务端给了操作单（batchId）就交给服务端逐行比对；
   * 没有的话退回逐条单条 PATCH 带版本号的老路 —— 期间被人改过的那条会被 409 拦住。
   */
  const undoBatch = async () => {
    if (!batchUndo || batchUndoing) return;
    setBatchUndoing(true);
    if (batchUndo.batchId) {
      try {
        const result = await undoTicketBatch(batchUndo.batchId);
        setBatchUndoing(false);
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
        setBatchUndoing(false);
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
    for (const row of batchUndo.rows) {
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
        batchUndo.changes.every(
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
    setBatchUndoing(false);
    // 撤完了就把窗口关掉：这批已经退回去，再点一次没有意义
    rememberBatchUndo(null);
    await store.refresh();
    pushToast(
      skipped === 0
        ? t('tickets.ui.batchUndoDone', { count: done })
        : t('tickets.ui.batchUndoPartial', { done, skipped }),
    );
  };

  /*
   * 换台电脑、关过标签页再进来：本地没有回执，但服务端还记着我刚改的那一批。
   * 只补回执，不自动改数据 —— 撤不撤还是人点。
   */
  const restoreBatchUndo = async () => {
    if (batchUndo || !hasApiBackend()) return;
    const receipt = await latestTicketBatch();
    if (!receipt) return;
    rememberBatchUndo({
      batchId: receipt.id,
      changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
      rows: receipt.rows.map((row) => ({
        id: row.id,
        updatedAt: row.updatedAt,
        patch: row.before,
      })),
    });
  };

  // 只在进页面时问一次：之后是本页自己改的，服务端的答案反而更旧。
  // 放到定时器里再问：effect 里同步触发一轮请求会让「仅初始化」的意图看起来像首屏依赖
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    const timer = setTimeout(() => {
      void restoreBatchUndo();
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  // 清单里的几行拼成一句人话：字段名与取值都走字典，切语言时这句也跟着变
  const batchUndoSummary = (batchUndo?.changes ?? [])
    .map((change) => batchFieldLabel(change.key) + ' ' + batchTextOf(change.key)(change.value))
    .join('、');

  /*
   * 操作单历史：右抽屉里列出「我刚改过什么」——哪一批、改了几条、把哪几列改成了什么、
   * 还能不能退。回执只讲「刚改的那一批」，回执关掉之后就靠这里翻。
   * 数据每次都现拉：单子会过期、会被别处撤掉，缓存一份只会让人对着旧状态点。
   */
  const [batchHistoryOpen, setBatchHistoryOpen] = useState(false);
  const [batchHistoryLoading, setBatchHistoryLoading] = useState(false);
  const [batchHistoryRows, setBatchHistoryRows] = useState<TicketBatchSummary[]>([]);
  const [batchHistoryUndoing, setBatchHistoryUndoing] = useState('');

  // 抽屉里的文案全走字典：组件本身不认语言，切语言时这边重新求值。
  // 不做 memo：几十个字的对象，每次渲染重建的成本远小于「依赖里全是每次重建的函数」带来的麻烦
  const batchHistoryTexts = {
    title: t('tickets.ui.batchHistoryTitle'),
    hint: t('tickets.ui.batchHistoryHint'),
    empty: t('tickets.ui.batchHistoryEmpty'),
    close: t('tickets.ui.batchHistoryClose'),
    undo: t('tickets.ui.batchUndo'),
    undoing: t('tickets.ui.batchUndoing'),
    reverted: t('tickets.ui.batchHistoryReverted'),
    expired: t('tickets.ui.batchHistoryExpired'),
    count: t('tickets.ui.batchHistoryCount'),
  };

  const loadBatchHistory = async () => {
    setBatchHistoryLoading(true);
    setBatchHistoryRows(await fetchTicketBatches());
    setBatchHistoryLoading(false);
  };

  const openBatchHistory = async () => {
    setBatchHistoryOpen(true);
    await loadBatchHistory();
  };

  // 一行一张单子：字段名与取值都翻成人话，与回执条同一套写法。
  // 也不做 memo：一行最多十张单子，重建这点开销不值得让依赖里塞两个每次渲染都变的函数
  const batchHistoryEntries: BatchHistoryEntry[] = batchHistoryRows.map((one) => ({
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
  }));

  /** 从历史里撤一张：与回执条那条走同一个接口，撤完把列表和抽屉一起刷新 */
  const undoBatchFromHistory = async (id: string) => {
    if (batchHistoryUndoing !== '') return;
    setBatchHistoryUndoing(id);
    try {
      const result = await undoTicketBatch(id);
      // 撤的就是回执条上那一批：回执也该收起来了，别让人再点一次
      if (batchUndo?.batchId === id) rememberBatchUndo(null);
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
      setBatchHistoryUndoing('');
    }
  };

  /*
   * 整屏预置：与 Vue 端同一套约定 —— 打的是 location.search，不是站内链接。
   * 粘贴侧把整段查询串交给路由，页面本来就从 URL 读状态。
   */
  const [presetVisible, setPresetVisible] = useState(false);
  const [presetText, setPresetText] = useState('');
  const [presetError, setPresetError] = useState('');

  const copyScreenPreset = async () => {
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
    setPresetText(text);
    setPresetError('');
    setPresetVisible(true);
  };

  const openPresetPaste = () => {
    setPresetText('');
    setPresetError('');
    setPresetVisible(true);
  };

  const applyScreenPreset = () => {
    const preset = parseScreenPreset(presetText);
    if (!preset) {
      setPresetError(t('tickets.ui.presetInvalid'));
      return;
    }
    setPresetVisible(false);
    // 直接拼串：重复键（多选筛选）原样保留，交给页面自己的 URL 解析；只给查询串，路径保持不动
    navigate(`?${preset.query}`);
    pushToast(t('tickets.ui.presetApplied'));
  };

  // 导出的是「当前筛选下的全部」：本地直接筛，远端由 store 按 100 条翻页拉全
  const [exportHint, setExportHint] = useState('');
  // 后台任务慢，得让人看得见它在动、也能停下
  const [exporting, setExporting] = useState(false);
  // 取消是轮询那一层要立刻读到的旗子：state 要等下一次 render，用 ref 才是按下就生效
  const exportCancelled = useRef(false);

  const cancelExport = () => {
    // 真正的 DELETE 由正在轮询的这次导出顺手发，页面不用两处都管任务 id
    exportCancelled.current = true;
    setExportHint('正在取消…');
  };

  const runExport = async () => {
    // 后台任务要等一会儿才出文件：先给一句「正在导出」，不然点了像没反应
    setExportHint('正在导出…');
    // 有后端就先让后端出文件：列与顺序跟着屏幕走，选中行也一起交过去
    const columns = visibleColumns.map((column) => ({ key: column.key, label: column.label }));
    // 页面追加的派生列服务端不认识：只要屏幕上还留着这种列，就整份留在本地拼
    const allServerKnown = visibleColumns.every((column) => SPEC_COLUMN_KEYS.has(column.key));
    if (allServerKnown && hasApiBackend()) {
      const text = await store.exportCsv(columns, selectedKeys, {
        onProgress: (progress) => {
          setExportHint(`正在导出… ${progress.processed} / ${progress.total}`);
        },
        shouldCancel: () => exportCancelled.current,
      });
      if (text) {
        setExportHint('');
        downloadCsv(`tickets-${csvStamp()}.csv`, text);
        return;
      }
      // 人按了取消，任务也让服务端停了：这时候悄悄退到本地拼一份，等于取消没生效
      if (exportCancelled.current) {
        setExportHint('已取消导出');
        return;
      }
    }
    let rows: TicketItem[];
    try {
      rows = await store.exportRows();
    } catch (cause) {
      setExportHint(cause instanceof Error ? cause.message : '导出失败，请稍后重试');
      return;
    }
    // 本地这条路没在等后台，先把「正在导出」收掉，后面的提示按实际情况写
    setExportHint('');
    // 服务端导出不分页、也不受前端上限约束；只有本地分页兜底时才可能截断
    if (!hasApiBackend() && rows.length >= TICKET_EXPORT_LIMIT) {
      setExportHint('超过 2000 条，只导出了前 2000 条，请缩小筛选范围');
    }
    // 派生列（手写层加的「工时档」这种）服务端不认识，文件只能在本地拼：得说清楚是谁出的
    const localOnly = visibleColumns.filter((column) => !SPEC_COLUMN_KEYS.has(column.key));
    if (hasApiBackend() && localOnly.length > 0) {
      setExportHint(
        `「${localOnly.map((column) => column.label).join('、')}」服务端算不了，这份文件由本地拼出`,
      );
    }
    const picked =
      selectedKeys.length > 0 ? rows.filter((row) => selectedKeys.includes(row.id)) : rows;
    // 导出只按「看得见的列」走：藏起来又出现在文件里，用户会以为导错了表
    const header = visibleColumns.map((column) => column.label);
    const body = picked.map((row) =>
      visibleColumns.map((column) =>
        column.tag
          ? column.tag(row).text
          : column.text
            ? column.text(row)
            : String((row as unknown as Record<string, unknown>)[column.key] ?? ''),
      ),
    );
    downloadCsv(`tickets-${csvStamp()}.csv`, toCsv([header, ...body]));
  };

  const exportCsv = async () => {
    setExporting(true);
    exportCancelled.current = false;
    try {
      await runExport();
    } finally {
      setExporting(false);
    }
  };

  /*
   * CSV 导入：选文件 → 先在本地把「能导入的」与「有问题的」分开 → 只把能导入的交上去。
   * 校验跑的是与弹层同一套 validate（领域层 parse 里做的）；服务端再过一遍唯一键与字段权限，
   * 拒掉的连行号回来。部分成功也照实说，不把整批当失败。
   */
  const [importVisible, setImportVisible] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importResult, setImportResult] = useState<TicketCsvParseResult | null>(null);
  const [importIssues, setImportIssues] = useState<
    { key: string; line: number; message: string }[]
  >([]);
  const [importSaving, setImportSaving] = useState(false);

  const resetImport = () => {
    setImportFileName('');
    setImportResult(null);
    setImportIssues([]);
  };

  const openImport = () => {
    setImportVisible(true);
    resetImport();
  };

  const closeImport = () => {
    setImportVisible(false);
    resetImport();
  };

  // 一条问题 = 行号 + 句子；句子自己带着字段名（字典里那句），不再拼一遍「字段：」
  const toImportIssues = (issues: TicketCsvIssue[]) =>
    issues.map((issue, index) => ({
      key: String(issue.line) + '-' + index,
      line: issue.line,
      message: issue.message,
    }));

  const pickImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // 清空 value：改完文件再选同一个，change 才会再触发
    input.value = '';
    if (!file) return;
    setImportFileName(file.name);
    const text = await file.text();
    const parsed = parseTicketCsv(text, {
      t,
      // 判重名只拿得到当前页：批内重名这一层自己拦，跨页重名交给服务端 422
      existingNames: snapshot.result.rows.map((row) => row.title),
      relations: { customerId: customerIdOptions, ccCustomerIds: ccCustomerIdsOptions },
    });
    setImportResult(parsed);
    setImportIssues(toImportIssues(parsed.issues));
  };

  const downloadImportTemplate = () => {
    downloadCsv(`tickets-template.csv`, ticketImportTemplate(t));
  };

  const confirmImport = async () => {
    const parsed = importResult;
    if (!parsed || parsed.rows.length === 0) return;
    setImportSaving(true);
    try {
      const receipt = await store.importTickets(
        parsed.rows.map((row) => ({ line: row.line, input: toTicketInput(row.draft) })),
      );
      if (receipt.errors.length > 0) {
        // 部分成功：收下的已经进列表，被拒的那几行留在弹层里 —— 两边的数都不让人猜
        setImportIssues(toImportIssues(receipt.errors));
        setImportResult({ ...parsed, rows: [] });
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
      setImportSaving(false);
    }
  };

  const [dialogVisible, setDialogVisible] = useState(false);
  const [editing, setEditing] = useState<TicketItem | null>(null);
  // 重名检查要排除自己：弹层拿到的名字列表里不该有正在编辑的这条
  const dialogNames = store.names(editing?.id ?? '');
  const relationOptions: Record<string, FormSelectOption[]> = {
    customerId: customerIdOptions,
    ccCustomerIds: ccCustomerIdsOptions,
  };
  // 远端写失败时弹层不关：草稿还在，提示在上方，改完可以直接重试
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // 撞过 409 的那份草稿（覆盖保存用）；不是同一条的冲突不算
  const [pendingInput, setPendingInput] = useState<TicketInput | null>(null);

  const openCreate = () => {
    if (!canWrite) return;
    setEditing(null);
    setPendingInput(null);
    setSaveError('');
    setDialogVisible(true);
  };

  const openEdit = (row: TicketItem) => {
    setEditing(row);
    setPendingInput(null);
    setSaveError('');
    setDialogVisible(true);
  };

  const closeDialog = () => {
    setDialogVisible(false);
    setEditing(null);
    setPendingInput(null);
    setSaveError('');
  };

  const onFilter = (key: string, value: string) => {
    // 换条件等于换结果集，之前的勾选不再对应眼前的行
    setSelectedKeys([]);
    if (key === 'keyword') store.setKeyword(value);
    else if (key === 'priority') store.setPriority(value as TicketPriorityFilter);
    else if (key === 'status') store.setStatus(value as TicketStatusFilter);

    // 逾期不是字段等值：交给 store 自己认 '1'，脏值在那一层就被挡掉
    else if (key === 'overdue') store.setOverdue(value);
  };

  const onFilterReset = () => {
    setSelectedKeys([]);
    store.reset();
  };

  // 概览条与筛选是同一个状态：点「处理中」那格等于把状态筛成处理中，再点一次退回全部
  const onStatSelect = (statusKey: string) => {
    const on = (store.get().filter.status as string) === statusKey;
    onFilter('status', on ? TICKET_ALL : statusKey);
  };

  const onAction = async (key: string, row: TicketItem) => {
    if (!canWrite) return;
    if (key === 'edit') openEdit(row);
    else if (key === 'delete') {
      const ok = await store.removeTicket(row.id);
      // 删掉的行不该继续占着勾选，否则批量栏的条数与实际不符
      if (ok) {
        setSelectedKeys((keys) => keys.filter((id) => id !== row.id));
        // 删除不可逆，成没成得当面说清：名字取这一行的名称字段
        pushToast(t('tickets.ui.deleted', { name: String(row.title ?? '') }));
      }
    }
  };

  const save = async (input: TicketInput, force = false) => {
    if (saving) return;

    setSaving(true);
    setSaveError('');
    const target = editing;
    const result = target
      ? force
        ? await store.updateTicket(target.id, pendingInput ?? input, { force: true })
        : await store.updateTicket(target.id, input)
      : await store.addTicket(input);
    setSaving(false);

    if (!result) {
      // 409：store 记下了是哪条冲突；把草稿留着，等人决定要不要覆盖
      const conflict = store.get().conflict;
      if (target && conflict && conflict.id === target.id) {
        setPendingInput(force ? (pendingInput ?? input) : input);
        setSaveError(t('tickets.ui.conflictHint'));
        return;
      }
      // 422 逐字段都标在输入框下面了，顶部就别再来一句笼统的「保存失败」
      const state = store.get();
      setSaveError(
        state.error ||
          (Object.keys(state.fieldErrors).length > 0 ? '' : t('tickets.ui.saveFailed')),
      );
      return;
    }
    // 成功也得回一句：弹层一关就什么都不说，人分不清是成了还是悄悄失败了
    pushToast(
      t(target ? 'tickets.ui.saved' : 'tickets.ui.created', {
        name: String(input.title ?? ''),
      }),
    );
    closeDialog();
  };

  // 「仍然保存我的」：用的是撞冲突时的草稿，不是弹层里可能被改过的那份
  const saveAnyway = (input: TicketInput) => {
    void save(pendingInput ?? input, true);
  };

  return (
    <>
      <ListPage
        title={t('tickets.title')}
        subtitle={t('tickets.subtitle')}
        stats={stats}
        statsTitle={t('tickets.ui.overview')}
        statActive={snapshot.filter.status}
        onStatSelect={onStatSelect}
        query={filters}
        queryTitle={t('tickets.ui.filters')}
        filterResetLabel={t('tickets.ui.resetFilters')}
        listTitle={t('tickets.listTitle')}
        columns={allColumns}
        summaryRow={summaryRow}
        rows={snapshot.result.rows}
        rowKey={(row) => row.id}
        actions={allActions}
        page={snapshot.page}
        pageSize={snapshot.pageSize}
        pageSizeOptions={TICKET_PAGE_SIZE_OPTIONS}
        total={snapshot.result.total}
        status={snapshot.status}
        error={snapshot.error}
        errorLinks={snapshot.errorLinks}
        onErrorLink={(link) => navigate(link.href)}
        emptyText={t('tickets.emptyText')}
        rowClickable
        conflictKeys={snapshot.conflictIds}
        savingKeys={snapshot.savingIds}
        selectable
        selectedKeys={selectedKeys}
        batchActions={batchActions}
        sorts={snapshot.sort}
        hiddenColumns={hiddenColumns}
        columnOrder={columnOrder}
        columnWidths={columnWidths}
        columnHint={columnHint}
        onShare={shareView}
        texts={listTexts}
        cellEditing={cellEditing}
        cellSaving={cellSaving}
        cellError={cellError}
        groupBy={groupBy}
        collapsedGroups={collapsedGroups}
        onCellEdit={openCellEdit}
        onCellCommit={commitCellEdit}
        onCellCancel={cancelCellEdit}
        onGroupToggle={toggleGroup}
        onSortChange={(key, additive) => store.setSort(key as TicketSortKey, additive)}
        onColumnToggle={toggleColumn}
        onColumnMove={moveColumn}
        onColumnResize={resizeColumn}
        onColumnReset={resetColumnView}
        onSelectionChange={(keys) => setSelectedKeys(keys)}
        onBatchAction={onBatchAction}
        onRowClick={(row) => navigate('/tickets/' + row.id + backTo('/tickets'))}
        onFilterChange={onFilter}
        onFilterReset={onFilterReset}
        onPageChange={(page) => store.setPage(page)}
        onPageSizeChange={(size) => store.setPageSize(size)}
        onRetry={() => void store.refresh()}
        onAction={onAction}
        headerActions={
          <>
            {canWrite ? (
              <Button theme="primary" onClick={openCreate}>
                {t('tickets.ui.create')}
              </Button>
            ) : null}
            <Button variant="outline" loading={exporting} onClick={exportCsv}>
              {t('tickets.ui.export')}
            </Button>
            {canWrite ? (
              <Button variant="outline" onClick={openImport}>
                {t('tickets.ui.import')}
              </Button>
            ) : null}
            {exporting ? (
              <Button variant="text" size="small" onClick={cancelExport}>
                {t('tickets.ui.cancelExport')}
              </Button>
            ) : null}
            {exportHint ? <span className="tds-hint">{exportHint}</span> : null}
          </>
        }
        toolbar={
          <>
            <SavedViews
              views={views}
              sharedViews={sharedViews}
              activeId={activeView?.id ?? ''}
              activeSharedId={activeSharedView?.id ?? ''}
              defaultName={defaultViewName}
              placeholder={t('tickets.ui.viewPlaceholder')}
              saveLabel={t('tickets.ui.saveView')}
              renameLabel={t('tickets.ui.renameView')}
              pinLabel={t('tickets.ui.pinView')}
              unpinLabel={t('tickets.ui.unpinView')}
              moveUpLabel={t('tickets.ui.moveUp')}
              moveDownLabel={t('tickets.ui.moveDown')}
              deleteLabel={t('tickets.ui.deleteView')}
              shareLabel={t('tickets.ui.shareView')}
              unshareLabel={t('tickets.ui.unshareView')}
              sharedHint={sharedHintText}
              hint={viewHint}
              onApply={applyView}
              onSave={saveView}
              onRename={renameView}
              onPin={pinView}
              onMove={moveView}
              onRemove={removeView}
              onPublish={publishView}
              onUnpublish={unpublishView}
            />

            {/* 分组：按哪一列把这一屏切成几块。它跟列设置一起进链接，分享出去也是同一屏 */}
            <label className="tds-group-picker">
              <span className="tds-group-picker-label">{t('tickets.ui.groupBy')}</span>
              <select
                className="tds-group-picker-select"
                value={groupBy}
                onChange={(event) => setGroup(event.target.value)}
              >
                <option value="">{t('tickets.ui.groupNone')}</option>
                {groupableColumns.map((column) => (
                  <option key={column.key} value={column.key}>
                    {column.label}
                  </option>
                ))}
              </select>
            </label>

            {/* 整屏预置：把这一屏发给同事，或套用同事发来的那一段 */}
            <div className="tds-preset">
              <button
                type="button"
                className="tds-preset-btn"
                onClick={() => void copyScreenPreset()}
              >
                {t('tickets.ui.presetCopy')}
              </button>
              <button type="button" className="tds-preset-btn" onClick={openPresetPaste}>
                {t('tickets.ui.presetPaste')}
              </button>
              {/* 操作单历史：回执关掉之后，改过什么还从这里翻得到 */}
              <button
                type="button"
                className="tds-preset-btn"
                onClick={() => void openBatchHistory()}
              >
                {t('tickets.ui.batchHistory')}
              </button>
            </div>
          </>
        }
        scope={
          snapshot.filter.customerId ? (
            <>
              <span className="tds-scope__text">
                {t('tickets.ui.scopeNote', { name: customerIdLabel(snapshot.filter.customerId) })}
              </span>
              <button
                type="button"
                className="tds-scope__clear"
                onClick={() => navigate('/tickets')}
              >
                {t('tickets.ui.scopeClear')}
              </button>
            </>
          ) : undefined
        }
        notice={
          batchUndo ? (
            <>
              <span className="tds-notice__text">
                {t('tickets.ui.batchUndoText', {
                  count: batchUndo.rows.length,
                  summary: batchUndoSummary,
                })}
              </span>
              <button
                type="button"
                className="tds-notice__action"
                disabled={batchUndoing}
                onClick={() => void undoBatch()}
              >
                {batchUndoing ? t('tickets.ui.batchUndoing') : t('tickets.ui.batchUndo')}
              </button>
              <button
                type="button"
                className="tds-notice__dismiss"
                onClick={() => rememberBatchUndo(null)}
              >
                {t('tickets.ui.batchUndoDismiss')}
              </button>
            </>
          ) : undefined
        }
        above={
          /* 共享视图撞车：一条要人做选择的提示，不是飘一下就没的 toast */
          <ConflictNotice
            conflict={sharedConflict}
            texts={sharedConflictTexts}
            busy={sharedConflictBusy}
            onKeepMine={keepMySharedVersion}
            onDiscard={dropSharedConflict}
          />
        }
      />

      <TicketFormDialog
        visible={dialogVisible}
        item={editing}
        names={dialogNames}
        relationOptions={relationOptions}
        relationSearches={relationSearches}
        relationCascades={relationCascades}
        submitting={saving}
        error={saveError}
        fieldErrors={snapshot.fieldErrors}
        secondary={
          pendingInput
            ? { label: t('tickets.ui.forceSave'), note: t('tickets.ui.forceSaveNote') }
            : undefined
        }
        hint="编号与列表顺序不变，保存后更新日期刷新为今天"
        onSubmit={save}
        onSecondary={saveAnyway}
        onCancel={closeDialog}
      />

      <Dialog
        visible={batchVisible}
        header={batchHeaderText}
        width={560}
        confirmBtn={{ content: t('tickets.ui.batchConfirm'), loading: batchSaving }}
        onConfirm={applyBatchPatch}
        onClose={() => setBatchVisible(false)}
      >
        <p className="tds-hint">{t('tickets.ui.batchHint', { count: batchTargets.length })}</p>
        {/* 改动清单：列头说清两列是什么，每行一对「字段 + 值」；只有一个枚举字段时字段列不出现 */}
        <div className="tds-batch-rows">
          <div className="tds-batch-row is-head" aria-hidden="true">
            <span className="tds-batch-cell is-field">
              {batchFields.length > 1 ? t('tickets.ui.batchField') : ''}
            </span>
            <span className="tds-batch-cell is-value">{t('tickets.ui.batchValue')}</span>
            {batchDrafts.length > 1 ? <span className="tds-batch-remove" /> : null}
          </div>
          {batchDrafts.map((draft, index) => (
            <div className="tds-batch-row" key={index}>
              {batchFields.length > 1 ? (
                <div className="tds-batch-cell is-field">
                  <TagPicker
                    label=""
                    options={batchDraftFieldKeys(index)}
                    selected={draft.key}
                    text={(value) => batchFieldLabel(value)}
                    inline
                    onPick={(value) => pickBatchDraftField(index, value)}
                  />
                </div>
              ) : null}
              <div className="tds-batch-cell is-value">
                <TagPicker
                  label=""
                  options={batchDraftChoices(index)}
                  selected={draft.value}
                  text={batchDraftText(index)}
                  inline
                  onPick={(value) => pickBatchDraftValue(index, value)}
                />
              </div>
              {batchDrafts.length > 1 ? (
                <button
                  type="button"
                  className="tds-batch-remove"
                  onClick={() => removeBatchDraft(index)}
                >
                  {t('tickets.ui.batchRemove')}
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {batchDrafts.length < batchFields.length ? (
          <button type="button" className="tds-batch-add" onClick={addBatchDraft}>
            {t('tickets.ui.batchAdd')}
          </button>
        ) : null}
        {batchError ? (
          <p className="tds-field-error" role="alert">
            {batchError}
          </p>
        ) : null}
      </Dialog>

      {/* CSV 导入：先看清哪些行能进、哪些行有问题，再一次性提交能进的那些 */}
      <Dialog
        visible={importVisible}
        header={t('tickets.ui.importTitle')}
        footer={false}
        width="620px"
        onClose={closeImport}
      >
        <div className="tds-import">
          <p className="tds-import-hint">{t('tickets.ui.importHint')}</p>
          <div className="tds-import-bar">
            <label className="tds-import-pick">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void pickImportFile(event)}
              />
              <span>{t('tickets.ui.importPick')}</span>
            </label>
            <Button variant="text" size="small" onClick={downloadImportTemplate}>
              {t('tickets.ui.importTemplate')}
            </Button>
            <span className="tds-import-note">{t('tickets.ui.importTemplateHint')}</span>
          </div>
          {importFileName ? (
            <p className="tds-import-file">
              {t('tickets.ui.importPicked', { name: importFileName })}
            </p>
          ) : null}
          {importResult ? (
            <>
              <div className="tds-import-summary">
                {importResult.rows.length > 0 ? (
                  <span className="tds-import-ready">
                    {t('tickets.ui.importReady', { count: importResult.rows.length })}
                  </span>
                ) : null}
                {importIssues.length > 0 ? (
                  <span className="tds-import-bad">
                    {t('tickets.ui.importIssues', { count: importIssues.length })}
                  </span>
                ) : null}
              </div>
              {importResult.ignored.length > 0 ? (
                <p className="tds-import-ignored">
                  {t('tickets.ui.importIgnored', {
                    columns: importResult.ignored.join(t('tickets.ui.listSeparator')),
                  })}
                </p>
              ) : null}
              {importIssues.length > 0 ? (
                <ol className="tds-import-issues">
                  {importIssues.map((issue) => (
                    <li key={issue.key}>
                      <span className="tds-import-line">
                        {t('tickets.ui.importLine', { line: issue.line })}
                      </span>
                      <span className="tds-import-message">{issue.message}</span>
                    </li>
                  ))}
                </ol>
              ) : importResult.rows.length === 0 ? (
                <p className="tds-import-empty">{t('tickets.ui.importEmpty')}</p>
              ) : null}
            </>
          ) : (
            <p className="tds-import-idle">{t('tickets.ui.importIdle')}</p>
          )}
          <div className="tds-import-footer">
            <Button variant="outline" onClick={closeImport}>
              {t('tickets.ui.cancel')}
            </Button>
            <Button
              theme="primary"
              loading={importSaving}
              disabled={importResult === null || importResult.rows.length === 0}
              onClick={() => void confirmImport()}
            >
              {t('tickets.ui.importConfirm', { count: importResult?.rows.length ?? 0 })}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 整屏预置：贴一段同事发来的文本，套用到这一屏 */}
      <Dialog
        visible={presetVisible}
        header={t('tickets.ui.presetTitle')}
        footer={null}
        width="560px"
        onClose={() => setPresetVisible(false)}
      >
        <div className="tds-preset-panel">
          <p className="tds-preset-hint">{t('tickets.ui.presetHint')}</p>
          <textarea
            className="tds-preset-input"
            rows={5}
            spellCheck={false}
            value={presetText}
            placeholder={t('tickets.ui.presetPlaceholder')}
            onChange={(event) => setPresetText(event.target.value)}
          />
          {presetError ? (
            <p className="tds-field-error" role="alert">
              {presetError}
            </p>
          ) : null}
          <div className="tds-preset-footer">
            <Button variant="outline" onClick={() => setPresetVisible(false)}>
              {t('tickets.ui.cancel')}
            </Button>
            <Button theme="primary" onClick={applyScreenPreset}>
              {t('tickets.ui.presetApply')}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 操作单历史：回执关掉之后，改过什么还从这里翻得到 */}
      <BatchHistoryDrawer
        open={batchHistoryOpen}
        rows={batchHistoryEntries}
        loading={batchHistoryLoading}
        undoingId={batchHistoryUndoing}
        texts={batchHistoryTexts}
        onClose={() => setBatchHistoryOpen(false)}
        onUndo={(id) => void undoBatchFromHistory(id)}
      />

      {/* 写操作的回执容器：保存 / 删除 / 批量改完都在这里出声音 */}
      <Toasts />
    </>
  );
}
