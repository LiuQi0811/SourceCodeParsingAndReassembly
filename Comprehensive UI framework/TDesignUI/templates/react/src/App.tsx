import { NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AppShell } from '@tdesignui/ui-kit/react';
import { hasApiBackend, signOut } from '@tdesignui/shared';
import { authStore } from './api';
import { useAuth } from './useAuth';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import { ROUTES } from './routes';

/**
 * 登录守卫：只在「配了后端」时生效 —— 没配 VITE_API_BASE 是纯前端演示，
 * 强制登录只会让第一次跑的人卡住。未登录跳登录页，并把原地址带上。
 */
function RequireAuth({ children }: { children: ReactNode }): ReactNode {
  const location = useLocation();
  const snapshot = useAuth();
  if (!hasApiBackend()) return children;
  if (snapshot.status !== 'authenticated') {
    const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return children;
}

/** 已登录的用户不该再看到登录页 */
function GuestOnly({ children }: { children: ReactNode }): ReactNode {
  const snapshot = useAuth();
  if (hasApiBackend() && snapshot.status === 'authenticated') return <Navigate to="/" replace />;
  return children;
}

// 壳（导航、主题开关、页脚、错误边界）由 ui-kit 提供；这里只说「品牌叫什么、链接指哪、页面是什么」
function ShellLayout(): ReactNode {
  const navigate = useNavigate();
  const snapshot = useAuth();

  async function logout() {
    await signOut(authStore);
    navigate('/login', { replace: true });
  }

  return (
    <AppShell
      product="__APP_TITLE__"
      stackLabel="React 版"
      hint="骨架由 gen:app 生成"
      user={snapshot.user?.name ?? ''}
      onLogout={() => void logout()}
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
      <Outlet />
    </AppShell>
  );
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        }
      />
      <Route
        element={
          <RequireAuth>
            <ShellLayout />
          </RequireAuth>
        }
      >
        {ROUTES.map((item) => (
          <Route key={item.key} path={item.path} element={<HomePage />} />
        ))}
        {/* 未匹配的路径由 path="*" 接管 */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
