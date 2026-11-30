<script lang="ts" setup>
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
} from '@tdesignui/demo-domain';
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/vue';
import type { StatItem } from '@tdesignui/ui-kit/contract';

// 列表状态机来自 demo-domain 的共享单例：新建页写入后，这里订阅会立刻收到新快照
const store = appListStore;
const snapshot = ref(store.get());
const stop = store.subscribe((next) => {
  snapshot.value = next;
});
onUnmounted(stop);
// 数据来自远端：挂载后拉一次，失败可点重试
onMounted(() => {
  void store.refresh();
});

const categoryText = (value: string) => (value === ALL ? '全部分类' : value);
const statusText = (value: string) =>
  value === ALL ? '全部状态' : statusLabel(value as AppStatus);

// 概览条交给 ui-kit 渲染，这里只负责把快照算成格子
const statItems = computed<StatItem[]>(() => [
  { key: 'total', label: '共', value: `${snapshot.value.totalItems} 个应用`, theme: 'primary' },
  { key: 'online', label: '已上线', value: snapshot.value.summary.online, theme: 'success' },
  { key: 'building', label: '构建中', value: snapshot.value.summary.building, theme: 'warning' },
  { key: 'offline', label: '已下线', value: snapshot.value.summary.offline, theme: 'default' },
  { key: 'matched', label: '匹配结果', value: snapshot.value.result.total, variant: 'outline' },
]);

const pickCategory = (value: string) => store.setCategory(value as AppCategory | typeof ALL);
const pickStatus = (value: string) => store.setStatus(value as AppStatus | typeof ALL);

function handleCurrentChange(current: number) {
  store.setPage(current);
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

function onEditChanged() {
  if (editAttempted.value) revalidateEdit();
}

function pickEditCategory(value: AppCategory) {
  editDraft.value = { ...editDraft.value, category: value };
  onEditChanged();
}

function pickEditStatus(value: AppStatus) {
  editDraft.value = { ...editDraft.value, status: value };
  onEditChanged();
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
  <div class="tds-page">
    <PageHero
      title="应用列表"
      subtitle="数据、筛选、分页、状态文案全部来自 @tdesignui/demo-domain，Vue 只负责渲染"
    />

    <div class="tds-stack--wide">
      <t-card :bordered="true" title="概览">
        <StatBar :items="statItems" />
      </t-card>

      <t-card :bordered="true" title="筛选">
        <t-space direction="vertical" size="16px" style="width: 100%">
          <t-input
            :value="snapshot.filter.keyword"
            placeholder="搜索应用名 / 编号 / 负责人"
            clearable
            @change="store.setKeyword"
          />

          <TagPicker
            label="分类"
            inline
            label-class="tds-filter-label"
            :options="CATEGORY_OPTIONS"
            :selected="snapshot.filter.category"
            :text="categoryText"
            @pick="pickCategory"
          />

          <TagPicker
            label="状态"
            inline
            label-class="tds-filter-label"
            :options="STATUS_OPTIONS"
            :selected="snapshot.filter.status"
            :text="statusText"
            @pick="pickStatus"
          />

          <t-space align="center">
            <t-button theme="default" variant="outline" @click="store.reset()">重置条件</t-button>
            <span class="tds-hint">
              当前：{{ snapshot.filter.keyword || '不限关键词' }} ·
              {{ categoryText(snapshot.filter.category) }} ·
              {{ statusText(snapshot.filter.status) }}
            </span>
          </t-space>
        </t-space>
      </t-card>

      <t-card :bordered="true" title="列表">
        <t-alert
          v-if="snapshot.status === 'loading' && snapshot.totalItems === 0"
          theme="info"
          message="正在加载应用数据…"
        />

        <t-space v-else-if="snapshot.status === 'error'" align="center" style="width: 100%">
          <t-alert theme="error" :message="snapshot.error" />
          <t-button size="small" variant="outline" @click="store.refresh()">重试</t-button>
        </t-space>

        <EmptyState
          v-if="snapshot.result.total === 0"
          :description="
            snapshot.status === 'error'
              ? '数据没加载出来，点上面的重试'
              : '没有匹配的应用，试试放宽筛选条件'
          "
        />

        <div v-else class="tds-grid">
          <div v-for="row in snapshot.result.rows" :key="row.id" class="tds-item">
            <div class="tds-item-head">
              <span class="tds-item-name">{{ row.name }}</span>
              <div class="tds-item-actions">
                <t-tag :theme="statusTheme(row.status)" variant="light">
                  {{ statusLabel(row.status) }}
                </t-tag>
                <t-button theme="primary" variant="text" size="small" @click="openEdit(row)">
                  修改
                </t-button>
                <t-popconfirm
                  theme="danger"
                  :content="`删除后不可恢复，确定删除「${row.name}」？`"
                  @confirm="store.removeApp(row.id)"
                >
                  <t-button theme="danger" variant="text" size="small">删除</t-button>
                </t-popconfirm>
              </div>
            </div>
            <div class="tds-item-meta">
              <span>{{ row.id }}</span>
              <span>{{ row.category }}</span>
              <span>负责人 {{ row.owner }}</span>
              <span>更新 {{ row.updatedAt }}</span>
            </div>
          </div>
        </div>

        <t-divider />
        <div class="tds-footer">
          <span class="tds-hint">
            第 {{ snapshot.page }} / {{ snapshot.result.totalPages }} 页，每页
            {{ snapshot.pageSize }} 条
          </span>
          <t-pagination
            :current="snapshot.page"
            :total="snapshot.result.total"
            :page-size="snapshot.pageSize"
            @current-change="handleCurrentChange"
          />
        </div>
      </t-card>
    </div>

    <t-dialog
      v-if="editVisible"
      visible
      :header="`编辑应用 · ${editingId}`"
      :footer="false"
      width="520px"
      @close="closeEdit"
    >
      <t-space direction="vertical" size="16px" style="width: 100%">
        <t-input
          v-model="editDraft.name"
          label="应用名"
          placeholder="2-20 个字，不能与已有应用重名"
          clearable
          :status="editShown.name ? 'error' : 'default'"
          :tips="editShown.name || '应用名必填，2-20 个字'"
          @change="onEditChanged"
        />

        <t-input
          v-model="editDraft.owner"
          label="负责人"
          placeholder="最多 10 个字"
          clearable
          :status="editShown.owner ? 'error' : 'default'"
          :tips="editShown.owner || '填写实际负责人，列表页会展示'"
          @change="onEditChanged"
        />

        <TagPicker
          label="分类"
          :options="APP_CATEGORIES"
          :selected="editDraft.category"
          :error="editShown.category"
          @pick="pickEditCategory"
        />

        <TagPicker
          label="状态"
          :options="APP_STATUSES"
          :selected="editDraft.status"
          :text="statusLabel"
          :error="editShown.status"
          @pick="pickEditStatus"
        />

        <t-space align="center">
          <t-button theme="primary" @click="saveEdit">保存</t-button>
          <t-button theme="default" variant="outline" @click="closeEdit">取消</t-button>
          <span class="tds-hint">编号与列表顺序不变，更新日期刷新为今天</span>
        </t-space>
      </t-space>
    </t-dialog>
  </div>
</template>
