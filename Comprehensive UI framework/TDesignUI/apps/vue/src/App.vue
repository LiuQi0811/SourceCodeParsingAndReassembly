<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';
import { refreshSession, signOut } from '@tdesignui/shared';
import { AppShell } from '@tdesignui/ui-kit/vue';
import { authStore } from './api';
import { useAuth } from './useAuth';

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
const route = useRoute();
const router = useRouter();
const snapshot = useAuth();

// 登录页自己不套壳：没登录时壳里的导航点了也只会被守卫弹回来
const bare = computed(() => route.path === '/login');
const userName = computed(() => snapshot.value.user?.name ?? '');

async function logout() {
  await signOut(authStore);
  await router.replace('/login');
}

// 刷新权限：token 不变，重新问一次 `/auth/me`；页面的列、只读态跟着 authStore 的订阅一起重算
const refreshing = ref(false);
const refreshNote = ref('');

async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  refreshNote.value = '';
  try {
    const user = await refreshSession(authStore);
    refreshNote.value = `权限已更新 · ${user.permissions.length} 项`;
  } catch (cause) {
    refreshNote.value = cause instanceof Error ? cause.message : '刷新权限失败';
  } finally {
    refreshing.value = false;
  }
}
</script>

<template>
  <div v-if="bare">
    <router-view />
  </div>
  <AppShell
    v-else
    :product="APP_SPEC.product"
    stack-label="Vue 版"
    :user="userName"
    :refreshing="refreshing"
    :refresh-note="refreshNote"
    @refresh="refresh"
    @logout="logout"
  >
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
