import test from 'node:test';
import assert from 'node:assert/strict';
import { createHost, loadSource } from './mock-host.mjs';

const listPayload = {
  status: 1,
  data: {
    items: [
      { id: 101, title: '甲', cover: 'https://pic.qnlycc.cn/a.jpg', tags: ['AI短剧'], hot: 120, is_finished: true, episode_count: 12 },
      { id: '102', title: '乙', cover: 'https://other.example.com/b.jpg', like_count: 3 },
      { id: 'not-a-number', title: '无效' }
    ],
    pagination: { pages: 3, size: 20, total: 50 }
  }
};

function defaultHandler(req) {
  const url = req.url;
  if (url.includes('/api/ranks/hot')) {
    return { json: { status: 1, data: [{ video_id: 201, title: '榜单片', rank: 1, hot: 9 }] } };
  }
  if (url.includes('/api/search?')) {
    return { json: { status: 1, data: { items: [{ id: 301, title: '搜索结果' }], pagination: { pages: 1, size: 20, total: 1 } } } };
  }
  if (url.includes('/api/videos/101/episodes/2/playback')) {
    return { json: { status: 1, data: { streams: { main: 'https://cdn.example.com/a.m3u8', hevc: 'https://cdn.example.com/a-hevc.m3u8' } } } };
  }
  if (url.includes('/api/videos/101')) {
    return {
      json: {
        status: 1,
        data: {
          id: 101,
          title: '甲',
          cover: 'https://pic.qnlycc.cn/a.jpg',
          description: '简介',
          tags: [{ name: '甜宠' }],
          episode_count: 2,
          episodes: [{ ep_num: 2, title: '第二集' }, { ep_num: 1 }],
          counts: { hot: 11, like: 2, collect: 3, comment: 4 },
          author: { id: 9, name: '作者甲' },
          is_finished: true
        }
      }
    };
  }
  if (url.includes('/api/videos/500')) return { status: 500, json: { status: 0 } };
  if (url.includes('/api/videos/404')) return { json: { status: 0, msg: '内容不存在' } };
  return { json: listPayload };
}

function setup(handler) {
  const { host, calls } = createHost(handler || defaultHandler);
  const source = loadSource(host);
  return { source, calls };
}

test('home：作品 ID 转成正整数，分页字段完整，非图床封面被丢弃', () => {
  const { source, calls } = setup();
  const page = source.home({ page: 1, size: 20 });

  assert.equal(page.items.length, 2);
  assert.equal(page.items[0].id, 101);
  assert.equal(page.items[1].id, 102);
  assert.ok(Number.isSafeInteger(page.items[1].id));
  assert.equal(JSON.stringify(page.pagination), JSON.stringify({ page: 1, pages: 3, size: 20, total: 50 }));
  assert.equal(page.items[0].cover, 'https://pic.qnlycc.cn/a.jpg');
  assert.equal(page.items[1].cover, '');
  assert.equal(calls[0].url, 'https://huangguoai.com/api/videos?page=1&size=20');
  assert.equal(calls[0].method, 'GET');
});

test('category：数字频道带 cate_id，榜单频道忽略分页', () => {
  const { source, calls } = setup();

  const list = source.category({ cate: '24', page: 2, size: 10, order: 'latest' });
  assert.ok(calls[0].url.indexOf('cate_id=24') > 0);
  assert.ok(calls[0].url.indexOf('page=2') > 0);
  assert.equal(list.pagination.page, 2);

  const rank = source.category({ cate: 'rank:hot', page: 1, size: 20 });
  assert.ok(calls[1].url.endsWith('/api/ranks/hot'));
  assert.equal(rank.items[0].id, 201);
  assert.equal(rank.pagination.pages, 1);
  assert.equal(rank.pagination.total, 1);
});

test('search：空关键词返回空页且仍带 keyword', () => {
  const { source, calls } = setup();
  const empty = source.search({ q: '', page: 1, size: 20 });
  assert.equal(calls.length, 0);
  assert.equal(JSON.stringify(empty.pagination), JSON.stringify({ page: 1, pages: 0, size: 20, total: 0 }));
  assert.equal(empty.keyword, '');

  const hit = source.search({ q: '甜宠', page: 1, size: 20 });
  assert.equal(hit.keyword, '甜宠');
  assert.equal(hit.items[0].id, 301);
  assert.ok(calls[0].url.indexOf('q=%E7%94%9C%E5%AE%A0') > 0);
});

test('detail：分集按集号排序，状态与作者 ID 合规', () => {
  const { source } = setup();
  const detail = source.detail({ id: 101 });

  assert.equal(detail.id, 101);
  assert.equal(JSON.stringify(Array.from(detail.episodes).map(ep => ep.ep_num)), '[1,2]');
  assert.equal(detail.episodes[1].title, '第二集');
  assert.equal(detail.episodes[0].status, 1);
  assert.equal(JSON.stringify(detail.counts), JSON.stringify({ collect: 3, comment: 4, hot: 11, like: 2 }));
  assert.equal(detail.author.id, 9);
  assert.equal(detail.is_finished, true);
});

test('playback：POST 空 JSON，只回放行内的请求头', () => {
  const { source, calls } = setup();
  const play = source.playback({ id: 101, ep: 2 });

  const call = calls[0];
  assert.equal(call.method, 'POST');
  assert.ok(call.url.endsWith('/api/videos/101/episodes/2/playback'));
  assert.equal(call.body, '{}');
  assert.equal(call.headers['Content-Type'], 'application/json');

  assert.equal(play.video_url, 'https://cdn.example.com/a.m3u8');
  assert.equal(play.video_url_hevc, 'https://cdn.example.com/a-hevc.m3u8');
  assert.equal(JSON.stringify(Object.keys(play.headers).sort()), JSON.stringify(['Referer', 'User-Agent']));
});

test('错误：HTTP 500 与上游业务错误都抛出，不返回空列表', () => {
  const { source } = setup();
  assert.throws(() => source.detail({ id: 500 }), /HTTP 500/);
  assert.throws(() => source.detail({ id: 404 }), /内容不存在/);
});

test('参数：非法 ID / 集号直接报错', () => {
  const { source } = setup();
  assert.throws(() => source.detail({ id: 0 }), /作品 ID 无效/);
  assert.throws(() => source.playback({ id: 101, ep: 0 }), /分集号无效/);
});
