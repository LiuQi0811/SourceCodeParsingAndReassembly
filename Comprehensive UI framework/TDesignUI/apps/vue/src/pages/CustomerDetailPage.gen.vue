<script lang="ts" setup>
import { DetailPage } from '@tdesignui/ui-kit/vue';
import type { DetailField } from '@tdesignui/ui-kit/contract';
import {
  getCustomer,
  customerLevelLabel,
  customerStatusLabel,
  customerStatusTheme,
  type CustomerItem,
} from '@tdesignui/demo-domain';
import { safeBackTarget } from '@tdesignui/shared';
import { useRoute, useRouter } from 'vue-router';

// 详情按路由参数取一条：配了后端走 GET /customers/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
const item = ref<CustomerItem | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');

onMounted(async () => {
  try {
    item.value = await getCustomer(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : '加载失败';
    status.value = 'error';
  }
});

const fields = computed<DetailField[]>(() => {
  const data = item.value;
  if (!data) return [];
  return [
    { key: 'id', label: '编号', value: data.id },
    { key: 'name', label: '客户名称', value: data.name },
    { key: 'owner', label: '负责人', value: data.owner },
    { key: 'level', label: '客户等级', value: customerLevelLabel(data.level) },
    {
      key: 'status',
      label: '合作状态',
      value: customerStatusLabel(data.status),
      tag: { text: customerStatusLabel(data.status), theme: customerStatusTheme(data.status) },
    },
    {
      key: 'creditLimit',
      label: '授信额度（元）',
      value: data.creditLimit.toLocaleString('zh-CN'),
    },
    { key: 'signedAt', label: '签约日期', value: data.signedAt },
    { key: 'note', label: '合作备注', value: data.note, wide: true },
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
  void router.push(safeBackTarget(route.query.from, '/customers'));
}
</script>

<template>
  <DetailPage
    title="客户详情"
    subtitle="由 gen:feature 生成，只读查看；修改仍在列表页弹层里"
    back-label="返回列表"
    :fields="allFields"
    :status="status"
    :error="error"
    @back="back"
  />
</template>
