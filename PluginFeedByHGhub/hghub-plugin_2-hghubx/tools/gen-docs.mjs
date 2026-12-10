#!/usr/bin/env node
// 生成 SOURCES.md（源清单 + 联网实测状态）与 dist/_index.json 之外的统计信息。
import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOURCES = path.join(ROOT, "sources");
const liveFile = path.join(ROOT, "data", "live-report.json");
const live = fs.existsSync(liveFile) ? JSON.parse(fs.readFileSync(liveFile, "utf8")) : {};

const rows = [];
for (const name of fs.readdirSync(SOURCES).sort()) {
  const dir = path.join(SOURCES, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const l = live[m.id];
  let status = "—";
  if (l) status = l.ok ? "✅ 全通" : "⚠️ 部分";
  const failed = l && !l.ok
    ? Object.entries(l.steps || {}).filter(([, v]) => String(v).startsWith("fail")).map(([k, v]) => `${k}:${String(v).slice(5, 30)}`).join("；")
    : "";
  rows.push({
    id: m.id,
    name: m.name,
    version: m.version,
    channels: (m.catalog?.channels || []).length,
    origins: m.network.origins.length,
    media: m.network.mediaOrigins.length,
    status,
    failed
  });
}

const pass = rows.filter((r) => r.status === "✅ 全通").length;
const partial = rows.filter((r) => r.status === "⚠️ 部分").length;
const untested = rows.filter((r) => r.status === "—").length;

const lines = [];
lines.push("# 源清单");
lines.push("");
lines.push(`共 **${rows.length}** 个源。联网实测：全通 ${pass} 个，部分可用 ${partial} 个，未实测 ${untested} 个（站点宕机、风控或地域限制会直接体现在这里，与代码转换无关）。`);
lines.push("");
lines.push("| # | ID | 名称 | 版本 | 分类 | 域名白名单 | 实测 | 失败环节 |");
lines.push("|---|---|---|---|---|---|---|---|");
rows.forEach((r, i) => {
  lines.push(`| ${i + 1} | \`${r.id}\` | ${r.name.replace(/\|/g, "/")} | ${r.version} | ${r.channels || "-"} | ${r.origins}+${r.media} | ${r.status} | ${r.failed.replace(/\|/g, "/")} |`);
});
lines.push("");
lines.push("> 实测只覆盖 `init / home / search / detail / playback / category`，每次运行都会受站点风控影响，结论有时效性。");
fs.writeFileSync(path.join(ROOT, "SOURCES.md"), lines.join("\n") + "\n", "utf8");
console.log(`SOURCES.md 已更新：${rows.length} 个源（全通 ${pass} / 部分 ${partial} / 未测 ${untested}）`);