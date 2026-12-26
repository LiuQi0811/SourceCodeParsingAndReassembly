<script setup lang="ts">
import type { ConflictNoticeProps } from '../contract';

/*
 * 共享视图撞车时的那一条：谁说、哪一条、接下来怎么办。
 * 只负责画：冲突本身由页面拿 409 回包填进来，「覆盖」与「放弃」都只是把动作交回页面。
 * 不做成 toast：这需要人做选择，一闪而过的提示条扛不住。
 */
const props = withDefaults(defineProps<ConflictNoticeProps>(), {
  busy: false,
});

const emit = defineEmits<{ keepMine: []; discard: [] }>();
</script>

<template>
  <div v-if="props.conflict" class="tds-conflict" role="status" aria-live="polite">
    <div class="tds-conflict-main">
      <p class="tds-conflict-title">
        {{ props.texts.title }}
        <span v-if="props.conflict.label" class="tds-conflict-label">
          {{ props.conflict.label }}
        </span>
      </p>
      <p class="tds-conflict-hint">{{ props.texts.hint }}</p>
      <p v-if="props.conflict.meta" class="tds-conflict-meta">{{ props.conflict.meta }}</p>
    </div>
    <div class="tds-conflict-actions">
      <button
        type="button"
        class="tds-conflict-btn is-primary"
        :disabled="props.busy"
        @click="emit('keepMine')"
      >
        {{ props.busy ? props.texts.keeping : props.texts.keepMine }}
      </button>
      <button
        type="button"
        class="tds-conflict-btn"
        :disabled="props.busy"
        @click="emit('discard')"
      >
        {{ props.texts.discard }}
      </button>
    </div>
  </div>
</template>
