import { computed, onScopeDispose, readonly, ref, type ComputedRef, type Ref } from 'vue';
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
 * 语言状态住在 shared 的单例里（和主题同一个套路），这个 hook 只做两件事：
 * 把单例转成 Vue 的响应式，并把当前字典绑到 t 上。
 *
 * `t` 每次调用现读 `locale.value`，所以在模板 / computed 里用它就等于订阅了语言：
 * 切一次语言，用到 t 的地方全部重算，不需要额外写 watch。
 */
export interface I18n {
  locale: Readonly<Ref<LocaleCode>>;
  /** 语言按钮上写的名字，用那门语言自己写：中文 / English */
  localeName: ComputedRef<string>;
  t: (key: string, params?: Record<string, string | number>) => string;
  setLocale: (locale: LocaleCode) => void;
  toggleLocale: () => void;
}

export function useI18n(): I18n {
  const locale = ref(localeStore.get());
  const stop = localeStore.subscribe((next) => {
    locale.value = next;
  });
  // setup 作用域结束（页面卸载）就退订，切页面不会留下监听
  onScopeDispose(stop);

  const t = (key: string, params?: Record<string, string | number>) =>
    translate(catalog, locale.value, key, params);

  return {
    locale: readonly(locale),
    localeName: computed(() => localeLabel(locale.value)),
    t,
    setLocale: localeStore.set,
    toggleLocale: localeStore.toggle,
  };
}
