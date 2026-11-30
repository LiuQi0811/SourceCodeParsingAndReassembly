<script setup lang="ts">
import { Button } from 'tdesign-vue-next';
import type { ErrorStateProps } from '../contract';

const props = withDefaults(defineProps<ErrorStateProps>(), {
  title: '这一页没能渲染出来',
  description: '页面渲染时抛了错，已经记录到浏览器控制台。',
  detail: '',
  actionLabel: '',
});

const emit = defineEmits<{ action: [] }>();
</script>

<template>
  <div class="tds-error" role="alert">
    <div class="tds-error-icon" aria-hidden="true">!</div>
    <h2 class="tds-error-title">{{ props.title }}</h2>
    <p class="tds-error-desc">{{ props.description }}</p>
    <pre v-if="props.detail" class="tds-error-detail">{{ props.detail }}</pre>
    <div v-if="props.actionLabel" class="tds-error-actions">
      <Button theme="primary" variant="outline" @click="emit('action')">
        {{ props.actionLabel }}
      </Button>
    </div>
  </div>
</template>
