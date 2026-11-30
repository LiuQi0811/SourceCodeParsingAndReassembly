<script setup lang="ts">
import { AppShell } from '@tdesignui/ui-kit/vue';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
</script>

<template>
  <AppShell :product="APP_SPEC.product" stack-label="Vue 版">
    <template #nav>
      <router-link
        v-for="route in ROUTES"
        :key="route.key"
        :to="route.path"
        class="tds-link"
        active-class="tds-link--active"
      >
        {{ route.navLabel }}
      </router-link>
    </template>

    <router-view />
  </AppShell>
</template>
