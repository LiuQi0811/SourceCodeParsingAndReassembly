import type { ReactNode } from 'react';
import type { StatItem } from '../contract';

export interface StatBarProps {
  items: readonly StatItem[];
}

// 概览条：一行若干块「小标题 + 大数字」，主题色由左边框和数字色点出来
export function StatBar({ items }: StatBarProps): ReactNode {
  return (
    <div className="tds-statbar">
      {items.map((item) => (
        <div
          key={item.key}
          className="tds-stat"
          data-theme={item.theme ?? 'default'}
          data-variant={item.variant ?? 'light'}
        >
          <span className="tds-stat-label">{item.label}</span>
          <span className="tds-stat-value">{item.value}</span>
        </div>
      ))}
    </div>
  );
}
