// 界面语言：纯数据 + 一个共享单例，和 theme.ts 同一个套路。
// 两端不共享框架状态，共享的是「当前语言是哪个」这件事与一份字典。
//
// 字典分两层：壳与登录页的文案内置在 messages.ts（谁都要用），业务文案由生成物
// 注册进来（`registerMessages`）—— 一份 spec 产出的页面标题、空态文案就落在这里。
// 边界（这一版）：字段名、枚举标签、按钮文案仍是生成物里的字面量，见 README。

import type { Unsubscribe } from './subscribe';
import { enUS, zhCN, type Messages } from './messages';

export type LocaleCode = 'zh-CN' | 'en-US';
export const LOCALES: readonly LocaleCode[] = ['zh-CN', 'en-US'];
export const DEFAULT_LOCALE: LocaleCode = 'zh-CN';
export const LOCALE_STORAGE_KEY = 'tds-locale';

/** 整套字典：语言 → 文案表。应用层可以把自己的业务表并进来再传给 translate */
export type Catalog = Readonly<Record<LocaleCode, Messages>>;

/**
 * 内置文案的可扩展副本。引用保持不变、内容可以增 —— 已经拿着 `catalog` 的 translator
 * 不用重新绑定，注册完立刻查得到新键。
 */
const sheet: Record<LocaleCode, Record<string, string>> = {
  'zh-CN': { ...zhCN },
  'en-US': { ...enUS },
};

export const catalog: Catalog = sheet;

/** 一份业务消息包：通常来自生成物；中文必给，英文可以缺（缺键会退回中文） */
export type MessagePack = Partial<Record<LocaleCode, Messages>>;

/**
 * 把业务消息并进字典。同键以后注册的为准 —— 这样应用能覆盖内置措辞，
 * 但正常用法是各业务各占自己的 `<key>.` 前缀，互不干扰。
 * 第二个参数给测试用：传自己的表就不污染全局单例。
 */
export function registerMessages(
  pack: MessagePack,
  target: Record<LocaleCode, Record<string, string>> = sheet,
): void {
  LOCALES.forEach((locale) => {
    const messages = pack[locale];
    if (messages) Object.assign(target[locale], messages);
  });
}

export function isLocaleCode(value: string): value is LocaleCode {
  return (LOCALES as readonly string[]).includes(value);
}

/** 语言选择器上显示的名字：用这门语言自己写，切换前也认得出 */
export function localeLabel(locale: LocaleCode): string {
  return locale === 'en-US' ? 'English' : '中文';
}

/** 只有一个开关：中文 → English → 中文 */
export function nextLocale(locale: LocaleCode): LocaleCode {
  return locale === 'en-US' ? 'zh-CN' : 'en-US';
}

/**
 * 把 {name} 这样的占位换成 params 里的值。
 * 缺这个 key 就原样留着占位 —— 界面上看得见「{count}」比看见 undefined 好排查。
 */
export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}

/**
 * 查一条文案：
 * 1) 当前语言有就用它；
 * 2) 没有就退回中文（宁可中文，也不要空着）；
 * 3) 中文也没有就把 key 原样返回 —— 界面上一串 `shell.xxx` 一眼就知道漏了哪条。
 */
export function translate(
  catalogToUse: Catalog,
  locale: LocaleCode,
  key: string,
  params?: Record<string, string | number>,
): string {
  const text = catalogToUse[locale]?.[key] ?? catalogToUse[DEFAULT_LOCALE]?.[key] ?? key;
  return interpolate(text, params);
}

/**
 * 翻译函数的形状：给键、给参数、出句子。应用层、ui-kit、生成的领域模块都只依赖这个类型 ——
 * 领域层不认识 Vue / React，也不认识 store，只认识「一句话怎么取」。
 */
export type Translate = (key: string, params?: Record<string, string | number>) => string;

/**
 * 绑好字典与「当前语言从哪读」的翻译函数。每次调用都现读 locale，
 * 所以两端只要在语言变化时重渲染，文案就跟着变，不需要重建函数。
 */
export function createTranslator(catalogToUse: Catalog, getLocale: () => LocaleCode): Translate {
  return (key, params) => translate(catalogToUse, getLocale(), key, params);
}

/** 最小存储接口：与 theme 共用同一个结构，测试里传假对象就能验 */
export interface LocaleStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function resolveLocaleStorage(): LocaleStorage | null {
  const storage = (globalThis as { localStorage?: LocaleStorage }).localStorage;
  return storage ?? null;
}

export function readStoredLocale(
  storage: LocaleStorage | null = resolveLocaleStorage(),
): LocaleCode | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(LOCALE_STORAGE_KEY);
    return value !== null && isLocaleCode(value) ? value : null;
  } catch {
    return null;
  }
}

export function persistLocale(
  locale: LocaleCode,
  storage: LocaleStorage | null = resolveLocaleStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // 隐私模式或配额满：不影响本次切换
  }
}

/**
 * 初始语言：存过就用存的；没存过看浏览器偏好（`navigator.language` 以 en 开头就是英文），
 * 再不行落中文。不读 `navigator.languages` 是因为这里只支持两种语言，第一位足够。
 */
export function resolveInitialLocale(
  storage: LocaleStorage | null = resolveLocaleStorage(),
  navigatorLanguage: string | undefined = (globalThis as { navigator?: { language?: string } })
    .navigator?.language,
): LocaleCode {
  const stored = readStoredLocale(storage);
  if (stored) return stored;
  return navigatorLanguage?.toLowerCase().startsWith('en') ? 'en-US' : DEFAULT_LOCALE;
}

export interface LocaleStore {
  get: () => LocaleCode;
  subscribe: (listener: (locale: LocaleCode) => void) => Unsubscribe;
  set: (locale: LocaleCode) => void;
  toggle: () => void;
}

export function createLocaleStore(
  initial: LocaleCode = DEFAULT_LOCALE,
  storage: LocaleStorage | null = resolveLocaleStorage(),
): LocaleStore {
  let current = initial;
  const listeners = new Set<(locale: LocaleCode) => void>();
  const emit = () => listeners.forEach((listener) => listener(current));

  return {
    get: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (locale) => {
      if (!isLocaleCode(locale) || locale === current) return;
      current = locale;
      persistLocale(current, storage);
      emit();
    },
    toggle: () => {
      current = nextLocale(current);
      persistLocale(current, storage);
      emit();
    },
  };
}

/** 应用级共享单例：壳里切一次，所有订阅了语言的界面同步更新；初始值优先读上次的选择 */
export const localeStore = createLocaleStore(resolveInitialLocale());

/** storage 事件里用得上的两个字段：键名，以及新值（`clear()` 时是 null） */
export interface LocaleStorageEvent {
  key: string | null;
  newValue: string | null;
}

/** 能订阅 storage 事件的最小接口：浏览器里传 `window`，测试里传个假对象 */
export interface LocaleBroadcastTarget {
  addEventListener: (type: 'storage', listener: (event: LocaleStorageEvent) => void) => void;
  removeEventListener?: (type: 'storage', listener: (event: LocaleStorageEvent) => void) => void;
}

export function resolveBroadcastTarget(): LocaleBroadcastTarget | null {
  const global = globalThis as { addEventListener?: unknown };
  return typeof global.addEventListener === 'function'
    ? (globalThis as unknown as LocaleBroadcastTarget)
    : null;
}

/**
 * 多标签页同步：另一个标签页切了语言，这个标签页跟着切，不用刷新。
 *
 * `storage` 事件只在「别的」标签页里触发，写的那一页收不到，所以不会自己弹自己。
 * 真要撞上同值也会被 `set` 挡掉（同值直接 return），不会来回写。
 * 别的键、非法值、`localStorage.clear()`（key 为 null）一律忽略 —— 语言保持现状，
 * 免得清个缓存就把界面语言拽回默认。
 */
export function attachLocaleBroadcast(
  store: LocaleStore = localeStore,
  target: LocaleBroadcastTarget | null = resolveBroadcastTarget(),
): Unsubscribe {
  if (!target) return () => {};
  const listener = (event: LocaleStorageEvent) => {
    if (event.key !== LOCALE_STORAGE_KEY) return;
    const next = event.newValue;
    if (next !== null && isLocaleCode(next)) store.set(next);
  };
  target.addEventListener('storage', listener);
  return () => target.removeEventListener?.('storage', listener);
}
