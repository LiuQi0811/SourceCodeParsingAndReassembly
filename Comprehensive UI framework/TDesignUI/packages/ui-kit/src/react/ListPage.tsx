import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Pagination, Popconfirm, Tag } from 'tdesign-react';
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, groupRows, interpolate } from '@tdesignui/shared';
import { OPS_COLUMN_WIDTH } from '../contract';
import type { ListColumn, ListPageHandlers, ListPageProps } from '../contract';
import { mergeListPageTexts } from '../texts';
import { EmptyState } from './EmptyState';
import { PageHero } from './PageHero';
import { QueryBar } from './QueryBar';
import { StatBar } from './StatBar';

/** 与 Vue 端同一套 props：页面只声明「列 / 操作 / 筛选」，其余由组件排好 */
export type ListPageReactProps<T> = ListPageProps<T> &
  ListPageHandlers<T> & {
    /** 页头右侧的页面级动作（新建 / 导出），对应 Vue 的 #actions 插槽 */
    headerActions?: ReactNode;
    /** 列表面板右上角（存视图、视图操作），对应 Vue 的 #toolbar 插槽 */
    toolbar?: ReactNode;
    /** 列表上方的一条回执（刚批量改完、可以撤回），对应 Vue 的 #notice 插槽 */
    notice?: ReactNode;
    /**
     * 列表卡片之上的一条独立提示（共享视图撞车）：它要人做选择，不该塞进工具栏，
     * 也不该套上回执那条灰底。对应 Vue 的 #above 插槽。
     */
    above?: ReactNode;
    /** 查询条与列表之间那一行上下文（「只看这一家的工单」），对应 Vue 的 #scope 插槽 */
    scope?: ReactNode;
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
  statActive,
  onStatSelect,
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
  pageSizeOptions = [5, 10, 20, 50],
  total = 0,
  status = 'ready',
  error,
  errorLinks = [],
  emptyText = '暂无数据',
  note,
  noteAction,
  rowClickable = false,
  conflictKeys = [],
  savingKeys = [],
  selectable = false,
  selectedKeys = [],
  batchActions = [],
  sorts = [],
  hiddenColumns = [],
  columnOrder = [],
  columnWidths = {},
  columnHint,
  onShare,
  summaryRow,
  texts,
  headerActions,
  toolbar,
  scope,
  notice,
  above,
  cellEditing,
  cellSaving = false,
  cellError,
  groupBy,
  collapsedGroups = [],
  onGroupToggle,
  onFilterChange,
  onFilterReset,
  onPageChange,
  onPageSizeChange,
  onRetry,
  onErrorLink,
  onAction,
  onNoteAction,
  onRowClick,
  onSelectionChange,
  onBatchAction,
  onSortChange,
  onColumnToggle,
  onColumnMove,
  onColumnResize,
  onColumnReset,
  onCellEdit,
  onCellCommit,
  onCellCancel,
}: ListPageReactProps<T>): ReactNode {
  /*
   * 就地改一格：谁在编辑、要不要发请求、409 怎么办都由页面管，组件只管把
   * 「点一下」和「改完了」交出去、编辑中拦住行点击。控件用 defaultValue + autoFocus，
   * 不往 state 里塞草稿 —— 免得在 effect 里同步 setState（React 侧那条 lint 规则不让）。
   * Esc 已经取消了，紧接着的 blur 别再提交一次。
   */
  const cellEscaped = useRef(false);
  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  // 自带文案：页面给了就用页面那套（切语言时整包换掉），没给就是中文默认
  const copy = mergeListPageTexts(texts);
  // 占位填值：{n} / {visible} / {total} / {page} / {pages}；翻译里多写的占位原样留着
  const selectedText = interpolate(copy.selectedCount, { n: selectedKeys.length });
  const pagerText = interpolate(copy.pager, { page, pages: totalPages, total });
  // 有一行就留分页栏：每页条数的下拉在里面，只有一页时藏起来就再也调不回小档位了
  const showPager = total > 0 && pageSize > 0;
  const showLoading = status === 'loading' && rows.length === 0;
  /*
   * 首屏加载时铺骨架而不是只留一句「加载中」：
   * 行数与每页条数对齐（最多 6 行，再多就是一片灰），列数与当前可见列一致。
   */
  const skeletonRows = Math.min(Math.max(pageSize || 6, 4), 6);
  /** 有搜索输入框才提「/」：只有标签筛选时这句话是假的 */
  const hasQueryText = query.some((field) => field.type === 'input');
  /*
   * 「复制链接」：回执在按钮上停两秒——贴着按钮比弹 toast 近，
   * 也不用页面在两端各写一份计时器。复制失败说「复制失败」，让人从地址栏手动拿。
   */
  const [shareState, setShareState] = useState<'' | 'done' | 'fail'>('');
  const shareTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      if (shareTimer.current) clearTimeout(shareTimer.current);
    },
    [],
  );
  const shareLabel =
    shareState === 'done' ? copy.shareDone : shareState === 'fail' ? copy.shareFail : copy.share;
  const handleShare = () => {
    if (!onShare) return;
    // 复制本身可能是异步的（Clipboard API），统一按 Promise 收口
    void Promise.resolve()
      .then(() => onShare())
      .then((ok) => setShareState(ok === true ? 'done' : 'fail'))
      .catch(() => setShareState('fail'))
      .finally(() => {
        if (shareTimer.current) clearTimeout(shareTimer.current);
        shareTimer.current = setTimeout(() => setShareState(''), 2200);
      });
  };
  const rank = (key: string) => {
    const index = columnOrder.indexOf(key);
    // 排过的列按记下的顺序在前，没进顺序表的保持 spec 原序跟在后面
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  /** 只渲染没被隐藏的列：列设置勾掉的列从表头、单元格一起消失 */
  const visibleColumns = [...columns.filter((column) => !hiddenColumns.includes(column.key))].sort(
    (a, b) => rank(a.key) - rank(b.key),
  );
  /** 列设置摘要要在 visibleColumns 之后算：先算就会撞上 const 的暂时性死区 */
  const columnSettingsText = interpolate(copy.columnSettings, {
    visible: visibleColumns.length,
    total: columns.length,
  });
  /** 排序列表里找这一列：-1 就是没参与排序 */
  const sortIndexOf = (key: string) => sorts.findIndex((entry) => entry.key === key);
  /** aria-sort 只挂在第一排序列上：次要排序列有箭头和序号，但语义上不是「当前列」 */
  const ariaSortOf = (key: string): 'ascending' | 'descending' | undefined => {
    const index = sortIndexOf(key);
    if (index !== 0) return undefined;
    return sorts[index].order === 'desc' ? 'descending' : 'ascending';
  };
  /** 面板里先列看得见的（可调序），再列藏起来的（只留勾选框） */
  const panelColumns = [
    ...visibleColumns,
    ...columns.filter((column) => !visibleColumns.some((item) => item.key === column.key)),
  ];

  /*
   * 分组：只把当前页的行切成几块，**不重排**——排序仍然说了算。
   * 分页在服务端，组件拿不到全量，所以组头写「本页」，不假装自己在算全表。
   */
  const groupColumn = groupBy
    ? (visibleColumns.find((column) => column.key === groupBy && column.groupable) ?? null)
    : null;
  /** 格子文案的兜底：分组键也用它，免得同一个值在两处显示不一样 */
  const textOf = (column: ListColumn<T>, row: T) =>
    column.text ? column.text(row) : String((row as Record<string, unknown>)[column.key] ?? '');
  /** 一张表就是一组「没有组头的组」：模板里只有一份行渲染，分组与否不写两遍 */
  const renderGroups = groupColumn
    ? groupRows(rows, (row) => {
        // 键取行上那个原值（doing），组名取列定义的文案（处理中）：切语言不换一组块
        const raw = (row as Record<string, unknown>)[groupColumn.key];
        return {
          key: raw === undefined || raw === null ? '' : String(raw),
          label: groupColumn.tag?.(row)?.text ?? textOf(groupColumn, row),
        };
      }).map((group) => ({
        key: group.key,
        label: group.label,
        header: true,
        count: group.rows.length,
        // 收起来的那块只留组头：行不进 DOM，键盘也走不到它们
        rows: collapsedGroups.includes(group.key) ? [] : group.rows,
      }))
    : [{ key: '', label: '', header: false, count: rows.length, rows }];
  /** 组头要横跨整行：勾选框 + 可见列 + 操作列 */
  const totalColumns = (selectable ? 1 : 0) + visibleColumns.length + (actions.length > 0 ? 1 : 0);
  /** 分页时这一屏只是全表的一段：组头右侧标一句「本页」，别让人以为整表就这么几条 */
  const groupPartial = total > rows.length;

  /*
   * 列宽：拖动时先在本组件里预览（否则要等页面回传才动，手感是断的），
   * 松手才把最终宽度回传。下限 64px，免得拖成一条缝点不回来。
   */
  const [dragWidths, setDragWidths] = useState<Record<string, number>>({});
  const widthOf = (column: ListColumn<T>): string | undefined => {
    const width = dragWidths[column.key] ?? columnWidths[column.key];
    return width === undefined ? column.width : `${width}px`;
  };
  const clampWidth = (width: number) =>
    Math.round(Math.min(COLUMN_WIDTH_MAX, Math.max(COLUMN_WIDTH_MIN, width)));

  /*
   * 表格最小宽度：把每列宽度加起来（没写宽度的长文本列按 180 估），
   * 作为 table 的 min-width。否则 table-layout: fixed 遇到「总宽超过容器」时
   * 会等比压缩，把没写宽度的列压成 0 —— 标题列直接消失。
   * 宽就宽，横向滚动交给 .tds-table-wrap。
   */
  const tableMinWidth =
    visibleColumns.reduce((sum, column) => {
      const width = widthOf(column);
      return sum + (width ? Number.parseFloat(width) : 180);
    }, 0) +
    (selectable ? 48 : 0) +
    (actions.length > 0 ? OPS_COLUMN_WIDTH : 0);

  /*
   * 表格容器右缘：还有被挡住的列时压一道内阴影，滚到最右就撤掉。
   * 光靠滚动条太细，宽表很容易以为「就这些列」。
   */
  const tableWrap = useRef<HTMLDivElement | null>(null);
  const [hasMoreRight, setHasMoreRight] = useState(false);
  const [hasLeftScroll, setHasLeftScroll] = useState(false);
  const syncTableEdge = () => {
    const el = tableWrap.current;
    if (!el) return;
    setHasMoreRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
    setHasLeftScroll(el.scrollLeft > 0);
  };
  // 第一列冻结在左侧：有勾选列时让开它的宽度
  const pinLeft = selectable ? '48px' : '0px';
  // 换页、藏列、拖宽都会改总宽，渲染完再量一次
  useEffect(() => {
    syncTableEdge();
    window.addEventListener('resize', syncTableEdge);
    return () => window.removeEventListener('resize', syncTableEdge);
  }, [rows.length, tableMinWidth]);

  /*
   * 「/」聚焦搜索：列表页最常见的动作是「先搜一下」，手从键盘挪到鼠标再点输入框
   * 是这一屏最容易省掉的一步。有查询区才挂监听，页面上没有搜索框时不留空快捷键。
   */
  const pageRoot = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== '/') return;
      // 正在别的输入框里写字（备注、搜索、弹层）就别抢：这里的「/」是字面斜杠
      const target = event.target as HTMLElement | null;
      // 事件可能挂在 window 上（target 没有 tagName），这里先兜住再判断
      const tag = (target?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable)
        return;
      const input = pageRoot.current?.querySelector<HTMLInputElement>('.tds-query input');
      if (!input) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const startResize = (event: ReactPointerEvent<HTMLElement>, column: ListColumn<T>) => {
    const th = (event.currentTarget as HTMLElement).closest('th');
    if (!th) return;
    const startX = event.clientX;
    const startWidth = th.getBoundingClientRect().width;
    const move = (moveEvent: PointerEvent) => {
      const width = clampWidth(startWidth + moveEvent.clientX - startX);
      setDragWidths((prev) => ({ ...prev, [column.key]: width }));
    };
    const up = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      const width = clampWidth(startWidth + upEvent.clientX - startX);
      setDragWidths((prev) => ({ ...prev, [column.key]: width }));
      onColumnResize?.(column.key, width);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    event.preventDefault();
  };

  // 选中状态是受控的：组件只算「这一下该变成什么」，记不记得住交给页面
  const selectedSet = new Set(selectedKeys);
  const pageKeys = rows.map((row) => rowKey(row));
  const allSelected = pageKeys.length > 0 && pageKeys.every((key) => selectedSet.has(key));
  const someSelected = !allSelected && pageKeys.some((key) => selectedSet.has(key));
  const selectedRows = rows.filter((row) => selectedSet.has(rowKey(row)));

  const emitSelection = (keys: string[]) => {
    onSelectionChange?.(
      keys,
      rows.filter((row) => keys.includes(rowKey(row))),
    );
  };

  const toggleRow = (row: T) => {
    const key = rowKey(row);
    const next = selectedSet.has(key)
      ? selectedKeys.filter((item) => item !== key)
      : [...selectedKeys, key];
    emitSelection([...next]);
  };

  /** 表头那个勾：本页全选 / 全不选，不动其它页已经选中的键 */
  const togglePage = () => {
    const next = allSelected
      ? selectedKeys.filter((key) => !pageKeys.includes(key))
      : [...new Set([...selectedKeys, ...pageKeys])];
    emitSelection(next);
  };

  return (
    <div className="tds-page" ref={pageRoot}>
      {/* 页头：标题在左，页面级动作（新建 / 导出）在右，两者底边对齐 */}
      <div className="tds-page-head">
        <PageHero title={title} subtitle={subtitle} />
        {headerActions ? <div className="tds-page-actions">{headerActions}</div> : null}
      </div>

      <div className="tds-stack tds-stack--wide">
        {stats.length > 0 ? (
          <section className="tds-panel tds-panel--stat">
            <div className="tds-panel-head">
              <h2 className="tds-panel-title">{statsTitle}</h2>
            </div>
            <div className="tds-panel-body tds-panel-body--tight">
              <StatBar items={stats} activeKey={statActive} onSelect={onStatSelect} />
            </div>
          </section>
        ) : null}

        {query.length > 0 ? (
          <section className="tds-panel tds-panel--query">
            <div className="tds-panel-head">
              <h2 className="tds-panel-title">{queryTitle}</h2>
              {/* 重置放在标题栏右侧：筛选条件再多也站在原地，不用滚到底部找 */}
              {hasQueryText || filterResetLabel || onShare ? (
                <div className="tds-panel-actions">
                  {hasQueryText ? (
                    <span className="tds-shortcut-hint">
                      <kbd className="tds-kbd">/</kbd>
                      {copy.searchShortcut}
                    </span>
                  ) : null}
                  {/* 「复制链接」贴着筛选走：要分享的就是「这一组条件」 */}
                  {onShare ? (
                    <Button
                      variant="text"
                      size="small"
                      className={shareState === 'done' ? 'tds-share-done' : undefined}
                      onClick={handleShare}
                    >
                      {shareLabel}
                    </Button>
                  ) : null}
                  {filterResetLabel ? (
                    <Button variant="text" size="small" onClick={() => onFilterReset?.()}>
                      {filterResetLabel}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="tds-panel-body">
              <QueryBar
                fields={query}
                onChange={(key, value) => onFilterChange?.(key, value)}
                onReset={() => onFilterReset?.()}
              />
            </div>
          </section>
        ) : null}

        {/* 链接带过来的上下文（「只看这一家的工单」）：查询条上没有对应的格子，
            不说一句的话，人只会看到「怎么只剩 3 条」 */}
        {scope ? <div className="tds-scope">{scope}</div> : null}

        {/* 列表上方的一条回执（刚批量改完、可以撤回）：它不是筛选，也不占工具栏位置 */}
        {notice ? <div className="tds-notice">{notice}</div> : null}

        {/* 卡片之上的一条独立提示（共享视图撞车）：不复用回执那条灰底，也不挤进标题行 */}
        {above ? <div className="tds-above">{above}</div> : null}

        <section className="tds-panel">
          <div className="tds-panel-head">
            <h2 className="tds-panel-title">{listTitle}</h2>
            {toolbar ? <div className="tds-panel-actions">{toolbar}</div> : null}
          </div>
          <div className="tds-panel-body">
            {/* 首次加载铺一张表的骨架：行高与真实行同为 54px，数据回来时表格原地出现、不上下跳 */}
            {showLoading ? (
              <div className="tds-skeleton" aria-busy="true" aria-live="polite">
                <span className="tds-skeleton-sr">{copy.loading}</span>
                {Array.from({ length: skeletonRows }, (_, rowIndex) => (
                  <div
                    key={rowIndex}
                    className="tds-skeleton-row"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(visibleColumns.length, 1)}, minmax(0, 1fr))`,
                    }}
                  >
                    {visibleColumns.map((column) => (
                      <span key={column.key} className="tds-skeleton-bar" />
                    ))}
                  </div>
                ))}
              </div>
            ) : null}

            {/* 失败不清空：错误提示与上次的数据同时存在，重试就地重拉 */}
            {status === 'error' ? (
              <div className="tds-alert-row">
                <Alert theme="error" message={error || copy.loadFailed} />
                <Button size="small" variant="outline" onClick={() => onRetry?.()}>
                  {copy.retry}
                </Button>
              </div>
            ) : null}

            {/* 错误说「还有几条在用」，这里给出是哪几条：点了去对面列表按编号筛 */}
            {status === 'error' && errorLinks.length > 0 ? (
              <div className="tds-alert-links">
                <span className="tds-hint">{copy.usedByPrefix}</span>
                {errorLinks.map((link) => (
                  <a
                    key={link.href}
                    className="tds-alert-link"
                    href={link.href}
                    onClick={(event) => {
                      // 交给页面用自家路由跳：组件不认 react-router，锚点只是兜底（中键/无 JS）
                      event.preventDefault();
                      onErrorLink?.(link);
                    }}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            ) : null}

            {rows.length === 0 && status === 'ready' ? (
              <EmptyState description={emptyText} />
            ) : null}

            {/* 列设置：原生 details，不弹层；勾选与调序都只回传意图 */}
            {columns.length > 1 ? (
              <details className="tds-column-settings">
                <summary>{columnSettingsText}</summary>
                <div className="tds-column-menu">
                  {panelColumns.map((column) => {
                    const index = visibleColumns.findIndex((item) => item.key === column.key);
                    // 调序只在看得见的列之间发生，藏起来的列不会挤在中间当“隐形邻居”
                    const movable = index >= 0;
                    return (
                      <div key={column.key} className="tds-column-row">
                        <Checkbox
                          checked={!hiddenColumns.includes(column.key)}
                          disabled={
                            !hiddenColumns.includes(column.key) && visibleColumns.length <= 1
                          }
                          onChange={() => onColumnToggle?.(column.key)}
                        >
                          {column.label}
                        </Checkbox>
                        <span className="tds-column-move">
                          <Button
                            variant="text"
                            size="small"
                            title={copy.moveUp}
                            disabled={!movable || index === 0}
                            onClick={() => onColumnMove?.(column.key, -1)}
                          >
                            ↑
                          </Button>
                          <Button
                            variant="text"
                            size="small"
                            title={copy.moveDown}
                            disabled={!movable || index === visibleColumns.length - 1}
                            onClick={() => onColumnMove?.(column.key, 1)}
                          >
                            ↓
                          </Button>
                        </span>
                      </div>
                    );
                  })}
                  {/* 底部：恢复默认 + 同步状态（不传 columnHint 就只显示按钮） */}
                  <div className="tds-column-footer">
                    <Button variant="text" size="small" onClick={() => onColumnReset?.()}>
                      {copy.columnReset}
                    </Button>
                    {columnHint ? <span className="tds-column-hint">{columnHint}</span> : null}
                  </div>
                </div>
              </details>
            ) : null}

            {/* 选中之后才出现的批量栏；按钮都是声明，点了回传 key、本页选中行与全量选中主键 */}
            {selectable && selectedKeys.length > 0 ? (
              <div className="tds-batch-bar">
                <span className="tds-hint">{selectedText}</span>
                {batchActions.map((action) =>
                  action.confirm ? (
                    <Popconfirm
                      key={action.key}
                      content={action.confirm(selectedKeys.length)}
                      theme="danger"
                      onConfirm={() => onBatchAction?.(action.key, selectedRows, [...selectedKeys])}
                    >
                      <Button
                        theme={action.theme ?? 'default'}
                        variant={action.variant ?? 'outline'}
                        size="small"
                      >
                        {action.label}
                      </Button>
                    </Popconfirm>
                  ) : (
                    <Button
                      key={action.key}
                      theme={action.theme ?? 'default'}
                      variant={action.variant ?? 'outline'}
                      size="small"
                      onClick={() => onBatchAction?.(action.key, selectedRows, [...selectedKeys])}
                    >
                      {action.label}
                    </Button>
                  ),
                )}
                <Button variant="text" size="small" onClick={() => emitSelection([])}>
                  {copy.clearSelection}
                </Button>
              </div>
            ) : null}

            {rows.length > 0 ? (
              <div
                ref={tableWrap}
                className={`tds-table-wrap${hasMoreRight ? ' has-more-right' : ''}${
                  hasLeftScroll ? ' has-left-scroll' : ''
                }`}
                onScroll={syncTableEdge}
              >
                <table className="tds-table" style={{ minWidth: `${tableMinWidth}px` }}>
                  {/* 列宽走 colgroup：拖动时整列一起变，不会出现表头和单元格不同步 */}
                  <colgroup>
                    {selectable ? <col style={{ width: 48 }} /> : null}
                    {visibleColumns.map((column) => (
                      <col
                        key={column.key}
                        style={widthOf(column) ? { width: widthOf(column) } : undefined}
                      />
                    ))}
                    {actions.length > 0 ? <col style={{ width: OPS_COLUMN_WIDTH }} /> : null}
                  </colgroup>
                  <thead>
                    <tr>
                      {selectable ? (
                        <th className="tds-table-check tds-table-pin" style={{ left: 0 }}>
                          <Checkbox
                            checked={allSelected}
                            indeterminate={someSelected}
                            onChange={togglePage}
                          />
                        </th>
                      ) : null}
                      {visibleColumns.map((column, index) => (
                        <th
                          key={column.key}
                          style={{
                            ...(widthOf(column) ? { width: widthOf(column) } : null),
                            ...(index === 0 ? { left: pinLeft } : null),
                          }}
                          data-align={column.align ?? 'left'}
                          className={
                            [
                              sortIndexOf(column.key) >= 0 ? 'is-sorted' : '',
                              index === 0 ? 'tds-table-pin' : '',
                            ]
                              .filter(Boolean)
                              .join(' ') || undefined
                          }
                          aria-sort={ariaSortOf(column.key)}
                        >
                          {column.sortable ? (
                            <button
                              type="button"
                              className="tds-sort-head"
                              onClick={(event) => onSortChange?.(column.key, event.shiftKey)}
                            >
                              <span>{column.label}</span>
                              {sortIndexOf(column.key) >= 0 ? (
                                <span className="tds-sort-arrow">
                                  {sorts[sortIndexOf(column.key)].order === 'asc' ? '▲' : '▼'}
                                </span>
                              ) : (
                                <span className="tds-sort-arrow tds-sort-arrow--idle">↕</span>
                              )}
                              {sortIndexOf(column.key) >= 0 && sorts.length > 1 ? (
                                <span className="tds-sort-index">
                                  {sortIndexOf(column.key) + 1}
                                </span>
                              ) : null}
                            </button>
                          ) : (
                            column.label
                          )}
                          <span
                            className="tds-col-resizer"
                            title={copy.columnResize}
                            onPointerDown={(event) => startResize(event, column)}
                          />
                        </th>
                      ))}
                      {actions.length > 0 ? (
                        <th className="tds-table-actions-head tds-table-pin-end">
                          {copy.operations}
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {renderGroups.map((group) => (
                      <Fragment key={group.key}>
                        {group.header ? (
                          <tr className="tds-group-row">
                            <td className="tds-group-cell" colSpan={totalColumns}>
                              <button
                                type="button"
                                className="tds-group-toggle"
                                aria-expanded={!collapsedGroups.includes(group.key)}
                                title={
                                  collapsedGroups.includes(group.key)
                                    ? copy.groupExpand
                                    : copy.groupCollapse
                                }
                                onClick={() =>
                                  onGroupToggle?.(group.key, !collapsedGroups.includes(group.key))
                                }
                              >
                                <span
                                  className={
                                    collapsedGroups.includes(group.key)
                                      ? 'tds-group-caret is-collapsed'
                                      : 'tds-group-caret'
                                  }
                                  aria-hidden="true"
                                />
                                <span className="tds-group-label">
                                  {group.label || copy.groupEmpty}
                                </span>
                                <span className="tds-group-count">
                                  {interpolate(copy.groupCount, { n: String(group.count) })}
                                </span>
                                {groupPartial ? (
                                  <span className="tds-group-partial">{copy.groupPartial}</span>
                                ) : null}
                              </button>
                            </td>
                          </tr>
                        ) : null}
                        {group.rows.map((row) => (
                          <tr
                            key={rowKey(row)}
                            className={
                              [
                                rowClickable ? 'is-clickable' : '',
                                conflictKeys.includes(rowKey(row)) ? 'is-conflict' : '',
                                savingKeys.includes(rowKey(row)) ? 'is-saving' : '',
                              ]
                                .filter(Boolean)
                                .join(' ') || undefined
                            }
                            onClick={rowClickable ? () => onRowClick?.(row) : undefined}
                          >
                            {selectable ? (
                              <td
                                className="tds-table-check tds-table-pin"
                                style={{ left: 0 }}
                                onClick={(event) => event.stopPropagation()}
                              >
                                <Checkbox
                                  checked={selectedSet.has(rowKey(row))}
                                  onChange={() => toggleRow(row)}
                                />
                              </td>
                            ) : null}
                            {visibleColumns.map((column, index) => (
                              <td
                                key={column.key}
                                data-align={column.align ?? 'left'}
                                className={index === 0 ? 'tds-table-pin' : undefined}
                                style={index === 0 ? { left: pinLeft } : undefined}
                              >
                                {column.inlineEdit ? (
                                  cellEditing &&
                                  cellEditing.rowKey === rowKey(row) &&
                                  cellEditing.key === column.key ? (
                                    <div
                                      className={[
                                        'tds-cell-editing',
                                        cellSaving ? 'is-saving' : '',
                                        cellError &&
                                        cellError.rowKey === rowKey(row) &&
                                        cellError.key === column.key
                                          ? 'is-error'
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' ')}
                                      title={
                                        cellError &&
                                        cellError.rowKey === rowKey(row) &&
                                        cellError.key === column.key
                                          ? cellError.message
                                          : undefined
                                      }
                                      onClick={(event) => event.stopPropagation()}
                                    >
                                      {column.inlineEdit.type === 'select' ? (
                                        <select
                                          className="tds-cell-control"
                                          defaultValue={column.inlineEdit.valueOf(row)}
                                          autoFocus
                                          disabled={cellSaving}
                                          onChange={(event) =>
                                            onCellCommit?.(
                                              row,
                                              column.key,
                                              event.currentTarget.value,
                                            )
                                          }
                                          onKeyDown={(event) => {
                                            if (event.key !== 'Escape') return;
                                            event.preventDefault();
                                            cellEscaped.current = true;
                                            onCellCancel?.();
                                          }}
                                        >
                                          {(column.inlineEdit.options ?? []).map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          className="tds-cell-control"
                                          type="number"
                                          defaultValue={column.inlineEdit.valueOf(row)}
                                          min={column.inlineEdit.min}
                                          max={column.inlineEdit.max}
                                          step={column.inlineEdit.step}
                                          autoFocus
                                          disabled={cellSaving}
                                          onKeyDown={(event) => {
                                            if (event.key === 'Enter') {
                                              event.preventDefault();
                                              onCellCommit?.(
                                                row,
                                                column.key,
                                                event.currentTarget.value,
                                              );
                                              return;
                                            }
                                            if (event.key !== 'Escape') return;
                                            event.preventDefault();
                                            cellEscaped.current = true;
                                            onCellCancel?.();
                                          }}
                                          onBlur={(event) => {
                                            if (cellEscaped.current) {
                                              cellEscaped.current = false;
                                              return;
                                            }
                                            if (cellSaving) return;
                                            // 值没变就走开，不发一次无意义的写
                                            if (
                                              event.currentTarget.value ===
                                              column.inlineEdit?.valueOf(row)
                                            ) {
                                              onCellCancel?.();
                                              return;
                                            }
                                            onCellCommit?.(
                                              row,
                                              column.key,
                                              event.currentTarget.value,
                                            );
                                          }}
                                        />
                                      )}
                                      {cellSaving ? (
                                        <span className="tds-cell-dot" aria-hidden="true" />
                                      ) : null}
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="tds-cell-editable"
                                      title={copy.cellEditHint}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        onCellEdit?.(row, column.key);
                                      }}
                                    >
                                      {column.tag ? (
                                        <Tag
                                          theme={column.tag(row).theme ?? 'default'}
                                          variant={column.tag(row).variant ?? 'light'}
                                          className="tds-pill"
                                        >
                                          {column.tag(row).text}
                                        </Tag>
                                      ) : (
                                        <span>{cellText(column, row)}</span>
                                      )}
                                      <i className="tds-cell-pen" aria-hidden="true" />
                                    </button>
                                  )
                                ) : column.tag ? (
                                  <Tag
                                    theme={column.tag(row).theme ?? 'default'}
                                    variant={column.tag(row).variant ?? 'light'}
                                    className="tds-pill"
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
                                className="tds-table-actions tds-table-pin-end"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <div className="tds-row-actions">
                                  {savingKeys.includes(rowKey(row)) ? (
                                    <span className="tds-row-saving">{copy.saving}</span>
                                  ) : null}
                                  {/* 格子已经红边说清了，操作列别再挤一遍「已被别人改过」 */}
                                  {conflictKeys.includes(rowKey(row)) &&
                                  cellError?.rowKey !== rowKey(row) ? (
                                    <span className="tds-row-flag" title={copy.conflictTitle}>
                                      {copy.conflict}
                                    </span>
                                  ) : null}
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
                      </Fragment>
                    ))}
                  </tbody>
                  {/* 合计行：跟着筛选走的全部命中行，不是当前页（文案由页面在 hint 里写清） */}
                  {summaryRow ? (
                    <tfoot>
                      <tr className="tds-table-total" title={summaryRow.hint}>
                        {selectable ? (
                          <td className="tds-table-check tds-table-pin" style={{ left: 0 }} />
                        ) : null}
                        {visibleColumns.map((column, index) => (
                          <td
                            key={column.key}
                            data-align={column.align ?? 'left'}
                            className={
                              index === 0 ? 'tds-table-pin tds-table-total-label' : undefined
                            }
                            style={index === 0 ? { left: pinLeft } : undefined}
                          >
                            {index === 0 ? summaryRow.label : (summaryRow.cells[column.key] ?? '')}
                          </td>
                        ))}
                        {actions.length > 0 ? <td className="tds-table-pin-end" /> : null}
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            ) : null}

            {showPager ? (
              <div className="tds-list-pager">
                <span className="tds-hint">{pagerText}</span>
                <Pagination
                  current={page}
                  total={total}
                  pageSize={pageSize}
                  pageSizeOptions={[...pageSizeOptions]}
                  totalContent={false}
                  onCurrentChange={(next) => onPageChange?.(next)}
                  onPageSizeChange={(size) => onPageSizeChange?.(size)}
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
          </div>
        </section>
      </div>
    </div>
  );
}
