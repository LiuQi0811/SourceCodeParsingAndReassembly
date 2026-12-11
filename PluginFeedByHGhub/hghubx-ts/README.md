# hghubx-ts

`PluginFeedByHGhub` 下这套聚合流水线的 **TypeScript + 设计模式** 实现。

- 目录独立：不动 `hghubx-all/`、`hghub-plugin_2-hghubx/` 以及任何旧脚本，一行都不改。
- 行为等价：产物与旧流水线逐字节一致（用 `verify` 命令自证，而不是靠肉眼）。
- 零依赖：Node 22 原生类型剥离即可运行，不需要 `tsc` 构建，不需要 `ts-node`/`tsx`。

## 跑起来

```bash
cd hghubx-ts

# 全量：收集 → 转换 → 打包 → 合并 → HGhub 仓库
node --experimental-strip-types src/main.ts all

# 只出 HGhubX 那套（bundle/hghubx-all.json + 分享口令 + 清单）
node --experimental-strip-types src/main.ts hghubx

# 只出原生 HGhub 插件仓库（hghub-bundle/manifest.json + plugins/）
node --experimental-strip-types src/main.ts hghub

# 复用已有 sources/，只重打包与合并（改完 bundle 逻辑时最短路径）
node --experimental-strip-types src/main.ts repack

# 与旧流水线产物做一致性校验
node --experimental-strip-types src/main.ts verify

# 只扫描不落盘，看看会收集到哪些插件
node --experimental-strip-types src/main.ts collect --dry-run
```

常用参数：`--repos a,b,c`、`--name xxx`、`--converter path`、`--out path`、`--dry-run`、`--quiet`、`--json`。

### 现场可用性验证（`live`）

上面的命令只保证「结构与协议正确」，不保证「网站还活着」。`live` 用官方 `verify-source.mjs` 对每个源真跑一遍首页、搜索、播放：

```bash
# 需要一份 HGhubX 仓库（脚本来源），默认找 $HGHUBX_REPO 或 /tmp/HGhubX
export HGHUBX_REPO=/path/to/HGhubX
node --experimental-strip-types src/main.ts live --jobs 6 --timeout 150000 --retries 1
```

产出在 `reports/`：`live-verify.md`（人读清单：✅/❌/⛔ + 站点直连状态 + 首页条数 + 搜索命中 + 播放状态 + 原因）、`live-verify.json`（机器可读）、`live/<id>.log`（单源原始日志）。

失败按桶归因（死站/超时/TLS/403/404/需登录/解析失败/空数据），并对每个失败源直连探测 origin：
- `连不上`：DNS 或连接失败，站点侧问题；
- `防爬`：返回 "Loading..." 跳转页或 Cloudflare 挑战页，QuickJS 源过不去，表现却是"首页 0 条"，最容易被误判成解析 bug；
- `403/404/5xx`：站点活着但拒绝或改版。

`--retries 1` 会把失败源再跑一次，用来区分"偶发"和"真坏"：重试才通过的会在清单里标注，说明这个源不稳定而不是写错了。注意这是**分类**不是**诊断**：同一个桶里可能混着不同根因。离线环境或站点被墙时失败率会显著偏高，跑之前先确认网络。

### 上游自动同步（`sync`）

本地 10 个目录是快照，不跟上游走。`sync` 负责追版本，且**只读上游**：

```bash
# 需要能访问 GitHub；国内网络通常要带代理
node --experimental-strip-types src/main.ts sync --proxy http://127.0.0.1:7899
```

它做四件事：

1. 把 `UPSTREAM_REPOS` 里的仓库浅克隆到 `.upstream/`（已 gitignore），已存在则 `fetch --depth 1` + `reset --hard`；
2. 比对上游 `meta.version` 与当前 `sources/` 的版本，打印「新增 / 升版 / 未变」，数量为 0 就直接退出，不白跑重建；
3. 有变化才跑完整管道，升版靠 build 阶段「同 id 取版本最高者」完成，快照目录一个字节都不改；
4. 汇报新 bundle 的源数与 sha256。

实测一轮：上游 27 个插件升版、7 个新增，重建后 128 → 135 个源，但**真正由升版修好的只有 1 个**（`local.ppnix`）。原因是上游改的多是界面与线路细节，站点死亡/风控/WAF 这类它修不了——所以 `sync` 解决的是"别用过时的插件"，不是"让死站复活"。

## 分层

依赖方向单向向下，上层不知道下层怎么实现：

```
main.ts           入口，只装配依赖
  └ cli/          命令与调度（Command、Registry、Invoker）
      └ pipeline/ 阶段与门面（Facade、Template Method、Strategy 选择点）
          └ builders/ 包构造（Factory、Builder）
              └ infra/    文件、插件、转换（Repository、Adapter、Chain、Strategy）
                  └ domain/   纯类型与值对象（SemVer、领域模型）
```

## 设计模式落点

| 模式 | 位置 | 解决了旧脚本的什么问题 |
| --- | --- | --- |
| Facade | `pipeline/facade.ts` | 旧流程要靠"依次执行 5 个脚本"的记忆，顺序错了就产出半成品 |
| Template Method | `pipeline/stage.ts` | 每个阶段的计时、开始/结束/失败事件只写一次 |
| Strategy | `infra/transform.ts`、`pipeline/stages/build.ts` | 转换方式（复用 convert.mjs / 直通 / 未来纯 TS）与择优规则都可替换 |
| Chain of Responsibility | `infra/validators.ts` | 原来 12 行 `if` 串在遍历里，加一条规则就要改遍历 |
| Adapter | `infra/plugin-adapter.ts` | 乱放的 `.js` 文件与统一 `PluginUnit` 之间做适配，元信息抽取有沙箱+正则双路 |
| Repository | `infra/fs-repository.ts` | 读写 JSON/目录/哈希散落各处，换存储要改全链路 |
| Factory | `builders/bundle-builder.ts` | 单源成品的 `runtime` 归一化只有一个入口 |
| Builder | `builders/bundle-builder.ts` | 合并、排序、分享口令、索引链式拼装，可只 build 不落盘 |
| Command + Registry | `cli/commands.ts` | 子命令可插拔，新增一条命令不动调度器 |
| Observer | `core/events.ts` | 管道不再 `console.log`，控制台/JSON/测试断言各自订阅 |
| Value Object | `domain/semver.ts` | 版本比较只存在一处 |

## 阶段与产物

| 阶段 | 读 | 写 |
| --- | --- | --- |
| `collect` | 各插件仓库的 `.js` | `plugins/<仓库>__<文件>.js`、`data/collected.json` |
| `build` | `plugins/` | `sources/<id>/{manifest.json,source.js}`、`data/dedupe.json` |
| `pack` | `sources/` | `dist/<id>-v<ver>.json`、`dist/share/*.share.txt`、`dist/_index.json` |
| `bundle` | `dist/` | `bundle/<name>.json`、`bundle/<name>.share.txt`、`bundle/<name>.index.json` |
| `hghub` | `plugins/` | `hghub-bundle/manifest.json`、`hghub-bundle/plugins/<id>.js` |
| `curate` | `bundle/hghubx-all.json` + `reports/live-verify.json` | `curated/hghubx-curated.json`、`curated/hghub/manifest.json` |

## 分级包（curate）

全量包 136 个源，实测只有 27 个能跑通——导入后一打开满屏报错，体验比"少而准"差。`curate` 另出一份精选包，**全量包一个字节不动，两者并存**：

```bash
node --experimental-strip-types src/main.ts live    # 先验一轮，出 reports/live-verify.json
node --experimental-strip-types src/main.ts curate  # 再按结果挑
```

入选规则只有两条：

- 本轮 `live` 验证通过（首页/搜索/播放至少一项真跑通）；
- 或官方原因明确是登录墙（`需登录`/`会员墙`）——站点活着、插件正常，只是游客看不了新片，属于"能用但要账号"，不该误杀。

403 风控、WAF 挑战页、DNS 失败、接口 404、解析失败一律不进。当前结果：**29 个源 · 2.35 MB**（全量版 136 个 · 11.78 MB）。

注意它是一次验证结果的**快照**，不随 `sync` 自动变；站点复活或挂掉都不会自己反映，要更新就重跑 `live` + `curate`。

## 与旧产物的关系

转换环节默认仍调用 `../hghubx-all/tools/convert.mjs`（`--converter` 可改）。这是**刻意的策略选择**，不是偷懒：

- `convert.mjs` 里有 1400 行 QuickJS 兼容运行时和 HTML/CSS 解析器，已经用官方 `verify-source.mjs` 跑过 62 个源、修掉一批真 bug；
- 把它原样复制一份到 TS 里，等于制造两套需要同步维护的实现，风险大于收益；
- 接口已经抽成 `TransformStrategy`，将来要做纯 TS 原生转换，新增一个实现类即可，管道与打包逻辑完全不动。

也就是说：**聚合、去重、打包、合并、双端对齐这些"框架性"逻辑已经是纯 TS；转换内核暂时以策略形式复用已验证实现。**

## 已知限制

- 6 个 `hghub-hongguo-plugins` 里的插件 `import ../_shared/cache.js`，是多文件模块，两端规范都要求插件自包含，因此不收录（校验链的 `NoImportValidator` 会明确报"含 import，需要模块打包"）。
- 转换阶段仍是逐文件起子进程，203 个插件约需数分钟；`build` 阶段的进度事件按 25 个一档输出。
- `verify` 只比对 HGhubX bundle 的字节与源集合；HGhub 那套靠 `id` 对齐检查（版本差异会直接体现为 bundle 里的版本号变化）。
## 性能与稳定性（第二轮优化）

首版是"结构对了但慢"：全量 112 秒，331 次子进程全部串行。现在：

| 场景 | 优化前 | 优化后 |
| --- | --- | --- |
| 全量（冷启动，无缓存） | 112s | 52–58s |
| 全量（缓存命中 201/203） | 112s | 32s |
| 只改一个插件后重跑 | 112s | 33s 左右（其余 200 个走缓存） |
| hghub 阶段 | 21s | 0.1–0.2s |

三条改动：

1. **并发**：`spawnSync` 会锁住事件循环，加 `Promise` 也不会并行。底层换成 `execFile` 的 Promise 版（`infra/process.ts`），`build` 阶段用 `mapLimit` 限流（`--jobs`，默认 6）。
2. **语法检查去重**：collect 已经对 203 个插件跑过 `node --check`，hghub 阶段不再重跑一遍，直接复用 `state.validatedSlugs`；单跑 hghub 时才现场并发检查。
3. **增量缓存**：`.cache/units/<slug>/{meta.json,<id>/...}`，按插件内容 sha256 命中，改一个插件不会重转 203 个；`--no-cache` 可强制全量。

### 顺带发现的一个真 bug（不是性能问题，是正确性问题）

`hghubx-all/tools/convert.mjs` 的 `extractChannels()` 会**真的联网调用插件的 `catalog.getCategories()`** 来推导 `capabilities.catalog.categories`。串行跑时网络够用，一旦 6 路并发，部分请求超时，该字段就从 `true` 变成 `false`，`manifest.catalog.channels` 整个消失——首页分类会直接空掉。

实测：同一份 duobo 插件，并发跑偶尔产出"无分类"变体，导致 bundle 的 sha256 在 `0f43ae01…` 和 `6f2a98f2…` 之间漂移。

处理方式：`build` 阶段加了一层补偿（`pipeline/stages/build.ts` 里的 `suspects`）：只对"代码里有 `getCategories` 但产物没有 channels"的源串行重试一次，拿到分类就替换，拿不到就保留原样、不编造。现在冷启动会有 49 个命中补偿，跑完 sha256 稳定在 `0f43ae01014d…`，与旧产物逐字节一致。

**这也说明"高并发 + 联网探测"本身就不可复现**：真正想彻底确定，得把分类探测从转换阶段拆出去（改成可选的 `probe-live` 步骤），那需要改 `convert.mjs` 的行为，不在"旧目录零改动"范围内，因此保留现状并在此写明。

### 类型检查

`npm run typecheck`（TypeScript 5.9.3 + `@types/node`）跑完 **0 错误**。类型剥离只擦除类型、不做检查，所以这一步值得放进 CI。

## CI（GitHub Actions）

`.github/workflows/hghubx-ts.yml`，两个 job：

| job | 触发 | 做什么 |
| --- | --- | --- |
| `static` | push / PR（仅 `hghubx-ts/**` 变更） | `npm ci` → `npm run typecheck` → `npm run check`，秒级，离线 |
| `rebuild` | 手动 `workflow_dispatch` | 全量重建 → `verify` 比对（不阻断）→ `check`（阻断）→ 上传 bundle 制品 |

`npm run check` 是新增的离线自检命令（`src/tools/integrity.ts`），9 项断言：

```
✓ bundle 可解析 — 10.59 MB
✓ bundleVersion = 1 — 1
✓ 每个源字段齐全 — 128 个源
✓ id 唯一 — 无重复
✓ 按 id 升序 — 已排序
✓ runtime 归一化 — quickjs + inline
✓ 与旧产物 id 对齐 — 128 个 id 一致
✓ HGhub 清单与 bundle 对齐 — 128 个插件，路径全部可达
✓ dist 单源成品齐全 — 128 个齐全
```

为什么 `rebuild` 的 `verify` 不阻断：转换阶段会真实联网拉分类，GitHub 海外 runner 访问部分站点受限，字节级一致只能在本地网络环境下成立。所以 CI 里把"结构自洽 + 双端对齐"设为硬门槛，把"逐字节一致"降级为提示。

## 第三轮：可观测性与测试

性能之外，这轮修的是"看不见的错"。

**1. 转换失败曾被静默吞掉。** `convert.mjs` 对单个源失败仍然 `exit 0`，只往 `_convert-report.json` 写一条 ✗。旧逻辑只看退出码，于是 203 个插件进、201 个源出，少的 2 个既不成功也不失败，人间蒸发。现在 `LegacyConverterStrategy` 会读那份报告，把 `notes` 并入 `dedupe.json` 的 `failed`，并且「产出了 0 个源」也会显式记一条失败。

**2. 那 2 个根本不是插件。** `hghub-plugins_1__suite.js` 和 `endpoint-suite.js` 是拿样例插件做断言的测试套件，恰好也满足「有 `export const meta` + 有 `export default` + 无 import」。新增 `FixtureValidator`：命中 `.invalid` 保留域名或文件名带 `suite` / `fixture` / `mock` 的直接拒收；另外扫描器要求 `meta.id` 非空，否则进 `skipped` 而不是消失。现在 collect 是 201 个插件 / 128 个唯一 id，与最终产物完全对齐。

**3. `--strict`。** 有源转换失败就以非零退出，CI 用它；不加这个参数仍是"尽力而为"模式。

**4. 13 个单测（`npm test`，Node 内置 test runner，零依赖）。**

| 文件 | 覆盖 |
| --- | --- |
| `test/semver.test.ts` | 宽松解析、数字比较、不可变性 |
| `test/validators.test.ts` | 责任链短路顺序、夹具识别、`export default` 缺失 |
| `test/bundle-builder.test.ts` | runtime 归一化、按 id 排序去重、口令前缀、索引对齐 |
| `test/concurrency.test.ts` | 并发上限、结果顺序、边界输入 |

写测试的第一个收获：`SemVer` 号称不可变，但只 `Object.freeze(this)`，内部的 `parts` 数组仍可 `push` 改值——测试直接报 `Missing expected exception`。已改成冻结副本。

CI 的 `static` job 现在是 `typecheck → test → check` 三步，`rebuild` job 用 `--strict`。
