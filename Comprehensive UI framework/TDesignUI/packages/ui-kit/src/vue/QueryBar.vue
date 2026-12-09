<script setup lang="ts">
import { Button, Input } from 'tdesign-vue-next';
import type { QueryField } from '../contract';
import TagPicker from './TagPicker.vue';

// 查询区：字段全部由契约描述（输入框 / 标签），这个组件只管把值回传，不认识业务
const props = withDefaults(defineProps<{ fields: readonly QueryField[]; resetLabel?: string }>(), {
  resetLabel: '',
});

const emit = defineEmits<{ change: [key: string, value: string]; reset: [] }>();
</script>

<template>
  <div class="tds-query">
    <template v-for="field in props.fields" :key="field.key">
      <Input
        v-if="field.type === 'input'"
        :value="field.value"
        :placeholder="field.placeholder ?? ''"
        clearable
        @change="(value: string) => emit('change', field.key, value)"
      />
      <TagPicker
        v-else
        :label="field.label"
        :options="field.options"
        :selected="field.value"
        :text="field.text"
        :multiple="field.multiple"
        :all-value="field.allValue"
        label-class="tds-filter-label"
        inline
        @pick="(value: string) => emit('change', field.key, value)"
      />
    </template>

    <div v-if="props.resetLabel" class="tds-query-actions">
      <Button size="small" variant="outline" @click="emit('reset')">{{ props.resetLabel }}</Button>
    </div>
  </div>
</template>
