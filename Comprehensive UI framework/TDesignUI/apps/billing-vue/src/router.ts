import { createRouter, createWebHistory } from 'vue-router';
import HomePage from './pages/HomePage.vue';
import BillsPage from './pages/BillsPage.vue';
import NotFoundPage from './pages/NotFoundPage.vue';

// 路由表属于本应用，别放在共享包里：每个应用的页面结构不同
export const ROUTES = [
  { key: 'home', path: '/', title: '首页', navLabel: '首页' },
  { key: 'bills', path: '/bills', title: '账单', navLabel: '账单' },
] as const;

const components: Record<string, unknown> = {
  home: HomePage,
  bills: BillsPage,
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
    // 兜底路由必须放最后：先匹配具体路径，剩下的才落到 404 页
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundPage },
  ],
});
