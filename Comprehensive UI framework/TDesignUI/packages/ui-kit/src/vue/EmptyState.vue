<script setup lang="ts">
import { Empty } from 'tdesign-vue-next';

const props = defineProps<{ description: string }>();
</script>

<template>
  <div class="tds-empty">
    <Empty :description="props.description" />
  </div>
</template>
