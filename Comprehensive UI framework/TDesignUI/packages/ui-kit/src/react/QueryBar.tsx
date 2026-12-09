import type { ReactNode } from 'react';
import { Button, Input } from 'tdesign-react';
import type { QueryBarHandlers, QueryBarProps } from '../contract';
import { TagPicker } from './TagPicker';

export type { QueryBarHandlers, QueryBarProps } from '../contract';

// 查询区：字段全部由契约描述（输入框 / 标签），这个组件只管把值回传，不认识业务
export function QueryBar({
  fields,
  resetLabel,
  onChange,
  onReset,
}: QueryBarProps & QueryBarHandlers): ReactNode {
  return (
    <div className="tds-query">
      {fields.map((field) =>
        field.type === 'input' ? (
          <Input
            key={field.key}
            value={field.value}
            placeholder={field.placeholder}
            clearable
            onChange={(value) => onChange(field.key, String(value))}
          />
        ) : (
          <TagPicker
            key={field.key}
            label={field.label}
            options={field.options}
            selected={field.value}
            text={field.text}
            multiple={field.multiple}
            allValue={field.allValue}
            labelClass="tds-filter-label"
            inline
            onPick={(value) => onChange(field.key, value)}
          />
        ),
      )}

      {resetLabel ? (
        <div className="tds-query-actions">
          <Button size="small" variant="outline" onClick={() => onReset?.()}>
            {resetLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
