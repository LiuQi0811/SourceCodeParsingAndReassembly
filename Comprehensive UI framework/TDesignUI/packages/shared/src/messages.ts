// 界面文案字典：只放「壳与登录页」这一层真正由我们写的字，业务文案（工单标题、客户名、
// 枚举标签）来自 spec 与后端，归各业务的 texts，不在这里。
//
// 一条规矩：zh-CN 与 en-US 的键必须完全一致 —— i18n.test 里有一条断言钉住这件事，
// 漏翻一条就红，不会等到界面上看见中文才发现。

export type Messages = Readonly<Record<string, string>>;

export const zhCN: Messages = {
  // 壳
  'shell.logout': '退出登录',
  'shell.refresh': '刷新权限',
  'shell.refreshing': '刷新中…',
  'shell.theme.light': '浅色',
  'shell.theme.dark': '深色',
  'shell.footerTheme': '当前主题：{theme}',
  'shell.refreshDone': '权限已更新 · {count} 项',
  'shell.refreshFailed': '刷新权限失败',
  // 壳右上角的小徽标：中文写「Vue 版」，英文只留「Vue」
  'shell.stackLabel': '{stack} 版',

  // 登录页
  'login.title': '登录',
  'login.subtitle': '一份 spec 同时产出 Vue 与 React 两端：样式、文案和权限规则都只写一遍。',
  'login.username': '账号',
  'login.password': '密码',
  'login.passwordPlaceholder': '请输入密码',
  'login.demoHint': '演示账号：admin / editor / clerk / viewer，密码同账号',
  'login.submit': '登录',
  'login.hint': '登录状态保存在本机，刷新页面不用重新输入',
  'login.missing': '账号和密码都要填',
  'login.rejected': '账号或密码不对',

  // 导航：routes.ts 里的 navLabel 留着做纯数据的兜底，界面按 key 查这两组
  'nav.home': '首页',
  'nav.apps': '应用列表',
  'nav.create': '新建应用',
  'nav.customers': '客户',
  'nav.tickets': '工单',

  // 日期离今天多远：摘要里「2026-12-02 · 逾期 20 天」的后半句
  'date.none': '—',
  'date.overdue': '逾期 {n} 天',
  'date.today': '今天到期',
  'date.upcoming': '剩 {n} 天',

  // 两个数字的比值：授信用了多少、预算超了多少
  'ratio.none': '—',
  'ratio.usage': '占额 {n}%',
  'ratio.over': '超额 {n}%',
};

export const enUS: Messages = {
  // shell
  'shell.logout': 'Log out',
  'shell.refresh': 'Refresh access',
  'shell.refreshing': 'Refreshing…',
  'shell.theme.light': 'Light',
  'shell.theme.dark': 'Dark',
  'shell.footerTheme': 'Theme: {theme}',
  'shell.refreshDone': 'Access updated · {count} scopes',
  'shell.refreshFailed': 'Failed to refresh access',
  'shell.stackLabel': '{stack}',

  // sign-in page
  'login.title': 'Sign in',
  'login.subtitle':
    'One spec produces both apps: the Vue and React builds share the same styles, copy and permission rules.',
  'login.username': 'Username',
  'login.password': 'Password',
  'login.passwordPlaceholder': 'Enter your password',
  'login.demoHint': 'Demo accounts: admin / editor / clerk / viewer — password matches the name',
  'login.submit': 'Sign in',
  'login.hint': 'Your session stays on this device, so a refresh will not ask again',
  'login.missing': 'Enter both username and password',
  'login.rejected': 'Wrong username or password',

  // navigation
  'nav.home': 'Home',
  'nav.apps': 'Apps',
  'nav.create': 'New app',
  'nav.customers': 'Customers',
  'nav.tickets': 'Tickets',

  // how far a date is from today: the second half of “2026-12-02 · 20 days overdue”
  'date.none': '—',
  'date.overdue': '{n} days overdue',
  'date.today': 'Due today',
  'date.upcoming': '{n} days left',

  // how much of a limit is used, how far over a budget we are
  'ratio.none': '—',
  'ratio.usage': '{n}% of limit',
  'ratio.over': '{n}% over',
};
