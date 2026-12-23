import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  LOCALES,
  attachLocaleBroadcast,
  catalog,
  createLocaleStore,
  createTranslator,
  interpolate,
  isLocaleCode,
  localeLabel,
  nextLocale,
  persistLocale,
  readStoredLocale,
  registerMessages,
  resolveInitialLocale,
  translate,
} from './';
import { enUS, zhCN } from './messages';

describe('语言常量', () => {
  it('支持中文与英文两种', () => {
    expect(LOCALES).toEqual(['zh-CN', 'en-US']);
    expect(DEFAULT_LOCALE).toBe('zh-CN');
  });

  it('isLocaleCode 只认合法值', () => {
    expect(isLocaleCode('zh-CN')).toBe(true);
    expect(isLocaleCode('en-US')).toBe(true);
    expect(isLocaleCode('en')).toBe(false);
    expect(isLocaleCode('')).toBe(false);
  });

  it('语言名用这门语言自己写', () => {
    expect(localeLabel('zh-CN')).toBe('中文');
    expect(localeLabel('en-US')).toBe('English');
  });

  it('开关在两个语言之间来回', () => {
    expect(nextLocale('zh-CN')).toBe('en-US');
    expect(nextLocale('en-US')).toBe('zh-CN');
  });
});

describe('字典完整性', () => {
  // 这条是这套字典唯一的硬约束：漏翻一条，界面切到英文就会冒出中文
  it('中英文的键完全一致', () => {
    expect(Object.keys(enUS).sort()).toEqual(Object.keys(zhCN).sort());
  });

  it('没有空文案', () => {
    for (const [key, value] of Object.entries(zhCN)) {
      expect(value.trim(), `zh-CN ${key}`).not.toBe('');
    }
    for (const [key, value] of Object.entries(enUS)) {
      expect(value.trim(), `en-US ${key}`).not.toBe('');
    }
  });

  it('同一套占位符：中文里有 {x}，英文里也得有', () => {
    const holes = (text: string) => (text.match(/\{(\w+)\}/g) ?? []).sort();
    for (const key of Object.keys(zhCN)) {
      expect(holes(enUS[key]), `en-US ${key}`).toEqual(holes(zhCN[key]));
    }
  });
});

describe('interpolate', () => {
  it('按名字替换', () => {
    expect(interpolate('当前主题：{theme}', { theme: '深色' })).toBe('当前主题：深色');
  });

  it('同一个占位出现两次都换', () => {
    expect(interpolate('{n} / {n}', { n: 3 })).toBe('3 / 3');
  });

  it('落下的占位原样留着，不变成 undefined', () => {
    expect(interpolate('共 {count} 条', {})).toBe('共 {count} 条');
  });

  it('没传参数就原样返回', () => {
    expect(interpolate('共 {count} 条')).toBe('共 {count} 条');
  });

  it('数字也会被转成字符串', () => {
    expect(interpolate('{count} 项', { count: 0 })).toBe('0 项');
  });
});

describe('translate', () => {
  it('按当前语言取', () => {
    expect(translate(catalog, 'zh-CN', 'login.title')).toBe('登录');
    expect(translate(catalog, 'en-US', 'login.title')).toBe('Sign in');
  });

  it('当前语言缺这条就退回中文', () => {
    const partial = { 'zh-CN': { 'only.zh': '只有中文' }, 'en-US': {} };
    expect(translate(partial, 'en-US', 'only.zh')).toBe('只有中文');
  });

  it('哪都没有就把 key 原样返回，界面上看得见漏了哪条', () => {
    expect(translate(catalog, 'en-US', 'nope.missing')).toBe('nope.missing');
  });

  it('带参数', () => {
    expect(translate(catalog, 'zh-CN', 'shell.footerTheme', { theme: '浅色' })).toBe(
      '当前主题：浅色',
    );
    expect(translate(catalog, 'en-US', 'shell.footerTheme', { theme: 'Light' })).toBe(
      'Theme: Light',
    );
  });
});

describe('createTranslator', () => {
  it('每次调用现读语言，切过去立刻换', () => {
    let current: 'zh-CN' | 'en-US' = 'zh-CN';
    const t = createTranslator(catalog, () => current);
    expect(t('login.submit')).toBe('登录');
    current = 'en-US';
    expect(t('login.submit')).toBe('Sign in');
  });
});

describe('语言落盘', () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const data = { ...initial };
    return {
      data,
      getItem: (key: string) => (key in data ? data[key] : null),
      setItem: (key: string, value: string) => {
        data[key] = value;
      },
    };
  }

  it('存过就读回来', () => {
    const storage = fakeStorage({ [LOCALE_STORAGE_KEY]: 'en-US' });
    expect(readStoredLocale(storage)).toBe('en-US');
  });

  it('存了个不认识的就不认，当作没存过', () => {
    expect(readStoredLocale(fakeStorage({ [LOCALE_STORAGE_KEY]: 'fr-FR' }))).toBeNull();
  });

  it('没存储可用也不炸', () => {
    expect(readStoredLocale(null)).toBeNull();
    expect(() => persistLocale('en-US', null)).not.toThrow();
  });

  it('写进去的是语言码', () => {
    const storage = fakeStorage();
    persistLocale('en-US', storage);
    expect(storage.data[LOCALE_STORAGE_KEY]).toBe('en-US');
  });

  it('初始值：存过的优先于浏览器偏好', () => {
    const storage = fakeStorage({ [LOCALE_STORAGE_KEY]: 'zh-CN' });
    expect(resolveInitialLocale(storage, 'en-US')).toBe('zh-CN');
  });

  it('初始值：没存过就看浏览器，en 开头算英文', () => {
    expect(resolveInitialLocale(fakeStorage(), 'en-GB')).toBe('en-US');
    expect(resolveInitialLocale(fakeStorage(), 'zh-TW')).toBe('zh-CN');
    // 浏览器没给语言（空串）也要落中文。这里不能传 undefined：那会去读真实的
    // navigator.language，本机 Windows 是 zh-CN 所以过，CI 的 Linux 是 en-US 就红。
    // 断言不该依赖跑测试的机器的语言。
    expect(resolveInitialLocale(fakeStorage(), '')).toBe('zh-CN');
  });
});

describe('createLocaleStore', () => {
  function fakeStorage() {
    const data: Record<string, string> = {};
    return {
      data,
      getItem: (key: string) => (key in data ? data[key] : null),
      setItem: (key: string, value: string) => {
        data[key] = value;
      },
    };
  }

  it('默认中文', () => {
    expect(createLocaleStore().get()).toBe('zh-CN');
  });

  it('toggle 来回切，并落盘', () => {
    const storage = fakeStorage();
    const store = createLocaleStore('zh-CN', storage);
    store.toggle();
    expect(store.get()).toBe('en-US');
    expect(storage.data[LOCALE_STORAGE_KEY]).toBe('en-US');
    store.toggle();
    expect(store.get()).toBe('zh-CN');
    expect(storage.data[LOCALE_STORAGE_KEY]).toBe('zh-CN');
  });

  it('set 同一个值不通知', () => {
    const store = createLocaleStore('zh-CN', fakeStorage());
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.set('zh-CN');
    expect(calls).toBe(0);
    store.set('en-US');
    expect(calls).toBe(1);
  });

  it('取消订阅之后不再收到通知', () => {
    const store = createLocaleStore('zh-CN', fakeStorage());
    let calls = 0;
    const stop = store.subscribe(() => {
      calls += 1;
    });
    stop();
    store.toggle();
    expect(calls).toBe(0);
  });
});

describe('业务消息注册', () => {
  // 每个用例自己一份表：注册是写操作，共用会把用例之间串起来
  const makeSheet = () => ({ 'zh-CN': { ...zhCN }, 'en-US': { ...enUS } });

  it('注册之后中英都能查到', () => {
    const sheet = makeSheet();
    registerMessages(
      { 'zh-CN': { 'tickets.title': '工单中心' }, 'en-US': { 'tickets.title': 'Ticket center' } },
      sheet,
    );
    expect(translate(sheet, 'zh-CN', 'tickets.title')).toBe('工单中心');
    expect(translate(sheet, 'en-US', 'tickets.title')).toBe('Ticket center');
  });

  it('英文缺这一条就退回中文，不会露出键名', () => {
    const sheet = makeSheet();
    registerMessages({ 'zh-CN': { 'tickets.empty': '没有匹配的工单' } }, sheet);
    expect(translate(sheet, 'en-US', 'tickets.empty')).toBe('没有匹配的工单');
  });

  it('同键以后注册的为准', () => {
    const sheet = makeSheet();
    registerMessages({ 'zh-CN': { 'tickets.title': '第一版' } }, sheet);
    registerMessages({ 'zh-CN': { 'tickets.title': '第二版' } }, sheet);
    expect(translate(sheet, 'zh-CN', 'tickets.title')).toBe('第二版');
  });

  it('不传表就并进全局字典，且不碰原有键', () => {
    registerMessages({ 'zh-CN': { 'probe.only': '探针' } });
    expect(translate(catalog, 'zh-CN', 'probe.only')).toBe('探针');
    expect(translate(catalog, 'zh-CN', 'shell.logout')).toBe(zhCN['shell.logout']);
  });

  it('占位符在业务消息里一样能填', () => {
    const sheet = makeSheet();
    registerMessages({ 'zh-CN': { 'tickets.total': '共 {count} 个工单' } }, sheet);
    expect(translate(sheet, 'zh-CN', 'tickets.total', { count: 14 })).toBe('共 14 个工单');
  });
});

describe('多标签页同步', () => {
  type StorageListener = (event: { key: string | null; newValue: string | null }) => void;

  // 只实现 storage 事件的订阅，够验逻辑；真浏览器里 `window` 一样是这个形状
  function fakeWindow() {
    const listeners = new Set<StorageListener>();
    return {
      listeners,
      addEventListener: (type: 'storage', listener: StorageListener) => {
        if (type === 'storage') listeners.add(listener);
      },
      removeEventListener: (type: 'storage', listener: StorageListener) => {
        if (type === 'storage') listeners.delete(listener);
      },
      fire: (event: { key: string | null; newValue: string | null }) =>
        listeners.forEach((listener) => listener(event)),
    };
  }

  it('另一个标签页切了语言，这一页跟着切', () => {
    const store = createLocaleStore('zh-CN', null);
    const win = fakeWindow();
    attachLocaleBroadcast(store, win);
    win.fire({ key: LOCALE_STORAGE_KEY, newValue: 'en-US' });
    expect(store.get()).toBe('en-US');
  });

  it('订阅了语言的界面也会收到通知，不只是改值', () => {
    const store = createLocaleStore('zh-CN', null);
    const win = fakeWindow();
    attachLocaleBroadcast(store, win);
    const seen: string[] = [];
    store.subscribe((next) => seen.push(next));
    win.fire({ key: LOCALE_STORAGE_KEY, newValue: 'en-US' });
    expect(seen).toEqual(['en-US']);
  });

  it('别的键、非法值、清空存储都不动语言', () => {
    const store = createLocaleStore('zh-CN', null);
    const win = fakeWindow();
    attachLocaleBroadcast(store, win);
    win.fire({ key: 'tds-theme', newValue: 'en-US' });
    win.fire({ key: LOCALE_STORAGE_KEY, newValue: 'fr-FR' });
    win.fire({ key: LOCALE_STORAGE_KEY, newValue: null });
    win.fire({ key: null, newValue: null });
    expect(store.get()).toBe('zh-CN');
  });

  it('两个标签页互相监听，也只弹一轮就停', () => {
    const data: Record<string, string> = {};
    const storage = {
      getItem: (key: string) => (key in data ? data[key] : null),
      setItem: (key: string, value: string) => {
        data[key] = value;
      },
    };
    const a = createLocaleStore('zh-CN', storage);
    const b = createLocaleStore('zh-CN', storage);
    const wa = fakeWindow();
    const wb = fakeWindow();
    attachLocaleBroadcast(a, wb); // b 页收到事件 → 改 a
    attachLocaleBroadcast(b, wa); // a 页收到事件 → 改 b

    // 浏览器语义：自己写存储不通知自己，只通知别的页。这里用 subscribe 手动桥接一次：
    // a 变了就把事件投到 a 的窗口上（b 监听的是它），反之亦然。
    let hops = 0;
    a.subscribe((next) => {
      hops += 1;
      wa.fire({ key: LOCALE_STORAGE_KEY, newValue: next });
    });
    b.subscribe((next) => {
      hops += 1;
      wb.fire({ key: LOCALE_STORAGE_KEY, newValue: next });
    });

    a.toggle();
    expect(a.get()).toBe('en-US');
    expect(b.get()).toBe('en-US');
    // a 切 → b 跟着切 → b 再通知 a，a 一看同值就停。两跳，不是无限跳。
    expect(hops).toBe(2);
  });

  it('退订之后就不再理会别处的切换', () => {
    const store = createLocaleStore('zh-CN', null);
    const win = fakeWindow();
    const stop = attachLocaleBroadcast(store, win);
    expect(win.listeners.size).toBe(1);
    stop();
    expect(win.listeners.size).toBe(0);
    win.fire({ key: LOCALE_STORAGE_KEY, newValue: 'en-US' });
    expect(store.get()).toBe('zh-CN');
  });

  it('没有 window（服务端渲染、测试环境）就给个空函数，调用不炸', () => {
    const stop = attachLocaleBroadcast(createLocaleStore('zh-CN', null), null);
    expect(() => stop()).not.toThrow();
  });
});
