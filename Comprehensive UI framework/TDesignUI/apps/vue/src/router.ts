import { createRouter, createWebHistory } from 'vue-router';
import { ROUTES } from '@tdesignui/demo-domain';
import HomePage from './pages/HomePage.vue';
import AppsPage from './pages/AppsPage.vue';
import CreatePage from './pages/CreatePage.vue';
import NotFoundPage from './pages/NotFoundPage.vue';

// 路径来自 demo-domain 的路由表，组件在这里映射 —— 两端共享路径，各自选择实现
const components: Record<string, unknown> = {
  home: HomePage,
  apps: AppsPage,
  create: CreatePage,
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
