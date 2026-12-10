// 把源目录按 HGhubX 的宿主契约跑起来（真联网），供 probe / enrich 复用。
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

export function originMatches(pattern, origin) {
  if (pattern === origin) return true;
  if (!pattern.includes("*")) return false;
  const re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^.]+") + "$");
  return re.test(origin);
}

export function isMediaUrl(url) {
  const u = String(url).toLowerCase();
  if (/\.(m3u8|mp4|m4v|flv|ts|mov|mkv|webm|mp3|m4a)(\?|$)/.test(u)) return true;
  if (/\.(jpe?g|png|webp|gif|avif|bmp|svg)(\?|$)/.test(u)) return true;
  return /\/(hls|vod|video|upload|uploads|media|img|images|pic|cover)\//.test(u);
}

export async function runSource(dir, options = {}) {
  const {
    allowAll = false,
    log = () => {},
    defaultTimeoutMs = 12000,
    steps = ["init", "home", "search", "detail", "playback", "category"]
  } = options;

  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const code = fs.readFileSync(path.join(dir, "source.js"), "utf8");
  const storage = new Map();
  const observed = [];
  const blocked = [];
  const startedAt = Date.now();

  const whitelist = [...(manifest.network?.origins || []), ...(manifest.network?.publishOrigins || [])];

  const host = {
    info: {
      sourceId: manifest.id,
      name: manifest.name,
      version: manifest.version,
      baseUrl: (manifest.network.origins || []).find((o) => !o.includes("*")) || "",
      origins: manifest.network.origins || [],
      mediaOrigins: manifest.network.mediaOrigins || []
    },
    auth: { token: null },
    htmlQuery: () => { throw new Error("htmlQuery 未实现（源内应使用自带解析器）"); },
    crypto: {
      hashHex(alg, input) {
        const data = typeof input === "string" ? Buffer.from(input, "utf8")
          : input.dataHex !== undefined ? Buffer.from(input.dataHex, "hex")
            : input.dataB64 !== undefined ? Buffer.from(input.dataB64, "base64")
              : Buffer.from(input.dataUtf8 || "", "utf8");
        return crypto.createHash(alg).update(data).digest("hex");
      },
      hmac({ keyHex, dataHex }) {
        const h = crypto.createHmac("sha256", Buffer.from(keyHex, "hex")).update(Buffer.from(dataHex, "hex")).digest("hex");
        return { hex: h, b64: Buffer.from(h, "hex").toString("base64") };
      },
      hmacSha256(input) { return this.hmac(input); },
      randomBytes: (len) => ({ hex: crypto.randomBytes(len).toString("hex") }),
      randomUUID: () => crypto.randomUUID(),
      aesCbcDecrypt({ keyHex, ivHex, ciphertextHex, padding }) {
        const key = Buffer.from(keyHex, "hex");
        const d = crypto.createDecipheriv(key.length === 32 ? "aes-256-cbc" : "aes-128-cbc", key, Buffer.from(ivHex || "", "hex"));
        d.setAutoPadding(padding !== "none");
        return { plaintextHex: Buffer.concat([d.update(Buffer.from(ciphertextHex, "hex")), d.final()]).toString("hex") };
      },
      aesCbcEncrypt({ keyHex, ivHex, plaintextHex }) {
        const key = Buffer.from(keyHex, "hex");
        const c = crypto.createCipheriv(key.length === 32 ? "aes-256-cbc" : "aes-128-cbc", key, Buffer.from(ivHex || "", "hex"));
        return { ciphertextHex: Buffer.concat([c.update(Buffer.from(plaintextHex, "hex")), c.final()]).toString("hex") };
      },
      aesEcbDecrypt() { throw new Error("aesEcbDecrypt 未实现"); },
      aesEcbEncrypt() { throw new Error("aesEcbEncrypt 未实现"); },
      aesCtrDecrypt() { throw new Error("aesCtrDecrypt 未实现"); },
      aesCtrEncrypt() { throw new Error("aesCtrEncrypt 未实现"); },
      aesGcmDecrypt() { throw new Error("aesGcmDecrypt 未实现"); },
      aesGcmEncrypt() { throw new Error("aesGcmEncrypt 未实现"); }
    },
    storage: {
      get: (key) => (storage.has(key) ? storage.get(key) : null),
      set: (key, value) => { if (value === null) storage.delete(key); else storage.set(key, value); }
    },
    fetchAsync: async (req) => {
      let origin = "";
      try { origin = new URL(req.url).origin; } catch { origin = ""; }
      if (!allowAll && origin && !whitelist.some((p) => originMatches(p, origin))) {
        blocked.push({ url: req.url, origin });
        throw new Error(`ORIGIN_NOT_ALLOWED: ${req.url}`);
      }
      const timeout = Math.min(20000, Math.max(2000, Number(req.timeoutMs) || defaultTimeoutMs));
      const headers = { ...(req.headers || {}) };
      if (req.cookies) headers.Cookie = req.cookies;
      const method = (req.method || "GET").toUpperCase();
      const t = Date.now();
      const res = await fetch(req.url, {
        method,
        headers,
        body: ["POST", "PUT", "DELETE"].includes(method) && req.body != null ? req.body : undefined,
        signal: AbortSignal.timeout(timeout)
      });
      const buf = Buffer.from(await res.arrayBuffer());
      const cookies = {};
      for (const c of res.headers.getSetCookie?.() || []) {
        const [pair] = c.split(";");
        const eq = pair.indexOf("=");
        if (eq > 0) cookies[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
      }
      observed.push({ url: req.url, finalUrl: res.url, status: res.status, ms: Date.now() - t, bytes: buf.length });
      log(`    · ${res.status} ${method} ${String(req.url).slice(0, 120)} ${Date.now() - t}ms`);
      return {
        ok: res.ok,
        status: res.status,
        url: res.url,
        headers: Object.fromEntries(res.headers.entries()),
        cookies,
        text: buf.toString("utf8"),
        bodyBase64: buf.toString("base64")
      };
    }
  };

  const ctx = vm.createContext({ host, module: { exports: {} }, exports: {} });
  vm.runInContext(code, ctx, { filename: `${manifest.id}/source.js`, timeout: 15000 });
  const api = ctx.module.exports;

  const step = async (label, fn) => {
    const t = Date.now();
    try {
      const value = await fn();
      return { label, ok: true, ms: Date.now() - t, value };
    } catch (e) {
      return { label, ok: false, ms: Date.now() - t, error: e };
    }
  };

  const results = [];
  let firstId = 0;
  let firstTitle = "";

  if (steps.includes("init")) {
    const r = await step("init", () => (api.init ? api.init({}) : { ok: true }));
    results.push(r);
  }
  if (steps.includes("home")) {
    const r = await step("home", () => api.home({ page: 1, size: 20 }));
    results.push(r);
    const item = r.ok ? r.value?.items?.[0] : null;
    if (item) { firstId = item.id; firstTitle = String(item.title || ""); }
  }
  if (steps.includes("search")) {
    const kw = firstTitle.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "").slice(0, 2) || "a";
    results.push(await step(`search`, () => api.search({ q: kw, page: 1, size: 10 })));
  }
  if (steps.includes("detail") && firstId) {
    const r = await step("detail", () => api.detail({ id: firstId }));
    results.push(r);
    if (steps.includes("playback") && r.ok) {
      const ep = r.value?.episodes?.[0]?.ep_num || 1;
      results.push(await step("playback", () => api.playback({ id: firstId, ep })));
    }
  }
  if (steps.includes("category")) {
    const ch = manifest.catalog?.channels?.[0];
    if (ch && api.category) {
      results.push(await step(`category`, () => api.category({ cate: ch.id, page: 1, size: 10 })));
    }
  }

  return { manifest, results, observed, blocked, firstId, firstTitle, ms: Date.now() - startedAt };
}