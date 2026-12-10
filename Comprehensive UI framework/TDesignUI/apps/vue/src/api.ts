import { configureApi, connectAuthToApi, createAuthStore } from '@tdesignui/shared';

// 必须是 main 里的第一个 import：领域包在模块顶层就要问「有没有后端」，
// 这里先配置好，求值顺序才不依赖谁先 import 谁。
// 配了 VITE_API_BASE 才走后端；没配时领域包用内置样例数据，演示不用起服务。
export const authStore = createAuthStore();

configureApi({
  baseUrl: import.meta.env.VITE_API_BASE ?? '',
});

// token 同步到 Authorization；401 先拿 refresh token 静默续期并重放，续不回来才清会话、由路由守卫送回登录页
connectAuthToApi(authStore, { refreshPath: '/auth/refresh' });
