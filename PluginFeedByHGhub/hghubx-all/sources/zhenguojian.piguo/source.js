/* ------------------------------------------------------------------
 * HGhubX v1 视频源：皮果（zhenguojian.piguo）
 * 由 HPP 1.0（HGhub）原始插件 hghub-hongguo-plugins__piguo.js 自动转换，请勿手改。
 * 结构：兼容运行时 → 原插件代码（IIFE 包裹）→ 方法适配层
 * ------------------------------------------------------------------ */

/* =====================================================================
 * HPP 1.0 → HGhubX v1 兼容运行时
 * 由 tools/convert.mjs 自动拼接进每个 source.js，请勿手改。
 *
 * 提供两部分：
 *   1) 纯 JS polyfill：URL / URLSearchParams / atob / btoa / TextEncoder
 *      / TextDecoder / console / setTimeout / AbortController / DOM 解析
 *      （QuickJS 沙箱里这些都不存在）
 *   2) __makeHg()：把旧的 hg.* 宿主接口映射到 host.*
 * ===================================================================== */
"use strict";

var __META = null;

/* ------------------------------ 字节工具 ------------------------------ */

function __toBytes(v) {
  if (v == null) return new Uint8Array(0);
  if (typeof v === "string") return __utf8Encode(v);
  if (typeof v === "number") return new Uint8Array([v & 255]);
  if (v instanceof Uint8Array) return v;
  if (typeof ArrayBuffer !== "undefined" && v instanceof ArrayBuffer) return new Uint8Array(v);
  if (v && typeof v.length === "number") {
    var out = new Uint8Array(v.length);
    for (var i = 0; i < v.length; i++) out[i] = v[i] & 255;
    return out;
  }
  if (v && typeof v.byteLength === "number" && typeof ArrayBuffer !== "undefined" && v.buffer) {
    return new Uint8Array(v.buffer, v.byteOffset || 0, v.byteLength);
  }
  return new Uint8Array(0);
}

var __B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var __B64REV = (function () {
  var t = {};
  for (var i = 0; i < __B64C.length; i++) t[__B64C.charAt(i)] = i;
  t["-"] = 62; t["_"] = 63;
  return t;
})();

function __b64Encode(data, urlSafe, pad) {
  var bytes = __toBytes(data), out = "", i, n = bytes.length;
  for (i = 0; i + 2 < n; i += 3) {
    var c = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += __B64C.charAt((c >> 18) & 63) + __B64C.charAt((c >> 12) & 63) + __B64C.charAt((c >> 6) & 63) + __B64C.charAt(c & 63);
  }
  var rest = n - i;
  if (rest === 1) {
    var c1 = bytes[i] << 16;
    out += __B64C.charAt((c1 >> 18) & 63) + __B64C.charAt((c1 >> 12) & 63) + (pad === false ? "" : "==");
  } else if (rest === 2) {
    var c2 = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += __B64C.charAt((c2 >> 18) & 63) + __B64C.charAt((c2 >> 12) & 63) + __B64C.charAt((c2 >> 6) & 63) + (pad === false ? "" : "=");
  }
  if (urlSafe) out = out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return out;
}

function __b64Decode(text) {
  var s = String(text == null ? "" : text).replace(/[\s\r\n\t]/g, "").replace(/=+$/, "");
  var bytes = [];
  var buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = __B64REV[s.charAt(i)];
    if (v === undefined) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buf >> bits) & 255);
    }
  }
  return new Uint8Array(bytes);
}

function __utf8Encode(str) {
  var s = String(str == null ? "" : str), out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      var c2 = s.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        i++;
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

function __utf8Decode(data) {
  var bytes = __toBytes(data), out = "", i = 0, n = bytes.length;
  while (i < n) {
    var c = bytes[i++];
    if (c < 0x80) out += String.fromCharCode(c);
    else if (c >= 0xc0 && c < 0xe0) {
      var c3 = bytes[i++] & 63;
      out += String.fromCharCode(((c & 31) << 6) | c3);
    } else if (c >= 0xe0 && c < 0xf0) {
      var a = bytes[i++] & 63, b = bytes[i++] & 63;
      out += String.fromCharCode(((c & 15) << 12) | (a << 6) | b);
    } else if (c >= 0xf0) {
      var a2 = bytes[i++] & 63, b2 = bytes[i++] & 63, d2 = bytes[i++] & 63;
      var cp2 = ((c & 7) << 18) | (a2 << 12) | (b2 << 6) | d2;
      cp2 -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp2 >> 10), 0xdc00 + (cp2 & 1023));
    } else out += "\ufffd";
  }
  return out;
}

function __hexEncode(data) {
  var bytes = __toBytes(data), out = "";
  for (var i = 0; i < bytes.length; i++) {
    var h = bytes[i].toString(16);
    out += h.length < 2 ? "0" + h : h;
  }
  return out;
}

function __hexDecode(text) {
  var s = String(text == null ? "" : text).replace(/[^0-9a-fA-F]/g, "");
  if (s.length % 2) s = "0" + s;
  var out = new Uint8Array(s.length / 2);
  for (var i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}

function __concatBytes(a, b) {
  var x = __toBytes(a), y = __toBytes(b);
  var out = new Uint8Array(x.length + y.length);
  out.set(x, 0);
  out.set(y, x.length);
  return out;
}

/* --------------------------- URL / 查询串 --------------------------- */

var __FORM_SAFE = /[A-Za-z0-9\-_.!~*'()]/;

function __formEncode(str) {
  var s = encodeURIComponent(String(str == null ? "" : str));
  return s.replace(/%20/g, "+").replace(/[!'()~]/g, function (m) {
    return "%" + m.charCodeAt(0).toString(16).toUpperCase();
  });
}

function __formDecode(str) {
  try {
    return decodeURIComponent(String(str).replace(/\+/g, "%20"));
  } catch (e) {
    return String(str);
  }
}

function __normalizePath(path) {
  var raw = String(path == null ? "/" : path);
  var segs = raw.split("/");
  var out = [];
  var trailing = raw.length > 1 && raw.charAt(raw.length - 1) === "/";
  for (var i = 0; i < segs.length; i++) {
    var s = segs[i];
    if (s === "" || s === ".") continue;
    if (s === "..") { if (out.length) out.pop(); continue; }
    out.push(s);
  }
  var res = "/" + out.join("/");
  if (trailing && out.length) res += "/";
  return res;
}

function __parseUrlParts(input, base) {
  var p = {
    protocol: "", username: "", password: "", host: "", hostname: "", port: "",
    pathname: "/", search: "", hash: ""
  };
  var s = String(input == null ? "" : input).replace(/^[\s]+|[\s]+$/g, "").replace(/[\t\n\r]/g, "");
  var hi = s.indexOf("#");
  if (hi >= 0) { p.hash = s.slice(hi); s = s.slice(0, hi); }

  var m = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/.exec(s);
  var baseParts = null;
  if (base !== undefined && base !== null && base !== "") {
    try { baseParts = __parseUrlParts(base, null); } catch (e) { baseParts = null; }
  }

  if (!m) {
    if (!baseParts) throw new TypeError("Invalid URL: " + s);
    p.protocol = baseParts.protocol;
    p.username = baseParts.username;
    p.password = baseParts.password;
    p.host = baseParts.host;
    p.hostname = baseParts.hostname;
    p.port = baseParts.port;
    if (s === "") { p.pathname = baseParts.pathname; p.search = baseParts.search; return p; }
    if (s.slice(0, 2) === "//") {
      s = s.slice(2);
      var sl = s.indexOf("/"), q0 = s.indexOf("?");
      var end0 = s.length;
      if (sl >= 0) end0 = Math.min(end0, sl);
      if (q0 >= 0) end0 = Math.min(end0, q0);
      var auth0 = s.slice(0, end0), after0 = s.slice(end0);
      __applyAuthority(p, auth0);
      var qi0 = after0.indexOf("?");
      p.pathname = __normalizePath(qi0 < 0 ? after0 : after0.slice(0, qi0));
      p.search = qi0 < 0 ? "" : after0.slice(qi0);
      return p;
    }
    if (s.charAt(0) === "/") {
      var qi1 = s.indexOf("?");
      p.pathname = __normalizePath(qi1 < 0 ? s : s.slice(0, qi1));
      p.search = qi1 < 0 ? "" : s.slice(qi1);
      return p;
    }
    if (s.charAt(0) === "?") { p.pathname = baseParts.pathname; p.search = s; return p; }
    var bp = baseParts.pathname || "/";
    var dir = bp.slice(0, bp.lastIndexOf("/") + 1) || "/";
    var merged = dir + s;
    var qi2 = merged.indexOf("?");
    p.pathname = __normalizePath(qi2 < 0 ? merged : merged.slice(0, qi2));
    p.search = qi2 < 0 ? "" : merged.slice(qi2);
    return p;
  }

  p.protocol = m[1].toLowerCase() + ":";
  var rest = s.slice(m[0].length);
  if (rest.slice(0, 2) === "//") {
    rest = rest.slice(2);
    var sl2 = rest.indexOf("/"), q2 = rest.indexOf("?");
    var end2 = rest.length;
    if (sl2 >= 0) end2 = Math.min(end2, sl2);
    if (q2 >= 0) end2 = Math.min(end2, q2);
    var auth2 = rest.slice(0, end2), after2 = rest.slice(end2);
    __applyAuthority(p, auth2);
    var qi3 = after2.indexOf("?");
    p.pathname = __normalizePath(qi3 < 0 ? after2 : after2.slice(0, qi3));
    p.search = qi3 < 0 ? "" : after2.slice(qi3);
    return p;
  }
  var qi4 = rest.indexOf("?");
  p.pathname = qi4 < 0 ? rest : rest.slice(0, qi4);
  p.search = qi4 < 0 ? "" : rest.slice(qi4);
  return p;
}

function __applyAuthority(p, auth) {
  var at = auth.lastIndexOf("@");
  if (at >= 0) {
    var ui = auth.slice(0, at);
    var colon = ui.indexOf(":");
    p.username = colon < 0 ? ui : ui.slice(0, colon);
    p.password = colon < 0 ? "" : ui.slice(colon + 1);
    auth = auth.slice(at + 1);
  }
  var ps = auth.lastIndexOf(":");
  var maybePort = ps >= 0 ? auth.slice(ps + 1) : "";
  if (ps >= 0 && /^\d*$/.test(maybePort) && maybePort.length <= 5) {
    p.port = maybePort;
    p.hostname = auth.slice(0, ps);
  } else {
    p.hostname = auth;
  }
  p.hostname = String(p.hostname).toLowerCase();
  p.host = p.port ? p.hostname + ":" + p.port : p.hostname;
}

function __URL(input, base) {
  if (!(this instanceof __URL)) throw new TypeError("URL 需要 new 调用");
  this._p = __parseUrlParts(input, base);
  this._sp = null;
}

__URL.prototype._href = function () {
  var p = this._p;
  var auth = "";
  if (p.host) {
    auth = "//" + (p.username ? p.username + (p.password ? ":" + p.password : "") + "@" : "") + p.host;
  }
  return p.protocol + auth + (p.host ? p.pathname : p.pathname) + p.search + p.hash;
};

["protocol", "username", "password", "host", "hostname", "port", "pathname", "search", "hash", "origin"].forEach(function (key) {
  Object.defineProperty(__URL.prototype, key, {
    get: function () {
      if (key === "origin") {
        return this._p.host ? this._p.protocol + "//" + this._p.host : "null";
      }
      return this._p[key];
    },
    set: function (v) {
      if (key === "origin") return;
      if (key === "host" || key === "hostname" || key === "port") {
        var np = __parseUrlParts(this._p.protocol + "//" + String(v) + "/", null);
        this._p.hostname = np.hostname;
        this._p.port = np.port;
        this._p.host = np.host;
        return;
      }
      if (key === "search") {
        var sv = String(v || "");
        this._p.search = sv && sv.charAt(0) !== "?" ? "?" + sv : sv;
        this._sp = null;
        return;
      }
      if (key === "hash") {
        var hv = String(v || "");
        this._p.hash = hv && hv.charAt(0) !== "#" ? "#" + hv : hv;
        return;
      }
      if (key === "pathname") {
        this._p.pathname = __normalizePath(String(v || "/"));
        return;
      }
      this._p[key] = String(v || "");
    }
  });
});

Object.defineProperty(__URL.prototype, "href", {
  get: function () { return this._href(); },
  set: function (v) { this._p = __parseUrlParts(String(v), null); this._sp = null; }
});

Object.defineProperty(__URL.prototype, "searchParams", {
  get: function () {
    var self = this;
    if (!this._sp) {
      this._sp = new __USP(this._p.search, function (text) {
        self._p.search = text ? "?" + text : "";
      });
    }
    return this._sp;
  }
});

__URL.prototype.toString = function () { return this._href(); };
__URL.prototype.toJSON = function () { return this._href(); };
__URL.canParse = function (input, base) {
  try { new __URL(input, base); return true; } catch (e) { return false; }
};
__URL.parse = function (input, base) {
  try { return new __URL(input, base); } catch (e) { return null; }
};

function __USP(init, onChange) {
  if (!(this instanceof __USP)) return new __USP(init, onChange);
  this._pairs = [];
  this._onChange = typeof onChange === "function" ? onChange : function () {};
  if (typeof init === "string") {
    var s = init.charAt(0) === "?" ? init.slice(1) : init;
    if (s) {
      var chunks = s.split("&");
      for (var i = 0; i < chunks.length; i++) {
        if (!chunks[i]) continue;
        var eq = chunks[i].indexOf("=");
        this._pairs.push(eq < 0
          ? [__formDecode(chunks[i]), ""]
          : [__formDecode(chunks[i].slice(0, eq)), __formDecode(chunks[i].slice(eq + 1))]);
      }
    }
  } else if (init && typeof init === "object") {
    if (init instanceof __USP) {
      this._pairs = init._pairs.map(function (x) { return [x[0], x[1]]; });
    } else {
      var keys = Object.keys(init);
      for (var k = 0; k < keys.length; k++) this._pairs.push([keys[k], String(init[keys[k]])]);
    }
  }
}

__USP.prototype._flush = function () { this._onChange(this.toString()); };
__USP.prototype.append = function (k, v) {
  this._pairs.push([String(k), String(v)]);
  this._flush();
};
__USP.prototype.set = function (k, v) {
  var key = String(k), found = false, out = [];
  for (var i = 0; i < this._pairs.length; i++) {
    if (this._pairs[i][0] === key) {
      if (!found) { out.push([key, String(v)]); found = true; }
    } else out.push(this._pairs[i]);
  }
  if (!found) out.push([key, String(v)]);
  this._pairs = out;
  this._flush();
};
__USP.prototype.get = function (k) {
  for (var i = 0; i < this._pairs.length; i++) if (this._pairs[i][0] === String(k)) return this._pairs[i][1];
  return null;
};
__USP.prototype.getAll = function (k) {
  var out = [];
  for (var i = 0; i < this._pairs.length; i++) if (this._pairs[i][0] === String(k)) out.push(this._pairs[i][1]);
  return out;
};
__USP.prototype.has = function (k) { return this.get(k) !== null; };
__USP.prototype["delete"] = function (k) {
  var key = String(k), out = [];
  for (var i = 0; i < this._pairs.length; i++) if (this._pairs[i][0] !== key) out.push(this._pairs[i]);
  this._pairs = out;
  this._flush();
};
__USP.prototype.sort = function () {
  this._pairs.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  this._flush();
};
__USP.prototype.toString = function () {
  var out = [];
  for (var i = 0; i < this._pairs.length; i++) {
    out.push(__formEncode(this._pairs[i][0]) + "=" + __formEncode(this._pairs[i][1]));
  }
  return out.join("&");
};
__USP.prototype.forEach = function (fn, thisArg) {
  for (var i = 0; i < this._pairs.length; i++) fn.call(thisArg, this._pairs[i][1], this._pairs[i][0], this);
};
Object.defineProperty(__USP.prototype, "size", { get: function () { return this._pairs.length; } });

/* ------------------------------ 其它全局 ------------------------------ */

function __atob(s) {
  var bytes = __b64Decode(String(s == null ? "" : s));
  var out = "";
  for (var i = 0; i < bytes.length; i += 4096) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
  }
  return out;
}

function __btoa(s) {
  var text = String(s == null ? "" : s), out = "";
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    if (c > 255) throw new Error("Invalid character");
    out += String.fromCharCode(c);
  }
  return __b64Encode(__latin1Bytes(out));
}

function __latin1Bytes(text) {
  var out = new Uint8Array(text.length);
  for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255;
  return out;
}

function __TextEncoder() { this.encoding = "utf-8"; }
__TextEncoder.prototype.encode = function (s) { return __utf8Encode(String(s == null ? "" : s)); };
__TextEncoder.prototype.encodeInto = function (s, dest) {
  var bytes = this.encode(s);
  var n = Math.min(bytes.length, dest.length);
  dest.set(bytes.subarray(0, n), 0);
  return { read: n, written: n };
};

function __TextDecoder(label) { this.encoding = String(label || "utf-8").toLowerCase(); }
__TextDecoder.prototype.decode = function (data) {
  if (data == null) return "";
  return __utf8Decode(data);
};

var __console = (function () {
  var noop = function () {};
  return { debug: noop, log: noop, info: noop, warn: noop, error: noop, trace: noop, time: noop, timeEnd: noop };
})();

var __timerSeq = 0;
function __setTimeout(fn, ms) {
  var args = [];
  for (var i = 2; i < arguments.length; i++) args.push(arguments[i]);
  if (typeof fn !== "function") return 0;
  var id = ++__timerSeq;
  Promise.resolve().then(function () {
    try { fn.apply(null, args); } catch (e) { }
  });
  return id;
}
function __clearTimeout() { }
function __setInterval() { return 0; }
function __clearInterval() { }

function __queueMicrotask(fn) {
  if (typeof fn === "function") Promise.resolve().then(fn);
}

function __structuredClone(v) {
  try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
}

function __AbortSignal() { this.aborted = false; this.reason = undefined; this._listeners = []; }
__AbortSignal.prototype.addEventListener = function (type, fn) {
  if (type === "abort" && fn) this._listeners.push(fn);
};
__AbortSignal.prototype.removeEventListener = function (type, fn) {
  if (type !== "abort") return;
  var i = this._listeners.indexOf(fn);
  if (i >= 0) this._listeners.splice(i, 1);
};
__AbortSignal.prototype.throwIfAborted = function () {
  if (this.aborted) throw this.reason || new Error("aborted");
};
__AbortSignal.abort = function (reason) {
  var c = new __AbortController();
  c.abort(reason);
  return c.signal;
};

function __AbortController() { this.signal = new AbortSignal(); }
__AbortController.prototype.abort = function (reason) {
  var s = this.signal;
  if (s.aborted) return;
  s.aborted = true;
  s.reason = reason;
  for (var i = 0; i < s._listeners.length; i++) {
    try { s._listeners[i]({ type: "abort", target: s }); } catch (e) { }
  }
};

var __crypto = {
  getRandomValues: function (arr) {
    var len = arr && arr.byteLength ? arr.byteLength : 0;
    var bytes = __randomBytes(len);
    var view = new Uint8Array(arr.buffer, arr.byteOffset || 0, len);
    view.set(bytes.subarray(0, len));
    return arr;
  },
  randomUUID: function () { return __randomUUID(); }
};

function __randomBytes(len) {
  var n = Math.max(0, Math.min(65536, Number(len) || 0));
  var out = new Uint8Array(n);
  try {
    var r = host.crypto.randomBytes(n);
    var hex = typeof r === "string" ? r : (r && r.hex) || "";
    if (hex) return __hexDecode(hex).subarray(0, n);
  } catch (e) { }
  for (var i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

function __randomUUID() {
  try {
    if (host.crypto && typeof host.crypto.randomUUID === "function") return host.crypto.randomUUID();
  } catch (e) { }
  var b = __randomBytes(16);
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  var h = __hexEncode(b);
  return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
}

/* --------------------------- HTML 解析与选择器 --------------------------- */

var __VOID_TAGS = {
  area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1,
  link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1, keygen: 1
};
var __RAW_TAGS = { script: 1, style: 1, textarea: 1, title: 1, noscript: 1 };
var __AUTO_CLOSE = {
  p: 1, li: 1, tr: 1, td: 1, th: 1, option: 1, dt: 1, dd: 1,
  thead: 1, tbody: 1, tfoot: 1, optgroup: 1, rt: 1, rp: 1, caption: 1, colgroup: 1
};
var __BLOCK_TAGS = {
  div: 1, ul: 1, ol: 1, table: 1, section: 1, article: 1, header: 1, footer: 1,
  nav: 1, aside: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, form: 1, pre: 1, blockquote: 1
};

var __ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  copy: "\u00a9", reg: "\u00ae", hellip: "\u2026", mdash: "\u2014",
  ndash: "\u2013", ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018",
  rsquo: "\u2019", middot: "\u00b7", times: "\u00d7", laquo: "\u00ab",
  raquo: "\u00bb", deg: "\u00b0", yen: "\u00a5", euro: "\u20ac"
};

function __decodeEntities(text) {
  if (text.indexOf("&") < 0) return text;
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);?/g, function (all, body) {
    if (body.charAt(0) === "#") {
      var code = body.charAt(1) === "x" || body.charAt(1) === "X"
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      if (!isFinite(code) || code <= 0) return all;
      try { return code > 0xffff ? String.fromCodePoint(code) : String.fromCharCode(code); }
      catch (e) { return all; }
    }
    var low = body.toLowerCase();
    if (__ENTITIES[low] !== undefined) return __ENTITIES[low];
    return all;
  });
}

function __HtmlNode(tag, attrs, order, parent) {
  this.tag = tag;
  this.attrs = attrs || {};
  this._order = order || [];
  this._children = [];
  this._parent = parent || null;
  this._isText = false;
  this._data = "";
}

__HtmlNode.prototype._elementChildren = function () {
  var out = [];
  for (var i = 0; i < this._children.length; i++) if (!this._children[i]._isText) out.push(this._children[i]);
  return out;
};

function __parseHTML(html) {
  var src = String(html == null ? "" : html);
  var root = new __HtmlNode("#document", {}, [], null);
  var stack = [root];
  var i = 0, n = src.length;

  function top() { return stack[stack.length - 1]; }

  function addText(text) {
    if (!text) return;
    var node = new __HtmlNode("#text", {}, [], top());
    node._isText = true;
    node._data = __decodeEntities(text);
    top()._children.push(node);
  }

  function pushElement(tag, attrs, order, selfClosing) {
    if (__AUTO_CLOSE[tag]) {
      while (stack.length > 1 && top().tag === tag) stack.pop();
    }
    if (__BLOCK_TAGS[tag] && stack.length > 1 && top().tag === "p") stack.pop();
    var node = new __HtmlNode(tag, attrs, order, top());
    top()._children.push(node);
    if (!selfClosing && !__VOID_TAGS[tag]) stack.push(node);
    return node;
  }

  function findTagEnd(from) {
    var quote = null;
    for (var k = from + 1; k < n; k++) {
      var ch = src.charAt(k);
      if (quote) { if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === ">") return k;
    }
    return -1;
  }

  while (i < n) {
    var lt = src.indexOf("<", i);
    if (lt < 0) { addText(src.slice(i)); break; }
    if (lt > i) addText(src.slice(i, lt));
    if (src.substr(lt, 4) === "<!--") {
      var ce = src.indexOf("-->", lt + 4);
      i = ce < 0 ? n : ce + 3;
      continue;
    }
    if (src.substr(lt, 9).toUpperCase() === "<![CDATA[") {
      var cd = src.indexOf("]]>", lt + 9);
      addText(src.slice(lt + 9, cd < 0 ? n : cd));
      i = cd < 0 ? n : cd + 3;
      continue;
    }
    var nxt = src.charAt(lt + 1);
    if (nxt === "!" || nxt === "?") {
      var e1 = src.indexOf(">", lt);
      i = e1 < 0 ? n : e1 + 1;
      continue;
    }
    var gt = findTagEnd(lt);
    if (gt < 0) { addText(src.slice(lt)); break; }
    var raw = src.slice(lt + 1, gt);
    i = gt + 1;
    if (raw.charAt(0) === "/") {
      var closing = raw.slice(1).replace(/^\s+/, "").split(/[\s>]/)[0].toLowerCase();
      if (!closing) continue;
      for (var k2 = stack.length - 1; k2 > 0; k2--) {
        if (stack[k2].tag === closing) { stack.length = k2; break; }
      }
      continue;
    }
    if (raw.charAt(0) === " ") raw = raw.replace(/^\s+/, "");
    var selfClose = /\/\s*$/.test(raw);
    if (selfClose) raw = raw.replace(/\/\s*$/, "");
    var nameMatch = /^([^\s\/>]+)/.exec(raw);
    if (!nameMatch) continue;
    var tagName = nameMatch[1].toLowerCase();
    var attrText = raw.slice(nameMatch[0].length);
    var parsed = __parseAttrs(attrText);
    var created = pushElement(tagName, parsed.attrs, parsed.order, selfClose);

    if (__RAW_TAGS[tagName] && !selfClose) {
      var closeIdx = -1, from = i;
      var needle = "</" + tagName;
      while (true) {
        var cand = src.toLowerCase().indexOf(needle, from);
        if (cand < 0) break;
        var after = src.charAt(cand + needle.length);
        if (after === ">" || /\s/.test(after) || after === "") { closeIdx = cand; break; }
        from = cand + 1;
      }
      var content = closeIdx < 0 ? src.slice(i) : src.slice(i, closeIdx);
      var t = new __HtmlNode("#text", {}, [], created);
      t._isText = true;
      t._data = tagName === "title" || tagName === "textarea" ? __decodeEntities(content) : content;
      created._children.push(t);
      if (closeIdx < 0) { i = n; } else {
        var cgt = src.indexOf(">", closeIdx);
        i = cgt < 0 ? n : cgt + 1;
      }
      if (stack[stack.length - 1] === created) stack.pop();
    }
  }
  return root;
}

function __parseAttrs(text) {
  var attrs = {}, order = [], i = 0, n = text.length;
  while (i < n) {
    while (i < n && /\s/.test(text.charAt(i))) i++;
    if (i >= n) break;
    var start = i;
    while (i < n && !/[\s=]/.test(text.charAt(i))) i++;
    var name = text.slice(start, i);
    if (!name) { i++; continue; }
    while (i < n && /\s/.test(text.charAt(i))) i++;
    var value = "";
    if (text.charAt(i) === "=") {
      i++;
      while (i < n && /\s/.test(text.charAt(i))) i++;
      var q = text.charAt(i);
      if (q === '"' || q === "'") {
        i++;
        var vs = i;
        while (i < n && text.charAt(i) !== q) i++;
        value = text.slice(vs, i);
        i++;
      } else {
        var vs2 = i;
        while (i < n && !/[\s>]/.test(text.charAt(i))) i++;
        value = text.slice(vs2, i);
      }
    }
    var lower = name.toLowerCase();
    if (attrs[lower] === undefined) { attrs[lower] = __decodeEntities(value); order.push(lower); }
  }
  return { attrs: attrs, order: order };
}

function __escapeText(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function __serializeChildren(node) {
  var out = "";
  for (var i = 0; i < node._children.length; i++) out += __serializeNode(node._children[i]);
  return out;
}

function __serializeNode(node) {
  if (node._isText) return __escapeText(node._data);
  if (node.tag === "#document") return __serializeChildren(node);
  var s = "<" + node.tag;
  for (var i = 0; i < node._order.length; i++) {
    var k = node._order[i];
    s += " " + k + '="' + String(node.attrs[k] == null ? "" : node.attrs[k]).replace(/"/g, "&quot;") + '"';
  }
  if (__VOID_TAGS[node.tag]) return s + ">";
  return s + ">" + __serializeChildren(node) + "</" + node.tag + ">";
}

function __nodeText(node) {
  if (node._isText) return node._data;
  var out = "";
  for (var i = 0; i < node._children.length; i++) out += __nodeText(node._children[i]);
  return out;
}

function __collapse(text) {
  return String(text).replace(/[\s\u00a0]+/g, " ").replace(/^ | $/g, "");
}

var __selectorCache = {};

function __splitTopLevel(text, sep) {
  var out = [], buf = "", depth = 0, quote = null;
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    if (quote) { buf += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === "[" || ch === "(") depth++;
    if (ch === "]" || ch === ")") depth--;
    if (ch === sep && depth === 0) { out.push(buf); buf = ""; continue; }
    buf += ch;
  }
  if (buf.replace(/\s/g, "")) out.push(buf);
  return out;
}

function __parseCompound(text) {
  var c = { tag: null, id: null, classes: [], attrs: [], pseudos: [] };
  var i = 0, n = text.length;
  function readUntil(stops) {
    var s = "";
    while (i < n) {
      var ch = text.charAt(i);
      if (ch === "\\" && i + 1 < n) { s += text.charAt(i + 1); i += 2; continue; }
      if (stops.indexOf(ch) >= 0) break;
      s += ch;
      i++;
    }
    return s;
  }
  while (i < n) {
    var ch = text.charAt(i);
    if (ch === "*") { c.tag = "*"; i++; continue; }
    if (ch === ".") { i++; c.classes.push(readUntil(".#[:")); continue; }
    if (ch === "#") { i++; c.id = readUntil(".#[:"); continue; }
    if (ch === "[") {
      i++;
      var inner = "", depth = 1;
      while (i < n && depth > 0) {
        var cc = text.charAt(i);
        if (cc === "[" ) depth++;
        if (cc === "]") { depth--; if (depth === 0) { i++; break; } }
        inner += cc;
        i++;
      }
      c.attrs.push(__parseAttrSelector(inner));
      continue;
    }
    if (ch === ":") {
      i++;
      var pname = readUntil("([:");
      var parg = null;
      if (text.charAt(i) === "(") {
        i++;
        var depth2 = 1, arg = "";
        while (i < n && depth2 > 0) {
          var c2 = text.charAt(i);
          if (c2 === "(") depth2++;
          if (c2 === ")") { depth2--; if (depth2 === 0) { i++; break; } }
          arg += c2;
          i++;
        }
        parg = arg;
      }
      c.pseudos.push({ name: pname.toLowerCase(), arg: parg });
      continue;
    }
    if (/\s/.test(ch)) { i++; continue; }
    var t = readUntil(".#[: \t\n\r");
    if (t) c.tag = t.toLowerCase();
    else i++;
  }
  return c;
}

function __parseAttrSelector(inner) {
  var m = /^\s*([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*([\s\S]*))?$/.exec(inner);
  if (!m) return { name: inner.trim(), op: null, value: "" };
  var value = m[3] === undefined ? "" : m[3];
  value = value.replace(/^\s+|\s+$/g, "");
  if ((value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') ||
      (value.charAt(0) === "'" && value.charAt(value.length - 1) === "'")) {
    value = value.slice(1, -1);
  }
  return { name: m[1].toLowerCase(), op: m[2] || null, value: value.replace(/\\(.)/g, "$1") };
}

function __parseSelector(selector) {
  var key = String(selector);
  if (__selectorCache[key]) return __selectorCache[key];
  var groups = [];
  var parts = __splitTopLevel(key, ",");
  for (var g = 0; g < parts.length; g++) {
    var text = parts[g];
    var steps = [], buf = "", comb = null, depth = 0, quote = null;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (quote) { buf += ch; if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
      if (ch === "[" || ch === "(") depth++;
      if (ch === "]" || ch === ")") depth--;
      if (depth === 0 && (ch === " " || ch === "\t" || ch === "\n" || ch === ">" || ch === "+" || ch === "~")) {
        if (buf.replace(/\s/g, "")) {
          steps.push({ compound: __parseCompound(buf), comb: steps.length ? comb : null });
          buf = "";
          comb = null;
        }
        if (ch === ">") comb = ">";
        else if (ch === "+") comb = "+";
        else if (ch === "~") comb = "~";
        else if (!comb) comb = " ";
        continue;
      }
      buf += ch;
    }
    if (buf.replace(/\s/g, "")) steps.push({ compound: __parseCompound(buf), comb: steps.length ? comb : null });
    if (steps.length) groups.push(steps);
  }
  __selectorCache[key] = groups;
  return groups;
}

function __prevElement(el) {
  if (!el._parent) return null;
  var sibs = el._parent._children, prev = null;
  for (var i = 0; i < sibs.length; i++) {
    if (sibs[i] === el) return prev;
    if (!sibs[i]._isText) prev = sibs[i];
  }
  return null;
}

function __elementIndex(el) {
  var sibs = el._parent ? el._parent._children : [el], idx = 0;
  for (var i = 0; i < sibs.length; i++) {
    if (sibs[i] === el) return idx + 1;
    if (!sibs[i]._isText) idx++;
  }
  return idx + 1;
}

function __siblingCount(el) {
  if (!el._parent) return 1;
  var count = 0, sibs = el._parent._children;
  for (var i = 0; i < sibs.length; i++) if (!sibs[i]._isText) count++;
  return count;
}

function __matchNth(expr, index1) {
  var e = String(expr == null ? "" : expr).replace(/\s/g, "").toLowerCase();
  if (e === "odd") return index1 % 2 === 1;
  if (e === "even") return index1 % 2 === 0;
  var m = /^([+-]?\d*)n([+-]\d+)?$/.exec(e);
  if (m) {
    var a = m[1] === "" || m[1] === "+" ? 1 : m[1] === "-" ? -1 : parseInt(m[1], 10);
    var b = m[2] ? parseInt(m[2], 10) : 0;
    if (a === 0) return index1 === b;
    var k = (index1 - b) / a;
    return k >= 0 && Math.floor(k) === k;
  }
  var num = parseInt(e, 10);
  return isFinite(num) && num === index1;
}

function __matchPseudo(el, pseudo) {
  switch (pseudo.name) {
    case "first-child": return __elementIndex(el) === 1;
    case "last-child": return __elementIndex(el) === __siblingCount(el);
    case "only-child": return __siblingCount(el) === 1;
    case "nth-child": return __matchNth(pseudo.arg, __elementIndex(el));
    case "nth-last-child": return __matchNth(pseudo.arg, __siblingCount(el) - __elementIndex(el) + 1);
    case "first-of-type": {
      var p = el._parent;
      if (!p) return true;
      for (var i = 0; i < p._children.length; i++) {
        var c = p._children[i];
        if (c._isText) continue;
        if (c.tag === el.tag) return c === el;
      }
      return false;
    }
    case "last-of-type": {
      var p2 = el._parent;
      if (!p2) return true;
      var last = null;
      for (var j = 0; j < p2._children.length; j++) {
        if (!p2._children[j]._isText && p2._children[j].tag === el.tag) last = p2._children[j];
      }
      return last === el;
    }
    case "empty": {
      for (var k = 0; k < el._children.length; k++) {
        if (!el._children[k]._isText || el._children[k]._data.replace(/\s/g, "")) return false;
      }
      return true;
    }
    case "not": {
      var subs = __parseSelector(pseudo.arg || "*");
      for (var s = 0; s < subs.length; s++) if (__matchSteps(el, subs[s], subs[s].length - 1)) return false;
      return true;
    }
    case "contains": {
      var want = (pseudo.arg || "").replace(/^["']|["']$/g, "");
      return __nodeText(el).indexOf(want) >= 0;
    }
    case "has": {
      var hs = __parseSelector(pseudo.arg || "*");
      var found = false;
      __walk(el, function (n) {
        if (found || n === el) return;
        for (var h = 0; h < hs.length; h++) if (__matchSteps(n, hs[h], hs[h].length - 1)) { found = true; return; }
      });
      return found;
    }
    default: return true;
  }
}

function __matchCompound(el, c) {
  if (c.tag && c.tag !== "*" && el.tag !== c.tag) return false;
  if (c.id && el.attrs.id !== c.id) return false;
  if (c.classes.length) {
    var cls = " " + String(el.attrs.class || "").replace(/\s+/g, " ") + " ";
    for (var i = 0; i < c.classes.length; i++) if (cls.indexOf(" " + c.classes[i] + " ") < 0) return false;
  }
  for (var a = 0; a < c.attrs.length; a++) {
    var spec = c.attrs[a];
    var val = el.attrs[spec.name];
    if (val === undefined) return false;
    if (spec.op === null) continue;
    val = String(val);
    switch (spec.op) {
      case "=": if (val !== spec.value) return false; break;
      case "*=": if (val.indexOf(spec.value) < 0) return false; break;
      case "^=": if (!val || val.indexOf(spec.value) !== 0) return false; break;
      case "$=": if (!spec.value || val.slice(-spec.value.length) !== spec.value) return false; break;
      case "~=": if ((" " + val.replace(/\s+/g, " ") + " ").indexOf(" " + spec.value + " ") < 0) return false; break;
      case "|=": if (val !== spec.value && val.indexOf(spec.value + "-") !== 0) return false; break;
      default: break;
    }
  }
  for (var p = 0; p < c.pseudos.length; p++) {
    if (!__matchPseudo(el, c.pseudos[p])) return false;
  }
  return true;
}

function __matchSteps(el, steps, idx) {
  if (!__matchCompound(el, steps[idx].compound)) return false;
  if (idx === 0) return true;
  var comb = steps[idx].comb;
  if (comb === ">") {
    var parent = el._parent;
    return !!(parent && parent.tag !== "#document" && __matchSteps(parent, steps, idx - 1));
  }
  if (comb === "+") {
    var prev = __prevElement(el);
    return !!(prev && __matchSteps(prev, steps, idx - 1));
  }
  if (comb === "~") {
    var pv = __prevElement(el);
    while (pv) {
      if (__matchSteps(pv, steps, idx - 1)) return true;
      pv = __prevElement(pv);
    }
    return false;
  }
  var anc = el._parent;
  while (anc && anc.tag !== "#document") {
    if (__matchSteps(anc, steps, idx - 1)) return true;
    anc = anc._parent;
  }
  return false;
}

function __walk(node, fn) {
  for (var i = 0; i < node._children.length; i++) {
    var child = node._children[i];
    if (child._isText) continue;
    fn(child);
    __walk(child, fn);
  }
}

__HtmlNode.prototype.select = function (selector) {
  var groups = __parseSelector(selector);
  if (!groups.length) return [];
  var cacheKey = null;
  if (this.tag === "#document") {
    cacheKey = String(selector);
    if (!this._selCache) this._selCache = {};
    if (this._selCache[cacheKey]) return this._selCache[cacheKey].slice();
  }
  var out = [];
  __walk(this, function (el) {
    for (var g = 0; g < groups.length; g++) {
      if (__matchSteps(el, groups[g], groups[g].length - 1)) { out.push(el); return; }
    }
  });
  if (cacheKey) this._selCache[cacheKey] = out.slice();
  return out;
};

__HtmlNode.prototype.first = function (selector) {
  var list = this.select(selector);
  return list.length ? list[0] : null;
};

__HtmlNode.prototype.text = function () { return __collapse(__nodeText(this)); };

__HtmlNode.prototype.ownText = function () {
  var out = "";
  for (var i = 0; i < this._children.length; i++) if (this._children[i]._isText) out += this._children[i]._data;
  return __collapse(out);
};

__HtmlNode.prototype.attr = function (name) {
  var v = this.attrs[String(name).toLowerCase()];
  return v === undefined ? null : v;
};

__HtmlNode.prototype.attrs_ = function () {
  var out = {};
  for (var i = 0; i < this._order.length; i++) out[this._order[i]] = this.attrs[this._order[i]];
  return out;
};

__HtmlNode.prototype.html = function () { return __serializeChildren(this); };
__HtmlNode.prototype.outerHtml = function () { return __serializeNode(this); };
__HtmlNode.prototype.parent = function () {
  var p = this._parent;
  return p && p.tag !== "#document" ? p : null;
};
__HtmlNode.prototype.children = function () { return this._elementChildren(); };

/* ------------------------------ 宿主映射 ------------------------------ */

function __hostCall(fn) {
  try {
    return fn();
  } catch (e) {
    if (e && e.code && typeof e.code === "string" && e.code !== "SRC_RUNTIME") throw e;
    var err = new Error(String((e && e.message) || e));
    err.code = "UPSTREAM_ERROR";
    throw err;
  }
}

function __clampTimeout(ms) {
  var n = Number(ms);
  if (!isFinite(n) || n <= 0) return 10000;
  return Math.max(2000, Math.min(20000, Math.round(n)));
}

function __queryString(obj) {
  if (!obj) return "";
  var keys = Object.keys(obj), out = [];
  for (var i = 0; i < keys.length; i++) {
    var v = obj[keys[i]];
    if (v === undefined || v === null) continue;
    out.push(encodeURIComponent(keys[i]) + "=" + encodeURIComponent(String(v)));
  }
  return out.join("&");
}

var __COOKIE_KEY = "__hpp_ck";
var __cookieCache = null;

function __cookieLoad() {
  if (__cookieCache) return __cookieCache;
  var jar = {};
  try {
    var raw = host.storage.get(__COOKIE_KEY);
    if (raw) jar = JSON.parse(raw) || {};
  } catch (e) { jar = {}; }
  __cookieCache = jar;
  return jar;
}

function __cookieSave() {
  try { host.storage.set(__COOKIE_KEY, JSON.stringify(__cookieCache || {})); } catch (e) { }
}

function __originOf(url) {
  try { return new __URL(url).origin; } catch (e) { return ""; }
}

function __makeHg() {
  var baseUrl = "";
  try { baseUrl = String((host.info && host.info.baseUrl) || ""); } catch (e) { baseUrl = ""; }

  function PluginError(code, message, options) {
    var err = new Error(message || "插件出错");
    err.name = "PluginError";
    err.code = code || "INTERNAL";
    if (options) {
      if (options.retryAfterSec !== undefined) err.retryAfterSec = options.retryAfterSec;
      if (options.details !== undefined) err.details = options.details;
    }
    return err;
  }
  PluginError.prototype = Error.prototype;

  async function httpFetch(req) {
    var url = String(req && req.url ? req.url : "");
    if (!url) throw PluginError("INVALID_ARGUMENT", "缺少请求地址");
    if (req.query) {
      var qs = __queryString(req.query);
      if (qs) url += (url.indexOf("?") >= 0 ? "&" : "?") + qs;
    }
    var method = String(req.method || "GET").toUpperCase();
    var body;
    if (req.body !== undefined && req.body !== null && method !== "GET" && method !== "HEAD") {
      if (typeof req.body === "string") body = req.body;
      else if (req.body && req.body.json !== undefined) body = JSON.stringify(req.body.json);
      else if (req.body && req.body.form) body = __queryString(req.body.form);
      else body = String(req.body);
    }
    var headers = {};
    if (req.headers) {
      var hk = Object.keys(req.headers);
      for (var i = 0; i < hk.length; i++) {
        var k = hk[i];
        var lower = k.toLowerCase();
        if (lower === "cookie" || lower === "host" || lower === "content-length") continue;
        if (req.headers[k] === undefined || req.headers[k] === null) continue;
        headers[k] = String(req.headers[k]);
      }
    }
    var origin = __originOf(url);
    var jar = __cookieLoad();
    var cookies = jar[origin];
    var opts = {
      url: url,
      method: method,
      headers: headers,
      timeoutMs: __clampTimeout(req.timeoutMs || 15000)
    };
    if (body !== undefined) opts.body = body;
    if (cookies) opts.cookies = cookies;
    if (req.redirect) opts.redirect = req.redirect;

    var res;
    try {
      res = await host.fetchAsync(opts);
    } catch (e) {
      var ne = new Error(String((e && e.message) || "网络请求失败"));
      ne.code = (e && e.code) || "NETWORK";
      throw ne;
    }
    if (res && res.cookies && origin) {
      var names = Object.keys(res.cookies);
      if (names.length) {
        var parts = [];
        for (var c = 0; c < names.length; c++) {
          if (res.cookies[names[c]]) parts.push(names[c] + "=" + res.cookies[names[c]]);
        }
        if (parts.length) {
          jar[origin] = parts.join("; ");
          __cookieSave();
        }
      }
    }
    var rt = String(req.responseType || "text");
    var data;
    if (rt === "json") {
      try { data = JSON.parse(String(res.text || "")); }
      catch (e) {
        var je = new Error("上游返回非 JSON");
        je.code = "UPSTREAM_CHANGED";
        throw je;
      }
    } else if (rt === "bytes") {
      data = __b64Decode(String(res.bodyBase64 || ""));
    } else {
      data = String(res.text == null ? "" : res.text);
    }
    var hs = {};
    if (res.headers) {
      var keys = Object.keys(res.headers);
      for (var j = 0; j < keys.length; j++) hs[String(keys[j]).toLowerCase()] = String(res.headers[keys[j]]);
    }
    return {
      status: Number(res.status) || 0,
      ok: !!res.ok,
      url: String(res.url || url),
      headers: hs,
      setCookies: [],
      data: data,
      fromCache: false
    };
  }

  var codec = {
    base64Encode: function (data, options) {
      var urlSafe = !!(options && options.urlSafe);
      var pad = !(options && options.pad === false);
      return __b64Encode(data, urlSafe, pad);
    },
    base64Decode: function (text) { return __b64Decode(text); },
    hexEncode: function (data) { return __hexEncode(data); },
    hexDecode: function (text) { return __hexDecode(text); },
    utf8Encode: function (text) { return __utf8Encode(text); },
    utf8Decode: function (data) { return __utf8Decode(data); },
    decodeText: function (data) { return __utf8Decode(data); }
  };

  var ALGOS = { md5: 1, sha1: 1, sha256: 1, sha384: 1, sha512: 1 };

  function digestBytes(alg, data) {
    var algo = String(alg || "sha256").toLowerCase();
    if (!ALGOS[algo]) algo = "sha256";
    var hex = "";
    try {
      hex = host.crypto.hashHex(algo, { dataHex: __hexEncode(data) });
    } catch (e) {
      try { hex = host.crypto.hashHex(algo, __utf8Decode(data)); } catch (e2) { hex = ""; }
    }
    return __hexDecode(hex || "");
  }

  var cryptoApi = {
    digest: function (alg, data) { return digestBytes(alg, data); },
    hmac: function (alg, key, data) {
      var algo = String(alg || "sha256").toLowerCase();
      var r;
      try {
        r = host.crypto.hmac({ alg: algo, keyHex: __hexEncode(key), dataHex: __hexEncode(data) });
      } catch (e) {
        r = null;
      }
      if (r && (r.hex || r.b64)) return r.hex ? __hexDecode(r.hex) : __b64Decode(r.b64);
      return __hexDecode(host.crypto.hmacSha256({ keyHex: __hexEncode(key), dataHex: __hexEncode(data) }).hex || "");
    },
    aesEncrypt: function (params, data) { return __aes("encrypt", params, data); },
    aesDecrypt: function (params, data) { return __aes("decrypt", params, data); },
    randomBytes: function (len) { return __randomBytes(len); },
    randomUUID: function () { return __randomUUID(); }
  };

  function __aes(dir, params, data) {
    var p = params || {};
    var mode = String(p.mode || "cbc").toLowerCase();
    var padding = p.padding === "none" ? "none" : "pkcs7";
    var input = {
      keyHex: __hexEncode(p.key),
      padding: padding
    };
    if (p.iv) input.ivHex = __hexEncode(p.iv);
    if (dir === "encrypt") input.plaintextHex = __hexEncode(data);
    else input.ciphertextHex = __hexEncode(data);
    var fn = null;
    if (mode === "cbc") fn = dir === "encrypt" ? host.crypto.aesCbcEncrypt : host.crypto.aesCbcDecrypt;
    else if (mode === "ecb") fn = dir === "encrypt" ? host.crypto.aesEcbEncrypt : host.crypto.aesEcbDecrypt;
    else if (mode === "ctr") fn = dir === "encrypt" ? host.crypto.aesCtrEncrypt : host.crypto.aesCtrDecrypt;
    else if (mode === "gcm") fn = dir === "encrypt" ? host.crypto.aesGcmEncrypt : host.crypto.aesGcmDecrypt;
    if (typeof fn !== "function") throw PluginError("UNSUPPORTED", "不支持的加密模式：" + mode);
    var r = fn.call(host.crypto, input);
    if (dir === "encrypt") {
      if (r && r.ciphertextHex) return __hexDecode(r.ciphertextHex);
      if (r && r.ciphertextB64) return __b64Decode(r.ciphertextB64);
      return new Uint8Array(0);
    }
    if (r && r.plaintextHex) return __hexDecode(r.plaintextHex);
    if (r && r.plaintextB64) return __b64Decode(r.plaintextB64);
    return new Uint8Array(0);
  }

  var logApi = { debug: function () { }, info: function () { }, warn: function () { }, error: function () { } };

  function __storageKey(key) { return "s:" + String(key); }

  var storageApi = {
    get: async function (key) {
      var raw;
      try { raw = host.storage.get(__storageKey(key)); } catch (e) { return undefined; }
      if (!raw) return undefined;
      try {
        var box = JSON.parse(raw);
        if (box && typeof box === "object" && box.__hpp) {
          if (box.exp && Date.now() > box.exp) return undefined;
          return box.v;
        }
        return undefined;
      } catch (e) { return undefined; }
    },
    set: async function (key, value, options) {
      var ttl = options && options.ttlSec ? Number(options.ttlSec) : 0;
      var box = { __hpp: 1, v: value };
      if (ttl > 0) box.exp = Date.now() + ttl * 1000;
      var text = JSON.stringify(box);
      try {
        host.storage.set(__storageKey(key), text);
      } catch (e) {
        try { host.storage.set(__storageKey(String(key).slice(0, 100)), text); } catch (e2) { }
      }
    },
    "delete": async function (key) {
      try { host.storage.set(__storageKey(key), null); } catch (e) { }
    },
    keys: async function () { return []; },
    clear: async function () { }
  };

  var settingsApi = {
    get: function () { return undefined; },
    getAll: function () { return {}; }
  };

  var envApi = {
    protocol: "1.0.0",
    app: { name: "HGhubX", version: "0" },
    plugin: { id: (__META && __META.id) || "", version: (__META && __META.version) || "" },
    platform: "macos",
    locale: "zh-CN",
    features: [],
    media: { codecs: ["h264"], formats: ["hls", "progressive"] }
  };

  var endpointApi = {
    current: baseUrl ? { id: "main", label: (__META && __META.name) || "主站", url: baseUrl } : null,
    url: function (path) {
      var p = String(path || "");
      if (p.indexOf("/") !== 0) return baseUrl + "/" + p;
      return baseUrl + p;
    }
  };

  return {
    PluginError: PluginError,
    http: { fetch: httpFetch },
    codec: codec,
    crypto: cryptoApi,
    html: { parse: function (html) { return __parseHTML(html); } },
    storage: storageApi,
    settings: settingsApi,
    env: envApi,
    endpoint: endpointApi,
    log: logApi,
    cookies: {
      get: async function () { return []; },
      set: async function () { },
      clear: async function () { }
    }
  };
}

var __LEGACY = (function () {
// HPP source plugin: 皮果 (maccms-type duanju source).
// Base URL / category tokens / path styles are upstream public site constants,
// not user credentials. No user credential, signed URL or API key is stored.
var meta = {
  id: 'zhenguojian.piguo',
  title: '皮果',
  name: '皮果',
  version: '0.6.15',
  protocol: 1,
  kind: 'source',
  description: '皮果：短劇 maccms 網頁站源',
  homepage: 'https://ptt.red/',
  defaultHeaders: { Referer: 'https://ptt.red/' },
  timeouts: { read: 30, playback: 60 }
};

const PROFILE = {
  source: 'piguo',
  name: '皮果',
  base: 'https://ptt.red',
  hosts: ["ptt.red","www.ptt.red"],
  categories: [{"id":"67","label":"爽剧"},{"id":"68","label":"言情"},{"id":"70","label":"穿越"},{"id":"71","label":"悬疑"},{"id":"73","label":"古装"},{"id":"80","label":"都市"},{"id":"84","label":"甜宠"},{"id":"85","label":"恋爱"},{"id":"74","label":"其他"}],
  defaultCategory: '67',
  catalogURL(category, page) {
      const c = category || '67';
      return SITE + '/p/66/c/' + encodeURIComponent(c) + (page <= 1 ? '' : '?year=&page=' + page);
    },
  searchURL(keyword) { return SITE + '/q/' + encodeURIComponent(keyword) + '?page=1'; },
  detailPaths: ["/{id}","/p/66/d/{id}","/movie/{id}"]
};
const SITE = PROFILE.base;
// 上游公開頁面使用的通用瀏覽器 UA，不是使用者憑證。
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CARD_CLASSES = ['card', 'col-lg-2', 'col-xl-2', 'module-item', 'module-poster-item', 'public-list-box', 'videoBox', 'detail-list-item', 'col-md-6', 'col-6', 'listItem', 'FeaturedList_featuredItem', 'BrowseList_listItem', 'SecondList_secondListItem', 'vodlist__item', 'v_list', 'entry-wrapper', 'TagBookList_tagItem'];
const PLAYLIST_CLASSES = ['content__playlist', 'playlink', 'pcDrama_catalogItem', 'catalogItem', 'playlist', 'tab-pane', 'playList'];
const REMARK_CLASSES = ['meta-post-type2', 'imagelabel', 'module-item-note', 'pic-text', 'lastChapter', 'SecondList_totalChapterNum', 'SecondList_bookType'];
const DETAIL_LINK = /(?:voddetail|zywdetail|zywview|xzyxvd|xzyxvt|detail|vod|show|drama|movie|tv|p\/66\/d)\//i;
const PLAY_LINK = /(?:^|\/)(?:vod\/)?play\/|\/vodplay\/|\/drama-play|episode_id=/i;

function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function list(value) { return Array.isArray(value) ? value : []; }
function text(value) { return value == null ? '' : String(value).trim(); }
function firstText(...values) { for (const value of values) { const out = text(value); if (out) return out; } return ''; }
function integer(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 0; }
function pluginError(hg, code, message, options) { throw new hg.PluginError(code, message, options); }
function cancelled(hg, ctx) { if (ctx && ctx.signal && ctx.signal.aborted) pluginError(hg, 'CANCELLED', '操作已取消'); }
function truncate(value, limit) { const chars = [...text(value)]; return chars.length > limit ? chars.slice(0, limit).join('') : chars.join(''); }
function regexExec(pattern, input) { const match = pattern.exec(input); return match ? match.slice(1) : null; }
function numericID(value) { const raw = text(value); return /^[0-9]{1,64}$/.test(raw) && integer(raw) > 0; }
// CDNLah 挑戰需要大量 SHA-256。以下為完全展開（unrolled）的單輪壓縮實作：
// 只算第二個 block 並沿用第一個 block 的 midstate，實測（MI 8 / QuickJS）約 0.40ms 一次，
// 比逐次 host IPC 的 hg.crypto.digest 或泛用 sha256 快一個數量級。
const HEXC_=0;
const HEXC=[48,49,50,51,52,53,54,55,56,57,97,98,99,100,101,102];
const K=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];
function powMid(seed){
 const w=new Int32Array(64);
 for(let i=0;i<16;i++){const o=i*4;w[i]=(seed.charCodeAt(o)<<24)|(seed.charCodeAt(o+1)<<16)|(seed.charCodeAt(o+2)<<8)|seed.charCodeAt(o+3);}
 for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(((x>>>7)|(x<<25))^((x>>>18)|(x<<14))^(x>>>3))+w[i-7]+(((y>>>17)|(y<<15))^((y>>>19)|(y<<13))^(y>>>10)))|0;}
 const h=Int32Array.from([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
 let a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hh=h[7];
 for(let i=0;i<64;i++){const S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7));const t1=(hh+S1+((e&f)^((~e)&g))+K[i]+w[i])|0;const S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10));const t2=(S0+((a&b)^(a&c)^(b&c)))|0;hh=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;}
 h[0]=(h[0]+a)|0;h[1]=(h[1]+b)|0;h[2]=(h[2]+c)|0;h[3]=(h[3]+d)|0;h[4]=(h[4]+e)|0;h[5]=(h[5]+f)|0;h[6]=(h[6]+g)|0;h[7]=(h[7]+hh)|0;
 return h;
}

function powSolve(seed,start,deadline,now,thresh){
 const W=new Int32Array(64);
 for(let i=0;i<16;i++){const o=64+i*4;W[i]=(seed.charCodeAt(o)<<24)|(seed.charCodeAt(o+1)<<16)|(seed.charCodeAt(o+2)<<8)|seed.charCodeAt(o+3);}
 W[6]=((seed.charCodeAt(88)<<24)|(seed.charCodeAt(89)<<16)|0x3030)|0;
 W[7]=0x30303030;W[11]=0;W[12]=0;W[13]=0;W[14]=0;W[15]=848;
 const m=powMid(seed);
 const m0=m[0],m1=m[1],m2=m[2],m3=m[3],m4=m[4],m5=m[5],m6=m[6],m7=m[7];
 for(let v=start;v<0x7fffffff;v++){
  if((v&2047)===0&&now()>=deadline) return {nonce:-1,cursor:v};
  const q0=(v>>>28)&15,q1=(v>>>24)&15,q2=(v>>>20)&15,q3=(v>>>16)&15,q4=(v>>>12)&15,q5=(v>>>8)&15,q6=(v>>>4)&15,q7=v&15;
  W[8]=((48<<24)|(48<<16)|(HEXC[q0]<<8)|HEXC[q1])|0;
  W[9]=((HEXC[q2]<<24)|(HEXC[q3]<<16)|(HEXC[q4]<<8)|HEXC[q5])|0;
  W[10]=((HEXC[q6]<<24)|(HEXC[q7]<<16)|(0x80<<8))|0;
  let A=m0,B=m1,C=m2,D=m3,E=m4,F=m5,G=m6,H=m7,t1=0,t2=0,S0=0,S1=0,ch=0,mj=0,xs=0,ys=0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+1116352408+W[0])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+1899447441+W[1])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+(-1245643825)+W[2])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+(-373957723)+W[3])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+961987163+W[4])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+1508970993+W[5])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+(-1841331548)+W[6])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+(-1424204075)+W[7])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+(-670586216)+W[8])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+310598401+W[9])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+607225278+W[10])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+1426881987+W[11])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+1925078388+W[12])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+(-2132889090)+W[13])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+(-1680079193)+W[14])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+(-1046744716)+W[15])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  xs=W[1];ys=W[14];
  W[16]=(W[0]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[9]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+(-459576895)+W[16])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  xs=W[2];ys=W[15];
  W[17]=(W[1]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[10]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+(-272742522)+W[17])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  xs=W[3];ys=W[16];
  W[18]=(W[2]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[11]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+264347078+W[18])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  xs=W[4];ys=W[17];
  W[19]=(W[3]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[12]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+604807628+W[19])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  xs=W[5];ys=W[18];
  W[20]=(W[4]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[13]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+770255983+W[20])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  xs=W[6];ys=W[19];
  W[21]=(W[5]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[14]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+1249150122+W[21])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  xs=W[7];ys=W[20];
  W[22]=(W[6]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[15]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+1555081692+W[22])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  xs=W[8];ys=W[21];
  W[23]=(W[7]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[16]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+1996064986+W[23])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  xs=W[9];ys=W[22];
  W[24]=(W[8]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[17]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+(-1740746414)+W[24])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  xs=W[10];ys=W[23];
  W[25]=(W[9]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[18]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+(-1473132947)+W[25])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  xs=W[11];ys=W[24];
  W[26]=(W[10]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[19]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+(-1341970488)+W[26])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  xs=W[12];ys=W[25];
  W[27]=(W[11]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[20]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+(-1084653625)+W[27])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  xs=W[13];ys=W[26];
  W[28]=(W[12]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[21]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+(-958395405)+W[28])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  xs=W[14];ys=W[27];
  W[29]=(W[13]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[22]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+(-710438585)+W[29])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  xs=W[15];ys=W[28];
  W[30]=(W[14]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[23]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+113926993+W[30])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  xs=W[16];ys=W[29];
  W[31]=(W[15]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[24]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+338241895+W[31])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  xs=W[17];ys=W[30];
  W[32]=(W[16]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[25]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+666307205+W[32])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  xs=W[18];ys=W[31];
  W[33]=(W[17]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[26]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+773529912+W[33])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  xs=W[19];ys=W[32];
  W[34]=(W[18]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[27]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+1294757372+W[34])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  xs=W[20];ys=W[33];
  W[35]=(W[19]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[28]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+1396182291+W[35])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  xs=W[21];ys=W[34];
  W[36]=(W[20]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[29]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+1695183700+W[36])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  xs=W[22];ys=W[35];
  W[37]=(W[21]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[30]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+1986661051+W[37])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  xs=W[23];ys=W[36];
  W[38]=(W[22]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[31]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+(-2117940946)+W[38])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  xs=W[24];ys=W[37];
  W[39]=(W[23]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[32]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+(-1838011259)+W[39])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  xs=W[25];ys=W[38];
  W[40]=(W[24]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[33]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+(-1564481375)+W[40])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  xs=W[26];ys=W[39];
  W[41]=(W[25]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[34]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+(-1474664885)+W[41])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  xs=W[27];ys=W[40];
  W[42]=(W[26]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[35]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+(-1035236496)+W[42])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  xs=W[28];ys=W[41];
  W[43]=(W[27]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[36]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+(-949202525)+W[43])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  xs=W[29];ys=W[42];
  W[44]=(W[28]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[37]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+(-778901479)+W[44])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  xs=W[30];ys=W[43];
  W[45]=(W[29]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[38]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+(-694614492)+W[45])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  xs=W[31];ys=W[44];
  W[46]=(W[30]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[39]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+(-200395387)+W[46])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  xs=W[32];ys=W[45];
  W[47]=(W[31]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[40]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+275423344+W[47])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  xs=W[33];ys=W[46];
  W[48]=(W[32]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[41]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+430227734+W[48])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  xs=W[34];ys=W[47];
  W[49]=(W[33]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[42]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+506948616+W[49])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  xs=W[35];ys=W[48];
  W[50]=(W[34]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[43]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+659060556+W[50])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  xs=W[36];ys=W[49];
  W[51]=(W[35]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[44]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+883997877+W[51])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  xs=W[37];ys=W[50];
  W[52]=(W[36]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[45]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+958139571+W[52])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  xs=W[38];ys=W[51];
  W[53]=(W[37]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[46]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+1322822218+W[53])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  xs=W[39];ys=W[52];
  W[54]=(W[38]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[47]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+1537002063+W[54])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  xs=W[40];ys=W[53];
  W[55]=(W[39]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[48]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+1747873779+W[55])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  xs=W[41];ys=W[54];
  W[56]=(W[40]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[49]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((E>>>6)|(E<<26))^((E>>>11)|(E<<21))^((E>>>25)|(E<<7)));
  ch=((E&F)^((~E)&G));
  t1=(H+S1+ch+1955562222+W[56])|0;
  S0=(((A>>>2)|(A<<30))^((A>>>13)|(A<<19))^((A>>>22)|(A<<10)));
  mj=((A&B)^(A&C)^(B&C));
  t2=(S0+mj)|0;
  D=(D+t1)|0;H=(t1+t2)|0;
  xs=W[42];ys=W[55];
  W[57]=(W[41]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[50]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((D>>>6)|(D<<26))^((D>>>11)|(D<<21))^((D>>>25)|(D<<7)));
  ch=((D&E)^((~D)&F));
  t1=(G+S1+ch+2024104815+W[57])|0;
  S0=(((H>>>2)|(H<<30))^((H>>>13)|(H<<19))^((H>>>22)|(H<<10)));
  mj=((H&A)^(H&B)^(A&B));
  t2=(S0+mj)|0;
  C=(C+t1)|0;G=(t1+t2)|0;
  xs=W[43];ys=W[56];
  W[58]=(W[42]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[51]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((C>>>6)|(C<<26))^((C>>>11)|(C<<21))^((C>>>25)|(C<<7)));
  ch=((C&D)^((~C)&E));
  t1=(F+S1+ch+(-2067236844)+W[58])|0;
  S0=(((G>>>2)|(G<<30))^((G>>>13)|(G<<19))^((G>>>22)|(G<<10)));
  mj=((G&H)^(G&A)^(H&A));
  t2=(S0+mj)|0;
  B=(B+t1)|0;F=(t1+t2)|0;
  xs=W[44];ys=W[57];
  W[59]=(W[43]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[52]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((B>>>6)|(B<<26))^((B>>>11)|(B<<21))^((B>>>25)|(B<<7)));
  ch=((B&C)^((~B)&D));
  t1=(E+S1+ch+(-1933114872)+W[59])|0;
  S0=(((F>>>2)|(F<<30))^((F>>>13)|(F<<19))^((F>>>22)|(F<<10)));
  mj=((F&G)^(F&H)^(G&H));
  t2=(S0+mj)|0;
  A=(A+t1)|0;E=(t1+t2)|0;
  xs=W[45];ys=W[58];
  W[60]=(W[44]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[53]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((A>>>6)|(A<<26))^((A>>>11)|(A<<21))^((A>>>25)|(A<<7)));
  ch=((A&B)^((~A)&C));
  t1=(D+S1+ch+(-1866530822)+W[60])|0;
  S0=(((E>>>2)|(E<<30))^((E>>>13)|(E<<19))^((E>>>22)|(E<<10)));
  mj=((E&F)^(E&G)^(F&G));
  t2=(S0+mj)|0;
  H=(H+t1)|0;D=(t1+t2)|0;
  xs=W[46];ys=W[59];
  W[61]=(W[45]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[54]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((H>>>6)|(H<<26))^((H>>>11)|(H<<21))^((H>>>25)|(H<<7)));
  ch=((H&A)^((~H)&B));
  t1=(C+S1+ch+(-1538233109)+W[61])|0;
  S0=(((D>>>2)|(D<<30))^((D>>>13)|(D<<19))^((D>>>22)|(D<<10)));
  mj=((D&E)^(D&F)^(E&F));
  t2=(S0+mj)|0;
  G=(G+t1)|0;C=(t1+t2)|0;
  xs=W[47];ys=W[60];
  W[62]=(W[46]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[55]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((G>>>6)|(G<<26))^((G>>>11)|(G<<21))^((G>>>25)|(G<<7)));
  ch=((G&H)^((~G)&A));
  t1=(B+S1+ch+(-1090935817)+W[62])|0;
  S0=(((C>>>2)|(C<<30))^((C>>>13)|(C<<19))^((C>>>22)|(C<<10)));
  mj=((C&D)^(C&E)^(D&E));
  t2=(S0+mj)|0;
  F=(F+t1)|0;B=(t1+t2)|0;
  xs=W[48];ys=W[61];
  W[63]=(W[47]+((((xs>>>7)|(xs<<25))^((xs>>>18)|(xs<<14))^(xs>>>3)))+W[56]+((((ys>>>17)|(ys<<15))^((ys>>>19)|(ys<<13))^(ys>>>10))))|0;
  S1=(((F>>>6)|(F<<26))^((F>>>11)|(F<<21))^((F>>>25)|(F<<7)));
  ch=((F&G)^((~F)&H));
  t1=(A+S1+ch+(-965641998)+W[63])|0;
  S0=(((B>>>2)|(B<<30))^((B>>>13)|(B<<19))^((B>>>22)|(B<<10)));
  mj=((B&C)^(B&D)^(C&D));
  t2=(S0+mj)|0;
  E=(E+t1)|0;A=(t1+t2)|0;
  if((((m0+A)|0)>>>0)<thresh) return {nonce:v,cursor:v+1};
 }
 return {nonce:-1,cursor:0x7fffffff};
}

// difficulty 代表 SHA-256 十六進位字串的前緣零數；換算成首字（32-bit）門檻。
function powThreshold(difficulty) { return difficulty >= 8 ? 1 : Math.pow(16, 8 - difficulty); }

// 通用（任意長度）的純 JS SHA-256，用於驗算展開式求解器的結果，以及種子長度不是 90 字元時的退路。
function sha256HexBytes(src) {
  const srcLength = src.length;
  const total = ((srcLength + 9 + 63) >> 6) << 6;
  const data = new Array(total).fill(0);
  for (let i = 0; i < srcLength; i++) data[i] = src[i] & 255;
  data[srcLength] = 0x80;
  const high = Math.floor((srcLength * 8) / 4294967296);
  const low = (srcLength * 8) >>> 0;
  data[total - 8] = (high >>> 24) & 255; data[total - 7] = (high >>> 16) & 255;
  data[total - 6] = (high >>> 8) & 255; data[total - 5] = high & 255;
  data[total - 4] = (low >>> 24) & 255; data[total - 3] = (low >>> 16) & 255;
  data[total - 2] = (low >>> 8) & 255; data[total - 1] = low & 255;
  const h = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
  const w = new Array(64);
  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = ((data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]) | 0;
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]; const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (k + s1 + ch + K[i] + w[i]) | 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + k) | 0;
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += ('00000000' + (h[i] >>> 0).toString(16)).slice(-8);
  return out;
}

function hexToBytes(value, width) {
  const hex = ('0'.repeat(width) + (value >>> 0).toString(16)).slice(-width);
  const bytes = new Array(hex.length);
  for (let i = 0; i < hex.length; i++) bytes[i] = hex.charCodeAt(i);
  return bytes;
}

function seedBytes(seed) {
  const bytes = new Array(seed.length);
  for (let i = 0; i < seed.length; i++) bytes[i] = seed.charCodeAt(i) & 255;
  return bytes;
}

// 種子長度不是 90 字元時（上游改版）走通用路徑：慢，但不受 block 佈局假設影響。
function powSearchGeneric(seed, start, deadline, now, difficulty) {
  const prefix = seedBytes(seed);
  const zeros = '0'.repeat(difficulty);
  for (let v = start; v < 0x7fffffff; v++) {
    if ((v & 255) === 0 && now() >= deadline) return { nonce: -1, cursor: v };
    const hex = sha256HexBytes(prefix.concat(hexToBytes(v, 16)));
    if (hex.slice(0, difficulty) === zeros) return { nonce: v, cursor: v + 1 };
  }
  return { nonce: -1, cursor: 0x7fffffff };
}

// 統一入口：先用 2-block 展開式求解器，再用通用實作驗算；驗不過就退回通用搜尋。
function powAttempt(seed, start, deadline, now, difficulty) {
  if (seed.length !== 90) return powSearchGeneric(seed, start, deadline, now, difficulty);
  const solved = powSolve(seed, start, deadline, now, powThreshold(difficulty));
  if (solved.nonce < 0) return solved;
  const hex = sha256HexBytes(seedBytes(seed).concat(hexToBytes(solved.nonce, 16)));
  if (hex.slice(0, difficulty) === '0'.repeat(difficulty)) return solved;
  return powSearchGeneric(seed, start, deadline, now, difficulty);
}
// 上游 CDNLah 挑戰：先回報通用瀏覽器指紋，再以公開 SHA-256 nonce 工作量證明換取 Cookie。
// 以下指紋欄位是通用瀏覽器描述，不是任何使用者憑據。
function cdnlahFingerprintPayload(params) {
  const get = key => (params ? params.get(key) || '' : '');
  return {
    ua: UA, platform: 'Win32', language: 'zh-CN', languages: ['zh-CN', 'zh', 'en'],
    hardware_concurrency: 8, device_memory: 8, max_touch_points: 5, webdriver: false, plugins_count: 5,
    screen_width: 1920, screen_height: 1080, color_depth: 24, avail_width: 1920, avail_height: 1040,
    device_pixel_ratio: 1, canvas_hash: '-1234567',
    webgl_renderer: 'ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)',
    webgl_vendor: 'Google Inc. (NVIDIA)', audio_hash: 'a71846d8', fonts_count: 42,
    cookie_enabled: true, local_storage: true, session_storage: true, collect_ms: 120,
    _n: get('n'), _t: parseInt(get('t'), 10) || 0, _s: get('s')
  };
}
const CDNLAH_STATE_KEY = 'cdnlah.pow';
const CDNLAH_STATE_TTL_MS = 15 * 60 * 1000;
// 挑戰流程照抄上游 fp.js / pow.v1.js，分成兩步：
//   1. 先回報通用瀏覽器指紋換 __cdnlah_fp，很多情況下這一步就放行了。
//   2. 仍被擋才做 SHA-256 工作量證明換 _chg_ab（Set-Cookie 帶一年有效期）。
// difficulty=4 期望 65536 次雜湊，裝置上約 26 秒，超過單次呼叫預算；因此把進度寫進
// storage 跨呼叫續算（實測舊 seed 45 秒後仍可驗），使用者再點一次即可接續。
async function cdnlahFingerprint(hg, html, ctx, timeoutMs) {
  try {
    let fpURL = '';
    for (const match of html.matchAll(/src=["']([^"']+)["']/gi)) {
      if (match[1].indexOf('__cdnlah/fp.js') >= 0) { fpURL = match[1]; break; }
    }
    if (!fpURL) return false;
    const params = new __URL(fpURL, SITE + '/').searchParams;
    const response = await hg.http.fetch({
      url: SITE + '/__cdnlah/fp', method: 'POST', body: { json: cdnlahFingerprintPayload(params) },
      headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Origin: SITE, Referer: SITE + '/' },
      responseType: 'text', signal: ctx ? ctx.signal : undefined, timeoutMs, retry: 0, credentials: 'include'
    });
    return response.status === 204 || response.status === 200 || !!response.ok;
  } catch { return false; }
}

async function cdnlahPow(hg, html, ctx, timeoutMs) {
  try {
    const configMatch = /id=["']__cdnlah_pow_config["'][^>]*>([^<]*)</i.exec(html);
    if (!configMatch) return false;
    const config = JSON.parse(configMatch[1]);
    let state = null;
    try { state = await hg.storage.get(CDNLAH_STATE_KEY); } catch { state = null; }
    const resumable = state && typeof state === 'object' && state.cfg && text(state.seed)
      && integer(state.counter) > 0 && Date.now() - (integer(state.savedAt) || 0) < CDNLAH_STATE_TTL_MS;
    const plan = resumable ? state : { cfg: config, seed: text(config.seed), counter: 1 };
    const seed = text(plan.seed);
    if (!seed) return false;
    const difficulty = Math.min(integer(plan.cfg.difficulty) || 4, 6);
    const budget = Math.max(6000, Math.min(Number(timeoutMs) || 30000, 30000) - 6000);
    const solved = powAttempt(seed, Math.max(1, integer(plan.counter) || 1), Date.now() + budget, Date.now, difficulty);
    if (!solved || solved.nonce < 0) {
      try {
        await hg.storage.set(CDNLAH_STATE_KEY, {
          cfg: plan.cfg, seed, counter: solved ? solved.cursor : Math.max(1, integer(plan.counter) || 1), savedAt: Date.now()
        });
      } catch { /* 續算紀錄只是加速手段。 */ }
      return false;
    }
    try { await hg.storage.set(CDNLAH_STATE_KEY, { cfg: plan.cfg, seed, counter: 0, savedAt: Date.now() }); } catch { /* 同上。 */ }
    const nonce = solved.nonce.toString(16);
    const form = {
      seed, nonce: '0'.repeat(Math.max(0, 16 - nonce.length)) + nonce,
      redirect: text(plan.cfg.redirect) || '/', challenge_cookie: text(plan.cfg.challenge_cookie)
    };
    form[text(plan.cfg.metadata_field) || 'challenge_metadata'] = text(plan.cfg.metadata_token);
    const verify = await hg.http.fetch({
      url: new __URL(text(plan.cfg.verify_path) || '/__cdnlah/pow/verify', SITE + '/').href,
      method: 'POST', body: { form },
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Origin: SITE, Referer: SITE + '/' },
      responseType: 'text', signal: ctx ? ctx.signal : undefined, timeoutMs, retry: 0, credentials: 'include'
    });
    return verify.ok || verify.status === 302 || verify.status === 303;
  } catch { return false; }
}

function decodeEntities(value) {
  return text(value)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}
function stripTags(value) { return decodeEntities(text(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')); }
function attr(tag, name) {
  const match = new RegExp('\\b' + name + '\\s*=\\s*([\\"\'])([\\s\\S]*?)\\1', 'i').exec(tag);
  return match ? decodeEntities(match[2]) : '';
}
function tagText(tag) { return stripTags(tag.replace(/^<[^>]*>/, '').replace(/<\/[^>]*>$/, '')); }
function absoluteURL(value, base) {
  const raw = decodeEntities(value);
  if (!raw || /^(?:javascript|data|#)/i.test(raw)) return '';
  try { return new __URL(raw, base || SITE + '/').href; } catch { return ''; }
}
function cleanTitle(raw) {
  let out = stripTags(raw);
  const cut = /^([\s\S]*?)\s+(?:-\s|_ )/.exec(out);
  if (cut) out = cut[1].trim();
  for (const suffix of ['在线观看', '免费观看', '高清完整版', '完整版', '全集', '在线播放', '高清', '免费']) {
    while (out.length > suffix.length && out.endsWith(suffix)) out = out.slice(0, -suffix.length).trim();
  }
  out = out.replace(/^[-_|·—\s]+|[-_|·—\s]+$/g, '');
  return out || stripTags(raw);
}
function episodeNumber(raw, fallback) {
  const match = /(?:第\s*0*(\d+)\s*[集话期])|(?:更新至|共|全)\s*0*(\d+)\s*[集话期]|(?:episode|ep)\s*#?\s*0*(\d+)/i.exec(text(raw));
  if (match) for (const group of match.slice(1)) if (group && integer(group) > 0) return integer(group);
  return integer(raw) || fallback || 1;
}
function isDetailHref(link) {
  const raw = decodeEntities(link);
  if (DETAIL_LINK.test(raw)) return true;
  try {
    const parsed = new __URL(raw, SITE + '/');
    const parts = parsed.pathname.split('/').filter(Boolean);
    return parts.length === 1 && numericID(parts[0].replace(/\.html$/i, ''));
  } catch { return false; }
}
function sourceIDFromURL(link) {
  const raw = decodeEntities(link);
  let path = raw, queryID = '';
  try {
    const parsed = new __URL(raw, SITE + '/');
    path = parsed.pathname;
    queryID = parsed.searchParams.get('id') || '';
  } catch {}
  if (numericID(queryID)) return queryID;
  const parts = path.replace(/\.html$/i, '').split('/').filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index--) {
    if (numericID(parts[index])) return parts[index];
    const tail = parts[index].split('-').pop();
    if (numericID(tail)) return tail;
  }
  return '';
}
function anchors(html) {
  const out = [];
  const pattern = /<a\b[^>]*href\s*=\s*(["'])([\s\S]*?)\1[^>]*>[\s\S]*?<\/a>/gi;
  let match;
  while ((match = pattern.exec(html))) out.push({ tag: match[0], href: decodeEntities(match[2]), index: match.index });
  return out;
}
function blockAround(html, index) {
  const back = Math.max(0, index - 4000), prefix = html.slice(back, index);
  const opens = [...prefix.matchAll(/<(li|div)\b[^>]*>/gi)];
  const start = opens.length ? back + opens[opens.length - 1].index : Math.max(0, index - 500);
  const after = html.slice(index, index + 4000);
  const close = /<\/(li|div)>/i.exec(after);
  const end = close ? index + close.index + close[0].length : Math.min(html.length, index + 1500);
  return html.slice(start, end);
}
function containerBlocks(html, classes) {
  const escaped = classes.map(name => name.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp('<(li|div)\\b[^>]*class="[^"]*(?:' + escaped + ')[^"]*"[^>]*>[\\s\\S]*?<\\/\\1>', 'gi');
  const out = [];
  let match;
  while ((match = pattern.exec(html))) out.push(match[0]);
  return out;
}
function classText(block, classes) {
  const escaped = classes.map(name => name.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp('class="[^"]*(?:' + escaped + ')[^"]*"[^>]*>([\\s\\S]*?)<\\/', 'i');
  return stripTags(regexExec(pattern, block)?.[0]);
}
function mapCard(block) {
  const links = anchors(block);
  const target = links.find(row => isDetailHref(row.href) && numericID(sourceIDFromURL(row.href)));
  if (!target) return null;
  const seriesID = sourceIDFromURL(target.href);
  let title = cleanTitle(firstText(attr(target.tag, 'title'), attr(target.tag, 'alt'), tagText(target.tag), classText(block, ['vodlist__title', 'module-item-title', 'post-title', 'title'])));
  if (!title) {
    for (const image of block.matchAll(/<img\b[^>]*>/gi)) {
      const alt = attr(image[0], 'alt');
      if (alt) { title = cleanTitle(alt); break; }
    }
  }
  if (!title) return null;
  const detailURL = absoluteURL(target.href, SITE + '/');
  let cover = '';
  for (const image of block.matchAll(/<img\b[^>]*>/gi)) {
    cover = absoluteURL(firstText(attr(image[0], 'data-original'), attr(image[0], 'data-src'), attr(image[0], 'src')), detailURL);
    if (cover) break;
  }
  if (!cover) cover = absoluteURL(firstText(attr(target.tag, 'data-original'), attr(target.tag, 'data-src')), detailURL);
  const remark = classText(block, REMARK_CLASSES);
  const count = episodeNumber(remark, 0);
  const item = {
    id: PROFILE.source + ':' + seriesID,
    title: truncate(title, 256),
    type: 'series',
    description: '',
    category: '短剧'
  };
  if (count > 0) item.episodeCount = count;
  if (remark) item.tags = [truncate(remark, 48)];
  if (cover) item.cover = { url: cover, headers: { Referer: SITE + '/' } };
  return item;
}
function cardsFrom(html) {
  const blocks = containerBlocks(html, CARD_CLASSES);
  const source = !blocks.length ? anchors(html).filter(row => isDetailHref(row.href)).map(row => blockAround(html, row.index)) : blocks;
  const items = [], seen = new Set();
  for (const block of source) {
    const item = mapCard(block);
    if (item && !seen.has(item.id)) { seen.add(item.id); items.push(item); }
  }
  return items;
}
function episodeLinks(html, pageURL, seriesID) {
  // 新版詳情頁的分集是 /{id}/{集數}/{線路} 這種路徑，例如 /644371/2/96；
  // 同一集會有多個線路（96/85/94），只留第一個。
  const episodePath = seriesID ? new RegExp('(?:^|/)' + seriesID + '/(\\d{1,6})(?:/\\d+)?/*$') : null;
  const rows = anchors(html);
  const byNumber = new Map();
  for (const row of rows) {
    const pathMatch = episodePath ? episodePath.exec(row.href) : null;
    if (!pathMatch && !PLAY_LINK.test(row.href)) continue;
    const label = cleanTitle(tagText(row.tag));
    if (!pathMatch && label && /APP|下载/i.test(label)) continue;
    const href = absoluteURL(row.href, pageURL);
    if (!href) continue;
    const number = pathMatch ? integer(pathMatch[1]) : episodeNumber(label, byNumber.size + 1);
    if (!(number > 0) || byNumber.has(number)) continue;
    const title = pathMatch ? (label && /^\d+$/.test(label) ? '第' + number + '集' : label || '第' + number + '集') : label;
    byNumber.set(number, { index: 0, number, title: truncate(title, 256), url: href });
  }
  const episodes = [...byNumber.values()].sort((a, b) => a.number - b.number);
  episodes.forEach((episode, at) => { episode.index = at + 1; });
  return episodes;
}
function decodeUnicode(value) {
  return text(value).replace(/\\?u([0-9a-fA-F]{4})/g, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : hex;
  });
}
function playerURL(body) {
  const data = /player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/i.exec(body);
  const fields = [
    /<source\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(body),
    data && /"url"\s*:\s*"([^"]+)"/i.exec(data[1]),
    /\$\.url\s*=\s*"([^"]+)"/i.exec(body),
    /"url"\s*:\s*"([^"]+\.(?:m3u8|mp4)[^"]*)"/i.exec(body),
    /(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*)/i.exec(body)
  ];
  for (const match of fields) {
    if (match && match[1]) return match[1].replace(/\\\//g, '/');
  }
  return '';
}
function normalizePlaybackURL(raw) {
  let out = text(raw).replace(/\\\//g, '/').replace(/^[,，;；]+|[,，;；]+$/g, '').trim();
  if (!out) return '';
  if (out.includes('p.') || out.includes('c1.')) {
    const parts = out.split('/');
    if (parts.length >= 3) {
      const folder = parts[parts.length - 2], decoded = decodeUnicode(folder);
      if (decoded !== folder) return parts.slice(0, parts.length - 2).join('/') + '/' + encodeURIComponent(decoded) + '/index.m3u8';
    }
  }
  return out;
}

var __factory = function createPlugin(hg) {
  async function fetchText(url, ctx, timeoutMs = 30000) {
    cancelled(hg, ctx);
    const request = () => hg.http.fetch({
      url,
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*', 'Accept-Language': 'zh-CN,zh;q=0.9', Referer: SITE + '/' },
      responseType: 'text', signal: ctx ? ctx.signal : undefined, timeoutMs,
      maxBytes: 8 * 1024 * 1024, retry: 1,
      // CDNLah 的通行證靠 Set-Cookie（__cdnlah_fp / _chg_ab）傳遞；credentials:'omit' 會丟棄
      // 這些 Cookie，導致解完挑戰後重試仍被 496，畫面永遠只有骨架卡。
      credentials: 'include'
    });
    let response = await request();
    const challenged = () => response.status === 496 || /__cdnlah_pow_config|Fingerprint Verification Required/i.test(text(response.data));
    if (challenged()) {
      const blocked = text(response.data);
      const fingerprinted = await cdnlahFingerprint(hg, blocked, ctx, timeoutMs);
      if (fingerprinted) response = await request();
      // 指紋放行是常態；只有仍被擋時才付 PoW 的代價。
      if (challenged() && await cdnlahPow(hg, text(response.data) || blocked, ctx, timeoutMs)) response = await request();
    }
    if (!response.ok) {
      const message = challenged() ? PROFILE.name + '需要完成瀏覽器驗證，請再試一次' : PROFILE.name + '暫時不可用';
      pluginError(hg, 'UPSTREAM_ERROR', message, { retryable: response.status >= 500 || response.status === 496, details: { status: response.status } });
    }
    return text(response.data);
  }

  async function catalog(page, category, ctx) {
    const html = await fetchText(PROFILE.catalogURL(category, page), ctx);
    const items = cardsFrom(html);
    if (!items.length) pluginError(hg, 'UPSTREAM_CHANGED', PROFILE.name + '目錄格式無效或為空');
    return items;
  }

  async function loadDetail(seriesID, ctx) {
    let lastError = null;
    for (const path of PROFILE.detailPaths) {
      const url = SITE + path.replace('{id}', seriesID);
      let html;
      try { html = await fetchText(url, ctx); }
      catch (error) {
        if (error && error.code === 'CANCELLED') throw error;
        lastError = error;
        continue;
      }
      const episodes = episodeLinks(html, url, seriesID);
      if (!episodes.length) { lastError = new Error('未解析到分集列表'); continue; }
      const metaTag = regexExec(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i, html)?.[0];
      const title = cleanTitle(firstText(
        classText(html, ['module-info-heading', 'detail-title', 'video-info-title', 'page-title']),
        regexExec(/<title\b[^>]*>([\s\S]*?)<\/title>/i, html)?.[0]
      ));
      if (!title) { lastError = new Error('未解析到標題'); continue; }
      const description = truncate(firstText(
        classText(html, ['module-info-introduction-content', 'detail-content', 'video-info-content', 'introduction_introEllipsis']),
        metaTag ? attr(metaTag, 'content') : ''
      ), 2000);
      let cover = '';
      const pic = containerBlocks(html, ['module-item-pic', 'detail-pic', 'video-info-pic', 'pic']);
      for (const block of pic.length ? pic : [html]) {
        for (const image of block.matchAll(/<img\b[^>]*>/gi)) {
          cover = absoluteURL(firstText(attr(image[0], 'data-original'), attr(image[0], 'data-src'), attr(image[0], 'src')), url);
          if (cover) break;
        }
        if (cover) break;
      }
      const category = truncate(classText(html, ['module-info-tag-link', 'detail-tag', 'video-info-actor']), 256);
      const item = { id: PROFILE.source + ':' + seriesID, title: truncate(title, 256), type: 'series', description, category: category || '短剧' };
      if (cover) item.cover = { url: cover, headers: { Referer: SITE + '/' } };
      return { item, episodes };
    }
    pluginError(hg, 'UPSTREAM_CHANGED', PROFILE.name + '詳情無法解析' + (lastError ? '：' + text(lastError.message).slice(0, 120) : ''));
  }

  function parseSeries(id) {
    const parts = text(id).split(':');
    const raw = parts[0] === PROFILE.source ? parts[1] : parts[0];
    return numericID(raw) ? raw : '';
  }
  function parseEpisode(id) {
    const parts = text(id).split(':');
    const raw = parts[0] === PROFILE.source ? parts[1] : parts[0];
    if (parts.length < 3 || !numericID(raw) || !integer(parts[2])) return null;
    return { seriesID: raw, number: integer(parts[2]) };
  }
  function normalizeCategory(categoryId) {
    const value = text(categoryId);
    return value === 'default' ? '' : value;
  }

  const plugin = {
    home: {
      async getSections(params, ctx) {
        const sections = [];
        for (const category of PROFILE.categories.slice(0, 3)) {
          const items = await catalog(1, normalizeCategory(category.id), ctx);
          sections.push({ id: category.id, title: category.label, layout: 'row', imageAspect: 'landscape', items });
        }
        return { items: sections, next: null };
      }
    },
    catalog: {
      getCategories() { return PROFILE.categories.map(category => ({ ...category })); },
      async list({ categoryId, cursor }, ctx) {
        const category = normalizeCategory(categoryId);
        let state = {};
        if (cursor) { try { state = JSON.parse(cursor); } catch { pluginError(hg, 'INVALID_ARGUMENT', '分頁游標無效'); } }
        if (!state || typeof state !== 'object' || Array.isArray(state)) pluginError(hg, 'INVALID_ARGUMENT', '分頁游標無效');
        const page = integer(state.page) || 1;
        const items = await catalog(page, category, ctx);
        return { items, next: JSON.stringify({ page: page + 1, categoryId: text(categoryId) }), total: items.length };
      }
    },
    search: {
      async search({ query }, ctx) {
        const keyword = truncate(query, 80);
        if (!keyword) return { items: [], next: null, total: 0 };
        const html = await fetchText(PROFILE.searchURL(keyword), ctx);
        const items = cardsFrom(html);
        return { items, next: null, total: items.length };
      }
    },
    media: {
      async getDetail({ id }, ctx) {
        const seriesID = parseSeries(id);
        if (!seriesID) pluginError(hg, 'INVALID_ARGUMENT', PROFILE.name + ' ID 無效');
        const { item, episodes } = await loadDetail(seriesID, ctx);
        return {
          ...item,
          playlists: [{ id: 'main', episodes: episodes.map(episode => ({
            id: PROFILE.source + ':' + seriesID + ':' + episode.number,
            index: episode.index,
            title: episode.title,
            label: '第' + episode.number + '集'
          })) }]
        };
      },
      async resolvePlayback({ episodeId }, ctx) {
        const parsed = parseEpisode(episodeId);
        if (!parsed) pluginError(hg, 'INVALID_ARGUMENT', PROFILE.name + ' 分集 ID 無效');
        const { episodes } = await loadDetail(parsed.seriesID, ctx);
        const episode = episodes.find(row => row.number === parsed.number);
        if (!episode) pluginError(hg, 'UPSTREAM_CHANGED', PROFILE.name + ' 找不到指定分集');
        const body = await fetchText(episode.url, ctx);
        const address = normalizePlaybackURL(playerURL(body));
        if (!/^https?:\/\//i.test(address)) pluginError(hg, 'UPSTREAM_CHANGED', PROFILE.name + ' 未返回播放位址');
        return {
          streams: [{ url: address, format: /\.m3u8(?:[?#]|$)/i.test(address) ? 'hls' : 'progressive', headers: { Referer: episode.url, 'User-Agent': UA } }],
          servers: [{ id: 'main', label: '主線路' }]
        };
      },
      matchUrl({ url }) {
        try {
          const parsed = new __URL(url);
          if (!PROFILE.hosts.includes(parsed.hostname)) return null;
          const seriesID = sourceIDFromURL(parsed.pathname);
          return numericID(seriesID) ? { mediaId: PROFILE.source + ':' + seriesID } : null;
        } catch { return null; }
      }
    }
  };
  plugin.matchUrl = plugin.media.matchUrl;
  return plugin;
}
  return { meta: meta, factory: __factory };
})();

/* =====================================================================
 * HPP 1.0 插件 → HGhubX v1 源 适配层
 * 由 tools/convert.mjs 自动拼接进每个 source.js，请勿手改。
 * ===================================================================== */

var meta = __LEGACY.meta;
var __factory = __LEGACY.factory;
__META = meta;

var __BASE = "";
(function () {
  var candidates = [];
  if (meta && meta.homepage) candidates.push(String(meta.homepage));
  if (meta && meta.linkDomains && meta.linkDomains.length) candidates.push("https://" + String(meta.linkDomains[0]));
  for (var i = 0; i < candidates.length; i++) {
    try {
      var u = new __URL(candidates[i]);
      if (u.origin && u.origin !== "null") { __BASE = u.origin; return; }
    } catch (e) { }
  }
})();

var __HG = null;
var __PLUGIN = null;
var __CTX = { signal: null, deadline: null, requestId: "hpp-compat" };

function __plugin() {
  if (!__PLUGIN) {
    if (!__HG) __HG = __makeHg();
    __PLUGIN = __factory(__HG);
  }
  return __PLUGIN;
}

function __userError(message) {
  var err = new Error(String(message));
  err.code = "APP_ERROR";
  err.userFacing = true;
  return err;
}

function __absUrl(raw) {
  var s = String(raw == null ? "" : raw).replace(/^\s+|\s+$/g, "");
  if (!s) return "";
  if (s.indexOf("data:") === 0) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (/^https?:\/\//i.test(s)) return s.replace(/^http:\/\//i, "https://");
  try {
    return new __URL(s, __BASE + "/").href.replace(/^http:\/\//i, "https://");
  } catch (e) {
    return "";
  }
}

/* ------------------------- 数字 ID ↔ 上游字符串 ID ------------------------- */

var __ID_BASE = 4000000000000000;
var __ID_SPAN = 500000000000000;
var __MAP_BUCKETS = 4;
var __MAP_LIMIT = 250;

function __hash52(text) {
  var hex = "";
  try {
    hex = host.crypto.hashHex("sha256", { dataHex: __hexEncode(__utf8Encode(String(text))) });
  } catch (e) {
    hex = "";
  }
  if (!hex) {
    var h = 5381;
    for (var i = 0; i < String(text).length; i++) h = ((h * 33) ^ String(text).charCodeAt(i)) & 0x7fffffff;
    return h;
  }
  return parseInt(hex.slice(0, 13), 16);
}

function __mapKey(id) { return "im" + (Number(id) % __MAP_BUCKETS); }

function __mapRead(key) {
  try {
    var raw = host.storage.get(key);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch (e) { return {}; }
}

function __rememberId(id, raw) {
  try {
    var key = __mapKey(id), map = __mapRead(key);
    map[String(id)] = String(raw);
    var keys = Object.keys(map);
    while (keys.length > __MAP_LIMIT) delete map[keys.shift()];
    host.storage.set(key, JSON.stringify(map));
  } catch (e) { }
}

function __lookupId(id) {
  try {
    var map = __mapRead(__mapKey(id));
    return map[String(id)] || "";
  } catch (e) { return ""; }
}

function __encId(raw) {
  var s = String(raw == null ? "" : raw);
  if (!s) return 0;
  if (/^\d{1,15}$/.test(s)) {
    var n = Number(s);
    if (n > 0 && n < __ID_BASE) return n;
  }
  var id = __ID_BASE + (__hash52(s) % __ID_SPAN);
  __rememberId(id, s);
  return id;
}

function __decId(id) {
  var n = Number(id);
  if (!isFinite(n) || n <= 0) throw __userError("影片编号无效");
  if (n >= __ID_BASE) {
    var raw = __lookupId(n);
    if (!raw) throw __userError("影片编号映射已失效，请重新从列表打开该影片");
    return raw;
  }
  return String(Math.floor(n));
}

/* --------------------------------- 映射 --------------------------------- */

function __num(v, dflt) {
  var n = Number(v);
  return isFinite(n) ? n : (dflt || 0);
}

function __pageArgs(input) {
  var page = Math.max(1, Math.floor(__num(input && input.page, 1)));
  var size = Math.min(40, Math.max(1, Math.floor(__num(input && input.size, 20))));
  return { page: page, size: size };
}

function __cursor(page) {
  return page > 1 ? String(page) : undefined;
}

// HPP 允许封面写成 {url, transform:{type:'aes-cbc',...}} 由客户端解密；
// v1 只接受 https 绝对地址，无法解密的封面直接丢弃，避免出现 [object Object]。
function __coverUrl(v) {
  if (!v) return "";
  if (typeof v === "string") return __absUrl(v);
  if (typeof v === "object") {
    if (v.transform) return "";
    return __coverUrl(v.url);
  }
  return "";
}

function __toCard(raw) {
  if (!raw) return null;
  var idValue = raw.id;
  if (idValue === undefined || idValue === null || idValue === "") return null;
  var id = __encId(idValue);
  if (!id) return null;
  var title = String(raw.title == null ? "" : raw.title).replace(/\s+/g, " ").replace(/^ | $/g, "");
  if (!title) title = String(idValue);
  var episodes = Math.max(1, Math.floor(__num(
    raw.episodeCount !== undefined ? raw.episodeCount
      : raw.totalEpisodes !== undefined ? raw.totalEpisodes
        : raw.episode_count !== undefined ? raw.episode_count : 1, 1)));
  var card = {
    id: id,
    title: title,
    cover: __coverUrl(raw.cover),
    description: String(raw.description == null ? "" : raw.description).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/^ | $/g, ""),
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 6).map(String) : [],
    score: __num(raw.score, 0),
    episode_count: episodes,
    total_episodes: Math.max(episodes, Math.floor(__num(raw.totalEpisodes, episodes))),
    hot: Math.floor(__num(raw.hot, 0)),
    like_count: 0,
    collect_count: 0,
    comment_count: 0,
    is_finished: raw.isFinished === true || raw.is_finished === true,
    is_original: 0
  };
  if (raw.year) card.tags = card.tags.concat(String(raw.year));
  return card;
}

function __cards(list) {
  var out = [], seen = {};
  for (var i = 0; i < (list || []).length; i++) {
    var card = __toCard(list[i]);
    if (!card) continue;
    if (seen[card.id]) continue;
    seen[card.id] = 1;
    out.push(card);
  }
  return out;
}

function __pageFrom(res, page, size) {
  var items = __cards((res && res.items) || []);
  var next = res ? res.next : null;
  var hasNext = next !== null && next !== undefined && next !== "" && next !== false;
  var total = Math.floor(__num(res && res.total, 0));
  var lowerBound = (page - 1) * items.length + items.length;
  if (total < lowerBound) total = lowerBound;
  if (hasNext && total <= lowerBound) total = lowerBound + 1;
  var pages = hasNext ? Math.max(page + 1, Math.ceil(total / size)) : page;
  if (!items.length && !hasNext) pages = page;
  return { items: items, pagination: { page: page, pages: pages, size: size, total: total } };
}

function __pickPlaylist(detail) {
  var lists = (detail && detail.playlists) || [];
  var best = null;
  for (var i = 0; i < lists.length; i++) {
    var eps = (lists[i] && lists[i].episodes) || [];
    if (!eps.length) continue;
    if (!best || eps.length > (best.episodes || []).length) best = lists[i];
  }
  return best;
}

function __episodeTitle(ep, index) {
  var label = ep && (ep.label || ep.title || ep.name);
  if (label) return String(label);
  var num = ep && (ep.episodeNumber || ep.index);
  return num ? "第 " + num + " 集" : "第 " + index + " 集";
}

async function __loadDetail(legacyId) {
  var detail = await __plugin().media.getDetail({ id: legacyId }, __CTX);
  if (!detail || !detail.playlists || !detail.playlists.length) {
    detail = detail || {};
    detail.playlists = [{ id: "main", label: "正片", episodes: [{ id: "1", index: 1, label: "正片" }] }];
  }
  return detail;
}

/* ------------------------------- 导出方法 ------------------------------- */

module.exports = {
  init: function () {
    try {
      __plugin();
    } catch (e) {
      throw e;
    }
    return { ok: true };
  },

  home: async function (input) {
    var args = __pageArgs(input);
    if (args.page > 1) {
      return { items: [], pagination: { page: args.page, pages: 1, size: args.size, total: 0 } };
    }
    var res = await __plugin().home.getSections({}, __CTX);
    var sections = (res && res.items) || [];
    var flat = [], seen = {};
    for (var i = 0; i < sections.length; i++) {
      var list = (sections[i] && sections[i].items) || [];
      for (var j = 0; j < list.length; j++) {
        var card = __toCard(list[j]);
        if (!card || seen[card.id]) continue;
        seen[card.id] = 1;
        flat.push(card);
        if (flat.length >= 60) break;
      }
      if (flat.length >= 60) break;
    }
    return {
      items: flat,
      pagination: { page: 1, pages: 1, size: flat.length || args.size, total: flat.length }
    };
  },

  category: async function (input) {
    var args = __pageArgs(input);
    var cate = String((input && input.cate) || "");
    if (!cate) throw __userError("分类参数无效");
    var res = await __plugin().catalog.list({ categoryId: cate, cursor: __cursor(args.page), sort: (input && input.sort) || null }, __CTX);
    return __pageFrom(res, args.page, args.size);
  },

  search: async function (input) {
    var args = __pageArgs(input);
    var keyword = String((input && input.q) || "").replace(/^\s+|\s+$/g, "");
    if (!keyword) {
      return { keyword: "", items: [], pagination: { page: 1, pages: 0, size: args.size, total: 0 } };
    }
    var svc = __plugin();
    if (!svc || !svc.search || typeof svc.search.search !== "function") {
      // 原插件没有搜索能力，返回空结果而不是崩
      return { keyword: keyword, items: [], pagination: { page: 1, pages: 0, size: args.size, total: 0 } };
    }
    var res = await svc.search.search({ query: keyword, cursor: __cursor(args.page) }, __CTX);
    var page = __pageFrom(res, args.page, args.size);
    return { keyword: keyword, items: page.items, pagination: page.pagination };
  },

  detail: async function (input) {
    var id = Number(input && input.id);
    if (!isFinite(id) || id <= 0) throw __userError("影片编号无效");
    var legacyId = __decId(id);
    var detail = await __loadDetail(legacyId);
    var playlist = __pickPlaylist(detail);
    var episodes = playlist ? playlist.episodes : [];
    var out = [];
    for (var i = 0; i < episodes.length; i++) {
      out.push({
        ep_num: i + 1,
        title: __episodeTitle(episodes[i], i + 1),
        duration: Math.max(0, Math.floor(__num(episodes[i] && (episodes[i].duration || episodes[i].durationSec), 0))),
        status: 1
      });
    }
    if (!out.length) out.push({ ep_num: 1, title: "正片", duration: 0, status: 1 });
    var title = String(detail.title == null ? "" : detail.title).replace(/\s+/g, " ").replace(/^ | $/g, "");
    return {
      id: id,
      title: title || String(legacyId),
      description: String(detail.description == null ? "" : detail.description).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/^ | $/g, ""),
      cover: __coverUrl(detail.cover),
      tags: Array.isArray(detail.tags) ? detail.tags.slice(0, 6).map(String) : [],
      score: __num(detail.score, 0),
      episode_count: out.length,
      total_episodes: Math.max(out.length, Math.floor(__num(detail.totalEpisodes, out.length))),
      episodes: out,
      counts: { like: 0, collect: 0, comment: 0, hot: Math.floor(__num(detail.hot, 0)) },
      author: { id: 1, name: String((meta && meta.name) || "官方"), avatar: "" },
      duration: out.length ? out[0].duration : 0,
      is_finished: detail.isFinished === true || detail.is_finished === true,
      is_original: 0
    };
  },

  playback: async function (input) {
    var id = Number(input && input.id);
    var epNo = Math.max(1, Math.floor(__num(input && input.ep, 1)));
    if (!isFinite(id) || id <= 0) throw __userError("影片编号无效");
    var legacyId = __decId(id);
    var detail = await __loadDetail(legacyId);
    var playlist = __pickPlaylist(detail);
    var episodes = playlist ? playlist.episodes : [];
    if (!episodes.length) throw __userError("该影片没有可播放的分集");
    if (epNo > episodes.length) throw __userError("第 " + epNo + " 集不存在");
    var ep = episodes[epNo - 1];
    var res = await __plugin().media.resolvePlayback({
      mediaId: legacyId,
      playlistId: playlist.id,
      episodeId: ep.id
    }, __CTX);

    var streams = (res && res.streams) || [];
    var chosen = null, fallback = null;
    for (var i = 0; i < streams.length; i++) {
      var s = streams[i] || {};
      var url = __absUrl(s.url);
      if (!/^https:\/\//i.test(url)) continue;
      var kind = String(s.kind || "media").toLowerCase();
      var isMediaUrl = /\.(m3u8|mp4|flv|ts|m4v|webm)(\?|$)/i.test(url);
      // kind=page/external 旧协议里是"打开网页播放"，但如果地址本身就是媒体文件，仍可直接播
      if ((kind === "page" || kind === "external" || kind === "iframe") && !isMediaUrl) continue;
      var row = { url: url, format: String(s.format || "").toLowerCase(), headers: s.headers };
      if (row.format === "hls" || /\.m3u8(\?|$)/i.test(url)) {
        if (!chosen || chosen.format !== "hls") chosen = row;
      } else if (!fallback) {
        fallback = row;
      }
      if (!chosen && !fallback) fallback = row;
    }
    var pick = chosen || fallback;
    if (!pick) {
      var direct = __absUrl(res && (res.url || res.videoUrl));
      if (/^https:\/\//i.test(direct)) pick = { url: direct, format: "" };
    }
    if (!pick) throw __userError("该集暂无可直接播放的地址");

    var out = {
      id: id,
      ep: epNo,
      title: String(detail.title || legacyId) + " " + __episodeTitle(ep, epNo),
      duration: Math.max(0, Math.floor(__num(ep && (ep.duration || ep.durationSec), 0))),
      video_url: pick.url,
      streams: { main: pick.url }
    };
    var headers = pick.headers || (res && res.headers);
    if (headers && typeof headers === "object") {
      var clean = {}, keys = Object.keys(headers);
      for (var k = 0; k < keys.length; k++) {
        var name = keys[k];
        if (!headers[name]) continue;
        clean[name] = String(headers[name]);
      }
      if (Object.keys(clean).length) out.headers = clean;
    }
    return out;
  }
};