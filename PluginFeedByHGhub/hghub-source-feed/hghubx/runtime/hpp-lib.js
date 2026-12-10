// HPP 垫片的纯 JS 依赖：极简 HTML DOM + 选择器引擎、md5/sha256/hmac、随机数。
// 之所以自己写：HGhubX 的 QuickJS 沙箱里既没有 DOM，也没有 crypto 模块。
// 只覆盖上游插件实际用到的语法，宁可小而准，不做完整实现。

var __HPP_LIB__ = (function () {
  'use strict';

  // ---------------- 编码工具 ----------------

  function utf8Bytes(text) {
    var out = [];
    var s = String(text == null ? '' : text);
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(192 | (c >> 6), 128 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var d = s.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        out.push(240 | (cp >> 18), 128 | ((cp >> 12) & 63), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
      } else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
  }

  function utf8String(bytes) {
    var out = '';
    var b = bytes || [];
    for (var i = 0; i < b.length; ) {
      var v = b[i++];
      if (v < 0x80) out += String.fromCharCode(v);
      else if (v < 0xe0) out += String.fromCharCode(((v & 31) << 6) | (b[i++] & 63));
      else if (v < 0xf0) out += String.fromCharCode(((v & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63));
      else {
        var p = ((v & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
        p -= 0x10000;
        out += String.fromCharCode(0xd800 + (p >> 10), 0xdc00 + (p & 1023));
      }
    }
    return out;
  }

  function toHex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) {
      var h = (bytes[i] & 255).toString(16);
      s += h.length === 1 ? '0' + h : h;
    }
    return s;
  }

  // ---------------- md5 ----------------

  var MD5_K = [], MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (var i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);

  function md5(bytes) {
    var data = Array.prototype.slice.call(bytes || []);
    var bitLen = data.length * 8;
    data.push(0x80);
    while (data.length % 64 !== 56) data.push(0);
    // 注意：不能用 (bitLen >>> 32)，JS 位移会对 32 取模，高位永远拿不到。
    data.push(bitLen & 255, (bitLen >>> 8) & 255, (bitLen >>> 16) & 255, (bitLen >>> 24) & 255, 0, 0, 0, 0);

    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;

    for (var off = 0; off < data.length; off += 64) {
      var m = [];
      for (var j = 0; j < 16; j++) {
        m[j] = data[off + j * 4] | (data[off + j * 4 + 1] << 8) | (data[off + j * 4 + 2] << 16) | (data[off + j * 4 + 3] << 24);
      }
      var a = a0, b = b0, c = c0, d = d0;
      for (var s = 0; s < 64; s++) {
        var f, g;
        if (s < 16) { f = (b & c) | (~b & d); g = s; }
        else if (s < 32) { f = (d & b) | (~d & c); g = (5 * s + 1) % 16; }
        else if (s < 48) { f = b ^ c ^ d; g = (3 * s + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * s) % 16; }
        var tmp = d;
        d = c;
        c = b;
        var sum = (a + f + MD5_K[s] + m[g]) | 0;
        var shift = MD5_S[(s >> 4) * 4 + (s % 4)];
        b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
        a = tmp;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }

    var out = [];
    [a0, b0, c0, d0].forEach(function (w) {
      for (var k = 0; k < 4; k++) out.push((w >>> (8 * k)) & 255);
    });
    return new Uint8Array(out);
  }

  // ---------------- sha256 ----------------

  var SHA_K = [], SHA_H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  (function () {
    var n = 2, count = 0;
    while (count < 64) {
      var prime = true;
      for (var d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
      if (prime) {
        SHA_K[count++] = (Math.pow(n, 1 / 3) % 1 * 4294967296) | 0;
      }
      n++;
    }
  })();

  function sha256(bytes) {
    var data = Array.prototype.slice.call(bytes || []);
    var bitLen = data.length * 8;
    data.push(0x80);
    while (data.length % 64 !== 56) data.push(0);
    data.push(0, 0, 0, 0);
    data.push((bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);

    var h = SHA_H.slice();
    var w = new Array(64);
    for (var off = 0; off < data.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (data[off + t * 4] << 24) | (data[off + t * 4 + 1] << 16) | (data[off + t * 4 + 2] << 8) | data[off + t * 4 + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (hh + S1 + ch + SHA_K[t] + w[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        hh = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }

    var out = [];
    for (var k = 0; k < 8; k++) {
      out.push((h[k] >>> 24) & 255, (h[k] >>> 16) & 255, (h[k] >>> 8) & 255, h[k] & 255);
    }
    return new Uint8Array(out);
  }

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function hmacSha256(keyBytes, messageBytes) {
    var key = Array.prototype.slice.call(keyBytes || []);
    if (key.length > 64) key = Array.prototype.slice.call(sha256(key));
    while (key.length < 64) key.push(0);
    var inner = [], outer = [];
    for (var i = 0; i < 64; i++) {
      inner.push(key[i] ^ 0x36);
      outer.push(key[i] ^ 0x5c);
    }
    return sha256(outer.concat(Array.prototype.slice.call(sha256(inner.concat(Array.prototype.slice.call(messageBytes || []))))));
  }

  function digest(algo, bytes) {
    var name = String(algo || 'sha256').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (name === 'md5') return md5(bytes);
    if (name === 'sha256' || name === 'sha2256') return sha256(bytes);
    if (name === 'sha1') return sha1(bytes);
    throw new Error('不支持的哈希算法：' + algo);
  }

  function sha1(bytes) {
    var data = Array.prototype.slice.call(bytes || []);
    var bitLen = data.length * 8;
    data.push(0x80);
    while (data.length % 64 !== 56) data.push(0);
    data.push(0, 0, 0, 0);
    data.push((bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
    var h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    var w = new Array(80);
    for (var off = 0; off < data.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (data[off + t * 4] << 24) | (data[off + t * 4 + 1] << 16) | (data[off + t * 4 + 2] << 8) | data[off + t * 4 + 3];
      }
      for (t = 16; t < 80; t++) {
        var x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16];
        w[t] = (x << 1) | (x >>> 31);
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
      for (t = 0; t < 80; t++) {
        var f, k;
        if (t < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (t < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (t < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        var temp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) | 0;
        e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = temp;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0;
      h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0;
    }
    var out = [];
    for (var i = 0; i < 5; i++) out.push((h[i] >>> 24) & 255, (h[i] >>> 16) & 255, (h[i] >>> 8) & 255, h[i] & 255);
    return new Uint8Array(out);
  }

  function randomBytes(n) {
    var out = new Uint8Array(Math.max(0, n | 0));
    for (var i = 0; i < out.length; i++) out[i] = Math.floor(Math.random() * 256);
    return out;
  }

  function randomUUID() {
    var b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var hex = toHex(b);
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  // ---------------- 极简 HTML DOM ----------------

  var VOID_TAGS = {
    area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1,
    link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1
  };

  function decodeEntities(text) {
    return String(text)
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#(\d+);/g, function (_, code) { return String.fromCharCode(Number(code)); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, code) { return String.fromCharCode(parseInt(code, 16)); })
      .replace(/&amp;/g, '&');
  }

  function Element(tag, attrs, parent) {
    this.tagName = tag;
    this.attrs = attrs;
    this.children = [];
    this.parent = parent || null;
  }

  Element.prototype.attr = function (name) {
    var key = String(name).toLowerCase();
    return Object.prototype.hasOwnProperty.call(this.attrs, key) ? this.attrs[key] : null;
  };

  Element.prototype.text = function () {
    var out = '';
    for (var i = 0; i < this.children.length; i++) {
      var child = this.children[i];
      out += typeof child === 'string' ? child : child.text();
    }
    return decodeEntities(out).replace(/\s+/g, ' ').trim();
  };

  Element.prototype.html = function () {
    var out = '';
    for (var i = 0; i < this.children.length; i++) {
      var child = this.children[i];
      out += typeof child === 'string' ? child : child.outer();
    }
    return out;
  };

  Element.prototype.outer = function () {
    var s = '<' + this.tagName;
    for (var key in this.attrs) {
      if (Object.prototype.hasOwnProperty.call(this.attrs, key)) s += ' ' + key + '="' + this.attrs[key] + '"';
    }
    return s + '>' + this.html() + '</' + this.tagName + '>';
  };

  Element.prototype.find = function (selector) { return select(this, selector, true); };
  Element.prototype.first = function (selector) { var r = select(this, selector, true); return r.length ? r[0] : null; };
  Element.prototype.select = function (selector) { return select(this, selector, true); };
  Element.prototype.each = function (fn) { this.children.forEach(function (c) { if (typeof c !== 'string') fn(c); }); };

  function Document(root) { this.root = root; }
  Document.prototype.first = function (selector) { var r = select(this.root, selector, true); return r.length ? r[0] : null; };
  Document.prototype.select = function (selector) { return select(this.root, selector, true); };
  Document.prototype.all = Document.prototype.select;
  Document.prototype.text = function () { return this.root.text(); };

  function parseAttrs(source) {
    var attrs = {};
    var re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    var m;
    while ((m = re.exec(source))) {
      var value = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
      attrs[m[1].toLowerCase()] = value;
    }
    return attrs;
  }

  function parseHtml(input) {
    var html = String(input == null ? '' : input);
    var root = new Element('#root', {}, null);
    var stack = [root];
    var i = 0;

    function pushText(text) {
      if (!text) return;
      stack[stack.length - 1].children.push(text);
    }

    while (i < html.length) {
      var lt = html.indexOf('<', i);
      if (lt === -1) { pushText(html.slice(i)); break; }
      if (lt > i) pushText(html.slice(i, lt));
      i = lt;

      if (html.substr(i, 4) === '<!--') {
        var endComment = html.indexOf('-->', i + 4);
        i = endComment === -1 ? html.length : endComment + 3;
        continue;
      }
      if (html.charAt(i + 1) === '!' || html.charAt(i + 1) === '?') {
        var endDecl = html.indexOf('>', i);
        i = endDecl === -1 ? html.length : endDecl + 1;
        continue;
      }

      var gt = html.indexOf('>', i);
      if (gt === -1) { pushText(html.slice(i)); break; }
      var raw = html.slice(i + 1, gt);
      i = gt + 1;

      if (raw.charAt(0) === '/') {
        var closeTag = raw.slice(1).trim().toLowerCase();
        for (var depth = stack.length - 1; depth > 0; depth--) {
          if (stack[depth].tagName === closeTag) { stack.length = depth; break; }
        }
        continue;
      }

      var selfClosing = raw.charAt(raw.length - 1) === '/';
      if (selfClosing) raw = raw.slice(0, -1);
      var spaceAt = raw.search(/[\s]/);
      var tagName = (spaceAt === -1 ? raw : raw.slice(0, spaceAt)).toLowerCase();
      if (!tagName) continue;
      var attrSource = spaceAt === -1 ? '' : raw.slice(spaceAt);
      var el = new Element(tagName, parseAttrs(attrSource), stack[stack.length - 1]);
      stack[stack.length - 1].children.push(el);

      if (tagName === 'script' || tagName === 'style') {
        var close = html.toLowerCase().indexOf('</' + tagName, i);
        i = close === -1 ? html.length : close;
        continue;
      }
      if (!selfClosing && !VOID_TAGS[tagName]) stack.push(el);
    }

    return new Document(root);
  }

  // ---------------- 选择器 ----------------

  function parseCompound(text) {
    var compound = { tag: '', id: '', classes: [], attrs: [] };
    var re = /([.#]?[\w-]+|\[[^\]]+\])/g;
    var m;
    while ((m = re.exec(text))) {
      var token = m[1];
      if (token.charAt(0) === '.') compound.classes.push(token.slice(1));
      else if (token.charAt(0) === '#') compound.id = token.slice(1);
      else if (token.charAt(0) === '[') {
        var body = token.slice(1, -1);
        var eq = body.indexOf('=');
        if (eq === -1) compound.attrs.push({ name: body.trim().toLowerCase(), value: null });
        else {
          var value = body.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
          compound.attrs.push({ name: body.slice(0, eq).trim().toLowerCase(), value: value });
        }
      } else compound.tag = token.toLowerCase();
    }
    return compound;
  }

  function matchCompound(el, compound) {
    if (!el || !el.tagName || el.tagName === '#root') return false;
    if (compound.tag && el.tagName !== compound.tag) return false;
    if (compound.id && el.attr('id') !== compound.id) return false;
    for (var i = 0; i < compound.classes.length; i++) {
      var cls = ' ' + (el.attr('class') || '') + ' ';
      if (cls.indexOf(' ' + compound.classes[i] + ' ') === -1) return false;
    }
    for (var j = 0; j < compound.attrs.length; j++) {
      var rule = compound.attrs[j];
      var actual = el.attr(rule.name);
      if (actual === null) return false;
      if (rule.value !== null && actual !== rule.value) return false;
    }
    return true;
  }

  function parseSelector(selector) {
    return String(selector).split(',').map(function (group) {
      var normalized = group.trim().replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ');
      var tokens = normalized.split(' ');
      var parts = [];
      var nextChild = false;
      for (var i = 0; i < tokens.length; i++) {
        if (tokens[i] === '>') { nextChild = true; continue; }
        parts.push({ compound: parseCompound(tokens[i]), child: nextChild });
        nextChild = false;
      }
      return parts;
    }).filter(function (parts) { return parts.length > 0; });
  }

  function matchesChain(el, parts, index) {
    if (!matchCompound(el, parts[index].compound)) return false;
    if (index === 0) return true;
    var parent = el.parent;
    if (parts[index].child) return parent ? matchesChain(parent, parts, index - 1) : false;
    while (parent) {
      if (matchesChain(parent, parts, index - 1)) return true;
      parent = parent.parent;
    }
    return false;
  }

  function select(rootEl, selector, includeRoot) {
    var groups = parseSelector(selector);
    var out = [];
    var seen = [];

    function walk(el) {
      if (includeRoot || el !== rootEl) {
        for (var g = 0; g < groups.length; g++) {
          var parts = groups[g];
          if (matchesChain(el, parts, parts.length - 1)) {
            if (seen.indexOf(el) === -1) { seen.push(el); out.push(el); }
            break;
          }
        }
      }
      for (var i = 0; i < el.children.length; i++) {
        var child = el.children[i];
        if (typeof child !== 'string') walk(child);
      }
    }
    walk(rootEl);
    return out;
  }

  // ---------------- 极简 URL ----------------
  // QuickJS 里没有 URL 全局对象，而网页类源大量用 new URL(href) 取 pathname。
  // 只实现插件真正会碰到的字段，不追求 WHATWG 全量规范。

  function PolyURL(input, base) {
    var raw = String(input == null ? '' : input).trim();
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
      if (!base) throw new Error('Invalid URL');
      raw = resolveUrl(String(base), raw);
    }
    var m = raw.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/);
    if (!m) throw new Error('Invalid URL');
    this.protocol = m[1].toLowerCase();
    var authority = m[2] || '';
    var authMatch = authority.match(/^(?:[^@]*@)?([^:]*)(?::(\d+))?$/);
    this.hostname = authMatch ? authMatch[1].toLowerCase() : '';
    this.port = authMatch && authMatch[2] ? authMatch[2] : '';
    this.host = this.port ? this.hostname + ':' + this.port : this.hostname;
    this.pathname = m[3] || '/';
    this.search = m[4] || '';
    this.hash = m[5] || '';
    this.origin = this.host ? this.protocol + '//' + this.host : 'null';
    this.href = this.protocol + (this.host ? '//' + this.host : '') + this.pathname + this.search + this.hash;
    var search = this.search;
    this.searchParams = {
      get: function (name) {
        var hit = search.replace(/^\?/, '').split('&').filter(function (pair) { return pair.split('=')[0] === name; })[0];
        return hit ? decodeURIComponent(hit.split('=').slice(1).join('=') || '') : null;
      },
      has: function (name) { return this.get(name) !== null; },
      toString: function () { return search; }
    };
  }
  PolyURL.prototype.toString = function () { return this.href; };

  function resolveUrl(base, rel) {
    var result;
    if (rel.charAt(0) === '/' && rel.charAt(1) === '/') {
      result = base.replace(/^([a-zA-Z][\w+.-]*:).*$/, '$1') + rel;
    } else if (rel.charAt(0) === '/') {
      var origin = base.match(/^([a-zA-Z][\w+.-]*:\/\/[^/?#]+)/);
      result = (origin ? origin[1] : '') + rel;
    } else if (rel.slice(0, 2) === './' || rel.slice(0, 3) === '../') {
      var dir = base.replace(/[?#].*$/, '').replace(/\/[^/]*$/, '/');
      result = dir + rel;
    } else {
      var dir2 = base.replace(/[?#].*$/, '').replace(/\/[^/]*$/, '/');
      result = dir2 + rel;
    }
    // 折叠 . 与 .. 段
    var m = result.match(/^([a-zA-Z][\w+.-]*:\/\/[^/?#]*)([^?#]*)(.*)$/);
    if (!m) return result;
    var segments = m[2].split('/');
    var stack = [];
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      if (seg === '.') continue;
      if (seg === '..') {
        if (stack.length > 1) stack.pop();
        continue;
      }
      stack.push(seg);
    }
    var path = stack.join('/');
    if (path.charAt(0) !== '/') path = '/' + path;
    return m[1] + path + m[3];
  }

  // ---------------- AES ----------------
  // 部分源的接口返回 AES 密文（ECB/CBC + PKCS7），QuickJS 没有 crypto 模块，
  // 这里自己实现 AES-128/192/256，S 盒用 GF(2^8) 现算，避免手抄表抄错。

  function gfMul(a, b) {
    var p = 0;
    for (var i = 0; i < 8; i++) {
      if (b & 1) p ^= a;
      var hi = a & 0x80;
      a = (a << 1) & 0xff;
      if (hi) a ^= 0x1b;
      b >>= 1;
    }
    return p;
  }

  function gfPow(a, n) {
    var result = 1;
    var base = a;
    while (n > 0) {
      if (n & 1) result = gfMul(result, base);
      base = gfMul(base, base);
      n >>= 1;
    }
    return result;
  }

  function rotl8(x, n) { return ((x << n) | (x >> (8 - n))) & 0xff; }

  var SBOX = new Uint8Array(256);
  var INV_SBOX = new Uint8Array(256);
  (function buildSBox() {
    for (var i = 0; i < 256; i++) {
      var inv = i === 0 ? 0 : gfPow(i, 254);
      var s = inv ^ rotl8(inv, 1) ^ rotl8(inv, 2) ^ rotl8(inv, 3) ^ rotl8(inv, 4) ^ 0x63;
      SBOX[i] = s;
      INV_SBOX[s] = i;
    }
  })();

  var RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

  function expandKey(key) {
    var nk = key.length / 4;
    if (nk !== 4 && nk !== 6 && nk !== 8) throw new Error('AES 密钥长度只能是 16/24/32 字节');
    var nr = nk + 6;
    var w = [];
    for (var i = 0; i < nk; i++) w[i] = [key[i * 4], key[i * 4 + 1], key[i * 4 + 2], key[i * 4 + 3]];
    for (i = nk; i < 4 * (nr + 1); i++) {
      var temp = w[i - 1].slice();
      if (i % nk === 0) {
        temp = [SBOX[temp[1]] ^ RCON[i / nk - 1], SBOX[temp[2]], SBOX[temp[3]], SBOX[temp[0]]];
      } else if (nk > 6 && i % nk === 4) {
        temp = [SBOX[temp[0]], SBOX[temp[1]], SBOX[temp[2]], SBOX[temp[3]]];
      }
      w[i] = [w[i - nk][0] ^ temp[0], w[i - nk][1] ^ temp[1], w[i - nk][2] ^ temp[2], w[i - nk][3] ^ temp[3]];
    }
    return { w: w, nr: nr };
  }

  function addRoundKey(state, w, round) {
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) state[r][c] ^= w[round * 4 + c][r];
    }
  }

  function subBytes(state, box) {
    for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) state[r][c] = box[state[r][c]];
  }

  function shiftRows(state, inverse) {
    for (var r = 1; r < 4; r++) {
      var row = [state[r][0], state[r][1], state[r][2], state[r][3]];
      for (var c = 0; c < 4; c++) {
        state[r][c] = inverse ? row[(c - r + 4) % 4] : row[(c + r) % 4];
      }
    }
  }

  function mixColumns(state, inverse) {
    var m = inverse ? [14, 11, 13, 9] : [2, 3, 1, 1];
    for (var c = 0; c < 4; c++) {
      var col = [state[0][c], state[1][c], state[2][c], state[3][c]];
      for (var r = 0; r < 4; r++) {
        state[r][c] = gfMul(col[0], m[(0 - r + 4) % 4]) ^ gfMul(col[1], m[(1 - r + 4) % 4])
          ^ gfMul(col[2], m[(2 - r + 4) % 4]) ^ gfMul(col[3], m[(3 - r + 4) % 4]);
      }
    }
  }

  function toState(block) {
    var state = [[], [], [], []];
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) state[r][c] = block[c * 4 + r];
    return state;
  }

  function fromState(state) {
    var out = new Uint8Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) out[c * 4 + r] = state[r][c];
    return out;
  }

  function encryptBlock(block, keys) {
    var state = toState(block);
    addRoundKey(state, keys.w, 0);
    for (var round = 1; round <= keys.nr; round++) {
      subBytes(state, SBOX);
      shiftRows(state, false);
      if (round !== keys.nr) mixColumns(state, false);
      addRoundKey(state, keys.w, round);
    }
    return fromState(state);
  }

  function decryptBlock(block, keys) {
    var state = toState(block);
    addRoundKey(state, keys.w, keys.nr);
    for (var round = keys.nr - 1; round >= 0; round--) {
      shiftRows(state, true);
      subBytes(state, INV_SBOX);
      addRoundKey(state, keys.w, round);
      if (round !== 0) mixColumns(state, true);
    }
    return fromState(state);
  }

  function normalizeKey(value) {
    if (typeof value === 'string') return utf8Bytes(value);
    if (value instanceof Uint8Array) return value;
    if (Array.isArray(value) || typeof value.length === 'number') return new Uint8Array(value);
    throw new Error('AES 密钥类型不支持');
  }

  function aesRun(options, input, decrypt) {
    var opts = options || {};
    var mode = String(opts.mode || 'cbc').toLowerCase();
    var padding = String(opts.padding || 'pkcs7').toLowerCase();
    var key = normalizeKey(opts.key);
    var keys = expandKey(key);
    var iv = opts.iv ? normalizeKey(opts.iv) : null;
    var data = normalizeKey(input);
    if (mode === 'cbc' && (!iv || iv.length !== 16)) throw new Error('CBC 需要 16 字节 IV');
    if (mode !== 'cbc' && mode !== 'ecb') throw new Error('只支持 cbc / ecb');

    var out = [];
    if (decrypt) {
      if (!data.length || data.length % 16 !== 0) throw new Error('密文长度必须是 16 的倍数');
      var prev = iv ? Array.prototype.slice.call(iv) : null;
      for (var i = 0; i < data.length; i += 16) {
        var chunk = data.subarray(i, i + 16);
        var plain = decryptBlock(chunk, keys);
        if (mode === 'cbc') {
          for (var j = 0; j < 16; j++) { out.push(plain[j] ^ prev[j]); prev[j] = chunk[j]; }
        } else {
          for (var k = 0; k < 16; k++) out.push(plain[k]);
        }
      }
      if (padding === 'pkcs7' && out.length) {
        var pad = out[out.length - 1];
        if (pad > 0 && pad <= 16 && pad <= out.length) out.length = out.length - pad;
      }
      return new Uint8Array(out);
    }

    var bytes = Array.prototype.slice.call(data);
    if (padding === 'pkcs7') {
      var add = 16 - (bytes.length % 16);
      for (var p = 0; p < add; p++) bytes.push(add);
    } else if (bytes.length % 16 !== 0) {
      throw new Error('无填充模式下明文长度必须是 16 的倍数');
    }
    var chain = iv ? Array.prototype.slice.call(iv) : null;
    for (var off = 0; off < bytes.length; off += 16) {
      var block = bytes.slice(off, off + 16);
      if (mode === 'cbc') for (var q = 0; q < 16; q++) block[q] ^= chain[q];
      var cipher = encryptBlock(new Uint8Array(block), keys);
      for (var s = 0; s < 16; s++) out.push(cipher[s]);
      if (mode === 'cbc') chain = Array.prototype.slice.call(cipher);
    }
    return new Uint8Array(out);
  }

  function aesDecrypt(options, input) { return aesRun(options, input, true); }
  function aesEncrypt(options, input) { return aesRun(options, input, false); }

  function installGlobals(target) {
    if (!target) return;
    if (typeof target.URL === 'undefined') target.URL = PolyURL;
    if (typeof target.URLSearchParams === 'undefined') {
      target.URLSearchParams = function (search) {
        var proxy = new PolyURL('http://x/' + String(search || ''));
        return proxy.searchParams;
      };
    }
  }

  // ---------------- 路径 ↔ 数字 ID 映射 ----------------

  // v1 只认正整数 ID，而网页类源的媒体 ID 是 /v/12345、整条 URL 之类。
  // 这里用「确定性哈希 + 小表」：同一路径永远得到同一个数字，跨会话也稳定；
  // 表存在 host.storage 里，超限丢掉最旧的，最坏情况是详情点开时提示重新刷新。
  function pathHash(path) {
    var h = 0x811c9dc5;
    var text = String(path);
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    // 控制在 2^50 以内，避免超出 v1 的安全整数区间
    var value = h % 1125899906842624;
    return value === 0 ? 1 : value;
  }

  return {
    parseHtml: parseHtml,
    digest: digest,
    md5: md5,
    sha1: sha1,
    sha256: sha256,
    hmacSha256: hmacSha256,
    randomBytes: randomBytes,
    randomUUID: randomUUID,
    toHex: toHex,
    utf8Bytes: utf8Bytes,
    utf8String: utf8String,
    PolyURL: PolyURL,
    installGlobals: installGlobals,
    pathHash: pathHash,
    aesDecrypt: aesDecrypt,
    aesEncrypt: aesEncrypt
  };
})();
