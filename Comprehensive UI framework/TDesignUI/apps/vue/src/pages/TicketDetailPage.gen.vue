<script lang="ts" setup>
import { DetailPage } from '@tdesignui/ui-kit/vue';
import TicketFormDialog from '../components/gen/TicketFormDialog.vue';
import { useI18n } from '../i18n';
import type {
  DetailField,
  FormSelectOption,
  FormSelectSearch,
  FormSelectCascade,
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_TICKET_FILTER,
  fetchTickets,
  getTicket,
  updateTicket,
  type TicketInput,
  ticketPriorityLabel,
  ticketStatusLabel,
  ticketStatusTheme,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  getCustomer,
  ccCustomerIdsCascadeQuery,
  type TicketItem,
} from '@tdesignui/demo-domain';
import { allows, isHttpError, readFieldErrors, safeBackTarget } from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

/** 详情分段：字段键 → 段标题；编号跟第一段走、更新时间跟最后一段走，免得出现只放编号的空段 */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  id: '基本信息',
  title: '基本信息',
  owner: '基本信息',
  priority: '处理安排',
  status: '处理安排',
  hours: '处理安排',
  dueAt: '处理安排',
  customerId: '关联客户',
  ccCustomerIds: '关联客户',
  note: '处理备注',
  updatedAt: '处理备注',
};

// 详情按路由参数取一条：配了后端走 GET /tickets/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
// 详情页的标题与按钮文案也走字典，切语言时跟着换
const { t } = useI18n();
const item = ref<TicketItem | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');

async function load() {
  status.value = 'loading';
  error.value = '';
  try {
    item.value = await getTicket(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : '加载失败';
    status.value = 'error';
  }
}

onMounted(load);

// 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
const customerIdOptions = ref<FormSelectOption[]>([]);
const customerIdLabel = (id: string) =>
  customerIdOptions.value.find((option) => option.value === id)?.label ?? (id || '—');

const ccCustomerIdsOptions = ref<FormSelectOption[]>([]);
const ccCustomerIdsLabel = (ids: string) =>
  ids === ''
    ? '—'
    : ids
        .split(',')
        .map((id) => ccCustomerIdsOptions.value.find((option) => option.value === id)?.label ?? id)
        .join('、');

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
      placeholder: '输入客户名称搜索，如「苏州」',
      emptyHint: '没搜到这个客户',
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
      placeholder: '输入客户名称搜索，可多选',
      emptyHint: '没搜到这个客户',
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
const fields = computed<DetailField[]>(() => {
  const data = item.value;
  if (!data) return [];
  return [
    { key: 'id', label: '编号', value: data.id },
    { key: 'title', label: '工单标题', value: data.title },
    { key: 'owner', label: '负责人', value: data.owner },
    { key: 'priority', label: '优先级', value: ticketPriorityLabel(data.priority) },
    {
      key: 'status',
      label: '状态',
      value: ticketStatusLabel(data.status),
      tag: { text: ticketStatusLabel(data.status), theme: ticketStatusTheme(data.status) },
    },
    { key: 'hours', label: '预计工时（小时）', value: data.hours.toLocaleString('zh-CN') },
    { key: 'dueAt', label: '截止日期', value: data.dueAt },
    { key: 'customerId', label: '客户', value: customerIdLabel(data.customerId) },
    { key: 'ccCustomerIds', label: '抄送客户', value: ccCustomerIdsLabel(data.ccCustomerIds) },
    { key: 'note', label: '处理备注', value: data.note, wide: true },
    { key: 'updatedAt', label: '更新时间', value: data.updatedAt },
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
  return order.map((title) => ({ title, fields: buckets.get(title) ?? [] }));
});
// 从筛选后的列表点进来时带着 ?from=<列表地址>，返回就原样回去；手改的怪值回落到列表首页
function back() {
  void router.push(safeBackTarget(route.query.from, '/tickets'));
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
const FORCE_ACTION = { label: '仍然保存我的', note: '会覆盖对方先提交的改动' };
const forceAction = computed(() => (pendingInput.value ? FORCE_ACTION : undefined));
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
      saveError.value = '保存失败，请稍后重试';
      return;
    }
    closeDialog();
    await load();
  } catch (err) {
    // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
    if (isHttpError(err) && err.status === 409 && !force) {
      pendingInput.value = input;
      saveError.value = '这条已被别人改过；你改的那版还在，要覆盖对方的改动就点「仍然保存我的」';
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
          : '保存失败，请稍后重试';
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
    :back-label="t('tickets.backLabel')"
    :action-label="t('tickets.editLabel')"
    :fields="allFields"
    :sections="detailSections"
    :status="status"
    :error="error"
    @back="back"
    @action="openEdit"
  />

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
    hint="保存后会重新读取这一条"
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />
</template>
