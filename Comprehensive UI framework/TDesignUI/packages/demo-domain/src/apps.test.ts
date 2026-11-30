import { describe, expect, it } from 'vitest';
import {
  APP_CATALOG,
  APP_CATEGORIES,
  APP_STATUSES,
  DEFAULT_FILTER,
  createAppListStore,
  filterApps,
  formatDate,
  nextAppId,
  paginate,
  statusLabel,
  statusTheme,
  summarizeApps,
  type AppInput,
  type AppItem,
} from './';

const draftInput: AppInput = {
  name: '新营销页',
  owner: '测试',
  category: '营销',
  status: 'building',
};

describe('目录数据', () => {
  it('共 10 个应用', () => {
    expect(APP_CATALOG).toHaveLength(10);
  });

  it('分类与状态取值来自同一份常量', () => {
    expect(APP_CATEGORIES).toEqual(['电商', '中台', '工具', '营销']);
    expect(APP_STATUSES).toEqual(['online', 'offline', 'building']);
  });

  it('所有应用的分类和状态都合法', () => {
    APP_CATALOG.forEach((item) => {
      expect(APP_CATEGORIES).toContain(item.category);
      expect(APP_STATUSES).toContain(item.status);
    });
  });
});

describe('filterApps', () => {
  it('默认条件下返回全量', () => {
    expect(filterApps(APP_CATALOG, DEFAULT_FILTER)).toHaveLength(10);
  });

  it('关键词命中负责人', () => {
    expect(
      filterApps(APP_CATALOG, { ...DEFAULT_FILTER, keyword: '张立' }).map((i) => i.id),
    ).toEqual(['A-1001']);
  });

  it('关键词命中编号且忽略大小写', () => {
    expect(
      filterApps(APP_CATALOG, { ...DEFAULT_FILTER, keyword: 'a-1005' }).map((i) => i.id),
    ).toEqual(['A-1005']);
  });

  it('关键词命中应用名', () => {
    expect(
      filterApps(APP_CATALOG, { ...DEFAULT_FILTER, keyword: '看板' }).map((i) => i.id),
    ).toEqual(['A-1006']);
  });

  it('按分类筛选', () => {
    expect(filterApps(APP_CATALOG, { ...DEFAULT_FILTER, category: '中台' })).toHaveLength(3);
  });

  it('按状态筛选', () => {
    expect(filterApps(APP_CATALOG, { ...DEFAULT_FILTER, status: 'building' })).toHaveLength(2);
  });

  it('分类与状态是且关系', () => {
    expect(
      filterApps(APP_CATALOG, { ...DEFAULT_FILTER, category: '营销', status: 'online' }),
    ).toHaveLength(1);
  });

  it('关键词前后空格不影响结果', () => {
    expect(filterApps(APP_CATALOG, { ...DEFAULT_FILTER, keyword: '  看板  ' })).toHaveLength(1);
  });
});

describe('paginate', () => {
  it('第 1 页取满 pageSize', () => {
    expect(paginate(APP_CATALOG, 1, 4).rows).toHaveLength(4);
  });

  it('总页数按向上取整', () => {
    expect(paginate(APP_CATALOG, 1, 4).totalPages).toBe(3);
  });

  it('末页只返回剩余条目', () => {
    const last = paginate(APP_CATALOG, 3, 4);
    expect(last.rows).toHaveLength(2);
    expect(last.rows[0].id).toBe('A-1009');
  });

  it('页码超出范围时回夹到末页', () => {
    expect(paginate(APP_CATALOG, 99, 4).page).toBe(3);
  });

  it('页码小于 1 时回夹到首页', () => {
    expect(paginate(APP_CATALOG, 0, 4).page).toBe(1);
  });

  it('空集合也有 1 页', () => {
    const empty = paginate([], 1, 4);
    expect(empty.totalPages).toBe(1);
    expect(empty.rows).toHaveLength(0);
  });
});

describe('状态文案与统计', () => {
  it('状态文案', () => {
    expect(statusLabel('online')).toBe('已上线');
    expect(statusLabel('offline')).toBe('已下线');
    expect(statusLabel('building')).toBe('构建中');
  });

  it('tag 主题映射', () => {
    expect(statusTheme('online')).toBe('success');
    expect(statusTheme('offline')).toBe('default');
    expect(statusTheme('building')).toBe('warning');
  });

  it('统计各状态数量', () => {
    expect(summarizeApps(APP_CATALOG)).toEqual({ online: 5, offline: 3, building: 2 });
  });
});

describe('nextAppId', () => {
  it('在最大编号上加一', () => {
    expect(nextAppId(APP_CATALOG)).toBe('A-1011');
  });

  it('空集合从 A-1001 开始', () => {
    expect(nextAppId([])).toBe('A-1001');
  });

  it('忽略非法编号', () => {
    expect(nextAppId([{ ...APP_CATALOG[0], id: 'X-1' }, APP_CATALOG[0]])).toBe('A-1002');
  });
});

describe('formatDate', () => {
  it('补零到 YYYY-MM-DD', () => {
    expect(formatDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('两位月日不补零', () => {
    expect(formatDate(new Date(2026, 10, 28))).toBe('2026-11-28');
  });
});

describe('createAppListStore', () => {
  it('初始快照反映全量数据', () => {
    const store = createAppListStore();
    expect(store.get().totalItems).toBe(10);
    expect(store.get().result.total).toBe(10);
    expect(store.get().page).toBe(1);
    expect(store.get().result.rows).toHaveLength(4);
  });

  it('改分类会重置页码并更新统计', () => {
    const store = createAppListStore();
    store.setPage(3);
    store.setCategory('电商');
    expect(store.get().page).toBe(1);
    expect(store.get().result.total).toBe(2);
    expect(store.get().summary).toEqual({ online: 1, offline: 1, building: 0 });
  });

  it('条件叠加生效', () => {
    const store = createAppListStore();
    store.setCategory('营销');
    store.setKeyword('订单');
    expect(store.get().result.total).toBe(0);
  });

  it('单页时翻页被回夹', () => {
    const store = createAppListStore();
    store.setKeyword('看板');
    store.setPage(2);
    expect(store.get().page).toBe(1);
  });

  it('reset 恢复默认条件与全量', () => {
    const store = createAppListStore();
    store.setCategory('工具');
    store.setStatus('offline');
    store.reset();
    expect(store.get().filter).toEqual(DEFAULT_FILTER);
    expect(store.get().result.total).toBe(10);
  });

  it('每次条件变更通知一次订阅者', () => {
    const store = createAppListStore();
    const seen: number[] = [];
    const stop = store.subscribe((snap) => seen.push(snap.result.total));
    store.setCategory('电商');
    store.setKeyword('订单');
    store.setPage(2);
    store.reset();
    expect(seen).toEqual([2, 1, 1, 10]);
    stop();
    store.setCategory('工具');
    expect(seen).toHaveLength(4);
  });

  it('names 返回当前全部应用名', () => {
    const store = createAppListStore();
    expect(store.names()).toHaveLength(10);
    expect(store.names()).toContain('交易中台');
  });

  it('addApp 写入后总条数 +1、新条目置顶、编号连续', () => {
    const store = createAppListStore();
    const created = store.addApp(draftInput, new Date(2026, 11, 1));
    const snap = store.get();
    expect(created.id).toBe('A-1011');
    expect(created.updatedAt).toBe('2026-12-01');
    expect(snap.totalItems).toBe(11);
    expect(snap.result.total).toBe(11);
    expect(snap.result.rows[0].name).toBe('新营销页');
    expect(snap.result.rows[0].owner).toBe('测试');
  });

  it('addApp 时首尾空格被清掉', () => {
    const store = createAppListStore();
    const created = store.addApp({ ...draftInput, name: '  空格应用  ', owner: ' 张三 ' });
    expect(created.name).toBe('空格应用');
    expect(created.owner).toBe('张三');
  });

  it('addApp 会通知订阅者', () => {
    const store = createAppListStore();
    let latest = 0;
    store.subscribe((snap) => {
      latest = snap.totalItems;
    });
    store.addApp(draftInput);
    expect(latest).toBe(11);
  });

  it('addApp 后筛选条件保持不变', () => {
    const store = createAppListStore();
    store.setCategory('工具');
    store.addApp(draftInput);
    expect(store.get().filter.category).toBe('工具');
    expect(store.get().result.total).toBe(2);
  });
});

describe('removeApp', () => {
  it('删除存在的应用：总条数 -1，名称消失，统计同步', () => {
    const store = createAppListStore();
    expect(store.removeApp('A-1004')).toBe(true);
    const snap = store.get();
    expect(snap.totalItems).toBe(9);
    expect(snap.result.total).toBe(9);
    expect(store.names()).not.toContain('订单履约台');
    expect(snap.summary).toEqual({ online: 5, offline: 2, building: 2 });
  });

  it('删除不存在的编号返回 false，且不通知订阅者', () => {
    const store = createAppListStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    expect(store.removeApp('A-9999')).toBe(false);
    expect(calls).toBe(0);
    expect(store.get().totalItems).toBe(10);
  });

  it('删除成功只通知一次', () => {
    const store = createAppListStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.removeApp('A-1001');
    expect(calls).toBe(1);
  });

  it('删光当前页后页码自动回夹到新总页数', () => {
    const store = createAppListStore();
    store.setPage(3);
    expect(store.get().result.rows).toHaveLength(2);

    store.removeApp('A-1009');
    expect(store.get().page).toBe(3);
    expect(store.get().result.rows).toHaveLength(1);

    store.removeApp('A-1010');
    const snap = store.get();
    expect(snap.totalItems).toBe(8);
    expect(snap.result.totalPages).toBe(2);
    expect(snap.page).toBe(2);
    expect(snap.result.rows).toHaveLength(4);
  });

  it('删除后筛选条件保持不变，匹配结果同步减少', () => {
    const store = createAppListStore();
    store.setCategory('工具');
    store.removeApp('A-1008');
    expect(store.get().filter.category).toBe('工具');
    expect(store.get().result.total).toBe(1);
  });

  it('连着新增再删除，编号不会回退重复', () => {
    const store = createAppListStore();
    const created = store.addApp(draftInput);
    store.removeApp(created.id);
    const next = store.addApp(draftInput);
    expect(next.id).toBe('A-1012');
    expect(store.names().filter((name) => name === '新营销页')).toHaveLength(1);
  });
});

describe('远端数据源', () => {
  const remote: AppItem[] = [
    {
      id: 'R-1',
      name: '远端一',
      owner: '甲',
      category: '工具',
      status: 'online',
      updatedAt: '2026-11-30',
    },
    {
      id: 'R-2',
      name: '远端二',
      owner: '乙',
      category: '电商',
      status: 'offline',
      updatedAt: '2026-11-29',
    },
  ];

  it('传了 source 就进入 loading，列表为空', () => {
    const store = createAppListStore([], 4, async () => remote);
    const snap = store.get();
    expect(snap.status).toBe('loading');
    expect(snap.totalItems).toBe(0);
    expect(snap.error).toBe('');
  });

  it('refresh 成功后替换数据并置为 ready', async () => {
    const store = createAppListStore([], 4, async () => remote);
    await expect(store.refresh()).resolves.toBe(true);
    expect(store.get().status).toBe('ready');
    expect(store.names()).toEqual(['远端一', '远端二']);
    expect(store.get().summary).toEqual({ online: 1, offline: 1, building: 0 });
  });

  it('refresh 失败置 error，保留上一次的数据', async () => {
    let shouldFail = false;
    const source = async () => {
      if (shouldFail) throw new Error('网关超时');
      return remote;
    };
    const store = createAppListStore([], 4, source);
    await store.refresh();
    shouldFail = true;

    await expect(store.refresh()).resolves.toBe(false);
    expect(store.get().status).toBe('error');
    expect(store.get().error).toBe('网关超时');
    expect(store.get().totalItems).toBe(2);
    expect(store.names()).toEqual(['远端一', '远端二']);
  });

  it('refresh 期间先通知 loading，数据回来后再通知 ready', async () => {
    const statuses: string[] = [];
    const store = createAppListStore([], 4, async () => remote);
    store.subscribe((snap) => statuses.push(snap.status));
    await store.refresh();
    expect(statuses).toEqual(['loading', 'ready']);
  });

  it('并发 refresh 只认最后一次，先到的旧响应被丢弃', async () => {
    let resolveFirst!: (rows: AppItem[]) => void;
    const first = new Promise<AppItem[]>((resolve) => {
      resolveFirst = resolve;
    });
    let calls = 0;
    const source = () => {
      calls += 1;
      return calls === 1 ? first : Promise.resolve(remote);
    };
    const store = createAppListStore([], 4, source);

    const slow = store.refresh();
    const fast = store.refresh();
    await fast;
    resolveFirst([{ ...remote[0], name: '过期数据' }]);

    await expect(slow).resolves.toBe(false);
    expect(store.names()).toEqual(['远端一', '远端二']);
    expect(store.get().status).toBe('ready');
  });

  it('没有 source 时 status 恒为 ready，refresh 直接返回 true', async () => {
    const store = createAppListStore();
    expect(store.get().status).toBe('ready');
    await expect(store.refresh()).resolves.toBe(true);
    expect(store.get().status).toBe('ready');
  });

  it('远端模式下新增与删除仍然生效', async () => {
    const store = createAppListStore([], 4, async () => remote);
    await store.refresh();
    store.addApp(draftInput);
    expect(store.get().totalItems).toBe(3);
    expect(store.removeApp('R-1')).toBe(true);
    expect(store.names()).not.toContain('远端一');
  });

  it('远端模式下也能编辑，编号不变', async () => {
    const store = createAppListStore([], 4, async () => remote);
    await store.refresh();
    const updated = store.updateApp(
      'R-2',
      { ...draftInput, name: '远端三' },
      new Date(2026, 10, 30),
    );
    expect(updated?.id).toBe('R-2');
    expect(store.names()).toEqual(['远端一', '远端三']);
  });
});

describe('updateApp', () => {
  it('只替换四个可改字段，编号与位置不动，日期刷新为今天', () => {
    const store = createAppListStore();
    const before = store.get().result.rows.map((row) => row.id);
    const updated = store.updateApp(
      'A-1002',
      { ...draftInput, name: '商品详情页 2.0' },
      new Date(2026, 10, 30),
    );

    expect(updated).toMatchObject({
      id: 'A-1002',
      name: '商品详情页 2.0',
      owner: '测试',
      category: '营销',
      status: 'building',
      updatedAt: '2026-11-30',
    });
    expect(store.get().result.rows.map((row) => row.id)).toEqual(before);
  });

  it('编号找不到时返回 null，并且不通知订阅者', () => {
    const store = createAppListStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    expect(store.updateApp('A-9999', draftInput)).toBeNull();
    expect(calls).toBe(0);
  });

  it('改成别的分类后，当前筛选结果跟着变', () => {
    const store = createAppListStore();
    store.setCategory('电商');
    const totalBefore = store.get().result.total;

    store.updateApp('A-1002', { ...draftInput, name: '商品详情页' }, new Date(2026, 10, 30));
    expect(store.get().result.total).toBe(totalBefore - 1);
    expect(store.names()).toContain('商品详情页');
  });

  it('每次修改都广播一次，页面能立刻拿到新快照', () => {
    const store = createAppListStore();
    const snapshots: number[] = [];
    store.subscribe((snap) => snapshots.push(snap.result.total));
    store.updateApp('A-1001', draftInput);
    expect(snapshots).toHaveLength(1);
  });

  it('names(excludeId) 排除自己，编辑时不算自己撞名', () => {
    const store = createAppListStore();
    expect(store.names('A-1001')).not.toContain('交易中台');
    expect(store.names('A-1001')).toHaveLength(9);
    expect(store.names()).toHaveLength(10);
  });

  it('编辑后再新建，编号继续往后走，不复活旧编号', () => {
    const store = createAppListStore();
    store.updateApp('A-1010', draftInput, new Date(2026, 10, 30));
    const created = store.addApp(draftInput, new Date(2026, 10, 30));
    expect(created.id).toBe('A-1011');
  });
});
