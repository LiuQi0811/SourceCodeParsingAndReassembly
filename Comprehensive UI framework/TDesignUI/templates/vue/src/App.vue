<script setup lang="ts">
import { AppShell } from '@tdesignui/ui-kit/vue';
import { ROUTES } from './router';

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
</script>

<template>
  <AppShell product="__APP_TITLE__" stack-label="Vue 版" hint="骨架由 gen:app 生成">
    <template #nav>
      <router-link
        v-for="item in ROUTES"
        :key="item.key"
        :to="item.path"
        class="tds-link"
        active-class="tds-link--active"
      >
        {{ item.navLabel }}
      </router-link>
    </template>

    <router-view />
  </AppShell>
</template>
