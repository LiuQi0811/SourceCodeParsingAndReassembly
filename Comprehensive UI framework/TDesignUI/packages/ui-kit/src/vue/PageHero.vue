<script setup lang="ts">
const props = defineProps<{ title: string; subtitle?: string; align?: 'left' | 'center' }>();
</script>

<template>
  <header :class="props.align === 'center' ? 'tds-hero' : 'tds-hero--left'">
    <h1>{{ props.title }}</h1>
    <p v-if="props.subtitle">{{ props.subtitle }}</p>
  </header>
</template>
