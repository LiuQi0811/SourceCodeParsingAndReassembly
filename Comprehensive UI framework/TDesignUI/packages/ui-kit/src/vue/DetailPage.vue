<script setup lang="ts">
import { Button, Tag } from 'tdesign-vue-next';
import { computed, onBeforeUnmount, onMounted } from 'vue';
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

const emit = defineEmits<{
  back: [];
  action: [];
  follow: [href: string];
}>();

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

/** 加载时的骨架：字段还没回来，先把「这里有 8 格字段」的样子铺出来 */
const SKELETON_ITEMS = 8;

/** 上下条只在真拿到记录时才画：加载中、找不到时没有「相邻」可言 */
const nav = computed(() => (props.status === 'ready' ? props.neighbors : undefined));
const hasNav = computed(() => Boolean(nav.value?.prev || nav.value?.next));

/*
 * 键盘：e 编辑、↑/↓（或 ←/→）在相邻记录之间走。
 * 都在输入框里打字时让路；带 ⌘/Ctrl/Alt 的组合键不接管，留给浏览器与系统。
 */
function onKeydown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  // 事件可能挂在 window 上（target 没有 tagName），这里先兜住再判断
  const tag = (target?.tagName ?? '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable)
    return;
  if (props.status !== 'ready') return;
  if (event.key === 'e') {
    if (!props.actionLabel) return;
    event.preventDefault();
    emit('action');
    return;
  }
  const current = props.neighbors;
  if (!current) return;
  const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
  const backward = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
  if (!forward && !backward) return;
  const neighbor = forward ? current.next : current.prev;
  if (!neighbor) return;
  event.preventDefault();
  emit('follow', neighbor.href);
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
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
        <!-- 快捷键提示贴着按钮放：先看见按钮，再看到它还有个键位 -->
        <span v-if="props.status === 'ready' && props.actionLabel" class="tds-detail-keys">
          <kbd class="tds-kbd">E</kbd>
        </span>
        <Button v-if="props.actionLabel" theme="primary" @click="emit('action')">
          {{ props.actionLabel }}
        </Button>
        <Button theme="default" variant="outline" @click="emit('back')">{{
          props.backLabel
        }}</Button>
      </div>
    </div>

    <!-- 上下条：按列表当前顺序在相邻记录之间走，位置说明靠右 -->
    <nav v-if="hasNav" class="tds-detail-nav">
      <a
        v-if="nav?.prev"
        class="tds-detail-nav-link"
        :href="nav.prev.href"
        @click.prevent="emit('follow', nav.prev.href)"
      >
        <svg class="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3.5 5.5 8l4.5 4.5" />
        </svg>
        <span class="tds-detail-nav-label">{{ nav.prev.label }}</span>
        <span v-if="nav.prev.hint" class="tds-detail-nav-hint">{{ nav.prev.hint }}</span>
      </a>
      <!-- 到头的方向留一个灰的方向词：只画箭头会被读成破折号 -->
      <span v-else class="tds-detail-nav-link is-disabled">
        <svg class="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3.5 5.5 8l4.5 4.5" />
        </svg>
        <span class="tds-detail-nav-label">{{ nav?.labels?.prev || '上一条' }}</span>
      </span>
      <a
        v-if="nav?.next"
        class="tds-detail-nav-link"
        :href="nav.next.href"
        @click.prevent="emit('follow', nav.next.href)"
      >
        <span class="tds-detail-nav-label">{{ nav.next.label }}</span>
        <span v-if="nav.next.hint" class="tds-detail-nav-hint">{{ nav.next.hint }}</span>
        <svg class="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </a>
      <span v-else class="tds-detail-nav-link is-disabled">
        <span class="tds-detail-nav-label">{{ nav?.labels?.next || '下一条' }}</span>
        <svg class="tds-detail-nav-arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </span>
      <span v-if="nav?.position" class="tds-detail-nav-pos">{{ nav.position }}</span>
    </nav>

    <!--
      加载中铺一屏字段骨架：两列、标签短值长，形状与真数据一致，
      取回来时内容原地填进去，不会先闪一个转圈再整页重排。
    -->
    <div v-if="props.status === 'loading'" class="tds-detail-skeleton" aria-busy="true">
      <div v-for="item in SKELETON_ITEMS" :key="item" class="tds-detail-skeleton-item">
        <span class="tds-skeleton-bar" />
        <span class="tds-skeleton-bar" />
      </div>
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
