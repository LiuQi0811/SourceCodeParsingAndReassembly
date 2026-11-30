import { NavLink, Route, Routes } from 'react-router-dom';
import { AppShell } from '@tdesignui/ui-kit/react';
import HomePage from './pages/HomePage';
import NotFoundPage from './pages/NotFoundPage';
import { ROUTES } from './routes';

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
export default function App() {
  return (
    <AppShell
      product="__APP_TITLE__"
      stackLabel="React 版"
      hint="骨架由 gen:app 生成"
      nav={ROUTES.map((item) => (
        <NavLink
          key={item.key}
          to={item.path}
          className={({ isActive }) => (isActive ? 'tds-link tds-link--active' : 'tds-link')}
        >
          {item.navLabel}
        </NavLink>
      ))}
    >
      <Routes>
        {ROUTES.map((item) => (
          <Route key={item.key} path={item.path} element={<HomePage />} />
        ))}
        {/* 未匹配的路径由 path="*" 接管 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}
