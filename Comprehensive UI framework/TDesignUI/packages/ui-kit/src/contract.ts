// ui-kit 的公共契约：只管「展示件长什么样」，不掺业务。
// 两端的实现各自写在 ./vue 与 ./react 里，props 名字与语义必须一致。

export type TagTheme = 'default' | 'primary' | 'success' | 'warning' | 'danger';
export type TagVariant = 'light' | 'outline';

/** 概览条里的一格：label 是文案，value 是数量或已经拼好的字符串 */
export interface StatItem {
  key: string;
  label: string;
  value: number | string;
  theme?: TagTheme;
  variant?: TagVariant;
}
