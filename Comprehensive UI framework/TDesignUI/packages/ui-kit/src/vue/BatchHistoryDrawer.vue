<script setup lang="ts">
import { Loading, Tag } from 'tdesign-vue-next';
import { onBeforeUnmount, watch } from 'vue';
import type { BatchHistoryProps } from '../contract';

/*
 * 操作单历史：右侧滑出一列「我刚改过什么」。
 * 只负责画：给几行画几行，撤不撤由页面接 undo 决定 —— 组件不认识 store，也不认识 router。
 * 一屏放不下的用滚动，不折叠：「我到底改过哪几条」这件事不该再点三层才看全。
 */
const props = withDefaults(defineProps<BatchHistoryProps>(), {
  loading: false,
  undoingId: '',
});

const emit = defineEmits<{ close: []; undo: [id: string] }>();

/** 「{count} 条」里的占位替换：文案整句从字典来，这里只换数字 */
function countText(count: number): string {
  return props.texts.count.replace('{count}', String(count));
}

/** Esc 关掉：抽屉盖住半屏，键盘用户的第一反应是 Esc */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close');
}

watch(
  () => props.open,
  (open) => {
    if (typeof window === 'undefined') return;
    if (open) window.addEventListener('keydown', onKeydown);
    else window.removeEventListener('keydown', onKeydown);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="props.open" class="tds-batch-drawer">
      <!-- 遮罩点一下就关：跟弹层一个习惯，不用去找那个 × -->
      <div class="tds-batch-drawer-mask" @click="emit('close')" />
      <aside
        class="tds-batch-drawer-panel"
        role="dialog"
        aria-modal="true"
        :aria-label="props.texts.title"
      >
        <header class="tds-batch-drawer-head">
          <div>
            <h2 class="tds-batch-drawer-title">{{ props.texts.title }}</h2>
            <p class="tds-batch-drawer-hint">{{ props.texts.hint }}</p>
          </div>
          <button type="button" class="tds-batch-drawer-close" @click="emit('close')">
            {{ props.texts.close }}
          </button>
        </header>

        <p v-if="props.loading && props.rows.length === 0" class="tds-batch-drawer-note">
          <Loading size="14px" />
        </p>
        <p v-else-if="props.rows.length === 0" class="tds-batch-drawer-note">
          {{ props.texts.empty }}
        </p>

        <ul v-else class="tds-batch-list">
          <li
            v-for="entry in props.rows"
            :key="entry.id"
            class="tds-batch-item"
            :class="{ 'is-reverted': entry.reverted, 'is-expired': entry.expired }"
          >
            <div class="tds-batch-item-head">
              <span class="tds-batch-item-time">{{ entry.createdAt }}</span>
              <span class="tds-batch-item-count">{{ countText(entry.count) }}</span>
              <Tag v-if="entry.reverted" theme="default" variant="light" class="tds-pill">
                {{ props.texts.reverted }}
              </Tag>
              <Tag v-else-if="entry.expired" theme="warning" variant="light" class="tds-pill">
                {{ props.texts.expired }}
              </Tag>
            </div>
            <!-- 改了什么：一列一句「状态 处理中」，几列就几颗 -->
            <div class="tds-batch-item-changes">
              <span
                v-for="change in entry.changes"
                :key="change.label"
                class="tds-batch-item-change"
              >
                <span class="tds-batch-item-field">{{ change.label }}</span>
                <span class="tds-batch-item-value">{{ change.value }}</span>
              </span>
            </div>
            <div class="tds-batch-item-foot">
              <span class="tds-batch-item-ids">{{ entry.rowIds.join('、') }}</span>
              <button
                v-if="!entry.reverted && !entry.expired"
                type="button"
                class="tds-batch-item-undo"
                :disabled="Boolean(props.undoingId)"
                @click="emit('undo', entry.id)"
              >
                {{ props.undoingId === entry.id ? props.texts.undoing : props.texts.undo }}
              </button>
            </div>
          </li>
        </ul>
      </aside>
    </div>
  </Teleport>
</template>
