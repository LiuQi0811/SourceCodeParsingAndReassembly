import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// HPP（HGhub）源 → HGhubX v1 源包。
// 做法：把上游插件原样塞进 runtime/hpp-shim.js，再用联网探针在 Node 里跑一遍真实链路，
// 通过才出包——避免「结构合法但打不开」的假兼容。
//   node scripts/build-hghubx.mjs          联网探针（默认）
//   node scripts/build-hghubx.mjs --offline 只做结构转换，不联网

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const upstream = resolve(root, '..', 'hghub-hongguo-plugins');
const outDir = resolve(root, 'release/hghubx');
const offline = process.argv.includes('--offline');

const BASE = (process.env.FEED_BASE
  || 'https://raw.githubusercontent.com/LiuQi0811/SourceCodeParsingAndReassembly/main/PluginFeedByHGhub/hghub-source-feed/release').replace(/\/$/, '');

const config = JSON.parse(await readFile(resolve(root, 'hghubx/hpp-sources.json'), 'utf8'));
const shim = await readFile(resolve(root, 'hghubx/runtime/hpp-shim.js'), 'utf8');
const shimLib = await readFile(resolve(root, 'hghubx/runtime/hpp-lib.js'), 'utf8');
const cacheHelper = (await readFile(resolve(upstream, 'src/_shared/cache.js'), 'utf8'))
  .replace(/^export\s+/gm, '')
  .replace(/\bexport\s*\{[^}]*\}\s*;?/g, '');

// 先清空：探针不过的源不能留下上一轮的旧包
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

function transform(sourceText) {
  let code = sourceText;
  let prelude = '';
  if (/from\s*['"]\.{1,2}\/_shared\/cache\.js['"]/.test(code)) {
    code = code.replace(/^import\s*\{[^}]*\}\s*from\s*['"]\.{1,2}\/_shared\/cache\.js['"];?\s*$/gm, '');
    prelude = cacheHelper + '\n';
  }
  const named = code.match(/export default\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/);
  let factory;
  if (named) {
    factory = named[1];
    code = code.replace(/export default\s+(?:async\s+)?function\s*/, 'function ');
  } else if (/export default\s+(?:async\s+)?function\s*\(/.test(code)) {
    factory = '__plugin';
    code = code.replace(/export default\s+(?:async\s+)?function\s*\(/, 'function __plugin(');
  } else if (/export default\s+(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.test(code)) {
    factory = '__plugin';
    code = code.replace(/export default\s+/, 'const __plugin = ');
  } else {
    throw new Error('找不到 export default function');
  }
  code = code.replace(/export const meta/, 'const meta');
  if (/\bimport\s/.test(code)) throw new Error('仍有未处理的 ESM import');
  if (/\bexport\s/.test(code)) throw new Error('仍有未处理的 ESM export');
  return { code: prelude + code, factory };
}

function collectOrigins(text) {
  const hosts = new Set();
  for (const m of text.matchAll(/https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})/gi)) {
    const host = m[1].toLowerCase();
    if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) continue;
    hosts.add(host);
  }
  const list = new Set();
  for (const host of hosts) {
    list.add('https://' + host);
    if (!host.startsWith('www.')) list.add('https://www.' + host);
  }
  return [...list].slice(0, 60);
}

function makeNodeHost() {
  const store = new Map();
  return {
    fetch: async request => {
      const res = await fetch(request.url, {
        method: request.method || 'GET',
        headers: request.headers || {},
        body: request.method && request.method !== 'GET' ? request.body : undefined,
        redirect: 'follow'
      });
      const text = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        url: res.url,
        headers: Object.fromEntries(res.headers),
        text,
        bodyBase64: Buffer.from(text, 'utf8').toString('base64')
      };
    },
    storage: {
      get: async key => (store.has(key) ? store.get(key) : null),
      set: async (key, value) => { store.set(key, String(value)); },
      delete: async key => { store.delete(key); },
      keys: async () => [...store.keys()]
    }
  };
}

function runBundle(bundle) {
  const module = { exports: {} };
  new Function('host', 'module', 'exports', bundle)(makeNodeHost(), module, module.exports);
  return module.exports;
}

function packCode(transformed, meta, runtimeConfig) {
  return shimLib + '\n' + shim
    + '\nconst __meta = ' + JSON.stringify(meta) + ';\n'
    + transformed.code
    + '\nmodule.exports = __HPP__.create(__meta, ' + transformed.factory + ', ' + JSON.stringify(runtimeConfig) + ');\n';
}

const results = [];
for (const entry of config.sources) {
  const sourceText = await readFile(resolve(upstream, entry.source), 'utf8');
  const transformed = transform(sourceText);
  const meta = new Function(transformed.code + '\nreturn meta;')();

  const runtimeConfig = { idPrefix: entry.idPrefix || '', site: entry.site || '' };
  if (entry.idMode) runtimeConfig.idMode = entry.idMode;
  let sections = 0;
  let channels = [];
  let sample = null;
  let playbackOk = false;
  let searchOk = false;
  let reason = '';

  const probeBundle = packCode(transformed, meta, runtimeConfig);

  if (!offline) {
    try {
      const api = runBundle(probeBundle);
      const home = await api.home({ page: 1, size: 24 });
      const items = home.items || [];
      sections = items.length;
      if (!items.length) throw new Error('首页没有可用条目');
      sample = items[0];
      const detail = await api.detail({ id: sample.id });
      if (!detail || !detail.episodes || !detail.episodes.length) throw new Error('详情没有剧集');
      const play = await api.playback({ id: sample.id, ep: detail.episodes[0].ep_num });
      playbackOk = !!(play && play.video_url);
      if (!playbackOk) throw new Error('播放地址为空');
      try {
        const found = await api.search({ q: String(sample.title).slice(0, 2), page: 1, size: 10 });
        searchOk = Array.isArray(found.items);
      } catch (error) {
        searchOk = false;
      }
      const cats = await api.__categories();
      // 有的源把频道 ID 写成整条 URL，v1 对 channel id 有 64 字符的硬限制，先筛一遍。
      channels = cats.filter(c => c && c.id && /^[A-Za-z0-9_.:-]{1,64}$/.test(String(c.id)))
        .slice(0, 15)
        .map(c => ({ id: String(c.id), label: String(c.label || c.name || c.id).slice(0, 20), icon: 'film' }));
    } catch (error) {
      reason = error && error.message ? error.message : String(error);
      results.push({ id: entry.id, ok: false, reason });
      console.log(`✗ ${entry.name}：${reason}`);
      continue;
    }
  }

  const finalConfig = { ...runtimeConfig, channels: channels.map(c => c.id) };
  const code = packCode(transformed, meta, finalConfig);
  const origins = collectOrigins(sourceText);

  const manifest = {
    schemaVersion: 1,
    id: entry.id,
    name: entry.name,
    version: entry.version || '1.0.0',
    apiVersion: '1',
    description: `${entry.name}（由 HGhub HPP 源 ${
      entry.source.split('/').pop()} 迁移）——首页、频道、搜索、详情与播放。`,
    author: 'hghub-source-feed',
    runtime: { kind: 'quickjs', entry: 'inline' },
    network: { origins, mediaOrigins: origins, publishOrigins: [] },
    capabilities: {
      home: true,
      search: true,
      catalog: { categories: channels.length > 0 },
      detail: { episodes: true },
      playback: { hls: true, mp4: true },
      posts: false,
      account: false,
      lines: false
    },
    media: { coverAspect: 'portrait' },
    catalog: {
      channels: [
        { id: 'all', label: '全部', icon: 'film', preview: { limit: 6 } },
        ...channels
      ],
      sorts: [
        { key: 'latest', name: '最新', default: true },
        { key: 'hot', name: '最热' }
      ]
    },
    updateUrls: [`${BASE}/hghubx/${entry.id}-v1.0.0.json`]
  };

  const pkg = { schemaVersion: 1, manifest, code };
  const fileName = `${entry.id}-v1.0.0.json`;
  await writeFile(resolve(outDir, fileName), JSON.stringify(pkg) + '\n');

  results.push({ id: entry.id, ok: true, fileName, sections, channels: channels.length, playbackOk, searchOk, sample: sample && sample.title });
  console.log(`✓ ${entry.name}：首页 ${sections} 条 / 频道 ${channels.length} / 播放 ${playbackOk ? 'OK' : '未验证'} / 搜索 ${searchOk ? 'OK' : '未验证'}`);
}

await writeFile(resolve(outDir, 'build-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), offline, results }, null, 2) + '\n');
const ok = results.filter(r => r.ok).length;
console.log(`\n产出 ${ok} 个 HGhubX 源包 → release/hghubx/`);
if (!ok) process.exitCode = 1;


