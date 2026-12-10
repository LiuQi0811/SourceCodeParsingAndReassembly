import { test } from "node:test";
import assert from "node:assert/strict";
import { BundleBuilder, SourcePackageFactory } from "../src/builders/bundle-builder.ts";
import type { SourceManifest, SourcePackage } from "../src/domain/types.ts";

const manifest = (id: string, version: string): SourceManifest => ({
  schemaVersion: 1,
  id,
  name: id.toUpperCase(),
  version,
  runtime: { kind: "sha256d", entry: "inline", hash: "abc" },
  network: { origins: ["https://a.com"], mediaOrigins: ["https://m.com"], publishOrigins: [] },
});

const pkg = (id: string, version: string): SourcePackage =>
  new SourcePackageFactory().create(manifest(id, version), `// ${id}`);

test("工厂把 runtime 归一化成 quickjs + inline，并删掉 hash", () => {
  const created = pkg("a", "1.0.0");
  assert.deepEqual(created.manifest.runtime, { kind: "quickjs", entry: "inline" });
  assert.equal(created.updateUrls.length, 0);
});

test("按 id 排序 + 去重（保留先加入的那个）", () => {
  const built = new BundleBuilder()
    .add(pkg("b", "1.0.0"))
    .add(pkg("a", "2.0.0"))
    .add(pkg("a", "1.0.0"))
    .dedupeById()
    .build();
  assert.deepEqual(built.bundle.sources.map((s) => s.manifest.id), ["a", "b"]);
  assert.equal(built.bundle.sources[0].manifest.version, "2.0.0");
});

test("bundleVersion 固定为 1，分享口令前缀正确，索引与源一一对应", () => {
  const built = new BundleBuilder().add(pkg("x", "1")).build();
  assert.equal(built.bundle.bundleVersion, 1);
  assert.ok(built.shareToken.startsWith("hghubx-bundle://"));
  assert.equal(built.index.length, built.bundle.sources.length);
  assert.equal(built.index[0].origins, 1);
  assert.equal(JSON.parse(built.raw).sources.length, 1);
});

test("单源分享口令前缀是 hghubx-src://", () => {
  assert.ok(BundleBuilder.singleShareToken(pkg("y", "1")).startsWith("hghubx-src://"));
});
