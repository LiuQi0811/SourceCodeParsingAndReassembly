'use strict';

// 黄果短剧 · HGhubX v1 视频源
// 运行环境：HGhubX 的 QuickJS 沙箱。只能用全局 host（同步），不能用 fetch / require / Node API。
// 与同目录 ../huangguo-plugin（HGhub HPP 版）没有共享代码，两边互不影响。

const SITE = 'https://huangguoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// HGhubX 只支持数字 ID，这里直接使用上游的数字作品 ID（/api/videos/{id}）。
const DEFAULT_SIZE = 20;
const MAX_SIZE = 50;

// 封面图床：站点用 AES-CBC（无填充）加密，key/iv 已写进 manifest.media.imageDecrypt。
const IMG_HOSTS = ['pic.qnlycc.cn', 'pic.drleao.cn', 'pic.eanfog.cn', 'pic.zdmhyg.cn', 'pic.tuafjz.cn'];

const CHANNELS = [
  { id: 'all', label: '全部' },
  { id: '24', label: 'AI短剧', route: 'ai-duanju' },
  { id: '25', label: 'AI漫剧', route: 'ai-manju' },
  { id: '26', label: 'AI换脸', route: 'ai-huanlian' },
  { id: '27', label: 'AI魔改', route: 'ai-mogai' },
  { id: 'rank:hot', label: '热播榜' },
  { id: 'rank:recommend', label: '推荐榜' },
  { id: 'rank:potential', label: '潜力榜' }
];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toId(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

function text(value) {
  return value == null ? '' : String(value).trim();
}

function pageOf(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function sizeOf(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_SIZE;
  return Math.min(n, MAX_SIZE);
}

// 作者等非作品 ID 也必须是正整数：用稳定哈希兜底，避免每次调用换一个值。
function hashId(input) {
  const s = text(input) || 'unknown';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 2000000000) + 1;
}

function absolute(url) {
  const raw = text(url);
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.indexOf('//') === 0) return 'https:' + raw;
  return SITE + (raw.charAt(0) === '/' ? '' : '/') + raw;
}

// 只返回走加密图床的封面；其它域名无法声明 per-host 解密，宁可留空也不交裂图。
function coverOf(value) {
  const url = absolute(value);
  if (!url) return '';
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch (err) {
    return '';
  }
  if (IMG_HOSTS.indexOf(host) < 0) return '';
  return url;
}

function query(params) {
  const parts = [];
  for (const key of Object.keys(params)) {
    const value = params[key];
    if (value === undefined || value === null || value === '') continue;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  }
  return parts.length ? '?' + parts.join('&') : '';
}

function request(path, options) {
  const opts = options || {};
  const res = host.fetch({
    url: SITE + path + query(opts.query || {}),
    method: opts.method || 'GET',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': UA,
      Referer: SITE + '/',
      Origin: SITE,
      ...(opts.method === 'POST' ? { 'Content-Type': 'application/json' } : {})
    },
    body: opts.method === 'POST' ? (opts.body || '{}') : undefined,
    timeoutMs: 15000,
    responseType: 'text'
  });

  if (!res.ok) {
    const err = new Error('HTTP ' + res.status);
    if (res.status === 404) err.code = 'APP_ERROR';
    throw err;
  }

  const body = text(res.text);
  if (!body) throw new Error('上游返回空响应');

  let json;
  try {
    json = JSON.parse(body);
  } catch (err) {
    throw new Error('上游返回的不是合法 JSON');
  }

  if (json && typeof json.status === 'number' && json.status !== 1) {
    const message = text(json.msg) || '上游返回失败';
    const err = new Error(message);
    err.code = 'APP_ERROR';
    throw err;
  }

  return json && json.data !== undefined ? json.data : json;
}

function rowsOf(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.list)) return data.list;
  if (Array.isArray(data.videos)) return data.videos;
  return [];
}

function tagsOf(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 20; i++) {
    const item = raw[i];
    const name = typeof item === 'string' ? item : (item && (item.name || item.title));
    const value = text(name).slice(0, 30);
    if (value && out.indexOf(value) < 0) out.push(value);
  }
  return out;
}

function cardOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = toId(raw.id != null ? raw.id : raw.video_id);
  const title = text(raw.title);
  if (!id || !title) return null;

  const card = {
    id: id,
    title: title.slice(0, 200),
    cover: coverOf(raw.cover),
    tags: tagsOf(raw.tags),
    score: num(raw.score),
    episode_count: num(raw.episode_count),
    total_episodes: num(raw.total_episodes) || num(raw.episode_count),
    hot: num(raw.hot) || num(raw.metrics && raw.metrics.play),
    like_count: num(raw.like_count) || num(raw.metrics && raw.metrics.like),
    collect_count: num(raw.collect_count) || num(raw.metrics && raw.metrics.collect),
    comment_count: num(raw.comment_count) || num(raw.metrics && raw.metrics.comment),
    is_finished: raw.is_finished === true,
    is_original: raw.is_original === true || raw.is_original === 1 ? 1 : 0
  };

  const desc = text(raw.description || raw.synopsis);
  if (desc) card.description = desc.slice(0, 2000);

  const created = text(raw.created_at);
  if (created) card.created_at = created;

  if (card.hot > 0) card.is_hot = 1;
  if (raw.rank != null && num(raw.rank) > 0) card.rank = num(raw.rank);
  return card;
}

function cardList(data) {
  const out = [];
  const seen = {};
  const rows = rowsOf(data);
  for (let i = 0; i < rows.length; i++) {
    const card = cardOf(rows[i]);
    if (!card || seen[card.id]) continue;
    seen[card.id] = true;
    out.push(card);
  }
  return out;
}

// 上游分页 {page,size,pages,total}；缺字段时按本页是否满页给一个保守值。
function pageOf_data(data, page, size, items) {
  const p = data && typeof data === 'object' ? (data.pagination || data) : {};
  const pages = num(p.pages);
  const total = num(p.total);
  const outPages = pages > 0 ? pages : (items.length >= size ? page + 1 : page);
  const outTotal = total > 0 ? total : (page - 1) * size + items.length;
  return { page: page, pages: outPages, size: size, total: outTotal };
}

function pageResult(data, page, size) {
  const items = cardList(data);
  return { items: items, pagination: pageOf_data(data, page, size, items) };
}

function authorOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name || raw.nickname);
  if (!name) return null;
  const id = toId(raw.id) || hashId(name);
  const author = { id: id, name: name.slice(0, 80) };
  const avatar = coverOf(raw.avatar);
  if (avatar) author.avatar = avatar;
  const followers = num(raw.followers);
  if (followers > 0) author.followers = followers;
  return author;
}

function episodesOf(detail) {
  const rows = detail && Array.isArray(detail.episodes) ? detail.episodes : [];
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const ep = rows[i];
    if (!ep || typeof ep !== 'object') continue;
    const no = toId(ep.ep_num);
    if (!no) continue;
    out.push({
      ep_num: no,
      title: text(ep.title) || '第 ' + no + ' 集',
      duration: Math.max(0, Math.round(num(ep.duration))),
      // 上游 status=0 表示暂不可播；v1 用 1 表示可选、0 表示锁定。
      status: ep.status === 0 ? 0 : 1
    });
  }
  out.sort(function (a, b) { return a.ep_num - b.ep_num; });

  if (out.length) return out;

  const count = Math.min(toId(detail && detail.episode_count) || 1, 5000);
  const fallback = [];
  for (let n = 1; n <= count; n++) {
    fallback.push({ ep_num: n, title: '第 ' + n + ' 集', duration: 0, status: 1 });
  }
  return fallback;
}

function channelOf(cate) {
  for (let i = 0; i < CHANNELS.length; i++) {
    if (CHANNELS[i].id === cate) return CHANNELS[i];
  }
  return null;
}

function sortQuery(order) {
  const q = {};
  if (order === 'hot') q.sort = 'hot_window';
  else if (order === 'original') {
    q.sort = 'hot_window';
    q.is_original = 1;
  } else if (order === 'random') q.sort = 'random';
  return q;
}

const source = {
  init() {
    return { ok: true };
  },

  // 首页：最新一页作品，客户端自己组织页面。
  home(input) {
    const page = pageOf(input && input.page);
    const size = sizeOf(input && input.size);
    const data = request('/api/videos', { query: { page: page, size: size } });
    return pageResult(data, page, size);
  },

  category(input) {
    const params = input || {};
    const cate = text(params.cate) || 'all';
    const page = pageOf(params.page);
    const size = sizeOf(params.size);
    const order = text(params.order) || 'latest';

    if (cate.indexOf('rank:') === 0) {
      const type = cate.slice(5) || 'hot';
      const data = request('/api/ranks/' + encodeURIComponent(type));
      const items = cardList(data);
      return { items: items, pagination: { page: 1, pages: 1, size: items.length || size, total: items.length } };
    }

    const channel = channelOf(cate);

    // 带 route 的频道 + 非默认排序走 /api/videos/category/{route}
    if (channel && channel.route && order !== 'latest') {
      const data = request('/api/videos/category/' + channel.route, {
        query: { page: page, size: size, sort: order }
      });
      return pageResult(data, page, size);
    }

    const q = { page: page, size: size };
    if (/^\d+$/.test(cate)) q.cate_id = cate;
    else if (channel && channel.route) q.cate_id = channel.id;
    const extra = sortQuery(order);
    for (const key of Object.keys(extra)) q[key] = extra[key];

    const data = request('/api/videos', { query: q });
    return pageResult(data, page, size);
  },

  search(input) {
    const params = input || {};
    const keyword = text(params.q).slice(0, 80);
    const page = pageOf(params.page);
    const size = sizeOf(params.size);
    if (!keyword) {
      return { items: [], pagination: { page: page, pages: 0, size: size, total: 0 }, keyword: keyword };
    }
    const data = request('/api/search', { query: { q: keyword, page: page, size: size } });
    const result = pageResult(data, page, size);
    result.keyword = keyword;
    return result;
  },

  detail(input) {
    const id = toId(input && input.id);
    if (!id) throw new Error('作品 ID 无效');

    const data = request('/api/videos/' + id);
    if (!data || typeof data !== 'object') throw new Error('详情结构已变化');

    const card = cardOf(Object.assign({}, data, { id: id }));
    if (!card) throw new Error('详情结构已变化');

    const counts = data.counts && typeof data.counts === 'object' ? data.counts : {};
    const author = authorOf(data.author);

    const detail = {
      id: id,
      title: card.title,
      description: card.description || '',
      cover: card.cover,
      tags: card.tags,
      score: card.score,
      episode_count: card.episode_count,
      total_episodes: card.total_episodes || card.episode_count,
      episodes: episodesOf(data),
      counts: {
        collect: num(counts.collect) || card.collect_count,
        comment: num(counts.comment) || card.comment_count,
        hot: num(counts.hot) || card.hot,
        like: num(counts.like) || card.like_count
      },
      is_finished: card.is_finished,
      is_original: card.is_original
    };
    if (author) detail.author = author;
    if (card.created_at) detail.created_at = card.created_at;
    return detail;
  },

  // ep 是实际集号（不是数组下标）。
  playback(input) {
    const params = input || {};
    const id = toId(params.id);
    const ep = toId(params.ep);
    if (!id) throw new Error('作品 ID 无效');
    if (!ep) throw new Error('分集号无效');

    // 请求体必须是空 JSON：带 id/ep 会被上游判为「播放参数无效」。
    const data = request('/api/videos/' + id + '/episodes/' + ep + '/playback', {
      method: 'POST',
      body: '{}'
    });

    const streams = data && data.streams && typeof data.streams === 'object' ? data.streams : null;
    if (!streams) throw new Error('播放结构已变化');

    const main = text(streams.main || streams.preview);
    const hevc = text(streams.hevc);
    if (!main && !hevc) throw new Error('暂无播放地址，可能尚未更新');

    // 宿主只放行 Referer / User-Agent，其它头（含上游 cdn authKey）会被剥离。
    const headers = { Referer: SITE + '/', 'User-Agent': UA };

    const out = {
      id: String(id),
      ep: ep,
      title: '第 ' + ep + ' 集',
      duration: 0,
      video_url: main || hevc,
      headers: headers
    };
    if (hevc) out.video_url_hevc = hevc;
    if (main) out.streams = { main: main, hevc: hevc || undefined };
    return out;
  }
};

module.exports = source;
