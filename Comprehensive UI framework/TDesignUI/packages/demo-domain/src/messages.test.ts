/*
 * 业务文案表：确保生成器把 spec 里的字段名、枚举标签一起灌进来，
 * 而不是只有页面标题那几句 —— 少一条，英文界面就会掉回中文。
 */
import { describe, expect, it } from 'vitest';
import { customersMessages, ticketsMessages } from './index';

describe('业务文案表', () => {
  it('中文表带字段名与枚举标签', () => {
    expect(ticketsMessages['zh-CN']['tickets.field.title']).toBe('工单标题');
    expect(ticketsMessages['zh-CN']['tickets.field.ccCustomerIds']).toBe('抄送客户');
    expect(ticketsMessages['zh-CN']['tickets.enum.priority.p0']).toBe('P0 紧急');
    expect(customersMessages['zh-CN']['customers.enum.level.strategic']).toBe('战略客户');
  });

  it('英文表按 spec.i18n.enUS 给的值覆盖同键', () => {
    expect(ticketsMessages['en-US']['tickets.field.title']).toBe('Ticket title');
    expect(ticketsMessages['en-US']['tickets.enum.status.doing']).toBe('In progress');
    expect(customersMessages['en-US']['customers.field.creditLimit']).toBe('Credit limit (CNY)');
  });

  it('列表页固定文案两端都在，占位符原样保留', () => {
    expect(ticketsMessages['zh-CN']['tickets.ui.allOf']).toBe('全部{label}');
    expect(ticketsMessages['en-US']['tickets.action.deleteConfirm']).toContain('{name}');
    expect(customersMessages['en-US']['customers.ui.batchHint']).toContain('{count}');
  });

  it('表单弹层的占位与说明按字段灌进来，段标题也在表里', () => {
    expect(ticketsMessages['zh-CN']['tickets.form.title.placeholder']).toBe(
      '一句话说清问题，2-30 个字',
    );
    expect(ticketsMessages['en-US']['tickets.form.owner.hint']).toBe('Who actually works on it');
    expect(ticketsMessages['zh-CN']['tickets.section.基本信息']).toBe('基本信息');
    expect(ticketsMessages['en-US']['tickets.section.处理安排']).toBe('Scheduling');
    // 没写 placeholder 的日期字段不该凭空多出一条空串
    expect(ticketsMessages['zh-CN']['tickets.form.dueAt.placeholder']).toBeUndefined();
  });

  it('详情页与保存流程的固定文案带占位符，英文侧不缺关键句', () => {
    expect(ticketsMessages['zh-CN']['tickets.ui.editTitle']).toContain('{id}');
    expect(ticketsMessages['zh-CN']['tickets.ui.relationPick']).toContain('{label}');
    expect(ticketsMessages['en-US']['tickets.ui.conflictHint']).toContain('Save mine anyway');
    expect(customersMessages['zh-CN']['customers.ui.listSeparator']).toBe('、');
    expect(customersMessages['en-US']['customers.ui.listSeparator']).toBe(', ');
  });

  it('ui-kit 自带的那几句也在表里，三个占位各有各的槽', () => {
    expect(ticketsMessages['zh-CN']['tickets.ui.loading']).toBe('正在加载数据…');
    expect(ticketsMessages['zh-CN']['tickets.ui.selectedCount']).toContain('{n}');
    expect(ticketsMessages['zh-CN']['tickets.ui.columnSettings']).toContain('{visible}');
    expect(ticketsMessages['zh-CN']['tickets.ui.columnSettings']).toContain('{total}');
    expect(ticketsMessages['zh-CN']['tickets.ui.pager']).toContain('{pages}');
    // 两套业务各拿一份：切到英文后分页脚注是英文，占位一个不少
    expect(customersMessages['en-US']['customers.ui.pager']).toBe(
      'Page {page} / {pages} · {total} rows',
    );
    expect(customersMessages['en-US']['customers.ui.datePlaceholder']).toBe('Pick a date');
  });
});
