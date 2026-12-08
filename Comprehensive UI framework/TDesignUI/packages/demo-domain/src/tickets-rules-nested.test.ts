import { describe, expect, it } from 'vitest';
import { TICKET_CATALOG, toTicketDraft, validateTicketDraft } from './tickets.gen';

/*
 * 组里套组：外层 any 的每一项都可以是 all，意思是「下面这几档里任意一档成立」。
 * spec 里那条是「已完成 + P1」或者「已完成 + 排期不到 2 小时」→ 必须写备注。
 */
const MESSAGE = '已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注';

/** T-2：p1 / 3.5 小时 / 处理中、客户为空，单看本表不触发别的备注规则 */
const base = { ...toTicketDraft(TICKET_CATALOG[1]), customerId: '', ccCustomerIds: '' };

describe('跨字段规则：all / any 组里套组', () => {
  it('第一档成立（已完成 + P1）就要求写备注', () => {
    const errors = validateTicketDraft({ ...base, status: 'done', priority: 'p1', note: '' });
    expect(errors.note).toBe(MESSAGE);
  });

  it('第二档成立（已完成 + 排期 1 小时）同样要求写备注', () => {
    const errors = validateTicketDraft({
      ...base,
      status: 'done',
      priority: 'p2',
      hours: '1',
      note: '',
    });
    expect(errors.note).toBe(MESSAGE);
  });

  it('排期刚好 2 小时仍算「不到 2 小时以内」，照样报', () => {
    const errors = validateTicketDraft({
      ...base,
      status: 'done',
      priority: 'p2',
      hours: '2',
      note: '',
    });
    expect(errors.note).toBe(MESSAGE);
  });

  it('两档都不成立（已完成 + P2 + 3 小时）不报', () => {
    const errors = validateTicketDraft({
      ...base,
      status: 'done',
      priority: 'p2',
      hours: '3',
      note: '',
    });
    expect(errors.note).toBeUndefined();
  });

  it('状态没到已完成，两档都整组不成立', () => {
    const errors = validateTicketDraft({
      ...base,
      status: 'doing',
      priority: 'p1',
      hours: '1',
      note: '',
    });
    expect(errors.note).toBeUndefined();
  });

  it('备注填写后不再报，规则只管「有没有写」', () => {
    const errors = validateTicketDraft({
      ...base,
      status: 'done',
      priority: 'p1',
      note: '已经跟客户确认过',
    });
    expect(errors.note).toBeUndefined();
  });
});
