# 源可用性验证

- 生成时间：2026-12-11T01:15:06.208Z
- 验证器：`/tmp/HGhubX/scripts/verify-source.mjs`
- 并发：8 路 · 单源超时上限见命令参数
- 结果：**27 通过 / 109 失败 / 0 异常**（共 136 个，通过率 20%）

- 其中 **9** 个源的站点在本机直连不通（DNS/连接失败），**26** 个返回反爬挑战页——这两类都是站点侧问题，不是插件写错了


## 失败原因分布

- **HTTP 403（风控/防盗链）** · 18 个
- **风控拦截** · 14 个
- **站点不可达（本机网络/DNS）** · 9 个
- **fetch failed** · 9 个
- **以下播放媒体域名未声明在 manifest.network.mediaOrigi** · 6 个
- **HTTP 404（接口路径已变）** · 6 个
- **解析失败（页面结构变法）** · 5 个
- **站点防爬（挑战页/需 JS 验证）** · 5 个
- **操作已取消** · 5 个
- **接口返回空数据** · 4 个
- **播放参数无效** · 3 个
- **需登录/会员墙** · 2 个
- **首页没有取到内容** · 2 个
- **HTTP 5xx（服务端错误）** · 2 个
- **home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通** · 2 个
- **接口返回 422** · 1 个
- **ORIGIN_NOT_ALLOWED: https://t27.cdn2020.** · 1 个
- **请求超时** · 1 个
- **该影片没有可播放的分集** · 1 个
- **站点首页与频道都取不到** · 1 个
- **站点播放 CDN（t33.cdn2020.com）清单连接失败（网络、代理或 T** · 1 个
- **这条是图文爆料，没有可播放的视频** · 1 个
- **该集暂无可直接播放的地址** · 1 个
- **站点请求失败（400）** · 1 个
- **安全验证未通过（HTTP 400）** · 1 个
- **ORIGIN_NOT_ALLOWED: https://api.lhfub7zq** · 1 个
- **笔盒標籤分類讀取失敗** · 1 个
- **发果暫時不可用** · 1 个
- **黑桃影视 播放地址缺失** · 1 个
- **花果暫時不可用** · 1 个
- **伍果暫時不可用** · 1 个
- **未知原因** · 1 个

## 逐源明细

| 源 | 版本 | 结果 | 站点直连 | 首页条数 | 搜索命中 | 播放 | 耗时 | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `4kav` | 1.0.4 | ✅ 通过 | - | 60 | 42 | segment 206 | 10.2s |  |
| `av591.source` | 1.0.2 | ✅ 通过 | - | 60 | 24 | segment 206 | 11.2s |  |
| `avjb` | 1.0.2 | ✅ 通过 | - | 60 | 5 | segment 206 | 11.3s |  |
| `bl911` | 1.0.2 | ✅ 通过 | - | 60 | 30 | segment 206 | 9.2s |  |
| `cg91.source` | 1.0.5 | ✅ 通过 | - | 18 | 1 | segment 206 | 8.6s |  |
| `dbku.source` | 1.0.2 | ✅ 通过 | - | 60 | 1 | segment 206 | 6.7s |  |
| `fanguo` | 0.1.0 | ✅ 通过 | - | 30 | 10 | segment 206 | 6.5s |  |
| `girigiri.source` | 1.0.0 | ✅ 通过 | - | 60 | 2 | segment 206 | 8.0s |  |
| `haose` | 1.0.4 | ✅ 通过 | - | 32 | 32 | segment 206 | 7.5s |  |
| `heiliao.source` | 1.0.3 | ✅ 通过 | - | 16 | 10 | segment 206 | 7.8s |  |
| `huangguoac` | 0.1.4 | ✅ 通过 | - | 46 | 4 | segment 206 | 5.6s |  |
| `huangpp` | 0.2.2 | ✅ 通过 | - | 60 | 20 | segment 206 | 12.7s |  |
| `jisu.source` | 1.0.1 | ✅ 通过 | - | 60 | 3 | segment 206 | 7.4s |  |
| `juzong.source` | 1.0.1 | ✅ 通过 | - | 50 | 4 | segment 206 | 8.3s |  |
| `madou` | 1.0.3 | ✅ 通过 | - | 20 | 20 | segment 206 | 7.2s |  |
| `meiguo` | 0.1.4 | ✅ 通过 | - | 60 | 20 | segment 206 | 8.7s |  |
| `mrds` | 1.0.3 | ✅ 通过 | - | 27 | 30 | segment 206 | 4.9s |  |
| `ningguo` | 0.1.6 | ✅ 通过 | - | 24 | 20 | segment 206 | 13.0s |  |
| `porna91` | 1.0.5 | ✅ 通过 | - | 60 | 24 | segment 206 | 7.2s |  |
| `ppp.source` | 1.0.0 | ✅ 通过 | - | 60 | 24 | segment 206 | 9.7s |  |
| `tangxin` | 1.0.2 | ✅ 通过 | - | 24 | 24 | segment 206 | 5.0s |  |
| `tangxin.vlog` | 1.0.4 | ✅ 通过 | - | 60 | 20 | segment 206 | 6.1s |  |
| `taoguo` | 0.1.4 | ✅ 通过 | - | 30 | 20 | segment 206 | 9.1s |  |
| `xingya` | 1.0.6 | ✅ 通过 | - | 24 | 25 | segment 206 | 9.6s |  |
| `yingxi.source` | 1.0.2 | ✅ 通过 | - | 42 | 15 | segment 206 | 13.5s |  |
| `youguo` | 0.1.3 | ✅ 通过 | - | 60 | 20 | segment 206 | 11.4s |  |
| `zhenguojian.madou` | 0.6.21 | ✅ 通过 | - | 20 | 20 | segment 206 | 6.9s |  |
| `91porn` | - | ❌ 失败 | 防爬 | - | - | - | 20.5s | 该新片仅限登录用户观看，请到插件账号登录；游客可观看发布满 3 天的影片 |
| `ai2048` | - | ❌ 失败 | 200 | - | - | - | 3.3s | home() 解析 JSON 失败（L1184: var err = new Error(message // "插件出错");）：最近请求 HTTP 200 https://2048ai2.com/api/v1/short-dramas/home?productId=1 返回 "<!DOCTYPE html> <html lang="zh-CN"> <head> <meta charset="U |
| `anfuns` | - | ❌ 失败 | 防爬 | - | - | - | 1.9s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `anime1.source` | - | ❌ 失败 | 连不上 | - | - | - | 3.4s | fetch failed |
| `aowu` | - | ❌ 失败 | 连不上 | - | - | - | 2.7s | fetch failed |
| `apple` | - | ❌ 失败 | 连不上 | - | - | - | 3.1s | fetch failed |
| `auete.source` | - | ❌ 失败 | 200 | - | - | - | 17.6s | fetch failed |
| `av321.source` | - | ❌ 失败 | 500 | - | - | - | 8.6s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://vsd999.vckeepw.top, https://s574.vcjudch73.com |
| `avtoday` | - | ❌ 失败 | 200 | - | - | - | 1.0s | 首页没有取到内容 |
| `bfzy.source` | - | ❌ 失败 | 200 | - | - | - | 8.3s | 播放真链探活失败（阶段=master，HTTP 404） |
| `chengguo.source` | - | ❌ 失败 | 200 | - | - | - | 2.6s | 接口返回 422 |
| `ck69.source` | - | ❌ 失败 | 500 | - | - | - | 6.2s | ORIGIN_NOT_ALLOWED: https://t27.cdn2020.com/video/m3u8/2026/12/04/7b6012e4/index.m3u8（不在 manifest.network.origins 白名单中，mediaOrigins 不计入） |
| `demo.source` | - | ❌ 失败 | 200 | - | - | - | 1.4s | home() 解析 JSON 失败（L1260: var je = new Error("上游返回非 JSON");）：最近请求 HTTP 404 https://example.com/api/home 返回 "<!doctype html><html lang=en><head><meta charset=utf-8><link rel=icon " |
| `dhvideo.source` | - | ❌ 失败 | 200 | - | - | - | 8.6s | 这条线路取流失败（500），换一条线路试试 |
| `dpw.source` | - | ❌ 失败 | 防爬 | - | - | - | 4.8s | 封面域名未声明在 manifest.network.mediaOrigins：https://img.jisuimage.com |
| `duanju55.source` | - | ❌ 失败 | 403 | - | - | - | 1.2s | 站点返回 403 |
| `duanjutt` | - | ❌ 失败 | 连不上 | - | - | - | 15.6s | fetch failed |
| `duobo` | - | ❌ 失败 | 200 | - | - | - | 0.4s | clearTimeout is not defined |
| `gimy.source` | - | ❌ 失败 | 200 | - | - | - | 5.8s | 该影片没有可播放的分集 |
| `gscenes` | - | ❌ 失败 | 200 | - | - | - | 7.8s | 播放真链探活失败（阶段=master，HTTP 403） |
| `haijiao` | - | ❌ 失败 | 200 | - | - | - | 3.3s | 海角播放需要登录：到插件设置里填写登录令牌（X-User-Token，可选用户 ID） |
| `hanime` | - | ❌ 失败 | 防爬 | - | - | - | 1.0s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://hanimeone.me/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `hanime16.source` | - | ❌ 失败 | 500 | - | - | - | 10.3s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://jre1igqaobqpgrl59r1w9grc.vcmathe.com |
| `hdmoli` | - | ❌ 失败 | 防爬 | - | - | - | 1.1s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.hdmoli.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `hghub.huangguo` | - | ❌ 失败 | 200 | - | - | - | 1.7s | 播放参数无效 |
| `hhkan.source` | - | ❌ 失败 | 850 | - | - | - | 10.7s | 站点首页与频道都取不到 |
| `hjkk` | - | ❌ 失败 | 302 | - | - | - | 1.0s | fetch failed |
| `hkdoll` | - | ❌ 失败 | 200 | - | - | - | 5.8s | 站点播放 CDN（t33.cdn2020.com）清单连接失败（网络、代理或 TLS 校验）；目录/详情可用不代表播放 CDN 可用，未返回可播放流 |
| `hl365.source` | - | ❌ 失败 | 200 | - | - | - | 3.0s | 这条是图文爆料，没有可播放的视频 |
| `hlws.source` | - | ❌ 失败 | 防爬 | - | - | - | 4.0s | 站点返回 404 |
| `huangdou.source` | - | ❌ 失败 | 200 | - | - | - | 5.1s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://tp4.jshdwz.cn |
| `huangguo` | - | ❌ 失败 | 200 | - | - | - | 4.3s | 播放参数无效 |
| `huangguo.source` | - | ❌ 失败 | 200 | - | - | - | 4.1s | 播放参数无效 |
| `ikunzy.source` | - | ❌ 失败 | 200 | - | - | - | 5.9s | 封面域名未声明在 manifest.network.mediaOrigins：https://ynztctv.com |
| `iqiyizy.source` | - | ❌ 失败 | 200 | - | - | - | 9.1s | 封面域名未声明在 manifest.network.mediaOrigins：https://tu.iqiyizyimg.com |
| `j18` | - | ❌ 失败 | 200 | - | - | - | 7.7s | 封面域名未声明在 manifest.network.mediaOrigins：https://img.cdn202612.com |
| `javtiful.source` | - | ❌ 失败 | 200 | - | - | - | 9.0s | 播放真链探活失败（阶段=mp4，HTTP 403） |
| `jdys` | - | ❌ 失败 | 防爬 | - | - | - | 1.3s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `jpyy` | - | ❌ 失败 | 200 | - | - | - | 3.5s | fetch failed |
| `kxyy.source` | - | ❌ 失败 | 444 | - | - | - | 8.1s | 首页没有取到内容 |
| `local.cxkjg` | - | ❌ 失败 | 连不上 | - | - | - | 15.4s | This operation was aborted |
| `local.dapian` | - | ❌ 失败 | 200 | - | - | - | 7.4s | 该集暂无可直接播放的地址 |
| `local.kanju` | - | ❌ 失败 | 200 | - | - | - | 6.2s | 站点请求失败（400） |
| `local.kanmovie` | - | ❌ 失败 | 防爬 | - | - | - | 7.4s | 播放真链探活失败（阶段=master，HTTP 404） |
| `local.kxyy` | - | ❌ 失败 | 连不上 | - | - | - | 0.8s | fetch failed |
| `local.pianku` | - | ❌ 失败 | 防爬 | - | - | - | 0.9s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://4k01.pianku.online/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `local.ppnix` | - | ❌ 失败 | 防爬 | - | - | - | 18.0s | The operation was aborted due to timeout |
| `lovebox.source` | - | ❌ 失败 | 200 | - | - | - | 1.4s | 首页结构已变化 |
| `lz.source` | - | ❌ 失败 | 200 | - | - | - | 3.6s | 封面域名未声明在 manifest.network.mediaOrigins：https://p.lzp261118.com |
| `manko.source` | - | ❌ 失败 | 防爬 | - | - | - | 4.7s | 封面域名未声明在 manifest.network.mediaOrigins：https://image.healertanker.com |
| `mfdmgw.source` | - | ❌ 失败 | 200 | - | - | - | 4.6s | 封面域名未声明在 manifest.network.mediaOrigins：https://media-img.puui.qpic.cn |
| `miguo` | - | ❌ 失败 | 连不上 | - | - | - | 1.2s | fetch failed |
| `mwxk62` | - | ❌ 失败 | 200 | - | - | - | 2.1s | 无法解析 KKAV 当前可用域名（入口 https://62mwxk.com 的跳转目标都打不开） |
| `netflixgc.source` | - | ❌ 失败 | 防爬 | - | - | - | 1.4s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.netflixgc.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `pianku.source` | - | ❌ 失败 | 防爬 | - | - | - | 1.0s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://4k01.pianku.online/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `pornhub` | - | ❌ 失败 | 200 | - | - | - | 7.0s | 页面暂时不可用（HTTP 404） |
| `pornlulu` | - | ❌ 失败 | 防爬 | - | - | - | 2.4s | 安全验证未通过（HTTP 400） |
| `porny` | - | ❌ 失败 | 防爬 | - | - | - | 0.9s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://91porny.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `rou` | - | ❌ 失败 | 200 | - | - | - | 10.9s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://pujj49.xyz |
| `saohuo` | - | ❌ 失败 | 522 | - | - | - | 1.1s | 页面暂时不可用（HTTP 522） |
| `supjav.source` | - | ❌ 失败 | 防爬 | - | - | - | 1.5s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://supjav.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `tiantian` | - | ❌ 失败 | 连不上 | - | - | - | 1.1s | fetch failed |
| `wwgz` | - | ❌ 失败 | 连不上 | - | - | - | 3.0s | fetch failed |
| `xhamster` | - | ❌ 失败 | 200 | - | - | - | 10.6s | 未解析到播放地址（解密失败） |
| `xiaohys` | - | ❌ 失败 | 防爬 | - | - | - | 3.2s | home() 解析 JSON 失败（L1260: var je = new Error("上游返回非 JSON");）：最近请求 HTTP 200 http://survey-twist.com/ 返回 "<html> <head ><style>*{margin: 0; padding: 0;}</style><meta name="view" |
| `xx9` | - | ❌ 失败 | 200 | - | - | - | 1.5s | ORIGIN_NOT_ALLOWED: https://api.lhfub7zqx6b.xyz/fast-endecode/main/request（不在 manifest.network.origins 白名单中，mediaOrigins 不计入） |
| `yandex` | - | ❌ 失败 | 防爬 | - | - | - | 0.3s | 站点防爬（挑战页/需 JS 验证） |
| `zhenguojian.4kav` | - | ❌ 失败 | 403 | - | - | - | 2.6s | search() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://4k-av.com/s?q=%E6%9D%80%E7%A0%B4），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.agedm` | - | ❌ 失败 | 403 | - | - | - | 0.2s | home() 运行时空引用错误（L1469: function cancelled(hg, ctx) { if (ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'）：Cannot read properties of null (reading 'aborted') |
| `zhenguojian.apple` | - | ❌ 失败 | 200 | - | - | - | 1.4s | fetch failed |
| `zhenguojian.avtoday` | - | ❌ 失败 | 200 | - | - | - | 1.6s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `zhenguojian.beabox` | - | ❌ 失败 | 200 | - | - | - | 2.7s | 笔盒標籤分類讀取失敗 |
| `zhenguojian.cg51` | - | ❌ 失败 | 200 | - | - | - | 0.3s | home() 运行时空引用错误（L1594: function cancelled(hg, ctx) { if (ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'）：Cannot read properties of null (reading 'aborted') |
| `zhenguojian.chaoliu` | - | ❌ 失败 | 200 | - | - | - | 21.0s | fetch failed |
| `zhenguojian.dsd` | - | ❌ 失败 | 防爬 | - | - | - | 1.3s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.dsd.com.se/index.php/vod/type/id/1/page/1.html），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.faguo` | - | ❌ 失败 | 403 | - | - | - | 1.8s | 发果暫時不可用 |
| `zhenguojian.fanguo` | - | ❌ 失败 | 404 | - | - | - | 0.4s | 操作已取消 |
| `zhenguojian.guanguo` | - | ❌ 失败 | 200 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.guipian` | - | ❌ 失败 | 403 | - | - | - | 11.3s | 封面域名未声明在 manifest.network.mediaOrigins：https://p.bfp261112.com |
| `zhenguojian.hanime` | - | ❌ 失败 | 防爬 | - | - | - | 1.1s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://hanimeone.me/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.hanxiaoquan` | - | ❌ 失败 | 200 | - | - | - | 11.0s | fetch failed |
| `zhenguojian.hdmoli` | - | ❌ 失败 | 防爬 | - | - | - | 1.3s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://hdmoli.pro/mlist/index1-1.html），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.heguo` | - | ❌ 失败 | 200 | - | - | - | 2.0s | 封面域名未声明在 manifest.network.mediaOrigins：https://seoali.zqkanshu.com |
| `zhenguojian.heitao` | - | ❌ 失败 | 200 | - | - | - | 5.8s | 黑桃影视 播放地址缺失 |
| `zhenguojian.hkdoll` | - | ❌ 失败 | 200 | - | - | - | 1.2s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `zhenguojian.hongguo` | - | ❌ 失败 | 404 | - | - | - | 0.5s | home() 运行时空引用错误（L2124: function cancelled(hg, ctx) { if (ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'）：Cannot read properties of null (reading 'aborted') |
| `zhenguojian.huaguo` | - | ❌ 失败 | 408 | - | - | - | 5.0s | 花果暫時不可用 |
| `zhenguojian.huangdou` | - | ❌ 失败 | 防爬 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.huangguo` | - | ❌ 失败 | 200 | - | - | - | 3.7s | 封面响应非明文图片且未声明 manifest.media.imageDecrypt（首 12 字节 hex=093de3b1fc4af46ff223ac4c, ascii=".=..J.o.#.L...j.[#f...."） |
| `zhenguojian.huangju` | - | ❌ 失败 | 200 | - | - | - | 0.4s | 操作已取消 |
| `zhenguojian.ikanbot` | - | ❌ 失败 | 200 | - | - | - | 4.3s | 封面探活失败：HTTP 418 (https://img3.doubanio.com/view/photo/m_ratio_poster/public/p2935829283.jpg) |
| `zhenguojian.jinguoduanju` | - | ❌ 失败 | 200 | - | - | - | 6.6s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://api-r8x4n6pk.rt3wjw6.com |
| `zhenguojian.jpyy` | - | ❌ 失败 | 200 | - | - | - | 3.5s | fetch failed |
| `zhenguojian.maoguo` | - | ❌ 失败 | 404 | - | - | - | 0.2s | 操作已取消 |
| `zhenguojian.missav` | - | ❌ 失败 | 防爬 | - | - | - | 3.1s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://missav.ws/cn/new?page=1），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.niuguo` | - | ❌ 失败 | 404 | - | - | - | 2.3s | 封面域名未声明在 manifest.network.mediaOrigins：https://p3-novel.byteimg.com |
| `zhenguojian.piguo` | - | ❌ 失败 | 防爬 | - | - | - | 1.3s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://ptt.red/p/66/c/67），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.pornhub` | - | ❌ 失败 | 200 | - | - | - | 4.9s | 页面暂时不可用（HTTP 404） |
| `zhenguojian.qingkong` | - | ❌ 失败 | 200 | - | - | - | 0.3s | home() 运行时空引用错误（L1594: function cancelled(hg, ctx) { if (ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'）：Cannot read properties of null (reading 'aborted') |
| `zhenguojian.wangguo` | - | ❌ 失败 | 防爬 | - | - | - | 0.9s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.duanju2.com/show/duanju-----------.html），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.wuguo` | - | ❌ 失败 | 403 | - | - | - | 1.0s | 伍果暫時不可用 |
| `zhenguojian.wwgz` | - | ❌ 失败 | 200 | - | - | - | 5.6s | fetch failed |
| `zhenguojian.xhamster` | - | ❌ 失败 | 200 | - | - | - | 6.9s | 封面域名未声明在 manifest.network.mediaOrigins：https://ic-vt-nss.xhcdn.com |
| `zhenguojian.xingguo` | - | ❌ 失败 | 200 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.xingya` | - | ❌ 失败 | 503 | - | - | - | 6.0s | 封面域名未声明在 manifest.network.mediaOrigins：https://qiniu.rongjuwh.cn |
| `zhenguojian.yeguo` | - | ❌ 失败 | 200 | - | - | - | 0.2s | 未知原因 |
| `zhuiying.source` | - | ❌ 失败 | 403 | - | - | - | 4.5s | fetch failed |
| `zy155.source` | - | ❌ 失败 | 防爬 | - | - | - | 7.9s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://2612.v155p.com |
| `zy360.source` | - | ❌ 失败 | 200 | - | - | - | 7.9s | 封面域名未声明在 manifest.network.mediaOrigins：https://www.imgzy360.com:7788 |
