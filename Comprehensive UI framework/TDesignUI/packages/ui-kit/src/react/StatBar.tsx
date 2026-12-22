import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { StatItem } from '../contract';
import { interpolatedText, nextDisplay } from '../count-up';

export interface StatBarProps {
  items: readonly StatItem[];
  /** 当前生效的状态筛选值：与某一格的 statusKey 相同就点亮那一格 */
  activeKey?: string;
  /** 点了某一格（带 statusKey 的那种）；选哪个状态由调用方决定 */
  onSelect?: (statusKey: string) => void;
}

const DURATION = 260;

function sameText(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((text, index) => text === right[index]);
}

// 概览条：一行若干块「小标题 + 大数字」，主题色由标签前那颗小圆点点出来。
// 数字会补间：数据从接口回来时从 0 滚上去，之后筛选变了就从旧值滚到新值。
// 带 statusKey 的格子可以点：点它等于把状态筛选设成这个值，正在生效的那格常亮
export function StatBar({ items, activeKey, onSelect }: StatBarProps): ReactNode {
  // 每一格当前显示到哪：首帧直接是终值，不在首屏先跳一下再动
  const [shown, setShown] = useState<string[]>(() => items.map((item) => String(item.value)));
  // 显示的镜像：effect 里要读「此刻显示到哪」，但不能把它写进依赖，否则每帧重排动画
  const shownRef = useRef<string[]>(shown);

  useEffect(() => {
    const commit = (list: string[]): void => {
      shownRef.current = list;
      setShown((last) => (sameText(last, list) ? last : list));
    };
    // 从「当前显示到哪」接着走，而不是从上一个 prop：中途被打断时不会跳回去
    const from = shownRef.current.slice();
    // 加载中的「—」不顶掉手里的数字，等真值回来再滚（见 nextDisplay 的注释）
    const target = items.map((item, index) => nextDisplay(from[index] ?? '', item.value));
    // 系统里关掉动效的人直接看结果；前后一样也不必跑一帧
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const unchanged = target.every((text, index) => from[index] === text);
    if (reduced || unchanged || typeof requestAnimationFrame !== 'function') {
      commit(target);
      return;
    }
    // 先把这一帧钉在起点上再排下一帧：否则会先露出一次终值再往回跳
    commit(target.map((text, index) => interpolatedText(from[index] ?? 0, text, 0)));
    const start = performance.now();
    let frame = requestAnimationFrame(function tick() {
      // 进度用 performance.now() 自己算，不信回调参数：有些环境给的时钟原点不一样
      const progress = Math.min(1, (performance.now() - start) / DURATION);
      commit(target.map((text, index) => interpolatedText(from[index] ?? 0, text, progress)));
      frame = progress < 1 ? requestAnimationFrame(tick) : 0;
    });
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [items]);

  return (
    <div className="tds-statbar" data-has-active={activeKey ? 'true' : undefined}>
      {items.map((item, index) => (
        <div
          key={item.key}
          className="tds-stat"
          data-theme={item.theme ?? 'default'}
          data-variant={item.variant ?? 'light'}
          data-clickable={item.statusKey ? 'true' : undefined}
          data-active={item.statusKey && item.statusKey === activeKey ? 'true' : undefined}
          role={item.statusKey ? 'button' : undefined}
          tabIndex={item.statusKey ? 0 : undefined}
          aria-pressed={item.statusKey ? item.statusKey === activeKey : undefined}
          onClick={() => {
            if (item.statusKey) onSelect?.(item.statusKey);
          }}
          onKeyDown={(event) => {
            if (!item.statusKey) return;
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            onSelect?.(item.statusKey);
          }}
        >
          <span className="tds-stat-label">{item.label}</span>
          {/* 单位前留一个空格：JSX 会把行首空白压掉，这里用 {' '} 显式给出来 */}
          <span className="tds-stat-value">
            {shown[index] ?? item.value}
            {item.unit ? <span className="tds-stat-unit"> {item.unit}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}
