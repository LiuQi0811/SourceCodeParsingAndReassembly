#!/usr/bin/env node
// 把 plugins/*.js 逐个转换，按 id 去重（同 id 保留版本最高的），产出 sources/<id>/。
//
// 用法：node tools/build-all.mjs [--only id1,id2]
// 产出：sources/<id>/{manifest.json,source.js} + data/dedupe.json

import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PLUGINS = path.join(ROOT, "plugins");
const STAGING = path.join(ROOT, ".staging");
const SOURCES = path.join(ROOT, "sources");
const CONVERT = path.join(__dirname, "convert.mjs");

const args = process.argv.slice(2);
const only = args.includes("--only") ? new Set(args[args.indexOf("--only") + 1].split(",")) : null;

const cmpVersion = (a, b) => {
  const pa = String(a || "0").split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "0").split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
};

fs.rmSync(STAGING, { recursive: true, force: true });
fs.mkdirSync(STAGING, { recursive: true });
fs.rmSync(SOURCES, { recursive: true, force: true });
fs.mkdirSync(SOURCES, { recursive: true });

const files = fs.readdirSync(PLUGINS).filter((f) => f.endsWith(".js")).sort();
const built = [];
const failed = [];
let i = 0;

for (const file of files) {
  i += 1;
  const slug = file.replace(/\.js$/, "");
  const tmp = path.join(STAGING, "in", slug);
  fs.mkdirSync(path.join(tmp, "plugins"), { recursive: true });
  fs.copyFileSync(path.join(PLUGINS, file), path.join(tmp, "plugins", file));
  const out = path.join(STAGING, "out", slug);
  const r = spawnSync(process.execPath, [CONVERT, tmp, out], { encoding: "utf8" });
  if (r.status !== 0) {
    failed.push({ slug, why: (r.stderr || r.stdout || "").trim().split("\n").slice(-1)[0] });
    continue;
  }
  for (const id of fs.readdirSync(out)) {
    const dir = path.join(out, id);
    const mf = path.join(dir, "manifest.json");
    if (!fs.existsSync(mf)) continue;
    const manifest = JSON.parse(fs.readFileSync(mf, "utf8"));
    built.push({
      id: manifest.id,
      version: manifest.version,
      slug,
      dir,
      bytes: fs.statSync(path.join(dir, "source.js")).size
    });
  }
  if (i % 25 === 0) process.stdout.write(`  ...${i}/${files.length}\n`);
}

// 按 id 去重：版本高优先，同版本体积大优先
const best = new Map();
for (const b of built) {
  const cur = best.get(b.id);
  if (!cur) {
    best.set(b.id, b);
    continue;
  }
  const v = cmpVersion(b.version, cur.version);
  if (v > 0 || (v === 0 && b.bytes > cur.bytes)) best.set(b.id, b);
}

for (const [id, b] of best) {
  if (only && !only.has(id)) continue;
  const dst = path.join(SOURCES, id);
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(b.dir, dst, { recursive: true });
}

const report = {
  generatedAt: new Date().toISOString(),
  pluginFiles: files.length,
  built: built.length,
  uniqueIds: best.size,
  kept: [...best.values()].map((b) => ({ id: b.id, version: b.version, from: b.slug })),
  dropped: built.filter((b) => best.get(b.id) !== b).map((b) => ({ id: b.id, version: b.version, from: b.slug, keptVersion: best.get(b.id).version })),
  failed
};
fs.writeFileSync(path.join(ROOT, "data", "dedupe.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
fs.rmSync(STAGING, { recursive: true, force: true });

console.log(`转换 ${files.length} 个文件 → ${built.length} 个成品，去重后 ${best.size} 个源`);
if (failed.length) {
  console.log(`失败 ${failed.length} 个：`);
  for (const f of failed.slice(0, 8)) console.log(`  ${f.slug}: ${f.why}`);
}