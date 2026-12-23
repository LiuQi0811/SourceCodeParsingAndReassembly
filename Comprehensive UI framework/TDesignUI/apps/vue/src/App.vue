<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ConfigProvider } from 'tdesign-vue-next';
import enUS from 'tdesign-vue-next/es/locale/en_US';
import zhCN from 'tdesign-vue-next/es/locale/zh_CN';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';
import {
  refreshSession,
  attachLocaleAccount,
  attachLocaleBroadcast,
  signOut,
  themeStore,
} from '@tdesignui/shared';
import { AppShell } from '@tdesignui/ui-kit/vue';
import { authStore } from './api';
import { useI18n } from './i18n';
import { useAuth } from './useAuth';

// 壳（导航、主题开关、语言开关、页脚、错误边界）由 ui-kit 提供；
// 这里只说「品牌叫什么、链接指哪、页面是什么」，以及这些字用哪种语言写
const route = useRoute();
const router = useRouter();
const snapshot = useAuth();
const { t, locale, localeName, toggleLocale } = useI18n();

// TDesign 自己的文案（分页「共 N 条」、日期面板的星期与月份、Popconfirm 的按钮、空状态）
// 不在我们的字典里，由 ConfigProvider 一并换掉 —— 语言只有一个来源，别两套状态各走各的。
// 它收的是「扁平」的全局配置（classPrefix、pagination、datePicker…都在顶层）：语言包整个传进来。
// 写成 { locale: 语言包 } 不会报错，但会被静默忽略，分页照旧中文 —— 这个坑值得记一笔。
const tdsConfig = computed(() => (locale.value === 'en-US' ? enUS : zhCN));

// 语言跟账号走：登录后读一次 /me/preferences/tds-locale，切换时写回（失败静默，本机存储兜底）
const stopLocaleAccount = attachLocaleAccount(authStore);
onUnmounted(stopLocaleAccount);

// 同一个浏览器的其它标签页切了语言，这一页跟着切（storage 事件；不用刷新）
const stopLocaleBroadcast = attachLocaleBroadcast();
onUnmounted(stopLocaleBroadcast);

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
  <ConfigProvider :global-config="tdsConfig">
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
          {{ t(`nav.${item.key}`) }}
        </router-link>
      </template>

      <router-view />
    </AppShell>
  </ConfigProvider>
</template>
