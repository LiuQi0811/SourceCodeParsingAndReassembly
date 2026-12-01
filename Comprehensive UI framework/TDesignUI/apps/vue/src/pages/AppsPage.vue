<script lang="ts" setup>
import { FormSection, ListPage } from '@tdesignui/ui-kit/vue';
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

// 列表状态机来自 demo-domain 的共享单例：新建页写入后，这里订阅会立刻收到新快照
const store = appListStore;
const snapshot = ref(store.get());
onUnmounted(store.subscribe((next) => void (snapshot.value = next)));
// 数据来自远端：挂载后拉一次，失败可点重试
onMounted(() => void store.refresh());

const categoryText = (value: string) => (value === ALL ? '全部分类' : value);
const statusText = (value: string) =>
  value === ALL ? '全部状态' : statusLabel(value as AppStatus);

const stats = computed<StatItem[]>(() => {
  const { totalItems, summary, result } = snapshot.value;
  return [
    { key: 'total', label: '共', value: `${totalItems} 个应用`, theme: 'primary' },
    { key: 'online', label: '已上线', value: summary.online, theme: 'success' },
    { key: 'building', label: '构建中', value: summary.building, theme: 'warning' },
    { key: 'offline', label: '已下线', value: summary.offline, theme: 'default' },
    { key: 'matched', label: '匹配结果', value: result.total, variant: 'outline' },
  ];
});

const filters = computed<QueryField[]>(() => {
  const { keyword, category, status } = snapshot.value.filter;
  return [
    { key: 'keyword', type: 'input', value: keyword, placeholder: '搜索应用名 / 编号 / 负责人' },
    {
      key: 'category',
      type: 'tags',
      label: '分类',
      options: CATEGORY_OPTIONS,
      value: category,
      text: categoryText,
    },
    {
      key: 'status',
      type: 'tags',
      label: '状态',
      options: STATUS_OPTIONS,
      value: status,
      text: statusText,
    },
  ];
});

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

function onFilter(key: string, value: string) {
  if (key === 'keyword') store.setKeyword(value);
  else if (key === 'category') store.setCategory(value as CategoryFilter);
  else if (key === 'status') store.setStatus(value as StatusFilter);
}

function onAction(key: string, row: AppItem) {
  if (key === 'edit') openEdit(row);
  else if (key === 'delete') store.removeApp(row.id);
}

/*
 * 编辑弹层：规则与文案仍来自 demo-domain，页面只负责「什么时候显示错误」。
 * 校验时把自己的名字排除（names(editingId)），否则不改名也会被判重名。
 */
const editVisible = ref(false);
const editingId = ref('');
const editDraft = ref<AppDraft>(createEmptyDraft());
const editErrors = ref<AppDraftErrors>({});
const editAttempted = ref(false);
const editShown = computed(() => (editAttempted.value ? editErrors.value : {}));

function openEdit(row: AppItem) {
  editingId.value = row.id;
  editDraft.value = toAppDraft(row);
  editErrors.value = {};
  editAttempted.value = false;
  editVisible.value = true;
}

function closeEdit() {
  editVisible.value = false;
  editingId.value = '';
}

function revalidateEdit() {
  editErrors.value = validateAppDraft(editDraft.value, store.names(editingId.value));
}

/** 字段声明：值来自草稿，错误来自上一次校验；保存前不打扰用户 */
const editFields = computed<FormField[]>(() => [
  {
    key: 'name',
    type: 'input',
    label: '应用名',
    value: editDraft.value.name,
    placeholder: '2-20 个字，不能与已有应用重名',
    hint: '应用名必填，2-20 个字',
    error: editShown.value.name,
  },
  {
    key: 'owner',
    type: 'input',
    label: '负责人',
    value: editDraft.value.owner,
    placeholder: '最多 10 个字',
    hint: '填写实际负责人，列表页会展示',
    error: editShown.value.owner,
  },
  {
    key: 'category',
    type: 'tags',
    label: '分类',
    options: APP_CATEGORIES,
    value: editDraft.value.category,
    error: editShown.value.category,
  },
  {
    key: 'status',
    type: 'tags',
    label: '状态',
    options: APP_STATUSES,
    value: editDraft.value.status,
    text: statusLabel,
    error: editShown.value.status,
  },
]);

function onFieldChange(key: string, value: string) {
  editDraft.value = { ...editDraft.value, [key]: value };
  if (editAttempted.value) revalidateEdit();
}

function saveEdit() {
  editAttempted.value = true;
  revalidateEdit();
  if (!isDraftValid(editErrors.value)) return;

  // 编号与位置不动，改完列表订阅立刻刷新
  store.updateApp(editingId.value, toAppInput(editDraft.value));
  closeEdit();
}
</script>

<template>
  <ListPage
    title="应用列表"
    subtitle="数据、筛选、分页、状态文案全部来自 @tdesignui/demo-domain，Vue 只负责声明"
    :stats="stats"
    :query="filters"
    filter-reset-label="重置条件"
    list-title="列表"
    :columns="columns"
    :rows="snapshot.result.rows"
    :row-key="rowKey"
    :actions="actions"
    :page="snapshot.page"
    :page-size="snapshot.pageSize"
    :total="snapshot.result.total"
    :status="snapshot.status"
    :error="snapshot.error"
    empty-text="没有匹配的应用，试试放宽筛选条件"
    @filter-change="onFilter"
    @filter-reset="store.reset()"
    @page-change="store.setPage"
    @retry="store.refresh()"
    @action="onAction"
  />

  <t-dialog
    v-if="editVisible"
    visible
    :header="`编辑应用 · ${editingId}`"
    :footer="false"
    width="520px"
    @close="closeEdit"
  >
    <FormSection
      :fields="editFields"
      hint="编号与列表顺序不变，更新日期刷新为今天"
      @change="onFieldChange"
      @submit="saveEdit"
      @cancel="closeEdit"
    />
  </t-dialog>
</template>
