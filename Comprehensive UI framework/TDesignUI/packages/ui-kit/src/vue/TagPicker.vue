<script setup lang="ts">
import { computed } from 'vue';
import { Space, Tag } from 'tdesign-vue-next';

const props = defineProps<{
  label: string;
  options: readonly string[];
  selected: string;
  /** 选项的展示文案；不传就直接显示原值 */
  text?: (option: string) => string;
  /** 错误文案；有值才显示红字 */
  error?: string;
  /** 列表页的筛选标签比表单里的更小，样式类由调用方给 */
  labelClass?: string;
  /** 筛选区用一行（标签与选项并排），表单里用两行 */
  inline?: boolean;
  /** 只读：标签照常显示，点了不改（字段级权限用） */
  disabled?: boolean;
  /** 多选：点一下加上，再点一下去掉；回传值始终是逗号串 */
  multiple?: boolean;
  /** 多选时代表「全部」的那个值，点它等于清空；不传按 'all' */
  allValue?: string;
}>();

const emit = defineEmits<{ pick: [value: string] }>();

const textOf = (option: string) => (props.text ? props.text(option) : option);
// 多选的值是逗号串：`active,paused`。空串 / 只有 all 都等于「全部没选」
const picked = computed(() =>
  (props.selected ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '' && item !== (props.allValue ?? 'all')),
);

function isActive(option: string): boolean {
  if (!props.multiple) return props.selected === option;
  if (option === (props.allValue ?? 'all')) return picked.value.length === 0;
  return picked.value.includes(option);
}

function pick(option: string) {
  if (props.disabled) return;
  if (!props.multiple) {
    emit('pick', option);
    return;
  }
  const all = props.allValue ?? 'all';
  if (option === all) {
    emit('pick', all);
    return;
  }
  const next = picked.value.includes(option)
    ? picked.value.filter((item) => item !== option)
    : [...picked.value, option];
  emit('pick', next.length === 0 ? all : next.join(','));
}
</script>

<template>
  <div class="tds-field" :class="{ 'tds-field--inline': props.inline }">
    <span :class="props.labelClass ?? 'tds-field-label'">{{ props.label }}</span>
    <!-- 筛选区的一排选项做成 ColorOS 那种分段控件：一条灰底轨道，选中项是浮在上面的白片。
         轨道就是这层 Space 本身，不额外包 DOM；间距收到 2px，白片之间才贴得紧 -->
    <Space
      align="center"
      :size="props.inline ? '2px' : '8px'"
      break-line
      :class="{ 'tds-seg': props.inline }"
    >
      <Tag
        v-for="item in props.options"
        :key="item"
        class="tds-pickable"
        :class="{ 'is-disabled': props.disabled }"
        :theme="isActive(item) ? 'primary' : 'default'"
        :variant="isActive(item) ? 'light' : 'outline'"
        @click="pick(item)"
      >
        {{ textOf(item) }}
      </Tag>
    </Space>
    <span v-if="props.error" class="tds-field-error">{{ props.error }}</span>
  </div>
</template>
