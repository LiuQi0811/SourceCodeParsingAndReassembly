import { useEffect, useState } from 'react';
import { Dialog } from 'tdesign-react';
import { FormSection, ListPage } from '@tdesignui/ui-kit/react';
import type {
  FormField,
  ListAction,
  ListColumn,
  QueryField,
  StatItem,
} from '@tdesignui/ui-kit/contract';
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
  type AppDraft,
  type AppDraftErrors,
  type AppItem,
  type AppStatus,
  type CategoryFilter,
  type StatusFilter,
} from '@tdesignui/demo-domain';

const categoryText = (value: string) => (value === ALL ? '全部分类' : value);
const statusText = (value: string) =>
  value === ALL ? '全部状态' : statusLabel(value as AppStatus);

// 列与操作是静态声明：改列不改逻辑
const columns: ListColumn<AppItem>[] = [
  { key: 'id', label: '编号', width: '96px' },
  { key: 'name', label: '应用名' },
  { key: 'category', label: '分类' },
  { key: 'owner', label: '负责人' },
  {
    key: 'status',
    label: '状态',
    tag: (row) => ({ text: statusLabel(row.status), theme: statusTheme(row.status) }),
  },
  { key: 'updatedAt', label: '更新' },
];

const actions: ListAction<AppItem>[] = [
  { key: 'edit', label: '修改', theme: 'primary', variant: 'text' },
  {
    key: 'delete',
    label: '删除',
    theme: 'danger',
    variant: 'text',
    confirm: (row) => `删除后不可恢复，确定删除「${row.name}」？`,
  },
];

const rowKey = (row: AppItem) => row.id;

export default function AppsPage() {
  // 列表状态机来自 demo-domain 的共享单例：新建页写入后，这里订阅会立刻收到新快照
  const store = appListStore;
  const [snapshot, setSnapshot] = useState(store.get());
  useEffect(() => store.subscribe(setSnapshot), [store]);
  // 数据来自远端：挂载后拉一次，失败可点重试
  useEffect(() => {
    void store.refresh();
  }, [store]);

  const stats: StatItem[] = [
    { key: 'total', label: '共', value: `${snapshot.totalItems} 个应用`, theme: 'primary' },
    { key: 'online', label: '已上线', value: snapshot.summary.online, theme: 'success' },
    { key: 'building', label: '构建中', value: snapshot.summary.building, theme: 'warning' },
    { key: 'offline', label: '已下线', value: snapshot.summary.offline, theme: 'default' },
    { key: 'matched', label: '匹配结果', value: snapshot.result.total, variant: 'outline' },
  ];

  const filters: QueryField[] = [
    {
      key: 'keyword',
      type: 'input',
      value: snapshot.filter.keyword,
      placeholder: '搜索应用名 / 编号 / 负责人',
    },
    {
      key: 'category',
      type: 'tags',
      label: '分类',
      options: CATEGORY_OPTIONS,
      value: snapshot.filter.category,
      text: categoryText,
    },
    {
      key: 'status',
      type: 'tags',
      label: '状态',
      options: STATUS_OPTIONS,
      value: snapshot.filter.status,
      text: statusText,
    },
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

  const closeEdit = () => setEditing(null);

  const changeEdit = (key: string, value: string) => {
    const merged = { ...editDraft, [key]: value } as AppDraft;
    setEditDraft(merged);
    if (editAttempted) setEditErrors(validateAppDraft(merged, store.names(editing?.id)));
  };

  // 字段声明：值来自草稿，错误来自上一次校验；保存前不打扰用户
  const editFields: FormField[] = [
    {
      key: 'name',
      type: 'input',
      label: '应用名',
      value: editDraft.name,
      placeholder: '2-20 个字，不能与已有应用重名',
      hint: '应用名必填，2-20 个字',
      error: editShown.name,
    },
    {
      key: 'owner',
      type: 'input',
      label: '负责人',
      value: editDraft.owner,
      placeholder: '最多 10 个字',
      hint: '填写实际负责人，列表页会展示',
      error: editShown.owner,
    },
    {
      key: 'category',
      type: 'tags',
      label: '分类',
      options: APP_CATEGORIES,
      value: editDraft.category,
      error: editShown.category,
    },
    {
      key: 'status',
      type: 'tags',
      label: '状态',
      options: APP_STATUSES,
      value: editDraft.status,
      text: (option) => statusLabel(option as AppStatus),
      error: editShown.status,
    },
  ];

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
    <>
      <ListPage
        title="应用列表"
        subtitle="数据、筛选、分页、状态文案全部来自 @tdesignui/demo-domain，React 只负责声明"
        stats={stats}
        query={filters}
        filterResetLabel="重置条件"
        listTitle="列表"
        columns={columns}
        rows={snapshot.result.rows}
        rowKey={rowKey}
        actions={actions}
        page={snapshot.page}
        pageSize={snapshot.pageSize}
        total={snapshot.result.total}
        status={snapshot.status}
        error={snapshot.error}
        emptyText="没有匹配的应用，试试放宽筛选条件"
        onFilterChange={(key, value) => {
          if (key === 'keyword') store.setKeyword(value);
          else if (key === 'category') store.setCategory(value as CategoryFilter);
          else if (key === 'status') store.setStatus(value as StatusFilter);
        }}
        onFilterReset={() => store.reset()}
        onPageChange={(page) => store.setPage(page)}
        onRetry={() => void store.refresh()}
        onAction={(key, row) => {
          if (key === 'edit') openEdit(row);
          else if (key === 'delete') store.removeApp(row.id);
        }}
      />

      {editing ? (
        <Dialog
          visible
          header={`编辑应用 · ${editing.id}`}
          footer={false}
          width={520}
          onClose={closeEdit}
        >
          <FormSection
            fields={editFields}
            hint="编号与列表顺序不变，更新日期刷新为今天"
            onChange={changeEdit}
            onSubmit={saveEdit}
            onCancel={closeEdit}
          />
        </Dialog>
      ) : null}
    </>
  );
}
