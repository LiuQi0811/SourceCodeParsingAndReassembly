<script setup lang="ts">
import { applyTheme, themeLabel, themeStore } from '@tdesignui/shared';
import { ErrorBoundary } from '@tdesignui/ui-kit/vue';
import { ROUTES } from './router';

// 主题状态来自 shared 的共享单例，切一次全站生效（含 TDesign 组件）
const theme = ref(themeStore.get());
const isDark = computed(() => theme.value === 'dark');

const stopTheme = themeStore.subscribe((next) => {
  theme.value = next;
  applyTheme(next);
});
onUnmounted(stopTheme);

// 模板表达式里不写内联类型标注，否则 Vue 编译器不认
function onThemeChange(value: boolean) {
  themeStore.set(value ? 'dark' : 'light');
}
</script>

<template>
  <div class="tds-shell">
    <header class="tds-nav">
      <span class="tds-brand">__APP_TITLE__</span>
      <nav class="tds-nav-links">
        <router-link v-for="item in ROUTES" :key="item.key" :to="item.path">
          {{ item.navLabel }}
        </router-link>
      </nav>
      <t-switch :value="isDark" :label="['浅色', '深色']" @change="onThemeChange" />
    </header>

    <main class="tds-main">
      <!-- 页面抛错不会白屏：边界换成 ErrorState；未匹配的路径由 router 的兜底路由接管 -->
      <ErrorBoundary>
        <router-view />
      </ErrorBoundary>
    </main>

    <footer class="tds-footer">
      <span class="tds-hint">当前主题：{{ themeLabel(theme) }} · 骨架由 gen:app 生成</span>
    </footer>
  </div>
</template>
