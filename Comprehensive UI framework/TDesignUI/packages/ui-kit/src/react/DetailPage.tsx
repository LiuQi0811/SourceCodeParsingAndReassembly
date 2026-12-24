import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Button, Tag } from 'tdesign-react';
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

/** 加载时的骨架格数：字段还没回来，先把「这里有 8 格字段」的样子铺出来 */
const SKELETON_ITEMS = 8;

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
  neighbors,
  onBack,
  onAction,
  onFollow,
}: DetailPageReactProps): ReactNode {
  // 分段是可选的：没给 sections 就退化成「一整段、不写标题」，渲染路径只有一条
  const groups =
    sections && sections.length > 0
      ? sections.filter((section) => section.fields.length > 0)
      : [{ title: '', fields }];

  // 上下条只在真拿到记录时才画：加载中、找不到时没有「相邻」可言
  const nav = status === 'ready' ? neighbors : undefined;
  const hasNav = Boolean(nav?.prev || nav?.next);

  /*
   * 键盘：e 编辑、↑/↓（或 ←/→）在相邻记录之间走。
   * 都在输入框里打字时让路；带 ⌘/Ctrl/Alt 的组合键不接管，留给浏览器与系统。
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      // 事件可能挂在 window 上（target 没有 tagName），这里先兜住再判断
      const tag = (target?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable)
        return;
      if (status !== 'ready') return;
      if (event.key === 'e') {
        if (!actionLabel) return;
        event.preventDefault();
        onAction?.();
        return;
      }
      if (!neighbors) return;
      const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
      const backward = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      if (!forward && !backward) return;
      const neighbor = forward ? neighbors.next : neighbors.prev;
      if (!neighbor) return;
      event.preventDefault();
      onFollow?.(neighbor.href);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, actionLabel, neighbors, onAction, onFollow]);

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
          {/* 快捷键提示贴着按钮放：先看见按钮，再看到它还有个键位 */}
          {status === 'ready' && actionLabel ? (
            <span className="tds-detail-keys">
              <kbd className="tds-kbd">E</kbd>
            </span>
          ) : null}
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

      {/* 上下条：按列表当前顺序在相邻记录之间走，位置说明靠右 */}
      {hasNav ? (
        <nav className="tds-detail-nav">
          {nav?.prev ? (
            <a
              className="tds-detail-nav-link"
              href={nav.prev.href}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onFollow?.(nav.prev?.href as string);
              }}
            >
              <svg className="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M10 3.5 5.5 8l4.5 4.5" />
              </svg>
              <span className="tds-detail-nav-label">{nav.prev.label}</span>
              {nav.prev.hint ? <span className="tds-detail-nav-hint">{nav.prev.hint}</span> : null}
            </a>
          ) : (
            // 到头的方向留一个灰的方向词：只画箭头会被读成破折号
            <span className="tds-detail-nav-link is-disabled">
              <svg className="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M10 3.5 5.5 8l4.5 4.5" />
              </svg>
              <span className="tds-detail-nav-label">{nav?.labels?.prev || '上一条'}</span>
            </span>
          )}
          {nav?.next ? (
            <a
              className="tds-detail-nav-link"
              href={nav.next.href}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onFollow?.(nav.next?.href as string);
              }}
            >
              <span className="tds-detail-nav-label">{nav.next.label}</span>
              {nav.next.hint ? <span className="tds-detail-nav-hint">{nav.next.hint}</span> : null}
              <svg className="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </a>
          ) : (
            <span className="tds-detail-nav-link is-disabled">
              <span className="tds-detail-nav-label">{nav?.labels?.next || '下一条'}</span>
              <svg className="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </span>
          )}
          {nav?.position ? <span className="tds-detail-nav-pos">{nav.position}</span> : null}
        </nav>
      ) : null}

      {status === 'loading' ? (
        // 加载中铺一屏字段骨架：形状与真数据一致，取回来时内容原地填进去，不会先闪一个转圈再整页重排
        <div className="tds-detail-skeleton" aria-busy="true">
          {Array.from({ length: SKELETON_ITEMS }, (_, index) => (
            <div key={index} className="tds-detail-skeleton-item">
              <span className="tds-skeleton-bar" />
              <span className="tds-skeleton-bar" />
            </div>
          ))}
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
