export interface RouteMeta {
  key: string;
  path: string;
  title: string;
  /** 导航栏上显示的名字 */
  navLabel: string;
}

export const ROUTES: readonly RouteMeta[] = [
  { key: 'home', path: '/', title: '首页', navLabel: '首页' },
  { key: 'apps', path: '/apps', title: '应用列表', navLabel: '应用列表' },
  { key: 'create', path: '/create', title: '新建应用', navLabel: '新建应用' },
  // gen:feature routes —— 生成的路由会插在这行下面
  { key: 'customers', path: '/customers', title: '客户中心', navLabel: '客户' },
  { key: 'tickets', path: '/tickets', title: '工单中心', navLabel: '工单' },
];

export function routePathOf(key: string): string {
  const route = ROUTES.find((item) => item.key === key);
  if (!route) throw new Error(`未知路由 key: ${key}`);
  return route.path;
}
