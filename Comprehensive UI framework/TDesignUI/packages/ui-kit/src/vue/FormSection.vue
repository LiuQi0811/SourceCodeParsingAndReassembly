<script setup lang="ts">
import { computed } from 'vue';
import { Alert, Button, DatePicker, Input, Select, Textarea } from 'tdesign-vue-next';
import type {
  FormField,
  FormInputField,
  FormSectionGroup,
  FormSectionTexts,
  FormSecondaryAction,
} from '../contract';
import { mergeFormSectionTexts } from '../texts';
import AttachmentField from './AttachmentField.vue';
import TagPicker from './TagPicker.vue';
import SearchSelect from './SearchSelect.vue';

/*
 * 表单区：字段全部由契约描述（输入框 / 长文本 / 标签），错误与提示文案由调用方算。
 * 页面只声明「有哪些字段、错误是什么」，不再重复写标签、tips、按钮排布。
 * error 是本层的整段提示（比如保存失败），字段级错误仍走 field.error。
 * sections 给了就分段渲染，标题为空的一段不带标题（等于平铺）。
 */
const props = withDefaults(
  defineProps<{
    fields: readonly FormField[];
    sections?: readonly FormSectionGroup[];
    submitLabel?: string;
    cancelLabel?: string;
    hint?: string;
    error?: string;
    submitting?: boolean;
    secondary?: FormSecondaryAction;
    /** 字段排几列：1 = 通栏（默认），2 = 两列栅格（弹层里用，长表单不至于一列排到天边） */
    columns?: 1 | 2;
    /** 组件自带的占位文案；不传就是中文默认 */
    texts?: Partial<FormSectionTexts>;
  }>(),
  {
    sections: undefined,
    submitLabel: '保存',
    cancelLabel: '取消',
    hint: '',
    error: '',
    submitting: false,
    secondary: undefined,
    columns: 1,
    texts: undefined,
  },
);

/** 自带文案：字段没写 placeholder 时用，页面切语言就跟着换 */
const copy = computed(() => mergeFormSectionTexts(props.texts));

const emit = defineEmits<{
  change: [key: string, value: string];
  submit: [];
  cancel: [];
  secondary: [];
}>();

/** 没给分段就退回一段无标题的「整段」——渲染路径只有一条，不写两套模板 */
const groups = computed<readonly FormSectionGroup[]>(() =>
  props.sections && props.sections.length > 0
    ? props.sections
    : [{ title: '', fields: props.fields }],
);

/** textarea 走 TDesign 的多行组件，它没有 label / tips 属性，自己补一层 */
const isTextarea = (field: FormField): field is FormInputField & { inputType: 'textarea' } =>
  field.type === 'input' && field.inputType === 'textarea';

/** 日期没走 Input（TDesign 的 Input 不收 date），单拎出来渲染 DatePicker */
const isDate = (field: FormField): field is FormInputField & { inputType: 'date' } =>
  field.type === 'input' && field.inputType === 'date';

const singleLineType = (field: FormInputField): 'text' | 'password' | 'number' =>
  field.inputType === 'password' || field.inputType === 'number' ? field.inputType : 'text';
</script>

<template>
  <div class="tds-form">
    <Alert v-if="props.error" theme="error" :message="props.error" />
    <div v-for="(group, index) in groups" :key="index" class="tds-form-group">
      <span v-if="group.title" class="tds-form-group-title">{{ group.title }}</span>
      <div class="tds-form-fields" :class="{ 'tds-form-fields--grid': props.columns === 2 }">
        <template v-for="field in group.fields" :key="field.key">
          <!-- 单行输入 / 日期 / 多行文本：标签提到框外上方，框内只剩占位提示，
               否则一填内容字段名就被盖住了 -->
          <div
            v-if="field.type === 'input'"
            class="tds-form-field"
            :class="{ 'is-wide': isTextarea(field) || field.wide }"
          >
            <span class="tds-form-label">{{ field.label }}</span>
            <Textarea
              v-if="isTextarea(field)"
              :value="field.value"
              :disabled="field.readonly"
              :placeholder="field.placeholder ?? ''"
              :autosize="{ minRows: 3, maxRows: 6 }"
              :status="field.error ? 'error' : 'default'"
              @change="(value: string) => emit('change', field.key, value)"
            />
            <DatePicker
              v-else-if="isDate(field)"
              :value="field.value"
              :disabled="field.readonly"
              :placeholder="field.placeholder || copy.datePlaceholder"
              clearable
              :status="field.error ? 'error' : 'default'"
              @change="(value: string) => emit('change', field.key, value ?? '')"
            />
            <Input
              v-else
              :disabled="field.readonly"
              :type="singleLineType(field)"
              :value="field.value"
              :placeholder="field.placeholder ?? ''"
              clearable
              :status="field.error ? 'error' : 'default'"
              @change="
                (value: string | number) =>
                  emit(
                    'change',
                    field.key,
                    value === null || value === undefined ? '' : String(value),
                  )
              "
            />
            <span
              v-if="field.error || field.hint"
              class="tds-form-tips"
              :class="{ 'is-error': field.error }"
            >
              {{ field.error || field.hint }}
            </span>
          </div>
          <div
            v-else-if="field.type === 'select' && !field.search && !field.multiple"
            class="tds-form-field"
            :class="{ 'is-wide': field.wide }"
          >
            <span class="tds-form-label">{{ field.label }}</span>
            <Select
              :value="field.value"
              :disabled="field.readonly"
              :options="field.options"
              :placeholder="field.placeholder ?? copy.selectPlaceholder"
              clearable
              filterable
              :status="field.error ? 'error' : 'default'"
              @change="(value: unknown) => emit('change', field.key, value ? String(value) : '')"
            />
            <span
              v-if="field.error || field.hint"
              class="tds-form-tips"
              :class="{ 'is-error': field.error }"
            >
              {{ field.error || field.hint }}
            </span>
          </div>
          <SearchSelect
            v-else-if="field.type === 'select' && (field.search || field.multiple)"
            :label="field.label"
            :value="field.value"
            :options="field.options"
            :search="field.search"
            :multiple="field.multiple"
            :placeholder="field.placeholder"
            :hint="field.hint"
            :error="field.error"
            :readonly="field.readonly"
            @pick="(value: string) => emit('change', field.key, value)"
          />
          <AttachmentField
            v-else-if="field.type === 'attachment'"
            :field="field"
            @change="(key: string, value: string) => emit('change', key, value)"
          />
          <TagPicker
            v-else
            :label="field.label"
            :disabled="field.readonly"
            :options="field.options"
            :selected="field.value"
            :text="field.text"
            :error="field.error"
            @pick="(value: string) => emit('change', field.key, value)"
          />
        </template>
      </div>
    </div>

    <div class="tds-form-actions">
      <Button theme="primary" :loading="props.submitting" @click="emit('submit')">
        {{ props.submitLabel }}
      </Button>
      <Button v-if="props.cancelLabel" theme="default" variant="outline" @click="emit('cancel')">
        {{ props.cancelLabel }}
      </Button>
      <Button
        v-if="props.secondary"
        theme="warning"
        variant="outline"
        :disabled="props.submitting"
        @click="emit('secondary')"
      >
        {{ props.secondary.label }}
      </Button>
      <span v-if="props.secondary?.note" class="tds-hint">{{ props.secondary.note }}</span>
      <span v-if="props.hint" class="tds-hint">{{ props.hint }}</span>
    </div>
  </div>
</template>
