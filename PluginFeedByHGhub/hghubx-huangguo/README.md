# 黄果短剧 · HGhubX 视频源（v1）

只适用于 **HGhubX**（zxsos/HGhubX，`apiVersion: "1"`）的视频源插件，与同级的 `huangguo-plugin`（HGhub HPP 版）完全独立：两套协议、两份代码、互不影响，原有目录未做任何改动。

- 站点：`huangguoai.com`
- 源 ID：`huangguoai.drama`
- 版本：`1.0.0`
- 产物：`release/huangguoai.drama.json`（固定地址的最新包）+ `release/huangguoai.drama-v1.0.0.json`（版本归档）

> **不要用 `manifest.json` 导入。** 它只是开发清单，缺 `code` 字段，客户端会报「缺少 manifest 字段」。能导入的是 `release/` 下的整包 JSON。

## 目录

```
hghubx-huangguo/
  manifest.json           # 开发目录清单（HGhubX v1），不能直接导入
  source.js               # 插件主体：module.exports = { init, home, category, search, detail, playback }
  scripts/pack.mjs        # 校验 + 打包成 release/*.json
  tests/                  # 假宿主单测（同步 host.fetch）
  release/                # 打包产物（可直接导入）
```

## 导入

方式一，URL（仓库已推送后）：

```
https://raw.githubusercontent.com/LiuQi0811/SourceCodeParsingAndReassembly/main/PluginFeedByHGhub/hghubx-huangguo/release/huangguoai.drama.json
```

方式二，本地文件：HGhubX →「导入视频源」→「文件」→ 选 `release/huangguoai.drama.json`。

方式三，手机上没有文件时，用「粘贴」把整个包的 JSON 文本贴进去（约 15 KB）。

未加 Ed25519 签名。HGhubX 的签名为可选项、客户端也没有内置受信公钥，未签名包可以直接导入；需要自签时用官方 `pack-source.mjs --key-file` 重新打包即可。

## 已实现

| 方法 | 上游接口 | 说明 |
|---|---|---|
| `init` | — | 返回 `{ ok: true }` |
| `home` | `/api/videos?page&size` | 最新一页作品 |
| `category` | `/api/videos?cate_id=`、`/api/videos/category/{route}`、`/api/ranks/{type}` | 频道：全部、AI短剧、AI漫剧、AI换脸、AI魔改、热播/推荐/潜力榜 |
| `search` | `/api/search?q&page&size` | 空关键词直接返回空页，不发请求 |
| `detail` | `/api/videos/{id}` | 分集、计数、作者、简介 |
| `playback` | `POST /api/videos/{id}/episodes/{ep}/playback`（空 JSON 体） | 返回主线路 + HEVC |

排序走 manifest 顶层 `catalog.sorts`（最新更新 / 当前热播 / 独家原创 / 随机推荐），由客户端通过 `order` 传入。

封面：站点图床 `pic.*` 用 AES-128-CBC 无填充加密，密钥写在 `manifest.media.imageDecrypt`，由宿主解密，插件里不再做 transform。

## 与 HPP 版的取舍（重要）

1. **ID 必须是正整数**：直接用上游数字作品 ID；非数字 ID 的条目会被丢弃，作者 ID 缺失时用名字的稳定哈希兜底。
2. **`host.fetch` 是同步的**：所有方法同步返回，没有 retry、没有 `responseType: json`，响应体上限 2 MiB。
3. **域名白名单**：`network.origins` 只放了 `huangguoai.com` / `www.` / `huangguoai.ai`；播放 CDN 不在此列（HGhubX 媒体路由不按该字段拦截）。如果上游换域名，改这里并重新打包。
4. **只放行 Referer / User-Agent**：HPP 版会把 `cdn.authKey` / `cdn.authValue` 作为请求头带给播放器，HGhubX 会静默剥离这两个头。如果某些线路的 CDN 强制校验，该线路会播不了——目前实测主线路不依赖它们，若日后出问题只能反馈给 HGhubX 加白名单。
5. **封面只取图床域名**：`imageDecrypt` 对整个源生效，非 `pic.*` 的图片会被错误解密，所以这类封面直接留空，不交裂图。
6. **未移植**：图文（posts）、评论、账号/收藏、外链匹配（`links.videoIdPathPattern` 已声明 `/video/(\d+)`，但客户端是否使用取决于版本）、`searchHot`（热搜是关键词不是作品，v1 要求 `video_id` 为正整数，强行映射会产生假 ID，因此不声明 `catalog.rankings`，榜单改走频道）。

## 开发

```powershell
npm test        # 7 个单测，假宿主，不联网
npm run check   # 只做包校验
npm run pack    # 校验并输出 release/（固定名 + 版本名两份）
```

打包目录用 `release/` 而不是 `dist/`：仓库根 `.gitignore` 有一条全局 `dist` 规则，放在 `dist/` 会推不上去，导入 URL 就 404。另外 `.gitignore` 还有 `*.json`，新包需要 `git add -f`。

交付前建议再用官方预检跑一遍（在 HGhubX 仓库根执行）：

```sh
node scripts/pack-source.mjs --check-package <你的 release 包>.json
# 期望：视频源预检通过：JSON 与脚本语法已检查；未附公钥，未验证签名
```

它校验的是 `src-tauri/src/source/manifest.rs` 同源的字段约束，比本目录的 `npm run check` 严格，两边都要过。

单测覆盖：数字 ID 转换、分页字段、封面域名过滤、频道与榜单路由、空搜索、详情分集排序、播放请求体与请求头白名单、HTTP 500 与业务错误上报。

## 已知风险

- 上游是私有接口，随时可能改结构；`source.js` 里的错误文案就是排查入口。
- 没在真机 HGhubX 上跑过（当前环境无法安装 APK）。字段形状按官方 `methods.md` / `index.d.ts` 对齐，但客户端对 `status`、`is_hot` 等可选字段的消费方式属于实现细节，第一次实机验收建议按「首页 → 频道 → 搜索 → 详情 → 播放 → 重启后打开历史」走一遍。
