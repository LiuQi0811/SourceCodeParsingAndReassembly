#!/usr/bin/env node
// 把 HGhub 目录下所有仓库里的 HPP 1.0 插件收集到 plugins/（一名一文件，保留来源）。
//
// 用法：node tools/collect.mjs
// 产出：plugins/<仓库>__<文件名>.js  +  data/collected.json

import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PARENT = path.resolve(ROOT, "..");
const OUT = path.join(ROOT, "plugins");

const REPOS = [
  "hghub-plugin_2",
  "HGhub-Plugin",
  "hghub-plugins",
  "hghub-plugins_1",
  "hghub-plugins_2",
  "hghub-plugins_3",
  "HGhub-plugins_4",
  "huangguo-plugin",
  "hghub-plugin_1",
  "hghub-hongguo-plugins"
];

// 单文件插件判定：有 `export const meta`、有 `export default`、没有 import
function isSingleFilePlugin(code) {
  if (!/export\s+const\s+meta/.test(code)) return false;
  if (!/export\s+default/.test(code)) return false;
  if (/^\s*import\s/m.test(code)) return false;
  return true;
}

const picked = [];
const skipped = [];

function walk(dir, repo, depth = 0) {
  if (depth > 3) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walk(full, repo, depth + 1);
    } else if (e.name.endsWith(".js")) {
      const code = fs.readFileSync(full, "utf8");
      const rel = path.relative(PARENT, full);
      if (/\.test\.js$/.test(e.name) || /sim\.test/.test(e.name)) {
        skipped.push({ rel, why: "测试文件" });
        continue;
      }
      if (/^\s*import\s/m.test(code)) {
        skipped.push({ rel, why: "含 import，需要模块打包" });
        continue;
      }
      if (!isSingleFilePlugin(code)) {
        skipped.push({ rel, why: "不是 HPP 1.0 单文件插件" });
        continue;
      }
      picked.push({ full, rel, repo });
    }
  }
}

for (const repo of REPOS) {
  const dir = path.join(PARENT, repo);
  if (!fs.existsSync(dir)) {
    skipped.push({ rel: repo, why: "目录不存在" });
    continue;
  }
  walk(dir, repo);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const records = [];
for (const item of picked) {
  const base = path.basename(item.rel, ".js");
  const slug = `${item.repo}__${base}`.replace(/[^a-zA-Z0-9._-]/g, "-");
  const code = fs.readFileSync(item.full, "utf8");
  fs.writeFileSync(path.join(OUT, `${slug}.js`), code, "utf8");
  const id = (code.match(/export\s+const\s+meta\s*=\s*\{[\s\S]*?id:\s*["'`]([^"'`]+)["'`]/) || [])[1] || "";
  const version = (code.match(/export\s+const\s+meta\s*=\s*\{[\s\S]*?version:\s*["'`]([^"'`]+)["'`]/) || [])[1] || "";
  records.push({ slug, repo: item.repo, file: item.rel, id, version, bytes: code.length });
}

fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
fs.writeFileSync(
  path.join(ROOT, "data", "collected.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), picked: records, skipped }, null, 2) + "\n",
  "utf8"
);

const uniq = new Set(records.map((r) => r.id).filter(Boolean));
console.log(`收集插件文件 ${records.length} 个，唯一 id ${uniq.size} 个；跳过 ${skipped.length} 个`);
for (const repo of REPOS) {
  const n = records.filter((r) => r.repo === repo).length;
  if (n) console.log(`  ${repo.padEnd(24)} ${n}`);
}