<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Tag } from 'tdesign-vue-next';
import type { FormSelectOption, FormSelectSearch } from '../contract';

/*
 * 先搜再选：关键字为空时用调用方给的 options 兜底，敲字之后走 search.run。
 * 防抖在本层做，调用方只写「拿关键字换候选项」这一个函数，换接口不用动组件。
 * 搜索框用原生 input：TDesign 的 Input 在两端的取值时机不一样，这里只要一个受控字符串。
 * 多选：值仍是逗号分隔的一串编号（存库只多一列文本），选中的先摊开，点 × 单独去掉。
 */
const DEBOUNCE_MS = 250;

const props = withDefaults(
  defineProps<{
    label: string;
    value: string;
    options: readonly FormSelectOption[];
    /** 有值就走远程；没值就在 options 里本地过滤，多选的静态候选也走这条路 */
    search?: FormSelectSearch;
    /** 多选：value 是逗号分隔的编号串 */
    multiple?: boolean;
    /** 未选中时的占位说明 */
    placeholder?: string;
    hint?: string;
    error?: string;
    readonly?: boolean;
  }>(),
  {
    search: undefined,
    multiple: false,
    placeholder: undefined,
    hint: '',
    error: '',
    readonly: false,
  },
);

const emit = defineEmits<{ pick: [value: string] }>();

const keyword = ref('');
const results = ref<readonly FormSelectOption[]>([]);
const loading = ref(false);
const failed = ref(false);
/**
 * 候选列表只在「正在这个字段上操作」时展开（聚焦或已经敲了字）。
 * 一进来就摊开十几条候选，弹层里两个关联字段就能占掉一整屏。
 */
const active = ref(false);
const showList = computed(() => active.value || keyword.value.trim() !== '');
let timer: ReturnType<typeof setTimeout> | undefined;
let blurTimer: ReturnType<typeof setTimeout> | undefined;
/** 只认最后一次请求的回包：慢的旧请求回来不能盖掉新结果 */
let seq = 0;

const splitIds = (raw: string) =>
  raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');

/** 当前选中的编号：单选 0/1 个，多选 0..n 个 */
const selected = computed<string[]>(() =>
  props.multiple ? splitIds(props.value) : props.value === '' ? [] : [props.value],
);

/** 编号到名称：兜底候选与搜索结果合起来查，结果里的也能立刻显示名字 */
const known = computed(() => {
  const map = new Map<string, string>();
  for (const option of [...props.options, ...results.value]) map.set(option.value, option.label);
  return map;
});

const labelOf = (id: string) => known.value.get(id) ?? (id === '' ? '—' : id);

const currentText = computed(() => labelOf(props.value));

/** 没敲字就看兜底候选项，敲了就只看搜索结果；多选时已选中的不再列出来 */
const candidates = computed<readonly FormSelectOption[]>(() => {
  const query = keyword.value.trim();
  const remote = props.search !== undefined && query !== '';
  const pool = remote ? results.value : props.options;
  const lower = query.toLowerCase();
  return pool.filter((option) => {
    if (selected.value.includes(option.value)) return false;
    // 远程结果已经按关键字筛过，本地只需再看一眼是否已选
    if (remote || query === '') return true;
    return option.label.toLowerCase().includes(lower) || option.value.toLowerCase().includes(lower);
  });
});

const emptyText = computed(() => {
  if (failed.value) return '搜索失败，稍后再试';
  const query = keyword.value.trim();
  if (query === '') {
    if (props.multiple && selected.value.length > 0) return '候选都选上了';
    return props.placeholder ?? '输入关键字搜索';
  }
  return props.search?.emptyHint ?? '没搜到';
});

const inputPlaceholder = computed(() =>
  props.search ? (props.search.placeholder ?? '输入关键字搜索') : '输入关键字筛选',
);

const clearTimer = () => {
  if (timer) clearTimeout(timer);
  timer = undefined;
};

const schedule = () => {
  clearTimer();
  const text = keyword.value.trim();
  const remote = props.search;
  // 没有远程搜索：关键字只用来过滤本地候选，不发请求
  if (!remote || text === '') {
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
      const next = await remote.run(text);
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

function onFocus() {
  if (blurTimer) clearTimeout(blurTimer);
  active.value = true;
}

/** 失焦稍等一下再收起：点候选时先 mousedown 再 blur，立刻收起会让那一下落空 */
function onBlur() {
  if (blurTimer) clearTimeout(blurTimer);
  blurTimer = setTimeout(() => {
    active.value = false;
  }, 120);
}

function pickValue(id: string) {
  if (props.readonly) return;
  if (!props.multiple) {
    emit('pick', id);
    return;
  }
  if (selected.value.includes(id)) return;
  emit('pick', [...selected.value, id].join(','));
}

function removeValue(id: string) {
  if (props.readonly) return;
  emit('pick', selected.value.filter((item) => item !== id).join(','));
}

function clear() {
  if (props.readonly) return;
  emit('pick', '');
}

// 换了一条记录（或保存后被服务端刷新）：搜索框与结果都归位。
// 多选时自己刚加的那一项不清空关键字，方便连着选几个。
watch(
  () => props.value,
  (next, prev) => {
    if (props.multiple && next !== '' && prev !== undefined) {
      if (splitIds(next).length > splitIds(prev).length) return;
    }
    keyword.value = '';
    results.value = [];
    failed.value = false;
    clearTimer();
  },
);

onBeforeUnmount(() => {
  clearTimer();
  if (blurTimer) clearTimeout(blurTimer);
});
</script>

<template>
  <div class="tds-field">
    <span class="tds-field-label">{{ props.label }}</span>
    <div class="tds-search-select">
      <div class="tds-search-current">
        <template v-if="props.multiple">
          <template v-if="selected.length > 0">
            <span v-for="id in selected" :key="id" class="tds-search-chip">
              <span class="tds-search-chip-text">{{ labelOf(id) }}</span>
              <button
                v-if="!props.readonly"
                class="tds-search-chip-x"
                type="button"
                :aria-label="`移除 ${labelOf(id)}`"
                @click="removeValue(id)"
              >
                ×
              </button>
            </span>
            <button v-if="!props.readonly" class="tds-search-clear" type="button" @click="clear">
              清除
            </button>
          </template>
          <span v-else class="tds-hint">{{ props.placeholder ?? '还没选' }}</span>
        </template>
        <template v-else>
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
        </template>
      </div>
      <input
        v-if="!props.readonly"
        class="tds-search-input"
        type="text"
        :value="keyword"
        :placeholder="inputPlaceholder"
        @input="onInput"
        @focus="onFocus"
        @blur="onBlur"
      />
      <span v-if="props.readonly" class="tds-hint"> 当前账号没有这个字段的写权限，只能查看 </span>
      <template v-else-if="showList">
        <span v-if="loading" class="tds-hint">搜索中…</span>
        <ul v-else-if="candidates.length > 0" class="tds-search-list">
          <li v-for="option in candidates" :key="option.value">
            <!-- mousedown 拦住默认行为：点候选时输入框别先失焦，列表也就不会先收起来 -->
            <button
              class="tds-search-option"
              type="button"
              @mousedown.prevent
              @click="pickValue(option.value)"
            >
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
