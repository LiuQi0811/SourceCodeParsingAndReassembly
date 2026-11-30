<script lang="ts" setup>
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/vue';
import type { StatItem } from '@tdesignui/ui-kit/contract';
import {
  FILTER_OPTIONS,
  billStore,
  formatAmount,
  statusLabel,
  statusTheme,
  type BillFilter,
} from '@tdesignui/billing-domain';

// 数据、筛选、收款汇总都在 billing-domain，这里只订阅快照并渲染
const snapshot = ref(billStore.get());
const stop = billStore.subscribe((next) => {
  snapshot.value = next;
});
onUnmounted(stop);

const overview = computed<StatItem[]>(() => [
  { key: 'total', label: '共', value: `${snapshot.value.totalItems} 张`, theme: 'primary' },
  {
    key: 'pending',
    label: '待收',
    value: formatAmount(snapshot.value.summary.pendingAmount),
    theme: 'warning',
  },
  {
    key: 'paid',
    label: '已收',
    value: formatAmount(snapshot.value.summary.paidAmount),
    theme: 'success',
  },
  {
    key: 'overdue',
    label: '逾期',
    value: `${snapshot.value.summary.overdueCount} 张`,
    theme: 'danger',
  },
]);

// TagPicker 的 options 是字符串数组，这里做一次窄化
const filterText = (value: string) => statusLabel(value as BillFilter);

function onFilter(value: string) {
  billStore.setFilter(value as BillFilter);
}
</script>

<template>
  <div class="tds-page">
    <PageHero
      title="账单中心"
      subtitle="数据、筛选、汇总与落盘都在 @tdesignui/billing-domain，Vue 只负责渲染"
    />

    <div class="tds-stack tds-stack--wide">
      <t-card :bordered="true" title="收款概览">
        <StatBar :items="overview" />
      </t-card>

      <t-card :bordered="true" title="筛选">
        <TagPicker
          inline
          label="状态"
          label-class="tds-filter-label"
          :options="FILTER_OPTIONS"
          :selected="snapshot.filter"
          :text="filterText"
          @pick="onFilter"
        />
      </t-card>

      <t-card :bordered="true" title="账单">
        <EmptyState
          v-if="!snapshot.matchedCount"
          :description="`没有${statusLabel(snapshot.filter)}的账单`"
        />
        <div v-else class="tds-grid">
          <div v-for="bill in snapshot.items" :key="bill.id" class="tds-item">
            <div class="tds-item-head">
              <span class="tds-item-name">{{ bill.title }}</span>
              <div class="tds-item-actions">
                <t-tag :theme="statusTheme(bill.status)" variant="light">
                  {{ statusLabel(bill.status) }}
                </t-tag>
              </div>
            </div>
            <div class="tds-item-foot">
              <span class="tds-item-amount">{{ formatAmount(bill.amount) }}</span>
              <t-button
                v-if="bill.status !== 'paid'"
                theme="primary"
                variant="text"
                size="small"
                @click="billStore.markPaid(bill.id)"
              >
                标记已收
              </t-button>
            </div>
            <div class="tds-item-meta">
              <span>{{ bill.id }}</span>
              <span>{{ bill.customer }}</span>
              <span>到期 {{ bill.dueDate }}</span>
            </div>
          </div>
        </div>

        <div class="tds-note">
          <span>改动会存在本机，刷新不丢</span>
          <t-button variant="text" size="small" @click="billStore.reset()">恢复示例数据</t-button>
        </div>
      </t-card>
    </div>
  </div>
</template>
