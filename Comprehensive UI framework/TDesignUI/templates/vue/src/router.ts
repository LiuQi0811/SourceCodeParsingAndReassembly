import { createRouter, createWebHistory } from 'vue-router';
import HomePage from './pages/HomePage.vue';

// 路由表属于本应用，别放在共享包里：每个应用的页面结构不同
export const ROUTES = [{ key: 'home', path: '/', title: '首页', navLabel: '首页' }] as const;

const components: Record<string, unknown> = {
  home: HomePage,
};

export const router = createRouter({
  history: createWebHistory(),
  routes: ROUTES.map((route) => ({
    path: route.path,
    name: route.key,
    component: components[route.key] as never,
    meta: { title: route.title },
  })),
});
