<script setup lang="ts" generic="T">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Alert, Button, Checkbox, Pagination, Popconfirm, Tag } from 'tdesign-vue-next';
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, groupRows, interpolate } from '@tdesignui/shared';
import { OPS_COLUMN_WIDTH } from '../contract';
import type { ListColumn, ListPageProps, ListSort } from '../contract';
import { mergeListPageTexts } from '../texts';
import EmptyState from './EmptyState.vue';
import PageHero from './PageHero.vue';
import QueryBar from './QueryBar.vue';
import StatBar from './StatBar.vue';

/*
 * 列表页：页面只声明「列 / 操作 / 筛选」，标题区、概览、表格、分页、
 * 加载中、空态、错误态与重试都在这里排好，两端各一份实现但契约相同。
 */
const props = withDefaults(defineProps<ListPageProps<T>>(), {
  subtitle: '',
  statsTitle: '概览',
  stats: () => [],
  queryTitle: '筛选',
  query: () => [],
  filterResetLabel: '',
  actions: () => [],
  page: 1,
  pageSize: 10,
  pageSizeOptions: () => [5, 10, 20, 50],
  total: 0,
  status: 'ready',
  error: '',
  errorLinks: () => [],
  emptyText: '暂无数据',
  note: '',
  noteAction: '',
  rowClickable: false,
  conflictKeys: () => [],
  savingKeys: () => [],
  selectable: false,
  selectedKeys: () => [],
  batchActions: () => [],
  sorts: () => [],
  hiddenColumns: () => [],
  columnOrder: () => [],
  columnWidths: () => ({}),
  columnHint: '',
  cellEditing: null,
  cellSaving: false,
  cellError: null,
  groupBy: null,
  collapsedGroups: () => [],
});

const emit = defineEmits<{
  filterChange: [key: string, value: string];
  filterReset: [];
  pageChange: [page: number];
  pageSizeChange: [pageSize: number];
  retry: [];
  /** 点了错误旁边的一条去处：href 交给页面用自家路由跳，组件不认路由实现 */
  errorLink: [link: { label: string; href: string }];
  action: [key: string, row: T];
  noteAction: [];
  rowClick: [row: T];
  selectionChange: [keys: string[], rows: T[]];
  batchAction: [key: string, rows: T[], keys: string[]];
  sortChange: [key: string, additive?: boolean];
  columnToggle: [key: string];
  columnMove: [key: string, offset: -1 | 1];
  columnResize: [key: string, width: number];
  columnReset: [];
  cellEdit: [row: T, key: string];
  cellCommit: [row: T, key: string, value: string];
  cellCancel: [];
  groupToggle: [key: string, collapsed: boolean];
}>();

/** 只渲染没被隐藏的列：列设置勾掉的列从表头、单元格一起消失 */
const visibleColumns = computed(() => {
  const visible = props.columns.filter((column) => !props.hiddenColumns.includes(column.key));
  const rank = new Map(props.columnOrder.map((key, index) => [key, index]));
  // 排过的列按记下的顺序在前，没进顺序表的保持 spec 原序跟在后面（加了新列不用等用户重排）
  return [...visible].sort(
    (a, b) =>
      (rank.get(a.key) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.key) ?? Number.MAX_SAFE_INTEGER),
  );
});

/** 排序列表里找这一列：-1 就是没参与排序 */
const sortIndexOf = (key: string) => props.sorts.findIndex((entry) => entry.key === key);
const sortEntryOf = (key: string): ListSort | undefined =>
  props.sorts.find((entry) => entry.key === key);
/** aria-sort 只挂在第一排序列上：次要排序列有箭头和序号，但语义上不是「当前列」 */
const ariaSortOf = (key: string): 'ascending' | 'descending' | undefined => {
  if (sortIndexOf(key) !== 0) return undefined;
  return sortEntryOf(key)?.order === 'desc' ? 'descending' : 'ascending';
};

/** 表头点击：Shift 表示「加一列」，事件本身转成布尔值，调用方不看 DOM */
const onSortHeader = (event: MouseEvent, key: string) => emit('sortChange', key, event.shiftKey);

/*
 * 分组：只把当前页的行切成几块，**不重排**——排序仍然说了算。
 * 分页在服务端，组件拿不到全量，所以组头写「本页」，不假装自己在算全表。
 */
const groupColumn = computed<ListColumn<T> | null>(() => {
  if (!props.groupBy) return null;
  return (
    visibleColumns.value.find((column) => column.key === props.groupBy && column.groupable) ?? null
  );
});

/**
 * 分组键取行上那个原值（`doing`），组名取列定义给的文案（「处理中」）：
 * 键必须与语言无关，否则切一次语言，收起过的那块就找不回来了。
 */
function groupKeyOf(column: ListColumn<T>, row: T): { key: string; label: string } {
  const raw = (row as unknown as Record<string, unknown>)[column.key];
  const piece = column.tag?.(row);
  return {
    key: raw === undefined || raw === null ? '' : String(raw),
    label: piece?.text ?? cellText(column, row),
  };
}

/** 一张表就是一组「没有组头的组」：模板里只有一份行渲染，分组与否不写两遍 */
const renderGroups = computed(() => {
  const column = groupColumn.value;
  if (!column) {
    return [{ key: '', label: '', header: false, count: props.rows.length, rows: props.rows }];
  }
  return groupRows(props.rows, (row) => groupKeyOf(column, row)).map((group) => ({
    key: group.key,
    label: group.label,
    header: true,
    count: group.rows.length,
    // 收起来的那块只留组头：行不进 DOM，键盘也走不到它们
    rows: props.collapsedGroups.includes(group.key) ? [] : group.rows,
  }));
});

const isCollapsed = (key: string) => props.collapsedGroups.includes(key);
/** 分页时这一屏只是全表的一段：组头右侧标一句「本页」，别让人以为整表就这么几条 */
const groupPartial = computed(() => props.total > props.rows.length);
/** 组头要横跨整行：勾选框 + 可见列 + 操作列 */
const totalColumns = computed(
  () =>
    (props.selectable ? 1 : 0) + visibleColumns.value.length + (props.actions.length > 0 ? 1 : 0),
);

/** 面板里先列看得见的（可调序），再列藏起来的（只留勾选框） */
const panelColumns = computed(() => {
  const visibleKeys = new Set(visibleColumns.value.map((column) => column.key));
  return [
    ...visibleColumns.value,
    ...props.columns.filter((column) => !visibleKeys.has(column.key)),
  ];
});

/** 最后一列不给取消：全藏起来只剩空表，用户会以为页面坏了 */
function canHide(column: { key: string }): boolean {
  return props.hiddenColumns.includes(column.key) || visibleColumns.value.length > 1;
}

/** 调序只在看得见的列之间发生，藏起来的列不会挤在中间当“隐形邻居” */
function canMove(column: { key: string }, offset: -1 | 1): boolean {
  const index = visibleColumns.value.findIndex((item) => item.key === column.key);
  if (index < 0) return false;
  const target = index + offset;
  return target >= 0 && target < visibleColumns.value.length;
}

/*
 * 列宽：拖动时先在本组件里预览（否则要等页面回传才动，手感是断的），
 * 松手才把最终宽度回传。下限 64px，免得拖成一条缝点不回来。
 */

const dragWidths = ref<Record<string, number>>({});

function widthOf(column: ListColumn<T>): string | undefined {
  const width = dragWidths.value[column.key] ?? props.columnWidths[column.key];
  return width === undefined ? column.width : `${width}px`;
}

/*
 * 表格最小宽度：把每列宽度加起来（没写宽度的长文本列按 180 估），
 * 作为 table 的 min-width。否则 table-layout: fixed 遇到「总宽超过容器」时
 * 会等比压缩，把没写宽度的列压成 0 —— 标题列直接消失。
 * 宽就宽，横向滚动交给 .tds-table-wrap。
 */
const tableMinWidth = computed(() => {
  const total = visibleColumns.value.reduce((sum, column) => {
    const width = widthOf(column);
    return sum + (width ? Number.parseFloat(width) : 180);
  }, 0);
  return total + (props.selectable ? 48 : 0) + (props.actions.length > 0 ? OPS_COLUMN_WIDTH : 0);
});

let resizing: { key: string; startX: number; startWidth: number } | null = null;

/*
 * 表格容器右缘：还有被挡住的列时压一道内阴影，滚到最右就撤掉。
 * 光靠滚动条太细，宽表很容易以为「就这些列」。
 */
const tableWrap = ref<HTMLElement | null>(null);
const hasMoreRight = ref(false);
const hasLeftScroll = ref(false);

function syncTableEdge() {
  const el = tableWrap.value;
  if (!el) return;
  hasMoreRight.value = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
  hasLeftScroll.value = el.scrollLeft > 0;
}

/* 第一列冻结在左侧：有勾选列时让开它的宽度 */
const pinLeft = computed(() => (props.selectable ? '48px' : '0px'));

onMounted(() => {
  syncTableEdge();
  window.addEventListener('resize', syncTableEdge);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncTableEdge);
});

// 换页、藏列、拖宽都会改总宽，下一帧再量一次
watch(
  () => [props.rows.length, visibleColumns.value.length, tableMinWidth.value],
  () => void nextTick(syncTableEdge),
);

function onResizeMove(event: PointerEvent) {
  if (!resizing) return;
  const width = Math.round(
    Math.min(
      COLUMN_WIDTH_MAX,
      Math.max(COLUMN_WIDTH_MIN, resizing.startWidth + event.clientX - resizing.startX),
    ),
  );
  dragWidths.value = { ...dragWidths.value, [resizing.key]: width };
}

function endResize() {
  window.removeEventListener('pointermove', onResizeMove);
  if (!resizing) return;
  const width = dragWidths.value[resizing.key];
  if (width !== undefined) emit('columnResize', resizing.key, width);
  resizing = null;
}

function startResize(event: PointerEvent, column: ListColumn<T>) {
  const th = (event.currentTarget as HTMLElement).closest('th');
  if (!th) return;
  resizing = {
    key: column.key,
    startX: event.clientX,
    startWidth: th.getBoundingClientRect().width,
  };
  window.addEventListener('pointermove', onResizeMove);
  window.addEventListener('pointerup', endResize, { once: true });
  event.preventDefault();
}

onBeforeUnmount(() => window.removeEventListener('pointermove', onResizeMove));

const selectedSet = computed(() => new Set(props.selectedKeys));
const pageKeys = computed(() => props.rows.map((row) => props.rowKey(row)));
const allSelected = computed(
  () => pageKeys.value.length > 0 && pageKeys.value.every((key) => selectedSet.value.has(key)),
);
const someSelected = computed(
  () => !allSelected.value && pageKeys.value.some((key) => selectedSet.value.has(key)),
);
/** 选中行里本页找得到的那些：跨页选中的行不在本页，批量操作也就不该动它 */
const selectedRows = computed(() =>
  props.rows.filter((row) => selectedSet.value.has(props.rowKey(row))),
);

function isSelected(row: T): boolean {
  return selectedSet.value.has(props.rowKey(row));
}

function emitSelection(keys: string[]) {
  emit(
    'selectionChange',
    keys,
    props.rows.filter((row) => keys.includes(props.rowKey(row))),
  );
}

function toggleRow(row: T) {
  const key = props.rowKey(row);
  const next = selectedSet.value.has(key)
    ? props.selectedKeys.filter((item) => item !== key)
    : [...props.selectedKeys, key];
  emitSelection([...next]);
}

/** 表头那个勾：本页全选 / 全不选，不动其它页已经选中的键 */
function togglePage() {
  const next = allSelected.value
    ? props.selectedKeys.filter((key) => !pageKeys.value.includes(key))
    : [...new Set([...props.selectedKeys, ...pageKeys.value])];
  emitSelection(next);
}

const totalPages = computed(() =>
  props.pageSize > 0 ? Math.max(1, Math.ceil(props.total / props.pageSize)) : 1,
);

/** 自带文案：页面给了就用页面那套（切语言时跟着变），没给就是中文默认 */
const copy = computed(() => mergeListPageTexts(props.texts));

/** 占位填值：{n} / {visible} / {total} / {page} / {pages}；翻译里多写的占位原样留着 */
const selectedText = computed(() =>
  interpolate(copy.value.selectedCount, { n: props.selectedKeys.length }),
);
const columnSettingsText = computed(() =>
  interpolate(copy.value.columnSettings, {
    visible: visibleColumns.value.length,
    total: props.columns.length,
  }),
);
const pagerText = computed(() =>
  interpolate(copy.value.pager, { page: props.page, pages: totalPages.value, total: props.total }),
);

/*
 * 就地改一格：谁在编辑、要不要发请求、409 怎么办都由页面管，组件只管三件事 ——
 * 把「点一下」和「改完了」交出去、编辑中拦住行点击（不然点一下就跳详情）、
 * 让控件一挂上来就聚焦。失焦提交只在值真的变了时发生：鼠标划走不该等于保存。
 */
const cellDraft = ref('');
// Esc 已经取消了，紧接着的 blur 别再提交一次
let cellEscaped = false;
let focusedCell = '';

const editingKey = computed(() =>
  props.cellEditing ? `${props.cellEditing.rowKey}\u0000${props.cellEditing.key}` : '',
);

watch(
  () => props.cellEditing,
  (next) => {
    if (!next) {
      cellDraft.value = '';
      focusedCell = '';
      return;
    }
    cellEscaped = false;
    const row = props.rows.find((item) => props.rowKey(item) === next.rowKey);
    const column = props.columns.find((item) => item.key === next.key);
    cellDraft.value = row && column?.inlineEdit ? column.inlineEdit.valueOf(row) : '';
  },
  { immediate: true },
);

/** 控件挂上来时聚焦一次；之后的重渲染不再抢焦点，否则打字打到一半会被打断 */
function focusCell(el: unknown) {
  if (!(el instanceof HTMLElement)) return;
  const key = editingKey.value;
  if (!key || focusedCell === key) return;
  focusedCell = key;
  el.focus();
  if (el instanceof HTMLInputElement) el.select();
}

function isCellEditing(row: T, key: string) {
  const cell = props.cellEditing;
  return !!cell && cell.rowKey === props.rowKey(row) && cell.key === key;
}

/** 这一格的错：红边 + 悬停说明，不去翻顶上的 toast 也知道是哪一格 */
function isCellError(row: T, key: string) {
  const error = props.cellError;
  return !!error && error.rowKey === props.rowKey(row) && error.key === key;
}

/** 这一行已经有格子红边说清了：操作列就别再挤一个「已被别人改过」，本来就窄 */
function hasCellError(row: T) {
  const error = props.cellError;
  return !!error && error.rowKey === props.rowKey(row);
}

function commitCell(row: T, key: string, value: string) {
  if (props.cellSaving) return;
  emit('cellCommit', row, key, value);
}

function cancelCell() {
  cellEscaped = true;
  emit('cellCancel');
}

/** 数字框离开：值变了才算改，没变就走开 */
function blurCell(row: T, key: string, value: string) {
  if (cellEscaped) {
    cellEscaped = false;
    return;
  }
  if (props.cellSaving || value === cellDraft.value) {
    emit('cellCancel');
    return;
  }
  emit('cellCommit', row, key, value);
}
// 有一行就留分页栏：每页条数的下拉在里面，只有一页时藏起来就再也调不回小档位了
const showPager = computed(() => props.total > 0 && props.pageSize > 0);
const showLoading = computed(() => props.status === 'loading' && props.rows.length === 0);

/*
 * 首屏加载时铺骨架而不是只留一句「加载中」：
 * 行数与每页条数对齐（最多 6 行，再多就是一片灰），列数与当前可见列一致。
 */
const skeletonRows = computed(() => Math.min(Math.max(props.pageSize || 6, 4), 6));
const skeletonStyle = computed(() => ({
  gridTemplateColumns: `repeat(${Math.max(visibleColumns.value.length, 1)}, minmax(0, 1fr))`,
}));
/** 有搜索输入框才提「/」：只有标签筛选时这句话是假的 */
const hasQueryText = computed(() => props.query.some((field) => field.type === 'input'));

/*
 * 「/」聚焦搜索：列表页最常见的动作是「先搜一下」，手从键盘挪到鼠标再点输入框
 * 是这一屏最容易省掉的一步。有查询区才挂监听，页面上没有搜索框时不留空快捷键。
 */
const pageRoot = ref<HTMLElement | null>(null);

function onShortcut(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key !== '/') return;
  // 正在别的输入框里写字（备注、搜索、弹层）就别抢：这里的「/」是字面斜杠
  const target = event.target as HTMLElement | null;
  // 事件可能挂在 window 上（target 没有 tagName），这里先兜住再判断
  const tag = (target?.tagName ?? '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable)
    return;
  const input = pageRoot.value?.querySelector<HTMLInputElement>('.tds-query input');
  if (!input) return;
  event.preventDefault();
  input.focus();
  input.select();
}

onMounted(() => window.addEventListener('keydown', onShortcut));
onBeforeUnmount(() => window.removeEventListener('keydown', onShortcut));

/*
 * 「复制链接」：把这一屏的地址交给剪贴板。回执就在按钮上停两秒——
 * 再近一点是 toast，但那要页面自己写一套计时器，两端还得各写一份。
 */
const shareState = ref<'' | 'done' | 'fail'>('');
let shareTimer: ReturnType<typeof setTimeout> | undefined;

async function onShareClick() {
  if (!props.onShare) return;
  // 两条路都要给 ok 一个值：抛出来的错在这一层吞掉，只留「没复制成功」这个结论
  let ok: boolean;
  try {
    ok = (await props.onShare()) === true;
  } catch {
    ok = false;
  }
  shareState.value = ok ? 'done' : 'fail';
  if (shareTimer) clearTimeout(shareTimer);
  shareTimer = setTimeout(() => (shareState.value = ''), 2200);
}

onBeforeUnmount(() => {
  if (shareTimer) clearTimeout(shareTimer);
});

const shareLabel = computed(() =>
  shareState.value === 'done'
    ? copy.value.shareDone
    : shareState.value === 'fail'
      ? copy.value.shareFail
      : copy.value.share,
);

/** 默认取同名字段：列定义不必为每一列都写一个函数 */
function cellText(column: ListColumn<T>, row: T): string {
  if (column.text) return column.text(row);
  const value = (row as Record<string, unknown>)[column.key];
  return value === undefined || value === null ? '' : String(value);
}

function visibleActions(row: T) {
  return props.actions.filter((action) => !action.when || action.when(row));
}
</script>

<template>
  <div ref="pageRoot" class="tds-page">
    <!-- 页头：标题在左，页面级动作（新建 / 导出）在右，两者底边对齐 -->
    <div class="tds-page-head">
      <PageHero :title="props.title" :subtitle="props.subtitle" />
      <div v-if="$slots.actions" class="tds-page-actions">
        <slot name="actions" />
      </div>
    </div>

    <div class="tds-stack tds-stack--wide">
      <section v-if="props.stats.length > 0" class="tds-panel tds-panel--stat">
        <div class="tds-panel-head">
          <h2 class="tds-panel-title">{{ props.statsTitle }}</h2>
        </div>
        <div class="tds-panel-body tds-panel-body--tight">
          <StatBar
            :items="props.stats"
            :active-key="props.statActive"
            :on-select="props.onStatSelect"
          />
        </div>
      </section>

      <section v-if="props.query.length > 0" class="tds-panel tds-panel--query">
        <div class="tds-panel-head">
          <h2 class="tds-panel-title">{{ props.queryTitle }}</h2>
          <!-- 重置放在标题栏右侧：筛选条件再多也站在原地，不用滚到底部找 -->
          <div
            v-if="hasQueryText || props.filterResetLabel || props.onShare"
            class="tds-panel-actions"
          >
            <span v-if="hasQueryText" class="tds-shortcut-hint"
              ><kbd class="tds-kbd">/</kbd>{{ copy.searchShortcut }}</span
            >
            <!-- 「复制链接」贴着筛选走：要分享的就是「这一组条件」 -->
            <Button
              v-if="props.onShare"
              variant="text"
              size="small"
              :class="{ 'tds-share-done': shareState === 'done' }"
              @click="onShareClick"
              >{{ shareLabel }}</Button
            >
            <Button
              v-if="props.filterResetLabel"
              variant="text"
              size="small"
              @click="emit('filterReset')"
              >{{ props.filterResetLabel }}</Button
            >
          </div>
        </div>
        <div class="tds-panel-body">
          <QueryBar
            :fields="props.query"
            @change="(key, value) => emit('filterChange', key, value)"
            @reset="emit('filterReset')"
          />
        </div>
      </section>

      <!--
        链接带过来的上下文（「只看这一家的工单」）：查询条上没有对应的格子，
        不说一句的话，人只会看到「怎么只剩 3 条」。
      -->
      <div v-if="$slots.scope" class="tds-scope">
        <slot name="scope" />
      </div>

      <!--
        列表上方的一条回执（刚批量改完、可以撤回）：它不是筛选，也不该占工具栏的位置。
      -->
      <div v-if="$slots.notice" class="tds-notice">
        <slot name="notice" />
      </div>

      <!--
        卡片之上的一条独立提示（共享视图撞车）：要人做选择，既不塞进工具栏，
        也不套回执那条灰底 —— 它得自己长成一条能停住眼睛的东西。
      -->
      <div v-if="$slots.above" class="tds-above">
        <slot name="above" />
      </div>

      <section class="tds-panel">
        <div class="tds-panel-head">
          <h2 class="tds-panel-title">{{ props.listTitle }}</h2>
          <div v-if="$slots.toolbar" class="tds-panel-actions">
            <slot name="toolbar" />
          </div>
        </div>
        <div class="tds-panel-body">
          <!--
            首次加载：铺一张表的骨架。行高与真实行同为 54px，
            数据回来时表格原地出现、不上下跳；读屏仍能听到「正在加载数据…」。
          -->
          <div v-if="showLoading" class="tds-skeleton" aria-busy="true" aria-live="polite">
            <span class="tds-skeleton-sr">{{ copy.loading }}</span>
            <div
              v-for="row in skeletonRows"
              :key="row"
              class="tds-skeleton-row"
              :style="skeletonStyle"
            >
              <span v-for="column in visibleColumns" :key="column.key" class="tds-skeleton-bar" />
            </div>
          </div>

          <!-- 失败不清空：错误提示与上次的数据同时存在，重试就地重拉 -->
          <div v-if="props.status === 'error'" class="tds-alert-row">
            <Alert theme="error" :message="props.error || copy.loadFailed" />
            <Button size="small" variant="outline" @click="emit('retry')">{{ copy.retry }}</Button>
          </div>

          <!-- 错误说「还有几条在用」，这里给出是哪几条：点了去对面列表按编号筛 -->
          <div
            v-if="props.status === 'error' && props.errorLinks.length > 0"
            class="tds-alert-links"
          >
            <span class="tds-hint">{{ copy.usedByPrefix }}</span>
            <a
              v-for="link in props.errorLinks"
              :key="link.href"
              class="tds-alert-link"
              :href="link.href"
              @click.prevent="emit('errorLink', link)"
            >
              {{ link.label }}
            </a>
          </div>

          <!-- 选中之后才出现的批量栏；按钮都是声明，点了只回传 key 与选中行 -->
          <div v-if="props.selectable && props.selectedKeys.length > 0" class="tds-batch-bar">
            <span class="tds-hint">{{ selectedText }}</span>
            <template v-for="action in props.batchActions" :key="action.key">
              <Popconfirm
                v-if="action.confirm"
                :content="action.confirm(props.selectedKeys.length)"
                theme="danger"
                @confirm="emit('batchAction', action.key, selectedRows, [...props.selectedKeys])"
              >
                <Button
                  :theme="action.theme ?? 'default'"
                  :variant="action.variant ?? 'outline'"
                  size="small"
                >
                  {{ action.label }}
                </Button>
              </Popconfirm>
              <Button
                v-else
                :theme="action.theme ?? 'default'"
                :variant="action.variant ?? 'outline'"
                size="small"
                @click="emit('batchAction', action.key, selectedRows, [...props.selectedKeys])"
              >
                {{ action.label }}
              </Button>
            </template>
            <Button variant="text" size="small" @click="emitSelection([])">{{
              copy.clearSelection
            }}</Button>
          </div>

          <EmptyState
            v-if="props.rows.length === 0 && props.status === 'ready'"
            :description="props.emptyText"
          />

          <!-- 列设置：原生的 details，不弹层、不进 portal；勾选与调序都只回传意图 -->
          <details v-if="props.columns.length > 1" class="tds-column-settings">
            <summary>{{ columnSettingsText }}</summary>
            <div class="tds-column-menu">
              <div v-for="column in panelColumns" :key="column.key" class="tds-column-row">
                <Checkbox
                  :checked="!props.hiddenColumns.includes(column.key)"
                  :disabled="!canHide(column)"
                  @change="emit('columnToggle', column.key)"
                >
                  {{ column.label }}
                </Checkbox>
                <span class="tds-column-move">
                  <Button
                    variant="text"
                    size="small"
                    :title="copy.moveUp"
                    :disabled="!canMove(column, -1)"
                    @click="emit('columnMove', column.key, -1)"
                  >
                    ↑
                  </Button>
                  <Button
                    variant="text"
                    size="small"
                    :title="copy.moveDown"
                    :disabled="!canMove(column, 1)"
                    @click="emit('columnMove', column.key, 1)"
                  >
                    ↓
                  </Button>
                </span>
              </div>
              <!-- 底部：恢复默认 + 同步状态（页面不传 hint 就只显示按钮） -->
              <div class="tds-column-footer">
                <Button variant="text" size="small" @click="emit('columnReset')">{{
                  copy.columnReset
                }}</Button>
                <span v-if="props.columnHint" class="tds-column-hint">{{ props.columnHint }}</span>
              </div>
            </div>
          </details>

          <div
            v-if="props.rows.length > 0"
            ref="tableWrap"
            class="tds-table-wrap"
            :class="{ 'has-more-right': hasMoreRight, 'has-left-scroll': hasLeftScroll }"
            @scroll.passive="syncTableEdge"
          >
            <table class="tds-table" :style="{ minWidth: `${tableMinWidth}px` }">
              <!-- 列宽走 colgroup：拖动时整列一起变，不会出现表头和单元格不同步 -->
              <colgroup>
                <col v-if="props.selectable" style="width: 48px" />
                <col
                  v-for="column in visibleColumns"
                  :key="column.key"
                  :style="widthOf(column) ? { width: widthOf(column) } : undefined"
                />
                <col v-if="props.actions.length > 0" :style="{ width: `${OPS_COLUMN_WIDTH}px` }" />
              </colgroup>
              <thead>
                <tr>
                  <th v-if="props.selectable" class="tds-table-check tds-table-pin" style="left: 0">
                    <Checkbox
                      :checked="allSelected"
                      :indeterminate="someSelected"
                      @change="togglePage"
                    />
                  </th>
                  <th
                    v-for="(column, index) in visibleColumns"
                    :key="column.key"
                    :style="[
                      widthOf(column) ? { width: widthOf(column) } : null,
                      index === 0 ? { left: pinLeft } : null,
                    ]"
                    :data-align="column.align ?? 'left'"
                    :class="{
                      'is-sorted': sortIndexOf(column.key) >= 0,
                      'tds-table-pin': index === 0,
                    }"
                    :aria-sort="ariaSortOf(column.key)"
                  >
                    <button
                      v-if="column.sortable"
                      type="button"
                      class="tds-sort-head"
                      @click="onSortHeader($event, column.key)"
                    >
                      <span>{{ column.label }}</span>
                      <span v-if="sortIndexOf(column.key) >= 0" class="tds-sort-arrow">
                        {{ sortEntryOf(column.key)?.order === 'asc' ? '▲' : '▼' }}
                      </span>
                      <span v-else class="tds-sort-arrow tds-sort-arrow--idle">↕</span>
                      <span
                        v-if="sortIndexOf(column.key) >= 0 && props.sorts.length > 1"
                        class="tds-sort-index"
                      >
                        {{ sortIndexOf(column.key) + 1 }}
                      </span>
                    </button>
                    <template v-else>{{ column.label }}</template>
                    <span
                      class="tds-col-resizer"
                      :title="copy.columnResize"
                      @pointerdown="(event) => startResize(event, column)"
                    />
                  </th>
                  <th
                    v-if="props.actions.length > 0"
                    class="tds-table-actions-head tds-table-pin-end"
                  >
                    {{ copy.operations }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <template v-for="group in renderGroups" :key="group.key">
                  <tr v-if="group.header" class="tds-group-row">
                    <td :colspan="totalColumns" class="tds-group-cell">
                      <button
                        type="button"
                        class="tds-group-toggle"
                        :aria-expanded="!isCollapsed(group.key)"
                        :title="isCollapsed(group.key) ? copy.groupExpand : copy.groupCollapse"
                        @click="emit('groupToggle', group.key, !isCollapsed(group.key))"
                      >
                        <span
                          class="tds-group-caret"
                          :class="{ 'is-collapsed': isCollapsed(group.key) }"
                          aria-hidden="true"
                        />
                        <span class="tds-group-label">{{ group.label || copy.groupEmpty }}</span>
                        <span class="tds-group-count">
                          {{ interpolate(copy.groupCount, { n: String(group.count) }) }}
                        </span>
                        <span v-if="groupPartial" class="tds-group-partial">
                          {{ copy.groupPartial }}
                        </span>
                      </button>
                    </td>
                  </tr>
                  <tr
                    v-for="row in group.rows"
                    :key="props.rowKey(row)"
                    :class="{
                      'is-clickable': props.rowClickable,
                      'is-conflict': props.conflictKeys.includes(props.rowKey(row)),
                      'is-saving': props.savingKeys.includes(props.rowKey(row)),
                    }"
                    @click="props.rowClickable && emit('rowClick', row)"
                  >
                    <td
                      v-if="props.selectable"
                      class="tds-table-check tds-table-pin"
                      style="left: 0"
                      @click.stop
                    >
                      <Checkbox :checked="isSelected(row)" @change="toggleRow(row)" />
                    </td>
                    <td
                      v-for="(column, index) in visibleColumns"
                      :key="column.key"
                      :data-align="column.align ?? 'left'"
                      :class="{ 'tds-table-pin': index === 0 }"
                      :style="index === 0 ? { left: pinLeft } : undefined"
                    >
                      <!-- 可改的那一格：悬停露出铅笔点，点一下换成控件就地改 -->
                      <template v-if="column.inlineEdit">
                        <div
                          v-if="isCellEditing(row, column.key)"
                          class="tds-cell-editing"
                          :class="{
                            'is-saving': props.cellSaving,
                            'is-error': isCellError(row, column.key),
                          }"
                          :title="
                            isCellError(row, column.key) ? props.cellError?.message : undefined
                          "
                          @click.stop
                        >
                          <select
                            v-if="column.inlineEdit.type === 'select'"
                            :ref="focusCell"
                            class="tds-cell-control"
                            :value="cellDraft"
                            :disabled="props.cellSaving"
                            @change="
                              commitCell(
                                row,
                                column.key,
                                ($event.target as HTMLSelectElement).value,
                              )
                            "
                            @keydown.esc.stop.prevent="cancelCell()"
                          >
                            <option
                              v-for="option in column.inlineEdit.options ?? []"
                              :key="option.value"
                              :value="option.value"
                            >
                              {{ option.label }}
                            </option>
                          </select>
                          <input
                            v-else
                            :ref="focusCell"
                            class="tds-cell-control"
                            type="number"
                            :value="cellDraft"
                            :min="column.inlineEdit.min"
                            :max="column.inlineEdit.max"
                            :step="column.inlineEdit.step"
                            :disabled="props.cellSaving"
                            @input="cellDraft = ($event.target as HTMLInputElement).value"
                            @keydown.enter.stop.prevent="commitCell(row, column.key, cellDraft)"
                            @keydown.esc.stop.prevent="cancelCell()"
                            @blur="blurCell(row, column.key, cellDraft)"
                          />
                          <span v-if="props.cellSaving" class="tds-cell-dot" aria-hidden="true" />
                        </div>
                        <button
                          v-else
                          type="button"
                          class="tds-cell-editable"
                          :title="copy.cellEditHint"
                          @click.stop="emit('cellEdit', row, column.key)"
                        >
                          <Tag
                            v-if="column.tag"
                            :theme="column.tag(row).theme ?? 'default'"
                            :variant="column.tag(row).variant ?? 'light'"
                            class="tds-pill"
                          >
                            {{ column.tag(row).text }}
                          </Tag>
                          <span v-else>{{ cellText(column, row) }}</span>
                          <i class="tds-cell-pen" aria-hidden="true" />
                        </button>
                      </template>
                      <template v-else>
                        <Tag
                          v-if="column.tag"
                          :theme="column.tag(row).theme ?? 'default'"
                          :variant="column.tag(row).variant ?? 'light'"
                          class="tds-pill"
                        >
                          {{ column.tag(row).text }}
                        </Tag>
                        <span v-else>{{ cellText(column, row) }}</span>
                      </template>
                    </td>
                    <td
                      v-if="props.actions.length > 0"
                      class="tds-table-actions tds-table-pin-end"
                      @click.stop
                    >
                      <div class="tds-row-actions">
                        <span
                          v-if="props.savingKeys.includes(props.rowKey(row))"
                          class="tds-row-saving"
                          >{{ copy.saving }}</span
                        >
                        <span
                          v-if="
                            props.conflictKeys.includes(props.rowKey(row)) && !hasCellError(row)
                          "
                          class="tds-row-flag"
                          :title="copy.conflictTitle"
                          >{{ copy.conflict }}</span
                        >
                        <template v-for="action in visibleActions(row)" :key="action.key">
                          <Popconfirm
                            v-if="action.confirm"
                            :content="action.confirm(row)"
                            theme="danger"
                            @confirm="emit('action', action.key, row)"
                          >
                            <Button
                              :theme="action.theme ?? 'default'"
                              :variant="action.variant ?? 'text'"
                              size="small"
                            >
                              {{ action.label }}
                            </Button>
                          </Popconfirm>
                          <Button
                            v-else
                            :theme="action.theme ?? 'default'"
                            :variant="action.variant ?? 'text'"
                            size="small"
                            @click="emit('action', action.key, row)"
                          >
                            {{ action.label }}
                          </Button>
                        </template>
                      </div>
                    </td>
                  </tr>
                </template>
              </tbody>
              <!-- 合计行：跟着筛选走的全部命中行，不是当前页（文案由页面在 hint 里写清） -->
              <tfoot v-if="props.summaryRow">
                <tr class="tds-table-total" :title="props.summaryRow.hint ?? undefined">
                  <td
                    v-if="props.selectable"
                    class="tds-table-check tds-table-pin"
                    style="left: 0"
                  />
                  <td
                    v-for="(column, index) in visibleColumns"
                    :key="column.key"
                    :data-align="column.align ?? 'left'"
                    :class="{ 'tds-table-pin': index === 0, 'tds-table-total-label': index === 0 }"
                    :style="index === 0 ? { left: pinLeft } : undefined"
                  >
                    <template v-if="index === 0">{{ props.summaryRow.label }}</template>
                    <template v-else>{{ props.summaryRow.cells[column.key] ?? '' }}</template>
                  </td>
                  <td v-if="props.actions.length > 0" class="tds-table-pin-end" />
                </tr>
              </tfoot>
            </table>
          </div>

          <div v-if="showPager" class="tds-list-pager">
            <span class="tds-hint">
              {{ pagerText }}
            </span>
            <Pagination
              :current="props.page"
              :total="props.total"
              :page-size="props.pageSize"
              :page-size-options="props.pageSizeOptions"
              :total-content="false"
              @current-change="(next) => emit('pageChange', next)"
              @page-size-change="(size) => emit('pageSizeChange', size)"
            />
          </div>

          <div v-if="props.note" class="tds-note">
            <span>{{ props.note }}</span>
            <Button v-if="props.noteAction" variant="text" size="small" @click="emit('noteAction')">
              {{ props.noteAction }}
            </Button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
