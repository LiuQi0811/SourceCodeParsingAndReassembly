import { createRouter, createWebHistory } from 'vue-router';
import { hasApiBackend } from '@tdesignui/shared';
import { authStore } from './api';
import HomePage from './pages/HomePage.vue';
import LoginPage from './pages/LoginPage.vue';
import NotFoundPage from './pages/NotFoundPage.vue';
import { ROUTES } from './routes';

// 路由表在 ./routes，组件在这里映射：路径与页面实现分开，方便以后换成共享领域包
export { ROUTES };

const components: Record<string, unknown> = {
  home: HomePage,
};

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    ...ROUTES.map((route) => ({
      path: route.path,
      name: route.key,
      component: components[route.key] as never,
      meta: { title: route.title },
    })),
    // 登录页不进业务路由表：它属于应用骨架，不属于导航
    { path: '/login', name: 'login', component: LoginPage, meta: { title: '登录' } },
    // 兜底路由必须放最后：先匹配具体路径，剩下的才落到 404 页
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundPage },
  ],
});

/*
 * 登录守卫：只在「配了后端」时生效 —— 没配 VITE_API_BASE 是纯前端演示，
 * 强制登录只会让第一次跑的人卡住。
 */
router.beforeEach((to) => {
  if (!hasApiBackend()) return true;

  const authed = authStore.get().status === 'authenticated';
  if (to.path === '/login') {
    return authed ? '/' : true;
  }
  if (!authed) {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
  return true;
});
