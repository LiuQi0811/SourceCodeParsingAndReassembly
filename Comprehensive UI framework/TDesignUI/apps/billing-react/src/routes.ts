// 路由表属于本应用，别放在共享包里：每个应用的页面结构不同
export const ROUTES = [
  { key: 'home', path: '/', title: '首页', navLabel: '首页' },
  { key: 'bills', path: '/bills', title: '账单', navLabel: '账单' },
] as const;
