#!/usr/bin/env node
// 真联网观察每个源的请求域名，补齐 manifest 的网络白名单。
// 产出：data/origins-overrides.json（convert.mjs 会自动合并）+ data/live-report.json
//
// 用法：
//   node tools/enrich-origins.mjs [--limit N] [--only id1,id2] [--concurrency 4] [--timeout 60000]

import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { runSource, isMediaUrl } from "./live-harness.mjs";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOURCES = path.join(ROOT, "sources");
const DATA = path.join(ROOT, "data");

const args = process.argv.slice(2);
const getArg = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt);
const limit = Number(getArg("--limit", 0));
const only = getArg("--only", "");
const concurrency = Math.max(1, Number(getArg("--concurrency", 4)));
const perSourceTimeout = Math.max(15000, Number(getArg("--timeout", 60000)));

const TLDS3 = new Set(["com.cn", "net.cn", "org.cn", "gov.cn", "co.uk", "org.uk", "co.jp", "com.tw", "com.hk", "co.kr", "com.au", "co.nz"]);
function registrable(host) {
  const parts = String(host).toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const last2 = parts.slice(-2).join(".");
  return TLDS3.has(last2) ? parts.slice(-3).join(".") : last2;
}

const overrideFile = path.join(DATA, "origins-overrides.json");
const reportFile = path.join(DATA, "live-report.json");
fs.mkdirSync(DATA, { recursive: true });
const overrides = fs.existsSync(overrideFile) ? JSON.parse(fs.readFileSync(overrideFile, "utf8")) : {};
const liveReport = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, "utf8")) : {};

let dirs = fs.readdirSync(SOURCES).filter((n) => !n.startsWith("_")).map((n) => path.join(SOURCES, n));
if (only) {
  const wanted = new Set(only.split(",").map((s) => s.trim()));
  dirs = dirs.filter((d) => wanted.has(path.basename(d)));
}
if (limit) dirs = dirs.slice(0, limit);

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} 超时 ${ms}ms`)), ms))
  ]);
}

const merge = (base, extra) => {
  const out = [];
  const seen = new Set();
  for (const v of [...(base || []), ...(extra || [])]) {
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
};

async function processOne(dir) {
  const id = path.basename(dir);
  const started = Date.now();
  let result;
  try {
    result = await withTimeout(
      runSource(dir, {
        allowAll: true,
        log: () => {},
        steps: ["init", "home", "search", "detail", "playback", "category"]
      }),
      perSourceTimeout,
      id
    );
  } catch (err) {
    liveReport[id] = { ...(liveReport[id] || {}), checkedAt: new Date().toISOString(), ok: false, note: String(err.message).slice(0, 160) };
    return { id, ok: false, note: err.message };
  }

  const origins = [];
  const mediaOrigins = [];
  for (const item of result.observed) {
    let o;
    try { o = new URL(item.url).origin; } catch { continue; }
    if (!/^https:\/\//.test(o)) continue;
    const target = isMediaUrl(item.finalUrl || item.url) ? mediaOrigins : origins;
    if (!target.includes(o)) target.push(o);
    const host = new URL(o).hostname;
    if (host.split(".").length >= 3) {
      const wildcard = `https://*.${registrable(host)}`;
      if (!target.includes(wildcard)) target.push(wildcard);
    }
  }

  // 封面/播放地址不会被 http 请求"观察到"（图片不在 host.fetch 链路里），
  // 所以额外扫一遍返回数据中的所有绝对 URL，把域名并入白名单。
  const payloadUrls = [];
  (function walk(v, depth) {
    if (v == null || depth > 6) return;
    if (typeof v === "string") {
      if (/^https?:\/\//i.test(v)) payloadUrls.push(v);
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    if (typeof v === "object") for (const k of Object.keys(v)) walk(v[k], depth + 1);
  })(result.results.map((r) => r.value), 0);
  for (const u of payloadUrls) {
    let o;
    try { o = new URL(u).origin; } catch { continue; }
    if (!/^https:\/\//.test(o)) continue;
    const host = new URL(o).hostname;
    for (const target of [origins, mediaOrigins]) {
      if (!target.includes(o)) target.push(o);
      if (host.split(".").length >= 3) {
        const wildcard = `https://*.${registrable(host)}`;
        if (!target.includes(wildcard)) target.push(wildcard);
      }
    }
  }

  const prev = overrides[id] || {};
  overrides[id] = {
    origins: merge(prev.origins, origins).slice(0, 64),
    mediaOrigins: merge(prev.mediaOrigins, mediaOrigins).slice(0, 64)
  };

  const summary = {};
  for (const r of result.results) {
    summary[r.label] = r.ok
      ? (r.value?.items ? `ok:${r.value.items.length}` : r.value?.episodes ? `ok:${r.value.episodes.length}ep` : "ok")
      : `fail:${String(r.error?.message || r.error).slice(0, 80)}`;
  }
  liveReport[id] = {
    checkedAt: new Date().toISOString(),
    ok: result.results.every((r) => r.ok),
    steps: summary,
    requests: result.observed.length,
    ms: Date.now() - started
  };
  return { id, ok: true, origins: origins.length, media: mediaOrigins.length, ms: Date.now() - started };
}

const queue = [...dirs];
let done = 0;
const workers = Array.from({ length: concurrency }, async () => {
  while (queue.length) {
    const dir = queue.shift();
    const r = await processOne(dir);
    done += 1;
    const flag = r.ok ? "✓" : "✗";
    console.log(`  ${flag} [${done}/${dirs.length}] ${r.id.padEnd(22)} +api:${r.origins ?? "-"} +media:${r.media ?? "-"} ${r.ms ? r.ms + "ms" : (r.note || "")}`);
  }
});

await Promise.all(workers);
fs.writeFileSync(overrideFile, JSON.stringify(overrides, null, 2) + "\n", "utf8");
fs.writeFileSync(reportFile, JSON.stringify(liveReport, null, 2) + "\n", "utf8");
const okCount = Object.values(liveReport).filter((x) => x.ok).length;
console.log(`\n联网观察完成：${okCount}/${Object.keys(liveReport).length} 个源可用；白名单已写入 data/origins-overrides.json`);