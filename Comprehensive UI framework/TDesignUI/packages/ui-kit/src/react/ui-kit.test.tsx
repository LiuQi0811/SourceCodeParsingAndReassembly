import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { parseAttachments, serializeAttachments, themeStore } from '@tdesignui/shared';
import { PageHero } from './PageHero';
import { StatBar } from './StatBar';
import { TagPicker } from './TagPicker';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { ErrorBoundary } from './ErrorBoundary';
import { AppShell } from './AppShell';
import { QueryBar } from './QueryBar';
import { SavedViews } from './SavedViews';
import { RelatedList } from './RelatedList';
import { BatchHistoryDrawer } from './BatchHistoryDrawer';
import { ConflictNotice } from './ConflictNotice';
import { ListPage } from './ListPage';
import { FormSection } from './FormSection';
import { DetailPage } from './DetailPage';
import { AttachmentField } from './AttachmentField';
import type { FormField, ListAction, ListColumn, QueryField } from '../contract';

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

  it('数字会补间：先落在起点，再落到新值，单位跟着新值走', async () => {
    const { container, rerender } = render(
      <StatBar items={[{ key: 'total', label: '共', value: '6 张' }]} />,
    );
    const value = (): string | null | undefined =>
      container.querySelector('.tds-stat-value')?.textContent;
    expect(value()).toBe('6 张');
    rerender(<StatBar items={[{ key: 'total', label: '共', value: '14 个工单' }]} />);
    // 起点这一帧就该换成新值那一边的单位，不能「6 张 → 14 个工单」混着
    expect(value()).toBe('6 个工单');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(value()).toBe('14 个工单');
  });

  it('加载中的「—」不把数字抹掉：先留着旧值，真值回来再滚过去', async () => {
    const { container, rerender } = render(
      <StatBar items={[{ key: 'total', label: '共', value: '6' }]} />,
    );
    const value = (): string | null | undefined =>
      container.querySelector('.tds-stat-value')?.textContent;
    rerender(<StatBar items={[{ key: 'total', label: '共', value: '—' }]} />);
    expect(value()).toBe('6');
    rerender(<StatBar items={[{ key: 'total', label: '共', value: '4' }]} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(value()).toBe('4');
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

  it('多选：点一下加上、再点一下去掉，回传逗号串；点「全部」清空', () => {
    const picked: string[] = [];
    render(
      <TagPicker
        label="状态"
        options={['all', 'active', 'paused']}
        selected="active,paused"
        multiple
        onPick={(value) => picked.push(value)}
      />,
    );
    // 两个选中值都是 primary，未选的是描边
    const classes = Array.from(document.querySelectorAll('.tds-pickable')).map(
      (tag) => tag.className,
    );
    expect(classes[0]).toContain('default');
    expect(classes[1]).toContain('primary');
    expect(classes[2]).toContain('primary');
    fireEvent.click(screen.getByText('paused'));
    expect(picked).toEqual(['active']);

    // 去掉最后一个选中值就回到「全部」
    cleanup();
    render(
      <TagPicker
        label="状态"
        options={['all', 'paused']}
        selected="paused"
        multiple
        onPick={(value) => picked.push(value)}
      />,
    );
    fireEvent.click(screen.getByText('paused'));
    expect(picked).toEqual(['active', 'all']);
    // 「全部」不是普通选项：它只负责清空
    fireEvent.click(screen.getByText('all'));
    expect(picked).toEqual(['active', 'all', 'all']);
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

  it('传了 user 才显示用户名与退出按钮，点了回调 onLogout', () => {
    const { container, rerender } = render(<AppShell product="登录态">内容</AppShell>);
    expect(container.querySelector('.tds-user')).toBeNull();

    const onLogout = vi.fn();
    rerender(
      <AppShell product="登录态" user="管理员" onLogout={onLogout}>
        内容
      </AppShell>,
    );
    expect(container.querySelector('.tds-user')?.textContent).toBe('管理员');
    fireEvent.click(screen.getByText('退出登录'));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('刷新权限按钮点了回调 onRefresh，刷新中换成「刷新中…」', () => {
    const onRefresh = vi.fn();
    const { container, rerender } = render(
      <AppShell product="登录态" user="工单编辑" onRefresh={onRefresh}>
        内容
      </AppShell>,
    );
    fireEvent.click(screen.getByText('刷新权限'));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <AppShell product="登录态" user="工单编辑" refreshing refreshNote="权限已更新 · 4 项">
        内容
      </AppShell>,
    );
    expect(screen.getByText('刷新中…')).toBeTruthy();
    expect(container.querySelector('.tds-nav-note')?.textContent).toBe('权限已更新 · 4 项');
  });

  it('传了 localeLabel 才有语言按钮，点了只回传意图', () => {
    const onToggleLocale = vi.fn();
    const { rerender } = render(<AppShell product="语言">内容</AppShell>);
    expect(screen.queryByText('中文')).toBeNull();

    rerender(
      <AppShell product="语言" localeLabel="中文" onToggleLocale={onToggleLocale}>
        内容
      </AppShell>,
    );
    fireEvent.click(screen.getByText('中文'));
    expect(onToggleLocale).toHaveBeenCalledTimes(1);
  });

  it('themeLabel 与 footerTheme 换掉默认的中文', () => {
    const { container } = render(
      <AppShell product="Shell" hint="scaffold" themeLabel="Light" footerTheme="Theme: Light">
        内容
      </AppShell>,
    );
    expect(container.querySelector('.tds-theme-label')?.textContent).toBe('Light');
    expect(container.querySelector('.tds-hint')?.textContent).toBe('Theme: Light · scaffold');
    // 壳上这一圈不该再冒出中文
    expect(container.querySelector('header')?.textContent).not.toMatch(/[\u4e00-\u9fa5]/);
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

describe('QueryBar', () => {
  const fields: QueryField[] = [
    { key: 'keyword', type: 'input', value: '', placeholder: '搜索应用' },
    {
      key: 'status',
      type: 'tags',
      label: '状态',
      options: ['all', 'paid'],
      value: 'all',
      text: (value) => (value === 'paid' ? '已收款' : '全部账单'),
    },
  ];

  it('输入框与标签按字段类型渲染', () => {
    const { container } = render(<QueryBar fields={fields} onChange={() => undefined} />);
    expect((container.querySelector('input') as HTMLInputElement).placeholder).toBe('搜索应用');
    expect(
      Array.from(container.querySelectorAll('.tds-pickable')).map((node) => node.textContent),
    ).toEqual(['全部账单', '已收款']);
  });

  it('点标签把字段 key 与值一起回传', () => {
    const calls: string[][] = [];
    render(<QueryBar fields={fields} onChange={(key, value) => calls.push([key, value])} />);
    fireEvent.click(screen.getByText('已收款'));
    expect(calls).toEqual([['status', 'paid']]);
  });

  it('没有 resetLabel 就不渲染重置按钮，传了才渲染并回调', () => {
    const plain = render(<QueryBar fields={fields} onChange={() => undefined} />);
    expect(plain.container.querySelector('.tds-query-actions')).toBeNull();
    plain.unmount();

    let resets = 0;
    render(
      <QueryBar
        fields={fields}
        resetLabel="重置条件"
        onChange={() => undefined}
        onReset={() => (resets += 1)}
      />,
    );
    fireEvent.click(screen.getByText('重置条件'));
    expect(resets).toBe(1);
  });

  it('区间字段渲染起止两个输入，改动按 fromKey / toKey 回传', () => {
    const rangeFields: QueryField[] = [
      ...fields,
      {
        key: 'amountFrom',
        type: 'range',
        label: '金额',
        fromKey: 'amountFrom',
        toKey: 'amountTo',
        from: '100',
        to: '',
        inputType: 'number',
        placeholder: { from: '起', to: '止' },
      },
    ];
    const calls: string[][] = [];
    const { container } = render(
      <QueryBar fields={rangeFields} onChange={(key, value) => calls.push([key, value])} />,
    );
    const range = container.querySelector('.tds-query-range') as HTMLElement;
    expect(range.querySelector('.tds-filter-label')?.textContent).toBe('金额');
    const inputs = Array.from(range.querySelectorAll('input')) as HTMLInputElement[];
    expect(inputs).toHaveLength(2);
    expect(inputs[0]!.value).toBe('100');
    expect(inputs[0]!.placeholder).toBe('起');

    fireEvent.change(inputs[1]!, { target: { value: '500' } });
    expect(calls).toEqual([['amountTo', '500']]);
  });

  it('日期区间换成两个日期选择器（TDesign 的 Input 不收 date）', () => {
    const fieldsWithDate: QueryField[] = [
      {
        key: 'dayFrom',
        type: 'range',
        label: '日期',
        fromKey: 'dayFrom',
        toKey: 'dayTo',
        from: '2026-01-01',
        to: '',
        inputType: 'date',
        placeholder: { from: '起', to: '止' },
      },
    ];
    const { container } = render(<QueryBar fields={fieldsWithDate} onChange={() => {}} />);
    const range = container.querySelector('.tds-query-range') as HTMLElement;
    expect(range.querySelectorAll('.t-date-picker')).toHaveLength(2);
    expect(range.querySelectorAll('input[type="number"]')).toHaveLength(0);
  });
});

describe('ListPage', () => {
  interface Row {
    id: string;
    title: string;
    amount: number;
    status: 'paid' | 'pending';
  }

  const rows: Row[] = [
    { id: 'B-1', title: '三月服务费', amount: 128000, status: 'paid' },
    { id: 'B-2', title: '数据订阅', amount: 960000, status: 'pending' },
  ];
  const columns: ListColumn<Row>[] = [
    { key: 'title', label: '账单' },
    { key: 'amount', label: '金额', align: 'right', text: (row) => `¥${row.amount}` },
    {
      key: 'status',
      label: '状态',
      tag: (row) => ({
        text: row.status === 'paid' ? '已收' : '待收',
        theme: row.status === 'paid' ? 'success' : 'warning',
      }),
    },
  ];
  const baseProps = {
    title: '账单中心',
    listTitle: '账单',
    columns,
    rows,
    rowKey: (row: Row) => row.id,
  };

  /** 就地改一格：只给状态列挂上 inlineEdit，别的列照旧 */
  const editableColumns: ListColumn<Row>[] = columns.map((column) =>
    column.key === 'status'
      ? {
          ...column,
          inlineEdit: {
            type: 'select' as const,
            options: [
              { value: 'paid', label: '已收' },
              { value: 'pending', label: '待收' },
            ],
            valueOf: (row: Row) => row.status,
          },
        }
      : column,
  );

  it('可改的那一格渲染成可点按钮，点一下交出这一行与列 key', () => {
    const onCellEdit = vi.fn();
    const { container, unmount } = render(
      <ListPage {...baseProps} columns={editableColumns} onCellEdit={onCellEdit} />,
    );
    // 没挂 inlineEdit 的列不长按钮：整张表处处可点，反而没人敢动
    expect(
      container
        .querySelectorAll('tbody tr')[0]!
        .querySelectorAll('td')[0]!
        .querySelector('button.tds-cell-editable'),
    ).toBeNull();
    const button = container
      .querySelectorAll('tbody tr')[0]!
      .querySelectorAll('td')[2]!
      .querySelector<HTMLButtonElement>('button.tds-cell-editable');
    expect(button?.title).toBe('点一下就地改这一格');
    button?.click();
    expect(onCellEdit).toHaveBeenCalledWith(rows[0], 'status');
    unmount();
  });

  it('编辑那一格换成下拉：候选来自列定义，改了值就交 cellCommit', () => {
    const onCellCommit = vi.fn();
    const { container, unmount } = render(
      <ListPage
        {...baseProps}
        columns={editableColumns}
        cellEditing={{ rowKey: 'B-1', key: 'status' }}
        onCellCommit={onCellCommit}
      />,
    );
    const select = container
      .querySelectorAll('tbody tr')[0]!
      .querySelectorAll('td')[2]!
      .querySelector<HTMLSelectElement>('select.tds-cell-control');
    expect(select).not.toBeNull();
    expect([...select!.options].map((option) => option.text)).toEqual(['已收', '待收']);
    select!.value = 'pending';
    select!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onCellCommit).toHaveBeenCalledWith(rows[0], 'status', 'pending');
    unmount();
  });

  it('保存中控件禁用，失败的那一格带红边与原因', () => {
    const { container, unmount } = render(
      <ListPage
        {...baseProps}
        columns={editableColumns}
        cellEditing={{ rowKey: 'B-1', key: 'status' }}
        cellSaving
        // 同一行还挂着行级冲突：格子已经红边说清了，操作列不该再说第二遍
        conflictKeys={['B-1']}
        cellError={{ rowKey: 'B-1', key: 'status', message: '别人刚改过这条' }}
      />,
    );
    const holder = container
      .querySelectorAll('tbody tr')[0]!
      .querySelectorAll('td')[2]!
      .querySelector<HTMLElement>('.tds-cell-editing');
    expect(holder?.className).toContain('is-error');
    expect(holder?.title).toBe('别人刚改过这条');
    expect(holder?.querySelector('.tds-cell-dot')).not.toBeNull();
    expect(holder?.querySelector<HTMLSelectElement>('select')!.disabled).toBe(true);
    expect(container.querySelector('.tds-row-flag')).toBeNull();
    unmount();
  });

  it('scope：给了一行上下文才画盘，没给连壳都不留', () => {
    const { container } = render(
      <ListPage {...baseProps} scope={<span className="probe">只看「苏州蓝湾商贸」的工单</span>} />,
    );
    expect(container.querySelector('.tds-scope .probe')?.textContent).toBe(
      '只看「苏州蓝湾商贸」的工单',
    );

    const plain = render(<ListPage {...baseProps} />);
    expect(plain.container.querySelector('.tds-scope')).toBeNull();
  });

  it('自带文案可以整包换掉：计数、分页、操作列都按传进来的串填占位', () => {
    const { container } = render(
      <ListPage
        {...baseProps}
        actions={[{ key: 'markPaid', label: 'Mark paid' }]}
        total={24}
        page={2}
        selectable
        selectedKeys={['B-1']}
        batchActions={[{ key: 'remove', label: 'Delete' }]}
        texts={{
          selectedCount: '{n} selected',
          clearSelection: 'Clear',
          columnSettings: 'Columns · {visible}/{total}',
          moveUp: 'Up',
          moveDown: 'Down',
          columnReset: 'Reset',
          operations: 'Actions',
          pager: 'Page {page} / {pages} · {total} rows',
          conflict: 'Changed elsewhere',
        }}
      />,
    );

    expect(container.querySelector('summary')!.textContent).toBe('Columns · 3/3');
    expect(container.querySelector('.tds-batch-bar .tds-hint')!.textContent).toBe('1 selected');
    expect(container.querySelector('.tds-list-pager .tds-hint')!.textContent).toBe(
      'Page 2 / 3 · 24 rows',
    );
    const heads = Array.from(container.querySelectorAll('th')).map((th) => th.textContent);
    expect(heads.at(-1)).toBe('Actions');
    // 没传的键不跟着飞：列宽手柄还是原来那句
    expect(container.querySelector('.tds-col-resizer')!.getAttribute('title')).toBe('拖动调整列宽');
  });

  it('表头、单元格文案、标签与对齐都来自列定义', () => {
    const { container } = render(<ListPage {...baseProps} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('账单中心');
    expect(Array.from(container.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      '账单',
      '金额',
      '状态',
    ]);

    const firstRow = container.querySelectorAll('tbody tr')[0]!;
    const cells = firstRow.querySelectorAll('td');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(cells[0]?.textContent).toBe('三月服务费');
    expect(cells[1]?.textContent).toBe('¥128000');
    expect(cells[1]?.getAttribute('data-align')).toBe('right');
    expect(cells[2]?.querySelector('.t-tag')?.textContent).toBe('已收');
  });

  it('when 不满足的行不渲染按钮，点了回传 action 与整行', () => {
    const calls: string[] = [];
    const actions: ListAction<Row>[] = [
      { key: 'markPaid', label: '标记已收', when: (row) => row.status !== 'paid' },
    ];
    render(<ListPage {...baseProps} actions={actions} onAction={(key) => calls.push(key)} />);

    const buttons = screen.getAllByText('标记已收');
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(calls).toEqual(['markPaid']);
  });

  it('冲突行：只有 conflictKeys 命中的行标出来，操作列挂一句说明', () => {
    const actions: ListAction<Row>[] = [{ key: 'markPaid', label: '标记已收' }];
    const { container, unmount } = render(
      <ListPage {...baseProps} actions={actions} conflictKeys={['B-2']} />,
    );
    const trs = Array.from(container.querySelectorAll('tbody tr'));
    expect(trs.map((tr) => tr.classList.contains('is-conflict'))).toEqual([false, true]);
    expect(container.querySelectorAll('.tds-row-flag')).toHaveLength(1);
    expect(container.querySelector('.tds-row-flag')!.textContent).toBe('已被别人改过');
    unmount();

    // 不传就不标，列表与之前一模一样
    const plain = render(<ListPage {...baseProps} actions={actions} />);
    expect(plain.container.querySelectorAll('.tds-row-flag')).toHaveLength(0);
    expect(plain.container.querySelectorAll('tr.is-conflict')).toHaveLength(0);
  });

  it('保存中：savingKeys 命中的行挂 is-saving 与一句提示，不传就没有', () => {
    const actions: ListAction<Row>[] = [{ key: 'markPaid', label: '标记已收' }];
    const { container, unmount } = render(
      <ListPage {...baseProps} actions={actions} savingKeys={['B-1']} />,
    );
    const trs = Array.from(container.querySelectorAll('tbody tr'));
    expect(trs.map((tr) => tr.classList.contains('is-saving'))).toEqual([true, false]);
    expect(container.querySelectorAll('.tds-row-saving')).toHaveLength(1);
    expect(container.querySelector('.tds-row-saving')!.textContent).toBe('保存中…');
    unmount();

    const plain = render(<ListPage {...baseProps} actions={actions} />);
    expect(plain.container.querySelectorAll('.tds-row-saving')).toHaveLength(0);
    expect(plain.container.querySelectorAll('tr.is-saving')).toHaveLength(0);
  });

  it('空数据显示空态，加载中只显示提示不显示空态', () => {
    const empty = render(<ListPage {...baseProps} rows={[]} />);
    expect(empty.container.querySelector('.tds-empty')).not.toBeNull();
    empty.unmount();

    const loading = render(<ListPage {...baseProps} rows={[]} status="loading" />);
    expect(loading.container.textContent).toContain('正在加载数据');
    expect(loading.container.querySelector('.tds-empty')).toBeNull();
  });

  it('错误时旧数据保留，错误提示与重试同屏', () => {
    let retries = 0;
    const { container } = render(
      <ListPage {...baseProps} status="error" error="接口 500" onRetry={() => (retries += 1)} />,
    );
    expect(container.textContent).toContain('接口 500');
    // 失败不清空：表还在，只是上面多了一条错误提示
    expect(container.querySelector('.tds-table')).not.toBeNull();
    fireEvent.click(screen.getByText('重试'));
    expect(retries).toBe(1);
  });

  it('错误且没有任何数据时不渲染空表，只留提示与重试', () => {
    const { container } = render(
      <ListPage {...baseProps} rows={[]} status="error" error="接口 500" />,
    );
    expect(container.querySelector('.tds-table')).toBeNull();
    expect(container.querySelector('.tds-empty')).toBeNull();
  });

  it('给 errorLinks 时错误下面列出可点的记录，不给就不渲染那一行', () => {
    const links = [
      { label: '工单 T-1', href: '/tickets/T-1' },
      { label: '工单 T-7', href: '/tickets/T-7' },
    ];
    const picked: { label: string; href: string }[] = [];
    const { container } = render(
      <ListPage
        {...baseProps}
        status="error"
        error="还被 2 个工单用着"
        errorLinks={links}
        onErrorLink={(link) => picked.push(link)}
      />,
    );
    const anchors = Array.from(container.querySelectorAll('.tds-alert-links a'));
    expect(anchors.map((a) => a.textContent)).toEqual(['工单 T-1', '工单 T-7']);
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual(['/tickets/T-1', '/tickets/T-7']);
    expect(container.textContent).toContain('还被 2 个工单用着');
    expect(container.textContent).toContain('在用这几条');
    // 组件自己不跳：只把 link 交出去，路由归页面
    fireEvent.click(anchors[0]);
    expect(picked).toEqual([links[0]]);

    const plain = render(<ListPage {...baseProps} status="error" error="接口 500" />);
    expect(plain.container.querySelector('.tds-alert-links')).toBeNull();
  });

  it('一页也留分页栏，每页条数的下拉才调得回去', () => {
    const single = render(<ListPage {...baseProps} total={2} pageSize={10} />);
    expect(single.container.querySelector('.tds-list-pager')).not.toBeNull();
    expect(single.container.querySelector('.tds-hint')?.textContent).toContain(
      '第 1 / 1 页，共 2 条',
    );
    single.unmount();

    const { container } = render(<ListPage {...baseProps} total={12} pageSize={10} page={2} />);
    expect(container.querySelector('.tds-hint')?.textContent).toContain('第 2 / 2 页，共 12 条');
  });

  it('每页条数下拉给出四档，换档时把新条数回传', async () => {
    const sizes: number[] = [];
    const { container } = render(
      <ListPage
        {...baseProps}
        total={100}
        pageSize={5}
        onPageSizeChange={(size) => sizes.push(size)}
      />,
    );
    const select = container.querySelector('.t-pagination__select') as HTMLElement;
    expect(select.textContent).toContain('5 条/页');
    // TDesign 的下拉要点内层 input 才展开，点外层容器没反应
    const input = container.querySelector('.t-pagination__select .t-input__inner') as Element;
    fireEvent.mouseDown(input);
    fireEvent.click(input);
    await new Promise((resolve) => setTimeout(resolve, 50));

    // 档位来自 props.pageSizeOptions，默认四档
    const labels = Array.from(document.querySelectorAll('.t-select-option')).map(
      (node) => node.textContent ?? '',
    );
    expect(labels).toEqual(['5 条/页', '10 条/页', '20 条/页', '50 条/页']);

    const option = Array.from(document.querySelectorAll('.t-select-option')).find((node) =>
      node.textContent?.includes('20'),
    );
    expect(option).toBeTruthy();
    fireEvent.click(option as Element);
    expect(sizes).toEqual([20]);
  });

  it('selectable 时首列是勾选框，勾一行回传主键与整行', () => {
    const calls: Array<{ keys: string[]; ids: string[] }> = [];
    const { container } = render(
      <ListPage
        {...baseProps}
        selectable
        selectedKeys={[]}
        onSelectionChange={(keys, picked) => calls.push({ keys, ids: picked.map((row) => row.id) })}
      />,
    );
    const boxes = container.querySelectorAll<HTMLInputElement>('.tds-table-check input');
    expect(boxes).toHaveLength(3);

    fireEvent.click(boxes[1]!);
    expect(calls[0]).toEqual({ keys: ['B-1'], ids: ['B-1'] });
  });

  it('表头勾选本页全选，已选了一部分时表头是 indeterminate', () => {
    const calls: string[][] = [];
    const { container } = render(
      <ListPage
        {...baseProps}
        selectable
        selectedKeys={['B-1']}
        onSelectionChange={(keys) => calls.push(keys)}
      />,
    );
    const header = container.querySelector<HTMLInputElement>('.tds-table-check input')!;
    // TDesign 把「半选」画成 class，原生 indeterminate 只作用在视觉上
    expect(header.closest('.t-checkbox')?.className).toContain('t-is-indeterminate');

    fireEvent.click(header);
    expect(calls[0]).toEqual(['B-1', 'B-2']);
  });

  it('选中后出现批量栏，按钮回传 key、选中行与全量主键，清空回传空数组', () => {
    const batches: Array<{ key: string; ids: string[]; keys: string[] }> = [];
    const selections: string[][] = [];
    const { container } = render(
      <ListPage
        {...baseProps}
        selectable
        selectedKeys={['B-2']}
        batchActions={[{ key: 'export', label: '导出选中' }]}
        onBatchAction={(key, picked, keys) =>
          batches.push({ key, ids: picked.map((row) => row.id), keys })
        }
        onSelectionChange={(keys) => selections.push(keys)}
      />,
    );
    const bar = container.querySelector('.tds-batch-bar')!;
    expect(bar.textContent).toContain('已选 1 条');

    fireEvent.click(screen.getByText('导出选中'));
    expect(batches[0]).toEqual({ key: 'export', ids: ['B-2'], keys: ['B-2'] });

    fireEvent.click(screen.getByText('清空选择'));
    expect(selections[0]).toEqual([]);
  });

  it('选中里有本页没有的行：条数与回传主键都按全量算', () => {
    const batches: string[][] = [];
    let confirmCount = 0;
    const { container } = render(
      <ListPage
        {...baseProps}
        selectable
        selectedKeys={['B-2', 'B-9']}
        batchActions={[
          {
            key: 'delete',
            label: '批量删除',
            confirm: (count) => {
              confirmCount = count;
              return `确定删除 ${count} 条？`;
            },
          },
        ]}
        onBatchAction={(_key, _picked, keys) => batches.push(keys)}
      />,
    );
    expect(container.querySelector('.tds-batch-bar')!.textContent).toContain('已选 2 条');

    fireEvent.click(screen.getByText('批量删除'));
    fireEvent.click(screen.getByText('确定'));

    expect(confirmCount).toBe(2);
    expect(batches[0]).toEqual(['B-2', 'B-9']);
  });

  it('没开 selectable 不出勾选框，也不会凭空出现批量栏', () => {
    const { container } = render(
      <ListPage
        {...baseProps}
        selectedKeys={['B-1']}
        batchActions={[{ key: 'x', label: '导出' }]}
      />,
    );
    expect(container.querySelector('.tds-table-check')).toBeNull();
    expect(container.querySelector('.tds-batch-bar')).toBeNull();
  });

  it('可排序表头：回传列 key 与 Shift 状态，多列排序带方向与序号', () => {
    const onSortChange = vi.fn();
    const { container } = render(
      <ListPage
        {...baseProps}
        columns={columns.map((column) => ({ ...column, sortable: true }))}
        sorts={[
          { key: 'amount', order: 'desc' },
          { key: 'title', order: 'asc' },
        ]}
        onSortChange={onSortChange}
      />,
    );
    const heads = Array.from(container.querySelectorAll('th'));
    expect(heads[1]!.getAttribute('aria-sort')).toBe('descending');
    expect(heads[1]!.querySelector('.tds-sort-arrow')!.textContent).toBe('▼');
    expect(heads[1]!.querySelector('.tds-sort-index')!.textContent).toBe('1');
    // 次要排序列有箭头与序号，但 aria-sort 只挂在第一列
    expect(heads[0]!.getAttribute('aria-sort')).toBeNull();
    expect(heads[0]!.querySelector('.tds-sort-index')!.textContent).toBe('2');

    fireEvent.click(heads[0]!.querySelector('button')!);
    expect(onSortChange).toHaveBeenCalledWith('title', false);
    fireEvent.click(heads[2]!.querySelector('button')!, { shiftKey: true });
    expect(onSortChange).toHaveBeenCalledWith('status', true);
  });

  it('列没标 sortable 就保持纯文本表头', () => {
    const { container } = render(<ListPage {...baseProps} />);
    expect(container.querySelectorAll('.tds-sort-head')).toHaveLength(0);
  });

  it('列设置：勾掉的列不渲染，标题给出「显示 / 总数」', () => {
    const { container } = render(<ListPage {...baseProps} hiddenColumns={['amount']} />);
    expect(Array.from(container.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      '账单',
      '状态',
    ]);
    expect(container.querySelector('.tds-column-settings summary')!.textContent).toContain('2/3');
  });

  it('列设置：勾选回传列 key，只剩一列时不能再取消', () => {
    const onColumnToggle = vi.fn();
    const { container } = render(
      <ListPage
        {...baseProps}
        hiddenColumns={['amount', 'status']}
        onColumnToggle={onColumnToggle}
      />,
    );
    const boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>('.tds-column-menu input'),
    );
    expect(boxes).toHaveLength(3);
    fireEvent.click(boxes[2]!);
    expect(onColumnToggle).toHaveBeenCalledWith('status');
    expect(boxes[0]!.disabled).toBe(true);
  });

  it('列顺序：按 columnOrder 渲染，没进顺序表的列保持原序跟在后面', () => {
    const { container } = render(<ListPage {...baseProps} columnOrder={['status', 'bill']} />);
    expect(Array.from(container.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      '状态',
      '账单',
      '金额',
    ]);
  });

  it('列设置：上移/下移只回传意向，第一列不能上移、最后一列不能下移', () => {
    const onColumnMove = vi.fn();
    const { container } = render(<ListPage {...baseProps} onColumnMove={onColumnMove} />);
    const rows = Array.from(container.querySelectorAll('.tds-column-row'));
    expect(rows).toHaveLength(3);
    const up = (row: Element) => row.querySelectorAll('.tds-column-move > *')[0]!;
    const down = (row: Element) => row.querySelectorAll('.tds-column-move > *')[1]!;
    // TDesign 的 Button 一禁用就渲染成 div，只能看 class
    expect(up(rows[0]!).className).toContain('t-is-disabled');
    expect(down(rows[2]!).className).toContain('t-is-disabled');

    fireEvent.click(up(rows[1]!));
    expect(onColumnMove).toHaveBeenCalledWith('amount', -1);
  });

  it('列宽：columnWidths 落到 colgroup，表头同步同一宽度', () => {
    const { container } = render(<ListPage {...baseProps} columnWidths={{ amount: 240 }} />);
    expect(container.querySelector('colgroup')!.innerHTML).toContain('width: 240px');
    expect(container.querySelectorAll('th')[1]!.getAttribute('style')).toContain('240px');
  });

  it('拖列宽：拖动中即时预览，松手才回传夹在 64–640 的像素值', () => {
    const onColumnResize = vi.fn();
    const { container } = render(<ListPage {...baseProps} onColumnResize={onColumnResize} />);
    const handle = container.querySelector('.tds-col-resizer')!;
    fireEvent.pointerDown(handle, { clientX: 100 });
    fireEvent.pointerMove(window, { clientX: 300 });
    expect(container.querySelector('colgroup')!.innerHTML).toContain('width: 200px');
    expect(onColumnResize).not.toHaveBeenCalled();

    fireEvent.pointerUp(window, { clientX: 300 });
    expect(onColumnResize).toHaveBeenCalledWith('title', 200);
  });

  it('列设置底部：恢复默认只回传意向，状态说明按 columnHint 显示', () => {
    const onColumnReset = vi.fn();
    const { container } = render(
      <ListPage {...baseProps} columnHint="已同步到账号" onColumnReset={onColumnReset} />,
    );
    expect(container.querySelector('.tds-column-hint')!.textContent).toBe('已同步到账号');

    const reset = container.querySelector('.tds-column-footer button') as HTMLElement;
    expect(reset.textContent).toBe('恢复默认');
    fireEvent.click(reset);
    expect(onColumnReset).toHaveBeenCalledTimes(1);
  });

  it('列设置底部：不传 columnHint 只留按钮，不留空节点', () => {
    const { container } = render(<ListPage {...baseProps} />);
    expect(container.querySelector('.tds-column-footer')).not.toBeNull();
    expect(container.querySelector('.tds-column-hint')).toBeNull();
  });

  it('合计行：不传 summaryRow 就不多一行', () => {
    const { container } = render(<ListPage {...baseProps} />);
    expect(container.querySelector('tfoot')).toBeNull();
  });

  it('合计行：label 落在第一列，其余按列 key 摆，缺的列留空', () => {
    const { container } = render(
      <ListPage
        {...baseProps}
        summaryRow={{ label: '合计', hint: '全部 2 条合计', cells: { amount: '¥1,088,000' } }}
      />,
    );
    const foot = container.querySelector('tfoot') as HTMLElement;
    expect(foot).not.toBeNull();
    expect(foot.querySelector('tr')?.getAttribute('title')).toBe('全部 2 条合计');
    const cells = [...foot.querySelectorAll('td')] as HTMLElement[];
    expect(cells).toHaveLength(3);
    expect(cells[0]!.textContent).toBe('合计');
    expect(cells[0]!.className).toContain('tds-table-total-label');
    expect(cells[1]!.textContent).toBe('¥1,088,000');
    expect(cells[2]!.textContent).toBe('');
  });
});

describe('FormSection', () => {
  const fields: FormField[] = [
    {
      key: 'name',
      type: 'input',
      label: '应用名',
      value: '交易中台',
      placeholder: '2-20 个字',
      hint: '应用名必填',
      error: '应用名不能为空',
    },
    {
      key: 'owner',
      type: 'input',
      label: '负责人',
      value: '',
      placeholder: '最多 10 个字',
      hint: '负责人说明',
    },
    { key: 'category', type: 'tags', label: '分类', options: ['电商', '工具'], value: '电商' },
  ];

  it('输入框与标签按字段类型渲染，label 与 placeholder 都在', () => {
    const { container } = render(<FormSection fields={fields} onChange={() => undefined} />);
    expect(container.querySelectorAll('input')).toHaveLength(2);
    expect((container.querySelector('input') as HTMLInputElement).placeholder).toBe('2-20 个字');
    expect(
      Array.from(container.querySelectorAll('.tds-pickable')).map((node) => node.textContent),
    ).toEqual(['电商', '工具']);
  });

  it('错误文案顶替 hint 显示，没错误的字段显示 hint', () => {
    const { container } = render(<FormSection fields={fields} onChange={() => undefined} />);
    expect(container.textContent).toContain('应用名不能为空');
    expect(container.textContent).toContain('负责人说明');
    expect(container.textContent).not.toContain('应用名必填');
  });

  it('标签选择回传字段 key 与值，保存与取消各自回调', () => {
    const changes: string[][] = [];
    const calls: string[] = [];
    render(
      <FormSection
        fields={fields}
        hint="编号不变"
        onChange={(key, value) => changes.push([key, value])}
        onSubmit={() => calls.push('submit')}
        onCancel={() => calls.push('cancel')}
      />,
    );

    fireEvent.click(screen.getByText('工具'));
    expect(changes).toEqual([['category', '工具']]);

    fireEvent.click(screen.getByText('保存'));
    fireEvent.click(screen.getByText('取消'));
    expect(calls).toEqual(['submit', 'cancel']);
    expect(screen.getByText('编号不变')).toBeTruthy();
  });

  it('保存中按钮转圈，整段错误显示在字段上方', () => {
    const { container } = render(
      <FormSection fields={fields} onChange={() => undefined} submitting error="后端 500" />,
    );
    expect(container.textContent).toContain('后端 500');
    const submit = screen.getByText('保存').closest('button');
    expect(submit?.className).toContain('t-is-loading');
  });

  it('备用动作：给了才渲染，点了回调，说明跟着按钮走', () => {
    const onSecondary = vi.fn();
    const { container, unmount } = render(
      <FormSection
        fields={fields}
        onChange={() => undefined}
        secondary={{ label: '仍然保存我的', note: '会覆盖对方的改动' }}
        onSecondary={onSecondary}
      />,
    );
    expect(container.textContent).toContain('会覆盖对方的改动');
    fireEvent.click(screen.getByText('仍然保存我的'));
    expect(onSecondary).toHaveBeenCalledTimes(1);

    // 没给 secondary 的弹层（普通新建）不渲染这个按钮
    unmount();
    const plain = render(<FormSection fields={fields} onChange={() => undefined} />);
    expect(plain.container.textContent).not.toContain('仍然保存我的');
  });

  it('columns=2 时字段进两列栅格，多行文本与 wide 字段占满整行', () => {
    const { container } = render(
      <FormSection
        columns={2}
        fields={[
          { key: 'hours', type: 'input', label: '工时', value: '2', inputType: 'number' },
          { key: 'note', type: 'input', label: '备注', value: '', inputType: 'textarea' },
          { key: 'owner', type: 'input', label: '负责人', value: '', wide: true },
        ]}
        onChange={() => undefined}
      />,
    );
    expect(container.querySelector('.tds-form-fields')?.className).toContain(
      'tds-form-fields--grid',
    );
    expect(container.querySelectorAll('.tds-form-field.is-wide')).toHaveLength(2);
  });

  it('inputType=password 时渲染密码框，默认仍是文本框', () => {
    const { container } = render(
      <FormSection
        fields={[
          { key: 'username', type: 'input', label: '账号', value: 'admin' },
          { key: 'password', type: 'input', label: '密码', value: 'admin', inputType: 'password' },
        ]}
        onChange={() => undefined}
      />,
    );
    expect(Array.from(container.querySelectorAll('input')).map((input) => input.type)).toEqual([
      'text',
      'password',
    ]);
  });

  it('number 落到数字输入、date 用日期选择器、textarea 用多行控件', () => {
    const changes: string[][] = [];
    const { container } = render(
      <FormSection
        fields={[
          { key: 'hours', type: 'input', label: '工时', value: '2', inputType: 'number' },
          {
            key: 'dueAt',
            type: 'input',
            label: '截止日期',
            value: '2026-12-01',
            inputType: 'date',
          },
          {
            key: 'note',
            type: 'input',
            label: '备注',
            value: '先复现再修',
            inputType: 'textarea',
            hint: '最多 200 个字',
          },
        ]}
        onChange={(key, value) => changes.push([key, value])}
      />,
    );
    expect(container.querySelector('input')?.type).toBe('number');
    expect(container.querySelector('.t-date-picker')).toBeTruthy();
    const textarea = container.querySelector('textarea');
    expect(textarea).toBeTruthy();
    // 标签一律在框外（框里只留占位提示），三个字段各一条
    expect(
      Array.from(container.querySelectorAll('.tds-form-label')).map((node) => node.textContent),
    ).toEqual(['工时', '截止日期', '备注']);
    expect(container.textContent).toContain('最多 200 个字');

    fireEvent.change(textarea as HTMLTextAreaElement, {
      target: { value: '先复现再修，补一条回归' },
    });
    expect(changes).toEqual([['note', '先复现再修，补一条回归']]);
  });

  it('date 字段的占位是「请选择日期」，空串也算没给（两端同一句）', () => {
    render(
      <FormSection
        fields={[
          {
            key: 'dueAt',
            type: 'input',
            label: '截止日期',
            value: '',
            placeholder: '',
            inputType: 'date',
          },
        ]}
      />,
    );
    // 这里换成 `??` 就会漏：生成物给的是空串，React 的 DatePicker 不像 Vue 那样把 '' 当没给
    expect(screen.getByPlaceholderText('请选择日期')).toBeTruthy();
  });

  it('texts 能换掉日期占位：只传要改的那条，别的仍走中文默认', () => {
    render(
      <FormSection
        fields={[{ key: 'dueAt', type: 'input', label: '截止日期', value: '', inputType: 'date' }]}
        texts={{ datePlaceholder: 'Pick a date' }}
      />,
    );
    expect(screen.getByPlaceholderText('Pick a date')).toBeTruthy();
  });

  it('select 字段渲染下拉框，候选项来自调用方', () => {
    const { container } = render(
      <FormSection
        fields={[
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: 'C-1001',
            options: [
              { value: 'C-1001', label: '徐州云仓供应链有限公司' },
              { value: 'C-1002', label: '苏州蓝湾商贸' },
            ],
            hint: '关联客户档案，可不填',
          },
        ]}
        onChange={() => undefined}
      />,
    );
    expect(container.querySelector('.t-select')).toBeTruthy();
    expect(container.textContent).toContain('客户');
    expect(container.textContent).toContain('关联客户档案，可不填');
  });

  it('readonly 字段控件禁用、值照常显示，标签只读时不改', () => {
    const changes: [string, string][] = [];
    const { container } = render(
      <FormSection
        fields={[
          {
            key: 'note',
            type: 'input',
            label: '处理备注',
            value: '线上复现，导出接口 502',
            inputType: 'textarea',
            readonly: true,
          },
          {
            key: 'status',
            type: 'tags',
            label: '状态',
            options: ['open', 'doing'],
            value: 'open',
            readonly: true,
          },
        ]}
        onChange={(key, value) => changes.push([key, value])}
      />,
    );
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);
    expect(textarea.value).toBe('线上复现，导出接口 502');
    // 只读标签带 is-disabled，点了不进 onChange
    const pickables = container.querySelectorAll('.tds-pickable.is-disabled');
    expect(pickables).toHaveLength(2);
    fireEvent.click(pickables[1] as HTMLElement);
    expect(changes).toEqual([]);
  });

  it('select 带 search 时走远程：敲字防抖只发最后一次，结果点一下回传值', async () => {
    const changes: [string, string][] = [];
    const run = vi.fn(async (keyword: string) =>
      keyword.includes('苏')
        ? [{ value: 'C-1002', label: '苏州蓝湾商贸' }]
        : [{ value: 'C-1001', label: '徐州云仓供应链有限公司' }],
    );
    const { container } = render(
      <FormSection
        fields={[
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: '',
            options: [{ value: 'C-1001', label: '徐州云仓供应链有限公司' }],
            search: { run, placeholder: '输入客户名称搜索', emptyHint: '没搜到客户' },
          },
        ]}
        onChange={(key, value) => changes.push([key, value])}
      />,
    );
    const options = () =>
      Array.from(container.querySelectorAll('.tds-search-option')).map((item) => item.textContent);
    const input = container.querySelector('.tds-search-input') as HTMLInputElement;
    // 候选只在聚焦或敲字时展开：先聚焦，再验兜底列表
    fireEvent.focus(input);
    // 没敲字时先用兜底候选项
    expect(options()).toEqual(['徐州云仓供应链有限公司C-1001']);

    fireEvent.change(input, { target: { value: '苏' } });
    fireEvent.change(input, { target: { value: '苏州' } });
    expect(run).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 320));
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith('苏州');
    expect(options()).toEqual(['苏州蓝湾商贸C-1002']);

    fireEvent.click(container.querySelector('.tds-search-option') as HTMLElement);
    expect(changes).toEqual([['customerId', 'C-1002']]);
  });

  it('远程搜索没结果时给一句话，清空关键字回到兜底列表', async () => {
    const { container } = render(
      <FormSection
        fields={[
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: '',
            options: [{ value: 'C-1001', label: '徐州云仓供应链有限公司' }],
            search: { run: async () => [], emptyHint: '没搜到客户' },
          },
        ]}
        onChange={() => undefined}
      />,
    );
    const input = container.querySelector('.tds-search-input') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '不存在的' } });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 320));
    });
    expect(container.querySelectorAll('.tds-search-option')).toHaveLength(0);
    expect(container.textContent).toContain('没搜到客户');

    fireEvent.change(input, { target: { value: '' } });
    expect(container.querySelectorAll('.tds-search-option')).toHaveLength(1);
  });

  it('远程搜索字段只读时不给搜，当前值照常显示', () => {
    const { container } = render(
      <FormSection
        fields={[
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: 'C-1002',
            options: [{ value: 'C-1002', label: '苏州蓝湾商贸' }],
            search: { run: async () => [] },
            readonly: true,
          },
        ]}
        onChange={() => undefined}
      />,
    );
    expect(container.querySelector('.tds-search-input')).toBeNull();
    expect(container.textContent).toContain('苏州蓝湾商贸');
    expect(container.textContent).toContain('只能查看');
  });

  it('多选时点一条拼一段编号，已选中的不再出现在候选里', () => {
    const options = [
      { value: 'C-1001', label: '徐州云仓供应链有限公司' },
      { value: 'C-1002', label: '苏州蓝湾商贸' },
      { value: 'C-1003', label: '杭州拾光文化传媒' },
    ];
    const changes: [string, string][] = [];
    const fields = (value: string) => [
      {
        key: 'ccCustomerIds',
        type: 'select' as const,
        label: '抄送客户',
        value,
        options,
        multiple: true,
      },
    ];
    const { container, rerender } = render(
      <FormSection fields={fields('')} onChange={(key, value) => changes.push([key, value])} />,
    );
    const optionTexts = () =>
      Array.from(container.querySelectorAll('.tds-search-option')).map((item) => item.textContent);
    fireEvent.focus(container.querySelector('.tds-search-input') as HTMLElement);
    expect(optionTexts()).toHaveLength(3);

    fireEvent.click(container.querySelector('.tds-search-option') as HTMLElement);
    expect(changes).toEqual([['ccCustomerIds', 'C-1001']]);

    // 调用方把新值送回来：第一项变成胶囊，候选里只剩其余两条
    rerender(
      <FormSection
        fields={fields('C-1001')}
        onChange={(key, value) => changes.push([key, value])}
      />,
    );
    expect(container.querySelectorAll('.tds-search-chip')).toHaveLength(1);
    expect(container.textContent).toContain('徐州云仓供应链有限公司');
    expect(optionTexts()).toEqual(['苏州蓝湾商贸C-1002', '杭州拾光文化传媒C-1003']);

    fireEvent.click(container.querySelector('.tds-search-option') as HTMLElement);
    expect(changes[1]).toEqual(['ccCustomerIds', 'C-1001,C-1002']);
  });

  it('多选点 × 只去掉那一项，「清除」清空全部', () => {
    const changes: [string, string][] = [];
    const { container } = render(
      <FormSection
        fields={[
          {
            key: 'ccCustomerIds',
            type: 'select',
            label: '抄送客户',
            value: 'C-1001,C-1003',
            options: [
              { value: 'C-1001', label: '徐州云仓供应链有限公司' },
              { value: 'C-1003', label: '杭州拾光文化传媒' },
            ],
            multiple: true,
          },
        ]}
        onChange={(key, value) => changes.push([key, value])}
      />,
    );
    expect(container.querySelectorAll('.tds-search-chip')).toHaveLength(2);
    fireEvent.click(container.querySelectorAll('.tds-search-chip-x')[1] as HTMLElement);
    expect(changes[0]).toEqual(['ccCustomerIds', 'C-1001']);
    fireEvent.click(container.querySelector('.tds-search-clear') as HTMLElement);
    expect(changes[1]).toEqual(['ccCustomerIds', '']);
  });

  it('没有远程搜索时按关键字过滤本地候选，只读时只展示不能改', () => {
    const options = [
      { value: 'C-1001', label: '徐州云仓供应链有限公司' },
      { value: 'C-1002', label: '苏州蓝湾商贸' },
    ];
    const fields = (value: string, readonly = false) => [
      {
        key: 'ccCustomerIds',
        type: 'select' as const,
        label: '抄送客户',
        value,
        options,
        multiple: true,
        readonly,
      },
    ];
    const { container, rerender } = render(
      <FormSection fields={fields('')} onChange={() => undefined} />,
    );
    fireEvent.change(container.querySelector('.tds-search-input') as HTMLInputElement, {
      target: { value: '苏州' },
    });
    expect(
      Array.from(container.querySelectorAll('.tds-search-option')).map((item) => item.textContent),
    ).toEqual(['苏州蓝湾商贸C-1002']);

    rerender(<FormSection fields={fields('C-1002', true)} onChange={() => undefined} />);
    expect(container.querySelector('.tds-search-input')).toBeNull();
    expect(container.querySelector('.tds-search-chip-x')).toBeNull();
    expect(container.textContent).toContain('苏州蓝湾商贸');
    expect(container.textContent).toContain('只能查看');
  });

  it('sections 按时段分组渲染：段标题按序出现，字段回到自己那一段', () => {
    const { container } = render(
      <FormSection
        fields={fields}
        sections={[
          { title: '基本信息', fields: [fields[0]!] },
          { title: '负责人', fields: [fields[1]!, fields[2]!] },
        ]}
        onChange={() => undefined}
      />,
    );
    expect(
      Array.from(container.querySelectorAll('.tds-form-group-title')).map(
        (node) => node.textContent,
      ),
    ).toEqual(['基本信息', '负责人']);
    const groups = Array.from(container.querySelectorAll('.tds-form-group'));
    expect(groups).toHaveLength(2);
    expect(groups[0]!.querySelectorAll('input')).toHaveLength(1);
    expect(groups[1]!.querySelectorAll('input')).toHaveLength(1);
    expect(groups[1]!.querySelectorAll('.tds-pickable')).toHaveLength(2);
  });

  it('不传 sections 就是原来的平铺：没有段标题，字段仍在一个容器里', () => {
    const { container } = render(<FormSection fields={fields} onChange={() => undefined} />);
    expect(container.querySelectorAll('.tds-form-group-title')).toHaveLength(0);
    expect(container.querySelectorAll('.tds-form-group')).toHaveLength(1);
    expect(container.querySelectorAll('.tds-form-fields')).toHaveLength(1);
    expect(container.querySelectorAll('input')).toHaveLength(2);
  });
});

describe('DetailPage', () => {
  const fields = [
    { key: 'id', label: '编号', value: 'T-3001' },
    { key: 'title', label: '工单标题', value: '导出没反应' },
    {
      key: 'status',
      label: '状态',
      value: 'open',
      tag: { text: '待处理', theme: 'warning' as const },
    },
    { key: 'note', label: '备注', value: '第一行\n第二行', wide: true },
  ];

  it('ready 时铺字段、带 tag 的渲染标签，长文本占整行', () => {
    const { container } = render(
      <DetailPage
        title="工单详情"
        subtitle="只读查看"
        backLabel="返回列表"
        fields={fields}
        status="ready"
        onBack={() => undefined}
      />,
    );
    expect(
      Array.from(container.querySelectorAll('.tds-detail-label')).map((node) => node.textContent),
    ).toEqual(['编号', '工单标题', '状态', '备注']);
    // 备注本身声明了 wide；状态是第 3 个、独占左格，被补成整行（见 resolveDetailWide），
    // 否则右半格会空一块
    expect(
      Array.from(container.querySelectorAll('.tds-detail-field')).map((node) =>
        node.classList.contains('is-wide'),
      ),
    ).toEqual([false, false, true, true]);
    expect(container.textContent).toContain('待处理');
    expect(container.textContent).toContain('返回列表');
  });

  it('missing 不渲染字段，点返回会冒泡', () => {
    const backs: number[] = [];
    const { container } = render(
      <DetailPage
        title="工单详情"
        backLabel="返回列表"
        fields={fields}
        status="missing"
        onBack={() => backs.push(1)}
      />,
    );
    expect(container.querySelector('.tds-detail-grid')).toBeNull();
    expect(container.textContent).toContain('这条记录不存在');
    fireEvent.click(screen.getByText('返回列表'));
    expect(backs).toHaveLength(1);
  });

  it('给了 sections 就按段渲染：每段一个标题、段内字段归位，空段不画', () => {
    const { container } = render(
      <DetailPage
        title="工单详情"
        backLabel="返回列表"
        fields={fields}
        status="ready"
        sections={[
          { title: '基本信息', fields: [fields[0]!, fields[1]!] },
          { title: '处理情况', fields: [fields[2]!] },
          { title: '备注', fields: [] },
        ]}
        onBack={() => undefined}
      />,
    );
    const groups = Array.from(container.querySelectorAll('.tds-detail-group'));
    expect(groups).toHaveLength(2);
    expect(
      Array.from(container.querySelectorAll('.tds-detail-group-title')).map(
        (node) => node.textContent,
      ),
    ).toEqual(['基本信息', '处理情况']);
    expect(
      Array.from(groups[0]!.querySelectorAll('.tds-detail-label')).map((node) => node.textContent),
    ).toEqual(['编号', '工单标题']);
    expect(
      Array.from(groups[1]!.querySelectorAll('.tds-detail-label')).map((node) => node.textContent),
    ).toEqual(['状态']);
    // 不给 sections 时仍是一条路径：一张网格、没有小标题
    const flat = render(
      <DetailPage
        title="工单详情"
        backLabel="返回列表"
        fields={fields}
        status="ready"
        onBack={() => undefined}
      />,
    );
    expect(flat.container.querySelectorAll('.tds-detail-group-title')).toHaveLength(0);
    expect(flat.container.querySelectorAll('.tds-detail-field')).toHaveLength(4);
  });

  it('带 href 的字段画成链接：真地址留着，左键交给外层走路由', () => {
    const followed: string[] = [];
    const { container } = render(
      <DetailPage
        title="工单详情"
        backLabel="返回列表"
        fields={[
          ...fields,
          { key: 'customerId', label: '客户', value: '苏州蓝湾商贸', href: '/customers/C-1002' },
          { key: 'owner', label: '负责人', value: '' },
        ]}
        status="ready"
        onBack={() => undefined}
        onFollow={(href) => followed.push(href)}
      />,
    );
    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>('.tds-detail-link'));
    // 空值那格还是灰字，不会被画成链接
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe('/customers/C-1002');
    expect(links[0]!.textContent).toBe('苏州蓝湾商贸');

    fireEvent.click(links[0]!);
    expect(followed).toEqual(['/customers/C-1002']);

    // 按住 ⌘ / Ctrl 点时放行浏览器自己开新标签，不拦
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    links[0]!.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false);
    expect(followed).toHaveLength(1);
  });
});

describe('RelatedList', () => {
  const rows = [
    {
      key: 'T-1',
      title: '打印机连不上',
      href: '/tickets/T-1',
      meta: '2026-12-24',
      tag: { text: '处理中', theme: 'primary' as const },
    },
    { key: 'T-7', title: '工位网线松了', href: '/tickets/T-7', meta: '2026-12-26' },
  ];

  it('有截断才给「看全部」：一共就两条时这条入口是纯噪音', () => {
    const few = render(
      <RelatedList
        title="该客户的工单"
        rows={rows}
        total={2}
        emptyText="还没有工单"
        moreLabel="看全部 2 条"
      />,
    );
    expect(few.container.querySelector('.tds-related-more')).toBeNull();
    expect(few.container.querySelectorAll('.tds-related-row')).toHaveLength(2);
    few.unmount();

    const many = render(
      <RelatedList
        title="该客户的工单"
        rows={rows}
        total={14}
        emptyText="还没有工单"
        moreLabel="看全部 14 条"
      />,
    );
    expect(many.container.querySelector('.tds-related-more')!.textContent).toBe('看全部 14 条');
  });

  it('点行把真地址交给外层，点「看全部」走 onMore：组件自己不认路由', () => {
    const followed: string[] = [];
    let more = 0;
    const { container } = render(
      <RelatedList
        title="该客户的工单"
        rows={rows}
        total={14}
        emptyText="还没有工单"
        moreLabel="看全部 14 条"
        onFollow={(href) => followed.push(href)}
        onMore={() => {
          more += 1;
        }}
      />,
    );
    fireEvent.click(container.querySelectorAll('.tds-related-row')[1]!);
    expect(followed).toEqual(['/tickets/T-7']);
    fireEvent.click(container.querySelector('.tds-related-more')!);
    expect(more).toBe(1);
  });

  it('空态与出错各说一句：出错时不显示「还没有」，免得两句话打架', () => {
    const empty = render(
      <RelatedList
        title="该客户的工单"
        rows={[]}
        total={0}
        emptyText="这个客户还没有工单"
        moreLabel=""
      />,
    );
    expect(empty.container.querySelector('.tds-related-note')!.textContent).toBe(
      '这个客户还没有工单',
    );
    expect(empty.container.querySelector('.tds-related-rows')).toBeNull();
    empty.unmount();

    const failed = render(
      <RelatedList
        title="该客户的工单"
        rows={[]}
        total={0}
        emptyText="这个客户还没有工单"
        moreLabel=""
        error="取不到这一栏"
      />,
    );
    expect(failed.container.querySelector('.tds-related-note--error')!.textContent).toBe(
      '取不到这一栏',
    );
    expect(failed.container.textContent).not.toContain('这个客户还没有工单');
  });
});

describe('BatchHistoryDrawer', () => {
  const texts = {
    title: '操作单历史',
    hint: '最近 24 小时你自己改过的批次',
    empty: '还没有批量改过',
    close: '关掉',
    undo: '撤回这批',
    undoing: '撤回中',
    reverted: '已撤回',
    expired: '已过期',
    count: '{count} 条',
  };
  const rows = [
    {
      id: 'B3',
      createdAt: '2026-12-26 10:20:11',
      count: 5,
      changes: [{ label: '状态', value: '处理中' }],
      rowIds: ['T-1', 'T-2', 'T-3', 'T-4', 'T-5'],
      reverted: false,
      expired: false,
    },
    {
      id: 'B2',
      createdAt: '2026-12-26 09:02:44',
      count: 2,
      changes: [{ label: '优先级', value: 'P0 紧急' }],
      rowIds: ['T-8', 'T-9'],
      reverted: true,
      expired: false,
    },
    {
      id: 'B1',
      createdAt: '2026-12-24 18:40:02',
      count: 1,
      changes: [{ label: '负责人', value: '陈默' }],
      rowIds: ['T-11'],
      reverted: false,
      expired: true,
    },
  ];

  it('关着就不占屏幕：一个节点都不往 body 里塞', () => {
    render(<BatchHistoryDrawer open={false} rows={rows} texts={texts} />);
    expect(document.body.querySelector('.tds-batch-drawer')).toBeNull();
  });

  it('一张单子一行：时间、条数、改了什么、动了哪几条都在', () => {
    render(<BatchHistoryDrawer open rows={rows} texts={texts} />);
    const items = document.body.querySelectorAll('.tds-batch-item');
    expect(items).toHaveLength(3);
    const first = items[0] as HTMLElement;
    expect(first.querySelector('.tds-batch-item-time')?.textContent).toBe('2026-12-26 10:20:11');
    expect(first.querySelector('.tds-batch-item-count')?.textContent).toBe('5 条');
    expect(first.querySelector('.tds-batch-item-field')?.textContent).toBe('状态');
    expect(first.querySelector('.tds-batch-item-value')?.textContent).toBe('处理中');
    expect(first.querySelector('.tds-batch-item-ids')?.textContent).toContain('T-5');
  });

  it('撤过的与过期的都留着，但只有还能撤的那张给按钮', () => {
    render(<BatchHistoryDrawer open rows={rows} texts={texts} />);
    const items = document.body.querySelectorAll('.tds-batch-item');
    expect(items[0].querySelector('.tds-batch-item-undo')).not.toBeNull();
    expect(items[1].querySelector('.tds-batch-item-undo')).toBeNull();
    expect(items[1].textContent).toContain('已撤回');
    expect(items[2].querySelector('.tds-batch-item-undo')).toBeNull();
    expect(items[2].textContent).toContain('已过期');
  });

  it('点撤回把单号交出去，点遮罩、按 Esc 都关掉：组件自己不认路由与接口', () => {
    const onUndo = vi.fn();
    const onClose = vi.fn();
    render(<BatchHistoryDrawer open rows={rows} texts={texts} onUndo={onUndo} onClose={onClose} />);
    fireEvent.click(document.body.querySelector('.tds-batch-item-undo') as HTMLElement);
    fireEvent.click(document.body.querySelector('.tds-batch-drawer-mask') as HTMLElement);
    expect(onUndo).toHaveBeenCalledWith('B3');
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('ConflictNotice', () => {
  const texts = {
    title: '这条共享视图刚被别人改过',
    hint: '现在按你的覆盖，会把他的改动盖掉；也可以先放弃，看看他改成了什么',
    keepMine: '用我这版覆盖',
    keeping: '正在覆盖…',
    discard: '放弃，看他的',
  };

  it('没有冲突就一个节点都不占：平时它不该在屏幕上留一条空壳', () => {
    render(<ConflictNotice conflict={null} texts={texts} />);
    expect(document.body.querySelector('.tds-conflict')).toBeNull();
  });

  it('撞车时说清哪一条、谁改的、什么时候改的', () => {
    render(
      <ConflictNotice
        conflict={{ label: '本周待处理', meta: '林一 · 2026-12-26 14:02:09' }}
        texts={texts}
      />,
    );
    expect(document.body.querySelector('.tds-conflict-title')?.textContent).toContain(
      '刚被别人改过',
    );
    expect(document.body.querySelector('.tds-conflict-label')?.textContent).toBe('本周待处理');
    expect(document.body.querySelector('.tds-conflict-meta')?.textContent).toBe(
      '林一 · 2026-12-26 14:02:09',
    );
    expect(document.body.querySelector('.tds-conflict-hint')?.textContent).toBe(texts.hint);
  });

  it('两个按钮各交一件事；覆盖中两个都禁掉，主按钮说「正在覆盖…」', () => {
    const onKeepMine = vi.fn();
    const onDiscard = vi.fn();
    render(
      <ConflictNotice
        conflict={{ label: '本周待处理', meta: '' }}
        texts={texts}
        onKeepMine={onKeepMine}
        onDiscard={onDiscard}
      />,
    );
    const buttons = document.body.querySelectorAll('.tds-conflict-btn');
    (buttons[0] as HTMLButtonElement).click();
    (buttons[1] as HTMLButtonElement).click();
    expect(onKeepMine).toHaveBeenCalledTimes(1);
    expect(onDiscard).toHaveBeenCalledTimes(1);

    cleanup();
    render(<ConflictNotice conflict={{ label: '本周待处理', meta: '' }} texts={texts} busy />);
    const busyButtons = document.body.querySelectorAll('.tds-conflict-btn');
    expect(busyButtons[0].textContent).toBe('正在覆盖…');
    expect((busyButtons[0] as HTMLButtonElement).disabled).toBe(true);
    expect((busyButtons[1] as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('SavedViews', () => {
  it('没有视图时不给下拉；点存为视图先出输入框，重命名与删除都没得选', () => {
    const saves: string[] = [];
    const removes: number[] = [];
    const { container } = render(
      <SavedViews
        views={[]}
        defaultName="全部客户"
        onSave={(name) => saves.push(name)}
        onApply={() => undefined}
        onRename={() => undefined}
        onPin={() => undefined}
        onMove={() => undefined}
        onRemove={() => removes.push(1)}
      />,
    );
    expect(container.querySelector('.t-select')).toBeNull();
    // 没选中视图时只留「存为视图」：改名 / 置顶 / 上下移 / 删除 都是灰的死按钮，不摆出来
    expect(container.querySelectorAll('.t-button')).toHaveLength(1);
    expect(screen.queryByText('重命名')).toBeNull();
    expect(screen.queryByText('删除视图')).toBeNull();

    fireEvent.click(screen.getByText('存为视图'));
    // 存视图改成内联输入：默认名预填好，还没提交
    const input = container.querySelector('.tds-views-input input') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('全部客户');
    expect(saves).toHaveLength(0);
    expect(screen.getByText('保存')).toBeTruthy();
    fireEvent.click(screen.getByText('取消'));
    expect(container.querySelector('.tds-views-input')).toBeNull();
  });

  it('存视图：名字 trim 后回调，空名提示且不提交', () => {
    const saves: string[] = [];
    const { container } = render(
      <SavedViews
        views={[]}
        defaultName="全部客户"
        onSave={(name) => saves.push(name)}
        onApply={() => undefined}
        onRename={() => undefined}
        onPin={() => undefined}
        onMove={() => undefined}
        onRemove={() => undefined}
      />,
    );
    fireEvent.click(screen.getByText('存为视图'));
    const input = container.querySelector('.tds-views-input input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '  我的客户  ' } });
    fireEvent.click(screen.getByText('保存'));
    expect(saves).toEqual(['我的客户']);

    fireEvent.click(screen.getByText('存为视图'));
    const again = container.querySelector('.tds-views-input input') as HTMLInputElement;
    fireEvent.change(again, { target: { value: '   ' } });
    fireEvent.click(screen.getByText('保存'));
    expect(container.textContent).toContain('名字不能为空');
    expect(saves).toHaveLength(1);
  });

  it('有视图时下拉列出名字，选一条回调 id；选中后可删、可改名，撞名提示', async () => {
    const applied: string[] = [];
    const renames: string[] = [];
    const moves: string[] = [];
    const removes: number[] = [];
    const { container } = render(
      <SavedViews
        views={[
          { id: 'v-1', name: '全部客户' },
          { id: 'v-2', name: '合作中 / 已暂停' },
        ]}
        activeId="v-2"
        hint="已同步到账号"
        onApply={(id) => applied.push(id)}
        onSave={() => undefined}
        onRename={(id, name) => renames.push(`${id}:${name}`)}
        onPin={() => undefined}
        onMove={(id, offset) => moves.push(`${id}:${offset}`)}
        onRemove={() => removes.push(1)}
      />,
    );
    expect(container.textContent).toContain('已同步到账号');
    // 选中最后一条：上移可点、下移到边界就灰
    const up = screen.getByText('上移').closest('.t-button') as HTMLElement;
    const down = screen.getByText('下移').closest('.t-button') as HTMLElement;
    expect(up.className).not.toContain('t-is-disabled');
    expect(down.className).toContain('t-is-disabled');
    fireEvent.click(up);
    expect(moves).toEqual(['v-2:-1']);
    // 选中的名字落在输入框的 value 上，不在文本节点里
    const shown = container.querySelector('.t-select .t-input__inner') as HTMLInputElement;
    expect(shown.value).toBe('合作中 / 已暂停');

    fireEvent.mouseDown(shown);
    fireEvent.click(shown);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const option = Array.from(document.querySelectorAll('.t-select-option')).find((node) =>
      node.textContent?.includes('全部客户'),
    );
    expect(option).toBeTruthy();
    fireEvent.click(option as Element);
    expect(applied).toEqual(['v-1']);

    const remove = screen.getByText('删除视图').closest('.t-button') as HTMLElement;
    expect(remove.className).not.toContain('t-is-disabled');
    fireEvent.click(remove);
    expect(removes).toHaveLength(1);

    fireEvent.click(screen.getByText('重命名'));
    const input = container.querySelector('.tds-views-input input') as HTMLInputElement;
    expect(input.value).toBe('合作中 / 已暂停');
    fireEvent.change(input, { target: { value: '全部客户' } });
    fireEvent.click(screen.getByText('保存'));
    expect(container.textContent).toContain('已有同名视图');
    expect(renames).toHaveLength(0);

    fireEvent.change(input, { target: { value: '常用客户' } });
    fireEvent.click(screen.getByText('保存'));
    expect(renames).toEqual(['v-2:常用客户']);
  });

  it('置顶按钮跟着当前视图变：没置顶点一下请求置顶，置顶了就变「取消置顶」', () => {
    const pins: string[] = [];
    const { rerender } = render(
      <SavedViews
        views={[
          { id: 'v-1', name: '常用客户', pinned: true },
          { id: 'v-2', name: '逾期客户' },
        ]}
        activeId="v-2"
        onApply={() => undefined}
        onSave={() => undefined}
        onRename={() => undefined}
        onPin={(id, pinned) => pins.push(`${id}:${pinned}`)}
        onMove={() => undefined}
        onRemove={() => undefined}
      />,
    );
    const pin = screen.getByText('置顶').closest('.t-button') as HTMLElement;
    fireEvent.click(pin);
    expect(pins).toEqual(['v-2:true']);

    // 选中的是已置顶那条：文案翻过来，点一下是取消
    rerender(
      <SavedViews
        views={[
          { id: 'v-1', name: '常用客户', pinned: true },
          { id: 'v-2', name: '逾期客户' },
        ]}
        activeId="v-1"
        onApply={() => undefined}
        onSave={() => undefined}
        onRename={() => undefined}
        onPin={(id, pinned) => pins.push(`${id}:${pinned}`)}
        onMove={() => undefined}
        onRemove={() => undefined}
      />,
    );
    const unpin = screen.getByText('取消置顶').closest('.t-button') as HTMLElement;
    fireEvent.click(unpin);
    expect(pins).toEqual(['v-2:true', 'v-1:false']);
  });

  it('置顶的视图在下拉里带前缀，未置顶的只有名字', () => {
    const { container } = render(
      <SavedViews
        views={[
          { id: 'v-1', name: '常用客户', pinned: true },
          { id: 'v-2', name: '逾期客户' },
        ]}
        activeId="v-1"
        onApply={() => undefined}
        onSave={() => undefined}
        onRename={() => undefined}
        onPin={() => undefined}
        onMove={() => undefined}
        onRemove={() => undefined}
      />,
    );
    const shown = container.querySelector('.t-select .t-input__inner') as HTMLInputElement;
    expect(shown.value).toBe('置顶 · 常用客户');
  });

  const noop = () => undefined;

  it('共享条也进下拉：只有共享条时下拉照样在，选中它值带 shared: 前缀', () => {
    const { container } = render(
      <SavedViews
        views={[]}
        sharedViews={[{ id: 'v-9', name: '逾期工单', ownerName: '林一' }]}
        activeSharedId="v-9"
        onApply={noop}
        onSave={noop}
        onRename={noop}
        onPin={noop}
        onMove={noop}
        onRemove={noop}
      />,
    );
    const shown = container.querySelector('.t-select .t-input__inner') as HTMLInputElement;
    expect(shown.value).toBe('共享 · 逾期工单');
  });

  it('选中共享条只剩说明与「取消共享」：改名、置顶、挪位、删除全不出现', () => {
    const onUnpublish = vi.fn();
    const { container, getByRole } = render(
      <SavedViews
        views={[{ id: 'v-1', name: '我的视图' }]}
        sharedViews={[{ id: 'v-1', name: '我的视图', ownerName: '管理员', mine: true }]}
        activeSharedId="v-1"
        sharedHint="由 管理员 共享，只能套用"
        onApply={noop}
        onSave={noop}
        onRename={noop}
        onPin={noop}
        onMove={noop}
        onRemove={noop}
        onUnpublish={onUnpublish}
      />,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('由 管理员 共享，只能套用');
    expect(text).not.toContain('重命名');
    expect(text).not.toContain('删除视图');
    fireEvent.click(getByRole('button', { name: '取消共享' }));
    expect(onUnpublish).toHaveBeenCalledWith('v-1');
  });

  it('自己的视图被选中才给「共享给同事」；发布过的那条按钮翻成「取消共享」', () => {
    const onPublish = vi.fn();
    const onUnpublish = vi.fn();
    const base = {
      views: [{ id: 'v-1', name: '我的视图' }],
      activeId: 'v-1',
      onApply: noop,
      onSave: noop,
      onRename: noop,
      onPin: noop,
      onMove: noop,
      onRemove: noop,
      onPublish,
      onUnpublish,
    };
    const first = render(<SavedViews {...base} />);
    fireEvent.click(first.getByRole('button', { name: '共享给同事' }));
    expect(onPublish).toHaveBeenCalledWith('v-1');
    first.unmount();

    const second = render(
      <SavedViews {...base} sharedViews={[{ id: 'v-1', name: '我的视图', mine: true }]} />,
    );
    fireEvent.click(second.getByRole('button', { name: '取消共享' }));
    expect(onUnpublish).toHaveBeenCalledWith('v-1');
  });
});

describe('AttachmentField', () => {
  const base = (patch: Record<string, unknown> = {}) => ({
    key: 'attachments',
    type: 'attachment' as const,
    label: '附件',
    value: '[]',
    upload: async () => ({ name: 'a.png', url: 'http://x/a.png', size: 10 }),
    ...patch,
  });

  const pick = async (files: File[]) => {
    const input = document.querySelector('.tds-attach-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files } });
    });
  };

  it('已有附件渲染成行：名字 / 大小 / 档位', () => {
    const value = serializeAttachments([
      { name: '需求.pdf', url: 'http://x/req.pdf', size: 2048, type: 'application/pdf' },
    ]);
    const { container } = render(<AttachmentField field={base({ value })} onChange={() => {}} />);
    const row = container.querySelector('a.tds-attach-item')!;
    expect(row.textContent).toContain('需求.pdf');
    expect(row.textContent).toContain('2.0 KB');
    expect(row.querySelector('.tds-attach-glyph')!.textContent).toBe('PDF');
  });

  it('点 × 只去掉那一条', () => {
    const onChange = vi.fn();
    const value = serializeAttachments([
      { name: 'a.png', url: 'http://x/a.png' },
      { name: 'b.png', url: 'http://x/b.png' },
    ]);
    const { container } = render(<AttachmentField field={base({ value })} onChange={onChange} />);
    fireEvent.click(container.querySelectorAll('.tds-attach-x')[0]!);
    const [, next] = onChange.mock.calls[0] as [string, string];
    expect(parseAttachments(next).map((one) => one.name)).toEqual(['b.png']);
  });

  it('选中的文件传完追加进值里', async () => {
    const onChange = vi.fn();
    render(
      <AttachmentField
        field={base({
          upload: async (picked: File) => ({ name: picked.name, url: `http://x/${picked.name}` }),
        })}
        onChange={onChange}
      />,
    );
    await pick([new File(['x'], 'b.png', { type: 'image/png' })]);
    await act(async () => {});
    const last = onChange.mock.calls.at(-1) as [string, string];
    expect(parseAttachments(last[1]).map((one) => one.name)).toEqual(['b.png']);
  });

  it('到上限就挡下，并把「最多 N 个」写在字段下方', async () => {
    const upload = vi.fn(async () => ({ name: 'a.png', url: 'http://x/a.png' }));
    const value = serializeAttachments([{ name: 'a.png', url: 'http://x/a.png' }]);
    const { container } = render(
      <AttachmentField field={base({ value, maxCount: 1, upload })} onChange={() => {}} />,
    );
    await pick([new File(['x'], 'b.png', { type: 'image/png' })]);
    expect(upload).not.toHaveBeenCalled();
    expect(container.querySelector('.tds-form-tips')!.textContent).toContain('最多 1 个附件');
  });

  it('上传失败的那条留在原地并标红，点「重试」按原文件再传一次', async () => {
    const upload = vi.fn(async (picked: File) => {
      if (upload.mock.calls.length === 1) throw new Error('网络断了');
      return { name: picked.name, url: `http://x/${picked.name}` };
    });
    const onChange = vi.fn();
    const { container } = render(<AttachmentField field={base({ upload })} onChange={onChange} />);
    await pick([new File(['x'], 'd.png', { type: 'image/png' })]);
    await act(async () => {});
    expect(onChange).not.toHaveBeenCalled();
    const failed = container.querySelector('.tds-attach-item.is-failed')!;
    expect(failed.textContent).toContain('d.png');
    expect(failed.textContent).toContain('网络断了');

    await act(async () => {
      fireEvent.click(failed.querySelector('.tds-attach-retry')!);
    });
    expect(container.querySelector('.tds-attach-item.is-failed')).toBeNull();
    const last = onChange.mock.calls.at(-1) as [string, string];
    expect(parseAttachments(last[1]).map((one) => one.name)).toEqual(['d.png']);
  });

  it('拖文件进来时高亮落点，离开就熄掉', () => {
    const { container } = render(<AttachmentField field={base()} onChange={() => {}} />);
    const drop = container.querySelector('.tds-attach-drop')!;
    fireEvent.dragOver(drop);
    expect(drop.className).toContain('is-drag');
    fireEvent.dragLeave(drop);
    expect(drop.className).not.toContain('is-drag');
  });

  it('父层换了值（换条记录）之后，游标跟着走，不把上一条的附件拼进来', async () => {
    const onChange = vi.fn();
    const upload = async (picked: File) => ({
      name: picked.name,
      url: `http://x/${picked.name}`,
    });
    const { rerender } = render(<AttachmentField field={base({ upload })} onChange={onChange} />);
    await pick([new File(['x'], 'old.png', { type: 'image/png' })]);
    await act(async () => {});
    // 父层把刚传好的值回传（真实表单就是这么接的），再换成另一条记录的空值
    const first = onChange.mock.calls.at(-1) as [string, string];
    rerender(<AttachmentField field={base({ upload, value: first[1] })} onChange={onChange} />);
    rerender(<AttachmentField field={base({ upload, value: '[]' })} onChange={onChange} />);
    await pick([new File(['x'], 'new.png', { type: 'image/png' })]);
    await act(async () => {});
    const last = onChange.mock.calls.at(-1) as [string, string];
    expect(parseAttachments(last[1]).map((one) => one.name)).toEqual(['new.png']);
  });

  it('只读时列出附件，但没有选文件区', () => {
    const value = serializeAttachments([{ name: 'a.png', url: 'http://x/a.png' }]);
    const { container } = render(
      <AttachmentField field={base({ value, readonly: true })} onChange={() => {}} />,
    );
    expect(container.querySelectorAll('a.tds-attach-item')).toHaveLength(1);
    expect(container.querySelector('.tds-attach-drop')).toBeNull();
  });
});

describe('列表首屏骨架与「/」快捷键', () => {
  interface Row {
    id: string;
    title: string;
    owner: string;
  }
  const columns: ListColumn<Row>[] = [
    { key: 'title', label: '标题' },
    { key: 'owner', label: '负责人' },
    { key: 'status', label: '状态' },
  ];
  const base = {
    title: '工单中心',
    listTitle: '工单',
    columns,
    rows: [] as Row[],
    rowKey: (row: Row) => row.id,
  };

  it('加载中铺一张表的骨架：行数跟每页条数、格数跟列数，读屏仍听得到「正在加载数据…」', () => {
    const { container } = render(<ListPage {...base} status="loading" pageSize={5} />);
    expect(container.querySelector('.tds-skeleton')?.getAttribute('aria-busy')).toBe('true');
    expect(container.querySelector('.tds-skeleton-sr')?.textContent).toBe('正在加载数据…');
    const rows = container.querySelectorAll('.tds-skeleton-row');
    expect(rows).toHaveLength(5);
    expect(rows[0]!.querySelectorAll('.tds-skeleton-bar')).toHaveLength(3);
    // 还在加载就说「暂无数据」是错的
    expect(container.querySelector('.tds-empty')).toBeNull();
  });

  it('骨架最多 6 行、最少 4 行：一页 20 条也不铺成一片灰', () => {
    const wide = render(<ListPage {...base} status="loading" pageSize={20} />);
    expect(wide.container.querySelectorAll('.tds-skeleton-row')).toHaveLength(6);
    const narrow = render(<ListPage {...base} status="loading" pageSize={2} />);
    expect(narrow.container.querySelectorAll('.tds-skeleton-row')).toHaveLength(4);
  });

  it('数据回来骨架就撤：换成真表，不再叠着灰条', () => {
    const { container } = render(
      <ListPage
        {...base}
        rows={[{ id: 'T-1', title: '登录页偶发白屏', owner: '陈默' }]}
        status="ready"
      />,
    );
    expect(container.querySelector('.tds-skeleton')).toBeNull();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('按 / 就把光标放进搜索框，标题栏右侧挂一枚 kbd 提示', () => {
    const query: QueryField[] = [
      { key: 'keyword', type: 'input', value: '', placeholder: '搜索标题或负责人' },
    ];
    const { container } = render(<ListPage {...base} query={query} />);
    expect(container.querySelector('.tds-shortcut-hint')?.textContent).toContain('/');
    const input = container.querySelector('.tds-query input') as HTMLInputElement;
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(input);
  });

  it('在输入框里按 / 不抢：那是字面斜杠', () => {
    const query: QueryField[] = [{ key: 'keyword', type: 'input', value: '', placeholder: '搜索' }];
    const { container } = render(<ListPage {...base} query={query} />);
    const input = container.querySelector('.tds-query input') as HTMLInputElement;
    fireEvent.keyDown(input, { key: '/' });
    expect(document.activeElement).not.toBe(input);
  });

  it('只有标签筛选时不留 kbd：页面上根本没有搜索框', () => {
    const query: QueryField[] = [
      { key: 'status', type: 'tags', label: '状态', value: 'all', options: [] },
    ];
    const { container } = render(
      <ListPage {...base} rows={[{ id: 'T-1', title: 'x', owner: 'y' }]} query={query} />,
    );
    expect(container.querySelector('.tds-shortcut-hint')).toBeNull();
  });
});

describe('列表「复制链接」', () => {
  interface Row {
    id: string;
    title: string;
  }
  const base = {
    title: '工单中心',
    listTitle: '工单',
    columns: [{ key: 'title', label: '标题' }] as ListColumn<Row>[],
    rows: [{ id: 'T-1', title: '登录页偶发白屏' }] as Row[],
    rowKey: (row: Row) => row.id,
    query: [{ key: 'keyword', type: 'input', value: '', placeholder: '搜索' }] as QueryField[],
  };
  const shareButton = () => screen.getByRole('button', { name: '复制链接' });

  it('给了 onShare 才出现按钮，点一下复制成功就说「链接已复制」', async () => {
    const onShare = vi.fn(() => true);
    render(<ListPage {...base} onShare={onShare} />);
    await act(async () => {
      fireEvent.click(shareButton());
    });
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '链接已复制' })).toBeTruthy();
  });

  it('复制失败不假装成功：说「复制失败」，让人从地址栏手动拿', async () => {
    render(<ListPage {...base} onShare={() => Promise.resolve(false)} />);
    await act(async () => {
      fireEvent.click(shareButton());
    });
    expect(screen.getByRole('button', { name: '复制失败' })).toBeTruthy();
  });

  it('页面不接 onShare 就不渲染：没配剪贴板的业务不该看到一个死按钮', () => {
    const { container } = render(<ListPage {...base} />);
    expect(container.querySelector('.tds-panel-actions')?.textContent ?? '').not.toContain(
      '复制链接',
    );
  });
});

describe('详情骨架、上下条与键盘', () => {
  const fields = [
    { key: 'title', label: '标题', value: '登录页偶发白屏' },
    { key: 'owner', label: '负责人', value: '陈默' },
  ];
  const base = {
    title: '工单详情',
    backLabel: '返回列表',
    fields,
    onBack: () => {},
  };
  const neighbors = {
    prev: { label: '上一单标题', href: '/tickets/T-13', hint: 'T-13' },
    next: { label: '下一单标题', href: '/tickets/T-7', hint: 'T-7' },
    position: '第 1 / 14 条',
  };

  it('加载中铺字段骨架，不再是一个转圈', () => {
    const { container } = render(<DetailPage {...base} status="loading" />);
    expect(container.querySelectorAll('.tds-detail-skeleton-item')).toHaveLength(8);
    expect(container.querySelector('.tds-detail-grid')).toBeNull();
  });

  it('上下条：名字与编号都画出来，点一下只回传 href', () => {
    const onFollow = vi.fn();
    const { container } = render(
      <DetailPage {...base} status="ready" neighbors={neighbors} onFollow={onFollow} />,
    );
    const links = container.querySelectorAll('.tds-detail-nav-link');
    expect(links).toHaveLength(2);
    expect(links[0]!.getAttribute('href')).toBe('/tickets/T-13');
    expect(links[0]!.querySelector('.tds-detail-nav-label')?.textContent).toBe('上一单标题');
    expect(container.querySelector('.tds-detail-nav-pos')?.textContent).toBe('第 1 / 14 条');
    fireEvent.click(links[1]!);
    expect(onFollow).toHaveBeenCalledWith('/tickets/T-7');
  });

  it('第一条没有上一条：左边置灰不可点，右边照常', () => {
    const { container } = render(
      <DetailPage {...base} status="ready" neighbors={{ next: neighbors.next }} />,
    );
    expect(container.querySelector('.tds-detail-nav-link.is-disabled')).not.toBeNull();
    expect(container.querySelectorAll('.tds-detail-nav-link:not(.is-disabled)')).toHaveLength(1);
  });

  it('加载中、找不到时不画上下条：没有「相邻」可言', () => {
    const loading = render(<DetailPage {...base} status="loading" neighbors={neighbors} />);
    expect(loading.container.querySelector('.tds-detail-nav')).toBeNull();
    const missing = render(<DetailPage {...base} status="missing" neighbors={neighbors} />);
    expect(missing.container.querySelector('.tds-detail-nav')).toBeNull();
  });

  it('键盘：E 打开编辑，↑↓ 在相邻记录之间走', () => {
    const onAction = vi.fn();
    const onFollow = vi.fn();
    render(
      <DetailPage
        {...base}
        status="ready"
        actionLabel="编辑工单"
        neighbors={neighbors}
        onAction={onAction}
        onFollow={onFollow}
      />,
    );
    fireEvent.keyDown(window, { key: 'e' });
    expect(onAction).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(onFollow).toHaveBeenLastCalledWith('/tickets/T-7');
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(onFollow).toHaveBeenLastCalledWith('/tickets/T-13');
  });

  it('在输入框里按 e 不会跳去编辑：那是字面字母', () => {
    const onAction = vi.fn();
    const { container } = render(
      <DetailPage {...base} status="ready" actionLabel="编辑工单" onAction={onAction} />,
    );
    const input = document.createElement('input');
    container.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: 'e' });
    expect(onAction).not.toHaveBeenCalled();
  });
});
