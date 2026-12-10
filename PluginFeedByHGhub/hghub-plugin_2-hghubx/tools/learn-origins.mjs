#!/usr/bin/env node
// 从官方 verify 的报错里"学"域名：报「未声明在 manifest.network.origins/mediaOrigins」时，
// 把该域名补进 data/origins-overrides.json（同时进 origins 与 mediaOrigins），再重跑 convert。
//
// 用法：
//   node tools/learn-origins.mjs                 # 只处理上次 verify 失败的源
//   node tools/learn-origins.mjs --all           # 所有源
//   node tools/learn-origins.mjs --only a,b --rounds 2

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOURCES = path.join(ROOT, "sources");
const OVERRIDE_FILE = path.join(ROOT, "data", "origins-overrides.json");
const VERIFY = process.env.HGHUBX_VERIFY || "/tmp/HGhubX/scripts/verify-source.mjs";

const args = process.argv.slice(2);
const getArg = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const only = getArg("--only", "");
const all = args.includes("--all");
const concurrency = Math.max(1, Number(getArg("--concurrency", 3)));
const rounds = Math.max(1, Number(getArg("--rounds", 2)));

const TLDS3 = new Set(["com.cn", "net.cn", "org.cn", "gov.cn", "co.uk", "org.uk", "co.jp", "com.tw", "com.hk", "co.kr", "com.au", "co.nz"]);
const registrable = (host) => {
  const parts = String(host).toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const last2 = parts.slice(-2).join(".");
  return TLDS3.has(last2) ? parts.slice(-3).join(".") : last2;
};
const isIp = (h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);

const overrides = fs.existsSync(OVERRIDE_FILE) ? JSON.parse(fs.readFileSync(OVERRIDE_FILE, "utf8")) : {};

function targets() {
  let ids;
  if (only) ids = only.split(",").map((s) => s.trim()).filter(Boolean);
  else if (all) ids = fs.readdirSync(SOURCES).filter((n) => !n.startsWith("_"));
  else if (fs.existsSync("/tmp/verify-batch.json")) {
    const last = JSON.parse(fs.readFileSync("/tmp/verify-batch.json", "utf8"));
    ids = Object.entries(last).filter(([, v]) => v.code !== 0).map(([k]) => k);
  } else ids = fs.readdirSync(SOURCES).filter((n) => !n.startsWith("_"));
  return ids.filter((id) => fs.existsSync(path.join(SOURCES, id, "manifest.json")));
}

function verifyOne(id) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [VERIFY, path.join(SOURCES, id), "--skip-extended"]);
    let buf = "";
    p.stdout.on("data", (d) => (buf += d));
    p.stderr.on("data", (d) => (buf += d));
    p.on("close", (code) => resolve({ id, code, buf }));
  });
}

function learn(id, text) {
  const re = /未声明在 manifest\.network\.(?:mediaOrigins|origins)[：:]\s*(https?:\/\/[^\s，,；;）)]+)/g;
  const found = new Set();
  let m;
  while ((m = re.exec(text))) found.add(m[1]);
  if (!found.size) return 0;
  const entry = (overrides[id] = overrides[id] || { origins: [], mediaOrigins: [] });
  entry.origins = entry.origins || [];
  entry.mediaOrigins = entry.mediaOrigins || [];
  let added = 0;
  for (const raw of found) {
    let u;
    try { u = new URL(raw); } catch { continue; }
    const origin = `https://${u.host}`;
    const list = [origin];
    const host = u.hostname;
    if (!isIp(host) && host.split(".").length >= 3) {
      const wildcard = `https://*.${registrable(host)}`;
      if (wildcard.split(".").pop().length >= 2) list.push(wildcard);
    }
    for (const o of list) {
      for (const key of ["origins", "mediaOrigins"]) {
        if (!entry[key].includes(o) && entry[key].length < 64) {
          entry[key].push(o);
          added += 1;
        }
      }
    }
    console.log(`    + ${id} ${origin}`);
  }
  return added;
}

let totalAdded = 0;
for (let round = 1; round <= rounds; round++) {
  const ids = targets();
  console.log(`\n== 第 ${round} 轮：检查 ${ids.length} 个源 ==`);
  const queue = [...ids];
  let changed = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (queue.length) {
      const id = queue.shift();
      const { buf } = await verifyOne(id);
      changed += learn(id, buf);
    }
  });
  await Promise.all(workers);
  totalAdded += changed;
  fs.writeFileSync(OVERRIDE_FILE, JSON.stringify(overrides, null, 2) + "\n", "utf8");
  console.log(`  本轮新增域名条目：${changed}`);
  if (!changed) break;
}

console.log(`\n共新增 ${totalAdded} 条域名。下一步：node tools/convert.mjs && node tools/pack-all.mjs`);