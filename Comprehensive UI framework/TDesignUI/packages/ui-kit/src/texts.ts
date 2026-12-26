import type { FormSectionTexts, ListPageTexts } from './contract';

/*
 * 组件自带的文案：默认中文，调用方按当前语言整包覆盖。
 *
 * 为什么不放进语言字典：ui-kit 是展示件，不知道「业务是工单还是客户」，
 * 字典由业务包按 spec 生成，页面把翻译好的串传进来，组件只管填占位。
 * 默认值保留中文，是为了让不接 i18n 的页面（以及所有既有单测）行为不变。
 */

export const DEFAULT_LIST_PAGE_TEXTS: ListPageTexts = {
  loading: '正在加载数据…',
  loadFailed: '数据加载失败',
  retry: '重试',
  usedByPrefix: '在用这几条：',
  selectedCount: '已选 {n} 条',
  clearSelection: '清空选择',
  columnSettings: '列设置 · {visible}/{total}',
  moveUp: '上移',
  moveDown: '下移',
  columnReset: '恢复默认',
  columnResize: '拖动调整列宽',
  operations: '操作',
  pager: '第 {page} / {pages} 页，共 {total} 条',
  saving: '保存中…',
  conflict: '已被别人改过',
  conflictTitle: '服务端说这条已被别人改过，列表已刷新成最新',
  searchShortcut: '按一下聚焦搜索',
  share: '复制链接',
  shareDone: '链接已复制',
  shareFail: '复制失败',
  cellEditHint: '点一下就地改这一格',
  groupCount: '{n} 条',
  groupPartial: '本页',
  groupEmpty: '（空）',
  groupCollapse: '收起这一块',
  groupExpand: '展开这一块',
};

export const DEFAULT_FORM_SECTION_TEXTS: FormSectionTexts = {
  datePlaceholder: '请选择日期',
  selectPlaceholder: '请选择',
};

/** 页面只给要改的那几条，其余沿用中文默认；没传就直接给默认对象，不白拷一份 */
export function mergeListPageTexts(patch?: Partial<ListPageTexts>): ListPageTexts {
  return patch ? { ...DEFAULT_LIST_PAGE_TEXTS, ...patch } : DEFAULT_LIST_PAGE_TEXTS;
}

export function mergeFormSectionTexts(patch?: Partial<FormSectionTexts>): FormSectionTexts {
  return patch ? { ...DEFAULT_FORM_SECTION_TEXTS, ...patch } : DEFAULT_FORM_SECTION_TEXTS;
}
