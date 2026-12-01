<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { Button, Switch } from 'tdesign-vue-next';
import { applyTheme, themeLabel, themeStore } from '@tdesignui/shared';
import type { AppShellProps } from '../contract';
import ErrorBoundary from './ErrorBoundary.vue';

const props = withDefaults(defineProps<AppShellProps>(), {
  stackLabel: '',
  hint: '',
  user: '',
  logoutLabel: '退出登录',
});

const emit = defineEmits<{ logout: [] }>();

// 主题状态来自 shared 的共享单例，壳里订阅一次，导航、页脚、组件库同时变
const theme = ref(themeStore.get());
const isDark = computed(() => theme.value === 'dark');
const stop = themeStore.subscribe((next) => {
  theme.value = next;
  applyTheme(next);
});
onUnmounted(stop);

function toggleTheme(dark: boolean) {
  themeStore.set(dark ? 'dark' : 'light');
}
</script>

<template>
  <div class="tds-shell">
    <header class="tds-nav">
      <div class="tds-brand">{{ props.product }}</div>
      <nav class="tds-links">
        <!-- 导航由调用方给：壳不知道路由库是 vue-router 还是 react-router -->
        <slot name="nav" />
      </nav>
      <span class="tds-theme-label">{{ themeLabel(theme) }}</span>
      <Switch :value="isDark" @change="toggleTheme" />
      <span v-if="props.stackLabel" class="tds-badge">{{ props.stackLabel }}</span>
      <template v-if="props.user">
        <span class="tds-user">{{ props.user }}</span>
        <Button theme="default" variant="text" size="small" @click="emit('logout')">
          {{ props.logoutLabel }}
        </Button>
      </template>
    </header>

    <main class="tds-main">
      <!-- 页面抛错不会白屏：边界换成 ErrorState，重试重新挂载当前页 -->
      <ErrorBoundary>
        <slot />
      </ErrorBoundary>
    </main>

    <footer v-if="props.hint" class="tds-footer">
      <span class="tds-hint">当前主题：{{ themeLabel(theme) }} · {{ props.hint }}</span>
    </footer>
  </div>
</template>
