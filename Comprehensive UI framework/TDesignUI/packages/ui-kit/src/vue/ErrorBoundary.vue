<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue';
import { reportError, type ErrorSummary } from '@tdesignui/shared';
import type { ErrorBoundaryProps } from '../contract';
import ErrorState from './ErrorState.vue';

const props = withDefaults(defineProps<ErrorBoundaryProps>(), {
  title: '这一页没能渲染出来',
  description: '页面渲染时抛了错，已经记录到浏览器控制台。点重试会重新挂载当前页面。',
});

const fault = ref<ErrorSummary | null>(null);

// 只拦子树（router-view 里的页面）的错误，拦下后 Vue 会卸载出错的那棵子树
// setup 抛错时 Vue 仍会再跑一次渲染、抛出派生错误（$setup 不完整），所以只保留第一个 —— 那是根因
onErrorCaptured((error, _instance, info) => {
  if (!fault.value) fault.value = reportError(error, `页面渲染失败（${info}）`);
  return false;
});

// 子树已经被卸载，清掉标记就会按插槽重新挂载 —— 重新挂载等于一次重试
function reset() {
  fault.value = null;
}
</script>

<template>
  <ErrorState
    v-if="fault"
    :title="props.title"
    :description="props.description"
    :detail="fault.detail ? `${fault.message}\n\n${fault.detail}` : fault.message"
    action-label="重试"
    @action="reset"
  />
  <slot v-else />
</template>
