import type { ReactNode } from 'react';
import { Alert, Button, Card, Pagination, Popconfirm, Tag } from 'tdesign-react';
import type { ListColumn, ListPageHandlers, ListPageProps } from '../contract';
import { EmptyState } from './EmptyState';
import { PageHero } from './PageHero';
import { QueryBar } from './QueryBar';
import { StatBar } from './StatBar';

/** 与 Vue 端同一套 props：页面只声明「列 / 操作 / 筛选」，其余由组件排好 */
export type ListPageReactProps<T> = ListPageProps<T> &
  ListPageHandlers<T> & {
    /** 列表卡片右上角（新建按钮之类），对应 Vue 的 #toolbar 插槽 */
    toolbar?: ReactNode;
  };

/** 默认取同名字段：列定义不必为每一列都写一个函数 */
function cellText<T>(column: ListColumn<T>, row: T): string {
  if (column.text) return column.text(row);
  const value = (row as Record<string, unknown>)[column.key];
  return value === undefined || value === null ? '' : String(value);
}

export function ListPage<T>({
  title,
  subtitle,
  statsTitle = '概览',
  stats = [],
  queryTitle = '筛选',
  query = [],
  filterResetLabel,
  listTitle,
  columns,
  rows,
  rowKey,
  actions = [],
  page = 1,
  pageSize = 10,
  total = 0,
  status = 'ready',
  error,
  emptyText = '暂无数据',
  note,
  noteAction,
  rowClickable = false,
  toolbar,
  onFilterChange,
  onFilterReset,
  onPageChange,
  onRetry,
  onAction,
  onNoteAction,
  onRowClick,
}: ListPageReactProps<T>): ReactNode {
  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const showPager = total > pageSize && pageSize > 0;
  const showLoading = status === 'loading' && rows.length === 0;

  return (
    <div className="tds-page">
      <PageHero title={title} subtitle={subtitle} />

      <div className="tds-stack tds-stack--wide">
        {stats.length > 0 ? (
          <Card bordered title={statsTitle}>
            <StatBar items={stats} />
          </Card>
        ) : null}

        {query.length > 0 ? (
          <Card bordered title={queryTitle}>
            <QueryBar
              fields={query}
              resetLabel={filterResetLabel}
              onChange={(key, value) => onFilterChange?.(key, value)}
              onReset={() => onFilterReset?.()}
            />
          </Card>
        ) : null}

        <Card bordered title={listTitle} actions={toolbar}>
          {showLoading ? <Alert theme="info" message="正在加载数据…" /> : null}

          {/* 失败不清空：错误提示与上次的数据同时存在，重试就地重拉 */}
          {status === 'error' ? (
            <div className="tds-alert-row">
              <Alert theme="error" message={error || '数据加载失败'} />
              <Button size="small" variant="outline" onClick={() => onRetry?.()}>
                重试
              </Button>
            </div>
          ) : null}

          {rows.length === 0 && status === 'ready' ? <EmptyState description={emptyText} /> : null}

          {rows.length > 0 ? (
            <div className="tds-table-wrap">
              <table className="tds-table">
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th
                        key={column.key}
                        style={column.width ? { width: column.width } : undefined}
                        data-align={column.align ?? 'left'}
                      >
                        {column.label}
                      </th>
                    ))}
                    {actions.length > 0 ? <th className="tds-table-actions-head">操作</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={rowKey(row)}
                      className={rowClickable ? 'is-clickable' : undefined}
                      onClick={rowClickable ? () => onRowClick?.(row) : undefined}
                    >
                      {columns.map((column) => (
                        <td key={column.key} data-align={column.align ?? 'left'}>
                          {column.tag ? (
                            <Tag
                              theme={column.tag(row).theme ?? 'default'}
                              variant={column.tag(row).variant ?? 'light'}
                            >
                              {column.tag(row).text}
                            </Tag>
                          ) : (
                            <span>{cellText(column, row)}</span>
                          )}
                        </td>
                      ))}
                      {actions.length > 0 ? (
                        <td
                          className="tds-table-actions"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="tds-row-actions">
                            {actions
                              .filter((action) => !action.when || action.when(row))
                              .map((action) =>
                                action.confirm ? (
                                  <Popconfirm
                                    key={action.key}
                                    content={action.confirm(row)}
                                    theme="danger"
                                    onConfirm={() => onAction?.(action.key, row)}
                                  >
                                    <Button
                                      theme={action.theme ?? 'default'}
                                      variant={action.variant ?? 'text'}
                                      size="small"
                                    >
                                      {action.label}
                                    </Button>
                                  </Popconfirm>
                                ) : (
                                  <Button
                                    key={action.key}
                                    theme={action.theme ?? 'default'}
                                    variant={action.variant ?? 'text'}
                                    size="small"
                                    onClick={() => onAction?.(action.key, row)}
                                  >
                                    {action.label}
                                  </Button>
                                ),
                              )}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {showPager ? (
            <div className="tds-list-pager">
              <span className="tds-hint">
                第 {page} / {totalPages} 页，共 {total} 条
              </span>
              <Pagination
                current={page}
                total={total}
                pageSize={pageSize}
                onCurrentChange={(next) => onPageChange?.(next)}
              />
            </div>
          ) : null}

          {note ? (
            <div className="tds-note">
              <span>{note}</span>
              {noteAction ? (
                <Button variant="text" size="small" onClick={() => onNoteAction?.()}>
                  {noteAction}
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
