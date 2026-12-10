# hghub-source-feed · HGhub / HGhubX 统一源

一份清单，两种产物。旧目录（`hghub-hongguo-plugins`、`hghubx-huangguo` 以及 9 个第三方快照）**只读不改**，这里从零新建，只负责汇总与分发。

## 两个入口

| 客户端 | 入口 | 形式 |
|---|---|---|
| **HGhub** | `release/hghub/manifest.json` | 订阅清单，一次拉 40 个插件 |
| **HGhubX** | `release/index.html` | 逐个导入（v1 是一源一包，官方没有聚合订阅） |

线上地址（推送到 GitHub 后）：

```
HGhub  订阅：https://raw.githubusercontent.com/LiuQi0811/SourceCodeParsingAndReassembly/main/PluginFeedByHGhub/hghub-source-feed/release/hghub/manifest.json

HGhubX 入口页：https://cdn.jsdelivr.net/gh/LiuQi0811/SourceCodeParsingAndReassembly@main/PluginFeedByHGhub/hghub-source-feed/release/index.html
```

入口页要用 jsDelivr 打开：GitHub raw 返回 `text/plain`，浏览器会直接显示源码而不渲染。HGhubX 也可以用入口页里的「导入」按钮（`hghubx://import?url=…` 深链）或直接粘贴包地址。

## 目录

```
hghub-source-feed/
  registry.json          # 扫描产物：40 个源的统一清单（ID/名称/域名/阻断项）
  hghubx/packages.json   # 手动登记：已有的 HGhubX v1 包
  scripts/scan.mjs       # 从只读上游抽取 meta，生成 registry
  scripts/build.mjs      # 出两套产物 + 入口页
  web/index.html         # 入口页模板
  release/               # 产物（提交进仓库，供线上拉取）
    hghub/manifest.json
    hghub/plugins/*.js
    hghubx/*.json
    index.html / index.json
```

## 命令

```powershell
npm run scan    # 重新扫描上游 40 个源
npm run build   # 扫描 + 出包（幂等，可重复执行）
npm test        # 4 个集成测试：清单数量、插件自包含、源包结构、入口页占位符
```

`build` 默认把线上基地址写成 GitHub raw；换镜像或本地验证时用环境变量覆盖：

```powershell
$env:FEED_BASE = "http://192.168.1.10:8080"; npm run build
```

## 为什么 HGhubX 不能也做一个"总订阅"

HGhubX 的 MacCMS 订阅只认 `api.php/provide/vod` 这类标准接口，v1 插件包则是单源、带 `code` 的独立 JSON，官方没有"源列表"入口（`docs/source-plugins/README.md` 明确写了没有官方内容源列表）。所以这边只能：

1. 给每个 v1 包一个稳定 URL；
2. 在入口页用 `hghubx://import?url=` 深链做一键盘导入。

这样"地址统一"落在入口页上，而不是一个协议级订阅。

## 现状

- HGhub：40 / 40，与上游 `catalog.json` 一一对应，插件按上游规则内联 cache helper、给红果注入签名器。
- HGhubX：1 / 40（黄果短剧）。其余 39 个的迁移不是改配置能解决的，`registry.json` 里的 `hghubxBlockers` 是自动扫描出的已知阻断：

| 类型 | 源 | 原因 |
|---|---|---|
| CENC | 红果 | 宿主无解密能力 |
| WebView | 青空、AGE、猫果 | 需要网页登录态 |
| 封面变换 | 51吃瓜、黄果(HPP 版)、笔盒 | 插件侧 `transform`，v1 只能声明单一算法 |

没有标注阻断的源（约 30 个）属于"可迁移但还没做"：要补一份 v1 适配配置，逐源确认数字 ID、域名白名单和频道映射。

## 新增一个 HGhubX 源

1. 在 `hghubx-huangguo` 那种工程（或后续的 `hghubx/` 生成器）里产出 v1 包；
2. 包放进本仓库任意路径，在 `hghubx/packages.json` 里登记 `id / name / package / mature`；
3. `npm run build`，入口页会自动多一条可导入项；
4. 用官方预检过一遍：`node scripts/pack-source.mjs --check-package <包>`。

新增 HGhub 源不在这里做：上游 `hghub-hongguo-plugins/src/catalog.json` 加条目后重跑 `npm run scan` 即可。

## 注意

- `release/hghub/plugins/*.js` 是打包产物，约 3.5 MB，随仓库提交，便于 raw 直接拉取。
- 仓库 `.gitignore` 里有 `*.json`，新增 JSON 产物需要 `git add -f`；本目录的 `release` 命名就是为了绕开全局 `dist` 规则。
- 成人源（`mature`）在 HGhub 侧由宿主开关控制；HGhubX 的清单没有该字段，入口页只做文字标注。
