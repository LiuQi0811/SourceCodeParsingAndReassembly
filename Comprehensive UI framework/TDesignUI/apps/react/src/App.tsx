import { NavLink, Route, Routes } from 'react-router-dom';
import type { ComponentType } from 'react';
import { AppShell } from '@tdesignui/ui-kit/react';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';
import HomePage from './pages/HomePage';
import AppsPage from './pages/AppsPage';
import CreatePage from './pages/CreatePage';
import NotFoundPage from './pages/NotFoundPage';

// 路径来自 demo-domain 的路由表，组件在这里映射 —— 与 Vue 端共用同一份路径定义
const pages: Record<string, ComponentType> = {
  home: HomePage,
  apps: AppsPage,
  create: CreatePage,
};

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
export default function App() {
  return (
    <AppShell
      product={APP_SPEC.product}
      stackLabel="React 版"
      nav={
        <>
          {ROUTES.map((route) => (
            <NavLink
              key={route.key}
              to={route.path}
              end={route.path === '/'}
              className={({ isActive }) => (isActive ? 'tds-link tds-link--active' : 'tds-link')}
            >
              {route.navLabel}
            </NavLink>
          ))}
        </>
      }
    >
      <Routes>
        {ROUTES.map((route) => {
          const Page = pages[route.key];
          return <Route key={route.key} path={route.path} element={<Page />} />;
        })}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}
