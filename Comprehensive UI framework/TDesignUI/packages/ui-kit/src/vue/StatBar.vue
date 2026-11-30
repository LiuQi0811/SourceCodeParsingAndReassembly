<script setup lang="ts">
import { Space, Tag } from 'tdesign-vue-next';
import type { StatItem } from '../contract';

const props = defineProps<{ items: readonly StatItem[] }>();
</script>

<template>
  <Space align="center" size="16px" break-line>
    <Tag
      v-for="item in props.items"
      :key="item.key"
      :theme="item.theme ?? 'default'"
      :variant="item.variant ?? 'light'"
    >
      {{ item.label }} {{ item.value }}
    </Tag>
  </Space>
</template>
