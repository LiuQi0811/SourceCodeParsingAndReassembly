#!/usr/bin/env node
// 把 dist/*.json（单源包）合成一个 HGhubX 多源分享包：bundleVersion:1
//
// 用法：node tools/pack-bundle.mjs [--name hghubx-all]
// 产出：bundle/<name>.json          ← 导入用的一整个 JSON（可由 HTTPS 链接直取）
//       bundle/<name>.share.txt     ← 对应的 hghubx-bundle:// 分享口令
//       bundle/<name>.index.json    ← 清单（id/名称/版本/域名数），给人看

import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const args = process.argv.slice(2);
const NAME = args.includes("--name") ? args[args.indexOf("--name") + 1] : "hghubx-all";
const OUT = path.join(ROOT, "bundle");

fs.mkdirSync(OUT, { recursive: true });

const files = fs.readdirSync(DIST).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
const sources = [];
const index = [];

for (const f of files) {
  const pkg = JSON.parse(fs.readFileSync(path.join(DIST, f), "utf8"));
  if (!pkg.manifest || !pkg.code) continue;
  sources.push(pkg);
  index.push({
    id: pkg.manifest.id,
    name: pkg.manifest.name,
    version: pkg.manifest.version,
    origins: (pkg.manifest.network && pkg.manifest.network.origins || []).length,
    mediaOrigins: (pkg.manifest.network && pkg.manifest.network.mediaOrigins || []).length,
    bytes: pkg.code.length
  });
}

sources.sort((a, b) => String(a.manifest.id).localeCompare(String(b.manifest.id)));
index.sort((a, b) => String(a.id).localeCompare(String(b.id)));

const bundle = { bundleVersion: 1, sources };
const raw = JSON.stringify(bundle);
fs.writeFileSync(path.join(OUT, `${NAME}.json`), raw, "utf8");

const gz = zlib.gzipSync(Buffer.from(raw, "utf8"), { level: zlib.constants.Z_BEST_COMPRESSION });
const share = `hghubx-bundle://${gz.toString("base64url")}`;
fs.writeFileSync(path.join(OUT, `${NAME}.share.txt`), `${share}\n`, "utf8");
fs.writeFileSync(
  path.join(OUT, `${NAME}.index.json`),
  JSON.stringify({ generatedAt: new Date().toISOString(), count: sources.length, sources: index }, null, 2) + "\n",
  "utf8"
);

const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
console.log(`合并 ${sources.length} 个源`);
console.log(`  bundle/${NAME}.json       ${mb(Buffer.byteLength(raw))}`);
console.log(`  bundle/${NAME}.share.txt  ${mb(Buffer.byteLength(share))}`);
console.log(`  bundle/${NAME}.index.json 清单`);