# hghubx-all —— 把整个目录的资源合成两个包，HGhub / HGhubX 各一份

把 `../` 下所有 HGhub 插件仓库里的插件去重合并成 128 个源，然后**同时产出两套**：

| 客户端 | 交付物 | 导入方式 |
|---|---|---|
| **HGhubX**（v1） | `bundle/hghubx-all.json`（10.6 MB） | 一个链接 / 一个文件，一次装 128 个源 |
| **HGhub**（HPP 1.0） | `hghub-bundle/manifest.json` + `plugins/*.js` | 导入插件列表（本地目录或 URL） |

两边的 **id 和版本完全一一对应**（128 / 128，版本零差异），只是格式不同。

- 源数量：**128 个**（203 个插件文件按 id 去重后的结果）
- 覆盖仓库：`hghub-plugin_2`、`HGhub-Plugin`、`hghub-plugins`、`hghub-plugins_1~3`、`HGhub-plugins_4`、`huangguo-plugin`、`hghub-plugin_1`、`hghub-hongguo-plugins`
- 原有目录一个字节都没动，全部产物都在本目录

## 为什么不能"一个 JSON 通吃两端"

两个客户端的插件格式不兼容，服务端也没法在同一个文件里同时满足：

| | HGhub（HPP 1.0） | HGhubX（v1） |
|---|---|---|
| 模块形态 | ES Module，`export const meta` + `export default` | CommonJS，`module.exports` |
| 分发单位 | 一个插件 = 一个 `.js` 文件 + 仓库 `manifest.json` 列表 | 一个源 = 一个 JSON 包（`manifest` + `code`） |
| 宿主能力 | 有 DOM、`URL`、`setTimeout`、`fetch` | QuickJS，只有 `host.*`，无 DOM/URL/定时器 |
| 网络白名单 | 不限制 | manifest 里必须预先声明 `origins` / `mediaOrigins` |
| 多源打包 | 靠 `manifest.json` 里的 `plugins[]` 列表 | `bundleVersion: 1` 压缩分享包 |

所以本目录做的是"一套源、两份产物"：HGhub 那份是**原始未改写的插件文件**（直接能跑），HGhubX 那份是**转换成 v1 协议的包**。

## HGhubX 怎么导入

1. **URL 导入（你要的那个"一个链接"）**

   把 `bundle/hghubx-all.json` 传到任意 HTTPS 静态托管（GitHub 仓库、对象存储都行），在客户端「导入视频源」里粘贴这个地址即可。放在本仓库的话，地址形如：

   ```
   https://raw.githubusercontent.com/LiuQi0811/SourceCodeParsingAndReassembly/main/PluginFeedByHGhub/hghubx-all/bundle/hghubx-all.json
   ```

   客户端会把它识别成多源分享包（`bundleVersion: 1`），一次装 128 个源。

2. **文件导入**

   客户端 → 导入 → 文件 → 选 `bundle/hghubx-all.json`（10.6 MB，客户端单文件上限 20 MiB）。

3. **分享口令**

   `bundle/hghubx-all.share.txt` 里的 `hghubx-bundle://…`（3.9 MB）。字符串很长，建议用文件方式，不要手工复制。

单个源想单独装的话：`dist/<id>-v<版本>.json`。

## HGhub（HPP 1.0）怎么导入

把整个 `hghub-bundle/` 目录放到 HTTPS 上（或整体拷到手机上），然后：

- **本地**：HGhub → 插件 → 导入插件列表 → 选 `hghub-bundle/manifest.json`（需授权该目录，相对路径的 `plugins/*.js` 才会被读到）
- **URL**：粘贴 `hghub-bundle/manifest.json` 的 HTTPS 地址，插件按相对路径从同目录下载

清单里 128 条，每条带 `id / name / version / description`，和 HGhubX 那份完全同名同版本。

## 目录

```
plugins/        从各仓库收集来的原始插件（<仓库>__<文件>.js，未改动）
sources/        转换后的标准源目录（manifest.json + source.js），128 个
dist/           每个源的单文件成品 + 分享口令
bundle/         ★ HGhubX 用：合并后的一个 JSON、分享口令、清单
hghub-bundle/   ★ HGhub 用：manifest.json + plugins/<id>.js（原始插件，未改写）
data/           去重报告、域名白名单覆盖、收集清单
tools/          收集 / 转换 / 打包 / 联网校准脚本
```

`bundle/hghubx-all.index.json` 是给人看的清单：每个源的 id、名称、版本、白名单条数、体积。

## 转换是怎么做的

沿用 `hghub-plugin_2-hghubx` 那套方案：**兼容运行时 + 方法适配层**，不改插件业务逻辑。

- `tools/runtime.js`：补齐 QuickJS 里没有的 `URL/URLSearchParams/atob/btoa/TextEncoder/TextDecoder/setTimeout/crypto` 等，并自带 HTML 解析器 + CSS 选择器引擎（支持 `parent()`、`:nth-child`、`> + ~`）
- `tools/adapter.js`：把 `home/catalog/search/media` 映射到 v1 的 `home/category/search/detail/playback`，卡片/详情字段归一化、ID 双射
- `tools/convert.mjs`：改写 `export`、把禁用 API 换成 `__xxx`、从源码字面量提取域名生成 `network` 白名单

## 重建

```bash
node tools/collect.mjs      # 扫描 ../ 下所有仓库，收集单文件插件到 plugins/
node tools/build-all.mjs    # 逐个转换，按 id 去重（保留版本最高的），产出 sources/
node tools/pack-all.mjs     # 每个源打成单文件 dist/*.json
node tools/pack-bundle.mjs  # 合并成 bundle/hghubx-all.json（+ 分享口令 + 清单）
node tools/pack-hghub.mjs   # 生成 HGhub 端的 hghub-bundle/（manifest.json + plugins/）
```

想加新仓库：改 `tools/collect.mjs` 里的 `REPOS` 列表即可。

## 验收状态

- 官方 `pack-source.mjs --check`：**128/128 通过**（JSON 结构 + 脚本语法 + 禁用 API 扫描）
- 未做逐个联网实测：聚合后 128 个源逐个跑 `verify-source.mjs` 需要较长时间，且其中相当一部分站点本身在这些地区不可达。要跑的话：

  ```bash
  node /path/to/HGhubX/scripts/verify-source.mjs sources/<id> --skip-extended
  ```

## 已知限制

1. **白名单是硬约束**：v1 要在 manifest 里预先声明域名，而 HPP 没有这个要求。域名来自"源码字面量 + 之前联网观察到的覆盖"，站点换 CDN 后需要重跑校准：

   ```bash
   node tools/learn-origins.mjs      # 从 verify 报错里补"未声明"的域名
   node tools/convert.mjs && node tools/build-all.mjs && node tools/pack-bundle.mjs
   ```

2. **带 import 的插件未纳入**：`hghub-hongguo-plugins` 里有 6 个插件 `import` 了 `_shared/cache.js`，需要模块打包才能转，这次跳过（其余 33 个已收录）。
3. **同 id 多版本只留一个**：203 个插件文件里有 47 组重复 id，按版本号取最高，完整对照表在 `data/dedupe.json`。
4. **加密封面会丢图**：14 个源把封面写成 `{url, transform:{aes-cbc…}}`，v1 没有解密通道，这类封面被丢弃（不影响播放）。
5. **多板块/多线路被压平**：v1 的 `home` 只有一页、详情只保留集数最多的一条线路。
6. **未签名包**：全部是未签名包，客户端 `allow_untrusted` 默认开启，可以直接导入；如果谁把它关掉了，需要先打开。