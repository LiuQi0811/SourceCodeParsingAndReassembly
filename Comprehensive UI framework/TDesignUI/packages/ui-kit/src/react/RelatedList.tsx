import { Loading, Tag } from 'tdesign-react';
import type { ReactNode } from 'react';
import type { RelatedListProps } from '../contract';

/*
 * 反向区：详情页里「跟这条有关的其它业务」（React 版）。
 * 与 Vue 版同一份契约：给几行画几行，多的用「看全部 N 条」引到那边已经筛好的列表。
 */
export function RelatedList({
  title,
  rows,
  total,
  loading = false,
  error = '',
  emptyText,
  moreLabel,
  onFollow,
  onMore,
}: RelatedListProps): ReactNode {
  const truncated = total > rows.length;

  return (
    <section className="tds-related">
      <div className="tds-related-head">
        <h2 className="tds-related-title">{title}</h2>
        {/* 只有真被截断时才给「看全部」：一共 3 条却写「看全部 3 条」是纯噪音 */}
        {truncated ? (
          <button type="button" className="tds-related-more" onClick={() => onMore?.()}>
            {moreLabel}
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="tds-related-note tds-related-note--error">{error}</p>
      ) : loading && rows.length === 0 ? (
        <p className="tds-related-note">
          <Loading size="14px" />
        </p>
      ) : rows.length === 0 ? (
        <p className="tds-related-note">{emptyText}</p>
      ) : (
        <ul className="tds-related-rows">
          {rows.map((row) => (
            <li key={row.key}>
              {/* 整行是一颗按钮：点哪儿都算点上了，不用瞄准那行字 */}
              <button
                type="button"
                className="tds-related-row"
                onClick={() => onFollow?.(row.href)}
              >
                <span className="tds-related-row-title">{row.title}</span>
                <span className="tds-related-row-tail">
                  {row.meta ? <span className="tds-related-row-meta">{row.meta}</span> : null}
                  {row.tag ? (
                    <Tag
                      theme={row.tag.theme ?? 'default'}
                      variant={row.tag.variant ?? 'light'}
                      className="tds-pill"
                    >
                      {row.tag.text}
                    </Tag>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
