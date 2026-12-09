import { describe, expect, it } from 'vitest';
import { TICKET_CATALOG, toTicketDraft, validateTicketDraft } from './tickets.gen';

/*
 * 跨实体规则的手写用例：spec 里那条「战略客户的工单要写清楚交付风险」看的是
 * customerId 指向的那条客户记录的 level，弹层把取回来的值按「记录编号 → 那几列」
 * 放进 related 传进来。生成物单测只保证「有报」，这里断言精确文案与「取不到就不判」的降级行为。
 */
const MESSAGE = '战略客户的工单要写清楚交付风险';

/*
 * 取 T-3003（p2 / 处理中 / 8 小时）当底稿：它不会撞上「工时 > 8」「P0」「已完成 + P1 / 排期 ≤ 2」
 * 这几条只看本地字段的 note 规则，下面每条用例都只把 note 交给跨实体规则判。
 */
const base = toTicketDraft(TICKET_CATALOG[2]);

describe('跨实体规则：按关联记录的字段判断', () => {
  it('关联客户是战略客户、备注为空时拦下来', () => {
    const errors = validateTicketDraft({ ...base, customerId: 'C-1004', note: '   ' }, [], {
      customerId: { 'C-1004': { level: 'strategic' } },
    });
    expect(errors.note).toBe(MESSAGE);
  });

  it('关联客户不是战略客户时放行', () => {
    const errors = validateTicketDraft({ ...base, customerId: 'C-1002', note: '' }, [], {
      customerId: { 'C-1002': { level: 'major' } },
    });
    expect(errors.note).toBeUndefined();
  });

  it('备注写了就不再报', () => {
    const errors = validateTicketDraft(
      { ...base, customerId: 'C-1004', note: '交付要分两批上线' },
      [],
      { customerId: { 'C-1004': { level: 'strategic' } } },
    );
    expect(errors.note).toBeUndefined();
  });

  it('没取回关联记录（没读权限 / 接口失败）时本地不判，留给服务端 422', () => {
    const errors = validateTicketDraft({ ...base, customerId: 'C-1004', note: '' });
    expect(errors.note).toBeUndefined();
  });

  it('取回来的记录上没有这一列时按不触发处理', () => {
    const errors = validateTicketDraft({ ...base, customerId: 'C-1004', note: '' }, [], {
      customerId: { 'C-1004': {} },
    });
    expect(errors.note).toBeUndefined();
  });
});
