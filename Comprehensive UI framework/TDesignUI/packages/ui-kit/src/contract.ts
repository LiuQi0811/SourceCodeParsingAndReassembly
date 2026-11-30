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

/**
 * 出错兜底页。三处文案都给了默认值，业务侧一般只传 detail 与 actionLabel：
 * - 404 用「页面不存在 + 回首页」
 * - 渲染崩了用默认标题 + 「重试」
 */
export interface ErrorStateProps {
  title?: string;
  description?: string;
  /** 原始错误信息 / 调用栈，等宽小字展示；空串则不显示这一块 */
  detail?: string;
  /** 有值才显示按钮；点了触发 action / onAction */
  actionLabel?: string;
}

/** 错误边界的标题文案，允许业务侧覆盖默认的「这一页没能渲染出来」 */
export interface ErrorBoundaryProps {
  title?: string;
  description?: string;
}

/**
 * 应用外壳：左侧产品名、右侧主题开关与版本徽标、可选页脚，内容区自带错误边界。
 * 导航链接与页面内容走插槽（Vue 的 #nav + 默认插槽，React 的 nav + children），
 * 这样 ui-kit 不用知道路由库是谁。
 */
export interface AppShellProps {
  /** 左上角的产品 / 应用名 */
  product: string;
  /** 右侧小徽标，如「Vue 版」「React 版」；留空则不显示 */
  stackLabel?: string;
  /** 页脚补充文案，如「骨架由 gen:app 生成」；留空则不显示页脚 */
  hint?: string;
}
