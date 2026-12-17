<script setup lang="ts">
import type { StatItem } from '../contract';

// 概览条：一行若干块「小标题 + 大数字」，主题色由左边框和数字色点出来
const props = defineProps<{ items: readonly StatItem[] }>();
</script>

<template>
  <div class="tds-statbar">
    <div
      v-for="item in props.items"
      :key="item.key"
      class="tds-stat"
      :data-theme="item.theme ?? 'default'"
      :data-variant="item.variant ?? 'light'"
    >
      <span class="tds-stat-label">{{ item.label }}</span>
      <!-- 单位前用 &nbsp;：模板里的普通空格会被编译器压缩掉，数字和单位就粘在一起了 -->
      <span class="tds-stat-value"
        >{{ item.value
        }}<span v-if="item.unit" class="tds-stat-unit">&nbsp;{{ item.unit }}</span></span
      >
    </div>
  </div>
</template>
