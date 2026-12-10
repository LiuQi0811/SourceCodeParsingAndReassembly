/**
 * live 验证器的纯函数测试（不联网）
 *
 * 只测"解释官方输出"这一段：解析结构化片段、归因分桶。
 * 真正联网的部分靠 `npm run live` 跑，不适合放进单测。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, parseChecks } from "../src/tools/live-verify.ts";

const PASS_OUTPUT = `{
  "sourceId": "4kav",
  "version": "1.0.4",
  "checks": {
    "home": { "count": 60 },
    "search": { "hits": 42 },
    "playbackProbe": { "ok": true, "stage": "segment", "status": 206 }
  }
}`;

test("parseChecks 抽出版本、首页条数、搜索命中、播放阶段", () => {
  const r = parseChecks(PASS_OUTPUT);
  assert.equal(r.version, "1.0.4");
  assert.equal(r.home, 60);
  assert.equal(r.search, 42);
  assert.equal(r.playback, "segment 206");
});

test("parseChecks 在日志混杂时仍能定位 JSON 段", () => {
  const noisy = `正在检查...\n${PASS_OUTPUT}\n完成\n`;
  assert.equal(parseChecks(noisy).home, 60);
});

test("parseChecks 遇到无 JSON 的输出返回全空，不抛异常", () => {
  const r = parseChecks("✗ 全部失败\n");
  assert.deepEqual(r, { home: null, search: null, playback: null, version: null });
});

test("classify 优先取官方「原因：」并归到会员墙", () => {
  const out = `[FAIL] 验收失败\n原因：该新片仅限登录用户观看，请到插件账号登录`;
  const { reason, message } = classify(out);
  assert.equal(reason, "需登录/会员墙");
  assert.match(message, /仅限登录用户观看/);
});

test("classify 认得传输层错误", () => {
  assert.equal(classify("Error: connect ECONNREFUSED 127.0.0.1:443").reason, "连接被拒绝");
  assert.equal(classify("getaddrinfo ENOTFOUND nope.invalid").reason, "域名解析失败");
});

test("classify 把裸 403 归到风控", () => {
  assert.match(classify("HTTP 403 Forbidden").reason, /403/);
});

test("classify 无法识别时退化为未知原因，且不乱编", () => {
  assert.equal(classify("").reason, "未知原因");
});