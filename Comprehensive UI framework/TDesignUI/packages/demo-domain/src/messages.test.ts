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
});
