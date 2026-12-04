import type { ReactNode } from 'react';
import { Space, Tag } from 'tdesign-react';

export interface TagPickerProps {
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
  onPick: (value: string) => void;
}

export function TagPicker({
  label,
  options,
  selected,
  text,
  error,
  labelClass,
  inline,
  disabled,
  onPick,
}: TagPickerProps): ReactNode {
  return (
    <div className={`tds-field${inline ? ' tds-field--inline' : ''}`}>
      <span className={labelClass ?? 'tds-field-label'}>{label}</span>
      <Space align="center" size={8} breakLine>
        {options.map((item) => (
          <Tag
            key={item}
            className={`tds-pickable${disabled ? ' is-disabled' : ''}`}
            theme={selected === item ? 'primary' : 'default'}
            variant={selected === item ? 'light' : 'outline'}
            onClick={() => {
              if (disabled) return;
              onPick(item);
            }}
          >
            {text ? text(item) : item}
          </Tag>
        ))}
      </Space>
      {error ? <span className="tds-field-error">{error}</span> : null}
    </div>
  );
}
