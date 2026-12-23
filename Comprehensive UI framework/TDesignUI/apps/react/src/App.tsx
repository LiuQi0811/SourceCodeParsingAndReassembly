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
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ConfigProvider } from 'tdesign-react';
import enUS from 'tdesign-react/es/locale/en_US';
import zhCN from 'tdesign-react/es/locale/zh_CN';
import { AppShell } from '@tdesignui/ui-kit/react';
import {
  attachLocaleAccount,
  attachLocaleBroadcast,
  hasApiBackend,
  refreshSession,
  signOut,
  themeStore,
} from '@tdesignui/shared';
import { APP_SPEC, ROUTES } from '@tdesignui/demo-domain';
import { authStore } from './api';
import { useI18n } from './i18n';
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
  const { t, localeName, toggleLocale } = useI18n();
  // 壳顶部那句主题名也得跟着语言走：壳自己不认字典，由这里算好传下去
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.get, themeStore.get);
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
      setRefreshNote(t('shell.refreshDone', { count: user.permissions.length }));
    } catch {
      setRefreshNote(t('shell.refreshFailed'));
    } finally {
      setRefreshing(false);
    }
  }

  const themeName = t(theme === 'dark' ? 'shell.theme.dark' : 'shell.theme.light');

  return (
    <AppShell
      product={APP_SPEC.product}
      stackLabel={t('shell.stackLabel', { stack: 'React' })}
      user={snapshot.user?.name ?? ''}
      logoutLabel={t('shell.logout')}
      refreshLabel={t('shell.refresh')}
      refreshingLabel={t('shell.refreshing')}
      refreshing={refreshing}
      refreshNote={refreshNote}
      localeLabel={localeName}
      themeLabel={themeName}
      onRefresh={() => void refresh()}
      onLogout={() => void logout()}
      onToggleLocale={toggleLocale}
      nav={
        <>
          {ROUTES.map((route) => (
            <NavLink
              key={route.key}
              to={route.path}
              end={route.path === '/'}
              className={({ isActive }) => (isActive ? 'tds-link tds-link--active' : 'tds-link')}
            >
              {t(`nav.${route.key}`)}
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
  const { locale } = useI18n();
  // 语言跟账号走：登录后读一次 /me/preferences/tds-locale，切换时写回（失败静默）
  useEffect(() => attachLocaleAccount(authStore), []);
  // 同一个浏览器的其它标签页切了语言，这一页跟着切（storage 事件；不用刷新）
  useEffect(() => attachLocaleBroadcast(), []);
  // TDesign 自己的文案（分页「共 N 条」、日期面板的星期与月份、Popconfirm 的按钮、空状态）
  // 不在我们的字典里，由 ConfigProvider 一并换掉 —— 语言只有一个来源，别两套状态各走各的。
  // 它收的是「扁平」的全局配置：语言包整个传进来；写成 { locale: 语言包 } 会被静默忽略。
  const tdsConfig = locale === 'en-US' ? enUS : zhCN;

  return (
    <ConfigProvider globalConfig={tdsConfig}>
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
    </ConfigProvider>
  );
}
