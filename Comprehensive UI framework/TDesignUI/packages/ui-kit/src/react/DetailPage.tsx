import type { ReactNode } from 'react';
import { Button, Loading, Tag } from 'tdesign-react';
import type { DetailPageProps } from '../contract';
import { PageHero } from './PageHero';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';

export interface DetailPageReactProps extends DetailPageProps {
  onBack: () => void;
  /** 标题右侧主操作（如「编辑」）；不传只有返回 */
  onAction?: () => void;
}

/*
 * 只读详情：字段从契约来，加载 / 找不到 / 出错三种状态由 status 决定。
 * 页面不写条件渲染，只声明「这一条有哪些字段」。
 */
export function DetailPage({
  title,
  subtitle,
  backLabel,
  actionLabel,
  fields,
  status,
  error,
  missingText = '这条记录不存在，可能已经被删除',
  onBack,
  onAction,
}: DetailPageReactProps): ReactNode {
  return (
    <section className="tds-detail">
      <div className="tds-detail-head">
        <PageHero title={title} subtitle={subtitle} align="left" />
        <div className="tds-detail-actions">
          {actionLabel ? (
            <Button theme="primary" onClick={onAction}>
              {actionLabel}
            </Button>
          ) : null}
          <Button theme="default" variant="outline" onClick={onBack}>
            {backLabel}
          </Button>
        </div>
      </div>

      {status === 'loading' ? (
        <div className="tds-detail-loading">
          <Loading size="small" />
          <span>加载中…</span>
        </div>
      ) : status === 'error' ? (
        <ErrorState
          title="这一条没能加载出来"
          description={error || '请稍后重试'}
          actionLabel="返回列表"
          onAction={onBack}
        />
      ) : status === 'missing' ? (
        <EmptyState description={missingText} />
      ) : (
        <dl className="tds-detail-grid">
          {fields.map((field) => (
            <div key={field.key} className={`tds-detail-field${field.wide ? ' is-wide' : ''}`}>
              <dt className="tds-detail-label">{field.label}</dt>
              <dd className="tds-detail-value">
                {field.tag ? (
                  <Tag theme={field.tag.theme ?? 'default'} variant={field.tag.variant ?? 'light'}>
                    {field.tag.text}
                  </Tag>
                ) : (
                  <span>{field.value || '—'}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
