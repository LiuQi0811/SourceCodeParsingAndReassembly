/* ------------------------------------------------------------------
 * HGhubX v1 视频源：黄果短剧（zhenguojian.huangguo）
 * 由 HPP 1.0（HGhub）原始插件 hghub-hongguo-plugins__huangguo.js 自动转换，请勿手改。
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
  id: 'zhenguojian.huangguo',
  name: '黄果短剧',
  version: '0.6.15',
  protocol: 1,
  description: '黄果短剧站点源：首页、分类、搜索、详情、HLS 播放与图文。封面走站点公开的 AES-CBC 图片协议。',
  author: 'CoderL98/hghub-plugins (adapted)',
  kind: 'source',
  mature: true,
  linkDomains: ['huangguoai.com', 'www.huangguoai.com', 'huangguoai.ai'],
  defaultHeaders: {
    Referer: 'https://huangguoai.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
  settings: [
    { key: 'preferHevc', type: 'switch', label: '优先 HEVC 线路', default: false },
  ],
  homepage: 'https://github.com/CoderL98/hghub-plugins',
};

const FALLBACK_ORIGIN = 'https://huangguoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const COVER_KEY_B64 = 'ZjVkOTY1ZGY3NTMzNjI3MA==';
const COVER_IV_B64 = 'OTdiNjAzOTRhYmMyZmJlMQ==';
const IMG_HOSTS = {
  'pic.drleao.cn': true,
  'pic.eanfog.cn': true,
  'pic.zdmhyg.cn': true,
  'pic.tuafjz.cn': true,
};
const STATIC_CATES = [
  { id: '24', label: 'AI短剧', route: 'ai-duanju' },
  { id: '25', label: 'AI漫剧', route: 'ai-manju' },
  { id: '26', label: 'AI换脸', route: 'ai-huanlian' },
  { id: '27', label: 'AI魔改', route: 'ai-mogai' },
];
const RANK_CATES = [
  { id: 'rank:hot', label: '热播榜', rank: 'hot' },
  { id: 'rank:recommend', label: '推荐榜', rank: 'recommend' },
  { id: 'rank:potential', label: '潜力榜', rank: 'potential' },
];
const SORTS = [
  { id: 'latest', label: '最新更新' },
  { id: 'hot', label: '当前热播' },
  { id: 'original', label: '独家原创' },
  { id: 'random', label: '随机推荐' },
];

var __factory = function (hg) {
  const preferHevc = hg.settings.get('preferHevc') === true;
  let cateCache = null;

  function origin() {
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) return cur.url.replace(/\/$/, '');
    return FALLBACK_ORIGIN;
  }

  function headers() {
    const o = origin();
    return {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': UA,
      Referer: o + '/',
      Origin: o,
    };
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  function asData(res, label) {
    if (!res.ok) fail('UPSTREAM_ERROR', label + '暂时不可用（HTTP ' + res.status + '）');
    const body = res.data;
    if (!body || typeof body !== 'object') fail('UPSTREAM_CHANGED', label + '返回结构已变化');
    if (body.status === 0) fail('UPSTREAM_ERROR', body.msg || label + '失败');
    if (body.data !== undefined) return body.data;
    return body;
  }

  async function getJson(path, query, ctx, label) {
    const res = await hg.http.fetch({
      url: origin() + path,
      query,
      headers: headers(),
      responseType: 'json',
      timeoutMs: 15000,
      retry: 1,
      signal: ctx && ctx.signal,
      credentials: 'omit', cache: { ttlSec: 300, staleIfErrorSec: 86400 }
    });
    return asData(res, label || path);
  }

  async function postJson(path, json, ctx, label) {
    const res = await hg.http.fetch({
      url: origin() + path,
      method: 'POST',
      headers: headers(),
      body: { json: json || {} },
      responseType: 'json',
      timeoutMs: 20000,
      signal: ctx && ctx.signal
    });
    return asData(res, label || path);
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function nextCursor(pagination, page, itemCount) {
    if (pagination && typeof pagination === 'object') {
      const pages = Number(pagination.pages) || 0;
      const total = Number(pagination.total) || 0;
      const size = Number(pagination.size) || itemCount || 20;
      if (pages > 0) return page < pages ? String(page + 1) : null;
      if (total > 0) return page * size < total ? String(page + 1) : null;
    }
    if (itemCount >= 20) return String(page + 1);
    return null;
  }

  function parseTime(value) {
    if (value == null || value === '') return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value > 1e12 ? value : Math.floor(value * 1000);
    }
    const s = String(value).trim().replace(' ', 'T');
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : undefined;
  }

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }

  function coverRef(url) {
    if (!url) return undefined;
    const href = String(url);
    let host = '';
    try { host = new __URL(href).hostname; } catch (_) { return href; }
    if (!IMG_HOSTS[host]) return href;
    return {
      url: href,
      transform: { type: 'aes-cbc', key: COVER_KEY_B64, iv: COVER_IV_B64, padding: 'none' },
    };
  }

  function tagList(tags) {
    if (!Array.isArray(tags)) return undefined;
    const out = [];
    for (let i = 0; i < tags.length && out.length < 20; i++) {
      const t = tags[i];
      const name = typeof t === 'string' ? t : (t && t.name);
      if (name) out.push(String(name));
    }
    return out.length ? out : undefined;
  }

  function authorOf(raw) {
    if (!raw || typeof raw !== 'object') return undefined;
    const id = raw.id != null ? String(raw.id) : '';
    const name = raw.name ? String(raw.name) : '';
    if (!id && !name) return undefined;
    const a = { id: id || name, name: name || id };
    const avatar = coverRef(raw.avatar);
    if (avatar) a.avatar = avatar;
    if (num(raw.followers) != null) a.followers = num(raw.followers);
    return a;
  }

  function videoItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = raw.id != null ? String(raw.id) : (raw.video_id != null ? String(raw.video_id) : '');
    if (!id) return null;
    const title = String(raw.title || '').trim();
    if (!title) return null;
    const episodeCount = num(raw.episode_count);
    const totalEpisodes = num(raw.total_episodes);
    const item = {
      id,
      title,
      type: 'short',
      entryEpisodeId: '1',
    };
    const cover = coverRef(raw.cover);
    if (cover) item.cover = cover;
    const desc = raw.description || raw.synopsis;
    if (desc) item.description = String(desc);
    const tags = tagList(raw.tags);
    if (tags) item.tags = tags;
    const score = num(raw.score);
    if (score != null) item.score = score;
    const publishedAt = parseTime(raw.created_at);
    if (publishedAt != null) {
      item.publishedAt = publishedAt;
      item.year = new Date(publishedAt).getFullYear();
    }
    if (raw.is_finished === true) item.status = 'finished';
    else if (raw.is_finished === false) item.status = 'ongoing';
    if (episodeCount != null) item.episodeCount = episodeCount;
    if (totalEpisodes != null && totalEpisodes > 0) item.totalEpisodes = totalEpisodes;
    const durationSec = num(raw.duration);
    if (durationSec != null) item.durationSec = durationSec;
    const likes = num(raw.like_count) || num(raw.metrics && raw.metrics.like);
    const favorites = num(raw.collect_count) || num(raw.metrics && raw.metrics.collect);
    const comments = num(raw.comment_count) || num(raw.metrics && raw.metrics.comment);
    const plays = num(raw.hot) || num(raw.metrics && raw.metrics.play);
    const stats = {};
    if (plays != null) stats.plays = plays;
    if (plays != null) stats.hot = plays;
    if (likes != null) stats.likes = likes;
    if (favorites != null) stats.favorites = favorites;
    if (comments != null) stats.comments = comments;
    if (Object.keys(stats).length) item.stats = stats;
    const author = authorOf(raw.author);
    if (author) item.author = author;
    if (raw.is_original) item.badge = '原创';
    else if (raw.is_hot) item.badge = '热播';
    else if (raw.rank != null) item.badge = '#' + raw.rank;
    return item;
  }

  function itemsOf(data) {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.list)) return data.list;
    if (Array.isArray(data.videos)) return data.videos;
    return [];
  }

  function mapVideos(data) {
    const out = [];
    const seen = {};
    const rows = itemsOf(data);
    for (let i = 0; i < rows.length; i++) {
      const item = videoItem(rows[i]);
      if (!item || seen[item.id]) continue;
      seen[item.id] = true;
      out.push(item);
    }
    return out;
  }

  function pageResult(data, cursor) {
    const page = pageOf(cursor);
    const items = mapVideos(data);
    const pagination = data && data.pagination;
    return {
      items,
      next: nextCursor(pagination, page, items.length),
      total: pagination && num(pagination.total),
    };
  }

  async function loadCates(ctx) {
    if (cateCache) return cateCache;
    try {
      const data = await getJson('/api/site/categories/video', undefined, ctx, '分类');
      const rows = itemsOf(data);
      const cats = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.id == null) continue;
        cats.push({
          id: String(row.id),
          label: String(row.name || row.title || row.id),
          route: row.route ? String(row.route) : undefined
        });
      }
      if (cats.length) {
        cateCache = cats;
        return cats;
      }
    } catch (_) {}
    cateCache = STATIC_CATES.map(function (c) { return { id: c.id, label: c.label, route: c.route }; });
    return cateCache;
  }

  function routeOf(categoryId, cats) {
    for (let i = 0; i < cats.length; i++) {
      if (cats[i].id === categoryId) return cats[i].route;
    }
    for (let j = 0; j < STATIC_CATES.length; j++) {
      if (STATIC_CATES[j].id === categoryId) return STATIC_CATES[j].route;
    }
    return undefined;
  }

  function episodesFrom(detail) {
    const raw = detail && Array.isArray(detail.episodes) ? detail.episodes : [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const ep = raw[i];
      if (!ep || typeof ep !== 'object') continue;
      const no = num(ep.ep_num);
      if (no == null || no <= 0) continue;
      const e = {
        id: String(no),
        index: no,
        episodeNumber: no,
        label: String(no),
      };
      if (ep.title) e.title = String(ep.title);
      const dur = num(ep.duration);
      if (dur != null) e.durationSec = dur;
      if (ep.status === 0) {
        e.locked = true;
        e.lockReason = '暂不可播';
      }
      out.push(e);
    }
    out.sort(function (a, b) { return a.index - b.index; });
    if (out.length) return out;
    const count = num(detail && detail.episode_count) || 1;
    const fallback = [];
    for (let n = 1; n <= count; n++) {
      fallback.push({ id: String(n), index: n, episodeNumber: n, label: String(n) });
    }
    return fallback;
  }

  function streamEntry(url, opts) {
    const s = {
      url,
      kind: 'media',
      format: 'hls',
      headers: {
        Referer: origin() + '/',
        'User-Agent': UA,
      },
    };
    if (opts.codec) s.codec = opts.codec;
    if (opts.label) s.label = opts.label;
    if (opts.cdnKey && opts.cdnValue) s.headers[opts.cdnKey] = opts.cdnValue;
    return s;
  }

  async function listVideos(query, cursor, ctx, label) {
    const page = pageOf(cursor);
    const q = Object.assign({ page: page }, query || {});
    const data = await getJson('/api/videos', q, ctx, label || '列表');
    return pageResult(data, cursor);
  }

  return {
    endpoints: {
      list() {
        return [
          { id: 'main', label: '主站', url: FALLBACK_ORIGIN },
        ];
      },
    },

    home: {
      async getSections(params, ctx) {
        const cats = await loadCates(ctx);
        const latest = await listVideos(undefined, '1', ctx, '首页');
        let hotItems = [];
        try {
          const ranks = await getJson('/api/ranks/hot', undefined, ctx, '热播榜');
          hotItems = mapVideos(ranks).slice(0, 20);
        } catch (_) {}
        const bannerItems = latest.items.slice(0, 6).map(function (it) {
          const copy = Object.assign({}, it);
          if (!copy.backdrop && copy.cover) copy.backdrop = copy.cover;
          return copy;
        });
        const sections = [];
        if (bannerItems.length) {
          sections.push({ id: 'banner', title: '精选', layout: 'banner', imageAspect: 'portrait', items: bannerItems });
        }
        if (hotItems.length) {
          sections.push({ id: 'rank-hot', title: '热播榜', layout: 'row', imageAspect: 'portrait', items: hotItems });
        }
        sections.push({
          id: 'latest',
          title: '全部短剧',
          layout: 'grid',
          imageAspect: 'portrait',
          items: latest.items,
          more: true
        });
        for (let i = 0; i < cats.length; i++) {
          const cat = cats[i];
          try {
            const page = await listVideos({ cate_id: cat.id }, '1', ctx, cat.label);
            if (page.items.length) {
              sections.push({
                id: 'cate-' + cat.id,
                title: cat.label,
                layout: 'row',
                imageAspect: 'portrait',
                items: page.items,
                more: true
              });
            }
          } catch (_) {}
        }
        return { items: sections, next: null };
      },

      async listSection(params, ctx) {
        const id = String(params.sectionId || '');
        if (id === 'latest') return listVideos(undefined, params.cursor, ctx, '全部短剧');
        if (id.indexOf('cate-') === 0) {
          return listVideos({ cate_id: id.slice(5) }, params.cursor, ctx, '分类');
        }
        if (id.indexOf('rank-') === 0) {
          const type = id.slice(5) || 'hot';
          const data = await getJson('/api/ranks/' + type, undefined, ctx, '榜单');
          return { items: mapVideos(data), next: null };
        }
        return { items: [], next: null };
      },
    },

    feed: {
      async list(params, ctx) {
        return listVideos(undefined, params.cursor, ctx, '信息流');
      },
    },

    catalog: {
      async getCategories(params, ctx) {
        const cats = await loadCates(ctx);
        const tree = [{ id: 'all', label: '全部' }];
        for (let i = 0; i < cats.length; i++) {
          tree.push({
            id: cats[i].id,
            label: cats[i].label,
            sorts: SORTS
          });
        }
        tree.push({
          id: 'ranks',
          label: '排行榜',
          children: RANK_CATES.map(function (c) { return { id: c.id, label: c.label }; })
        });
        return tree;
      },

      getFilters(params) {
        const id = String(params.categoryId || '');
        if (id === 'all' || /^\d+$/.test(id)) return { sorts: SORTS };
        return {};
      },

      async list(params, ctx) {
        const id = String(params.categoryId || 'all');
        const sort = params.sort || 'latest';
        if (id === 'ranks' || id.indexOf('rank:') === 0) {
          const type = id === 'ranks' ? 'hot' : id.slice(5);
          const data = await getJson('/api/ranks/' + (type || 'hot'), undefined, ctx, '榜单');
          return { items: mapVideos(data), next: null };
        }
        if (id === 'all' && (!sort || sort === 'latest')) {
          return listVideos(undefined, params.cursor, ctx, '全部');
        }
        const cats = await loadCates(ctx);
        const route = routeOf(id, cats);
        if (route && sort && sort !== 'latest') {
          const page = pageOf(params.cursor);
          const data = await getJson(
            '/api/videos/category/' + route,
            { page, size: 20, sort },
            ctx,
            '分类',
          );
          return pageResult(data, params.cursor);
        }
        const query = {};
        if (id !== 'all') query.cate_id = id;
        return listVideos(query, params.cursor, ctx, '分类');
      },
    },

    search: {
      async search(params, ctx) {
        const query = String(params.query || '').trim();
        if (!query) return { items: [], next: null };
        const page = pageOf(params.cursor);
        const data = await getJson('/api/search', { q: query, page, size: 20 }, ctx, '搜索');
        return pageResult(data, params.cursor);
      },

      async trending(params, ctx) {
        try {
          const data = await getJson('/api/search/hot', undefined, ctx, '热搜');
          const rows = itemsOf(data);
          const words = [];
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const word = typeof row === 'string' ? row : (row && (row.word || row.name || row.keyword || row.tag));
            if (word) words.push(String(word));
          }
          return words;
        } catch (_) {
          return [];
        }
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = String(params.id || '').trim();
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const data = await getJson('/api/videos/' + encodeURIComponent(id), undefined, ctx, '详情');
        if (!data || typeof data !== 'object') fail('UPSTREAM_CHANGED', '详情结构已变化');
        const item = videoItem(Object.assign({ id }, data));
        if (!item) fail('NOT_FOUND', '内容不存在');
        const counts = data.counts && typeof data.counts === 'object' ? data.counts : null;
        if (counts) {
          item.stats = item.stats || {};
          if (num(counts.like) != null) item.stats.likes = num(counts.like);
          if (num(counts.collect) != null) item.stats.favorites = num(counts.collect);
          if (num(counts.comment) != null) item.stats.comments = num(counts.comment);
          if (num(counts.hot) != null) {
            item.stats.hot = num(counts.hot);
            item.stats.plays = num(counts.hot);
          }
        }
        const interaction = data.interaction;
        if (interaction && typeof interaction === 'object') {
          item.interaction = {
            liked: !!interaction.liked,
            favorited: !!interaction.collected,
          };
        }
        const people = [];
        if (Array.isArray(data.actors)) {
          for (let i = 0; i < data.actors.length; i++) {
            const a = data.actors[i];
            const name = typeof a === 'string' ? a : (a && a.name);
            if (name) people.push({ name: String(name), role: '演员' });
          }
        }
        const eps = episodesFrom(data);
        const detail = Object.assign({}, item, {
          playlists: [{ id: 'main', label: '正片', kind: 'main', episodes: eps }]
        });
        if (people.length) detail.people = people;
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const mediaId = String(params.mediaId || '').trim();
        const episodeId = String(params.episodeId || '1').trim();
        if (!mediaId) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const ep = parseInt(episodeId, 10);
        if (!Number.isFinite(ep) || ep <= 0) fail('INVALID_ARGUMENT', '分集无效');
        const data = await postJson(
          '/api/videos/' + encodeURIComponent(mediaId) + '/episodes/' + ep + '/playback',
          {},
          ctx,
          '播放',
        );
        const streamsRaw = data && data.streams;
        if (!streamsRaw || typeof streamsRaw !== 'object') fail('UPSTREAM_CHANGED', '播放结构已变化');
        const cdn = data.cdn && typeof data.cdn === 'object' ? data.cdn : {};
        const cdnKey = cdn.authKey ? String(cdn.authKey) : '';
        const cdnValue = cdn.authValue ? String(cdn.authValue) : '';
        const codecs = Array.isArray(params.codecs) ? params.codecs : [];
        const wantHevc = preferHevc || codecs[0] === 'hevc';
        const order = wantHevc ? ['hevc', 'main', 'preview'] : ['main', 'hevc', 'preview'];
        const seen = {};
        const streams = [];
        for (let i = 0; i < order.length; i++) {
          const key = order[i];
          const url = streamsRaw[key];
          if (typeof url !== 'string' || !url || seen[url]) continue;
          seen[url] = true;
          streams.push(streamEntry(url, {
            codec: key === 'hevc' ? 'hevc' : 'h264',
            label: key === 'hevc' ? 'HEVC' : (key === 'preview' ? '预览' : '主线'),
            cdnKey,
            cdnValue
          }));
        }
        if (!streams.length) fail('CONTENT_LOCKED', '未拿到播放地址');
        return {
          streams,
          expiresAt: Date.now() + 8 * 60 * 1000,
        };
      },

      matchUrl(params) {
        const raw = String(params.url || '');
        let u;
        try { u = new __URL(raw); } catch (_) { return null; }
        const host = u.hostname.replace(/^www\./, '');
        if (host !== 'huangguoai.com' && host !== 'huangguoai.ai') return null;
        const path = u.pathname;
        let m = path.match(/\/(?:detail|video|play)\/(\d+)/);
        if (!m) m = path.match(/\/(\d+)\/?$/);
        const id = (m && m[1]) || u.searchParams.get('v') || u.searchParams.get('id');
        if (!id) return null;
        const ep = u.searchParams.get('ep') || (path.match(/ep-(\d+)/) || [])[1];
        const out = { mediaId: String(id) };
        if (ep) out.episodeId = String(ep);
        return out;
      },
    },

    articles: {
      async list(params, ctx) {
        const page = pageOf(params.cursor);
        const data = await getJson('/api/posts', { page, size: 20 }, ctx, '图文');
        const rows = itemsOf(data);
        const items = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.id == null) continue;
          const it = {
            id: String(row.id),
            title: String(row.title || row.content || '帖子'),
          };
          const cover = coverRef(row.cover);
          if (cover) it.cover = cover;
          const summary = row.content || row.text || row.description || row.desc;
          if (summary) it.summary = String(summary).slice(0, 500);
          const tags = tagList(row.tags);
          if (tags) it.tags = tags;
          const author = authorOf(row.author) || (row.author_name ? { id: String(row.author_name), name: String(row.author_name) } : undefined);
          if (author) it.author = author;
          const publishedAt = parseTime(row.created_at || row.published_at);
          if (publishedAt != null) it.publishedAt = publishedAt;
          const likes = num(row.like_count);
          const comments = num(row.comment_count);
          if (likes != null || comments != null) {
            it.stats = {};
            if (likes != null) it.stats.likes = likes;
            if (comments != null) it.stats.comments = comments;
          }
          if (row.video_id != null) it.mediaId = String(row.video_id);
          items.push(it);
        }
        return {
          items,
          next: nextCursor(data && data.pagination, page, items.length),
          total: data && data.pagination && num(data.pagination.total),
        };
      },

      async getDetail(params, ctx) {
        const id = String(params.id || '').trim();
        if (!id) fail('INVALID_ARGUMENT', '缺少图文 ID');
        const data = await getJson('/api/posts/' + encodeURIComponent(id), undefined, ctx, '图文详情');
        if (!data || typeof data !== 'object') fail('NOT_FOUND', '图文不存在');
        const title = String(data.title || '帖子');
        const detail = { id, title };
        const cover = coverRef(data.cover);
        if (cover) detail.cover = cover;
        const html = data.content_html || data.content || data.html;
        const text = data.content_text || data.desc || data.text || data.content;
        if (typeof html === 'string' && /<[a-z][\s\S]*>/i.test(html)) detail.contentHtml = html;
        else if (text) detail.contentText = String(text).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const tags = tagList(data.tags);
        if (tags) detail.tags = tags;
        const author = authorOf(data.author);
        if (author) detail.author = author;
        const publishedAt = parseTime(data.created_at || data.published_at);
        if (publishedAt != null) detail.publishedAt = publishedAt;
        if (data.video_id != null) detail.mediaId = String(data.video_id);
        try {
          const play = await postJson('/api/posts/' + encodeURIComponent(id) + '/playback', {}, ctx, '图文播放');
          const videos = play && Array.isArray(play.videos) ? play.videos : [];
          const streams = [];
          for (let i = 0; i < videos.length; i++) {
            const v = videos[i];
            const url = typeof v === 'string' ? v : (v && v.url);
            if (typeof url !== 'string' || !url) continue;
            const isMp4 = /\.mp4(\?|$)/i.test(url);
            streams.push({
              url,
              kind: 'media',
              format: isMp4 ? 'progressive' : 'hls',
              label: '第' + (i + 1) + '段',
              headers: { Referer: origin() + '/', 'User-Agent': UA }
            });
          }
          if (streams.length) detail.streams = streams;
        } catch (_) {}
        return detail;
      },
    },

    comments: {
      async list(params, ctx) {
        const target = params.target || {};
        if (target.kind === 'replies') fail('UNSUPPORTED', '暂不支持评论回复列表');
        if (target.kind !== 'media') fail('UNSUPPORTED', '仅支持作品评论');
        const mediaId = String(target.mediaId || '').trim();
        if (!mediaId) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const page = pageOf(params.cursor);
        const query = { page };
        if (target.episodeId) query.ep = target.episodeId;
        const data = await getJson(
          '/api/videos/' + encodeURIComponent(mediaId) + '/comments',
          query,
          ctx,
          '评论',
        );
        const rows = itemsOf(data);
        const items = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.id == null) continue;
          const c = {
            id: String(row.id),
            author: {
              id: row.user_id != null ? String(row.user_id) : undefined,
              name: String(row.nickname || row.author || '用户'),
            },
            text: String(row.text || row.content || ''),
          };
          const avatar = coverRef(row.avatar);
          if (avatar) c.author.avatar = avatar;
          const createdAt = parseTime(row.created_at);
          if (createdAt != null) c.createdAt = createdAt;
          if (num(row.like_count) != null) c.likes = num(row.like_count);
          if (row.liked != null) c.liked = !!row.liked;
          if (num(row.reply_count) != null) c.replyCount = num(row.reply_count);
          if (row.is_pinned) c.pinned = true;
          if (row.ip_region) c.region = String(row.ip_region);
          if (Array.isArray(row.reply_list) && row.reply_list.length) {
            c.replies = row.reply_list.slice(0, 5).map(function (r) {
              return {
                id: String(r.id),
                author: { name: String(r.nickname || '用户') },
                text: String(r.text || r.content || ''),
              };
            });
          }
          items.push(c);
        }
        return {
          items,
          next: nextCursor(data && data.pagination, page, items.length),
        };
      },

      async send(params, ctx) {
        const target = params.target || {};
        if (target.kind !== 'media') fail('UNSUPPORTED', '仅支持作品评论');
        const mediaId = String(target.mediaId || '').trim();
        const text = String(params.text || '').trim();
        if (!mediaId || !text) fail('INVALID_ARGUMENT', '评论内容为空');
        try {
          const data = await postJson(
            '/api/videos/' + encodeURIComponent(mediaId) + '/comments',
            { content: text },
            ctx,
            '发表评论',
          );
          if (data && data.id != null) {
            return {
              id: String(data.id),
              author: { name: String(data.nickname || '我') },
              text: String(data.text || data.content || text),
            };
          }
        } catch (err) {
          if (err && (err.code === 'UPSTREAM_ERROR' || err.code === 'AUTH_REQUIRED')) {
            fail('AUTH_REQUIRED', '发表评论需要登录上游账号');
          }
          throw err;
        }
      },
    },
  };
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