import { onUnmounted, ref } from 'vue';
import type { AuthSnapshot } from '@tdesignui/shared';
import { authStore } from './api';

/** 把 authStore 的单例接成响应式快照：页面里读 snapshot.value 就能跟着登录态变 */
export function useAuth() {
  const snapshot = ref<AuthSnapshot>(authStore.get());
  const stop = authStore.subscribe((next) => void (snapshot.value = next));
  onUnmounted(stop);
  return snapshot;
}
