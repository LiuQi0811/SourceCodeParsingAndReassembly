<script setup lang="ts">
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
}>();

const emit = defineEmits<{ pick: [value: string] }>();

const textOf = (option: string) => (props.text ? props.text(option) : option);

function pick(option: string) {
  if (props.disabled) return;
  emit('pick', option);
}
</script>

<template>
  <div class="tds-field" :class="{ 'tds-field--inline': props.inline }">
    <span :class="props.labelClass ?? 'tds-field-label'">{{ props.label }}</span>
    <Space align="center" size="8px" break-line>
      <Tag
        v-for="item in props.options"
        :key="item"
        class="tds-pickable"
        :class="{ 'is-disabled': props.disabled }"
        :theme="props.selected === item ? 'primary' : 'default'"
        :variant="props.selected === item ? 'light' : 'outline'"
        @click="pick(item)"
      >
        {{ textOf(item) }}
      </Tag>
    </Space>
    <span v-if="props.error" class="tds-field-error">{{ props.error }}</span>
  </div>
</template>
