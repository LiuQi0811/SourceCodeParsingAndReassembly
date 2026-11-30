<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import { ErrorState } from '@tdesignui/ui-kit/vue';

// 未匹配的路径落到这里：显示实际输入的地址，顺手给一条回首页的路
const route = useRoute();
const router = useRouter();
const path = computed(() => route.fullPath);
</script>

<template>
  <ErrorState
    title="页面不存在"
    :description="`地址 ${path} 没有对应的页面，可能是链接写错了，或者这个页面已经被移除。`"
    action-label="回到首页"
    @action="router.push('/')"
  />
</template>
