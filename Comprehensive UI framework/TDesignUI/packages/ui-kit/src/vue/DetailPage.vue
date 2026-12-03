<script setup lang="ts">
import { Button, Loading, Tag } from 'tdesign-vue-next';
import type { DetailPageProps } from '../contract';
import PageHero from './PageHero.vue';
import EmptyState from './EmptyState.vue';
import ErrorState from './ErrorState.vue';

/*
 * 只读详情：字段从契约来，加载 / 找不到 / 出错三种状态由 status 决定。
 * 页面不写条件渲染，只声明「这一条有哪些字段」。
 */
const props = withDefaults(defineProps<DetailPageProps>(), {
  subtitle: '',
  actionLabel: '',
  error: '',
  missingText: '这条记录不存在，可能已经被删除',
});

const emit = defineEmits<{ back: []; action: [] }>();
</script>

<template>
  <section class="tds-detail">
    <div class="tds-detail-head">
      <PageHero :title="props.title" :subtitle="props.subtitle" align="left" />
      <div class="tds-detail-actions">
        <Button v-if="props.actionLabel" theme="primary" @click="emit('action')">
          {{ props.actionLabel }}
        </Button>
        <Button theme="default" variant="outline" @click="emit('back')">{{
          props.backLabel
        }}</Button>
      </div>
    </div>

    <div v-if="props.status === 'loading'" class="tds-detail-loading">
      <Loading size="small" />
      <span>加载中…</span>
    </div>

    <ErrorState
      v-else-if="props.status === 'error'"
      title="这一条没能加载出来"
      :description="props.error || '请稍后重试'"
      action-label="返回列表"
      @action="emit('back')"
    />

    <EmptyState v-else-if="props.status === 'missing'" :description="props.missingText" />

    <dl v-else class="tds-detail-grid">
      <div
        v-for="field in props.fields"
        :key="field.key"
        class="tds-detail-field"
        :class="{ 'is-wide': field.wide }"
      >
        <dt class="tds-detail-label">{{ field.label }}</dt>
        <dd class="tds-detail-value">
          <Tag
            v-if="field.tag"
            :theme="field.tag.theme ?? 'default'"
            :variant="field.tag.variant ?? 'light'"
          >
            {{ field.tag.text }}
          </Tag>
          <span v-else>{{ field.value || '—' }}</span>
        </dd>
      </div>
    </dl>
  </section>
</template>
