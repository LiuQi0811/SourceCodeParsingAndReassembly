import { useEffect, useState, type ReactNode } from 'react';
import { Button, Switch } from 'tdesign-react';
import { applyTheme, themeLabel, themeStore } from '@tdesignui/shared';
import type { AppShellHandlers, AppShellProps } from '../contract';
import { ErrorBoundary } from './ErrorBoundary';

export interface AppShellReactProps extends AppShellProps, AppShellHandlers {
  /** 导航链接由调用方给，壳不知道路由库是谁 */
  nav?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  product,
  stackLabel,
  hint,
  user,
  logoutLabel = '退出登录',
  refreshLabel = '刷新权限',
  refreshing = false,
  refreshingLabel = '',
  refreshNote = '',
  localeLabel = '',
  themeLabel: themeName,
  footerTheme,
  onLogout,
  onRefresh,
  onToggleLocale,
  nav,
  children,
}: AppShellReactProps): ReactNode {
  // 主题状态来自 shared 的共享单例，壳里订阅一次，导航、页脚、组件库同时变
  const [theme, setTheme] = useState(themeStore.get());
  useEffect(() => themeStore.subscribe(setTheme), []);
  useEffect(() => applyTheme(theme), [theme]);

  return (
    <div className="tds-shell">
      <header className="tds-nav">
        <div className="tds-brand">{product}</div>
        <nav className="tds-links">{nav}</nav>
        <span className="tds-theme-label">{themeName || themeLabel(theme)}</span>
        <Switch
          value={theme === 'dark'}
          onChange={(value) => themeStore.set(value ? 'dark' : 'light')}
        />
        {/* 语言按钮：壳只回传「要换语言」，切成哪种归调用方 */}
        {localeLabel ? (
          <Button theme="default" variant="text" size="small" onClick={() => onToggleLocale?.()}>
            {localeLabel}
          </Button>
        ) : null}
        {stackLabel ? <span className="tds-badge">{stackLabel}</span> : null}
        {user ? (
          <>
            <span className="tds-user">{user}</span>
            {/* 权限是登录时拿的；后台改了角色，点这里重新问一次，不用退出重登 */}
            <Button
              theme="default"
              variant="text"
              size="small"
              disabled={refreshing}
              onClick={() => onRefresh?.()}
            >
              {refreshing ? refreshingLabel || '刷新中…' : refreshLabel}
            </Button>
            {refreshNote ? <span className="tds-nav-note">{refreshNote}</span> : null}
            <Button theme="default" variant="text" size="small" onClick={() => onLogout?.()}>
              {logoutLabel}
            </Button>
          </>
        ) : null}
      </header>

      <main className="tds-main">
        {/* 页面抛错不会白屏：边界换成 ErrorState，重试重新挂载当前页 */}
        <ErrorBoundary>{children}</ErrorBoundary>
      </main>

      {hint ? (
        <footer className="tds-footer">
          <span className="tds-hint">
            {footerTheme ?? `当前主题：${themeLabel(theme)}`} · {hint}
          </span>
        </footer>
      ) : null}
    </div>
  );
}
