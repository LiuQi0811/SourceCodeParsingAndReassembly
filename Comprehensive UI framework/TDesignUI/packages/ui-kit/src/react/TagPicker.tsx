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
  /** 多选：点一下加上，再点一下去掉；回传值始终是逗号串 */
  multiple?: boolean;
  /** 多选时代表「全部」的那个值，点它等于清空；不传按 'all' */
  allValue?: string;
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
  multiple,
  allValue,
  onPick,
}: TagPickerProps): ReactNode {
  const all = allValue ?? 'all';
  // 多选的值是逗号串：`active,paused`。空串 / 只有 all 都等于「全部没选」
  const picked = (selected ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '' && item !== all);

  const isActive = (option: string): boolean => {
    if (!multiple) return selected === option;
    if (option === all) return picked.length === 0;
    return picked.includes(option);
  };

  const pick = (option: string) => {
    if (disabled) return;
    if (!multiple) {
      onPick(option);
      return;
    }
    if (option === all) {
      onPick(all);
      return;
    }
    const next = picked.includes(option)
      ? picked.filter((item) => item !== option)
      : [...picked, option];
    onPick(next.length === 0 ? all : next.join(','));
  };

  return (
    <div className={`tds-field${inline ? ' tds-field--inline' : ''}`}>
      <span className={labelClass ?? 'tds-field-label'}>{label}</span>
      {/* 筛选区的一排选项做成 ColorOS 那种分段控件：一条灰底轨道，选中项是浮在上面的白片。
          轨道就是这层 Space 本身，不额外包 DOM；间距收到 2px，白片之间才贴得紧 */}
      <Space
        align="center"
        size={inline ? 2 : 8}
        breakLine
        className={inline ? 'tds-seg' : undefined}
      >
        {options.map((item, index) => (
          <Tag
            // 值里可能有空串（「不限」这种占位选项），光拿值当 key 会撞成同一个
            key={`${index}:${item}`}
            className={`tds-pickable${disabled ? ' is-disabled' : ''}`}
            theme={isActive(item) ? 'primary' : 'default'}
            variant={isActive(item) ? 'light' : 'outline'}
            onClick={() => pick(item)}
          >
            {text ? text(item) : item}
          </Tag>
        ))}
      </Space>
      {error ? <span className="tds-field-error">{error}</span> : null}
    </div>
  );
}
