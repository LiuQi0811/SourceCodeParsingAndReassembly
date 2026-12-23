<script setup lang="ts">
import { Tag } from 'tdesign-vue-next';
import type { HeroBadge, HeroFact, HeroMeta } from '../contract';

// 页头：大标题 + 一句副标题。badge / facts / meta 都是可选的 ——
// 详情页用它们放「状态胶囊」「关键事实」「编号 · 更新时间」，列表页不传就是干净的一段标题
const props = defineProps<{
  title: string;
  subtitle?: string;
  align?: 'left' | 'center';
  badge?: HeroBadge;
  facts?: readonly HeroFact[];
  meta?: readonly HeroMeta[];
}>();
</script>

<template>
  <header :class="props.align === 'center' ? 'tds-hero' : 'tds-hero--left'">
    <div class="tds-hero-line">
      <h1>{{ props.title }}</h1>
      <Tag
        v-if="props.badge"
        class="tds-hero-badge tds-pill"
        :theme="props.badge.theme ?? 'default'"
        variant="light"
      >
        {{ props.badge.label }}
      </Tag>
    </div>
    <p v-if="props.subtitle">{{ props.subtitle }}</p>
    <ul v-if="props.facts && props.facts.length > 0" class="tds-hero-facts">
      <li v-for="fact in props.facts" :key="fact.label">
        <span class="tds-hero-fact-label">{{ fact.label }}</span>
        <span class="tds-hero-fact-value">{{ fact.value }}</span>
      </li>
    </ul>
    <ul v-if="props.meta && props.meta.length > 0" class="tds-hero-meta">
      <li v-for="entry in props.meta" :key="entry.label">
        <span class="tds-hero-meta-label">{{ entry.label }}</span>
        <span class="tds-hero-meta-value">{{ entry.value }}</span>
      </li>
    </ul>
  </header>
</template>
