<script lang="ts" setup>
import { DetailPage, RelatedList, Toasts, pushToast } from '@tdesignui/ui-kit/vue';
import CustomerFormDialog from '../components/gen/CustomerFormDialog.vue';
import { useI18n } from '../i18n';
import type { DetailField, HeroFact, RelatedRow } from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_CUSTOMER_FILTER,
  customerQueryFromSearch,
  fetchCustomers,
  getCustomer,
  updateCustomer,
  type CustomerInput,
  customerStatusTheme,
  type CustomerLevel,
  type CustomerStatus,
  DEFAULT_TICKET_FILTER,
  fetchTickets,
  TICKET_PERMISSION_READ,
  ticketStatusTheme,
  type TicketItem,
  type CustomerItem,
} from '@tdesignui/demo-domain';
import {
  allows,
  amountWithRatio,
  isHttpError,
  parseAttachments,
  readFieldErrors,
  safeBackTarget,
} from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

/** 详情分段：字段键 → 段标题（编号 / 状态 / 更新时间归页头，不在这里） */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  name: '基本信息',
  owner: '基本信息',
  usedCredit: '商业条款',
  signedAt: '商业条款',
  note: '备注',
  contracts: '合同',
};

// 详情按路由参数取一条：配了后端走 GET /customers/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
// 详情页的标题与按钮文案也走字典，切语言时跟着换
const { t } = useI18n();
// 详情页的枚举展示也走字典：键与列表页的枚举单元格是同一批
const levelText = (value: CustomerLevel) => t(`customers.enum.level.${value}`);
const statusText = (value: CustomerStatus) => t(`customers.enum.status.${value}`);
const item = ref<CustomerItem | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');
// 上下条要用的相邻记录（编号 + 名字）：详情页没有列表 store，取一次放这儿
const siblings = ref<readonly { id: string; label: string }[]>([]);

// 页头：状态胶囊 + 元信息（编号 · 更新时间）。数据还没回来就不传，别先闪一个空胶囊
const heroBadge = computed(() =>
  item.value
    ? { label: statusText(item.value.status), theme: customerStatusTheme(item.value.status) }
    : undefined,
);
const heroMeta = computed(() =>
  item.value
    ? [
        { label: t('customers.ui.id'), value: item.value.id },
        { label: t('customers.ui.updatedAtFull'), value: item.value.updatedAt },
      ]
    : [],
);
// 页头关键事实：level / creditLimit / usedCredit（有条件） / signedAt（有条件） 这些决定「要不要现在处理」的数字，从字段区提到标题下面
const heroFacts = computed<HeroFact[]>(() =>
  item.value
    ? [
        { label: t('customers.field.level'), value: levelText(item.value.level) },
        {
          label: t('customers.field.creditLimit'),
          value:
            auth.value && allows(auth.value, 'customers:credit')
              ? item.value.creditLimit.toLocaleString('zh-CN')
              : t('customers.ui.notAllowed'),
        },
        ...(['active', 'paused'].includes(item.value.status)
          ? [
              {
                label: t('customers.field.usedCredit'),
                value:
                  auth.value &&
                  allows(auth.value, 'customers:credit') &&
                  allows(auth.value, 'customers:credit')
                    ? amountWithRatio(item.value.usedCredit, item.value.creditLimit, t)
                    : t('customers.ui.notAllowed'),
              },
            ]
          : []),
        ...(String(item.value.status ?? '').trim() === 'active'
          ? [{ label: t('customers.field.signedAt'), value: item.value.signedAt }]
          : []),
      ]
    : [],
);

async function load() {
  status.value = 'loading';
  error.value = '';
  try {
    item.value = await getCustomer(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('customers.ui.loadFailed');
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
    const page = await fetchCustomers(customerQueryFromSearch(from));
    siblings.value = page.rows.map((row) => ({
      id: row.id,
      label: String(row.name ?? ''),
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
  const hrefOf = (id: string) =>
    `/customers/${id}${from ? `?from=${encodeURIComponent(from)}` : ''}`;
  const pick = (offset: number) => {
    const row = siblings.value[index + offset];
    return row ? { label: row.label, href: hrefOf(row.id), hint: row.id } : undefined;
  };
  return {
    prev: pick(-1),
    next: pick(1),
    position: t('customers.ui.positionIn', {
      index: index + 1,
      total: siblings.value.length,
    }),
    // 到头那一侧留个方向词，只画灰箭头会被读成破折号
    labels: {
      prev: t('customers.ui.prevItem'),
      next: t('customers.ui.nextItem'),
    },
  };
});

// 同一路由只换 :id（上下条、站内链接）时组件不会重新挂载，盯一下参数再取一次
watch(
  () => String(route.params.id ?? ''),
  () => void load(),
);

// 反向区跟着主体走：主体先在、这一块后到，取的过程中不挡住详情本身
onMounted(async () => {
  await load();
  void loadRelatedTickets();
});

// 反向区「该客户的工单」：只取 2 条，多了用「看全部」引到那边已经筛好的列表
const relatedTicketsRows = ref<RelatedRow[]>([]);
const relatedTicketsTotal = ref(0);
const relatedTicketsLoading = ref(false);
const relatedTicketsError = ref('');

async function loadRelatedTickets() {
  const current = item.value;
  relatedTicketsError.value = '';
  if (!current) {
    relatedTicketsRows.value = [];
    relatedTicketsTotal.value = 0;
    return;
  }
  // 没读权限就不问：宁可这一块空着，也别让人看见一行「无权查看」
  if (!allows(auth.value, TICKET_PERMISSION_READ)) {
    relatedTicketsRows.value = [];
    relatedTicketsTotal.value = 0;
    return;
  }
  relatedTicketsLoading.value = true;
  try {
    const page = await fetchTickets({
      ...DEFAULT_TICKET_FILTER,
      customerId: current.id,
      page: 1,
      pageSize: 2,
      sorts: 'dueAt:asc',
    });
    relatedTicketsRows.value = page.rows.map((row: TicketItem) => ({
      key: row.id,
      title: row.title,
      href: `/tickets/${encodeURIComponent(row.id)}`,
      meta: row.dueAt,
      tag: { text: t(`tickets.enum.status.${row.status}`), theme: ticketStatusTheme(row.status) },
    }));
    relatedTicketsTotal.value = page.total;
  } catch (err) {
    // 主体已经画出来了，这一块取不到就只在这里说一句，别把整页翻成错误态
    relatedTicketsError.value =
      err instanceof Error ? err.message : t('customers.ui.relatedFailed');
  } finally {
    relatedTicketsLoading.value = false;
  }
}
const auth = useAuth();

// 权限变了（多半是刚点「刷新权限」）：重新取这一条，新字段才会出现在回包里
// 旧的 item 里没有这个键，光把列放开只会显示空白
watch(
  () => auth.value.user?.permissions.join('|') ?? '',
  () => void load(),
);
const fields = computed<DetailField[]>(() => {
  const data = item.value;
  if (!data) return [];
  return [
    { key: 'name', label: t('customers.field.name'), value: data.name },
    { key: 'owner', label: t('customers.field.owner'), value: data.owner },
    ...(['active', 'paused'].includes(data.status)
      ? []
      : [
          {
            key: 'usedCredit',
            label: t('customers.field.usedCredit'),
            value:
              auth.value && allows(auth.value, 'customers:credit')
                ? data.usedCredit.toLocaleString('zh-CN')
                : t('customers.ui.notAllowed'),
          },
        ]),
    ...(String(data.status ?? '').trim() === 'active'
      ? []
      : [{ key: 'signedAt', label: t('customers.field.signedAt'), value: data.signedAt }]),
    { key: 'note', label: t('customers.field.note'), value: data.note, wide: true },
    {
      key: 'contracts',
      label: t('customers.field.contracts'),
      value: '',
      attachments: parseAttachments(data.contracts),
      attachmentsEmpty: t('customers.ui.noAttachment'),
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
    const label = title === '' ? '' : t(`customers.section.${title}`);
    const redundant = label !== '' && label === fields[0]?.label;
    return { title: redundant ? '' : label, fields };
  });
});
// 从筛选后的列表点进来时带着 ?from=<列表地址>，返回就原样回去；手改的怪值回落到列表首页
function back() {
  void router.push(safeBackTarget(route.query.from, '/customers'));
}

// 关联字段给的是站内路径（如 /customers/C-1001），照原样推过去
function follow(href: string) {
  void router.push(href);
}

/*
 * 编辑：与列表页共用同一个弹层（生成的 CustomerFormDialog），字段和校验都没有第二份。
 * 保存成功就重新拉这一条，页面上看到的是服务端回来的值，不是本地草稿。
 */
const dialogVisible = ref(false);
const saving = ref(false);
const saveError = ref('');
// 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
const saveFieldErrors = ref<Record<string, string>>({});
// 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
const pendingInput = ref<CustomerInput | null>(null);
// 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
const editBase = ref<CustomerItem | null>(null);
const FORCE_ACTION = computed(() => ({
  label: t('customers.ui.forceSave'),
  note: t('customers.ui.forceSaveNote'),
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
    const page = await fetchCustomers({
      ...DEFAULT_CUSTOMER_FILTER,
      page: 1,
      pageSize: 200,
    });
    dialogNames.value = page.rows.filter((row) => row.id !== current?.id).map((row) => row.name);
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

async function save(input: CustomerInput, force = false) {
  const current = item.value;
  if (!current || saving.value) return;
  saving.value = true;
  saveError.value = '';
  saveFieldErrors.value = {};
  try {
    // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
    const updated = await updateCustomer(
      current.id,
      input,
      force ? undefined : current.updatedAt,
      force,
    );
    if (!updated) {
      saveError.value = t('customers.ui.saveFailed');
      return;
    }
    // 详情页改完也要回一句：弹层关上就什么都没说，人不敢确定已经落库
    pushToast(t('customers.ui.saved', { name: String(input.name ?? '') }));
    closeDialog();
    await load();
    void loadRelatedTickets();
  } catch (err) {
    // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
    if (isHttpError(err) && err.status === 409 && !force) {
      pendingInput.value = input;
      saveError.value = t('customers.ui.conflictHint');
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
          : t('customers.ui.saveFailed');
  } finally {
    saving.value = false;
  }
}

// 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
function saveAnyway(input: CustomerInput) {
  void save(pendingInput.value ?? input, true);
}
</script>

<template>
  <DetailPage
    :title="t('customers.detailTitle')"
    :subtitle="t('customers.detailSubtitle')"
    :badge="heroBadge"
    :meta="heroMeta"
    :facts="heroFacts"
    :back-label="t('customers.backLabel')"
    :action-label="t('customers.editLabel')"
    :fields="allFields"
    :sections="detailSections"
    :neighbors="neighbors"
    :status="status"
    :error="error"
    @back="back"
    @action="openEdit"
    @follow="follow"
  />

  <RelatedList
    :title="t('customers.ui.reverse.tickets.title')"
    :rows="relatedTicketsRows"
    :total="relatedTicketsTotal"
    :loading="relatedTicketsLoading"
    :error="relatedTicketsError"
    :empty-text="t('customers.ui.reverse.tickets.empty')"
    :more-label="t('customers.ui.relatedMore', { count: relatedTicketsTotal })"
    @follow="follow"
    @more="router.push('/tickets?customerId=' + encodeURIComponent(item?.id ?? ''))"
  />

  <CustomerFormDialog
    :visible="dialogVisible"
    :item="editBase"
    :names="dialogNames"
    :submitting="saving"
    :error="saveError"
    :field-errors="saveFieldErrors"
    :secondary="forceAction"
    :hint="t('customers.ui.reloadHint')"
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />

  <!-- 详情页保存成功也回一句，和列表页同一个队列 -->
  <Toasts />
</template>
