// 路由表：默认写在应用自己这里；用 gen:app --shared 生成时，这份文件会换成从领域包再导出
export interface RouteMeta {
  key: string;
  path: string;
  title: string;
  /** 导航栏上显示的名字 */
  navLabel: string;
}

export const ROUTES: readonly RouteMeta[] = [
  { key: 'home', path: '/', title: '首页', navLabel: '首页' },
];
