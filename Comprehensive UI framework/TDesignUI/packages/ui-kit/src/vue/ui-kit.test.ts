import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { Switch, Checkbox, Popconfirm, Pagination, Select, DatePicker } from 'tdesign-vue-next';
import { parseAttachments, serializeAttachments, themeStore } from '@tdesignui/shared';
import PageHero from './PageHero.vue';
import StatBar from './StatBar.vue';
import TagPicker from './TagPicker.vue';
import EmptyState from './EmptyState.vue';
import ErrorState from './ErrorState.vue';
import ErrorBoundary from './ErrorBoundary.vue';
import AppShell from './AppShell.vue';
import QueryBar from './QueryBar.vue';
import SavedViews from './SavedViews.vue';
import ListPage from './ListPage.vue';
import FormSection from './FormSection.vue';
import SearchSelect from './SearchSelect.vue';
import DetailPage from './DetailPage.vue';
import RelatedList from './RelatedList.vue';
import BatchHistoryDrawer from './BatchHistoryDrawer.vue';
import ConflictNotice from './ConflictNotice.vue';
import AttachmentField from './AttachmentField.vue';
import type { FormField, ListAction, ListColumn, QueryField } from '../contract';

// 主题是全局单例，每个用例结束都复位，避免用例之间串味
afterEach(() => {
  themeStore.set('light');
});

describe('PageHero', () => {
  it('渲染标题，没有副标题就不留空行', () => {
    const wrapper = mount(PageHero, { props: { title: '应用列表' } });
    expect(wrapper.find('h1').text()).toBe('应用列表');
    expect(wrapper.find('p').exists()).toBe(false);
  });

  it('align=center 换成居中样式，副标题照常显示', () => {
    const wrapper = mount(PageHero, {
      props: { title: '欢迎', subtitle: '从这里开始', align: 'center' },
    });
    expect(wrapper.classes()).toContain('tds-hero');
    expect(wrapper.find('p').text()).toBe('从这里开始');
  });
});

describe('StatBar', () => {
  const items = [
    { key: 'total', label: '共', value: '6 张', theme: 'primary' as const },
    { key: 'overdue', label: '逾期', value: '2 张', theme: 'danger' as const },
  ];

  it('每一项都渲染成「标签 + 数字」的块', () => {
    const wrapper = mount(StatBar, { props: { items } });
    const blocks = wrapper.findAll('.tds-stat');
    expect(blocks.length).toBe(2);
    expect(blocks[0]!.find('.tds-stat-label').text()).toBe('共');
    expect(blocks[0]!.find('.tds-stat-value').text()).toBe('6 张');
  });

  it('theme 与 variant 落到 data 属性上，样式由 CSS 读属性决定', () => {
    const wrapper = mount(StatBar, {
      props: { items: [{ key: 'matched', label: '匹配', value: 8, variant: 'outline' as const }] },
    });
    const block = wrapper.find('.tds-stat');
    expect(block.attributes('data-theme')).toBe('default');
    expect(block.attributes('data-variant')).toBe('outline');
  });

  it('数字会补间：先落在起点，再落到新值，单位跟着新值走', async () => {
    const wrapper = mount(StatBar, {
      props: { items: [{ key: 'total', label: '共', value: '6 张' }] },
    });
    const value = (): string => wrapper.find('.tds-stat-value').text();
    expect(value()).toBe('6 张');
    await wrapper.setProps({ items: [{ key: 'total', label: '共', value: '14 个工单' }] });
    // 起点这一帧就该换成新值那一边的单位，不能「6 张 → 14 个工单」混着
    expect(value()).toBe('6 个工单');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await nextTick();
    expect(value()).toBe('14 个工单');
  });

  it('加载中的「—」不把数字抹掉：先留着旧值，真值回来再滚过去', async () => {
    const wrapper = mount(StatBar, {
      props: { items: [{ key: 'total', label: '共', value: '6' }] },
    });
    const value = (): string => wrapper.find('.tds-stat-value').text();
    await wrapper.setProps({ items: [{ key: 'total', label: '共', value: '—' }] });
    expect(value()).toBe('6');
    await wrapper.setProps({ items: [{ key: 'total', label: '共', value: '4' }] });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await nextTick();
    expect(value()).toBe('4');
  });
});

describe('TagPicker', () => {
  it('渲染选项文案，选中的那个用 primary 主题，其余是描边', () => {
    const wrapper = mount(TagPicker, {
      props: {
        label: '状态',
        options: ['all', 'paid'],
        selected: 'paid',
        text: (value: string) => (value === 'paid' ? '已收款' : '全部账单'),
      },
    });
    const tags = wrapper.findAll('.tds-pickable');
    expect(tags.map((tag) => tag.text())).toEqual(['全部账单', '已收款']);
    expect(tags[0]!.classes().join(' ')).toContain('default');
    expect(tags[1]!.classes().join(' ')).toContain('primary');
  });

  it('点一下就把选项值 emit 出去', async () => {
    const wrapper = mount(TagPicker, {
      props: { label: '状态', options: ['all', 'paid'], selected: 'all' },
    });
    await wrapper.findAll('.tds-pickable')[1]!.trigger('click');
    expect(wrapper.emitted('pick')?.[0]).toEqual(['paid']);
  });

  it('多选：点一下加上、再点一下去掉，回传逗号串；点「全部」清空', async () => {
    const add = mount(TagPicker, {
      props: {
        label: '状态',
        options: ['all', 'active', 'paused'],
        selected: 'active',
        multiple: true,
      },
    });
    await add.findAll('.tds-pickable')[2]!.trigger('click');
    expect(add.emitted('pick')?.[0]).toEqual(['active,paused']);
    // 「全部」不再是普通选项：点它等于清空
    await add.findAll('.tds-pickable')[0]!.trigger('click');
    expect(add.emitted('pick')?.[1]).toEqual(['all']);

    const remove = mount(TagPicker, {
      props: {
        label: '状态',
        options: ['all', 'active', 'paused'],
        selected: 'active,paused',
        multiple: true,
      },
    });
    expect(remove.findAll('.tds-pickable').map((tag) => tag.classes().join(' '))).toEqual([
      expect.stringContaining('default'),
      expect.stringContaining('primary'),
      expect.stringContaining('primary'),
    ]);
    // 去掉一个还剩另一个：回传的仍是逗号串
    await remove.findAll('.tds-pickable')[1]!.trigger('click');
    expect(remove.emitted('pick')?.[0]).toEqual(['paused']);

    // 去掉最后一个选中值就回到「全部」
    const last = mount(TagPicker, {
      props: { label: '状态', options: ['all', 'active'], selected: 'active', multiple: true },
    });
    await last.findAll('.tds-pickable')[1]!.trigger('click');
    expect(last.emitted('pick')?.[0]).toEqual(['all']);
  });

  it('有 error 才显示红字，inline 才加一行类名', () => {
    const wrapper = mount(TagPicker, {
      props: {
        label: '状态',
        options: ['all'],
        selected: 'all',
        error: '必须选一个',
        inline: true,
      },
    });
    expect(wrapper.classes()).toContain('tds-field--inline');
    expect(wrapper.find('.tds-field-error').text()).toBe('必须选一个');
  });
});

describe('EmptyState', () => {
  it('把说明文案透给 TDesign 的 Empty', () => {
    const wrapper = mount(EmptyState, { props: { description: '没有已逾期的账单' } });
    expect(wrapper.text()).toContain('没有已逾期的账单');
  });
});

describe('ErrorState', () => {
  it('默认标题与说明都在，没有 detail 与 action 就不渲染那两块', () => {
    const wrapper = mount(ErrorState);
    expect(wrapper.find('.tds-error-title').text()).toBe('这一页没能渲染出来');
    expect(wrapper.find('.tds-error-detail').exists()).toBe(false);
    expect(wrapper.find('.tds-error-actions').exists()).toBe(false);
  });

  it('detail 用 pre 原样展示，有 actionLabel 才出按钮，点了 emit action', async () => {
    const wrapper = mount(ErrorState, {
      props: { title: '页面不存在', detail: 'at Foo.vue:3', actionLabel: '回到首页' },
    });
    expect(wrapper.find('.tds-error-detail').text()).toBe('at Foo.vue:3');
    await wrapper.find('.tds-error-actions button').trigger('click');
    expect(wrapper.emitted('action')).toHaveLength(1);
  });
});

describe('ErrorBoundary', () => {
  // 初始挂载阶段抛错时 Vue 会把错误冒到 app 层，测试里模拟不了；这里都走「挂载后重渲染时抛错」的真实路径
  const makeFlaky = () => {
    const broken = ref(false);
    const Flaky = defineComponent({
      setup() {
        return () => {
          if (broken.value) throw new Error('账单页面炸了');
          return h('div', '正常内容');
        };
      },
    });
    return { broken, Flaky };
  };

  it('子树重渲染时抛错，换成兜底页且 detail 带上原始信息', async () => {
    const { broken, Flaky } = makeFlaky();
    const wrapper = mount(ErrorBoundary, { slots: { default: Flaky } });
    expect(wrapper.text()).toContain('正常内容');

    broken.value = true;
    await nextTick();
    expect(wrapper.find('.tds-error').exists()).toBe(true);
    expect(wrapper.text()).toContain('账单页面炸了');
  });

  it('点重试重新挂载子树：错误消失后能恢复正常内容', async () => {
    const { broken, Flaky } = makeFlaky();
    const wrapper = mount(ErrorBoundary, { slots: { default: Flaky } });
    broken.value = true;
    await nextTick();
    expect(wrapper.find('.tds-error').exists()).toBe(true);

    broken.value = false;
    await wrapper.find('.tds-error-actions button').trigger('click');
    expect(wrapper.find('.tds-error').exists()).toBe(false);
    expect(wrapper.text()).toContain('正常内容');
  });
});

describe('AppShell', () => {
  it('品牌、导航、徽标、页脚都按 props 渲染', () => {
    const wrapper = mount(AppShell, {
      props: { product: '账单中心', stackLabel: 'Vue 版', hint: '骨架由 gen:app 生成' },
      slots: { nav: '<a class="tds-link">账单</a>', default: '<div class="page">内容</div>' },
    });
    expect(wrapper.find('.tds-brand').text()).toBe('账单中心');
    expect(wrapper.find('.tds-links').text()).toBe('账单');
    expect(wrapper.find('.tds-badge').text()).toBe('Vue 版');
    expect(wrapper.find('.tds-hint').text()).toContain('骨架由 gen:app 生成');
    expect(wrapper.find('.page').exists()).toBe(true);
  });

  it('没传 stackLabel / hint 时不渲染徽标与页脚', () => {
    const wrapper = mount(AppShell, { props: { product: '极简' } });
    expect(wrapper.find('.tds-badge').exists()).toBe(false);
    expect(wrapper.find('.tds-footer').exists()).toBe(false);
  });

  it('传了 user 才显示用户名与退出按钮，点了 emit logout', async () => {
    const wrapper = mount(AppShell, { props: { product: '登录态' } });
    expect(wrapper.find('.tds-user').exists()).toBe(false);

    await wrapper.setProps({ product: '登录态', user: '管理员' });
    expect(wrapper.find('.tds-user').text()).toBe('管理员');
    const logout = wrapper.findAll('button').at(-1);
    await logout!.trigger('click');
    expect(wrapper.emitted('logout')).toHaveLength(1);
  });

  it('传了 localeLabel 才有语言按钮，点了只 emit 意图', async () => {
    const plain = mount(AppShell, { props: { product: '语言' } });
    expect(plain.text()).not.toContain('中文');

    const wrapper = mount(AppShell, { props: { product: '语言', localeLabel: '中文' } });
    const button = wrapper.findAll('button').find((item) => item.text() === '中文');
    expect(button).toBeTruthy();
    await button!.trigger('click');
    expect(wrapper.emitted('toggle-locale')).toHaveLength(1);
  });

  it('themeLabel 与 footerTheme 换掉默认的中文', () => {
    const wrapper = mount(AppShell, {
      props: {
        product: 'Shell',
        hint: 'scaffold',
        themeLabel: 'Light',
        footerTheme: 'Theme: Light',
      },
    });
    expect(wrapper.find('.tds-theme-label').text()).toBe('Light');
    expect(wrapper.find('.tds-hint').text()).toBe('Theme: Light · scaffold');
    expect(wrapper.find('header').text()).not.toMatch(/[\u4e00-\u9fa5]/);
  });

  it('刷新权限按钮点了 emit refresh，刷新中换成「刷新中…」', async () => {
    const wrapper = mount(AppShell, { props: { product: '登录态', user: '工单编辑' } });
    const refresh = wrapper.findAll('button').find((button) => button.text() === '刷新权限')!;
    expect(refresh.exists()).toBe(true);
    await refresh.trigger('click');
    expect(wrapper.emitted('refresh')).toHaveLength(1);

    await wrapper.setProps({ refreshing: true });
    expect(wrapper.findAll('button').some((button) => button.text() === '刷新中…')).toBe(true);
    await wrapper.setProps({ refreshing: false, refreshNote: '权限已更新 · 4 项' });
    expect(wrapper.find('.tds-nav-note').text()).toBe('权限已更新 · 4 项');
  });

  it('主题单例一变，文案与 html 属性一起变', async () => {
    const wrapper = mount(AppShell, { props: { product: '主题' } });
    themeStore.set('dark');
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.tds-theme-label').text()).toBe('深色');
    expect(document.documentElement.getAttribute('theme-mode')).toBe('dark');
  });

  it('点开关切到深色，点回来切到浅色', async () => {
    const wrapper = mount(AppShell, { props: { product: '主题' } });
    const toggle = wrapper.findComponent(Switch);
    toggle.vm.$emit('change', true);
    await wrapper.vm.$nextTick();
    expect(themeStore.get()).toBe('dark');
    expect(wrapper.find('.tds-theme-label').text()).toBe('深色');

    wrapper.findComponent(Switch).vm.$emit('change', false);
    await wrapper.vm.$nextTick();
    expect(themeStore.get()).toBe('light');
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
      text: (value: string) => (value === 'paid' ? '已收款' : '全部账单'),
    },
  ];

  it('输入框与标签按字段类型渲染', () => {
    const wrapper = mount(QueryBar, { props: { fields } });
    expect(wrapper.find('input').attributes('placeholder')).toBe('搜索应用');
    expect(wrapper.findAll('.tds-pickable').map((tag) => tag.text())).toEqual([
      '全部账单',
      '已收款',
    ]);
  });

  it('点标签把字段 key 与值一起 emit', async () => {
    const wrapper = mount(QueryBar, { props: { fields } });
    await wrapper.findAll('.tds-pickable')[1]!.trigger('click');
    expect(wrapper.emitted('change')?.[0]).toEqual(['status', 'paid']);
  });

  it('没有 resetLabel 就不渲染重置按钮，传了才渲染并 emit reset', async () => {
    const plain = mount(QueryBar, { props: { fields } });
    expect(plain.find('.tds-query-actions').exists()).toBe(false);

    const wrapper = mount(QueryBar, { props: { fields, resetLabel: '重置条件' } });
    await wrapper.find('.tds-query-actions button').trigger('click');
    expect(wrapper.emitted('reset')).toHaveLength(1);
  });

  it('区间字段渲染起止两个输入，改动按 fromKey / toKey 回传', async () => {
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
    const wrapper = mount(QueryBar, { props: { fields: rangeFields } });
    const range = wrapper.find('.tds-query-range');
    expect(range.exists()).toBe(true);
    expect(range.find('.tds-filter-label').text()).toBe('金额');
    const inputs = range.findAll('input');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]!.element.value).toBe('100');
    expect(inputs[0]!.attributes('placeholder')).toBe('起');

    await inputs[1]!.setValue('500');
    await inputs[1]!.trigger('change');
    expect(wrapper.emitted('change')?.at(-1)).toEqual(['amountTo', '500']);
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
    const wrapper = mount(QueryBar, { props: { fields: fieldsWithDate } });
    const range = wrapper.find('.tds-query-range');
    expect(range.findAll('.t-date-picker')).toHaveLength(2);
    expect(range.findAll('input[type="number"]')).toHaveLength(0);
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

  it('表头、单元格文案、标签与对齐都来自列定义', () => {
    const wrapper = mount(ListPage, { props: baseProps });
    expect(wrapper.find('h1').text()).toBe('账单中心');
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['账单', '金额', '状态']);

    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td');
    expect(wrapper.findAll('tbody tr')).toHaveLength(2);
    expect(cells[0]!.text()).toBe('三月服务费');
    expect(cells[1]!.text()).toBe('¥128000');
    expect(cells[1]!.attributes('data-align')).toBe('right');
    expect(cells[2]!.find('.t-tag').text()).toBe('已收');
  });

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

  it('可改的那一格渲染成可点按钮，点一下交出这一行与列 key', async () => {
    const wrapper = mount(ListPage, { props: { ...baseProps, columns: editableColumns } });
    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td');
    // 没挂 inlineEdit 的列不长按钮：整张表处处可点，反而没人敢动
    expect(cells[0]!.find('button.tds-cell-editable').exists()).toBe(false);
    const button = cells[2]!.find('button.tds-cell-editable');
    expect(button.exists()).toBe(true);
    expect(button.attributes('title')).toBe('点一下就地改这一格');
    await button.trigger('click');
    expect(wrapper.emitted('cellEdit')?.[0]).toEqual([rows[0], 'status']);
  });

  it('编辑那一格换成下拉：候选来自列定义，改了值就交 cellCommit', async () => {
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        columns: editableColumns,
        cellEditing: { rowKey: 'B-1', key: 'status' },
      },
    });
    const select = wrapper
      .findAll('tbody tr')[0]!
      .findAll('td')[2]!
      .find('select.tds-cell-control');
    expect(select.exists()).toBe(true);
    expect(select.findAll('option').map((option) => option.text())).toEqual(['已收', '待收']);
    await select.setValue('pending');
    expect(wrapper.emitted('cellCommit')?.[0]).toEqual([rows[0], 'status', 'pending']);
  });

  it('保存中控件禁用，失败的那一格带红边与原因', () => {
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        columns: editableColumns,
        cellEditing: { rowKey: 'B-1', key: 'status' },
        cellSaving: true,
        // 同一行还挂着行级冲突：格子已经红边说清了，操作列不该再说第二遍
        conflictKeys: ['B-1'],
        cellError: { rowKey: 'B-1', key: 'status', message: '别人刚改过这条' },
      },
    });
    const holder = wrapper.findAll('tbody tr')[0]!.findAll('td')[2]!.find('.tds-cell-editing');
    expect(holder.classes()).toContain('is-error');
    expect(holder.attributes('title')).toBe('别人刚改过这条');
    expect(holder.find('.tds-cell-dot').exists()).toBe(true);
    expect((holder.find('select').element as HTMLSelectElement).disabled).toBe(true);
    expect(wrapper.find('.tds-row-flag').exists()).toBe(false);
  });

  it('自带文案可以整包换掉：计数、分页、操作列都按传进来的串填占位', () => {
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        actions: [{ key: 'markPaid', label: 'Mark paid' }],
        total: 24,
        page: 2,
        selectable: true,
        selectedKeys: ['B-1'],
        batchActions: [{ key: 'remove', label: 'Delete' }],
        texts: {
          selectedCount: '{n} selected',
          clearSelection: 'Clear',
          columnSettings: 'Columns · {visible}/{total}',
          moveUp: 'Up',
          moveDown: 'Down',
          columnReset: 'Reset',
          operations: 'Actions',
          pager: 'Page {page} / {pages} · {total} rows',
          conflict: 'Changed elsewhere',
        },
      },
    });

    expect(wrapper.find('summary').text()).toBe('Columns · 3/3');
    expect(wrapper.find('.tds-batch-bar .tds-hint').text()).toBe('1 selected');
    expect(wrapper.find('.tds-list-pager .tds-hint').text()).toBe('Page 2 / 3 · 24 rows');
    expect(wrapper.findAll('th').at(-1)!.text()).toBe('Actions');
    // 没传的键不跟着飞：列宽手柄还是原来那句
    expect(wrapper.find('.tds-col-resizer').attributes('title')).toBe('拖动调整列宽');
  });

  it('when 不满足的行不渲染按钮，点了 emit action 并带上整行', async () => {
    const actions: ListAction<Row>[] = [
      { key: 'markPaid', label: '标记已收', when: (row) => row.status !== 'paid' },
    ];
    const wrapper = mount(ListPage, { props: { ...baseProps, actions } });

    const buttons = wrapper.findAll('.tds-row-actions button');
    expect(buttons.map((button) => button.text())).toEqual(['标记已收']);
    await buttons[0]!.trigger('click');
    expect(wrapper.emitted('action')?.[0]).toEqual(['markPaid', rows[1]]);
  });

  it('冲突行：只有 conflictKeys 命中的行标出来，操作列挂一句说明', () => {
    const actions: ListAction<Row>[] = [{ key: 'markPaid', label: '标记已收' }];
    const wrapper = mount(ListPage, {
      props: { ...baseProps, actions, conflictKeys: ['B-2'] },
    });
    const trs = wrapper.findAll('tbody tr');
    expect(trs.map((tr) => tr.classes().includes('is-conflict'))).toEqual([false, true]);
    expect(wrapper.findAll('.tds-row-flag').map((flag) => flag.text())).toEqual(['已被别人改过']);

    // 不传就不标，列表与之前一模一样
    const plain = mount(ListPage, { props: { ...baseProps, actions } });
    expect(plain.findAll('.tds-row-flag')).toHaveLength(0);
    expect(plain.findAll('tr.is-conflict')).toHaveLength(0);
  });

  it('保存中：savingKeys 命中的行挂 is-saving 与一句提示，不传就没有', () => {
    const actions: ListAction<Row>[] = [{ key: 'markPaid', label: '标记已收' }];
    const wrapper = mount(ListPage, {
      props: { ...baseProps, actions, savingKeys: ['B-1'] },
    });
    const trs = wrapper.findAll('tbody tr');
    expect(trs.map((tr) => tr.classes().includes('is-saving'))).toEqual([true, false]);
    expect(wrapper.findAll('.tds-row-saving').map((flag) => flag.text())).toEqual(['保存中…']);

    const plain = mount(ListPage, { props: { ...baseProps, actions } });
    expect(plain.findAll('.tds-row-saving')).toHaveLength(0);
    expect(plain.findAll('tr.is-saving')).toHaveLength(0);
  });

  it('scope 插槽：给了一行上下文才画盘，没给连壳都不留', () => {
    const wrapper = mount(ListPage, {
      props: baseProps,
      slots: { scope: '<span class="probe">只看「苏州蓝湾商贸」的工单</span>' },
    });
    expect(wrapper.find('.tds-scope .probe').text()).toBe('只看「苏州蓝湾商贸」的工单');

    const plain = mount(ListPage, { props: baseProps });
    expect(plain.find('.tds-scope').exists()).toBe(false);
  });

  it('空数据显示空态，加载中只显示提示不显示空态', () => {
    const empty = mount(ListPage, { props: { ...baseProps, rows: [] } });
    expect(empty.find('.tds-empty').exists()).toBe(true);

    const loading = mount(ListPage, { props: { ...baseProps, rows: [], status: 'loading' } });
    expect(loading.text()).toContain('正在加载数据');
    expect(loading.find('.tds-empty').exists()).toBe(false);
  });

  it('错误时旧数据保留，错误提示与重试同屏', async () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, status: 'error', error: '接口 500' },
    });
    expect(wrapper.text()).toContain('接口 500');
    // 失败不清空：表还在，只是上面多了一条错误提示
    expect(wrapper.find('.tds-table').exists()).toBe(true);
    await wrapper.find('.tds-alert-row button').trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('错误且没有任何数据时不渲染空表，只留提示与重试', () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, rows: [], status: 'error', error: '接口 500' },
    });
    expect(wrapper.find('.tds-table').exists()).toBe(false);
    expect(wrapper.find('.tds-empty').exists()).toBe(false);
  });

  it('给 errorLinks 时错误下面列出可点的记录，不给就不渲染那一行', async () => {
    const links = [
      { label: '工单 T-1', href: '/tickets/T-1' },
      { label: '工单 T-7', href: '/tickets/T-7' },
    ];
    const wrapper = mount(ListPage, {
      props: { ...baseProps, status: 'error', error: '还被 2 个工单用着', errorLinks: links },
    });
    const anchors = wrapper.findAll('.tds-alert-links a');
    expect(anchors.map((a) => a.text())).toEqual(['工单 T-1', '工单 T-7']);
    expect(anchors.map((a) => a.attributes('href'))).toEqual(['/tickets/T-1', '/tickets/T-7']);
    // 文案与去处是两件事：一句总述 + 可点的明细
    expect(wrapper.text()).toContain('还被 2 个工单用着');
    expect(wrapper.text()).toContain('在用这几条');
    // 组件自己不跳：只把 link 交出去，路由归页面
    await anchors[0].trigger('click');
    expect(wrapper.emitted('errorLink')?.[0]).toEqual([links[0]]);

    const plain = mount(ListPage, { props: { ...baseProps, status: 'error', error: '接口 500' } });
    expect(plain.find('.tds-alert-links').exists()).toBe(false);
  });

  it('一页也留分页栏，每页条数的下拉才调得回去', () => {
    const single = mount(ListPage, { props: { ...baseProps, total: 2, pageSize: 10 } });
    expect(single.find('.tds-list-pager').exists()).toBe(true);
    expect(single.find('.tds-hint').text()).toContain('第 1 / 1 页，共 2 条');

    const wrapper = mount(ListPage, {
      props: { ...baseProps, total: 12, pageSize: 10, page: 2 },
    });
    expect(wrapper.find('.tds-hint').text()).toContain('第 2 / 2 页，共 12 条');
  });

  it('每页条数给 5/10/20/50 四档，切换时把新档位回传', async () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, total: 100, pageSize: 5 },
    });
    const pager = wrapper.findComponent(Pagination);
    expect(pager.props('pageSizeOptions')).toEqual([5, 10, 20, 50]);
    pager.vm.$emit('page-size-change', 20);
    await nextTick();
    expect(wrapper.emitted('pageSizeChange')?.[0]).toEqual([20]);
  });

  it('selectable 时首列是勾选框，勾一行回传主键与整行', async () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, selectable: true, selectedKeys: [] },
    });
    // 表头一个「本页全选」，每行一个；列设置面板里的勾选框不算
    const boxes = wrapper
      .findAllComponents(Checkbox)
      .filter((box) => !box.element.closest('.tds-column-menu'));
    expect(boxes).toHaveLength(3);

    boxes[1]!.vm.$emit('change', true);
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('selectionChange')?.[0]).toEqual([['B-1'], [rows[0]]]);
  });

  it('表头勾选把本页全选，再点一次全不选', async () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, selectable: true, selectedKeys: ['B-1'] },
    });
    const header = wrapper
      .findAllComponents(Checkbox)
      .filter((box) => !box.element.closest('.tds-column-menu'))[0]!;
    // 只选中了一条：表头是 indeterminate，不是勾满
    expect(header.props('indeterminate')).toBe(true);

    header.vm.$emit('change', true);
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('selectionChange')?.[0]?.[0]).toEqual(['B-1', 'B-2']);

    await wrapper.setProps({ selectedKeys: ['B-1', 'B-2'] });
    header.vm.$emit('change', false);
    expect(wrapper.emitted('selectionChange')?.[1]?.[0]).toEqual([]);
  });

  it('选中后出现批量栏，按钮回传 key 与选中行，清空回传空数组', async () => {
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        selectable: true,
        selectedKeys: ['B-2'],
        batchActions: [{ key: 'export', label: '导出选中' }],
      },
    });
    const bar = wrapper.find('.tds-batch-bar');
    expect(bar.text()).toContain('已选 1 条');

    await bar.findAll('button')[0]!.trigger('click');
    expect(wrapper.emitted('batchAction')?.[0]).toEqual(['export', [rows[1]], ['B-2']]);

    await bar.findAll('button')[1]!.trigger('click');
    expect(wrapper.emitted('selectionChange')?.[0]).toEqual([[], []]);
  });

  it('选中里有本页没有的行：条数与回传主键都按全量算', async () => {
    const counts: number[] = [];
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        selectable: true,
        selectedKeys: ['B-2', 'B-9'],
        batchActions: [
          {
            key: 'delete',
            label: '批量删除',
            confirm: (count) => {
              counts.push(count);
              return `确定删除 ${count} 条？`;
            },
          },
        ],
      },
    });
    expect(wrapper.find('.tds-batch-bar').text()).toContain('已选 2 条');

    await wrapper.findAllComponents(Popconfirm)[0]!.vm.$emit('confirm');
    expect(counts).toEqual([2]);
    expect(wrapper.emitted('batchAction')?.[0]?.[1]).toEqual([rows[1]]);
    expect(wrapper.emitted('batchAction')?.[0]?.[2]).toEqual(['B-2', 'B-9']);
  });

  it('没开 selectable 不出勾选框，也不会凭空出现批量栏', () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, selectedKeys: ['B-1'], batchActions: [{ key: 'x', label: '导出' }] },
    });
    expect(wrapper.find('.tds-table-check').exists()).toBe(false);
    expect(wrapper.find('.tds-batch-bar').exists()).toBe(false);
  });

  it('可排序表头：回传列 key 与 Shift 状态，多列排序带方向与序号', async () => {
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        columns: columns.map((column) => ({ ...column, sortable: true })),
        sorts: [
          { key: 'amount', order: 'desc' },
          { key: 'title', order: 'asc' },
        ],
      },
    });
    const heads = wrapper.findAll('th');
    expect(heads[1]!.attributes('aria-sort')).toBe('descending');
    expect(heads[1]!.find('.tds-sort-arrow').text()).toBe('▼');
    expect(heads[1]!.find('.tds-sort-index').text()).toBe('1');
    // 次要排序列有箭头与序号，但 aria-sort 只挂在第一列
    expect(heads[0]!.attributes('aria-sort')).toBeUndefined();
    expect(heads[0]!.find('.tds-sort-index').text()).toBe('2');

    await heads[0]!.find('button').trigger('click');
    expect(wrapper.emitted('sortChange')?.[0]).toEqual(['title', false]);
    await heads[2]!.find('button').trigger('click', { shiftKey: true });
    expect(wrapper.emitted('sortChange')?.[1]).toEqual(['status', true]);
  });

  it('列没标 sortable 就保持纯文本表头，不发排序事件', () => {
    const wrapper = mount(ListPage, { props: baseProps });
    expect(wrapper.findAll('.tds-sort-head')).toHaveLength(0);
  });

  it('列设置：勾掉的列不渲染，标题给出「显示 / 总数」', () => {
    const wrapper = mount(ListPage, { props: { ...baseProps, hiddenColumns: ['amount'] } });
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['账单', '状态']);
    expect(wrapper.find('.tds-column-settings summary').text()).toContain('2/3');
  });

  it('列设置：勾选回传列 key，只剩一列时不能再取消', async () => {
    const wrapper = mount(ListPage, {
      props: { ...baseProps, hiddenColumns: ['amount', 'status'] },
    });
    const boxes = wrapper.findAllComponents(Checkbox);
    // 勾选框顺序跟列一致：账单、金额、状态
    await boxes[2]!.vm.$emit('change', true);
    expect(wrapper.emitted('columnToggle')?.[0]).toEqual(['status']);
    expect(boxes[0]!.props('disabled')).toBe(true);
  });

  it('列顺序：按 columnOrder 渲染，没进顺序表的列保持原序跟在后面', () => {
    const wrapper = mount(ListPage, { props: { ...baseProps, columnOrder: ['status', 'bill'] } });
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['状态', '账单', '金额']);
  });

  it('列设置：上移/下移只回传意向，第一列不能上移、最后一列不能下移', async () => {
    const wrapper = mount(ListPage, { props: baseProps });
    const rows = wrapper.findAll('.tds-column-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]!.find('button').attributes('disabled')).toBeDefined();
    expect(rows[2]!.findAll('button')[1]!.attributes('disabled')).toBeDefined();

    await rows[1]!.find('button').trigger('click');
    expect(wrapper.emitted('columnMove')?.[0]).toEqual(['amount', -1]);
  });

  it('列宽：columnWidths 落到 colgroup，表头同步同一宽度', () => {
    const wrapper = mount(ListPage, { props: { ...baseProps, columnWidths: { amount: 240 } } });
    expect(wrapper.find('colgroup').html()).toContain('width: 240px');
    expect(wrapper.findAll('th')[1]!.attributes('style')).toContain('240px');
  });

  it('拖列宽：拖动中即时预览，松手才回传夹在 64–640 的像素值', async () => {
    const wrapper = mount(ListPage, { props: baseProps });
    const handle = wrapper.findAll('.tds-col-resizer')[0]!;
    await handle.trigger('pointerdown', { clientX: 100 });
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300 }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('colgroup').html()).toContain('width: 200px');

    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 300 }));
    // 只在松手时回传一次：拖动过程中页面不需要跟着存盘
    expect(wrapper.emitted('columnResize')).toEqual([['title', 200]]);
  });

  it('列设置底部：恢复默认只回传意向，状态说明按 columnHint 显示', async () => {
    const wrapper = mount(ListPage, { props: { ...baseProps, columnHint: '已同步到账号' } });
    expect(wrapper.find('.tds-column-hint').text()).toBe('已同步到账号');

    const reset = wrapper.find('.tds-column-footer button');
    expect(reset.text()).toBe('恢复默认');
    await reset.trigger('click');
    expect(wrapper.emitted('columnReset')).toHaveLength(1);
  });

  it('列设置底部：不传 columnHint 只留按钮，不留空 span', () => {
    const wrapper = mount(ListPage, { props: baseProps });
    expect(wrapper.find('.tds-column-footer').exists()).toBe(true);
    expect(wrapper.find('.tds-column-hint').exists()).toBe(false);
  });

  it('合计行：不传 summaryRow 就不多一行', () => {
    const wrapper = mount(ListPage, { props: baseProps });
    expect(wrapper.find('tfoot').exists()).toBe(false);
  });

  it('合计行：label 落在第一列，其余按列 key 摆，缺的列留空', () => {
    const wrapper = mount(ListPage, {
      props: {
        ...baseProps,
        summaryRow: { label: '合计', hint: '全部 2 条合计', cells: { amount: '¥1,088,000' } },
      },
    });
    const foot = wrapper.find('tfoot');
    expect(foot.exists()).toBe(true);
    expect(foot.find('tr').attributes('title')).toBe('全部 2 条合计');
    const cells = foot.findAll('td');
    expect(cells).toHaveLength(3);
    expect(cells[0]!.text()).toBe('合计');
    expect(cells[0]!.classes()).toContain('tds-table-total-label');
    expect(cells[1]!.text()).toBe('¥1,088,000');
    // 没给文案的列空着，而不是把上一列的值顶过来
    expect(cells[2]!.text()).toBe('');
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
    const wrapper = mount(FormSection, { props: { fields } });
    expect(wrapper.findAll('input')).toHaveLength(2);
    expect(wrapper.find('input').attributes('placeholder')).toBe('2-20 个字');
    expect(wrapper.findAll('.tds-pickable').map((tag) => tag.text())).toEqual(['电商', '工具']);
  });

  it('错误文案顶替 hint 显示，没错误的字段显示 hint', () => {
    const wrapper = mount(FormSection, { props: { fields } });
    expect(wrapper.text()).toContain('应用名不能为空');
    expect(wrapper.text()).toContain('负责人说明');
    expect(wrapper.text()).not.toContain('应用名必填');
  });

  it('保存中按钮转圈，整段错误显示在字段上方', () => {
    const wrapper = mount(FormSection, { props: { fields, submitting: true, error: '后端 500' } });
    expect(wrapper.text()).toContain('后端 500');
    expect(wrapper.find('.tds-form-actions button').classes()).toContain('t-is-loading');
  });

  it('备用动作：给了才渲染，点了 emit secondary，说明跟着按钮走', async () => {
    const wrapper = mount(FormSection, {
      props: { fields, secondary: { label: '仍然保存我的', note: '会覆盖对方的改动' } },
    });
    expect(wrapper.text()).toContain('会覆盖对方的改动');
    const force = wrapper
      .findAll('.tds-form-actions button')
      .find((button) => button.text() === '仍然保存我的');
    await force!.trigger('click');
    expect(wrapper.emitted('secondary')).toHaveLength(1);

    // 没给 secondary 的弹层（普通新建）不渲染这个按钮
    const plain = mount(FormSection, { props: { fields } });
    expect(plain.text()).not.toContain('仍然保存我的');
  });

  it('标签选择回传字段 key 与值，保存与取消各自 emit', async () => {
    const wrapper = mount(FormSection, { props: { fields, hint: '编号不变' } });
    await wrapper.findAll('.tds-pickable')[1]!.trigger('click');
    expect(wrapper.emitted('change')?.[0]).toEqual(['category', '工具']);

    const buttons = wrapper.findAll('.tds-form-actions button');
    await buttons[0]!.trigger('click');
    await buttons[1]!.trigger('click');
    expect(wrapper.emitted('submit')).toHaveLength(1);
    expect(wrapper.emitted('cancel')).toHaveLength(1);
    expect(wrapper.text()).toContain('编号不变');
  });

  it('columns=2 时字段进两列栅格，多行文本与 wide 字段占满整行', () => {
    const wrapper = mount(FormSection, {
      props: {
        columns: 2,
        fields: [
          { key: 'hours', type: 'input', label: '工时', value: '2', inputType: 'number' },
          { key: 'note', type: 'input', label: '备注', value: '', inputType: 'textarea' },
          { key: 'owner', type: 'input', label: '负责人', value: '', wide: true },
        ],
      },
    });
    expect(wrapper.find('.tds-form-fields').classes()).toContain('tds-form-fields--grid');
    expect(wrapper.findAll('.tds-form-field.is-wide')).toHaveLength(2);
  });

  it('inputType=password 时渲染密码框，默认仍是文本框', () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [
          { key: 'username', type: 'input', label: '账号', value: 'admin' },
          { key: 'password', type: 'input', label: '密码', value: 'admin', inputType: 'password' },
        ],
      },
    });
    const inputs = wrapper.findAll('input');
    expect(inputs.map((input) => input.attributes('type'))).toEqual(['text', 'password']);
  });

  it('number 落到数字输入、date 用日期选择器、textarea 用多行控件', async () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [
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
        ],
      },
    });
    expect(wrapper.find('input').attributes('type')).toBe('number');
    expect(wrapper.find('.t-date-picker').exists()).toBe(true);
    expect(wrapper.find('textarea').exists()).toBe(true);
    // 标签一律在框外（框里只留占位提示），三个字段各一条
    expect(wrapper.findAll('.tds-form-label').map((label) => label.text())).toEqual([
      '工时',
      '截止日期',
      '备注',
    ]);
    expect(wrapper.text()).toContain('最多 200 个字');

    await wrapper.find('textarea').setValue('先复现再修，补一条回归');
    expect(wrapper.emitted('change')?.[0]).toEqual(['note', '先复现再修，补一条回归']);
  });

  it('date 字段的占位是「请选择日期」，空串也算没给（两端同一句）', () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [
          {
            key: 'dueAt',
            type: 'input',
            label: '截止日期',
            value: '',
            placeholder: '',
            inputType: 'date',
          },
        ],
      },
    });
    // TDesign 自己把 '' 当「没给」，会回落到它内部的默认值；这里断言我们传下去的就是那句，
    // 免得哪天换控件时这行悄悄变成空输入框
    expect(wrapper.findComponent(DatePicker).props('placeholder')).toBe('请选择日期');
  });

  it('texts 能换掉日期占位：只传要改的那条，别的仍走中文默认', () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [{ key: 'dueAt', type: 'input', label: '截止日期', value: '', inputType: 'date' }],
        texts: { datePlaceholder: 'Pick a date' },
      },
    });
    expect(wrapper.findComponent(DatePicker).props('placeholder')).toBe('Pick a date');
  });

  it('select 字段渲染下拉框，候选项来自调用方', () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [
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
        ],
      },
    });
    expect(wrapper.find('.t-select').exists()).toBe(true);
    expect(wrapper.text()).toContain('客户');
    expect(wrapper.text()).toContain('关联客户档案，可不填');
  });

  it('readonly 字段控件禁用、值照常显示，标签只读时不改', async () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [
          {
            key: 'note',
            type: 'input',
            label: '处理备注',
            value: '线上复现，导出接口 502',
            inputType: 'textarea',
            readonly: true,
          },
          { key: 'title', type: 'input', label: '工单标题', value: '登录页偶发白屏' },
          {
            key: 'status',
            type: 'tags',
            label: '状态',
            options: ['open', 'doing'],
            value: 'open',
            readonly: true,
          },
        ],
      },
    });
    expect(wrapper.find('textarea').attributes('disabled')).toBeDefined();
    expect(wrapper.find('textarea').element.value).toBe('线上复现，导出接口 502');
    // 没标 readonly 的字段照常能改
    await wrapper.find('input').setValue('登录页偶发白屏（已修）');
    expect(wrapper.emitted('change')?.[0]).toEqual(['title', '登录页偶发白屏（已修）']);
    // 只读标签点了不发事件
    expect(wrapper.findAll('.tds-pickable.is-disabled')).toHaveLength(2);
    await wrapper.findAll('.tds-pickable')[0]!.trigger('click');
    expect(wrapper.emitted('change')?.filter((args) => args[0] === 'status')).toHaveLength(0);
  });

  it('sections 按时段分组渲染：段标题按序出现，字段回到自己那一段', () => {
    const wrapper = mount(FormSection, {
      props: {
        fields,
        sections: [
          { title: '基本信息', fields: [fields[0]!] },
          { title: '负责人', fields: [fields[1]!, fields[2]!] },
        ],
      },
    });
    expect(wrapper.findAll('.tds-form-group-title').map((title) => title.text())).toEqual([
      '基本信息',
      '负责人',
    ]);
    const groups = wrapper.findAll('.tds-form-group');
    expect(groups).toHaveLength(2);
    expect(groups[0]!.findAll('input')).toHaveLength(1);
    expect(groups[1]!.findAll('input')).toHaveLength(1);
    expect(groups[1]!.findAll('.tds-pickable')).toHaveLength(2);
  });

  it('不传 sections 就是原来的平铺：没有段标题，字段仍在一个容器里', () => {
    const wrapper = mount(FormSection, { props: { fields } });
    expect(wrapper.findAll('.tds-form-group-title')).toHaveLength(0);
    expect(wrapper.findAll('.tds-form-group')).toHaveLength(1);
    expect(wrapper.findAll('.tds-form-fields')).toHaveLength(1);
    expect(wrapper.findAll('input')).toHaveLength(2);
  });

  it('select 带 search 时走远程：敲字防抖只发最后一次，结果点一下回传值', async () => {
    const run = vi.fn(async (keyword: string) =>
      keyword.includes('苏')
        ? [{ value: 'C-1002', label: '苏州蓝湾商贸' }]
        : [{ value: 'C-1001', label: '徐州云仓供应链有限公司' }],
    );
    const wrapper = mount(FormSection, {
      props: {
        fields: [
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: '',
            options: [{ value: 'C-1001', label: '徐州云仓供应链有限公司' }],
            search: { run, placeholder: '输入客户名称搜索', emptyHint: '没搜到客户' },
          },
        ],
      },
    });
    // 候选只在聚焦或敲字时展开：先聚焦，再验兜底列表
    const input = wrapper.find('.tds-search-input');
    expect(input.exists()).toBe(true);
    await input.trigger('focus');
    // 没敲字时先用兜底候选项，省得一片空白
    expect(wrapper.findAll('.tds-search-option').map((item) => item.text())).toEqual([
      '徐州云仓供应链有限公司C-1001',
    ]);

    await input.setValue('苏');
    await input.setValue('苏州');
    // 防抖期内一次都没发
    expect(run).not.toHaveBeenCalled();
    await new Promise((done) => setTimeout(done, 320));
    await nextTick();
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith('苏州');
    expect(wrapper.findAll('.tds-search-option').map((item) => item.text())).toEqual([
      '苏州蓝湾商贸C-1002',
    ]);

    await wrapper.findAll('.tds-search-option')[0]!.trigger('click');
    expect(wrapper.emitted('change')?.[0]).toEqual(['customerId', 'C-1002']);
  });

  it('远程搜索没结果时给一句话，清空关键字回到兜底列表', async () => {
    const run = vi.fn(async () => []);
    const wrapper = mount(FormSection, {
      props: {
        fields: [
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: '',
            options: [{ value: 'C-1001', label: '徐州云仓供应链有限公司' }],
            search: { run, emptyHint: '没搜到客户' },
          },
        ],
      },
    });
    const input = wrapper.find('.tds-search-input');
    await input.trigger('focus');
    await input.setValue('不存在的');
    await new Promise((done) => setTimeout(done, 320));
    await nextTick();
    expect(wrapper.findAll('.tds-search-option')).toHaveLength(0);
    expect(wrapper.text()).toContain('没搜到客户');

    await input.setValue('');
    await nextTick();
    expect(wrapper.findAll('.tds-search-option')).toHaveLength(1);
  });

  it('远程搜索字段只读时不给搜，当前值照常显示', () => {
    const wrapper = mount(FormSection, {
      props: {
        fields: [
          {
            key: 'customerId',
            type: 'select',
            label: '客户',
            value: 'C-1002',
            options: [{ value: 'C-1002', label: '苏州蓝湾商贸' }],
            search: { run: async () => [] },
            readonly: true,
          },
        ],
      },
    });
    expect(wrapper.find('.tds-search-input').exists()).toBe(false);
    expect(wrapper.text()).toContain('苏州蓝湾商贸');
    expect(wrapper.text()).toContain('只能查看');
  });

  it('多选时点一条拼一段编号，已选中的不再出现在候选里', async () => {
    const options = [
      { value: 'C-1001', label: '徐州云仓供应链有限公司' },
      { value: 'C-1002', label: '苏州蓝湾商贸' },
      { value: 'C-1003', label: '杭州拾光文化传媒' },
    ];
    const wrapper = mount(SearchSelect, {
      props: { label: '抄送客户', value: '', options, multiple: true },
    });
    await wrapper.find('.tds-search-input').trigger('focus');
    await wrapper.findAll('.tds-search-option')[0]!.trigger('click');
    expect(wrapper.emitted('pick')?.[0]).toEqual(['C-1001']);

    // 调用方把新值送回来：第一项变成胶囊，候选里只剩其余两条
    await wrapper.setProps({ value: 'C-1001' });
    await nextTick();
    expect(wrapper.findAll('.tds-search-chip')).toHaveLength(1);
    expect(wrapper.find('.tds-search-chip').text()).toContain('徐州云仓供应链有限公司');
    expect(wrapper.findAll('.tds-search-option').map((item) => item.text())).toEqual([
      '苏州蓝湾商贸C-1002',
      '杭州拾光文化传媒C-1003',
    ]);

    await wrapper.findAll('.tds-search-option')[0]!.trigger('click');
    expect(wrapper.emitted('pick')?.[1]).toEqual(['C-1001,C-1002']);
  });

  it('多选点 × 只去掉那一项，「清除」清空全部', async () => {
    const wrapper = mount(SearchSelect, {
      props: {
        label: '抄送客户',
        value: 'C-1001,C-1003',
        options: [
          { value: 'C-1001', label: '徐州云仓供应链有限公司' },
          { value: 'C-1003', label: '杭州拾光文化传媒' },
        ],
        multiple: true,
      },
    });
    expect(wrapper.findAll('.tds-search-chip')).toHaveLength(2);
    await wrapper.findAll('.tds-search-chip-x')[1]!.trigger('click');
    expect(wrapper.emitted('pick')?.[0]).toEqual(['C-1001']);
    await wrapper.find('.tds-search-clear').trigger('click');
    expect(wrapper.emitted('pick')?.[1]).toEqual(['']);
  });

  it('没有远程搜索时按关键字过滤本地候选，只读时只展示不能改', async () => {
    const options = [
      { value: 'C-1001', label: '徐州云仓供应链有限公司' },
      { value: 'C-1002', label: '苏州蓝湾商贸' },
    ];
    const wrapper = mount(SearchSelect, {
      props: { label: '抄送客户', value: '', options, multiple: true },
    });
    await wrapper.find('.tds-search-input').setValue('苏州');
    expect(wrapper.findAll('.tds-search-option').map((item) => item.text())).toEqual([
      '苏州蓝湾商贸C-1002',
    ]);

    await wrapper.setProps({ value: 'C-1002', readonly: true });
    await nextTick();
    expect(wrapper.find('.tds-search-input').exists()).toBe(false);
    expect(wrapper.find('.tds-search-chip-x').exists()).toBe(false);
    expect(wrapper.text()).toContain('苏州蓝湾商贸');
    expect(wrapper.text()).toContain('只能查看');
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

  it('ready 时按 label / value 铺字段，带 tag 的字段渲染标签，长文本占满', () => {
    const wrapper = mount(DetailPage, {
      props: {
        title: '工单详情',
        subtitle: '只读查看',
        backLabel: '返回列表',
        fields,
        status: 'ready',
      },
    });
    expect(wrapper.findAll('.tds-detail-label').map((node) => node.text())).toEqual([
      '编号',
      '工单标题',
      '状态',
      '备注',
    ]);
    expect(wrapper.findAll('.tds-detail-value').map((node) => node.text().trim())).toEqual([
      'T-3001',
      '导出没反应',
      '待处理',
      '第一行\n第二行',
    ]);
    // 备注本身声明了 wide；状态是第 3 个、独占左格，被补成整行（见 resolveDetailWide）
    expect(wrapper.findAll('.tds-detail-field').map((node) => node.classes('is-wide'))).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(wrapper.text()).toContain('返回列表');
  });

  it('missing 与 error 各自走空态 / 出错态，不渲染字段', async () => {
    const missing = mount(DetailPage, {
      props: { title: '工单详情', backLabel: '返回列表', fields, status: 'missing' },
    });
    expect(missing.find('.tds-detail-grid').exists()).toBe(false);
    expect(missing.text()).toContain('这条记录不存在');

    const failed = mount(DetailPage, {
      props: {
        title: '工单详情',
        backLabel: '返回列表',
        fields,
        status: 'error',
        error: '后端 502',
      },
    });
    expect(failed.text()).toContain('后端 502');
    expect(failed.find('[role="alert"]').exists()).toBe(true);
  });

  it('点返回会通知外层', async () => {
    const wrapper = mount(DetailPage, {
      props: { title: '工单详情', backLabel: '返回列表', fields, status: 'ready' },
    });
    await wrapper.findAll('button')[0]?.trigger('click');
    expect(wrapper.emitted('back')).toHaveLength(1);
  });

  it('给了 sections 就按段渲染：每段一个标题、段内字段归位，空段不画', () => {
    const wrapper = mount(DetailPage, {
      props: {
        title: '工单详情',
        backLabel: '返回列表',
        fields,
        status: 'ready',
        sections: [
          { title: '基本信息', fields: [fields[0]!, fields[1]!] },
          { title: '处理情况', fields: [fields[2]!] },
          { title: '备注', fields: [] },
        ],
      },
    });
    expect(wrapper.findAll('.tds-detail-group')).toHaveLength(2);
    expect(wrapper.findAll('.tds-detail-group-title').map((node) => node.text())).toEqual([
      '基本信息',
      '处理情况',
    ]);
    const groups = wrapper.findAll('.tds-detail-group');
    expect(groups[0]!.findAll('.tds-detail-label').map((node) => node.text())).toEqual([
      '编号',
      '工单标题',
    ]);
    expect(groups[1]!.findAll('.tds-detail-label').map((node) => node.text())).toEqual(['状态']);
    // 不给 sections 时仍是一条路径：一张网格、没有小标题
    const flat = mount(DetailPage, {
      props: { title: '工单详情', backLabel: '返回列表', fields, status: 'ready' },
    });
    expect(flat.findAll('.tds-detail-group-title')).toHaveLength(0);
    expect(flat.findAll('.tds-detail-field')).toHaveLength(4);
  });

  it('带 href 的字段画成链接：真地址留着，左键交给外层走路由', async () => {
    const wrapper = mount(DetailPage, {
      props: {
        title: '工单详情',
        backLabel: '返回列表',
        status: 'ready',
        fields: [
          ...fields,
          { key: 'customerId', label: '客户', value: '苏州蓝湾商贸', href: '/customers/C-1002' },
          // 关联为空：值是「—」，也不给链接可点
          { key: 'owner', label: '负责人', value: '' },
        ],
      },
    });
    const link = wrapper.find('.tds-detail-link');
    expect(link.exists()).toBe(true);
    expect(link.attributes('href')).toBe('/customers/C-1002');
    expect(link.text()).toBe('苏州蓝湾商贸');
    // 空值那格还是灰字，不会被画成链接
    expect(wrapper.findAll('.tds-detail-link')).toHaveLength(1);

    await link.trigger('click');
    expect(wrapper.emitted('follow')).toEqual([['/customers/C-1002']]);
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
    const few = mount(RelatedList, {
      props: {
        title: '该客户的工单',
        rows,
        total: 2,
        emptyText: '还没有工单',
        moreLabel: '看全部 2 条',
      },
    });
    expect(few.find('.tds-related-more').exists()).toBe(false);
    expect(few.findAll('.tds-related-row')).toHaveLength(2);

    const many = mount(RelatedList, {
      props: {
        title: '该客户的工单',
        rows,
        total: 14,
        emptyText: '还没有工单',
        moreLabel: '看全部 14 条',
      },
    });
    expect(many.find('.tds-related-more').text()).toBe('看全部 14 条');
  });

  it('点行把真地址交给外层，点「看全部」走 more：组件自己不认路由', async () => {
    const wrapper = mount(RelatedList, {
      props: {
        title: '该客户的工单',
        rows,
        total: 14,
        emptyText: '还没有工单',
        moreLabel: '看全部 14 条',
      },
    });
    await wrapper.findAll('.tds-related-row')[1].trigger('click');
    expect(wrapper.emitted('follow')).toEqual([['/tickets/T-7']]);
    await wrapper.find('.tds-related-more').trigger('click');
    expect(wrapper.emitted('more')).toHaveLength(1);
  });

  it('空态与出错各说一句：出错时不显示「还没有」，免得两句话打架', () => {
    const empty = mount(RelatedList, {
      props: {
        title: '该客户的工单',
        rows: [],
        total: 0,
        emptyText: '这个客户还没有工单',
        moreLabel: '',
      },
    });
    expect(empty.find('.tds-related-note').text()).toBe('这个客户还没有工单');
    expect(empty.find('.tds-related-rows').exists()).toBe(false);

    const failed = mount(RelatedList, {
      props: {
        title: '该客户的工单',
        rows: [],
        total: 0,
        emptyText: '这个客户还没有工单',
        moreLabel: '',
        error: '取不到这一栏',
      },
    });
    expect(failed.find('.tds-related-note--error').text()).toBe('取不到这一栏');
    expect(failed.text()).not.toContain('这个客户还没有工单');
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
  const mountDrawer = (props: Record<string, unknown> = {}) =>
    mount(BatchHistoryDrawer, {
      props: { open: true, rows, texts, ...props },
      attachTo: document.body,
    });

  it('关着就不占屏幕：一个节点都不往 body 里塞', () => {
    const wrapper = mount(BatchHistoryDrawer, {
      props: { open: false, rows, texts },
      attachTo: document.body,
    });
    expect(document.body.querySelector('.tds-batch-drawer')).toBeNull();
    wrapper.unmount();
  });

  it('一张单子一行：时间、条数、改了什么、动了哪几条都在', () => {
    const wrapper = mountDrawer();
    const items = document.body.querySelectorAll('.tds-batch-item');
    expect(items).toHaveLength(3);
    const first = items[0] as HTMLElement;
    expect(first.querySelector('.tds-batch-item-time')?.textContent).toBe('2026-12-26 10:20:11');
    expect(first.querySelector('.tds-batch-item-count')?.textContent).toBe('5 条');
    expect(first.querySelector('.tds-batch-item-field')?.textContent).toBe('状态');
    expect(first.querySelector('.tds-batch-item-value')?.textContent).toBe('处理中');
    expect(first.querySelector('.tds-batch-item-ids')?.textContent).toContain('T-5');
    wrapper.unmount();
  });

  it('撤过的与过期的都留着，但只有还能撤的那张给按钮', () => {
    const wrapper = mountDrawer();
    const items = document.body.querySelectorAll('.tds-batch-item');
    expect(items[0].querySelector('.tds-batch-item-undo')).not.toBeNull();
    expect(items[1].querySelector('.tds-batch-item-undo')).toBeNull();
    expect(items[1].textContent).toContain('已撤回');
    expect(items[2].querySelector('.tds-batch-item-undo')).toBeNull();
    expect(items[2].textContent).toContain('已过期');
    wrapper.unmount();
  });

  it('点撤回把单号交出去，点遮罩、按 Esc 都关掉：组件自己不认路由与接口', async () => {
    const onUndo = vi.fn();
    const onClose = vi.fn();
    const wrapper = mount(BatchHistoryDrawer, {
      props: { open: true, rows, texts, onUndo, onClose },
      attachTo: document.body,
    });
    (document.body.querySelector('.tds-batch-item-undo') as HTMLButtonElement).click();
    (document.body.querySelector('.tds-batch-drawer-mask') as HTMLElement).click();
    await nextTick();
    expect(wrapper.emitted('undo')).toEqual([['B3']]);
    expect(wrapper.emitted('close')).toHaveLength(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await nextTick();
    expect(wrapper.emitted('close')).toHaveLength(2);
    wrapper.unmount();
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
    const wrapper = mount(ConflictNotice, { props: { conflict: null, texts } });
    expect(wrapper.find('.tds-conflict').exists()).toBe(false);
  });

  it('撞车时说清哪一条、谁改的、什么时候改的', () => {
    const wrapper = mount(ConflictNotice, {
      props: {
        conflict: { label: '本周待处理', meta: '林一 · 2026-12-26 14:02:09' },
        texts,
      },
    });
    expect(wrapper.find('.tds-conflict-title').text()).toContain('刚被别人改过');
    expect(wrapper.find('.tds-conflict-label').text()).toBe('本周待处理');
    expect(wrapper.find('.tds-conflict-meta').text()).toBe('林一 · 2026-12-26 14:02:09');
    expect(wrapper.find('.tds-conflict-hint').text()).toBe(texts.hint);
  });

  it('两个按钮各交一件事；覆盖中两个都禁掉，主按钮说「正在覆盖…」', async () => {
    const wrapper = mount(ConflictNotice, {
      props: { conflict: { label: '本周待处理', meta: '' }, texts },
    });
    const buttons = wrapper.findAll('.tds-conflict-btn');
    await buttons[0].trigger('click');
    await buttons[1].trigger('click');
    expect(wrapper.emitted('keepMine')).toHaveLength(1);
    expect(wrapper.emitted('discard')).toHaveLength(1);

    await wrapper.setProps({ busy: true });
    const busyButtons = wrapper.findAll('.tds-conflict-btn');
    expect(busyButtons[0].text()).toBe('正在覆盖…');
    expect(busyButtons[0].attributes('disabled')).toBeDefined();
    expect(busyButtons[1].attributes('disabled')).toBeDefined();
  });
});

describe('SavedViews', () => {
  it('没有视图时不给下拉；重命名、置顶和删除要先选中，存视图先出输入框', async () => {
    const wrapper = mount(SavedViews, { props: { views: [], defaultName: '全部客户' } });
    expect(wrapper.find('.t-select').exists()).toBe(false);
    const buttons = wrapper.findAll('button');
    // 没选中视图时只留「存为视图」：其余五个都是灰的死按钮，摆出来只让标题栏变吵
    expect(buttons.map((button) => button.text())).toEqual(['存为视图']);
    // 选中一条视图后，改名 / 置顶 / 上下移 / 删除才一起出现
    const withView = mount(SavedViews, {
      props: { views: [{ id: 'v1', name: '我的视图' }], activeId: 'v1' },
    });
    const viewButtons = withView.findAll('button');
    expect(viewButtons.map((button) => button.text())).toEqual([
      '存为视图',
      '重命名',
      '置顶',
      '上移',
      '下移',
      '共享给同事',
      '删除视图',
    ]);
    // 只有一条视图，上移没有去处；下移同样到头
    expect(viewButtons[3]!.attributes('disabled')).toBeDefined();
    expect(viewButtons[4]!.attributes('disabled')).toBeDefined();
    await buttons[0]!.trigger('click');
    // 存视图改成内联输入：默认名预填好，还没提交
    expect(wrapper.find('input').element.value).toBe('全部客户');
    expect(wrapper.findAll('button').map((button) => button.text())).toEqual(['保存', '取消']);
    expect(wrapper.emitted('save')).toBeUndefined();
  });

  it('存视图：名字 trim 后 emit save，空名提示且不提交', async () => {
    const wrapper = mount(SavedViews, { props: { views: [], defaultName: '全部客户' } });
    await wrapper.findAll('button')[0]!.trigger('click');
    await wrapper.find('input').setValue('  我的客户  ');
    await wrapper.findAll('button')[0]!.trigger('click');
    expect(wrapper.emitted('save')?.[0]).toEqual(['我的客户']);

    await wrapper.findAll('button')[0]!.trigger('click');
    await wrapper.find('input').setValue('   ');
    await wrapper.findAll('button')[0]!.trigger('click');
    expect(wrapper.text()).toContain('名字不能为空');
    expect(wrapper.emitted('save')).toHaveLength(1);
  });

  it('有视图时下拉、apply、hint、删除都在；重命名预填当前名，撞名提示', async () => {
    const views = [
      { id: 'v-1', name: '全部客户' },
      { id: 'v-2', name: '合作中 / 已暂停' },
    ];
    const wrapper = mount(SavedViews, { props: { views, activeId: 'v-1', hint: '已同步到账号' } });
    const select = wrapper.findComponent(Select);
    expect(select.exists()).toBe(true);
    expect(select.props('options')).toEqual([
      { label: '全部客户', value: 'v-1' },
      { label: '合作中 / 已暂停', value: 'v-2' },
    ]);
    select.vm.$emit('change', 'v-2');
    expect(wrapper.emitted('apply')?.[0]).toEqual(['v-2']);

    expect(wrapper.text()).toContain('已同步到账号');
    // 选中第一条：上移到边界就灰，下移可点
    const up = wrapper.findAll('button')[3]!;
    const down = wrapper.findAll('button')[4]!;
    expect(up.attributes('disabled')).toBeDefined();
    expect(down.attributes('disabled')).toBeUndefined();
    await down.trigger('click');
    expect(wrapper.emitted('move')?.[0]).toEqual(['v-1', 1]);
    const remove = wrapper.findAll('button').at(-1)!;
    expect(remove.attributes('disabled')).toBeUndefined();
    await remove.trigger('click');
    expect(wrapper.emitted('remove')).toHaveLength(1);

    await wrapper.findAll('button')[1]!.trigger('click');
    expect(wrapper.find('input').element.value).toBe('全部客户');
    await wrapper.find('input').setValue('合作中 / 已暂停');
    await wrapper.findAll('button')[0]!.trigger('click');
    expect(wrapper.text()).toContain('已有同名视图');
    expect(wrapper.emitted('rename')).toBeUndefined();

    await wrapper.find('input').setValue('常用客户');
    await wrapper.findAll('button')[0]!.trigger('click');
    expect(wrapper.emitted('rename')?.[0]).toEqual(['v-1', '常用客户']);
  });

  it('置顶按钮跟着当前视图变：没置顶点一下请求置顶，置顶了就变「取消置顶」', async () => {
    const views = [
      { id: 'v-1', name: '常用客户', pinned: true },
      { id: 'v-2', name: '逾期客户' },
    ];
    const wrapper = mount(SavedViews, { props: { views, activeId: 'v-2' } });
    const pin = wrapper.findAll('button')[2]!;
    expect(pin.text()).toBe('置顶');
    await pin.trigger('click');
    expect(wrapper.emitted('pin')?.[0]).toEqual(['v-2', true]);

    // 选中的是已置顶那条：文案翻过来，点一下是取消
    await wrapper.setProps({ activeId: 'v-1' });
    expect(wrapper.findAll('button')[2]!.text()).toBe('取消置顶');
    await wrapper.findAll('button')[2]!.trigger('click');
    expect(wrapper.emitted('pin')?.[1]).toEqual(['v-1', false]);
  });

  it('置顶的视图在下拉里带前缀，未置顶的只有名字', () => {
    const views = [
      { id: 'v-1', name: '常用客户', pinned: true },
      { id: 'v-2', name: '逾期客户' },
    ];
    const wrapper = mount(SavedViews, { props: { views, activeId: 'v-1' } });
    expect(wrapper.findComponent(Select).props('options')).toEqual([
      { label: '置顶 · 常用客户', value: 'v-1' },
      { label: '逾期客户', value: 'v-2' },
    ]);
  });

  it('共享条也进下拉，带「共享 · 」前缀与 shared: 前缀的 value；自己一条没有时下拉照样在', async () => {
    const wrapper = mount(SavedViews, {
      props: {
        views: [],
        sharedViews: [{ id: 'v-9', name: '逾期工单', ownerName: '林一' }],
      },
    });
    const select = wrapper.findComponent(Select);
    expect(select.exists()).toBe(true);
    expect(select.props('options')).toEqual([{ label: '共享 · 逾期工单', value: 'shared:v-9' }]);
    // 选中共享条时下拉的值带前缀，两条 id 同名也不会串
    await wrapper.setProps({ activeSharedId: 'v-9' });
    expect(wrapper.findComponent(Select).props('value')).toBe('shared:v-9');
  });

  it('选中共享条只剩说明与「取消共享」：改名、置顶、挪位、删除全不出现', async () => {
    const wrapper = mount(SavedViews, {
      props: {
        views: [{ id: 'v-1', name: '我的视图' }],
        sharedViews: [{ id: 'v-1', name: '我的视图', ownerName: '管理员', mine: true }],
        activeSharedId: 'v-1',
        sharedHint: '由 管理员 共享，只能套用',
      },
    });
    const text = wrapper.text();
    expect(text).toContain('由 管理员 共享，只能套用');
    expect(text).toContain('取消共享');
    expect(text).not.toContain('重命名');
    expect(text).not.toContain('删除视图');
    const unpublish = wrapper.findAll('button').find((item) => item.text() === '取消共享')!;
    await unpublish.trigger('click');
    expect(wrapper.emitted('unpublish')?.[0]).toEqual(['v-1']);
  });

  it('自己的视图被选中才给「共享给同事」；发布过的那条按钮翻成「取消共享」', async () => {
    const wrapper = mount(SavedViews, {
      props: { views: [{ id: 'v-1', name: '我的视图' }], activeId: 'v-1' },
    });
    const share = wrapper.findAll('button').find((item) => item.text() === '共享给同事')!;
    await share.trigger('click');
    expect(wrapper.emitted('publish')?.[0]).toEqual(['v-1']);

    // 已发布：共享区里有同 id 且 mine 的条目，按钮变成「取消共享」
    await wrapper.setProps({
      sharedViews: [{ id: 'v-1', name: '我的视图', mine: true }],
    });
    const unshare = wrapper.findAll('button').find((item) => item.text() === '取消共享')!;
    await unshare.trigger('click');
    expect(wrapper.emitted('unpublish')?.[0]).toEqual(['v-1']);
  });
});

describe('AttachmentField', () => {
  const file = (name: string, size = 10, type = 'image/png') => {
    const item = new File(['x'.repeat(size)], name, { type });
    return item;
  };
  const base = (patch: Record<string, unknown> = {}) => ({
    key: 'attachments',
    type: 'attachment' as const,
    label: '附件',
    value: '[]',
    upload: async () => ({ name: 'a.png', url: 'http://x/a.png', size: 10 }),
    ...patch,
  });

  const put = async (wrapper: ReturnType<typeof mount>, files: File[]) => {
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: files, configurable: true });
    await input.trigger('change');
    await flushPromises();
    await nextTick();
  };

  it('已有附件渲染成能点开的行：名字、大小、档位都在', () => {
    const value = serializeAttachments([
      { name: '需求.pdf', url: 'http://x/req.pdf', size: 2048, type: 'application/pdf' },
      { name: '原型.png', url: 'http://x/ui.png', size: 12, type: 'image/png' },
    ]);
    const wrapper = mount(AttachmentField, { props: { field: base({ value }) } });
    const rows = wrapper.findAll('a.tds-attach-item');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('需求.pdf');
    expect(rows[0]!.text()).toContain('2.0 KB');
    expect(rows[0]!.find('.tds-attach-glyph').text()).toBe('PDF');
    expect(rows[1]!.find('.tds-attach-glyph').text()).toBe('IMG');
  });

  it('点 × 只去掉那一条，值仍然是一个合法的 JSON 串', async () => {
    const value = serializeAttachments([
      { name: 'a.png', url: 'http://x/a.png' },
      { name: 'b.png', url: 'http://x/b.png' },
    ]);
    const wrapper = mount(AttachmentField, { props: { field: base({ value }) } });
    await wrapper.findAll('button.tds-attach-x')[0]!.trigger('click');
    const emitted = wrapper.emitted('change')?.[0] as [string, string];
    expect(emitted[0]).toBe('attachments');
    expect(parseAttachments(emitted[1]).map((one) => one.name)).toEqual(['b.png']);
  });

  it('到上限就不再多收，把「最多 N 个」写在字段下方', async () => {
    const upload = vi.fn(async () => ({ name: 'a.png', url: 'http://x/a.png' }));
    const value = serializeAttachments([{ name: 'a.png', url: 'http://x/a.png' }]);
    const wrapper = mount(AttachmentField, {
      props: { field: base({ value, maxCount: 1, upload }) },
    });
    await put(wrapper, [file('b.png')]);
    expect(upload).not.toHaveBeenCalled();
    expect(wrapper.find('.tds-form-tips').text()).toContain('最多 1 个附件');
    // 满了之后选文件区不再是入口
    expect(wrapper.find('.tds-attach-drop').classes()).toContain('is-full');
  });

  it('选中的文件传完就追加进值里，顺序与选择顺序一致', async () => {
    const upload = vi.fn(async (picked: File) => ({
      name: picked.name,
      url: `http://x/${picked.name}`,
      size: picked.size,
    }));
    const wrapper = mount(AttachmentField, { props: { field: base({ upload }) } });
    await put(wrapper, [file('b.png'), file('c.png')]);
    const last = wrapper.emitted('change')?.at(-1) as [string, string];
    expect(parseAttachments(last[1]).map((one) => one.name)).toEqual(['b.png', 'c.png']);
  });

  it('上传失败的那条留在原地并标红，点「重试」按原文件再传一次', async () => {
    const upload = vi.fn(async (picked: File) => {
      if (upload.mock.calls.length === 1) throw new Error('网络断了');
      return { name: picked.name, url: `http://x/${picked.name}` };
    });
    const wrapper = mount(AttachmentField, { props: { field: base({ upload }) } });
    await put(wrapper, [file('d.png')]);
    // 失败不落进值里，但这一行留在屏幕上：原因写在这一行，原文件还在手上
    expect(wrapper.emitted('change')).toBeUndefined();
    const failed = wrapper.find('.tds-attach-item.is-failed');
    expect(failed.exists()).toBe(true);
    expect(failed.text()).toContain('d.png');
    expect(failed.text()).toContain('网络断了');

    await failed.find('button.tds-attach-retry').trigger('click');
    await flushPromises();
    expect(wrapper.find('.tds-attach-item.is-failed').exists()).toBe(false);
    const last = wrapper.emitted('change')?.at(-1) as [string, string];
    expect(parseAttachments(last[1]).map((one) => one.name)).toEqual(['d.png']);
  });

  it('拖文件进来时高亮落点，离开就熄掉', async () => {
    const wrapper = mount(AttachmentField, { props: { field: base() } });
    const drop = wrapper.find('.tds-attach-drop');
    await drop.trigger('dragover');
    expect(drop.classes()).toContain('is-drag');
    await drop.trigger('dragleave');
    expect(drop.classes()).not.toContain('is-drag');
  });

  it('父层换了值（换条记录）之后，游标跟着走，不把上一条的附件拼进来', async () => {
    const upload = vi.fn(async (picked: File) => ({
      name: picked.name,
      url: `http://x/${picked.name}`,
    }));
    const wrapper = mount(AttachmentField, { props: { field: base({ upload }) } });
    await put(wrapper, [file('old.png')]);
    // 父层把刚传好的值回传（真实表单就是这么接的），再换成另一条记录的空值
    const first = wrapper.emitted('change')?.at(-1) as [string, string];
    await wrapper.setProps({ field: base({ upload, value: first[1] }) });
    await wrapper.setProps({ field: base({ upload, value: '[]' }) });
    await put(wrapper, [file('new.png')]);
    const last = wrapper.emitted('change')?.at(-1) as [string, string];
    expect(parseAttachments(last[1]).map((one) => one.name)).toEqual(['new.png']);
  });

  it('只读时列出已有附件，但没有选文件区、也没有叉', () => {
    const value = serializeAttachments([{ name: 'a.png', url: 'http://x/a.png' }]);
    const wrapper = mount(AttachmentField, { props: { field: base({ value, readonly: true }) } });
    expect(wrapper.findAll('a.tds-attach-item')).toHaveLength(1);
    expect(wrapper.find('.tds-attach-x').exists()).toBe(false);
    expect(wrapper.find('.tds-attach-drop').exists()).toBe(false);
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
  const blank: Row[] = [];
  const base = {
    title: '工单中心',
    listTitle: '工单',
    columns,
    rows: blank,
    rowKey: (row: Row) => row.id,
  };

  it('加载中铺一张表的骨架：行数跟每页条数、格数跟列数，读屏仍听得到「正在加载数据…」', () => {
    const wrapper = mount(ListPage, { props: { ...base, status: 'loading', pageSize: 5 } });
    expect(wrapper.find('.tds-skeleton').attributes('aria-busy')).toBe('true');
    expect(wrapper.find('.tds-skeleton-sr').text()).toBe('正在加载数据…');
    const rows = wrapper.findAll('.tds-skeleton-row');
    expect(rows).toHaveLength(5);
    expect(rows[0]!.findAll('.tds-skeleton-bar')).toHaveLength(3);
    // 还在加载就说「暂无数据」是错的
    expect(wrapper.find('.tds-empty').exists()).toBe(false);
  });

  it('骨架最多 6 行、最少 4 行：一页 20 条也不铺成一片灰', () => {
    const wide = mount(ListPage, { props: { ...base, status: 'loading', pageSize: 20 } });
    expect(wide.findAll('.tds-skeleton-row')).toHaveLength(6);
    const narrow = mount(ListPage, { props: { ...base, status: 'loading', pageSize: 2 } });
    expect(narrow.findAll('.tds-skeleton-row')).toHaveLength(4);
  });

  it('数据回来骨架就撤：换成真表，不再叠着灰条', () => {
    const wrapper = mount(ListPage, {
      props: {
        ...base,
        rows: [{ id: 'T-1', title: '登录页偶发白屏', owner: '陈默' }],
        status: 'ready',
      },
    });
    expect(wrapper.find('.tds-skeleton').exists()).toBe(false);
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  });

  it('按 / 就把光标放进搜索框，标题栏右侧挂一枚 kbd 提示', () => {
    const query: QueryField[] = [
      { key: 'keyword', type: 'input', value: '', placeholder: '搜索标题或负责人' },
    ];
    const wrapper = mount(ListPage, { props: { ...base, query }, attachTo: document.body });
    expect(wrapper.find('.tds-shortcut-hint').text()).toContain('/');
    const input = wrapper.find('.tds-query input').element as HTMLInputElement;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
    expect(document.activeElement).toBe(input);
    wrapper.unmount();
  });

  it('在输入框里按 / 不抢：那是字面斜杠', () => {
    const query: QueryField[] = [{ key: 'keyword', type: 'input', value: '', placeholder: '搜索' }];
    const wrapper = mount(ListPage, { props: { ...base, query }, attachTo: document.body });
    const input = wrapper.find('.tds-query input').element as HTMLInputElement;
    const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    wrapper.unmount();
  });

  it('只有标签筛选时不留 kbd：页面上根本没有搜索框', () => {
    const query: QueryField[] = [
      { key: 'status', type: 'tags', label: '状态', value: 'all', options: [] },
    ];
    const wrapper = mount(ListPage, {
      props: { ...base, rows: [{ id: 'T-1', title: 'x', owner: 'y' }], query },
    });
    expect(wrapper.find('.tds-shortcut-hint').exists()).toBe(false);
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

  it('给了 onShare 才出现按钮，点一下复制成功就说「链接已复制」', async () => {
    const onShare = vi.fn(() => true);
    const wrapper = mount(ListPage, { props: { ...base, onShare } });
    const button = wrapper
      .findAll('.tds-panel-actions button')
      .find((item) => item.text().includes('复制链接'));
    expect(button).toBeTruthy();
    await button!.trigger('click');
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.tds-panel-actions').text()).toContain('链接已复制');
    wrapper.unmount();
  });

  it('复制失败不假装成功：说「复制失败」，让人从地址栏手动拿', async () => {
    const wrapper = mount(ListPage, { props: { ...base, onShare: () => Promise.resolve(false) } });
    const button = wrapper
      .findAll('.tds-panel-actions button')
      .find((item) => item.text().includes('复制链接'));
    await button!.trigger('click');
    await Promise.resolve();
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.tds-panel-actions').text()).toContain('复制失败');
    wrapper.unmount();
  });

  it('页面不接 onShare 就不渲染：没配剪贴板的业务不该看到一个死按钮', () => {
    const wrapper = mount(ListPage, { props: base });
    expect(wrapper.find('.tds-panel-actions').text()).not.toContain('复制链接');
  });
});

describe('详情骨架、上下条与键盘', () => {
  const fields = [
    { key: 'title', label: '标题', value: '登录页偶发白屏' },
    { key: 'owner', label: '负责人', value: '陈默' },
  ];
  const base = { title: '工单详情', backLabel: '返回列表', fields };
  const neighbors = {
    prev: { label: '上一单标题', href: '/tickets/T-13', hint: 'T-13' },
    next: { label: '下一单标题', href: '/tickets/T-7', hint: 'T-7' },
    position: '第 1 / 14 条',
  };

  it('加载中铺字段骨架，不再是一个转圈', () => {
    const wrapper = mount(DetailPage, { props: { ...base, status: 'loading' } });
    expect(wrapper.findAll('.tds-detail-skeleton-item')).toHaveLength(8);
    expect(wrapper.find('.tds-detail-grid').exists()).toBe(false);
  });

  it('上下条：名字与编号都画出来，点一下只回传 href', async () => {
    const wrapper = mount(DetailPage, { props: { ...base, status: 'ready', neighbors } });
    const links = wrapper.findAll('.tds-detail-nav-link');
    expect(links).toHaveLength(2);
    expect(links[0]!.attributes('href')).toBe('/tickets/T-13');
    expect(links[0]!.find('.tds-detail-nav-label').text()).toBe('上一单标题');
    expect(wrapper.find('.tds-detail-nav-pos').text()).toBe('第 1 / 14 条');
    await links[1]!.trigger('click');
    expect(wrapper.emitted('follow')?.[0]).toEqual(['/tickets/T-7']);
  });

  it('第一条没有上一条：左边置灰不可点，右边照常', () => {
    const wrapper = mount(DetailPage, {
      props: { ...base, status: 'ready', neighbors: { next: neighbors.next } },
    });
    expect(wrapper.find('.tds-detail-nav-link.is-disabled').exists()).toBe(true);
    expect(wrapper.findAll('.tds-detail-nav-link:not(.is-disabled)')).toHaveLength(1);
  });

  it('加载中、找不到时不画上下条：没有「相邻」可言', () => {
    const loading = mount(DetailPage, { props: { ...base, status: 'loading', neighbors } });
    expect(loading.find('.tds-detail-nav').exists()).toBe(false);
    const missing = mount(DetailPage, { props: { ...base, status: 'missing', neighbors } });
    expect(missing.find('.tds-detail-nav').exists()).toBe(false);
  });

  it('键盘：E 打开编辑，↑↓ 在相邻记录之间走', () => {
    const wrapper = mount(DetailPage, {
      props: { ...base, status: 'ready', actionLabel: '编辑工单', neighbors },
      attachTo: document.body,
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }));
    expect(wrapper.emitted('action')).toHaveLength(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(wrapper.emitted('follow')?.[0]).toEqual(['/tickets/T-7']);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(wrapper.emitted('follow')?.[1]).toEqual(['/tickets/T-13']);
    wrapper.unmount();
  });

  it('在输入框里按 e 不会跳去编辑：那是字面字母', () => {
    const wrapper = mount(DetailPage, {
      props: { ...base, status: 'ready', actionLabel: '编辑工单' },
      attachTo: document.body,
    });
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    expect(wrapper.emitted('action')).toBeUndefined();
    input.remove();
    wrapper.unmount();
  });
});
