import { useEffect, useState } from 'react';
import { ListPage } from '@tdesignui/ui-kit/react';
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

// 列与操作是静态声明；页面只剩「订阅快照 + 把交互转给 store」
const columns: ListColumn<Bill>[] = [
  { key: 'title', label: '账单', width: '32%' },
  { key: 'customer', label: '客户' },
  { key: 'amount', label: '金额', align: 'right', text: (bill) => formatAmount(bill.amount) },
  {
    key: 'status',
    label: '状态',
    tag: (bill) => ({ text: statusLabel(bill.status), theme: statusTheme(bill.status) }),
  },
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

const rowKey = (bill: Bill) => bill.id;

export default function BillsPage() {
  // 数据、筛选、汇总、落盘都在 billing-domain；这里只订阅快照并声明列
  const [snapshot, setSnapshot] = useState(billStore.get());
  useEffect(() => billStore.subscribe(setSnapshot), []);

  const { totalItems, summary } = snapshot;
  const overview: StatItem[] = [
    { key: 'total', label: '共', value: `${totalItems} 张`, theme: 'primary' },
    {
      key: 'pending',
      label: '待收',
      value: formatAmount(summary.pendingAmount),
      theme: 'warning',
    },
    { key: 'paid', label: '已收', value: formatAmount(summary.paidAmount), theme: 'success' },
    { key: 'overdue', label: '逾期', value: `${summary.overdueCount} 张`, theme: 'danger' },
  ];

  const filters: QueryField[] = [
    {
      key: 'status',
      type: 'tags',
      label: '状态',
      options: FILTER_OPTIONS,
      value: snapshot.filter,
      text: (value) => statusLabel(value as BillFilter),
    },
  ];

  return (
    <ListPage
      title="账单中心"
      subtitle="数据、筛选、汇总与落盘都在 @tdesignui/billing-domain，React 只负责声明"
      statsTitle="收款概览"
      stats={overview}
      queryTitle="筛选"
      query={filters}
      listTitle="账单"
      columns={columns}
      rows={snapshot.items}
      rowKey={rowKey}
      actions={actions}
      emptyText={`没有${statusLabel(snapshot.filter)}的账单`}
      note="改动会存在本机，刷新不丢"
      noteAction="恢复示例数据"
      onFilterChange={(key, value) => {
        if (key === 'status') billStore.setFilter(value as BillFilter);
      }}
      onAction={(key, bill) => {
        if (key === 'markPaid') billStore.markPaid(bill.id);
      }}
      onNoteAction={() => billStore.reset()}
    />
  );
}
