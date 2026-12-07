<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Tag } from 'tdesign-vue-next';
import type { FormSelectOption, FormSelectSearch } from '../contract';

/*
 * 先搜再选：关键字为空时用调用方给的 options 兜底，敲字之后走 search.run。
 * 防抖在本层做，调用方只写「拿关键字换候选项」这一个函数，换接口不用动组件。
 * 搜索框用原生 input：TDesign 的 Input 在两端的取值时机不一样，这里只要一个受控字符串。
 */
const DEBOUNCE_MS = 250;

const props = defineProps<{
  label: string;
  value: string;
  options: readonly FormSelectOption[];
  search: FormSelectSearch;
  /** 未选中时的占位说明 */
  placeholder?: string;
  hint?: string;
  error?: string;
  readonly?: boolean;
}>();

const emit = defineEmits<{ pick: [value: string] }>();

const keyword = ref('');
const results = ref<readonly FormSelectOption[]>([]);
const loading = ref(false);
const failed = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
/** 只认最后一次请求的回包：慢的旧请求回来不能盖掉新结果 */
let seq = 0;

const currentText = computed(() => {
  const hit =
    props.options.find((option) => option.value === props.value) ??
    results.value.find((option) => option.value === props.value);
  return hit ? hit.label : props.value;
});

/** 没敲字就看兜底候选项，敲了就只看搜索结果 */
const candidates = computed<readonly FormSelectOption[]>(() =>
  keyword.value.trim() === '' ? props.options : results.value,
);

const emptyText = computed(() => {
  if (failed.value) return '搜索失败，稍后再试';
  if (keyword.value.trim() === '') return props.placeholder ?? '输入关键字搜索';
  return props.search.emptyHint ?? '没搜到';
});

const clearTimer = () => {
  if (timer) clearTimeout(timer);
  timer = undefined;
};

const schedule = () => {
  clearTimer();
  const text = keyword.value.trim();
  if (text === '') {
    results.value = [];
    loading.value = false;
    failed.value = false;
    return;
  }
  const mine = ++seq;
  timer = setTimeout(async () => {
    loading.value = true;
    failed.value = false;
    try {
      const next = await props.search.run(text);
      if (mine === seq) results.value = next;
    } catch {
      if (mine === seq) {
        results.value = [];
        failed.value = true;
      }
    } finally {
      if (mine === seq) loading.value = false;
    }
  }, DEBOUNCE_MS);
};

function onInput(event: Event) {
  if (props.readonly) return;
  keyword.value = (event.target as HTMLInputElement).value;
  schedule();
}

function pickValue(value: string) {
  if (props.readonly) return;
  emit('pick', value);
}

function clear() {
  if (props.readonly) return;
  emit('pick', '');
}

// 换了一条记录（或保存后被服务端刷新）：搜索框与结果都归位
watch(
  () => props.value,
  () => {
    keyword.value = '';
    results.value = [];
    failed.value = false;
    clearTimer();
  },
);

onBeforeUnmount(clearTimer);
</script>

<template>
  <div class="tds-field">
    <span class="tds-field-label">{{ props.label }}</span>
    <div class="tds-search-select">
      <div class="tds-search-current">
        <Tag v-if="props.value" theme="primary" variant="light">{{ currentText }}</Tag>
        <span v-else class="tds-hint">{{ props.placeholder ?? '还没选' }}</span>
        <button
          v-if="props.value && !props.readonly"
          class="tds-search-clear"
          type="button"
          @click="clear"
        >
          清除
        </button>
      </div>
      <input
        v-if="!props.readonly"
        class="tds-search-input"
        type="text"
        :value="keyword"
        :placeholder="props.search.placeholder ?? '输入关键字搜索'"
        @input="onInput"
      />
      <span v-if="props.readonly" class="tds-hint">当前账号没有这个字段的写权限，只能查看</span>
      <template v-else>
        <span v-if="loading" class="tds-hint">搜索中…</span>
        <ul v-else-if="candidates.length > 0" class="tds-search-list">
          <li v-for="option in candidates" :key="option.value">
            <button class="tds-search-option" type="button" @click="pickValue(option.value)">
              <span>{{ option.label }}</span>
              <span class="tds-search-code">{{ option.value }}</span>
            </button>
          </li>
        </ul>
        <span v-else class="tds-hint">{{ emptyText }}</span>
      </template>
    </div>
    <span v-if="props.error" class="tds-field-error">{{ props.error }}</span>
    <span v-else-if="props.hint" class="tds-hint">{{ props.hint }}</span>
  </div>
</template>
