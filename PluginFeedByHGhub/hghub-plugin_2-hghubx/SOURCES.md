# 源清单

共 **62** 个源。联网实测：全通 32 个，部分可用 30 个，未实测 0 个（站点宕机、风控或地域限制会直接体现在这里，与代码转换无关）。

| # | ID | 名称 | 版本 | 分类 | 域名白名单 | 实测 | 失败环节 |
|---|---|---|---|---|---|---|---|
| 1 | `4kav` | 4k-av | 1.0.4 | 4 | 6+6 | ✅ 全通 |  |
| 2 | `91porn` | 91porn | 1.0.2 | 12 | 6+6 | ⚠️ 部分 | detail:页面暂时不可用（HTTP 403） |
| 3 | `ai2048` | 麻豆传媒AI | 0.1.1 | - | 4+4 | ⚠️ 部分 | home:接口返回的不是 JSON；search:接口返回的不是 JSON |
| 4 | `apple` | 小苹果 | 1.0.2 | 4 | 4+4 | ⚠️ 部分 | home:fetch failed；search:fetch failed；category:fetch failed |
| 5 | `auete.source` | Auete影视 | 1.0.1 | 6 | 25+25 | ⚠️ 部分 | search:Cannot read properties of |
| 6 | `av321.source` | 321AV | 1.0.1 | 3 | 8+8 | ⚠️ 部分 | playback:The operation was aborted |
| 7 | `av591.source` | 591AV | 1.0.1 | 24 | 13+13 | ✅ 全通 |  |
| 8 | `avjb` | AVJB | 1.0.2 | 8 | 8+8 | ✅ 全通 |  |
| 9 | `avtoday` | avtoday | 1.0.6 | - | 2+2 | ⚠️ 部分 | home:首页没有取到内容；search:站点搜索被 Cloudflare 人机验证拦截，暂 |
| 10 | `bfzy.source` | 暴风资源 | 1.0.4 | - | 27+27 | ✅ 全通 |  |
| 11 | `bl911` | 911爆料网 | 1.0.2 | 16 | 20+20 | ✅ 全通 |  |
| 12 | `cg91.source` | 91吃瓜 | 1.0.4 | - | 15+15 | ✅ 全通 |  |
| 13 | `chengguo.source` | 橙果短剧 | 1.0.3 | 6 | 14+14 | ✅ 全通 |  |
| 14 | `ck69.source` | 黄色仓库 | 1.0.0 | 5 | 8+8 | ✅ 全通 |  |
| 15 | `dbku.source` | 独播库 | 1.0.2 | 8 | 8+8 | ✅ 全通 |  |
| 16 | `dhvideo.source` | 豆花电影网 | 1.0.2 | 5 | 12+12 | ⚠️ 部分 | playback:这条线路取流失败（500），换一条线路试试 |
| 17 | `duobo` | 多播 duobo | 1.0.4 | 3 | 8+8 | ⚠️ 部分 | home:clearTimeout is not defin；search:clearTimeout is not defin；category:clearTimeout is not defin |
| 18 | `fanguo` | 西饭短剧 | 0.1.0 | 10 | 8+8 | ✅ 全通 |  |
| 19 | `gscenes` | 基色短剧 | 0.1.1 | - | 7+7 | ⚠️ 部分 | home:fetch failed |
| 20 | `hanime` | Hanime1 | 1.0.5 | - | 4+4 | ⚠️ 部分 | home:页面暂时不可用（HTTP 403）；search:页面暂时不可用（HTTP 403） |
| 21 | `hanime16.source` | H動漫 hanime16 | 1.0.2 | 2 | 9+9 | ⚠️ 部分 |  |
| 22 | `haose` | 好色TV | 1.0.3 | 3 | 10+10 | ✅ 全通 |  |
| 23 | `hdmoli` | hdmoli | 2.0.1 | 3 | 7+7 | ⚠️ 部分 | home:页面暂时不可用（HTTP 403）；search:页面暂时不可用（HTTP 403）；category:页面暂时不可用（HTTP 403） |
| 24 | `heiliao.source` | 黑料网 | 1.0.3 | - | 20+20 | ✅ 全通 |  |
| 25 | `hhkan.source` | 好好看 | 1.0.6 | 5 | 5+5 | ⚠️ 部分 | home:站点首页与频道都取不到；search:站点返回 850；category:站点返回 850 |
| 26 | `hkdoll` | 玩偶姐姐 | 1.0.6 | - | 4+4 | ⚠️ 部分 | playback:这部影片的播放节点连不上（站点下发的 CDN 域名 |
| 27 | `hl365.source` | 黑料不打烊 | 1.0.2 | - | 12+12 | ✅ 全通 |  |
| 28 | `hlws.source` | 51黑料 | 1.0.0 | 14 | 9+9 | ✅ 全通 |  |
| 29 | `huangguo` | 黄果短剧 | 1.1.4 | - | 21+21 | ⚠️ 部分 | home:The operation was aborted |
| 30 | `huangguo.source` | 黄果短剧 | 1.0.5 | - | 21+21 | ⚠️ 部分 | playback:播放参数无效 |
| 31 | `huangguoac` | 黄果漫剧 | 0.1.3 | 3 | 14+14 | ✅ 全通 |  |
| 32 | `huangpp` | 黄泡泡 | 0.2.1 | 4 | 13+13 | ⚠️ 部分 |  |
| 33 | `j18` | 18J.TV | 1.0.2 | 7 | 7+7 | ✅ 全通 |  |
| 34 | `jisu.source` | 极速追剧 | 1.0.1 | 4 | 35+35 | ✅ 全通 |  |
| 35 | `juzong.source` | 剧踪影院 | 1.0.1 | 4 | 12+12 | ⚠️ 部分 | home:The operation was aborted |
| 36 | `local.cxkjg` | 创享影视 | 0.1.1 | - | 2+2 | ⚠️ 部分 | home:The operation was aborted；search:The operation was aborted |
| 37 | `local.dapian` | 大片网 | 0.1.3 | 5 | 23+23 | ✅ 全通 |  |
| 38 | `local.kanju` | 看剧AI | 0.1.3 | - | 4+4 | ⚠️ 部分 | playback:站点请求失败（400） |
| 39 | `local.kanmovie` | 西瓜影视 | 0.1.2 | 8 | 5+5 | ⚠️ 部分 | home:fetch failed；category:fetch failed |
| 40 | `local.pianku` | 片库 | 0.1.2 | 4 | 2+2 | ⚠️ 部分 | home:来源返回 403；search:上游返回非 JSON；category:上游返回非 JSON |
| 41 | `local.ppnix` | PPnix | 0.1.1 | 2 | 17+17 | ✅ 全通 |  |
| 42 | `madou` | 麻豆社 | 1.0.3 | - | 3+3 | ✅ 全通 |  |
| 43 | `meiguo` | 美果 | 0.1.3 | - | 13+13 | ✅ 全通 |  |
| 44 | `miguo` | 米果 | 0.1.5 | - | 4+4 | ⚠️ 部分 | home:fetch failed；search:fetch failed |
| 45 | `mrds` | 每日大赛 | 1.0.3 | 20 | 21+21 | ✅ 全通 |  |
| 46 | `mwxk62` | KKAV | 1.0.5 | 2 | 18+18 | ⚠️ 部分 | home:无法解析 KKAV 当前可用域名（入口 https；search:无法解析 KKAV 当前可用域名（入口 https；category:无法解析 KKAV 当前可用域名（入口 https |
| 47 | `netflixgc.source` | 奈飞工厂 | 1.0.2 | 5 | 11+11 | ⚠️ 部分 | home:站点返回 403；search:站点返回 403；category:站点返回 403 |
| 48 | `ningguo` | 柠果 | 0.1.5 | - | 14+14 | ✅ 全通 |  |
| 49 | `porna91` | 91Porna | 1.0.5 | 12 | 13+13 | ✅ 全通 |  |
| 50 | `pornhub` | Pornhub | 1.0.3 | 5 | 10+10 | ✅ 全通 |  |
| 51 | `pornlulu` | 撸撸视频 Pornlulu | 1.0.2 | 15 | 12+12 | ⚠️ 部分 | search:安全验证未通过（HTTP 400） |
| 52 | `porny` | 91Porny（九色） | 1.0.2 | 14 | 6+6 | ⚠️ 部分 | home:页面暂时不可用（HTTP 403）；search:页面暂时不可用（HTTP 403）；category:页面暂时不可用（HTTP 403） |
| 53 | `rou` | Rou Video | 1.0.3 | - | 6+6 | ✅ 全通 |  |
| 54 | `tangxin` | 糖心Vlog | 1.0.2 | 1 | 4+4 | ✅ 全通 |  |
| 55 | `tangxin.vlog` | 糖心Vlog | 1.0.3 | - | 5+5 | ✅ 全通 |  |
| 56 | `taoguo` | 桃果 | 0.1.2 | - | 13+13 | ✅ 全通 |  |
| 57 | `wwgz` | 农民影视 | 1.0.4 | 7 | 4+4 | ⚠️ 部分 | home:fetch failed；search:fetch failed；category:fetch failed |
| 58 | `xhamster` | xHamster | 1.0.2 | 3 | 5+5 | ⚠️ 部分 | playback:未解析到播放地址（解密失败） |
| 59 | `xingya` | 星芽短剧 | 1.0.6 | 5 | 11+11 | ✅ 全通 |  |
| 60 | `xx9` | 主播视频 | 1.0.4 | - | 16+16 | ⚠️ 部分 | home:aesEcbEncrypt 未实现；search:aesEcbEncrypt 未实现 |
| 61 | `yingxi.source` | 影夕视频 | 1.0.2 | 5 | 14+14 | ✅ 全通 |  |
| 62 | `youguo` | 柚果 | 0.1.2 | - | 15+15 | ✅ 全通 |  |

> 实测只覆盖 `init / home / search / detail / playback / category`，每次运行都会受站点风控影响，结论有时效性。
