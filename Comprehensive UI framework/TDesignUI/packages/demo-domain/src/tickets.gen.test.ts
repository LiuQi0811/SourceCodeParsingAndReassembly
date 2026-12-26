import { describe, expect, it, vi } from 'vitest';
import { HttpError, configureApi, toCsv } from '@tdesignui/shared';
import { fetchTickets, getTicket, exportTicketsCsv } from './tickets-api.gen';
import {
  DEFAULT_TICKET_FILTER,
  TICKET_ALL,
  TICKET_CATALOG,
  TICKET_FIELD_READ_PERMISSIONS,
  TICKET_FIELD_WRITE_PERMISSIONS,
  TICKET_PAGE_SIZE,
  TICKET_PAGE_SIZE_OPTIONS,
  TICKET_TOTAL_FIELDS,
  createTicketListStore,
  createEmptyTicketDraft,
  ccCustomerIdsCascadeQuery,
  describeTicketFilter,
  isTicketDraftValid,
  isTicketOverdue,
  matchTicket,
  moveTicketView,
  nextTicketId,
  parseTicketCsv,
  parseTicketSharedViews,
  parseTicketViews,
  pinTicketView,
  readTicketUrlState,
  removeTicketView,
  renameTicketView,
  sortTickets,
  summarizeTickets,
  toTicketDraft,
  toTicketInput,
  toTicketUrlQuery,
  toTicketUrlSearch,
  upsertTicketView,
  validateTicketDraft,
  ticketImportHeaders,
  ticketImportTemplate,
  type TicketFilter,
  type TicketPage,
  type TicketQuery,
  type TicketExportQuery,
  type TicketCsvColumn,
} from './tickets.gen';
import { DEFAULT_CUSTOMER_FILTER } from './customers.gen';

const first = TICKET_CATALOG[0];
const later = TICKET_CATALOG[1] ?? first;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('工单中心领域：字段级权限表', () => {
  it('写表只含 access.write 的字段', () => {
    expect(TICKET_FIELD_WRITE_PERMISSIONS).toEqual({ note: 'tickets:note' });
  });

  it('读表只含 access.read 的字段', () => {
    expect(TICKET_FIELD_READ_PERMISSIONS).toEqual({});
  });
});

describe('工单中心领域：列合计口径', () => {
  it('口径只认 sum / avg，字段都出自记录本身', () => {
    for (const field of TICKET_TOTAL_FIELDS) {
      expect(['sum', 'avg']).toContain(field.kind);
      // 拼错的键在页面上只会安静地少一行数字，这里让它当场红
      expect(field.key in first, field.key).toBe(true);
    }
  });
});

describe('工单中心领域：筛选', () => {
  it('默认筛选命中全部', () => {
    expect(matchTicket(first, DEFAULT_TICKET_FILTER)).toBe(true);
  });

  it('关键字匹配编号与文本字段', () => {
    const byId = { ...DEFAULT_TICKET_FILTER, keyword: first.id };
    expect(matchTicket(first, byId)).toBe(true);
  });

  it('枚举筛选按取值过滤', () => {
    const filter: TicketFilter = { ...DEFAULT_TICKET_FILTER, priority: 'p1' };
    expect(matchTicket(first, filter)).toBe(first.priority === 'p1');
  });

  it('全部取值不过滤', () => {
    const filter: TicketFilter = { ...DEFAULT_TICKET_FILTER, status: TICKET_ALL };
    expect(matchTicket(first, filter)).toBe(true);
  });
});

describe('工单中心领域：统计与编号', () => {
  it('按状态汇总数量', () => {
    const summary = summarizeTickets(TICKET_CATALOG);
    const total = summary['open'] + summary['doing'] + summary['done'];
    expect(total).toBe(TICKET_CATALOG.length);
  });

  it('编号在最大序号上递增', () => {
    const id = nextTicketId(TICKET_CATALOG);
    expect(id.startsWith('T-')).toBe(true);
    expect(TICKET_CATALOG.some((item) => item.id === id)).toBe(false);
  });
});

describe('工单中心领域：列表状态机', () => {
  it('筛选后页码回到 1，结果只含命中的行', () => {
    const store = createTicketListStore();
    store.setStatus('doing');
    const snapshot = store.get();
    expect(snapshot.page).toBe(1);
    expect(snapshot.result.rows.every((row) => row.status === 'doing')).toBe(true);
  });

  it('新增排在最前，编号不重复', async () => {
    const store = createTicketListStore();
    const before = store.get().totalItems;
    const created = await store.addTicket(
      toTicketInput({
        title: '工单标题样例',
        owner: '负责人样例',
        priority: 'p0',
        status: 'open',
        hours: '499.75',
        dueAt: '2026-12-01',
        customerId: '客户样例',
        ccCustomerIds: '抄送客户样例',
        note: '处理备注样例',
        attachments: '附件样例',
      }),
      new Date(2026, 0, 2),
    );
    expect(created).not.toBeNull();
    expect(store.get().totalItems).toBe(before + 1);
    expect(store.get().result.rows[0].id).toBe(created?.id);
    expect(created?.updatedAt).toBe('2026-01-02');
  });

  it('修改不换编号、刷新日期', async () => {
    const store = createTicketListStore();
    const target = TICKET_CATALOG[0];
    const updated = await store.updateTicket(
      target.id,
      toTicketInput({
        title: '工单标题样例',
        owner: '负责人样例',
        priority: 'p0',
        status: 'open',
        hours: '499.75',
        dueAt: '2026-12-01',
        customerId: '客户样例',
        ccCustomerIds: '抄送客户样例',
        note: '处理备注样例',
        attachments: '附件样例',
      }),
    );
    expect(updated?.id).toBe(target.id);
    // 本地演示没后端：改完就把「更新」刷成今天（用到秒的接口时以服务端返回为准）
    expect(updated?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('删除后总数减一，找不到返回 false', async () => {
    const store = createTicketListStore();
    const target = TICKET_CATALOG[0];
    expect(await store.removeTicket(target.id)).toBe(true);
    expect(await store.removeTicket(target.id)).toBe(false);
  });

  it('导出本地全量：不受分页限制，按当前筛选给', async () => {
    const store = createTicketListStore();
    const all = await store.exportRows();
    expect(all).toHaveLength(TICKET_CATALOG.length);

    // 换一个筛选条件，导出的就是筛选后的那批，而不是当前页
    store.setPriority('p0');
    const filtered = await store.exportRows();
    const expected = TICKET_CATALOG.filter((item) => item.priority === 'p0');
    expect(filtered.map((item) => item.id)).toEqual(expected.map((item) => item.id));
  });

  it('批量删除走一次批量接口，成功后本地一起消失', async () => {
    const calls: string[][] = [];
    const store = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      removeMany: (ids) => {
        calls.push(ids);
        return Promise.resolve(ids.length);
      },
    });
    const ids = TICKET_CATALOG.slice(0, 2).map((item) => item.id);
    const before = store.get().totalItems;

    expect(await store.removeTickets(ids)).toBe(true);
    expect(calls).toEqual([ids]);
    expect(store.get().totalItems).toBe(before - 2);
    expect(store.get().result.rows.some((row) => ids.includes(row.id))).toBe(false);
  });

  it('批量接口 404 时逐条退回，单条接口仍然被调用', async () => {
    const removed: string[] = [];
    const store = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: (id) => {
        removed.push(id);
        return Promise.resolve();
      },
      removeMany: () =>
        Promise.reject(new HttpError({ kind: 'http', status: 404, url: '/x', message: '404' })),
    });
    const ids = TICKET_CATALOG.slice(0, 2).map((item) => item.id);

    expect(await store.removeTickets(ids)).toBe(true);
    expect(removed).toEqual(ids);
    expect(store.get().status).toBe('ready');
  });

  it('批量改状态：一次 PATCH 带上 ids 与 patch，本地行跟着变', async () => {
    const calls: Array<{ ids: string[]; patch: Record<string, string> }> = [];
    const store = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: (ids, patch) => {
        calls.push({ ids, patch: { ...patch } });
        return Promise.resolve(ids.length);
      },
    });
    const ids = TICKET_CATALOG.slice(0, 2).map((item) => item.id);

    expect(await store.patchTickets(ids, { status: 'doing' })).toBe(true);
    expect(calls).toEqual([{ ids, patch: { status: 'doing' } }]);
    const touched = store
      .get()
      .result.rows.filter((row) => ids.includes(row.id))
      .map((row) => row.status);
    expect(touched).toEqual(['doing', 'doing']);
    expect(store.get().status).toBe('ready');
  });

  it('批量改状态带回冲突清单：带出去的版本号是我手上那一版，被拒的那条标出来、整页刷新', async () => {
    // 第一次取两行；批量 PATCH 只认第一条，第二条被别人改过、回在 conflicts 里
    const first: TicketItem = { ...TICKET_CATALOG[0] };
    const second: TicketItem = { ...TICKET_CATALOG[1] };
    let reads = 0;
    const source: (query: TicketQuery) => Promise<TicketPage> = () => {
      reads += 1;
      return Promise.resolve({
        rows: reads === 1 ? [first, second] : [first, { ...second, title: '别人改完的' }],
        total: 2,
      });
    };
    const seen: Array<Record<string, string> | undefined> = [];
    const store = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: (_ids, _patch, expected) => {
        seen.push(expected);
        return Promise.resolve({
          updated: 1,
          missing: 0,
          conflicts: [{ id: second.id, updatedAt: second.updatedAt }],
        });
      },
    });
    await store.refresh();

    expect(await store.patchTickets([first.id, second.id], { status: 'doing' })).toBe(true);
    // 每条都带上「我手上那一版」，后端据此逐条比对而不是整批放过
    expect(seen[0]).toEqual({ [first.id]: first.updatedAt, [second.id]: second.updatedAt });
    // 被拒的那条挂上冲突标记、说清改了几条；列表重取成服务端那份
    expect(store.get().conflictIds).toEqual([second.id]);
    expect(store.get().error).toContain('被别人改过');
    expect(reads).toBe(2);
    expect(store.get().result.rows[1]?.title).toBe('别人改完的');
  });

  it('批量改状态 404 时逐条退回，单条 PATCH 照样落库', async () => {
    const single: string[] = [];
    const store = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: () =>
        Promise.reject(new HttpError({ kind: 'http', status: 404, url: '/x', message: '404' })),
      patchOne: (id) => {
        single.push(id);
        return Promise.resolve();
      },
    });
    const ids = TICKET_CATALOG.slice(0, 2).map((item) => item.id);

    expect(await store.patchTickets(ids, { status: 'doing' })).toBe(true);
    expect(single).toEqual(ids);
  });

  it('批量改状态失败时本地一行不动，错误交给页面', async () => {
    const store = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: () => Promise.reject(new Error('后端 500')),
    });
    const ids = TICKET_CATALOG.slice(0, 2).map((item) => item.id);
    const before = store
      .get()
      .result.rows.filter((row) => ids.includes(row.id))
      .map((row) => row.status);

    expect(await store.patchTickets(ids, { status: 'doing' })).toBe(false);
    expect(store.get().status).toBe('error');
    const after = store
      .get()
      .result.rows.filter((row) => ids.includes(row.id))
      .map((row) => row.status);
    expect(after).toEqual(before);
  });

  it('写远端失败时本地不动，错误交给页面', async () => {
    const store = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.reject(new Error('后端 500')),
      update: () => Promise.reject(new Error('后端 500')),
      remove: () => Promise.reject(new Error('后端 500')),
    });
    const before = store.get().totalItems;

    expect(
      await store.addTicket(
        toTicketInput({
          title: '工单标题样例',
          owner: '负责人样例',
          priority: 'p0',
          status: 'open',
          hours: '499.75',
          dueAt: '2026-12-01',
          customerId: '客户样例',
          ccCustomerIds: '抄送客户样例',
          note: '处理备注样例',
          attachments: '附件样例',
        }),
      ),
    ).toBeNull();
    expect(store.get().totalItems).toBe(before);
    expect(store.get().status).toBe('error');
    expect(store.get().error).toBe('后端 500');

    // 成功的写入会把错误状态清掉
    const store2 = createTicketListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
    });
    expect(
      await store2.addTicket(
        toTicketInput({
          title: '工单标题样例',
          owner: '负责人样例',
          priority: 'p0',
          status: 'open',
          hours: '499.75',
          dueAt: '2026-12-01',
          customerId: '客户样例',
          ccCustomerIds: '抄送客户样例',
          note: '处理备注样例',
          attachments: '附件样例',
        }),
      ),
    ).not.toBeNull();
    expect(store2.get().error).toBe('');
  });

  it('乐观更新：请求挂起时屏幕已是新值，成功以服务端那条对齐', async () => {
    const source: (query: TicketQuery) => Promise<TicketPage> = () =>
      Promise.resolve({ rows: [first], total: 1 });
    let release: (value: TicketItem | null) => void = () => {};
    const gate = new Promise<TicketItem | null>((resolve) => {
      release = resolve;
    });
    const versions: Array<string | undefined> = [];
    const store = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: (_id, _input, expectedUpdatedAt) => {
        versions.push(expectedUpdatedAt);
        return gate;
      },
      remove: () => Promise.resolve(),
    });
    await store.refresh();
    const draft = toTicketInput({
      title: '工单标题样例',
      owner: '负责人样例',
      priority: 'p0',
      status: 'open',
      hours: '499.75',
      dueAt: '2026-12-01',
      customerId: '客户样例',
      ccCustomerIds: '抄送客户样例',
      note: '处理备注样例',
      attachments: '附件样例',
    });
    const saving = store.updateTicket(first.id, draft);

    // 还没等后端回来，这一行已经把草稿摆上屏幕；带上的版本号就是打开这行时的 updatedAt
    expect(store.get().result.rows[0].title).toBe(draft.title);
    expect(versions[0]).toBe(first.updatedAt);

    // 请求落地：以服务端那条为准（它可能刷新了日期与文案）
    release({ ...first, title: '服务端改过的名字', updatedAt: '2026-02-10' });
    const saved = await saving;
    expect(saved?.title).toBe('服务端改过的名字');
  });

  it('409 冲突：整行回滚，服务端提示原样交给页面', async () => {
    const source: (query: TicketQuery) => Promise<TicketPage> = () =>
      Promise.resolve({ rows: [first, later], total: 2 });
    const store = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () =>
        Promise.reject(
          new HttpError({ kind: 'http', status: 409, url: '/x', message: '这条已被别人改过' }),
        ),
      remove: () => Promise.resolve(),
    });
    await store.refresh();
    const draft = toTicketInput({
      title: '工单标题样例',
      owner: '负责人样例',
      priority: 'p0',
      status: 'open',
      hours: '499.75',
      dueAt: '2026-12-01',
      customerId: '客户样例',
      ccCustomerIds: '抄送客户样例',
      note: '处理备注样例',
      attachments: '附件样例',
    });

    expect(await store.updateTicket(first.id, draft)).toBeNull();
    expect(store.get().result.rows[0].title).toBe(first.title);
    expect(store.get().status).toBe('error');
    expect(store.get().error).toContain('别人改过');
    // 冲突单独记一笔，页面据此刷新这一条；成功写一次就清掉
    expect(store.get().conflict).toEqual({ id: first.id, message: '这条已被别人改过' });
    const fine = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
    });
    await fine.refresh();
    expect(await fine.updateTicket(first.id, draft)).not.toBeNull();
    expect(fine.get().conflict).toBeNull();
  });

  it('删被引用的记录：服务端说清「谁还在用」，这句话原样上屏、行不消失', async () => {
    const source: (query: TicketQuery) => Promise<TicketPage> = () =>
      Promise.resolve({ rows: [first, later], total: 2 });
    const store = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () =>
        Promise.reject(
          new HttpError({
            kind: 'http',
            status: 409,
            url: '/x',
            message: 'HTTP 409',
            body: {
              code: 'record_referenced',
              message: '徐州云仓 还被 2 个工单（客户） 用着，先改掉这些记录的关联字段再删',
              references: [
                {
                  resource: 'tickets',
                  resourceTitle: '工单',
                  fieldLabel: '客户',
                  count: 2,
                  ids: ['T-1', 'T-7'],
                },
              ],
            },
          }),
        ),
    });
    await store.refresh();
    expect(await store.removeTicket(first.id)).toBe(false);
    // 引用没解开，覆盖也没用：别套用「别人改过、可以覆盖」那句模板
    expect(store.get().error).toContain('先改掉这些记录的关联字段再删');
    expect(store.get().error).not.toContain('别人改过');
    expect(store.get().result.rows).toHaveLength(2);
    // 光说「2 个工单在用」还不够：两条都要能点过去
    expect(store.get().errorLinks).toEqual([
      { label: '工单 T-1', href: '/tickets/T-1' },
      { label: '工单 T-7', href: '/tickets/T-7' },
    ]);
  });

  it('删不掉之后把引用改掉再删：错误与去处一起清空，行才真的消失', async () => {
    let attempts = 0;
    let rows = [first, later];
    const source: (query: TicketQuery) => Promise<TicketPage> = () =>
      Promise.resolve({ rows, total: rows.length });
    const store = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: async (id: string) => {
        attempts += 1;
        if (attempts === 1) {
          throw new HttpError({
            kind: 'http',
            status: 409,
            url: '/x',
            message: 'HTTP 409',
            body: {
              code: 'record_referenced',
              message: '还有 1 个工单在用，先改掉再删',
              references: [{ resource: 'tickets', resourceTitle: '工单', count: 1, ids: ['T-1'] }],
            },
          });
        }
        rows = rows.filter((row) => row.id !== id);
      },
    });
    await store.refresh();
    expect(await store.removeTicket(first.id)).toBe(false);
    expect(store.get().errorLinks).toHaveLength(1);
    expect(await store.removeTicket(first.id)).toBe(true);
    expect(store.get().error).toBe('');
    expect(store.get().errorLinks).toEqual([]);
    expect(store.get().result.rows.map((row) => row.id)).toEqual([later.id]);
  });

  it('409 之后可以覆盖：列表先重取成服务端那份，带 force 重写一次就成功，冲突标记清掉', async () => {
    // 第二次取（冲突后的重取）给的是「别人改完」那份，行里该显示它
    let reads = 0;
    const source: (query: TicketQuery) => Promise<TicketPage> = () => {
      reads += 1;
      return Promise.resolve({
        rows: [reads === 1 ? first : { ...first, title: '别人改完的' }],
        total: 1,
      });
    };
    const calls: Array<{ expectedUpdatedAt: string | undefined; force: boolean | undefined }> = [];
    const store = createTicketListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: (_id, _input, expectedUpdatedAt, force) => {
        calls.push({ expectedUpdatedAt, force });
        return force
          ? Promise.resolve({ ...first, title: '我覆盖的版本' })
          : Promise.reject(
              new HttpError({ kind: 'http', status: 409, url: '/x', message: '这条已被别人改过' }),
            );
      },
      remove: () => Promise.resolve(),
    });
    await store.refresh();
    const draft = toTicketInput({
      title: '工单标题样例',
      owner: '负责人样例',
      priority: 'p0',
      status: 'open',
      hours: '499.75',
      dueAt: '2026-12-01',
      customerId: '客户样例',
      ccCustomerIds: '抄送客户样例',
      note: '处理备注样例',
      attachments: '附件样例',
    });
    expect(await store.updateTicket(first.id, draft)).toBeNull();

    // 撞了版本不只回滚：还重取当前页，列表里那条变服务端最新那份，冲突行留给页面标出来
    expect(reads).toBe(2);
    expect(store.get().result.rows[0]?.title).toBe('别人改完的');
    expect(store.get().conflict?.id).toBe(first.id);

    // 覆盖：不带版本号，force 交出去；成功之后冲突标记与错误一起清掉
    const forced = await store.updateTicket(first.id, draft, { force: true });
    expect(calls[1]).toEqual({ expectedUpdatedAt: undefined, force: true });
    expect(forced?.title).toBe('我覆盖的版本');
    expect(store.get().conflict).toBeNull();
    expect(store.get().error).toBe('');
  });

  it('保存中：请求还没回来时这一行挂 savingIds，回来就清掉', async () => {
    const first: TicketItem = { ...TICKET_CATALOG[0] };
    let open: () => void = () => {};
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const store = createTicketListStore(
      [],
      10,
      () => Promise.resolve({ rows: [first], total: 1 }),
      {
        create: () => Promise.resolve(null),
        update: () => gate.then(() => ({ ...first, title: '存好了' })),
        remove: () => Promise.resolve(),
      },
    );
    await store.refresh();
    const draft = toTicketInput({
      title: '工单标题样例',
      owner: '负责人样例',
      priority: 'p0',
      status: 'open',
      hours: '499.75',
      dueAt: '2026-12-01',
      customerId: '客户样例',
      ccCustomerIds: '抄送客户样例',
      note: '处理备注样例',
      attachments: '附件样例',
    });

    const pending = store.updateTicket(first.id, draft);
    // 请求挂起：行已经是新值，同时也被标成「保存中」，慢网下不会假装已经存好
    expect(store.get().savingIds).toEqual([first.id]);
    expect(store.get().result.rows[0]?.title).toBe(draft.title.trim());
    open();
    expect(await pending).not.toBeNull();
    expect(store.get().savingIds).toEqual([]);
  });

  it('订阅能收到快照，取消后不再收到', () => {
    const store = createTicketListStore();
    const seen: number[] = [];
    const stop = store.subscribe((snapshot) => seen.push(snapshot.totalItems));
    store.setPage(2);
    stop();
    store.setPage(1);
    expect(seen.length).toBe(1);
  });
});

describe('工单中心领域：表单校验', () => {
  it('空草稿必填项全部报错', () => {
    const errors = validateTicketDraft(createEmptyTicketDraft());
    expect(isTicketDraftValid(errors)).toBe(false);
    for (const key of ['title', 'owner', 'hours', 'dueAt']) {
      expect(errors[key as keyof typeof errors]).toBeTruthy();
    }
  });

  it('名称重名会被拦下，排除自己则不报', () => {
    const draft = { ...createEmptyTicketDraft(), title: '订单导出按钮点了没反应' };
    expect(validateTicketDraft(draft, ['订单导出按钮点了没反应']).title).toBeTruthy();
    expect(validateTicketDraft(draft, []).title).toBeUndefined();
  });

  it('合法草稿转 input 时会去空格', () => {
    const draft = toTicketDraft(TICKET_CATALOG[0]);
    const input = toTicketInput(draft);
    expect(input.title).toBe(input.title.trim());
    expect(input.owner).toBe(input.owner.trim());
    expect(input.note).toBe(input.note.trim());
    expect(input.customerId).toBe(input.customerId.trim());
    expect(input.ccCustomerIds).toBe(input.ccCustomerIds.trim());
  });

  it('数字字段要拦非数字与越界值', () => {
    const base = validateTicketDraft(toTicketDraft(TICKET_CATALOG[0]));
    expect(base.hours).toBeUndefined();

    const notANumber = validateTicketDraft({
      ...toTicketDraft(TICKET_CATALOG[0]),
      hours: 'abc',
    });
    expect(notANumber.hours).toBeTruthy();

    const tooBig = validateTicketDraft({
      ...toTicketDraft(TICKET_CATALOG[0]),
      hours: String(999 + 1),
    });
    expect(tooBig.hours).toBeTruthy();

    // 草稿里是字符串，转 input 时必须已经变成 number
    expect(typeof toTicketInput(toTicketDraft(TICKET_CATALOG[0])).hours).toBe('number');
  });

  it('日期字段要拦格式不对的值', () => {
    const base = validateTicketDraft(toTicketDraft(TICKET_CATALOG[0]));
    expect(base.dueAt).toBeUndefined();

    const badFormat = validateTicketDraft({
      ...toTicketDraft(TICKET_CATALOG[0]),
      dueAt: '2026/12/01',
    });
    expect(badFormat.dueAt).toBeTruthy();
  });

  it('跨字段规则：超过 8 小时的工单要写清楚处理备注', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft({ ...base, hours: '9', note: '' });
    expect(fired.note).toBe('超过 8 小时的工单要写清楚处理备注');
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft({ ...base, hours: '8', note: '' });
    expect(boundary.note).not.toBe('超过 8 小时的工单要写清楚处理备注');
    const filled = validateTicketDraft({ ...base, hours: '9', note: '补一句说明' });
    expect(filled.note).not.toBe('超过 8 小时的工单要写清楚处理备注');
  });

  it('跨字段规则：P0 工单或工时超过 12 小时，要写清楚处理备注', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft({ ...base, priority: 'p0', note: '' });
    expect(fired.note).toBeDefined(); // 同字段还挂着别的规则，不断言具体文案
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft({ ...base, priority: 'p1', hours: '11', note: '' });
    expect(boundary.note).not.toBe('P0 工单或工时超过 12 小时，要写清楚处理备注');
    const filled = validateTicketDraft({ ...base, priority: 'p0', note: '补一句说明' });
    expect(filled.note).not.toBe('P0 工单或工时超过 12 小时，要写清楚处理备注');
  });

  it('跨字段规则：战略客户的工单要写清楚交付风险', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft({ ...base, customerId: 'C-9001', note: '' }, undefined, {
      customerId: { 'C-9001': { level: 'strategic' } },
    });
    expect(fired.note).toBeDefined(); // 同字段还挂着别的规则，不断言具体文案
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft({ ...base, customerId: 'C-9001', note: '' }, undefined, {
      customerId: { 'C-9001': { level: 'major' } },
    });
    expect(boundary.note).not.toBe('战略客户的工单要写清楚交付风险');
    const filled = validateTicketDraft(
      { ...base, customerId: 'C-9001', note: '补一句说明' },
      undefined,
      { customerId: { 'C-9001': { level: 'strategic' } } },
    );
    expect(filled.note).not.toBe('战略客户的工单要写清楚交付风险');
  });

  it('跨字段规则：抄送了战略客户，要写清楚对客户的交代', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-9001,C-9002', note: '' },
      undefined,
      { ccCustomerIds: { 'C-9001': { level: 'strategic' }, 'C-9002': { level: 'major' } } },
    );
    expect(fired.note).toBeDefined(); // 同字段还挂着别的规则，不断言具体文案
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-9001,C-9002', note: '' },
      undefined,
      { ccCustomerIds: { 'C-9001': { level: 'major' }, 'C-9002': { level: 'major' } } },
    );
    expect(boundary.note).not.toBe('抄送了战略客户，要写清楚对客户的交代');
    const filled = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-9001,C-9002', note: '补一句说明' },
      undefined,
      { ccCustomerIds: { 'C-9001': { level: 'strategic' }, 'C-9002': { level: 'major' } } },
    );
    expect(filled.note).not.toBe('抄送了战略客户，要写清楚对客户的交代');
  });

  it('跨字段规则：抄送的客户全是战略客户，截止日期不能晚于 2026-12-15', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-9001,C-9002', dueAt: '2999-12-31' },
      undefined,
      { ccCustomerIds: { 'C-9001': { level: 'strategic' }, 'C-9002': { level: 'strategic' } } },
    );
    expect(fired.dueAt).toBe('抄送的客户全是战略客户，截止日期不能晚于 2026-12-15');
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-9001,C-9002', dueAt: '2999-12-31' },
      undefined,
      { ccCustomerIds: { 'C-9001': { level: 'strategic' }, 'C-9002': { level: 'major' } } },
    );
    expect(boundary.dueAt).not.toBe('抄送的客户全是战略客户，截止日期不能晚于 2026-12-15');
    const filled = validateTicketDraft(
      { ...base, ccCustomerIds: 'C-9001,C-9002', dueAt: '2026-12-15' },
      undefined,
      { ccCustomerIds: { 'C-9001': { level: 'strategic' }, 'C-9002': { level: 'strategic' } } },
    );
    expect(filled.dueAt).not.toBe('抄送的客户全是战略客户，截止日期不能晚于 2026-12-15');
  });

  it('跨字段规则：P0 工单至少排 3 小时', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft({ ...base, priority: 'p0', hours: '2' });
    expect(fired.hours).toBe('P0 工单至少排 3 小时');
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft({ ...base, priority: 'p1', hours: '2' });
    expect(boundary.hours).toBeUndefined();
    const filled = validateTicketDraft({ ...base, priority: 'p0', hours: '3' });
    expect(filled.hours).toBeUndefined();
  });

  it('跨字段规则：已完成的工单截止日期不能晚于 2026-12-20', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft({ ...base, status: 'done', dueAt: '2999-12-31' });
    expect(fired.dueAt).toBeDefined(); // 同字段还挂着别的规则，不断言具体文案
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft({ ...base, status: 'open', dueAt: '2999-12-31' });
    expect(boundary.dueAt).not.toBe('已完成的工单截止日期不能晚于 2026-12-20');
    const filled = validateTicketDraft({ ...base, status: 'done', dueAt: '2026-12-20' });
    expect(filled.dueAt).not.toBe('已完成的工单截止日期不能晚于 2026-12-20');
  });

  it('跨字段规则：已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注', () => {
    const base = toTicketDraft(TICKET_CATALOG[0]);
    const fired = validateTicketDraft({ ...base, status: 'done', priority: 'p1', note: '' });
    expect(fired.note).toBeDefined(); // 同字段还挂着别的规则，不断言具体文案
    // 边界值本身不该触发这条
    const boundary = validateTicketDraft({
      ...base,
      status: 'open',
      priority: 'p1',
      hours: '2',
      note: '',
    });
    expect(boundary.note).not.toBe('已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注');
    const filled = validateTicketDraft({
      ...base,
      status: 'done',
      priority: 'p1',
      note: '补一句说明',
    });
    expect(filled.note).not.toBe('已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注');
  });
});

describe('工单中心数据源：接口回包映射', () => {
  it('后端行转成列表项，缺字段与非法枚举都走兜底', async () => {
    configureApi({
      baseUrl: '/api',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            rows: [{ id: 7, title: '来自后端' }],
            total: 42,
            summary: { open: 1, doing: 2, done: 3 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });

    const page = await fetchTickets();
    expect(page.total).toBe(42);
    expect(page.summary).toEqual({ open: 1, doing: 2, done: 3 });
    const rows = page.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('7');
    expect(rows[0].title).toBe('来自后端');
    for (const field of ['owner', 'note', 'dueAt', 'customerId', 'ccCustomerIds'] as const) {
      expect(rows[0][field]).toBe('');
    }
    expect(rows[0].hours).toBe(0); // 后端没给数字就兜成 0，别让列表出现 undefined
    expect(rows[0].priority).toBe('p0'); // 非法/缺失取第一个选项
    expect(rows[0].status).toBe('open'); // 非法/缺失取第一个选项

    configureApi({ baseUrl: '' });
  });

  it('query 原样拼进查询串，total 缺失时退回本页行数', async () => {
    const urls: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ rows: [first] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    const query: TicketQuery = {
      ...DEFAULT_TICKET_FILTER,
      keyword: '来自后端',
      priority: 'p0',
      page: 2,
      pageSize: 10,
    };
    const page = await fetchTickets(query);
    expect(page.rows).toHaveLength(1);
    expect(page.total).toBe(1);
    expect(page.summary).toBeUndefined(); // 没给 summary 就让页面显示占位，不要编数字
    expect(urls[0]).toContain('page=2');
    expect(urls[0]).toContain('pageSize=10');
    expect(urls[0]).toContain('priority=p0');
    // 「全部」是界面占位，不该出现在请求里
    expect(urls[0]).not.toContain(encodeURIComponent(TICKET_ALL));

    configureApi({ baseUrl: '' });
  });

  it('服务端出 CSV：表头带逗号冒号也不散，每一格各自编码过去', async () => {
    const urls: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input) => {
        urls.push(String(input));
        return new Response('编号\r\n', {
          status: 200,
          headers: { 'content-type': 'text/csv' },
        });
      },
    });

    const text = await exportTicketsCsv({ ...DEFAULT_TICKET_FILTER }, [
      { key: 'id', label: '编号,主键' },
      { key: 'hours', label: '备注:含冒号' },
    ]);

    expect(text).toBe('编号\r\n');
    const raw = new URL(urls[0], 'http://localhost').searchParams.get('columns') ?? '';
    // 逗号是列与列的分隔符、冒号是 key 与表头的分隔符：内容里的这两位都得编码
    expect(raw.split(',').map((part) => part.split(':').map(decodeURIComponent))).toEqual([
      ['id', '编号,主键'],
      ['hours', '备注:含冒号'],
    ]);

    configureApi({ baseUrl: '' });
  });

  it('同步出口回 413：自动建后台任务，轮询到 done 再取文件（顺带回进度）', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const seen: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input, init) => {
        const url = String(input);
        calls.push(`${init?.method ?? 'GET'} ${url}`);
        if (url.includes('/export-jobs/job-1/file')) {
          return new Response('编号\r\n', {
            status: 200,
            headers: { 'content-type': 'text/csv' },
          });
        }
        // 建任务：POST /<集合>/export-jobs + 同一套查询串
        if (url.includes('/export-jobs?')) {
          return new Response(JSON.stringify({ id: 'job-1', status: 'pending' }), {
            status: 202,
            headers: { 'content-type': 'application/json' },
          });
        }
        // 状态里带总行数与已处理行数：页面拿它显示 320 / 1400
        if (url.includes('/export-jobs/job-1')) {
          return new Response(
            JSON.stringify({ id: 'job-1', status: 'done', processed: 14, total: 14 }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          );
        }
        // 同步出口：数据量大到出不了文件
        return new Response(JSON.stringify({ code: 'export_too_large', message: '太大了' }), {
          status: 413,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    try {
      const pending = exportTicketsCsv(
        { ...DEFAULT_TICKET_FILTER },
        [{ key: 'id', label: '编号' }],
        [],
        { onProgress: (progress) => seen.push(`${progress.processed}/${progress.total}`) },
      );
      await vi.advanceTimersByTimeAsync(2000);
      expect(await pending).toBe('编号\r\n');
      // 建任务仍是 POST，且带着跟同步出口同一套查询串（这里至少要有 columns）
      expect(calls.some((line) => line.startsWith('POST ') && line.includes('columns='))).toBe(
        true,
      );
      // 轮询过任务状态，最后才取文件
      expect(calls.some((line) => line.includes('/export-jobs/job-1/file'))).toBe(true);
      expect(seen).toEqual(['14/14']);
    } finally {
      vi.useRealTimers();
      configureApi({ baseUrl: '' });
    }
  });

  it('后台任务能取消：先 DELETE 让服务端停机，不取文件、也不报错', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push(`${method} ${url}`);
        if (method === 'DELETE') {
          return new Response('{}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.includes('/export-jobs?')) {
          return new Response(JSON.stringify({ id: 'job-9', status: 'pending' }), {
            status: 202,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.includes('/export-jobs/job-9')) {
          return new Response(
            JSON.stringify({ id: 'job-9', status: 'pending', processed: 3, total: 14 }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          );
        }
        return new Response(JSON.stringify({ code: 'export_too_large', message: '太大了' }), {
          status: 413,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    try {
      const pending = exportTicketsCsv(
        { ...DEFAULT_TICKET_FILTER },
        [{ key: 'id', label: '编号' }],
        [],
        { shouldCancel: () => true },
      );
      await vi.advanceTimersByTimeAsync(2000);
      // 取消是「没有文件」而不是失败：页面据此写「已取消导出」，不会退到本地拼
      expect(await pending).toBeNull();
      expect(
        calls.some((line) => line.startsWith('DELETE ') && line.includes('/export-jobs/job-9')),
      ).toBe(true);
      // 停了就不该再取文件
      expect(calls.some((line) => line.includes('/file'))).toBe(false);
    } finally {
      vi.useRealTimers();
      configureApi({ baseUrl: '' });
    }
  });

  it('按编号取单条：样例里能命中，找不到返回 null', async () => {
    configureApi({ baseUrl: '' });
    const hit = await getTicket(first.id);
    expect(hit?.id).toBe(first.id);
    expect(await getTicket('NOPE-404')).toBeNull();
  });
});

describe('工单中心领域：远端分页状态机', () => {
  const makeSource = (pages: TicketPage[]) => {
    const source = vi.fn<(TicketQuery) => Promise<TicketPage>>();
    pages.forEach((page) => source.mockResolvedValueOnce(page));
    return source;
  };

  it('首屏带默认筛选请求第一页，快照吃 rows / total / summary', async () => {
    const source = makeSource([
      { rows: [first, later], total: 25, summary: { open: 2, doing: 0, done: 0 } },
    ]);
    const store = createTicketListStore([], 10, source);
    expect(store.get().status).toBe('loading');

    await store.refresh();
    const snapshot = store.get();
    expect(source).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 10 }));
    expect(snapshot.status).toBe('ready');
    expect(snapshot.result.rows).toHaveLength(2);
    expect(snapshot.totalItems).toBe(25);
    expect(snapshot.result.totalPages).toBe(3);
    expect(snapshot.summaryKnown).toBe(true);
    expect(snapshot.summary['open']).toBe(2);
  });

  it('翻页与改筛选都会重新请求，改筛选回到第一页', async () => {
    const source = makeSource([
      { rows: [first], total: 25 },
      { rows: [later], total: 25 },
      { rows: [], total: 0 },
    ]);
    const store = createTicketListStore([], 10, source);
    await store.refresh();

    store.setPage(3);
    await settle();
    expect(source).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }));

    store.setPriority('p0');
    await settle();
    expect(source).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, priority: 'p0' }));
    // 远端没给 summary 时页面显示占位，而不是拿当前页瞎算
    expect(store.get().summaryKnown).toBe(false);
  });

  it('导出走远端时按 100 条翻页拉全，拉够 total 就停', async () => {
    const source = makeSource([
      { rows: [first], total: 2 }, // 首屏
      { rows: [first], total: 2 }, // 导出第 1 页
      { rows: [later], total: 2 }, // 导出第 2 页
    ]);
    const store = createTicketListStore([], 10, source);
    await store.refresh();

    const all = await store.exportRows();
    expect(all.map((item) => item.id)).toEqual([first.id, later.id]);
    expect(source).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 100 }));
    expect(source).toHaveBeenCalledTimes(3); // refresh 一次 + 导出两页
  });

  it('请求失败保留上一页数据，只把错误交给页面', async () => {
    const source = makeSource([{ rows: [first], total: 25 }]);
    source.mockRejectedValueOnce(new Error('后端 502'));
    const store = createTicketListStore([], 10, source);
    await store.refresh();
    expect(store.get().result.rows).toHaveLength(1);

    await store.refresh();
    expect(store.get().status).toBe('error');
    expect(store.get().error).toBe('后端 502');
    expect(store.get().result.rows).toHaveLength(1); // 失败不清空
  });
});

describe('工单中心领域：URL 状态', () => {
  it('读 URL：非法枚举、页码、排序列一律回默认', () => {
    const state = readTicketUrlState({
      keyword: '  导出 ',
      priority: 'nope',
      status: ['open', 'x'],
      page: '0',
      sort: 'nope',
      order: 'sideways',
    });
    expect(state.keyword).toBe('导出');
    expect(state.priority).toBe(TICKET_ALL);
    expect(state.status).toBe('open');
    expect(state.page).toBe(1);
    expect(state.sorts).toEqual([]);
  });

  it('写 URL 只带非默认值，规范化串与参数顺序无关', () => {
    expect(
      toTicketUrlQuery({
        ...DEFAULT_TICKET_FILTER,
        page: 1,
        sorts: [],
      }),
    ).toEqual({});
    const state = {
      ...DEFAULT_TICKET_FILTER,
      keyword: '导出',
      status: 'open',
      page: 3,
      sorts: [{ key: 'hours' as const, order: 'desc' as const }],
    };
    expect(toTicketUrlQuery(state)).toEqual({
      keyword: '导出',
      status: 'open',
      sort: 'hours:desc',
      page: '3',
    });
    const shuffled = {
      page: '3',
      sort: 'hours:desc',
      status: 'open',
      keyword: '导出',
    };
    expect(toTicketUrlSearch(readTicketUrlState(shuffled))).toBe(toTicketUrlSearch(state));
  });

  it('多列排序进 URL：sort=列:方向,列:方向；旧链接 sort+order 仍按单列读', () => {
    const state = readTicketUrlState({ sort: 'hours:desc,id:asc' });
    expect(state.sorts).toEqual([
      { key: 'hours', order: 'desc' },
      { key: 'id', order: 'asc' },
    ]);
    expect(
      toTicketUrlQuery({
        ...DEFAULT_TICKET_FILTER,
        page: 1,
        sorts: state.sorts,
      }).sort,
    ).toBe('hours:desc,id:asc');

    // 旧链接（sort + order 两个参数）还是单列语义，刷新不丢
    expect(readTicketUrlState({ sort: 'hours', order: 'desc' }).sorts).toEqual([
      { key: 'hours', order: 'desc' },
    ]);
    // 非法列丢掉，合法项照读
    expect(readTicketUrlState({ sort: 'nope:asc,hours:asc' }).sorts).toEqual([
      { key: 'hours', order: 'asc' },
    ]);
  });

  it('每页条数进 URL：只认 5 / 10 / 20 / 50，坏值回默认档', () => {
    // 下拉档位与默认档都出自同一份常量，页面与 URL 不会各说各话
    expect([...TICKET_PAGE_SIZE_OPTIONS]).toEqual([5, 10, 20, 50]);
    expect(readTicketUrlState({ pageSize: '20' }).pageSize).toBe(20);
    expect(readTicketUrlState({ pageSize: '7' }).pageSize).toBe(TICKET_PAGE_SIZE);
    expect(readTicketUrlState({}).pageSize).toBe(TICKET_PAGE_SIZE);

    expect(
      toTicketUrlQuery({
        ...DEFAULT_TICKET_FILTER,
        page: 1,
        pageSize: 50,
        sorts: [],
      }).pageSize,
    ).toBe('50');
    // 默认档位不写进链接：老链接没有这个参数，行为不变
    expect(
      toTicketUrlQuery({
        ...DEFAULT_TICKET_FILTER,
        page: 1,
        pageSize: TICKET_PAGE_SIZE,
        sorts: [],
      }).pageSize,
    ).toBeUndefined();
  });

  it('换每页条数回到第 1 页，快照与结果同步；restore 也认链接里的档位', () => {
    const store = createTicketListStore();
    store.setPage(2);
    store.setPageSize(20);
    let snap = store.get();
    expect(snap.page).toBe(1);
    expect(snap.pageSize).toBe(20);
    expect(snap.result.pageSize).toBe(20);

    // 档位外的值当没点：页面不会被一个怪参数从 20 打回默认
    store.setPageSize(7);
    expect(store.get().pageSize).toBe(20);

    // restore 认链接里的档位；样例只有 6 条，10 条/页时页码回夹到 1
    store.restore({ ...DEFAULT_TICKET_FILTER, page: 2, pageSize: 10, sorts: [] });
    snap = store.get();
    expect(snap.page).toBe(1);
    expect(snap.pageSize).toBe(10);
    expect(snap.result.pageSize).toBe(10);

    // 5 条/页时第 2 页是实的，页码原样还原
    store.restore({ ...DEFAULT_TICKET_FILTER, page: 2, pageSize: 5, sorts: [] });
    snap = store.get();
    expect(snap.page).toBe(2);
    expect(snap.pageSize).toBe(5);
    expect(snap.result.pageSize).toBe(5);
  });

  it('restore 一次还原筛选、页码与排序，结果页跟着走', () => {
    const store = createTicketListStore();
    store.restore({
      ...DEFAULT_TICKET_FILTER,
      keyword: '工单',
      page: 1,
      sorts: [{ key: 'hours', order: 'asc' }],
    });
    const snap = store.get();
    expect(snap.filter.keyword).toBe('工单');
    expect(snap.page).toBe(1);
    expect(snap.result.page).toBe(1);
    expect(snap.sort).toEqual([{ key: 'hours', order: 'asc' }]);
  });

  it('点表头循环排序：升序 → 降序 → 取消，排序变化回到第 1 页', () => {
    const store = createTicketListStore();
    store.setPage(2);
    store.setSort('hours');
    expect(store.get().sort).toEqual([{ key: 'hours', order: 'asc' }]);
    expect(store.get().page).toBe(1);
    store.setSort('hours');
    expect(store.get().sort).toEqual([{ key: 'hours', order: 'desc' }]);
    store.setSort('hours');
    expect(store.get().sort).toEqual([]);
  });

  it('Shift 点表头：追加第二列，再点改方向、第三次去掉', () => {
    const store = createTicketListStore();
    store.setSort('hours');
    store.setSort('priority', true);
    expect(store.get().sort).toEqual([
      { key: 'hours', order: 'asc' },
      { key: 'priority', order: 'asc' },
    ]);
    // 追加不改变第一列的顺序，页码也回到 1
    expect(store.get().page).toBe(1);

    store.setSort('priority', true);
    expect(store.get().sort[1]).toEqual({ key: 'priority', order: 'desc' });
    store.setSort('priority', true);
    expect(store.get().sort.map((entry) => entry.key)).toEqual(['hours']);

    // 普通点击换列：只留这一列，从升序开始
    store.setSort('priority');
    expect(store.get().sort).toEqual([{ key: 'priority', order: 'asc' }]);
  });

  it('多列排序：主列相同才看次列，次列方向独立生效', () => {
    const base = TICKET_CATALOG[0];
    const second = TICKET_CATALOG[1];
    const rows = [
      { ...base, id: 'Z-1', priority: 'p0' },
      { ...second, id: 'A-2', priority: 'p0' },
    ];
    const sorted = sortTickets(rows, [
      { key: 'priority', order: 'asc' },
      { key: 'id', order: 'desc' },
    ]);
    // 主列一样，次列按 id 降序；只看第一列应该是按原序稳定排列
    expect(sorted.map((item) => item.id)).toEqual(['Z-1', 'A-2']);
  });

  it('本地排序：数字按大小，取消排序回到原序', () => {
    const asc = sortTickets(TICKET_CATALOG, {
      key: 'hours',
      order: 'asc',
    });
    const values = asc.map((item) => item.hours);
    expect(values).toEqual([...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(sortTickets(TICKET_CATALOG, null).map((item) => item.id)).toEqual(
      TICKET_CATALOG.map((item) => item.id),
    );
  });

  it('导出跟着当前排序走，而不是原序', async () => {
    const store = createTicketListStore();
    store.setSort('hours');
    const exported = await store.exportRows();
    const values = exported.map((item) => item.hours);
    const expected = [...values].sort((a, b) =>
      typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a).localeCompare(String(b), 'zh-Hans-CN'),
    );
    expect(values).toEqual(expected);
  });

  it('服务端导出：一次请求交给 exportSource，带上筛选与排序，不带分页', async () => {
    const queries: TicketExportQuery[] = [];
    const store = createTicketListStore(undefined, undefined, undefined, undefined, (query) => {
      queries.push(query);
      return Promise.resolve([TICKET_CATALOG[0]]);
    });
    store.setPriority('p0');
    store.setSort('hours');

    const rows = await store.exportRows();

    // 页面拿到的就是后端那批，不再二次筛选或排序
    expect(rows.map((item) => item.id)).toEqual([TICKET_CATALOG[0].id]);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({
      priority: 'p0',
      sorts: 'hours:asc',
    });
    // 导出不分页，也就不会把 page/pageSize 传给后端
    expect(queries[0]).not.toHaveProperty('page');
    expect(queries[0]).not.toHaveProperty('pageSize');
  });

  it('服务端出 CSV：列与顺序、选中 id 一起交给后端，回文本原样返回', async () => {
    const calls: Array<{
      query: TicketExportQuery;
      columns: TicketCsvColumn[];
      ids: string[];
    }> = [];
    const store = createTicketListStore(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (query, columns, ids) => {
        calls.push({ query, columns: [...columns], ids: [...ids] });
        return Promise.resolve('编号,工单标题\r\n' + first.id + ',x');
      },
    );
    store.setPriority('p0');

    const text = await store.exportCsv(
      [
        { key: 'id', label: '编号' },
        { key: 'hours', label: '自定义表头' },
      ],
      [first.id],
    );

    expect(text).toBe('编号,工单标题\r\n' + first.id + ',x');
    expect(calls).toHaveLength(1);
    // 列与顺序原样带过去：页面藏了哪几列、怎么排，文件就跟屏幕一致
    expect(calls[0]?.columns).toEqual([
      { key: 'id', label: '编号' },
      { key: 'hours', label: '自定义表头' },
    ]);
    expect(calls[0]?.ids).toEqual([first.id]);
    expect(calls[0]?.query).toMatchObject({ priority: 'p0' });
  });

  it('服务端出不了文件就回 null：没给 csvSource、后端回 null、请求报错都一样', async () => {
    expect(await createTicketListStore().exportCsv([{ key: 'id', label: '编号' }])).toBeNull();
    const quiet = createTicketListStore(undefined, undefined, undefined, undefined, undefined, () =>
      Promise.resolve(null),
    );
    expect(await quiet.exportCsv([{ key: 'id', label: '编号' }])).toBeNull();
    const broken = createTicketListStore(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => Promise.reject(new Error('GET /export 失败：HTTP 404')),
    );
    expect(await broken.exportCsv([{ key: 'id', label: '编号' }])).toBeNull();
  });

  it('视图：读账号上的列表时去问号、按 id 去重，坏条目丢掉', () => {
    const views = parseTicketViews([
      { id: 'v-1', name: '  第一条  ', search: '?page=2' },
      { id: 'v-1', name: '重复的', search: 'page=3' },
      { id: 'v-2', name: 'x'.repeat(31), search: 'page=4' },
      { id: 'v-3', name: '', search: '' },
      { name: '按名字兜底', search: 'page=5' },
      null,
    ]);
    expect(views.map((view) => view.name)).toEqual(['第一条', '按名字兜底']);
    expect(views[0]).toEqual({ id: 'v-1', name: '第一条', search: 'page=2', pinned: false });
    expect(views[1].id).toBe('按名字兜底');
  });

  it('视图：不是数组或条目不成形，一律当没存过', () => {
    expect(parseTicketViews(null)).toEqual([]);
    expect(parseTicketViews({ id: 'v-1' })).toEqual([]);
    expect(parseTicketViews([{ id: 'v-9' }])).toEqual([]);
  });

  it('共享视图：结构照样校验，按 id 回查发布者并标出「是不是我发的」', () => {
    const shared = parseTicketSharedViews(
      [
        { id: 'v-1', name: '一号', search: 'status=open', owner: 'u-admin', ownerName: '管理员' },
        { id: 'v-2', name: '二号', search: '', owner: 'u-editor', ownerName: '林一' },
        // 坏条目（没名字）连同它的 owner 一起丢掉，不能靠下标错位把别人认成自己
        { id: 'v-3', owner: 'u-admin' },
      ],
      'u-admin',
    );
    expect(shared.map((view) => view.id)).toEqual(['v-1', 'v-2']);
    expect(shared[0]).toMatchObject({ owner: 'u-admin', ownerName: '管理员', mine: true });
    expect(shared[1]).toMatchObject({ owner: 'u-editor', mine: false });
    // 没登录 / 旧数据没 owner：谁也不算「我的」；没 rev 的旧条一律当 0 版
    expect(parseTicketSharedViews([{ id: 'v-4', name: '四号' }], '')).toEqual([
      {
        id: 'v-4',
        name: '四号',
        search: '',
        pinned: false,
        owner: '',
        ownerName: '',
        mine: false,
        rev: 0,
      },
    ]);
    // rev 读得回来：发布过两次的那条是第 2 版
    expect(
      parseTicketSharedViews([{ id: 'v-5', name: '五号', owner: 'u-admin', rev: 2 }], 'u-admin')[0]
        ?.rev,
    ).toBe(2);
    expect(parseTicketSharedViews(null, 'u-admin')).toEqual([]);
  });

  it('视图：存一个挪到最前、同 id 覆盖，删掉只少那一条', () => {
    const base = parseTicketViews([{ id: 'v-1', name: '一号', search: 'page=2', pinned: true }]);
    const next = upsertTicketView(base, {
      id: 'v-2',
      name: '二号',
      search: '',
      pinned: false,
    });
    expect(next.map((view) => view.id)).toEqual(['v-2', 'v-1']);
    expect(
      upsertTicketView(next, { id: 'v-1', name: '一号改', search: 'page=3', pinned: false })[0],
    ).toEqual({ id: 'v-1', name: '一号改', search: 'page=3', pinned: true });
    expect(removeTicketView(next, 'v-2').map((view) => view.id)).toEqual(['v-1']);
  });

  it('视图：置顶的排到前面、组内保持原顺序，取消置顶就回原位', () => {
    const base = parseTicketViews([
      { id: 'v-1', name: '一号', search: 'page=2' },
      { id: 'v-2', name: '二号', search: '' },
      { id: 'v-3', name: '三号', search: 'keyword=a' },
    ]);
    const pinned = pinTicketView(base, 'v-2', true);
    expect(pinned.map((view) => view.id)).toEqual(['v-2', 'v-1', 'v-3']);
    expect(pinned[0]?.pinned).toBe(true);
    // 再置顶一次不动（幂等），取消之后回到原来的相对顺序
    expect(pinTicketView(pinned, 'v-2', true)).toEqual(pinned);
    expect(pinTicketView(pinned, 'v-2', false).map((view) => view.id)).toEqual([
      'v-2',
      'v-1',
      'v-3',
    ]);
    // 两条都置顶时，组内按置顶先后排
    expect(pinTicketView(pinned, 'v-3', true).map((view) => view.id)).toEqual([
      'v-2',
      'v-3',
      'v-1',
    ]);
    expect(pinTicketView(base, 'v-9', true)).toEqual(base);
  });

  it('视图：上移下移不跨置顶线，置顶那条也不会被挤下去', () => {
    const base = pinTicketView(
      parseTicketViews([
        { id: 'v-1', name: '一号', search: 'page=2' },
        { id: 'v-2', name: '二号', search: '' },
      ]),
      'v-2',
      true,
    );
    expect(base.map((view) => view.id)).toEqual(['v-2', 'v-1']);
    // 未置顶的往上挤，会跨过置顶线——原样退回
    expect(moveTicketView(base, 'v-1', -1)).toEqual(base);
    // 置顶的想往下走，同样不跨
    expect(moveTicketView(base, 'v-2', 1)).toEqual(base);
  });

  it('视图：改名只换名字、不动顺序；空名、超长、撞名、找不到 id 都原样返回', () => {
    const base = parseTicketViews([
      { id: 'v-1', name: '一号', search: 'page=2' },
      { id: 'v-2', name: '二号', search: '' },
    ]);
    const renamed = renameTicketView(base, 'v-2', '  二号改  ');
    expect(renamed.map((view) => view.name)).toEqual(['一号', '二号改']);
    expect(renamed.map((view) => view.id)).toEqual(['v-1', 'v-2']);
    expect(renamed[1].search).toBe('');
    expect(renameTicketView(renamed, 'v-2', '   ')).toEqual(renamed);
    expect(renameTicketView(renamed, 'v-2', 'x'.repeat(31))).toEqual(renamed);
    expect(renameTicketView(renamed, 'v-2', '一号')).toEqual(renamed);
    expect(renameTicketView(renamed, 'v-9', '新名')).toEqual(renamed);
  });

  it('视图：挪一位只和邻居换位置，到边界或找不到 id 原样返回', () => {
    const base = parseTicketViews([
      { id: 'v-1', name: '一号', search: 'page=2' },
      { id: 'v-2', name: '二号', search: '' },
      { id: 'v-3', name: '三号', search: 'keyword=a' },
    ]);
    expect(moveTicketView(base, 'v-2', -1).map((view) => view.id)).toEqual(['v-2', 'v-1', 'v-3']);
    expect(moveTicketView(base, 'v-2', 1).map((view) => view.id)).toEqual(['v-1', 'v-3', 'v-2']);
    // 内容跟着走，名字和查询串都不丢
    expect(moveTicketView(base, 'v-2', -1)[0]).toEqual({
      id: 'v-2',
      name: '二号',
      search: '',
      pinned: false,
    });
    expect(moveTicketView(base, 'v-1', -1)).toEqual(base);
    expect(moveTicketView(base, 'v-3', 1)).toEqual(base);
    expect(moveTicketView(base, 'v-9', 1)).toEqual(base);
    expect(moveTicketView(base, 'v-2', 0)).toEqual(base);
  });

  it('视图：名字由筛选拼出来，空筛选回「全部」', () => {
    expect(describeTicketFilter(DEFAULT_TICKET_FILTER)).toBe('全部工单');
    expect(
      describeTicketFilter({
        ...DEFAULT_TICKET_FILTER,
        keyword: ' 工单 ',
        priority: 'p1',
      }),
    ).toBe('搜索“工单” · P1 高');
  });

  it('视图名跟着语言走：给 translator 就用字典里的词，不给仍是中文', () => {
    const dict: Record<string, string> = {
      'tickets.ui.viewNameKeyword': 'Search “{keyword}”',
      'tickets.enum.priority.p1': 'Picked',
      'tickets.ui.listSeparator': ', ',
      'tickets.ui.viewNameAll': 'All picked',
    };
    const t = (key: string, params?: Record<string, string | number>) =>
      (dict[key] ?? key).replace(/\{(\w+)\}/g, (whole, name: string) =>
        params?.[name] === undefined ? whole : String(params[name]),
      );
    expect(describeTicketFilter(DEFAULT_TICKET_FILTER, t)).toBe('All picked');
    expect(describeTicketFilter({ ...DEFAULT_TICKET_FILTER, keyword: 'q' }, t)).toBe('Search “q”');
    expect(describeTicketFilter({ ...DEFAULT_TICKET_FILTER, priority: 'p1' }, t)).toBe('Picked');
  });

  it('隐藏筛选：按编号精确匹配，空串等于不限，还能原样进出链接', () => {
    const base = DEFAULT_TICKET_FILTER;
    const clue = { ...first, customerId: 'C-9' };
    expect(matchTicket(clue, { ...base, customerId: 'C-9' })).toBe(true);
    expect(matchTicket(clue, { ...base, customerId: 'C-10' })).toBe(false);
    expect(matchTicket(clue, { ...base, customerId: '' })).toBe(true);

    // 链接既可能来自手输也可能来自「查看全部」，两端都留白要能容错
    expect(readTicketUrlState({ customerId: '  C-9  ' }).customerId).toBe('C-9');
    expect(readTicketUrlState({}).customerId).toBe('');
    expect(toTicketUrlQuery({ ...base, customerId: 'C-9', page: 1, sorts: [] })).toEqual({
      customerId: 'C-9',
    });
  });

  it('逾期判据：早于今天才算，免判状态不算，没填日期也不算', () => {
    const base = { ...first, dueAt: '2026-12-10' };
    const today = new Date('2026-12-20T09:30:00');
    expect(isTicketOverdue(base, today)).toBe(true);
    // 当天不算逾期：按日历天比，晚上 23:59 提交的也不该被判红
    expect(isTicketOverdue({ ...base, dueAt: '2026-12-20' }, today)).toBe(false);
    expect(isTicketOverdue({ ...base, dueAt: '2026-12-31' }, today)).toBe(false);
    expect(isTicketOverdue({ ...base, dueAt: '' }, today)).toBe(false);
    // 免判的那几档：已经做完的事，日子过没过都不算逾期
    for (const safe of ['done'] as const) {
      expect(isTicketOverdue({ ...base, status: safe }, today)).toBe(false);
    }
  });

  it('逾期筛选：空格子等于不限，给了 1 只留逾期，链接只认 1 这一个值', () => {
    const base = DEFAULT_TICKET_FILTER;
    // 一条「日子已过、状态还在办」的记录：无论如何都该算逾期
    const late = {
      ...first,
      dueAt: '2026-12-10',
      status: 'open',
    };
    expect(matchTicket(late, { ...base, overdue: '' })).toBe(true);
    expect(matchTicket(late, { ...base, overdue: '1' })).toBe(true);
    // 同一条记录把日期推到以后：不逾期，就筛不出来
    expect(matchTicket({ ...late, dueAt: '2099-01-01' }, { ...base, overdue: '1' })).toBe(false);
    // 状态拨到免判那一档：日子照样过了，也不该被筛出来
    expect(matchTicket({ ...late, status: 'done' }, { ...base, overdue: '1' })).toBe(false);

    expect(readTicketUrlState({ overdue: '1' }).overdue).toBe('1');
    // 坏链接：写了别的值就当没写，别让手改链接把列表带进坏状态
    expect(readTicketUrlState({ overdue: '2' }).overdue).toBe('');
    expect(readTicketUrlState({}).overdue).toBe('');
    expect(toTicketUrlQuery({ ...base, overdue: '1', page: 1, sorts: [] })).toEqual({
      overdue: '1',
    });
  });

  it('CSV 导入：表头按列名认，一行合法数据读成草稿，导出再导入转一圈不变', () => {
    const sample = TICKET_CATALOG[0];
    const parsed = parseTicketCsv(
      toCsv([
        ticketImportHeaders(),
        [
          sample.title,
          sample.owner,
          sample.priority,
          sample.status,
          String(sample.hours),
          sample.dueAt,
          sample.customerId,
          sample.ccCustomerIds,
          sample.note,
          sample.attachments,
        ],
      ]),
    );
    expect(parsed.ignored).toEqual([]);
    expect(parsed.issues).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    // 第 1 行是表头，数据从第 2 行起 —— 行号对人报错时要对得上表格软件里的行
    expect(parsed.rows[0].line).toBe(2);
    expect(parsed.rows[0].draft.title).toBe(String(sample.title));
    expect(parsed.rows[0].draft.priority).toBe(sample.priority);
    // 模板就是「表头 + 一行示例」，下下来能直接改
    expect(ticketImportTemplate().trim().split(/\r?\n/)).toHaveLength(2);
  });

  it('CSV 导入：坏的行带行号与字段回来，好的行照样能用', () => {
    const sample = TICKET_CATALOG[0];
    const cells = [
      sample.title,
      sample.owner,
      sample.priority,
      sample.status,
      String(sample.hours),
      sample.dueAt,
      sample.customerId,
      sample.ccCustomerIds,
      sample.note,
      sample.attachments,
    ];
    const broken = [...cells];
    // 清掉一个必填格：该拦的只有第 3 行，第 2 行不该被连坐
    broken[0] = '';
    const parsed = parseTicketCsv(toCsv([ticketImportHeaders(), cells, broken]));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.issues.length).toBeGreaterThan(0);
    expect(parsed.issues.every((issue) => issue.line === 3)).toBe(true);
    expect(parsed.issues.some((issue) => issue.field === 'title')).toBe(true);
  });

  it('CSV 导入：批内重名当场拦下，不用等服务端 422', () => {
    const sample = TICKET_CATALOG[0];
    const cells = [
      sample.title,
      sample.owner,
      sample.priority,
      sample.status,
      String(sample.hours),
      sample.dueAt,
      sample.customerId,
      sample.ccCustomerIds,
      sample.note,
      sample.attachments,
    ];
    const parsed = parseTicketCsv(toCsv([ticketImportHeaders(), cells, cells]));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.issues.map((issue) => issue.line)).toEqual([3]);
  });

  it('CSV 导入：表头一格都认不出，只在第 1 行说一句要哪些列', () => {
    const parsed = parseTicketCsv('甲,乙\n1,2');
    expect(parsed.rows).toEqual([]);
    expect(parsed.ignored).toEqual([]);
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0].line).toBe(1);
    expect(parsed.issues[0].message).toContain('表头');
  });
});

describe('工单中心领域：级联候选查询', () => {
  it('主客户没选：不限客户等级，固定条件照样带上', () => {
    expect(ccCustomerIdsCascadeQuery(null)).toEqual({
      ...DEFAULT_CUSTOMER_FILTER,
      status: ['active'],
      page: 1,
      pageSize: 100,
    });
  });

  it('主客户选了：把它的客户等级叠上去', () => {
    expect(ccCustomerIdsCascadeQuery({ level: 'major' })).toMatchObject({
      level: 'major',
      status: ['active'],
      page: 1,
      pageSize: 100,
    });
  });
});
