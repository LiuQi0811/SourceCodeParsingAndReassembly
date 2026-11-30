import { Alert, Card, Space, Tag } from 'tdesign-react';
import { PageHero } from '@tdesignui/ui-kit/react';

const steps = [
  '数据与状态机写在 packages/billing-domain（含单测）',
  '渲染在 src/pages/BillsPage.tsx，只订阅快照',
  '新页面只需两处：pages 里加文件、routes.ts 里登记',
];

export default function HomePage() {
  return (
    <div className="tds-page">
      <PageHero
        align="center"
        title="账单中心"
        subtitle="示例应用：账单数据、筛选与收款汇总在 @tdesignui/billing-domain，Vue 与 React 各写一份渲染"
      />

      <div className="tds-stack">
        <Card bordered title="接下来做什么">
          <Space direction="vertical" size={12}>
            {steps.map((step, index) => (
              <Tag key={step} variant="light" theme="primary">
                {index + 1}. {step}
              </Tag>
            ))}
          </Space>
        </Card>

        <Alert
          theme="info"
          message="导航到「账单」查看列表示例：筛选、收款概览、标记已收，全部由领域包驱动"
        />
      </div>
    </div>
  );
}
