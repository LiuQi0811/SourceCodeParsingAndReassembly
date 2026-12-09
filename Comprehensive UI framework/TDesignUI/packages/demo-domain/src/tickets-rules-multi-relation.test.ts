import { describe, expect, it } from 'vitest';
import { TICKET_CATALOG, toTicketDraft, validateTicketDraft } from './tickets.gen';

/*
 * 多选关联的跨实体规则：via 指向 ccCustomerIds（抄送客户），match 决定
 * 「任一命中」还是「全部命中」。弹层把每位客户取回来的列值按编号放进 related。
 */
const ANY_MESSAGE = '抄送了战略客户，要写清楚对客户的交代';
const ALL_MESSAGE = '抄送的客户全是战略客户，截止日期不能晚于 2026-12-15';

/** T-2：p1 / 3.5 小时 / 状态处理中，单看本表字段不触发任何规则 */
const base = { ...toTicketDraft(TICKET_CATALOG[1]), customerId: '' };

const facts = (records: Record<string, Record<string, string>>) => ({
  ccCustomerIds: records,
});

describe('跨实体规则：多选关联的 any / all', () => {
  it('任一客户是战略客户，any 就要求写备注', () => {
    const errors = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-1001,C-1006', note: '' },
      [],
      facts({ 'C-1001': { level: 'strategic' }, 'C-1006': { level: 'normal' } }),
    );
    expect(errors.note).toBe(ANY_MESSAGE);
  });

  it('抄送里全是普通客户，any 放行', () => {
    const errors = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-1002,C-1006', note: '' },
      [],
      facts({ 'C-1002': { level: 'major' }, 'C-1006': { level: 'normal' } }),
    );
    expect(errors.note).toBeUndefined();
  });

  it('全是战略客户时 any 与 all 同时命中：备注和截止日期都被拦', () => {
    const errors = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-1001,C-1004', note: '', dueAt: '2026-12-25' },
      [],
      facts({ 'C-1001': { level: 'strategic' }, 'C-1004': { level: 'strategic' } }),
    );
    expect(errors.note).toBe(ANY_MESSAGE);
    expect(errors.dueAt).toBe(ALL_MESSAGE);
  });

  it('混了一位普通客户，all 就不成立，截止日期放行', () => {
    const errors = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-1001,C-1006', note: '已同步给客户', dueAt: '2026-12-25' },
      [],
      facts({ 'C-1001': { level: 'strategic' }, 'C-1006': { level: 'normal' } }),
    );
    expect(errors.dueAt).toBeUndefined();
  });

  it('抄送为空时两条规则都不判', () => {
    const errors = validateTicketDraft({ ...base, ccCustomerIds: '', dueAt: '2026-12-25' });
    expect(errors.note).toBeUndefined();
    expect(errors.dueAt).toBeUndefined();
  });

  it('只取回其中一条记录时，按取到的那条判（取不到的跳过）', () => {
    const errors = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-1001,C-1006', note: '', dueAt: '2026-12-25' },
      [],
      facts({ 'C-1001': { level: 'strategic' } }),
    );
    expect(errors.note).toBe(ANY_MESSAGE);
    // all 只看取到的那份，所以它也会命中——这个偏差由服务端兜底
    expect(errors.dueAt).toBe(ALL_MESSAGE);
  });
});
