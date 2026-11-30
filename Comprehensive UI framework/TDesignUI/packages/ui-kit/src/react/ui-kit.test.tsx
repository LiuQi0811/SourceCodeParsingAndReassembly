import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { themeStore } from '@tdesignui/shared';
import { PageHero } from './PageHero';
import { StatBar } from './StatBar';
import { TagPicker } from './TagPicker';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { ErrorBoundary } from './ErrorBoundary';
import { AppShell } from './AppShell';

afterEach(() => {
  cleanup();
  themeStore.set('light');
});

describe('PageHero', () => {
  it('渲染标题，没有副标题就不留空行', () => {
    const { container } = render(<PageHero title="应用列表" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('应用列表');
    expect(container.querySelector('p')).toBeNull();
  });

  it('align=center 换成居中样式，副标题照常显示', () => {
    const { container } = render(<PageHero title="欢迎" subtitle="从这里开始" align="center" />);
    expect(container.firstElementChild?.className).toContain('tds-hero');
    expect(screen.getByText('从这里开始')).toBeTruthy();
  });
});

describe('StatBar', () => {
  it('每一项都渲染成「标签 + 数字」的块', () => {
    const { container } = render(
      <StatBar
        items={[
          { key: 'total', label: '共', value: '6 张', theme: 'primary' },
          { key: 'overdue', label: '逾期', value: '2 张', theme: 'danger' },
        ]}
      />,
    );
    const blocks = container.querySelectorAll('.tds-stat');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.querySelector('.tds-stat-label')?.textContent).toBe('共');
    expect(blocks[0]?.querySelector('.tds-stat-value')?.textContent).toBe('6 张');
    expect(blocks[1]?.getAttribute('data-theme')).toBe('danger');
  });

  it('variant 落在 data 属性上，样式由 CSS 读属性决定', () => {
    const { container } = render(
      <StatBar items={[{ key: 'matched', label: '匹配', value: 8, variant: 'outline' }]} />,
    );
    const block = container.querySelector('.tds-stat');
    expect(block?.getAttribute('data-theme')).toBe('default');
    expect(block?.getAttribute('data-variant')).toBe('outline');
  });
});

describe('TagPicker', () => {
  it('渲染选项文案并把点击值回传', () => {
    const picked: string[] = [];
    render(
      <TagPicker
        label="状态"
        options={['all', 'paid']}
        selected="all"
        onPick={(value) => picked.push(value)}
      />,
    );
    expect(screen.getByText('all')).toBeTruthy();
    fireEvent.click(screen.getByText('paid'));
    expect(picked).toEqual(['paid']);
  });

  it('text 负责显示文案，error 才显示红字，inline 才加一行类名', () => {
    render(
      <TagPicker
        label="状态"
        options={['paid']}
        selected="paid"
        text={() => '已收款'}
        error="必须选一个"
        inline
        onPick={() => undefined}
      />,
    );
    expect(screen.getByText('已收款')).toBeTruthy();
    expect(screen.getByText('必须选一个')).toBeTruthy();
    expect(document.querySelector('.tds-field--inline')).not.toBeNull();
  });
});

describe('EmptyState', () => {
  it('把说明文案透给 TDesign 的 Empty', () => {
    render(<EmptyState description="没有已逾期的账单" />);
    expect(screen.getByText('没有已逾期的账单')).toBeTruthy();
  });
});

describe('ErrorState', () => {
  it('默认标题与说明都在，没有 detail 与 action 就不渲染那两块', () => {
    const { container } = render(<ErrorState />);
    expect(screen.getByText('这一页没能渲染出来')).toBeTruthy();
    expect(container.querySelector('.tds-error-detail')).toBeNull();
    expect(container.querySelector('.tds-error-actions')).toBeNull();
  });

  it('detail 原样展示，按钮点了回传 onAction', () => {
    const calls: number[] = [];
    const { container } = render(
      <ErrorState
        title="页面不存在"
        detail="at Foo.tsx:3"
        actionLabel="回到首页"
        onAction={() => calls.push(1)}
      />,
    );
    expect(container.querySelector('.tds-error-detail')?.textContent).toBe('at Foo.tsx:3');
    fireEvent.click(screen.getByText('回到首页'));
    expect(calls).toHaveLength(1);
  });
});

describe('ErrorBoundary', () => {
  const makeFlaky = () => {
    const state = { broken: true };
    function Flaky() {
      if (state.broken) throw new Error('账单页面炸了');
      return <div>正常内容</div>;
    }
    return { state, Flaky };
  };

  it('子树渲染抛错时换成兜底页，detail 里带原始信息', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { Flaky } = makeFlaky();
    const { container } = render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    );
    expect(container.querySelector('.tds-error')).not.toBeNull();
    expect(container.textContent).toContain('账单页面炸了');
    spy.mockRestore();
  });

  it('点重试重新挂载子树：错误消失后能恢复正常内容', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { state, Flaky } = makeFlaky();
    const { container } = render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    );
    state.broken = false;
    fireEvent.click(screen.getByText('重试'));
    expect(container.querySelector('.tds-error')).toBeNull();
    expect(container.textContent).toContain('正常内容');
    spy.mockRestore();
  });
});

describe('AppShell', () => {
  it('品牌、导航、徽标、页脚都按 props 渲染', () => {
    const { container } = render(
      <AppShell
        product="账单中心"
        stackLabel="React 版"
        hint="骨架由 gen:app 生成"
        nav={<a>账单</a>}
      >
        <div className="page">内容</div>
      </AppShell>,
    );
    expect(container.querySelector('.tds-brand')?.textContent).toBe('账单中心');
    expect(container.querySelector('.tds-links')?.textContent).toBe('账单');
    expect(container.querySelector('.tds-badge')?.textContent).toBe('React 版');
    expect(container.querySelector('.tds-hint')?.textContent).toContain('骨架由 gen:app 生成');
    expect(container.querySelector('.page')).not.toBeNull();
  });

  it('没传 stackLabel / hint 时不渲染徽标与页脚', () => {
    const { container } = render(<AppShell product="极简">内容</AppShell>);
    expect(container.querySelector('.tds-badge')).toBeNull();
    expect(container.querySelector('.tds-footer')).toBeNull();
  });

  it('主题单例一变，文案与 html 属性一起变', () => {
    render(<AppShell product="主题">内容</AppShell>);
    act(() => themeStore.set('dark'));
    expect(screen.getByText('深色')).toBeTruthy();
    expect(document.documentElement.getAttribute('theme-mode')).toBe('dark');
  });

  it('点开关切到深色', () => {
    const { container } = render(<AppShell product="主题">内容</AppShell>);
    const toggle = container.querySelector('.t-switch') as HTMLElement;
    fireEvent.click(toggle);
    expect(themeStore.get()).toBe('dark');
    expect(screen.getByText('深色')).toBeTruthy();
  });
});
