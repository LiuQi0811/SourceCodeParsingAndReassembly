# 接口联调说明

## 环境
- 测试网关：`https://api.example.test/qq`
- 鉴权：`Authorization: Bearer <token>`，token 由登录接口下发

## 已对齐接口
| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/group/files` | GET | 拉群文件列表，支持 `convId` 与 `keyword` |
| `/group/files/upload` | POST | 分片上传，单文件上限 100MB |
| `/group/checkin` | POST | 提交签到，返回连续天数与今日名次 |

## 待对齐
- 文件预览签名 URL 的有效期（暂定 15 分钟）
- 断点续传的 chunk 大小（建议 5MB）
