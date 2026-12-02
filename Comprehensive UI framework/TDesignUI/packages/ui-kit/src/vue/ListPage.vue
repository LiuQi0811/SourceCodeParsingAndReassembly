<script setup lang="ts" generic="T">
import { computed } from 'vue';
import { Alert, Button, Card, Pagination, Popconfirm, Tag } from 'tdesign-vue-next';
import type { ListColumn, ListPageProps } from '../contract';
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
  total: 0,
  status: 'ready',
  error: '',
  emptyText: '暂无数据',
  note: '',
  noteAction: '',
  rowClickable: false,
});

const emit = defineEmits<{
  filterChange: [key: string, value: string];
  filterReset: [];
  pageChange: [page: number];
  retry: [];
  action: [key: string, row: T];
  noteAction: [];
  rowClick: [row: T];
}>();

const totalPages = computed(() =>
  props.pageSize > 0 ? Math.max(1, Math.ceil(props.total / props.pageSize)) : 1,
);
const showPager = computed(() => props.total > props.pageSize && props.pageSize > 0);
const showLoading = computed(() => props.status === 'loading' && props.rows.length === 0);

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
  <div class="tds-page">
    <PageHero :title="props.title" :subtitle="props.subtitle" />

    <div class="tds-stack tds-stack--wide">
      <Card v-if="props.stats.length > 0" :bordered="true" :title="props.statsTitle">
        <StatBar :items="props.stats" />
      </Card>

      <Card v-if="props.query.length > 0" :bordered="true" :title="props.queryTitle">
        <QueryBar
          :fields="props.query"
          :reset-label="props.filterResetLabel"
          @change="(key, value) => emit('filterChange', key, value)"
          @reset="emit('filterReset')"
        />
      </Card>

      <Card :bordered="true" :title="props.listTitle">
        <template v-if="$slots.toolbar" #actions>
          <slot name="toolbar" />
        </template>
        <Alert v-if="showLoading" theme="info" message="正在加载数据…" />

        <!-- 失败不清空：错误提示与上次的数据同时存在，重试就地重拉 -->
        <div v-if="props.status === 'error'" class="tds-alert-row">
          <Alert theme="error" :message="props.error || '数据加载失败'" />
          <Button size="small" variant="outline" @click="emit('retry')">重试</Button>
        </div>

        <EmptyState
          v-if="props.rows.length === 0 && props.status === 'ready'"
          :description="props.emptyText"
        />

        <div v-if="props.rows.length > 0" class="tds-table-wrap">
          <table class="tds-table">
            <thead>
              <tr>
                <th
                  v-for="column in props.columns"
                  :key="column.key"
                  :style="column.width ? { width: column.width } : undefined"
                  :data-align="column.align ?? 'left'"
                >
                  {{ column.label }}
                </th>
                <th v-if="props.actions.length > 0" class="tds-table-actions-head">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in props.rows"
                :key="props.rowKey(row)"
                :class="{ 'is-clickable': props.rowClickable }"
                @click="props.rowClickable && emit('rowClick', row)"
              >
                <td
                  v-for="column in props.columns"
                  :key="column.key"
                  :data-align="column.align ?? 'left'"
                >
                  <Tag
                    v-if="column.tag"
                    :theme="column.tag(row).theme ?? 'default'"
                    :variant="column.tag(row).variant ?? 'light'"
                  >
                    {{ column.tag(row).text }}
                  </Tag>
                  <span v-else>{{ cellText(column, row) }}</span>
                </td>
                <td v-if="props.actions.length > 0" class="tds-table-actions" @click.stop>
                  <div class="tds-row-actions">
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
            </tbody>
          </table>
        </div>

        <div v-if="showPager" class="tds-list-pager">
          <span class="tds-hint">
            第 {{ props.page }} / {{ totalPages }} 页，共 {{ props.total }} 条
          </span>
          <Pagination
            :current="props.page"
            :total="props.total"
            :page-size="props.pageSize"
            @current-change="(next) => emit('pageChange', next)"
          />
        </div>

        <div v-if="props.note" class="tds-note">
          <span>{{ props.note }}</span>
          <Button v-if="props.noteAction" variant="text" size="small" @click="emit('noteAction')">
            {{ props.noteAction }}
          </Button>
        </div>
      </Card>
    </div>
  </div>
</template>
