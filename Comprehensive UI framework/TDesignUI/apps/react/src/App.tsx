import {
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import type { ComponentType, ReactNode } from 'react';
import { useState } from 'react';
import { AppShell } from '@tdesignui/ui-kit/react';
import { hasApiBackend, refreshSession, signOut } from '@tdesignui/shared';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';
import { authStore } from './api';
import { useAuth } from './useAuth';
import HomePage from './pages/HomePage';
import AppsPage from './pages/AppsPage';
import CreatePage from './pages/CreatePage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
// gen:feature imports —— 生成页面的 import 会插在这行下面
import CustomersPage from './pages/CustomersPage';
import TicketsPage from './pages/TicketsPage';
// gen:feature detail imports —— 详情页的 import 会插在这行下面
import CustomerDetailPage from './pages/CustomerDetailPage';
import TicketDetailPage from './pages/TicketDetailPage';

// 路径来自 demo-domain 的路由表，组件在这里映射 —— 与 Vue 端共用同一份路径定义
const pages: Record<string, ComponentType> = {
  home: HomePage,
  apps: AppsPage,
  create: CreatePage,
  // gen:feature pages —— 生成的页面映射会插在这行下面
  customers: CustomersPage,
  tickets: TicketsPage,
};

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
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState('');

  async function logout() {
    await signOut(authStore);
    navigate('/login', { replace: true });
  }

  // 刷新权限：token 不变，重新问一次 `/auth/me`；页面的列、只读态跟着 useAuth 的订阅一起重算
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshNote('');
    try {
      const user = await refreshSession(authStore);
      setRefreshNote(`权限已更新 · ${user.permissions.length} 项`);
    } catch (cause) {
      setRefreshNote(cause instanceof Error ? cause.message : '刷新权限失败');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <AppShell
      product={APP_SPEC.product}
      stackLabel="React 版"
      user={snapshot.user?.name ?? ''}
      refreshing={refreshing}
      refreshNote={refreshNote}
      onRefresh={() => void refresh()}
      onLogout={() => void logout()}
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
        {ROUTES.map((route) => {
          const Page = pages[route.key];
          return <Route key={route.key} path={route.path} element={<Page />} />;
        })}
        {/* gen:feature detail routes —— 详情页路由会插在这行下面 */}
        <Route path="/customers/:id" element={<CustomerDetailPage />} />
        <Route path="/tickets/:id" element={<TicketDetailPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
