import { Alert, Space, Tag } from 'tdesign-react';
import { PageHero } from '@tdesignui/ui-kit/react';

const steps = [
  '在 src/pages 下新建页面',
  '在 src/routes.ts 的 ROUTES 里登记路径，并在 App.tsx 里映射组件',
  '业务规则写进 packages/shared 或你自己的领域包，页面只负责渲染',
];

export default function HomePage() {
  return (
    <div className="tds-page">
      <PageHero
        align="left"
        title="__APP_TITLE__"
        subtitle="这是一个由 gen:app 生成的空白应用，只带壳、主题和一条路由"
      />

      <div className="tds-stack--wide">
        <section className="tds-panel">
          <div className="tds-panel-head">
            <h2 className="tds-panel-title">接下来做什么</h2>
          </div>
          <div className="tds-panel-body">
            <Space direction="vertical" size={12}>
              {steps.map((step, index) => (
                <Tag key={step} variant="light" theme="primary">
                  {index + 1}. {step}
                </Tag>
              ))}
            </Space>
          </div>
        </section>

        <Alert
          theme="info"
          message="领域逻辑请放 packages/shared（任何应用都用得上）或新建自己的领域包，不要写进页面"
        />
      </div>
    </div>
  );
}
