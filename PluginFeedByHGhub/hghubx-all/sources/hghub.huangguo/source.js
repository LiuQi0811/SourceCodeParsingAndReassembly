/* ------------------------------------------------------------------
 * HGhubX v1 视频源：黄果短剧（hghub.huangguo）
 * 由 HPP 1.0（HGhub）原始插件 hghub-plugin_1__huanguo-source.js 自动转换，请勿手改。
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
/**
 * 黄果短剧内容源（HGhub HPP 1.0 插件）
 *
 * 站点线路逻辑移植自 HGhubX 客户端：
 * - 优先使用内容接口验证可用的镜像，固定主站 https://huangguoai.com 始终保留；
 * - 镜像线路从两个地址发布页（huangguoai.pages.dev / huang-guo.pages.dev）的
 *   publish.js 中以「JS-as-data」方式解析（词法器只接受顶层字面量字符串数组
 *   `urls` / `subdomains`，绝不执行远端脚本），交错去重后与主站合并；
 * - `.ai` 导航页、内网/回环后缀、字面 IP 一律排除。
 *
 * 封面为 AES-128-CBC 密文（key/iv 与客户端一致），经宿主原生 aes-cbc 变换解密。
 * 播放地址来自 POST /api/videos/{id}/episodes/{ep}/playback（streams.main/hevc），
 * 主接口不支持或成功响应无可识别地址时，回退旧接口 GET /api/videos/{id}/play。
 */

var meta = {
  id: 'hghub.huangguo',
  name: '黄果短剧',
  version: '1.0.1',
  protocol: 1,
  kind: 'source',
  mature: true,
  defaultHeaders: {
    Referer: 'https://huangguoai.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  },
  description: '黄果短剧内容源：主站 + 发布页镜像线路，短剧/漫剧浏览、搜索与 HLS 播放。',
};


const MAIN = 'https://huangguoai.com';
const MAIN_HOST = 'huangguoai.com';
const PUBLISH_PAGES = ['https://huangguoai.pages.dev/', 'https://huang-guo.pages.dev/'];
const MIRROR_MAX = 60;                 // 线路总数上限（含主站）
const PUBLISH_ARRAY_MAX = 256;         // 发布脚本单个数组的长度上限
const ENDPOINTS_KEY = 'endpoints:v2';  // 含探测排序的完整线路列表
const ENDPOINTS_TTL_SEC = 3600;
const PROBE_MAX = 4;
const PROBE_TIMEOUT_MS = 3000;
const PROBE_RESERVE_MS = 1000;
const PAGE_TIMEOUT_MS = 8000;
const PAGE_MAX_BYTES = 512 * 1024;
const LIST_SIZE = 20;

var __factory = hg => {
  /* ───────── 封面 AES-128-CBC 变换（与客户端 src-tauri/src/media/image.rs 一致） ───────── */
  const COVER_TRANSFORM = {
    type: 'aes-cbc',
    key: hg.codec.base64Encode(hg.codec.utf8Encode('f5d965df75336270')),
    iv: hg.codec.base64Encode(hg.codec.utf8Encode('97b60394abc2fbe1')),
    padding: 'pkcs7',
  };

  /* ───────── 小工具 ───────── */

  const str = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const int = v => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };

  const imageRef = url => {
    const value = str(url);
    return value && /^https:\/\//i.test(value) ? { url: value, transform: COVER_TRANSFORM } : null;
  };

  const cursorPage = params => {
    if (!params.cursor) return 1;
    try {
      const parsed = JSON.parse(params.cursor);
      const page = Number(parsed && parsed.page);
      return Number.isInteger(page) && page > 0 ? page : 1;
    } catch {
      return 1;
    }
  };

  const nextPage = page => JSON.stringify({ page: page + 1 });

  /* ───────── 站点线路（当前选择由宿主保存，经 hg.endpoint 读取） ───────── */

  const currentBase = () => (hg.endpoint.current ? hg.endpoint.current.url : MAIN);

  const timeoutMs = (ctx, maximum) => {
    if (ctx.deadline === null) return maximum;
    const remaining = Math.floor(ctx.deadline - Date.now());
    if (remaining <= 0) throw new hg.PluginError('TIMEOUT', '调用已超时');
    return Math.min(maximum, remaining);
  };

  const isControlError = error => error && (error.code === 'CANCELLED' || error.code === 'TIMEOUT');

  const httpError = status => {
    if (status === 401) return new hg.PluginError('AUTH_REQUIRED', '请先登录');
    if (status === 404) return new hg.PluginError('NOT_FOUND', '内容不存在');
    if (status === 429) return new hg.PluginError('RATE_LIMITED', '上游请求过于频繁');
    return new hg.PluginError('UPSTREAM_ERROR', `上游返回 HTTP ${status}`);
  };

  /** 上游信封 {status, msg, data} 的解包；非信封形状原样返回。 */
  const unwrap = body => {
    if (body && typeof body === 'object' && !Array.isArray(body) && typeof body.status === 'number') {
      if (body.status !== 1) {
        const message = str(body.msg) || '接口返回失败';
        const code = /(视频|作品|内容).{0,8}不存在/.test(message) ? 'NOT_FOUND' : 'UPSTREAM_ERROR';
        throw new hg.PluginError(code, message);
      }
      return body.data !== undefined ? body.data : null;
    }
    return body;
  };

  async function apiGet(ctx, path, { query } = {}) {
    const response = await hg.http.fetch({
      url: currentBase() + path,
      query,
      responseType: 'json',
      timeoutMs: timeoutMs(ctx, 15000),
      signal: ctx.signal,
      retry: 1,
    });
    if (!response.ok) throw httpError(response.status);
    return unwrap(response.data);
  }

  async function apiPost(ctx, path, body) {
    const response = await hg.http.fetch({
      url: currentBase() + path,
      method: 'POST',
      body: { json: body || {} },
      responseType: 'json',
      timeoutMs: timeoutMs(ctx, 15000),
      signal: ctx.signal,
    });
    if (response.status === 404 || response.status === 405) {
      throw new hg.PluginError('UNSUPPORTED', '上游不支持播放接口');
    }
    if (!response.ok) throw httpError(response.status);
    return unwrap(response.data);
  }

  /* ───────── 发布页镜像解析（JS-as-data，绝不执行远端脚本） ───────── */

  /** 保守词法器：注释、字符串、模板与正则不能引入声明。 */
  function jsTokens(source) {
    const out = [];
    let at = 0;
    const n = source.length;
    while (at < n) {
      const ch = source[at];
      if (/\s/.test(ch)) { at++; continue; }
      if (source.startsWith('//', at)) {
        const nl = source.indexOf('\n', at);
        if (nl < 0) break;
        at = nl + 1;
        continue;
      }
      if (source.startsWith('/*', at)) {
        const end = source.indexOf('*/', at + 2);
        if (end < 0) throw new Error('发布脚本注释未闭合');
        at = end + 2;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        const start = at;
        at++;
        while (at < n && source[at] !== ch) {
          if (source[at] === '\\') at++;
          at++;
        }
        if (at >= n) throw new Error('发布脚本字符串未闭合');
        at++;
        out.push(ch === '`' ? { t: 'other' } : { t: 'str', v: source.slice(start, at) });
        continue;
      }
      if (ch === '/') {
        // 除法一律按正则处理：发布数据不含算术，歧义输入直接失败。
        at++;
        let inClass = false;
        while (at < n) {
          const c = source[at];
          if (c === '\\') { at += 2; continue; }
          if (c === '[') inClass = true;
          else if (c === ']') inClass = false;
          else if (c === '/' && !inClass) break;
          else if (c === '\n' || c === '\r') throw new Error('发布脚本包含不支持的表达式');
          at++;
        }
        if (at >= n) throw new Error('发布脚本表达式未闭合');
        at++;
        while (at < n && /[a-z]/i.test(source[at])) at++;
        out.push({ t: 'other' });
        continue;
      }
      if (/[a-z_$]/i.test(ch)) {
        const start = at;
        at++;
        while (at < n && /[\w$]/.test(source[at])) at++;
        out.push({ t: 'id', v: source.slice(start, at) });
      } else {
        out.push({ t: 'sym', v: ch });
        at++;
      }
    }
    return out;
  }

  /** 字符串字面量去引号与转义；控制字符与不支持转义直接失败。 */
  function jsUnescape(raw) {
    const body = raw.slice(1, -1);
    let out = '';
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch !== '\\') {
        const code = ch.codePointAt(0);
        if (code < 0x20 || code === 0x7f) throw new Error('镜像字符串含控制字符');
        out += ch;
        continue;
      }
      i++;
      const esc = body[i];
      if (esc === '\\' || esc === "'" || esc === '"' || esc === '/') {
        out += esc;
      } else if (esc === 'x') {
        const code = body.slice(i + 1, i + 3);
        i += 2;
        if (!/^[0-9a-f]{2}$/i.test(code)) throw new Error('镜像字符串转义无效');
        out += String.fromCharCode(parseInt(code, 16));
      } else if (esc === 'u') {
        const code = body.slice(i + 1, i + 5);
        i += 4;
        if (!/^[0-9a-f]{4}$/i.test(code)) throw new Error('镜像字符串转义无效');
        const cp = parseInt(code, 16);
        if (cp > 0x10ffff) throw new Error('镜像字符串转义无效');
        out += String.fromCodePoint(cp);
      } else {
        throw new Error('镜像字符串含不支持的转义');
      }
    }
    return out;
  }

  /** 只接受顶层 var/let/const 的字面量字符串数组。 */
  function jsArray(tokens, name) {
    let depth = 0;
    let result = null;
    for (let at = 0; at < tokens.length; at++) {
      const token = tokens[at];
      const isDecl = token.t === 'id' && (token.v === 'var' || token.v === 'let' || token.v === 'const');
      if (depth === 0 && isDecl && tokens[at + 1] && tokens[at + 1].t === 'id' && tokens[at + 1].v === name) {
        if (result !== null) throw new Error(`发布脚本重复声明 ${name}`);
        const eq = tokens[at + 2];
        const bracket = tokens[at + 3];
        if (!eq || eq.t !== 'sym' || eq.v !== '=' || !bracket || bracket.t !== 'sym' || bracket.v !== '[') {
          throw new Error(`发布脚本的 ${name} 必须是字符串数组`);
        }
        let cursor = at + 4;
        const values = [];
        while (!(tokens[cursor] && tokens[cursor].t === 'sym' && tokens[cursor].v === ']')) {
          const item = tokens[cursor];
          if (!item || item.t !== 'str') throw new Error(`发布脚本的 ${name} 含非字符串值`);
          if (values.length >= PUBLISH_ARRAY_MAX) throw new Error(`${name} 超出发布数组长度上限`);
          values.push(jsUnescape(item.v));
          cursor++;
          const next = tokens[cursor];
          if (next && next.t === 'sym' && next.v === ',') cursor++;
          else if (!(next && next.t === 'sym' && next.v === ']')) throw new Error(`发布脚本的 ${name} 数组格式无效`);
        }
        const after = tokens[cursor + 1];
        if (after && !(after.t === 'sym' && after.v === ';')) throw new Error(`发布脚本的 ${name} 不能使用动态表达式`);
        result = values;
      }
      if (token.t === 'sym' && (token.v === '(' || token.v === '{' || token.v === '[')) depth++;
      else if (token.t === 'sym' && (token.v === ')' || token.v === '}' || token.v === ']')) depth = Math.max(0, depth - 1);
    }
    return result;
  }

  const BLOCKED_HOST_SUFFIXES = ['localhost', 'local', 'internal', 'home.arpa', 'huangguoai.ai'];

  function validDnsLabel(value) {
    return value.length >= 1 && value.length <= 63 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(value);
  }

  function validDnsName(value) {
    if (value.length > 253 || !value.includes('.')) return false;
    if (!value.split('.').every(validDnsLabel)) return false;
    if (BLOCKED_HOST_SUFFIXES.some(suffix => value === suffix || value.endsWith('.' + suffix))) return false;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(value)) return false; // 字面 IPv4
    return true;
  }

  function parseMirrors(js) {
    const tokens = jsTokens(js);
    const domains = jsArray(tokens, 'urls') || [];
    const subs = jsArray(tokens, 'subdomains') || [];
    if (!domains.length) throw new Error('发布脚本中没有找到镜像域名');
    const hosts = [];
    const seen = new Set();
    outer: for (const rawDomain of domains) {
      const domain = rawDomain.trim().replace(/\/+$/, '').toLowerCase();
      if (!validDnsName(domain)) continue;
      const candidates = subs.length
        ? subs.map(s => s.trim().toLowerCase()).filter(validDnsLabel).map(s => `${s}.${domain}`)
        : [domain];
      for (const host of candidates) {
        if (!validDnsName(host) || seen.has(host)) continue;
        seen.add(host);
        hosts.push(host);
        if (hosts.length >= MIRROR_MAX) break outer;
      }
    }
    if (!hosts.length) throw new Error('发布脚本中没有合法镜像地址');
    return hosts;
  }

  const originOf = url => {
    const match = /^https:\/\/([^\/?#]+)/i.exec(url);
    return match ? 'https://' + match[1].toLowerCase() : null;
  };

  /** 只接受发布页同源、文件名为 publish.js 的 HTTPS 脚本地址。 */
  function scriptSrc(page, html) {
    const re = /<script\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
    let match;
    while ((match = re.exec(html))) {
      const src = match[1] ?? match[2] ?? match[3];
      if (!src) continue;
      const trimmed = src.trim();
      if (/[\x00-\x1f\x7f]/.test(trimmed)) continue;
      const origin = originOf(page);
      if (!origin) continue;
      let path = null;
      if (/^https:\/\//i.test(trimmed)) {
        const parsed = /^https:\/\/([^\/?#]+)([^#]*)/i.exec(trimmed);
        if (!parsed || parsed[1].includes('@')) continue;
        if ('https://' + parsed[1].toLowerCase() !== origin) continue;
        path = parsed[2] || '/';
      } else if (trimmed.startsWith('//')) {
        continue; // 协议相对地址跨源，拒绝
      } else if (trimmed.startsWith('/')) {
        path = trimmed;
      } else {
        // 相对路径：按发布页目录解析（等同 URL join 的保守子集）
        const pagePath = page.slice(origin.length).split(/[?#]/)[0] || '/';
        const dir = pagePath.slice(0, pagePath.lastIndexOf('/') + 1);
        path = dir + (trimmed.startsWith('./') ? trimmed.slice(2) : trimmed);
      }
      if (path.includes('#') || path.includes('..')) continue;
      if (path.split('?')[0].split('/').pop() !== 'publish.js') continue;
      return origin + path;
    }
    throw new Error('地址发布页没有同源 publish.js 脚本');
  }

  async function mirrorsFromPage(page, ctx) {
    const pageRes = await hg.http.fetch({
      url: page,
      responseType: 'text',
      timeoutMs: timeoutMs(ctx, PAGE_TIMEOUT_MS),
      maxBytes: PAGE_MAX_BYTES,
      credentials: 'omit',
      signal: ctx.signal,
    });
    if (!pageRes.ok) throw new Error(`HTTP ${pageRes.status}`);
    const pageOrigin = originOf(page);
    if (originOf(pageRes.url) !== pageOrigin) throw new Error('发布页跳转到了非可信地址');
    const script = scriptSrc(page, pageRes.data);
    const jsRes = await hg.http.fetch({
      url: script,
      responseType: 'text',
      timeoutMs: timeoutMs(ctx, PAGE_TIMEOUT_MS),
      maxBytes: PAGE_MAX_BYTES,
      credentials: 'omit',
      signal: ctx.signal,
    });
    if (!jsRes.ok) throw new Error(`HTTP ${jsRes.status}`);
    if (originOf(jsRes.url) !== pageOrigin) throw new Error('发布脚本跳转到了非可信地址');
    return parseMirrors(jsRes.data);
  }

  /** 两页结果交错去重；一个发布页失败不丢弃另一页。 */
  function mergeMirrors(lists) {
    const out = [];
    const seen = new Set([MAIN_HOST]);
    for (let index = 0; index < MIRROR_MAX; index++) {
      for (const list of lists) {
        if (index >= list.length) continue;
        const host = list[index];
        if (seen.has(host)) continue;
        seen.add(host);
        out.push(host);
        if (out.length >= MIRROR_MAX - 1) return out;
      }
    }
    return out;
  }

  const hostToEndpoint = host => ({ id: host, label: host, url: `https://${host}` });

  async function probeMirror(host, ctx, maximum) {
    const response = await hg.http.fetch({
      url: `https://${host}/api/videos`,
      query: { page: 1, size: 1 },
      responseType: 'json',
      timeoutMs: timeoutMs(ctx, maximum),
      signal: ctx.signal,
      credentials: 'omit',
      redirect: 'manual',
      maxBytes: PAGE_MAX_BYTES,
    });
    if (!response.ok) return false;
    const data = unwrap(response.data);
    return !!data && Array.isArray(data.items) && data.items.every(item => cardOf(item) !== null);
  }

  async function listEndpoints(params, ctx) {
    const fixed = [{ id: 'main', label: '主站（固定线路）', url: MAIN }];
    if (!params.refresh) {
      const cached = await hg.storage.get(ENDPOINTS_KEY);
      if (Array.isArray(cached) && cached.length) {
        return cached;
      }
    }
    const results = await Promise.allSettled(PUBLISH_PAGES.map(page => mirrorsFromPage(page, ctx)));
    const cancelled = results.find(r => r.status === 'rejected' && r.reason && r.reason.code === 'CANCELLED');
    if (cancelled) throw cancelled.reason;
    timeoutMs(ctx, PAGE_TIMEOUT_MS);
    const lists = results.filter(r => r.status === 'fulfilled').map(r => r.value);
    const hosts = mergeMirrors(lists);
    if (!hosts.length) {
      const errors = results
        .filter(r => r.status === 'rejected')
        .map(r => String((r.reason && r.reason.message) || r.reason))
        .join('；');
      __console.warn('[huanguo] 镜像刷新失败：', errors || '发布页无可用镜像');
      return fixed; // 无缓存且刷新失败时仍返回固定主站，保证列表非空
    }
    const probeBudget = ctx.deadline === null
      ? PROBE_TIMEOUT_MS
      : Math.min(PROBE_TIMEOUT_MS, Math.floor(ctx.deadline - Date.now()) - PROBE_RESERVE_MS);
    const candidates = hosts.slice(0, PROBE_MAX);
    const probes = probeBudget > 0
      ? await Promise.allSettled(candidates.map(host => probeMirror(host, ctx, probeBudget)))
      : [];
    const stopped = probes.find(r => r.status === 'rejected' && r.reason && r.reason.code === 'CANCELLED');
    if (stopped) throw stopped.reason;
    timeoutMs(ctx, PAGE_TIMEOUT_MS);
    const available = new Set(candidates.filter((host, i) => probes[i]?.status === 'fulfilled' && probes[i].value));
    const endpoints = hosts.filter(host => available.has(host)).map(hostToEndpoint)
      .concat(fixed, hosts.filter(host => !available.has(host)).map(hostToEndpoint));
    await hg.storage.set(ENDPOINTS_KEY, endpoints, { ttlSec: ENDPOINTS_TTL_SEC });
    return endpoints;
  }

  /* ───────── 数据映射 ───────── */

  function cardOf(v) {
    if (!v || typeof v !== 'object') return null;
    const numericId = Number(v.id !== undefined ? v.id : v.video_id);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const item = {
      id: String(numericId),
      title: str(v.title) || `作品 ${numericId}`,
      type: 'short',
    };
    const cover = imageRef(v.cover);
    if (cover) item.cover = cover;
    const description = str(v.description) || str(v.desc);
    if (description) item.description = description;
    if (Array.isArray(v.tags)) {
      const tags = v.tags.filter(t => typeof t === 'string' && t.trim()).slice(0, 20);
      if (tags.length) item.tags = tags;
    }
    const score = Number(v.score);
    if (Number.isFinite(score) && score > 0) item.score = Math.min(10, score);
    const count = int(v.episode_count);
    if (count > 0) item.episodeCount = count;
    const total = int(v.total_episodes);
    if (total > 0) item.totalEpisodes = total;
    if (v.is_finished === true || v.is_finished === 1) item.status = 'finished';
    else if (count > 0) item.status = 'ongoing';
    const counts = (v.counts && typeof v.counts === 'object') ? v.counts : {};
    const stats = {};
    const plays = int(v.hot) || int(v.metric_value) || int(counts.hot);
    if (plays > 0) stats.plays = plays;
    const likes = int(v.like_count) || int(counts.like);
    if (likes > 0) stats.likes = likes;
    const favorites = int(v.collect_count) || int(counts.collect);
    if (favorites > 0) stats.favorites = favorites;
    const comments = int(v.comment_count) || int(counts.comment);
    if (comments > 0) stats.comments = comments;
    if (Object.keys(stats).length) item.stats = stats;
    if (v.author && typeof v.author === 'object') {
      const authorId = Number(v.author.id);
      if (Number.isInteger(authorId) && authorId > 0) {
        const author = { id: String(authorId), name: str(v.author.name) || `作者 ${authorId}` };
        const avatar = imageRef(v.author.avatar);
        if (avatar) author.avatar = avatar;
        const followers = int(v.author.followers);
        if (followers > 0) author.followers = followers;
        item.author = author;
      }
    }
    return item;
  }

  function pageOf(data, mapper) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
      throw new hg.PluginError('UPSTREAM_CHANGED', '上游列表结构已变化');
    }
    const items = data.items.map(mapper).filter(Boolean).slice(0, 100);
    const pagination = (data.pagination && typeof data.pagination === 'object') ? data.pagination : {};
    const page = Number(pagination.page) || 1;
    const pages = Number(pagination.pages) || 0;
    const out = { items, next: page < pages ? nextPage(page) : null };
    const total = Number(pagination.total);
    if (Number.isFinite(total) && total > 0) out.total = total;
    return out;
  }

  function episodesOf(data) {
    let raw = Array.isArray(data.episodes)
      ? data.episodes.filter(e => e && typeof e === 'object')
      : [];
    if (!raw.length) {
      const count = Math.min(int(data.episode_count), 5000);
      raw = Array.from({ length: count }, (_, index) => ({ ep_num: index + 1 }));
    }
    const episodes = [];
    const seen = new Set();
    for (const e of raw) {
      if (episodes.length >= 5000) break;
      const num = Number(e.ep_num);
      if (!Number.isInteger(num) || num <= 0 || seen.has(num)) continue;
      seen.add(num);
      const episode = { id: String(num), index: episodes.length + 1, episodeNumber: num, label: String(num) };
      const title = str(e.title);
      if (title) episode.title = title;
      const duration = Number(e.duration);
      if (Number.isFinite(duration) && duration > 0) episode.durationSec = duration;
      episodes.push(episode);
    }
    return episodes;
  }

  function commentOf(c) {
    if (!c || typeof c !== 'object') return null;
    const numericId = Number(c.id);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const text = str(c.text);
    if (!text) return null;
    const out = {
      id: String(numericId),
      author: { name: str(c.nickname) || '匿名' },
      text,
    };
    const avatar = imageRef(c.avatar);
    if (avatar) out.author.avatar = avatar;
    const likes = int(c.like_count);
    if (likes > 0) out.likes = likes;
    if (c.liked === true) out.liked = true;
    const replyCount = int(c.reply_count);
    if (replyCount > 0) out.replyCount = replyCount;
    if (c.is_pinned === true || c.is_pinned === 1) out.pinned = true;
    const region = str(c.ip_region);
    if (region) out.region = region;
    if (Array.isArray(c.reply_list)) {
      const replies = c.reply_list.map(commentOf).filter(Boolean).slice(0, 3);
      if (replies.length) out.replies = replies;
    }
    return out;
  }

  /* ───────── 能力：endpoints ───────── */

  const endpoints = { list: listEndpoints };

  /* ───────── 能力：home ───────── */

  async function getSections(params, ctx) {
    const latest = await apiGet(ctx, '/api/videos', { query: { page: 1, size: LIST_SIZE } });
    const sections = [];
    const latestItems = pageOf(latest, cardOf).items;
    if (latestItems.length) {
      sections.push({ id: 'latest', title: '最新上线', layout: 'row', items: latestItems, more: true });
    }
    try {
      const hot = await apiGet(ctx, '/api/ranks/hot');
      const hotList = Array.isArray(hot) ? hot : (hot && Array.isArray(hot.items) ? hot.items : []);
      const hotItems = hotList.map(cardOf).filter(Boolean).slice(0, LIST_SIZE);
      if (hotItems.length) sections.push({ id: 'hot', title: '热门榜单', layout: 'row', items: hotItems });
    } catch (error) {
      if (isControlError(error)) throw error;
      __console.warn('[huanguo] 热门榜获取失败：', (error && error.message) || error);
    }
    if (!sections.length) throw new hg.PluginError('UPSTREAM_CHANGED', '首页数据不可用');
    return { items: sections, next: null };
  }

  async function listSection(params, ctx) {
    if (params.sectionId !== 'latest') throw new hg.PluginError('NOT_FOUND', '未知分区');
    const page = cursorPage(params);
    const data = await apiGet(ctx, '/api/videos', { query: { page, size: LIST_SIZE } });
    return pageOf(data, cardOf);
  }

  const home = { getSections, listSection };

  /* ───────── 能力：feed ───────── */

  async function feedList(params, ctx) {
    const page = cursorPage(params);
    const data = await apiGet(ctx, '/api/videos', { query: { page, size: LIST_SIZE } });
    const result = pageOf(data, cardOf);
    for (const item of result.items) item.entryEpisodeId = '1';
    return result;
  }

  const feed = { list: feedList };

  /* ───────── 能力：catalog ───────── */

  const CATEGORIES = [
    { id: 'all', label: '全部短剧' },
    { id: 'ai-duanju', label: 'AI 短剧' },
    { id: 'ai-manju', label: 'AI 漫剧' },
  ];
  const SORTS = [{ id: 'latest', label: '最新' }];

  function getCategories() {
    return CATEGORIES.map(category => ({ ...category, sorts: SORTS }));
  }

  async function catalogList(params, ctx) {
    const category = CATEGORIES.find(c => c.id === params.categoryId);
    if (!category) throw new hg.PluginError('NOT_FOUND', '未知分类');
    const page = cursorPage(params);
    const query = { page, size: LIST_SIZE };
    if (params.sort) query.sort = params.sort;
    const path = category.id === 'all' ? '/api/videos' : `/api/videos/category/${category.id}`;
    const data = await apiGet(ctx, path, { query });
    return pageOf(data, cardOf);
  }

  const catalog = { getCategories, list: catalogList };

  /* ───────── 能力：search ───────── */

  async function search(params, ctx) {
    const query = str(params.query);
    if (!query) return { items: [], next: null };
    const page = cursorPage(params);
    const data = await apiGet(ctx, '/api/search', { query: { q: query, type: 'video', page, size: LIST_SIZE } });
    return pageOf(data, cardOf);
  }

  const searchCapability = { search };

  /* ───────── 能力：media ───────── */

  async function getDetail({ id }, ctx) {
    const vid = Number(id);
    if (!Number.isInteger(vid) || vid <= 0) throw new hg.PluginError('INVALID_ARGUMENT', '无效的作品 ID');
    const data = await apiGet(ctx, `/api/videos/${vid}`);
    const item = cardOf(data);
    if (!item) throw new hg.PluginError('UPSTREAM_CHANGED', '详情结构已变化');
    const episodes = episodesOf(data);
    if (!episodes.length) throw new hg.PluginError('UPSTREAM_CHANGED', '分集信息缺失');
    const detail = { ...item, playlists: [{ id: 'main', kind: 'main', label: '正片', episodes }] };
    if (data.interaction && typeof data.interaction === 'object') {
      const interaction = {};
      if (data.interaction.liked === true) interaction.liked = true;
      if (data.interaction.collected === true) interaction.favorited = true;
      if (Object.keys(interaction).length) detail.interaction = interaction;
    }
    const created = str(data.created_at);
    if (created) {
      const ts = Date.parse(created);
      if (Number.isFinite(ts)) {
        detail.publishedAt = ts;
        detail.year = new Date(ts).getFullYear();
      }
    }
    return detail;
  }

  /** 与客户端 normalize_play_info 一致：streams.main/hevc 回填 video_url，缺 main 时用 hevc 兜底。 */
  function normalizePlay(info) {
    if (!info || typeof info !== 'object') return null;
    const streams = (info.streams && typeof info.streams === 'object') ? info.streams : {};
    const pick = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const main = pick(info.video_url) || pick(streams.main);
    const hevc = pick(info.video_url_hevc) || pick(streams.hevc);
    if (!main && !hevc) return null;
    return { main, hevc, duration: info.duration };
  }

  async function resolvePlayback(params, ctx) {
    const vid = Number(params.mediaId);
    const ep = Number(params.episodeId);
    if (!Number.isInteger(vid) || vid <= 0 || !Number.isInteger(ep) || ep <= 0) {
      throw new hg.PluginError('INVALID_ARGUMENT', '无效的作品或分集 ID');
    }
    let play = null;
    try {
      play = normalizePlay(await apiPost(ctx, `/api/videos/${vid}/episodes/${ep}/playback`));
    } catch (error) {
      if (error.code !== 'UNSUPPORTED') throw error;
    }
    if (!play) {
      play = normalizePlay(await apiGet(ctx, `/api/videos/${vid}/play`, { query: { ep, page_texts: 0 } }));
    }
    if (!play) throw new hg.PluginError('UPSTREAM_CHANGED', '上游没有返回可识别的播放地址');
    const candidates = [];
    if (play.main) candidates.push({ url: play.main, codec: 'h264', label: '标准' });
    if (play.hevc) candidates.push({ url: play.hevc, codec: 'hevc', label: 'HEVC' });
    const order = Array.isArray(params.codecs) ? params.codecs : [];
    candidates.sort((a, b) => {
      const ia = order.indexOf(a.codec);
      const ib = order.indexOf(b.codec);
      return (ia < 0 ? order.length : ia) - (ib < 0 ? order.length : ib);
    });
    const out = {
      streams: candidates.map(c => ({
        url: c.url,
        kind: 'media',
        format: 'hls',
        codec: c.codec,
        label: c.label,
      })),
    };
    const duration = Number(play.duration);
    if (Number.isFinite(duration) && duration > 0) out.durationSec = duration;
    return out;
  }

  const media = { getDetail, resolvePlayback };

  /* ───────── 能力：comments（只读） ───────── */

  async function commentsList(params, ctx) {
    const target = params.target;
    if (!target || target.kind !== 'media') throw new hg.PluginError('UNSUPPORTED', '仅支持作品评论');
    const vid = Number(target.mediaId);
    if (!Number.isInteger(vid) || vid <= 0) throw new hg.PluginError('INVALID_ARGUMENT', '无效的作品 ID');
    const ep = target.episodeId ? Number(target.episodeId) : 1;
    if (!Number.isInteger(ep) || ep <= 0) throw new hg.PluginError('INVALID_ARGUMENT', '无效的分集 ID');
    const page = cursorPage(params);
    const data = await apiGet(ctx, `/api/videos/${vid}/comments`, { query: { ep, page, size: LIST_SIZE } });
    return pageOf(data, commentOf);
  }

  const comments = { list: commentsList };

  return { endpoints, home, feed, catalog, search: searchCapability, media, comments };
};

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