#!/usr/bin/env node
// 把 sources/* 打包成 HGhubX 单文件成品（dist/*.json + 分享口令）。
//
// 用法：node tools/pack-all.mjs [--out dist]
//
// 单文件结构：{ schemaVersion, manifest{runtime.entry:"inline"}, code, updateUrls: [] }
// 分享口令：hghubx-src:// + gzip(JSON) 的 base64url

import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import zlib from "node:zlib";
import crypto from "node:crypto";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOURCES = path.join(ROOT, "sources");
const args = process.argv.slice(2);
const OUT = path.resolve(ROOT, args.includes("--out") ? args[args.indexOf("--out") + 1] : "dist");

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, "share"), { recursive: true });

const rows = [];
for (const name of fs.readdirSync(SOURCES).sort()) {
  const dir = path.join(SOURCES, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const code = fs.readFileSync(path.join(dir, "source.js"), "utf8");

  const pkg = {
    schemaVersion: 1,
    manifest: { ...manifest, runtime: { kind: "sha256d", entry: "inline", hash: "" } },
    code,
    updateUrls: []
  };
  pkg.manifest.runtime = { kind: "quickjs", entry: "inline" };
  delete pkg.manifest.runtime.hash;

  const json = `${JSON.stringify(pkg, null, 2)}\n`;
  const base = `${manifest.id}-v${manifest.version}`;
  fs.writeFileSync(path.join(OUT, `${base}.json`), json, "utf8");
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(pkg), "utf8"), { level: zlib.constants.Z_BEST_COMPRESSION });
  const share = `hghubx-src://${gz.toString("base64url")}`;
  fs.writeFileSync(path.join(OUT, "share", `${base}.share.txt`), `${share}\n`, "utf8");

  rows.push({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    bytes: Buffer.byteLength(json),
    codeBytes: Buffer.byteLength(code),
    sha256: crypto.createHash("sha256").update(code, "utf8").digest("hex").slice(0, 12),
    channels: (manifest.catalog?.channels || []).length,
    origins: manifest.network.origins.length,
    mediaOrigins: manifest.network.mediaOrigins.length
  });
}

fs.writeFileSync(path.join(OUT, "_index.json"), JSON.stringify(rows, null, 2) + "\n", "utf8");
const total = rows.reduce((s, r) => s + r.bytes, 0);
console.log(`打包 ${rows.length} 个成品 → ${path.relative(ROOT, OUT)}（合计 ${(total / 1024).toFixed(0)} KB）`);
const big = rows.filter((r) => r.bytes > 300 * 1024);
if (big.length) console.log(`  体积偏大：${big.map((r) => `${r.id}:${(r.bytes / 1024).toFixed(0)}KB`).join(", ")}`);