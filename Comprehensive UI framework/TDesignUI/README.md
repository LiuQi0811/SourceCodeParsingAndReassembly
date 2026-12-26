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
├── .github/workflows/      CI：typecheck → test → lint → format:check → build（真正生效的在父仓根，见「门禁靠什么守住」）
├── scripts/gen-app.mjs     脚手架：从 templates 生成空白应用（自动分配端口，`--shared` 附带领域包）
├── scripts/gen-feature.mjs 代码生成：一份 spec → 领域模块 + 单测 + 双端页面 + 路由登记
├── scripts/features/       spec 样板（tickets.spec.mjs，可直接改）
├── templates/              vue / react 两套模板，文件里带 __TOKEN__ 占位符，路由表在 src/routes.ts
├── apps/
│   ├── vue/                Vue 3.5 + Vite 8 + TDesign Vue Next   → 端口 5180
│   ├── react/              React 19 + Vite 7 + TDesign React      → 端口 5190
│   ├── billing-vue/        用 gen:app 生成的「账单中心」Vue 端    → 端口 5200
│   └── billing-react/      「账单中心」React 端                   → 端口 5210
└── packages/
    ├── shared/              领域无关：订阅原语、主题系统、存储适配、错误收敛、请求层与全局 API 配置、分页与日期戳（禁止 import 框架与 demo 领域）
    ├── demo-domain/         「应用列表」示例领域：路由表、计数器、应用数据、表单校验、`/apps.json` 数据源与存储；`tickets` 三件套是 gen:feature 的生成物
    ├── billing-domain/       「账单中心」示例领域：账单数据、状态筛选、收款汇总、落盘（含单测）
    ├── ui-kit/              Vue / React 两份展示件与壳，同一套 props 契约（PageHero / StatBar / TagPicker / SearchSelect / EmptyState / ErrorState / ErrorBoundary / AppShell / QueryBar / ListPage / FormSection / DetailPage）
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
npm test                          # 跑全部单测（三个 project，40 个文件 / 859 个用例）
npm run test:watch                # 单测监听模式
npm run lint                      # ESLint（Vue / React / TS 全量）
npm run lint:fix                  # ESLint 自动修可修的
npm run format                    # Prettier 写回
npm run format:check              # Prettier 只检查（CI 用）
npm run gen:app -- <name>         # 生成一个空白应用（详见下一节）
npm run gen:feature -- <spec>     # 一份 spec 生成领域 + 单测 + 双端页面 + 路由（详见「代码生成」）
npm run mock:api                  # 本地假后端 → http://localhost:8099/api（GET/POST/PUT/DELETE 都支持）
npm run smoke                     # 真浏览器跑两端主链路冒烟（需 8099 + 5180 + 5190 都在跑，详见「端到端冒烟」）
npm run verify                    # 五道门禁一条命令跑完（typecheck → test → lint → format:check → build:all）
npm run verify:fast               # 同上但跳过 build:all，约 40 秒（pre-commit 钩子用这个）
npm run hooks:install             # 装 pre-commit 钩子：动到 TDesignUI 的提交先过 verify:fast
npm run ls:vite                   # 查看每个 app 实际解析到的 vite 版本
```

多个终端同时开着任意组合都能并行运行（端口互不重叠）。

## 新增一个应用（脚手架）

```bash
npm run gen:app -- billing --stack vue --title 账单中心
npm run gen:app -- billing --stack both --title 账单中心   # → apps/billing-vue + apps/billing-react
npm run gen:app -- inventory --stack both --shared --title 库存盘点
```

生成的目录只含骨架，不含任何 demo 业务：

- `index.html`（含首帧主题脚本）、`vite.config.ts`（端口自动分配 + `strictPort`）、`tsconfig.json`、`vite-env.d.ts`
- `src/main`（挂载前 `applyTheme` + 全局错误日志）、`App.vue`（20 行：`AppShell` + 导航插槽 + `router-view`）、`src/routes.ts` 路由表 + `pages/HomePage` + `pages/NotFoundPage`
- 依赖只有 `@tdesignui/shared`、`@tdesignui/theme`、`@tdesignui/ui-kit`，**不引入 demo-domain** —— 新应用从第一天起就不欠 demo 的债
- `HomePage` 直接用 ui-kit 的 `PageHero`（`align="center"`），所以生成出来就带统一标题区；要列表 / 表单页风格就换成默认的 `align="left"`
- 导航、主题开关、页脚、错误边界、404 路由全部就位，加页面只需要：写一个 `pages/XxxPage`、在 `src/routes.ts` 里登记一行

`--shared` 再多给一个领域包，把「一个应用要有自己的业务层」这件事一次做完：

```
packages/<name>-domain/    package.json + src/index.ts（APP_SPEC）+ src/routes.ts + src/routes.test.ts
```

此时两端应用的 `src/routes.ts` 会换成 `export { ROUTES, routePathOf } from '@tdesignui/<name>-domain';`，应用 `package.json` 自动补依赖 —— 路由表两端一份、`npm test` 里自带 3 条路由用例，后续 `npm run gen:feature` 可以往这个包里长业务。不加 `--shared` 就还是应用本地路由表，改动前后都能用。

端口从现有应用实测到的最大值 +10 开始分配（5180/5190 是演示应用，5200/5210 已被 billing 占用，下一个应用从 5300 起），`both` 时两端相差 10，不会撞已有端口。

生成后：

```bash
npm install
npm run dev --workspace=@tdesignui/billing-vue
npm run dev --workspace=@tdesignui/billing-react
```

`build:all`、`typecheck` 用的是 `--workspaces --if-present`，新应用自动纳入，根配置一个字都不用改。`eslint.config.js` 的 Vue / React 规则也已通配 `apps/*`，新应用直接被检查，不用补配置。

模板在 `templates/vue` / `templates/react`，文件里带 `__APP_NAME__`、`__PACKAGE_NAME__`、`__APP_TITLE__`、`__PORT__` 四个占位符，由 `scripts/gen-app.mjs` 替换。这几个模板故意排除在 lint / prettier 之外：占位符会被静态检查当成未定义变量误报。生成器落盘前会用仓库的 prettier 配置格式化一遍（占位符替换后行宽变了，不格式化 `format:check` 会红），所以新应用生成完第一件事就能跑四道门禁。

## 代码生成：一份 spec，两端页面

脚手架解决「从 0 起一个应用」，`gen:feature` 解决「应用里加一个 CRUD 页」——后者才是日常里最频繁、也最容易两端写歪的部分。

```bash
npm run gen:feature -- scripts/features/tickets.spec.mjs          # 两端都生成
npm run gen:feature -- scripts/features/tickets.spec.mjs --stack vue
```

spec 是纯数据（`scripts/features/tickets.spec.mjs` 是可直接改的样板）：

| 键                                         | 作用                                                                                                                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key` / `entity`                           | 路由与文件名 / 类型前缀（`tickets` → `Ticket`）                                                                                                                                                    |
| `title` / `navLabel` / `subtitle`          | 页面标题、导航文案、副标题                                                                                                                                                                         |
| `entityLabel` / `unit`                     | 中文实体名（「新建工单」）与统计单位（「个工单」）                                                                                                                                                 |
| `idPrefix` / `idStart` / `pageSize`        | 编号规则与每页条数                                                                                                                                                                                 |
| `nameField` / `ownerField` / `keywordHint` | 重名判断、删除确认用哪个字段；搜索框提示                                                                                                                                                           |
| `apiPath?`                                 | 后端路径前缀，默认 `/<key>`（`tickets` → `/tickets`）                                                                                                                                              |
| `fields[]`                                 | 六种类型见下表；`enum` 的 `options` 带 `label`、`theme`，其中一个标 `status: true`                                                                                                                 |
| `seed[]`                                   | 初始数据                                                                                                                                                                                           |
| `rules?[]`                                 | 跨字段 / 跨实体校验：`{ when: 单条件或 all/any, require: 字段, min?, max?, message }`，`require` 文本是必填、数字/日期是区间，条件可写 `via` 看关联记录，见「工时」与「via」两节                   |
| `detailFacts?[]`                           | 页头关键事实：字段名，或 `{ field, when, as }`。`when` 与 `rules` 同一套（也能 `via` 看关联记录，多选关联按 `match` 判任一 / 全部），`as` 让值说人话，见「摘要按记录挑」「日期说人话」「when.via」 |

字段类型决定「表单长什么样、怎么校验、列表怎么显示」，三处都由 spec 派生，不用在两端各写一遍：

| `type`     | 表单控件                                | 值类型     | 校验                                | 列表                 |
| ---------- | --------------------------------------- | ---------- | ----------------------------------- | -------------------- |
| `text`     | TDesign Input                           | `string`   | 必填 / `min`、`max` 字数 / 名称查重 | 左对齐文本           |
| `textarea` | TDesign Textarea（自带标签与说明）      | `string`   | 同上（`max` 是字数上限）            | 左对齐文本           |
| `number`   | TDesign Input `type="number"`           | `number`   | 必填 / 是不是数 / `min`、`max` 数值 | 右对齐               |
| `date`     | TDesign DatePicker                      | `string`   | 必填 / `YYYY-MM-DD` 格式            | 左对齐文本           |
| `enum`     | TagPicker（一排标签）                   | 联合字面量 | 取值必须在 `options` 内             | Tag + 主题色         |
| `relation` | Select / SearchSelect（可多选、可级联） | `string`   | 只有必填（编号是否存在由后端兜）    | 名称，多选用「、」拼 |

`relation` 是唯一需要「另一张表」的字段：spec 里写 `to: 'customers'`，生成器按约定去读 `scripts/features/customers.spec.mjs`，拿到实体名、名称字段与读权限名，再把「拉候选项 → 映射成 `{value, label}`」这段写进两端页面。值本身仍是一个字符串编号，所以领域层、API、单测都不需要知道关系；后端存 `customerId` 就够。

`enum` 想一次筛好几个取值，在字段上加一句 `filterMultiple: true`（只能加在枚举上），筛选值就从单值变成数组、URL 与后端查询串都用逗号串（见「一个筛选不够用」一节）。

```js
{ key: 'customerId', label: '客户', type: 'relation', to: 'customers', hint: '可不填' }
```

页面加载候选项时先看 `CUSTOMER_PERMISSION_READ`：没有读权限就不发请求，列表里退化成编号、表单里是空下拉，而不是报 403。候选项一次拉 100 条（`pageSize: 100`），够本地演示与中小字典表；字段再多就加一句 `search`，换成「先搜再选」（见下一节）。

草稿（`<Entity>Draft`）里所有值都是字符串——输入框给的就是字符串；`to<Entity>Input()` 负责把 `number` 转成真数字、其余 `trim()`，所以测试里拿到的 `hours` 已经是 `number`。后端回包走 `to<Entity>Item()`：数字给成字符串也能兜住，缺字段分别落 `''` / `0` / 第一个枚举项。

#### 客户一多，下拉就翻不动：一句话换成远程搜索

一次性拉 100 条的下拉在演示里够用，几百个客户就是一场灾难——翻页翻不到、输入还只能匹配已经拉到的那 100 条。所以关联字段多了一个可选声明：

```js
{ key: 'customerId', label: '客户', type: 'relation', to: 'customers', search: { placeholder: '输入客户名称搜索，如「苏州」' } }
```

- 生成器把 `search` 翻成一段 `relationSearches`（Vue 侧 `computed`、React 侧普通对象），每项就是一个「关键字 → 候选」的函数：`fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, keyword, page: 1, pageSize: 20 })`，再由目标实体的 `nameField` 映射成 `{ value, label }`。`pageSize` 可在 spec 里改，默认 20。
- 权限口径不变：没有 `CUSTOMER_PERMISSION_READ` 就不往表里放这一项，弹层退回静态下拉。
- 交互收在 ui-kit 的新组件 `SearchSelect` 里（Vue / React 各一份）：当前值一个标签 + 「清除」，下面一个搜索框，敲字防抖 **250ms** 才发请求；空关键字用页面给的 `options` 兜底，敲字后只看结果；请求在路上显示「搜索中…」，一条没有显示 spec 里的 `emptyHint`（默认「没搜到<名称>」），出错显示「搜索失败，稍后再试」；换一条记录时搜索框自动归位。**防抖与竞态都在组件里**（只认最后一次回包），调用方只写一个函数。
- 契约：`FormSelectField` 多一个 `search?: { run(keyword), placeholder?, emptyHint? }`，`FormSection` 见到它就渲染 `SearchSelect`，没有就是原来的 TDesign Select。
- 弹层不自己发请求：`relationSearches` 由列表页 / 详情页算好传进去——详情页原来连候选项都没传（编辑时只有一个编号），这轮补齐了 `relationOptions` 与 `relationSearches` 两个 prop。
- 单测：ui-kit 两端各三条（防抖只发最后一次 + 点选回传、空结果与清空关键字回到兜底、只读不给搜）；生成物的搜索函数在页面层，靠两端实测覆盖。

实测（两端各走一篇）：React 工单详情 `T-2` 打开编辑 → 客户字段里现有值「苏州蓝湾商贸」+ 6 条兜底候选 → 搜索框敲「苏州」，600ms 后候选只剩 `C-1002 苏州蓝湾商贸`（mock 日志一条 `GET /customers?page=1&pageSize=20&keyword=苏州`）→ 改搜「不存在的客户」，候选清空、提示「没搜到这个客户」→ 改搜「杭州」点第一条 `C-1003`，搜索框归位、当前值变「杭州拾光文化传媒」→ 保存，详情刷新成「杭州拾光文化传媒」/`2026-12-07 13:20:38`。Vue 工单列表 `T-1`（编辑账号）同一套：敲「苏州」只剩 `C-1002`，点选后当前值换成「苏州蓝湾商贸」，保存后列表那一行跟着变、更新时间 `13:21:20`。

#### 一个工单牵涉好几家客户：一句 `multiple` 变成多选

单选之外，关联字段还能挂一串：spec 里加 `multiple: true` 即可，**不给表加数组类型**——值仍是逗号分隔的编号串（`C-1002,C-1005`），领域层、API、mock 都只当普通文本存。

```js
{
  key: 'ccCustomerIds',
  label: '抄送客户',
  type: 'relation',
  to: 'customers',
  multiple: true,
  search: { placeholder: '输入客户名称搜索，可多选' },
}
```

- 生成器把 `multiple` 写进 `FormSelectField`；`SearchSelect` 多一个 `multiple` 模式：已选项摊成一排小胶囊，每颗带 ×（只去这一颗），右边一个「清除」（全清）；候选列表自动去掉已选项，空候选时提示「候选都选上了」。同一个组件同时吃「有 `search` 走远程、没 `search` 在本地按关键字过滤」两种来源，静态多选因此不用第二套控件。
- 标签渲染同样只加一句：单选查一次名称，多选按 `,` 拆开逐个换名再拼成「苏州蓝湾商贸、合肥新禾生鲜」；找不到的编号原样露出，所以列表、详情、CSV 导出三处口径一致。
- 顺手修了生成器的两处结构问题：**同一目标表被两个字段引用时只请求一次**（按 `related.key` 分组，一批候选喂给两个 `options`），以及 React 列表页的编辑弹层此前没把 `relationSearches` 传进去（多选字段会退化成静态候选）。校验也补齐：非关联字段写 `multiple` 直接报错。
- 契约：`FormSelectField.multiple?: boolean`；`SearchSelect` 的 `search` 变为可选，`multiple` 默认 `false`，值进出仍是同一个字符串。
- 单测：ui-kit 两端各 +3 条（点选拼编号且已选项不再出现在候选、× 单删与清除全清、无远程时本地过滤 + 只读只展示）。

实测：React 工单列表 `T-1` 编辑 → 抄送客户两颗胶囊 + 剩余候选，搜「合肥」只剩 `C-1005`，点选后变三颗 → 点徐州那颗的 × 去掉 → 保存，`GET /tickets/T-1` 回 `ccCustomerIds: "C-1002,C-1005"`，列表行显示「苏州蓝湾商贸、合肥新禾生鲜」/`2026-12-07 15:04:38`，详情页同一字符串渲染成两名客户。Vue 端 `T-2`（编辑账号）走一遍：点徐州 + 搜「合肥」点选 → 保存，行内变「徐州云仓供应链有限公司、合肥新禾生鲜」/`15:05:25`；两端看到的是同一份 mock 数据。

#### 主客户换了，抄送候选跟着换：一句 `dependsOn` 做级联

多选能挂一串客户，但「抄送谁」不是随便挑的——签约的是战略客户，抄送名单通常也只在这几家战略客户里挑。这条规则不该写进组件，也不该在页面里手写一遍：spec 上加一句 `dependsOn`，候选就跟着主字段走。

```js
{
  key: 'ccCustomerIds',
  label: '抄送客户',
  type: 'relation',
  to: 'customers',
  multiple: true,
  // 主客户的等级当过滤条件；另外固定只列「合作中」的客户
  dependsOn: { field: 'customerId', filter: 'level', match: { status: 'active' } },
}
```

- 读法：候选 = 「跟主客户同等级」**且**「合作中」的客户。主客户没选时不限等级，但固定条件仍在——不是回全量（已暂停、待签约的客户不该出现在抄送名单里）；主客户自己也不进候选（自己不用抄送自己）。
- 生成物：`dependsOn` 落成**领域层**的 `<字段>CascadeQuery(parent)`（`tickets.gen.ts` 里就是 `ccCustomerIdsCascadeQuery`），返回一个 `CustomerQuery`：`{ ...DEFAULT_CUSTOMER_FILTER, status: ['active'], page: 1, pageSize: 100 }`，父记录给了再叠 `level`。查询形状是业务、不是排版，所以放在能单测的地方；页面只负责 `getCustomer(parentId)` 再把结果交给它。
- 页面 `relationCascades`（Vue `computed` / React 普通对象）每项是 `{ dependsOn, load(parentValue) }`：页面只管按读权限给不给（没有 `CUSTOMER_PERMISSION_READ` 就不给），真正的重新加载交给持有草稿的弹层。契约是 `FormSelectField.cascade?: FormSelectCascade`，`ui-kit` 不认识业务，只把值往下传。
- 弹层里监听依赖字段：值一变就重新 `load`，带一个自增序号丢弃慢半拍的旧回包；拿到新候选后**顺手清理失效选中项**——多选按 `,` 拆开只留还在候选里的、单选不在候选里就清空。这样「主客户从战略换成普通」时，原来抄送的战略客户不会悄悄留着、等保存时再被后端拒。
- 校验在生成阶段做完：`dependsOn` 只允许出现在关联字段上，`field` 必须指向另一个关联字段（不许指自己），`filter` 必须是目标 spec 里真实存在的**枚举**字段；`match` 的键得是目标实体的枚举、值必须在 `options` 里、不能和 `filter` 同一个字段，多选筛选字段（`filterMultiple`）才允许给数组。写错直接 `✗` 报错，不生成半截代码。

实测（2026-12-11）：Vue 端 `clerk` 打开 `T-1` 编辑 → 主客户「徐州云仓供应链有限公司」（战略）、抄送「南京恒晟建材集团」，抄送区提示「候选都选上了」（战略客户只剩这两家，自己与被选的都排除）→ 主客户改成「苏州蓝湾商贸」（重点），已选那颗**自动消失**、候选**为空**：合肥新禾生鲜同样是重点客户，但状态「已暂停」，被 `match` 挡掉 → 改回「南京恒晟建材集团」，候选出现「徐州云仓供应链有限公司」，点选保存，`GET /tickets/T-1` 回 `customerId: "C-1004"`、`ccCustomerIds: "C-1001"`。React 端（管理员）同一条记录走一遍结果一致，保存后详情「更新时间」为 `2026-12-11 09:45:20`，Vue 再存一次变 `09:46:22`。网络侧：弹层初始 `GET /api/customers?page=1&pageSize=100&keyword=&status=active`，选主客户后变成 `&level=strategic&status=active` / `&level=major&status=active`。API 直连对照：`level=major` 2 条（C-1002 active、C-1005 paused），加 `status=active` 剩 1 条；`status=active` 4 条、全量 6 条。主客户自己的下拉不受 `match` 影响（仍是 6 条，暂停的客户也能当主客户）。

- 单测：生成物 +2（`ccCustomerIdsCascadeQuery(null)` 只剩固定条件、`{ level: 'major' }` 叠上等级），全量 572；弹层里的监听与清理仍与远程搜索同口径，靠上面两端实测覆盖。

#### 十来个字段挤成一列：一句 `section` 分段

工单弹层九个字段、客户弹层七个字段，一列排下来「金额该填哪、状态在哪」全靠上下找。分段不用新组件、也不用页面手写分组：spec 在每个字段上加一句 `section`，生成物按字段第一次出现的顺序把相邻同段的收进一组，渲染成「小标题 + 这一段」。

```js
{ key: 'creditLimit', section: '商业条款', label: '授信额度（元）', type: 'number', … }
```

- 契约只多两样：`FormSectionGroup = { title, fields }`，`FormSectionProps.sections?: readonly FormSectionGroup[]`。**不传 / 传空数组就是原来的平铺**——老页面一行都不用改；`title` 为空串的那段只当间距容器，不加小标题。
- 组件保持一条渲染路径：`sections ?? [{ title: '', fields }]` 之后再 `v-for` / `map`。两端把原来那段「六种控件分支」收成一个字段渲染函数（React `renderField`、Vue 一层 `template v-for`），段容器只是外面多一层 `.tds-form-group`；标题样式在 `theme/src/layout.css`（13px / 600 字重）。
- 生成器不用「相邻假设」：`FORM_SECTION`（字段键 → 标题）是模块常量，运行期按当前 `formFields` 的**渲染顺序**分组，所以缺读权限被滤掉的字段不会留下空标题——整段空了就自然消失。
- 详情页跟上同一份 `section`：`DetailPageProps.sections?: readonly DetailSectionGroup[]`（`DetailSectionGroup = { title, fields }`），不传仍是平铺、传了就一段一张网格。生成器另出一张 `DETAIL_SECTION` 常量，运行期按 `allFields` 的渲染顺序分组——编号跟第一段走、更新时间跟最后一段走，免得出现只放编号的空段；手写层 `extraFields` 没有 `section`，落在无标题的一段。空段（`fields` 为空）不渲染。
- 规格校验：`section` 必须是非空字符串、最多 12 个字，写错直接 `✗` 不生成。
- 单测：`ui-kit` 两端各 +2（表单：给 `sections` 时段标题按序出现、字段归位；不给时没有段标题、仍只有一个 `.tds-form-fields`），详情页两端各 +1（给 `sections` 时按段出小标题、段内字段归位、空段不画；不给时仍是一张网格）。全量 586。分段是纯排版，生成物领域层没有新用例。

实测（2026-12-12）：Vue（管理员）`/customers` 新建客户弹层按 4 段渲染——基本信息（客户名称 / 负责人）、合作状态（客户等级 / 合作状态）、商业条款（授信额度 / 签约日期）、备注（合作备注）；打开 `C-1001` 回填值仍在各自段里，改负责人保存，`GET /api/customers/C-1001` 回 `owner: "张立（分段实测）"`、`updatedAt: 2026-12-12 09:01:16`。React 同一条再改一次回 `owner: "李雯React"`、`updatedAt: 2026-12-12 09:02:35`。工单弹层两端都是 4 段（基本信息 / 处理安排 / 关联客户 / 处理备注），级联抄送候选照旧只列「合作中」的客户。顺手撞到一条老规则：负责人上限 10 个字，填「李雯（React 分段）」保存被前端挡住、提示「负责人最多 10 个字」——分段没动校验，错误仍落在字段自己身上。
实测（详情页分段，2026-12-12）：Vue 5180 打开 `/customers/C-1001` 是 4 段——基本信息（编号 / 客户名称 / 负责人）、合作状态（客户等级 / 合作状态）、商业条款（授信额度 / 签约日期）、备注（合作备注 / 更新时间），字段顺序与弹层那 4 段一致；React 5190 打开 `/tickets/T-1` 也是 4 段——基本信息（编号 / 工单标题 / 负责人）、处理安排（优先级 / 状态 / 预计工时 / 截止日期）、关联客户（客户 / 抄送客户）、处理备注（处理备注 / 更新时间）。两端的段标题都是 13px / 600 的小标题，段与段之间 20px，段内仍是原来那张两列网格；`extraFields` 手写扩展字段没有 section，落在末尾无标题那一段（当前两个详情页都没用到扩展点，所以看不到那一段）。

#### 一个筛选不够用：一句 `filterMultiple` 变多选筛选

「合作中 + 已暂停」这种组合以前只能筛两次、记两次结果。筛选本来就是查询参数的一部分，让它接受多个值比再加一个筛选项更省事——spec 在枚举字段上加一句 `filterMultiple: true`：

```js
{
  key: 'status',
  label: '合作状态',
  type: 'enum',
  status: true,
  filterMultiple: true,
  options: [...],
}
```

- 生成侧的四处跟着变：`<Entity>Filter.status` 从 `CustomerStatus` 变成 `readonly CustomerStatus[]`，`DEFAULT` 是 `[]`（空数组就是「全部」，不再借用 `all` 这个占位词）；读链接用 `parseCustomerStatusFilter` 把 `active,paused` 拆开（带 `all`、空串都当全部，非法值与重复丢掉）；写链接与发给后端的查询串都是 `join(',')`，所以 URL 是 `?status=active,paused`、`GET /customers?status=active,paused`；`matchCustomer` 从 `===` 换成 `length === 0 || includes(...)`。
- store 的 setter 收的仍是**界面上那串逗号值**（`setStatus('active,paused')`），拆分由领域层做；页面 `onFilter` 因此不用关心单选还是多选，直接把值透传。
- `ui-kit` 只多两个可选 prop：`QueryTagsField.multiple` 与 `allValue`，`TagPicker` 点选项是「加上 / 去掉」，点「全部」等于清空，回传始终是逗号串。没声明 `multiple` 的字段完全走老路径，单选语义不变。
- 假后端也要认这个口径：集合配置多一个 `multiFilters: ['status']`，`filterRows` 把该字段的查询串按逗号拆开、命中任一即算——否则前端筛 5 条、后端仍按 `status=active,paused` 全文比较，一条都匹配不上。
- 单测：生成物每条多选字段多 4 条（逗号串还原 / 非法值丢弃、`all` 与空串回「全部」、URL 只写选中值、`includes` 命中与空数组不过滤），`ui-kit` 两端各多 1 条组件用例（多选切换与「全部」清空）；tickets 不受影响（没声明 `filterMultiple`，filter 类型与老用例原样）。全量 534。

实测（React 5190）：`/customers` 点「合作中」+「已暂停」→ 地址栏 `?status=active,paused`，匹配结果 4 + 1 合计 5 条，概览里「待签约」变 0；再点一次「已暂停」→ 只剩 `?status=active`、4 条；点「全部合作状态」→ 回到干净的 `/customers`、6 条。`GET /api/customers/export?status=active,paused` 同样回 5 条，列表与导出用的是同一套筛选。Vue 5180 走一遍结果一致（`?status=active,paused`、5 条、「待签约」0）。

#### 工时超过 8 小时，备注不能空：一句 `rules` 做跨字段校验

单字段校验（必填、长度、数字范围）挂在字段自己身上就够，但「工时大就得写备注」这种规则横跨两个字段，写成组件 prop 或页面里的 `if` 都会在第二个实体上重写一遍。spec 上给一条 `rules`，生成器把它编进校验函数；一个条件不够用时用 `all` / `any` 把几条拼起来：

```js
// tickets.spec.mjs
rules: [
  // 单条件：工时 > 8 就得写备注
  {
    when: { field: 'hours', gt: 8 },
    require: 'note',
    message: '超过 8 小时的工单要写清楚处理备注',
  },
  // 任一成立：P0 或者工时 ≥ 12
  {
    when: {
      any: [
        { field: 'priority', eq: 'p0' },
        { field: 'hours', gte: 12 },
      ],
    },
    require: 'note',
    message: 'P0 工单或工时超过 12 小时，要写清楚处理备注',
  },
];

// customers.spec.mjs：同时成立——战略客户且额度到 50 万
rules: [
  {
    when: {
      all: [
        { field: 'level', eq: 'strategic' },
        { field: 'creditLimit', gte: 500000 },
      ],
    },
    require: 'note',
    message: '战略客户额度到 50 万要补授信说明',
  },
];
```

- 读法：`when` 要么是**恰好一个**算子（`eq / in / gt / gte / lt / lte / notEmpty / empty`）的单条件，要么是 `{ all: [...] }` / `{ any: [...] }`，组内至少两个条件；同一层里同一个字段只能出现一对「字段 + 算子」（两个分支各用一次同一个字段是合法的，见下一条的「组里套组」）；`require` 指向另一个字段，文本（`text` / `textarea`）就是「必须写点什么」，数字 / 日期再配 `min` / `max` 变成「必须落在区间里」，`message` 是直接给用户看的一句话。
- 数字 / 日期当 `require` 时生成的不是「必填」而是区间判断：`if (!errors.hours && draft.priority === 'p0') { if (hours === '' || Number(hours) < 3) errors.hours = '…' }`；日期按 ISO 字符串比大小（`'2026-12-21' > '2026-12-20'` 天然成立），所以 `max` 就是「不能晚于这一天」。这类 `require` 必须给 `min` 或 `max`，否则规则等于永远不生效，生成阶段直接 `✗`；文本字段反过来不接受 `min` / `max`。
- 生成的是 TS 条件表达式而不是解释器：数字字段先挡空串再 `Number()`，枚举直接比较，`in` 用数组 `includes`，`all` 拼 `&&`、`any` 拼 `||` 并各自加括号；整段落在 `validateXxxDraft` 末尾 —— `if (!errors.note && draft.note.trim() === '' && (<条件>)) errors.note = '<message>'`。错误挂在**被要求的字段**上，所以红框和提示就落在备注输入框，而不是飘在工时上。
- 规格在生成阶段就查死：`when` 多一个算子、`all` 和 `any` 同时出现、组里只有一条、同组字段重复、把 `gt` 写到枚举上、`eq` / `in` 的值不在 options 里、`require` 出现在条件里、数字 / 日期漏了 `min` / `max`、文本字段写了 `min` / `max`、日期区间写成 `2026/12/01`、`min > max`、`message` 为空——全部 `✗` 报错，不生成半截代码。
- 用例自动长出来：`*.gen.test.ts` 的「表单校验」里每条规则多一条，生成器按规则树推出「刚好触发」和「刚好不触发」两组取值（`all` 要求每条都命中，`any` 只让第一条命中、其余压到边界值），断言「触发值报错 → 边界值不报 → 补上文字就通过」。数字 / 日期当 `require` 时这三个值换成「刚好掉出区间 / 区间端点 / 区间内」：`min - 1`、`min`、`2999-12-31` 这类。tickets 生成物因此到 63 条用例、customers 61 条（其中 4 条给多选筛选），全量 534。同一个 `require` 上挂多条规则时，只有第一条断言精确文案，后面的只断言「报了 / 不是这条」，否则前一条的文案会盖住后一条。
- 顺手修掉一个真 bug：Vue 端 `FormSection` 的数字输入把 TDesign `Input` 回传的 `number` 原样 emit，而草稿契约是 `string`，一点保存就 `draft.hours.trim is not a function`，整页被错误边界兜成「这一页没能渲染出来」。现在这一支统一 `String(value ?? '')`，与 React 侧的 `String(value)` 对齐。顺带把枚举选项的比较从 `options.includes` 改成按 `value` 取（spec 里 options 是对象，原来那条只对数字字段生效的路径没被发现）。

实测（`any`）：React `T-2`（P1、工时 3.5、备注空）→ 优先级改成 P0 保存 → 提示「P0 工单或工时超过 12 小时，要写清楚处理备注」，弹层不关；补一句备注再保存 → 通过，`GET /tickets/T-2` 回 `priority: "p0"` 与新备注。实测（`all`）：Vue `C-1002`（重点客户、额度 80 万、备注空）→ 等级改成战略客户保存 → 提示「战略客户额度到 50 万要补授信说明」；补授信说明后保存 → 回包 `level: "strategic"` 加新备注；再改回重点客户、清空备注 → 保存通过，回包 `level: "major", note: ""`（两个条件缺一个就不触发）。种子数据也改过：mock 里「P0 或工时 12」的工单自带备注，否则演示一打开就是个违规值。

实测（数字 / 日期）：React `T-1`（P0、6 小时）→ 工时改成 2 保存 → 提示「P0 工单至少排 3 小时」，弹层不关；把优先级改回 P1，红字还没保存就退回灰提示，再保存通过。Vue `T-3`（已完成、12-04）→ 日期面板挑到 2026-12-25 保存 → 提示「已完成的工单截止日期不能晚于 2026-12-20」；改回 12-20 提示立刻消失，保存通过。种子也按这两条规则自查过：P0 的工单工时都不低于 3（最低是 `T-14` 的 3.5），底层三条已完成工单的日期都在 12-20 之前。

日期面板在长表单里要挂对位置：`FormSection` 的 React 分支给 `DatePicker` 传 `popupProps={{ attach: 'body', zIndex: 6000 }}`，面板脱离弹层自己的滚动容器、层级抬到 `t-dialog__ctx`（2500）之上，不会被下面的字段压住或裁掉。顺手记一个验收坑：内置浏览器会把标签页的动画时间线冻在 0，TDesign 弹层的 CSS 进场动画停在第一帧（`opacity: 0`），AX 里读得到日期格、点上去却报「被 xx 元素挡住」；真实浏览器不受影响，自动化验收要先 `getAnimations().forEach((a) => a.finish())` 再点。

这轮把这句「真实浏览器不受影响」验掉了：playwright 起本机 Edge，打开「新建工单」点日期框，Vue 面板 `z-index: 5500`、React `6000`，都在 `t-dialog` 之上；1280×900 与 1280×600 两种视口下面板都完整落在视口内（矮视口自动翻到输入框上方，底边 549 < 600），`opacity` 是 1、没有动画残留，点 15 号写回 `2026-12-15`。这一条也进了冒烟脚本，见「端到端冒烟」。

顺带揪出一个真差异：生成物给日期字段的 `placeholder` 是空串，React 的 `DatePicker` 不像 Vue 那样把 `''` 当「没给」，于是同一份 spec 生成出来，Vue 是「请选择日期」、React 是空输入框。两端都改成 `field.placeholder || '请选择日期'`（`??` 漏空串正是这个坑），并各加一条用例把那句话钉住。

#### 组里套组：`any` 里再放一个 `all`

「已完成的工单，如果是 P1、或者排期不到 2 小时」——两个分支各自是两个条件同时成立，光用一层 `any` 说不清。`all` / `any` 的数组里可以直接再放一个组，spec 里就是这么写的：

```js
// tickets.spec.mjs
{
  when: {
    any: [
      { all: [{ field: 'status', eq: 'done' }, { field: 'priority', eq: 'p1' }] },
      { all: [{ field: 'status', eq: 'done' }, { field: 'hours', lte: 2 }] },
    ],
  },
  require: 'note',
  message: '已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注',
}
```

- 生成出来的还是一句 TS 表达式，括号跟着树走：`(draft.status === 'done' && draft.priority === 'p1') || (draft.status === 'done' && draft.hours.trim() !== '' && Number(draft.hours) <= 2)`。规则要挂到实际字段上，嵌套不改变「红字落在 `note` 输入框」这件事，仍然带 `!errors.note` 守卫，前面已报过的规则优先。
- 判重要放宽：原来组内用「全树叶子」判重复，`any` 下两个 `all` 分支各用一次 `priority` 会被当成写重直接 `✗`（`第 8 条 rules 的 when.any 里同一字段最多出现一次：priority`）。现在只对**本层直接叶子**判重——不同分支用同一个字段是互斥的两条路，本来就合法；真正的重复（同一层里同一个字段同一个算子出现两次）照样报错。
- 生成物用例的「触发值」也要跟着改：`any` 原来把每条分支的 patch 合并，后写的会盖掉先写的，本轮生成出来的触发草稿一度是 `priority: 'p0', hours: '10'`（等于根本不触发，和边界值一模一样）。现在 `any` 的命中值直接取第一条分支的 patch，其余分支不再动——`any` 只要一条成立就够了。tickets 这条规则的三个草稿因此是：触发 `{ status: 'done', priority: 'p1' }`、边界 `{ status: 'open', priority: 'p1', hours: '2' }`、补齐 `{ status: 'done', priority: 'p1', note: '…' }`。
- 这条规则不能随便挑条件：先试过「P1 且工时 ≥ 6，或 P2 且工时 ≥ 10」，结果 P2 那支会被既有的「工时 > 8 就得写备注」先命中，`!errors.note` 守卫让嵌套文案永远看不见。最后选「已完成 + P1 / 已完成 + 排期 ≤ 2」，既不与先前的三条 note 规则重叠，语义上也说得通。
- 手写用例 `packages/demo-domain/src/tickets-rules-nested.test.ts` 6 条：已完成 + P1、已完成 + P2 + 1 小时、已完成 + P2 + 2 小时（`lte` 端点）三条断言精确文案；已完成 + P2 + 3 小时、处理中 + P1 + 1 小时、已完成 + P1 + 备注已填三条断言 `undefined`。顺带发现 `tickets-rules-cross-entity.test.ts` 的底稿 `TICKET_CATALOG[3]`（`T-3004`：P1 / 已完成）现在会撞上新规则，改成 `TICKET_CATALOG[2]`（`T-3003`：P2 / 处理中 / 8 小时），跨实体规则才验得干净。

实测：React `T-2`（P1、工时 3.5、待处理）→ 改「已完成」点保存，处理备注下方出现「已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注」，弹层不关；再把优先级点成 P2，**未保存**红字就退回灰提示（第一条分支不成立，第二条也不成立）。Vue 端同一条记录点「已完成」+ 保存同样出现这句文案，改回「处理中」红字立即退回。

#### 条件落在别的业务上：`via` 指向关联记录

「战略客户的工单必须写交付风险」看的不是本表字段，而是 `customerId` 指向的那条客户的 `level`。`rules` 的条件多一种写法 `via`：

```js
// tickets.spec.mjs：经 customerId 看客户档案上的 level
{
  when: { via: 'customerId', field: 'level', eq: 'strategic' },
  require: 'note',
  message: '战略客户的工单要写清楚交付风险',
}
```

- `via` 可以是单选关联，也可以是多选关联。单选就是「看选中那一条」，多选要在 `when` 里补一个 `match`：`'any'` 是「抄送里任一位命中」，`'all'` 是「抄送的每一位都命中」，不写按 `'any'`；反过来单选字段写 `match` 会直接报错。`field` 必须真在这个目标业务的 spec 里、且有 `label`（报错文案靠它兜底）；算子规则与本地条件完全一致，`gt / gte / lt / lte` 只认数字列、`eq` / `in` 的枚举值要对得上，`notEmpty / empty` 不能用在枚举上。写错在生成阶段就 `✗`。
- 生成的条件还是一句 TS：单选是 `related.customerId?.[draft.customerId]?.['level'] === 'strategic'`，多选拼成 `Object.values(related.ccCustomerIds ?? {}).some((item) => item?.['level'] === 'strategic')`；`all` 多一层 `length > 0 && …every(...)`，抄送为空时 any / all 都不成立。「取不到的那条」在两侧都按不命中算，所以宁可漏报，不会凭空报错。`in` 走 `[...].includes(...)`、数字比较先挡空串。`validate<Entity>Draft` 因此多一个第三参 `related: <Entity>RelatedFacts = {}`（`Partial<Record<'customerId' | 'ccCustomerIds', Record<string, Record<string, string>>>>`，key 是关联字段名、里面是「记录编号 → 那条记录上的那几列」），不传就是「没有这些事实」，这条规则不判。
- 事实由**弹层自己取**：生成物里多一张 `RULE_RELATIONS`（`{ key, multiple, get: getCustomer, fields: ['level'] }`），保存前按当前草稿里的 id 调 `getCustomer(id)`，把列值 `String()` 进 `facts` 并按 `customerId:id` 缓存。多选字段的值本来就是逗号分隔的编号串，逐个取回来拼成「编号 → 列值」；一条都取不回来就整条跳过——本地不判，服务端仍会拦，422 会照常回填到字段上。
- 由此 `submit` / `submitSecondary` 变成 `async`，先 `await resolveRuleFacts(draft)` 再校验；点过保存之后每次改字段也走同一条异步重算，带请求序号（Vue 自增变量、React `useRef`），慢了半拍的旧结果不会覆盖新结果。级联、远程搜索都没有改动，事实不经过 ui-kit。
- 单测：生成物多两条（`fired / boundary / filled` 三份草稿，第二份直接传 `{ customerId: { 'C-1002': { level: 'major' } } }`）；多选那两条会造两份记录，`any` 的「不触发」是两份都不命中、`all` 的「不触发」是留一份命中，否则验不出 `.every` 真的在逐条判。另外补了两份手写用例：`tickets-rules-cross-entity.test.ts` 5 条（精确文案 / 非战略客户放行 / 备注写了不报 / 没传 facts 不判 / 记录上没有这一列不判）、`tickets-rules-multi-relation.test.ts` 6 条（任一命中 / 全普通放行 / 全战略时两条规则同时命中 / 混一位普通则 `all` 不成立 / 抄送为空都不判 / 只取回一条就按那一条判）。全量 534。

实测：React `T-4`（P1、工时 1、客户「南京恒晟建材集团」= 战略、备注已填）→ 清空处理备注点保存，红字「战略客户的工单要写清楚交付风险」，弹层不关；把客户改成「苏州蓝湾商贸」（major），**还没保存红字就消失**（改字段即重算），再保存通过、`GET /tickets/T-4` 回 `customerId: "C-1002"`。Vue 端同一条记录走一遍结果一致（切客户后提示退回「多行文本，可不填」，保存后回包换成 `C-1002`）。种子数据同步改过：战略客户的工单（`T-1` / `T-4` / `T-7` / `T-10` / `T-13`）本来就带备注，避免演示一打开先看到一条违规值。

实测（多选）：Vue `T-2`（备注空、截止日期 12-03）→ 清空「客户」，抄送只留「徐州云仓」（战略）、截止日期挑到 2026-12-25 → 点保存，备注下出现「抄送了战略客户，要写清楚对客户的交代」、截止日期下出现「抄送的客户全是战略客户，截止日期不能晚于 2026-12-15」，弹层不关；再补一位「上海远洲」（普通），截止日期那行**未保存就退回灰提示**（`all` 不成立了），备注红字仍在（`any` 仍成立）；把「徐州云仓」移掉，备注红字也退回灰提示，保存通过——回包里客户是空的、抄送是 `C-1006`、更新时间换成今天。React 端同一条记录先验 `any`（红字随抄送增减即时出现/消失），再验 `all`：抄送只剩「徐州云仓」（战略）+ 截止日期 2026-12-25 → 保存时两处同时红，点掉这位客户两处同时退回灰提示，保存通过——`GET /tickets/T-2` 回 `ccCustomerIds: ""`、`dueAt: "2026-12-25"`。种子也按这两条查过：带抄送的 `T-1` / `T-4` / `T-7` / `T-10` / `T-13` 抄送的都是战略客户，备注本来就有、截止日期都在 12-15 之前。

同一条记录顺手验了日期落库：React 把截止日期从 12-25 改到 2026-12-22、保存后列表行跟着变、`GET /tickets/T-2` 也是 `2026-12-22`；Vue 再改成 2026-12-18 同样保存成功。这一步之前是假会成功的——假后端没收日期字段，`PUT` 把 `dueAt` 丢了，前端拿到回包仍是旧值，页面上看不出错。

#### 唯一键这种只有服务端知道的事：422 逐字段回填

客户端校验能挡住长度、必填和「列表里已有的名字」，但「此刻数据库里有没有人抢先用了这个名字」只有服务端知道。所以写接口回 422 时，错误要能落在具体输入框上，而不是笼统弹一句「保存失败」：

- mock 给集合加了 `uniqueFields: ['title']`（customers 是 `name`）与 `labels`，`POST` 与 `PUT / PATCH` 命中重复就回 `422 { message, errors: { title: '工单标题「…」已经有人在用了' } }`；文案里的字段名取自 `labels`，没有就退回字段 key。
- `shared/http.ts` 新增 `readFieldErrors(body)`：认 `{ errors: { 字段: 文案 } }`、`{ fields: { … } }`、`{ errors: [{ field, message }] }` 三种形状，键与文案都 trim，空串、非字符串、整体字符串错误全部丢弃；认不出来返回 `{}`，界面退回整体提示。生成物 store 用它把 422 拆成字段错误。
- store 的 snapshot 多一个 `fieldErrors`：`failWrite` 里只有 `status === 422` 才解析，别的错误一律清空；`okWrite` 清零，成功写之后弹层不会挂着上一次的红字。
- 弹层新增可选 prop `fieldErrors`（默认 `{}`）：`shown = attempted ? { ...serverErrors, ...errors } : {}`，本地错误优先、服务端错误补位；改某个字段就把它记进 dismissed，服务端那条立即消失，不用等下一次保存。**每次点保存又会把 dismissed 清空**——不这么做的话，「先改字段、服务端后回错误」的顺序会让刚回来的错误被记成「已撤掉」，实测就是卡在这里。
- 详情页没有 store，自己留一份 `saveFieldErrors`：打开编辑、关闭弹层、每次保存开始都清空，catch 里只有 422 才填。有字段级错误时顶部不再显示「PUT … 失败：HTTP 422」，同一件事不说两遍。
- 单测加一条 `readFieldErrors`（两种形状 + trim + 非字符串与空值丢弃），总数 532。

实测（React 列表）：`T-1` 编辑框里填一个还没人用的标题，先在别处用 REST 建一条同名记录（列表里的名字还没刷新，客户端校验放行）→ 点保存，标题输入框下面出现「工单标题「…」已经有人在用了」、弹层不关、顶部没有笼统报错；把标题改掉，红字立刻变回灰提示。Vue 列表用 customers 走一遍同样的流程（`name` 唯一），4 个界面（列表 / 详情 × Vue / React）都验过；详情页那次错误同样只落在标题框上。

一次生成八类文件，**每类都分两层**：生成物叫 `*.gen.*`（只读，重跑时整体替换），手写层叫原名（只在缺失时创建，之后永不覆盖）：

1. `packages/demo-domain/src/<key>.gen.ts`：实体类型、选项与文案、筛选匹配、分页、状态机 store（含 `add/update/remove/names/refresh`）、草稿与校验规则 —— 两端唯一的业务真相。手写层 `<key>.ts` 默认一行 `export * from './<key>.gen'`。
2. `packages/demo-domain/src/<key>-api.gen.ts`：`<ENTITY>_API_PATH`、`to<Entity>Item()` 容错映射、`fetch<Entity>s()`、`get<Entity>(id)`（没配后端从样例里找，配了走 `GET /<path>/:id`，404 退化成 `null`）。手写层 `<key>-api.ts` 同样是转发。
3. `packages/demo-domain/src/<key>-store.gen.ts`：单例，`hasApiBackend() ? fetch<Entity>s : undefined` 决定走接口还是走样例。手写层 `<key>-store.ts` 转发。
4. `packages/demo-domain/src/<key>.gen.test.ts`：筛选、汇总、编号、状态机增删改、订阅、校验（含数字 / 日期字段与跨字段 `rules`）、接口回包映射、按编号取单条、URL 状态与排序共 50～57 条用例（含远端分页状态机、多列排序、跨字段与跨实体规则），生成即可跑；测的是生成物本身。
5. `packages/demo-domain/src/<key>.messages.gen.ts`：业务文案表（`MessagePack`，键 `<key>.title` 这类），中文取 spec、英文取 `spec.i18n.enUS`，由 app 用 `registerMessages` 登记 —— 页面里的 `t('tickets.title')` 查的就是它。
6. `apps/vue/src/pages/<Name>Page.gen.vue` 与 `apps/react/src/pages/<Name>Page.gen.tsx`：`ListPage` 声明列 / 筛选 / 操作 / 批量操作 / 排序 + `#toolbar` 里的「新建」与「导出 CSV」+ `FormSection` 新建/编辑共用弹层，约 891 / 924 行（含关联字段的候选项加载与远程搜索、多选关联、行点击跳转、勾选状态、导出全量与 URL 状态双向同步）。手写层页面是一个几行的壳：Vue 里 `<Gen />`，React 里 `export { default } from './<Name>Page.gen'`。
7. `apps/vue/src/pages/<Entity>DetailPage.gen.vue` 与 `apps/react/src/pages/<Entity>DetailPage.gen.tsx`：只读详情（325 / 327 行），`get<Entity>(id)` + loading / ready / missing / error 四态，字段全部由 spec 推导。手写层同样转发。
8. 路由登记：`demo-domain` 的 `ROUTES`、两端 `router` 的 import 与页面映射，各插一行；详情页另插 `gen:feature detail imports` / `detail routes` 两处。登记指向手写层文件名，路由不用跟着生成物改名。

注入靠标记行（`// gen:feature routes`、`imports`、`pages`、`exports`、`detail imports`、`detail routes`）。判重用语义判据而不是整行字面量——prettier 会把长路由折成多行，字面量比对会失配，早先每重跑一次就多一对重复路由，现在按 `name: '<key>-detail'` 判，重跑只补缺的。

**扩展点**：生成页留了 props，手写层不用复制页面就能加东西——列表 `extraColumns` / `extraActions`，详情 `extraFields`。合并后一起进 `ListPage`，导出的 CSV 也跟着走同一组列，页面、表头、文件三处不会对不上。`apps/vue/src/pages/TicketsPage.vue` 里就是一个真例子：生成物一行没改，手写层传了一列「工时档」。

**`key` 必须全局唯一**：列设置按 key 记显隐、顺序与列宽，加进来的列若和 spec 字段重名（比如也叫 `note`），勾掉一列会一起消失、顺序表还会少一项。之前示例就踩过这个坑，现在是 `workload`：

```ts
// 手写层（Vue 用 :extra-columns，React 用 extraColumns={...}）
const extraColumns: ListColumn<TicketItem>[] = [
  { key: 'workload', label: '工时档', text: (row) => (row.hours >= 8 ? '重' : '轻') },
];
```

**为什么这么分**：生成物不可改、手写层可改。改规则就覆盖生成物里的同名导出（`export * from './<key>.gen'` 之上再 `export function validate<Entity>Draft(...)`，本地导出优先）；改视图就在手写层页面里换实现或包一层（标题、额外按钮、埋点、加列）。重跑 `gen:feature` 只会替换 `.gen.*`，手写层原样保留，不再需要「先删掉八个文件」这种会连自定义一起删光的操作。

当前 `tickets` 就是生成的成品：导航里多一个「工单」，两端走同一套筛选 / 分页 / 校验 / 增删改，改规则在手写层 `tickets.ts`，后端地址改 `tickets-api.ts` 里的 `TICKET_API_PATH`。要换一套业务，复制 spec 改字段重跑即可；不需要了就删掉 `.gen.*` 八个文件、手写层七个文件 + 四行登记。

### 第二个业务：零改生成器能走多远

`tickets` 是照着生成器写的 spec，天然避开了它不支持的东西。为了验证泛化，又写了 `scripts/features/customers.spec.mjs`（客户档案：名称 / 负责人 / 客户等级 / 合作状态 / 授信额度 / 签约日期 / 合作备注，两个枚举 + 数字 + 日期 + 多行文本），**生成器一行没改**，`gen:feature` 直接产出：

- 领域模块 591 行、`-api` / `-store` 各一份、22 条单测，`typecheck` 与 `npm test` 当场绿；
- 两端 `CustomersPage`（323 / 323 行同构），导航里自动多出「客户」，路由、权限常量（`customers:write`）、列对齐、日期选择器、多行备注全部到位；
- `admin` 能建能删、`viewer` 只有只读权限（假后端对写请求直接 403，前端按钮也已经藏掉）。

结论：**spec 表达不了「关系、`rules` 之外的联动、库存/余额这类实时状态」时，换业务才需要动代码；只换字段与规则，就只是换一份 spec**。唯一键已经走通：spec 的 `labels` + mock 的 `uniqueFields`，服务端 422 的结果按字段回填到输入框（见「422 逐字段回填」）。

这一步暴露的真实缺口只有一个，而且不在生成器：假后端当时把 `tickets` 写死了，`/customers` 直接 404。现在已经按「集合」重构成多实体（见「接真后端」一节的 `collections`），加实体只加配置。

随后工单加了一列 `customerId: relation → customers`，把「两张业务表之间的外键」也补上了：列表显示客户名称、表单是下拉、没有客户读权限时降级成编号。

### 详情页：看清这一条 + 行点击跳转

关联字段补完之后，列表点一行还是没反应——「看到这条」和「看清这条」是两件事。于是补了这块详情视图（一开始是只读，后来加了编辑入口，见本节末尾）：

- `ui-kit` 新增 `DetailPage`（Vue / React 各一份实现，props 契约同样只写在 `contract.ts`）：标题区 + 返回按钮，下面按 loading / error / missing / ready 四态切；ready 时把 `fields` 铺成两列 `<dl>` 网格，`tag` 渲染成状态标签，`wide` 的字段（多行备注）占满整行。
- 列表页加了 `rowClickable` + `onRowClick` / `rowClick`：只有声明了才可点（`<tr>` 加 `is-clickable`，光标与 hover 底色跟着变），点的仍然是行数据本身，操作列的 `@click.stop` 让「编辑 / 删除」不会顺带跳走。
- 生成器新增 `get<Entity>(id)`、`detailFieldEntries()` 与两端详情页模板：编号、各字段（数字 `toLocaleString`、枚举走文案、关联字段走占位名）、更新时间；状态字段同时给出标签主题。关联字段的名称沿用列表页那套降级：没读权限就显示编号，不发请求。
- 假后端补了 `GET /<集合>/:id`：回单条，找不到仍走原来的 404 —— 详情页据此落到「不存在」。

跑起来的样子：列表点行 → `/tickets/:id` → 真后端拿一条 → 字段铺开；手改 URL 成 `T-NOPE` 是「没有这条记录」，把 mock 停掉则是 error 态加「返回列表」。两端都验证过：`GET /api/tickets/T-1` 回 200、`/api/tickets/NOPE` 回 404。

详情页现在也能改：列表的「修改」和详情的「编辑」共用一个生成的 `<Entity>FormDialog`（`apps/{vue,react}/src/components/gen/`），字段、校验、错误文案只有一份，页面只负责「什么时候打开、保存成功之后干什么」。`DetailPage` 因此多了 `actionLabel` / `onAction`（Vue 是 `action` 事件），不声明就不显示按钮。

代价：`get<Entity>(id)` 两端各一次往返，没有缓存也没有预取；编辑保存后重新拉这一条，不做乐观更新。

### 详情页「返回列表」带着筛选回去

从筛选后的列表点进详情，再点「返回列表」，原来会回到干净的 `/tickets`：筛选、页码、排序全丢，得重新点一遍。列表状态既然已经进了 URL，这件事就只剩把地址带过去：

- 列表点行时把当前地址塞进 query：Vue 用 `route.fullPath`，React 拼 `/tickets?` + 当前查询串，详情 URL 变成 `/tickets/T-1?from=%2Ftickets%3Fkeyword%3D%E5%8A%A0%E6%80%A5%26page%3D2`。
- 详情页的「返回」不直接 `push('/tickets')`，而是先过 `safeBackTarget(from, '/tickets')`（`packages/shared/src/nav.ts`）：只认指回同一个列表的地址；外站、`//evil.com`、前缀相同的 `/tickets-other`、`/tickets/1`、数组参数一律回落到列表首页。`from` 是 URL 参数，谁都能改，不能拿它当跳板。
- 3 条用例覆盖：带 query 原样回、缺省与非字符串回落、外站与同前缀路由不认。四道门禁与 `build:all` 全绿（389 用例），两端列表与详情模块 dev 下均 `200`。

边界：`from` 只在点行时带上；直接粘详情链接进来，「返回列表」就是列表首页（没有来源可回）；浏览器自己的后退键仍走历史栈，不受这里影响。

### 批量操作与导出

单条删够了之后，真正的日常是「这批都不要了」和「导出来发给财务」。这两件事的共同点是「先说清操作对象」，所以先补多选：

- `ListPage` 多了 `selectable` / `selectedKeys` / `batchActions`：首列出现勾选框，表头那个是**本页全选**（已选一部分时是半选态），并**不动其它页已选的键**——翻页之后选择还在，这是「跨页选一批」的前提。
- 选中之后表格上方浮出一条批量栏：「已选 N 条」+ 声明的批量按钮 + 清空。按钮回传 `key`、本页命中的行，以及**全量选中主键**（跨页选的也在里面），带 `confirm` 的走二次确认（文案按全量条数）。
- 页面侧只加一段状态：`selectedKeys`（受控）、`batchActions`（按写权限给不给）、`onBatchAction`（按主键一次批量删除，成功后清空选择）。跨页攒下的勾选一起删得掉，因为删的是主键而不是「眼前这几行」；反过来，**改筛选 / 重置会清空选择**——选中的行已经不在结果里，留着只会删错人；单条删除成功后把那条从选择里摘掉，批量栏条数才和实际一致。
- 导出不新增任何业务代码：**表头就是列定义的 `label`，取值就是列的 `text` / `tag`**。导出的是**当前筛选下的全部**——`store.exportRows()` 本地直接筛、远端按 100 条翻页拉全，上限 2000 条（到顶时工具栏提示收窄筛选）；勾了行就只导选中的那几条。`shared` 新增 `toCsv`（RFC 4180 转义）+ `downloadCsv`（加 UTF-8 BOM，Excel 打开中文不乱码），`csvStamp()` 拼文件名日期。

写权限照旧管到底：`viewer` 看不到批量栏（`batchActions` 为空），也看不到单行「删除」；`admin` 单条删除发 `DELETE /api/tickets/:id`，批量删除发 `DELETE /api/tickets` + `{ ids }`，失败时列表保留旧数据并显示错误。实测：14 条 → 批量删 2 条（列表里 1 条是不存在的编号）→ `{"deleted":2,"missing":1}`，再查 `total` 变 12，`viewer` 发同一个请求是 `403`，重启 mock 回到种子。

代价：导出走的是「逐页拉全」而不是后端一次性导出，2000 条封顶，更大的量得让服务端出文件（下一轮「服务端导出」已补上 `GET /<集合>/export`）；批量删除是**一次请求**，但后端没实现这个接口（404）时 store 会静默退回逐条删除——能力在，性能回退，界面不报错。没有事务语义：批量接口里部分编号不存在时只体现在 `missing` 计数上，已删的不会回滚。结构性缺口只剩**跨字段联动与唯一键之外的业务校验**（关联字段的级联这轮已补）。

### 列表状态进 URL

筛完想发给同事、刷新后想留在第 3 页、按后退想回上一个筛选——三件事是同一个需求：列表状态得有个可寻址的落点。

- 生成的领域模块多了四个导出：`<Entity>UrlState`（筛选 + `page`）、`read<Entity>UrlState(query)`、`to<Entity>UrlQuery(state)`、`to<Entity>UrlSearch(state)`。读的时候关键字去首尾空白，枚举只认 `<ENTITY>_<FIELD>_FILTER_OPTIONS` 里的值，非法值回「全部」，页码不是正整数回 1——手改坏链接不会把页面带进不存在的组合。写的时候只写非默认值：默认视图的地址栏就是干净的 `/tickets`，筛了才出现 `?priority=p0&page=3`。
- `to<Entity>UrlSearch` 按键排序后拼 `encodeURIComponent(k)=encodeURIComponent(v)`，两端都用它判断「URL 与 store 是否一致」。键顺序不同不算变化，否则会写 URL → 触发还原 → 再写 URL 地转圈。
- store 新增 `restore(state)`：一次设定筛选与页码；远端模式直接重新 `load()`，而且**不发 `change`**——`build()` 那时还拿着旧的 `total`，会把刚还原的第 3 页夹回第 1 页；本地模式 `emit()`。`build()` 的夹页也加了同一条守卫：`status === 'loading'` 时不夹。
- 两端语义一致、写法各随框架：Vue 在 `setup` 里 `store.restore(read...(route.query))`，`watch(snapshot)` 写回 URL，`watch(() => route.query)` 处理前进后退；React 用 `useSearchParams`，两个 `useEffect` 一进一出。写回一律 `replace`——每敲一个字都进历史，后退键就废了。
- 地址栏成了唯一入口，页面就不再自己 `onMounted(refresh())`：首屏加载由 `restore` 负责，少一次重复请求。

实测（两端 dev 都在跑）：`/tickets?keyword=导出&page=2` 打开即带筛选与页码；改筛选地址栏跟着变、刷新不丢；后退回到上一个筛选；手改成 `priority=zzz&page=-1` 回落到「全部 + 第 1 页」。领域侧 3 条用例覆盖「读非法值回默认」「写默认值省参数、顺序无关还原」「restore 一次还原筛选与页码」。

边界：URL 里放筛选、关键字、页码，排序在下一节补进来；列设置（显隐 / 顺序 / 列宽）是后来补的，见对应小节；详情页「返回列表」当时仍是 `push('/tickets')`，这一块随后补上了（见「详情页带回筛选」一节）。

### 视图：把眼前这一屏存下来，跟着账号走

筛出「合作中 + 已暂停」、按工时降序、再藏两列——这屏明天还得再看一遍。链接能分享，但没人愿意收藏一串 `?status=active%2Cpa…`。视图就是给这串东西起个名，存在账号上：

- 一条视图平时只有三样东西：`id`、`name`、`search`（一段查询串），第四个键 `pinned` 是可选的，缺省就是没置顶。存的时候把 `page` 去掉并按 key 排序，所以「同一组条件翻到第 3 页」仍然算同一条视图；套用它就从第 1 页看起。
- 生成器在领域包里加了七个导出：`<Entity>View` 类型、`parse<Entity>Views(raw)`（不是数组 / 条目不成形 / 名字为空或超过 30 字一律丢掉，`id` 缺失用名字兜底，重复 id 只留第一条，上限 20 条）、`upsert<Entity>View(views, view)`（同 id 覆盖并挪到最前）、`remove<Entity>View(views, id)`、`rename<Entity>View(views, id, name)`（只换名字不动顺序；空名、超 30、撞上别人名字、找不到 id 都原样返回）、`move<Entity>View(views, id, offset)`（`-1` 上移、`+1` 下移，只和邻居换位置；到边界、跨过置顶线（两边 `pinned` 不同）、`offset` 为 0 或找不到 id 都原样返回）、`pin<Entity>View(views, id, pinned)`（置顶的整段排到最前、组内保持原有先后；找不到 id 或状态没变就返回副本），以及 `describe<Entity>Filter(filter)`——默认名由筛选拼出来：`搜索“云仓”`、`战略客户`、`合作中、已暂停`，用 `·` 连接，什么都没筛就是「全部客户」。
- 名字不是死的：点「存为视图」先出一行内联输入，默认名已经填好，想改就改（回车或「保存」提交）；已存的那条点「重命名」同样出输入框，预填当前名。空名提示「名字不能为空」，超过 30 字提示「名字最多 30 字」，改名撞上别人提示「已有同名视图」——三条都在组件里就地拦，不用等接口。存视图时和旧名相同不算冲突，页面按名字找到旧 id 覆盖，所以「同一屏再存一次」只是更新，不会多出一条。
- 顺序也是数据：选中一条后「上移」「下移」各挪一位，到第一条 / 最后一条自动变灰，组件按 `activeId` 在 `views` 里的下标算边界，页面只负责把新数组写回账号。改完顺序、存完新视图都会重新拉一遍下拉，但不会动业务数据。
- 常用的那两三条要一直在最上面：「置顶」把当前视图整条提到最前，按钮文案按当前是否置顶翻成「置顶」/「取消置顶」，下拉里置顶的那条带「置顶 · 」前缀，顺序和标记都写回同一份偏好。置顶段内部仍按原来的先后排，取消置顶就回到未置顶段的原位次；「上移」「下移」遇到置顶线直接不动——手工挪位不会把置顶的挤下去，也不用担心把置顶的挪进普通段。存同一屏的新视图不会抢走置顶，`upsert` 沿用旧条目的 `pinned`。
- 偏好键是 `views:<集合 key>`（`views:customers` / `views:tickets`），版本 1，走已有的 `/me/preferences`：跟着登录账号走，换台机器也在。
- ui-kit 多一个组件 `SavedViews`（第 13 个）：`views` / `activeId` / `defaultName` / `hint` / `pinLabel` / `unpinLabel` + `apply` / `save(name)` / `rename(id, name)` / `pin(id, pinned)` / `move(id, offset)` / `remove` 六个事件。没有视图时不给下拉，只有当前链接正好等于某条视图才会高亮，也只有高亮时才允许改名、挪位和删。
- 页面侧只做四件事：挂载时拉一次偏好、把 `upsert` / `rename` / `pin` / `move` 的结果写回远端、套用时换成那条链接（筛选、排序、列设置一起回来，因为它们本来就在 URL 里）、删除时只摘掉本账号的这一份。`saveView(name?)` 收到组件传来的名字就用它，没收到才回退到 `describe<Entity>Filter`；Vue 侧 store 不是响应式的，默认名用 `ref` + `watch(currentSearch)` 重算，否则会出现「已经清空筛选、输入框还填着上一组」的过期值。

实测（React 5190）：`/customers` 点「合作中」+「已暂停」→ 按「存为视图」→ 输入框预填「合作中、已暂停」，改成「重点客户视图」保存 → 下拉出现该名字、提示「视图已同步到账号」；`GET /api/me/preferences/views:customers` 回 `{ version: 1, value: [{ id: "view-…", name: "重点客户视图", search: "status=active%2Cpaused" }] }`。接着点「重命名」→ 输入框预填当前名，改成「在营与暂停客户」→ 偏好里同一个 `id` 换了名字。Vue 5180 刷新后下拉直接出现 React 存的那条（同一账号），再改名成「双端同一条」，偏好仍是那个 `id`。回 Vue 清空筛选（6 条）存第二条「全部客户」：新条目排在最前、选中第一条时「上移」是灰的、「下移」可点；点「下移」后 `views:customers` 的两条顺序对调，边界按钮也跟着换（上移亮、下移灰）。React 刷新后看到同一顺序，套用「全部客户」再点「上移」，偏好又换回「全部客户」在前。点「删除视图」→ 偏好变成 `value: []`、下拉收起、删除按钮变灰。

实测（置顶，两端 dev + 假后端都在跑，同一账号）：Vue 5180 在 `/customers` 存了「在营客户」「待签约客户」「全量客户」三条（新建的排最前），选中「在营客户」点「置顶」→ 下拉变成「置顶 · 在营客户」、按钮翻成「取消置顶」、「上移」变灰，`GET /api/me/preferences/views:customers` 回 `[{ name: "在营客户", pinned: true }, { name: "待签约客户", pinned: false }, { name: "全量客户", pinned: false }]`；再点「取消置顶」→ 标记回到 `pinned: false`，按钮与下拉文案一起还原，顺序也回到没置顶时的先后。React 5190（同一账号）打开 `/customers` 直接看到「置顶 · 在营客户」与「取消置顶」，点取消 → 偏好里 `pinned` 变 `false`、顺序回到三条的原始先后；再点一次置顶 → 又回到 `pinned: true` 且排最前，两端写的是同一份偏好。置顶线也真的拦得住：Vue 打开 `/customers?status=pending`（选中「待签约客户」，排在置顶的「在营客户」之后）点「上移」→ 服务端顺序一字未变（只多了一次同内容的写回）。单测：ui-kit 两端各 +2（置顶按钮文案随当前视图翻转、点击回传 `(id, true)` / `(id, false)`；下拉里置顶项带「置顶 · 」前缀）、生成物每条业务 +2（置顶排到最前且组内保序、取消回原位、幂等、不存在 id 原样返回；上移下移都不跨置顶线），全量 584。

边界：名字可以改、顺序可以挪（上移 / 下移，到边界就灰；跨置顶线不动；还不能拖拽）；名字最长 30 字、改名不能撞上同账号里的其他视图（存视图同名则覆盖）；视图跟着账号，没后端 / 没登录时只活在当前页面（写失败会提示「视图这次只存在本页，未同步到账号」）；视图不带页码，但套用会覆盖当前 URL 上的筛选、排序与列设置；删除没有二次确认——它删的只是自己存的那条查询串，业务数据一条没动。

### 列表排序：点表头，跟 URL 走

排序不能是「前端把这一页重排」——远端模式下那只会把第 2 页里的五条按大小摆一遍，翻页就露馅。所以排序和筛选、页码同级，是**查询参数**：

- 领域层新增 `<Entity>SortKey` / `<Entity>SortOrder` / `<Entity>Sort` 与 `sort<Entity>s()`（当时只收单项，现已扩成数组，见「多列排序」）：数字按大小，其余按中文本地化比较（`zh-Hans-CN`），空值永远沉底，同值用编号兜底保证稳定。本地模式在**分页前**排；远端模式把 `sort` / `order` 拼进查询串（`to<Entity>Query`），mock 也按同一套规则在切页前排。
- store 加 `setSort(key)`：同一列 升序 → 降序 → 取消，换一列从升序开始，排序变化回到第 1 页。`restore` 连排序一起还原，`reset` 清回原序。
- ui-kit 的 `ListPage` 加 `sortKey` / `sortOrder` 与 `onSortChange(key)`，列定义加 `sortable`：表头变成按钮，`th` 带 `aria-sort`，箭头 ▲/▼，未排序列是淡的 ↕。组件只回传列 key，循环规则留在领域层——两端不会各写一份。
- URL 状态扩到 `sort` / `order`，仍然只写非默认值：`/tickets?sort=hours&order=desc&page=2` 刷新、分享、后退都复现同一屏；写回照旧 `replace`。

实测：`sort=hours&order=asc` 第一页 `1,1,2`、第二页 `2,3.5,3.5`（全局有序，不是每页内部排）；`desc` 首屏 `12,12,8`；`sort=title` 按中文顺序；手改 `sort=nope&order=sideways` 回落成不排序。领域侧 3 条新用例覆盖表头循环、本地排序与导出跟随排序，ui-kit 两端各 2 条覆盖表头事件与 `aria-sort`。

边界：这一轮只做单列（多列见下一节「多列排序」）；比较规则只有「数字 / 本地化文本」两档——日期按 `YYYY-MM-DD` 字符串比（等价于时间序），枚举按原始值而不是中文文案；后端必须认 `sort` / `order`，不认就退回数据源原序而箭头照亮，这一点没有额外提示。

### 列表列设置：藏起来的不渲染，顺序可调、宽度可拖

字段一多，表就宽到要横向拖；可每个人关心的就那么几列、还想按自己的习惯排。列设置做成「勾掉即不渲染 + 上下移调顺序」，状态记在本机：

- `contract.ts` 加 `hiddenColumns`、`columnOrder`（受控）与 `onColumnToggle(key)`、`onColumnMove(key, ±1)`；两端 `ListPage` 都先算 `visibleColumns`，表头与单元格一起按它遍历——藏起来的列不占宽度，也不出现在 DOM 里。顺序表里声明过的列排前面，**新加的列自动跟在末尾**，不用等用户重排。
- 面板是原生 `<details>`（不进 portal、不弹层），`summary` 写「列设置 · 可见/总数」，每行一个 `Checkbox` + ↑/↓。**只剩一列时那一列不能再取消**，否则就是一张空表，看起来像坏了；第一列的上移、最后一列的下移置灰。
- 调序换的是「看得见的邻居」：藏起来的列不参与排序，否则点了箭头画面不动、顺序却在后台变了。页面侧只做一次相邻交换再落盘。
- 列宽：表头右缘一条 6px 的把手，按住横向拖。拖动过程只在本组件里预览（`colgroup` 与表头同步变），松手才把最终像素回传页面落盘——拖一次写一次存储没必要。宽度夹在 64–640px，免得拖成一条缝点不回来。
- 页面侧只管状态：`hiddenColumns` / `columnOrder` / `columnWidths` 从本机存储读（键 `tds-columns:<key>`、`tds-column-order:<key>`、`tds-col-widths:<key>`，都带版本号与类型校验，脏数据当没存），改动后写回。刷新、关掉浏览器再开，显隐、顺序与宽度都还在。
- 导出跟着可见列走：表头与取值都换成 `visibleColumns`，顺序也跟屏幕一致。**藏起来又出现在 CSV 里**，用户会以为导错了表。

实测：ui-kit 两端各 6 条用例（藏一列后表头只剩两列且标题 `2/3`；勾选回传列 key、只剩一列时该列 `disabled`；`columnOrder` 决定表头顺序、没进顺序表的列保持原序；上移/下移回传 `key` 与方向、两端按钮置灰；`columnWidths` 同时落到 `colgroup` 与表头；拖动中即时预览、松手才回传一次宽度）；`tickets` / `customers` 各重生成一遍，四道门禁与 `build:all` 全绿（393 用例），两端 dev 模块 `200`。

边界：列顺序与列宽按业务整体记（后来升级成「跟账号同步」，见「列设置跟着账号走」）；链接里带 `hide` / `cols` / `widths` 时以链接为准（见下一节「列设置进 URL」），没带才用本机（或账号上的）记录；列宽夹在 64–640px，拖不出两位数以下的缝；「导出只导可见列（并按可见顺序）」是本轮口径，若业务上要求「导出全字段」需要再改。

### 服务端导出：筛选与排序交给后端，一次拿全量

「导出当前筛选全部」之前是前端逐页拉全，**2000 条封顶**——筛选条件一宽就截断，提示语只能让用户收窄范围。真到财务要全量时，这个上限不该存在于浏览器里：

- 假后端加 `GET /<集合>/export`：复用列表同一套 `filterRows` / `sortRows`，**不分页**，回 `{ rows, total }`。筛选口径与列表完全一致，不会出现「屏幕上 6 条、文件里 7 条」。
- 生成器给领域包加两个类型：`<Entity>ExportQuery`（`Omit<Query, 'page' | 'pageSize'>`）与 `<Entity>ExportSource`；`create<Entity>ListStore` 第 5 个参数就是它。`exportRows()` 优先走 `exportSource`，把当前筛选与排序原样传过去，拿到什么就返回什么——不再二次筛选，也不再受前端上限约束。
- 没注入 `exportSource` 时行为不变：本地模式直接筛内存，远端模式仍按 100 条翻页拉全并受 2000 条保护。也就是说**旧业务不接线也能跑，接了才解锁大导出**。
- `-api.gen.ts` 多一个 `export<Entity>s(query)`：查询参数里删掉 `page` / `pageSize`，打到 `${<ENTITY>_API_PATH}/export`，回包按 `readRows` + `to<Entity>Item` 映射。单例在 `hasApiBackend()` 为真时把它作为第 5 参传进去。
- 页面不用改：仍是 `store.exportRows()` + 列定义拼 CSV，**表头、列序、可见列与屏幕保持一致**；只有「超过 2000 条只导前 2000 条」的提示改成仅在本地兜底时出现——服务端导出没有这个上限，不该吓唬用户。
- 未登录仍 `401`、只读账号 `GET` 可用：导出是读操作，权限口径跟列表一样。

实测：`GET /api/tickets/export` 回 14 条全量；`?status=open&sort=hours&order=desc` 回 6 条且首条 `hours=12`（排序在分页之前生效）；无 token `401`；单测新增 2 条（`exportSource` 被调用一次、带筛选与排序、不带 `page`/`pageSize`；本地全量导出仍按筛选走）；`tickets` / `customers` 各重生成一遍，四道门禁与 `build:all` 全绿（395 用例），两端 dev 模块 `200`。

边界：服务端导出的产物仍是**前端拼的 CSV**，后端只给行；要「后端直接出文件（含中文表头）」得另定字段标签协议，且列设置就得跟着传到后端。导出仍是同步请求，几十万行会顶到网关超时——那种量级要改成异步任务 + 下载链接。

### 导出的表格别让 Excel 当公式跑

备注里写 `=1+1` 只是字面样，但 Excel / WPS 打开 CSV 时，`=`、`+`、`-`、`@` 开头的格子会被当公式执行：轻则显示成错误值，重则通过外连或老式 DDE 直接动手。CSV 本身是纯文本，导出时得先把这些格子标成文本。

- `toCsv` 里加一步 `askText`：以 `= + - @ 制表符 回车` 开头的格子前面补一个单引号（Excel 认这个前缀是「按文本读」），再做原来的引号转义。顺序不能反——先补前缀再决定要不要包双引号。
- 只挡行首：`a=b` 里的等号不动，`=/api` 这种以等号开头的会补前缀；空格开头的 `  =` 不算（Excel 不当公式）。
- 下载路径不变：`downloadCsv` 仍旧加 UTF-8 BOM，中文表头不乱码。
- shared 单测 +3 条（四种前缀都补引号；带逗号的 `=HYPERLINK(...)` 先补前缀再正确转义；普通文本与中间位置的 `=` 不动）。

实测：把 `C-1001` 的合作备注改成 `=1+1，别当公式`，React 端客户列表点「导出 CSV」，落到 `Downloads/customers-20261204.csv`——首三字节 `EF BB BF`（BOM），首行中文表头正常，该格是 `'=1+1，别当公式`，后面几行照旧。

边界：这只是「导出时按文本读」，管不到已经存进后端的原文；对方把 CSV 另存成 `.xlsx` 或再粘进单元格照样会重新触发公式解析——真正彻底得在后端就禁掉这些前缀，或者导出成 `.xlsx`（单元格显式标成文本）。数值列仍以字符串写进 CSV，千分位与小数精度得靠查看器自己的格式。

### 服务端出文件：列设置与中文表头一起交给后端

上一节的服务端导出只解决了「行」：表头、列序、枚举中文、公式前缀、引号转义仍是页面在拼。列设置一变，页面就得重新拼一遍；换一个客户端（小程序、报表机器人）要同样的文件，等于把这套拼法再抄一份。这轮把「拼」也交出去：

- 协议：`GET /<集合>/export?columns=key%3A标签,key%3A标签[&ids=T-1,T-2]`——key 与标签各自 `encodeURIComponent`，所以标签里带逗号、冒号、引号都不会把分隔符当成内容。给了 `columns` 就回 `text/csv; charset=utf-8`（**不带 BOM**，BOM 仍由前端 `downloadCsv` 加，避免二次写入）；不给 `columns` 仍回 `{ rows, total }`，老调用与「后端还没实现文件出口」的情况照旧。
- 服务端负责：筛选与排序（复用列表同一套）、列序（按 `columns` 顺序）、中文表头、枚举字典出中文、关联列出对方名字、读权限列整列剔除（表头与正文都不出现）、`ids` 只导勾选、公式前缀与引号转义。这些口径与 `packages/shared/src/csv.ts` / `toCsv` 一字不差，所以「前端拼」和「后端拼」出来的文件同构。
- 生成器：领域包多两个类型 `<Entity>CsvColumn { key, label }` 与 `<Entity>CsvSource = (query, columns, ids) => Promise<string | null>`；`<Entity>ListStore.exportCsv(columns, ids?)` 走它，任何异常都回 `null`（当作「服务端没出文件」，不是「导出失败」）；`create<Entity>ListStore` 末尾加第 6 个可选参数 `csvSource`。`-api.gen.ts` 的 `export<Entity>sCsv` 带 `Accept: text/csv`，只有真的拿到字符串才返回，否则 `null`。
- 页面：`exportCsv()` 先问后端，拿到文本就 `downloadCsv` 收工；拿不到再落回原来那条「`exportRows` + `toCsv`」。
- 派生列是真边界：手写层给列表追加的列（示例里的「工时档」= `hours >= 8 ? '重' : ...`）是页面按行算的，后端既没这个字段也没这段逻辑。所以生成物里落了一份 `SPEC_COLUMN_KEYS`，**可见列里只要有一列不在 spec 里，整份导出就退回本地拼**——宁可少一条服务端路径，也不让文件里出现一列空白；退回本地时工具栏会写一句「「工时档」服务端算不了，这份文件由本地拼出」，谁出的文件不靠猜。

实测（`npm run mock:api`，admin）：`columns=id:编号,title:工单标题,priority:优先级,hours:预计工时（小时）,status:状态` 回 `text/csv; charset=utf-8`，14 行数据 + 1 行表头，优先级/状态已是 `P0 紧急`、`处理中`；加 `status=open&sorts=hours:desc` 回 6 行、首条 12 小时；`ids=T-3,T-1` 回 2 行；`editor` 账号带 `creditLimit:授信额度（元）` 请求 `customers/export`，表头只剩 3 列（额度被读权限摘掉），`admin` 同一请求回 4 列；新建标题 `=1+1` 的工单后导出，该格是 `'=1+1`，标题 `含,逗号与"引号"的标题` 出来是 `"含,逗号与""引号""的标题"`；关联列 `C-1001` / `C-1004` 分别出 `徐州云仓供应链有限公司`、`南京恒晟建材集团`，空多选出 `—`（与屏幕一致）。两端浏览器点「导出 CSV」落到 `Downloads/tickets-20261210.csv`：首三字节 `EF BB BF`、表头 11 列与屏幕同序、客户列是名字。Vue 端用 `?status=open` 筛出 6 条再勾 T-2 导出，请求是 `ids=T-2&status=open`，文件只有 1 行数据。React 端把「工时档」勾回来再导，请求退回不带 `columns`（本地兜底），文件 12 列且工时档是 `中 / 中 / 重`。单测 553（每实体 +2：列与顺序、选中 id 一起交给后端且回文本原样返回；后端没给 `csvSource` / 回 `null` / 抛错都回 `null`），四道门禁与 `build:all` 全绿。

边界：`ids` 只做过滤，文件顺序仍是数据源顺序，不跟勾选顺序；关联列空值出 `—` 而不是留空，是为了和屏幕逐格对得上，要「Excel 里干净的空」得另给个人性化开关；同步出口只服务小批量，数据量过了集合阈值就转后台任务（见「后台导出」）；派生列存在时整份退回本地，那条路径仍受 2000 条上限。

### 导出协议收口：表头不再受分隔符限制，退本地也不再闷着

上一节的协议把 `key:标签` 直接拼进查询串，标签里一出现逗号（分隔符）或冒号（key 与标签的分界）就会错位，所以当时只能写一句「列名里不能有逗号」。这轮把编码补上，顺带把「退回本地拼」这件事说到明处：

- 生成物：`export<Entity>sCsv` 改成 `encodeURIComponent(key) + ':' + encodeURIComponent(label)`，分隔符仍用裸 `,` / `:`。真正上线的请求串因此是 `columns=id%3A%25E7%25BC%2596%25E5%258F%25B7%2C…`——标签自己的 `%2C` 先被 `encodeURIComponent` 编成 `%252C`，走到后端 `searchParams.get` 解一层又回到 `%2C`，再按 `,` 切开才不会散。
- 假后端：`parseCsvColumns` 拆完再逐段 `decodeURIComponent`（解不开就按原样用，老客户端直接拼中文也照样认），`csvCell` 的引号规则不变，所以表头里带逗号出来是 `"标题,含逗号"`。
- 页面：派生列导致退本地时，`exportHint` 写「「工时档」服务端算不了，这份文件由本地拼出」；能走服务端的那次导出会把提示清空。

实测：`GET /api/tickets/export?columns=` 带 `title:标题,含逗号`（编码后）首行是 `编号,"X,Y"`；带 `备注:含冒号`、`编号,主键` 同样按格包引号。Vue 端工单列表点「导出 CSV」（工时档可见）→ 工具栏出「「工时档」服务端算不了，这份文件由本地拼出」；把工时档在列设置里勾掉再导 → 走 `/api/tickets/export?keyword=&columns=id%3A%25E7%25BC%2596…`（11 列），提示清空。React 端同一账号保留工时档点导出，提示文案一致。客户列表没有派生列，导出直接走 `customers/export`，提示区只有分页与批量说明。单测 588（每实体 +1：逗号/冒号表头编码后按格还原）。

### 后台导出：同步出口嫌大就转任务，跑多快看得见，不想等能停

上一节还留着一条「几十万行会顶到网关超时」。这轮把超大导出改成后台任务，但对页面保持同一个承诺：点「导出 CSV」最后拿到的仍是**一份 CSV 文本**，是同步来的还是任务里取的，页面不用分叉。

- 协议：同步出口 `GET /<集合>/export?columns=…` 在命中行数超过集合的 `asyncExportAbove` 时回 **413** + `{ code: 'export_too_large', message }`（不是「导出失败」，是「换条路」）。建任务 `POST /<集合>/export-jobs?<同一套查询串>` → `202 { id, status: 'pending', total }`；`GET /export-jobs/<id>` → `{ status: 'pending' | 'done' | 'cancelled', rows, total, processed }`；`GET /export-jobs/<id>/file` → `text/csv`，没生成完取文件回 409、取消掉的任务回 410。任务按账号归属，别人拿同一个 id 只能拿到 404。
- 客户端：`export<Entity>sCsv` 内部 catch 住 413，建任务后每 400ms 轮一次、最多等 15 秒，看到 `done` 再取文件；超时或任务 `failed` 返回 `null`，页面照旧退本地拼（并受 2000 条上限提醒）。其他错误继续往上抛，语义没变。第四个参数是钩子 `{ onProgress, shouldCancel }`：每次轮询把 `processed / total` 交给页面，`shouldCancel` 为真就发 `DELETE /export-jobs/<id>` 再返回 `null`——取消是「没有文件」，不是失败。
- 进度和取消：页面点导出后按钮进 loading，旁边多一个「取消」；有进度就写「正在导出… 6 / 14」，所以 14 行的任务也看得出在动。按取消先写「正在取消…」，等正在轮询的那一次把 DELETE 发出去，再写「已取消导出」——**不会悄悄退到本地拼一份**，否则取消等于没生效。取消是幂等的，已经停了的任务再删一次回同样的状态。
- 页面：成功时清掉所有导出提示；剩下的提示（派生列退本地、超 2000 条）还是原来的规则。
- 假后端：`tickets` 设了 `asyncExportAbove: 10`（种子 14 条必然转任务，筛到 10 条以内又回到同步）；`customers` 没设，6 条一直同步。任务表在内存里，`MOCK_JOB_MS` 可改就绪延迟（默认 1500ms），10 分钟 TTL；`processed` 按「已过去时间 ÷ 就绪延迟」折算成行数——没有真写盘过程，但数字照样从小到大、到点满格。

实测：API 直连 `tickets/export` 回 `413 {"code":"export_too_large","message":"14 条超出同步导出的上限（10 条）…"}`；`POST tickets/export-jobs` 回 `202 job-1 total:14`，0.4 秒后 `GET export-jobs/job-1` 是 `pending processed:4`、0.9 秒时 `processed:9`，`/file` 首两行 `编号,工单标题`、`T-1,登录页偶发白屏`；`DELETE export-jobs/job-1` 回 `cancelled`，之后状态是 `cancelled`、`/file` 回 410；`customers/export` 仍是一次 200 的 `text/csv`；拿 viewer 的 token 查 job-1 是 404。Vue 端隐藏工时档后点导出：按钮 loading、工具栏出现「取消」，0.9 秒时是「正在导出… 3 / 14」，点取消后变「已取消导出」，网络是 `GET tickets/export`（413）→ `POST tickets/export-jobs` → 11 次轮询 → `DELETE export-jobs/job-1`，**没有** `/file`；再点一次不取消，6 秒后任务完成、`/file` 取回文件、提示清空。React 端同样：进度 8 / 14 时点取消，文案「已取消导出」，网络里只有 DELETE、没有 `/file`。单测 592（每实体 +1：取消时先发 DELETE、不取文件、返回 `null`；原有的 413 用例顺带断言 `onProgress` 收到 `14/14`）。

边界：任务没有持久化，重启假后端就清空；取消只在「还能等」的时候有效，任务已经 `done` 再删只是改状态、文件还在内存里；真后端要换成队列 + 对象存储 + 可续期下载链接，进度得由任务真的处理到第几行来报；15 秒等待仍是硬上限，真跑几十万行要改成「先回页面、稍后通知」或延长到分钟级。

### 删除被引用的记录：删不掉的时候，得说清谁在用

`relations` 早就在 spec 里写了「工单的 `customerId` 指向 customers」，但它此前只用来做下拉候选和跳转。删除时它才真正值钱：删一个还被人指着的客户，后端要么级联删（谁授权、能不能恢复都没说），要么 500。这轮选第三条路——**拦下，并把「谁在用」摆到屏幕上**：

- 假后端：`DELETE` 之前先扫一遍所有集合的 `relations`，把值指着这条记录（含逗号串里任一段）的都找出来，按「哪个关系字段、几条、哪几条」整理成 `references`，回 **409** + `{ code: 'record_referenced', message, references }`。`nameField` 决定「这条叫什么」、`relationLabels` 决定「这个字段在对面叫什么」，所以文案不用手写：`徐州云仓供应链有限公司 还被 3 个工单（客户）、2 个工单（抄送客户） 用着，先改掉这些记录的关联字段再删`。批量删除只要有一条被引用就整批不动（`；` 分隔逐条列），不做「删一半」。
- 生成物：`failWrite` 见到 409 先看 `body.code`——是 `record_referenced` 就把服务端那句原样写进 `error`，页面横幅直接显示；其他 409 仍走「这条已被别人改过…仍然保存我的」。引用没解开时覆盖也没意义，所以这条路径**不给**「仍然保存我的」这个出口。
- 没做级联删：删客户顺手删工单是另一套语义（默认值、回收站、审计），不在这一轮的范围里；先把「为什么删不掉」说清楚。

实测（假后端）：`DELETE /api/customers/C-1001` → `409 {"code":"record_referenced","message":"徐州云仓供应链有限公司 还被 3 个工单（客户）、2 个工单（抄送客户） 用着…","references":[{"resource":"tickets","fieldLabel":"客户","count":3,"ids":["T-1","T-7","T-13"]},…]}`；批量删 `C-1001` + `C-1002` → 整批 409、两条都在。造一条没有任何工单引用它的客户再删 → `204`，列表 7 条回 6 条。Vue：删 `C-1001` 确认后横幅是那句原话、`C-1001` 行还在、共 6 条不变；删临时客户行直接消失、条数 7 → 6。React 同样：临时客户删掉、`C-1001` 被拦、横幅同一句。单测 594（每实体 +1：409 `record_referenced` 原句上屏、不含「别人改过」、行数不变）。

边界：引用检查是扫全表，几十万行要换成数据库外键或索引表；多选关联按逗号切分判断，值里带逗号就会误判（当前 id 全是 `C-1001` 这种）；只拦删除，改关联字段把引用「改断」不拦（那是另一条规则）；错误文案里用了「还被 … 用着」，英文界面要按同样口径重写而非直译。

### 引用旁边给出处：点「工单 T-1」直接去改它

横幅把「谁在用」说清了，可「3 个工单（客户）」后面只剩编号，人还得自己去工单中心搜一遍。这一轮把编号变成能点的去处：

- 契约：ui-kit 只认数据和事件——`ErrorLink { label, href }`、`ListPageProps.errorLinks`、`ListPageHandlers.onErrorLink`。组件只渲染一个 `<a href>`（右键新开、复制链接都还能用），点下去先 `preventDefault`，再把整条 `link` 交给调用方；至于走 `router.push` 还是 `navigate`，是页面的事，组件不认识路由库。
- 生成物：`readReferencedLinks(cause)` 从 409 的 `references` 逐条拼出 `工单 T-1` + `/tickets/T-1`（`resourceTitle` 缺失时退成 `resource`，`id` 编码后进路径），最多 8 条——再多就不是「旁边给个去处」，而是一屏清单了。`load()` 开头清、`okWrite()` 清、`failWrite()` 有引用就填：引用改掉、第二次删成功后，横幅和链接一起消失。
- 去处是详情页，不是「按编号搜一下」：编号搜索是子串匹配，搜 `T-1` 会把 `T-10`…`T-13` 一起带出来；而引用就写在那个页面的关联字段上，点进去正好改。
- 顺手补的两处：假后端 `searchKeys` 加了 `id`，界面写的「搜索工单标题 / 编号 / 负责人」才名副其实（`keyword=T-1` 从 0 条变 6 条）；列表页的两个 URL 监听加了「只在本页路由名下生效」的守卫，离开本页之后不再往回写地址。

实测（假后端）：Vue / React 删 `C-1001` → 横幅下面多一行「在用这几条：工单 T-1 · 工单 T-7 · 工单 T-13 · 工单 T-4 · 工单 T-10」，`href` 分别是 `/tickets/T-1` 等；点第一条，React 停到 `http://localhost:5190/tickets/T-1`、Vue 停到 `http://localhost:5180/tickets/T-1`（真 Edge 里跑，`h1` 是「工单详情」、客户栏是「徐州云仓供应链有限公司」）。单测 598（每实体 +1：409 带 `references` 时 `errorLinks` 恰好是 `工单 T-1 → /tickets/T-1`、`工单 T-7 → /tickets/T-7`；另加一条「改掉引用再删」，第二次成功时 `error` 与 `errorLinks` 一起清空、行才真的消失）；ui-kit 两端各 +1（给了 `errorLinks` 才渲染那一行，点击回传整条 `link`）。

边界：8 条是硬截断，第 9 条之后没有「还有 N 条」的提示；`href` 由生成器按 `/<集合>/<id>` 拼死，详情路由改了要同步改生成器；链接不带 `from`，点进去再「返回列表」回的是该集合的列表，不是原来那张客户列表；组件不认路由，所以脱离 SPA 也能用，只是会整页重载。

### 多列排序：Shift 点表头追加一列

单列排序解决「按工时排」，但同工时的十几行还是乱序；财务对账要「先按优先级、再按工时降序」。所以排序从「一项」扩成「一组」：

- 交互：普通点表头还是老行为（这一列 升序 → 降序 → 取消），**Shift 点**是追加：没有就加在末尾（升序），已有就 升序 → 降序 → 去掉，其他列顺序不动。多列时表头带 ①② 序号，一眼看出谁先比。
- 领域：`<Entity>SortList`，`sort<Entity>s()` 同时接受单个 `{ key, order }` 或数组——旧调用不用改。比较按数组从左到右逐项来，前一项相同才看下一项；数字比大小、其余按 `zh-Hans-CN`，**空值仍然无条件沉底**，最后用编号兜底保证稳定。
- URL：`sort=hours:desc,title:asc`，一个参数装下整组，链接可分享、刷新可复现；旧链接 `?sort=hours&order=desc` 仍按单列读，非法列与重复列直接丢掉。远端请求同步改成 `sorts=hours:desc,title:asc`，前后端只认这一种写法。
- store：`setSort(key, additive?)`，additive 为真走上面的追加规则；`reset` 清空整组，`restore` 从 URL 一次还原，导出（本地与 `exportSource`）都跟着这组排序走。
- ui-kit：props 从 `sortKey` / `sortOrder` 换成 `sorts`，回调变成 `onSortChange(key, additive)`；`aria-sort` 只挂在第一排序列上——次要列有箭头和序号，但语义上不是「当前排序列」，屏幕阅读器不该念两次。

实测：`GET /api/tickets?pageSize=50&sorts=priority:asc,hours:desc` —— p0 内 `12, 8, 6, 3.5`，p1 内 `6, 3.5, 2, 1, 1`（两个 1 按编号升序兜底），p2 内 `12, 8, 6, 3.5, 2`；老参数 `sort=hours&order=desc` 仍回 `12, 12, 8`。单测新增 3 条领域用例（Shift 追加/改向/去掉、多列按主次比较、多列 URL 往返含旧链接兼容），ui-kit 两端排序用例扩成「回传 key + Shift、序号 1/2、aria-sort 只在第一列」；`tickets` / `customers` 各重生成一遍，四道门禁与 `build:all` 全绿（401 用例），两端 dev 模块 `200`。

边界：排序列数不设上限，但每加一列 URL 就长一截，超过三四列可读性明显下降；被列设置藏起来的列**仍然参与排序**（它只是不显示，不是不存在），导出也按这组顺序；排序状态只活在 URL 里，不落本机——换个链接就是另一组排序，这和「刷新要能复现」是同一件事。后端要么支持 `sorts` 参数，要么在网关层拆成多列 `ORDER BY`，否则只能享受前端本地排序。

### 每页条数：5 / 10 / 20 / 50 四档，换档回第一页

列表原来固定每页 5 条。14 条工单要翻三页，看全貌得来回点；财务对账则恨不得一屏 50 条。档位做成可选，并且跟筛选一样进 URL：

- ui-kit：`contract.ts` 加 `pageSizeOptions?: readonly number[]` 与 `onPageSizeChange?(pageSize)`；两端 `ListPage` 原样透传给 `Pagination`（Vue `:page-size-options` + `@page-size-change`，React 同名 props），默认 `[5, 10, 20, 50]`。**不给档位时 TDesign 会渲染一个禁用的「请选择」下拉**，默认值不是装饰。
- 领域：`<ENTITY>_PAGE_SIZE_OPTIONS` 与 `normalize<Entity>PageSize()` 是唯一口径，URL、store、页面下拉全从这里取；档位外的值一律回默认 `<ENTITY>_PAGE_SIZE = 5`。
- store：`size` 从构造参数变成闭包变量（`totalPages`、远端 `result`、本地 `paginate`、快照 `pageSize`、发给后端的 `pageSize` 全部改用它）。`setPageSize` 只认档位——怪值当没点，别把用户从 20 打回 5；同值不重复请求；换档先 `resetPage()` 再拉一次，页码不会停在越界的第 3 页。
- URL：`?pageSize=20`，只写非默认档，默认 5 条的链接保持干净；老链接没这个参数就是 5 条。`restore` 认它，刷新、前进后退、把链接发给同事，看到的都是同一档。
- 页面侧只改一行接线：`page-size-options` / `pageSizeOptions` 传领域常量，事件直接落到 `store.setPageSize`。`urlStateOf` 里补了 `pageSize`，否则换档后 URL 写回会把它当成「不该存在的参数」冲掉。
- **分页栏的显隐条件改了**：原来「只有一页就不渲染分页」，档位一调大（14 条 + 20 条/页）下拉就跟着一起消失，再也调不回 5 条。现在只要有数据就留分页栏，一页时它显示「第 1 / 1 页」。
- **React 写回改用 `store.get()`**：写 URL 的 effect 读的是本次渲染的 `snapshot`，而 `restore` 在同一轮已经把 `pageSize` 改成 20、下一帧才回来。于是 effect 拿着「5 条」的旧快照算查询串，跟链接里的 `pageSize=20` 判为不一致，反手把参数抹掉，再触发一次还原，屏幕从 20 条跳回 5 条。改成读 store 当前值即可；Vue 侧本来就是 watcher 读 store，没这个问题。

实测：`/tickets?pageSize=20` 打开是「20 条/页」、14 行一屏见底，URL 仍是 `pageSize=20`；换回 5 条时 `pageSize` 从链接里消失，页码提示变成「第 1 / 3 页，共 14 条」；在第 2 页换档会回到第 1 页（`?page=2` 被丢掉）；`/customers?pageSize=20` 只有 6 条，分页栏仍在、显示「第 1 / 1 页，共 6 条」；React 端登录后直达带参链接同样落到 20 条/页，切回 5 条 URL 清空。域名单测各 +2（档位常量与坏值回落、换档回第 1 页且快照/结果同步、`restore` 认档位），ui-kit 两端各 +1（Vue 断言 `Pagination` 拿到四档并 `$emit('page-size-change', 20)`；React 真点开下拉选「20 条/页」，回传 `[20]`）；`tickets` / `customers` 各重生成一遍，四道门禁与 `build:all` 全绿（413 用例，22 个 test 文件），两端 dev 模块 `200`。

边界：四档写死在生成器里，某个业务要 100 条/页得先改 spec 侧常量（后续可做成 spec 字段）；换档会回到第 1 页（第 3 页在 20 条/页下可能根本不存在），跨页已勾选的主键不受影响；导出不受每页条数约束，服务端导出仍是筛选后的全量。

### 批量改字段：一张「改动清单」，一次 `PATCH` 改好几个字段

批量删除之后，第二高频的批量动作是「这些一起改成已完成」。批量改和批量删不同：**只开放枚举字段**——一次把负责人、工时也改掉，比改错状态严重得多。

这个按钮改过三版。第一版只改状态（「批量改状态」直接弹一排状态档）。可枚举字段不止一个——优先级和状态，客户侧是等级和合作状态——为状态写死一条，其余每加一个枚举就得再抄一份弹层，于是第二版收成「先挑字段，再挑值」。但真用起来发现「优先级和状态一起改」本来就是一次判断的两半：三条紧急单子一起从「待处理」推到「处理中」，顺手就把优先级定成 P0，分成两次弹层，第二次还得记着第一次改了谁。第三版因此把弹层做成**改动清单**：一行一对「字段 + 值」，默认一行，底下「再加一个字段」能一直加到枚举字段用完为止，标题跟着条数走（「批量改优先级」/「批量改 2 个字段」）。每行左侧只列还没被别的行占用的字段——同一个字段在一批里改两个值本来就没有意义，干脆不给选。

- 领域：新增 `<Entity>BatchPatch = Partial<Pick<<Entity>Input, 枚举键>>`，类型上就没有 `owner` / `hours`；store 加 `patch<Entity>s(ids, patch)`：空数组直接 `true`；有 `writer.patchMany` 就发**一次** `PATCH /<集合>` + `{ ids, patch }`，后端 404 时退成逐条 `writer.patchOne`（有些后端只实现了单条）；任何一条失败返回 `false` 且本地不动，成功才把「更新」日期刷成今天。纯本地演示没有后端，直接改内存里的行。**多字段是这个接口自带的**：`patch` 本来就是一份 `Partial`，清单只是把多行拼成同一个对象，请求数不随字段数增长。
- `-api` 多了 `patch<Entity>s` / `patch<Entity>(id, patch)`；`writer` 的两个新钩子都是可选的，不传就逐条走，语义与单条修改一致。
- mock：集合级 `PATCH /<集合>` 把 `patch` 的键白名单到该集合的枚举字段，值也必须在枚举里，否则 `400`；返回 `{ updated, missing }`——不存在的编号只体现在 `missing` 计数上。
- 批量也带版本：store 记着「每条我见过的 `updatedAt`」（每次取页都刷新这张表，跨页选中的那些也认得），`patch<Entity>s` 把它们当 `expected` 一起发出去；mock 逐条比对，对不上的**不写**、回在 `conflicts` 里，返回 `{ updated, missing, conflicts }`。改成的照旧落地，被拒的那几条不背锅，整页重取成服务端最新，`conflictIds` 交给列表标行，Alert 说「改了 N 条；M 条被别人改过，先没动它们」。
- 逐条退回那条路也不盲写：`patchOne(id, patch, expectedUpdatedAt)` 把版本号塞进 body，单条 `PATCH` 走的就是和 `PUT` 同一套 409 校验。
- 页面：批量栏一个「批量修改」，弹层里是一份 `batchDrafts` 清单（`{ key, value }` 数组），每行两组 ui-kit 的 `TagPicker`——字段列与值列。字段清单由 `enumFields` 推出来（每项自带 `label` 与 `text`，字段名和枚举文案都跟着语言走），值列的选项从当前行字段的 `options` 现推。换字段时把这一行的值重置到新字段的第一档，避免「字段是状态、值还写着 P0 紧急」这种错配提交；**任何一行没选值就整批不动**（提示「有一项还没选值」），改一半比不改更难查。确认才发请求；成功清空勾选并关弹层，失败把错误留在弹层里、勾选还在，改完能直接重试。
- 生成器里这是三段模板：`batchFieldsCode` 按 `enumFields` 拼出字段清单；`batchDraft*` 那组函数（`batchDraftFieldKeys` / `batchDraftChoices` / `pickBatchDraftField` / `addBatchDraft` / `removeBatchDraft` / `applyBatchPatch`）双端同构，Vue 用 `ref` 改数组、React 用 `setBatchDrafts` 映射出一份新数组；弹层模板里字段列包一层 `.tds-batch-cell.is-field`（定宽 132px），值列 `.is-value` 吃掉剩下的宽度，单枚举的业务生成物里不会出现字段列。
- 顺手修掉一个真 bug：**React 首屏一直停在「正在加载数据…」**。远端模式下 store 起手就是 `loading`，而页面「URL → store」的 effect 在 URL 是默认值时直接 return，没人触发第一次请求；Vue 侧 Setup 里无条件 `restore` 才躲过。补一条挂载 effect：`status === 'loading'` 就 `refresh()`。

实测：Vue 勾 T-1（处理中）+ T-2（待处理）→「批量改状态」→ 已完成，两行状态与「更新」日期同时变，概览从 6 / 5 / 3 变成 5 / 4 / 5，mock 只收到一次 `PATCH /tickets` 再跟一次列表 `GET`；React 勾 T-3 / T-4 改成待处理同样只发一次 `PATCH`，数字 5 / 4 / 5 → 7 / 3 / 4。域名单测每个实体 +3（一次接口带 ids 与 patch、404 退逐条、失败本地不动），四道门禁与 `build:all` 全绿（419 用例，22 个 test 文件）。

带版本的那一版（`13:52` 起）：React 客户列表勾 C-1001 + C-1002（都在 `active`），后台把 C-1002 改成「已暂停」/`13:52:02`，再点「批量改合作状态」→ 待签约：C-1001 变待签约 `13:52:15`，C-1002 保持对方的「已暂停」/`13:52:02`，行尾挂「已被别人改过」，顶部提示「改了 1 条；1 条被别人改过，先没动它们，列表已刷新成最新」，批量栏收起。Vue 工单列表同一遍（勾 T-1 + T-2，对方把 T-2 改成已完成 `/13:52:44`，批量改成已完成）：T-1 `13:52:53` 生效、T-2 留对方的 `13:52:44` 并被标出。域名单测每个实体 +1（回包里带冲突编号 → 带出去的 `expected` 是每条的 `updatedAt`、冲突标记落在被拒那条、整页重取成服务端那份）。

边界：只覆盖枚举字段（人名、工时、日期要逐条改）；没有事务语义，`missing` 与 `conflicts` 都不回滚，改成的就是改成了；后端若返回 200 但只改了一部分却不报 `conflicts`，前端按全成功处理；集合级 `PATCH` 不是所有后端都有，404 退回逐条时请求数等于选中条数；没打开过的页里那几条没有版本号，`expected` 里缺省时后端按「不校验」放行。

改成「挑字段 + 挑值」之后实测（`19:0x` 起，双端真 Edge）：Vue 工单列表 `?status=open` 勾 T-2 / T-5 / T-7 →「批量修改」→ 弹层标题「批量改优先级」、两格是「要改的字段」与「改成」→ 点「状态」，标题变「批量改状态」、值那一排换成「待处理 / 处理中 / 已完成」且不再挂着 P0/P1/P2 → 选「处理中」确定：toast「已更新 3 条」，`doing` 这屏从 5 条变 8 条、概览成 0 / 8 / 0，`PATCH /tickets` 只发一次；React 端同一条路径断言一致（8 条处理中，T-2 / T-5 / T-7 三行状态都是「处理中」）。冒烟新增 9 项 ×2 端：勾一条就出现「批量修改」、弹层先问改哪个字段、标题跟当前字段走、换字段后值换成状态三档且不再有优先级文案、改完的 toast、一次 `PATCH` 只挪走一条（改前改后各拉一次 `?status=open` 取差集）、被挪走那条落库 `status=done`、行数 6 → 5。合计 **272/272**（Vue 137 / React 135），`npm test` 806 用例、`typecheck` / `lint` / `format:check` / `build:all` 全绿。

改成「改动清单」之后实测（双端真 Edge，1440×900 @2x）：Vue 勾 T-2 / T-5 / T-7 →「批量修改」，弹层是列头「要改的字段 / 改成」加一行「优先级 → P0 紧急」，右下一根「再加一个字段」；点一下变成两行（字段列只剩「状态」），标题跟着变成「批量改 2 个字段」，加满之后「再加一个字段」自己收起来。第二行挑「状态 → 处理中」确定：toast「已更新 3 条」，`doing` 这屏 5 → 8 条、概览 0 / 8 / 0，三条的优先级同时成了 P0——一次 `PATCH` 两个字段都落库。React 端同一路径的断言完全一致（弹层行数 2 → 3、标题、toast、8 条）。减一行也验过：加一行再点「移除」，清单回到一行、标题退回「批量改优先级」。冒烟加 9 项 ×2 端：打开时只有一行清单、加一行后有两行、标题说清是几个字段、字段加满后收起「再加一个字段」、改完的 toast、一次 `PATCH` 把状态与优先级都写进去（回查那条 `status=done` 且 `priority=p0`）、改的那条离开「待处理」这屏、移除一行后只剩一行、标题退回单个字段名。合计 **304/304**（Vue 153 / React 151），`npm test` 806 用例、`typecheck` / `lint` / `format:check` / `build:all` 全绿。

### 批量改能整批撤回：改错的那一批，一次退回去

批量改真正的坑不是「改不了」，而是「改完才发现选错了人」。回执条给一条退路：

- 批量成功后，列表上方出现一条回执：`刚把 3 条改成 状态 处理中`，右端两颗按钮「撤回这次批量」「知道了」。位置在查询条与列表面板之间（`ListPage` 新增 `#notice` 插槽，React 侧是 `notice` prop），它既不是筛选也不占工具栏。
- 撤回不新增接口：逐条走 `patch<Entity>(id, patch, 版本号)`，服务端照常记账，历史里能看到「处理中 → 待处理」这一笔 —— 撤回是「再写一次」，不是把历史挖掉。
- **版本号从哪来是这一轮的真问题**：集合级 `PATCH` 只回 `{updated, missing, conflicts}`，不回每行的新 `updatedAt`；而且改完之后那几条可能已经离开当前筛选（状态一改就从「待处理」这屏走掉，`refresh()` 也拿不到）。所以撤回前逐条 `get<Entity>(id)` 取眼前这一版，带它的 `updatedAt` 去退。
- 退之前先比一次值：只有我们改过的那几个字段**仍等于我们改成的值**，才认为这段时间没人碰过它，才退；值已经变了就跳过，最后报「撤回 2 条；1 条已被人改过，没动它们」。口径与「处理记录能撤回」同一个 —— 宁可撤一半，也不把别人后来的改动盖回去。
- 只有本页看得见的行才抄得到旧值：跨页选中的行不在手上，快照条数对不上就不提供撤回（不提供，也不半撤）。回执只留最近一次批量，下一次批量直接换掉。
- 视觉上是一条浅底横条（`.tds-notice`）：左端一颗小方块（成功色，与 `.tds-scope` 的圆点区分「刚发生」与「正在看」），动作是白底品牌色胶囊、关闭是灰字；与 `.tds-scope` 同尺寸同圆角，出现时页面不跳，`prefers-reduced-motion` 下不动。

实测（双端真 Edge，1440×900 @2x）：Vue `?status=open` 勾 T-2 / T-5 / T-7 → 批量改「状态 → 处理中」→ 回执「刚把 3 条改成状态 处理中」、「已更新 3 条」；`doing` 屏从 5 条变 8 条 → 点「撤回这次批量」：toast「已撤回 3 条」，`doing` 退回 5 条（T-1 / T-4 / T-6 / T-9 / T-12），`GET /api/tickets?status=doing` 也是 5。再造一条「别人抢先」的（后台把 T-5 改回待处理）再撤：toast「撤回 2 条；1 条已被人改过，没动它们」，三条最后都是待处理，谁也没被盖掉。点「知道了」只收起回执、值留着（`doing` 仍是 8 条）。切英文：`Just changed 3 rows to Status In progress` / `Undo this bulk edit` / `Dismiss`。React 端同一路径的断言完全一致。冒烟加 11 项 ×2 端，合计 **336/336**（Vue 169 / React 167），`npm test` 806 用例、`typecheck` / `lint` / `format:check` / `build:all` 全绿。顺手修掉一处用例的顺序依赖：`visualChecks` 里 T-5 那条断言先把它复位成「待处理」，不再依赖前面哪个用例恰好没改到它。

**操作单落在服务端：换台机器、清了缓存也能撤**。上一版回执只活在 `sessionStorage` 里 —— 关掉标签页就没了，换台设备更没得谈，「这批改错了」只能靠人手一条条改回去。这一轮把「这一批」做成服务端的一张单子：

- 集合级 `PATCH` 带 `receipt: true` 时，假后端在改之前把每行**这次要动的键**抄一份 `before`，连同 `changes`（改了哪几个字段、改成什么）、`actor`、`createdAt` 存成 `{ id: 'B1', rows: [{ id, updatedAt, before, after }] }`，随回包一起给前端（`batch` 字段）。领域层 `to<Entity>BatchReceipt` 只信结构：字段不全就整张不认，退回本地抄旧值的老路。
- 两个新端点：`GET /<集合>/batches/latest` 取「我最近一张还没撤、没过 24 小时」的，`POST /<集合>/batches/<id>/undo` 按单子退。撤回口径不变 —— 当前值仍等于 `after` 才退，退回去的每一行照常 `recordActivity`（历史里留下「处理中 → 待处理」这一笔）；已撤过的回 409、找不到回 404。单子按 `<集合>:<用户>` 分桶，只留最近 10 张、24 小时过期；`_reset` 清空，落盘时和内存表一起写，假后端重启后还能撤。
- 有单子就一次退干净：只发一次 `undo<Entity>Batch(id)`，不再是「逐条 GET + PATCH 打一串请求」；没有单子（纯样例模式，或后端没这两个端点回 404）就走老路，行为不变。
- 进页面时若手上没有回执、又有后端，先问一次 `latest` 把条子捡回来 —— 于是刷新、换标签页、换设备都保持「这批还能退」。本地那份 `sessionStorage` 降级成「没有后端时的兜底」与「展示用」。
- 退回失败的文案单独一条（`ui.batchUndoFailed`：`这批退不回去了：{reason}`），回执保留，人不至于不知道还能不能重试。

实测（双端真 Edge，1440×900 @2x）：Vue `?status=open` 勾两条 → 批量改「状态 → 处理中」→ 回执出现 → **把 `sessionStorage` 里 `tds-batch-undo:tickets` 删掉再刷新**，回执照样回来（「刚把 2 条改成状态 处理中」），`GET /api/tickets/batches/latest` 回 `B1:2` → 点「撤回这次批量」toast「已撤回 2 条」、「处理中」回到 5 条 → 再刷新回执不再复活；同一张单子再撤一次回 409。冒烟两端各 7 项（改完有回执、本地回执确实被抹掉、回执从服务端捡回来、服务端留着这张单子、按单子一次退干净、「处理中」不多这两条、撤完刷新不复活），`npm test` **830 用例**（域层 `patch<Entity>s` 带 `receipt` 与 `take<Entity>Batch` 单次取用）。

**撤回窗口跟着标签页走（本地兜底层）**：回执与其抄下来的旧值落在 `sessionStorage`（键 `tds-batch-undo:<业务>`，`readPersisted` / `writePersisted` 带版本号与结构守卫）。刷新之后回执还在、照样一次退回去（实测勾两条改成已完成 → `F5` → 回执「刚把 2 条改成状态 已完成」仍在 → 点「撤回这次批量」toast「已撤回 2 条」→ 再刷新回执不再冒出来）；关掉这一页就跟着没了，也不跨标签页共享 —— 用一个窗口撤掉另一个窗口刚改的批次，比撤不了更难解释。值结构与视图偏好同一套：`changes` + `rows` 两个数组，读回来逐条验 `id / updatedAt / patch`，手改过或版本不符一律当没存过。隐私模式禁掉 `sessionStorage` 时退回「本次不提供撤回」，改动作本身不受影响。

### 列设置进 URL：一条链接复现同一张表

显隐、顺序、列宽此前只存在浏览器里。财务把链接发给同事：「按我这几列看」——对面打开还是默认那十几列，得重新勾一遍。所以列设置也进 URL：

- `packages/shared/src/columnView.ts` 收口这套读写：`ColumnView`（`hidden` / `order` / `widths`）、`readColumnView(query, keys)`、`toColumnViewQuery(view, keys)`、`normalizeColumnOrder`、`clampColumnWidth` / `isColumnWidth`、`toQueryString`。跟业务无关，两端页面只负责调。
- **链接优先，本机兜底**：URL 里出现 `hide` / `cols` / `widths` 任一参数就以链接为准；三个都没有（老链接、第一次打开）才回落到 `tds-*:<业务>` 存储。于是「分享一条带视图的链接」和「自己上次的偏好」不打架。
- **只写非默认值**：`hide=status,updatedAt`、`cols=` 仅当顺序不等于 spec 原序、`widths=amount:240`。默认视图的链接保持干净，不会一进页面就被塞上一串参数。
- 读的时候做一次对齐：不认识的列（spec 删了）、重复列直接丢，新加的列补在末尾；宽度按 64–640 取整夹紧。链接被手改成 `widths=amount:12` 也不会把表拖成一条缝。
- 写回仍是 `replace`：拖一次列宽不该在浏览器历史里留一步。两端判断「要不要写」都用规范化后的查询串比较（`toQueryString` 键排序），顺序不同但语义相同不触发重写，避免自激循环。React 侧在 effect 里覆盖列状态是唯一的 URL→state 入口，单独标了 `react-hooks/set-state-in-effect` 豁免并写明理由。
- 筛选/翻页写回 URL 时把三个列参数原样带上，排序、翻页不会把列设置冲掉。

实测：shared 侧 6 条用例（无参数回 `null`；未知列/重复列丢弃且 `amount:12`→64、`status:9999`→640、`title:200.4`→200；默认视图不写参数；`read`/`to` 往返一致；`normalizeColumnOrder` 补末尾；`toQueryString` 与参数顺序无关且中文正确编码）；`tickets` / `customers` 各重生成一遍，四道门禁与 `build:all` 全绿（407 用例，22 个 test 文件），两端 dev 模块 `200`。

边界：列参数按「当前 spec 的列」校验，换一个业务或改 spec 后老链接里的旧列会被丢掉（这是有意的，不比不存在的列）；三个参数走逗号分隔，列名里若含逗号/冒号会错位——列 key 由生成器从字段名派生，不含这两个字符；本机存储仍按业务整体记，多账号同机、换设备的问题留给下一节。

### 列设置跟着账号走：换台机器、清了缓存还是这张表

上一节的落点是「本机」：同一个浏览器里刷新能复现，但换台电脑、清一次缓存、或者同一台机器换个人登录，看到的又是默认十几列。列设置是「我的视角」，该跟账号走：

- **优先级四层**：链接 > 账号偏好（远端）> 本机存储 > 默认。链接是别人明确给你的意图（分享一条带 `hide=` 的链接就该看到那一组）；账号是「我」的视角；本机是没登录 / 没后端时的兜底。三层都不在时才用默认。
- `packages/shared/src/preferences.ts` 收口远端读写：`readRemotePreference(key, version)` / `writeRemotePreference(key, version, value)`，打 `GET` / `PUT /me/preferences/<key>`，壳是 `{ version, value }`。**没配后端就一次请求都不发**（直接 `null` / `false`）；`404`（没存过）、`401`、版本不符、网络失败一律当「没存过」，写失败只返回 `false` 不抛——同步是锦上添花，不能把页面拦住。
- `columnView.ts` 补 `toColumnView(value, keys)`：从任意 JSON 还原列设置并归一到和 URL 同一套规则（未知列丢、重复列去重、顺序补齐、宽度夹 64–640），结构不对返 `null`。远端返回的是不可信 JSON，这道守卫是最后一道防线。
- **一个复合键，不是三个键**：`columnViewPreferenceKey(fileBase)` → `column-view:tickets`，一次 GET/PUT 装下显隐 + 顺序 + 宽度。按三个键同步要 3 次请求，拖动一次列宽就得发三次，chatty 且容易一半成功。
- 页面接线两端一致：挂载时拉一次（**链接带了视图参数就跳过**）；用户已经手动改过列设置（`viewTouched`）就别让晚到的远端值盖掉；三个 setter 里本机照旧写，再异步同步远端。
- 假后端：`GET /me/preferences/<key>` 有则 `200 { version, value }`、无则 `404`；`PUT` 同一路径存进按 `userId` 分开的 `Map`，`DELETE` 清掉。**只要求登录，不看集合写权限**——视图是「我的读偏好」，不是改业务数据，`viewer` 也该能存自己的列。
- 远端偏好只在挂载时拉一次，不订阅、不轮询：它是「上次的视角」，不是实时数据。

实测：Vue（admin）取消勾选「处理备注」→ URL 变 `?hide=note`、mock 落一条 `PUT /me/preferences/column-view%3Atickets`；把 `localStorage` 的 `tds-*` 全清掉、连 `tds-auth` 一起清、重新登录 admin → 列设置仍是 `10/11`，而本地已经**没有任何** `tds-columns` 记录，来源只剩服务端。`viewer` 登录看到默认 `11/11`（自己没存过），勾掉「负责人」也能保存（`PUT` 200，不带 `tickets:write` 权限），刷新后保持 `10/11`。React（admin）：清空本地存储后打开 `/tickets`，直接是 `9/11`（`note` + `owner`）——正是 Vue 那边存下的同一份账号偏好，跨框架、跨端一致；带 `?hide=...` 的链接依然链接优先。单测新增 7 条（偏好读写 4 条：有后端取值 / 版本不符·结构不对·404 都当没存过 / 写失败不抛 / 没后端零请求；列视图还原 3 条：未知列坏宽度、结构不对返 null、偏好键按业务分开）；`tickets` / `customers` 各重生成一遍，四道门禁与 `build:all` 全绿（426 用例，24 个 test 文件），两端 dev 模块 `200`。

边界：偏好只跟账号，不跟角色也不跟设备——同一账号在两台机器上是同一份；改结构靠 `version` 丢弃旧值（不是迁移）；不做实时同步，另一台机器改了要刷新才拿到；后端不支持 `/me/preferences/:key` 时静默失败、退回本机，不会提示「同步未开启」；偏好体不做大小限制，真存大对象得在网关层限。「恢复默认」与同步状态见下一节。

### 恢复默认与同步状态：把「我改了哪儿、跟没跟到账号」说清楚

上一轮有个明摆着的尴尬：偏好存在服务端了，可界面上既没有「回到默认」的入口，也看不出这次拖动到底同步没同步。同步是静默的，用户无从判断「我这份设置换台机器还在不在」：

- ui-kit 的列设置面板底部加一行：左边「恢复默认」、右边一句状态。契约新增 `columnHint?: string` 与 `onColumnReset?: () => void`——**不传 hint 就只有按钮**，老业务不改接线也不会出现空壳。
- 状态的文案由页面给：正常改列后是「已同步到账号」或「仅保存在本机」（写远端返回 `true/false` 决定），点完恢复默认是「恢复默认 · 账号已同步」或「恢复默认 · 仅本机」。没配后端、没登录、接口 404，对用户都是同一件事——这份设置只活在这台机器上，所以合成一句话，不摆技术细节。
- 恢复默认做三件事：清本机三键（`tds-columns` / `tds-column-order` / `tds-col-widths`，用 `clearPersisted` 一次清三个）、`DELETE /me/preferences/<key>`（新增 `clearRemotePreference`，失败只返回 `false` 不抛）、把视图套回默认（`hidden: []` + spec 原序 + 无列宽）。因为「只写非默认值」，URL 上的 `hide` / `cols` / `widths` 会随这次写回自动消失，不必手动删参数。
- 恢复默认只动列设置：筛选、排序、页码、勾选都保持原样——「把表摆回原样」和「重新筛一遍」是两件事。

实测：Vue（viewer）勾掉「处理备注」→ 面板立刻出现「已同步到账号」、mock 落 `PUT`；点「恢复默认」→ 列数回到 `11/11`、URL 从 `?hide=owner,note` 变回干净、提示「恢复默认 · 账号已同步」，mock 收到 `DELETE`，随后 `GET /me/preferences/column-view%3Atickets` 回 `404`。React（admin）同样：勾掉「工时档」→「已同步到账号」，点恢复默认 → `11/11`、URL 干净、「恢复默认 · 账号已同步」。单测新增 5 条（shared：`DELETE` 发出且 204 算成功、404 返 `false`、没后端零请求；ui-kit 两端各 2 条：只回传一次 reset、hint 文案与按钮渲染、不传 hint 时不渲染空 span），四道门禁与 `build:all` 全绿（431 用例，24 个 test 文件）。

边界：`DELETE` 失败时本机已经回到默认，但远端旧值还在，下次登录会盖回来（下次拖列又会覆盖它，属于可接受的取舍）；「账号已同步」只代表这一次请求成功，不保证另一台机器的页面已经刷新；恢复默认不碰筛选/排序/页码/勾选，也不重置每页条数；按钮点了没有二次确认——它只是视图，业务数据一条没动。

### 分享这屏：一条链接，别人打开就是同一张表

视图跟着账号走，别人看不见；可「你看一下这个筛选」这件事每天都在发生。而 URL 里本来就是唯一真相——筛选、关键字、排序、列设置（`hide` / `cols` / `widths`）、页码、每页条数全在里面。缺的只是一个不让人去地址栏抠字符串的入口：

- `packages/shared/src/clipboard.ts` 收口复制：`copyText(text)` 先走 `navigator.clipboard.writeText`，被拒或不存在（局域网 IP 的 http 页面就是这种）时退回屏幕外的 `textarea` + `execCommand('copy')`，最后把 textarea 从 DOM 里摘干净。两条都不通就回 `false`，**不抛**——复制是锦上添花，不能把页面拦住。
- ui-kit 的 `ListPage` 多一个 `onShare?: () => boolean | Promise<boolean>`：传了才在筛选标题栏右侧出现「复制链接」（和 `/` 提示、重置条件同一排）。回执写在按钮上——「链接已复制」变成功色、两秒后自己还原，「复制失败」也一样；失败就让人从地址栏手动拿，不弹窗也不去抢选中地址栏。为什么不走页面 toast：那要页面在两端各写一份计时器，而这句话离手指最近的位置就是那个按钮。
- 生成器的页面侧只有一行：`shareView` = `copyText(window.location.href)`。文案走字典（`ui.share` / `ui.shareDone` / `ui.shareFail`，英文 Copy link / Link copied / Copy failed），两端共用。
- 分享的是**眼前这一屏**：带着当前页码与每页条数（不是「视图」那种回到第 1 页的语义）；`from` 这类来源参数是页面内部的，跟着 URL 一起走但对面只是拿它当返回地址。

实测：`npm test` 795 用例（shared 3 条：走 Clipboard API 并原样传文本 / 被拒时退 `execCommand` 且 DOM 收干净 / 两条都不通回 `false` 不抛；ui-kit 两端各 3 条：给了 `onShare` 才渲染、成功说「链接已复制」、失败说「复制失败」），`npm run verify` 通过（37 文件 + 双端 build），`npm run smoke` **230/230** 全绿（每端新增 4 项：筛选栏有「复制链接」、点了说「链接已复制」、剪贴板读回来就是 `…/tickets?status=open&pageSize=20`、2.2 秒后回到「复制链接」）。headless 里 `writeText` 默认被拒，冒烟上下文显式给了 `clipboard-read` / `clipboard-write`，不然这一项测的是失败分支。

边界：只复制、不生成短链或二维码；不对链接做「有效期」——URL 就是这台前端的状态，后端换数据后同一链接看到的是新数据；页面在 iframe 里被浏览器拒绝剪贴板时同样只会说「复制失败」，不会退化成别的手段。

### 整屏预置：把这一屏捏成一行字，发出去能粘回来

「分享这屏」发的是链接，换个环境就点不开（换同事的机器、换账号、发到外部）。所以补一条纯文本的路：**把 `location.search` 打成一行 JSON，粘回哪个环境都能还原同一屏**。

- `packages/shared/src/preset.ts` 收口：`SCREEN_PRESET_KIND = 'tds-screen'`、`SCREEN_PRESET_VERSION = 1`、上限 4000 字符；`buildScreenPreset(search)` 先剥 `#` 与前导问号再打包（空串回 `null`，默认视图不打包）；`serializeScreenPreset` / `parseScreenPreset` 管出入。解析按**第一个 `{` 到最后一个 `}`** 截取，前后带「同事说：」「就这样」也认；`kind` / `v` 不符、`query` 空或超长一律 `null`，`at` 不合法只丢日期、不丢预置。
- 只打包查询串，不发 URL：筛选、关键字、页码、每页条数、排序、列设置（`hide` / `cols` / `widths`）本来就全在 URL 里，打包查询串等于打包了整屏；而链接换个 base 就失效。
- 落点是列表工具栏上两颗灰线胶囊（在「存为视图」之后）：「分享这一屏」走 shared 的 `copyText`，复制不了（iframe、http 局域网页）就把文本塞进弹层让人手抄；「套用预置」开一个 `.tds-preset-panel`（提示 + textarea + 错误 + 取消 / 套用），套用就是把整段查询串塞回路由（Vue `route.path + '?' + query`、React `navigate('?' + query)`）—— **多选筛选的重复键靠整段串原样带过去**，不用 `Object.fromEntries` 重建。
- 字典新增 10 个键（`ui.presetCopy` / `presetPaste` / `presetCopied` / `presetEmpty` / `presetTitle` / `presetHint` / `presetPlaceholder` / `presetApply` / `presetApplied` / `presetInvalid`），两份 spec 同步 enUS。

实测：`preset.test.ts` 7 条（前导 `?` 与 hash 都剥掉、空串不打包、`build → serialize → parse` 往返一致、前后带聊天文字仍认、`kind/v` 不符或 `query` 空/超长一律 `null`、坏日期只丢 `at`）；双端真 Edge：Vue `?status=open&pageSize=20&sort=dueAt:desc` → 点「分享这一屏」，剪贴板是 `{"kind":"tds-screen","v":1,"query":"status=open&pageSize=20&sort=dueAt:desc","at":"2026-12-25"}` → 粘回「套用预置」套上 `status=doing&pageSize=10` 那段，地址变 `?status=doing&pageSize=10`、表里 5 行与接口 `total=5` 一致；贴一句读不懂的话，弹层留着、URL 不动、框里说「这段预置读不懂」。冒烟两端各 10 项。React 侧顺带确认一件事：链接里塞非法排序键（`sort=updatedAt:desc`，`updatedAt` 不在 `TICKET_SORT_KEYS` 里）会被页面规范化掉，所以预置里带的是合法键。

边界：预置是文本不是链接，**不含站点地址**；也因此换了 spec、删了列之后，老预置里的旧列会被页面丢掉（与列设置同一条规则）。4000 字符足够装下正常一屏（十几个参数），超长的就是坏了。

### 共享视图：把这一屏发给同事，他那边直接能套用

复制链接解决的是「临时看一眼」，可「我们组每天就看这一屏」还是得每次贴链接。这一轮让视图本身能跨账号：**自己的视图还能发布到集合的共享区，别人打开列表就在下拉里看到，选一下就是同一组筛选**。

- 存储：新端点是 `/shared-preferences/<key>`，键沿用视图那套（`views:tickets` / `views:customers`），**只是换了个桶**。个人偏好是「我的」，共享偏好是「这个集合的」。`packages/shared/src/preferences.ts` 里 `readSharedPreference` / `writeSharedPreference` / `clearSharedPreference` 与个人那三兄弟同一套守卫（没后端就不发请求、版本不符当没存过）；共享区最后一条被撤回时直接 `DELETE`，不在服务端留一个空数组。
- 权限：**读只要登录，写要这个集合的写权限**（`tickets:write`）。mock 里按 `key` 冒号后半段推集合名，没权限回 403 并写清缺哪个；前端拿到 `false` 就照实说「共享失败：需要这个集合的写权限」，不假装发布成功。只读账号（`viewer`）验证过：`GET` 200/404，`PUT` 403。
- 契约：ui-kit 的 `SavedViews` 多四个 props——`sharedViews`、`activeSharedId`、`shareLabel` / `unshareLabel`、`sharedHint`，多两个事件 `publish` / `unpublish`。共享条在下拉里带「共享 · 」前缀，value 加 `shared:` 前缀——**因为「自己发布的共享视图」与个人那条是同一个 id**，不加前缀两个选项的 value 会撞，选中后分不清是哪一段。
- 只读语义：选中共享条时只显示一句说明（页面拼好「由 林一 共享，只能套用」，没名字就退回「同事共享的视图，只能套用」），改名 / 置顶 / 上移 / 下移 / 删除一概不渲染——这些操作改的是「我的视图」，别人的视图不该被动到。自己发布出去的那条仍算自己的：按钮组照旧，只把「共享给同事」翻成「取消共享」。
- 一处容易做错的地方：自己发布的视图与共享区里那条 search 相同，两边的「命中」判断会同时成立。页面先判「自己的视图命中」再判共享条（`activeSharedView` 在自己的 `activeView` 命中时让位），否则自己那条一发布就变成只读态，连改名都点不到。

实测：`npm test` **806 用例**（shared 3 条：读的路径编码、404/版本不符算没有、PUT 403 回 false 与无后端零请求；ui-kit 两端各 4 条：共享条进下拉且 `shared:` 前缀、选中共享条只给说明与「取消共享」、自己的视图才给「共享给同事」、发布过翻成「取消共享」；生成器的领域层 1 条：按 id 回查发布者、`mine` 判定、坏条目连同 owner 一起丢），`npm run verify` 通过（37 文件 + 双端 build），`npm run smoke` **254/254** 全绿（每端 13 项：存视图后出现「共享给同事」、发布后说「已共享给同事」、共享区里真有这条且 `owner` 是 admin、按钮翻成「取消共享」、发布后自己那份仍可改名、撤回后说「已取消共享」且共享区清空、只读账号读得到写被 403 挡、同事共享的条能套用并点名、套用时改名与删除都不在）。

边界：**逐条版本校验，但仍是整份 `PUT`**。每条共享视图带一个 `rev`（发布 / 再发布各加一，`parse<Entity>SharedViews` 把旧数据里没有的一律当 0）。发布与撤回都先 `GET` 远端最新那份，只动我这一条（别人的视图原样留在 `next` 里，不会再被本页那份旧列表抹掉），并且要求远端那条的 `rev` 等于我手上那份的 `rev` —— 对不上就是「这期间有人改过它」，回一句「这条视图刚被别人改过，没覆盖；刷新后再试」，一个字节都不写（实测：发布后 `rev=1`，后台把它改成 `rev=2`，页面上点「取消共享」→ 提示冲突且共享区仍是 `rev=2`）。两个人**同时**发布仍可能后写的赢：整份 `PUT` 没有服务端 CAS，真要防住得做成逐条端点（`PUT /shared-views/<key>/<id>` 带 `If-Match`）。UI 上只有 `mine` 的条目给「取消共享」，服务端并不按 owner 拒绝，有写权限的人理论上能覆盖整份。

冒烟在「共享视图」这一段加 4 项 ×2 端：发布时带 `rev=1`、别人改过之后点取消共享报冲突、冲突之后共享区还是他那版（`rev=2`）、发布与撤回都不再抹掉别人的条。

### 字段级编辑权限：按钮级权限不够用了

前面所有权限都是「按钮级」：有 `tickets:write` 就能新建、修改、删除。真实业务里还有更细的一档——**同一张表，某些字段只有特定角色能改**（工单的「处理备注」常常记着客户信息与排查细节，普通处理人可见不可改）。这一轮把这一档做进 spec，而不是散落在页面里：

- spec 的字段新增可选 `access?: { read?: string; write?: string }`，值是权限码。生成器目前只消费 `write`（读权限不做，见边界），校验阶段就拦住非字符串的写法——写成 `true` 会在生成物里静默失效，不如当场报错。
- 领域包导出 `TICKET_FIELD_WRITE_PERMISSIONS: Readonly<Record<string, string>>`（只有声明了 `access.write` 的字段才进表；没声明的业务是 `{}`）。页面与后端对「哪些字段设了门槛」有同一份真相，不用两处抄名字。
- 契约层 `FormInputField` / `FormTagsField` / `FormSelectField` 都加 `readonly?: boolean`，两端 `FormSection` 把它翻译成 TDesign 的 `disabled`（文本框、多行、日期、下拉、标签全走一条路）。`TagPicker` 补 `disabled`：标签照常显示、带 `is-disabled` 灰掉、点了直接 return（不是靠 CSS `pointer-events` 假装不可点）。
- 表单弹层自己判权限：`const auth = useAuth()` + `readonly: !allows(auth, 'tickets:note')`。**值为 `undefined` 的字段不生成这一行**，所以没设门槛的业务，生成物里连 `allows` / `useAuth` 的 import 都不会出现（否则 lint 直接报未使用）。
- 假后端兜第二层：`collections.tickets.fieldPermissions = { note: 'tickets:note' }`，更新（`PUT` / `PATCH /:id`）时**只拦真的改了值的字段**——表单会把只读字段原样一起提交，值没变就不算改，这样「改标题」不会被「备注没权限」误伤。新增 `editor / editor` 账号（`tickets:read` + `tickets:write` + `customers:read`，独缺 `tickets:note`）专门用来演示这一档。

实测：`editor` 登录 Vue，打开工单详情 →「编辑工单」，「处理备注」的 `textarea.disabled === true`、其余五个控件可编辑；改标题保存 → 详情页标题立即更新、`note` 原样保留、mock 只收一次请求。React 同一操作 `textarea.disabled === true`，`admin` 登录则是 `false`（权限差一档，同一份生成代码两种行为）。API 直连：`editor` 的 `PATCH /tickets/T-1 { note }` → `403 { message: '没有改「处理备注」的权限（需要 tickets:note）' }`；`PUT` 带原值 `note` + 新 `title` → `200`；`admin` 改 `note` → `200`；`viewer` 改 `title` → `403`（还是按钮级那道门）。单测新增 4 条（两端 ui-kit 各 1 条 readonly 渲染 + 标签点击不发事件；两个业务各 1 条权限表只含声明字段），四道门禁与 `build:all` 全绿（435 用例，24 个 test 文件）。

边界：这里只管「可见但不可改」；字段级**读**权限是另一档，见下一节；`readonly` 只是界面约束，能绕过 UI 说明不了什么，真正的门在服务端（`note` 一改就 403）；新建路径不校验字段权限（空值提交等于没写，`editor` 新建时 `note` 留空即可）；批次 `PATCH` 只开放枚举字段，`note` 是文本字段，天然不在那条路径上。

### 字段级读权限：这个字段你别看见

写权限只解决「能不能改」，还有更硬的一档——**这个字段压根不该出现在你眼前**（客户的授信额度是商业条款，普通处理人连数字都不该看到）。读权限不能只做界面隐藏：前端藏了、接口还在返回，抓个包就漏了。所以这条路是「服务端先裁，前端再藏」：

- spec 同一处 `access.read`，生成器导出 `CUSTOMER_FIELD_READ_PERMISSIONS`（tickets 没有声明，就是 `{}`）。校验与写权限同一套：值必须是权限码字符串。
- 列表页：没读权限的列**直接不在列集合里**——列设置里看不到、顺序里没有、导出 CSV 不会带上（导出按可见列拼，天然跟着走）。不是渲染时藏一格：那样列宽、顺序、`hide=` 链接都会留一个幽灵列。
- 详情页：字段还在（客户档案少一行反而像坏了），值换成「无权查看」。想看得找有权限的账号，而不是看一片空白。
- 假后端：`collections.customers.fieldReadPermissions = { creditLimit: 'customers:credit' }`，列表、详情、导出、写回四条出参路径统一按 `permissions` 剥字段。`admin` 补了 `customers:credit`，`editor` / `viewer` 拿到的 JSON 里根本没有这个键。
- 没声明读权限的业务，生成物**一个字都不变**（不生成过滤段、不多引 `allows` / `useAuth`），避免为了一个还没人用的能力把两份代码都写脏。

实测：`editor` 登录，Vue / React 客户列表列设置都是 `8/8`（客户名、负责人、等级、状态、签约日期、备注、更新 + 编号），表头没有「授信额度（元）」；详情页该行显示「无权查看」，其余字段照旧。`admin` 同一页面是 9 列、详情显示 `2,000,000`。API 直连：`editor` 的 `GET /customers/C-1001`、`GET /customers`、`GET /customers/export` 三处回包都没有 `creditLimit` 键，`admin` 三处都有。单测新增 2 条（两个业务各 1 条：读权限表只含声明 `access.read` 的字段），四道门禁与 `build:all` 全绿（437 用例，24 个 test 文件）。

边界：权限是**登录时就定下来的**（`permissions` 随会话落盘），后台改了角色不会自己变——怎么在会话里重新拿一次，见下面几节；读权限只影响展示与出参，排序这一层后来也补了（见下一小节）；当时表单与保存还没跟上这一档（「能写不能读」的账号改不动任何一行），后来补了，「看不见的字段：表单不该要，保存也不该写坏」两节之后再说；导出仍是服务端出 JSON、前端拼 CSV，所以「没权限就不给这一列」只在前端生效一次，服务端并不生成文件。

### 列都看不见了，就别拿它排

上面那节只解决了「列被摘掉」，但列表状态还活在 URL 里：`?sort=creditLimit` 这种链接照样能被打开，store 会老老实实带着它发请求、再写回链接——列根本不显示，排序却一直挂着，既自欺也给服务端递了个没意义的参数。

- shared 加一个纯函数 `sanitizeSorts(sorts, allowedKeys)`：只留 key 还在可见列里的排序项，订单不变、不认识业务。三条单测（过滤 / 空 list / 全可见原样）。
- 生成的两端列表页：`columnKeys` 一变（挂载、权限刷新）就把 store 里不在可见列上的排序摘掉并重新 `restore`，链接里的 `sort` 随之被清掉；没有读权限声明的业务（tickets）不生成这段。
- 假后端：列表与导出的排序参数都先过一遍 `sortableParams()`，按 `fieldReadPermissions` 剔掉无权字段——自己拼链接也排不了。这一层是兼容后端：就算前端漏了，排序结果也不会被看不见的字段左右。

实测：`editor` 打开 `/customers?sort=creditLimit`，首帧发出 `GET /customers?...&sorts=creditLimit:asc`（服务端已忽略），随后 URL 被清成 `/customers`、重新发一次不带 `sorts` 的请求，列设置仍是 `8/8`、没有授信额度；`admin` 同一个链接正常按额度升序（`C-1003:120000、C-1005:300000、C-1006:450000`）。

边界：进页首帧仍会先按链接发一次（带着隐藏排序），服务端已经不认，随后状态被清；UI 里本来就点不到这种排序（列不存在），这挡的是手拼链接与旧收藏夹里的历史链接；`hide` / `cols` / `widths` 这些列参数在更早的列设置里已经按 `columnKeys` 过滤过，不在这里重复。

### 看不见的字段：表单不该要，保存也不该写坏

列藏了、排序清了，写路径还漏着。`clerk / clerk` 这种「能改客户、看不见授信额度」的账号一打开编辑弹层就撞墙：`toCustomerDraft` 拿不到 `creditLimit`，`String(undefined)` 造出字面量 `"undefined"`，必填校验当场报「授信额度（元）得填数字」——有 `customers:write` 却一行都改不了；就算绕过校验，`toCustomerInput` 也会把空值发上去，把别人的额度抹掉。

- 判定只写一份：生成器产出 `invisibleCustomerFields(canRead)`，复用列表藏列那套 `CUSTOMER_FIELD_READ_PERMISSIONS`；没声明 `access.read` 的业务（tickets）一个字都不变。
- 校验 `validateCustomerDraft(draft, names, [related], hidden = [])`：被隐去的字段在**整条校验链**的第一支加 `!invisible.has(key) &&`（文本、数字、日期、关联、跨字段 `rules` 都改了位置），缺权限就不判它的必填与区间，看得见的必填照旧拦。
- 保存 `toCustomerInput(draft, hidden = [])`：先建对象再 `delete` 隐藏键——整个键不发出去，服务端 `pick(config, body, current)` 就保持原值。
- 回填 `toCustomerDraft`：非枚举字段一律 `item.x ?? ''`（数字走 `String(item.x ?? '')`），后端没给也不会再造出 `"undefined"`。
- 两端弹层真有门时才动：`useAuth` + `allows` 算出 `invisible`（Vue 是 `computed`，React 是普通常量），`formFields` 用 `.filter((field) => !invisible.includes(field.key))` **真正不渲染**那一行（不是 `disabled`），`validate` / `toInput` 的每次调用（含 409 后的 revalidate 与跨实体 rules 分支）都追加 `hidden`。
- store 的本地行也兜住：新建 `?? 0` / `?? ''`，更新 `?? base.x`，不让 `undefined` 落进内存。
- 假后端兜第二层：`PUT` / `PATCH` / `POST` 对读不到的字段**盲写直接 403**，且 `POST` 回包也过一遍 `hideUnreadable`——顺手堵住「新建成功回包把隐去字段带回来」的泄露。新账号 `clerk / clerk`（`tickets:read`、`customers:read`、`customers:write`，独缺 `customers:credit`）就是为演示这一档加的。
- 单测 +3（只对有读权限门的实体）：判定命中且保存不发键；缺权限不判必填、看得见的必填照旧拦；后端没给该字段时草稿是空串。

实测（假后端）：`clerk` 登录 Vue，客户列表 `8/8` 列、没有「授信额度（元）」→ 点 `C-1001` 的「修改」，弹层里只有名称 / 负责人 / 等级 / 状态 / 签约日期 / 备注六项，**没有额度输入框**，也没再出现「得填数字」→ 改备注保存，行内更新为 `2026-12-10 17:20:58`；React 同样一遍（`17:21:41`）。换 `admin` 复核同一条：`creditLimit` 仍是 `2000000`，备注是 clerk 改的那句。API 直连：`clerk` 的 `GET /customers/C-1001` 回包没有 `creditLimit`；带 `creditLimit=1` 的 `PUT` → `403`；不带该键的 `PUT`（改负责人）→ `200` 且回包仍无该键。单测 563 用例（28 个 test 文件），`typecheck` / `test` / `lint` / `format:check` / `build:all` 全绿。

边界：这一轮只收了「列 / 排序 / 导出 / 表单 / 保存」五处，筛选在下一节补上；`CustomerInput` 现在长成 `Pick<可见字段> & Partial<Pick<门槛字段>>`，手写调用方少传门槛字段不报错，但服务端按「不改」处理，真要把额度清零得有权限的账号显式传数字；隐藏字段不参与唯一键判重（假后端的 `uniqueFields` 都在可见文本上）。

### 区间筛选：一个字段两个框，读权限连框一起管

「授信额度 ≥ 100 万」「今年签的客户」这类问题，靠「等于某一档」的枚举和关键字都答不了，得能填**起止**。而「能写不能读」的账号一旦有这么一对框，又成了新的漏点：框在屏幕上，等于告诉人家这个字段存在、甚至能靠筛选条数反推数值。两件事一起做：

- spec 上一句 `filterRange: true`（只许 `number` / `date`，枚举已经有多选那条路，写成别的当场报错）。`creditLimit`、`signedAt` 各加一句，其它业务不动。
- 状态不做成对象，还是两个字符串键 `${key}From` / `${key}To`（空串＝不限），URL 同名。读回来的 `read<Entity>Range(raw, 'number' | 'date')` 只放行「有限数字」和 `YYYY-MM-DD`：`1e3` 归一成 `1000`，`abc`、`2026-1-1` 一律当没填——手改链接不该让整张表空掉。
- `match<Entity>` 是**闭区间**（填 `2000000 / 2000000` 能命中 `2000000`），只给一头就单边比；两头写反了自动对调，不让人因为顺序填反而查不到东西。
- 视图名跟着念得出来：两头都有是「授信额度（元） 1000000–2500000」，只有一头是「≥ / ≤」。**这一句也进字典了**：`describe<Entity>Filter(filter, t?)` 接一个 translator（共用 `shared` 的 `Translate` 类型），页面传 `t` 就出当前语言，不传仍按中文兜底 —— 单测和手写调用方一行都不用改。Vue 那一份放在 `computed` 里，`t` 是闭包、`computed` 认不出它依赖语言，所以显式读一下 `locale.value`；React 每次渲染现算，本来就跟着走。
- store 只加一个 `set<Field>Range(from, to)`：清区间时一次改两端、只发一次请求，走的还是 `reloadSoon`——区间本身就是边打字边筛，不必每敲一位都往返。
- 页面 `onFilter` 收到 `xxxFrom` / `xxxTo` 时用当前快照补上另一端，不会把已经填好的那半冲掉。
- 读权限这一侧：筛选区按 `invisible<Entity>Fields` 整块**不渲染**（Vue `computed` + `withoutHiddenRanges`，React 普通常量 + `.filter`），不是把框置灰；权限一变（挂载、点「刷新权限」）就把该字段的起止清空并 `restore`，链接里的 `creditLimitFrom` 随之消失。假后端同步补一层：`filterByRanges(config, rows, params, hidden)` 对读不到的字段整条跳过，手拼链接也筛不出条数差。
- ui-kit 契约多一个 `QueryRangeField`（`fromKey` / `toKey` / `inputType` / `placeholder`），两端 `QueryBar` 各一段渲染：数字是 `Input`，**日期是 `DatePicker`**——`tdesign-*` 的 `Input` 不收 `type="date"`，硬塞进去 React 那端 `typecheck` 就报 `"date" | "number"` 不在枚举里。回传仍走原来的 `change(key, value)`，键是 `fromKey` / `toKey`。
- 单测 +5：ui-kit 两端各 2 条（区间渲染起止两个框、改动按 fromKey / toKey 回传；日期区间换成两个日期选择器），生成物 +3 条（闭区间两端都算且写反自动对调、链接里脏值当没填、视图名三种念法）。

实测（假后端，两端 dev 都在跑）：`admin` 打开 `/customers?creditLimitFrom=1000000&creditLimitTo=2500000` → 匹配结果 1（`C-1001`，2000000）；只给起 `1000000` → 2（`C-1001` 与 `C-1004` 5000000）；写反 `from=2500000&to=1000000` → 同样是 1；脏值 `creditLimitFrom=abc` → 6 条（当没填）；日期区间 `signedAtFrom=2025-01-01&signedAtTo=2025-12-31` → 3 条；日期下界 + 额度上界混着 → 0 条。在 Vue 页面里直接往起框敲 `1000000`（不按回车、不刷新）地址栏即变 `?creditLimitFrom=1000000`、结果变 2 条，再填止 `2500000` 变 1 条；React 5190 同样一遍。换 `clerk`（无 `customers:credit`）打开带三个参数的链接：地址栏只剩 `?signedAtFrom=2024-01-01`，筛选区没有「授信额度（元）」这一块，结果 5 条（`C-1004` 2023-07-18 被日期下界排掉）；React 一致。API 直连对照：`admin` 的 `GET /api/customers?creditLimitFrom=1000000&creditLimitTo=2500000` → `total 1`、写反 → `1`、`abc` → `6`；`clerk` 三个请求都是 `6`（服务端整条忽略）。`typecheck` / `lint` / `format:check` / `build:all` 全绿，`npm test` 570 用例（28 个 test 文件）。

边界：一个字段只有一对端点，不做「区间 + 枚举」共存（同一个字段只能挑一种筛选形状）；日期按 ISO 字符串字典序比，跨时区的「今天」不在这一层；区间不进「按列设置」的显隐——它是筛选条件，不是列；视图能存区间（链接即视图），但视图名里只写数字，不带单位；假后端的区间过滤是「先按区间、再按枚举」串起来的一次 `filter`，条数统计与列表同一口径，不影响导出的列协议。

### 保存先上屏，撞上别人的改动再回滚

改一行要等一次往返：点「保存」之后弹层转圈，列表还停在旧值；更糟的是两个人同时改同一条——后提交的会把前一个人的改动**悄悄覆盖**，谁都不知道。

- 生成的领域 store 改成**乐观更新**：先把这一行改成草稿的样子（远端模式也会 `emit`，屏幕上立刻是新值），再发请求；成功以后以服务端那条为准（`updatedAt` 取服务端的时间），失败则**整行回滚**到请求前那份，再把原因交给页面。
- 版本号：调用 `update<Entity>` 时带上「打开这一行时」的 `updatedAt`；`-api` 只在有值时才往 body 里塞 `expectedUpdatedAt`，没有就维持老请求形状（手写调用方不受影响）。
- 假后端：`PUT` / `PATCH` 发现 `expectedUpdatedAt` 与当前记录不一致，回 **409** + 一句人能看懂的原因 + 当前那条，而不是照单一覆盖。顺手修掉一个坑——原来 `updatedAt` 只到日期，同一天连改两次永远撞不上，现在写操作记到秒（本地时间）。
- 撞上 409 之后不装没事：详情页的保存把「打开这一条时的 `updatedAt`」一并发出去，服务端说被别人改过就**不拿草稿盖别人**——弹层留着不关，提示「这条已被别人改过；你改的那版还在，要覆盖对方的改动就点「仍然保存我的」」，同时重读这一条：详情里的字段先刷成服务端那份，弹层里的草稿原样留着（弹层回填的是「打开那一刻」那条记录，刷新冲不掉它）。
- 「仍然保存我的」才真的覆盖：点它才带 `force: true` 重发一次，服务端跳过版本校验；假后端认这个开关，写之前把 `force` 从 body 里剔除，免得它变成字段。不想覆盖就点取消，草稿丢弃、页面保持最新那份。
- 备用按钮不是弹层私货：`FormSection` 契约多了 `secondary: { label, note }`，Vue / React 各渲染一个描边按钮 + 一句后果说明，不传就不渲染——新建弹层还是原来两个按钮。
- 列表页同一套覆盖入口：store 的 `update<Entity>(id, input, { force })` 把 force 一路传到 writer 和 `-api`（第四参），覆盖时不带版本号；页面从快照里的 `conflict.id` 判断「这次冲突是不是我这一条」，是才把草稿收进 `pendingInput` 并把按钮挂出来。store 顺手把那句 409 文案改成「可以点『仍然保存我的』覆盖，或刷新后再改」，不再让列表顶部提示和弹层里各说一套。第三个参数从「今天」换成选项对象，本地演示的日期戳改成写操作当下取——之前详情页把 `updatedAt` 当第三个参数传进去，其实一直被当成日期用了。
- 冲突在 store 里也留了痕：快照多一个 `conflict: { id, message }`，成功写一次就清空；`PUT http://… 失败：HTTP 409` 这种给开发看的文案在 store 层就换成一句人话。
- 撞了版本不只回滚：`409` 那一步先把行还原成请求前，紧接着按当前筛选重取一遍，让这一行显示**服务端最新那份**，别让人抱着一份已经作废的旧数据继续编辑；`conflict` 留着当线索，成功后照旧清掉。
- 冲突行在表格里标出来：`ListPage` 契约多一个 `conflictKeys`（编号数组），命中的行加 `is-conflict`（警示底色）并在操作列挂一句「已被别人改过」，鼠标停上去说明「列表已刷新成最新」；单条 409 是 `[这一条]`，批量里被拒的可能几条。页面只要把 `snapshot.conflictIds` 传下去，不传就跟以前一模一样。
- 请求在路上时也说得清：乐观更新一上屏，store 就把这一行记进 `savingIds`，列表给它加 `is-saving`（文字转灰）并挂一句「保存中…」，回包（成功或被拒）一起清掉；批量改状态是一次一批在飞，所以那几条一起标。
- 「保存中」这种东西平时看不见——本地假后端几毫秒就回来了。所以 mock 加了个开关：`MOCK_WRITE_DELAY=2500` 时每个写请求晚 2.5 秒才回，慢网下这几百毫秒的状态才验得了（默认 0，行为与以前一致）。
- 单测每个生成物各三条：请求挂起时屏幕已经是新值、带出去的版本号正是打开时的 `updatedAt`；409 时整行回滚、`conflict` 记下是哪条，并且真的重取了当前页（假的取数函数第二次返回「别人改完的」，断言行已换成那份）；带 `force` 再写一次就成功，且交出去的 `expectedUpdatedAt` 是 `undefined`、成功后 `conflict` 与 `error` 一起清掉。另加两条：批量回包里带冲突编号时，带出去的 `expected` 是每条的 `updatedAt`、被拒那条进 `conflictIds`、整页重取成服务端那份；编辑请求挂在一个手动开关上时 `savingIds` 里有这一条、放行后清空。`FormSection` 两端各加一条：给 `secondary` 才渲染、点了回传、不给就没有按钮。`ListPage` 两端各加两条：只有 `conflictKeys` 命中的行带 `is-conflict`、只有 `savingKeys` 命中的行带 `is-saving` 与「保存中…」，不传都没有。

实测：同一条客户连续两次带同一个 `expectedUpdatedAt` 去 `PUT`——第一次 `200`（`updatedAt` 变成 `2026-12-04 11:36:06`），第二次 `409 {"message":"这条已被别人改过（服务端 2026-12-04 11:36:06），你的改动已回滚"}`。详情页两端各走一遍：React 客户 `C-1001`（打开时 `2026-11-28`）→ 后台先改成「别人改成月结 120 天」/`11:45:55` → 保存「我的版本：月结 45 天」：提示与「仍然保存我的」出现，详情刷成对方那份、弹层里仍是我那份 → 点按钮 → 服务端变成「我的版本：月结 45 天」/`11:46:03`；Vue 工单 `T-1` 相同流程（`11:46:29` → `11:46:37`）。

列表页两端也走一遍：React 客户列表 `C-1001` → 后台改成「别人再改：月结 150 天」/`11:57:05` → 弹层保存「列表里我改的：月结 60 天」：行回滚、顶部 Alert 与弹层提示都出现、按钮挂出、草稿不动 → 点覆盖 → 服务端「列表里我改的：月结 60 天」/`11:57:19`，列表那行跟着变；Vue 工单列表 `T-1`（编辑账号，`11:57:55` → `11:58:09`）同样通过。

带标记的这一版（`13:37` 起）：React 客户列表打开 `C-1001` 的编辑弹层（打开时 `2026-11-28`），后台把备注改成「别人先改的：月结 90 天」/`13:37:30`，弹层里保存「我改的：月结 30 天」→ 这一行不再是请求前那份，直接变成对方的备注、更新时间 `2026-12-05 13:37:30`，操作列挂出「已被别人改过」，顶部 Alert 与弹层提示同在 → 点「仍然保存我的」→ 备注变回我那份、`13:37:46`，标记同步消失。Vue 工单列表 `T-1`（编辑账号）同样一遍：对方改成「别人先改的：白屏是 CDN 缓存」/`13:38:12`，行内换成对方标题 + 标记（标题属性写明「列表已刷新成最新」），覆盖后标记消失。

边界：版本只到秒，同一秒内的并发仍会漏判；覆盖是「人看过冲突后显式再点一次」，没有自动合并也没有差异对比；冲突后自动重取的是**当前页当前筛选**，别的页要等下次翻页才更新；批量改状态带的是我见过的那些版本号，没打开过的页里那几条后端按不校验放行；没有后端（纯前端演示）时乐观更新没意义，仍旧是「改内存」。「保存中」只把文字调淡再加一句提示，没禁用那一行的按钮（防重复提交没做）；`savingIds` 也只在远端模式和批量 `PATCH` 时才有，纯本地演示没有延迟就没有标记。

带「保存中」的这一版（`16:57` 起，mock 用 `MOCK_WRITE_DELAY=2500` 启动）：React 客户列表改 `C-1001` 的备注「慢网下看得见保存中」→ 提交瞬间 DOM 读到 `{"saving":1,"flag":"保存中…"}`、行内已经是新备注，3 秒后 `saving:0`、弹层关闭、更新时间落到 `2026-12-05 16:57:16`；再勾 `C-1003` + `C-1004` 批量改「待签约」，2.5 秒窗口内两行同时挂「保存中…」、确定按钮转圈且禁用，回包后两行都变「待签约」、勾选与标记一起清掉。Vue 工单 `T-1`（编辑账号）改标题「Vue 慢网：白屏已修」同样：提交瞬间这一行 `is-saving`、标记文案「保存中…」，3 秒后清掉、更新时间 `2026-12-05 16:58:22`。

### 权限刷新：改角色不用重登

权限是登录时拿的一份快照，落盘在 `tds-auth`。后台把角色改了，本地还按老权限跑——上一段的边界说的就是这件事。这一轮把「重新问一次」补上：

- `refreshSession(store)`（shared）：拿当前 token 再请求一次 `GET /auth/me`，**token 不动、只换 user**，写完落盘并通知订阅者。没登录不发请求；回包结构不对直接报错，旧会话原样保留——一次刷新失败不能把人踢下线（真正的 401 仍由 `onUnauthorized` 统一登出）。
- 壳：`AppShell` 用户区多了「刷新权限」按钮（`refreshLabel` 可改文案），`refreshing` 时置灰显示「刷新中…」，`refreshNote` 一行小字写结果（成功是「权限已更新 · N 项」，失败写原因）。Vue 走 emit `refresh`，React 走 `onRefresh`，两端壳仍然只有这一份逻辑。
- 页面跟着变：列表的列集合是从 `auth` 派生的（`readableColumns` → 列设置 / 顺序 / 导出），详情页的值是 `allows(...)` 的三元表达式——authStore 一通知，这些全部重算，不用刷新页面。
- **值也得重拉**：刚拿到读权限时，旧回包里没有那个字段（服务端按老权限剥过），只放开列只会得到一排空白。生成的列表页监听 `permissions` 签名，一变就 `store.refresh()`；详情页把签名放进加载 effect 的依赖里，重新 `GET` 这一条。没声明读权限的业务（tickets）不生成这段，生成物零变化。
- 假后端：`POST /auth/demo-role { role }`，只换自己的角色与权限、token 不变。真实系统里角色是后台改的，这里只是给「刷新」一个变化来源；角色权限单独一份 `rolePermissions` 常量，否则「改成 admin 再改回 editor」会读到已经被改脏的自己。

实测：Vue 端 `editor` 进客户列表是 8 列 → 点「刷新权限」得到「权限已更新 · 3 项」→ 后台改成 admin 再点，9 列出现，且 C-1001 的授信显示 `2,000,000`（不是空列，说明数据确实重拉过）→ 详情页从「无权查看」变成 `2,000,000`；再改回 editor 点一次，列与「无权查看」立刻回来。React 端反向走一遍：admin 9 列 → 降成 editor 刷新落到 8 列 → 提回 admin 刷新回到 9 列，详情里 `0` 变回 `2,000,000`。两端全程没退出登录、没刷新页面。单测新增 4 条（shared 刷新会话 2 条 + 两端壳按钮各 1 条），四道门禁与 `build:all` 全绿（441 用例，24 个 test 文件）。

边界：刷新只解决「本地快照过期」，服务端到底改没改仍然是后台的事；网络断了就保持旧值，按钮的失败提示会写明原因；刷新不重排列表状态（筛选、排序、分页都还在），只重拉当前一页；**本地权限过期、服务端已经剥了字段时，数字字段会被客户端映射成 `0`**（`asNumber(undefined)` 的既有行为，列/详情会显示 `0` 而不是「无权查看」）——点一次「刷新权限」让本地与服务端对齐，列直接消失、详情回到「无权查看」，这也是这个按钮存在的意义。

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

| 页面     | 业务逻辑所在              | 两端各做什么                                     |
| -------- | ------------------------- | ------------------------------------------------ |
| 首页     | `counter.ts`              | 订阅计数、渲染按钮与输入                         |
| 应用列表 | `apps.ts`                 | 订阅快照、声明列与操作、筛选/分页交给 `ListPage` |
| 新建应用 | `app-form.ts` + `apps.ts` | 把错误贴到输入框、提交后调用 `addApp`            |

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

## 删除：确认文案由页面声明，规则归 demo-domain

`removeApp(id)` 是 demo-domain 的第四个写操作，返回 `boolean`（没找到这个编号就返回 `false`，并且**不通知订阅者**，避免空触发重渲染）。

两个容易踩的点，demo-domain 里已经定死：

- **页码不重置**。删掉当前页最后一条时不会跳回第一页，而是靠 `build()` 里的页码回夹，落到新的最后一页 —— 用户删一条不该被"传"回开头。
- **编号只增不减**。store 内部维护一个递增计数器（初值取现有最大序号 +1），删掉 `A-1011` 再新建，拿到的还是 `A-1012`，不复用旧编号。`nextAppId()` 仍保留，用于"从一批静态数据起号"这种场景。

二次确认写在操作声明里：`confirm` 返回一句「删除后不可恢复，确定删除「应用名」？」，两端 `ListPage` 各自用 TDesign 的 Popconfirm 实现，点「确认」才把 `onAction('delete', row)` 交给页面。demo-domain 不掺和 DOM，也不需要知道有没有弹窗。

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

## 接真后端：一个 `baseUrl` 决定走样例还是走接口

演示默认**不需要起服务**：没配 `VITE_API_BASE` 时，领域包用内置样例数据；配了就走接口。切换点只有一处 —— 每个应用的 `src/api.ts`：

```ts
import { configureApi, connectAuthToApi, createAuthStore } from '@tdesignui/shared';

export const authStore = createAuthStore();

configureApi({
  baseUrl: import.meta.env.VITE_API_BASE ?? '',
});
connectAuthToApi(authStore);
```

`main.ts` / `main.tsx` 的第一行是 `import './api';`。原因不只是「早配置」：ESM 会先求值整棵依赖图再跑 main 的函数体，如果 `configureApi()` 写在 main 的函数体里，领域包在模块顶层读到的仍是「没有后端」。把配置放进一个被**先 import** 的模块，顺序才与谁引用谁无关；生成物的 store 就靠这个顺序在模块求值时确定自己的模式（见下一节）。

每个应用目录都有一份 `.env.example`（`gen:app` 生成的新应用照样带），复制成 `.env.local` 再填地址即可：

```
VITE_API_BASE=http://localhost:8080/api
```

`packages/shared/src/api.ts` 是全局单例，包在 `http.ts` 之上，只有五个出口 + 一个 `api` 对象：

- `configureApi({ baseUrl, timeoutMs, headers, onUnauthorized, recoverUnauthorized, fetchImpl })` —— 合并配置并重建客户端，必须在挂载前调；`recoverUnauthorized` 是 401 自救钩子，返回 `true` 表示已换到新凭证
- `apiBaseUrl()` / `hasApiBackend()` —— 后者是 `baseUrl` 去空后非空，生成的 store 用它决定这一轮 refresh 走接口还是走样例
- `setApiToken(token | null)` —— 统一加 `Authorization: Bearer`；登录成功后调一次，退出传 `null`
- `apiRequest(path, options)` —— 401 时先问 `recoverUnauthorized`（每个请求最多一次），续上了就把原请求重放；续不上（或传了 `skipRecover`）才 `setApiToken(null)` 再触发 `onUnauthorized`
- `api.get / post / put / patch / del` —— 薄封装，行为与 `http.ts` 一致，额外接受 `skipRecover`

回包形状不必约定死：`readRows()` 认裸数组、`rows` / `list` / `items` / `data` / `records`（可嵌一层），`readTotal()` 认 `total` / `totalCount` / `count`（含数字字符串），认不出就退回调用方给的兜底值。后端字段对不上时，生成的 `to<Entity>Item()` 逐字段兜底（文本 `''`、枚举取第一个选项），页面永远拿不到 `undefined`。

`gen:feature` 把这块拆成两个文件，互不循环依赖：

- `packages/demo-domain/src/tickets-api.ts` —— `TICKET_API_PATH`（spec 的 `apiPath`，默认 `/<key>`）、`toTicketItem()`、`fetchTickets(query?)`、`getTicket(id)`，以及写接口 `createTicket` / `updateTicket(id)` / `removeTicket(id)` / `removeTickets(ids)`（`POST` / `PUT` / `DELETE`，id 走 `encodeURIComponent`；批量删除是 `DELETE /tickets` + `{ ids }`，一次请求删一批）
- `packages/demo-domain/src/tickets-store.ts` —— 单例：模块求值时按 `hasApiBackend()` 决定 `source`（有后端就传 `fetchTickets`，没有就 `undefined`），再加一个 `writer`。页面只订阅这一份状态

**服务端分页**：`source` 的签名是 `(query) => Promise<{ rows, total, summary? }>`，`query` 就是当前的筛选条件加 `page` / `pageSize`；「全部」只是界面占位词，`toTicketQuery()` 会把它从查询串里省掉。有 `source` 就走**远端模式**：翻页 / 改筛选 / 重置都直接查服务端，本地不再过滤；没有 `source` 是**本地模式**，全量数据在内存里筛，演示不用起服务。两种模式下页面、`ListPage` 的写法完全一致。

远端模式的两个细节：

- **失败不清空**：请求失败时保留上一页的 `rows`，只把 `status` 置 `error`、`error` 带原因，`ListPage` 照样显示旧数据加一条错误提示 + 重试。
- **统计口径**：服务端分页时当前页的 `rows` 算不出全量分布，所以后端能在回包里带 `summary`（各状态计数）就用它；没带时 `snapshot.summaryKnown` 为 `false`，顶部统计显示 `—` 而不是拿这一页的数字凑。
- **防抖**：关键字输入 250ms 后才发请求，枚举筛选、翻页、重置立即发；并发请求只认最后一次（旧响应回来直接丢弃）。

写操作的语义是**先写远端、成功再改本地**：`addTicket` / `updateTicket` 返回 `Promise<Item | null>`，`removeTicket` 返回 `Promise<boolean>`；远端抛错时本地一行不动，`status` 置 `error`、`error` 带原因，页面据此把弹层留在原地（`FormSection` 的 `error` + `submitting` 两个 props 就是给这个场景的），改完能直接重试。远端模式下写完不猜结果，直接按当前页重新拉一次 —— 编号、分页夹取都以服务端为准。没有后端时 `writer` 的三个方法直接 `resolve`，所以演示模式下的新建/编辑/删除是纯本地、立即生效。

想现场看这条链路：`npm run mock:api` 起假后端（tickets 14 条、customers 6 条种子；`/tickets` 默认每页 10 条，一进去就是两页），再给应用配上 `VITE_API_BASE=http://localhost:8099/api` 重启 dev。翻页、按状态筛、按关键字搜都会在假后端终端打印带查询串的 `GET /tickets?page=2&pageSize=10&status=done`；新建 / 编辑 / 删除走 `POST` / `PUT` / `DELETE`，刷新页面还在。

假后端按「集合」配置（`scripts/mock-api.mjs` 顶部的 `collections`）：`idPrefix`、文本 / 数字 / 日期字段、枚举与状态项、可筛字段、搜索列都写在配置里，路由、分页、统计、写接口是同一套代码。加一个实体只需要再放一份配置 —— 这就是第二个业务 `customers` 落地时暴露出来的第一个缺口：当时 `/customers` 直接 404，因为旧版假后端把 `tickets` 写死了。

日期字段必须单独列进 `dates`：早先 `dueAt` 既不在 `texts` 也不在 `numbers`，`PUT` 时被白名单直接丢掉，页面上改完日期点保存、回包还是旧值（前端拿到的是服务端那条，所以看不出错）。现在 `pick()` 会按 `dates` 原样收字符串（不转数字、不裁格式），`tickets` 的 `dates: ['dueAt']` 就是这一档。

## 登录、守卫与按钮级权限

登录态是 `packages/shared/src/auth.ts` 里一个纯状态机，不碰路由也不碰框架，两端读到的是同一份结论：

| 出口                                                                                               | 作用                                                                                             |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `createAuthStore({ storageKey, version, storage })`                                                | 内存快照 + `localStorage` 落盘；结构被手改坏、版本不符都退回未登录                               |
| `store.setSession(token, user, refreshToken?)` / `store.logout(reason?)`                           | 写入 / 清除会话；`reason` 是给登录页看的提示（如「登录已过期」）；不传 `refreshToken` 时沿用旧的 |
| `store.getRefreshToken()`                                                                          | 读续期凭证（不进快照，页面要不到也不需要）                                                       |
| `store.can(permission)` / `store.canAny([...])`                                                    | 权限判断，支持 `tickets:*` 前缀通配与全局 `*`                                                    |
| `allows(snapshot, permission)`                                                                     | **页面判断按钮的口径**：没配后端一律放行，配了后端才看 permissions                               |
| `signIn(store, {username,password})` / `signOut(store)`                                            | 请求 `/auth/login`、`/auth/logout` 并把结果（含 `refreshToken`）写进会话                         |
| `refreshSession(store)` / `refreshAccessToken(store, path?, { lockTtlMs?, waitMs?, waitStepMs? })` | 前者换 user 不动 token；后者换一对新凭证，见下一节                                               |
| `store.sync()` / `store.lockRefresh(ttl?)` / `store.releaseRefresh()`                              | 跨标签页：重读落盘会话、抢/放续期锁，见「多标签页续期锁」                                        |
| `connectAuthToApi(store, { refreshPath?, expiredReason? })`                                        | token 同步到 `Authorization`；401 先静默续期并重放，续不回来才 `logout('登录已过期…')`           |

「没配后端一律放行」是刻意的：`VITE_API_BASE` 为空是纯前端演示，强制登录只会让第一次 `npm run dev` 的人卡在登录页。配上后端后，未登录访问任何业务路由都会被送回 `/login?redirect=<原地址>`，登录成功后原地返回。

路由层两端各写一份，语义一致（`ui-kit` 不管路由库是谁）：

- Vue：`router.beforeEach` 判 `authStore.get().status`，`/login` 反过来在已登录时重定向到 `/`；登录页不套 `AppShell`
- React：`RequireAuth`（未登录 `<Navigate>`）+ `GuestOnly`（已登录别回登录页）+ `ShellLayout`（布局路由 + `<Outlet />`，切页面不重挂壳）

按钮级权限落在生成页面上：`gen:feature` 会在领域包里产出 `TICKET_PERMISSION_WRITE = 'tickets:write'`，页面用 `allows(...)` 决定「新建」按钮与行内「修改 / 删除」是否出现 —— **没权限就不渲染，而不是渲染出来点了报错**；`openCreate` / `onAction` 里再做一次判断，防止别的入口绕过。

现场验证：`npm run mock:api` 起假后端后，`admin / admin` 能建能删，`viewer / viewer` 只能看列表（没有新建按钮、没有操作列）。假后端对 `/tickets` 一律要求 `Authorization`，所以未登录或凭证彻底失效后列表会变成错误提示并被弹回登录页。

## 静默续期：401 换一次凭证，原请求重放

access token 是会过期的。过期就登出意味着用户正填到一半被扔回登录页，而他其实完全有资格继续——所以客户端同时持两个凭证：`token` 进 `Authorization`，`refreshToken` 只发给 `/auth/refresh`。撞到 401 时先拿 refresh 换一对新的，再把刚才那个请求重放一次；换不回来才认命登出。

三层各管一段，谁都不重复别人的活：

- **请求层**（`api.ts`）只认一个钩子：`recoverUnauthorized?: () => Promise<boolean>`。`apiRequest` 改成循环，401 时问一次钩子，返回 `true` 就 `continue` 重放（`client` 已被 `configureApi` 重建，所以必须重新取，不能缓存）。每个请求**最多自救一次**（局部 `recovered` 布尔，不是模块级），重放又 401 就直接登出，不会无限换。
- **登录层**（`auth.ts`）给实现：`refreshAccessToken(store, path='/auth/refresh')` 读 refresh token、`POST { refreshToken }`、校验 `{ token, user? }`，成功就 `setSession(newToken, newUser ?? 旧 user, newRefresh ?? 旧 refreshToken)` 并回 `true`；任何异常都回 `false`，不抛给上层。它自己带 `skipRecover`——续期接口再 401 说明 refresh 也废了，不能递归重放。
- **连接层**：`connectAuthToApi(store, { refreshPath, expiredReason })` 配钩子。这里必须**单飞**：一页上并发好几个 401 时只发一次续期（`inflight ??= …finally(() => inflight = null)`），因为 refresh token 是轮换的，真发两次第二次必然失效，还会把刚换到的新会话一起带走。

`AuthStore` 只加了两个出口，快照结构没动（既有测试的 `toEqual` 不用改）：

- `setSession(token, user, refreshToken?)` —— 第三个参数可选，**不传就沿用旧值**：后端可以只回新 access token。
- `getRefreshToken()` —— 续期凭证故意不进 `AuthSnapshot`，页面拿不到也就不会误存。

落盘仍是 `tds-auth` 版本 1，`refreshToken` 只是一个可选字段：升级前存下的会话照常能用，只是不能续期，401 时仍退回登录页——不会因为缺字段把人强制登出。

假后端跟着补了两个接口：

- `POST /auth/refresh` —— 只看 body 里的 `refreshToken`，不要求 access 有效（过期了才来换）。**轮换**：用掉的 refresh 立刻从表里删掉，第二次拿同一个来换必回 `401`。回包 `{ token, user, refreshToken }`，access 形如 `mock-<id>~<n>`（序号只为肉眼能看出换过）。
- `POST /auth/expire` —— 把当前 `Authorization` 里这个 access 作废，纯演示/实测用。等价于「等它自然过期」，只是不用等。

实测：Vue 端 `admin` 登录后从 `localStorage` 读到凭证，用 `POST /auth/expire` 作废它，再点「重置条件」触发列表请求 → 页面一行没动、没有登出、没有错误提示，`tds-auth` 里的 token 从 `mock-u-admin~5` 变成 `~7`、`refreshToken` 同时换成新的；React 端同样一遍 `~10 → ~12`，14 行数据一直在。负路径也走通了：先用掉 React 的 refresh token、再作废它的 access，点「重置条件」→ 回到 `/login?redirect=/tickets` 并显示「登录已过期，请重新登录」。API 直连：拿旧 refresh 二次请求 `401`、用换来的新 access 取 `/tickets` 仍是 14 条。单测新增 15 条（`api.test` 5 条：续上后重放并带新 token 且不回调、只自救一次、续不回来回调、钩子抛错也按续不回来、`skipRecover` 不触发；`auth.test` 10 条：凭证随会话落盘并重开可取、老会话无凭证照常登录、登录回包带 refresh 一起存、换到新的一对、只回 token 时沿用 user 与 refresh、无凭证/回包不对/接口 401 都回 false、续期不递归、401 → 续期 → 重放成功不登出、并发三个 401 只换一次、无凭证时仍被动登出）。

边界：续期失败一律按登出处理，**网络抖动也算**（宁可让用户重登，也不留一个半死的会话）；续期请求仍会带上那个刚过期的 `Authorization`，服务端的 `/auth/refresh` 不能依赖它、只能看 body；refresh token 存在 `localStorage`，能被 XSS 读走（真实系统该放 httpOnly cookie，本轮仍是纯前端演示的取舍）；没有「提前续期」，不解析 token 的 `exp`，只在撞到 401 时才换；页面内的并发 401 单飞已经做了，跨页面那一层见下一节；401 登出的那一瞬间，正在拉数据的列表页会闪一次错误态（Vue 会落到错误边界），随后才被守卫送回登录页。

## 多标签页续期锁：两个标签同时过期，只换一次凭证

上一节的「单飞」只在一个页面内有效。开着两个标签页时，两边各自持着同一对凭证：一起过期就各发一次 `/auth/refresh`，而 refresh token 是轮换的——后到的那次必回 401，还会把先换到的新会话一起作废。用户看到的是「明明没退，两个页一起掉线」。

- **先同步，再续期**：`AuthStore` 多一个 `sync()`，重读落盘会话（登录 / 换 token / 换权限 / 退出都算变化）。续期前先调它：落盘的 token 已经不是手上这个，就说明别的页刚换过，直接回 `true` 让请求层重放，**一次网络都不发**。
- **抢锁**：`lockRefresh(ttl)` / `releaseRefresh()`，锁落在同一个 storage 的 `tds-auth:refresh-lock`，值是 `{ owner, expiresAt }`，复用 `readPersisted` 那套版本壳。`owner` 每个 store 实例随机生成，释放只删自己上锁——不会误删别人的。
- **抢不到就等**：每 50ms 看一眼落盘，最多等 4s；等到新 token 就回 `true`，那页既没换成也没放开就按失败处理、交给上层登出。锁带 10s 租期，持锁那页崩了别的页能接手，不会永久卡死。
- **顺手修掉一个真 bug**：`refreshSession`（点「刷新权限」）以前拿**请求开始时**的 token 调 `setSession` 写回。这一趟里如果撞上 401 并续期成功，等于把刚换到的新 token 盖回那个已作废的旧 token，下一脚请求又 401 → 无限刷新。实测两个标签页就是这么转起来的（refresh token 序号一路涨，落盘 token 始终是那个 plain 的 `mock-u-admin`）。现在写回的是 `store.get().token`，并补了单测。

实测（Vue，两个标签页同源共享 localStorage；mock 重启后重新登录 `admin`）：`POST /auth/expire` 作废 `mock-u-admin` 后，第一页点「刷新权限」→ 落盘 token 变 `mock-u-admin~2`、`refreshToken` 变 `rt-u-admin-3`、锁键已清空，页面提示「权限已更新 · 6 项」；第二页（内存里还是那个作废的 token）再点「刷新权限」→ **没有第二次续期**（`refreshToken` 仍是 `rt-u-admin-3`，真换过会变成 `rt-u-admin-5`），token 直接跟到 `~2`，页面同样提示更新、没被弹回登录页。单测 +7（跨页已换过就不发请求；两页并发只发一次且两页都拿到新凭证、锁用完即释放；锁被占又等不到 → `false` 且不发请求；锁过期可接手；别的页退出后 `sync` 变 `anonymous` 并只通知一次；别的页刷了权限（token 不变）只跟 user；刷权限途中续期不把旧 token 写回），合计 **560** 用例。

边界：这把锁是 localStorage 的 best-effort——读写之间没有原子比较交换，两个标签在**同一毫秒**里写锁理论上仍可能都抢到，兜底是「等不到新 token 就登出」，最坏结果是一页重登；`sync()` 只在续期那一刻触发，别的页退出 / 换 token 不会立刻反映到当前页（下一次请求或点「刷新权限」才同步）；等待上限 4s，跨网慢到这个数就按失败登出；锁只在同源同 profile 内有效，跨设备无效。

鉴权这边还剩一件事没做：服务端按路由下发的菜单与导航（字段级读写在前面几节已经补上）。

## ui-kit：同一套 props，两份展示件

跨框架的**渲染**没法共享，所以 ui-kit 不追求「一份代码两端跑」，它共享的是**组件契约**：同一组 props 名字与语义，两端各写一份实现，样式全部来自 `@tdesignui/theme`，谁都不许在页面里再拼一遍骨架。

| 组件            | props                                                                                                                                                                                                                                                                                             | 用在哪儿                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `PageHero`      | `title` / `subtitle?`                                                                                                                                                                                                                                                                             | 三个页面的标题区                                         |
| `StatBar`       | `items: StatItem[]`（`key` / `label` / `value` / `theme?` / `variant?`）                                                                                                                                                                                                                          | 页面顶部的数字概览（一栏多块）                           |
| `TagPicker`     | `label` / `options` / `selected` / `text?` / `error?` / `labelClass?` / `inline?` / `multiple?` / `allValue?` + 选择回调                                                                                                                                                                          | 筛选区、新建页、编辑弹层的分类与状态                     |
| `SearchSelect`  | `label` / `value` / `options`（兜底候选）/ `search`（`run(keyword)` + 两句文案）/ `placeholder?` / `hint?` / `error?` / `readonly?` + 选择回调（空串 = 清除）                                                                                                                                     | 关联字段的先搜再选（防抖、加载、空结果都在组件里）       |
| `EmptyState`    | `description`                                                                                                                                                                                                                                                                                     | 列表空态 / 加载失败的兜底文案                            |
| `ErrorState`    | `title?` / `description?` / `detail?` / `actionLabel?` + 操作回调                                                                                                                                                                                                                                 | 404 页、渲染崩溃页                                       |
| `ErrorBoundary` | `title?` / `description?`（包住子树，Vue 用 `onErrorCaptured`、React 用类组件）                                                                                                                                                                                                                   | 两端 `App` 里包住 `router-view`                          |
| `AppShell`      | `product` / `stackLabel?` / `hint?` + 导航插槽 + 内容插槽                                                                                                                                                                                                                                         | 应用外壳：导航、主题开关、页脚、边界                     |
| `ListPage`      | `title` / `stats?` / `query?` / `columns` / `rows` / `rowKey` / `actions?` / `rowClickable?` / `selectable?` / `selectedKeys?` / `batchActions?` + 分页与状态 + 回调 + `#toolbar`                                                                                                                 | 列表页：概览、筛选、表格、多选、分页、空态错误态一次排好 |
| `DetailPage`    | `title` / `subtitle?` / `backLabel` / `fields: DetailField[]` / `sections?: DetailSectionGroup[]` / `status`（`loading` / `ready` / `error` / `missing`）/ `error?` / `missingText?` + 返回回调                                                                                                   | 只读详情：标题、返回、字段网格、四态切换                 |
| `QueryBar`      | `fields: QueryField[]`（`input` / `tags` 两种字段）/ `resetLabel?` + 变更回调                                                                                                                                                                                                                     | 查询区，被 `ListPage` 复用，也可单独用在非列表页         |
| `SavedViews`    | `views`（`id` / `name` / `pinned?`）/ `activeId?` / `defaultName?` / `hint?` / `saveLabel?` / `renameLabel?` / `pinLabel?` / `unpinLabel?` / `moveUpLabel?` / `moveDownLabel?` / `deleteLabel?` + `apply` / `save(name)` / `rename(id, name)` / `pin(id, pinned)` / `move(id, offset)` / `remove` | 列表工具栏：选一条存过的视图、存当前这屏、删掉它         |
| `FormSection`   | `fields: FormField[]`（`input` 可带 `inputType: text/password/number/date/textarea`、`tags`）/ `hint?` / `error?` / `submitting?` / 提交取消文案 + 字段变更回调                                                                                                                                   | 新建 / 编辑表单：字段、错误回填、保存取消一次排好        |

```ts
// 两端入口不同，组件名与 props 完全一样
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/vue';
import { EmptyState, PageHero, StatBar, TagPicker } from '@tdesignui/ui-kit/react';
import type { StatItem } from '@tdesignui/ui-kit/contract';
```

`ListPage` 是这次收敛的重点：列表页里「标题 + 概览 + 筛选 + 表格 + 分页 + 加载中 / 空态 / 错误态 + 重试」这套排列组合，原本每个页面两端各写一遍（账单页 116 行；应用列表页 Vue 282 行 / React 300 行），现在只剩「声明」——列怎么取值、什么条件下出哪个按钮、有哪些筛选项。列与操作都是数据不是模板：`text` / `tag` / `when` / `confirm` 全是纯函数，所以领域包不用认识 DOM，两端也不用各写一份渲染逻辑。现在账单页两端各 92 行、应用列表页 240 / 232 行（剩下的主要是编辑弹层，那是表单的活），其中约 20 行是模板属性换行，剩下的全是列定义与回调；再往下压就要进入「一份规格生成两份页面」的阶段。

几个约定：

- `contract.ts` 放类型（`StatItem` 这类两端都要用的形状）与**纯布局函数**：现在只有一个 `resolveDetailWide(fields) → boolean[]`，把「详情页两列里哪几个字段该占整行」算清楚（`wide` 分段 + 每段奇数补平），两端 `DetailPage` 都调它，免得同一套补平规则各写一份、还各错一次。除此之外不放逻辑、不碰 IO，避免又长成一个领域包；它自己的单测在 `packages/ui-kit/src/contract.test.ts`。
- 选择回调的写法按框架习惯：Vue 是 `@pick`，React 是 `onPick`，这是唯一一处「名字不一致」
- 包是 `private` 且 peer 依赖 vue / react / tdesign 全部 optional，两端各用各的，不会互相拖依赖
- `inline` 控制布局：筛选区一行（标签与选项并排），表单里两行（标签在上、选项在下并各自换行）
- 组件有单测（两端各一份，见「组件测试怎么跑」）：测的不是 TDesign 本身，而是**我们这层的契约** —— props 缺失时留不留空行、`theme` / `variant` 有没有落到 `data-*`、点击有没有把值回传、没有 `actionLabel` 会不会多渲染一个按钮、边界能不能在重试后恢复
- 回调命名同样按框架习惯：`ErrorState` 的按钮在 Vue 是 `@action`、React 是 `onAction`；`ErrorBoundary` 的重试是组件内部的事，调用方不用管

## 组件测试怎么跑

`vitest.config.ts` 拆成三个 project，互不打扰：

| project    | 环境  | 覆盖范围                                           | 为什么                             |
| ---------- | ----- | -------------------------------------------------- | ---------------------------------- |
| `domain`   | node  | `packages/*`（除 ui-kit 两端展示件）的领域包与契约 | 纯逻辑，起进程最快，不装 DOM       |
| `ui-vue`   | jsdom | `packages/ui-kit/src/vue`                          | 需要 `@vue/test-utils` 挂载 SFC    |
| `ui-react` | jsdom | `packages/ui-kit/src/react`                        | 需要 `@testing-library/react` 渲染 |

`domain` 的排除范围是 `!packages/ui-kit/src/{vue,react}/**` 而不是整个 ui-kit —— 以前一刀切排掉，`packages/ui-kit/src/*.test.ts` 写了也不会被跑到（`contract.test.ts` 就是这么被漏掉的），它测的是两端共用的纯函数，本来就该归 `domain`。

```bash
npm test                        # 三个 project 全跑
npx vitest run --project ui-vue # 只跑 Vue 展示件
npm run test:watch              # 监听模式
```

Vue 侧用 `mount` + `findComponent(Switch).vm.$emit('change', true)` 模拟开关；React 侧用 `render` / `screen` / `fireEvent`。两处共同的坑写在测试里：**错误边界只在「挂载后的重渲染」路径上抛错才捕获得到**——首次挂载就 throw 时，Vue 会把错误冒到 app 层（React 类型化边界能拦，但同样会打 console.error），所以用例先用正常内容挂载，再翻转一个 `ref` 让它重渲染时 throw，这样测到的才是线上真实的崩溃路径。

主题是全局单例，每个用例结束都 `themeStore.set('light')` 复位，避免用例之间串味。

## 端到端冒烟：一条命令，两端各走一遍主链路

单测只测 `packages`，页面里「点下去到底跳到哪」它测不到；每轮改完靠手点浏览器又慢又容易看走眼。所以补了一个真浏览器脚本：

```bash
npm run mock:api      # 一个终端：假后端 8099
npm run dev:vue       # 另一个：5180
npm run dev:react     # 再一个：5190
npm run smoke         # 跑冒烟：默认两端都跑
```

`SMOKE_ONLY=vue npm run smoke` 只跑一端；`SMOKE_VUE_URL` / `SMOKE_REACT_URL` / `SMOKE_API_URL` 可以换地址。它会先核对假后端是不是种子状态（customers 共 6 条），不是就退出并提示先重启 `mock:api`——冒烟必须从一个确定的起点开始跑。

浏览器优先用本机装的 Edge、其次 Chrome，都没有才退回 playwright 自带的 chromium（那需要先 `npx playwright install chromium`）。当前跑的是 **222 项**（Vue 112 / React 110）：两端各登一次 `admin`、客户列表 6 行、删被引用的 `C-1001` 后横幅给出 5 条去处、第一条指向 `/tickets/T-1`、点完地址真的变成 `/tickets/T-1`、详情页 `h1` 是「工单详情」，Vue 侧 `keyword=T-1` 搜出 6 条（编号进搜索那条），两端再各三条日期面板的：输入框有「请选择日期」、面板完整落在视口内且 `opacity` 是 1、点 15 号写回输入框；剩下的是语言那一条线 —— 落盘生效 3 项、中文/英文各七组文案、TDesign 分页、账号偏好对账与「清库重登」两向验证，再往后是同源第二个标签页不刷新跟着换语言的 3 项（见「语言切换」里「多标签页」），以及英文下存视图默认名的 2 项（`In progress` / `All tickets`）。再往后是导入、附件与「骨架 / 键盘 / 上下条」三段（各端 6 项，见「首屏骨架、键盘捷径与详情页上下条」）。

**视觉那几刀也进了冒烟**（`visualChecks`，每端 32 项，共 64 项）。它们不是截图比对，只读布局与计算样式——截图会跟着字体渲染与开关差异抖，断言会；所以钉的是「能不能看出右边还有列」这类可由 CSS 结构判定的事实：

| 断言                   | 钉住的东西                                                                                                            | 失败意味着                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 右缘提示「右边还有列」 | `.tds-table-wrap` 真的溢出（`scrollWidth > clientWidth`）且挂着 `has-more-right`                                      | 溢出容器忘了加类，或列宽算错到不溢出                         |
| 表头吸顶               | `thead th` 计算出的 `position` 是 `sticky`                                                                            | 后来的规则（如给 resizer 的 `position: relative`）把它压掉了 |
| 首列冻结               | 冻结单元格 ≥ 2 个、编号列 `left` 是 `48px`                                                                            | 勾选列宽度与 `colgroup` 又对不上                             |
| 操作列钉右边           | 操作列表头 `position` 是 `sticky`、`right` 是 `0px`、底色不透明                                                       | 列一多，宽表滚到中间就找不到「修改 / 删除」了                |
| 横向滚开画分隔         | 滚到 `left=320` 后出现 `has-left-scroll`                                                                              | scroll 监听没接上，或阈值写错                                |
| 弹层整块在视口内       | `.t-dialog` 的 `bottom ≤ innerHeight`                                                                                 | TDesign 的 `padding-top: 20vh` 又被顶上去了                  |
| 保存按钮吸底           | `.tds-form-actions` 的矩形落在 `.t-dialog__body` 内                                                                   | body 的 `padding-bottom` 又漏出滚动内容                      |
| 窄窗口让宽             | 视口 520 时弹层宽 `≤ 488`                                                                                             | `max-width: calc(100vw - 32px)` 被内联 `width` 顶掉          |
| 窄窗口并一列           | `grid-template-columns` 只剩 1 列                                                                                     | `auto-fit / minmax(240px)` 被改回固定两列                    |
| 深色阴影换值           | `theme-mode=dark` 且 `--tds-scroll-shade` 与浅色不同                                                                  | 深色下又出现「看不见的阴影」                                 |
| 筛选区不再是一张卡     | `.tds-panel--query` 计算出的背景是 `rgba(0, 0, 0, 0)`                                                                 | 筛选又套回面板底，一屏里冒出三块白                           |
| 弹层段标题不重复       | 没有任何 `.tds-form-group-title` 与同屏字段标签同名                                                                   | 生成器的「段名＝字段名」去重判断被改坏                       |
| 详情段标题不重复       | 没有任何 `.tds-detail-group-title` 与同屏字段标签同名                                                                 | 同上，只是详情页那条路径                                     |
| 面板不描边、圆角 20px  | `.tds-panel` 的 `borderTopWidth` 是 `0px`、圆角 `20px`                                                                | 又有人给卡片加回描边，大圆角被改小                           |
| 搜索框是圆头灰底       | `.tds-query .t-input` 圆角 `999px`、背景不是白                                                                        | 圆头胶囊被 TDesign 默认描边框盖回去                          |
| 表头不铺底色、行高 54  | `thead th` 背景是 `surface`、首个 `tbody tr` 高 `54px`                                                                | 表头又铺一层灰，或行高被别的规则改掉                         |
| 详情正文一张卡         | `.tds-detail-sections` 圆角 `20px`、背景白，第二个 `.tds-detail-group` 有 `1px` 上边，字段本身无下边线                | 段又散成一张张小卡，或字段又画回格底线                       |
| 页头关键事实成一排     | 页头胶囊正好两枚、label / value 都非空、字段区没有同名标签、胶囊有底色                                                | 事实退回字段区，或胶囊没上底色、成了透明文字                 |
| 条件事实随状态收起     | `T-3`（已完成）页头只剩 1 枚胶囊，且文案不含「截止日期 / Due」                                                        | `when` 条件没编进生成物，或条件判断方向反了                  |
| 概览条能点且点亮       | 3 格带 `data-clickable`；点一格后 `data-active` 1 格、链接带 `status=`、表格行只剩那一状态                            | 概览条退成纯展示，或点了不落到筛选（两处状态各走各的）       |
| 概览条再点退回全部     | 同一格再点一次，`data-active` 回到 0                                                                                  | 没有「点第二下取消」，用户只能靠重置条件出去                 |
| 概览条一主三让         | 生效时 `.tds-statbar[data-has-active]` 在，生效格数字是主题色，其余两格数字是三级色、圆点 `opacity < 1`               | 点亮只亮了自己，旁边三格仍在抢话                             |
| 日期事实说人话         | 值匹配 `YYYY-MM-DD · …`，尾巴是「逾期 N 天 / 剩 N 天 / 今天到期」（英文同义）                                         | `as: 'daysFromToday'` 没编进生成物，或退回成裸日期串         |
| 金额事实带占比         | `C-1005` 已用额度是 `420,000 · 超额 140%`、`C-1001` 是 `1,200,000 · 占额 60%`（英文同义）                             | `as.percentOf` 没编进生成物，或超额没走「超额」那句文案      |
| 事实看关联记录         | `T-9`（客户待签约）只剩 1 枚胶囊且不含截止日期；`T-5`（客户已暂停）是 2 枚                                            | `when.via` 没编进生成物，或取回来的关联记录没带 id 比对      |
| 事实看多选关联         | `T-4`（抄送徐州云仓 + 杭州拾光，后者待签约）页头有「抄送客户」且字段区无同名行；`T-1`（抄送只有合作中的南京恒晟）反向 | 多选没取回那几家，或 `any` 被写成「全部命中」                |
| 收起的落回字段区       | `T-9` 的「处理安排」里出现「截止日期」                                                                                | 条件为假时字段被一起摘掉，那条数据在页面上彻底消失           |

写的时候踩了两个真问题：一是**读 class 要等框架跑完 scroll 事件**——`scrollTo` 是异步的，同一帧里立刻读 `has-left-scroll` 必然读到旧值（Vue 的 ref 更新还要再等一个 tick），所以先把滚动发出去、`waitForTimeout(250)` 再读；二是 **`page.evaluate` 里的 `window` 过不了 lint**（脚本按 node 环境检查，只有文件头 `/* global */` 里列过的名字可用），`localStorage` 已经在白名单用法里，直接写 `localStorage` 就行。窄窗口那 4 项跑完会 `setViewportSize` 还原，深色那 2 项最后把 `tds-theme` 写回 `light` 并刷新——冒烟是串行复用同一个 page，前一段留下的视口与主题会把后一段（标签页同步那 3 项）读到的文案带歪。

它**不在五道门禁里**：要三个进程同时活着、要装浏览器，跑一次两分钟上下，不适合塞进 `npm test`。但它**在 CI 里**：单独一个 `smoke` job，跑的是 `vite preview` 的产物（见「门禁靠什么守住」）。冷启动还有个坑：首页要现编译几百个模块，等 `networkidle` 会在第一次跑时超时挂掉，所以页面打开一律「等目标元素出现」（`openPage`），不赌网络静默。但它至少证明过一次自己会红——第一次跑时「客户列表 6 行」和「keyword=T-1 六条」双双失败，因为默认每页 5 条，只数 `tbody tr` 数不到第 6 行；改成带 `pageSize=20` 直接打开才对上。断言写得能被现实打脸，才算真在测。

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

## 设计基线：这一版的样子是怎么定的

样式全部落在共享层，两端跟着同一份变。重做时按「克制企业级控制台」定的调子，下面几条是不再回退的约定。

**字号与间距**：字号走阶梯而不是随手写像素，间距一律 4 的倍数。

| token                    | 值                                  | 用在哪                           |
| ------------------------ | ----------------------------------- | -------------------------------- |
| `--tds-font-hero`        | 28px                                | 页头大标题（700 字重）           |
| `--tds-font-title`       | 22px                                | 兜底页标题                       |
| `--tds-font-section`     | 16px                                | 面板标题、分段标题               |
| `--tds-font-body`        | 14px                                | 正文、表格单元格、输入框         |
| `--tds-font-label`       | 13px                                | 字段标签、副标题                 |
| `--tds-font-meta`        | 12px                                | 表头、说明、单位                 |
| `--tds-space-1..8`       | 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 | 全部内外边距                     |
| `--tds-content-width`    | 1280px                              | 页面内容宽（表格能多露两列）     |
| `--tds-control-height`   | 36px                                | 输入框 / 下拉 / 按钮             |
| `--tds-table-row-height` | 54px                                | 表格行高                         |
| `--tds-radius-sm…2xl`    | 6 / 10 / 14 / 20 / 28px             | 控件 / 输入框 / 卡片 / 登录卡    |
| `--tds-color-line`       | `#eeeff1`（深色 `#303033`）         | 卡片内的发丝线                   |
| `--tds-color-raised`     | `#ffffff`（深色 `#3a3a3c`）         | 浮在填充上的那一面（分段选中片） |
| `--tds-color-track`      | `#e9ebef`（深色 `#2a2a2c`）         | 分段控件的轨道（比页面深一档）   |
| `--tds-motion-fast…slow` | 120 / 200 / 320ms                   | 悬停 / 进场 / 浮层               |

**面板是页面里唯一的「块」**：概览、筛选、列表都套 `.tds-panel`（自建，不用 TDesign 的 `Card`，免得绑组件内部 DOM）。面板是纯白 + 20px 圆角 + 近乎看不见的 `--tds-shadow-panel`，**不描边**；头 56px、正文 24px，头下也不画分隔线——靠留白分区，线一多整页就碎。概览面板另有 `.tds-panel--stat`：标题只留给读屏（`clip-path` 隐藏），数字条贴顶，整体少占 60px 纵向空间。

**表格一行一件事**：`table-layout: fixed`，单元格 `nowrap + ellipsis`。列宽由生成器的 `columnWidthOf(field, nameField)` 给默认值 —— 名称列与备注列留空吃剩余宽度，编号 96、数字 110、日期 120、枚举 110、普通文本 130、关联 180。所有列宽加起来作为 `<table>` 的 `min-width`，超出容器交给 `.tds-table-wrap` 横向滚动：**不这样兜一下，fixed 布局会把没写宽度的列压成 0**。

**数字列右对齐**：生成器给 `number` 字段的列带 `align: 'right'`，金额与工时可竖直比对。单元格文本走 `formatNumberCell()`（`packages/shared/src/ratio.ts`）：`2000000` 印成 `2,000,000`，空值给空串而不是 `null`。详情页页头一直用 `toLocaleString('zh-CN')`，列表格是同一张表里的同一列数据 —— 两处对同一个数说两种样子，读的人会以为是两个数。

**列宽先够表头，再够数据**：`columnWidthOf()` 给每类字段一个下限（数字 104 / 日期 118 / 关联 172 / 枚举 96 / 其余 130），数字与枚举再跟 `headerWidthOf(label)` 取大 —— 汉字按字号算宽、拉丁字母按 7、加上排序箭头 14 与左右内边距 32。以前数字列一律 110，表头「预计工时（小时）」被裁成「预计工时（小」，而那一列的数字其实只要 104 就装得下九个字符。窄的拉丁表头（英文 `Estimated hours (h)`）交给 CSS 兜底：文字自己省略成「…」，箭头 `flex: none` 不被一起裁掉。

**宽表滚得明白**：`thead th` 相对 `.tds-table-wrap` 吸顶，勾选列与第一列 `position: sticky; left` 钉在左边 —— 横向滚到「操作」列时还认得出这是哪一行。容器高度超过 `min(78vh, 760px)` 才在表格内部纵向滚：十几行整张显示，长列表里页头与分页始终在手边。右缘、冻结列交界各压一道内阴影，滚到底（`has-more-right` 撤掉）/ 还没滚开（`has-left-scroll` 挂上）按 scroll 位置由两端 ListPage 自己切。容器不再留左右 padding：横向滚动时内容会盖住 padding 区，冻结列离边 20px 就会在缝里漏出后面列的文字。

**操作列钉在右边**：13 列的表在 1440 宽的屏幕上也放不下（容器实测 1232），滚到中间时「修改 / 删除」会跟着跑没。所以操作列与左钉编号是同一件事的两头：`tds-table-pin-end` 给最后那列表头与单元格 `position: sticky; right: 0`，底色必须不透明（否则内容从下面穿过去），`has-more-right` 时左缘压一道线 + 一层投影标出「下面还有列被它挡着」。操作列宽度也收成 `OPS_COLUMN_WIDTH = 136`（`ui-kit/src/contract.ts`，以前 160 是给空列留的余量），两端 `colgroup` 与最小宽度计算读同一个常量 —— 这个数以前在两个文件里各写一遍。

**概览要有单位**：`StatItem.unit` 是新字段，`StatBar` 把单位渲染成小一号的灰字。Vue 模板里的普通空格会被编译器吃掉，数字与单位之间用 `&nbsp;`，React 用 `{' '}`。

**概览条不报两遍同一个数**：概览条只讲「这批数据长什么样」—— 总量加状态分布，四格并排。以前末尾还有一格「匹配结果 N」，在接假后端时它和「共 N 个」永远是同一个数字（远端模式下 `totalItems` 取的就是服务端回的 `total`，本来就是筛选后的条数），两块挨着说同一件事。这块连同 `stat.matched` 文案键一起从生成器里删了；筛选命中多少条交给分页脚注「共 N 条」，它本来就在报。冒烟里钉了两条：中文空闲态与英文筛出子集后，`匹配结果` / `Matched` 都不该出现。

**表单标签在框上方**：`FormSection` 的 input / number / date / textarea / 静态下拉一律「标签在上、控件在下、说明垫底」，框里只留占位提示 —— 以前标签在框内，一填内容字段名就没了。弹层传 `columns={2}` 走两列栅格，`textarea` 与声明了 `wide` 的字段占满整行；弹层宽度同步放到 760px。

**弹层按窗口收，保存按钮不跟着沉底**：`760px` 只是常态宽度，`.t-dialog` 上一条 `max-width: calc(100vw - 32px)` 让窄窗口里两边各留 16px；两列栅格改用 `repeat(auto-fit, minmax(240px, 1fr))`，不再靠视口断点猜弹层实际多宽 —— 520px 窗口里自动并成一列（实测 760 / 668 / 488 三档，列数 2 / 2 / 1）。TDesign 默认把弹层从 `20vh` 往下推，900px 高的屏幕就是 180px，加表单本身高度会顶出底边（实测 bottom 954 > 900），压到 `min(20vh, 56px)` 后整块缩进视口内。正文区 `max-height: calc(100vh - 176px)` 自己滚，而「保存 / 取消」用 `position: sticky; bottom: 0` 吸在滚动区底部：工单 9 个字段要滚，但不用先滚到底才看得见保存。`padding-bottom` 从 body 挪到按钮区，按钮下面才不漏出一条滚过去的内容。176 是「顶距 56 + 标题区 62 + 底留白」压出来的余量：以前留 240，`scrollHeight` 828 撞上可视 668，`access.write: 'tickets:note'` 那条备注被推到折叠线以下，首屏根本看不见有这个字段。同时把表单纵向收紧（分组间距 12→10、分段标题下沿 8→6、字段间距 6→5、两列行距 14→12、说明字 12/1.5 → 11/1.45），9 个字段整段落进一屏，备注 `textarea` 完整露出来。

**关联字段的候选不再常开**：`SearchSelect` 只在聚焦或已经敲字时展开候选。以前一进弹层两个关联字段就各摊开十几条，能把整个表单推出一屏。

**登录页是两栏，不是一张孤零零的表单**：以前 400px 单栏居中、副标题折成两行断在「密码。」、三行演示账号糊成一团、整页纯白没有构图。现在 `.tds-login-shell` 是一张居中卡片（`max-width: 800px`、`--tds-radius-xl`、`--tds-shadow-overlay`、`overflow: hidden`），左栏 `.tds-login-brand` 是深蓝渐变品牌块（白字 + 产品名 + 一句副标题，底注用绝对定位贴左下），右栏 `.tds-login-card` 只放表单；`720px` 以下收成一列 `max-width: 420px`，品牌块只留标题行。左栏副标题复用 `login.subtitle`（本轮改写成产品主张，不再是「登录后才能进入」这种说明书腔），演示账号压成一行「`admin / editor / clerk / viewer`，密码同账号」，`login.hint` 也从「token 存 localStorage」这类实现话改成「登录状态保存在本机，刷新不用重新输入」——同样两端共享一份字典，不用各改。`templates/` 里的脚手架同款页面也一起换了 —— 只改 `apps/` 的话，`gen:app` 长出来的新应用会退回旧登录页。

**首页两栏，页头跟着内容左对齐**：`.tds-page > .tds-hero` 由居中改 `text-align: left` 并压到 1080px：标题居中而卡片左对齐，看起来像悬空。正文收进 `.tds-home`（`minmax(0, 1.25fr) / minmax(0, 1fr)`、`align-items: start`、同样 1080px），900px 以下单列；首页比列表页窄一档——它只有两小块内容，铺满 1280 会显得两角空荡。卡片同时从 TDesign `Card` 换成 `.tds-panel` 体系，首页不再和全站两套块。选择器只匹配 `.tds-page` 的直接子元素，包在 `.tds-page-head` 里的页头不受影响。

**筛选行的搜索框跟着标签列走**：列表页搜索框没有标签，两个枚举筛选却有 64px 标签列，于是搜索框会比 chips 左出半个标签宽，看着就是歪的。`.tds-query > .t-input__wrap` 补一条 `margin-left: calc(64px + var(--tds-space-2))` 让两边对齐，模板契约不动（标签列宽度本轮从 72 收到 64，这条偏移量必须跟着改，否则又歪回去）。

**详情页不再留半格空，也不再是一张表格**：两列键值在字段数为奇数时，最后一格会空着（工单「基本信息」的负责人、关联客户段都是）。补平逻辑收进契约层的纯函数 `resolveDetailWide(fields)`：整行字段（`wide`）先把字段切成段，每段内普通字段两两一行，某段普通字段为奇数就把最后那个也提成整行。两端 `DetailPage` 只调这一个函数取 `boolean[]`（Vue 在 computed 里 map，React 在 render 里现算），8 条单测盖住 2 / 3 / 4 个字段、`wide` 分段、`wide` 后落单、native `wide` 保留、空列表与不改入参。为了让 `packages/ui-kit/src/*.test.ts` 真被跑到，`vitest.config.ts` 的 domain 项目把排除范围从 `!packages/ui-kit/**` 收窄到 `!packages/ui-kit/src/{vue,react}/**`。

这一轮又把详情页的外框与格间竖线拿掉了；ColorOS 那一轮再往前走一步：**每段变成一张白卡**（20px 圆角、`--tds-shadow-panel`），段标题是卡片顶端的一句 13px 灰字，字段之间不再画线 —— 两列排下来行数是奇数时，卡内最后一行只有半条线，反而像没画完，改成靠 12px 上下留白分隔。原来四段排下来像四个页签、整页像后台表单，「一页说明」的味道就没了。

**顺手修掉的两个真 bug**：`.tds-note` 原先被定义两次（导航的刷新提示与卡片底部说明），后者覆盖前者；现在导航那条改名 `.tds-nav-note`，两端测试选择器同步。全文引用的 `--tds-color-primary` 在 token 里根本不存在（只有 `--tds-color-brand`），排序箭头、hover、列宽拖拽把手的颜色之前全是失效的，已统一。

**深色不是把颜色反一下**：阴影在深色底上几乎看不见，所以 `.tds-table` 的「右边还有列」除了内阴影（`--tds-scroll-shade`，浅深两值）还压了 1px `--tds-color-border-strong` 内线，冻结列的交界同理；弹层在深色里靠 `border + --tds-shadow-overlay` 浮起来（底色只比页面亮几度，没有描边会糊成一片）。四个应用（Vue / React / billing-vue / billing-react）都在真 Edge 里用深色截过列表、详情、弹层与账单页核对。

### 减法：一屏里只留一条边界

按「简洁大方」这一轮把装饰全往下砍，判据只有一句：**一块面只有一条外边界，内部只用留白分区**。改的都是共享层与生成器，两端与 22 个生成物一次到位。

- **列表页从三张卡变成两块**：筛选不再套 `.tds-panel`，`.tds-panel--query` 把背景、边框、阴影全部透明，条件直接排在页面底色上；标题降成 13px 灰字、头与正文的 padding 归零。于是「概览白条 → 灰底筛选 → 列表白卡」三层关系一眼能认，不再分不清哪块是内容、哪块只是条件。
- **概览条不画格间竖线**：`.tds-statbar` 的 `gap: 0` 改成 24px，格子自己的 `border-left` 删掉，数字 26 → 24px。四格并排靠间距分开，比四根竖线干净。
- **表头只留一条底线**：`thead th` 去掉 `border-top`（面板头已经没线了，再加一条就是双线），行高 42px。
- **视图条只留一个按钮**：没选中视图时，`SavedViews` 里改名 / 置顶 / 上移 / 下移 / 删除五个按钮全是灰的，摆出来只让标题栏变吵 —— 现在它们只在选中视图后出现，没选中时只剩「存为视图」。两端的组件与既有单测同步改（Vue 断言「只有一个按钮」+「选中后六个都在」，React 断言 `queryByText` 为空）。
- **分页的总条数只说一遍**：脚注已经有「第 1 / 3 页，共 14 条」，TDesign `Pagination` 又自带一句「共 14 条数据」，两行叠在一起。给两端 `Pagination` 传 `totalContent={false}`，并补一条 `width: auto`（它默认 `width: 100%`，会把脚注挤到下一行）。
- **段标题与字段名同名时省略标题**：工单的「处理备注」既是段名又是字段名，弹层与详情页同屏出现两三次。规则收在生成器里：`title === fields[0].label` 就把段标题置空（空标题的段本来就只平铺不画标题）。两条 spec 重跑，22 个生成物里 4 个弹层 + 2 个详情页真的变了。
- **表单分段标题不再带下划线**：`.tds-form-group-title` 去掉 `border-bottom`，13px 600 灰字，段与段之间靠 `.tds-form` 的 24px 间距分开。
- **登录页外壳放宽一档**：卡片 760 → 800px、左栏 260–320px、内边距与品牌块字号各松一档，副标题换行不再断在半个词上。

这一轮加了 3 条 × 2 端的冒烟断言把「不重复」钉住：筛选面板的背景必须是透明的、弹层与详情页都不能有和字段标签同名的段标题。失败信息直接打出重复的那个标题，改回来一眼能看见是哪块。

## 参照 ColorOS 15 的那一轮

「简洁大方」再往前走，参照的是 ColorOS 15 那套水生设计的形体：**浅灰底 + 大圆角纯白卡片 + 卡片内只画发丝线 + 重字重标题 + 圆头控件**。仍然全部改在共享层，两端与 22 个生成物一次到位。

- **卡片只靠底色浮起来**：`.tds-panel` 删掉 `border`，圆角 12 → 20px，阴影换成 `--tds-shadow-panel`（`0 1px 3px rgb(16 24 40 / 4%)`，几乎看不见）；头 48 → 56px、正文 20 → 24px。卡片之间靠灰底与 16px 间距分开，不靠描边。
- **大标题走重字重**：`--tds-font-hero` 24 → 28px、字重 600 → 700、字距 -0.6px；副标题从 13 升到 14px（13px 的说明字在灰底上偏小）。
- **控件与卡片共用一套圆角**：TDesign 自己的圆角档位（2 / 3 / 6 / 9 / 12px）整体抬到 6 / 8 / 10 / 14 / 20px，按钮一律胶囊（`.t-button` 直接 `radius-pill`），分页、标签、标签页跟着圆起来。
- **输入框用底色代替描边**：筛选区的搜索框做成圆头灰底（`.tds-query .t-input`，`--tds-color-fill` + `radius-pill`，聚焦才回到白底 + 品牌色边），表单与弹层里的输入框同一套做法（`10px` 圆角、36px 高、悬停才出现一条浅边）。弹层里原来一半白底描边框、一半灰底胶囊，两种语言摆在一起很明显。
- **表格行更高、表头不铺底色**：行高 44 → 54px、单元格左右 12 → 16px；`thead th` 从 `--tds-color-fill` 改成 `surface` + 一条 `--tds-color-line`，白卡里不再嵌一块灰；表头 42 → 44px。
- **详情页每段一张卡**：`.tds-detail-group` 变成白卡（20px 圆角、`--tds-shadow-panel`、左右 24px），段标题是卡内顶端的一句 13px 灰字，字段之间不画线（见上节说明），段间距 28 → 16px。
- **概览条只留一个彩色点**：四个数字原本按状态染成蓝 / 橙 / 蓝 / 绿，四格并排像仪表盘；现在数字统一正文色、30px 700，颜色只留在标签前那个 6px 圆点上。
- **顶栏半透明 + 背景模糊**：`color-mix(in srgb, var(--tds-color-surface) 76%, transparent)` + `backdrop-filter: saturate(180%) blur(18px)`，底部用 `box-shadow: 0 1px 0` 替掉 `border-bottom`，内容从下面滚过时透出一点底色。
- **登录页**：外壳圆角 16 → 28px、去掉描边、阴影加厚（`0 24px 64px`），左栏渐变加一层极光高光不再是近乎纯黑；标题 22 → 24px 700；登录提示条补 10px 圆角。
- **新增发丝线 token**：`--tds-color-line`（浅 `#eeeff1` / 深 `#303033`），只用于卡片内部分行（表格行、分页上沿、弹层按钮区），分块才用 `--tds-color-border`。

深色下这套形体同样成立：卡片靠 `#232324` 与 `#17171a` 的底色差 + 发丝线分块，`--tds-shadow-panel` 换成 `rgb(0 0 0 / 40%)` 补一点分离感。四个应用都用真 Edge 1440×900 @2x 截过浅色与深色两套核对。

## 动效：三档时长、三条曲线

「加些交互效果」最容易做坏 —— 满屏都在动，等于没有重点。所以先定规矩，再只挑几处真的值得动的地方。

- **只有三档时长**：`--tds-motion-fast` 120ms（悬停、按下、底色淡入）、`--tds-motion-base` 200ms（进场、切主题）、`--tds-motion-slow` 320ms（浮层落定）。超过 320ms 的过渡放在列表页上就是黏手。
- **两条曲线各管一段**：`--tds-ease-out`（`cubic-bezier(.2,.8,.2,1)`，起步就到位、尾巴拖长）管所有常规过渡；`--tds-ease-spring`（末尾轻微过冲）只给弹层，落下时有一点分量。
- **只碰 `opacity` 与 `transform`**：宽高、`top` 一律不做动画，否则每次交互都触发重排，十来行的表格会掉帧。

真正动起来的只有这几处：

| 在哪                                | 怎么动                             | 为什么值得动                                       |
| ----------------------------------- | ---------------------------------- | -------------------------------------------------- |
| 换页（`.tds-page`）                 | 淡入 + 上浮 10px，200ms            | 路由切了，眼睛需要知道「这是一页新的」             |
| 概览数字（`.tds-stat`）             | 依次淡入，每格差 40ms              | 四格同时出现像「刷新了一下」，错开才读得出数据到了 |
| 详情页四段卡（`.tds-detail-group`） | 依次上浮，每段差 50ms              | 四张卡一起浮起来，反而像整页在晃                   |
| 弹层（`.t-dialog`）                 | 下落 8px、98.5% → 100%，320ms 过冲 | TDesign 只淡入遮罩，本体是「啪」地出现的           |
| 批量操作条（`.tds-batch-bar`）      | 勾第一行时从下往上推出来           | 它凭空压住表格，会让人以为看漏了一行               |
| 关联字段候选（`.tds-search-list`）  | 弹出，120ms                        | 下拉是一次「展开」，不是一块 DOM 忽然有了高度      |

「有回应」的那一半更细碎，全在悬停与按下这一层：导航胶囊按下缩 3%；主按钮悬停浮起一层 `--tds-shadow-brand`、按下缩到 97%；表格行底色 120ms 淡入（12 行同时跳色会闪）；输入框聚焦套一圈 16% 透明度的品牌色光晕；切深浅色时底板与白卡一起过渡，不再「咔」地换脸。

还有两处不显眼但必须做：

- **键盘焦点可见**：只有 `:focus-visible` 才出 2px 品牌色环（鼠标点不出来），覆盖导航、卡片、按钮、列设置与候选行。
- **尊重系统设置**：`prefers-reduced-motion: reduce` 下所有动画与过渡压到 **1ms**。压到 1ms 而不是 0，是因为 0 会让 `transitionend` / `animationend` 不按预期触发，业务里等动画结束的代码会挂住。

冒烟加了 4 项（每端各 2）：`0.2s tds-rise-in` 确实挂在 `.tds-detail-group` 上、链接过渡不为 `0s`；再用 Playwright 的 `emulateMedia({ reducedMotion: 'reduce' })` 把系统开关打开，读回 `0.001s`，最后恢复。这四条钉住的是「该动的在动、该停的能停」，不是只写在注释里。

## ColorOS 形体第二刀：分段控件、底色与顶栏

第一刀把「块」的形定了（白卡、圆角、发丝线、字重）。这一刀补的是 ColorOS 设置页里另外三样一眼能认出来的东西，仍然全在共享层，两端与 22 个生成物自动继承。

- **筛选变成分段控件**：原来一排选项是 TDesign 的描边标签，排在灰底上像一排按钮；现在是一条 `--tds-color-track` 的胶囊轨道，选中项是浮在上面的白片，圆角 pill、字号 13、文字转品牌色。轨道就是 `TagPicker` 里那层 `Space` 本身，没有多包一个 DOM，间距从 8 收到 2px。
- **表单里的选项也跟着换语言**：去掉描边、换成填充、26px 高、10px 圆角；选中态是 `--tds-color-brand-weak` 底 + 品牌色字。弹层里原来一半白底描边标签、一半灰底输入框，现在同一套。
- **底色加一层顶部色晕**：`.tds-shell` 在纯底色上叠 `radial-gradient(1200px 520px at 50% -260px, 品牌色 7%, transparent 70%)`，一屏高、滚下去就没有。这是「水生」感的来源，同时不碰表格区的对比。
- **顶栏滚出第一屏后加深投影**：用滚动驱动动画（`animation-timeline: scroll(root block)`，`animation-range: 0 120px`），没有滚动监听、没有 JS，列表再长也不掉帧；整段包在 `@supports` 里，不支持 `animation-timeline` 的浏览器就保持原来的一条发丝线。
- **新增 `--tds-color-raised`**：代表「浮在填充上的那一面」。浅色是纯白，深色是 `#3a3a3c` —— 深色下 `--tds-color-surface`（`#232324`）比填充还暗，直接用它当选中片会「陷进去」。

三处踩到的真问题，都是选择器与层级，不是设计：

1. **TDesign 的标签比想象的硬**：`.t-tag--light` 在深色下带 `:root[theme-mode='dark']` 前缀，只写 `.tds-seg .t-tag--light` 会被按加载顺序反盖，选中片一度是块蓝底、圆角退回 10px。写成 `.t-tag.t-tag` 才稳（实测前是 10px，改完是 999px）。
2. **`TagPicker` 在表单里不在 `.tds-form-field` 里**：它跟输入框是并列的两个分支，自带标签与 `.tds-field`。把标签规则挂到 `.tds-form-field` 上等于没写（探针读到的是 TDesign 原样的 `#f2f3ff` + 1px 描边），改挂 `.tds-form` 才对。
3. **分段控件与表单标签互相打架**：两条规则特异性相同，谁在后面谁赢，筛选的选中片一度变成表单那种 `brand-weak`。把表单那条收窄到 `.tds-form` 之后，两边各管各的。
4. **轨道用 `--tds-color-fill` 等于没画**：筛选区本来就排在 `#f2f3f5` 的页面底色上，而 fill 是 `#f5f6f8`，只差三度 —— 截图里整条轨道消失，只剩一块悬空的白片。换成独立的 `--tds-color-track`（`#e9ebef`）才有「槽」的意思；深色对应 `#2a2a2c`，比页面深、比选中片浅。

冒烟加了 2 项（每端各 1）：轨道有底色、选中片与轨道不同色、圆角 `999px`、未选中的标签没有描边 —— 四个条件一起判，少一条都会退回「一排按钮」。

## 概览数字：滚上去，而不是直接换

形体与动效做完之后，概览条还有个说不通的地方：筛选一变，四块数字（共 / 待处理 / 处理中 / 已完成）是**瞬间替换**的，眼睛跟不上哪个数换了。这一刀让它滚上去。

规则写成一个纯函数文件（`packages/ui-kit/src/count-up.ts`），两端共用，不再各写一遍补间：

- `splitCount('14 个工单')` → `{ number: 14, decimals: 0, suffix: ' 个工单' }`。单位、前缀都留在原位，只有中间的数是动的；拆不出数字的展示值（`—`、`N/A`）返回 `null`。
- `nextDisplay(旧显示, 新值)` —— **加载中的「—」不顶掉手里的数字**。列表页每换一次筛选都会先把概览打成「—」等接口回来，照搬就会「数字 → — → 数字」闪两下，第二个数字还是从「—」直接蹦出来的，补间等于没有。这里让旧数先留着，真值回来再滚过去，顺手把「每次筛选概览闪白」那个旧毛病一起治了。
- `interpolatedText(from, to, progress)` —— 260ms，`easeOutCubic`（起步快、收尾稳），小数位跟着**终点**走：工时的 `3.5` 补间过程中不会闪成整数。
- 单位也取**终点**那一边。所以 `6 张 → 14 个工单` 的第一帧是「6 个工单」，不会出现「6 张」滚到一半突然换单位。
- 起点还不是数字（首屏的「—」）就从 0 起滚，和「数字从空白长出来」的观感对上。
- 边界都收住：首帧不动（刚挂载直接给终值）、前后一样不跑帧、`prefers-reduced-motion: reduce` 直接给终值。
- 起点那一帧是同步写下去的（Vue 在 watcher 里、React 在 effect 里），再排 `requestAnimationFrame`。不这么做会先露出一次终值再往回跳。
- 进度用 `performance.now()` 自己算，不用 `requestAnimationFrame` 回调的时间戳 —— jsdom 的时钟原点和 `performance.now()` 不是同一个，用它会让进度长期是负数、数字卡在起点。这个是补间写进单测时踩到的。

数字本身原本就是 `font-variant-numeric: tabular-nums`（第一刀留下的），所以滚动过程中宽度不抖、旁边文字不跟着推挤。

单测 17 项：纯函数 13 项（拆分 / 缓出两端与越界 / 起点终点 / 中点值 / 单位取终点 / 起点非数字从 0 起滚 / `nextDisplay` 三种情形）+ 两端各 2 项组件（先落在起点、400ms 后落到终值、单位跟着新值走；「—」不抹掉数字）。

## 详情页页头：状态往前挪，编号和更新时间退成一行注脚

列表里「处理中」是一枚带色的标签，一眼能扫；点进详情，同一条状态却被塞进「处理安排」段里，跟优先级、工时、截止日期平级 —— 最该先看到的信息反而要往下找。这一刀改页头，仍然只在共享层：`PageHero` 与 `DetailPage`、契约、一条 CSS。

- **胶囊挨着标题，不另起一行**：`.tds-hero-line` 把 `h1` 和标签放进同一个 flex 行（`gap: 12px`、`flex-wrap: wrap`），窗口窄了标签换到标题下面而不是被裁掉；`h1` 的 `margin` 在这里归零，行距由这层给。
- **用 TDesign 的 `Tag variant="light"` 而不是自绘**：颜色来自生成器里本来就有 `statusTheme()` 那一套色板，`light` 变体的底与字正好是色板里那对，跟列表、跟「处理安排」里的那一枚完全同色，不需要第二套状态配色。
- **元信息是一句注脚，不是一排 chip**：编号与更新时间做成 `<ul>`，`li` 之间用 `::before` 输出「·」，label 走三级灰、value 走次级灰 + 500 字重 —— 它是给「想核对是哪条」的人看的，不该跟字段区抢注意力。日期与编号都加了 `tabular-nums`。
- **契约是可选的**：`DetailPageProps` 加了 `badge?` / `meta?`，生成器只在 `item` 有值时才传（`item ? {...} : undefined`）。加载中或记录不存在时页头就只有标题，不会先闪一个空胶囊再填字 —— 跟概览数字那条「加载中的『—』不顶掉数字」是同一个道理。
- **生成器只加两行**：状态字段本来就有 `status: true`，直接拿来出 `heroBadge`（文案 `statusText()`、色板 `xxxStatusTheme()`）；`heroMeta` 固定两条，键是 `ui.id` / `ui.updatedAtFull`，跟着字典走。

三处踩到的坑，都不是设计问题：

1. **往模板字符串里插代码时 `$` 被吃掉**：React 侧生成器写成 `$${n.statusField}Text`，生成物里落下字面 `$statusText`，`npm run typecheck` 在 `@tdesignui/react` 报 4 个 `TS2552`；Vue 侧同样的错在模板里不报错（模板变量不做类型检查），只会在运行时渲染成空白。**所以「重生成之后必跑 typecheck」不是形式**：这一刀只有 typecheck 抓得住。
2. **中文表里没有 `ui.id`**：元信息在中文界面直接显示键名 `tickets.ui.id`。英文表是白名单式映射（zh 键 → `spec.i18n.enUS.ui` 里的键），补中文键时必须同时补英文表那一行，否则英文界面会退回中文。
3. **生成器是「目标存在即拒绝覆盖」，而且不写半个文件**：一个 spec 有 11 个产物，漏删一个就整批不出 —— 上一批产物被删过的页面直接消失，`tsc` 报 `Cannot find module './TicketsPage.gen'`。删要一次删净（两个 spec 共 22 个），再依次跑两条。

冒烟加了 2 项（每端 1）：胶囊与 `h1` 同属 `.tds-hero-line` 且垂直居中对齐（`|Δy| < 6px`）、胶囊高 24px、文案非空、元信息正好两条且 label / value 都非空。少任何一条都会退回「状态藏在字段区里」。

## 状态胶囊：列表、详情、页头是同一个东西

页头做完，屏幕上出现了两种状态标签：页头那枚是 pill（24px 高、999px 圆角），列表行里和详情字段里还是 TDesign 原样的 10px 圆角方标签。同一个「处理中」，换一屏就换个形状，读起来像两套设计。

这一刀只做一件事 —— 把三者收成一条规则：

- `.tds-pill.t-tag` 一条写在 `layout.css`（24px 高 / 左右 10px / pill 圆角 / 12px 600 字重 / 22px 行高），`ListPage`、`DetailPage`、`PageHero` 三处各自挂上 `tds-pill`。颜色不动：还是生成器那套 `xxxStatusTheme()` 色板，浅色深色都由 TDesign 的 `--td-tag-*` 跟着主题走。
- 选择器仍然写成两层 `.t-tag`：TDesign 自己也按 `.t-tag` 挂高度与内距，单写 `.tds-pill` 会被它按加载顺序盖回去（上一轮分段控件踩过同一个坑）。

顺带把「重复」这层也收了。页头既然已经给了编号、状态、更新时间，字段区就不该再列一遍：

- 生成器 `detailFieldEntries()` 不再产出隐式 `id` / `updatedAt` 两行，跳过 `statusField`；`DETAIL_SECTION` 同步不登记状态（否则段表里留一个永远不会被读到的死键）。
- 结果：`基本信息` 从「编号 / 标题 / 负责人」变成「标题 / 负责人」，`处理安排` 少掉「状态」，`处理备注` 不再拖着一条「更新时间」。字段数少了三项，页面上的状态来源只剩页头那枚胶囊 —— 一屏之内同一句话说两遍，读的人会以为它们不是同一件事。
- 手写层仍然能补：`extraFields` 排在生成字段之后，要额外展示什么自己加，生成器不管。

冒烟加了 2 项（每端 1）：行内状态是 `999px` 圆角、24px 高、12px / 600；字段区不再出现「编号 / 状态 / 更新时间」这三个标签（当时 144 项）。

## 详情页页头关键事实：把「要不要现在处理」提到标题下

页头有了状态胶囊和一行注脚，回答的是「这是什么、哪一条、什么时候改的」。但真正决定「现在动不动手」的那几个数——工时、截止日期、客户等级、授信额度——还散在字段区各段里，得往下滚、还得在两列网格里对着标签找。

这一刀在页头加一排**事实胶囊**，两侧仍然是零改页面：

- **契约**：`HeroFact { label; value }`，`DetailPageProps.facts?` 传给 `PageHero`，两端各渲染一份 `<ul class="tds-hero-facts">`。顺序是标题 + 胶囊 → 副标题 → 事实 → 注脚，越靠上越该被先看到。
- **spec 一句话**：`detailFacts: ['hours', 'dueAt']`（工单）/ `['level', 'creditLimit', 'usedCredit', 'signedAt']`（客户）。生成器 `detailFactEntries()` 复用字段区那套 `fieldValueExpr()`——数字千分位、枚举走文案函数、关联字段出名字、**读权限照样过 `allows()`**。所以没 `customers:credit` 权限时，授信额度在摘要里同样显示「无权查看」，摘要不是绕开权限的后门。
- **同一屏不说两遍**：`detailFacts` 里点到的字段会从字段网格和段表里剔掉（`detailFieldEntries()` / `detailSectionMap()` 一起跳），否则标题下一枚「预计工时 6」、下面表格里再一行「预计工时 6」。生成时还会校验：字段必须存在、不能是状态字段（状态已经有胶囊）、不能重复。
- **CSS 只留底色和发丝线**：胶囊是横躺的（灰 label + 600 字重 tabular-nums 的值），不再是竖排小卡 —— 竖排时它更像字段网格的复制品，横排才像一枚「摘要标签」。

顺带把详情正文从「每段一张白卡」收成**一张卡 + 段间发丝线**：段一多，页头下面就是一列悬空的小方块，页面显得碎；收成一张之后是「一页说明」，而不是「一排抽屉」。

冒烟加 2 项（每端 1）：页头胶囊正好两枚、label / value 非空、字段区没有同名标签、胶囊有底色（不是透明）；原来那条「每段是一张卡片」同步改成「正文一张卡 + 段间 1px 线 + 字段无底线」。

踩到一个很像代码 bug 的坑：改完 `layout.css` 跑冒烟，内容、去重、排版全对，只有胶囊的 `backgroundColor` 读出 `rgba(0, 0, 0, 0)`。原因是 `@tdesignui/theme/styles.css` 指向 `src/index.css`，里面是一串 `@import`——dev server 对这段 `@import` 链的 HMR 不生效，浏览器里还是旧样式表。**改共享层 CSS 之后要重启 5180 / 5190 再看冒烟**，否则会去 CSS 里找一个根本不存在的覆盖规则。

## 摘要按记录挑：同一枚胶囊，不同记录说不同的事

上一刀的胶囊有个写得出的毛病：`detailFacts` 是 spec 里写死的白名单。一个「处理中、三天后到期」的工单和一个「已完成、上个月就该交」的工单，页头都挂「截止日期 2026-12-02」——对后者这句话没有信息量，还占掉页头最贵的一行。

这一刀让 spec 能写条件，仍然是「一句声明、零改页面」：

```js
detailFacts: ['hours', { field: 'dueAt', when: { field: 'status', in: ['open', 'doing'] } }],
```

- **条件语言直接复用校验那套**：`when` 就是 `rules` 里那个 `readRuleCondition()`——`eq` / `in` / `notEmpty` / `empty` / `gt|gte|lt|lte`，也能用 `all` / `any` 套组。学一套就够，不用为摘要再记一份语法。
- **条件也能落在关联记录上**（`when.via`）：第十一轮接上的，见「摘要也能判关联记录」一节。单选直接判那一条，多选（第十二轮）把点名的那几家一起取回来，按 `match` 判「任一 / 全部」。
- **生成的是「展开 + 空数组」**，不是 `v-if`：`heroFacts` 里长这样 `...(['open','doing'].includes(String(item.status ?? '').trim()) ? [{ label: …, value: … }] : [])`。两端一个写法，条件为假时这一枚胶囊自己消失，不改布局参数。
- **数字按数值比、其余按去空白字符串比**：spec 里写 `gt: 0` 与写 `eq: 'open'` 都符合直觉，不必记得「枚举要不要加引号」。
- **条件为假时落回字段区，不是消失**：同一个条件也写在字段表那一条上（`...(cond ? [] : [{ key: 'dueAt', … }])`），页头收起的日期会在「处理安排」里出现。第八轮原本是「进了 `detailFacts` 就整块摘掉」，可条件是会随记录变的——摘掉之后打开一张客户待签约的工单，连截止日期都看不见了。现在两边互斥，同一屏只说一次。

落地的两条：工单「已完成就不再提醒截止日期」，客户「只有 `active` 才显示签约日期」——签约日期对已暂停的客户同样没有行动价值。

## 形体第三刀：把列表页的几处噪音收掉

前两刀定的是「块」和「控件」。这一刀全在收噪音，仍然只改共享层（`theme/layout.css` + 两端的 `SearchSelect`），两端与 22 个生成物一次到位。

- **勾选列那串「…」不是数据，是 TDesign 的标签位**：列表每行勾选框右边都挂着一竖列淡淡的省略号，十几行叠起来像一列脏字。四分之一的探针都花在这上面——DOM 里根本没有这段文本（`treeWalker` 只找到编号和标题），`td` 上也没有伪元素，最后靠二分定位到 `.t-checkbox__label`：TDesign 即使标签为空也把这个位画出来。一行 `.tds-table-check .t-checkbox__label { display: none }` 收口。
- **查询区从三行收成一行工具栏**：原来「筛选」独占一行标题、条件另起一行、重置孤零零挂在右上角，一屏里白吃掉两行高度。现在 `display: contents` 把标题栏拆开，整个查询区是三列栅格——`max-content | 1fr | max-content`，标题当最前面的前缀、条件排中间、重置钉右端，按第一行文字**基线**对齐。用栅格而不是 flex 的原因很具体：flex 在 1024 宽时会把整块条件挤到第二行、再把重置甩到第三行；栅格只让中间那列自己内部换行，标题与重置始终留在第一行两端。
- **行内操作平时是安静的次级文字**：以前一屏十几行全是蓝字「修改」+ 红字「删除」，颜色就不再表示任何东西。现在默认 `text-secondary`、悬停才亮成品牌色 / 危险色并给一层淡底（`brand-weak` / `error-weak`），红色留给真要按下去的那一刻。
- **概览格可点，但几何一点不动**：加了 `margin: -6px -10px; padding: 6px 10px` 把内距吃掉，数字位置和不可点时一模一样；悬停只是数字换成本格主题色 + 一层 `--tds-color-fill` 的圆角底。四格并排一旦加底加框就变成四张卡片。
- **页头降一档**：h1 从 700 / 28px 收到 600 / 26px（700 在 26px 上会糊成一团黑），副标题 14 → 13px；事实胶囊内距 7/14 → 6/12、值 15 → 14px，悬停只给一层 `border-strong` + 极轻阴影——这一排是给人看的，不是给人点的。
- **关联字段没选之前不再留一行占位**：`SearchSelect` 原先在输入框上方渲染一行灰字「选择客户档案」（就是 `placeholder`），下面输入框自己还有一个占位「输入客户名称搜索」，同一句话说两遍，弹层里两个关联字段各多一行。改成 `value` 为空就不渲染那一层（多选仍保留已选 chip 的位置），顺带让「客户」「抄送客户」的 label → 输入 → hint 三行顺序一致。
- **顶栏窄屏改成横向滚动 + 16px 渐隐收口**：窗口收到 820 时导航会顶到右侧「浅色」开关上、两排字直接叠住；现在 `.tds-links` 自己滚，右边缘用 `mask-image` 渐隐——不要把一个字硬切一半。

验证按老规矩：`npm run verify`（34 文件 / 702 用例）与 `npm run smoke`（144/144）全绿，1440×900 浅色深色 + 1024 + 820 三种宽度真 Edge 实拍逐张核对。**改共享层 CSS 记得重启 dev server**（`@import` 链不吃 HMR，见上一节）。

## 写操作有回音：把「成功」也说出来

到这一刀之前，整个仓库只有出错会出声：保存成功是弹层一关、删除成功是那一行消失、批量改完是勾选清空、导出成功是浏览器自己弹下载条。人分不清「成了」和「点了没反应」——尤其是删除，一按下去行就没了，没有一句回话。

- **回执是共享层的一件东西**：`ui-kit/src/toast.ts` 是一个模块级队列（`pushToast` / `dismissToast` / `subscribeToasts`），两端各一个 30 行的容器组件 `Toasts`（Vue 用 `Teleport`、React 用 `createPortal` 挂到 `body`），样式只有一份 `.tds-toasts` / `.tds-toast` 在 `theme/layout.css`。页面根部生成时挂一次，谁写成功谁就 `pushToast(...)` 一句。
- **为什么不用 TDesign 的 `MessagePlugin`**：Vue 端它其实能跑，React 端 1.19 的 message plugin 内部还在调 `react-dom.render`——React 19 已经把它移进 `react-dom/client`，于是保存成功的瞬间页面直接抛 `reactRender is not a function`，提示没出来、弹层也没关。与其两端行为分叉，不如自己管这 20 行：颜色走 token、深色自动跟随、TTL 我们说了算。
- **五句话进字典，不写死在页面里**：`ui.created`「已新建「{name}」」、`ui.saved`「已保存「{name}」」、`ui.deleted`「已删除「{name}」」、`ui.batchUpdated`「已更新 {count} 条」、`ui.batchDeleted`「已删除 {count} 条」，英文在 spec 的 `i18n.enUS.ui` 里各一行。名字取 `spec.nameField`（工单是标题、客户是名称），批量的报条数——报总数没用，人要看的是「我刚动了几条」。
- **3 秒、最多 4 条、点一下就走**：`TTL = 3000`，`MAX = 4`（连点几下不该糊满屏），点卡片立刻 `dismissToast`。底部居中是因为顶部已经被顶栏和页头占了，`pointer-events: none` 的容器只让卡片自己接点击，不挡下面页面的滚动。
- **导出不进这条队列**：导出本来就有 `exportHint` 在工具栏上走「正在导出… 12 / 40」「已取消导出」，再弹一条等于同一件事说两遍。

验证：`npm run verify`（35 文件 / 707 用例，新增 5 条队列单测：推一条、3 秒自退、只留最近 4 条、点一下提前关、退订后不再收）与 `npm run smoke`（148/148，两端各加「保存成功出回执」「回执 3 秒后退场」）全绿；1440×900 浅色 + 深色、列表页与详情页真 Edge 实拍核对（Vue / React 都出了「已保存「…」」）。

## 关联双向打通：从工单点进客户，从客户看见工单

到这一刀之前，关联只是一行灰字，有三处断层：工单详情的「客户」写着公司名却点不动，想去看这家客户得回列表重筛；客户详情里没有任何「这家出过什么工单」的地方；就算手工拼一个 `?customerId=C-1001` 跳过去，列表页也不认——查询条上没有这个控件，后端也不会照它筛。

- **正向：字段自己能长成链接**。契约里 `DetailField` 多一个 `href`，`DetailPage` 两端只负责把它画成链接：真 `href` 留着（中键 / 右键开新标签照旧），左键交给页面接的 `follow` / `onFollow` 走路由——组件不认识路由，也不需要认识。生成器对「单选的关联字段」自动给 `href`，spec 不用写一行。样式没走蓝字：正文色 + 1px 虚线底边，悬停才亮成品牌蓝——一整片正文里跳出一个蓝字，比不加链接更扎眼。
- **反向：详情页下面那一块**。ui-kit 新增 `RelatedList`（Vue / React 共用一份 `RelatedListProps` / `RelatedRow`）：一句标题、几行、「看全部 N 条」。行是整颗按钮（点哪儿都算点上），右侧放半句说明与状态胶囊；`total` 不大于画出来的行数时不出「看全部」——一共 3 条却写「看全部 3 条」是纯噪音。spec 侧只有一句 `reverses: [{ to: 'tickets', field: 'customerId', limit: 2, meta: 'dueAt' }]`，生成器去读目标 spec，校验「这个字段确实指回我、是单选、且声明了 `filterHidden`」，再长出取数、行映射与两句话（中英各一份 `ui.reverse.<key>.title` / `.empty`）。取不到只在这一块说一句，不把整页翻成错误态；这一块与上面的字段卡同宽同左缘（`.tds-related` 自己 `box-sizing: border-box` + `max-width: var(--tds-content-width)` 居中，内缩进照字段卡的 `space-6`）。
- **隐藏筛选：只认链接，不占查询条**。`filterHidden: true` 让一个关联字段成为「上下文」而不是「筛选条件」：领域层照旧给状态、`match*` 精确比、URL 往返、`to*Query`，但 reset 时不清它——「你在看哪家」不该被「重置筛选」抹掉。列表页因此多一行 `.tds-scope`：品牌浅底、一个小圆点、「只看「徐州云仓供应链有限公司」的工单」，右边「看全部工单」一键去掉。
- **假后端也得认这个参数**：`filterRows` 以前只认 `config.filters` 白名单，`?customerId=` 被静默忽略（实测 14 条原样返回）。加了 `extraFilters` 之后是 3 条——这一处不修，前面全对、结果全错。

验证：`npm run verify`（35 文件 / 718 用例，新增 6 条 `RelatedList` 单测：截断才给「看全部」、点行与点「看全部」各自交给外层、出错时不显示空态）与 `npm run smoke`（166/166，两端各加 6 项：标题、只取前 2 条、状态胶囊、看全部 3 条、与字段卡同宽同左缘、点一行到工单详情、看全部带上 `customerId` 且列表只筛出 3 条）全绿；1440×900 浅色 + 深色真 Edge 实拍逐张核对，并量了 `.tds-detail-sections` 与 `.tds-related` 的 boundingRect：left 80 / width 1280，两块标题左缘都是 104。

## ColorOS 17 语法：从官网页上抽五条，只抽五条

上一版视觉参照的是 ColorOS 15 的「水生设计」（浅灰底、白卡、发丝线）。这一版对上的是 ColorOS 17 官网（`coloros.com/version/coloros17`），但**整站不能照搬**：那是一张营销长页，18233px 高、一屏一件事、全屏视频与手机实拍，把它的节奏搬进后台等于把信息密度打到零。真正能落到工具界面上的是五条：

- **渐変色是唯一的高饱和元素**。`--tds-gradient-brand`（紫 → 靛 → 青）给主按钮与品牌标记，`--tds-gradient-text`（同一套色，两端压深）给概览条的数字；其余仍是黑 / 白 / 灰。主按钮只覆盖 `background-image`，不碰 `background-color` —— TDesign 的 loading 与 disabled 是改 `background-color` 实现的，一起改会把禁用态也染成渐变。
- **字号台阶是断崖**。页头标题 26 → **32px**、行高 1.24、字距 `-0.02em`（`--tds-tracking-tight`）。再大一档，列表页首屏就只剩标题了 —— 官网敢用 72px，因为它一屏不装别的东西。
- **明度与底色做章节**，不靠分割线：页面顶部两团 9% / 8% 的紫与青（深色下 16% / 12%，同浓度压在 `#17171a` 上等于没画），概览卡自带一层左右淡晕（7% / 6%）与下面的纯白表格卡分层。
- **大圆角 + 毛玻璃吸顶**：顶栏换成 `--tds-glass-bg`（72% 白）+ `saturate(180%) blur(20px)`；卡片圆角仍是 20px，没有继续加大 —— 再大一行 54px 的表格会显得「装在一个圆球里」。
- **进场只做一次、只动不透明度与 10px 位移**：`.tds-page > *` 按 DOM 顺序错开 60ms 落一次（`tds-rise`），表格行不做（14 行各错 20ms 会变瀑布）。`prefers-reduced-motion` 下整段关掉。

顺手调的三处：页面上下留白 12/48 → 20/56，卡间距 16 → 20（`--tds-space-block`），表格行悬停底色掺 4% 品牌色（纯灰的悬停条在灰底页面上几乎没信号）。

**没做的**：官网那套滚动叙事、视差、横滑全屏卡组。后台一屏要装页头 + 概览 + 查询 + 表格，任何「滚动才出现」的东西都会让第二次进来的人找不到入口。

验证：`npm run typecheck` / `npm run lint` / `npm run format:check` 通过，`npm run verify`（35 文件 / 718 用例 + 双端 build）通过，`npm run smoke` **166/166** 全绿 —— 冒烟里那几条视觉硬断言（面板不描边且圆角 20px、表头不铺底色、行高 54px、状态胶囊 24px）一条没动，所以这版视觉是靠加层做的，不是靠改既有几何。1440×900 浅色 + 深色真 Edge 双端实拍逐张核对。

## 概览条与筛选是同一个状态

概览条（共 / 待处理 / 处理中 / 已完成）以前只能看：想知道「6 个待处理都是哪些」，得眼睛往下挪到筛选区，再点一次同样的词。现在那几格自己就是入口：

- **只让颜色说话，几何不动**：可点的格子 `data-clickable="true"`，悬停时数字变成本格主题色、label 转次级色；当前生效那格 `data-active="true"`，数字常亮、前面的圆点加一圈 `box-shadow: 0 0 0 3px var(--stat-accent-weak)`。没有加按钮底、没有加边框——概览条一旦变成一排按钮，它就不再是「一眼看全局」。
- **点第二下就是取消**：点已生效那格 → 回到「全部」。同一个位置两态互切，不用另找一个「重置」。
- **键盘等价**：`role="button"` + `tabindex=0` + `aria-pressed`，Enter / Space 与点击走同一条回调。
- **多选筛选只点亮「恰好一个」**：客户的状态筛选是多选（`readonly CustomerStatus[]`），`statActive` 只在 `filter.status.length === 1` 时点亮那一格；勾了两个就都不亮——亮了会骗人，说「现在只看它」。

冒烟加 4 项（每端 2）：点一格 → 那格 `data-active`、链接带上 `status=`、表格只剩那一状态的行；再点一次 → 回到全部。另加 1 项（每端 1）：`T-3`（已完成）的页头只剩一枚胶囊、且不含「截止日期 / Due」。

**一主三让**：只有一格点亮时，另外几格还在用正文色报数字，看起来像「四格都在说话」。所以 `.tds-statbar` 上挂 `data-has-active`，生效时其余可点格的数字降到三级色、标签前那颗圆点半透明（`opacity: .4`）—— 不是禁用，悬停立刻亮回本格主题色。注意「共」不参与：它不是筛选，永远是正文色。

## 日期说人话：`as: 'daysFromToday'`

`detailFacts` 只能决定「显示哪几个字段」，值仍然是字段本来的样子 —— 截止日期就是一串 `2026-12-02`，读者得自己拿今天去减。可这一排胶囊是给「要不要现在动手」用的，减法应该由界面做。

spec 上加一个 `as`：

```js
{ field: 'dueAt', as: 'daysFromToday', when: { field: 'status', in: ['open', 'doing'] } }
```

生成出来的值是 `2026-12-02 · 逾期 20 天`。三点设计：

- **日期留着**：只给「逾期 20 天」，读者不知道确切哪天；只给日期，又得自己算。两者都要，中间一个 `·`。
- **按日历天算，不看时刻**：`dayDelta()` 用 UTC 构造两端再相减，绕开夏令时「一天不是 86400 秒」；只取 `YYYY-MM-DD` 头，带时区的 ISO 串不会因为时区差一天。`today` 可注入，测试与截图才不会隔一天换一个数。
- **三种处境各一句话**：`逾期 {n} 天` / `今天到期` / `剩 {n} 天`，键在 `messages.ts`（中英各一份），不是拼字符串。空值不拼一个孤零零的分隔点，直接退回「—」。
- **权限先过**：没读权限的人看到的仍是「无权查看」，不是一句人话加半个日期 —— 这条和在字段区取值走的是同一个 `allows()`。

`as` 只对日期字段有意义，写成别的字段生成时直接报错；值不是 `'daysFromToday'` 也不是 `{ percentOf }` 也报错。冒烟加 1 项（每端 1）：`T-1` 的截止日期值必须匹配 `YYYY-MM-DD · …`，且尾巴是三种处境之一。

## 逾期不只是文案，还能当条件筛

上一节让页面上的「逾期 20 天」说成了人话。但「逾期」是这批工单里最该先看的一类，只能在详情页胶囊里看见它，列表上就还是得一行行读日期。所以 spec 在日期字段上加一句：

```js
{
  key: 'dueAt',
  type: 'date',
  label: '截止日期',
  overdue: { label: '只看逾期', statusField: 'status', ignoreStatus: ['done'] },
}
```

生成出来的是四样东西，而不是一个按钮：

- **一个判据**：`isTicketOverdue(item, today = new Date())`。先看状态是否在 `ignoreStatus` 里（做完的事，日子过没过都不算），再交给 `dayDelta()` 按日历天比。没填日期、或日期不成形一律**不算**逾期 —— 宁可漏报，也别把一片空值标成红的。`today` 可注入，单测不会隔一天换答案。
- **一个筛选条件**：`TicketFilter.overdue` 只有两个值 —— `''`（不限）和 `'1'`（只看逾期），并进 `matchTicket`。它没有「只看没逾期」那档：那不是同一件事的反面，而是一句没人会点的话。
- **一条链接**：`?overdue=1`。读回来时 `urlText(query.overdue).trim() === '1' ? '1' : ''` —— 手改成 `overdue=2` 就当没写，坏链接不该把列表带进坏状态；写回时只有 `'1'` 才占一个参数，默认视图的链接还是短的。
- **一格查询条**：`截止日期 [不限 | 只看逾期]`，和优先级 / 状态同一种分段控件（灰底轨道 + 白片），不是另起一个复选框。

服务端要按同一口径算：`toTicketQuery` 只在非空时发 `overdue=1`；假后端 `filterRows` 里对着 `config.overdue = { dateKey, statusKey, skip }` 就地算，与领域层同一个定义（早于今天、且状态不在免判档）。两边口径不一致的话，翻页时「共几条」会和列表打架。

一个业务只允许一个字段声明 `overdue`：链接上只有 `?overdue=1` 这一格，两个日期都能算逾期就没法表达「按哪一个」。写两个，生成器直接报错并列出是哪两个。

冒烟加 5 项（每端 5）：筛前是全部 14 条、点一格后链接带上 `overdue=1`、筛出来的截止日期**逐行**都早于今天、条数确实变少、直接打开 `?overdue=1` 行数与点出来的那份一致。单测加 2 条：判据的四种处境（早于今天 / 就是今天 / 以后 / 空值）+ 免判状态，以及筛选与链接的往返。

验证：`npm run typecheck` / `npm run lint` / `npm run format:check` 通过，`npm run verify`（35 文件 / 720 用例 + 双端 build）通过，`npm run smoke` **176/176** 全绿；1440×900 真 Edge 双端实拍核对了「不限 / 只看逾期」两态（选中后概览条跟着变成 11 / 6 / 5 / 0，T-3 已完成被筛掉）。

## 处理记录：谁在什么时候把哪个字段改成了什么

详情页能看到「现在长什么样」，看不到「谁动过、怎么变成这样的」。接到手里的一条工单如果状态是「处理中」，读的人第一反应就是「谁改的、原来是什么」。所以 spec 里加一句：

```js
activity: {
  title: '处理记录',
  emptyText: '这条还没被改过',
  limit: 6,
}
```

生成出来的是五样东西：

- **一个类型**：`TicketActivity { id, at, actor, field, from, to }`。一次保存改了几个字段就落几条，时间与操作人共用同一份 —— 界面上读起来才是「一次操作、几处改动」，而不是一堆看不出关系的碎片。
- **一个只读接口**：`fetchTicketActivity(id)` → `GET /tickets/:id/activity`，回包按时间倒序。纯本地模式（没配后端）**诚实回空数组**，界面走空态：没有历史就是没有历史，不编几条出来看着热闹。（时间线本身只读，但每条能撤回 —— 见下一节「处理记录能撤回」。）
- **一条降级路径**：这块跟着主体一起取，取不到只在卡片里说一句「这一栏没取到，稍后再看」，不挡详情本身。换记录、或者刚保存过（`updatedAt` 变了）就重取一次，改完立刻能看见自己那条。
- **一句人话**：中文模板 `'{actor}把{field}从 {from} 改成 {to}'`，英文 `'{actor} changed {field} from {from} to {to}'`。字段名查列名字典，取值里的枚举查枚举字典（`待处理`↔`处理中`），空值统一说 `—`，备注这类长文本截到 40 字。服务端记的是原始值，「怎么念给用户听」是前端的事 —— 切语言时整句跟着换。
- **一块时间线**：`.tds-activity` 与字段卡**同宽同左缘**，左侧一列圆点加发丝竖线（最新一条的圆点是品牌色），中间一句话，右边 `<time datetime>` 显示 `MM-DD HH:mm`。年份在这种「最近发生」的流水里没有信息量；窄屏时时间掉到句子下面一行，不把一句话挤成三行。

服务端（这里是假后端）在写接口里旁路记账，而不是前端自己拼：`PUT/PATCH` 落库**成功之后**才比对 `current` 与 `item` 的差异逐字段 push，批量改也照这个口径逐条记。被 403 拦下、被 409 挡回、422 校验失败的改动都不会留下流水 —— 没发生的事不该进历史。删除记录时它的流水一并清掉，免得以后同号记录串账。

冒烟加 5 项（每端 5）：标题是「处理记录」、种子两笔都列出来、每句话都同时含「把」和「改成」、时间形如 `MM-DD HH:mm`、这一块与字段卡同宽同左缘且排在它下面。实测里那次保存（改工单标题）也确实把自己那笔流水写进了 T-1，条数从 2 变成 3。

验证：`npm run typecheck` / `npm run lint` / `npm run format:check` 通过，`npm run verify`（35 文件 / 720 用例 + 双端 build）通过，`npm run smoke` **186/186** 全绿；1440×900 真 Edge 双端实拍核对了浅色与深色两态。

### 处理记录能撤回：改回去，也留下「改回去」这一笔

时间线把「谁改了什么」说清楚了，但看完常常只有一句「这不该改」——尤其批量改错状态、把工时顺手填成 12 之后。这一轮给每条流水挂一个「撤回」：点一下就把那个字段改回这条之前的取值。

- 判断能不能撤只有一句：**当前值仍是这条改成的那个值**。这条之后别人又改过（`to` 已经不等于现在的值）就不给按钮 —— 撤回去等于把别人后来的改动一起抹掉，比「撤不了」危险得多。新建那一笔 `from` 是空串，也没得回，同样不给。
- 撤回不是「删除历史」，而是**再写一次**：走的是同一条 `patch<Entity>`（单条 `PATCH`），服务端照常记账，于是流水多一条「从 12 改成 6」。历史里因此没有空洞，谁撤的、什么时候撤的都在。
- 类型上把单条改字段放宽了一层：新增 `<Entity>Patch = Partial<<Entity>Input>`，`patch<Entity>` 与 `writer.patchOne` 都吃它。批量仍锁在 `<Entity>BatchPatch`（只有枚举）—— 批量是「一次动一批」，宽一点就是灾难；单条撤回要能改回标题、工时、日期，窄了根本做不到。
- 值要还原类型：流水里一律是字符串，`hours` 这种数字字段写回去前得 `Number()`，否则 `'12'` 会让校验和汇总都错位。生成器按 spec 的数字字段生成 `activityPatchValue` 的 `switch`，没有数字字段的业务不生成这一段。
- 写回带版本号：`patch<Entity>(id, patch, item.updatedAt)`。打开这条之后别人又改过，后端 409 拦下来，弹一句人话在时间线底部（`role="alert"`），按钮恢复可点 —— 不静默失败，也不覆盖。
- 按钮是行内小胶囊（`.tds-activity-revert`），右边界由时间的 `margin-left: auto` 顶住，所以它永远紧跟句子；悬停才亮成品牌色，撤的过程中置灰并写「撤回中…」。动效沿用共享层的 `prefers-reduced-motion` 收口。

实测（双端真 Edge）：先把 T-1 的工时改成 12 → 详情页「处理记录」首条变「管理员把预计工时（小时）从 6 改成 12」并挂出「撤回」→ 点它：toast「已把预计工时（小时）撤回」、工时卡片回到 6、首条变「从 12 改成 6」、条数 3 → 4，而「6 → 12」那条的按钮消失了（值已经不是它改成的那个值）。`GET /api/tickets/T-1` 回 `hours: 6`；服务端流水多出「12 → 6」一笔。冒烟新增 7 项 ×2 端（造流水、首条就是它、挂出撤回、回执文案、改回去也进流水、工时真回到 6、旧那条不再给按钮），合计 **286/286**（Vue 144 / React 142）。

### 处理记录按字段筛：一条单子被改过十轮之后，还捞得出来

时间线是「最近发生了什么」，条数一多就成了「全都发生过了」。想让一条流水好看，得能只看一类：工时到底被谁动过、状态是哪几个人来回拨的。

- 选项不是把实体的全部字段摆一遍，而是**真的出现过记录的字段**：从没被改过的字段在筛选项里只是噪音，扫一眼还以为是漏了数据。顺序按出现先后（最近的字段在前），第一个永远是「全部字段」。
- 那一行只在可筛字段 ≥ 2 时出现（`activityFieldOptions.length > 2`，含「全部」）。一条单子只被改过状态时，摆一排只有一个选项的分段控件比没有更糊涂。
- 筛的是**已经取回来的那几条**（`activityRows` 的映射结果），不重新请求：这块本来只留最近几条，本地过滤比再打一次接口快，也不会有「筛完发现后端只回了一半」的错位。
- 条数跟着筛出来的走（`共 N 条`），空态分两句：没筛的时候是「还没有处理记录」，筛空了是「这个字段还没有改动记录」—— 前者说这块是空的，后者说这一列是空的，读的人不用猜。
- 两端同构：Vue 用 `activityFieldFilter` + `activityVisible` 两个 computed，React 用 `useState` + 一次 `filter`；字段名的文案走同一份 `activityFieldLabel`，切语言时选项跟着换。
- 视觉上是一排小一号的分段控件（26px、12px 字），复用 `TagPicker` 的 `tds-seg` 轨道，只覆盖尺寸、不动配色；选中片仍是白底 + 品牌色字。空标签位被 `:empty` 收掉，控件贴住左缘。

实测（双端真 Edge）：造出 T-1 的三类流水（优先级 P0→P1、工时 6→12、状态待处理→处理中）→ 详情页处理记录「共 4 条」，下面一排「全部字段 / 优先级 / 预计工时（小时） / 状态」→ 点「预计工时（小时）」：只剩工时那 3 条、条数变「共 3 条」、每行句子都含「工时」→ 点回「全部字段」：4 条一行不少地回来。切英文后同一排变成 `All fields / Priority / Estimate (h) / Status`。冒烟新增 5 项 ×2 端（有筛选行、选项是全部字段加真出现过的字段、只看工时后每行都是工时且条数变少、计数文案跟着走、点回全部恢复原样），合计 **314/314**（Vue 158 / React 156）。

### 处理记录能导出成一份表：复盘的时候带得走

时间线是给人看的，但「这单被谁来回拨过」经常要发出去：周会要对、客服要给客户回、审计要留档。屏幕上只能看，带不走。

- 标题右边一枚「导出 CSV」小胶囊（`.tds-activity-export`，灰线灰字、悬停才亮成品牌色）：这一栏是「看」的地方，导出只是顺手，不该抢页头那两颗主按钮的眼。
- **导的是屏幕上那几条**：`activityVisible`，也就是按字段筛过之后的结果 —— 屏幕上看到什么，文件里就是什么。筛到「预计工时（小时）」再导出，文件里就只有工时那几行。条数为 0 或还在加载时按钮不出现。
- 五列：`时间 / 操作人 / 字段 / 原值 / 新值`（字典键 `activity.colAt`、`colActor`、`colField`、`colFrom`、`colTo`，英文 `Time / Changed by / Field / From / To`）。时间写**原始值**（`2026-12-19 16:03:11`）而不是屏上的 `12-19 16:03`：文件会被归档，年份和秒不该在导出这一步丢掉。字段名与取值都走同一套 `activityFieldLabel` / `activityValueLabel`，所以枚举导出的是「P0 紧急」而不是 `p0`。
- 走的是列表导出那套 `toCsv` + `downloadCsv` + `csvStamp`：RFC 4180 转义、防公式注入前导单引号、Excel 认的 `\r\n` 与 BOM（中文表头不乱码），文件名 `tickets-activity-T-1-20261224.csv`（记录编号 + 日期，一次导几条也不会互相覆盖）。
- 只导这一条记录的流水，不导整表；不提供 Excel/xlsx，也不把附件写进表里。

实测（双端真 Edge，1440×900 @2x）：T-1 造出三条流水（优先级、工时、状态）→ 标题右侧「共 3 条」加「导出 CSV」→ 点一下拿到 `tickets-activity-T-1-20261224.csv`，4 行（表头 + 3 条），首行 `时间,操作人,字段,原值,新值`、第二条 `2026-12-19 16:03:11,林一,预计工时（小时）,8,12`，BOM 在。筛到「优先级」再导：屏上「共 1 条」，文件 2 行。冒烟加 4 项 ×2 端（按钮在、文件名形态、五列表头、导出条数等于屏上条数）。

## CSV 导入：先把「能进的」和「要改的」分开摆

导出早就有了，导入一直没有 —— 换个月份、从别人手里接一份表，还是得一行一行点「新建」。这一节补上反方向：同一个弹层里选文件、看结果、确认落库。

**表头认三种写法。** 字段名（`dueAt`）、spec 里的中文列名（`截止日期`）、当前语言字典里的列名都认；带单位的列名会额外收一个去括号的别名，所以「预计工时（小时）」和「预计工时」指的是同一列。认不出的列不报错，只在下面说一句「这几列没认出来：…」，让人知道哪一列白填了。

**格子里的值也按人写的方式认。** 枚举列写取值（`p1`）、中文标签（`P1 高`）都行；关联列填编号（`C-1001`）或客户名字都行，多选用逗号、顿号分开，任何一项换不出来就整格算错 —— 半对的多选落库之后是个更难查的错。

**校验分两段，各管各的事。**

- 领域层（`parseTicketCsv`）：表头识别、逐行拼草稿、跑与弹层同一套 `validateTicketDraft`，所以「工时超过 8 小时备注不能空」这种业务规则在文件里也一样生效。批内重名在这一层就拦 —— 前一行占了标题，后一行现在就该报，不用等服务端。
- 服务端（`POST /tickets/import`）：字段级读写权限、枚举取值、数字与日期格式、关联记录是否存在、唯一键（含本批已收的）。这些是「库里才知道的事」，预览阶段不该假装知道。

两段都按**行号**说话，行号是表格软件里看到的那个（表头算第 1 行）。一份表里第 5 行优先级写错，报的就是「第 5 行」，其余行照常进 —— 三行错不该让另外两百行陪跑，也不用整份重传。

**解析器在 `packages/shared/src/csv.ts`。** 和 `toCsv` 放在一起，两边口径一致：RFC 4180 的引号与格内换行、`\r\n / \n / \r` 三种行尾、去 BOM、把 `toCsv` 为防公式注入补的前导单引号再摘掉。所以「导出 → 改两格 → 导入」这一圈能原样转回来，单测里专门有一条往返用例。

**下载模板**给的是表头 + 一行示例，示例按字段类型给最朴素的值（枚举取第一项、数字给 `1`、日期给 `2026-12-31`），改掉或删掉再导入。

**假后端把内存表落盘了。** 落到 `scripts/.mock-state/state.json`（不进版本库），写操作成功后攒 150ms 写一次，先写 `.tmp` 再改名 —— 写一半被中断时盘上还是上一份完整的。重启进程数据还在，「导入一批、刷新还在」才演示得出来。`POST /api/_reset` 回种子，冒烟脚本开跑前自己调一下，不再要求人先手动重启。

冒烟加 5 项（每端 5）：弹层打得开、预览给出「1 行能进 / 1 行要改」、问题行指到第 3 行、确认后好行真的落库、重置后回到 14 行。

验证：`npm run typecheck` / `npm run lint` / `npm run format:check` 通过，`npm run verify`（35 文件 / 733 用例 + 双端 build）通过，`npm run smoke` **198/198** 全绿；1440×900 真 Edge 双端实拍核对了空态、预览态、导入后的浅色与深色。

## 附件字段：spec 里一句话，上传到详情一条链

工单要贴截图、贴日志，这一步以前只能写进备注里当文字。现在 spec 里加一段：

```js
{
  key: 'attachments',
  section: '处理备注',
  label: '附件',
  type: 'attachment',
  accept: 'image/*,.pdf,.docx,.xlsx,.zip',
  maxCount: 3,
  maxSize: 5242880,
  hint: '截图、日志、需求文档；单个不超过 5MB，最多 3 个',
}
```

一句话带出四处的行为，都不用再写：

- **表单**：`选择文件 / 也可以拖进来` 的虚线框，按 `accept` 与 `maxSize` 先本地筛一遍，选中的文件一排排在框上方（类型色块 + 文件名 + 大小 + 删除 ×）；到 `maxCount` 框转灰。
- **列表**：这一列只出摘要「2 个附件 / 无附件」，一行里塞文件名会把列撑爆。
- **详情**：文件行直接是链接，点开就是文件本身。
- **CSV**：导入不收附件列（表里放不进文件本身）；导出也走摘要，不把 JSON 写进表格。

**值是一段 JSON 数组串**，不用逗号串：附件天然带三四个属性，逗号串要反推文件名、拿不回大小，而库里斯还是一个文本列。`packages/shared/src/attachment.ts` 负责解析 / 序列化 / 摘要 / 类型判定，坏 JSON 一律当空数组，不抛。

**上传走二进制**，不 base64 塞进 JSON：10MB 的文件转 base64 是 13MB 的字符串，进内存、进请求体、进日志都不划算。`packages/shared/src/upload.ts` 的 `uploadFile(file, { path, maxSize, accept })` 把文件本体当 body，文件名放 `x-file-name`（encodeURIComponent 过一遍，中文名不会被 HTTP 头吃掉）。假后端配了 `POST /api/upload` 与 `GET /api/_files/:id/:name`，文件落 `scripts/.mock-state/uploads/`（库里只存 URL），单请求上限 10MB，超了回 413 说清原因；`_reset` 连文件一起清。

**上传不做进度条**：fetch 拿不到上传进度，本地假后端又是瞬间完成，进度条只会是假的。改成「上传中逐条占位行」，失败那一条在下面写明原因（`.pdf 不在允许的类型里` / `超过 5MB` / 网络失败），已经传好的不受影响。

**传失败要留一行，别让人重挑文件**：以前失败只在字段下面留一行红字、占位行消失 —— 五张图传丢一张，得把选过的重挑一遍。现在失败那条留在列表里（`.tds-attach-item.is-failed`，浅红底、灰色「!」块），行内写着文件名与原因（`POST …/api/upload 失败：HTTP 500`），行尾一颗「重试」胶囊按**原文件**再传一次；重试成功就落成正常行，失败就刷新原因，不用再碰文件选择器。Vue 侧有个坑：`pending` 是 `ref` 数组，push 之后改外部传进来的那个原对象不触发重绘，得从 `pending.value.find(...)` 取出代理对象再改。字典新增 `FormAttachTexts.retry`（`重试` / `Retry`），两端共用。

**换条记录别把上一条的附件拼进来**：两端原先各有一个模块级游标（`cursor`），只在初始化时读一次字段值 —— 编辑完 A 客户再打开 B 客户，新传的文件会连着 A 的附件一起写进 B。现在 Vue 用 `watch(() => field.value, …)`、React 用 `useEffect(() => { cursor.current = field.value }, [field.value])` 跟着字段值走。

**拖着文件经过时拖放区会亮**：`.tds-attach-drop.is-drag` 这条样式早就写好了，模板里却把变量名拼成 `draging`（`dragging` 漏了一个 n），于是它从没亮过。现在单测断言 `dragover` 之后 `.is-drag` 出现、`dragleave` 之后消失。

验证（本轮）：`npm test` **818 用例**（ui-kit 两端各 1 改 3 增：失败留行并重试成功、`dragover` 高亮与离开熄灭、父层换值后游标跟随），`typecheck` / `lint`（0 error 0 warning）/ `format:check` / `build:all` 全绿，`npm run smoke` **416/416**（每端 7 项：表单里有拖放区、拦截 `POST /api/upload` 回 500 后失败行仍在、失败行写着文件名与原因、行尾有「重试」、放开拦截点重试后失败行消失、重试传上去的就是那个文件、合成 `DragEvent` 让拖放区亮又灭）；真 Edge 双端实拍了失败行与重试成功后的行。

**第二个业务直接复用**：客户档案的「合同扫描件」（`contracts`，`accept: 'image/*,.pdf'`、最多 3 个、单个 10MB）只是 spec 里换了 `key / section / accept`，列表列「2 个附件」、详情里成对的文件行（`.tds-attachment`，PDF 红标 / 图片绿标 + 文件名 + `2.4 MB`）、表单里的「选文件 / 拖入」全部同一套生成结果；假后端也只在 `jsons: ['contracts']` 加一行就认这个字段。实测 C-1001 列表出「2 个附件」，详情「合同」区摆出 `云仓年度框架合同-2024.pdf` 与 `补充协议-2025扫描件.jpg`，编辑弹层里也有这一栏。

验证：`npm run typecheck` / `npm run lint` / `npm run format:check` 通过，`npm run verify`（36 文件 / 762 用例 + 双端 build）通过，`npm run smoke` **210/210** 全绿（每端 5 项：详情空态说「无附件」、表单里有控件、上传后出现这一行、点 × 只去掉这一条、保存后详情能点开、列表列是「1 个附件」）；1440×900 真 Edge 双端实拍了空态、已选两个文件、保存后的详情与列表，浅色与深色各一遍。

## 合计行：跟着筛选走的一行数字

列表底部那一行不再只有「共 N 条」。金额、工时这类列会在表尾给出合计，口径是**当前筛选命中的全部行**，不是这一页的小计——每页 5 条、总共 14 条时，翻到第 2 页看到的还是全部 14 条的合计数，因为它回答的是「这批活总共多少工时」，而不是「这一屏加起来多少」。

**spec 里一个词就够**：字段上加 `total: 'sum' | 'avg'`。

```js
fields: [
  { key: 'hours', label: '预计工时', type: 'number', total: 'sum' },
  { key: 'usedCredit', label: '已用额度', type: 'number', total: 'avg' },
];
```

生成器据此在领域包出 `<ENTITY>_TOTAL_FIELDS`，页面把它交给 `ListPage` 的 `summaryRow`（`{ label, hint, cells }`），`ui-kit` 两端在 `</tbody>` 之后插一行 `<tfoot>`：首格写「合计」（`hover` 提示「全部 N 条合计」），其余各格按列 `key` 摆放。生成时会当场校验 `total` 只能给 `type: 'number'` 的字段、口径只认 `sum` / `avg`，写错了生成直接失败——比在页面上安静地少一行数字好。

**两种口径的边界说清楚**：`sum` 空集回 0（「这批活一条都没有，合计 0 小时」是实话）；`avg` 没有样本时显示 `—`，不拿 0 冒充「平均 0」，那样会让人以为这列真的都是 0。格式化统一走 `packages/shared/src/total.ts` 的 `formatTotal`：千分位 + 最多两位小数 + 尾零收掉，与单元格里的数字同一套写法。跳过非有限值与空值——空工时不该参与平均，否则「平均值」被空格子拉低。

**读权限的字段不进合计**。客户档案的「授信额度 / 已用额度」带 `access.read: 'customers:credit'`，没有这个权限的账号既看不到这两列，也不该在表尾看到「总额 867 万」。三道口子一起堵：假后端 `totalsOf()` 跳过 `hiddenReadFields` 里的键（回包里根本没这两个数）、页面构造 `summaryRow` 时按当前可见列做白名单、`ui-kit` 只按 `cells` 里有的键摆格子。实测 `viewer` 账号进客户列表，整行合计都不出现。

**假后端**在列表回包里紧跟着 `summary` 多给一个 `totals`：同一时刻、同一批筛选结果算出来的，字段表 `MOCK_TOTAL_FIELDS` 与 spec 的 `total` 声明一一对应。前端 `read<Entity>Totals()` 做结构守卫：一个能用的数都没读到就当后端没给（`totals` 为 `undefined`，页面不出合计行），而不是显示一排 0。

验证：`npm test` **838 用例**（`total.ts` 6 例：求和/平均、空集口径、跳过空值与非法值、格式化千分位与尾零、标签；`ui-kit` 两端各 2 例：不传 `summaryRow` 不渲染 `tfoot`、给了就按 key 摆格子且缺列留空；生成物各 1 例：口径只认 `sum`/`avg` 且字段真在记录里），`typecheck` / `lint`（0 error 0 warning）/ `format:check` / `npm run build:all` 全绿，`npm run smoke` **446/446**（Vue 224 / React 222，本轮每端 +7 项：底部有合计行且首格「合计」、工时合计与接口一致、一页 5 行时仍是全量口径、筛成「已完成」后跟着变、授信求和与已用求平均各就各位、`viewer` 回包里没有额度合计、切英文变 `Total`）；1440×900 真 Edge 双端实拍了客户表尾（`8,670,000` / `1,206,666.67` 两口井归各自列）与工单表尾（`74.5`）。

## 操作单历史：回执关掉之后，改过什么还翻得到

回执条只说「刚改的那一批」，点「知道了」就没了。可人过两天会想「上周那批到底动了哪几条」——所以列表头上多一颗「操作单历史」，点开右侧滑出一列单子：哪一批、什么时候、改了几条、把哪几列改成了什么、涉及哪几条编号、还能不能退。

**每一行都是一张服务端单子**，不是前端凭记忆画的。`GET /<集合>/batches` 回自己名下最近 10 张（含已撤回、已过期），最近的在前：

```json
{
  "rows": [
    {
      "id": "B3",
      "createdAt": "2026-12-26 10:20:11",
      "actor": "管理员",
      "count": 5,
      "changes": [{ "key": "status", "value": "doing" }],
      "rowIds": ["T-1", "T-2", "T-3", "T-4", "T-5"],
      "reverted": false,
      "expired": false
    }
  ],
  "total": 1
}
```

**三种状态分开说，不混成一句「不可用」**：还能撤的给「撤回这批」按钮；撤过的写「已撤回」并把整行退成灰底；过了 24 小时的写「已过期」。留痕与能撤是两件事——把撤过的单子也留着，是为了回答「我那天到底改了什么」，而不是为了让按钮好看。

**从抽屉里撤，与从回执条里撤走同一个接口**（`POST /<集合>/batches/<id>/undo`），撤完列表与抽屉一起刷新，抽屉留痕、回执条同时收掉（撤的就是它那一批，别让人再点一次）。失败（单子过期、已经被撤过、网络断）照旧说原因，抽屉不关——人还看得见自己点的是哪一张。

**组件只画，不认路由也不认接口**：`ui-kit` 新增 `BatchHistoryDrawer`（Vue + React 同构），吃 `{ open, rows, loading, undoingId, texts }`，吐 `close` 与 `undo(id)`；字段名与取值在页面里先用同一套字典翻成人话（`batchFieldLabel` / `batchTextOf`），所以切语言时抽屉里那句「状态 处理中」也跟着变。遮罩点一下关、Esc 关，`prefers-reduced-motion` 下不做滑入。

**没有后端时照样打得开**：`fetch<Entity>Batches()` 在没配后端或后端没实现（404）时回空表，抽屉写一句「还没有批量改过」，不拿一个注定空的列表唬人。

验证：`npm test` **838 用例**（`ui-kit` 两端各 4 例：关着不占屏幕、一张单子一行且时间/条数/字段值/编号都在、撤过的与过期的留痕但只给还能撤的那张按钮、点撤回交单号且遮罩与 Esc 都关掉），`typecheck` / `lint`（0 error 0 warning）/ `format:check` / `npm run verify`（含双端 build）全绿，`npm run smoke` **446/446**（Vue 224 / React 222，本轮每端 +9 项：列表头上有「操作单历史」、点开抽屉刚改的那批在里面、一行说清时间/条数/改成什么/动了哪几条、还能撤的带按钮、撤过之后留痕说「已撤回」且按钮不再出现、服务端那张单子也标成已撤回、Esc 关上、没单子时说「还没有批量改过」）；1440×900 真 Edge 双端实拍了造批 → 抽屉 → 撤回 → 留痕 → 空态整条链。

## 列表分组：按一列把这一屏切成几块，组头带条数、能折起来

十四张工单混在一张表里，第一眼看不出「今天压了多少待处理」。分组不再是另一套视图，就是当前这一屏换个切法：选一列枚举，行按取值分成几块，每块前面一条浅灰组头写着「处理中 5 条」，点组头折起来。

- **哪些列能当轴由 spec 说**：字段上标一句 `group: true`，生成器把它展开成 `ListColumn.groupable`——只有取值有限的枚举列才该有标（自由文本分成几十块没人看）。工单表的优先级、状态，客户表的等级各标了一次；分组下拉的选项从列定义里读，页面不写死列名，换业务表不用改这段。
- **切法是 `groupRows`**：`packages/shared/src/group.ts` 一个纯函数，按键分块、块内保持原有顺序（排序仍是排序的活，分组不抢）、块名取块里第一行按该列的 `tag` / `text` 渲染——所以组头写的是「P0 紧急」而不是 `p0`，跟格子里那枚 Tag 同一套文案。空表返回空数组，不造一个空块。
- **折叠是这一屏的事，不进链接**：`collapsedGroups` 只活在页面里——「我先把自己这块收起来看看」不是要分享的状态，塞进 URL 会让同事打开时莫名其妙少几行。换轴时清空：换了列，那些键已经不是同一块了。
- **轴跟列设置一起走**：`ColumnView` 多了一个 `group` 字段，于是它自动获得列设置那一整套待遇——写进链接（`?group=status`）、存进账号偏好（换台机器打开还是按状态切着）、存进视图、跟着「恢复默认」一起清掉、链接里指着一个不存在的列时不分组（坏链接不该把列表弄空）。组头左侧的三角是纯 CSS 画的，`prefers-reduced-motion` 下直接切。
- **「本页」这件事说清楚**：一屏只拿到一页数据，所以组头条数是**本页**的条数。分页之后总数多于本页时，组头后面多一枚小胶囊写「本页」——不写，人会把「处理中 5 条」当成全库 5 条。
- **合计行照旧在**：分组只重排 `tbody`，`tfoot` 那一行仍是整页合计，两者不打架。

验证：`npm test` **859 用例**（本轮 +5：`shared` 的 `group` 3 例——键顺序保持、同键不同组名只留第一个、空表给空数组；`columnView` 2 例——分组跟着视图往返、账号里存的分组也认），`typecheck` / `lint`（0 error 0 warning）/ `format:check` / `npm run verify`（含双端 build）全绿，`npm run smoke` **494/494**（Vue 248 / React 246，本轮每端 +6：下拉里是「不分组 + 优先级 + 状态」、按状态切块且组头条数加起来等于本页行数、点组头收起后少掉的行正好是它的条数、换到优先级轴后块重排且折叠清空、分组写进链接刷新回来还是同一屏、链接里的分组列不存在时不分组）；1440×900 真 Edge 双端实拍了分组态、收起态与工具栏那枚下拉。

## 列表就地改一格：点一下变成控件，改完直接落库

改一个状态不必为了一格开弹层。列表里标了 `inlineEdit` 的列，平时是只读文字，鼠标移上去右下一颗铅笔点浮出来；点一下就变成控件，改完直接提交，成功后原地换回文字、右下弹一句「改好了」。

- **只在列定义里说一次**：`ListColumn.inlineEdit` 是 `{ type: 'select' | 'number', options?, min?, max?, step?, valueOf }`。枚举列给 `options`（就是列里那套 `TagPicker` 的候选，文案同源），数字列给范围与步长，`valueOf(row)` 告诉控件「现在这格是什么」。spec 里给字段加一句 `inlineEdit: true`，生成器按字段类型展开成上面那坨——枚举取 `<ENUM>_OPTIONS` 并复用 `xxText()` 的翻译，数字步长取字段精度（整数为 1）；`hour`、`money` 这类列不会长出按钮。
- **三种状态由页面给，组件不管数据**：`cellEditing`（`{ rowKey, key }`）、`cellSaving`、`cellError`（`{ rowKey, key, message }`），事件是 `cellEdit` / `cellCommit(row, key, value)` / `cellCancel`。组件只管「点开、聚焦、Esc 收起、值没变就别写」，写谁、怎么写是页面的事——所以它同时能挂工单表的枚举与数字列、客户表的等级列，不用各写一套。
- **提交时机按控件本性定**：下拉选完即提交（选完还让人按回车是多余的一步）；数字框回车提交、离开时**值与原来不同才提交**、Esc 一律走开。保存中控件置灰、右下留一个脉冲点，慢网下看得出「这一格在忙」。
- **失败落在这一格，不只是一个飘走的 toast**：422 取字段级错误那句（「工时上限 500」），409 取后端原话（「这条已被别人改过（服务端 …），你的改动已回滚」），都没有才用兜底文案。红边是实心环（`box-shadow`，不是内描边——表格单元有 `overflow: hidden`，内描边会被裁掉），原因挂在格子的 `title` 上；同一行已经有格子红边时，操作列不再重复挤一个「已被别人改过」——那儿本来就窄，两处说同一件事只会把「修改 / 删除」挤歪。
- **没写权限就不给进**：只读账号点这一格什么都不发生（不是弹出来再报 403）。

验证：`npm test` **854 用例**（`ui-kit` 两端各 3 例：可改的格子渲染成按钮、点了交 `cellEdit`；编辑态下拉候选来自列定义、`setValue` 交 `cellCommit`；`cellSaving` 时控件禁用且 `cellError` 带 `is-error`、`title` 与脉冲点），`typecheck` / `lint`（0 error 0 warning）/ `format:check` / `npm run verify`（含双端 build）全绿，`npm run smoke` **482/482**（Vue 242 / React 240，本轮每端 +8 项：三列可改其余列不长按钮、状态格弹出三个候选、改成「待处理」后 toast/标签/服务端一起变、优先级降到 P2 服务端跟着变、工时 +1 回车后合计那行跟着走、Esc 退出且一个请求都不发、别人先改成「已完成」时这一格红边说清原因、客户等级换一档走同一套）；1440×900 真 Edge 双端实拍了悬停铅笔点、枚举下拉、数字框、撞车红边四态。

顺带修掉两条**假通过**的断言：冒烟原来「把状态改成处理中」用的是首行种子值本身就是「处理中」，改成「待处理」才真的发出写请求；客户等级同理（首行种子就是「战略客户」，改成「重点客户」）。另外这一趟改过的字段在用例收尾写回种子——反向区按「C-1001 前两条工单的状态」断言、详情页的事实卡看这条的完成态，留在库上会让后面的用例莫名其妙地红。

## 共享视图逐条校验：两个人同时改同一条，后写的那位不会把它悄悄盖掉

早先的共享区是「整份列表一起覆盖」：同事把「待处理清单」调宽了筛选，你这边点一下「共享给同事」，他刚改的那条就一声不响地没了——而且没人知道自己被盖了。

这一版改成**逐条写、逐条校验**：每条共享视图带一个 `rev`，写的时候把看到的版本号带上（`If-Match`）；对不上就退回来，页面上不再「静默成功」，而是把「谁改的、什么时候改的」摆到人面前，让他自己选。

- **接口**：`PUT /api/shared-views/<key>/<id>`、`DELETE /api/shared-views/<key>/<id>`，都要 `If-Match: <rev>`。缺这个头回 **428**（明确不提供「谁最后写谁赢」这种规矩）；不是非负整数回 400；版本对不上回 **409**，回包里带着当前那条 `{ rev, row }`——`row` 为 `null` 表示这条已经被别人撤掉了。
- **写成功**：`rev` 加一，同时把那条挪到数组最前（刚动过的排在最上面）。撤掉最后一条时整个 key 一起删，后来读的人拿到 404，而不是一个空壳。
- **页面这一侧**：`shared` 包里的 `writeSharedView` / `deleteSharedView` 只把 409 当撞车，`readConflictRow` 把回包翻成 `{ name, ownerName, at, gone }`；403（没这个集合的写权限）、断网、后端没实现一律按普通失败说原因，不拿一条假冲突唬人。
- **提示条**：`ui-kit` 新增 `ConflictNotice`（Vue + React 同构），吃 `{ conflict, texts, busy }`，吐 `keepMine` / `discard`。它不是飘一下就没了的那种 toast——它要人做决定，所以停在列表卡片上方独占一行：琥珀色而不是红（没人写坏东西，只是两个人同时动了同一条），左边一道竖线，标题旁一颗胶囊写着是哪条视图，下面一行「谁 · 什么时候改的」，右边两颗按钮。
- **两种撞车，两句人话**：撤共享撞车时主按钮「照样撤掉」、说明「他刚改过这条：照样撤会把他的改动一起撤掉」；发布撞车时主按钮「用我这版覆盖」、说明「按「用我这版覆盖」会把他的改动盖掉；也可以先放弃，看看他改成了什么」。点「放弃，看他的」就重拉共享区，提示「已改成他那版」。
- **撞车时不碰服务端**：看到提示条的这一刻，服务端还是别人那一版；只有真点了主按钮才发写请求，且带的是他看到的那个 `rev`——期间对方又改了一次，照样再撞一次 409，按钮回到可点。
- **它不长在工具栏里**：`ListPage` 为此多了一个 `#above` 插槽（React 侧是 `above` prop），把这条提示摆在查询条与列表卡片之间；塞进右上角那排视图按钮里会把「工单列表」标题挤得只剩三个字。

验证：`npm test` **848 用例**（本轮 +10：`ui-kit` 两端各 3 例——没有冲突不占屏幕、标题/视图名/谁改的/说明都在、两颗按钮各交事件且 busy 时都禁用；`shared` 4 例——PUT 带 `If-Match` 且路径对、只有 409 才算撞车并带回那条、被撤掉是 409 但 `row` 为 `null` 且 403 与断网只是普通失败、DELETE 同样要版本且没后端零请求），`typecheck` / `lint`（0 error 0 warning）/ `format:check` / `npm run verify`（含双端 build）全绿，`npm run smoke` **466/466**（Vue 234 / React 232，本轮每端 +10：把原来的「整份覆盖」三项换成逐条 CAS 十三项——存视图发布拿到 `rev=1`、不带 `If-Match` 得 428、同事带 `If-Match:1` 改成 `rev=2`、点「取消共享」弹出撞车条且说清是哪条视图、此时服务端仍是 `rev=2` 没动、点「照样撤掉」才真撤掉且提示「已取消共享」、同事用 `If-Match:0` 抢建同 id、点「共享给同事」弹发布撞车、「用我这版覆盖」后 `rev=2` 且归属回到我、同事再改到 `rev=3`、我点「取消共享」再撞、点「放弃，看他的」共享区仍是同事那版并提示「已改成他那版」、收尾清场）；1440×900 真 Edge 双端实拍了撤共享撞车态（「照样撤掉」）与发布撞车态（「用我这版覆盖」），两条提示都独占一行、标题与按钮一处没挤。

## 首屏骨架、键盘捷径与详情页上下条

三件事都不改变数据契约，只改「每天点几十次」的那几下手感。

**首屏铺骨架，不是留一句「加载中」**。列表第一次拉数据时按当前可见列铺 4–6 行灰条，行高与真实行同为 54px，一道高光从左掠到右；数据回来表格原地填进去，页面不上下跳。宽窄用 `:nth-child(3n±)` 错开，免得看着像表格线。详情页同理，铺 8 格「标签短、值长」的字段骨架，替掉原来的转圈。读屏仍读得到「正在加载数据…」（视觉隐藏的 `.tds-skeleton-sr`），`prefers-reduced-motion` 下不动。

**键盘**：列表页按 `/` 把光标送进搜索框，筛选标题栏挂一枚 `/` 提示——只在真有输入框筛选时才挂，否则提示是空头支票；带 `⌘/Ctrl/Alt` 不接管，光标已经在别的输入框里时 `/` 就是字面斜杠。详情页按 `E` 打开编辑、`↑/↓`（或 `←/→`）在相邻记录之间走，页头按钮旁有一枚 `E` 提示。

**详情上下条**：详情页没有列表 store，拿到 `from`（列表行点击时带的 `route.fullPath`）后按**同一屏**取一页编号（`pageSize: 200`），算出这条在其中的位置，页头下面给一条 `‹ 上一条 · 下一条 ›`，右边写「第 1 / 5 条」。顺序不再按默认筛选算：从「处理中」那屏点进去，`↓` 走的就全是处理中的单子（实测 T-1 → T-4，位置「第 1 / 5 条」），不会再跳到别屏的记录上。解析收在领域层的 `<entity>QueryFromSearch(search)`：`/tickets?status=doing&pageSize=20`、`?status=doing`、`status=doing` 三种写法都认（只取问号后面那段），筛选键从 `DEFAULT_<ENTITY>_FILTER` 起手逐个覆盖 —— 换一张业务表（客户没有 `priority`）不用改这段。href 带着 `from` 往下传，看完几条再「返回列表」还是原来那一屏。到头的方向留一个灰色的「上一条 / 下一条」——只画一个箭头会被读成破折号。没带 `from`（直接敲地址、站内链接）就退回默认筛选；取不到就整块不出现，详情照常看。取舍写在明面上：`pageSize: 200` 是本页取数的天花板，那一屏超过 200 条时位置只在前 200 条里算（写「第 1 / 200 条」），不为了准而把整表拉下来。

同一路由只换 `:id` 时组件不会重新挂载，所以 Vue 端补了 `watch(() => route.params.id)` 重新取数，React 端的加载 effect 本来就把 `id` 放在依赖里，只需多挂一个 siblings 的 effect。

两个坑记一下：`event.target` 在 window 上派发键盘事件时 `tagName` 是 `undefined`，`target.tagName.toLowerCase()` 会直接抛，得写成 `(target?.tagName ?? '')`；字体里的 `← ↑ ↓ →` 在这台机器的 Edge 上会渲染成细横线，UI 里的箭头一律 inline SVG。

验证：`npm test` 786 用例（新增 24 条，两端各 12 条：骨架行数与列数、`/` 聚焦与不抢输入框、上下条与位置文案、`E`/`↓` 键盘），`npm run verify` 通过（36 文件 + 双端 build），`npm run smoke` **222/222** 全绿（每端新增 6 项：第一条只画下一条、位置「第 1 / 14 条」、按 ↓ 地址变 T-2 且位置变「第 2 / 14 条」、按 E 弹出编辑、标题栏有 `/` 提示、按 `/` 光标进 `t-input__inner`）。1440×900 真 Edge 双端实拍了骨架首屏、上下条、↓ 换条、E 弹层、`/` 聚焦后筛出 1 条。

## 跨字段派生：`as: { percentOf }`

同一排胶囊里，`授信额度 2,000,000` 和 `已用额度 1,200,000` 分开放着，读者还得心算「用了多少」。可「用满了没有」才是这条客户该不该催的结论，不该外包给人的心算。

所以 `as` 除了那个字符串，还能接一个对象，指名分母是哪个字段：

```js
{ field: 'usedCredit', as: { percentOf: 'creditLimit' }, when: { field: 'status', in: ['active', 'paused'] } }
```

生成出来的值是 `1,200,000 · 占额 60%`；`C-1005` 已用 420,000 / 授信 300,000（暂停状态，故意超额）→ `420,000 · 超额 140%`。四点设计：

- **声明式，不做表达式**：spec 是 JS，函数序列化不进生成物，`eval` 又绝不该出现在生成代码里。所以只给「占某个数字字段的百分比」这一种写法 —— 它覆盖了绝大多数「两个数放一起才看得懂」的场景，且能被静态校验（分母必须存在、必须是数字字段、不能指向自己）。想要更花的东西，就该先想清楚它是不是该由后端算成一个字段。
- **两种语气**：`ratioOf(part, whole)` 返回 `{ kind: 'usage' | 'over' | 'unknown', percent }`（`packages/shared/src/ratio.ts`，四舍五入到整数，`percent > 100` 判 `over`）；文案分别落 `ratio.usage` = `占额 {n}%`、`ratio.over` = `超额 {n}%`。超额不该和「占额 140%」说同一句话 —— 前者是警报，后者是陈述。
- **算不出来就说算不出来**：分母 `<= 0`、非有限数、缺一边，一律 `unknown` → 只留金额、尾巴退回 `—`。除零不该长出 `Infinity%`。
- **两个字段都要过权限**：`usedCredit` 与 `creditLimit` 共用 `customers:credit` 这条读权限，但生成器对**两个字段各做一次 `allows()`**。只挡分子的话，没权限的人会从「已用 / 授信」这个比值反推出授信额度 —— 权限是按字段给的，派生值必须按它用到的所有字段求交。

冒烟加 2 项（每端 2）：`C-1005` 的已用额度必须是 `420,000 · 超额 140%`（超额那条文案），`C-1001` 是 `1,200,000 · 占额 60%`（未超额那条文案）。

## 摘要也能判关联记录：`when.via`

第八轮的条件只能看手里这条记录。可「这条工单要不要现在催」有一半信息在客户身上：同一个截止日期，客户还在合作就该催，客户还没签约（待签约）就不该催 —— 而 `status` 只说的是工单自己的状态。

`rules` 早就有一条 `via`（看关联记录上的列），摘要把同一句语法接了过来：

```js
detailFacts: [
  'hours',
  {
    field: 'dueAt',
    as: 'daysFromToday',
    when: {
      all: [
        { field: 'status', in: ['open', 'doing'] },                        // 本表：没做完
        { via: 'customerId', field: 'status', in: ['active', 'paused'] },  // 关联：客户还在合作
      ],
    },
  },
],
```

页头手里没有客户记录，所以这一条要求详情页**多取一趟**。生成器据此给两端各写一段（`factRelations` 表决定要取哪几条、要哪个权限码）：

- **只写 `getCustomer(id)` 那一次请求**，不是把客户整页拉回来；`id` 为空、或没有 `customers:read`，就一次请求都不发。
- **取回来的记录带 id 比对**：条件表达式是 `factCustomer.value?.id === item.value.customerId ? factCustomer.value : null`。换了一张工单而新客户还没到时，上一条记录对不上 id，条件自然为假 —— 不需要「先清空再等」那种会导致胶囊闪一下的写法。
- **取不到就当条件不成立**：没权限、客户被删、请求失败，一律让胶囊不出现。页头说的是「要不要现在处理」，判不准的时候闭嘴比猜好。
- **触发时机**：Vue 用 `watch` 盯「关联 id + 权限签名」，React 用 `useEffect` 的依赖数组。刷新权限后要重新判一次（可能从「看不到」变成「看得到」）。
- **多选关联也认**（第十二轮）：`via` 指向 `multiple` 的关联时，把点名的那几家**一起取回来**（`Promise.all` 一家里失败就少一家，全失败就是空数组），条件按 `match` 取舍 —— `'any'` 是「任一家命中」，`'all'` 是「每一家都命中」，不写按 `'any'`；一家都没取回来时 any / all 都不成立，和 `rules` 一套口径。旧记录同样靠编号过滤（`(factCcCustomer ?? []).filter((one) => ids.includes(one.id))`），换记录不会拿上一条的名单去判。

多选的写法与单选只差一句 `match`：

```js
detailFacts: [
  'hours',
  // 抄送的那几家里「任一家还在待签约」时，把抄送名单提到页头 —— 合同还没落，
  // 名单是这条工单现在最该看的一行
  {
    field: 'ccCustomerIds',
    when: { via: 'ccCustomerIds', field: 'status', in: ['pending'], match: 'any' },
  },
],
```

落地两条：单选的「截止日期」现在同时判「没做完」和「客户还在合作（含暂停）」；多选的「抄送客户」只在抄送名单里有人待签约时上页头。冒烟加 8 项（每端 4）：`T-9`（处理中，客户 C-1003 待签约）页头只剩一枚胶囊、且不含「截止日期」；`T-5`（待处理，客户 C-1005 已暂停）必须是两枚 —— 暂停仍算合作，`pending` 才算没谈成；`T-4`（抄送「徐州云仓 + 杭州拾光」，后一家待签约）页头多出「抄送客户」且字段区不再重复；`T-1`（抄送只有合作中的「南京恒晟」）页头不提，名单留在字段区。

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

| 部分                                                                                                                                                                     | 行数  | 重复情况                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- | -------------------------------- |
| shared（index / subscribe / theme / storage / http / error / paging / date / ratio / api / auth / csv / nav / columnView / preferences / i18n / messages / locale-sync） | 2466  | 单一来源，任何应用都能用         |
| demo-domain（index / counter / routes / apps / app-form / app-api / app-store / tickets / customers 各三件套 + 手写层 + gen 层 + 文案表 + URL / 排序适配器）             | 6433  | 单一来源，换示例时整包丢弃       |
| billing-domain（index / bills）                                                                                                                                          | 235   | 单一来源，账单业务规则只写一次   |
| ui-kit（14 组件的 Vue + React 两份实现 + contract + 补间纯函数 + texts 默认值 + 回执队列）                                                                               | 6657  | props 契约单一来源，渲染各写一份 |
| 单测（40 个 test 文件，859 个用例：领域 + 两端组件 + 生成物 + 语言同步 + 契约纯函数 + 回执队列）                                                                         | 11475 | 只测 packages，两端共用          |
| theme（tokens / layout / index）                                                                                                                                         | 4087  | 单一来源                         |
| Vue 壳（App / api / useAuth / router / main / i18n / 九个页面 + 生成的表单弹层）                                                                                         | 6676  | 导航与主题都已进 AppShell        |
| React 壳（App / api / useAuth / main / i18n / 九个页面 tsx + 生成的表单弹层）                                                                                            | 6716  | 同上                             |
| 账单 Vue 端（App / router / main / 三个页面）                                                                                                                            | 200   | 只多了一个 BillsPage + 一行路由  |
| 账单 React 端（App / routes / main / 三个页面）                                                                                                                          | 205   | 同上                             |

结论：业务逻辑、校验规则、主题状态机、**状态落盘**、请求层、数据源接线、样式、路由表、页面骨架、出错兜底、应用外壳、**组件库自带的文案与语言**、**语言偏好跟着账号走**——十三项重复为 **0**（壳的导航 / 主题 / 页脚 / 边界只在 ui-kit 各写一次，应用侧只声明品牌与导航；TDesign 的 locale 也是两端各包一次 `ConfigProvider`、传同一份语言包；语言与账号偏好的对接只在 `shared/locale-sync` 写一次，两端各一行调用）。四个应用的两端壳合计 13392 行；共享部分（shared + demo-domain + billing-domain + ui-kit + theme）19878 行 + 11475 行测试，是同一份真相只写一次的直接成本。

其中 ui-kit 的 250 个组件用例是「两端各写一份实现」时唯一的安全网：契约一旦在某一端跑偏（少渲染一块、按钮文案不一致、`data-*` 忘了带），`npm test` 当场红，而不是等截图对比才发现。生成物的 167 条领域用例同理：以后换了页面实现，规则有没有走偏一测就知道。

（数字是本次实测快照：源码与单测都按非空行统计，空行不计；单测改为与源码同口径后数值比上一版小，不可直接相减。共享层之后每一刀都在加行，表中数字随之重算；本轮快照：`ui-kit` 6657、`theme` 4087、双端壳 6676 / 6716、单测 40 文件 859 例。）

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

### 门禁靠什么守住

五道门禁一条命令：

```bash
npm run verify        # typecheck → test → lint → format:check → build:all，约 2 分钟（冷 135 秒 / 热 115 秒）
npm run verify:fast   # 同上但跳过 build:all，约 42 秒（pre-commit 用这个）
```

之前这五道全靠人记得敲，机器不管。现在有两道保险：

**GitHub Actions**：真正生效的是**仓库根**的 `.github/workflows/tdesignui.yml`（本目录是 `D:\SourceCodeParsingAndReassembly` 的子目录，GitHub 只认仓库根的 `.github/workflows/`，放在这里不会被读到）。它按路径过滤，只有 `Comprehensive UI framework/TDesignUI/**` 有改动才跑；`working-directory` 指到本目录，`cache-dependency-path` 指向 `package-lock.json`，使得 `npm ci` 在 monorepo 里也能命中缓存。五道拆成五个 step，红了哪道一眼看得见。

**冒烟现在也进 CI 了**（第二个 job：`smoke`），跑的是 `vite preview` 的产物而不是 dev server —— 这样验的正是「打出去的包」：

| 步骤            | 做什么                                                                               |
| --------------- | ------------------------------------------------------------------------------------ |
| `npm ci`        | 同一份 lock                                                                          |
| chromium        | `npx playwright install --with-deps chromium`（runner 上没有 Edge / Chrome）         |
| 构建            | `VITE_API_BASE=http://localhost:8099/api npm run build:all`，接口地址进产物          |
| 起三个进程      | `mock:api` + `preview -w @tdesignui/vue --port 5180` + React 端 5190，`nohup` 放后台 |
| 等就绪          | `curl` 轮询三个地址，有响应就算活（未带 token 的 `/customers` 回 401 也算）          |
| `npm run smoke` | 166 项；失败时把三个服务的日志当 artifact 传上来                                     |

这条链路在本机用 `preview --port 5181/5191` 对照跑过一遍，`SMOKE_VUE_URL` / `SMOKE_REACT_URL` 指过去仍是 **52/52**（当时 52 项） —— 说明标准产物能跑通，不只是 dev 下能跑。脚本这边同步改了一处：两端用 `browser.newContext({ locale: 'zh-CN' })` 起页，登录按钮正则也接受 `Sign in`。原因是 CI 的 chromium 默认语言是 `en-US`，不钉的话「工单详情」「新建工单」这些断言在本地能过、到 CI 全红 —— 断言该验的是字典切换，不该跟着浏览器语言漂。

冒烟单开 job 而不塞进门禁 job：两者失败原因不同（门禁红＝代码有问题，冒烟红＝行为变了或环境不一致），日志也好分开看。代价是依赖装两次、构建跑两次（runner 之间不共享文件系统）。

本目录还有一份 `.github/workflows/ci.yml`，是「这个目录自己当仓库根」时的版本，现在不会被执行；留它是为了将来拆成独立仓库能直接用。**两份的步骤、Node 版本、命令顺序必须一致**，改一边就得同步另一边，否则拆仓那天等于换了一套规则。这是已知的重复，接受它的原因是 GitHub 的 reusable workflow 只能放在仓库根的 `.github/workflows/` 里，引用不到子目录。

**pre-commit 钩子**（opt-in）：`npm run hooks:install` 往 `<父仓>/.git/hooks/pre-commit` 写一个脚本。它先看暂存区里有没有本子目录的改动，没有就直接放行 —— 父仓还管着别的项目，提交那边不该等两分钟前端门禁。有改动才跑 `verify:fast`，不过就 `exit 1` 拦下提交，并提示 `git commit --no-verify` 可以硬闯。不装不影响任何东西，卸掉就是删掉那个文件。

这两个钩子行为都在本机实测过：拿一个故意没格式化的 `__hook_probe.ts` 提交，`format:check` 报告后提交被拦、`HEAD` 没动；再用 `git commit --allow-empty` 提交一个不碰本目录的空提交，钩子直接放行、提交成功（随后 `git reset --soft` 回退）。

**踩到的坑记一笔**：Windows 上 `E:\Programs\nodejs\npm` 是个 `#!/usr/bin/env bash` 的脚本，从 Git 的 sh 里跑报 `No such file or directory`，钩子会把每次提交都拦住。所以钩子里先试 `npm --version`，不行就退回 `node <node目录>/node_modules/npm/bin/npm-cli.js` —— node.exe 是原生程序，不经过 shebang。两道都找不到时只警告并放行，不能因为环境缺东西把提交全锁死。

**门禁 job 首次真跑（run 49198822761，push `517b48a2`）**：十个 step 全绿，job 从 `2:30:03` 到 `2:31:37`，一共 **94 秒**。

| step          | CI 上 | 本机（Windows） |
| ------------- | ----: | --------------: |
| 安装依赖      |   17s |               — |
| typecheck     |    3s |             10s |
| test          |   13s |             16s |
| lint          |    8s |              8s |
| format        |    5s |              6s |
| build（四个） |   30s |             87s |

差额几乎全在构建上：同一份代码，这台 Windows 跑四个 app 的 `vite build` 要 87 秒，Linux runner 只要 30 秒，`tsc --noEmit` 也从 10 秒降到 3 秒。所以「本机跑得慢」并不说明 CI 会慢——热缓存下本地 115 秒、CI 94 秒，两个数都别拿来估对方。

老实说清边界：CI 现在只验证了 `push → main` 这一条路径；PR 触发和 `workflow_dispatch` 还没跑过。更要紧的是**它只报告、不拦截**——直推 main 照样能进，红了的提交也照样躺在分支上。真正让机器守住得靠 GitHub 的分支保护规则（必须 CI 绿才能合、禁止直推），那是网页上的开关，不在仓库文件里。

**踩到一个让人后背发凉的坑：CI 其实从第三刀起一直是红的。** 直到给冒烟加 job、去翻 Actions 页面才发现 —— `i18n.test.ts` 里有一条：

```ts
expect(resolveInitialLocale(fakeStorage(), undefined)).toBe('zh-CN');
```

传 `undefined` 会走默认参数、去读真实的 `navigator.language`：本机 Windows 是 `zh-CN`，断言「落中文」当然过；CI 的 Linux runner 是 `en-US`，同一个断言就红。从 i18n 第一刀（run #3）到 #12，每次都是这一条，每次都没人看。修法是把断言钉死成空串（`resolveInitialLocale(fakeStorage(), '')`），注释里写明「别传 `undefined`，那是在测跑测试的机器的语言」。

两个教训：断言不能依赖运行环境（语言、时区、文件系统大小写、排序都算）；CI 红了要有人看 —— 只报告不拦截，红着也能一路直推，这条在「待办」里留了记录。

**修完后的第一次双绿（run #13，push `4e0f6091`）**：两个 job 并行，整轮 **123 秒**。

| job        |   耗时 | 拆开看                                                                                 |
| ---------- | -----: | -------------------------------------------------------------------------------------- |
| 五道门禁   |  75 秒 | 装依赖 12s、typecheck 3s、test 10s、lint 6s、format 5s、build 23s                      |
| 端到端冒烟 | 108 秒 | 装依赖 7s、装 chromium 27s、build 20s、起三个服务 1s、断言 37s（当时 52 项）、收尾 13s |

冒烟这一步在 Linux runner 上只要 **37 秒**（本机 Edge 跑同一套要 100–160 秒），装上来的 headless chromium 比带图形栈的 Edge 轻得多；代价是 `install --with-deps chromium` 自己就要 27 秒，比断言本身还贵。两个 job 的「安装依赖」一个 12 秒一个 7 秒，是因为同时开跑、npm 缓存命中时间不同，不是配置差异。

加了多标签页那 3 项之后（run #15，`93f698b4`）：整轮 177 秒，门禁 57 秒、冒烟 174 秒，其中断言那一步从 37 秒涨到 **86 秒**。6 条新断言自带 8 次 `waitForTimeout` 与 4 次页面加载，加上 CI 上每开一个新 page 都要重新拉一遍静态资源，涨得比断言条数多。这笔账目前还能接受（一次 push 三分钟），再涨就该把「重登两次」那两组拆成分片并行。

再加视图默认名的 4 项（run #17，`25e6234c`）：整轮 **154 秒**，门禁 70 秒、冒烟 151 秒，断言那一步 **79 秒** —— 比上一次的 86 秒还快。4 项新断言只是把「存视图」弹层打开后读两个输入框的值，弹层本来就要开、页面本来就要加载，没多出固定等待；两次差的 7 秒是 runner 波动。也就是说这一步的耗时主要由「开页面 + 固定等」决定，条数只占小头 —— 真正贵的是那几次重新登录与页面重载。

这就是把冒烟搬进 CI 的额外收获：为了写 `smoke` job 去读 Actions，才顺手发现门禁 job 早就红了。

## 语言切换

界面文案现在是中英两份，两端共用同一套字典。做到的范围是：壳、登录页、生成页的页面级文案（标题、副标题、列表标题、空态、搜索提示、详情页标题与返回/编辑按钮）、**列表页的字段级文案**（列名、枚举标签与枚举单元格、筛选区的标签与选项、统计卡、行内操作按钮、删除确认、批量改状态的弹层）、**列表页的编排文案**（「概览」「筛选」区块标题、「重置条件」「新建工单」「导出 CSV」与视图条那一排按钮）、**表单弹层与详情页的文案**（弹层标题与编号、字段名、占位与说明、段标题、枚举标签、详情页的字段名与状态标签、关联字段的搜索提示与多个值之间的分隔符、409 冲突那一套话），以及 **TDesign 自带的文案**（分页的「共 N 条数据」与每页条数、日期面板的月份与星期、Popconfirm 的「取消 / 确定」—— 靠 `ConfigProvider` 接同一份 locale）。ui-kit 组件自带的那十几句（加载中、重试、已选条数、列设置计数、分页脚注、操作列、行内标语、控件的空占位、批量按钮）也进了字典。**校验消息与跨字段规则的提示语**这一刀也搬进了字典：领域层只说「哪一句、带什么参数」，不传翻译函数时用中文兜底（见本节末尾「校验消息」）。最后这一刀补上两处一直亮着的空白：**导航栏那五个字**进了字典（`nav.*`），**语言选择跟账号走**（登录后从 `/me/preferences` 读回，切换时写回）。

**字典与取词**在 `packages/shared/src`，纯 TS，两端共用：

- `messages.ts`：`zhCN` / `enUS` 两个扁平对象，按 `域.键` 命名（`shell.*` 九条、`login.*` 十条、`nav.*` 五条）。
- `i18n.ts`：`translate(locale, key, params)` 逐级回退（当前语言 → 中文 → 键名本身），`{name}` 占位由 `interpolate` 填；`localeStore` 是带 `subscribe` 的单例，`persistLocale` 写 `localStorage` 的 `tds-locale`。
- `resolveInitialLocale()`：存过的值优先；没存过就看 `navigator.language` 是否以 `en` 开头；都不符就用中文。
- `locale-sync.ts`：`attachLocaleAccount(auth, options?)` 把语言单例接到账号偏好上，返回退订函数（见本节末尾「语言跟账号走」）。

**两端接线**各写一份，但都只是把同一个 store 接到框架的响应式上：

| 位置                         | 做法                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `apps/vue/src/i18n.ts`       | `ref(localeStore.get())` + `localeStore.subscribe`，`onScopeDispose` 里退订             |
| `apps/react/src/i18n.ts`     | `useSyncExternalStore` 订阅同一 store，`t` 用 `useCallback` 跟着语言换                  |
| `AppShell`（两端各一份渲染） | 新增语言按钮（点了 `emit('toggle-locale')` / 调 `onToggleLocale`）和四个可覆盖文案 prop |

`AppShell` 的文案没有在组件里内置字典：`refreshingLabel` / `localeLabel` / `themeLabel` / `footerTheme` 都是可选 prop，谁用谁传。这样 ui-kit 不依赖 `shared` 的文案表，其他应用换成自己的措辞也不用改组件。

**冒烟里也钉住了**（`scripts/smoke-e2e.mjs` 的 `i18nChecks`，每端一遍）：先落盘 `zh-CN` 并刷新，断言「语言」与「退出登录」各一处 → 点语言按钮，断言按钮变成「English」、页脚变成「Log out」→ 读回 `tds-locale` 为 `en-US`，刷新后仍是英文，证明落盘生效。往后每一刀的双语断言都追加在这里，不靠临时脚本（见「双语与账号同步进冒烟」一节）。

**真浏览器里截到的坑**：登录页的演示账号提示切到英文后长了一倍，直接把卡片戳穿（文字排到 1280px 视口边缘）。量出来 `.t-input__tips` 宽 **825px**、父容器 `.t-input__wrap` 只有 **370px** —— TDesign 把输入框下方的说明做成绝对定位、宽度按内容撑开，`white-space` 是 `normal` 也不折行，因为它压根没被父宽约束。先在 `.tds-form-tips`（我们自己的类）上加 `overflow-wrap` 完全没用，因为 login 的 hint 走的是 TDesign 的 `:tips` prop，落进 `.t-input__tips`。最终在 `packages/theme/src/layout.css` 里把它收回文档流：

```css
.t-input__tips,
.t-textarea__tips {
  position: static;
  width: 100%;
  overflow-wrap: anywhere;
}
```

改完重启两端，`825 → 370`，截图字节数从 23776 变成 26264，文字在卡片内折成三行。副作用是说明文字现在占布局高度（原来绝对定位浮在下方），输入框下方出现提示时整块会下移一点 —— 这本来是更正常的行为。

**业务文案：生成器出表，页面只认键**

页面与详情页里「随 spec 变」的那几句不再写死在模板里。spec 加一段可选的英文：

```js
i18n: {
  enUS: {
    title: 'Ticket center',
    subtitle: 'Generated by gen:feature from one spec — Vue and React share the same domain rules',
    listTitle: 'Ticket list',
    emptyText: 'No ticket matches — try loosening the filters',
    keywordHint: 'Search ticket title / id / owner',
    detailTitle: 'Ticket detail',
    detailSubtitle: 'Generated by gen:feature; editing uses the same dialog as the list page',
    backLabel: 'Back to list',
    editLabel: 'Edit ticket',
  },
},
```

中文永远取 `title` / `entityLabel` 这些原有字段，英文缺哪条就在英文界面退回中文。生成器把九条文案写进 `packages/demo-domain/src/<key>.messages.gen.ts`（`MessagePack` 结构，键固定为 `<key>.title`、`<key>.emptyText` 这样），页面里 `t('tickets.title')`、`:empty-text="t('tickets.emptyText')"`、`placeholder: t('tickets.keywordHint')`，详情页的「返回列表 / 编辑工单」同理。字典合并走 `registerMessages`：`catalog` 是一张引用不变、内容可扩的表，注册完已经在用的 translator 立刻查得到新键。

新增业务要多做一步手工登记（生成器不碰手写层，跑完会把这句提示打出来）：在 `apps/vue/src/i18n.ts` 与 `apps/react/src/i18n.ts` 里 `registerMessages(<key>Messages)`。这两行是有意保留的，比让生成器去改 app 源码安全。

实测（真 Edge，两端各一遍，12 项全过）：中文列表页标题与列表标题都在 → 点「中文」切英文后 `Ticket center` / `Ticket list` / `Search ticket title / id / owner` 一起换 → 表头仍是中文（`工单标题`，那一轮还没外化，第三刀补上了）→ 输入乱码关键字空态变 `No ticket matches …` → 直接进 `/tickets/T-1` 详情页是 `Ticket detail` + `Back to list` + `Edit ticket` → 切回中文标题恢复。

**字段级文案：同一个生成器多出三类键**

第二刀的文案表只覆盖页面级那九句，列名与枚举标签还写死在生成物里。第三刀把它们一起搬进表里，键分四组：

| 组       | 键                                                                       | 中文来自                                                              |
| -------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| 页面级   | `<key>.title` / `.emptyText` / `.keywordHint` …                          | spec 原有字段（同第二刀）                                             |
| 字段名   | `<key>.field.<字段>`                                                     | `fields[].label`                                                      |
| 枚举标签 | `<key>.enum.<字段>.<取值>`                                               | `fields[].options[].label`                                            |
| 固定用途 | `<key>.col.id` / `.stat.total` / `.ui.allOf` / `.action.deleteConfirm` … | 生成器里的字面量（`编号` / `共` / `全部{label}` / `删除后不可恢复…`） |

spec 的英文侧跟着扩了三段，缺哪条就在英文界面退回中文：

```js
i18n: {
  enUS: {
    // …页面级九条同前
    fields: { title: 'Ticket title', hours: 'Estimate (h)', ccCustomerIds: 'CC customers' },
    enums: { priority: { p0: 'P0 critical' }, status: { open: 'Open', doing: 'In progress' } },
    ui: {
      id: 'Id', updatedAt: 'Updated', total: 'Total', matched: 'Matched', unit: 'tickets',
      allOf: 'All {label}', rangeFrom: 'From', rangeTo: 'To',
      edit: 'Edit', delete: 'Delete', deleteConfirm: 'This cannot be undone. Delete “{name}”?',
      batchHeader: 'Bulk update {label}', batchConfirm: 'Apply',
      batchHint: 'Update the selected {count} rows together — the update date becomes today.',
    },
  },
},
```

**Vue 端必须先改的响应式**：生成的列表页里 `const columns: ListColumn[] = [...]` 原本是普通常量，只在 setup 时求值一次 —— 切语言表头不会重算。这场把它改成 `computed<ListColumn[]>(() => [...])`，并把 `readableColumns`（字段级读权限那道门）与 `allColumns`（合并 `extraColumns`）里的引用同步成 `columns.value`。React 端不用改：那份数组每次渲染都重建，`t()` 跟着重渲染自然换掉（所以特意没包 `useMemo`，包了反而要把 `t` 加进依赖）。

枚举单元格与筛选选项也不再调领域层的 `<字段>Label()`（那是纯 TS，只有中文）：页面里生成 `<字段>Text(value) = t('<key>.enum.<字段>.<value>')`，「全部」那一档是 `t('<key>.ui.allOf', { label: t('<key>.field.<字段>') })`。筛选区的 tags 选项直接复用同一份键，于是「全部状态 / All Status」跟着换。批量改状态弹层的标题、确认按钮、提示句与已选值显示也改成了 `t()`。

**领域层仍保持中文的那几处**：筛选描述（存视图时的默认名）、导出表头的服务端分支还是中文。校验消息已经不在这里了 —— 见下面「校验消息」一节：领域层改成说「键 + 参数」，句子进了字典，不传翻译函数时才用中文兜底模版。（详情页与弹层已经不经过领域层的 `<字段>Label()`：枚举展示改由页面里的 `<字段>Text()` 去查 `enum.*`。）

实测（真 Edge，两端各 8 项，16/16 全过）：中文下断言表头「工单标题」与统计「共」→ 切英文后 5 个表头（`Ticket title` / `Priority` / `Status` / `Estimate (h)` / `Updated`）逐列命中、统计卡是 `Total` + `14 tickets` + `Matched`、筛选区出现 `All Priority` 与 `Status`、表格里 `Open` / `In progress` / `Done` 三种标签都在、每行 `Edit` / `Delete` 都在、点 `Delete` 弹出的确认是 `This cannot be undone.` → 切回中文表头与统计恢复。

**列表页编排文案：用组件已有的 prop，不给 ui-kit 塞字典**

区块标题与工具栏原先写死在生成页模板里，视图条那一排按钮写死在 `SavedViews` 的默认 props 里。这轮统一成 `ui.*` 一组键：

| 界面                                                                            | 键                                                                                                                                     | 走哪条通道                                                                                                       |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 「概览」「筛选」                                                                | `ui.overview` / `ui.filters`                                                                                                           | `ListPage` 的 `statsTitle` / `queryTitle`，页面直接传 `t(...)`                                                   |
| 「重置条件」                                                                    | `ui.resetFilters`                                                                                                                      | `ListPage` 的 `filterResetLabel`                                                                                 |
| 「新建工单」「导出 CSV」                                                        | `ui.create` / `ui.export`                                                                                                              | 工具栏 slot 里的按钮文本（`ui.create` 的中文由 `entityLabel` 拼，英文由 spec 给）                                |
| 「取消」（导出中）                                                              | `ui.cancelExport`                                                                                                                      | 同上                                                                                                             |
| 视图条：选择视图 / 存为视图 / 重命名 / 置顶 / 取消置顶 / 上移 / 下移 / 删除视图 | `ui.viewPlaceholder` / `ui.saveView` / `ui.renameView` / `ui.pinView` / `ui.unpinView` / `ui.moveUp` / `ui.moveDown` / `ui.deleteView` | `SavedViews` 本来就有一整套 label props（`placeholder` / `saveLabel` / `pinLabel` / …），页面只是把 `t()` 传进去 |

关键是没改 ui-kit 的契约：`ListPage` 与 `SavedViews` 早就有这些 props、默认值仍是中文，所以别的应用不传就是原样；生成页只是「把该传的都传上」。ui-kit 自己内部的固定字面量得动契约 —— 那就是下一节做的事。

实测（真 Edge，两端各 4 项，8/8 全过）：中文下「概览」「筛选」「重置条件」「新建工单」「导出 CSV」「存为视图」各命中一处 → 切英文后换成 `Overview` / `Filters` / `Reset filters` / `New ticket` / `Export CSV` / `Save view`，同时中文那三处归零 → 切回中文工具栏恢复。

**表单弹层与详情页：字段名、占位、段标题一起进表**

这两块以前是「生成模板里的字符串」，列名外化之后它们成了最显眼的中文缺口 —— 列表页全英文，点「New ticket」弹出来的表单还是中文。这一刀把键补齐：

| 界面                            | 键                                                                                                            | 中文来源                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 弹层标题：新建 / 编辑（带编号） | `ui.create` / `ui.editTitle`                                                                                  | `新建{entityLabel}` / `编辑{entityLabel} · {id}` |
| 字段名                          | `field.<字段>`                                                                                                | `fields[].label`（与列表页共用同一批）           |
| 占位与说明                      | `form.<字段>.placeholder` / `.hint`                                                                           | `fields[].placeholder` / `fields[].hint`         |
| 关联字段的搜索框                | `form.<字段>.searchPlaceholder` / `.searchEmpty`                                                              | `fields[].search.*`                              |
| 段标题（表单与详情页）          | `section.<段名>`                                                                                              | `fields[].section`（同名的只留一条）             |
| 详情页字段名与「更新时间」      | `field.<字段>` / `ui.updatedAtFull`                                                                           | `fields[].label` / `更新时间`                    |
| 关联字段没写文案时的兜底        | `ui.relationPick` / `ui.relationHint`                                                                         | `选择{label}档案` / `关联{label}档案，可不填`    |
| 搜索框没写文案时的兜底          | `ui.relationSearch` / `ui.relationSearchEmpty`                                                                | `输入{label}名称搜索` / `没搜到{label}`          |
| 多值拼接、空值、看不见的字段    | `ui.listSeparator` / `ui.emptyCell` / `ui.notAllowed`                                                         | `、` / `—` / `无权查看`                          |
| 保存链路的四句话                | `ui.loadFailed` / `ui.saveFailed` / `ui.conflictHint` / `ui.forceSave` + `ui.forceSaveNote` / `ui.reloadHint` | 原来写死在模板里                                 |

英文侧在 spec 里多两段（`form` 与 `sections`，段名直接当中文键）：

```js
i18n: {
  enUS: {
    form: {
      title: { placeholder: 'One line on the problem, 2-30 characters', hint: 'Required, 2-30 characters…' },
      customerId: { searchPlaceholder: 'Search customers, e.g. “Suzhou”', searchEmpty: 'No customer matched' },
      // …
    },
    sections: { 基本信息: 'Basics', 处理安排: 'Scheduling', 关联客户: 'Related customers', 处理备注: 'Notes' },
    ui: { editTitle: 'Edit ticket · {id}', forceSave: 'Save mine anyway', listSeparator: ', ', notAllowed: 'No access' },
  },
}
```

三个实现细节值得记一笔：

- **段标题按段名查表**：`FORM_SECTION` / `DETAIL_SECTION` 仍拿原中文段名分组（顺序＝字段第一次出现的顺序），只在最后一步 `t(\`<key>.section.${组名}\`)`换成译文。分组键没变，所以段的顺序、空段（没写`section` 的字段）行为都与之前一致。
- **Vue 的弹层不用额外改造**：`formFields` 早就是 `computed`，`t` 在 computed 里读的是 `locale` 这个 ref，切语言自动重算；React 那份数组每次渲染重建，`t` 是 `useCallback(locale)`，同样跟着换。唯一需要让步的是详情页取数的 `useEffect`：`t` 进了依赖会在切语言时重取一遍，只为一句「加载失败」，所以那一处显式 `eslint-disable-next-line react-hooks/exhaustive-deps` 并写了原因。
- **详情页的枚举值不再调领域层**：`<字段>Text(value) = t(\`<key>.enum.<字段>.${value}\`)`由生成器产在页面里，领域层的`ticketStatusLabel()` 只留给纯 TS 的地方（导出表头）。

实测（真 Edge，两端各 7 项，14/14 全过）：中文下打开弹层，标题「新建工单」+ 段标题「处理安排」+ 字段名「工单标题」+ 占位「一句话说清问题，2-30 个字」+ 说明「填写实际处理人」各命中 → 切英文后换成 `New ticket` / `Basics` / `Scheduling` / `Related customers` / `Ticket title` / `One line on the problem, 2-30 characters` / `Who actually works on it` / 枚举 `Open`，中文段标题归零 → 进 `/tickets/T-1` 断言 `Customer` / `Last updated` / `In progress` / `Basics` / `Scheduling` 与中文段标题归零 → 点「Edit ticket」断言标题是 `Edit ticket · T-1`、底部说明是 `Re-read from the server after saving` → 切回中文标题与段标题恢复。

**ui-kit 自带的文案：收成一个 texts 对象，不给每个字配一个 prop**

前五刀把「页面愿意传的」都走通了，剩下的是组件自己写死的那批：加载中、重试、已选 N 条、列设置 · N/M、第 N / M 页共 X 条、操作、保存中、已被别人改过、拖动调整列宽，表单区的「请选择日期」「请选择」。这些不像「概览」「筛选」那样一条一个 prop 好加 —— 句子碎、多半带占位，十几个 prop 会把契约撑爆，而且它们总是一起换语言。所以收成一个可选对象：

| 组件          | 新增 prop                           | 条数 | 默认值                                                      |
| ------------- | ----------------------------------- | ---- | ----------------------------------------------------------- |
| `ListPage`    | `texts?: Partial<ListPageTexts>`    | 16   | `packages/ui-kit/src/texts.ts` 的 `DEFAULT_LIST_PAGE_TEXTS` |
| `FormSection` | `texts?: Partial<FormSectionTexts>` | 2    | 同文件的 `DEFAULT_FORM_SECTION_TEXTS`                       |

带占位的那三条长这样：`{n} selected` / `Columns · {visible}/{total}` / `Page {page} / {pages} · {total} rows`。占位由组件用 `shared` 的 `interpolate` 填，和字典同一套语义 —— 翻译里多写一个 `{xxx}` 会原样留在页面上，不会被吞掉，也不会报错。默认值留在 ui-kit 里、**不引 `shared` 的文案表**：组件库仍然不知道业务是工单还是客户，谁用谁传，不传就是中文（既有测试与不接 i18n 的应用行为完全不变）。

生成器产 17 条新键（`ui.loading` / `.retry` / `.usedByPrefix` / `.selectedCount` / `.clearSelection` / `.columnSettings` / `.columnReset` / `.columnResize` / `.operations` / `.pager` / `.saving` / `.conflict` / `.conflictTitle` / `.datePlaceholder` / `.selectPlaceholder` / `.batchDelete` / `.batchDeleteConfirm`），另有三条直接复用第四刀的 `ui.loadFailed` / `ui.moveUp` / `ui.moveDown` —— 列表里的「上移 / 下移」和视图条是同一句话，没必要各存一份。

三个实现细节值得记一笔：

- **Vue 用 computed，React 不 memo**：`listTexts` 在 Vue 端是 `computed(() => ({ … }))`，`t` 读的是 locale 那个 ref，切语言自动重算；React 端就是一个普通对象、每渲染重建一次。包 `useMemo` 反而要把 `t` 塞进依赖列表，得不偿失。
- **React 的列设置计数必须写在 `visibleColumns` 之后**：先算就撞上 `const` 的暂时性死区（`Cannot access before initialization`），这段顺序是有意排的，注释也写在代码里。
- **批量按钮一起换**：`批量删除` / `删除后不可恢复，确定删除选中的 N 条？` / `批量修改` 原先写死在 `batchActions` 数组里，现在走 `ui.batchDelete` / `ui.batchDeleteConfirm` / `ui.batchHeader`（`label` 与表头共用同一句），`confirm(count)` 也改成 `t(…, { count })`；批量弹层里那两格字段名与值也是字典（`ui.batchField`「要改的字段」、`ui.batchValue`「改成」、`ui.batchEdit`「批量修改」）。

**实测（真 Edge，两端各 14 项，28/28 全过）**：中文下分页脚注「第 1 / 1 页，共 14 条」、列设置摘要「列设置 · 12/12」、操作列表头「操作」、勾一行后批量栏「已选 1 条」→ 切英文后同一批位置变成 `Page 1 / 1 · 14 rows` / `Columns · 12/12` / `Actions` / `1 selected`，批量栏出现 `Bulk update Status` 与 `Delete selected`，点删除弹出的确认是 `This cannot be undone. Delete the selected 1 rows?` → 打开弹层，日期框空占位是 `Pick a date` → 切回中文，脚注与占位都恢复。

**TDesign 自己的文案：包一层 ConfigProvider，分页、日期面板、确认框一起换**

查到第六刀，剩下的中文已经不在我们的模板里，而在组件库里：分页的「共 14 条数据」和「20 条/页」、日期面板的月份与星期、Popconfirm 的「取消 / 确定」。这些字是 TDesign 按自己的 locale 渲染的，我们既没有键、也没有 prop（`Pagination` 连 `locale` prop 都没有）。两端入口各包一层，语言只有一个来源：

| 端    | 位置                              | 写法                                                                           |
| ----- | --------------------------------- | ------------------------------------------------------------------------------ |
| Vue   | `apps/vue/src/App.vue` 模板根     | `<ConfigProvider :global-config="tdsConfig">` 包住登录页与 `AppShell` 两个分支 |
| React | `apps/react/src/App.tsx` 的 `App` | `<ConfigProvider globalConfig={tdsConfig}>` 包住整棵 `Routes`                  |

`tdsConfig` 就是 `locale.value === 'en-US' ? enUS : zhCN`（React 端 `locale === 'en-US' ? …`），语言包来自 `tdesign-vue-next/es/locale/{zh_CN,en_US}` 与 `tdesign-react/es/locale/{zh_CN,en_US}`。它跟着 `localeStore` 走，切语言时和字典同一拍刷新，不需要重载页面。

**踩了一个不报错的坑，值得完整记一笔**：Vue 这版的 `global-config` 收的是**扁平**的全局配置 —— `classPrefix`、`pagination`、`datePicker`、`dialog` 都在顶层。我先按 React 文档的形状写成 `{ locale: 语言包 }`，结果是：**不报错、不警告、页面照常渲染、分页照旧中文**。排查顺序记下来免得重走：先怀疑 Vite 预打包把 `config-provider/utils/context.mjs` 复制成两份、`inject` 拿到两个不同的 `Symbol`，试了 `optimizeDeps.include`、`optimizeDeps.exclude`、清缓存重启、给 `ConfigProvider` 加 `:key="locale"` 强制重建、把 `ConfigProvider` 直接包到 `Pagination` 父级 —— 全部无效；又试了「首次加载即英文」，也一样。最后用 `classPrefix: 'zz'` 当探针（这个键在顶层，能被识别），看到 `.zz-pagination` 出现、`.t-pagination` 归零，才确认**注入一直是通的**，只是 `locale` 被放在组件不认识的键上。改成直接传语言包，当场生效。两端代码里都写了这条注释。

实测（真 Edge，两端各 10 项，**20/20 全过**）：中文下「共 14 条数据」「20 条/页」、确认框两个按钮「取消 / 确定」、日期面板「12 月」+「一 二 三 …」→ 点「中文」切英文后同一批位置变成 `14 items` / `20 / page` / `Cancel` + `OK` / `Dec` + `Mon Tue Wed …`（Vue 端月份写 `December`、React 端是缩写 `Dec`，断言用 `/Dec/` 覆盖两者）→ 点「English」切回中文，四处全部恢复。这里有个容易写错的期望值：**英文的确认按钮是 `Cancel / OK`，不是 `Cancel / Confirm`**（`Confirm` 是 TDesign 分页里另一个键）。

覆盖范围是两个主演示应用。`apps/billing-*` 没包 —— 它们目前不用分页、日期框与确认框（grep 过），接不接都没有视觉差异；将来给账单端加分页时，在这一层补同样的包裹即可。

**校验消息：领域层只说「哪一句、带什么参数」，句子归字典**

到这一刀，「表单里还会有中文」只剩校验错误。它们原本是拼好的句子写死在 `validate<Entity>Draft` 里（`工单标题不能为空`、`工单标题需要 2-30 个字`、`工单标题「登录页白屏」已存在`），生成物单测直接断言这些句子的真假。改法不是把 `t` 塞进领域层，而是让领域层**不再持有句子**：

- `.gen.ts` 里多一张 `VALIDATION_FALLBACK`（十个键位：`required` / `lengthRange` / `tooLong` / `tooShort` / `notNumber` / `numberRange` / `numberTooBig` / `numberTooSmall` / `dateFormat` / `duplicate`，值形如 `'{label}需要 {min}-{max} 个字'`）和两个私有函数：`validationMessage(t, key, labelKey, params)`、`ruleMessage(t, zh)`。
- `validate<Entity>Draft(draft, existingNames, related, hidden, t?)` 多了最后一个可选参数。**不传就按中文模版填参数**，所以 646 条用例一行没改、句子逐字不变；传了 `t` 就出译文，字段名也走字典（`<key>.field.<字段>`），于是英文句子是 `Ticket title must be 2-30 characters` 而不是中文标签夹英文。
- 跨字段规则那八句话在 spec 里本来就是人写的中文（`超过 8 小时的工单要写清楚处理备注`），用**原句当键**：`<key>.rule.<原句>`，和段标题 `<key>.section.<中文段名>` 一个路子。spec 的 `i18n.enUS.rules` 一句对一句。
- 字典侧由生成器补两组键：`validation.*`（中文全量、英文取 `spec.i18n.enUS.validation`）与 `rule.*`（只收 spec 里出现的规则）。
- 两端弹层调校验时把 `t` 带上（`props.names` / `facts` 之后那个位置）。`t` 是 `(key, params?) => string`，领域层只声明自己的 `ValidationTranslator` 类型、不 import shared，免得循环依赖。

**顺手修掉两个真实缺口**（不修的话这刀等于没做完）：

1. **重名提示在浏览器里从来没出现过**。Vue 生成页写的是 `const dialogNames = computed(() => store.names(...))` —— 但 `store` 是普通对象、不是响应式，computed 只在弹层首次渲染时算一次，那时列表还没加载，`names()` 返回空数组，之后永不重算。改成先读一下 `snapshot.value`（列表页本来就在订阅 store）再调 `store.names()`。React 端天生没事：函数体每次渲染都重跑。这条修完，英文弹层才真的能看到 `A ticket titled “登录页偶发白屏” already exists`。
2. **弹层底部「保存 / 取消」还是中文**。`FormSection` 早就有 `submitLabel` / `cancelLabel` prop、默认中文，生成页一直没传。补上 `t('<key>.ui.save')` / `t('<key>.ui.cancel')`，字典加这两条，英文下变成 `Save` / `Cancel`。

实测（真 Edge，两端各 8 项，**16/16 全过**）：英文下空标题是 `Ticket title is required`、只填一个字是 `Ticket title must be 2-30 characters`、填已有标题是 `A ticket titled “登录页偶发白屏” already exists`（带字段值和引号）、工时填 `1000` 是 `Estimate (h) must be between 0.5 and 999`、工时填 `10` 且备注空着是 `Tickets estimated over 8 hours need notes`（规则原句的英文）；切回中文，同样的操作恢复到「工单标题不能为空」「工单标题需要 2-30 个字」「超过 8 小时的工单要写清楚处理备注」，逐字未变。

**导航栏那五个字：路由表不再兼任文案表**

`routes.ts` 的 `navLabel` 是纯数据（`客户`、`工单`），界面直接 `{{ item.navLabel }}` 渲染 —— 于是全站唯一还没翻译的固定文案就是它。这一刀把它挪进字典，但没删字段：

| 位置                             | 键                                             | 来源                                                          |
| -------------------------------- | ---------------------------------------------- | ------------------------------------------------------------- |
| 壳的三个路由（home/apps/create） | `nav.home` / `nav.apps` / `nav.create`         | `messages.ts` 内置（和 `shell.*` 一样，谁都要用）             |
| 生成的业务路由                   | `nav.<key>`（`nav.customers` / `nav.tickets`） | 生成器产进 `<key>.messages.gen.ts`，中文取 spec 的 `navLabel` |
| 英文                             | 同上，走 `enUS` 表                             | 壳三条内置；业务由 spec 的 `i18n.enUS.nav` 给，缺了退回中文   |

生成器这边只需要一处特例：文案表的键一律拼 `<key>.` 前缀，只有导航这一格是全局命名空间，所以用 `@nav` 当内部键、落盘时写成 `nav.<key>`。两端模板改成 `t('nav.' + item.key)`（Vue）/ ``t(`nav.${route.key}`)``（React），改完 `navLabel` 在界面上就不再被读了。

**为什么 `navLabel` 还留着**：它是「没接字典的场合」的数据兜底 —— 比如有人只想用 `ROUTES` 渲染一张静态菜单、或者拿去做测试断言。删掉它会让 `RouteMeta` 少一个字段、生成器与 `routes.ts` 的注入点都要跟着改，收益不抵风险。所以这一轮的选择是：**界面只认字典，数据层保留原字段**，并在 `routes.ts` 的注释里写明这件事。

实测（真 Edge，两端各 2 项，4/4 全过）：中文下导航读到 `首页 | 应用列表 | 新建应用 | 客户 | 工单` → 点「中文」切英文后同一排变成 `Home | Apps | New app | Customers | Tickets`，五个位置一个不落（含两个生成业务读到的 `nav.customers` / `nav.tickets`）。

**语言跟账号走：登录后读一次，切换时写回**

在这之前语言只落在本机 `localStorage`：换台机器、换个浏览器、清一次缓存，选择就没了。偏好通道（`/me/preferences/<key>`）本来就有（列设置、筛选视图都在用），只是语言没接。`shared/locale-sync.ts` 就干这件事：

- `attachLocaleAccount(auth, { store?, version? })` —— 返回退订函数。`auth` 只要求两件事：`get()` 拿到当前快照、`subscribe()` 通知 token 变化（`AuthStore` 天然满足，**shared 不猜登录态单例从哪来**，由应用注入）。
- 启动先 `pull()` 一次：已经在登录态、本页刷新时走得通；匿名时接口 401，读不到就算了。
- 订阅 `localeStore`：每次切换写回远端。用一个 `lastSynced` 挡住「刚从远端读回来的那次 `set`」，否则会「读 → 写 → 读」来回打转。
- 订阅 auth：出现**新的 token**（首登、续期、另一个标签页登录）就再 `pull()` 一次。这是关键 —— 启动时通常还没登录，只靠启动读一次等于没接。
- 全程失败静默：`readRemotePreference` 返回 `null`、`writeRemotePreference` 返回 `false`，界面永远先能用；本机 `localStorage` 仍是第一层（离线也记得住），远端只是「换设备也能带回」。

调用只有一行：Vue 在 `App.vue` 的 setup 里 `const stopLocaleAccount = attachLocaleAccount(authStore)` 加 `onUnmounted(stopLocaleAccount)`；React 在 `App` 里 `useEffect(() => attachLocaleAccount(authStore), [])`。

单测 6 条（`locale-sync.test.ts`，偏好通道整体打桩）：远端有值且不同 → 切过去、**不写回**；远端没有 → 保持本机；远端存了不认识的语言（`fr-FR`）→ 忽略；用户切换 → 写回的键/版本/值与本地一致；匿名（空 token）→ 登录后补读；退订后再切换不再写。

实测（真 Edge，两端各 5 项，**10/10 全过**）。为了让「跟随账号」不是假象，浏览器上下文强制 `locale: 'zh-CN'`（本机首次访问必落中文），然后：默认中文导航全在 → 切英文、导航换掉 → 直接打接口对账，账号里真的是 `{"version":1,"value":"en-US"}` → **`localStorage.clear()` 当新设备**、重新登录，语言自己变回英文 → 再切回中文、再清库登录，必须是中文（反向钉住，防「总是英文」的假通过）。

边界：远端写失败只在当前页面有效、不退回本机队列；假后端的偏好存在进程内存里，重启 `mock:api` 就清空 —— 真后端要实现同路径才算真正跨设备。

**多标签页：在一个页面切，所有开着的页面一起换**

语言落在 `localStorage`，但 `localStorage` 是个「哑」存储 —— 另一个早就开着的标签页不会自己发现它变了，得刷新才认。浏览器其实给了通知：同源页面写 `localStorage` 时，**别的**同源页面会收到一个 `storage` 事件。`shared/i18n.ts` 里补了个 `attachLocaleBroadcast(store?, target?)`，返回退订函数，两端各一行接线：

```ts
// Vue：App.vue 的 setup
const stopLocaleBroadcast = attachLocaleBroadcast();
onUnmounted(stopLocaleBroadcast);
// React：App 里
useEffect(() => attachLocaleBroadcast(), []);
```

四个细节：

- **写的那一页收不到自己的事件**，这是浏览器语义，不是 bug —— 所以不需要「是不是我写的」这种标记，天然不弹自己。
- **回环也会自己停**：A 页切英文 → B 页收到事件 → B `set('en-US')` 写回存储 → A 页收到事件 → A 一看同值，`set` 直接 return。两跳结束。
- **只认这一个键、只认合法值**：`tds-theme` 之类别的键忽略；`fr-FR` 这种不认识的值忽略；`localStorage.clear()` 时 `key` 是 `null`，也忽略 —— 清个缓存不该把界面语言拽回默认。
- **没有 `window` 就返回空函数**：服务端渲染、纯 Node 测试环境调用不炸。

单测 6 条：跟着切、订阅者收到通知（不只是改值）、别的键/非法值/清空都不动语言、两个 store 互相监听只弹两跳就停、退订后不再理会、没有 `window` 时安全。两端各 3 项进了冒烟（共 6 项），做法是**同一个 context 开第二个 page**：第二页什么都不点，第一页切英文后断言第二页的表头已变成 `Ticket title`、按钮已变成 `English`；再反向从第二页切回中文，验第一页跟上 —— 双向都验，免得「只广播一次」也算过。

边界：`storage` 事件只在**同源**页面之间传。本仓库的 Vue 在 5180、React 在 5190，两个源不共享 `localStorage`，互相收不到事件 —— 这是浏览器语义，不是缺陷。隐私窗口、不同浏览器 profile 同理。

**双语与账号同步进冒烟：把临时脚本换成回归保护**

前面八刀的验证都写在临时 `_probe-*.mjs` 里，跑完就删 —— 等于「当时对，之后没人管」。`npm run smoke` 原本 22 项（主链路 + 语言落盘的 3 项），双语与账号同步一条都没进来。这一刀补上：`scripts/smoke-e2e.mjs` 新增 `i18nChecks`，每端跑一遍，当时 Vue 共 27 项、React 25 项，**合计 52 项**，全绿约 2 分钟（后来又加多标签页 3 项、视图默认名 4 项、视觉 18 项、概览条不重复报数 4 项、去冗余 6 项、ColorOS 形体 10 项、动效 4 项，现在 106 项）。

断言按「一处文案，一个坑」排：

| 组      | 断言                                                                                                                                    |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 导航    | 中文五项（首页 / 应用列表 / 新建应用 / 客户 / 工单）→ 英文五项（Home / Apps / New app / Customers / Tickets）                           |
| 正文    | 中文表头「工单标题」、统计「14 个工单」、筛选「全部优先级」、每行「修改」→ 英文同名位置换成对应英文                                     |
| 工具栏  | 「概览」「筛选」「重置条件」「新建工单」「导出 CSV」「存为视图」六处 → 英文六处                                                         |
| ui-kit  | 分页脚注「第 1 / 1 页，共 14 条」、列设置「列设置 · 12/12」、操作列表头「操作」、勾一行「已选 1 条」                                    |
| 弹层    | 标题 / 字段名 / 日期占位「请选择日期」/「保存」「取消」→ 英文 `New ticket` / `Ticket title` / `Pick a date` / `Save` `Cancel`           |
| 校验    | 空标题点保存出「工单标题不能为空」→ 英文出 `Ticket title is required`                                                                   |
| TDesign | 英文分页的 `14 items` 与 `20 / page` —— 证明 `ConfigProvider` 那份语言包也在（不只是我们自己的字典）                                    |
| 账号    | 切英文后直接打 `/me/preferences/tds-locale` 对账 → `localStorage.clear()` 当新设备重登，英文自己回来 → 切回中文再清库重登，必须仍是中文 |
| 多页    | 同 context 开第二个标签页（中文）→ 第一页切英文，第二页不刷新，表头已是 `Ticket title`、按钮已是 `English` → 第二页切回中文，第一页跟上 |
| 视图名  | 英文下打开 `?status=doing` 点「Save view」，输入框预填 `In progress`；空筛选预填 `All tickets` —— 这句以前是领域层按中文硬拼的          |

四个实现细节是踩出来的：

- **起点必须钉中文**：playwright 的 Edge 默认语言不可控，断言随机器变。所以先 `localStorage.setItem('tds-locale','zh-CN')` 再 reload，两端从同一个起点出发。
- **起点还包括远端那份偏好**：语言跟账号走之后，只钉 `localStorage` 不够 —— 登录完成会 `pull()` 一遍 `/me/preferences/tds-locale`，上一轮要是停在英文（手动体验过、或某次中途失败），界面立刻被拽回英文，紧接着「客户列表点删除」就找不到按钮（它叫 `Delete`），脚本在第一步就挂。`main()` 里先 `PUT` 一次把远端偏好写回中文，页面里每一步再各自钉一遍；删除按钮的正则也放宽成 `删除|Delete`，让它只验「删不掉 + 给出处」这一件事。
- **复选框不能 `check()`**：TDesign 的 `.t-checkbox` 里面还有一层 `<span class="t-checkbox__input">` 接 pointer events，`getByRole('checkbox').check()` 会一直报「intercepts pointer events」。改成点 `.t-checkbox` 外壳 + `force: true`。
- **弹层选择器要带 `:visible`**：页面上常驻一个隐藏的「Bulk update」弹层（真实存在，只是不可见），`.t-dialog` 会先命中它；`.t-dialog:visible` 才是当前打开的那个。

清库重登那两步各留了 1.2 秒：`pull()` 是登录后的异步请求，断言得太早会读到中文、误报「同步没生效」。

**没覆盖的部分**，说清楚免得误以为已经全双语：

- `ListPage` 里只剩 `emptyText` 的默认值「暂无数据」，而生成页都传了 `t('<key>.emptyText')`，所以界面上看不到它；TDesign 自己的空状态（`Pagination` 之外的 `Empty` 组件）我们没用到。
- 服务端导出表头还是中文（表头由后端拼，前端管不着）。
- 服务端来的错误消息（`ErrorState`、接口 `message`）是原样展示，没做翻译层。
- 日期/数字格式没做本地化（仍是 `YYYY-MM-DD`、`toLocaleString()` 默认值）。
- 用户名、业务数据本身（工单标题、客户名）当然不翻译；登录后左上角那个「管理员」是账号数据，不是文案。

## 待办

- 列表页、表单页、详情页、批量操作、CRUD 生成、带领域包的应用脚手架、后端读写、服务端分页都已就位：`ListPage` / `FormSection` / `DetailPage` 收掉编排，`gen:feature` 用一份 spec 产出领域模块 + 单测 + `-api`（读一页 / 读一条 + `POST/PUT/DELETE`）/ `-store`（本地 / 远端双模式 + `writer`）+ 双端列表页（多选 + 批量删除 + 导出当前筛选全部 + 表头排序 + URL 状态）与只读详情页 + 路由登记，字段已经覆盖 `text` / `textarea` / `number` / `date` / `enum` / `relation` 六种（控件、校验、列表对齐、详情展示都从 spec 派生），`gen:app --shared` 让新应用从第一天就有自己的 `packages/<name>-domain`，`configureApi` + `VITE_API_BASE` 决定走样例还是走接口，`npm run mock:api` 提供多集合（`tickets` / `customers`）的假后端，列表、单条、筛选、分页、统计、写接口都是同一套代码。登录态（`shared/auth` 状态机 + 落盘 + `can`/`allows` 权限口径）、登录页、两端路由守卫、按钮级权限也已接上（见「登录、守卫与按钮级权限」），refresh token 与 401 静默续期这轮补齐（见「静默续期」），i18n 立起了机制、壳 / 登录页 / 页面级文案（标题、空态、搜索提示、详情按钮）已双语，字段级、编排、表单弹层、组件自带的文案、TDesign 自己的 locale、校验消息与跨字段规则都已外化（见「语言切换」）；字段级读权限已经从「列 / 排序 / 导出 / 表单 / 保存 / 筛选」一路贯通（见「看不见的字段」与「区间筛选」两节）；乐观更新与冲突处理、字段级读写在列表与详情里都已接上（见「保存先上屏，撞上别人的改动再回滚」与「字段级权限」）；列表侧多列排序、枚举筛选多选（`filterMultiple`，URL 与查询串都是逗号串）、列宽/显隐/顺序进 URL、列设置按账号同步都已补上，偏好目前只落在假后端的 `/me/preferences`，真后端要实现同路径才算真正跨设备；视图（把当前查询存一条、跟着账号走）也落在同一处，但名字默认按筛选拼、顺序能上移/下移、能置顶（置顶段恒在最前、挪位不跨置顶线，不能拖拽），远端写失败时不会退回本机存储、只在当前页面有效，最多存 20 条。
- `tickets` 与 `customers` 都是生成的示例：删掉一个要清十一个生成物（`<key>.gen.ts`、`-api`、`-store`、`.test`、`.messages.gen.ts`、两端 `*Page` 与 `*DetailPage`、两端 `*FormDialog`）加登记行（domain `index.ts` / `routes.ts`、两端 router、两端 `i18n.ts` 里的 `registerMessages`），`gen:feature` 不做反向删除。
- **服务端导出**已接上两层：`exportSource` 负责拿行，`columns` / `ids` 让后端直接出 CSV（表头、列序、枚举中文、关联名字、读权限列剔除、公式前缀都在后端，见「服务端出文件」）。`columns` 的 key 与表头各自 URL 编码，列名里带逗号/冒号也不会错位；派生列（示例「工时档」）后端算不出来，只要它可见就整份退回本地，退回时工具栏会写明是哪一列、文件由本地拼出（见「导出协议收口」）。超大导出已转后台任务：同步出口按集合阈值回 413，前端建任务、轮询、取文件，页面拿到的仍是同一份文本；轮询时顺手把「已处理 / 总行数」写进提示，旁边给「取消」，取消会 `DELETE` 掉任务而不是退回本地拼（见「后台导出」）；还差的只是任务的持久化（进程重启即清空）。关联字段（`type: 'relation'`）支持单选 / 多选（spec 里加 `search`、`multiple`）和一级级联（`dependsOn`：按主字段选中记录的某个枚举值收窄候选，`match` 再钉住目标表其它枚举的取值范围，落成领域层可单测的 `<字段>CascadeQuery`），但父字段仍只能是「另一个关联字段」、也只能按目标表的枚举筛，A→B→C 这种多级链还没有；反向区（`reverses`）现在是单向一层、只认指向自己的**单选**关联（「这家被抄送在哪些工单里」这种多选反查还没做），也还没有「按对方的状态再收一收」的条件；跨字段校验（`rules`）现在能把几条条件用 `all` / `any` 拼起来、组里再套组（`any` 里放 `all`，任意深度），也能用 `via` 指向关联记录上的列（单选看选中那条，多选用 `match` 说清是 any 还是 all）；服务端才掌握的规则里，唯一键已经有了一条通路（mock 的 `uniqueFields` + 422 回填），库存/余额这类还得自己接；详情页不是只读——两端详情页早就有「编辑工单 / 编辑客户」按钮、走同一个 `FormDialog`，与列表弹层共用校验、409 冲突与 422 回填；读权限在筛选侧也接上了——门槛字段的区间块整块不渲染、链接参数会被清掉、假后端也整条忽略（见「区间筛选」一节）。假后端的删除也认 `relations`：被别的记录指着的先拦下，409 里写清「几个工单、哪个关联字段」，旁边那几个编号是可以点的，点进去就是那条记录的详情页（见「删除被引用的记录」与「引用旁边给出处」），级联删与「改关联字段把引用改断」都还没做；这一层是扫全表，真后端应换成外键或索引表。
- 静默续期只做到「撞 401 才换」：没解析 `exp` 做提前续期；跨标签页已有锁（见「多标签页续期锁」），但锁是 localStorage 的 best-effort、`sync()` 也只在续期那一刻触发；refresh token 仍放在 `localStorage`（该换 httpOnly cookie，得有服务端配合）；401 导致的登出瞬间列表页会闪一次错误态。
- i18n 做到「列表页 + 表单弹层 + 详情页整块 + 组件库自带文案 + 导航栏 + 语言偏好跟账号走」（见「语言切换」）：页面级文案、列名、枚举标签与单元格、筛选区选项、统计卡、行内按钮与删除确认、批量改状态弹层、区块标题与工具栏、视图条、弹层标题与字段名与占位与说明与段标题、详情页字段名与状态标签、关联搜索提示与多值分隔符、409 那套话、ui-kit 的 `texts`（加载中 / 重试 / 已选 N 条 / 列设置 / 分页脚注 / 操作列 / 保存中 / 已被别人改过 / 控件空占位 / 批量按钮）、TDesign 自己的 locale（分页「共 N 条数据」与每页条数、日期面板月份与星期、确认框按钮）、导航五项、校验消息与跨字段规则都已双语；剩服务端导出表头，服务端错误消息原样展示，日期数字格式没本地化。语言已接账号偏好（换设备登录能带回），但远端写失败不排队重试。多标签页之间已能同步（见「语言切换」里的「多标签页」），但只限同源页面。billing 两端没包 `ConfigProvider`（它们不用分页、日期框、确认框，接不接都无差异），但共用层这一轮视觉改动会连带影响它们 —— 已在真 Edge 里把两端的账单页（浅色 / 深色）都截过一遍，面板、表格、状态标签与「改动会存在本机」那条脚注都正常。
- 表单分段（spec 一句 `section`）现在弹层表单与详情页共用同一份声明（见「表单分段落进弹层」与「详情页分段」）；段标题上限 12 个字、顺序就是字段在 spec 里的出现顺序，还不能折叠、不能调段顺序、也不能跨段重复同一个字段。
- 视觉基线的两处遗留都已收口（见「设计基线」的「宽表滚得明白」与「弹层按窗口收」）：宽表的表头吸顶、首列冻结、左右内阴影都做了，但表头只在表格**内部**滚动时吸顶 —— 横向滚动必须给容器 `overflow`，纵向就只能在同一个容器里滚，所以整页往下拉时表头仍会跟着走掉；弹层现在宽度跟视口走、栅格自动并列、保存按钮吸底，靠的都是共享层的 CSS 覆盖 TDesign 的 `.t-dialog*` 内部类，组件大版本升级时要回归这两处。
- 日期面板的视觉复核已经在真 Edge 里做掉（见「日期面板」一节），并进了冒烟；只在验收环境里才需要先 `getAnimations().forEach((a) => a.finish())` 再点日期格。
- 概览条与「匹配结果」重复这件事已经收口（见「设计基线」的「概览条不报两遍同一个数」）：`matched` 那一块连文案键一起从生成器里删了，22 个生成物重跑后只有 4 个列表页 + 2 张消息表变。遗留一条给接真后端时留意：远端模式下 `totalItems` 取的是服务端回的 `total`（已经是筛选后的条数），本地模式取的是 `list.length`（集合总量），所以「共 N 个」在两种模式下的含义不同 —— 接真后端前得钉死它到底是「本层数据总量」还是「当前查询命中数」。
- demo 示例应用的写操作仍是「改内存」：`refresh()` 会把列表整体换回 `/apps.json` 的内容，刷新页面后编辑结果不保留（账单中心用 `shared/storage` 落盘，生成的 `tickets` 已走真接口 + 先写后改）。这个示例应用是「纯前端演示」的保留样本，不打算再往后补写回。
- demo 应用的 `app-api.ts` 还在自己 `createAppApi(http)` 直接读 `/apps.json`，没走全局 `api`：换成真接口时把 `APP_DATA_PATH` 改成 `/apps`、把 client 换成 `shared/api` 的 `api` 即可（生成的 `tickets-api.ts` 就是范本），两端页面与 store 都不用动；届时可删掉 `fixtures` 与 `publicDir` 那两行配置。
- 脚手架模板已带 ui-kit（`HomePage` 用 `PageHero`、`App.vue` 用 `AppShell`）与兜底（内容区边界、404 页面、入口的 `installGlobalErrorLogging`）。最近一次冒烟：`gen:app tpl-check --stack both` → typecheck / build / dev（`/` 与 `/nope` 均 200）全通过。视觉这一轮改了模板里的首页与登录页（两栏登录、`.tds-panel` 首页、页头左对齐），又重跑了一遍：两端 build 出 `dist/index.html`、React 端 `tsc --noEmit` 通过、四份 `.vue`（模板与 apps 各两页）用 `@vue/compiler-sfc` 编译无错；产物与 `node_modules/@tdesignui/tpl-check-*` 软链接按下面那条顺序清掉，`package-lock.json` 里被 `npm install` 顺手带的 `postcss` / `source-map-js` 版本漂移也一并回退了。
- 删掉生成的应用（尤其带 `--shared` 的）要清三处，直接删目录 `npm install` 清不掉：① lock 里 `apps/<name>` 与 `packages/<name>-domain` 的 `"extraneous"` 块；② lock 里 `node_modules/@tdesignui/<name>`（`resolved` 指向已删目录）的块；③ `node_modules/@tdesignui/<name>` 残留的软链接。顺序是删目录 → 删软链接 → `npm install --package-lock-only` → `npm ls --workspaces --depth 0` 确认没有 `extraneous`（这次 `--shared` 冒烟就是按这个顺序收的尾）。
- 兜底只覆盖「渲染 / 生命周期」抛错：事件回调、`await` 之后的错误会落日志但不会换成 `ErrorState`，业务侧要在 catch 里自己给提示（列表页的加载失败已经这么做了）。
- Vue 端 `typecheck` 目前是 `tsc --noEmit`，不校验 `.vue` 模板；`vue-tsc` 与当前 TypeScript 7 尚不兼容，模板层类型错误暂时靠 `vite build` 与浏览器发现。
- **CI 只验证过一半**：`push → main` 跑通了（run #13，`4e0f6091`，两个 job 并行、整轮 123 秒双绿），PR 触发与 `workflow_dispatch` 还没跑过；分支保护规则没配，所以 CI 现在只报告不拦截，直推 main、红了也照进 —— 从 run #3 到 #12 一直红着直推了十轮，就是这条规则的代价。冒烟已经是第二个 job（跑 preview 产物，见「门禁靠什么守住」），首次真跑 108 秒（52 项）；加了多标签页之后整轮 177 秒、冒烟 174 秒。pre-commit 钩子是 opt-in 且能用 `--no-verify` 绕过。
- 部署到静态站点要配 history fallback（把 `/apps`、`/create` 这类路径回落到 `index.html`），`vite preview` 已内置该行为。
- 详情页页头的关键事实已能按记录挑（`detailFacts` 里写 `{ field, when }`，条件语言复用 `readRuleCondition()`，见「摘要按记录挑」），`when` 里的 `via` 也接上了（见「摘要也能判关联记录」）：详情页会多取一趟那条关联记录，单选直接判、多选按 `match` 判任一 / 全部，取不到就当条件不成立。遗留两条：① 一次只取一层关联，判「客户的负责人所在部门」这种两跳还没有入口；② `as` 现在有 `'daysFromToday'`（日期说人话）与 `{ percentOf }`（金额带上占额 / 超额）两种，都要求能手算成一句固定句式 —— 更自由的派生（「比上季度多 12%」「剩 3 天才到期且金额超 10 万」这种要串条件与历史的）还没有入口，那类东西该在后端先算成一个字段再来展示。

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
