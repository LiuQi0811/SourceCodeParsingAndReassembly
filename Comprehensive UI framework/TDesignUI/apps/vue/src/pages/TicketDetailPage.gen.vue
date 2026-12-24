<script lang="ts" setup>
import { DetailPage, TagPicker, Toasts, pushToast } from '@tdesignui/ui-kit/vue';
import TicketFormDialog from '../components/gen/TicketFormDialog.vue';
import { useI18n } from '../i18n';
import type {
  DetailField,
  HeroFact,
  FormSelectOption,
  FormSelectSearch,
  FormSelectCascade,
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_TICKET_FILTER,
  ticketQueryFromSearch,
  fetchTickets,
  getTicket,
  fetchTicketActivity,
  patchTicket,
  updateTicket,
  type TicketInput,
  type TicketActivity,
  type TicketPatch,
  TICKET_ACTIVITY_LIMIT,
  ticketStatusTheme,
  type TicketPriority,
  type TicketStatus,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  getCustomer,
  ccCustomerIdsCascadeQuery,
  type CustomerItem,
  type TicketItem,
} from '@tdesignui/demo-domain';
import {
  allows,
  csvStamp,
  dateWithDelta,
  downloadCsv,
  isHttpError,
  parseAttachments,
  readFieldErrors,
  safeBackTarget,
  toCsv,
} from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

/** 详情分段：字段键 → 段标题（编号 / 状态 / 更新时间归页头，不在这里） */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  title: '基本信息',
  owner: '基本信息',
  priority: '处理安排',
  dueAt: '处理安排',
  customerId: '关联客户',
  ccCustomerIds: '关联客户',
  note: '处理备注',
  attachments: '处理备注',
};

// 详情按路由参数取一条：配了后端走 GET /tickets/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
// 详情页的标题与按钮文案也走字典，切语言时跟着换
const { t } = useI18n();
// 详情页的枚举展示也走字典：键与列表页的枚举单元格是同一批
const priorityText = (value: TicketPriority) => t(`tickets.enum.priority.${value}`);
const statusText = (value: TicketStatus) => t(`tickets.enum.status.${value}`);
const item = ref<TicketItem | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');
// 上下条要用的相邻记录（编号 + 名字）：详情页没有列表 store，取一次放这儿
const siblings = ref<readonly { id: string; label: string }[]>([]);

// 页头：状态胶囊 + 元信息（编号 · 更新时间）。数据还没回来就不传，别先闪一个空胶囊
const heroBadge = computed(() =>
  item.value
    ? { label: statusText(item.value.status), theme: ticketStatusTheme(item.value.status) }
    : undefined,
);
const heroMeta = computed(() =>
  item.value
    ? [
        { label: t('tickets.ui.id'), value: item.value.id },
        { label: t('tickets.ui.updatedAtFull'), value: item.value.updatedAt },
      ]
    : [],
);
// 页头事实里有 when.via：要判的是关联记录上的字段，那条记录得单独取一趟
const factCustomer = ref<CustomerItem | null>(null);
const factCcCustomer = ref<CustomerItem[]>([]);

// 页头关键事实：hours / dueAt（有条件） / ccCustomerIds（有条件） 这些决定「要不要现在处理」的数字，从字段区提到标题下面
const heroFacts = computed<HeroFact[]>(() =>
  item.value
    ? [
        { label: t('tickets.field.hours'), value: item.value.hours.toLocaleString('zh-CN') },
        ...(['open', 'doing'].includes(item.value.status) &&
        ['active', 'paused'].includes(
          (factCustomer.value?.id === item.value?.customerId ? factCustomer.value : null)?.[
            'status'
          ] ?? '',
        )
          ? [{ label: t('tickets.field.dueAt'), value: dateWithDelta(item.value.dueAt, t) }]
          : []),
        ...((factCcCustomer.value ?? [])
          .filter((one) => (item.value?.ccCustomerIds ?? '').split(',').includes(one.id))
          .some((one) => ['pending'].includes(one?.['status'] ?? ''))
          ? [
              {
                label: t('tickets.field.ccCustomerIds'),
                value: ccCustomerIdsLabel(item.value.ccCustomerIds),
              },
            ]
          : []),
      ]
    : [],
);

async function load() {
  status.value = 'loading';
  error.value = '';
  try {
    item.value = await getTicket(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('tickets.ui.loadFailed');
    status.value = 'error';
  }
  // 相邻记录和主体并行取：拿到就用，拿不到只是少一条上下条，详情照常看
  if (item.value) void loadSiblings();
}

/*
 * 上下条的顺序：跟着「进来前那一屏」的筛选与排序走 —— 列表按状态筛过、按截止日期排过，
 * 这里就按同一套编号；一律用默认筛选的话，从「处理中」那屏点进来，点「下一条」会跳到别屏的单子。
 * 没带 from（直接敲地址、站内链接）就退回默认筛选。失败就整块不出现，详情照常看。
 */
async function loadSiblings() {
  const from = typeof route.query.from === 'string' ? route.query.from : '';
  try {
    const page = await fetchTickets(ticketQueryFromSearch(from));
    siblings.value = page.rows.map((row) => ({
      id: row.id,
      label: String(row.title ?? ''),
    }));
  } catch {
    siblings.value = [];
  }
}

/*
 * 上一条 / 下一条：href 带着列表传来的 from，
 * 这样从筛过的列表点进来，看完几条再「返回列表」还是原来那一屏。
 */
const neighbors = computed(() => {
  const data = item.value;
  if (!data) return undefined;
  const index = siblings.value.findIndex((row) => row.id === data.id);
  if (index < 0) return undefined;
  const from = typeof route.query.from === 'string' ? route.query.from : '';
  const hrefOf = (id: string) => `/tickets/${id}${from ? `?from=${encodeURIComponent(from)}` : ''}`;
  const pick = (offset: number) => {
    const row = siblings.value[index + offset];
    return row ? { label: row.label, href: hrefOf(row.id), hint: row.id } : undefined;
  };
  return {
    prev: pick(-1),
    next: pick(1),
    position: t('tickets.ui.positionIn', {
      index: index + 1,
      total: siblings.value.length,
    }),
    // 到头那一侧留个方向词，只画灰箭头会被读成破折号
    labels: {
      prev: t('tickets.ui.prevItem'),
      next: t('tickets.ui.nextItem'),
    },
  };
});

// 同一路由只换 :id（上下条、站内链接）时组件不会重新挂载，盯一下参数再取一次
watch(
  () => String(route.params.id ?? ''),
  () => void load(),
);

onMounted(load);

// 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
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

const auth = useAuth();
onMounted(async () => {
  if (allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    const page = await fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 100 });
    customerIdOptions.value = page.rows.map((row) => ({ value: row.id, label: row.name }));
    ccCustomerIdsOptions.value = page.rows.map((row) => ({ value: row.id, label: row.name }));
  }
});

// 弹层里的下拉：详情页也要给候选项，否则编辑时只有编号、没有可选项
const relationOptions = computed<Record<string, FormSelectOption[]>>(() => ({
  customerId: customerIdOptions.value,
  ccCustomerIds: ccCustomerIdsOptions.value,
}));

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

// 取页头事实要判的那几条关联记录。取不到（没读权限 / 已被删）就当条件不成立：
// 页头说的是「要不要现在处理」，判不准的时候不如不出现
async function loadFactRecords() {
  const factCustomerKey = item.value?.customerId ?? '';
  if (factCustomerKey === '' || !allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    factCustomer.value = null;
  } else {
    try {
      factCustomer.value = await getCustomer(factCustomerKey);
    } catch {
      factCustomer.value = null;
    }
  }
  const factCcCustomerKey = item.value?.ccCustomerIds ?? '';
  if (factCcCustomerKey === '' || !allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    factCcCustomer.value = [];
  } else {
    // 多选关联：点到的几家一起取，一家都没成功也只是一只空数组
    const rows = await Promise.all(
      factCcCustomerKey.split(',').map((id) => getCustomer(id).catch(() => null)),
    );
    factCcCustomer.value = rows.filter((row): row is CustomerItem => row !== null);
  }
}

// 换了一条记录、或者刚刷新过权限，都要重新取：能不能读也跟着权限变
watch(
  () =>
    [
      item.value?.customerId ?? '',
      item.value?.ccCustomerIds ?? '',
      auth.value.user?.permissions.join('|') ?? '',
    ].join('|'),
  () => void loadFactRecords(),
);

/*
 * 处理记录：谁在什么时候把哪个字段从什么改成了什么。
 * 平时只读；每条流水能撤回一条（改回它之前的取值），撤回本身也会变成一条新流水。
 */
const activityRows = ref<TicketActivity[]>([]);
const activityStatus = ref<'loading' | 'ready' | 'error'>('loading');
// 正在撤回的那条：按钮置灰用，也顺手挡住连点发出的第二个请求
const revertingId = ref('');
const activityError = ref('');

async function loadActivity(id: string) {
  if (id === '') {
    activityRows.value = [];
    activityStatus.value = 'ready';
    return;
  }
  activityStatus.value = 'loading';
  try {
    // 只留最近几条：这块讲「最近发生了什么」，再往前翻是审计日志的事
    activityRows.value = (await fetchTicketActivity(id)).slice(0, TICKET_ACTIVITY_LIMIT);
    activityStatus.value = 'ready';
  } catch {
    activityRows.value = [];
    activityStatus.value = 'error';
  }
}

// 换记录、或者刚保存过（updatedAt 变了）都要重取：改完就该立刻看见自己那条流水
watch(
  () => [item.value?.id ?? '', item.value?.updatedAt ?? ''].join('|'),
  () => void loadActivity(item.value?.id ?? ''),
);

// 处理记录里的值：枚举查字典、长文本（备注这类）截一下，空值统一说「—」。
// 服务端记的是原始值，怎么念给用户听是前端的事，两端同一份口径
function activityValueLabel(field: string, value: string): string {
  if (value === '') return t('tickets.ui.emptyCell');
  const text = value.length > 40 ? `${value.slice(0, 40)}…` : value;
  switch (field) {
    case 'priority':
      return priorityText(text as TicketPriority);
    case 'status':
      return statusText(text as TicketStatus);
    default:
      return text;
  }
}

// 字段名走列名字典；万一服务端新加了字段、前端字典还没跟上，就显示 key 本身，别把这条流水藏掉
function activityFieldLabel(field: string): string {
  const key = `tickets.field.${field}`;
  const label = t(key);
  return label === key ? field : label;
}
// 这条流水说的是哪个字段，现在等于什么：只在「值没再被人动过」时才允许撤回
function currentValueOf(field: string): string {
  const data = item.value as unknown as Record<string, unknown> | null;
  return String(data?.[field] ?? '');
}

// 撤回的前提：这条之前有值（新建那条 from 是空串，没得回）、现在仍是它改成的那个值。
// 中间被人再改过就不给撤 —— 撤回去等于把别人后来的改动一起抹掉
function canRevert(row: TicketActivity): boolean {
  return row.from !== '' && row.to !== row.from && currentValueOf(row.field) === row.to;
}

// 流水里的值一律是字符串，写回时按字段本来的类型还原
function activityPatchValue(field: string, value: string): string | number {
  switch (field) {
    case 'hours':
      // 流水里记的是字符串，落库要还原成数字，否则 12 会被当成 `'12'` 写回去
      return Number(value);
    default:
      return value;
  }
}

// 撤回：把这条改回它之前的取值。写回本身也是一次改动 —— 服务端会再记一条流水，
// 所以「撤回过」也看得见，历史里不留一个无声的空洞
async function revertEntry(entry: { id: string; field: string; from: string }) {
  const data = item.value;
  if (!data || revertingId.value !== '') return;
  revertingId.value = entry.id;
  activityError.value = '';
  try {
    // 带上打开这条时的版本号：中途别人又改过，后端 409 拦下来，而不是把我这份盖上去
    await patchTicket(
      data.id,
      { [entry.field]: activityPatchValue(entry.field, entry.from) } as TicketPatch,
      data.updatedAt,
    );
    pushToast(t('tickets.ui.reverted', { field: activityFieldLabel(entry.field) }));
    // 重新拉这一条：值回来了，流水里也多出「改回去」那一条
    await load();
  } catch (err) {
    activityError.value = err instanceof Error ? err.message : t('tickets.ui.revertFailed');
  } finally {
    revertingId.value = '';
  }
}

// 一条流水拼成一句话：字段名与取值都查字典，切语言时会跟着重算
const activityItems = computed(() =>
  activityRows.value.map((row) => ({
    id: row.id,
    // 原始时间，给 <time datetime> 用
    raw: row.at,
    // 列表上只显示 MM-DD HH:mm：年份在这种「最近发生」的流水里没信息量
    at: row.at.slice(5, 16),
    // 撤回要改回的是「这条之前的那个值」：字段名与旧值原样交给撤回函数
    field: row.field,
    from: row.from,
    // 导出要分开的三样：谁改的、改前、改后（句子里是拼好的，文件里要各占一列）
    actor: row.actor || t('tickets.ui.activityAnonymous'),
    fromText: activityValueLabel(row.field, row.from),
    toText: activityValueLabel(row.field, row.to),
    revertable: canRevert(row),
    text: t('tickets.ui.activityLine', {
      actor: row.actor || t('tickets.ui.activityAnonymous'),
      field: activityFieldLabel(row.field),
      from: activityValueLabel(row.field, row.from),
      to: activityValueLabel(row.field, row.to),
    }),
  })),
);

/*
 * 按字段筛流水：一条单子被改过十来次之后，「工时到底被谁动过」在时间线里根本捞不出来。
 * 选项只列真的出现过记录的字段 —— 从没被改过的字段摆在筛选项里只是噪音。
 */
const activityFieldFilter = ref<string>('all');
const activityFieldOptions = computed<string[]>(() => {
  const seen: string[] = [];
  for (const row of activityRows.value) {
    if (!seen.includes(row.field)) seen.push(row.field);
  }
  return ['all', ...seen];
});
const activityFieldText = (value: string) =>
  value === 'all' ? t('tickets.ui.activityAllFields') : activityFieldLabel(value);
// 筛出来的那几条：按钮与时间不变，只是换了一种看法
const activityVisible = computed(() =>
  activityFieldFilter.value === 'all'
    ? activityItems.value
    : activityItems.value.filter((entry) => entry.field === activityFieldFilter.value),
);

/*
 * 导出一份处理记录：要复盘「这单被谁来回拨过」的时候，屏幕上只能看，带不走。
 * 导的是「现在筛出来的那几条」—— 屏幕上看到什么，文件里就是什么；
 * 时间用原始值，导出不该丢年份与秒。
 */
function exportActivity() {
  const rows = activityVisible.value;
  if (rows.length === 0) return;
  const header = [
    t('tickets.activity.colAt'),
    t('tickets.activity.colActor'),
    t('tickets.activity.colField'),
    t('tickets.activity.colFrom'),
    t('tickets.activity.colTo'),
  ];
  const body = rows.map((entry) => [
    entry.raw,
    entry.actor,
    activityFieldLabel(entry.field),
    entry.fromText,
    entry.toText,
  ]);
  downloadCsv(
    `tickets-activity-${item.value?.id ?? 'unknown'}-${csvStamp()}.csv`,
    toCsv([header, ...body]),
  );
}

const fields = computed<DetailField[]>(() => {
  const data = item.value;
  if (!data) return [];
  return [
    { key: 'title', label: t('tickets.field.title'), value: data.title },
    { key: 'owner', label: t('tickets.field.owner'), value: data.owner },
    { key: 'priority', label: t('tickets.field.priority'), value: priorityText(data.priority) },
    ...(['open', 'doing'].includes(data.status) &&
    ['active', 'paused'].includes(
      (factCustomer.value?.id === item.value?.customerId ? factCustomer.value : null)?.['status'] ??
        '',
    )
      ? []
      : [{ key: 'dueAt', label: t('tickets.field.dueAt'), value: data.dueAt }]),
    {
      key: 'customerId',
      label: t('tickets.field.customerId'),
      value: customerIdLabel(data.customerId),
      href: data.customerId
        ? '/customers/' + encodeURIComponent(String(data.customerId))
        : undefined,
    },
    ...((factCcCustomer.value ?? [])
      .filter((one) => (item.value?.ccCustomerIds ?? '').split(',').includes(one.id))
      .some((one) => ['pending'].includes(one?.['status'] ?? ''))
      ? []
      : [
          {
            key: 'ccCustomerIds',
            label: t('tickets.field.ccCustomerIds'),
            value: ccCustomerIdsLabel(data.ccCustomerIds),
          },
        ]),
    { key: 'note', label: t('tickets.field.note'), value: data.note, wide: true },
    {
      key: 'attachments',
      label: t('tickets.field.attachments'),
      value: '',
      attachments: parseAttachments(data.attachments),
      attachmentsEmpty: t('tickets.ui.noAttachment'),
      wide: true,
    },
  ];
});

/*
 * 手写层扩展点：追加字段排在生成字段之后，只读展示。
 */
const props = defineProps<{ extraFields?: DetailField[] }>();
const allFields = computed(() => [...fields.value, ...(props.extraFields ?? [])]);

// 分段：段标题与顺序都由 spec 定；页面追加的字段（没有 section）落在无标题那段
const detailSections = computed(() => {
  const order: string[] = [];
  const buckets = new Map<string, DetailField[]>();
  for (const field of allFields.value) {
    const title = DETAIL_SECTION[field.key] ?? '';
    const bucket = buckets.get(title);
    if (bucket) bucket.push(field);
    else {
      buckets.set(title, [field]);
      order.push(title);
    }
  }
  // 段标题也走字典：spec 里的段名是键的一部分，切语言时同一段整块换掉。
  // 段标题跟段里第一个字段同名时（如「处理备注」段下的「处理备注」字段），标题只是把同一句话说两遍，省掉
  return order.map((title) => {
    const fields = buckets.get(title) ?? [];
    const label = title === '' ? '' : t(`tickets.section.${title}`);
    const redundant = label !== '' && label === fields[0]?.label;
    return { title: redundant ? '' : label, fields };
  });
});
// 从筛选后的列表点进来时带着 ?from=<列表地址>，返回就原样回去；手改的怪值回落到列表首页
function back() {
  void router.push(safeBackTarget(route.query.from, '/tickets'));
}

// 关联字段给的是站内路径（如 /customers/C-1001），照原样推过去
function follow(href: string) {
  void router.push(href);
}

/*
 * 编辑：与列表页共用同一个弹层（生成的 TicketFormDialog），字段和校验都没有第二份。
 * 保存成功就重新拉这一条，页面上看到的是服务端回来的值，不是本地草稿。
 */
const dialogVisible = ref(false);
const saving = ref(false);
const saveError = ref('');
// 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
const saveFieldErrors = ref<Record<string, string>>({});
// 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
const pendingInput = ref<TicketInput | null>(null);
// 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
const editBase = ref<TicketItem | null>(null);
const FORCE_ACTION = computed(() => ({
  label: t('tickets.ui.forceSave'),
  note: t('tickets.ui.forceSaveNote'),
}));
const forceAction = computed(() => (pendingInput.value ? FORCE_ACTION.value : undefined));
// 重名检查要一份排除自己的名单：详情页没有列表 store，就按分页接口拉一页大的
const dialogNames = ref<readonly string[]>([]);

async function openEdit() {
  saveError.value = '';
  saveFieldErrors.value = {};
  pendingInput.value = null;
  editBase.value = item.value;
  dialogVisible.value = true;
  const current = item.value;
  try {
    const page = await fetchTickets({
      ...DEFAULT_TICKET_FILTER,
      page: 1,
      pageSize: 200,
    });
    dialogNames.value = page.rows.filter((row) => row.id !== current?.id).map((row) => row.title);
  } catch {
    // 拉不到名单就不拦重名：宁可放过，也别让人连编辑都打不开
    dialogNames.value = [];
  }
}

function closeDialog() {
  dialogVisible.value = false;
  saveError.value = '';
  saveFieldErrors.value = {};
  pendingInput.value = null;
}

async function save(input: TicketInput, force = false) {
  const current = item.value;
  if (!current || saving.value) return;
  saving.value = true;
  saveError.value = '';
  saveFieldErrors.value = {};
  try {
    // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
    const updated = await updateTicket(
      current.id,
      input,
      force ? undefined : current.updatedAt,
      force,
    );
    if (!updated) {
      saveError.value = t('tickets.ui.saveFailed');
      return;
    }
    // 详情页改完也要回一句：弹层关上就什么都没说，人不敢确定已经落库
    pushToast(t('tickets.ui.saved', { name: String(input.title ?? '') }));
    closeDialog();
    await load();
  } catch (err) {
    // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
    if (isHttpError(err) && err.status === 409 && !force) {
      pendingInput.value = input;
      saveError.value = t('tickets.ui.conflictHint');
      await load();
      return;
    }
    // 422：服务端逐字段说哪里不合格，弹层直接标在对应输入框上
    saveFieldErrors.value = isHttpError(err) && err.status === 422 ? readFieldErrors(err.body) : {};
    // 逐字段都写清楚了，就别在顶部再喊一遍方法和地址
    saveError.value =
      Object.keys(saveFieldErrors.value).length > 0
        ? ''
        : err instanceof Error
          ? err.message
          : t('tickets.ui.saveFailed');
  } finally {
    saving.value = false;
  }
}

// 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
function saveAnyway(input: TicketInput) {
  void save(pendingInput.value ?? input, true);
}
</script>

<template>
  <DetailPage
    :title="t('tickets.detailTitle')"
    :subtitle="t('tickets.detailSubtitle')"
    :badge="heroBadge"
    :meta="heroMeta"
    :facts="heroFacts"
    :back-label="t('tickets.backLabel')"
    :action-label="t('tickets.editLabel')"
    :fields="allFields"
    :sections="detailSections"
    :neighbors="neighbors"
    :status="status"
    :error="error"
    @back="back"
    @action="openEdit"
    @follow="follow"
  />
  <!-- 处理记录：一行一条，最近的在最上；能撤回的那条右侧挂按钮，其余只有一句话 -->
  <section class="tds-activity" aria-labelledby="tds-activity-title">
    <header class="tds-activity-head">
      <h2 id="tds-activity-title" class="tds-activity-title">
        {{ t('tickets.activity.title') }}
      </h2>
      <span v-if="activityStatus === 'ready'" class="tds-activity-count">
        {{ t('tickets.ui.activityCount', { count: activityVisible.length }) }}
      </span>
      <!-- 导出这一屏：复盘要带走一份，屏幕上只能看 -->
      <button
        v-if="activityStatus === 'ready' && activityVisible.length > 0"
        type="button"
        class="tds-activity-export"
        @click="exportActivity"
      >
        {{ t('tickets.ui.activityExport') }}
      </button>
    </header>
    <!-- 只有一个字段被改过时没有可筛的东西：那一行不出现，省得摆一排只有一个选项 -->
    <TagPicker
      v-if="activityFieldOptions.length > 2"
      :label="''"
      :options="activityFieldOptions"
      :selected="activityFieldFilter"
      :text="activityFieldText"
      inline
      @pick="(value) => (activityFieldFilter = value)"
    />
    <p v-if="activityStatus === 'loading'" class="tds-activity-note">
      {{ t('tickets.ui.loading') }}
    </p>
    <p v-else-if="activityStatus === 'error'" class="tds-activity-note">
      {{ t('tickets.ui.activityFailed') }}
    </p>
    <p v-else-if="activityVisible.length === 0" class="tds-activity-note">
      {{
        activityFieldFilter === 'all'
          ? t('tickets.ui.activityEmpty')
          : t('tickets.ui.activityFilterEmpty')
      }}
    </p>
    <ol v-else class="tds-activity-list">
      <li v-for="entry in activityVisible" :key="entry.id" class="tds-activity-item">
        <span class="tds-activity-dot" aria-hidden="true" />
        <p class="tds-activity-line">{{ entry.text }}</p>
        <button
          v-if="entry.revertable"
          type="button"
          class="tds-activity-revert"
          :title="t('tickets.ui.revertHint')"
          :disabled="revertingId === entry.id"
          @click="revertEntry(entry)"
        >
          {{ revertingId === entry.id ? t('tickets.ui.reverting') : t('tickets.ui.revert') }}
        </button>
        <time class="tds-activity-time" :datetime="entry.raw">{{ entry.at }}</time>
      </li>
    </ol>
    <p v-if="activityError" class="tds-activity-note is-error" role="alert">
      {{ activityError }}
    </p>
  </section>

  <TicketFormDialog
    :visible="dialogVisible"
    :item="editBase"
    :names="dialogNames"
    :relation-options="relationOptions"
    :relation-searches="relationSearches"
    :relation-cascades="relationCascades"
    :submitting="saving"
    :error="saveError"
    :field-errors="saveFieldErrors"
    :secondary="forceAction"
    :hint="t('tickets.ui.reloadHint')"
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />

  <!-- 详情页保存成功也回一句，和列表页同一个队列 -->
  <Toasts />
</template>
