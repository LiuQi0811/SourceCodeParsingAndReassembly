# TDesign UI（Vue / React 双端 monorepo）

同一套 TDesign 设计，Vue 3 与 React 19 两个独立应用，共用一份与框架无关的领域逻辑。

## 结构

```
TDesignUI/
├── package.json            npm workspaces 根（不放任何框架依赖）
├── tsconfig.base.json      两端共享的编译配置
├── vitest.config.ts        三个 project：domain（node）/ ui-vue / ui-react（jsdom）
├── eslint.config.js        一份 flat config 管 Vue / React / TS 三类代码
├── .prettierrc.json        格式规范（printWidth 100 / 单引号 / 尾逗号）
├── .github/workflows/      CI：lint → test → typecheck → build
├── scripts/gen-app.mjs     脚手架：从 templates 生成空白应用（自动分配端口）
├── templates/              vue / react 两套模板，文件里带 __TOKEN__ 占位符
├── apps/
│   ├── vue/                Vue 3.5 + Vite 8 + TDesign Vue Next   → 端口 5180
│   ├── react/              React 19 + Vite 7 + TDesign React      → 端口 5190
│   ├── billing-vue/        用 gen:app 生成的「账单中心」Vue 端    → 端口 5200
│   └── billing-react/      「账单中心」React 端                   → 端口 5210
└── packages/
    ├── shared/              领域无关：订阅原语、主题系统、存储适配、错误收敛（禁止 import 框架与 demo 领域）
    ├── demo-domain/         「应用列表」示例领域：路由表、计数器、应用数据、表单校验、`/apps.json` 数据源与存储
    ├── billing-domain/       「账单中心」示例领域：账单数据、状态筛选、收款汇总、落盘（含单测）
    ├── ui-kit/              Vue / React 两份展示件与壳，同一套 props 契约（PageHero / StatBar / TagPicker / EmptyState / ErrorState / ErrorBoundary / AppShell）
    └── theme/               纯 CSS：设计 token + 布局样式，两端 import 同一份
```

分包的理由：`shared` 是"任何应用都用得上"的能力，`demo-domain` 只是这个示例的业务。边界是单向的 —— `demo-domain` 可以依赖 `shared`，`shared` 里出现任何 demo 名字就说明拆错了。将来换掉示例时，删掉 `apps/*/src/pages` 和 `demo-domain`，`shared + theme` 仍能原样当骨架。

## 命令

```bash
npm install                       # 根目录一次装完四个 app
npm run dev:vue                   # 只起演示应用 Vue 端 → http://localhost:5180
npm run dev:react                 # 只起演示应用 React 端 → http://localhost:5190
npm run dev:billing-vue           # 账单中心 Vue 端 → http://localhost:5200
npm run dev:billing-react         # 账单中心 React 端 → http://localhost:5210
npm run build:all                 # 四个 app 全部构建
npm run typecheck                 # 四个 app 各跑一次 tsc --noEmit
npm test                          # 跑全部单测（三个 project，218 个用例）
npm run test:watch                # 单测监听模式
npm run lint                      # ESLint（Vue / React / TS 全量）
npm run lint:fix                  # ESLint 自动修可修的
npm run format                    # Prettier 写回
npm run format:check              # Prettier 只检查（CI 用）
npm run gen:app -- <name>         # 生成一个空白应用（详见下一节）
npm run ls:vite                   # 查看每个 app 实际解析到的 vite 版本
```

多个终端同时开着任意组合都能并行运行（端口互不重叠）。

## 新增一个应用（脚手架）

```bash
npm run gen:app -- billing --stack vue --title 账单中心
npm run gen:app -- billing --stack both --title 账单中心   # → apps/billing-vue + apps/billing-react
```

生成的目录只含骨架，不含任何 demo 业务：

- `index.html`（含首帧主题脚本）、`vite.config.ts`（端口自动分配 + `strictPort`）、`tsconfig.json`、`vite-env.d.ts`
- `src/main`（挂载前 `applyTheme` + 全局错误日志）、`App.vue`（20 行：`AppShell` + 导航插槽 + `router-view`）、路由表 + `pages/HomePage` + `pages/NotFoundPage`
- 依赖只有 `@tdesignui/shared`、`@tdesignui/theme`、`@tdesignui/ui-kit`，**不引入 demo-domain** —— 新应用从第一天起就不欠 demo 的债
- `HomePage` 直接用 ui-kit 的 `PageHero`（`align="center"`），所以生成出来就带统一标题区；要列表 / 表单页风格就换成默认的 `align="left"`
- 导航、主题开关、页脚、错误边界、404 路由全部就位，加页面只需要：写一个 `pages/XxxPage`、在 `router.ts` 的 `ROUTES` 里登记一行

端口从现有应用实测到的最大值 +10 开始分配（5180/5190 是演示应用，5200/5210 已被 billing 占用，下一个应用从 5300 起），`both` 时两端相差 10，不会撞已有端口。

生成后：

```bash
npm install
npm run dev --workspace=@tdesignui/billing-vue
npm run dev --workspace=@tdesignui/billing-react
```

`build:all`、`typecheck` 用的是 `--workspaces --if-present`，新应用自动纳入，根配置一个字都不用改。`eslint.config.js` 的 Vue / React 规则也已通配 `apps/*`，新应用直接被检查，不用补配置。

模板在 `templates/vue` / `templates/react`，文件里带 `__APP_NAME__`、`__PACKAGE_NAME__`、`__APP_TITLE__`、`__PORT__` 四个占位符，由 `scripts/gen-app.mjs` 替換。这几个模板故意排除在 lint / prettier 之外：占位符会被静态检查当成未定义变量误报，正确做法是生成后跑检查（冒烟验证时就是这么做的）。

## 第一个用脚手架长出来的业务应用：账单中心

`apps/billing-vue` / `apps/billing-react` 不是手工搭的，是 `npm run gen:app -- billing --stack both --title 账单中心` 直接生成后只加了一个页面 —— 这一步是为了验证「基座到底够不够用」，结论是够：**从生成到跑起来，真正动手的只有 5 处**。

1. `packages/billing-domain/`（新包，`npm install` 自动认领）：`Bill` 类型、6 条种子数据、`createBillStore()`（筛选 / 标记已收 / 汇总 / 落盘 / 订阅）、`formatAmount()`（分转元 + 千分位）、`statusLabel()` / `statusTheme()`，外加 20 个单测
2. `apps/billing-vue/src/pages/BillsPage.vue` + `apps/billing-react/src/pages/BillsPage.tsx`：各自订阅同一个 `billStore` 单例，用 `PageHero` / `StatBar` / `TagPicker` / `EmptyState` 拼出来
3. 两端路由表各加一行（Vue 的 `router.ts`、React 的 `routes.ts` 与 `App.tsx` 的 `pages` 映射）
4. 两端 `package.json` 加 `@tdesignui/billing-domain` 依赖
5. 两端 `HomePage` 改两行文案

不需要动的：壳（`AppShell` 已带导航 / 主题 / 页脚 / 边界）、主题样式（`tds-item` 那套直接复用，只补了 `.tds-item-amount` 与 `.tds-note`）、404、错误兜底、lint 配置、根脚本。

后来补「写操作落盘」时也只动了 `billing-domain` 一处逻辑（`markPaid` / `reset` 后写回存储，构造时先读存储），页面只多了一行说明 + 一个「恢复示例数据」按钮 —— 壳、路由、订阅接线全没变。这正是基座该有的手感：**加能力加在包里，应用侧只多一行 UI**。

这就是「共享逻辑基座 + 双份壳」的实际形状：**业务规则只有一份（`billing-domain`，有单测），渲染有两份（各自最擅长的方式），壳和兜底零重复**。

```bash
npm run dev:billing-vue     # http://localhost:5200/bills
npm run dev:billing-react   # http://localhost:5210/bills
```

### 为什么它留在仓库里，而不是用完就删

结论先写：**留**。三个理由：

1. 它是基座的活样例 —— 一条 `npm run dev:billing-vue` 就能看到「领域包 → 页面 → 壳」的完整接线。文档会过期，能跑起来的例子不会。
2. 它被全量验收覆盖 —— `typecheck` / `build:all` / `lint` 都按 workspaces 通配，基座一改（比如 `AppShell` 的 props 变了、`shared` 的 API 变了），这两个应用当场红，而不是等将来某个应用踩到才发现。这是「常驻」真正的收益：**多两个消费者，等于多一层回归测试**。
3. 删掉的代价比留着高 —— 删 `apps/billing-*` 时 lock 会留下三处孤儿（`apps/<name>` 块、`node_modules/@tdesignui/<name>` 块、`node_modules/@tdesignui/` 下的真实软链接），`npm install` 清不掉，得手工删；而只剩一个 `billing-domain` 会成为没有消费者的孤儿包。

如果哪天确实要移除，按这个顺序：删两个 `apps/billing-*` 与 `packages/billing-domain` → 删根 `scripts` 里的两条 `dev:billing-*` → 删 README 对应章节 → 清 lock 的三处残留 → `npm install` 重生成 lock。顺序反了（先 `npm install`）会把孤儿块永久留在 lock 里。

## 共享状态怎么用

`packages/demo-domain` 提供框架无关的 `createCounter()`（`get` / `increment` / `reset` / `subscribe`）。
两端各自订阅，视图各自响应，业务逻辑只有一份：

```ts
// Vue：订阅写进 ref，卸载时退订
const counter = createCounter();
const count = ref(counter.get());
const stop = counter.subscribe((value) => (count.value = value));
onUnmounted(stop);
```

```tsx
// React：订阅即派发 setState，useEffect 的返回值就是退订函数
const counter = useMemo(() => createCounter(), []);
const [count, setCount] = useState(counter.get());
useEffect(() => counter.subscribe(setCount), [counter]);
```

`formatCount` 这类文案也归 demo-domain，避免两端各写一份字符串导致走样。

## 页面与路由

路由表在 demo-domain（`ROUTES`），两端各自把路径映射到自己的组件，所以 URL 完全一致、指向同一个业务概念：

```ts
// packages/demo-domain/src/routes.ts
export const ROUTES = [
  { key: 'home', path: '/', title: '首页', navLabel: '首页' },
  { key: 'apps', path: '/apps', title: '应用列表', navLabel: '应用列表' },
  { key: 'create', path: '/create', title: '新建应用', navLabel: '新建应用' },
];
```

- Vue：`apps/vue/src/router.ts` 用 vue-router 4，`App.vue` 是壳（顶部导航 + `<router-view />`）
- React：`apps/react/src/App.tsx` 用 react-router-dom 7，壳是 `<NavLink>` + `<Routes>`

三个页面的业务规则全部在 demo-domain，两端只负责渲染：

| 页面     | 业务逻辑所在              | 两端各做什么                                   |
| -------- | ------------------------- | ---------------------------------------------- |
| 首页     | `counter.ts`              | 订阅计数、渲染按钮与输入                       |
| 应用列表 | `apps.ts`                 | 订阅快照、渲染筛选/网格/分页、删除前弹二次确认 |
| 新建应用 | `app-form.ts` + `apps.ts` | 把错误贴到输入框、提交后调用 `addApp`          |

## 共享单例：跨页面写入立刻可见

`demo-domain` 导出 `appListStore`（`createAppListStore()` 的单例）。列表页与新建页 import 的是**同一个对象**：

```ts
// 新建页
const item = appListStore.addApp(toAppInput(draft));

// 列表页（订阅同一个 store）
useEffect(() => appListStore.subscribe(setSnapshot), []);
```

所以「新建应用」提交后，切回列表页（或列表页正开着）会直接看到新条目，不需要事件总线或全局 state 库。`createAppListStore()` 仍然保留，方便测试里造独立实例。

## 写操作：新建、修改、删除共用一套规则

三个写入口都落在 `appListStore` 上，页面只负责「什么时候弹窗、什么时候显示错误」：

| 操作 | store 方法                     | 返回值            | 关键约定                                                                            |
| ---- | ------------------------------ | ----------------- | ----------------------------------------------------------------------------------- |
| 新建 | `addApp(input, today?)`        | 新 `AppItem`      | 编号只增不减，落在列表最前，页码回到 1                                              |
| 修改 | `updateApp(id, input, today?)` | `AppItem \| null` | 编号与列表顺序不变，只换四个可改字段，日期刷新为今天；id 不存在返回 `null` 且不广播 |
| 删除 | `removeApp(id)`                | `boolean`         | 二次确认归壳；页码不重置，超出总页数自动回夹                                        |

编辑弹层的关键是**校验时把自己的名字排除**：`store.names(excludeId)` 会跳过这一条，否则「不改名直接保存」也会被判成重名。草稿由 `toAppDraft(item)` 铺出来（原样不 trim，编辑时不该偷偷改用户看到的值），保存前 `validateAppDraft(draft, names(id))` → `toAppInput(draft)` → `updateApp`。

两个容易踩的点，前两轮已经定死：

1. `status === 'error'` 时列表数据**保留**（见「数据从哪来」一节），所以错误提示和旧卡片可以同时出现
2. 弹层用 `v-if` / 条件渲染按需挂载，而不是只切 `visible` 属性 —— TDesign 的弹层依赖过渡结束才卸载，过渡被外部样式打断时会卡在 `leave-active` 上不消失，`v-if` 直接卸载没有这个问题

## 删除：确认框归壳，规则归 demo-domain

`removeApp(id)` 是 demo-domain 的第四个写操作，返回 `boolean`（没找到这个编号就返回 `false`，并且**不通知订阅者**，避免空触发重渲染）。

两个容易踩的点，demo-domain 里已经定死：

- **页码不重置**。删掉当前页最后一条时不会跳回第一页，而是靠 `build()` 里的页码回夹，落到新的最后一页 —— 用户删一条不该被"传"回开头。
- **编号只增不减**。store 内部维护一个递增计数器（初值取现有最大序号 +1），删掉 `A-1011` 再新建，拿到的还是 `A-1012`，不复用旧编号。`nextAppId()` 仍保留，用于"从一批静态数据起号"这种场景。

二次确认放在壳里，因为交互形态两端不同：Vue 用 `<t-popconfirm theme="danger">`，React 用 `<Popconfirm theme="danger">`，内容都写成「删除后不可恢复，确定删除「应用名」？」。demo-domain 不掺和 DOM，也不需要知道有没有弹窗。

## 表单校验怎么共享

`packages/demo-domain/src/app-form.ts` 只做三件事，且都是纯函数：

- `validateAppDraft(draft, existingNames)` → 返回字段级错误对象（`{ name, owner, category, status }` 里哪几个有错、错在哪）
- `isDraftValid(errors)` → 是否通过
- `toAppInput(draft)` → 校验通过后转成领域输入（顺手 trim）

规则写在 demo-domain 里，所以两端的错误文案、长度限制、重名判定（忽略首尾空格与大小写）**不可能不一致**。页面只决定「错误什么时候显示」：本项目是点过提交后才显示，之后每次修改实时重算。

## 请求层：只包一层 fetch

`packages/shared/src/http.ts` 没有引 axios：多一个运行时依赖，还要处理它自己的错误模型与 fetch 的差异。这里只做四件事：

- `buildQuery` / `buildUrl`：跳过 `undefined` / `null`，中文编码，baseUrl 尾斜杠与 path 头斜杠不重复，没有 baseUrl 时不补前导斜杠
- `createHttpClient({ baseUrl, timeoutMs, headers, fetchImpl })`，返回 `get / post / put / patch / del`
- 所有异常归一成 `HttpError`，`kind` 只有五种：`http`（带 status 与解析后的 body）、`timeout`、`abort`、`network`、`parse`
- 超时用 `AbortController` + `setTimeout`，调用方自己的 `signal` 会和超时信号合并，取消原因不会串味

```ts
const api = createHttpClient({ baseUrl: '/api', timeoutMs: 10_000 });

try {
  const rows = await api.get<AppItem[]>('/apps', { query: { page: 1, keyword: '交易' } });
} catch (error) {
  if (isHttpError(error) && error.kind === 'timeout') {
    // 超时单独处理，其余统一提示 error.message
  }
}
```

几个约定：

- 对象 body 自动 `JSON.stringify` 并补 `Content-Type: application/json`；字符串原样发，方便发 form-urlencoded
- `204 / 205` 或空 body 返回 `undefined`（不是 `null`），调用方不用猜
- `fetchImpl` 可注入，纯粹为了测试：19 个用例覆盖超时、取消、网络失败、非 JSON 错误体、声明 JSON 却解析失败，全部用假 fetch 跑，不发真实请求

## 数据从哪来：`/apps.json` + `refresh()`

`packages/demo-domain/fixtures/apps.json` 是列表的数据源，两端共用同一份，所以两边的 `vite.config.ts` 都把 `publicDir` 指过去：

```ts
publicDir: fileURLToPath(new URL('../../packages/demo-domain/fixtures', import.meta.url)),
```

于是 dev 与 build 都天然有 `/apps.json`，不需要往两个 `apps/*/public` 里各复制一份 JSON（`dist/apps.json` 构建后会自动出现在产物里）。

链路分三层，每层只做一件事：

- `app-api.ts`：`createAppApi(http)` 只认一个路径 `APP_DATA_PATH = '/apps.json'`，拿到 JSON 后过 `parseAppsPayload` —— 不是数组、某条字段类型或分类/状态枚举不对，就**整体拒绝**并指出「第 N 条」，不让脏数据流进 store
- `app-store.ts`：`appListStore = createAppListStore([], 4, () => appApi.fetchApps())`，真正的单例挪到这里，避免 `apps.ts` 反向依赖 http
- `apps.ts` 的 store：多了 `status`（`loading` / `ready` / `error`）、`error` 文案和 `refresh()`

`refresh()` 的三个关键行为：

1. **后发胜出** —— 内部一个自增 `ticket`，响应回来时 ticket 已经变了就直接丢弃，返回 `false`，慢请求不会覆盖新结果
2. **失败不清空** —— 状态置 `error` 但 `list` 原样保留，界面上还是上次的数据 + 一条错误提示，不会突然变成白板
3. **初始态** —— 传了 `source` 就是远端模式：初始 `status: 'loading'`、列表为空；不传 `source` 则永远 `ready`，`refresh()` 直接返回 `true`（单测里当桩用）

两端的壳因此只需要两行：挂载时 `void store.refresh()`，并在 `status === 'error'` 时渲染一条 `Alert` + 「重试」按钮。加载中、空态文案也由 `status` 决定，逻辑不在页面上。

## ui-kit：同一套 props，两份展示件

跨框架的**渲染**没法共享，所以 ui-kit 不追求「一份代码两端跑」，它共享的是**组件契约**：同一组 props 名字与语义，两端各写一份实现，样式全部来自 `@tdesignui/theme`，谁都不许在页面里再拼一遍骨架。

| 组件            | props                                                                                        | 用在哪儿                             |
| --------------- | -------------------------------------------------------------------------------------------- | ------------------------------------ |
| `PageHero`      | `title` / `subtitle?`                                                                        | 三个页面的标题区                     |
| `StatBar`       | `items: StatItem[]`（`key` / `label` / `value` / `theme?` / `variant?`）                     | 页面顶部的数字概览（一栏多块）       |
| `TagPicker`     | `label` / `options` / `selected` / `text?` / `error?` / `labelClass?` / `inline?` + 选择回调 | 筛选区、新建页、编辑弹层的分类与状态 |
| `EmptyState`    | `description`                                                                                | 列表空态 / 加载失败的兜底文案        |
| `ErrorState`    | `title?` / `description?` / `detail?` / `actionLabel?` + 操作回调                            | 404 页、渲染崩溃页                   |
| `ErrorBoundary` | `title?` / `description?`（包住子树，Vue 用 `onErrorCaptured`、React 用类组件）              | 两端 `App` 里包住 `router-view`      |
| `AppShell`      | `product` / `stackLabel?` / `hint?` + 导航插槽 + 内容插槽                                    | 应用外壳：导航、主题开关、页脚、边界 |

```ts
// 两端入口不同，组件名与 props 完全一样
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/vue';
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/react';
import type { StatItem } from '@tdesignui/ui-kit/contract';
```

几个约定：

- `contract.ts` 只有类型，放 `StatItem` 这类两端都要用的形状；**不放逻辑**，避免又长成一个领域包
- 选择回调的写法按框架习惯：Vue 是 `@pick`，React 是 `onPick`，这是唯一一处「名字不一致」
- 包是 `private` 且 peer 依赖 vue / react / tdesign 全部 optional，两端各用各的，不会互相拖依赖
- `inline` 控制布局：筛选区一行（标签与选项并排），表单里两行（标签在上、选项在下并各自换行）
- 组件有单测（两端各一份，见「组件测试怎么跑」）：测的不是 TDesign 本身，而是**我们这层的契约** —— props 缺失时留不留空行、`theme` / `variant` 有没有落到 `data-*`、点击有没有把值回传、没有 `actionLabel` 会不会多渲染一个按钮、边界能不能在重试后恢复
- 回调命名同样按框架习惯：`ErrorState` 的按钮在 Vue 是 `@action`、React 是 `onAction`；`ErrorBoundary` 的重试是组件内部的事，调用方不用管

## 组件测试怎么跑

`vitest.config.ts` 拆成三个 project，互不打扰：

| project    | 环境  | 覆盖范围                          | 为什么                             |
| ---------- | ----- | --------------------------------- | ---------------------------------- |
| `domain`   | node  | `packages/*`（除 ui-kit）的领域包 | 纯逻辑，起进程最快，不装 DOM       |
| `ui-vue`   | jsdom | `packages/ui-kit/src/vue`         | 需要 `@vue/test-utils` 挂载 SFC    |
| `ui-react` | jsdom | `packages/ui-kit/src/react`       | 需要 `@testing-library/react` 渲染 |

```bash
npm test                        # 三个 project 全跑
npx vitest run --project ui-vue # 只跑 Vue 展示件
npm run test:watch              # 监听模式
```

Vue 侧用 `mount` + `findComponent(Switch).vm.$emit('change', true)` 模拟开关；React 侧用 `render` / `screen` / `fireEvent`。两处共同的坑写在测试里：**错误边界只在「挂载后的重渲染」路径上抛错才捕获得到**——首次挂载就 throw 时，Vue 会把错误冒到 app 层（React 类型化边界能拦，但同样会打 console.error），所以用例先用正常内容挂载，再翻转一个 `ref` 让它重渲染时 throw，这样测到的才是线上真实的崩溃路径。

主题是全局单例，每个用例结束都 `themeStore.set('light')` 复位，避免用例之间串味。

## 应用外壳：`AppShell` 把壳收成组件，应用只剩「声明」

在此之前，每个应用的 `App` 都要自己写导航栏、主题订阅、开关、徽标、错误边界、页脚——两端的壳各自 60 多行，模板抄一遍，新应用再抄一遍。现在这些都进了 `AppShell`：

```vue
<!-- Vue：应用 App.vue 的全文 -->
<AppShell :product="APP_SPEC.product" stack-label="Vue 版">
  <template #nav>
    <router-link v-for="route in ROUTES" :key="route.key" :to="route.path" class="tds-link">
      {{ route.navLabel }}
    </router-link>
  </template>
  <router-view />
</AppShell>
```

```tsx
// React：同样是「品牌 + 导航 + 内容」三件事
<AppShell product={APP_SPEC.product} stackLabel="React 版" nav={<>{ROUTES.map(...)}</>}>
  <Routes>…</Routes>
</AppShell>
```

几个刻意的取舍：

- **壳不知道路由库是谁**：导航链接由调用方以插槽 / `nav` 元素传入，所以 ui-kit 不用依赖 `vue-router` 或 `react-router-dom`，也就没有把路由绑进展示件包。
- **主题只在壳里订阅一次**：`themeStore.subscribe` + `applyTheme` + 开关都在 `AppShell` 内，页面不需要再关心主题。
- **错误边界在内容区里面**：`AppShell` 用 `ErrorBoundary` 包住内容插槽，页面抛错时导航栏还在、只有内容区换成 `ErrorState`，重试仍然有效。
- **页脚是可选装饰**：传 `hint` 才渲染，文案固定为 `当前主题：<浅色/深色> · <hint>`；演示应用不传就没有页脚，模板传「骨架由 gen:app 生成」。
- **stackLabel 兼容**：演示应用显示「Vue 版 / React 版」便于对照，真实业务不传就不会出现这块徽标。

## 出错兜底：404 与渲染崩溃都落到同一个 `ErrorState`

新应用最怕两件事：访问不存在的路径白屏、页面里某处抛错白屏。这两条链路都做完了，缺一环就会在真项目里出现。

1. **错误信息收敛**（`packages/shared/src/error.ts`）：`summarizeError()` 把 `throw` 出来的任何东西整理成 `{ message, detail }` —— `Error` 取 message 并把调用栈逐行 trim 后放进 detail（超过 600 字截断），字符串、`null`、数字、普通对象也都有确定结果；`reportError()` 按 `[tds] <场景>：<结论>` 落控制台并把 summary 返给调用方；`installGlobalErrorLogging()` 挂 `window` 的 `error` 与 `unhandledrejection`。12 个用例覆盖这些分支。
2. **组件级边界**（`packages/ui-kit` 的 `ErrorBoundary`）：Vue 用 `onErrorCaptured` + `return false` 拦子树、渲染出错则换成 `ErrorState`，重试就是清掉标记让插槽重新挂载；React 用类组件 `getDerivedStateFromError` + `componentDidCatch`（前者必须是纯函数，日志放到后者）。两端 `App` 里都用它包住 `router-view` / `<Routes>`，模板同样带。
3. **路由级兜底**：Vue 是 `{ path: '/:pathMatch(.*)*' }`，React 是 `<Route path="*">`，都渲染本应用的 `NotFoundPage`，文案里带上实际访问的地址和一个「回到首页」。
4. **组件树之外的异常**：事件回调、`watch`、异步里的错误到不了边界，Vue 侧 `app.config.errorHandler`、两端入口的 `installGlobalErrorLogging()` 负责统一落日志。

实测（两端各走一遍）：`/this-page-missing` → 「页面不存在」；页面里故意抛错 → 「这一页没能渲染出来」+ 调用栈小字；把 URL 里的抛错参数去掉后点「重试」→ 列表正常回来。

一个实现细节值得记：Vue 的 setup 抛错后，Vue 仍会再跑一次渲染并抛出派生错误（`$setup` 不完整导致「Cannot read properties of undefined」），所以边界里只保留**第一个**错误——那是根因，否则界面会显示第二个误导性的错误。

## 样式怎么共享

样式不再写在两端各自的文件里，而是收进 `packages/theme`，两端在入口 import 同一份：

```ts
// apps/vue/src/main.ts 与 apps/react/src/main.tsx 完全一样
import '@tdesignui/theme/styles.css';
```

- `packages/theme/src/tokens.css` — 设计 token（颜色 / 间距 / 圆角 / 字号 / 阴影），全量走 CSS 变量 `--tds-*`
- `packages/theme/src/layout.css` — 外壳与页面布局
- `packages/theme/src/index.css` — 入口，先 token 再布局

类名统一 `tds-` 前缀（`tds-shell` / `tds-nav` / `tds-item` …），避免和 TDesign 自己的 `t-*` 类名撞上。页面里只保留框架特有的东西：Vue 是模板，React 是 JSX，**没有任何一端再持有 CSS**。

改一个颜色只动 `tokens.css`，两版同时变。

## 主题怎么切换（浅色 / 深色）

深色主题没有各写一套，而是复用 TDesign 自己的开关：在 `<html>` 上设置 `theme-mode` 属性。TDesign 两端组件库的 CSS 里本来就是 `:root[theme-mode='dark']` 这一组变量，我们把自己的 `--tds-*` 暗色覆盖写在**同一个选择器**下，于是切一次属性，自建界面和组件库同时变。

```css
:root {
  --tds-color-bg: #f5f7fa; /* …浅色 */
}
:root[theme-mode='dark'] {
  --tds-color-bg: #181818; /* …深色 */
}
```

状态本身也放 shared（`packages/shared/src/theme.ts`）：`themeStore` 单例 + `toggle/set/get/subscribe`，外加一个 `applyTheme()`，它是全项目唯一碰 DOM 的地方 —— 用结构类型而不是 DOM 类型实现，测试在 Node 里也能跑。

主题的订阅与 `applyTheme` 现在只写在 `AppShell` 里（Vue 一份、React 一份），应用侧不再各写一遍：

```ts
// packages/ui-kit/src/vue/AppShell.vue 内部
const theme = ref(themeStore.get());
const stop = themeStore.subscribe((next) => {
  theme.value = next;
  applyTheme(next);
});
onUnmounted(stop);
```

导航栏右侧一个 `Switch` + 当前主题文案。切换后首页、列表页、新建页、表格、卡片、输入框一起变 —— 因为这些组件全部读 token 或 TDesign 变量，没有一处写死颜色。

`index.html` 里预置了 `<html theme-mode="light">` 和 `<meta name="color-scheme" content="light dark">`，避免首屏闪白。

## 主题偏好怎么记住

刷新不该丢掉用户的选择，所以 shared 里给了三样东西（仍然不碰框架、不依赖 DOM lib）：

- `resolveStorage()` —— 从 `globalThis` 取 `localStorage`，取不到返回 `null`
- `readStoredTheme(storage)` / `persistTheme(theme, storage)` —— 读写 `tds-theme`，非法值当没存过；读写在 `try/catch` 里，隐私模式、配额写满都不影响切换
- `resolveSystemTheme()` / `resolveInitialTheme(storage)` —— 没存过就跟随系统 `prefers-color-scheme`，读不到或抛错回退浅色

单例创建时就用 `resolveInitialTheme()`：`createThemeStore()` 的 `set` / `toggle` 会自动写回存储，所以两端壳的代码**一句没改**，持久化是透明加上的。

还有一处细节：`index.html` 里加了一段首帧内联脚本，在 CSS 和 JS 加载前就把 `theme-mode` 定好。否则深色用户每次刷新都会先看到一帧白色 —— 这种闪白是纯 CSS 方案最容易漏掉的坑。

```html
<script>
  (function () {
    try {
      var saved = localStorage.getItem('tds-theme');
      var preferred =
        saved === 'dark' || saved === 'light'
          ? saved
          : matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
      document.documentElement.setAttribute('theme-mode', preferred);
    } catch (e) {}
  })();
</script>
```

`main.ts` / `main.tsx` 里也有一句 `applyTheme(themeStore.get())`，作为 JS 侧的第二道保险。

## 状态怎么落盘（账单中心已经用上）

`shared/src/storage.ts` 给了三个函数，任何领域都能用，不依赖 DOM：

- `readPersisted(storage, key, version, guard)` —— 读回来先过版本号与结构校验
- `writePersisted(storage, key, version, value)` —— 写不进（配额满、隐私模式）返回 `false`，不抛错
- `clearPersisted(storage, key)` —— 「恢复默认」时清键（`removeItem` 可选，缺失只靠读取校验兜底）

为什么不是直接 `JSON.parse`：localStorage 是用户能手改的地方。三道拦截 —— 版本号不一致丢弃、`guard` 校验每个字段、JSON 坏了 `catch` 掉 —— 任一失败就退回种子数据，页面既不白屏，也不会显示半截脏数据。

`billing-domain` 的接法：`createBillStore(initial, { storage })`，默认取 `localStorage`（Node 环境自动为 `null`），每次 `markPaid` / `reset` 之后写回 `tds-bills`。页面上「改动会存在本机，刷新不丢」+「恢复示例数据」就是这条链路的可视化：`reset()` 把种子数据覆盖回存储。

单测：`shared` 14 个（坏 JSON / 版本不符 / 结构不符 / 配额抛错 / 没有 `removeItem`），`billing-domain` 8 个（刷新后仍已收、`reset` 覆盖存储、`storage: null` 不落盘）。

## 双壳重复率实测（三个页面 + 主题 + 测试到位后）

| 部分                                                                            | 行数 | 重复情况                         |
| ------------------------------------------------------------------------------- | ---- | -------------------------------- |
| shared（index / subscribe / theme / storage / http / error）                    | 484  | 单一来源，任何应用都能用         |
| demo-domain（index / counter / routes / apps / app-form / app-api / app-store） | 593  | 单一来源，换示例时整包丢弃       |
| billing-domain（index / bills）                                                 | 235  | 单一来源，账单业务规则只写一次   |
| ui-kit（7 组件的 Vue + React 两份实现 + contract）                              | 446  | props 契约单一来源，渲染各写一份 |
| 单测（12 个 test 文件，218 个用例：领域 + 两端组件）                            | 1901 | 只测 packages，两端共用          |
| theme（tokens / layout / index）                                                | 395  | 单一来源                         |
| Vue 壳（App / router / main / 四个页面）                                        | 509  | 导航与主题都已进 AppShell        |
| React 壳（App / main / 四个页面 tsx）                                           | 536  | 同上                             |
| 账单 Vue 端（App / router / main / 三个页面）                                   | 224  | 只多了一个 BillsPage + 一行路由  |
| 账单 React 端（App / routes / main / 三个页面）                                 | 227  | 同上                             |

结论：业务逻辑、校验规则、主题状态机、**状态落盘**、请求层、数据源接线、样式、路由表、页面骨架、出错兜底、应用外壳——十一项重复为 **0**（壳的导航 / 主题 / 页脚 / 边界只在 ui-kit 各写一次，应用侧只声明品牌与导航）。四个应用的两端壳合计 1496 行；共享部分（shared + demo-domain + billing-domain + ui-kit + theme）2153 行 + 1901 行测试，是同一份真相只写一次的直接成本。

其中 ui-kit 的 31 个组件用例是「两端各写一份实现」时唯一的安全网：契约一旦在某一端跑偏（少渲染一块、按钮文案不一致、`data-*` 忘了带），`npm test` 当场红，而不是等截图对比才发现。

（数字是本次实测快照，用 `Get-Content | Measure-Object -Line` 只统计非测试文件，空行不计。）

## 代码规范与 CI

一份根级 `eslint.config.js`（flat config）同时管三类代码，不需要每个 app 各配一遍：

| 范围                         | 规则来源                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 全仓库                       | `@eslint/js` recommended + `typescript-eslint` recommended                                                         |
| `apps/vue/**`                | `eslint-plugin-vue` flat/recommended，并为 `unplugin-auto-import` 注入的 `ref`/`computed`/`onUnmounted` 等声明全局 |
| `apps/react/**`              | `eslint-plugin-react-hooks` recommended（hooks 规则）                                                              |
| `packages/ui-kit/src/vue/**` | 同上一条的 Vue 配置，但组件里不依赖 auto-import，`defineProps` 由编译器宏处理                                      |
| `packages/**`、`*.config.*`  | TypeScript + Node 全局                                                                                             |

`eslint-config-prettier` 放在最后，关掉所有与 Prettier 冲突的格式规则 —— 格式只由 Prettier 负责，ESLint 只管代码问题。`auto-imports.d.ts` / `components.d.ts` 是插件生成的，已在 ignore 列表里。

CI 在 `.github/workflows/ci.yml`，五步：

```
npm ci → npm run lint → npm test → npm run typecheck → npm run build:all
```

注意：当前目录是上游仓库 `D:\SourceCodeParsingAndReassembly` 的子目录，这份 workflow 若要真正跑起来，需移到仓库根的 `.github/workflows/`，并给 `run` 步骤加 `working-directory: Comprehensive UI framework/TDesignUI`、给 setup-node 加 `cache-dependency-path`。文件里已写明这点。

## 待办

- demo 示例应用的写操作仍是「改内存」：`refresh()` 会把列表整体换回 `/apps.json` 的内容，刷新页面后编辑结果不保留（账单中心已用 `shared/storage` 落盘，这里补上同一个模式即可）。接真后端时在 `updateApp` 后面补一个 `PUT` 调用，规则层不用改。
- 换真后端：只改 `app-api.ts`（把 `APP_DATA_PATH` 换成真实地址、必要时在 `parseAppsPayload` 里加字段），两端页面与 store 都不用动；届时可以删掉 `fixtures` 与 `publicDir` 那两行配置。
- 脚手架模板已带 ui-kit（`HomePage` 用 `PageHero`、`App.vue` 用 `AppShell`）与兜底（内容区边界、404 页面、入口的 `installGlobalErrorLogging`）。最近一次冒烟：`gen:app tpl-check --stack both` → typecheck / build / dev（`/` 与 `/nope` 均 200）全通过。
- 冒烟完删掉生成目录要清三处，`npm install` 都清不掉：① lock 里 `apps/<name>` 的 `"extraneous"` 块；② lock 里 `node_modules/@tdesignui/<name>`（`resolved` 指向已删目录）的块；③ `node_modules/@tdesignui/<name>` 残留的软链接。删完跑 `npm install --package-lock-only` 复核，再 `npm ls --workspaces --depth 0` 确认没有 `extraneous`。
- 兜底只覆盖「渲染 / 生命周期」抛错：事件回调、`await` 之后的错误会落日志但不会换成 `ErrorState`，业务侧要在 catch 里自己给提示（列表页的加载失败已经这么做了）。
- Vue 端 `typecheck` 目前是 `tsc --noEmit`，不校验 `.vue` 模板；`vue-tsc` 与当前 TypeScript 7 尚不兼容，模板层类型错误暂时靠 `vite build` 与浏览器发现。
- 部署到静态站点要配 history fallback（把 `/apps`、`/create` 这类路径回落到 `index.html`），`vite preview` 已内置该行为。

## 依赖版本隔离

两端刻意使用不同的 Vite 大版本，理由：React 侧只能用 `@vitejs/plugin-react@5`（v6 需要 `@babel/core@8`，与现有依赖冲突），而 v5 的 peer 只到 Vite 7；Vue 侧用 Vite 8 才能配 `@vitejs/plugin-vue@6`。

| 包       | apps/vue               | apps/react               |
| -------- | ---------------------- | ------------------------ |
| vite     | 8.4.0                  | 7.3.8                    |
| 框架插件 | `@vitejs/plugin-vue` 6 | `@vitejs/plugin-react` 5 |
| 组件库   | `tdesign-vue-next`     | `tdesign-react`          |

npm workspaces 会把版本不同的包**嵌套**到各自 `apps/*/node_modules`，因此互不污染。改动依赖后请用 `npm run ls:vite` 复核。

## 约定

- `packages/shared` 与 `packages/demo-domain` 只能写纯 TS。出现 `import ... from 'vue'` / `'react'` / `'tdesign-*'` 就说明边界破了。
- `packages/ui-kit` 是唯一允许依赖框架的包，但只许依赖 `vue` / `react` / `tdesign-*`，不许 import `demo-domain` 或 `apps/*`；业务规则永远不往这里放。
- 依赖方向是单向的：`shared` 不许 import `demo-domain` 或 `apps/*`；`demo-domain` 不许 import `apps/*`。反向依赖一出现，这个包就不再是「可复制的骨架」。
- `packages/theme` 只能写纯 CSS。两端都不许再出现页面级样式文件，类名一律 `tds-` 前缀。
- 改 packages 里任何逻辑都要同步补测试并 `npm test` 跑通；这些包是两端共用的，坏在这两版一起坏。
- 校验类逻辑一律写成纯函数（输入 → 错误对象），不要在页面里写 `if (name.length < 2)` 这类判定。
- 提交前跑一遍 `npm run lint && npm run format:check && npm test`；格式不一致不让进仓库，避免 review 里出现纯格式化 diff。
- `subscribe` 返回的退订函数必须返回 `void`（不能返回 `boolean`），否则无法直接当作 React 的 effect cleanup。
- `tsconfig` 不要写 `baseUrl`：本项目使用 TypeScript 7，该选项已被移除，`paths` 直接相对 tsconfig 解析。
- 端口写死并开启 `strictPort`，冲突时直接报错，避免静默顺延到别的端口而打开错的页面。
- 新增第三个框架（如 Tuniao）按 `apps/<name>` + 自己的 `vite.config.ts` 加，根配置不用动。

## 环境备注

pnpm 在本机解析 `tdesign-vue-next` + `tdesign-react` 依赖图时会空转（CPU 持续 100%、体积不增长，实测两次均卡死），因此工作区用 npm workspaces 而非 pnpm。若将来换到别的机器，pnpm 的隔离性更强，可以迁回。

另一个 npm 行为：删掉 `apps/` 或 `packages/` 下的某个目录后，它不会清掉 lock 里对应的 workspace 条目，会留下带 `"extraneous": true` 的孤儿块（`npm install` / `npm install --package-lock-only` 都不会删）。要么手工切掉那几行（之后用 `node -e "JSON.parse(...)"` 校验一次），要么整个 lock 重算。
