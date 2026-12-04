<script lang="ts" setup>
import { DetailPage } from '@tdesignui/ui-kit/vue';
import TicketFormDialog from '../components/gen/TicketFormDialog.vue';
import type { DetailField, FormSelectOption } from '@tdesignui/ui-kit/contract';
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
  type TicketItem,
} from '@tdesignui/demo-domain';
import { allows, isHttpError, safeBackTarget } from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

// 详情按路由参数取一条：配了后端走 GET /tickets/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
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

const auth = useAuth();
onMounted(async () => {
  if (allows(auth.value, CUSTOMER_PERMISSION_READ)) {
    const page = await fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 100 });
    customerIdOptions.value = page.rows.map((row) => ({ value: row.id, label: row.name }));
  }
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
    { key: 'note', label: '处理备注', value: data.note, wide: true },
    { key: 'updatedAt', label: '更新时间', value: data.updatedAt },
  ];
});

/*
 * 手写层扩展点：追加字段排在生成字段之后，只读展示。
 */
const props = defineProps<{ extraFields?: DetailField[] }>();
const allFields = computed(() => [...fields.value, ...(props.extraFields ?? [])]);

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
// 重名检查要一份排除自己的名单：详情页没有列表 store，就按分页接口拉一页大的
const dialogNames = ref<readonly string[]>([]);

async function openEdit() {
  saveError.value = '';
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
}

async function save(input: TicketInput) {
  const current = item.value;
  if (!current || saving.value) return;
  saving.value = true;
  saveError.value = '';
  try {
    const updated = await updateTicket(current.id, input, current.updatedAt);
    if (!updated) {
      saveError.value = '保存失败，请稍后重试';
      return;
    }
    closeDialog();
    await load();
  } catch (err) {
    // 409：打开这一条之后别人先改了——别拿草稿盖别人，重读最新的再让人自己决定
    if (isHttpError(err) && err.status === 409) {
      saveError.value = '这条已被别人改过，已刷新为最新；请确认后再改';
      await load();
      return;
    }
    saveError.value = err instanceof Error ? err.message : '保存失败，请稍后重试';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <DetailPage
    title="工单详情"
    subtitle="由 gen:feature 生成；编辑用的是与列表页同一个弹层"
    back-label="返回列表"
    action-label="编辑工单"
    :fields="allFields"
    :status="status"
    :error="error"
    @back="back"
    @action="openEdit"
  />

  <TicketFormDialog
    :visible="dialogVisible"
    :item="item"
    :names="dialogNames"
    :submitting="saving"
    :error="saveError"
    hint="保存后会重新读取这一条"
    @submit="save"
    @cancel="closeDialog"
  />
</template>
