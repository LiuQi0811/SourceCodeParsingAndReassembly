import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Dialog,
  Divider,
  Input,
  Pagination,
  Popconfirm,
  Space,
  Tag,
} from 'tdesign-react';
import {
  ALL,
  APP_CATEGORIES,
  APP_STATUSES,
  CATEGORY_OPTIONS,
  STATUS_OPTIONS,
  appListStore,
  createEmptyDraft,
  isDraftValid,
  statusLabel,
  statusTheme,
  toAppDraft,
  toAppInput,
  validateAppDraft,
  type AppCategory,
  type AppDraft,
  type AppDraftErrors,
  type AppItem,
  type AppStatus,
  type CategoryFilter,
} from '@tdesignui/demo-domain';
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/react';
import type { StatItem } from '@tdesignui/ui-kit/contract';

export default function AppsPage() {
  // 列表状态机来自 demo-domain 的共享单例：新建页写入后，这里订阅会立刻收到新快照
  const store = appListStore;
  const [snapshot, setSnapshot] = useState(store.get());
  useEffect(() => store.subscribe(setSnapshot), [store]);
  // 数据来自远端：挂载后拉一次，失败可点重试
  useEffect(() => {
    void store.refresh();
  }, [store]);

  const categoryText = (value: string) => (value === ALL ? '全部分类' : value);
  const statusText = (value: string) =>
    value === ALL ? '全部状态' : statusLabel(value as AppStatus);

  // 概览条交给 ui-kit 渲染，这里只负责把快照算成格子
  const statItems: StatItem[] = [
    { key: 'total', label: '共', value: `${snapshot.totalItems} 个应用`, theme: 'primary' },
    { key: 'online', label: '已上线', value: snapshot.summary.online, theme: 'success' },
    { key: 'building', label: '构建中', value: snapshot.summary.building, theme: 'warning' },
    { key: 'offline', label: '已下线', value: snapshot.summary.offline, theme: 'default' },
    { key: 'matched', label: '匹配结果', value: snapshot.result.total, variant: 'outline' },
  ];

  /*
   * 编辑弹层：规则与文案仍来自 demo-domain，页面只负责「什么时候显示错误」。
   * 校验时把自己的名字排除（names(editing.id)），否则不改名也会被判重名。
   */
  const [editing, setEditing] = useState<AppItem | null>(null);
  const [editDraft, setEditDraft] = useState<AppDraft>(createEmptyDraft());
  const [editErrors, setEditErrors] = useState<AppDraftErrors>({});
  const [editAttempted, setEditAttempted] = useState(false);
  const editShown = editAttempted ? editErrors : {};

  const openEdit = (row: AppItem) => {
    setEditing(row);
    setEditDraft(toAppDraft(row));
    setEditErrors({});
    setEditAttempted(false);
  };

  const closeEdit = () => {
    setEditing(null);
  };

  const changeEdit = (patch: Partial<AppDraft>) => {
    const merged = { ...editDraft, ...patch };
    setEditDraft(merged);
    if (editAttempted) setEditErrors(validateAppDraft(merged, store.names(editing?.id)));
  };

  const saveEdit = () => {
    if (!editing) return;
    const nextErrors = validateAppDraft(editDraft, store.names(editing.id));
    setEditAttempted(true);
    setEditErrors(nextErrors);
    if (!isDraftValid(nextErrors)) return;

    // 编号与位置不动，改完列表订阅立刻刷新
    store.updateApp(editing.id, toAppInput(editDraft));
    closeEdit();
  };

  return (
    <div className="tds-page">
      <PageHero
        title="应用列表"
        subtitle="数据、筛选、分页、状态文案全部来自 @tdesignui/demo-domain，React 只负责渲染"
      />

      <div className="tds-stack--wide">
        <Card bordered title="概览">
          <StatBar items={statItems} />
        </Card>

        <Card bordered title="筛选">
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Input
              value={snapshot.filter.keyword}
              placeholder="搜索应用名 / 编号 / 负责人"
              clearable
              onChange={(value) => store.setKeyword(value)}
            />

            <TagPicker
              label="分类"
              inline
              labelClass="tds-filter-label"
              options={CATEGORY_OPTIONS}
              selected={snapshot.filter.category}
              text={categoryText}
              onPick={(value) => store.setCategory(value as CategoryFilter)}
            />

            <TagPicker
              label="状态"
              inline
              labelClass="tds-filter-label"
              options={STATUS_OPTIONS}
              selected={snapshot.filter.status}
              text={statusText}
              onPick={(value) => store.setStatus(value as AppStatus | typeof ALL)}
            />

            <Space align="center">
              <Button variant="outline" onClick={() => store.reset()}>
                重置条件
              </Button>
              <span className="tds-hint">
                当前：{snapshot.filter.keyword || '不限关键词'} ·{' '}
                {categoryText(snapshot.filter.category)} · {statusText(snapshot.filter.status)}
              </span>
            </Space>
          </Space>
        </Card>

        <Card bordered title="列表">
          {snapshot.status === 'loading' && snapshot.totalItems === 0 ? (
            <Alert theme="info" message="正在加载应用数据…" />
          ) : (
            <>
              {snapshot.status === 'error' ? (
                <Space align="center" style={{ width: '100%' }}>
                  <Alert theme="error" message={snapshot.error} />
                  <Button size="small" variant="outline" onClick={() => void store.refresh()}>
                    重试
                  </Button>
                </Space>
              ) : null}

              {snapshot.result.total === 0 ? (
                <EmptyState
                  description={
                    snapshot.status === 'error'
                      ? '数据没加载出来，点上面的重试'
                      : '没有匹配的应用，试试放宽筛选条件'
                  }
                />
              ) : (
                <div className="tds-grid">
                  {snapshot.result.rows.map((row) => (
                    <div key={row.id} className="tds-item">
                      <div className="tds-item-head">
                        <span className="tds-item-name">{row.name}</span>
                        <div className="tds-item-actions">
                          <Tag theme={statusTheme(row.status)} variant="light">
                            {statusLabel(row.status)}
                          </Tag>
                          <Button
                            theme="primary"
                            variant="text"
                            size="small"
                            onClick={() => openEdit(row)}
                          >
                            修改
                          </Button>
                          <Popconfirm
                            theme="danger"
                            content={`删除后不可恢复，确定删除「${row.name}」？`}
                            onConfirm={() => store.removeApp(row.id)}
                          >
                            <Button theme="danger" variant="text" size="small">
                              删除
                            </Button>
                          </Popconfirm>
                        </div>
                      </div>
                      <div className="tds-item-meta">
                        <span>{row.id}</span>
                        <span>{row.category}</span>
                        <span>负责人 {row.owner}</span>
                        <span>更新 {row.updatedAt}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <Divider />
          <div className="tds-footer">
            <span className="tds-hint">
              第 {snapshot.page} / {snapshot.result.totalPages} 页，每页 {snapshot.pageSize} 条
            </span>
            <Pagination
              current={snapshot.page}
              total={snapshot.result.total}
              pageSize={snapshot.pageSize}
              onCurrentChange={(current) => store.setPage(current)}
            />
          </div>
        </Card>
      </div>

      {editing ? (
        <Dialog
          visible
          header={`编辑应用 · ${editing.id}`}
          footer={false}
          width={520}
          onClose={closeEdit}
        >
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Input
              label="应用名"
              value={editDraft.name}
              placeholder="2-20 个字，不能与已有应用重名"
              clearable
              status={editShown.name ? 'error' : 'default'}
              tips={editShown.name || '应用名必填，2-20 个字'}
              onChange={(value) => changeEdit({ name: value })}
            />

            <Input
              label="负责人"
              value={editDraft.owner}
              placeholder="最多 10 个字"
              clearable
              status={editShown.owner ? 'error' : 'default'}
              tips={editShown.owner || '填写实际负责人，列表页会展示'}
              onChange={(value) => changeEdit({ owner: value })}
            />

            <TagPicker
              label="分类"
              options={APP_CATEGORIES}
              selected={editDraft.category}
              error={editShown.category}
              onPick={(value) => changeEdit({ category: value as AppCategory })}
            />

            <TagPicker
              label="状态"
              options={APP_STATUSES}
              selected={editDraft.status}
              text={(option) => statusLabel(option as AppStatus)}
              error={editShown.status}
              onPick={(value) => changeEdit({ status: value as AppStatus })}
            />

            <Space align="center">
              <Button theme="primary" onClick={saveEdit}>
                保存
              </Button>
              <Button theme="default" variant="outline" onClick={closeEdit}>
                取消
              </Button>
              <span className="tds-hint">编号与列表顺序不变，更新日期刷新为今天</span>
            </Space>
          </Space>
        </Dialog>
      ) : null}
    </div>
  );
}
