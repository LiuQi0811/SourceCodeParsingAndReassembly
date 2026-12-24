<script setup lang="ts">
import { Loading, Tag } from 'tdesign-vue-next';
import type { RelatedListProps } from '../contract';

/*
 * 反向区：详情页里「跟这条有关的其它业务」。
 * 组件只负责画：给几行就画几行，多的用「看全部 N 条」引到那边已经筛好的列表。
 * 数据怎么来、跳不跳路由都归页面 —— 组件不认识 store，也不认识 router。
 */
const props = withDefaults(defineProps<RelatedListProps>(), {
  loading: false,
  error: '',
});

const emit = defineEmits<{ follow: [href: string]; more: [] }>();
</script>

<template>
  <section class="tds-related">
    <div class="tds-related-head">
      <h2 class="tds-related-title">{{ props.title }}</h2>
      <!-- 只有真被截断时才给「看全部」：一共 3 条却写「看全部 3 条」是纯噪音 -->
      <button
        v-if="props.total > props.rows.length"
        type="button"
        class="tds-related-more"
        @click="emit('more')"
      >
        {{ props.moreLabel }}
      </button>
    </div>

    <p v-if="props.error" class="tds-related-note tds-related-note--error">{{ props.error }}</p>
    <p v-else-if="props.loading && props.rows.length === 0" class="tds-related-note">
      <Loading size="14px" />
    </p>
    <p v-else-if="props.rows.length === 0" class="tds-related-note">{{ props.emptyText }}</p>

    <ul v-else class="tds-related-rows">
      <li v-for="row in props.rows" :key="row.key">
        <!-- 整行是一颗按钮：点哪儿都算点上了，不用瞄准那行字 -->
        <button type="button" class="tds-related-row" @click="emit('follow', row.href)">
          <span class="tds-related-row-title">{{ row.title }}</span>
          <span class="tds-related-row-tail">
            <span v-if="row.meta" class="tds-related-row-meta">{{ row.meta }}</span>
            <Tag
              v-if="row.tag"
              :theme="row.tag.theme ?? 'default'"
              :variant="row.tag.variant ?? 'light'"
              class="tds-pill"
            >
              {{ row.tag.text }}
            </Tag>
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>
