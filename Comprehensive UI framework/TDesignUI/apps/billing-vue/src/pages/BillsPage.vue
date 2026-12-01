<script lang="ts" setup>
import { ListPage } from '@tdesignui/ui-kit/vue';
import type { ListAction, ListColumn, QueryField, StatItem } from '@tdesignui/ui-kit/contract';
import {
  FILTER_OPTIONS,
  billStore,
  formatAmount,
  statusLabel,
  statusTheme,
  type Bill,
  type BillFilter,
} from '@tdesignui/billing-domain';

// 数据、筛选、汇总、落盘都在 billing-domain；页面只声明「有哪些列、操作、筛选」
const snapshot = ref(billStore.get());
onUnmounted(billStore.subscribe((next) => void (snapshot.value = next)));

const statusTag = (bill: Bill) => ({
  text: statusLabel(bill.status),
  theme: statusTheme(bill.status),
});
const rowKey = (bill: Bill) => bill.id;

const overview = computed<StatItem[]>(() => {
  const { totalItems, summary } = snapshot.value;
  return [
    { key: 'total', label: '共', value: `${totalItems} 张`, theme: 'primary' },
    { key: 'pending', label: '待收', value: formatAmount(summary.pendingAmount), theme: 'warning' },
    { key: 'paid', label: '已收', value: formatAmount(summary.paidAmount), theme: 'success' },
    { key: 'overdue', label: '逾期', value: `${summary.overdueCount} 张`, theme: 'danger' },
  ];
});

const filters = computed<QueryField[]>(() => [
  {
    key: 'status',
    type: 'tags',
    label: '状态',
    options: FILTER_OPTIONS,
    value: snapshot.value.filter,
    text: (value) => statusLabel(value as BillFilter),
  },
]);

const columns: ListColumn<Bill>[] = [
  { key: 'title', label: '账单', width: '32%' },
  { key: 'customer', label: '客户' },
  { key: 'amount', label: '金额', align: 'right', text: (bill) => formatAmount(bill.amount) },
  { key: 'status', label: '状态', tag: statusTag },
  { key: 'dueDate', label: '到期日' },
];

const actions: ListAction<Bill>[] = [
  {
    key: 'markPaid',
    label: '标记已收',
    theme: 'primary',
    variant: 'text',
    when: (bill) => bill.status !== 'paid',
  },
];

function onFilter(key: string, value: string) {
  if (key === 'status') billStore.setFilter(value as BillFilter);
}

function onAction(key: string, bill: Bill) {
  if (key === 'markPaid') billStore.markPaid(bill.id);
}
</script>

<template>
  <ListPage
    title="账单中心"
    subtitle="数据、筛选、汇总与落盘都在 @tdesignui/billing-domain，Vue 只负责声明"
    stats-title="收款概览"
    :stats="overview"
    query-title="筛选"
    :query="filters"
    list-title="账单"
    :columns="columns"
    :rows="snapshot.items"
    :row-key="rowKey"
    :actions="actions"
    :empty-text="`没有${statusLabel(snapshot.filter)}的账单`"
    note="改动会存在本机，刷新不丢"
    note-action="恢复示例数据"
    @filter-change="onFilter"
    @action="onAction"
    @note-action="billStore.reset()"
  />
</template>
