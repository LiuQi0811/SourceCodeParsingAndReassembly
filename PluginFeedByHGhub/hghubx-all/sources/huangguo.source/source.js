/* ------------------------------------------------------------------
 * HGhubX v1 视频源：黄果短剧（huangguo.source）
 * 由 HPP 1.0（HGhub）原始插件 hghub-plugin_2__huangguo.source.js 自动转换，请勿手改。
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
  id: 'huangguo.source',
  name: '黄果短剧',
  version: '1.0.5',
  protocol: 1,
  description: '黄果短剧：首页与分类按网站的黄果原创、精选推荐、最近上新、热播短剧、专题推荐排列；支持原创子分类与专题作品、搜索、详情和 HLS 播放，保留 AES 封面与分集缩略图。',
  author: 'community',
  kind: 'source',
  mature: true,
  // linkDomains 只用于「粘贴链接选插件」，图床与播放 CDN 不参与匹配。
  linkDomains: ['huangguoai.com', 'www.huangguoai.com'],
  defaultHeaders: {
    Referer: 'https://huangguoai.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 15, playback: 20 },
};

const SITE = 'https://huangguoai.com';
const PUBLISHER = 'https://huangguoai.ai';
// 2026-12-01 从官方发布页重新取得并核验的内容线路；发布页不可达时仍能启动。
// 仅作引导，失效后重新发现；使用前须通过五分区页面和作品 API 双重校验。
const BOOTSTRAP_ROUTES = ['https://2837a.qxeylvrkf.cc', 'https://19b9.qdzsjtzsb.cc'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// 站点 /static/web/js/plugins/crypto-image-protocol.js 下发的图床协议：
// AES-128-CBC + PKCS7 填充，key/iv 为 16 字节 ASCII，接口要的是 Base64（宿主自行解码）。
// 注意：padding 必须写 pkcs7。写 none 会把填充字节留在 JPEG 尾部（如 0f0f0f0f），
// 宿主可能因此判定图片不完整而不渲染。
const IMAGE_KEY_ASCII = 'f5d965df75336270';
const IMAGE_IV_ASCII = '97b60394abc2fbe1';
// 图床换过域名，按前缀识别比硬编码域名稳；已知历史域名一并列出。
const IMAGE_HOSTS = ['pic.qnlycc.cn', 'pic.drleao.cn', 'pic.eanfog.cn', 'pic.zdmhyg.cn', 'pic.tuafjz.cn'];

const SORTS = [
  { id: 'latest', label: '最近更新' },
  { id: 'hot', label: '当前热播' },
  { id: 'random', label: '精选推荐' },
];

const RANKS = [
  { id: 'rank:hot', label: '热播榜' },
  { id: 'rank:recommend', label: '推荐榜' },
  { id: 'rank:potential', label: '飙升榜' },
];

const HOME_SECTIONS = [
  { id: 'original', label: '黄果原创' },
  { id: 'featured', label: '精选推荐' },
  { id: 'latest', label: '最近上新' },
  { id: 'rank:hot', label: '热播短剧' },
  { id: 'topics', label: '专题推荐' },
];

var __factory = function (hg) {
  let imageCrypto = null;
  // 只缓存完成后的值；每次调用独立使用自己的 ctx.signal，绝不共享在途 Promise。
  let routeCache = null;
  let discovered = null;
  let knownOfficial = [];
  let officialRoutesRestored = false;

  function selectedOrigin() {
    const cur = hg.endpoint && hg.endpoint.current;
    if (!cur || !cur.url) return BOOTSTRAP_ROUTES[0];
    const o = cleanOrigin(cur.url);
    if (!o) fail('INVALID_ARGUMENT', '站点线路必须是 HTTPS origin');
    return o;
  }

  function origin() {
    const selected = selectedOrigin();
    return routeCache && routeCache.selected === selected ? routeCache.url : selected;
  }

  function headers(base) {
    const o = base || origin();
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

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }

  function toMs(value) {
    if (value == null || value === '') return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value > 1e12 ? Math.round(value) : Math.round(value * 1000);
    }
    const ms = Date.parse(String(value).trim().replace(' ', 'T'));
    return Number.isFinite(ms) ? ms : undefined;
  }

  // 取流地址的 auth_key 前缀是签名签发时刻，CDN 按 10 分钟窗口放行，
  // 比接口给的 timestamp（约 2 小时）早得多，两者取小才是真实可用期。
  const STREAM_TTL_MS = 600 * 1000;

  function authExpiryOf(url) {
    const m = String(url || '').match(/[?&]auth_key=(\d{9,})-/);
    if (!m) return null;
    const ts = Number(m[1]);
    if (!Number.isFinite(ts) || ts <= 0) return null;
    return ts * 1000 + STREAM_TTL_MS;
  }

  // 图床对封面不校验 auth_key，剥掉后地址不会随时间过期
  function stripAuthKey(url) {
    const raw = String(url || '');
    if (raw.indexOf('auth_key=') < 0) return raw;
    const q = raw.indexOf('?');
    if (q < 0) return raw;
    const head = raw.slice(0, q);
    const kept = raw.slice(q + 1).split('&').filter(function (kv) { return kv && kv.indexOf('auth_key=') !== 0; });
    return kept.length ? head + '?' + kept.join('&') : head;
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function sizeOf(limit) {
    const n = parseInt(limit, 10);
    if (!Number.isFinite(n) || n <= 0) return 20;
    return Math.min(n, 50);
  }

  function nextOf(pagination, page) {
    if (!pagination || typeof pagination !== 'object') return null;
    const pages = num(pagination.pages);
    if (pages != null && pages > 0) return page < pages ? String(page + 1) : null;
    const total = num(pagination.total);
    const size = num(pagination.size) || 20;
    if (total != null) return page * size < total ? String(page + 1) : null;
    return null;
  }

  // ---- 网络 ----------------------------------------------------------------

  function cleanOrigin(value) {
    try {
      const u = new __URL(String(value || ''));
      if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || u.pathname !== '/') return '';
      return u.origin;
    } catch (err) { return ''; }
  }

  function checkCancelled(ctx) {
    if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '请求已取消');
  }

  function recoverable(err, ctx) {
    checkCancelled(ctx);
    return err && ['NETWORK', 'TIMEOUT', 'UPSTREAM_ERROR', 'UPSTREAM_CHANGED'].indexOf(err.code) >= 0;
  }

  function mergeOfficialRoutes(urls) {
    const merged = [];
    for (const value of urls.concat(knownOfficial)) {
      const url = cleanOrigin(value);
      if (url && url !== PUBLISHER && merged.indexOf(url) < 0) merged.push(url);
      if (merged.length >= 24) break;
    }
    knownOfficial = merged;
  }

  async function restoreOfficialRoutes(ctx) {
    checkCancelled(ctx);
    if (officialRoutesRestored) return;
    let saved;
    try { saved = await hg.storage.get('official-routes:v1'); }
    catch (err) { checkCancelled(ctx); return; }
    checkCancelled(ctx);
    if (saved && saved.version === 1 && Array.isArray(saved.urls)) mergeOfficialRoutes(saved.urls.slice(0, 24));
    officialRoutesRestored = true;
  }

  function officialOrigin(url) {
    return url === SITE || url === 'https://www.huangguoai.com' || BOOTSTRAP_ROUTES.indexOf(url) >= 0 || knownOfficial.indexOf(url) >= 0 ||
      !!(discovered && discovered.urls.indexOf(url) >= 0);
  }

  async function requestAt(base, path, opts, ctx) {
    checkCancelled(ctx);
    const o = opts || {};
    const req = {
      url: base + path,
      method: o.method || 'GET',
      headers: Object.assign({}, headers(base), o.responseType === 'text' ? { Accept: 'text/html' } : {}),
      responseType: o.responseType || 'json',
      credentials: 'omit',
      timeoutMs: o.timeoutMs || 8000,
      retry: 0,
      signal: ctx && ctx.signal,
    };
    if (o.query) req.query = o.query;
    if (o.body !== undefined) req.body = { json: o.body };
    const res = await hg.http.fetch(req);
    checkCancelled(ctx);
    if (res.status === 429 || res.status === 503) fail('RATE_LIMITED', '站点繁忙，请稍后重试');
    if (res.status === 404) fail('NOT_FOUND', '内容不存在');
    if (!res.ok) fail('UPSTREAM_ERROR', '站点暂时不可用（HTTP ' + res.status + '）');
    // 不把跳到发布页或其他站点的 HTTP 200 当成同一内容站。
    if (!res.url || new __URL(res.url).origin !== base) fail('UPSTREAM_CHANGED', '站点线路发生跨站跳转');
    if (req.responseType === 'json') {
      if (!res.data || typeof res.data !== 'object' || typeof res.data.status !== 'number') {
        fail('UPSTREAM_CHANGED', '站点返回结构已变化');
      }
      return res.data;
    }
    const doc = hg.html.parse(res.data);
    if (!doc.first('.hg-card-grid') && !doc.first('section.hg-section')) fail('UPSTREAM_CHANGED', '不是黄果内容页面');
    return doc;
  }

  async function discoverRoutes(ctx, refresh) {
    checkCancelled(ctx);
    await restoreOfficialRoutes(ctx);
    if (!refresh && discovered && discovered.until > Date.now()) return discovered.urls.slice();
    try {
      const res = await hg.http.fetch({
        url: PUBLISHER + '/', headers: { 'User-Agent': UA, Accept: 'text/html' },
        responseType: 'text', credentials: 'omit', timeoutMs: 2500, retry: 0, signal: ctx && ctx.signal,
      });
      checkCancelled(ctx);
      if (!res.ok || !res.url || new __URL(res.url).origin !== PUBLISHER) fail('UPSTREAM_CHANGED', '官方发布页不可用');
      const doc = hg.html.parse(res.data);
      if (doc.first('.hg-drama-card') || !/黄果/.test(nodeText(doc, 'title'))) fail('UPSTREAM_CHANGED', '官方发布页结构已变化');
      const nodes = doc.select('[data-go-home-route][data-url]');
      const urls = [];
      for (let i = 0; i < nodes.length && urls.length < 6; i++) {
        const url = cleanOrigin(nodes[i].attr('data-url'));
        if (url && url !== PUBLISHER && urls.indexOf(url) < 0) urls.push(url);
      }
      if (!urls.length) fail('UPSTREAM_CHANGED', '官方发布页没有内容线路');
      discovered = { urls: urls, until: Date.now() + 30 * 60 * 1000 };
      // 只持久保存官方发布页确认过的 origin，线路切换重建上下文后仍可回退。
      mergeOfficialRoutes(urls);
      try { await hg.storage.set('official-routes:v1', { version: 1, urls: knownOfficial.slice() }); }
      catch (err) { checkCancelled(ctx); }
      checkCancelled(ctx);
      return urls.slice();
    } catch (err) {
      if (!recoverable(err, ctx) && (!err || err.code !== 'NOT_FOUND')) throw err;
      return discovered ? discovered.urls.slice() : [];
    }
  }

  async function verifyRoute(base, ctx) {
    const doc = await requestAt(base, '/', { responseType: 'text', timeoutMs: 2500 }, ctx);
    const titles = doc.select('section.hg-section h2').map(function (node) { return node.text().trim(); });
    if (!doc.first('.hg-drama-card') || HOME_SECTIONS.some(function (s) { return titles.indexOf(s.label) < 0; })) {
      fail('UPSTREAM_CHANGED', '线路缺少黄果五分区内容');
    }
    const body = await requestAt(base, '/api/home/latest', { query: { page: 1, size: 1 }, timeoutMs: 2500 }, ctx);
    const rows = body.data && body.data.items;
    if (body.status !== 1 || !Array.isArray(rows) || !rows.length || !rows.every(function (row) {
      return row && /^\d+$/.test(String(row.id)) && typeof row.title === 'string' && row.title.trim();
    })) fail('UPSTREAM_CHANGED', '线路作品 API 校验失败');
    // 公共列表的 cover 可能是 /upload 路径，图床 origin 以通过校验的页面配置为准。
    const scripts = doc.select('script');
    for (let i = 0; i < scripts.length; i++) {
      const match = scripts[i].text().match(/window\.__cloudfrontCompat\s*=\s*\{[^<]*?"imageOrigin"\s*:\s*"(https:\/\/[^"\s]+)"/);
      const imageBase = match && cleanOrigin(match[1]);
      if (imageBase && imageHost(new __URL(imageBase).hostname)) return imageBase;
    }
    return '';
  }

  async function routeOrigin(ctx, skip) {
    checkCancelled(ctx);
    await restoreOfficialRoutes(ctx);
    const selected = selectedOrigin();
    if (!skip && routeCache && routeCache.selected === selected && routeCache.until > Date.now()) return routeCache.url;
    // 用户自定义的非官方 endpoint 只使用其自身，不暗中改用另一个站点。
    if (!officialOrigin(selected)) {
      if (skip) fail('NETWORK', '自定义站点线路不可用');
      const imageBase = await verifyRoute(selected, ctx);
      routeCache = { selected: selected, url: selected, imageBase: imageBase, until: Date.now() + 5 * 60 * 1000 };
      return selected;
    }
    const tried = {};
    if (skip) tried[skip] = true;
    let candidates = [selected].concat(discovered ? discovered.urls : [], knownOfficial, BOOTSTRAP_ROUTES, [SITE]);
    let lastError;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < candidates.length; i++) {
        const base = candidates[i];
        if (tried[base]) continue;
        tried[base] = true;
        try {
          const imageBase = await verifyRoute(base, ctx);
          checkCancelled(ctx);
          routeCache = { selected: selected, url: base, imageBase: imageBase, until: Date.now() + 5 * 60 * 1000 };
          return base;
        } catch (err) {
          if (!recoverable(err, ctx) && (!err || err.code !== 'NOT_FOUND')) throw err;
          lastError = err;
        }
      }
      if (pass === 0) candidates = await discoverRoutes(ctx, true);
    }
    throw lastError || new hg.PluginError('NETWORK', '没有通过校验的黄果官方内容线路');
  }

  async function routed(path, opts, ctx) {
    const base = await routeOrigin(ctx);
    try { return await requestAt(base, path, opts, ctx); }
    catch (err) {
      if (!recoverable(err, ctx) || !officialOrigin(selectedOrigin())) throw err;
      if (routeCache && routeCache.url === base) routeCache = null;
      const fallback = await routeOrigin(ctx, base);
      return requestAt(fallback, path, opts, ctx);
    }
  }

  async function api(path, opts) {
    const o = opts || {};
    const body = await routed(path, o, o.ctx);
    const label = o.label || '站点';
    if (body.status !== 1) {
      const msg = typeof body.msg === 'string' ? body.msg : '';
      if (msg.indexOf('不存在') >= 0) fail('NOT_FOUND', msg || '内容不存在');
      if (msg.indexOf('播放参数') >= 0) fail('INVALID_ARGUMENT', msg);
      fail('UPSTREAM_ERROR', msg || label + '返回失败');
    }
    const data = body.data;
    return data === undefined ? null : data;
  }

  // ---- 图片与封面 ----------------------------------------------------------

  function imageHost(host) {
    const h = String(host || '').toLowerCase();
    if (h.indexOf('pic.') === 0) return true;
    for (let i = 0; i < IMAGE_HOSTS.length; i++) if (IMAGE_HOSTS[i] === h) return true;
    return false;
  }

  function imageCryptoParams() {
    if (!imageCrypto) {
      imageCrypto = {
        key: hg.codec.base64Encode(IMAGE_KEY_ASCII),
        iv: hg.codec.base64Encode(IMAGE_IV_ASCII),
      };
    }
    return imageCrypto;
  }

  function coverRef(url) {
    if (typeof url !== 'string' || !url) return undefined;
    let host = '';
    try {
      const imageBase = url.indexOf('/upload') === 0 && routeCache && routeCache.imageBase;
      const parsed = new __URL(url, imageBase || origin());
      url = parsed.href;
      host = parsed.hostname;
    } catch (err) {
      return url;
    }
    if (!imageHost(host)) return { url: url, headers: headers() };
    const c = imageCryptoParams();
    return { url: stripAuthKey(url), headers: headers(), transform: { type: 'aes-cbc', key: c.key, iv: c.iv, padding: 'pkcs7' } };
  }

  // ---- 数据映射 ------------------------------------------------------------

  function tagsOf(raw) {
    if (!Array.isArray(raw)) return undefined;
    const out = [];
    for (let i = 0; i < raw.length && out.length < 20; i++) {
      const t = raw[i];
      const name = typeof t === 'string' ? t : t && (t.name || t.title);
      if (!name) continue;
      out.push(String(name).slice(0, 30));
    }
    return out.length ? out : undefined;
  }

  function authorOf(raw) {
    if (!raw || typeof raw !== 'object' || !raw.name) return undefined;
    const id = raw.id != null ? String(raw.id) : String(raw.name);
    const a = { id, name: String(raw.name) };
    const avatar = coverRef(raw.avatar);
    if (avatar) a.avatar = avatar;
    const followers = num(raw.followers);
    if (followers != null) a.followers = followers;
    return a;
  }

  function mediaItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    // 列表用 id，榜单条目用 video_id 指代同一部作品。
    const rawId = raw.id != null ? raw.id : raw.video_id;
    const id = rawId != null ? String(rawId) : '';
    const title = String(raw.title || '').trim();
    if (!id || !title) return null;

    const item = { id, title, type: 'short', entryEpisodeId: '1' };

    const cover = coverRef(raw.cover);
    if (cover) item.cover = cover;
    if (raw.description) item.description = String(raw.description);

    const tags = tagsOf(raw.tags);
    if (tags) item.tags = tags;

    const score = num(raw.score);
    if (score != null && score > 0) item.score = score;

    const created = toMs(raw.created_at);
    if (created != null) {
      item.publishedAt = created;
      item.year = new Date(created).getFullYear();
    }

    if (raw.is_finished === true) item.status = 'finished';
    else if (raw.is_finished === false) item.status = 'ongoing';

    const episodeCount = num(raw.episode_count);
    if (episodeCount != null && episodeCount > 0) item.episodeCount = episodeCount;
    const totalEpisodes = num(raw.total_episodes);
    if (totalEpisodes != null && totalEpisodes > 0) item.totalEpisodes = totalEpisodes;

    const duration = num(raw.duration);
    if (duration != null && duration > 0) item.durationSec = duration;

    const stats = {};
    const plays = num(raw.hot);
    if (plays != null) {
      stats.plays = plays;
      stats.hot = plays;
    }
    const likes = num(raw.like_count);
    if (likes != null) stats.likes = likes;
    const favorites = num(raw.collect_count);
    if (favorites != null) stats.favorites = favorites;
    const comments = num(raw.comment_count);
    if (comments != null) stats.comments = comments;

    // 榜单条目把计数放在 metrics 里。
    const metrics = raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : null;
    if (metrics) {
      const mPlay = num(metrics.play);
      if (mPlay != null) {
        stats.plays = mPlay;
        if (stats.hot == null) stats.hot = mPlay;
      }
      const mLike = num(metrics.like);
      if (mLike != null) stats.likes = mLike;
      const mCollect = num(metrics.collect);
      if (mCollect != null) stats.favorites = mCollect;
      const mComment = num(metrics.comment);
      if (mComment != null) stats.comments = mComment;
    }

    if (Object.keys(stats).length) item.stats = stats;

    const author = authorOf(raw.author);
    if (author) item.author = author;

    if (raw.is_original === 1 || raw.is_original === true) item.badge = '原创';
    else if (raw.is_hot === 1 || raw.is_hot === true) item.badge = '热播';
    else if (num(raw.rank) != null && num(raw.rank) > 0) item.badge = '#' + num(raw.rank);

    return item;
  }

  function mapItems(data) {
    let rows = [];
    if (Array.isArray(data)) rows = data;
    else if (data && Array.isArray(data.items)) rows = data.items;
    else if (data && Array.isArray(data.list)) rows = data.list;
    const out = [];
    const seen = {};
    for (let i = 0; i < rows.length && out.length < 100; i++) {
      const item = mediaItem(rows[i]);
      if (!item || seen[item.id]) continue;
      seen[item.id] = true;
      out.push(item);
    }
    return out;
  }

  function pageResult(data, page) {
    return { items: mapItems(data), next: nextOf(data && (data.pagination || data), page) };
  }

  // 分集缩略图：episodes[] 里没有每集图，用作品封面兜底。
  function episodesOf(detail, coverRef) {
    const rows = detail && Array.isArray(detail.episodes) ? detail.episodes : [];
    const list = [];
    for (let i = 0; i < rows.length; i++) {
      const ep = rows[i];
      if (!ep || typeof ep !== 'object') continue;
      const no = num(ep.ep_num);
      if (no == null || no <= 0) continue;
      const e = { id: String(no), index: 0, episodeNumber: no, label: String(no) };
      if (ep.title) e.title = String(ep.title);
      if (coverRef) e.thumbnail = coverRef;
      const dur = num(ep.duration);
      if (dur != null && dur > 0) e.durationSec = dur;
      if (ep.status === 0) {
        e.locked = true;
        e.lockReason = '暂不可播';
      }
      list.push(e);
    }
    list.sort(function (a, b) { return a.episodeNumber - b.episodeNumber; });
    for (let i = 0; i < list.length; i++) list[i].index = i + 1;

    if (list.length) return list;

    const count = num(detail && detail.episode_count) || 1;
    const fallback = [];
    for (let n = 1; n <= count && n <= 5000; n++) {
      fallback.push({ id: String(n), index: n, episodeNumber: n, label: String(n) });
    }
    return fallback;
  }

  // ---- 网站分区 ------------------------------------------------------------

  // 首页以网页实际区块为准：旧 categories/video 和 /api/home 与当前页面不一致。
  async function documentAt(route, ctx) {
    return routed(route, { responseType: 'text' }, ctx);
  }

  function nodeText(root, selector) {
    const node = root.first(selector);
    return node ? node.text().trim() : '';
  }

  function cardItems(root) {
    const cards = root.select('.hg-drama-card');
    const items = [];
    const seen = {};
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const link = card.first('a[href*="/video/"]');
      const href = card.attr('href') || (link && link.attr('href')) || '';
      const match = href.match(/\/video\/(\d+)/);
      if (!match || seen[match[1]]) continue;
      const image = card.first('.hg-drama-card__cover img');
      const raw = {
        id: match[1],
        title: nodeText(card, '.hg-drama-card__title') || (image && image.attr('alt')) || '',
        tags: card.select('.hg-tag').map(function (tag) { return tag.text().trim(); }),
      };
      const imageUrl = image && (image.attr('data-src') || image.attr('src'));
      if (imageUrl && imageUrl.indexOf('cover-placeholder') < 0) raw.cover = new __URL(imageUrl, origin()).href;
      const score = parseFloat(nodeText(card, '.hg-drama-card__score'));
      if (Number.isFinite(score)) raw.score = score;
      const episode = nodeText(card, '.hg-drama-card__episode');
      const count = episode.match(/(\d+)集/);
      if (count) raw.episode_count = Number(count[1]);
      if (episode.indexOf('全') === 0 && count) {
        raw.is_finished = true;
        raw.total_episodes = Number(count[1]);
      }
      const badges = nodeText(card, '.hg-drama-card__badges');
      if (badges.indexOf('原创') >= 0) raw.is_original = 1;
      if (badges.indexOf('热播') >= 0) raw.is_hot = 1;
      const item = mediaItem(raw);
      if (!item) continue;
      seen[item.id] = true;
      items.push(item);
    }
    return items;
  }

  function recommendedTopics(root) {
    const out = [];
    const cards = root.select('.hg-topic-card');
    for (let i = 0; i < cards.length; i++) {
      const match = String(cards[i].attr('href') || '').match(/\/topics\/([^/?#]+)\/?/);
      const label = nodeText(cards[i], 'h3');
      if (match && label) out.push({ slug: decodeURIComponent(match[1]), label: label });
    }
    return out;
  }

  async function topicList(ctx) {
    const out = [];
    const seen = {};
    let page = 1;
    while (true) {
      const data = await api('/api/topics', { query: { page: page, size: 50 }, ctx: ctx, label: '专题' });
      if (!data || !Array.isArray(data.items)) fail('UPSTREAM_CHANGED', '专题列表结构已变化');
      for (let i = 0; i < data.items.length; i++) {
        const topic = data.items[i];
        if (!topic || !topic.slug || !topic.title || seen[topic.slug]) continue;
        seen[topic.slug] = true;
        out.push({ slug: String(topic.slug), label: String(topic.title) });
      }
      const next = nextOf(data.pagination, page);
      if (!next) return out;
      page = pageOf(next);
    }
  }

  async function listTopic(slug, page, size, ctx) {
    const data = await api('/api/topics/' + encodeURIComponent(slug), {
      query: { page: page, size: size }, ctx: ctx, label: '专题作品',
    });
    if (!data || !data.videos || !Array.isArray(data.videos.items)) fail('UPSTREAM_CHANGED', '专题作品结构已变化');
    const result = pageResult(data.videos, page);
    const label = data.topic && data.topic.title;
    if (label) {
      for (let i = 0; i < result.items.length; i++) {
        const item = result.items[i];
        item.tags = [String(label)].concat(item.tags || []).slice(0, 20);
      }
    }
    return result;
  }

  async function listTopics(params, ctx) {
    let state;
    if (params && params.cursor) {
      try { state = JSON.parse(params.cursor); } catch (err) { fail('INVALID_ARGUMENT', '专题游标无效'); }
      if (!state || !Array.isArray(state.slugs) || !Number.isInteger(state.at) || state.at < 0 ||
          state.at >= state.slugs.length || !Number.isInteger(state.page) || state.page < 1 ||
          state.slugs.some(function (slug) { return typeof slug !== 'string' || !slug || slug.length > 200; })) {
        fail('INVALID_ARGUMENT', '专题游标无效');
      }
    } else {
      const topics = await topicList(ctx);
      state = { slugs: topics.map(function (topic) { return topic.slug; }), at: 0, page: 1 };
    }
    if (!state.slugs.length) return { items: [], next: null };
    const result = await listTopic(state.slugs[state.at], state.page, sizeOf(params && params.limit), ctx);
    if (result.next) state.page = pageOf(result.next);
    else { state.at++; state.page = 1; }
    result.next = state.at < state.slugs.length ? JSON.stringify(state) : null;
    return result;
  }

  async function listWebPage(route, page, ctx) {
    const doc = await documentAt(page > 1 ? route.replace(/\/$/, '') + '/' + page + '/' : route, ctx);
    const grid = doc.first('.hg-card-grid');
    if (!grid) fail('UPSTREAM_CHANGED', '作品列表结构已变化');
    const next = doc.first('.hg-pager a[title="下一页"]');
    // 使用网页本身的页大小；不截断原生页，避免跳页漏作品。
    return { items: cardItems(grid), next: next ? String(page + 1) : null };
  }

  function sortQuery(query, sort) {
    if (sort === 'hot') query.sort = 'hot_window';
    else if (sort === 'random') query.sort = 'random';
    else if (sort === 'original') {
      query.sort = 'hot_window';
      query.is_original = 1;
    }
    return query;
  }

  async function listVideos(query, ctx, label) {
    return api('/api/videos', { query: query, ctx: ctx, label: label || '列表' });
  }

  async function listSection(id, params, ctx) {
    const page = pageOf(params && params.cursor);
    const size = sizeOf(params && params.limit);
    if (id === 'original' || id === 'original:all') return listWebPage('/original/', page, ctx);
    if (id === 'original:manju') return listWebPage('/original/manju/', page, ctx);
    if (id === 'original:duanju') return listWebPage('/original/duanju/', page, ctx);
    if (id === 'featured') return listWebPage('/recommend', page, ctx);
    if (id === 'latest') {
      const data = await api('/api/home/latest', { query: { page: page, size: size }, ctx: ctx, label: '最近上新' });
      return pageResult(data, page);
    }
    if (id === 'topics') return listTopics(params, ctx);
    if (id.indexOf('topic:') === 0) return listTopic(id.slice(6), page, size, ctx);
    if (id === 'ranks' || id.indexOf('rank:') === 0) {
      const type = id === 'ranks' ? 'hot' : id.slice(5);
      const data = await api('/api/ranks/' + encodeURIComponent(type), { ctx: ctx, label: '榜单' });
      return { items: mapItems(data), next: null };
    }
    // 兼容旧版已打开的分类，不再把旧 API 分类当作当前首页分区。
    const legacy = id.indexOf('cate:') === 0 ? id.slice(5) : id;
    if (legacy === 'all' || /^\d+$/.test(legacy)) {
      const query = sortQuery({ page: page, size: size }, params && params.sort);
      if (legacy !== 'all') query.cate_id = legacy;
      return pageResult(await listVideos(query, ctx, '分类'), page);
    }
    fail('INVALID_ARGUMENT', '未知分区');
  }

  // ---- 插件对象 ------------------------------------------------------------

  return {
    endpoints: {
      async list(params, ctx) {
        const urls = await discoverRoutes(ctx, !!(params && params.refresh));
        const routes = urls.concat(BOOTSTRAP_ROUTES, [SITE]).filter(function (url, i, all) { return all.indexOf(url) === i; });
        const selected = hg.endpoint && hg.endpoint.current;
        const custom = selected && cleanOrigin(selected.url);
        if (custom && routes.indexOf(custom) < 0) routes.push(custom);
        return routes.map(function (url) {
          return { id: url === SITE ? 'main' : 'route:' + new __URL(url).hostname,
            label: url === SITE ? '原主站（不可用时自动回退）' : '内容线路 · ' + new __URL(url).hostname, url: url };
        });
      },
    },

    home: {
      async getSections(params, ctx) {
        const doc = await documentAt('/', ctx);
        const blocks = doc.select('section.hg-section');
        const byTitle = {};
        for (let i = 0; i < blocks.length; i++) byTitle[nodeText(blocks[i], 'h2')] = blocks[i];
        const sections = [];
        for (let i = 0; i < HOME_SECTIONS.length; i++) {
          const config = HOME_SECTIONS[i];
          const block = byTitle[config.label];
          if (!block) fail('UPSTREAM_CHANGED', '首页分区已变化：' + config.label);
          let items;
          if (config.id === 'topics') {
            // HPP 首页卡片只接受作品：从首页实际推荐的专题取作品，专题名保留在 tags。
            const topics = recommendedTopics(block);
            if (!topics.length) fail('UPSTREAM_CHANGED', '首页推荐专题结构已变化');
            const pages = await Promise.all(topics.map(function (topic) { return listTopic(topic.slug, 1, 4, ctx); }));
            items = [];
            const seen = {};
            for (let t = 0; t < pages.length; t++) {
              for (let j = 0; j < pages[t].items.length; j++) {
                const item = pages[t].items[j];
                if (!seen[item.id]) { seen[item.id] = true; items.push(item); }
              }
            }
          } else items = cardItems(block);
          sections.push({
            id: config.id, title: config.label,
            layout: config.id === 'latest' ? 'grid' : 'row',
            imageAspect: 'portrait', items: items, more: true,
          });
        }
        return { items: sections, next: null };
      },

      async listSection(params, ctx) {
        return listSection(String((params && params.sectionId) || ''), params, ctx);
      },
    },

    feed: {
      async list(params, ctx) {
        const page = pageOf(params && params.cursor);
        const size = sizeOf(params && params.limit);
        const data = await listVideos({ page: page, size: size }, ctx, '推荐');
        return pageResult(data, page);
      },
    },

    catalog: {
      async getCategories(params, ctx) {
        const topics = await topicList(ctx);
        return [
          { id: 'original', label: '黄果原创', children: [
            { id: 'original:all', label: '全部原创' },
            { id: 'original:manju', label: '原创漫剧' },
            { id: 'original:duanju', label: '原创短剧' },
          ] },
          { id: 'featured', label: '精选推荐' },
          { id: 'latest', label: '最近上新' },
          { id: 'ranks', label: '热播短剧', children: RANKS },
          { id: 'topics', label: '专题推荐', children: topics.map(function (topic) {
            return { id: 'topic:' + topic.slug, label: topic.label };
          }) },
        ];
      },

      getFilters(params) {
        const id = String((params && params.categoryId) || 'original');
        if (id === 'all' || /^\d+$/.test(id)) return { sorts: SORTS };
        return {};
      },

      async list(params, ctx) {
        return listSection(String((params && params.categoryId) || 'original'), params, ctx);
      },
    },

    search: {
      async search(params, ctx) {
        const q = String((params && params.query) || '').trim();
        if (!q) return { items: [], next: null };
        const page = pageOf(params && params.cursor);
        const size = sizeOf(params && params.limit);
        const data = await api('/api/search', { query: { q: q, page: page, size: size }, ctx: ctx, label: '搜索' });
        return pageResult(data, page);
      },

      async trending(params, ctx) {
        try {
          const data = await api('/api/search/hot', { ctx: ctx, label: '热搜' });
          const rows = data && Array.isArray(data.items) ? data.items : [];
          const words = [];
          for (let i = 0; i < rows.length; i++) {
            const word = typeof rows[i] === 'string' ? rows[i] : rows[i] && rows[i].word;
            if (word) words.push(String(word));
          }
          return words;
        } catch (err) {
          if (err && err.code === 'CANCELLED') throw err;
          return [];
        }
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = String((params && params.id) || '').trim();
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');

        const data = await api('/api/videos/' + encodeURIComponent(id), { ctx: ctx, label: '详情' });
        if (!data || typeof data !== 'object') fail('UPSTREAM_CHANGED', '详情结构已变化');

        const item = mediaItem(Object.assign({}, data, { id: data.id != null ? data.id : id }));
        if (!item) fail('UPSTREAM_CHANGED', '详情结构已变化');

        const counts = data.counts;
        if (counts && typeof counts === 'object') {
          item.stats = item.stats || {};
          const hot = num(counts.hot);
          if (hot != null) {
            item.stats.hot = hot;
            item.stats.plays = hot;
          }
          const like = num(counts.like);
          if (like != null) item.stats.likes = like;
          const collect = num(counts.collect);
          if (collect != null) item.stats.favorites = collect;
          const comment = num(counts.comment);
          if (comment != null) item.stats.comments = comment;
        }

        const interaction = data.interaction;
        if (interaction && typeof interaction === 'object') {
          item.interaction = {
            liked: interaction.liked === true,
            favorited: interaction.collected === true,
          };
        }

        const episodes = episodesOf(data, item.cover);
        const detail = Object.assign({}, item, {
          playlists: [{ id: 'main', label: '正片', kind: 'main', episodes: episodes }],
        });
        if (episodes.length) {
          if (!detail.episodeCount || detail.episodeCount < episodes.length) detail.episodeCount = episodes.length;
          if (!detail.totalEpisodes) detail.totalEpisodes = episodes.length;
        }

        const people = [];
        const actors = Array.isArray(data.actors) ? data.actors : [];
        for (let i = 0; i < actors.length && people.length < 20; i++) {
          const a = actors[i];
          const name = typeof a === 'string' ? a : a && (a.name || a.actor_name);
          if (name) people.push({ name: String(name), role: '演员' });
        }
        if (people.length) detail.people = people;

        return detail;
      },

      async resolvePlayback(params, ctx) {
        const mediaId = String((params && params.mediaId) || '').trim();
        if (!mediaId) fail('INVALID_ARGUMENT', '缺少作品 ID');

        const epNum = parseInt((params && params.episodeId) || '1', 10);
        if (!Number.isFinite(epNum) || epNum <= 0) fail('INVALID_ARGUMENT', '分集无效');

        // 请求体必须是空 JSON：带上 id/ep 会被上游判为"播放参数无效"。
        const data = await api(
          '/api/videos/' + encodeURIComponent(mediaId) + '/episodes/' + epNum + '/playback',
          { method: 'POST', body: {}, ctx: ctx, label: '播放', timeoutMs: 15000 }
        );

        const raw = data && data.streams;
        if (!raw || typeof raw !== 'object') fail('UPSTREAM_CHANGED', '播放结构已变化');

        const codecs = Array.isArray(params && params.codecs) ? params.codecs : [];
        const order = codecs.indexOf('hevc') >= 0 ? ['hevc', 'main', 'preview'] : ['main', 'hevc', 'preview'];

        const streams = [];
        const seen = {};
        for (let i = 0; i < order.length; i++) {
          const key = order[i];
          const url = raw[key];
          if (typeof url !== 'string' || !url || seen[url]) continue;
          seen[url] = true;
          const stream = {
            url: url,
            kind: 'media',
            format: /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'progressive',
            label: key === 'hevc' ? 'HEVC' : key === 'preview' ? '预览' : '正片',
            headers: headers(),
          };
          if (key === 'hevc') stream.codec = 'hevc';
          streams.push(stream);
        }

        if (!streams.length) fail('CONTENT_LOCKED', '没拿到播放地址，可能尚未更新');

        const out = { streams: streams };
        let expireMs = null;
        const apiTs = num(data.timestamp);
        if (apiTs != null) expireMs = apiTs * 1000;
        for (let i = 0; i < streams.length; i++) {
          const t = authExpiryOf(streams[i].url);
          if (t != null && (expireMs == null || t < expireMs)) expireMs = t;
        }
        // 留 60 秒余量，别让宿主卡在签名到期的瞬间去刷新
        if (expireMs != null) expireMs -= 60 * 1000;
        if (expireMs != null && expireMs > Date.now()) out.expiresAt = expireMs;
        return out;
      },

      matchUrl(params) {
        let u;
        try {
          u = new __URL(String((params && params.url) || ''));
        } catch (err) {
          return null;
        }
        const host = u.hostname.toLowerCase().replace(/^www\./, '');
        if (host !== 'huangguoai.com') return null;
        const m = u.pathname.match(/\/video\/(\d+)/);
        if (!m) return null;
        const out = { mediaId: m[1] };
        const ep = u.searchParams.get('ep') || u.searchParams.get('episode') || '';
        if (/^\d+$/.test(ep)) out.episodeId = ep;
        return out;
      },
    },

    articles: {
      async list(params, ctx) {
        const page = pageOf(params && params.cursor);
        const size = sizeOf(params && params.limit);
        const data = await api('/api/posts', { query: { page: page, size: size }, ctx: ctx, label: '图文' });
        const rows = data && Array.isArray(data.items) ? data.items : [];
        const items = [];
        for (let i = 0; i < rows.length && items.length < 100; i++) {
          const row = rows[i];
          if (!row || row.id == null) continue;
          const item = { id: String(row.id), title: String(row.title || '图文') };
          const cover = coverRef(row.cover);
          if (cover) item.cover = cover;
          if (row.desc) item.summary = String(row.desc).slice(0, 500);
          const tags = tagsOf(row.tags);
          if (tags) item.tags = tags;
          const published = toMs(row.publish_time || row.created_at);
          if (published != null) item.publishedAt = published;
          const hot = num(row.hot);
          if (hot != null) item.stats = { hot: hot };
          items.push(item);
        }
        return { items: items, next: nextOf(data && data.pagination, page) };
      },

      async getDetail(params, ctx) {
        const id = String((params && params.id) || '').trim();
        if (!id) fail('INVALID_ARGUMENT', '缺少图文 ID');

        const data = await api('/api/posts/' + encodeURIComponent(id), { ctx: ctx, label: '图文详情' });
        if (!data || typeof data !== 'object') fail('NOT_FOUND', '图文不存在');

        const detail = { id: id, title: String(data.title || '图文') };
        const cover = coverRef(data.cover);
        if (cover) detail.cover = cover;

        const body = typeof data.content === 'string' ? data.content : '';
        if (body) {
          if (/<\/?(p|div|br|img|h[1-6]|ul|ol|li|blockquote)\b/i.test(body)) detail.contentHtml = body;
          else detail.contentText = body;
        } else if (data.desc) {
          detail.contentText = String(data.desc);
        }

        const tags = tagsOf(data.tags);
        if (tags) detail.tags = tags;

        const author = authorOf(data.author);
        if (author) detail.author = author;

        const published = toMs(data.publish_time || data.created_at);
        if (published != null) detail.publishedAt = published;

        const counts = data.counts;
        if (counts && typeof counts === 'object') {
          const stats = {};
          const hot = num(counts.hot);
          if (hot != null) stats.hot = hot;
          const like = num(counts.like);
          if (like != null) stats.likes = like;
          if (Object.keys(stats).length) detail.stats = stats;
        }

        return detail;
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