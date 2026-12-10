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
  hghubx/packages.json   # 手动登记：手写的 HGhubX v1 包
  hghubx/hpp-sources.json# 迁移清单：哪些 HPP 源要转成 v1 包
  hghubx/runtime/hpp-shim.js  # 运行时垫片（HPP 的 hg.* → v1 五方法）
  scripts/scan.mjs       # 从只读上游抽取 meta，生成 registry
  scripts/build-hghubx.mjs    # HPP → v1 转换 + 联网探针 + 出包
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
- HGhubX：12 / 40 —— 黄果短剧（原手写 v1 源）+ 11 个垫片迁移源：河果、韓小圈、网果、伍果、鬼片網、黑桃影视、Ikanbot、禁果短剧、金牌影视、4k-av、农民影视。全部真机链路验证过首页 / 频道 / 详情 / 播放 / 搜索，并过了官方预检。

### HPP → HGhubX 垫片

`hghubx/runtime/hpp-shim.js` 在 HGhubX 的 QuickJS 沙箱里重建一个 `hg` 对象（`http.fetch` / `PluginError` / `codec` / `storage` / `endpoint` / `settings` / `env`），再把上游插件的 `home.getSections` / `catalog.list` / `search.search` / `media.getDetail` / `media.resolvePlayback` 映射到 v1 的 `home` / `category` / `search` / `detail` / `playback`：

- **ID**：HGhubX 要求正整数，做法是「去掉源前缀后必须全是数字」才进入（如 `heguo:41000100525` → `41000100525`），其余直接跳过该条目；
- **ID（路径类）**：`/v/12345`、整条 URL 这种没法编码，改用 `idMode: "map"`——对路径做确定性哈希得到数字，再把「数字 → 路径」存进 `host.storage`（保留最近 120 条）；
- **URL**：QuickJS 没有 `URL` 全局对象，垫片用 `hpp-lib.js` 里的 `PolyURL` 补上 `pathname / host / origin / searchParams` 等插件会用到的字段；
- **分页**：v1 只有页码，源要求的是自己的游标（有的是 JSON 串、有的是对象），所以按「频道#页码 → 上游 next」缓存到 `host.storage`；
- **封面**：带 `transform` 的封面直接丢弃（v1 只能声明单一解密算法），普通 URL 直传;
- **播放**：先按 `作品ID:集号` 猜选集 ID，失败再回查详情拿真实 `episodeId`。

迁移清单在 `hghubx/hpp-sources.json`，一源一条配置（`source / id / name / idPrefix`）。新增一条后 `npm run build` 就会自动转换 + 探针 + 出包，探针不过的源不会产出包，只在 `release/hghubx/build-report.json` 里留失败原因。

```powershell
npm run build:hghubx            # 联网探针（默认）
npm run build:hghubx:offline    # 不联网，只做结构转换
npm run check:sandbox           # 真沙箱复核：没有 URL/TextEncoder/fetch 的 vm 里跑一遍
```

探针会在 Node 里用一份等价 host 跑完整链路：首页有卡片 → 详情有剧集 → 第一集拿到 `video_url` → 搜索可用，四项全过才写出包，避免「结构合法但打不开」。

`check:sandbox` 是第二道闸：Node 直跑会带上 `URL`、`TextEncoder`、`fetch` 这些全局对象，而 HGhubX 的 QuickJS 里没有。这里把包丢进干净的 `vm` 上下文，`host.fetch` 用 `curl` 同步实现（v1 的 `host.fetch` 本来就是同步的），能真实验证垫片自己的 `PolyURL`、手写编码器是否够用——原生 v1 源如果拿到异步响应会立刻暴露。

### 还没迁的源

| 类型 | 源 | 原因 |
|---|---|---|
| CENC | 红果 | 宿主无解密能力 |
| WebView | 青空、AGE、猫果 | 需要网页登录态 |
| 封面变换 | 51吃瓜、黄果(HPP 版)、笔盒 | 插件侧 `transform`，v1 只能声明单一算法 |
| ID 非数字 | 星果 | 作品 ID 是「数字@超长中文简介」，无法编码成正整数 |
| ID 是路径/URL | hdmoli、麻豆社 | 已补 `URL` 内置对象 + ID 映射，但 hdmoli 详情页没有分集结构、麻豆社站点时通时不通，暂不出包 |
| 依赖 AES | 潮流AV、黃豆、牛果、野果 | AES（ECB/CBC + PKCS7）垫片已实现并对拍过 `node:crypto`，但这几个站点在当前网络下都连不上，探针无法验证，因此不出包 |
| 站点侧不可达 / 改版 | 帝果、飯果、花果、劇果、皮果、MissAV、avtoday、Hanime1 | 探针拿到的是 `fetch failed`、`暫時不可用`、空列表——是上游站点问题，不是适配问题 |

补了 `html.parse` 之后，HTML 类源的失败点从「垫片缺能力」变成了「ID 形态 + `URL` 内置对象」，这是下一步的活。

## 新增一个 HGhubX 源

两条路：

1. **HPP 源**：在 `hghubx/hpp-sources.json` 加一条 → `npm run build`（自动转换 + 探针 + 出包）；
2. **手写 v1 源**：像 `hghubx-huangguo` 那样产出包，在 `hghubx/packages.json` 登记 `id / name / package / mature`。

两条路产出的包都落在 `release/hghubx/`，入口页自动多一条可导入项。出包后用官方预检过一遍：`node scripts/pack-source.mjs --check-package <包>`。

新增 HGhub 源不在这里做：上游 `hghub-hongguo-plugins/src/catalog.json` 加条目后重跑 `npm run scan` 即可。

## 注意

- `release/hghub/plugins/*.js` 是打包产物，约 3.5 MB，随仓库提交，便于 raw 直接拉取。
- 仓库 `.gitignore` 里有 `*.json`，新增 JSON 产物需要 `git add -f`；本目录的 `release` 命名就是为了绕开全局 `dist` 规则。
- 成人源（`mature`）在 HGhub 侧由宿主开关控制；HGhubX 的清单没有该字段，入口页只做文字标注。
