import { useEffect, useState } from 'react';
import { Button, Card, Tag } from 'tdesign-react';
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/react';
import type { StatItem } from '@tdesignui/ui-kit/contract';
import {
  FILTER_OPTIONS,
  billStore,
  formatAmount,
  statusLabel,
  statusTheme,
  type BillFilter,
} from '@tdesignui/billing-domain';

// TagPicker 的 options 是字符串数组，这里做一次窄化
const filterText = (value: string) => statusLabel(value as BillFilter);

export default function BillsPage() {
  // 数据、筛选、收款汇总都在 billing-domain，这里只订阅快照并渲染
  const [snapshot, setSnapshot] = useState(billStore.get());
  useEffect(() => billStore.subscribe(setSnapshot), []);

  const overview: StatItem[] = [
    { key: 'total', label: '共', value: `${snapshot.totalItems} 张`, theme: 'primary' },
    {
      key: 'pending',
      label: '待收',
      value: formatAmount(snapshot.summary.pendingAmount),
      theme: 'warning',
    },
    {
      key: 'paid',
      label: '已收',
      value: formatAmount(snapshot.summary.paidAmount),
      theme: 'success',
    },
    {
      key: 'overdue',
      label: '逾期',
      value: `${snapshot.summary.overdueCount} 张`,
      theme: 'danger',
    },
  ];

  return (
    <div className="tds-page">
      <PageHero
        title="账单中心"
        subtitle="数据、筛选、汇总与落盘都在 @tdesignui/billing-domain，React 只负责渲染"
      />

      <div className="tds-stack tds-stack--wide">
        <Card bordered title="收款概览">
          <StatBar items={overview} />
        </Card>

        <Card bordered title="筛选">
          <TagPicker
            inline
            label="状态"
            labelClass="tds-filter-label"
            options={FILTER_OPTIONS}
            selected={snapshot.filter}
            text={filterText}
            onPick={(value) => billStore.setFilter(value as BillFilter)}
          />
        </Card>

        <Card bordered title="账单">
          {snapshot.matchedCount === 0 ? (
            <EmptyState description={`没有${statusLabel(snapshot.filter)}的账单`} />
          ) : (
            <div className="tds-grid">
              {snapshot.items.map((bill) => (
                <div key={bill.id} className="tds-item">
                  <div className="tds-item-head">
                    <span className="tds-item-name">{bill.title}</span>
                    <div className="tds-item-actions">
                      <Tag theme={statusTheme(bill.status)} variant="light">
                        {statusLabel(bill.status)}
                      </Tag>
                    </div>
                  </div>
                  <div className="tds-item-foot">
                    <span className="tds-item-amount">{formatAmount(bill.amount)}</span>
                    {bill.status !== 'paid' ? (
                      <Button
                        theme="primary"
                        variant="text"
                        size="small"
                        onClick={() => billStore.markPaid(bill.id)}
                      >
                        标记已收
                      </Button>
                    ) : null}
                  </div>
                  <div className="tds-item-meta">
                    <span>{bill.id}</span>
                    <span>{bill.customer}</span>
                    <span>到期 {bill.dueDate}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="tds-note">
            <span>改动会存在本机，刷新不丢</span>
            <Button variant="text" size="small" onClick={() => billStore.reset()}>
              恢复示例数据
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
