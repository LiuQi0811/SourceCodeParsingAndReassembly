import { NavLink, Route, Routes } from 'react-router-dom';
import type { ComponentType } from 'react';
import { AppShell } from '@tdesignui/ui-kit/react';
import HomePage from './pages/HomePage';
import BillsPage from './pages/BillsPage';
import NotFoundPage from './pages/NotFoundPage';
import { ROUTES } from './routes';

// 路径来自本应用的路由表，组件在这里映射 —— 与 Vue 端共用同一份路径定义
const pages: Record<string, ComponentType> = {
  home: HomePage,
  bills: BillsPage,
};

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
export default function App() {
  return (
    <AppShell
      product="账单中心"
      stackLabel="React 版"
      hint="骨架由 gen:app 生成"
      nav={ROUTES.map((item) => (
        <NavLink
          key={item.key}
          to={item.path}
          end={item.path === '/'}
          className={({ isActive }) => (isActive ? 'tds-link tds-link--active' : 'tds-link')}
        >
          {item.navLabel}
        </NavLink>
      ))}
    >
      <Routes>
        {ROUTES.map((item) => {
          const Page = pages[item.key];
          return <Route key={item.key} path={item.path} element={<Page />} />;
        })}
        {/* 未匹配的路径由 path="*" 接管 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}
