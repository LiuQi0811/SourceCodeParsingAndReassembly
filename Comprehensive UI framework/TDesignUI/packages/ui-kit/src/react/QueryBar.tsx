import type { ReactNode } from 'react';
import { Button, DatePicker, Input } from 'tdesign-react';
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
        ) : field.type === 'range' ? (
          <div key={field.key} className="tds-query-range">
            <span className="tds-filter-label">{field.label}</span>
            {/* 日期也走 Input 的话两端都不认（TDesign 的 Input 不收 date），跟表单一个处理：起止各一个 DatePicker */}
            {field.inputType === 'date' ? (
              <>
                <DatePicker
                  value={field.from}
                  placeholder={field.placeholder?.from ?? '起'}
                  clearable
                  onChange={(value) =>
                    onChange(field.fromKey, value && !Array.isArray(value) ? String(value) : '')
                  }
                />
                <span className="tds-query-range-sep">–</span>
                <DatePicker
                  value={field.to}
                  placeholder={field.placeholder?.to ?? '止'}
                  clearable
                  onChange={(value) =>
                    onChange(field.toKey, value && !Array.isArray(value) ? String(value) : '')
                  }
                />
              </>
            ) : (
              <>
                <Input
                  value={field.from}
                  type="number"
                  placeholder={field.placeholder?.from}
                  clearable
                  onChange={(value) => onChange(field.fromKey, String(value))}
                />
                <span className="tds-query-range-sep">–</span>
                <Input
                  value={field.to}
                  type="number"
                  placeholder={field.placeholder?.to}
                  clearable
                  onChange={(value) => onChange(field.toKey, String(value))}
                />
              </>
            )}
          </div>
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
