<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  DEFAULT_MAX_UPLOAD,
  appendAttachment,
  attachmentGlyph,
  attachmentKind,
  formatBytes,
  isAccepted,
  parseAttachments,
  serializeAttachments,
  type AttachmentItem,
} from '@tdesignui/shared';
import type { FormAttachField, FormAttachTexts } from '../contract';

/*
 * 附件字段：已传的列出来（点得开），下面一块选文件 / 拖入。
 * 上传动作由页面注入 —— 组件不认识接口，只把「传好了的这一条」追加进值里。
 *
 * 几点刻意的行为：
 * - 一次选多个时按 maxCount 的余量截断，多的那些明确说「最多 N 个」，不静默吞。
 * - 大小与类型在选文件那一刻就挡，别让人等上传完再被服务端拒。
 * - 上传中的每条单独占一行，其余条目照常可用：传三个文件不该把整块冻住。
 * - 串行上传，且用一个本地游标累加值：父层的 props 要下一帧才回来，
 *   直接读 props.field.value 会让后一个文件把前一个的结果覆盖掉。
 */
const props = defineProps<{ field: FormAttachField }>();
const emit = defineEmits<{ change: [key: string, value: string] }>();

const DEFAULT_TEXTS: FormAttachTexts = {
  pick: '选择文件',
  drop: '也可以拖进来',
  uploading: '上传中…',
  remove: '移除',
  open: '在新窗口打开',
  limit: '最多 {max} 个附件',
  empty: '还没有附件',
  tooLarge: '{name} 超过 {size}',
  wrongType: '{name} 的类型不在允许范围',
  failed: '{name} 没传上去：{reason}',
};

const copy = computed<FormAttachTexts>(() => ({ ...DEFAULT_TEXTS, ...props.field.texts }));
const items = computed(() => parseAttachments(props.field.value));
const maxCount = computed(() => props.field.maxCount ?? 5);
const maxSize = computed(() => props.field.maxSize ?? DEFAULT_MAX_UPLOAD);
const full = computed(() => items.value.length + pending.value.length >= maxCount.value);
const dragging = ref(false);
const localError = ref('');
const pending = ref<{ id: number; name: string }[]>([]);
const input = ref<HTMLInputElement | null>(null);
let seq = 0;
/** 上传成功后立刻用的值：不等父层回传，否则连传两个会互相覆盖 */
let cursor = props.field.value;

const kindOf = (item: AttachmentItem) => attachmentKind(item);
const glyphOf = (item: AttachmentItem) => attachmentGlyph(item);
const sizeOf = (item: AttachmentItem) => formatBytes(item.size);

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.split(`{${key}}`).join(value),
    template,
  );

const push = (item: AttachmentItem) => {
  cursor = serializeAttachments(appendAttachment(cursor, item));
  emit('change', props.field.key, cursor);
};

const remove = (item: AttachmentItem) => {
  cursor = serializeAttachments(items.value.filter((one) => one.url !== item.url));
  emit('change', props.field.key, cursor);
};

const take = async (files: FileList | File[] | null) => {
  const list = Array.from(files ?? []);
  if (list.length === 0) return;
  localError.value = '';

  const room = maxCount.value - items.value.length - pending.value.length;
  if (room <= 0) {
    localError.value = fill(copy.value.limit, { max: String(maxCount.value) });
    return;
  }

  const problems: string[] = [];
  const accepted: File[] = [];
  if (list.length > room) problems.push(fill(copy.value.limit, { max: String(maxCount.value) }));
  for (const file of list.slice(0, room)) {
    if (!isAccepted(file, props.field.accept)) {
      problems.push(fill(copy.value.wrongType, { name: file.name }));
      continue;
    }
    if (file.size > maxSize.value) {
      problems.push(
        fill(copy.value.tooLarge, {
          name: file.name,
          size: formatBytes(maxSize.value),
        }),
      );
      continue;
    }
    accepted.push(file);
  }
  if (problems.length > 0) localError.value = problems.join('；');

  for (const file of accepted) {
    const id = ++seq;
    pending.value = [...pending.value, { id, name: file.name }];
    try {
      push(await props.field.upload(file));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      localError.value = fill(copy.value.failed, { name: file.name, reason });
    } finally {
      pending.value = pending.value.filter((one) => one.id !== id);
    }
  }
};

const open = () => {
  if (props.field.readonly || full.value) return;
  input.value?.click();
};

const onPick = (event: Event) => {
  const target = event.target as HTMLInputElement;
  void take(target.files);
  // 清空，否则「再选同一个文件」不会触发 change
  target.value = '';
};

const onDrop = (event: DragEvent) => {
  dragging.value = false;
  if (props.field.readonly || full.value) return;
  void take(event.dataTransfer?.files ?? null);
};
</script>

<template>
  <div
    class="tds-form-field tds-attach"
    :class="{ 'is-wide': props.field.wide, 'is-error': props.field.error || localError }"
  >
    <span class="tds-form-label">{{ props.field.label }}</span>

    <span v-if="items.length === 0 && props.field.readonly" class="tds-attach-empty">
      {{ copy.empty }}
    </span>

    <div v-if="items.length > 0" class="tds-attach-list">
      <a
        v-for="item in items"
        :key="item.url"
        class="tds-attach-item"
        :href="item.url"
        target="_blank"
        rel="noreferrer"
        :title="copy.open"
      >
        <span class="tds-attach-glyph" :data-kind="kindOf(item)">{{ glyphOf(item) }}</span>
        <span class="tds-attach-name">{{ item.name }}</span>
        <span v-if="sizeOf(item)" class="tds-attach-size">{{ sizeOf(item) }}</span>
        <button
          v-if="!props.field.readonly"
          type="button"
          class="tds-attach-x"
          :title="copy.remove"
          :aria-label="copy.remove"
          @click.prevent.stop="remove(item)"
          @keydown.stop
        >
          ×
        </button>
      </a>
    </div>

    <div v-for="one in pending" :key="one.id" class="tds-attach-item is-pending">
      <span class="tds-attach-glyph" data-kind="file">…</span>
      <span class="tds-attach-name">{{ one.name }}</span>
      <span class="tds-attach-size">{{ copy.uploading }}</span>
    </div>

    <div
      v-if="!props.field.readonly"
      class="tds-attach-drop"
      :class="{ 'is-drag': dragging, 'is-full': full }"
      role="button"
      tabindex="0"
      @click="open"
      @keydown.enter.prevent="open"
      @keydown.space.prevent="open"
      @dragover.prevent="draging = true"
      @dragleave.prevent="draging = false"
      @drop.prevent="onDrop"
    >
      <input
        ref="input"
        class="tds-attach-input"
        type="file"
        multiple
        :accept="props.field.accept"
        @change="onPick"
      />
      <span class="tds-attach-pick">{{
        full ? fill(copy.limit, { max: String(maxCount) }) : copy.pick
      }}</span>
      <span v-if="!full" class="tds-attach-drop-hint">{{ copy.drop }}</span>
    </div>

    <span
      v-if="props.field.error || localError || props.field.hint"
      class="tds-form-tips"
      :class="{ 'is-error': props.field.error || localError }"
    >
      {{ props.field.error || localError || props.field.hint }}
    </span>
  </div>
</template>
