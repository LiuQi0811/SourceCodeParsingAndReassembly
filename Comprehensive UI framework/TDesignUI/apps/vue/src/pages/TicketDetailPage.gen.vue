<script lang="ts" setup>
import { DetailPage } from '@tdesignui/ui-kit/vue';
import type { DetailField, FormSelectOption } from '@tdesignui/ui-kit/contract';
import {
  getTicket,
  ticketPriorityLabel,
  ticketStatusLabel,
  ticketStatusTheme,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  type TicketItem,
} from '@tdesignui/demo-domain';
import { allows, safeBackTarget } from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

// 详情按路由参数取一条：配了后端走 GET /tickets/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
const item = ref<TicketItem | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');

onMounted(async () => {
  try {
    item.value = await getTicket(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : '加载失败';
    status.value = 'error';
  }
});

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
</script>

<template>
  <DetailPage
    title="工单详情"
    subtitle="由 gen:feature 生成，只读查看；修改仍在列表页弹层里"
    back-label="返回列表"
    :fields="allFields"
    :status="status"
    :error="error"
    @back="back"
  />
</template>
