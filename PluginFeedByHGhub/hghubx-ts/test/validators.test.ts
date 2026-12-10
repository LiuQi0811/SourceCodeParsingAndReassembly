import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultPluginChain,
  FixtureValidator,
  NoImportValidator,
  ValidatorChain,
  type Validator,
} from "../src/infra/validators.ts";

const input = (code: string, fileName = "demo.js") => ({
  fileName,
  relPath: `repo/${fileName}`,
  code,
  bytes: Buffer.byteLength(code),
});

test("责任链短路：前面的规则拒绝后，后面的规则不再执行", () => {
  let secondCalled = false;
  const first: Validator = { name: "reject-all", check: () => ({ ok: false, why: "拦下了" }) };
  const second: Validator = {
    name: "should-not-run",
    check: () => {
      secondCalled = true;
      return { ok: true };
    },
  };
  const verdict = new ValidatorChain("test", [first, second]).check(input("x"));
  assert.equal(verdict.ok, false);
  assert.equal(verdict.why, "拦下了");
  assert.equal(secondCalled, false);
});

test("测试夹具被识别（.invalid 域名 / suite 文件名）", () => {
  const fixture = new FixtureValidator();
  assert.equal(fixture.check(input('fetch("https://a.fixture.invalid/x")')).ok, false);
  assert.equal(fixture.check(input("export const meta = {}", "endpoint-suite.js")).ok, false);
  assert.equal(fixture.check(input('fetch("https://real.example.com/x")')).ok, true);
});

test("含 import 的多文件插件被拒绝", () => {
  assert.equal(new NoImportValidator().check(input('import x from "./y.js";')).ok, false);
});

test("默认链：合格插件通过，缺 export default 的拒绝", () => {
  const chain = defaultPluginChain();
  const good = 'export const meta = { id: "a", name: "A" };\nexport default function (hg) { return {}; }';
  assert.equal(chain.check(input(good)).ok, true);
  const bad = 'export const meta = { id: "a" };';
  const verdict = chain.check(input(bad));
  assert.equal(verdict.ok, false);
  assert.match(String(verdict.why), /export default/);
});
