// HPP → HGhubX v1 运行时垫片。
// 作用：在 HGhubX 的 QuickJS 沙箱里造一个 `hg` 对象，让现有 HGhub 插件原样运行，
// 再把它的 home / catalog / search / media 能力翻译成 v1 的五个方法。
// 约束：不依赖 URL / TextEncoder / fetch 等宿主不保证提供的全局对象。

(function () {
  'use strict';

  __HPP_LIB__.installGlobals(typeof globalThis !== 'undefined' ? globalThis : null);

  var PREFIX = 'hpp:';
  var CURSOR_KEY = PREFIX + 'cursor';
  var IDMAP_KEY = PREFIX + 'idmap';

  function noop() {}

  function str(value) {
    return value == null ? '' : String(value);
  }

  function toInt(value) {
    var n = Number(value);
    return Number.isFinite(n) ? Math.floor(n) : 0;
  }

  function toBytes(value) {
    if (value === undefined || value === null) return new Uint8Array(0);
    if (typeof value === 'string') return __HPP_LIB__.utf8Bytes(value);
    if (value instanceof Uint8Array) return value;
    if (typeof value.length === 'number') return new Uint8Array(value);
    return __HPP_LIB__.utf8Bytes(String(value));
  }

  function buildQuery(params) {
    if (!params) return '';
    var parts = [];
    for (var key in params) {
      if (!Object.prototype.hasOwnProperty.call(params, key)) continue;
      var value = params[key];
      if (value === undefined || value === null || value === '') continue;
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
    }
    return parts.length ? '?' + parts.join('&') : '';
  }

  function base64ToBytes(input) {
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var clean = str(input).replace(/[^A-Za-z0-9+/]/g, '');
    var out = [];
    for (var i = 0; i < clean.length; i += 4) {
      var c1 = chars.indexOf(clean.charAt(i));
      var c2 = chars.indexOf(clean.charAt(i + 1));
      var c3 = chars.indexOf(clean.charAt(i + 2));
      var c4 = chars.indexOf(clean.charAt(i + 3));
      out.push(((c1 << 2) | (c2 >> 4)) & 255);
      if (c3 >= 0) out.push(((c2 << 4) | (c3 >> 2)) & 255);
      if (c4 >= 0) out.push(((c3 << 6) | c4) & 255);
    }
    return new Uint8Array(out);
  }

  function bytesToBase64(bytes) {
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var b1 = bytes[i];
      var b2 = bytes[i + 1];
      var b3 = bytes[i + 2];
      out += chars.charAt(b1 >> 2);
      out += chars.charAt(((b1 & 3) << 4) | ((b2 || 0) >> 4));
      out += b2 === undefined ? '=' : chars.charAt(((b2 & 15) << 2) | ((b3 || 0) >> 6));
      out += b3 === undefined ? '=' : chars.charAt(b3 & 63);
    }
    return out;
  }

  function utf8Encode(text) {
    var bytes = [];
    var input = str(text);
    for (var i = 0; i < input.length; i++) {
      var code = input.charCodeAt(i);
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) {
        bytes.push(192 | (code >> 6), 128 | (code & 63));
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
        var next = input.charCodeAt(++i);
        var point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(240 | (point >> 18), 128 | ((point >> 12) & 63), 128 | ((point >> 6) & 63), 128 | (point & 63));
      } else {
        bytes.push(224 | (code >> 12), 128 | ((code >> 6) & 63), 128 | (code & 63));
      }
    }
    return new Uint8Array(bytes);
  }

  function utf8Decode(bytes) {
    var out = '';
    var input = bytes || [];
    for (var i = 0; i < input.length; ) {
      var b = input[i++];
      if (b < 0x80) out += String.fromCharCode(b);
      else if (b < 0xe0) out += String.fromCharCode(((b & 31) << 6) | (input[i++] & 63));
      else if (b < 0xf0) out += String.fromCharCode(((b & 15) << 12) | ((input[i++] & 63) << 6) | (input[i++] & 63));
      else {
        var point = ((b & 7) << 18) | ((input[i++] & 63) << 12) | ((input[i++] & 63) << 6) | (input[i++] & 63);
        point -= 0x10000;
        out += String.fromCharCode(0xd800 + (point >> 10), 0xdc00 + (point & 1023));
      }
    }
    return out;
  }

  function hexEncode(bytes) {
    var out = '';
    for (var i = 0; i < (bytes ? bytes.length : 0); i++) {
      var h = bytes[i].toString(16);
      out += h.length === 1 ? '0' + h : h;
    }
    return out;
  }

  function hexDecode(text) {
    var clean = str(text).replace(/[^0-9a-fA-F]/g, '');
    var out = new Uint8Array(Math.floor(clean.length / 2));
    for (var i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
    return out;
  }

  function PluginError(code, message, extra) {
    var error = new Error(message || code || '插件错误');
    error.name = 'PluginError';
    error.code = code;
    error.extra = extra;
    return error;
  }
  PluginError.prototype = Object.create(Error.prototype);

  function createHg(meta, config) {
    var defaults = meta.defaultHeaders || {};
    var settingsDefaults = {};
    if (Array.isArray(meta.settings)) {
      for (var i = 0; i < meta.settings.length; i++) {
        var item = meta.settings[i];
        if (item && item.key) settingsDefaults[item.key] = item.default;
      }
    }

    function callHost(request) {
      var result = host.fetch(request);
      return result && typeof result.then === 'function' ? result : Promise.resolve(result);
    }

    function readStorage(key) {
      return Promise.resolve(host.storage.get(PREFIX + key)).then(function (value) {
        if (value === undefined || value === null || value === '') return null;
        try {
          return JSON.parse(value);
        } catch (error) {
          return null;
        }
      });
    }

    function writeStorage(key, value) {
      return Promise.resolve(host.storage.set(PREFIX + key, JSON.stringify(value))).then(noop, noop);
    }

    var http = {
      fetch: function (options) {
        var opts = options || {};
        var signal = opts.signal;
        if (signal && signal.aborted) return Promise.reject(PluginError('CANCELLED', '已取消'));
        var headers = {};
        var name;
        for (name in defaults) {
          if (Object.prototype.hasOwnProperty.call(defaults, name)) headers[name] = defaults[name];
        }
        for (name in (opts.headers || {})) {
          if (Object.prototype.hasOwnProperty.call(opts.headers, name)) headers[name] = opts.headers[name];
        }
        var body;
        if (opts.body) {
          if (opts.body.json !== undefined) {
            body = JSON.stringify(opts.body.json);
            headers['Content-Type'] = 'application/json';
          } else if (typeof opts.body === 'string') {
            body = opts.body;
          } else if (opts.body.text !== undefined) {
            body = String(opts.body.text);
          }
        }
        var request = {
          url: str(opts.url) + buildQuery(opts.query),
          method: opts.method || 'GET',
          headers: headers,
          timeoutMs: Math.max(2000, Math.min(toInt(opts.timeoutMs) || 15000, 20000))
        };
        if (body !== undefined && request.method !== 'GET') request.body = body;

        return callHost(request).then(function (res) {
          var text = res && res.text !== undefined ? res.text : '';
          if ((text === '' || text === undefined) && res && res.bodyBase64) {
            text = utf8Decode(base64ToBytes(res.bodyBase64));
          }
          var data = text;
          var type = opts.responseType || 'json';
          if (type === 'json') {
            try {
              data = text === '' ? null : JSON.parse(text);
            } catch (error) {
              throw PluginError('UPSTREAM_CHANGED', '上游返回的不是 JSON');
            }
          } else if (type === 'arrayBuffer') {
            data = base64ToBytes(res && res.bodyBase64 ? res.bodyBase64 : text);
          }
          return {
            ok: !!(res && res.ok),
            status: res && res.status ? res.status : 0,
            url: (res && res.url) || request.url,
            headers: (res && res.headers) || {},
            data: data
          };
        });
      }
    };

    return {
      PluginError: PluginError,
      http: http,
      settings: {
        get: function (key, fallback) {
          if (Object.prototype.hasOwnProperty.call(settingsDefaults, key)) return settingsDefaults[key];
          return fallback;
        },
        all: function () { return settingsDefaults; }
      },
      endpoint: { current: { url: config.site || '' }, list: function () { return []; } },
      storage: {
        get: function (key) { return readStorage(key); },
        set: function (key, value) { return writeStorage(key, value); },
        delete: function (key) {
          return Promise.resolve(host.storage.delete ? host.storage.delete(PREFIX + key) : undefined).then(noop, noop);
        },
        keys: function () {
          return Promise.resolve(host.storage.keys ? host.storage.keys() : []).then(function (keys) {
            return (keys || []).filter(function (k) { return String(k).indexOf(PREFIX) === 0; })
              .map(function (k) { return String(k).slice(PREFIX.length); });
          });
        }
      },
      codec: {
        utf: { encode: utf8Encode, decode: utf8Decode },
        // 不同上游写法不一样：hg.codec.utf.encode / hg.codec.utf8Encode / decodeText 都有。
        utf8: { encode: utf8Encode, decode: utf8Decode },
        utf8Encode: utf8Encode,
        utf8Decode: utf8Decode,
        base: { encode: function (value) { return bytesToBase64(typeof value === 'string' ? utf8Encode(value) : value); }, decode: function (value) { return utf8Decode(base64ToBytes(value)); } },
        base64: { encode: function (value) { return bytesToBase64(typeof value === 'string' ? utf8Encode(value) : value); }, decode: function (value) { return utf8Decode(base64ToBytes(value)); } },
        base64Encode: function (value) { return bytesToBase64(typeof value === 'string' ? utf8Encode(value) : value); },
        base64Decode: function (value) { return utf8Decode(base64ToBytes(value)); },
        hexEncode: hexEncode,
        hexDecode: hexDecode,
        decodeText: function (bytes) { return utf8Decode(bytes); },
        encodeText: function (text) { return utf8Encode(text); }
      },
      log: { debug: noop, info: noop, warn: noop, error: noop },
      env: {
        platform: 'android',
        protocol: 1,
        app: { name: 'HGhubX', version: '1.0.0' },
        media: { hls: true, hevc: true }
      },
      cookies: { get: function () { return null; }, clear: noop },
      webview: { open: function () { throw PluginError('UNSUPPORTED', '该源依赖网页登录，HGhubX 暂不支持'); } },
      html: {
        parse: function (text) { return __HPP_LIB__.parseHtml(text); }
      },
      crypto: {
        digest: function (algo, bytes) { return __HPP_LIB__.digest(algo, toBytes(bytes)); },
        hmac: function (algo, key, data) {
          var name = String(algo || 'sha256').toLowerCase();
          if (name.indexOf('sha256') === -1) throw PluginError('UNSUPPORTED', '仅支持 hmac-sha256');
          return __HPP_LIB__.hmacSha256(toBytes(key), toBytes(data));
        },
        randomBytes: function (n) { return __HPP_LIB__.randomBytes(n); },
        randomUUID: function () { return __HPP_LIB__.randomUUID(); },
        aesDecrypt: function (options, input) { return __HPP_LIB__.aesDecrypt(options, toBytes(input)); },
        aesEncrypt: function (options, input) { return __HPP_LIB__.aesEncrypt(options, toBytes(input)); }
      }
    };
  }

  // ---------- v1 映射 ----------

  function create(meta, factory, config) {
    var hg = createHg(meta, config);
    var plugin = factory(hg);
    var ctx = { signal: { aborted: false } };
    var prefix = config.idPrefix || '';
    var inferred = null;
    var idMapMode = config.idMode === 'map';
    var idMap = null;
    var idMapDirty = false;

    function ensureIdMap() {
      if (!idMapMode) return Promise.resolve(null);
      if (idMap) return Promise.resolve(idMap);
      return Promise.resolve(host.storage.get(IDMAP_KEY)).then(function (value) {
        if (!idMap) {
          try { idMap = value ? JSON.parse(value) : {}; } catch (error) { idMap = {}; }
        }
        return idMap;
      }, function () {
        if (!idMap) idMap = {};
        return idMap;
      });
    }

    function flushIdMap() {
      if (!idMapMode || !idMapDirty || !idMap) return Promise.resolve();
      idMapDirty = false;
      var keys = Object.keys(idMap);
      var limit = 120;
      if (keys.length > limit) {
        keys.sort(function (a, b) { return Number(a) - Number(b); });
        for (var i = 0; i < keys.length - limit; i++) delete idMap[keys[i]];
      }
      try {
        return Promise.resolve(host.storage.set(IDMAP_KEY, JSON.stringify(idMap))).then(noop, noop);
      } catch (error) {
        return Promise.resolve();
      }
    }

    // 有的源 ID 是「站名:123」，有的是「123」，还有的是纯数字内部 ID。
    // 配置里没写前缀时，从「前缀+数字」里把前缀推断出来并记住。
    function encodeId(raw) {
      if (idMapMode) {
        var path = str(raw);
        var hashed = __HPP_LIB__.pathHash(path);
        if (!idMap) idMap = {};
        idMap[hashed] = path;
        idMapDirty = true;
        return hashed;
      }
      var value = str(raw);
      if (prefix) {
        if (value.indexOf(prefix) !== 0) return 0;
        return numeric(value.slice(prefix.length));
      }
      var m = value.match(/^([^0-9]*)(\d+)$/);
      if (!m) return 0;
      if (inferred === null) {
        inferred = m[1];
        Promise.resolve(host.storage.set(PREFIX + 'idPrefix', inferred)).then(noop, noop);
      }
      if (inferred !== m[1]) return 0;
      return numeric(m[2]);
    }

    function numeric(text) {
      if (!/^\d+$/.test(text)) return 0;
      var n = Number(text);
      return Number.isSafeInteger(n) && n > 0 ? n : 0;
    }

    async function decodeId(id) {
      if (idMapMode) {
        await ensureIdMap();
        var path = idMap ? idMap[String(toInt(id))] : null;
        if (!path) throw new Error('这条记录已过期，请回到列表重新进入');
        return path;
      }
      var p = prefix || inferred;
      if (!p) {
        try {
          var saved = await host.storage.get(PREFIX + 'idPrefix');
          p = saved ? String(saved) : '';
        } catch (error) { p = ''; }
      }
      return p + String(toInt(id));
    }

    function coverUrl(item) {
      var cover = item && item.cover;
      if (!cover) return '';
      if (typeof cover === 'string') return cover;
      if (cover.transform) return '';
      return str(cover.url);
    }

    function toCard(item) {
      if (!item) return null;
      var id = encodeId(item.id);
      if (!id) return null;
      var title = str(item.title).trim();
      if (!title) return null;
      var card = {
        id: id,
        title: title.slice(0, 200),
        cover: coverUrl(item),
        tags: Array.isArray(item.tags) ? item.tags.slice(0, 8).map(function (t) { return str(t).slice(0, 20); }) : [],
        score: Number(item.score) || 0,
        episode_count: Number(item.episodeCount) || Number(item.totalEpisodes) || 0,
        total_episodes: Number(item.totalEpisodes) || Number(item.episodeCount) || 0,
        hot: Number(item.stats && item.stats.plays) || 0,
        like_count: Number(item.stats && item.stats.likes) || 0,
        collect_count: Number(item.stats && item.stats.favorites) || 0,
        comment_count: Number(item.stats && item.stats.comments) || 0,
        is_finished: item.status === 'finished',
        is_original: item.badge === '原创' ? 1 : 0
      };
      if (item.description) card.description = str(item.description).slice(0, 2000);
      return card;
    }

    function toPage(result, page, size) {
      var items = [];
      var seen = {};
      var rows = (result && result.items) || [];
      for (var i = 0; i < rows.length; i++) {
        var card = toCard(rows[i]);
        if (!card || seen[card.id]) continue;
        seen[card.id] = 1;
        items.push(card);
      }
      var hasNext = !!(result && result.next);
      var pages = hasNext ? page + 1 : page;
      var total = (result && Number(result.total)) || ((page - 1) * size + items.length);
      return { items: items, pagination: { page: page, pages: pages, size: size, total: total } };
    }

    function pageArgs(input, fallbackSize) {
      var params = input || {};
      var page = Math.max(1, toInt(params.page) || 1);
      var size = Math.max(1, Math.min(toInt(params.size) || fallbackSize || 20, 50));
      return { page: page, size: size };
    }

    async function cursorOf(channel, page) {
      if (page <= 1) return undefined;
      var map = (await readCursorMap()) || {};
      return map[channel + '#' + page];
    }

    async function rememberCursor(channel, page, next) {
      if (!next) return;
      var map = (await readCursorMap()) || {};
      map[channel + '#' + (page + 1)] = next;
      await writeCursorMap(map);
    }

    function readCursorMap() {
      return Promise.resolve(host.storage.get(CURSOR_KEY)).then(function (value) {
        if (!value) return {};
        try { return JSON.parse(value) || {}; } catch (error) { return {}; }
      });
    }

    function writeCursorMap(map) {
      var keys = Object.keys(map);
      // 只保留最近 40 条，避免撑爆单值上限。
      if (keys.length > 40) {
        for (var i = 0; i < keys.length - 40; i++) delete map[keys[i]];
      }
      return Promise.resolve(host.storage.set(CURSOR_KEY, JSON.stringify(map))).then(noop, noop);
    }

    function fail(error) {
      if (error && error.code) throw new Error(error.message || String(error.code));
      throw error;
    }

    return {
      init: function () {
        return { ok: true };
      },

      // 仅供构建期烘焙频道用，宿主不会调用。
      __categories: async function () {
        if (!plugin.catalog || !plugin.catalog.getCategories) return [];
        try {
          var cats = await plugin.catalog.getCategories({}, ctx);
          return Array.isArray(cats) ? cats : (cats && cats.items) || [];
        } catch (error) { return []; }
      },

      home: async function (input) {
        var args = pageArgs(input, 20);
        await ensureIdMap();
        var sections;
        try {
          sections = plugin.home && plugin.home.getSections
            ? await plugin.home.getSections({}, ctx)
            : { items: [] };
        } catch (error) { fail(error); }
        var items = [];
        var seen = {};
        var list = (sections && sections.items) || [];
        for (var i = 0; i < list.length && items.length < 60; i++) {
          var group = list[i] && list[i].items;
          if (!Array.isArray(group)) continue;
          for (var j = 0; j < group.length && items.length < 60; j++) {
            var card = toCard(group[j]);
            if (!card || seen[card.id]) continue;
            seen[card.id] = 1;
            items.push(card);
          }
        }
        await flushIdMap();
        return { items: items, pagination: { page: 1, pages: 1, size: items.length || args.size, total: items.length } };
      },

      category: async function (input) {
        var params = input || {};
        var args = pageArgs(params, 20);
        await ensureIdMap();
        var channel = str(params.cate) || 'all';
        if (!plugin.catalog || !plugin.catalog.list) return { items: [], pagination: { page: args.page, pages: 0, size: args.size, total: 0 } };
        var cursor = channel === 'all' ? (await cursorOf('all', args.page)) : (await cursorOf(channel, args.page));
        var result;
        try {
          result = await plugin.catalog.list({
            categoryId: channel === 'all' ? undefined : channel,
            cursor: cursor,
            sort: params.order && params.order !== 'latest' ? params.order : undefined
          }, ctx);
        } catch (error) { fail(error); }
        await rememberCursor(channel, args.page, result && result.next);
        var page1 = toPage(result, args.page, args.size);
        await flushIdMap();
        return page1;
      },

      search: async function (input) {
        var params = input || {};
        var args = pageArgs(params, 20);
        var keyword = str(params.q).trim();
        if (!keyword) {
          return { items: [], pagination: { page: args.page, pages: 0, size: args.size, total: 0 }, keyword: '' };
        }
        await ensureIdMap();
        var cursor = await cursorOf('search:' + keyword, args.page);
        var result;
        try {
          result = await plugin.search.search({ query: keyword, cursor: cursor }, ctx);
        } catch (error) { fail(error); }
        await rememberCursor('search:' + keyword, args.page, result && result.next);
        var page = toPage(result, args.page, args.size);
        page.keyword = keyword;
        await flushIdMap();
        return page;
      },

      detail: async function (input) {
        var id = toInt(input && input.id);
        if (!id) throw new Error('影片 ID 无效');
        var detail;
        try {
          detail = await plugin.media.getDetail({ id: await decodeId(id) }, ctx);
        } catch (error) { fail(error); }
        if (!detail) throw new Error('详情为空');
        var playlists = detail.playlists || [];
        var rows = (playlists[0] && playlists[0].episodes) || [];
        var episodes = [];
        for (var i = 0; i < rows.length; i++) {
          var ep = rows[i];
          if (!ep) continue;
          var no = toInt(ep.index) || toInt(ep.episodeNumber) || (i + 1);
          episodes.push({
            ep_num: no,
            title: str(ep.title) || '第 ' + no + ' 集',
            duration: toInt(ep.durationSec),
            status: ep.locked ? 0 : 1
          });
        }
        episodes.sort(function (a, b) { return a.ep_num - b.ep_num; });
        var result = {
          id: id,
          title: str(detail.title).slice(0, 200),
          description: str(detail.description).slice(0, 4000),
          cover: coverUrl(detail),
          tags: Array.isArray(detail.tags) ? detail.tags.slice(0, 8).map(function (t) { return str(t).slice(0, 20); }) : [],
          score: Number(detail.score) || 0,
          episode_count: episodes.length,
          total_episodes: Number(detail.totalEpisodes) || episodes.length,
          episodes: episodes,
          counts: {
            collect: Number(detail.stats && detail.stats.favorites) || 0,
            comment: Number(detail.stats && detail.stats.comments) || 0,
            hot: Number(detail.stats && detail.stats.plays) || 0,
            like: Number(detail.stats && detail.stats.likes) || 0
          },
          is_finished: detail.status === 'finished',
          is_original: detail.badge === '原创' ? 1 : 0
        };
        if (detail.year) result.year = Number(detail.year);
        return result;
      },

      playback: async function (input) {
        var id = toInt(input && input.id);
        var ep = toInt(input && input.ep) || 1;
        if (!id) throw new Error('影片 ID 无效');
        var mediaId = await decodeId(id);
        var play;
        if (idMapMode) {
          // 路径类 ID 拼不出选集 ID，只能回查详情。
          try {
            var d0 = await plugin.media.getDetail({ id: mediaId }, ctx);
            var list0 = (d0 && d0.playlists && d0.playlists[0] && d0.playlists[0].episodes) || [];
            var hit0 = null;
            for (var k = 0; k < list0.length; k++) {
              if ((toInt(list0[k].index) || toInt(list0[k].episodeNumber)) === ep) { hit0 = list0[k]; break; }
            }
            if (!hit0 && list0.length) hit0 = list0[0];
            if (!hit0) throw new Error('没有找到第 ' + ep + ' 集');
            play = await plugin.media.resolvePlayback({ mediaId: mediaId, episodeId: hit0.id, codecs: [] }, ctx);
          } catch (error) { fail(error); }
        } else {
        var episodeId = mediaId + ':' + ep;
        try {
          play = await plugin.media.resolvePlayback({ mediaId: mediaId, episodeId: episodeId, codecs: [] }, ctx);
        } catch (error) {
          // 少数源的选集 ID 不是「作品ID:集号」，退回详情里查真实 ID。
          try {
            var detail = await plugin.media.getDetail({ id: mediaId }, ctx);
            var rows = (detail && detail.playlists && detail.playlists[0] && detail.playlists[0].episodes) || [];
            var target = null;
            for (var i = 0; i < rows.length; i++) {
              if ((toInt(rows[i].index) || toInt(rows[i].episodeNumber)) === ep) { target = rows[i]; break; }
            }
            if (!target) throw error;
            play = await plugin.media.resolvePlayback({ mediaId: mediaId, episodeId: target.id, codecs: [] }, ctx);
          } catch (inner) { fail(inner || error); }
        }
        }
        var streams = (play && play.streams) || [];
        var pick = streams[0];
        if (!pick || !pick.url) throw new Error('没有拿到播放地址');
        var headers = {};
        var source = pick.headers || {};
        if (source.Referer) headers.Referer = source.Referer;
        else if (meta.defaultHeaders && meta.defaultHeaders.Referer) headers.Referer = meta.defaultHeaders.Referer;
        if (source['User-Agent']) headers['User-Agent'] = source['User-Agent'];
        else if (meta.defaultHeaders && meta.defaultHeaders['User-Agent']) headers['User-Agent'] = meta.defaultHeaders['User-Agent'];
        return {
          id: String(id),
          ep: ep,
          title: '第 ' + ep + ' 集',
          duration: 0,
          video_url: str(pick.url),
          headers: headers
        };
      }
    };
  }

  globalThis.__HPP__ = { create: create };
})();
