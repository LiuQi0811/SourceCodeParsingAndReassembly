import type { ReactNode } from 'react';

export interface PageHeroProps {
  title: string;
  subtitle?: string;
  /** left：列表 / 表单页用；center：欢迎页用 */
  align?: 'left' | 'center';
}

export function PageHero({ title, subtitle, align = 'left' }: PageHeroProps): ReactNode {
  return (
    <header className={align === 'center' ? 'tds-hero' : 'tds-hero--left'}>
      <h1>{title}</h1>
      {subtitle ? <p>{subtitle}</p> : null}
    </header>
  );
}
