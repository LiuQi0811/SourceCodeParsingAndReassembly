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
  'login.subtitle': '登录后才能进入业务页面；会话存在本地，刷新不用重新输密码。',
  'login.username': '账号',
  'login.password': '密码',
  'login.passwordPlaceholder': '请输入密码',
  'login.demoHint':
    '演示账号：admin / admin（可写）、editor / editor（可写工单、不能改处理备注）、clerk / clerk（能改客户、看不见授信额度）、viewer / viewer（只读）',
  'login.submit': '登录',
  'login.hint': '账号密码只发给 /auth/login，token 存 localStorage',
  'login.missing': '账号和密码都要填',
  'login.rejected': '账号或密码不对',

  // 导航：routes.ts 里的 navLabel 留着做纯数据的兜底，界面按 key 查这两组
  'nav.home': '首页',
  'nav.apps': '应用列表',
  'nav.create': '新建应用',
  'nav.customers': '客户',
  'nav.tickets': '工单',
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
    'Sign in to reach the workspace. The session is stored locally, so a refresh will not ask again.',
  'login.username': 'Username',
  'login.password': 'Password',
  'login.passwordPlaceholder': 'Enter your password',
  'login.demoHint':
    'Demo accounts: admin / admin (full access), editor / editor (tickets, but not the handling note), clerk / clerk (customers, credit limit hidden), viewer / viewer (read only)',
  'login.submit': 'Sign in',
  'login.hint': 'Credentials go to /auth/login only; the token stays in localStorage',
  'login.missing': 'Enter both username and password',
  'login.rejected': 'Wrong username or password',

  // navigation
  'nav.home': 'Home',
  'nav.apps': 'Apps',
  'nav.create': 'New app',
  'nav.customers': 'Customers',
  'nav.tickets': 'Tickets',
};
