import type { ReactNode } from 'react';
import { Tag } from 'tdesign-react';
import type { HeroBadge, HeroFact, HeroMeta } from '../contract';

export interface PageHeroProps {
  title: string;
  subtitle?: string;
  /** left：列表 / 表单页用；center：欢迎页用 */
  align?: 'left' | 'center';
  /** 标题旁的一枚胶囊（详情页的状态） */
  badge?: HeroBadge;
  /** 标题下的一排关键事实（工时 · 截止日期这类数字） */
  facts?: readonly HeroFact[];
  /** 标题下方的一行元信息（编号 · 更新时间） */
  meta?: readonly HeroMeta[];
}

// 页头：大标题 + 一句副标题。badge / facts / meta 都是可选的 ——
// 详情页用它们放「状态胶囊」「关键事实」「编号 · 更新时间」，列表页不传就是干净的一段标题
export function PageHero({
  title,
  subtitle,
  align = 'left',
  badge,
  facts,
  meta,
}: PageHeroProps): ReactNode {
  return (
    <header className={align === 'center' ? 'tds-hero' : 'tds-hero--left'}>
      <div className="tds-hero-line">
        <h1>{title}</h1>
        {badge ? (
          <Tag className="tds-hero-badge tds-pill" theme={badge.theme ?? 'default'} variant="light">
            {badge.label}
          </Tag>
        ) : null}
      </div>
      {subtitle ? <p>{subtitle}</p> : null}
      {facts && facts.length > 0 ? (
        <ul className="tds-hero-facts">
          {facts.map((fact) => (
            <li key={fact.label}>
              <span className="tds-hero-fact-label">{fact.label}</span>
              <span className="tds-hero-fact-value">{fact.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {meta && meta.length > 0 ? (
        <ul className="tds-hero-meta">
          {meta.map((entry) => (
            <li key={entry.label}>
              <span className="tds-hero-meta-label">{entry.label}</span>
              <span className="tds-hero-meta-value">{entry.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </header>
  );
}
