import type { ReactNode } from 'react';
import { Button, Loading, Tag } from 'tdesign-react';
import { attachmentGlyph, attachmentKind, formatBytes } from '@tdesignui/shared';
import { resolveDetailWide, type DetailField, type DetailPageProps } from '../contract';
import { PageHero } from './PageHero';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';

export interface DetailPageReactProps extends DetailPageProps {
  onBack: () => void;
  /** 标题右侧主操作（如「编辑」）；不传只有返回 */
  onAction?: () => void;
  /** 字段带 href 时点下去的去处：页面接路由，组件自己不认识 router */
  onFollow?: (href: string) => void;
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
  badge,
  facts,
  meta,
  fields,
  sections,
  status,
  error,
  missingText = '这条记录不存在，可能已经被删除',
  onBack,
  onAction,
  onFollow,
}: DetailPageReactProps): ReactNode {
  // 分段是可选的：没给 sections 就退化成「一整段、不写标题」，渲染路径只有一条
  const groups =
    sections && sections.length > 0
      ? sections.filter((section) => section.fields.length > 0)
      : [{ title: '', fields }];

  function renderField(field: DetailField, wide: boolean): ReactNode {
    return (
      <div key={field.key} className={`tds-detail-field${wide ? ' is-wide' : ''}`}>
        <dt className="tds-detail-label">{field.label}</dt>
        <dd className="tds-detail-value">
          {field.attachments ? (
            // 附件：一串能点开的文件行；空数组给一句「无附件」，别留一格白
            <div className="tds-attach-list">
              {field.attachments.map((item) => (
                <a
                  key={item.url}
                  className="tds-attach-item"
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="tds-attach-glyph" data-kind={attachmentKind(item)}>
                    {attachmentGlyph(item)}
                  </span>
                  <span className="tds-attach-name">{item.name}</span>
                  {formatBytes(item.size) ? (
                    <span className="tds-attach-size">{formatBytes(item.size)}</span>
                  ) : null}
                </a>
              ))}
              {field.attachments.length === 0 ? (
                <span className="tds-attach-none">{field.attachmentsEmpty || '—'}</span>
              ) : null}
            </div>
          ) : field.tag ? (
            <Tag
              theme={field.tag.theme ?? 'default'}
              variant={field.tag.variant ?? 'light'}
              className="tds-pill"
            >
              {field.tag.text}
            </Tag>
          ) : field.href ? (
            // 真 href 留着：中键、右键「在新标签打开」都还能用，左键才交给路由
            <span className="tds-detail-link-wrap">
              <a
                className="tds-detail-link"
                href={field.href}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  onFollow?.(field.href as string);
                }}
              >
                {field.value || '—'}
              </a>
            </span>
          ) : (
            <span>{field.value || '—'}</span>
          )}
        </dd>
      </div>
    );
  }

  return (
    <section className="tds-detail">
      <div className="tds-detail-head">
        <PageHero
          title={title}
          subtitle={subtitle}
          align="left"
          badge={badge}
          facts={facts}
          meta={meta}
        />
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
        <div className="tds-detail-sections">
          {groups.map((group, index) => {
            // 两列网格里最后一个字段若独占左格，就让它跨列补平（见 resolveDetailWide）
            const wide = resolveDetailWide(group.fields);
            return (
              <section key={group.title || index} className="tds-detail-group">
                {group.title ? <h3 className="tds-detail-group-title">{group.title}</h3> : null}
                <dl className="tds-detail-grid">
                  {group.fields.map((field, fieldIndex) =>
                    renderField(field, wide[fieldIndex] ?? false),
                  )}
                </dl>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
