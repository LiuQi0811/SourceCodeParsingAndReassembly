import type { ReactNode } from 'react';
import { Space, Tag } from 'tdesign-react';
import type { StatItem } from '../contract';

export interface StatBarProps {
  items: readonly StatItem[];
}

export function StatBar({ items }: StatBarProps): ReactNode {
  return (
    <Space align="center" size={16} breakLine>
      {items.map((item) => (
        <Tag key={item.key} theme={item.theme ?? 'default'} variant={item.variant ?? 'light'}>
          {item.label} {item.value}
        </Tag>
      ))}
    </Space>
  );
}
