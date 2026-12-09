import { describe, expect, it } from 'vitest';
import { TICKET_CATALOG, toTicketDraft, validateTicketDraft } from './tickets.gen';

/*
 * 数字 / 日期字段当 require 的手写用例：spec 里那两条「P0 至少 3 小时」与
 * 「已完成不能晚于 12-20」，生成器编成区间比较，这里断言边界上的行为。
 */
const base = toTicketDraft(TICKET_CATALOG[0]);

describe('跨字段规则：数字 / 日期字段的区间联动', () => {
  it('P0 工时低于下限时报在工时输入框上', () => {
    const errors = validateTicketDraft({ ...base, priority: 'p0', hours: '2' });
    expect(errors.hours).toBe('P0 工单至少排 3 小时');
  });

  it('刚好等于下限就放行', () => {
    const errors = validateTicketDraft({ ...base, priority: 'p0', hours: '3' });
    expect(errors.hours).toBeUndefined();
  });

  it('不是 P0 时同一工时不受这条规则管', () => {
    const errors = validateTicketDraft({ ...base, priority: 'p2', hours: '2' });
    expect(errors.hours).toBeUndefined();
  });

  it('已完成工单的截止日期晚于上限时报错', () => {
    const errors = validateTicketDraft({ ...base, status: 'done', dueAt: '2026-12-21' });
    expect(errors.dueAt).toBe('已完成的工单截止日期不能晚于 2026-12-20');
  });

  it('上限当天算合规', () => {
    const errors = validateTicketDraft({ ...base, status: 'done', dueAt: '2026-12-20' });
    expect(errors.dueAt).toBeUndefined();
  });

  it('没到完成状态时日期不参与这条规则', () => {
    const errors = validateTicketDraft({ ...base, status: 'doing', dueAt: '2027-01-31' });
    expect(errors.dueAt).toBeUndefined();
  });

  it('字段自己的格式校验优先：日期写成 2026/12/21 报的是格式', () => {
    const errors = validateTicketDraft({ ...base, status: 'done', dueAt: '2026/12/21' });
    expect(errors.dueAt).toBe('截止日期要写成 2026-12-01 这种格式');
  });
});
