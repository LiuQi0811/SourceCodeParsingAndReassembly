<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';
import { refreshSession, signOut, themeStore } from '@tdesignui/shared';
import { AppShell } from '@tdesignui/ui-kit/vue';
import { authStore } from './api';
import { useI18n } from './i18n';
import { useAuth } from './useAuth';

// 壳（导航、主题开关、语言开关、页脚、错误边界）由 ui-kit 提供；
// 这里只说「品牌叫什么、链接指哪、页面是什么」，以及这些字用哪种语言写
const route = useRoute();
const router = useRouter();
const snapshot = useAuth();
const { t, localeName, toggleLocale } = useI18n();

// 登录页自己不套壳：没登录时壳里的导航点了也只会被守卫弹回来
const bare = computed(() => route.path === '/login');
const userName = computed(() => snapshot.value.user?.name ?? '');

// 壳顶部那句主题名也得跟着语言走：壳自己不认字典，由这里算好传下去
const theme = ref(themeStore.get());
const stopTheme = themeStore.subscribe((next) => {
  theme.value = next;
});
onUnmounted(stopTheme);
const themeName = computed(() =>
  t(theme.value === 'dark' ? 'shell.theme.dark' : 'shell.theme.light'),
);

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
    refreshNote.value = t('shell.refreshDone', { count: user.permissions.length });
  } catch {
    refreshNote.value = t('shell.refreshFailed');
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
    :stack-label="t('shell.stackLabel', { stack: 'Vue' })"
    :user="userName"
    :logout-label="t('shell.logout')"
    :refresh-label="t('shell.refresh')"
    :refreshing-label="t('shell.refreshing')"
    :refreshing="refreshing"
    :refresh-note="refreshNote"
    :locale-label="localeName"
    :theme-label="themeName"
    @refresh="refresh"
    @logout="logout"
    @toggle-locale="toggleLocale"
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
