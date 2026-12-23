<script setup lang="ts">
import { Button, Loading, Tag } from 'tdesign-vue-next';
import { computed } from 'vue';
import { attachmentGlyph, attachmentKind, formatBytes } from '@tdesignui/shared';
import { resolveDetailWide, type DetailField, type DetailPageProps } from '../contract';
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

const emit = defineEmits<{ back: []; action: []; follow: [href: string] }>();

// 分段是可选的：没给 sections 就退化成「一整段、不写标题」，渲染路径只有一条
const groups = computed<
  readonly { title: string; fields: readonly DetailField[]; wide: boolean[] }[]
>(() => {
  const sections = props.sections;
  const list =
    sections && sections.length > 0
      ? sections.filter((section) => section.fields.length > 0)
      : [{ title: '', fields: props.fields }];
  return list.map((section) => ({
    title: section.title,
    fields: section.fields,
    wide: resolveDetailWide(section.fields),
  }));
});
</script>

<template>
  <section class="tds-detail">
    <div class="tds-detail-head">
      <PageHero
        :title="props.title"
        :subtitle="props.subtitle"
        align="left"
        :badge="props.badge"
        :facts="props.facts"
        :meta="props.meta"
      />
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

    <div v-else class="tds-detail-sections">
      <section
        v-for="(group, index) in groups"
        :key="group.title || index"
        class="tds-detail-group"
      >
        <h3 v-if="group.title" class="tds-detail-group-title">{{ group.title }}</h3>
        <dl class="tds-detail-grid">
          <div
            v-for="(field, fieldIndex) in group.fields"
            :key="field.key"
            class="tds-detail-field"
            :class="{ 'is-wide': group.wide[fieldIndex] }"
          >
            <dt class="tds-detail-label">{{ field.label }}</dt>
            <dd class="tds-detail-value">
              <!-- 附件：一串能点开的文件行；空数组给一句「无附件」，别留一格白 -->
              <div v-if="field.attachments" class="tds-attach-list">
                <a
                  v-for="item in field.attachments"
                  :key="item.url"
                  class="tds-attach-item"
                  :href="item.url"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span class="tds-attach-glyph" :data-kind="attachmentKind(item)">{{
                    attachmentGlyph(item)
                  }}</span>
                  <span class="tds-attach-name">{{ item.name }}</span>
                  <span v-if="formatBytes(item.size)" class="tds-attach-size">{{
                    formatBytes(item.size)
                  }}</span>
                </a>
                <span v-if="field.attachments.length === 0" class="tds-attach-none">{{
                  field.attachmentsEmpty || '—'
                }}</span>
              </div>
              <Tag
                v-else-if="field.tag"
                :theme="field.tag.theme ?? 'default'"
                :variant="field.tag.variant ?? 'light'"
                class="tds-pill"
              >
                {{ field.tag.text }}
              </Tag>
              <span v-else-if="field.href" class="tds-detail-link-wrap">
                <!-- 真 href 留着：中键、右键「在新标签打开」都还能用，左键才交给路由 -->
                <a
                  class="tds-detail-link"
                  :href="field.href"
                  @click.prevent="emit('follow', field.href)"
                >
                  {{ field.value || '—' }}
                </a>
              </span>
              <span v-else>{{ field.value || '—' }}</span>
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </section>
</template>
