# 源可用性验证

- 生成时间：2026-12-10T16:14:14.349Z
- 验证器：`/tmp/HGhubX/scripts/verify-source.mjs`
- 并发：8 路 · 单源超时上限见命令参数
- 结果：**27 通过 / 101 失败 / 0 异常**（共 128 个，通过率 21%）

- 其中 **14** 个源的站点在本机直连不通（DNS/连接失败），属于网络环境问题而非插件问题

## 失败原因分布

- **HTTP 403（风控/防盗链）** · 17 个
- **站点不可达（本机网络/DNS）** · 12 个
- **风控拦截** · 12 个
- **操作已取消** · 6 个
- **解析失败（页面结构变法）** · 5 个
- **home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通** · 5 个
- **HTTP 404（接口路径已变）** · 5 个
- **以下播放媒体域名未声明在 manifest.network.mediaOrigi** · 4 个
- **需登录/会员墙** · 3 个
- **播放参数无效** · 3 个
- **首页没有取到内容** · 2 个
- **该集暂无可直接播放的地址** · 2 个
- **未知原因** · 2 个
- **接口返回空数据** · 2 个
- **fetch failed** · 2 个
- **播放真链探活失败（阶段=master，HTTP 200）** · 1 个
- **取流地址不可用（410）** · 1 个
- **接口返回 422** · 1 个
- **ORIGIN_NOT_ALLOWED: https://jpxm3u8.com/** · 1 个
- **ORIGIN_NOT_ALLOWED: https://svip.xgplay1** · 1 个
- **请求超时** · 1 个
- **该影片没有可播放的分集** · 1 个
- **站点首页与频道都取不到** · 1 个
- **站点播放 CDN（t33.cdn2020.com）清单连接失败（网络、代理或 T** · 1 个
- **这条是图文爆料，没有可播放的视频** · 1 个
- **站点请求失败（400）** · 1 个
- **安全验证未通过（HTTP 400）** · 1 个
- **HTTP 5xx（服务端错误）** · 1 个
- **This operation was aborted** · 1 个
- **ORIGIN_NOT_ALLOWED: https://api.6xnx.xyz** · 1 个
- **潮流AV 站台暂不可用** · 1 个
- **发果暫時不可用** · 1 个
- **花果暫時不可用** · 1 个
- **伍果暫時不可用** · 1 个

## 逐源明细

| 源 | 版本 | 结果 | 站点直连 | 首页条数 | 搜索命中 | 播放 | 耗时 | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `4kav` | 1.0.4 | ✅ 通过 | - | 60 | 42 | segment 206 | 7.8s |  |
| `auete.source` | 1.0.1 | ✅ 通过 | - | 39 | 0 | segment 206 | 16.9s |  |
| `avjb` | 1.0.2 | ✅ 通过 | - | 60 | 5 | segment 206 | 8.4s |  |
| `bl911` | 1.0.2 | ✅ 通过 | - | 60 | 30 | segment 206 | 6.8s |  |
| `cg91.source` | 1.0.4 | ✅ 通过 | - | 18 | 1 | segment 206 | 9.1s |  |
| `dbku.source` | 1.0.2 | ✅ 通过 | - | 60 | 1 | segment 206 | 7.5s |  |
| `fanguo` | 0.1.0 | ✅ 通过 | - | 30 | 10 | segment 206 | 4.0s |  |
| `girigiri.source` | 1.0.0 | ✅ 通过 | - | 60 | 2 | segment 206 | 9.3s |  |
| `hanime16.source` | 1.0.2 | ✅ 通过 | - | 60 | 59 | segment 206 | 93.3s |  |
| `haose` | 1.0.3 | ✅ 通过 | - | 32 | 32 | segment 206 | 9.3s |  |
| `heiliao.source` | 1.0.3 | ✅ 通过 | - | 16 | 10 | segment 206 | 8.0s |  |
| `huangguoac` | 0.1.3 | ✅ 通过 | - | 46 | 4 | segment 206 | 11.4s |  |
| `huangpp` | 0.2.1 | ✅ 通过 | - | 60 | 20 | segment 206 | 17.8s |  |
| `juzong.source` | 1.0.1 | ✅ 通过 | - | 50 | 4 | segment 206 | 11.5s |  |
| `madou` | 1.0.3 | ✅ 通过 | - | 20 | 20 | segment 206 | 7.7s |  |
| `meiguo` | 0.1.3 | ✅ 通过 | - | 60 | 20 | segment 206 | 10.5s |  |
| `mrds` | 1.0.3 | ✅ 通过 | - | 27 | 30 | segment 206 | 6.4s |  |
| `ningguo` | 0.1.5 | ✅ 通过 | - | 24 | 20 | segment 206 | 16.8s |  |
| `porna91` | 1.0.5 | ✅ 通过 | - | 60 | 24 | segment 206 | 12.9s |  |
| `ppp.source` | 1.0.0 | ✅ 通过 | - | 60 | 24 | segment 206 | 14.6s |  |
| `tangxin` | 1.0.2 | ✅ 通过 | - | 24 | 24 | segment 206 | 8.5s |  |
| `tangxin.vlog` | 1.0.3 | ✅ 通过 | - | 60 | 20 | segment 206 | 8.6s |  |
| `taoguo` | 0.1.2 | ✅ 通过 | - | 30 | 20 | segment 206 | 11.3s |  |
| `xingya` | 1.0.6 | ✅ 通过 | - | 24 | 25 | segment 206 | 6.4s |  |
| `yingxi.source` | 1.0.2 | ✅ 通过 | - | 42 | 15 | segment 206 | 9.8s |  |
| `youguo` | 0.1.2 | ✅ 通过 | - | 60 | 20 | segment 206 | 18.0s |  |
| `zhenguojian.madou` | 0.6.15 | ✅ 通过 | - | 20 | 20 | segment 206 | 8.8s |  |
| `91porn` | - | ❌ 失败 | 200 | - | - | - | 23.9s | 该新片仅限登录用户观看，请到插件账号登录；游客可观看发布满 3 天的影片 |
| `ai2048` | - | ❌ 失败 | 200 | - | - | - | 2.5s | home() 解析 JSON 失败（L1184: var err = new Error(message // "插件出错");）：最近请求 HTTP 200 https://2048ai2.com/api/v1/short-dramas/home?productId=1 返回 "<!DOCTYPE html> <html lang="zh-CN"> <head> <meta charset="U |
| `anfuns` | - | ❌ 失败 | 200 | - | - | - | 3.4s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `anime1.source` | - | ❌ 失败 | 连不上 | - | - | - | 3.3s | fetch failed |
| `aowu` | - | ❌ 失败 | 连不上 | - | - | - | 2.6s | fetch failed |
| `apple` | - | ❌ 失败 | 连不上 | - | - | - | 2.4s | fetch failed |
| `av321.source` | - | ❌ 失败 | 500 | - | - | - | 14.3s | 播放真链探活失败（阶段=master，HTTP 200） |
| `av591.source` | - | ❌ 失败 | 连不上 | - | - | - | 7.0s | 取流地址不可用（410） |
| `avtoday` | - | ❌ 失败 | 200 | - | - | - | 1.2s | 首页没有取到内容 |
| `bfzy.source` | - | ❌ 失败 | 302 | - | - | - | 9.3s | 播放真链探活失败（阶段=master，HTTP 404） |
| `chengguo.source` | - | ❌ 失败 | 200 | - | - | - | 2.4s | 接口返回 422 |
| `ck69.source` | - | ❌ 失败 | 500 | - | - | - | 7.4s | ORIGIN_NOT_ALLOWED: https://jpxm3u8.com/20261209/b0e6cbd5f02a04d6/index.m3u8（不在 manifest.network.origins 白名单中，mediaOrigins 不计入） |
| `demo.source` | - | ❌ 失败 | 200 | - | - | - | 1.8s | home() 解析 JSON 失败（L1260: var je = new Error("上游返回非 JSON");）：最近请求 HTTP 404 https://example.com/api/home 返回 "<!doctype html><html lang=en><head><meta charset=utf-8><link rel=icon " |
| `dhvideo.source` | - | ❌ 失败 | 301 | - | - | - | 12.5s | ORIGIN_NOT_ALLOWED: https://svip.xgplay17.com/2026-11-16/47706_nCii1n5Xaam7_hE5QZ/index.m3u8（不在 manifest.network.origins 白名单中，mediaOrigins 不计入） |
| `dpw.source` | - | ❌ 失败 | 301 | - | - | - | 4.9s | 封面域名未声明在 manifest.network.mediaOrigins：https://img.jisuimage.com |
| `duanju55.source` | - | ❌ 失败 | 403 | - | - | - | 1.9s | 站点返回 403 |
| `duanjutt` | - | ❌ 失败 | 200 | - | - | - | 3.1s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `duobo` | - | ❌ 失败 | 200 | - | - | - | 1.0s | clearTimeout is not defined |
| `gimy.source` | - | ❌ 失败 | 301 | - | - | - | 8.5s | 该影片没有可播放的分集 |
| `gscenes` | - | ❌ 失败 | 200 | - | - | - | 9.8s | 播放真链探活失败（阶段=master，HTTP 403） |
| `haijiao` | - | ❌ 失败 | 200 | - | - | - | 4.1s | 海角播放需要登录：到插件设置里填写登录令牌（X-User-Token，可选用户 ID） |
| `hanime` | - | ❌ 失败 | 403 | - | - | - | 1.3s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://hanimeone.me/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `hdmoli` | - | ❌ 失败 | 403 | - | - | - | 2.0s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.hdmoli.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `hghub.huangguo` | - | ❌ 失败 | 200 | - | - | - | 2.9s | 播放参数无效 |
| `hhkan.source` | - | ❌ 失败 | 850 | - | - | - | 15.6s | 站点首页与频道都取不到 |
| `hjkk` | - | ❌ 失败 | 连不上 | - | - | - | 1.3s | fetch failed |
| `hkdoll` | - | ❌ 失败 | 200 | - | - | - | 6.9s | 站点播放 CDN（t33.cdn2020.com）清单连接失败（网络、代理或 TLS 校验）；目录/详情可用不代表播放 CDN 可用，未返回可播放流 |
| `hl365.source` | - | ❌ 失败 | 200 | - | - | - | 4.8s | 这条是图文爆料，没有可播放的视频 |
| `hlws.source` | - | ❌ 失败 | 200 | - | - | - | 9.4s | 站点返回 404 |
| `huangdou.source` | - | ❌ 失败 | 200 | - | - | - | 9.9s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://tp5.jshdwz.cn |
| `huangguo` | - | ❌ 失败 | 200 | - | - | - | 9.8s | 播放参数无效 |
| `huangguo.source` | - | ❌ 失败 | 200 | - | - | - | 8.9s | 播放参数无效 |
| `ikunzy.source` | - | ❌ 失败 | 200 | - | - | - | 8.1s | 封面域名未声明在 manifest.network.mediaOrigins：https://ynztctv.com |
| `iqiyizy.source` | - | ❌ 失败 | 200 | - | - | - | 11.3s | 封面域名未声明在 manifest.network.mediaOrigins：https://tu.iqiyizyimg.com |
| `j18` | - | ❌ 失败 | 200 | - | - | - | 10.2s | 封面域名未声明在 manifest.network.mediaOrigins：https://img.cdn202612.com |
| `javtiful.source` | - | ❌ 失败 | 302 | - | - | - | 8.9s | 页面没有取址票据，可能该片需要登录或已下架 |
| `jdys` | - | ❌ 失败 | 200 | - | - | - | 2.5s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `jisu.source` | - | ❌ 失败 | 403 | - | - | - | 10.8s | 解析接口未返回有效地址 |
| `jpyy` | - | ❌ 失败 | 307 | - | - | - | 1.5s | home() 解析 JSON 失败（L1260: var je = new Error("上游返回非 JSON");）：最近请求 HTTP 403 https://www.jiabaide.cn/GE/CC/VALIDATOR?key=673d29b7898350b7defd53936a8f9b0d.560822cd2fa28c7bacb5aed5ba4a7b5c.1796919165&url=h |
| `kxyy.source` | - | ❌ 失败 | 连不上 | - | - | - | 11.7s | 首页没有取到内容 |
| `local.cxkjg` | - | ❌ 失败 | 连不上 | - | - | - | 15.3s | This operation was aborted |
| `local.dapian` | - | ❌ 失败 | 200 | - | - | - | 9.0s | 该集暂无可直接播放的地址 |
| `local.kanju` | - | ❌ 失败 | 200 | - | - | - | 9.5s | 站点请求失败（400） |
| `local.kanmovie` | - | ❌ 失败 | 200 | - | - | - | 5.0s | 该集暂无可直接播放的地址 |
| `local.kxyy` | - | ❌ 失败 | 连不上 | - | - | - | 1.2s | fetch failed |
| `local.pianku` | - | ❌ 失败 | 403 | - | - | - | 1.7s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://4k01.pianku.online/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `local.ppnix` | - | ❌ 失败 | 200 | - | - | - | 12.7s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://ipfs.justalittlebyte.ovh |
| `lovebox.source` | - | ❌ 失败 | 200 | - | - | - | 1.9s | 首页结构已变化 |
| `lz.source` | - | ❌ 失败 | 200 | - | - | - | 6.6s | 封面域名未声明在 manifest.network.mediaOrigins：https://p.lzp261118.com |
| `manko.source` | - | ❌ 失败 | 200 | - | - | - | 7.1s | 封面域名未声明在 manifest.network.mediaOrigins：https://image.healertanker.com |
| `mfdmgw.source` | - | ❌ 失败 | 200 | - | - | - | 5.0s | 封面域名未声明在 manifest.network.mediaOrigins：https://media-img.puui.qpic.cn |
| `miguo` | - | ❌ 失败 | 连不上 | - | - | - | 10.4s | fetch failed |
| `mwxk62` | - | ❌ 失败 | 200 | - | - | - | 2.7s | 无法解析 KKAV 当前可用域名（入口 https://62mwxk.com 的跳转目标都打不开） |
| `netflixgc.source` | - | ❌ 失败 | 403 | - | - | - | 1.5s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.netflixgc.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `pianku.source` | - | ❌ 失败 | 403 | - | - | - | 1.2s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://4k01.pianku.online/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `pornhub` | - | ❌ 失败 | 200 | - | - | - | 10.0s | 页面暂时不可用（HTTP 404） |
| `pornlulu` | - | ❌ 失败 | 200 | - | - | - | 7.0s | 安全验证未通过（HTTP 400） |
| `porny` | - | ❌ 失败 | 403 | - | - | - | 1.7s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://91porny.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `rou` | - | ❌ 失败 | 200 | - | - | - | 8.5s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://pujj49.xyz |
| `saohuo` | - | ❌ 失败 | 522 | - | - | - | 1.7s | 页面暂时不可用（HTTP 522） |
| `supjav.source` | - | ❌ 失败 | 403 | - | - | - | 1.8s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://supjav.com/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `tiantian` | - | ❌ 失败 | 连不上 | - | - | - | 0.6s | fetch failed |
| `wwgz` | - | ❌ 失败 | 连不上 | - | - | - | 4.9s | fetch failed |
| `xhamster` | - | ❌ 失败 | 200 | - | - | - | 11.7s | 未解析到播放地址（解密失败） |
| `xiaohys` | - | ❌ 失败 | 302 | - | - | - | 15.3s | This operation was aborted |
| `xx9` | - | ❌ 失败 | 200 | - | - | - | 1.6s | ORIGIN_NOT_ALLOWED: https://api.6xnx.xyz/fast-endecode/main/request（不在 manifest.network.origins 白名单中，mediaOrigins 不计入） |
| `yandex` | - | ❌ 失败 | 302 | - | - | - | 0.3s | 未知原因 |
| `zhenguojian.4kav` | - | ❌ 失败 | 403 | - | - | - | 3.4s | search() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://4k-av.com/s?q=%E6%9D%80%E7%A0%B4），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.agedm` | - | ❌ 失败 | 403 | - | - | - | 0.4s | home() 运行时空引用错误（L1469: function cancelled(hg, ctx) { if (ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'）：Cannot read properties of null (reading 'aborted') |
| `zhenguojian.apple` | - | ❌ 失败 | 连不上 | - | - | - | 1.0s | fetch failed |
| `zhenguojian.avtoday` | - | ❌ 失败 | 200 | - | - | - | 1.8s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `zhenguojian.cg51` | - | ❌ 失败 | 200 | - | - | - | 0.4s | home() 运行时空引用错误（L1472: function cancelled(hg, ctx) { if (ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'）：Cannot read properties of null (reading 'aborted') |
| `zhenguojian.chaoliu` | - | ❌ 失败 | 200 | - | - | - | 20.9s | 潮流AV 站台暂不可用 |
| `zhenguojian.dsd` | - | ❌ 失败 | 403 | - | - | - | 1.6s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.dsd.com.se/index.php/vod/type/id/1/page/1.html），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.faguo` | - | ❌ 失败 | 403 | - | - | - | 2.8s | 发果暫時不可用 |
| `zhenguojian.fanguo` | - | ❌ 失败 | 404 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.guanguo` | - | ❌ 失败 | 200 | - | - | - | 0.4s | 操作已取消 |
| `zhenguojian.guipian` | - | ❌ 失败 | 403 | - | - | - | 11.1s | 封面域名未声明在 manifest.network.mediaOrigins：https://p.bfp261112.com |
| `zhenguojian.hanime` | - | ❌ 失败 | 301 | - | - | - | 2.7s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://hanime1.me/），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.hanxiaoquan` | - | ❌ 失败 | 200 | - | - | - | 11.2s | fetch failed |
| `zhenguojian.hdmoli` | - | ❌ 失败 | 403 | - | - | - | 1.6s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://hdmoli.pro/mlist/index1-1.html），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.heguo` | - | ❌ 失败 | 200 | - | - | - | 3.0s | 封面域名未声明在 manifest.network.mediaOrigins：https://seoali.zqkanshu.com |
| `zhenguojian.hkdoll` | - | ❌ 失败 | 200 | - | - | - | 2.2s | home({ page: 1 }) 必须返回至少 1 条条目（否则客户端检测不通过） |
| `zhenguojian.huaguo` | - | ❌ 失败 | 408 | - | - | - | 7.4s | 花果暫時不可用 |
| `zhenguojian.huangdou` | - | ❌ 失败 | 200 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.huangguo` | - | ❌ 失败 | 200 | - | - | - | 4.2s | 封面响应非明文图片且未声明 manifest.media.imageDecrypt（首 12 字节 hex=093de3b1fc4af46ff223ac4c, ascii=".=..J.o.#.L...j.[#f...."） |
| `zhenguojian.huangju` | - | ❌ 失败 | 200 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.jpyy` | - | ❌ 失败 | 307 | - | - | - | 4.4s | fetch failed |
| `zhenguojian.maoguo` | - | ❌ 失败 | 404 | - | - | - | 0.4s | 操作已取消 |
| `zhenguojian.niuguo` | - | ❌ 失败 | 404 | - | - | - | 3.8s | 封面域名未声明在 manifest.network.mediaOrigins：https://p3-novel.byteimg.com |
| `zhenguojian.piguo` | - | ❌ 失败 | 403 | - | - | - | 1.3s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://ptt.red/p/66/c/67），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.pornhub` | - | ❌ 失败 | 200 | - | - | - | 5.7s | 页面暂时不可用（HTTP 404） |
| `zhenguojian.wangguo` | - | ❌ 失败 | 403 | - | - | - | 1.9s | home() 命中 Cloudflare/WAF 人机验证（HTTP 403 https://www.duanju2.com/show/duanju-----------.html），离线 Node 脚本不含交互 WebView，无法代替人工通过验证 |
| `zhenguojian.wuguo` | - | ❌ 失败 | 403 | - | - | - | 1.8s | 伍果暫時不可用 |
| `zhenguojian.wwgz` | - | ❌ 失败 | 连不上 | - | - | - | 4.4s | fetch failed |
| `zhenguojian.xhamster` | - | ❌ 失败 | 200 | - | - | - | 7.7s | 封面域名未声明在 manifest.network.mediaOrigins：https://ic-vt-nss.xhcdn.com |
| `zhenguojian.xingguo` | - | ❌ 失败 | 200 | - | - | - | 0.3s | 操作已取消 |
| `zhenguojian.yeguo` | - | ❌ 失败 | 200 | - | - | - | 0.3s | 未知原因 |
| `zhuiying.source` | - | ❌ 失败 | 连不上 | - | - | - | 7.8s | fetch failed |
| `zy155.source` | - | ❌ 失败 | 200 | - | - | - | 10.5s | 以下播放媒体域名未声明在 manifest.network.mediaOrigins：https://2612.v155p.com |
| `zy360.source` | - | ❌ 失败 | 200 | - | - | - | 9.4s | 封面域名未声明在 manifest.network.mediaOrigins：https://www.imgzy360.com:7788 |
