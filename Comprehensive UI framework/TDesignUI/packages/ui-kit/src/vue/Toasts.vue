<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { dismissToast, subscribeToasts, type ToastItem } from '../toast';

// 页面根节点挂一次就够：队列在模块里，换页也不丢正在显示的那条
const items = ref<ToastItem[]>([]);
let unsubscribe: (() => void) | undefined;

onMounted(() => {
  unsubscribe = subscribeToasts((next) => {
    items.value = next;
  });
});

onBeforeUnmount(() => unsubscribe?.());
</script>

<template>
  <Teleport to="body">
    <div class="tds-toasts" role="status" aria-live="polite">
      <TransitionGroup name="tds-toast">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="tds-toast"
          :class="`tds-toast--${item.tone}`"
          @click="dismissToast(item.id)"
        >
          <span class="tds-toast__dot" aria-hidden="true"></span>
          <span class="tds-toast__text">{{ item.text }}</span>
        </button>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
