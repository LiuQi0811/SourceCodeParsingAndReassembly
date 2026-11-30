import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { Switch } from 'tdesign-vue-next';
import { themeStore } from '@tdesignui/shared';
import PageHero from './PageHero.vue';
import StatBar from './StatBar.vue';
import TagPicker from './TagPicker.vue';
import EmptyState from './EmptyState.vue';
import ErrorState from './ErrorState.vue';
import ErrorBoundary from './ErrorBoundary.vue';
import AppShell from './AppShell.vue';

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
