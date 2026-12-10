<script setup lang="ts">
import { Button, DatePicker, Input } from 'tdesign-vue-next';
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
      <div v-else-if="field.type === 'range'" class="tds-query-range">
        <span class="tds-filter-label">{{ field.label }}</span>
        <!-- 日期也走 Input 的话两端都不认（TDesign 的 Input 不收 date），跟表单一个处理：起止各一个 DatePicker -->
        <template v-if="field.inputType === 'date'">
          <DatePicker
            :value="field.from"
            :placeholder="field.placeholder?.from ?? '起'"
            clearable
            @change="(value: string) => emit('change', field.fromKey, value ?? '')"
          />
          <span class="tds-query-range-sep">–</span>
          <DatePicker
            :value="field.to"
            :placeholder="field.placeholder?.to ?? '止'"
            clearable
            @change="(value: string) => emit('change', field.toKey, value ?? '')"
          />
        </template>
        <template v-else>
          <!-- 数字框 tdesign 会回传 number，统一成字符串：筛选状态里两种类型混着存只会更难收拾 -->
          <Input
            :value="field.from"
            type="number"
            :placeholder="field.placeholder?.from ?? ''"
            clearable
            @change="
              (value: string | number) =>
                emit(
                  'change',
                  field.fromKey,
                  value === null || value === undefined ? '' : String(value),
                )
            "
          />
          <span class="tds-query-range-sep">–</span>
          <Input
            :value="field.to"
            type="number"
            :placeholder="field.placeholder?.to ?? ''"
            clearable
            @change="
              (value: string | number) =>
                emit(
                  'change',
                  field.toKey,
                  value === null || value === undefined ? '' : String(value),
                )
            "
          />
        </template>
      </div>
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
