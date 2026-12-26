// ui-kit 的公共契约：只管「展示件长什么样」，不掺业务。
// 两端的实现各自写在 ./vue 与 ./react 里，props 名字与语义必须一致。

import type { AttachmentItem } from '@tdesignui/shared';

export type TagTheme = 'default' | 'primary' | 'success' | 'warning' | 'danger';
export type TagVariant = 'light' | 'outline';

/**
 * 操作列的固定宽度：两个文字按钮（修改 / 删除）实测约 96px，加上单元格左右内边距与按钮间距。
 * 以前写 160，14 列的表在 1440 下正好把这一列推出屏幕 —— 默认视图该是「一眼看全」，
 * 想看更宽的表交给自己拖列宽。
 */
export const OPS_COLUMN_WIDTH = 136;

/** 概览条里的一格：label 是文案，value 是数量（或已拼好的字符串），unit 是跟在数字后面的单位 */
export interface StatItem {
  key: string;
  label: string;
  value: number | string;
  /** 单位（个工单 / tickets）：小一号字跟在数字后面，不再和数字一样大 */
  unit?: string;
  theme?: TagTheme;
  variant?: TagVariant;
  /** 点这一格等于把状态筛选设成这个值（概览条与筛选联动）；「总数」格没有这一项，也就不给点 */
  statusKey?: string;
}

/**
 * 出错兜底页。三处文案都给了默认值，业务侧一般只传 detail 与 actionLabel：
 * - 404 用「页面不存在 + 回首页」
 * - 渲染崩了用默认标题 + 「重试」
 */
export interface ErrorStateProps {
  title?: string;
  description?: string;
  /** 原始错误信息 / 调用栈，等宽小字展示；空串则不显示这一块 */
  detail?: string;
  /** 有值才显示按钮；点了触发 action / onAction */
  actionLabel?: string;
}

/** 错误边界的标题文案，允许业务侧覆盖默认的「这一页没能渲染出来」 */
export interface ErrorBoundaryProps {
  title?: string;
  description?: string;
}

export type ListAlign = 'left' | 'center' | 'right';
export type ListStatus = 'loading' | 'ready' | 'error';
/** 排序方向：点表头循环 无 → 升序 → 降序 → 无，循环规则归调用方 */
export type ListSortOrder = 'asc' | 'desc';

/** 排序的一项：数组顺序就是比较顺序，前一项相同才看下一项 */
export interface ListSort {
  key: string;
  order: ListSortOrder;
}

/**
 * 列表的一列。文案与标签都由纯函数算出来 —— 领域包不用认识 DOM 和框架，
 * 两端实现只负责把结果摆到格子里。
 */
export interface ListColumn<T> {
  key: string;
  label: string;
  /** 列宽，如 '32%' / '180px' */
  width?: string;
  align?: ListAlign;
  /** 单元格文案；不传则取 row[key] */
  text?: (row: T) => string;
  /** 有值就把这一列渲染成 Tag，不再走 text */
  tag?: (row: T) => { text: string; theme?: TagTheme; variant?: TagVariant };
  /** 表头可点：只回传列 key，怎么排序由调用方决定 */
  sortable?: boolean;
  /**
   * 这一格能不能就地改：给了就在悬停时露出铅笔点，点一下换成控件，改完直接回传。
   * 只放「一个值就能说清」的列（枚举、数字）—— 关联、附件、日期得进详情页，
   * 一格塞不下那么多选择。发什么请求、409 怎么办，全由页面接。
   */
  inlineEdit?: ListCellInlineEdit<T>;
  /**
   * 这一列能不能当分组轴：给了就能按它的取值把当前页切成几块。
   * 只放「取值有限、互相独立」的枚举列——日期、金额分出来一堆一块只有一两行，
   * 正好把一屏切成三十块，谁都不想看。
   */
  groupable?: boolean;
}

/** 就地改一格要用的控件信息：候选与当前值都在这儿，组件不认识业务枚举 */
export interface ListCellInlineEdit<T> {
  type: 'select' | 'number';
  /** type === 'select' 的候选（文案已翻译）；value 是要交给服务端的原值 */
  options?: readonly ListCellEditOption[];
  /** type === 'number' 的边界与步长 */
  min?: number;
  max?: number;
  step?: number;
  /** 当前值：给控件做初始值（数字列给未格式化的数，别给千分位） */
  valueOf: (row: T) => string;
}

export interface ListCellEditOption {
  value: string;
  label: string;
}

/** 正在就地改的那一格：由页面托管，组件只按它决定画控件还是画文本 */
export interface ListCellEditing {
  rowKey: string;
  key: string;
}

/** 就地改失败时把话挂回那一格：红边 + 悬停说明，人不用去翻顶上的 toast */
export interface ListCellError extends ListCellEditing {
  message: string;
}

/**
 * 表格底部那一行合计：`label` 写在第一列，其余按列 key 给文案，没给的列留空。
 * 文案由页面算好（金额千分位、平均值一位小数都在展示层），组件只负责摆放
 * —— 与列定义同一个原则：领域包不认识 DOM，两端实现不认识业务数字。
 */
export interface ListSummaryRow {
  /** 行首那格的文字，要短（如「合计」「本页合计」），太长会被第一列挤成两行 */
  label: string;
  /** 悬停说明：分页时这一行算的是全部命中行，还是当前页 */
  hint?: string;
  /** 按列 key 给文案；没给的列留空 */
  cells: Readonly<Record<string, string>>;
}

/** 行操作：when 不满足的行不渲染按钮；confirm 有值就先弹二次确认 */
export interface ListAction<T> {
  key: string;
  label: string;
  theme?: 'primary' | 'default' | 'danger';
  variant?: 'text' | 'outline' | 'base' | 'dashed';
  when?: (row: T) => boolean;
  confirm?: (row: T) => string;
}

/** 查询区字段：输入框、一排可选标签，或一对区间输入（数字 / 日期） */
export interface QueryInputField {
  key: string;
  type: 'input';
  value: string;
  placeholder?: string;
}

export interface QueryTagsField {
  key: string;
  type: 'tags';
  label: string;
  options: readonly string[];
  /** 单选：选中值本身；多选：逗号分隔的若干值（空串等于没选） */
  value: string;
  /** 选项的展示文案；不传就直接显示原值 */
  text?: (option: string) => string;
  /**
   * 多选：点选项是「加上 / 去掉」，一次能看好几个取值。
   * 回传的仍是逗号串（如 `active,paused`），与 URL、后端查询串同一套写法。
   */
  multiple?: boolean;
  /** 多选时代表「全部」的那个值，点它等于清空；不传按 'all' */
  allValue?: string;
}

/**
 * 区间筛选：数字或日期，两头都能空——只填一边就是单边比较，两边都空等于没筛。
 * 值仍是字符串（`from` / `to`），怎么转成数字、日期格式对不对归领域层。
 * 改动照旧走 `onFilterChange(key, value)`，键分别是 `fromKey` / `toKey`。
 */
export interface QueryRangeField {
  /** 前端渲染用的键（唯一），不参与查询串 */
  key: string;
  type: 'range';
  label: string;
  /** 下限 / 上限在筛选状态与查询串里的键名 */
  fromKey: string;
  toKey: string;
  from: string;
  to: string;
  inputType: 'number' | 'date';
  /** 两个输入框的提示词，如「起」「止」；不传就只显示类型提示 */
  placeholder?: { from: string; to: string };
}

export type QueryField = QueryInputField | QueryTagsField | QueryRangeField;

/**
 * 存下来的视图：名字 + 一段查询串（筛选 / 排序 / 列设置全在里面）。
 * 存到哪儿、跟谁走是页面的事，组件只负责「列出、选一个、存一个、置顶、删一个」。
 */
export interface SavedView {
  id: string;
  name: string;
  /** 置顶：排在最前面，跟着账号走；不给按「未置顶」处理 */
  pinned?: boolean;
}

/** 别人共享出来的一条视图：任何人都能套用，但改名 / 置顶 / 挪位 / 删除都轮不到你 */
export interface SharedView {
  id: string;
  name: string;
  /** 共享者的显示名；后端没给就只剩一句「由同事共享」 */
  ownerLabel?: string;
  /** 后端原样带出来的发布者名字：ownerLabel 缺省时用它对上，省得每个页面都手写一次映射 */
  ownerName?: string;
  /** 这条是自己发布出去的：只有这种情况才给「取消共享」 */
  mine?: boolean;
}

export interface SavedViewsProps {
  views: readonly SavedView[];
  /** 这个集合里别人共享出来的视图：只读，能套用 */
  sharedViews?: readonly SharedView[];
  /** 当前查询串正好等于某个视图时，把它标成选中 */
  activeId?: string;
  /** 命中的是共享视图时传它的 id：此时不给改名、置顶、挪位、删除 */
  activeSharedId?: string;
  placeholder?: string;
  /** 点「存为视图」时输入框里预填的名字（页面按当前筛选拼好传进来） */
  defaultName?: string;
  saveLabel?: string;
  renameLabel?: string;
  pinLabel?: string;
  unpinLabel?: string;
  moveUpLabel?: string;
  moveDownLabel?: string;
  deleteLabel?: string;
  /** 把自己这条视图发布给同事；只在自己的视图被选中时出现 */
  shareLabel?: string;
  /** 从共享区撤回自己发布的那条 */
  unshareLabel?: string;
  /** 下拉里共享条的文案前缀，默认「共享 · 」 */
  sharedPrefix?: string;
  /** 选中共享条时替换掉那一排按钮的说明 */
  sharedHint?: string;
  hint?: string;
}

/**
 * 批量操作：只有选中行数不为 0 时才出现。
 * confirm 收全量选中条数（跨页也算），返回一句二次确认文案；没有就不确认。
 */
export interface ListBatchAction {
  key: string;
  label: string;
  theme?: 'primary' | 'default' | 'danger';
  variant?: 'text' | 'outline' | 'base' | 'dashed';
  confirm?: (count: number) => string;
}

/**
 * 错误旁边的去处：错误文案说「还有 3 个工单在用」，链接说「是哪 3 个」。
 * href 是完整路径（含查询串），组件只渲染 <a>，不认路由实现。
 */
export interface ErrorLink {
  label: string;
  href: string;
}

/**
 * 列表页自带的零碎文案：加载中、重试、已选几条、列设置计数、分页脚注这些。
 * 打包成一个对象而不是十几个 prop，是因为它们总是一起换语言；
 * 页面只传要改的那几条，没传的用默认（见 texts.ts，默认中文）。
 * 带 {占位} 的串由组件填值，翻译里多写一个占位不会被吞掉，原样留在页面上。
 */
export interface ListPageTexts {
  /** 首次加载的提示条 */
  loading: string;
  /** 请求失败、页面又没给具体错误时的兜底 */
  loadFailed: string;
  retry: string;
  /** 错误里说「还有几条在用」，这里引出具体编号 */
  usedByPrefix: string;
  /** 批量栏：已选 N 条，占位 n */
  selectedCount: string;
  clearSelection: string;
  /** 列设置摘要：占位 visible / total */
  columnSettings: string;
  moveUp: string;
  moveDown: string;
  columnReset: string;
  /** 列宽手柄的悬停提示 */
  columnResize: string;
  /** 操作列的表头 */
  operations: string;
  /** 分页脚注：占位 page / pages / total */
  pager: string;
  /** 行内保存中 */
  saving: string;
  /** 行内冲突标记与它的悬停说明 */
  conflict: string;
  conflictTitle: string;
  /** 查询区标题右侧的快捷键说明：kbd 里画「/」，后面跟这句 */
  searchShortcut: string;
  /** 「复制链接」按钮本身 */
  share: string;
  /** 复制成功后的短暂回执 */
  shareDone: string;
  /** 复制失败：让人从地址栏手动拿 */
  shareFail: string;
  /** 可改那一格的悬停说明：说清点一下会发生什么 */
  cellEditHint?: string;
  /** 组头：这一块几条，占位 n */
  groupCount: string;
  /** 组头右侧的小字：分页时提醒「只切了本页」 */
  groupPartial: string;
  /** 块是空的（比如这一列没取到值）时的组名 */
  groupEmpty: string;
  /** 折叠 / 展开那一块的按钮说明 */
  groupCollapse: string;
  groupExpand: string;
}

/**
 * 列表页：标题区 + 概览条 + 查询区 + 表格 + 分页 + 空态/错误态 + 底部说明。
 * 页面只声明「有哪些列、哪些操作、哪些筛选」，排列组合归组件。
 */
export interface ListPageProps<T> {
  title: string;
  subtitle?: string;
  statsTitle?: string;
  stats?: readonly StatItem[];
  /** 当前生效的状态筛选值：与某一格的 statusKey 相同就点亮那一格 */
  statActive?: string;
  /** 点了某一格（带 statusKey 的那种）；选哪个状态由调用方决定，组件不碰筛选 */
  onStatSelect?: (statusKey: string) => void;
  queryTitle?: string;
  query?: readonly QueryField[];
  /** 查询区右侧的重置按钮文案；不传则不渲染 */
  filterResetLabel?: string;
  listTitle: string;
  columns: readonly ListColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  actions?: readonly ListAction<T>[];
  page?: number;
  pageSize?: number;
  /** 每页条数的可选档位；不传就用 5 / 10 / 20 / 50。数组本身来自业务包，组件不写死 */
  pageSizeOptions?: readonly number[];
  total?: number;
  status?: ListStatus;
  /** 仅 status === 'error' 时有值 */
  error?: string;
  /** 错误旁边的去处：被谁引用着就列出那几条；空数组（或不传）不渲染 */
  errorLinks?: readonly ErrorLink[];
  emptyText?: string;
  note?: string;
  noteAction?: string;
  /** 整行可点：有详情页时打开，光标与键盘提示都跟着变 */
  rowClickable?: boolean;
  /** 冲突行：这几条刚被服务端判定「别人改过」，行内标出来；空数组就不标 */
  conflictKeys?: readonly string[];
  /** 保存中：这几行正在等后端回包，行内给一句「保存中」；空数组就不标 */
  savingKeys?: readonly string[];
  /** 多选：首列出现勾选框，表头那个是「本页全选」 */
  selectable?: boolean;
  /** 已选主键，受控；组件只负责渲染与回传，记不记得住由调用方决定 */
  selectedKeys?: readonly string[];
  /** 批量操作：有选中行时才在表格上方出现一条操作栏 */
  batchActions?: readonly ListBatchAction[];
  /** 当前排序列表：空数组表示没排序；多项时表头带 1/2 序号，aria-sort 只挂在第一项 */
  sorts?: readonly ListSort[];
  /** 不渲染的列 key；空数组就是全显示。存哪儿、记不记住由页面决定 */
  hiddenColumns?: readonly string[];
  /** 列顺序（列 key）；声明过的排前面，没声明的按 spec 原序跟在后面 */
  columnOrder?: readonly string[];
  /** 拖过之后的列宽（px，按列 key）；没记过的列仍用 column.width，再没有就自适应 */
  columnWidths?: Readonly<Record<string, number>>;
  /** 列设置面板底部的状态说明（「已同步到账号」/「仅保存在本机」）；不传就不显示 */
  columnHint?: string;
  /** 正在就地改的那一格（受控）；不传就是没有 */
  cellEditing?: ListCellEditing | null;
  /** 那一格正在等后端回包：控件禁用，格子里一颗小点在转 */
  cellSaving?: boolean;
  /** 那一格失败了：红边 + 悬停说明 */
  cellError?: ListCellError | null;
  /**
   * 按哪一列分组（列 key）；不给或给空串就是不分组。
   * 只对当前页的行切块——分页在服务端，组件拿不到全量，宁可明说「本页」，
   * 也不假装自己在算全表。
   */
  groupBy?: string | null;
  /** 收起来的那几块（分组键）；受控，组件只按它决定画不画那几行 */
  collapsedGroups?: readonly string[];
  /**
   * 「复制链接」：把眼前这一屏的地址交给剪贴板，返回复制成功与否，
   * 组件拿它显示「链接已复制」/「复制失败」。不传就不渲染那个按钮。
   * 为什么返回布尔而不是让页面自己弹 toast：按钮旁边一句回执更近，
   * 也不用页面在两端各写一份计时器。
   */
  onShare?: () => boolean | Promise<boolean>;
  /**
   * 底部合计行：不传就不渲染。金额、工时这类列底部给一句「合计」，
   * 算的是「跟着筛选走的全部命中行」，不是当前页 —— 文案由页面写清（`hint`）。
   */
  summaryRow?: ListSummaryRow;
  /** 组件自带的零碎文案；不传就是中文默认，页面按当前语言整包覆盖 */
  texts?: Partial<ListPageTexts>;
}

/** 列表页的交互回调；Vue 端对应的 emit 名去掉 on 前缀（filterChange / filterReset / ...） */
export interface ListPageHandlers<T> {
  onFilterChange?: (key: string, value: string) => void;
  onFilterReset?: () => void;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  onRetry?: () => void;
  /** 点了错误旁边的一条去处：href 交给页面用自家路由跳，组件不认路由实现 */
  onErrorLink?: (link: ErrorLink) => void;
  onAction?: (key: string, row: T) => void;
  onNoteAction?: () => void;
  onRowClick?: (row: T) => void;
  /** 勾选变化：给的是全量主键，以及本页里命中的行（调用方不必再按 id 回查） */
  onSelectionChange?: (keys: string[], rows: T[]) => void;
  /** 批量操作：rows 是选中行里本页能找到的那些，keys 是全量选中主键（跨页也在里面） */
  onBatchAction?: (key: string, rows: T[], keys: string[]) => void;
  /** 点了可排序的表头：additive（Shift）为真表示追加一列，怎么变由调用方决定 */
  onSortChange?: (key: string, additive?: boolean) => void;
  /** 列设置里勾/取消一列：组件只回传 key，隐藏列表与落盘由页面管 */
  onColumnToggle?: (key: string) => void;
  /** 列设置里上移/下移一列：offset 是 -1 / 1，只回传意图，顺序由页面改 */
  onColumnMove?: (key: string, offset: -1 | 1) => void;
  /** 拖完列宽：回传列 key 与像素宽度，记不记住由页面决定 */
  onColumnResize?: (key: string, width: number) => void;
  /** 点了「恢复默认」：清显隐、顺序、列宽（本机与远端），组件只回传意图 */
  onColumnReset?: () => void;
  /** 点了可改的那一格：进不进编辑（有没有写权限）由页面判断 */
  onCellEdit?: (row: T, key: string) => void;
  /** 控件里按了 Enter、选了新值、或者离开时值变了：新值已转成字符串 */
  onCellCommit?: (row: T, key: string, value: string) => void;
  /** 按 Esc，或者离开时值没变：退出编辑，不发请求 */
  onCellCancel?: () => void;
  /**
   * 组头被点了：key 是分组键（列原值），collapsed 是「现在应该收起吗」。
   * 折叠状态归页面——同一屏里换一列分组再换回来，人上次收起来的那块还该是收着的。
   */
  onGroupToggle?: (key: string, collapsed: boolean) => void;
}

/** 查询区组件的 props；列表页内部用同一份字段定义 */
export interface QueryBarProps {
  fields: readonly QueryField[];
  resetLabel?: string;
}

export interface QueryBarHandlers {
  onChange: (key: string, value: string) => void;
  onReset?: () => void;
}

/** 表单里的一个字段：受控值 + 错误文案都由调用方算，组件只负责摆放与回传 */
export interface FormInputField {
  key: string;
  type: 'input';
  label: string;
  value: string;
  placeholder?: string;
  /**
   * 输入类型，默认 text：
   * - password 登录页；number 数量/金额（值仍是字符串，由领域层转数字）
   * - date 日期选择器，值形如 2026-12-01
   * - textarea 长文本，多行、带一行说明
   */
  inputType?: 'text' | 'password' | 'number' | 'date' | 'textarea';
  /** 没有错误时显示的灰色说明，如「2-20 个字」 */
  hint?: string;
  /** 有值则标红，并顶替 hint 显示 */
  error?: string;
  /** 字段级只读：当前账号没有这个字段的写权限，控件禁用、值原样带回 */
  readonly?: boolean;
  /**
   * 两列栅格下这个字段占满整行。
   * 长文本（textarea）本来就默认占满，这里给单行字段留一个「我这行想独占」的口子。
   */
  wide?: boolean;
}

export interface FormTagsField {
  key: string;
  type: 'tags';
  label: string;
  options: readonly string[];
  value: string;
  text?: (option: string) => string;
  error?: string;
  /** 字段级只读：标签只展示、点了不改 */
  readonly?: boolean;
  /** 两列栅格下占满整行 */
  wide?: boolean;
}

/** 下拉选择用的一组候选项：值是远端记录的编号，文案是给人看的名称 */
export interface FormSelectOption {
  value: string;
  label: string;
}

/**
 * 远程搜索：输入关键字后去接口找候选，组件只负责防抖与展示。
 * `run` 拿到的已经是 trim 过的关键字，返回的候选项文案由调用方决定。
 */
export interface FormSelectSearch {
  run: (keyword: string) => Promise<readonly FormSelectOption[]>;
  /** 搜索框的提示，如「输入客户名称或编号搜索」 */
  placeholder?: string;
  /** 一条都没搜到时那句话 */
  emptyHint?: string;
}

/**
 * 下拉单选：关联字段（工单→客户）用它，值仍然是一条记录的编号。
 * 候选项由调用方从关联实体的数据源里取，组件不认识业务表。
 */
export interface FormSelectField {
  key: string;
  type: 'select';
  label: string;
  value: string;
  options: readonly FormSelectOption[];
  placeholder?: string;
  hint?: string;
  error?: string;
  /** 字段级只读：下拉禁用，值原样带回 */
  readonly?: boolean;
  /**
   * 有值就是「先搜再选」：空关键字用 options 兜底，敲字走远程；
   * 没值维持原来的静态下拉（一次性拉好候选项）
   */
  search?: FormSelectSearch;
  /**
   * 多选关联：`value` 仍是逗号分隔的编号串（如 `C-1001,C-1003`），
   * 存库与回包都只多一列文本，不用给表加数组类型。
   */
  multiple?: boolean;
  /**
   * 级联：候选项随另一个字段变。组件不认识业务，
   * 真正的重新加载由弹层（持有草稿的那一层）按这个函数去做。
   */
  cascade?: FormSelectCascade;
  /** 两列栅格下占满整行 */
  wide?: boolean;
}

/**
 * 级联候选：另一个字段变了，这个字段的候选项跟着换。
 * 例：主客户选了「战略客户」，抄送候选就只留同等级的客户。
 */
export interface FormSelectCascade {
  /** 依赖的表单字段 key；空值表示「没选」，load 应回全量候选 */
  dependsOn: string;
  /** 按依赖值重算候选；缓存与清掉失效选中项由调用方负责 */
  load: (parentValue: string) => Promise<readonly FormSelectOption[]>;
}

/**
 * 附件字段的零碎文案：选择、上传中、移除、以及三种「没传上去」的原因。
 * 带 {占位} 的串由组件填值（文件名 / 大小的提示由组件拼好再填）。
 */
export interface FormAttachTexts {
  pick: string;
  drop: string;
  uploading: string;
  /** 传失败那一行的按钮：按原文件再传一次 */
  retry: string;
  remove: string;
  /** 悬停提示：在新窗口打开 */
  open: string;
  /** 达到上限后的那行说明：占位 max */
  limit: string;
  empty: string;
  tooLarge: string;
  wrongType: string;
  failed: string;
}

/**
 * 附件字段：值仍是**字符串**（JSON 数组串，见 shared 的 serializeAttachments）。
 *
 * 为什么组件不自己上传：走哪个接口、要不要签名、传完要不要顺手写进草稿，
 * 都是业务的事。组件只回传「这个文件请传一下」——`upload` 由页面注入，
 * 传回来的那一条追加进值里，再走同一个 onChange 回传。
 * `readonly` 时只列出已有附件（点得开、删不掉），用于字段级读权限。
 */
export interface FormAttachField {
  key: string;
  type: 'attachment';
  label: string;
  value: string;
  /** accept 语法：`image/*,.pdf`；只影响选择框与拖入校验，真校验在服务端 */
  accept?: string;
  /** 最多几个；默认 5 */
  maxCount?: number;
  /** 单文件上限（字节）；默认 10MB */
  maxSize?: number;
  /** 上传一个文件，成功回一条附件记录；抛错就把这句话显示在字段下方 */
  upload: (file: File) => Promise<AttachmentItem>;
  hint?: string;
  error?: string;
  readonly?: boolean;
  wide?: boolean;
  texts?: Partial<FormAttachTexts>;
}

export type FormField = FormInputField | FormTagsField | FormSelectField | FormAttachField;

/** 表单区自带的占位文案：字段没声明 placeholder 时用它，不传就是中文默认 */
export interface FormSectionTexts {
  datePlaceholder: string;
  selectPlaceholder: string;
}

/** 表单区：字段列表 + 保存/取消 + 一句说明；弹层与页面共用 */
export interface FormSectionProps {
  fields: readonly FormField[];
  /**
   * 分段：给了就按段渲染（每段一个小组标题），顺序即数组顺序；
   * 标题为空串的那段不加标题，等于原来的平铺。不传 / 传空数组就是平铺。
   */
  sections?: readonly FormSectionGroup[];
  submitLabel?: string;
  cancelLabel?: string;
  hint?: string;
  /** 整段提交失败的提示，渲染在字段上方；空则不占位 */
  error?: string;
  /** 提交中：按钮转圈，用于挡住重复点击 */
  submitting?: boolean;
  /** 备用动作：只在需要时出现（如 409 之后「仍然保存我的」），不传就不渲染 */
  secondary?: FormSecondaryAction;
  /** 字段排几列：1 = 通栏（默认），2 = 两列栅格（弹层里的长表单用） */
  columns?: 1 | 2;
  /** 组件自带的占位文案；不传就是中文默认 */
  texts?: Partial<FormSectionTexts>;
}

/** 表单的一段：标题 + 这一段里的字段（渲染顺序与数组一致） */
export interface FormSectionGroup {
  title: string;
  fields: readonly FormField[];
}

/** 备用动作：按钮文案 + 一句后果说明（比如「会覆盖对方的改动」） */
export interface FormSecondaryAction {
  label: string;
  note?: string;
}

/** Vue 端 emit 名为 change / submit / cancel / secondary */
export interface FormSectionHandlers {
  onChange: (key: string, value: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  onSecondary?: () => void;
}

/** 详情页的交互回调：Vue 端 emit 名为 back / action */
export interface DetailPageHandlers {
  onBack: () => void;
  /** 标题右侧主操作（如「编辑」）；没配 actionLabel 就不渲染按钮 */
  onAction?: () => void;
}

/** 详情里的一行：label + 展示值；tag 有值就渲染成 Tag，wide 占满两列 */
export interface DetailField {
  key: string;
  label: string;
  value: string;
  tag?: { text: string; theme?: TagTheme; variant?: TagVariant };
  wide?: boolean;
  /**
   * 指向另一个业务的站内路径（如 /customers/C-1001）。
   * 组件只负责把它画成链接，真跳转由页面接 follow / onFollow —— 组件不认识路由。
   */
  href?: string;
  /**
   * 附件：给了就把这一格渲染成一串文件行（图标 / 名字 / 大小 / 点开），
   * 不再走 value。空数组渲染成 `attachmentsEmpty`，别让人以为这块没加载出来。
   */
  attachments?: readonly AttachmentItem[];
  attachmentsEmpty?: string;
}

export type DetailStatus = 'loading' | 'ready' | 'error' | 'missing';

/**
 * 相邻的一条记录：详情页里的「上一条 / 下一条」。
 * 顺序由页面按列表当前的排序与筛选算好，组件只负责画成链接 —— 它不认识路由，也查不到数据。
 */
export interface DetailNeighbor {
  /** 目标记录的名字（如「登录页偶发白屏」），箭头旁边那一句 */
  label: string;
  /** 站内路径；点下去走 follow，真跳转交给页面 */
  href: string;
  /** 编号之类的一行小字（如 T-7） */
  hint?: string;
}

/** 上下条导航：两个方向都可以缺（第一条没有上一条），整块不给时间就不渲染 */
export interface DetailNeighbors {
  prev?: DetailNeighbor;
  next?: DetailNeighbor;
  /** 整句位置说明（如「第 3 / 14 条」）：组件不拼文案，数字由页面算 */
  position?: string;
  /**
   * 没有相邻记录时那个方向留什么字（如「上一条」/「下一条」）。
   * 只画一个灰箭头会让人以为是破折号；不传就只留箭头。
   */
  labels?: { prev: string; next: string };
}

/** 反向区里的一行：一句标题、一条去哪儿的路径，可选的半句说明与状态胶囊 */
export interface RelatedRow {
  key: string;
  title: string;
  /** 站内路径（如 /tickets/T-1）；组件不认识路由，点下去交给页面 */
  href: string;
  meta?: string;
  tag?: { text: string; theme?: TagTheme; variant?: TagVariant };
}

/** 详情页下面的「跟这条有关的其它业务」：只读、少量、按条数截断 */
export interface RelatedListProps {
  title: string;
  rows: readonly RelatedRow[];
  /** 那个业务一共多少条：比 rows 多才出「看全部」，否则这条入口是纯噪音 */
  total: number;
  loading?: boolean;
  emptyText: string;
  /** 「看全部 14 条」这类整句，组件不拼文案 */
  moreLabel: string;
  /** 取反向数据失败时的一句话；有它就不显示空态 */
  error?: string;
  onFollow?: (href: string) => void;
  onMore?: () => void;
}

/**
 * 两列网格里，哪些字段该占满一整行。
 *
 * 详情页字段是两列平铺的，一行只落一个字段时右半格会空一块 —— 截图里很扎眼。
 * 整行字段（wide）自己也把上下切成两段，所以按 wide 分段，每一段里的普通字段两个一行；
 * 某段的普通字段数是奇数，就说明该段最后一行只落了一个，把它也提到整行。
 * 返回的数组与 fields 一一对应，调用方只读，不改原数据。
 */
export function resolveDetailWide(fields: readonly DetailField[]): boolean[] {
  const wide = fields.map((field) => Boolean(field.wide));

  // 先按整行字段切段：[start, end) 全是普通字段
  const segments: [number, number][] = [];
  let start = 0;
  for (let i = 0; i < wide.length; i += 1) {
    if (!wide[i]) continue;
    if (i > start) segments.push([start, i]);
    start = i + 1;
  }
  if (start < wide.length) segments.push([start, wide.length]);

  for (const [from, to] of segments) {
    if ((to - from) % 2 === 1) wide[to - 1] = true;
  }
  return wide;
}

/**
 * 详情里的一段：标题 + 这一段的字段。
 * 标题留空就是「不写小标题的那一段」，用于 spec 里没声明 section 的字段。
 */
export interface DetailSectionGroup {
  title: string;
  fields: readonly DetailField[];
}

/**
 * 页头大标题旁的一枚胶囊：详情页用它显示状态（待处理 / 已暂停…）。
 * 不传就不渲染 —— 加载中、找不到这几种状态下不应该先闪一个空胶囊。
 */
export interface HeroBadge {
  label: string;
  theme?: TagTheme;
}

/** 页头标题下的一行元信息（编号 / 更新时间），渲染成「标签 值 · 标签 值」 */
export interface HeroMeta {
  label: string;
  value: string;
}

/**
 * 页头的「关键事实」：工时、截止日期这类决定「要不要现在处理」的数字，
 * 渲染成一排小卡。进了这里就不该再出现在字段网格里 —— 同一句话两遍会被读成两件事。
 */
export interface HeroFact {
  label: string;
  value: string;
}

/**
 * 只读详情页：标题区 + 字段网格 + 返回。
 * 加载、找不到、加载失败三种状态都由 status 表达，页面不写条件渲染。
 */
export interface DetailPageProps {
  title: string;
  subtitle?: string;
  /** 标题右侧的返回按钮文案 */
  backLabel: string;
  /** 标题右侧的主操作文案（如「编辑工单」）；留空只显示返回 */
  actionLabel?: string;
  /** 标题旁边的状态胶囊 */
  badge?: HeroBadge;
  /** 标题下的一排关键事实；空数组不渲染这一排 */
  facts?: readonly HeroFact[];
  /** 标题下方的一行元信息 */
  meta?: readonly HeroMeta[];
  fields: readonly DetailField[];
  /**
   * 分段展示：给了就按段渲染（每段自带小标题），不给就把 fields 铺成一片。
   * 段内顺序就是数组顺序，空段（fields 为空）不渲染。
   */
  sections?: readonly DetailSectionGroup[];
  status: DetailStatus;
  /** 仅 status === 'error' 时有值 */
  error?: string;
  /** status === 'missing' 时的一句话 */
  missingText?: string;
  /**
   * 上一条 / 下一条：详情页最常见的动作是「顺着列表往下看」，
   * 不必回列表再点一次。只传 href 与名字，跳转仍由页面接 follow。
   */
  neighbors?: DetailNeighbors;
}

/**
 * 应用外壳：左侧产品名、右侧主题开关与版本徽标、可选页脚，内容区自带错误边界。
 * 导航链接与页面内容走插槽（Vue 的 #nav + 默认插槽，React 的 nav + children），
 * 这样 ui-kit 不用知道路由库是谁。
 */
export interface AppShellProps {
  /** 左上角的产品 / 应用名 */
  product: string;
  /** 右侧小徽标，如「Vue 版」「React 版」；留空则不显示 */
  stackLabel?: string;
  /** 页脚补充文案，如「骨架由 gen:app 生成」；留空则不显示页脚 */
  hint?: string;
  /** 当前登录用户名；不传则不显示用户区（演示模式下就不传） */
  user?: string;
  /** 退出按钮文案，默认「退出登录」 */
  logoutLabel?: string;
  /** 刷新会话（权限 / 角色可能在后台被改过）按钮文案，默认「刷新权限」 */
  refreshLabel?: string;
  /** 刷新进行中：按钮置灰并显示「刷新中…」，防连点 */
  refreshing?: boolean;
  /** 刷新进行中的按钮文案；不传就用默认中文 */
  refreshingLabel?: string;
  /** 刷新结果的一行小字（成功或失败都写这儿）；留空则不显示 */
  refreshNote?: string;
  /**
   * 语言按钮上写的名字（用那门语言自己写，如「中文」/「English」）。
   * 传了才有这个按钮；点了只回传意图，切到哪种语言由调用方决定。
   */
  localeLabel?: string;
  /** 当前主题名（「浅色」/「深色」）；不传就用默认中文，接了 i18n 的应用传自己那份 */
  themeLabel?: string;
  /** 页脚那句主题说明的整句（如「当前主题：深色」）；不传就内部拼默认中文 */
  footerTheme?: string;
}

/** 壳的交互回调：Vue 端 emit 名为 logout / refresh / toggle-locale */
export interface AppShellHandlers {
  onLogout?: () => void;
  onRefresh?: () => void;
  /** 点了语言按钮：只表示「要换一种语言」，换成哪种由调用方按自己的顺序决定 */
  onToggleLocale?: () => void;
}

/**
 * 一张批量操作单（列表抽屉里的一行）。
 * 服务端记的是「谁、什么时候、改了哪几条、把哪几列改成了什么」；
 * 这里的 label / value 已经翻成人话 —— 组件不认识字典，只负责画。
 */
export interface BatchHistoryEntry {
  id: string;
  /** 服务端记下的时间，形如 2026-12-22 15:04:33 */
  createdAt: string;
  /** 这一批改了几条 */
  count: number;
  /** 改了哪几列、改成了什么（已翻译） */
  changes: { label: string; value: string }[];
  /** 涉及哪几条记录：给「要退的就是这些」一个凭据 */
  rowIds: string[];
  /** 已经撤回 */
  reverted: boolean;
  /** 过了可撤窗口（默认 24 小时）：撤不了，但还看得见改过什么 */
  expired: boolean;
}

/** 操作单历史的文案：都从页面字典来，组件里不写死中文 */
export interface BatchHistoryTexts {
  title: string;
  hint: string;
  empty: string;
  close: string;
  undo: string;
  undoing: string;
  reverted: string;
  expired: string;
  /** 条数模板，含 {count} 占位，如「{count} 条」 */
  count: string;
}

/** 操作单历史抽屉：右侧滑出一列「我刚改过什么」 */
export interface BatchHistoryProps {
  open: boolean;
  rows: readonly BatchHistoryEntry[];
  loading?: boolean;
  /** 正在撤回的那张单子（按钮上显示「撤回中」） */
  undoingId?: string;
  texts: BatchHistoryTexts;
  onClose?: () => void;
  /** 点「撤回这批」：只回传单号，怎么退由页面决定 */
  onUndo?: (id: string) => void;
}

/**
 * 共享视图撞车时的提示条。
 * 为什么值得一个组件：这不是「出错了」的 toast，而是一个要人做选择的分叉——
 * 用我这版覆盖，还是看一眼他改成了什么。一闪而过的提示条扛不住这个决定。
 */
export interface ConflictNoticeProps {
  /** null 就整条不占位：平时它都在屏幕外 */
  conflict: ConflictNoticeItem | null;
  texts: ConflictNoticeTexts;
  /** 正在用我这版重发：两个按钮都先禁掉，主按钮说「正在覆盖…」 */
  busy?: boolean;
  onKeepMine?: () => void;
  onDiscard?: () => void;
}

export interface ConflictNoticeItem {
  /** 哪一条视图（可能为空串：页面自己回落成「这条视图」） */
  label: string;
  /** 谁、什么时候：「林一 · 2026-12-26 14:02:09」；服务端什么都没给就是空串 */
  meta: string;
}

export interface ConflictNoticeTexts {
  /** 一句话说清发生了什么 */
  title: string;
  /** 下一步该干什么 */
  hint: string;
  keepMine: string;
  keeping: string;
  discard: string;
}
