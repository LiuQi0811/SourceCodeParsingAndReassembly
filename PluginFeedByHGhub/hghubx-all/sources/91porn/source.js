/* ------------------------------------------------------------------
 * HGhubX v1 视频源：91porn（91porn）
 * 由 HPP 1.0（HGhub）原始插件 hghub-plugins_1__91porn.js 自动转换，请勿手改。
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
var meta = {
  id: '91porn',
  name: '91porn',
  version: '1.1.8',
  protocol: 1,
  description: '91porn：分类、搜索、详情、MP4 播放与账号登录。验证码在内置网页完成（需支持网页登录的新版 HGhub）；主站与 sp2026 镜像独立登录。',
  author: 'community',
  kind: 'source',
  mature: true,
  features: ['webview'],
  linkDomains: ['91porn.com', 'sp2026.com'],
  defaultHeaders: {
    Referer: 'https://91porn.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
};

const SITE = 'https://91porn.com';
const MIRROR = 'https://sp2026.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
// 主站 91porn.com 有 Cloudflare 人机验证：cf_clearance 绑定「过验证时那一刻的 UA」，差一个版本号就 403。
// 插件拿不到 WKWebView 的 UA，只能在 403 时按候选逐个试，命中后记下来（同一会话内不再试）。
const UA_KEY = '91porn:ua:v1';
const SAFARI_UA = (function () {
  // 覆盖 iOS 16~27 的主/次版本；只有首次遇到 403 验证页时才会逐个试，命中后缓存，不会反复消耗
  const out = [];
  for (let major = 27; major >= 16; major--) {
    for (let minor = 6; minor >= 0; minor -= 6) {
      const v = major + '_' + minor;
      out.push('Mozilla/5.0 (iPhone; CPU iPhone OS ' + v + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/' +
        major + '.' + minor + ' Mobile/15E148 Safari/604.1');
    }
  }
  return out;
})();

const CATEGORIES = [
  { id: 'latest', label: '最近更新', q: '' },
  { id: 'ori', label: '91原创', q: 'category=ori&viewtype=basic' },
  { id: 'hot', label: '当前最热', q: 'category=hot&viewtype=basic' },
  { id: 'top', label: '本月最热', q: 'category=top&viewtype=basic' },
  { id: 'long', label: '10分钟以上', q: 'category=long&viewtype=basic' },
  { id: 'longer', label: '20分钟以上', q: 'category=longer&viewtype=basic' },
  { id: 'tf', label: '本月收藏', q: 'category=tf&viewtype=basic' },
  { id: 'rf', label: '最近加精', q: 'category=rf&viewtype=basic' },
  { id: 'hd', label: '高清', q: 'category=hd&viewtype=basic' },
  { id: 'topm', label: '每月最热', q: 'category=top&m=-1&viewtype=basic' },
  { id: 'md', label: '本月讨论', q: 'category=md&viewtype=basic' },
  { id: 'mf', label: '收藏最多', q: 'category=mf&viewtype=basic' },
];

var __factory = function (hg) {
  // 主站若返回 403，自动切到已配置的 sp2026 镜像；报告 2026-11-27 实测主站 403、镜像 200。
  // endpoint.current 仍保留用户所选线路，自动切换只在本次插件实例内生效。
  let autoOrigin = '', accountOriginMem = '', accountEpoch = 0;
  const ACCOUNT_ORIGIN = '91porn:accountOrigin:v1';
  function knownOrigin(value) { return value === SITE || value === MIRROR; }
  async function accountOrigin() {
    // 这里只保存选中的账号站点，不读取/复制密码或宿主隔离 Cookie。
    if (!hg.storage || !hg.storage.get) return accountOriginMem;
    const saved = await hg.storage.get(ACCOUNT_ORIGIN);
    accountOriginMem = knownOrigin(saved) ? saved : '';
    return accountOriginMem;
  }
  function origin() {
    if (accountOriginMem) return accountOriginMem;
    if (autoOrigin) return autoOrigin;
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) return cur.url.replace(/\/$/, '');
    return SITE;
  }

  // 免责声明页只是一个链接，index.php / v.php 可直接访问；语言靠 Cookie language=cn_CN 切到简体中文标题。
  // 游客仍显式选择语言；登录后必须去掉显式 Cookie，否则会覆盖宿主的网页登录会话。
  let uaOverride = '';

  function headers(target) {
    const isMain = !!(target && target.origin === SITE);
    return { 'User-Agent': isMain && uaOverride ? uaOverride : UA, Referer: origin() + '/' };
  }

  async function loadUa() {
    if (uaOverride) return uaOverride;
    try {
      if (!hg.storage || !hg.storage.get) return '';
      const v = await hg.storage.get(UA_KEY);
      if (v && typeof v === 'object' && v.origin === SITE && typeof v.ua === 'string') uaOverride = v.ua;
      else if (typeof v === 'string' && v.indexOf('iPhone') >= 0) uaOverride = v;
    } catch (e) {}
    return uaOverride;
  }

  function isChallenge(res) {
    return !!res && res.status === 403 && /Just a moment|安全验证|challenge|cf-chl|cf-browser-verification/i.test(String(res.data || ''));
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  function sleep(ms) {
    return new Promise(function (r) { if (typeof setTimeout === 'function') __setTimeout(r, ms); else r(); });
  }

  async function request(url, ctx, extra) {
    const saved = await accountOrigin();
    const target = new __URL(url);
    // guest:true 强制匿名会话（不注入宿主账号 Cookie），用于额度耗尽后的 7 天外降级
    const forceGuest = !!(extra && extra.guest === true);
    const useAccount = !forceGuest && ((saved && target.origin === saved) || (extra && extra.account === true && knownOrigin(target.origin)));
    if (target.origin === SITE) await loadUa();
    const build = function (ua) {
      const h = headers(target);
      if (ua) h['User-Agent'] = ua;
      if (useAccount) h['Accept-Language'] = 'zh-CN,zh;q=0.9,en;q=0.5';
      else h.Cookie = 'language=cn_CN';
      if (extra && extra.referer) h.Referer = extra.referer;
      if (extra && extra.contentType) h['Content-Type'] = extra.contentType;
      const req = {
        url,
        headers: h,
        responseType: 'text',
        timeoutMs: extra && extra.timeoutMs ? extra.timeoutMs : 15000,
        retry: extra && extra.retry !== undefined ? extra.retry : 1,
        credentials: useAccount ? 'include' : 'omit',
        maxBytes: 8 * 1024 * 1024,
        signal: ctx && ctx.signal,
      };
      if (extra && extra.body !== undefined) { req.method = 'POST'; req.body = extra.body; req.retry = 0; }
      return req;
    };
    const res = await hg.http.fetch(build(''));
    // 主站 Cloudflare：cf_clearance 与过验证时的 UA 绑定，换 UA 逐试，命中即记住
    if (target.origin === SITE && isChallenge(res) && hg.storage && hg.storage.set) {
      const tried = [uaOverride || UA];
      for (let i = 0; i < SAFARI_UA.length; i++) {
        const ua = SAFARI_UA[i];
        if (tried.indexOf(ua) >= 0) continue;
        tried.push(ua);
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
        let r2;
        try { r2 = await hg.http.fetch(build(ua)); } catch (e) { continue; }
        if (r2 && !isChallenge(r2) && r2.ok) {
          uaOverride = ua;
          try { await hg.storage.set(UA_KEY, { origin: SITE, ua: ua }); } catch (e) {}
          if (hg.log && hg.log.info) hg.log.info('主站人机验证已通过（UA ' + ua.slice(-40) + '）');
          return r2;
        }
      }
    }
    return res;
  }

  async function fetchHtml(url, ctx) {
    // 只对明确的站点故障换站；取消、认证、内容不存在不能借换线绕过去。
    let parsed;
    try { parsed = new __URL(url); } catch (_) { return (await request(url, ctx)).data; }
    const known = [SITE, MIRROR];
    const loggedInOrigin = await accountOrigin();
    const source = loggedInOrigin && known.indexOf(parsed.origin) >= 0 ? loggedInOrigin : parsed.origin;
    if (known.indexOf(source) < 0) {
      const res = await request(url, ctx);
      if (!res.ok) fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
      return res.data;
    }
    // 登录状态按精确 origin 隔离；坏站不能静默降级到另一个站的游客页面。
    const candidates = loggedInOrigin ? [source] : [source].concat(known.filter(function (o) { return o !== source; }));
    let lastError;
    for (let i = 0; i < candidates.length; i++) {
      if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
      const base = candidates[i];
      try {
        // 每站最多 6 秒、不在坏站原地重试，给镜像及后续解析留出调用预算。
        const res = await request(base + parsed.pathname + parsed.search, ctx, { referer: base + '/', timeoutMs: 6000, retry: 0 });
        if (res.ok) {
          // 不把「200 的人机验证/空页」记成健康线路。
          const body = String(res.data || '');
          if (!body.trim() || /<title>\s*(?:Just a moment|Access denied)|cf-chl-|id=["']challenge-form/i.test(body)) {
            fail('UPSTREAM_ERROR', '站点返回了验证页或空页面');
          }
          autoOrigin = base;
          if (i && hg.log && hg.log.info) hg.log.info('主线路不可用，已自动切换到 ' + base);
          return res.data;
        }
        const retryable = [403, 408, 429].indexOf(res.status) >= 0 || res.status >= 500;
        if (!retryable) fail(res.status === 404 ? 'NOT_FOUND' : res.status === 401 ? 'AUTH_REQUIRED' : 'UPSTREAM_CHANGED', '页面请求失败（HTTP ' + res.status + '），不自动换站');
        fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
      } catch (e) {
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
        if (!e || ['NETWORK', 'TIMEOUT', 'UPSTREAM_ERROR'].indexOf(e.code) < 0) throw e;
        lastError = e;
      }
    }
    throw lastError;
  }

  function encodeUrl(u) { try { return encodeURI(decodeURI(u)); } catch (e) { return encodeURI(u); } }
  function absUrl(href) {
    if (!href) return '';
    href = String(href).replace(/&amp;/g, '&');
    if (/^https?:\/\//i.test(href)) return encodeUrl(href);
    if (href.startsWith('//')) return encodeUrl('https:' + href);
    const o = origin();
    return encodeUrl(href.startsWith('/') ? o + href : o + '/' + href);
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function viewkeyOf(s) {
    const m = String(s || '').match(/viewkey=([0-9a-zA-Z]+)/);
    if (m) return m[1];
    return /^[0-9a-zA-Z]+$/.test(String(s || '')) ? String(s) : '';
  }

  function videoUrl(vk) { return origin() + '/view_video.php?viewkey=' + vk; }

  // 去掉站点插入的零宽/变体选择符混淆字符
  function clean(t) { return String(t || '').replace(/[\uFE00-\uFE0F\u200B-\u200F\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim(); }

  // 是否有下一页：只看分页条 .pagingnav 中是否存在 page=N+1 的链接（越界页站点会回落，不可按条目数判断）
  function hasNext(html, page) {
    const i = html.indexOf('class="pagingnav"');
    if (i < 0) return false;
    const block = html.slice(i, i + 4000);
    const re = /[?&;]page=(\d+)/g;
    let m;
    while ((m = re.exec(block))) if (parseInt(m[1], 10) === page + 1) return true;
    return false;
  }

  // 页面 <style> 里 display:none 的类（站点用它隐藏诱饵卡，类名会变，如 .col-lg-8 / .vh）
  function hiddenClasses(html) {
    const set = { 'col-lg-8': 1, vh: 1 };
    const re = /\.([A-Za-z][\w-]*)\s*\{\s*display\s*:\s*none/g;
    let m;
    while ((m = re.exec(html))) set[m[1]] = 1;
    return set;
  }

  // 越界页站点会回落到最后一页/第 1 页：分页条当前页（<span class="pagingnav">N</span>）与请求页不一致时视为无数据
  function pageMismatch(html, page) {
    if (page <= 1) return false;
    const m = html.match(/<span class="pagingnav">(\d+)<\/span>/);
    return !m || parseInt(m[1], 10) !== page;
  }

  function parseCards(html) {
    const hide = hiddenClasses(html);
    const doc = hg.html.parse(html);
    const items = [];
    const seen = {};
    const links = doc.select('a[href*="viewkey="]');   // 含 view_video_hd.php（高清栏目），统一用 viewkey 取 view_video.php
    for (let i = 0; i < links.length; i++) {
      const a = links[i];
      // 站点在列表里插入 .col-lg-8 / .vh 的隐藏诱饵卡（CSS display:none），跳过
      let hidden = false;
      for (let p = a.parent(), d = 0; p && d < 6; p = p.parent(), d++) {
        const cls = String(p.attr('class') || '').split(/\s+/);
        if (cls.some(function (c) { return hide[c]; })) { hidden = true; break; }
      }
      if (hidden) continue;
      const vk = viewkeyOf(a.attr('href'));
      if (!vk || seen[vk]) continue;
      const img = a.first('img');
      if (!img) continue;   // 只取带缩略图的卡片链接
      const tEl = a.first('bdi') || a.first('.video-title') || a.first('span.title');
      let title = clean(tEl ? tEl.text() : (a.attr('title') || ''));
      if (!title) continue;
      seen[vk] = 1;
      const item = { id: vk, title, type: 'movie' };
      const cover = img.attr('data-src') || img.attr('src');
      if (cover) item.cover = absUrl(cover);
      const dur = a.first('.duration');
      if (dur) { const note = dur.text().trim(); if (note) item.badge = note.slice(0, 8); }
      items.push(item);
    }
    return items;
  }

  function catQuery(id) {
    for (let i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i].q;
    return null;
  }

  async function listCategory(id, page, ctx) {
    const q = catQuery(id);
    if (q === null) fail('INVALID_ARGUMENT', '未知分类：' + id);
    let url = origin() + '/v.php';
    const qs = [];
    if (q) qs.push(q);
    if (page > 1) qs.push('page=' + page);
    if (qs.length) url += '?' + qs.join('&');
    const html = await fetchHtml(url, ctx);
    const items = pageMismatch(html, page) ? [] : parseCards(html);
    return { items, next: items.length && hasNext(html, page) ? String(page + 1) : null };
  }

  function decodeTitleBlock(html) {
    // 2026-11 起站点可能把标题用 hex/base64 + XOR 编码并在页面停留后才写回（m=0 时为明文）
    const m = html.match(/var m=(\d+),id="([^"]*)",at="([^"]*)",k="([^"]*)"/);
    if (!m || m[1] === '0' || !m[2]) return '';
    const mode = parseInt(m[1], 10), id = m[2], at = m[3], k = m[4];
    try {
      const doc = hg.html.parse(html);
      const el = doc.first('#' + id);
      const enc = el && el.attr(at);
      if (!enc || !k) return '';
      let bin = '';
      if (mode === 1) { for (let i = 0; i < enc.length; i += 2) bin += String.fromCharCode(parseInt(enc.substr(i, 2), 16)); }
      else {
        const src = mode === 2 ? enc.split('').reverse().join('') : enc;
        const bytes = hg.codec.base64Decode(src);
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        if (mode === 4) bin = bin.split('').reverse().join('');
      }
      const out = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j) ^ k.charCodeAt(j % k.length);
      return clean(hg.codec.utf8Decode(out));
    } catch (e) { return ''; }
  }

  function parseTitle(html) {
    const dec = decodeTitleBlock(html);
    if (dec) return dec;
    const h = html.match(/<h4 class="login_register_header"[^>]*>([\s\S]*?)<\/h4>/);
    if (h) { const t = clean(h[1].replace(/<[^>]*>/g, '')); if (t) return t; }
    const t = html.match(/<title>([\s\S]*?)<\/title>/);
    return t ? clean(t[1]).replace(/\s*-\s*91porn\s*$/i, '') : '';
  }

  // 页面里的 vbF0=strencode2("%3c%73…") 实为 escape 编码的 <source src='…'>（strencode2 = unescape）
  function decodeStrencode(html) {
    const out = [];
    const re = /strencode2?\("([^"]+)"/g;
    let m;
    while ((m = re.exec(html))) {
      let s = '';
      try { s = decodeURIComponent(m[1]); } catch (e) { s = m[1].replace(/%([0-9a-fA-F]{2})/g, function (_, x) { return String.fromCharCode(parseInt(x, 16)); }); }
      const src = s.match(/src='([^']+)'/) || s.match(/src="([^"]+)"/);
      if (src && /\.(mp4|m3u8)/i.test(src[1])) out.push(src[1]);
    }
    return out;
  }

  async function vlkUrl(html, pageUrl, ctx, opts) {
    const g = (html.match(/var vbG="([^"]+)"/) || [])[1];
    const t = (html.match(/vbGT="([^"]+)"/) || [])[1];
    if (!g || !t) return '';
    const body = JSON.stringify({
      g, t, ev: 'pointerdown', op: 2600 + Math.floor(Math.random() * 2000), mc: 8, tc: 0, sc: 1, kc: 0, wd: 0,
      gl: 'Apple GPU', sg: 0, nc: 0, pl: 5, lg: 2, ow: 1440, oh: 900, sw: 1440, sh: 900, tz: -480,
    });
    try {
      const res = await request(((opts && opts.base) || origin()) + '/vlk.php', ctx, {
        body, referer: pageUrl, contentType: 'text/plain', guest: !!(opts && opts.guest),
      });
      if (!res.ok) return '';
      const j = JSON.parse(String(res.data || '').trim());
      return j && typeof j.u === 'string' ? j.u : '';
    } catch (e) { if (e && ['CANCELLED', 'AUTH_REQUIRED', 'AUTH_EXPIRED', 'CONTENT_LOCKED'].indexOf(e.code) >= 0) throw e; return ''; }
  }

  // 游客可访问作品页，但新片播放器会被登录提示替换；不能报“解析器失效”。
  // 只检查可见正文，避免注释或脚本中的模板字符串误锁正常影片。
  function playbackRestriction(html) {
    const markup = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
    const visible = clean(markup.replace(/<[^>]*>/g, ' '));
    // 文案会随站点会话语言变化；限制提示块稳定地同时给出登录和注册链接。
    // 必须在同一个短的 <b> 块内出现，避免把页头登录和其他位置注册链接误合并。
    const loginGate = /<form\b[^>]*\bid\s*=\s*["']?loginForm(?=[\s"'>])/i.test(markup) ||
      Array.from(markup.matchAll(/<b\b[^>]*>((?:(?!<\/?b\b)[\s\S]){0,900})<\/b\s*>/gi)).some(function (m) {
        return /<a\b[^>]*\bhref\s*=\s*["']?[^>"'\s]*login\.php(?=[?\s"'>])/i.test(m[1]) &&
          /<a\b[^>]*\bhref\s*=\s*["']?[^>"'\s]*signup\.php(?=[?\s"'>])/i.test(m[1]);
      });
    if (loginGate || /最新视频仅限登录用户观看|游客可以观看\s*\d+\s*天前的视频|最新影片僅限登[錄入]用戶|遊客可以觀看\s*\d+\s*天前|new videos are for logged[- ]in members only|guests can watch videos older than\s+\d+\s+days/i.test(visible)) {
      return accountOriginMem ? '站点仍要求登录，请在插件账号中重新登录当前站点后重试' : '该新片仅限登录用户观看，请到插件账号登录；游客可观看发布满 3 天的影片';
    }
    return '';
  }

  // ---- 账号每日额度：注册未满 7 天的账号每天最多看 10 个「最新视频」，服务端按账号计数、0 点重置 ----
  // 该限制只拦最新片；发布满 7 天的作品走游客线路即可，不消耗任何额度。
  const QUOTA_KEY = '91porn:quota:v1';
  const URL_CACHE_KEY = '91porn:urlcache:v1';
  const URL_CACHE_TTL = 2 * 60 * 60 * 1000;
  const DEFAULT_LIMIT = 10;

  function localDayKey() {
    const d = new Date();
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function msToMidnight() {
    const now = new Date();
    const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0);
    return Math.max(60, Math.round((mid.getTime() - now.getTime()) / 1000));
  }

  async function readJson(key, def) {
    if (!hg.storage || !hg.storage.get) return def;
    try {
      const v = await hg.storage.get(key);
      if (v === undefined || v === null || v === '') return def;
      return typeof v === 'string' ? JSON.parse(v) : v;
    } catch (e) { return def; }
  }

  async function writeJson(key, value) {
    if (!hg.storage || !hg.storage.set) return;
    try { await hg.storage.set(key, value); } catch (e) {}
  }

  async function quotaState() {
    const today = localDayKey();
    const st = await readJson(QUOTA_KEY, null);
    if (!st || st.day !== today) return { day: today, used: 0, limit: DEFAULT_LIMIT };
    return { day: st.day, used: st.used || 0, limit: st.limit || DEFAULT_LIMIT };
  }

  async function quotaAdd(n) {
    const st = await quotaState();
    st.used = Math.min(st.limit, (st.used || 0) + (n || 1));
    await writeJson(QUOTA_KEY, st);
    return st;
  }

  // 只认「注册未满 7 天 / 每日 10 个最新视频 / 今日已达上限」这一组文案；
  // 不能和「游客仅限登录」混为一谈，否则会把限额错误地提示成需要重登。
  function quotaGate(html) {
    const markup = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
    const visible = clean(markup.replace(/<[^>]*>/g, ' '));
    // 文案可能不带「最新视频」四个字（如「今日观看次数已用完」「注册满 7 天后解除」），
    // 因此按「7 天 + 额度语义」组合判定，而不是死等某一个短语。
    const day = /(^|[^0-9])7\s*天|七[天日]|7\s*days?/i.test(visible);
    const quotaWord = /上限|限额|次数|额度|配额|limit|quota|maximum|reached/i.test(visible);
    const regWord = /注册|註冊|register|account created|joined/i.test(visible);
    const newest = /最新视频|最新影片|new videos?|newest videos?/i.test(visible);
    const strong = /今日(?:的)?观看次数已(?:用完|达上限|達上限)|今日(?:观看)?次数已用完|今日免费观看次数|今日免费次数已用完|you have reached (?:your )?daily (?:limit|quota)/i.test(visible) ||
      /注册(?:时间)?未满\s*7\s*天|注册未满七[天日]|注册不足\s*7\s*天|每日最多(?:可)?观看\s*\d+|每天最多(?:可)?观看\s*\d+|今日(?:观看)?已达上限|今日观看次数已(?:用完|達上限)|registered (?:for )?(?:less|fewer) than 7 days|up to \d+ (?:new )?videos? (?:per|each|a) day|daily (?:limit|quota)/i.test(visible) ||
      /註冊(?:時間)?未滿\s*7\s*天|每日最多(?:可)?觀看\s*\d+/i.test(visible);
    const combo = day && quotaWord && (regWord || newest);
    if (!strong && !combo) return null;
    const m = visible.match(/(\d{1,3})\s*个?(?:最新)?(?:视频|影片)/) ||
      visible.match(/(\d{1,3})\s*(?:new )?videos?/i) ||
      visible.match(/(?:上限|限额|额度)[^0-9]{0,6}(\d{1,3})/);
    const limit = m ? Math.max(1, Math.min(200, parseInt(m[1], 10))) : DEFAULT_LIMIT;
    return { limit: limit, text: visible.slice(0, 200) };
  }

  // 页面可见正文摘要：用于「既不是游客门也不是已知额度页」的第三种结构取证。
  // 去掉标签/脚本/注释和 http(s) 地址，避免把签名或账号相关串带进日志。
  function visibleText(html, n) {
    const markup = String(html || '').replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<[^>]*>/g, ' ');
    return clean(markup).replace(/https?:\/\/\S+/gi, '[url]').slice(0, n || 120);
  }

  // 账号门（与额度、游客门都不同）：站点明确要求「邮箱验证后才能进行下一步操作」。
  // 这种状态下账号能登录、能改设置，但任何作品页都不输出播放器——不是片子没了，也不是额度。
  function verifyGate(html) {
    const visible = visibleText(html, 600);
    if (!visible) return '';
    if (/邮箱验证|郵箱驗證|邮件验证|電郵驗證|email verification|verify your email/i.test(visible) &&
      /进行下一步|下一步操作|才能|验证发送到|已发送|verification (?:link|email) (?:has been )?sent|before you can/i.test(visible)) {
      return '账号需要完成邮箱验证：站点提示「你需要邮箱验证才能进行下一步操作」。到注册邮箱点开验证链接后即可正常播放；未验证状态下任何作品都不会给播放器。';
    }
    return '';
  }

  // 结构指纹：用来区分「页面被换成提示页」和「页面正常但播放器缺块」。
  // 只输出计数/类名/长度，不含正文凭据。
  function shapeOf(html, res) {
    const h = String(html || '');
    const cls = [];
    const re = /<div\b[^>]*\bclass\s*=\s*["']([^"']{0,80})["']/gi;
    let m;
    while ((m = re.exec(h)) && cls.length < 12) {
      if (/notice|alert|warn|error|tip|msg|gate|verify|limit|mask/i.test(m[1])) cls.push(m[1].trim());
    }
    return '字节 ' + h.length +
      '｜player_one ' + (/\bid=["']?player_one/.test(h) ? 1 : 0) +
      '｜vbG ' + (/var vbG=/.test(h) ? 1 : 0) +
      '｜source ' + (/<source\s+src=["']https?:/i.test(h) ? 1 : 0) +
      '｜vstat ' + (/vstat\.php/.test(h) ? 1 : 0) +
      '｜loginForm ' + (/\bid=["']?loginForm/.test(h) ? 1 : 0) +
      '｜提示类名 ' + (cls.length ? cls.join(',') : '无') +
      (res && res.url ? '｜落地 ' + String(res.url).replace(/\/\/.*?([\/?#]|$)/, '//…$1') : '');
  }

  function hasPlayer(html) {
    return /<(?:div|video)\b[^>]*(?:\bid\s*=\s*["']?player_one\b|\bclass\s*=\s*["'][^"']*\bvideo-container\b)/i.test(html) ||
      /var vbG="/.test(html) || /<source\s+src=["']https?:[^"']+\.(?:mp4|m3u8)/i.test(html);
  }

  function failQuota(st, guestBlocked) {
    const left = Math.max(0, (st.limit || DEFAULT_LIMIT) - (st.used || 0));
    const msg = '站点按账号限流：注册未满 7 天的账号每天最多观看 ' + (st.limit || DEFAULT_LIMIT) +
      ' 个最新视频，今日额度已用完（本地记录 ' + (st.used || 0) + '/' + (st.limit || DEFAULT_LIMIT) +
      (left === 0 ? '' : '，剩余 ' + left) + '）。' +
      (guestBlocked ? '该片发布不足 7 天，游客线路同样受限。' : '') +
      '发布满 7 天的影片不受限制，可直接观看；额度每天 0 点重置，账号注册满 7 天后自动解除。';
    fail('CONTENT_LOCKED', msg, {
      retryable: false,
      retryAfterSec: msToMidnight(),
      quota: { limit: st.limit || DEFAULT_LIMIT, used: st.used || 0, day: st.day },
    });
  }

  // 游客会话：不带宿主账号 Cookie。7 天前的作品游客能直接播，也就不占用账号额度。
  async function guestHtml(url, ctx) {
    const known = [SITE, MIRROR];
    let parsed;
    try { parsed = new __URL(url); } catch (_) { parsed = null; }
    const bases = parsed ? [parsed.origin].concat(known.filter(function (o) { return o !== parsed.origin; })) : known;
    let last = null;
    for (let i = 0; i < bases.length; i++) {
      try {
        const res = await request(bases[i] + (parsed ? parsed.pathname + parsed.search : ''), ctx, {
          guest: true, referer: bases[i] + '/', timeoutMs: 6000, retry: 0,
        });
        if (!res.ok) { last = res.status; continue; }
        const body = String(res.data || '');
        if (!body.trim()) { last = 0; continue; }
        return { html: body, base: bases[i] };
      } catch (e) {
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
        if (e && ['CANCELLED'].indexOf(e.code) >= 0) throw e;
        last = e && e.code;
      }
    }
    return null;
  }

  async function cachedUrl(vk) {
    const map = await readJson(URL_CACHE_KEY, {});
    const e = map[vk];
    if (!e || !e.url || !e.exp || e.exp < Date.now()) return '';
    return e.url;
  }

  async function cacheUrl(vk, url) {
    const map = await readJson(URL_CACHE_KEY, {});
    const now = Date.now();
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) if (!map[keys[i]] || map[keys[i]].exp < now) delete map[keys[i]];
    map[vk] = { url: url, exp: now + URL_CACHE_TTL };
    await writeJson(URL_CACHE_KEY, map);
  }

  function guessFormat(url) { return /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'progressive'; }

  // iOS/Safari 的硬件解码只支持 8 位 H.264；站内约 5% 的视频是 High 10（10 位），WebKit 直接报
  // MEDIA_ERR_SRC_NOT_SUPPORTED。读文件头前 4KB 里的 avcC（实测 60 部都在第 546~558 字节），profile_idc=110 即 10 位。
  // 探测失败（超时/网络）一律放行，宁可让播放器去试，也不误杀能播的视频。
  async function avcProfile(url, ctx) {
    try {
      const res = await hg.http.fetch({ url, headers: Object.assign({ Range: 'bytes=0-4095' }, streamHeaders()), responseType: 'bytes', timeoutMs: 6000, maxBytes: 64 * 1024, signal: ctx && ctx.signal });
      if (!res.ok && res.status !== 206) return 0;
      const b = res.data;
      for (let i = 0; i + 8 < b.length; i++) {
        if (b[i] === 0x61 && b[i + 1] === 0x76 && b[i + 2] === 0x63 && b[i + 3] === 0x43) return b[i + 5];   // 'avcC' 后：version, profile_idc
      }
    } catch (_) {}
    return 0;
  }

  function streamHeaders() {
    const h = headers();
    // 视频 CDN（nginx）对不带 Connection 头的 curl 类客户端会在 TLS 层断开；浏览器/AVPlayer 均带此头
    h.Connection = 'keep-alive';
    return h;
  }

  function accountState(html, base) {
    const doc = hg.html.parse(html);
    // 页面仍带登录表单时不能仅凭残留的退出链接宣称已登录。
    if (doc.first('form#loginForm')) return null;
    // 不能用 CLIPSHARE 是否存在来判登录：游客打开登录页时也会拿到它。
    // 必须由同源正文中的真实退出链接确认；脚本/注释中的样板不参与。
    const anchors = doc.select('a[href*="logout.php"], a[href*="login.php"]');
    for (let i = 0; i < anchors.length; i++) {
      let link;
      try { link = new __URL(anchors[i].attr('href'), base + '/'); } catch (_) { continue; }
      if (link.origin === base && /^\/logout\.php\/?$/.test(link.pathname)) {
        return { id: base, name: '91porn 已登录', description: '账号站点：' + new __URL(base).hostname + '；会话仅用于该站点' };
      }
    }
    if (doc.first('form#loginForm') || anchors.some(function (a) {
      try { const u = new __URL(a.attr('href'), base + '/'); return u.origin === base && u.pathname === '/login.php'; } catch (_) { return false; }
    })) return null;
    fail('UPSTREAM_CHANGED', '无法确认站点登录状态，请勿把空白页或验证页当作登录成功');
  }

  async function readAccount(base, ctx) {
    const res = await request(base + '/index.php', ctx, { account: true, referer: base + '/', timeoutMs: 10000, retry: 0 });
    if (res.status === 401) return null;
    if (res.status === 429) fail('RATE_LIMITED', '查询账号过于频繁，请稍后再试');
    if (!res.ok) fail(res.status === 403 ? 'INTERACTION_REQUIRED' : 'UPSTREAM_ERROR', '站点账号页面暂不可用，请稍后重试或重新网页登录');
    if (res.url && new __URL(res.url).origin !== base) fail('AUTH_INVALID', '账号确认页面发生跨站跳转，请在同一站点重新登录');
    return accountState(String(res.data || ''), base);
  }

  const api = {
    auth: {
      getMethods() {
        return { methods: [
          { id: 'web-mirror', label: '镜像站网页登录（sp2026.com，验证码在网页完成）' },
          { id: 'web-main', label: '主站网页登录（91porn.com）' },
        ], registerUrl: MIRROR + '/signup.php' };
      },
      async submit(params, ctx) {
        const id = params && params.methodId;
        const base = id === 'web-main' ? SITE : id === 'web-mirror' ? MIRROR : '';
        if (!base) fail('INVALID_ARGUMENT', '未知登录方式');
        if (!hg.env || !Array.isArray(hg.env.features) || hg.env.features.indexOf('webview') < 0 || !hg.webview || typeof hg.webview.open !== 'function') {
          fail('UNSUPPORTED', '当前 App 不支持内置网页登录，请安装带 iOS 登录入口的新版 HGhub；游客播放不受影响');
        }
        const epoch = ++accountEpoch;
        await hg.webview.open({ url: base + '/login.php', title: '91porn 登录 · ' + new __URL(base).hostname,
          doneWhen: { urlPrefix: base + '/index.php', cookieNames: ['CLIPSHARE'] }, timeoutSec: 600 });
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '登录已取消');
        const user = await readAccount(base, ctx);
        if (epoch !== accountEpoch || (ctx && ctx.signal && ctx.signal.aborted)) fail('CANCELLED', '账号操作已更新，请重试');
        if (!user) fail('AUTH_INVALID', '站点尚未确认登录，请在网页完成用户名、密码及验证码后再点完成');
        // 确认成功后才改变正在使用的账号站点；取消不会改之前的选择。
        await hg.storage.set(ACCOUNT_ORIGIN, base);
        accountOriginMem = base; autoOrigin = '';
        return { status: 'ok', user: user };
      },
      async getProfile(params, ctx) {
        const epoch = accountEpoch;
        const base = await accountOrigin();
        if (!base) return null;
        const user = await readAccount(base, ctx);
        if (epoch !== accountEpoch) fail('CANCELLED', '账号操作已更新，请重试');
        if (user) return user;
        await hg.storage.delete(ACCOUNT_ORIGIN); accountOriginMem = ''; autoOrigin = '';
        fail('AUTH_EXPIRED', '91porn 登录已失效，请在插件账号中重新登录');
      },
      async logout(params, ctx) {
        accountEpoch++;
        const base = await accountOrigin();
        try {
          if (base) await request(base + '/logout.php', ctx, { account: true, referer: base + '/', timeoutMs: 5000, retry: 0 });
        } catch (_) { /* 站点离线也必须完成本地退出 */ }
        let cleanupError;
        for (const site of [SITE, MIRROR]) {
          try { await hg.cookies.clear({ url: site + '/' }); } catch (e) { cleanupError = cleanupError || e; }
        }
        try { await hg.storage.delete(ACCOUNT_ORIGIN); } catch (e) { cleanupError = cleanupError || e; }
        accountOriginMem = ''; autoOrigin = '';
        if (cleanupError) throw cleanupError;
      },
    },
    endpoints: {
      list() {
        return [
          { id: 'main', label: '主站 91porn.com', url: SITE },
          { id: 'sp2026', label: '镜像 sp2026.com', url: MIRROR },
        ];
      },
    },

    home: {
      async getSections(params, ctx) {
        const html = await fetchHtml(origin() + '/index.php', ctx);
        const sections = [{ id: 'featured', title: '精选推荐', layout: 'grid', items: parseCards(html) }];
        try {
          const hot = await listCategory('hot', 1, ctx);
          if (hot.items.length) sections.push({ id: 'hot', title: '当前最热', layout: 'grid', items: hot.items });
        } catch (e) { /* 次要分区失败不影响首页 */ }
        return { items: sections.filter(function (s) { return s.items.length; }), next: null };
      },
    },

    catalog: {
      async getCategories() {
        return CATEGORIES.map(function (c) { return { id: c.id, label: c.label }; });
      },
      async list(params, ctx) {
        const id = (params && params.categoryId) || 'latest';
        return listCategory(id, pageOf(params && params.cursor), ctx);
      },
    },

    search: {
      async search(params, ctx) {
        const q = params && params.query ? String(params.query).trim().slice(0, 22) : '';
        if (!q) return { items: [], next: null };
        const page = pageOf(params && params.cursor);
        let url = origin() + '/search_result.php?search_id=' + encodeURIComponent(q) + '&search_type=search_videos';
        if (page > 1) url += '&page=' + page;
        let html = '';
        // 非 VIP 搜索有频率限制（「搜索太频繁，请 1 秒后再试」），等待后重试
        for (let i = 0; i < 4; i++) {
          html = await fetchHtml(url, ctx);
          if (!/搜索太频繁|too\s+frequent/i.test(html)) break;
          if (i === 3) fail('RATE_LIMITED', '搜索过于频繁，请稍后再试', { retryable: true, retryAfterSec: 2 });
          await sleep(1500);
        }
        const items = pageMismatch(html, page) ? [] : parseCards(html);
        return { items, next: items.length && hasNext(html, page) ? String(page + 1) : null };
      },
    },

    media: {
      async getDetail(params, ctx) {
        const vk = viewkeyOf(params && params.id);
        if (!vk) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const html = await fetchHtml(videoUrl(vk), ctx);
        const title = parseTitle(html) || vk;
        const verify = accountOriginMem ? verifyGate(html) : '';
        const quota = !verify && accountOriginMem ? quotaGate(html) : null;
        // 邮箱验证/账号额度只说明账号页受限，游客获准的旧片仍可能可播。
        // locked 会让宿主禁用按钮并跳过 resolvePlayback，因此这些门禁必须延后到
        // 解析阶段：先尝试既有游客线路，失败时仍返回明确的账号门禁错误。
        // 没有可恢复账号门禁的明确登录限制保持锁定，不改变站点访问权限。
        const lockReason = verify || quota ? '' : playbackRestriction(html);
        const detail = {
          id: vk,
          title,
          type: 'movie',
          playlists: [{
            id: 'main',
            label: '默认',
            episodes: [{ id: vk, index: 1, episodeNumber: 1, label: '播放', ...(lockReason ? { locked: true, lockReason: lockReason } : {}) }],
          }],
        };
        const poster = html.match(/poster="([^"]+)"/);
        if (poster) detail.cover = absUrl(poster[1]);
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const vk = viewkeyOf((params && (params.episodeId || params.mediaId)) || '');
        if (!vk) fail('INVALID_ARGUMENT', '缺少分集 ID');
        // 应用重启后先恢复账号站点，再构造页面 URL 和 /vlk.php 的同源 Referer。
        await accountOrigin();
        const pageUrl = videoUrl(vk);
        // 0) 两小时内解析过的地址直接复用：不重开作品页，也就不会再消耗账号当日额度（只存地址，不存 Cookie）
        const cached = await cachedUrl(vk);
        if (cached) {
          return { streams: [{ url: cached, kind: 'media', format: guessFormat(cached), headers: streamHeaders(), label: '复用线路（不占额度）' }] };
        }
        let html = await fetchHtml(pageUrl, ctx);
        const verify = accountOriginMem ? verifyGate(html) : '';
        const quota = !verify && accountOriginMem ? quotaGate(html) : null;
        const restriction = playbackRestriction(html);
        if (restriction && !quota && !verify) fail(accountOriginMem ? 'AUTH_EXPIRED' : 'AUTH_REQUIRED', restriction);
        let asGuest = false, guestBase = '';
        if (verify) {
          // 未验证账号拿不到播放器，但游客线路对 7 天外的作品仍然有效——先试一次再报错。
          const gh = await guestHtml(pageUrl, ctx);
          if (gh && !verifyGate(gh.html) && !quotaGate(gh.html) && !playbackRestriction(gh.html) && hasPlayer(gh.html)) {
            html = gh.html; guestBase = gh.base; asGuest = true;
            if (hg.log && hg.log.info) hg.log.info('账号未完成邮箱验证，已改走游客线路播放');
          } else {
            fail('INTERACTION_REQUIRED', verify, { retryable: false });
          }
        } else if (quota) {
          const st = await quotaState();
          // 额度用完先换游客会话重取一次：发布满 7 天的作品游客能直接播，不占任何账号额度。
          const gh = await guestHtml(pageUrl, ctx);
          if (gh && !quotaGate(gh.html) && !playbackRestriction(gh.html) && hasPlayer(gh.html)) {
            html = gh.html;
            guestBase = gh.base;
            asGuest = true;
            if (hg.log && hg.log.info) hg.log.info('账号今日额度已用 ' + (st.used || 0) + '/' + (st.limit || DEFAULT_LIMIT) + '，改走游客线路（不占额度）');
          } else {
            failQuota(st, !!(gh && (playbackRestriction(gh.html) || !hasPlayer(gh.html))));
          }
        }
        // 没有播放器标记不是删除证据；只在站点明确写明下架或 HTTP 404 时返回 NOT_FOUND。
        if (/<title\b[^>]*>\s*(?:deleted|video not found|video has been removed|视频不存在|视频已删除)\s*<\/title\s*>/i.test(html)) {
          fail('NOT_FOUND', '站点明确标记该视频不存在或已删除');
        }
        const playerMarkup = /<(?:div|video)\b[^>]*(?:\bid\s*=\s*["']?player_one\b|\bclass\s*=\s*["'][^"']*\bvideo-container\b)/i.test(html);
        // 只有账号会话成功打开带播放器的作品页时才计一次额度；游客线路和失败页都不计。
        if (!asGuest && accountOriginMem && playerMarkup) await quotaAdd(1);
        const urls = [];
        // 1) 真实地址：页面脚本在用户交互后 POST /vlk.php 取得（strencode 里的是带旧签名的兜底地址）
        // 签名 Referer 必须与真正取到播放器的那一站同源；非游客路径按当前 origin（含自动换站）现算
        const signPage = asGuest && guestBase ? guestBase + '/view_video.php?viewkey=' + vk : videoUrl(vk);
        const real = await vlkUrl(html, signPage, ctx, { guest: asGuest, base: asGuest ? guestBase : '' });
        if (real) urls.push(real);
        // 2) 兜底：strencode2(escape) 解码 + 注释里的 <source>
        const fb = decodeStrencode(html);
        for (let i = 0; i < fb.length; i++) if (urls.indexOf(fb[i]) < 0) urls.push(fb[i]);
        // 3) 最后兜底：<source>（多在 HTML 注释里，常为旧节点）
        const srcRe = /<source src=["']([^"']+\.(?:mp4|m3u8)[^"']*)["']/g;
        let m;
        if (!urls.length) while ((m = srcRe.exec(html))) if (urls.indexOf(m[1]) < 0) urls.push(m[1]);
        if (!urls.length) {
          const host = new __URL(videoUrl(vk)).hostname;
          // 页面正文摘要：下次再遇到「既不是游客门也不是额度页」的结构，能直接从日志看出站点写了什么，
          // 不用再靠截图猜。只取可见正文前 60 字，不含 Cookie/地址/账号。
          let excerpt = '';
          if (!playerMarkup) {
            excerpt = visibleText(html, 120);
            if (excerpt && hg.log && hg.log.info) hg.log.info('作品页无播放器｜账号页正文：' + visibleText(html, 300));
            if (hg.log && hg.log.info) hg.log.info('账号页结构：' + shapeOf(html));
            // 账号会话下的第三种门：再取一次游客页作对照，把两段正文都留在日志里，
            // 一次就能分清「账号被限」和「页面结构变了」，不用再让用户截图。
            if (accountOriginMem && !asGuest) {
              try {
                const ghost = await guestHtml(pageUrl, ctx);
                if (ghost) {
                  const gtext = visibleText(ghost.html, 300);
                  const ggate = playbackRestriction(ghost.html) || (quotaGate(ghost.html) ? '额度文案' : '');
                  if (hg.log && hg.log.info) hg.log.info('对照游客页（' + new __URL(ghost.base).hostname + '）｜门禁：' + (ggate || '无') + '｜正文：' + gtext);
                  if (hg.log && hg.log.info) hg.log.info('游客页结构：' + shapeOf(ghost.html));
                }
              } catch (e) {}
            }
            if (excerpt && hg.log && hg.log.info) hg.log.info('提示：账号页未命中游客门/额度门，请看上面两段正文定位结构');
          }
          fail('UPSTREAM_CHANGED', '未取得播放地址（站点 ' + host + '；' +
            (accountOriginMem ? '已配置账号会话' : '游客模式') + '；' +
            (playerMarkup ? '有播放器标签但没有可用播放地址' : '页面未提供播放器标签或可用播放地址') + '）' +
            (excerpt ? '。页面正文开头：「' + excerpt + '」' : '') + '。尚无证据表明作品已删除');
        }
        const mp4 = absUrl(urls[0]);
        if (guessFormat(mp4) === 'progressive') {
          const profile = await avcProfile(mp4, ctx);
          if (profile === 110 || profile === 122 || profile === 244) {
            const e = new hg.PluginError('UNSUPPORTED', '这部视频是 10 位色深（H.264 ' + (profile === 110 ? 'High 10' : 'profile ' + profile) + '），iPhone 的播放器无法解码，站点也没有提供其它清晰度');
            throw e;
          }
        }
        const finalUrls = urls.map(absUrl);
        // 缓存首条地址，2 小时内重看同一作品不再请求作品页（额度只按作品页渲染计）
        if (finalUrls.length) await cacheUrl(vk, finalUrls[0]);
        return {
          streams: finalUrls.map(function (u, i) {
            return { url: u, kind: 'media', format: guessFormat(u), headers: streamHeaders(), label: (asGuest ? '游客线路' : '线路') + ' ' + (i + 1) };
          }),
        };
      },
    },
  };

  // 已确认不可播记录；不试播、不扫描，网络故障/取消/未知解析错误不拉黑。
  const HIDDEN_KEY = '91porn:hidden:v1';
  let hidden = null;
  async function hiddenState() {
    if (!hidden) {
      const saved = await readJson(HIDDEN_KEY, {});
      hidden = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    }
    const now = Date.now();
    Object.keys(hidden).forEach(function (k) { if (!hidden[k] || hidden[k].until <= now) delete hidden[k]; });
    return hidden;
  }
  async function hiddenId(id) {
    await accountOrigin();
    return (accountOriginMem || origin()) + '|' + (accountOriginMem ? 'account' : 'guest') + '|' + viewkeyOf(id);
  }
  async function markHidden(id, code) {
    const durations = { CONTENT_LOCKED: 3600000, INTERACTION_REQUIRED: 3600000,
      AUTH_REQUIRED: 3600000, NOT_FOUND: 86400000, UNSUPPORTED: 86400000 };
    if (!durations[code] || !viewkeyOf(id)) return;
    const state = await hiddenState(), key = await hiddenId(id);
    state[key] = { code: code, until: Date.now() + durations[code] };
    const keys = Object.keys(state).sort(function (a,b) { return state[b].until - state[a].until; });
    keys.slice(500).forEach(function (k) { delete state[k]; });
    await writeJson(HIDDEN_KEY, state);
  }
  async function filterItems(items) {
    const state = await hiddenState();
    const out = [];
    for (let i=0; i<items.length; i++) {
      if (!state[await hiddenId(items[i].id)]) out.push(items[i]);
    }
    return out;
  }
  // 原始 next 保持不变：某页被过滤为空也不能把后续分页截断。
  for (const entry of [[api.catalog, 'list'], [api.search, 'search']]) {
    const original = entry[0][entry[1]];
    entry[0][entry[1]] = async function (params, ctx) {
      const result = await original(params, ctx);
      return Object.assign({}, result, { items: await filterItems(result.items) });
    };
  }
  const originalHome = api.home.getSections;
  api.home.getSections = async function (params, ctx) {
    const result = await originalHome(params, ctx), sections = [];
    for (const section of result.items) {
      const items = await filterItems(section.items);
      if (items.length) sections.push(Object.assign({}, section, { items: items }));
    }
    return Object.assign({}, result, { items: sections });
  };
  const originalResolve = api.media.resolvePlayback;
  api.media.resolvePlayback = async function (params, ctx) {
    const id = params && (params.episodeId || params.mediaId);
    try {
      const result = await originalResolve(params, ctx);
      const state = await hiddenState(), key = await hiddenId(id);
      if (state[key]) { delete state[key]; await writeJson(HIDDEN_KEY, state); }
      return result;
    } catch (e) {
      await markHidden(id, e && e.code);
      throw e;
    }
  };
  // 登录/退出成功即清除权限旧记录；失败或取消不能抹掉旧状态。
  for (const method of ['submit', 'logout']) {
    const original = api.auth[method];
    api.auth[method] = async function (params, ctx) {
      const result = await original(params, ctx);
      hidden = {};
      await writeJson(HIDDEN_KEY, hidden);
      return result;
    };
  }
  return api;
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