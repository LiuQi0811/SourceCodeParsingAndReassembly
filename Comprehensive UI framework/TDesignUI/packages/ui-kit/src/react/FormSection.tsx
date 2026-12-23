import type { ReactNode } from 'react';
import { Alert, Button, DatePicker, Input, Select, Textarea } from 'tdesign-react';
import type {
  FormField,
  FormInputField,
  FormSectionGroup,
  FormSectionHandlers,
  FormSectionProps,
} from '../contract';
import { mergeFormSectionTexts } from '../texts';
import { AttachmentField } from './AttachmentField';
import { TagPicker } from './TagPicker';
import { SearchSelect } from './SearchSelect';

export type { FormField, FormSectionHandlers, FormSectionProps } from '../contract';

/** textarea 走 TDesign 的多行组件，它没有 label / tips 属性，自己补一层 */
const isTextarea = (
  field: FormSectionProps['fields'][number],
): field is FormInputField & { inputType: 'textarea' } =>
  field.type === 'input' && field.inputType === 'textarea';

/** 日期没走 Input（TDesign 的 Input 不收 date），单拎出来渲染 DatePicker */
const isDate = (
  field: FormSectionProps['fields'][number],
): field is FormInputField & { inputType: 'date' } =>
  field.type === 'input' && field.inputType === 'date';

const singleLineType = (field: FormInputField): 'text' | 'password' | 'number' =>
  field.inputType === 'password' || field.inputType === 'number' ? field.inputType : 'text';

/*
 * 表单区：字段全部由契约描述（输入框 / 长文本 / 标签），错误与提示文案由调用方算。
 * 页面只声明「有哪些字段、错误是什么」，不再重复写标签、tips、按钮排布。
 * error 是本层的整段提示（比如保存失败），字段级错误仍走 field.error。
 * sections 给了就分段渲染，标题为空的一段不带标题（等于平铺）。
 */
export function FormSection({
  fields,
  sections,
  submitLabel = '保存',
  cancelLabel = '取消',
  hint,
  error,
  submitting = false,
  secondary,
  columns = 1,
  texts,
  onChange,
  onSubmit,
  onCancel,
  onSecondary,
}: FormSectionProps & FormSectionHandlers): ReactNode {
  /** 自带文案：字段没写 placeholder 时用，页面切语言就跟着换 */
  const copy = mergeFormSectionTexts(texts);
  /** 没给分段就退回一段无标题的「整段」——渲染路径只有一条，不写两套 JSX */
  const groups: readonly FormSectionGroup[] =
    sections && sections.length > 0 ? sections : [{ title: '', fields }];

  const renderField = (field: FormField): ReactNode => {
    // 单行输入 / 日期 / 多行文本 / 静态下拉：标签提到框外上方，框内只剩占位提示，
    // 否则一填内容字段名就被盖住了
    if (field.type === 'input') {
      const wide = isTextarea(field) || field.wide === true;
      return (
        <div key={field.key} className={`tds-form-field${wide ? ' is-wide' : ''}`}>
          <span className="tds-form-label">{field.label}</span>
          {isTextarea(field) ? (
            <Textarea
              value={field.value}
              disabled={field.readonly}
              placeholder={field.placeholder}
              autosize={{ minRows: 3, maxRows: 6 }}
              status={field.error ? 'error' : 'default'}
              onChange={(value) => onChange(field.key, String(value))}
            />
          ) : isDate(field) ? (
            <DatePicker
              value={field.value}
              disabled={field.readonly}
              placeholder={field.placeholder || copy.datePlaceholder}
              clearable
              status={field.error ? 'error' : 'default'}
              // 面板默认挂在弹层内部，坐标按文档算，会被滚动容器推到看不见的地方；
              // 挂到 body 上、z-index 抬到弹窗之上，点日期格才点得中
              popupProps={{ attach: 'body', zIndex: 6000 }}
              onChange={(value) => onChange(field.key, value ? String(value) : '')}
            />
          ) : (
            <Input
              type={singleLineType(field)}
              disabled={field.readonly}
              value={field.value}
              placeholder={field.placeholder}
              clearable
              status={field.error ? 'error' : 'default'}
              onChange={(value) => onChange(field.key, String(value))}
            />
          )}
          {field.error || field.hint ? (
            <span className={`tds-form-tips${field.error ? ' is-error' : ''}`}>
              {field.error || field.hint}
            </span>
          ) : null}
        </div>
      );
    }
    if (field.type === 'select' && !field.search && !field.multiple) {
      return (
        <div key={field.key} className={`tds-form-field${field.wide ? ' is-wide' : ''}`}>
          <span className="tds-form-label">{field.label}</span>
          <Select
            disabled={field.readonly}
            value={field.value}
            options={field.options.map((option) => ({ ...option }))}
            placeholder={field.placeholder ?? copy.selectPlaceholder}
            clearable
            filterable
            status={field.error ? 'error' : 'default'}
            onChange={(value) => onChange(field.key, value ? String(value) : '')}
          />
          {field.error || field.hint ? (
            <span className={`tds-form-tips${field.error ? ' is-error' : ''}`}>
              {field.error || field.hint}
            </span>
          ) : null}
        </div>
      );
    }
    return field.type === 'select' ? (
      <SearchSelect
        key={field.key}
        label={field.label}
        value={field.value}
        options={field.options}
        search={field.search}
        multiple={field.multiple}
        placeholder={field.placeholder}
        hint={field.hint}
        error={field.error}
        readonly={field.readonly}
        onPick={(value) => onChange(field.key, value)}
      />
    ) : field.type === 'attachment' ? (
      <AttachmentField key={field.key} field={field} onChange={onChange} />
    ) : (
      <TagPicker
        key={field.key}
        label={field.label}
        options={field.options}
        selected={field.value}
        text={field.text}
        error={field.error}
        disabled={field.readonly}
        onPick={(value) => onChange(field.key, value)}
      />
    );
  };

  return (
    <div className="tds-form">
      {error ? <Alert theme="error" message={error} /> : null}
      {groups.map((group, index) => (
        <div key={`${index}-${group.title}`} className="tds-form-group">
          {group.title ? <span className="tds-form-group-title">{group.title}</span> : null}
          <div className={`tds-form-fields${columns === 2 ? ' tds-form-fields--grid' : ''}`}>
            {group.fields.map(renderField)}
          </div>
        </div>
      ))}

      <div className="tds-form-actions">
        <Button theme="primary" loading={submitting} onClick={() => onSubmit?.()}>
          {submitLabel}
        </Button>
        {cancelLabel ? (
          <Button theme="default" variant="outline" onClick={() => onCancel?.()}>
            {cancelLabel}
          </Button>
        ) : null}
        {secondary ? (
          <Button
            theme="warning"
            variant="outline"
            disabled={submitting}
            onClick={() => onSecondary?.()}
          >
            {secondary.label}
          </Button>
        ) : null}
        {secondary?.note ? <span className="tds-hint">{secondary.note}</span> : null}
        {hint ? <span className="tds-hint">{hint}</span> : null}
      </div>
    </div>
  );
}
