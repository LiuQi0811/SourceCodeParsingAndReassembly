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
          {/* 单位前留一个空格：JSX 会把行首空白压掉，这里用 {' '} 显式给出来 */}
          <span className="tds-stat-value">
            {item.value}
            {item.unit ? <span className="tds-stat-unit"> {item.unit}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}
