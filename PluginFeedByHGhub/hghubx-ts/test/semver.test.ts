import { test } from "node:test";
import assert from "node:assert/strict";
import { SemVer, compareVersions } from "../src/domain/semver.ts";

test("宽松解析各种版本写法", () => {
  assert.equal(SemVer.parse("1.0.4").toString(), "1.0.4");
  assert.equal(SemVer.parse("v2.3").toString(), "2.3");
  assert.equal(SemVer.parse("").toString(), "0");
  // 预发布标识没法比大小，按位置补 0 处理（长度参与比较，见下一个用例）
  assert.equal(SemVer.parse("1.0.0-beta.2").toString(), "1.0.0.0.2");
});

test("数字比较，而不是字符串比较", () => {
  assert.ok(compareVersions("1.0.10", "1.0.9") > 0);
  assert.ok(compareVersions("1.10.0", "1.9.9") > 0);
  assert.equal(compareVersions("1.1.0", "1.1"), 0);
  assert.ok(compareVersions("0.9", "1.0") < 0);
});

test("版本对象不可变", () => {
  const v = SemVer.parse("3.2.1");
  assert.throws(() => {
    (v as unknown as { parts: number[] }).parts.push(9);
  });
  assert.equal(v.toString(), "3.2.1");
});
