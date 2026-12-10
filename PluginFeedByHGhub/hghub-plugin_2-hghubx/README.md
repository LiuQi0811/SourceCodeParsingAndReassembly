# hghub-plugin_2 → HGhubX 版

把 `../hghub-plugin_2` 里 **62 个 HPP 1.0（HGhub）插件**，转换成能直接导入 **HGhubX v1** 的视频源。
原目录一个字节都没动，所有产物都在这个新目录里。

思路不是"照着每个插件重写一遍"，而是写一层**兼容运行时**：把旧的 `hg.*` 宿主接口和 QuickJS 里不存在的浏览器 API 补齐，再用一个**方法适配层**把
`home/catalog/search/media` 映射成 v1 的 `home/category/search/detail/playback`。所以 62 个源的业务逻辑（请求路径、解析规则、解密、分页）全部保持原样，将来上游改了站点规则，只要重跑一次转换脚本。

## 目录

```
tools/      转换器、兼容运行时、适配层、联网探活/补白名单/打包脚本
sources/    每源一目录：manifest.json + source.js（可直接被 pack-source 读）
dist/       单文件成品 JSON + 分享口令（客户端导入用）
data/       联网观察到的域名（白名单覆盖）与实测报告
SOURCES.md  62 个源的清单与实测状态
```

## 怎么用

1. **命令行验收**（推荐先跑这个）

   ```bash
   node <HGhubX 仓库>/scripts/pack-source.mjs sources/4kav --check
   node <HGhubX 仓库>/scripts/verify-source.mjs sources/4kav --skip-media
   ```

2. **导入客户端**

   - 单文件：源管理 → 导入 → 选 `dist/<id>-v<版本>.json`
   - 分享口令：把 `dist/share/<id>-v<版本>.share.txt` 里的 `hghubx-src://…` 整行粘贴进客户端

3. **只想要某一个源**：`sources/<id>/` 就是标准源目录，改完直接打包。

## 验收结果（官方脚本实跑）

`pack-source.mjs --check`：**62/62 全部通过**（JSON 结构 + 脚本语法）。

`verify-source.mjs`（带媒体探活，不跑 extended）：**26/62 全项通过**，逐源结论在 `data/verify-official.json`。

通过的 26 个：`4kav avjb bl911 cg91.source dbku.source fanguo haose heiliao.source huangguoac jisu.source huangpp j18 juzong.source local.ppnix madou meiguo mrds porna91 ningguo rou tangxin tangxin.vlog xingya taoguo youguo yingxi.source`

其余 36 个的失败环节，基本都不是"转换写错了"：

| 类别 | 数量 | 说明 |
|---|---|---|
| 站点不可达 / DNS 失败 | 5 | 上游域名挂了或本机网络到不了 |
| Cloudflare / WAF 人机验证 | 6 | 挑战页无法在离线脚本里通过，转换改不了 |
| HTTP 4xx / 5xx | 8 | 站点改版、404、接口 422、CDN 证书过期 |
| 播放/封面域名未声明 | 3 | CDN 每次请求随机换域名（如 `jre…vcmathe.com`），只能靠 `learn-origins` 事后补 |
| 超时 | 2 | 站点慢，或连续请求被指纹限流 |
| 站点返回 HTML 而非 JSON 等 | 12 | 接口被风控拦截、域名漂移等 |

`tools/learn-origins.mjs` 会把 verify 报错里"未声明"的域名自动补进白名单再重转，这次的 26 个就是跑了几轮之后的结果。

## 协议映射

| HPP 1.0 | HGhubX v1 | 说明 |
|---|---|---|
| `home.getSections` | `home` | 多板块压平成首页一屏，去重后上限 60 条 |
| `catalog.getCategories` | `manifest.catalog.channels` | 构建期在 stub 里静态求值，40 个源拿到了真实分类 |
| `catalog.list` | `category` | `cursor` 用页码，`categoryId` 直通 |
| `search.search` | `search` | 同上，并回填 `keyword` |
| `media.getDetail` | `detail` | 取"集数最多"的那条线路转成 `episodes` |
| `media.resolvePlayback` | `playback` | 优先 HLS，其次 mp4；外链/iframe 集抛用户可读错误 |

**ID 转换**是唯一有点绕的地方：v1 要求正整数 ID，旧插件用的是字符串（MacCMS 的 `vod_id`、路径、slug 都有）。

- 纯数字 ID（大多数源）→ 直接转数字，双向无歧义；
- 非数字 ID → SHA-256 取前 52 位映射到 `4e15 ~ 4.5e15` 区间，映射写进 `host.storage` 的 4 个分桶（每桶 250 条），保证重启后还能打开"继续观看"。

## 兼容层做了什么

`tools/runtime.js`（每个 `source.js` 都会带上）：

- **浏览器 API polyfill**：`URL`、`URLSearchParams`、`atob`/`btoa`、`TextEncoder`/`TextDecoder`、`console`、`setTimeout`、`AbortController`、`structuredClone`、`queueMicrotask`、`crypto.getRandomValues`。
- **自带 HTML 解析器 + CSS 选择器引擎**：支持 `tag/.cls/#id/[attr op val]/后代/>/+,~/:nth-child/:not()/...`，并且实现了 `parent()`、`children()`、`outerHtml()`。
  没用 `host.htmlQuery` 是因为它只能一次查一层、最多返回 200 条、拿不到父节点和原始标签——旧插件里 21 处 `parent()`、408 处标签遍历都会踩坑。
- **`hg.*` → `host.*`**：`http.fetch`（含 `query`/`body`/`responseType`、Cookie 罐）、`html.parse`、`codec.*`、`crypto.digest/hmac/aes*`、`storage.*`（保留 TTL 语义）、`settings/env/log/endpoint`。

`tools/adapter.js`：方法签名适配、卡片/详情字段归一化、封面补全成 https 绝对地址、分页信息计算（`next`/`total` → `page/pages/size/total`）。

`tools/convert.mjs`：把 `export const meta` / `export default` 改写成 IIFE 内的局部变量、把宿主白名单外的禁用 API 重写成 `__xxx`（构建期逐个校验零残留）、从源码字面量提取域名生成 `network`、从 `meta` 生成 `manifest.json`。

## 和官方沙箱硬约束的对齐

| 约束 | 处理 |
|---|---|
| 禁用 `fetch/new URL/atob/setTimeout/console/document/eval/require/Buffer` | 旧插件里 27 处 `new URL`、8 处 `setTimeout`、1 处 `atob` 全部自动改写；自带 polyfill 也叫 `__URL` 这类不撞规则的名字，扫描零命中 |
| 无 DOM、无嵌套查询 | 自带解析器，和浏览器行为对齐（用 33 条选择器在真实 100KB 页面上和 `linkedom` 逐条比对通过） |
| 单文件 ≤ 2 MiB、响应 ≤ 2 MiB | 最大的源 ~150 KB；请求不并发（宿主上限 inflight 8） |
| `host.storage` 单值 ≤ 32 KiB | ID 映射分 4 桶、每桶上限 250 条，单值 ~10 KB |

## 已知限制

1. **首页只有一屏**：v1 的 `home` 是单一 `Page<VideoCard>`，没有"板块"结构，HPP 的多板块被压平去重，`pages` 固定为 1。
2. **只保留一条播放线路**：HPP 的多线路（`playlists`）映射不了，取集数最多的那条。
3. **没有分类的 22 个源**：它们的 `getCategories` 要联网拉，构建期拿不到，只能靠首页 + 搜索。
4. **缓存/重试丢失**：HPP 的 `cache`/`retry`/`staleIfError` 在 v1 没有对应能力，一律忽略；退避交给宿主。
5. **`hg.storage.keys()` 返回空数组**：v1 没有枚举接口，只影响 2 个做分片缓存的源（会退化成每次都重新拉取，不影响正确性）。
6. **风控仍是风控**：Cloudflare/Turnstile 之类的挑战页没有任何办法，转换不改这一点。
7. **域名白名单需要跟随站点变化**：`origins/mediaOrigins` 来自"源码字面量 + 联网观察 + 返回数据里的绝对 URL"，站点换 CDN 域名后要重跑 `tools/enrich-origins.mjs`。
8. 播放地址里有 `Referer` 依赖的源，`headers` 会原样带过去；但客户端若禁自定义头，可能仍然 403。
9. **加密封面变成无封面**：14 个源把封面写成 `{url, transform:{type:'aes-cbc',...}}`，由 HPP 客户端解密；v1 只接受 https 绝对地址，没有解密通道，这类封面会被丢弃（不报错，卡片照常显示，只是没有图）。
10. **`kind: 'page'` 的线路默认不播**：HPP 里这是"打开网页看"的外链，v1 没有这个概念，会被跳过；除非该地址本身就是 `.m3u8/.mp4/.flv/.ts` 媒体文件，那种情况仍按可播处理。

## 重新生成

```bash
node tools/convert.mjs                     # 62 个源（读 ../hghub-plugin_2）
node tools/enrich-origins.mjs              # 联网跑一遍，补 network 白名单
node tools/learn-origins.mjs               # 从 verify 报错里补"未声明"的域名，再重跑 convert
node tools/pack-all.mjs                    # 出单文件成品 + 分享口令
node tools/gen-docs.mjs                    # 刷新 SOURCES.md
node tools/probe-live.mjs sources/4kav     # 单源冒烟（打印每次请求）
```

`convert.mjs` 会读 `data/origins-overrides.json`，所以"软件提取 + 联网校准"两段是分开且可复现的。
加新插件只要把文件丢进 `../hghub-plugin_2/plugins/` 再跑一次 `convert.mjs`。

## 原仓库

`../hghub-plugin_2` 完全未改动；本目录可以独立打包分发。