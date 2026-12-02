import { createRouter, createWebHistory } from 'vue-router';
import { hasApiBackend } from '@tdesignui/shared';
import { ROUTES } from '@tdesignui/demo-domain';
import { authStore } from './api';
import HomePage from './pages/HomePage.vue';
import AppsPage from './pages/AppsPage.vue';
import CreatePage from './pages/CreatePage.vue';
import LoginPage from './pages/LoginPage.vue';
import NotFoundPage from './pages/NotFoundPage.vue';
// gen:feature imports —— 生成页面的 import 会插在这行下面
import CustomersPage from './pages/CustomersPage.vue';
import TicketsPage from './pages/TicketsPage.vue';
// gen:feature detail imports —— 详情页的 import 会插在这行下面
import CustomerDetailPage from './pages/CustomerDetailPage.vue';
import TicketDetailPage from './pages/TicketDetailPage.vue';

// 路径来自 demo-domain 的路由表，组件在这里映射 —— 两端共享路径，各自选择实现
const components: Record<string, unknown> = {
  home: HomePage,
  apps: AppsPage,
  create: CreatePage,
  // gen:feature pages —— 生成的页面映射会插在这行下面
  customers: CustomersPage,
  tickets: TicketsPage,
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
    // gen:feature detail routes —— 详情页路由会插在这行下面
    {
      path: '/customers/:id',
      name: 'customers-detail',
      component: CustomerDetailPage,
      meta: { title: '客户详情' },
    },
    {
      path: '/tickets/:id',
      name: 'tickets-detail',
      component: TicketDetailPage,
      meta: { title: '工单详情' },
    },
    {
      path: '/customers/:id',
      name: 'customers-detail',
      component: CustomerDetailPage,
      meta: { title: '客户详情' },
    },
    {
      path: '/tickets/:id',
      name: 'tickets-detail',
      component: TicketDetailPage,
      meta: { title: '工单详情' },
    },
    {
      path: '/customers/:id',
      name: 'customers-detail',
      component: CustomerDetailPage,
      meta: { title: '客户详情' },
    },
    {
      path: '/tickets/:id',
      name: 'tickets-detail',
      component: TicketDetailPage,
      meta: { title: '工单详情' },
    },
    {
      path: '/customers/:id',
      name: 'customers-detail',
      component: CustomerDetailPage,
      meta: { title: '客户详情' },
    },
    {
      path: '/tickets/:id',
      name: 'tickets-detail',
      component: TicketDetailPage,
      meta: { title: '工单详情' },
    },
    {
      path: '/customers/:id',
      name: 'customers-detail',
      component: CustomerDetailPage,
      meta: { title: '客户详情' },
    },
    {
      path: '/tickets/:id',
      name: 'tickets-detail',
      component: TicketDetailPage,
      meta: { title: '工单详情' },
    },
    {
      path: '/customers/:id',
      name: 'customers-detail',
      component: CustomerDetailPage,
      meta: { title: '客户详情' },
    },
    {
      path: '/tickets/:id',
      name: 'tickets-detail',
      component: TicketDetailPage,
      meta: { title: '工单详情' },
    },
    // 登录页不进领域路由表：它属于应用骨架，不属于业务导航
    { path: '/login', name: 'login', component: LoginPage, meta: { title: '登录' } },
    // 兜底路由必须放最后：先匹配具体路径，剩下的才落到 404 页
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundPage },
  ],
});

/*
 * 登录守卫：只在「配了后端」时生效 —— 没配 VITE_API_BASE 是纯前端演示，
 * 强制登录只会让第一次跑的人卡住。真实项目里这就是标准的未登录重定向。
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
