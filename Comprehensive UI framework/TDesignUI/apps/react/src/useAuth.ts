import { useSyncExternalStore } from 'react';
import type { AuthSnapshot } from '@tdesignui/shared';
import { authStore } from './api';

/** 把 authStore 的单例接成 React 状态：登录态一变，用到它的组件都重渲染 */
export function useAuth(): AuthSnapshot {
  return useSyncExternalStore(
    (listener) => authStore.subscribe(() => listener()),
    () => authStore.get(),
    () => authStore.get(),
  );
}
