import { useCallback, useSyncExternalStore } from 'react';
import {
  catalog,
  localeLabel,
  localeStore,
  registerMessages,
  translate,
  type LocaleCode,
} from '@tdesignui/shared';
import { customersMessages, ticketsMessages } from '@tdesignui/demo-domain';

// 业务文案表由 gen:feature 从 spec 生成：这里各登记一次，页面里的 t('<key>.title') 才查得到。
// 新增业务要补一行 —— gen:feature 跑完会把这句提示打出来。
registerMessages(ticketsMessages);
registerMessages(customersMessages);

/**
 * 语言状态住在 shared 的单例里（和主题同一个套路）。
 * 这里用 useSyncExternalStore 订阅它：切语言时用到 useI18n 的组件一起重渲染。
 *
 * `t` 绑在当前 locale 上（useCallback 依赖 locale），所以不会拿到上一个语言的字。
 */
export interface I18n {
  locale: LocaleCode;
  /** 语言按钮上写的名字，用那门语言自己写：中文 / English */
  localeName: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  setLocale: (locale: LocaleCode) => void;
  toggleLocale: () => void;
}

export function useI18n(): I18n {
  const locale = useSyncExternalStore(localeStore.subscribe, localeStore.get, localeStore.get);
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      translate(catalog, locale, key, params),
    [locale],
  );

  return {
    locale,
    localeName: localeLabel(locale),
    t,
    setLocale: localeStore.set,
    toggleLocale: localeStore.toggle,
  };
}
