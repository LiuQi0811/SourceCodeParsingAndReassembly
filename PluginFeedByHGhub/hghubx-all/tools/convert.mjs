#!/usr/bin/env node
// 把 HPP 1.0（HGhub）插件仓库转换为 HGhubX v1 视频源目录。
//
// 用法：
//   node tools/convert.mjs [源仓库路径] [输出目录]
// 默认：源仓库 = ../hghub-plugin_2，输出 = ./sources
//
// 产物：<out>/<id>/manifest.json + <out>/<id>/source.js

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import url from "node:url";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.resolve(process.argv[2] || path.join(ROOT, "..", "hghub-plugin_2"));
const OUT_DIR = path.resolve(process.argv[3] || path.join(ROOT, "sources"));

const RUNTIME = fs.readFileSync(path.join(__dirname, "runtime.js"), "utf8");
const ADAPTER = fs.readFileSync(path.join(__dirname, "adapter.js"), "utf8");

/* ------------------------- 1. 读入旧插件并改写导出 ------------------------- */

function transformLegacy(code) {
  let metaHits = 0;
  let out = code.replace(/export\s+const\s+meta\s*=/g, () => { metaHits += 1; return "var meta ="; });
  // export default function (hg) {...} / export default hg => {...}
  out = out.replace(/export\s+default\s+/g, "var __factory = ");
  if (metaHits !== 1) throw new Error(`meta 导出命中 ${metaHits} 次`);
  if (!/var __factory/.test(out)) throw new Error("未找到 export default 工厂");
  return out;
}

/* --------------------- 1b. 静态扫描：规避 QuickJS 禁用 API --------------------- */

// 把字符串/注释/正则字面量的内容替换成空格（长度不变），便于按偏移量定位真实代码。
// 模板字符串里的 ${...} 仍按代码处理。
function maskCode(code) {
  const out = code.split("");
  const n = code.length;
  const blank = (a, b) => { for (let k = a; k < b && k < n; k += 1) if (out[k] !== "\n") out[k] = " "; };
  const tplStack = [];
  let mode = "code";
  let braceDepth = 0;
  let prevSignificant = "";
  let i = 0;
  while (i < n) {
    const ch = code[i];
    const nx = code[i + 1];
    if (mode === "line") {
      if (ch === "\n") { mode = "code"; i += 1; continue; }
      if (ch !== "\n") out[i] = " ";
      i += 1;
      continue;
    }
    if (mode === "block") {
      if (ch === "*" && nx === "/") { blank(i, i + 2); i += 2; mode = "code"; continue; }
      if (ch !== "\n") out[i] = " ";
      i += 1;
      continue;
    }
    if (mode === "sq" || mode === "dq") {
      const quote = mode === "sq" ? "'" : '"';
      if (ch === "\\") { blank(i, i + 2); i += 2; continue; }
      if (ch === quote) { i += 1; mode = "code"; prevSignificant = quote; continue; }
      if (ch !== "\n") out[i] = " ";
      i += 1;
      continue;
    }
    if (mode === "tpl") {
      if (ch === "\\") { blank(i, i + 2); i += 2; continue; }
      if (ch === "`") { i += 1; mode = "code"; prevSignificant = "`"; continue; }
      if (ch === "$" && nx === "{") {
        tplStack.push(braceDepth);
        braceDepth = 0;
        i += 2;
        mode = "code";
        continue;
      }
      if (ch !== "\n") out[i] = " ";
      i += 1;
      continue;
    }
    if (mode === "regex") {
      if (ch === "\\") { blank(i, i + 2); i += 2; continue; }
      if (ch === "[") {
        blank(i, i + 1);
        i += 1;
        while (i < n && code[i] !== "]") {
          if (code[i] === "\\") { blank(i, i + 2); i += 2; continue; }
          blank(i, i + 1);
          i += 1;
        }
        continue;
      }
      if (ch === "/") { i += 1; while (i < n && /[a-z]/i.test(code[i])) i += 1; mode = "code"; prevSignificant = "/"; continue; }
      blank(i, i + 1);
      i += 1;
      continue;
    }

    // ---- code 模式 ----
    if (ch === "/" && nx === "/") { blank(i, i + 2); i += 2; mode = "line"; continue; }
    if (ch === "/" && nx === "*") { blank(i, i + 2); i += 2; mode = "block"; continue; }
    if (ch === "'") { mode = "sq"; i += 1; continue; }
    if (ch === '"') { mode = "dq"; i += 1; continue; }
    if (ch === "`") { mode = "tpl"; i += 1; continue; }
    if (ch === "/") {
      const isRegex = !prevSignificant || "(,=:[!&|?{};+-*%<>~^".includes(prevSignificant);
      if (isRegex) { mode = "regex"; i += 1; continue; }
    }
    if (ch === "{") braceDepth += 1;
    if (ch === "}") {
      if (braceDepth === 0 && tplStack.length) {
        braceDepth = tplStack.pop();
        i += 1;
        mode = "tpl";
        continue;
      }
      braceDepth -= 1;
    }
    if (!/\s/.test(ch)) prevSignificant = ch;
    i += 1;
  }
  return out.join("");
}

// name 用于报告；anchor 指向需要插 "__" 的标识符位置
const REWRITES = [
  { name: "new URL()", re: /\bnew\s+URL\s*\(/g, identAt: (m) => m.index + /^new\s+/.exec(m[0])[0].length },
  { name: "new URLSearchParams()", re: /\bnew\s+URLSearchParams\s*\(/g, identAt: (m) => m.index + /^new\s+/.exec(m[0])[0].length },
  { name: "new TextEncoder/Decoder()", re: /\bnew\s+Text(?:Encoder|Decoder)\s*\(/g, identAt: (m) => m.index + /^new\s+/.exec(m[0])[0].length },
  { name: "new AbortController()", re: /\bnew\s+AbortController\s*\(/g, identAt: (m) => m.index + /^new\s+/.exec(m[0])[0].length },
  { name: "new DOMParser()", re: /\bnew\s+DOMParser\s*\(/g, identAt: (m) => m.index + /^new\s+/.exec(m[0])[0].length },
  { name: "atob()", re: /(?<![\w.$])atob\s*\(/g, identAt: (m) => m.index },
  { name: "btoa()", re: /(?<![\w.$])btoa\s*\(/g, identAt: (m) => m.index },
  { name: "setTimeout/setInterval", re: /(?<![\w.$])set(?:Timeout|Interval)\s*\(/g, identAt: (m) => m.index },
  { name: "console.*", re: /(?<![\w.$])console\s*\./g, identAt: (m) => m.index },
  { name: "window/document", re: /(?<![\w.$])(?:window|document)\s*\./g, identAt: (m) => m.index },
  { name: "XMLHttpRequest", re: /(?<![\w.$])XMLHttpRequest\b/g, identAt: (m) => m.index },
  { name: "fetch()", re: /(?<![\w.$])fetch\s*\(/g, identAt: (m) => m.index },
  { name: "crypto.subtle/create*", re: /(?<![\w.$])crypto\.(?:subtle|createHash|createHmac|createCipheriv|createDecipheriv|randomBytes)\b/g, identAt: (m) => m.index },
  { name: "require()", re: /(?<![\w.$])require\s*\(/g, identAt: (m) => m.index }
];

function scanBanned(code) {
  const masked = maskCode(code);
  const hits = [];
  for (const rule of REWRITES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(masked))) {
      const at = rule.identAt(m);
      if (masked.slice(at, at + 2) === "__") continue; // 已改写
      const line = masked.slice(0, at).split("\n").length;
      hits.push({ name: rule.name, index: at, line });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

// 在标识符前插入 "__"，从后往前改，保证偏移有效
function applyRewrites(code) {
  const hits = scanBanned(code);
  let out = code;
  for (let k = hits.length - 1; k >= 0; k -= 1) {
    const at = hits[k].index;
    out = out.slice(0, at) + "__" + out.slice(at);
  }
  return { code: out, hits };
}

function rewriteLegacy(code) {
  const { code: rewritten, hits } = applyRewrites(code);
  return { code: rewritten, rewrites: hits.map((h) => h.name) };
}

/* --------------------------- 2. 用 stub 求 meta --------------------------- */

function buildStubHost() {
  const noNet = () => { throw new Error("NO_NETWORK_IN_BUILD"); };
  return {
    PluginError: class PluginError extends Error {
      constructor(code, message) { super(message || code); this.code = code; }
    },
    http: { fetch: noNet },
    html: { parse: noNet },
    codec: {
      base64Encode: (d) => Buffer.from(d).toString("base64"),
      base64Decode: (t) => Buffer.from(String(t), "base64"),
      hexEncode: (d) => Buffer.from(d).toString("hex"),
      hexDecode: (t) => Buffer.from(String(t), "hex"),
      utf8Encode: (t) => Buffer.from(String(t), "utf8"),
      utf8Decode: (d) => Buffer.from(d).toString("utf8")
    },
    crypto: {
      digest: () => new Uint8Array(32),
      hmac: () => new Uint8Array(32),
      aesEncrypt: noNet,
      aesDecrypt: noNet,
      randomBytes: (n) => new Uint8Array(n),
      randomUUID: () => "00000000-0000-4000-8000-000000000000"
    },
    storage: {
      get: async () => undefined,
      set: async () => {},
      delete: async () => {},
      keys: async () => [],
      clear: async () => {}
    },
    settings: { get: () => undefined, getAll: () => ({}) },
    env: { features: [], media: { codecs: ["h264"], formats: ["hls"] }, platform: "macos" },
    endpoint: { current: null, url: (p) => p },
    log: { debug() {}, info() {}, warn() {}, error() {} },
    cookies: { get: async () => [], set: async () => {}, clear: async () => {} }
  };
}

function evaluateLegacy(legacyCode) {
  const base = {
    URL, URLSearchParams, console, TextEncoder, TextDecoder, setTimeout, setInterval, clearTimeout,
    clearInterval, AbortController, structuredClone, atob, btoa, crypto: globalThis.crypto, queueMicrotask,
    fetch: () => { throw new Error("NO_NETWORK_IN_BUILD"); },
    require: () => { throw new Error("NO_MODULE_IN_BUILD"); }
  };
  // 代码可能已做过 __ 改写，求值时两种名字都提供，否则顶层用到 URL 的插件会报 __URL is not defined
  const sandbox = { ...base };
  for (const [key, value] of Object.entries(base)) sandbox[`__${key}`] = value;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(`${legacyCode}\n;__LEGACY_RESULT__ = { meta: meta, factory: __factory };`, ctx, { filename: "legacy.js", timeout: 5000 });
  const result = vm.runInContext("__LEGACY_RESULT__", ctx);
  return { meta: result.meta, factory: result.factory };
}

/* ------------------------- 3. 域名与能力的静态分析 ------------------------- */

const TLDS3 = new Set(["com.cn", "net.cn", "org.cn", "gov.cn", "co.uk", "org.uk", "ac.uk", "co.jp", "or.jp", "ne.jp", "com.tw", "com.hk", "co.kr", "com.au", "co.nz"]);

function isIpHost(host) {
  const h = String(host || "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  return h.includes(":") || /^\[/.test(h);
}

function registrable(host) {
  const parts = String(host).toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const last2 = parts.slice(-2).join(".");
  if (TLDS3.has(last2)) return parts.slice(-3).join(".");
  return last2;
}

const MEDIA_HINT = /(cdn|img|image|pic|static|asset|media|video|vod|hls|stream|m3u8|cover|thumb|photo|cloudfront|akamai|aliyun|ksyun|bcebos|myqcloud|qiniu|upos|b0\.|oss-|cos\.|fastly|jsdelivr)/i;

const TLD_SET = new Set(("com net org cc tv me io co cn xyz top vip club site online pro app info biz la in li ws pw su ru jp kr hk tw vn us uk " +
  "de fr nl pl se ch at be es it eu plus live cloud fun shop store link one art ink red blue best life world today space host press wiki dev gg sh ly to am fm is nu st ac " +
  "monster cyou icu buzz wang ren xin kim men loan work date trade racing download stream science party review cricket gdn bid win bid lol").split(" "));

function collectHosts(code) {
  const hosts = new Map();
  const add = (host, weight) => {
    const h = String(host).toLowerCase().replace(/^https?:\/\//, "").split("/")[0].split(":")[0];
    if (!h || h.length < 4 || h.length > 100) return;
    if (!/^[a-z0-9.-]+$/.test(h) || h.includes("..") || h.startsWith("-") || h.endsWith("-")) return;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h === "localhost") return;
    if (/\.(js|css|png|jpg|jpeg|gif|webp|json|html|php|m3u8|mp4|txt|svg)$/.test(h)) return;
    hosts.set(h, (hosts.get(h) || 0) + (weight || 1));
  };
  const explicit = /https?:\/\/([A-Za-z0-9._-]+)/g;
  let m;
  while ((m = explicit.exec(code))) add(m[1], 5);
  const bare = /[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9-]+)+/g;
  while ((m = bare.exec(code))) {
    const host = m[0].toLowerCase();
    const labels = host.split(".");
    if (labels.length < 2) continue;
    const tld = labels[labels.length - 1];
    const tld2 = labels.slice(-2).join(".");
    if (!TLD_SET.has(tld) && !["com.cn", "net.cn", "org.cn", "co.uk", "co.jp"].includes(tld2)) continue;
    if (labels.some((l) => !l || l.length > 40)) continue;
    add(host, 1);
  }
  return hosts;
}

function buildNetwork(meta, code) {
  const hosts = collectHosts(code);
  for (const d of meta.linkDomains || []) {
    const host = String(d).toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (host) hosts.set(host, (hosts.get(host) || 0) + 20);
  }
  let homepageHost = "";
  try { homepageHost = new URL(meta.homepage).hostname.toLowerCase(); } catch { /* ignore */ }
  if (homepageHost) hosts.set(homepageHost, (hosts.get(homepageHost) || 0) + 20);

  const origins = [];
  const mediaOrigins = [];
  const seenOrigin = new Set();
  const seenMedia = new Set();
  const baseDomains = new Set();
  if (homepageHost) baseDomains.add(registrable(homepageHost));
  for (const d of meta.linkDomains || []) {
    const host = String(d).replace(/^https?:\/\//, "").split("/")[0];
    if (host) baseDomains.add(registrable(host));
  }

  const push = (list, seen, value) => {
    if (seen.has(value) || list.length >= 64) return;
    seen.add(value);
    list.push(value);
  };

  const sorted = [...hosts.entries()].sort((a, b) => b[1] - a[1]);
  const mediaHosts = sorted.filter(([host]) => MEDIA_HINT.test(host)).map(([host]) => host);
  const apiHosts = sorted.filter(([host]) => !MEDIA_HINT.test(host)).map(([host]) => host);

  // 封面常常就挂在主站域名下，所以同一批域名两边都放：origins 里 API 优先，mediaOrigins 里 CDN 优先
  for (const host of [...apiHosts, ...mediaHosts]) push(origins, seenOrigin, `https://${host}`);
  for (const host of [...mediaHosts, ...apiHosts]) push(mediaOrigins, seenMedia, `https://${host}`);

  // 可轮换子域（t27.cdn2020.com / img1.xxx.com）用通配兜住
  for (const host of [...apiHosts, ...mediaHosts]) {
    if (isIpHost(host) || host.split(".").length < 3) continue;
    const dom = registrable(host);
    if (isIpHost(dom)) continue;
    push(origins, seenOrigin, `https://*.${dom}`);
    push(mediaOrigins, seenMedia, `https://*.${dom}`);
  }
  for (const dom of baseDomains) {
    if (!isIpHost(dom) && dom.split(".").length >= 2) {
      push(origins, seenOrigin, `https://*.${dom}`);
      push(mediaOrigins, seenMedia, `https://*.${dom}`);
    }
  }
  // 官方要求通配符必须是 https://*.<domain>.<tld>：IP 不能加通配，顶级域必须是字母
  const clean = (arr) =>
    arr.filter((o) => {
      let host = String(o).replace(/^https:\/\//, "");
      const isWild = host.startsWith("*.");
      if (isWild) host = host.slice(2);
      host = host.split("/")[0].replace(/:\d+$/, "");
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return !isWild;
      const labels = host.split(".");
      if (labels.length < 2) return false;
      return /^[a-z]{2,}$/i.test(labels[labels.length - 1]);
    });
  return {
    network: { origins: clean(origins), mediaOrigins: clean(mediaOrigins), publishOrigins: [] },
    baseDomains: [...baseDomains]
  };
}

function normalizeVersion(v) {
  const parts = String(v || "1.0.0").split(/[.\-+]/).map((p) => parseInt(p, 10)).filter((n) => Number.isFinite(n));
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3).map((n) => Math.max(0, n)).join(".");
}

function normalizeId(raw) {
  let id = String(raw || "").toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/\.{2,}/g, ".");
  id = id.replace(/^[^a-z0-9]+/, "").replace(/[^a-z0-9]+$/, "");
  return id.slice(0, 96);
}

function cleanName(raw) {
  return String(raw || "").replace(/[<>]/g, "").slice(0, 80) || "未命名源";
}

async function extractChannels(plugin) {
  try {
    const cats = await plugin.catalog.getCategories({}, { signal: null });
    if (!Array.isArray(cats) || !cats.length) return [];
    const channels = [];
    const seen = new Set();
    for (const cat of cats) {
      const id = String(cat && cat.id != null ? cat.id : "").trim();
      const label = String(cat && (cat.label || cat.name) || "").replace(/[<>]/g, "").trim();
      if (!id || !label || seen.has(id)) continue;
      seen.add(id);
      channels.push({ id: id.slice(0, 64), label: label.slice(0, 64) });
      if (channels.length >= 24) break;
    }
    return channels;
  } catch {
    return [];
  }
}

/* ------------------------------- 4. 生成源 ------------------------------- */

// 源仓库的 manifest.json 是可选的（聚合构建时未必存在）
const manifestFile = path.join(SRC_DIR, "manifest.json");
const upstreamManifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8")) : {};
const described = new Map((upstreamManifest.plugins || []).map((p) => [p.id, p]));

// 真机联网观察到的域名（tools/enrich-origins.mjs 产出），优先合并
const OVERRIDE_FILE = path.join(ROOT, "data", "origins-overrides.json");
const overrides = fs.existsSync(OVERRIDE_FILE) ? JSON.parse(fs.readFileSync(OVERRIDE_FILE, "utf8")) : {};
// 官方硬性格式：只接受 https://host[:port] 或 https://*.<domain>.<tld>
const isValidOrigin = (o) => {
  const m = /^https:\/\/(\*\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::\d{2,5})?$/i.exec(String(o || ""));
  if (!m) return false;
  const host = m[2];
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return !m[1];
  const labels = host.split(".");
  if (labels.length < 2) return false;
  return /^[a-z]{2,}$/i.test(labels[labels.length - 1]);
};

const mergeList = (base, extra) => {
  const out = [];
  const seen = new Set();
  for (const item of [...(base || []), ...(extra || [])]) {
    if (!item || seen.has(item) || !isValidOrigin(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= 64) break;
  }
  return out;
};

const files = fs.readdirSync(path.join(SRC_DIR, "plugins")).filter((f) => f.endsWith(".js")).sort();
const report = [];

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const file of files) {
  const raw = fs.readFileSync(path.join(SRC_DIR, "plugins", file), "utf8");
  const entry = { file, id: "", name: "", status: "ok", channels: 0, notes: [] };
  let legacyCode, meta;
  try {
    legacyCode = transformLegacy(raw);
    const rewritten = rewriteLegacy(legacyCode);
    legacyCode = rewritten.code;
    entry.rewrites = [...new Set(rewritten.rewrites)];
    const evaluated = evaluateLegacy(legacyCode);
    meta = evaluated.meta;
    if (!meta || typeof meta !== "object") throw new Error("meta 解析失败");
  } catch (err) {
    entry.status = "failed";
    entry.notes.push(String(err && err.message));
    report.push(entry);
    continue;
  }

  const id = normalizeId(meta.id || path.basename(file, ".js"));
  entry.id = id;
  entry.name = meta.name || "";

  let plugin = null;
  try {
    const { factory } = evaluateLegacy(legacyCode);
    plugin = factory(buildStubHost());
  } catch (err) {
    entry.notes.push(`工厂执行失败：${String(err && err.message).slice(0, 120)}`);
  }

  const channels = plugin ? await extractChannels(plugin) : [];
  entry.channels = channels.length;

  const { network } = buildNetwork(meta, raw);
  const override = overrides[id] || {};
  // 实测看到的域名两边都放：封面/播放可能就在主站域名下，很难静态区分
  network.origins = mergeList(network.origins, [...(override.origins || []), ...(override.mediaOrigins || [])]);
  network.mediaOrigins = mergeList(network.mediaOrigins, [...(override.mediaOrigins || []), ...(override.origins || [])]);
  const upstream = described.get(meta.id) || {};
  const description = String(meta.description || upstream.description || `HGhubX 版 ${meta.name || id}`).slice(0, 300);

  const manifest = {
    schemaVersion: 1,
    id,
    name: cleanName(meta.name || upstream.name || id),
    version: normalizeVersion(meta.version || upstream.version),
    apiVersion: "1",
    description,
    author: "lionlee0724 / HPP 转 HGhubX 适配（hghub-plugin_2）",
    runtime: { kind: "quickjs", entry: "source.js" },
    network,
    capabilities: {
      home: true,
      search: true,
      catalog: { categories: channels.length > 0, topics: false, tags: false, rankings: false, authors: false },
      detail: { episodes: true, related: false, comments: false },
      playback: { hls: true, mp4: true, subtitles: false },
      posts: false,
      account: false,
      lines: false
    },
    media: { coverAspect: "auto" }
  };
  if (channels.length) manifest.catalog = { channels };

  const header = [
    "/* ------------------------------------------------------------------",
    ` * HGhubX v1 视频源：${manifest.name}（${id}）`,
    ` * 由 HPP 1.0（HGhub）原始插件 ${file} 自动转换，请勿手改。`,
    " * 结构：兼容运行时 → 原插件代码（IIFE 包裹）→ 方法适配层",
    " * ------------------------------------------------------------------ */",
    ""
  ].join("\n");

  const source = [
    header,
    RUNTIME,
    "",
    "var __LEGACY = (function () {",
    legacyCode,
    "  return { meta: meta, factory: __factory };",
    "})();",
    "",
    ADAPTER
  ].join("\n");

  const dir = path.join(OUT_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(dir, "source.js"), source, "utf8");

  const residual = scanBanned(source);
  if (residual.length) {
    entry.status = "banned-api";
    entry.notes.push(`残留禁用 API ${residual.length} 处：` + residual.slice(0, 5).map((x) => `${x.name}@L${x.line}`).join(", "));
  }
  report.push(entry);
}

const okCount = report.filter((r) => r.status === "ok").length;
console.log(`转换完成：${okCount}/${report.length} 个源`);
for (const r of report) {
  if (r.status !== "ok") console.log(`  ✗ ${r.file}：${r.notes.join("；")}`);
  else if (r.notes.length) console.log(`  ! ${r.id}：${r.notes.join("；")}`);
}
const withChannels = report.filter((r) => r.channels > 0).length;
console.log(`带静态分类的源：${withChannels} 个`);

fs.writeFileSync(path.join(OUT_DIR, "_convert-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");