import { useEffect, useState } from 'react';
import { Switch } from 'tdesign-react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { applyTheme, themeLabel, themeStore } from '@tdesignui/shared';
import HomePage from './pages/HomePage';
import { ROUTES } from './routes';

export default function App() {
  // 主题状态来自 shared 的共享单例，切一次全站生效（含 TDesign 组件）
  const [theme, setTheme] = useState(themeStore.get());
  useEffect(() => themeStore.subscribe(setTheme), []);
  useEffect(() => applyTheme(theme), [theme]);

  return (
    <div className="tds-shell">
      <header className="tds-nav">
        <span className="tds-brand">__APP_TITLE__</span>
        <nav className="tds-nav-links">
          {ROUTES.map((item) => (
            <NavLink key={item.key} to={item.path}>
              {item.navLabel}
            </NavLink>
          ))}
        </nav>
        <Switch
          value={theme === 'dark'}
          label={['浅色', '深色']}
          onChange={(value) => themeStore.set(value ? 'dark' : 'light')}
        />
      </header>

      <main className="tds-main">
        <Routes>
          {ROUTES.map((item) => (
            <Route key={item.key} path={item.path} element={<HomePage />} />
          ))}
        </Routes>
      </main>

      <footer className="tds-footer">
        <span className="tds-hint">当前主题：{themeLabel(theme)} · 骨架由 gen:app 生成</span>
      </footer>
    </div>
  );
}
