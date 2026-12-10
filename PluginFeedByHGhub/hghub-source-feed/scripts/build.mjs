import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 一端维护、两端出包：
//   release/hghub/  —— HGhub HPP 订阅（manifest.json + 单文件插件）
//   release/hghubx/ —— HGhubX v1 源包（已有移植成果，逐个导入）
//   release/index.html / index.json —— 统一入口页

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const upstream = resolve(root, '..', 'hghub-hongguo-plugins');
const out = resolve(root, 'release');

const REPO_RAW = 'https://raw.githubusercontent.com/LiuQi0811/SourceCodeParsingAndReassembly/main/PluginFeedByHGhub/hghub-source-feed/release';
const BASE = (process.env.FEED_BASE || REPO_RAW).replace(/\/$/, '');

const registry = JSON.parse(await readFile(resolve(root, 'registry.json'), 'utf8'));
const hghubxConfig = JSON.parse(await readFile(resolve(root, 'hghubx/packages.json'), 'utf8'));

const prelude = 'globalThis.fetch = globalThis.fetch || ((url, options) => globalThis.__hghubFetch ? globalThis.__hghubFetch(url, options) : Promise.reject(new Error("host fetch is not ready")));\n';
const cacheHelper = (await readFile(resolve(upstream, 'src/_shared/cache.js'), 'utf8'))
  .replace(/^export\s+/gm, '')
  .replace(/\bexport\s*\{[^}]*\}\s*;?/g, '');
const signer = (await readFile(resolve(upstream, 'vendor/thl-sign.js'), 'utf8'))
  .replace('module.exports = { sign };', 'return { sign, app: portableSign.app };');

await rm(resolve(out, 'hghub'), { recursive: true, force: true });
await rm(resolve(out, 'index.json'), { force: true });
await rm(resolve(out, 'index.html'), { force: true });
await mkdir(resolve(out, 'hghub/plugins'), { recursive: true });
await mkdir(resolve(out, 'hghubx'), { recursive: true });

// ---------- HGhub HPP ----------
const manifest = {
  name: 'HGhub 真果鑑插件集',
  description: registry.sources.length + ' 個 HGhub HPP 站源插件（含社群移植源）',
  plugins: []
};

for (const entry of registry.sources) {
  const source = await readFile(resolve(upstream, entry.file), 'utf8');
  const noImport = source.replace(/^import\s*\{[^}]*\}\s*from\s*['"]\.{1,2}\/_shared\/cache\.js['"];?\s*$/gm, '');
  if (/\bimport\s/.test(noImport)) throw new Error('仍有未移除的 ESM import：' + entry.dist);

  let bundle = prelude + cacheHelper + '\n';
  if (entry.special === 'hongguo') {
    bundle += 'globalThis.__hghubHongguoSigner = (() => {\n' + signer + '\n})();\n';
  }
  bundle += noImport;

  const bytes = Buffer.byteLength(bundle, 'utf8');
  if (bytes > 2 * 1024 * 1024) throw new Error('插件超过 2 MiB：' + entry.dist);

  await writeFile(resolve(out, 'hghub/plugins', entry.dist), bundle);
  manifest.plugins.push({
    id: entry.id,
    name: entry.name,
    version: registry.version,
    url: BASE + '/hghub/plugins/' + entry.dist
  });
}
await writeFile(resolve(out, 'hghub/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// ---------- HGhubX v1 ----------
const hghubx = [];
const seen = new Set();
for (const item of hghubxConfig.packages) {
  const src = resolve(root, item.package);
  const pkg = JSON.parse(await readFile(src, 'utf8'));
  if (pkg.manifest.id !== item.id) throw new Error('包 ID 与配置不一致：' + item.id);
  const fileName = item.id + '-v' + pkg.manifest.version + '.json';
  await copyFile(src, resolve(out, 'hghubx', fileName));
  const url = BASE + '/hghubx/' + fileName;
  seen.add(item.id);
  hghubx.push({
    id: item.id,
    name: item.name,
    version: pkg.manifest.version,
    mature: item.mature === true,
    packageUrl: url,
    deepLink: 'hghubx://import?url=' + encodeURIComponent(url)
  });
}

// build-hghubx.mjs 生成的迁移包：直接索引目录里已有的产物。
for (const file of await readdir(resolve(out, 'hghubx'))) {
  if (!file.endsWith('.json') || file === 'build-report.json') continue;
  const pkg = JSON.parse(await readFile(resolve(out, 'hghubx', file), 'utf8'));
  const id = pkg.manifest && pkg.manifest.id;
  if (!id || seen.has(id)) continue;
  seen.add(id);
  const url = BASE + '/hghubx/' + file;
  hghubx.push({
    id,
    name: pkg.manifest.name,
    version: pkg.manifest.version,
    mature: pkg.manifest.mature === true,
    packageUrl: url,
    deepLink: 'hghubx://import?url=' + encodeURIComponent(url)
  });
}

// ---------- 统一入口 ----------
const index = {
  version: registry.version,
  generatedAt: new Date().toISOString(),
  hghub: {
    manifestUrl: BASE + '/hghub/manifest.json',
    count: manifest.plugins.length,
    plugins: registry.sources.map(s => ({
      id: s.id,
      name: s.name,
      domains: s.domains,
      mature: s.mature
    }))
  },
  hghubx: {
    count: hghubx.length,
    sources: hghubx
  },
  unsupported: registry.sources
    .filter(s => s.hghubxBlockers && s.hghubxBlockers.length)
    .map(s => ({ id: s.id, name: s.name, reasons: s.hghubxBlockers }))
};
await writeFile(resolve(out, 'index.json'), JSON.stringify(index, null, 2) + '\n');

const template = await readFile(resolve(root, 'web/index.html'), 'utf8');
const html = template
  .replace('__DATA__', JSON.stringify(index).replace(/</g, '\\u003c'))
  .replace(/__MANIFEST_URL__/g, index.hghub.manifestUrl);
await writeFile(resolve(out, 'index.html'), html);

// ---------- 自检 ----------
const files = await readdir(resolve(out, 'hghub/plugins'));
if (files.length !== registry.sources.length) throw new Error('插件数量不一致');
for (const file of files) {
  const info = await stat(resolve(out, 'hghub/plugins', file));
  if (info.size < 1000) throw new Error('插件疑似为空：' + file);
}
console.log(`HGhub  ：${manifest.plugins.length} 个插件 → release/hghub/manifest.json`);
console.log(`HGhubX ：${hghubx.length} 个源包 → release/hghubx/`);
console.log(`入口页 ：release/index.html`);
console.log(`基地址 ：${BASE}`);
