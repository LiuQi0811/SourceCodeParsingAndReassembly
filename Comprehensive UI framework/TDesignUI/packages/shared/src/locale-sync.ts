// 语言跟账号走：换台设备、换个浏览器，登录之后还是我上次选的语言。
//
// 分两半，都对失败保持沉默：
// - 读：登录后读一次 `/me/preferences/tds-locale`，跟本机不一样就切过去（不回写，免得来回打架）
// - 写：之后每次切换都写回；没后端 / 写失败就算了，本机 localStorage 已经写过了
//
// 登录是在页面上发生的，所以不能只在启动时读一次 —— 启动时通常还没 token。
// 这里订阅传进来的 auth store：一旦出现新的 token（首登、续期、另一个标签页登录），再读一次。
// 登录态的单例在各应用自己的 api.ts 里，shared 不猜它从哪来，由调用方注入。
import {
  LOCALE_STORAGE_KEY,
  isLocaleCode,
  localeStore,
  type LocaleCode,
  type LocaleStore,
} from './i18n';
import { readRemotePreference, writeRemotePreference } from './preferences';

/** 账号里那份语言偏好的结构版本：改结构就加一，旧值自动作废 */
export const LOCALE_REMOTE_VERSION = 1;

/** 只要这两件事：现在有没有 token、token 什么时候变 —— AuthStore 天然满足 */
export interface LocaleAccountAuth {
  get: () => { token: string };
  subscribe: (listener: (snapshot: { token: string }) => void) => () => void;
}

export interface LocaleAccountOptions {
  store?: LocaleStore;
  version?: number;
}

/**
 * 把语言单例接到账号偏好上，返回取消订阅的函数。
 * 应用根组件挂载时调一次即可（两端各一次，别在页面里调）。
 */
export function attachLocaleAccount(
  auth: LocaleAccountAuth,
  options: LocaleAccountOptions = {},
): () => void {
  const store = options.store ?? localeStore;
  const version = options.version ?? LOCALE_REMOTE_VERSION;
  // 记住「本机当前已经是这个值」：远端读回来的那次 set 不该再写回远端
  let lastSynced: LocaleCode = store.get();

  const pull = async () => {
    const raw = await readRemotePreference(LOCALE_STORAGE_KEY, version);
    if (typeof raw !== 'string' || !isLocaleCode(raw)) return;
    if (raw === store.get()) return;
    lastSynced = raw;
    store.set(raw);
  };

  const stopLocale = store.subscribe((next) => {
    if (next === lastSynced) return;
    lastSynced = next;
    // 写失败只影响「换设备还是不是这个语言」，界面已经是新的了
    void writeRemotePreference(LOCALE_STORAGE_KEY, version, next);
  });

  // 启动时先读一次（已经在登录态、本页刷新时走得通；匿名时接口 401，读不到就算了）
  void pull();

  let lastToken = auth.get().token;
  const stopAuth = auth.subscribe((snapshot) => {
    if (snapshot.token === '' || snapshot.token === lastToken) return;
    lastToken = snapshot.token;
    void pull();
  });

  return () => {
    stopLocale();
    stopAuth();
  };
}
