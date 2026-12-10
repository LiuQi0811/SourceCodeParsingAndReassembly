#!/usr/bin/env node
// 生成一个原生 HGhub（HPP 1.0）插件仓库：hghub-bundle/
//   hghub-bundle/manifest.json  ← HGhub 里"导入插件列表"用这个
//   hghub-bundle/plugins/<id>.js
//
// 用的是 data/dedupe.json 里选中的那 128 个原始插件文件（未做任何改写），
// 和 HGhubX 那边的 bundle 一一对应，同一个 id 两边版本一致。
//
// 用法：node tools/pack-hghub.mjs

import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PLUGINS = path.join(ROOT, "plugins");
const OUT = path.join(ROOT, "hghub-bundle");
const OUT_PLUGINS = path.join(OUT, "plugins");

const dedupe = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "dedupe.json"), "utf8"));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT_PLUGINS, { recursive: true });

const TMP = path.join(ROOT, ".hghub-check");
fs.mkdirSync(TMP, { recursive: true });

const entries = [];
const broken = [];

for (const item of dedupe.kept) {
  const src = path.join(PLUGINS, `${item.from}.js`);
  if (!fs.existsSync(src)) {
    broken.push({ id: item.id, why: `源文件缺失 ${item.from}.js` });
    continue;
  }
  const code = fs.readFileSync(src, "utf8");

  // 语法自检：复制成 .mjs 用 node --check 验证 ESM
  const probe = path.join(TMP, `${item.id.replace(/[^a-z0-9._-]/gi, "-")}.mjs`);
  fs.writeFileSync(probe, code, "utf8");
  const r = spawnSync(process.execPath, ["--check", probe], { encoding: "utf8" });
  if (r.status !== 0) {
    broken.push({ id: item.id, why: (r.stderr || "").split("\n").slice(0, 2).join(" ").trim() });
    continue;
  }

  const name = (code.match(/export\s+const\s+meta\s*=\s*\{[\s\S]*?name:\s*["'`]([^"'`]+)["'`]/) || [])[1] || item.id;
  const description = (code.match(/export\s+const\s+meta\s*=\s*\{[\s\S]*?description:\s*["'`]([^"'`]+)["'`]/) || [])[1] || "";

  const file = `${item.id}.js`;
  fs.writeFileSync(path.join(OUT_PLUGINS, file), code, "utf8");
  entries.push({
    id: item.id,
    name,
    version: item.version,
    ...(description ? { description } : {}),
    url: `plugins/${file}`
  });
}

entries.sort((a, b) => a.id.localeCompare(b.id));

const manifest = {
  name: "HGhub 插件合集（128 源）",
  description: "由 PluginFeedByHGhub 下各仓库插件去重合并而成；同一批源另提供 HGhubX v1 版本的 bundle/hghubx-all.json",
  plugins: entries
};
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
fs.rmSync(TMP, { recursive: true, force: true });

console.log(`HGhub 插件仓库：${entries.length} 个插件 → hghub-bundle/`);
if (broken.length) {
  console.log(`跳过 ${broken.length} 个：`);
  for (const b of broken.slice(0, 8)) console.log(`  ${b.id}: ${b.why}`);
}
console.log(`  manifest.json ${(fs.statSync(path.join(OUT, "manifest.json")).size / 1024).toFixed(0)} KB`);