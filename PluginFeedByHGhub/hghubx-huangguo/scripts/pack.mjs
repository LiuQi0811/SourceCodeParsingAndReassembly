import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// HGhubX v1 源包打包器：开发目录 -> 单包 JSON（code 内联）。
// 用法：
//   node scripts/pack.mjs --check          只校验
//   node scripts/pack.mjs                  校验并输出 release/<id>-v<version>.json 和 release/<id>.json
//
// 注意：不要输出到 dist/，仓库 .gitignore 里有全局 `dist` 规则，会导致成品推不上去。

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_CODE = 2 * 1024 * 1024;

function fail(message) {
  throw new Error(message);
}

function checkPackage(manifest, code) {
  const problems = [];

  const idRule = /^[a-z0-9][a-z0-9._-]{1,94}[a-z0-9]$/;
  if (typeof manifest.id !== 'string' || !idRule.test(manifest.id)) problems.push('manifest.id 不合规（3~96 位小写字母/数字/点/横杠/下划线，首尾字母数字）');
  if (manifest.id && manifest.id.indexOf('..') >= 0) problems.push('manifest.id 不能含连续点');

  if (typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 80 || /[<>]/.test(manifest.name)) {
    problems.push('manifest.name 不合规（非空、≤80 字符、不含尖括号）');
  }

  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) problems.push('manifest.version 必须是三段式版本号，如 1.0.0');
  if (manifest.apiVersion !== '1') problems.push('manifest.apiVersion 必须是字符串 "1"');
  if (manifest.schemaVersion !== 1) problems.push('manifest.schemaVersion 必须是数字 1');

  if (!manifest.runtime || manifest.runtime.kind !== 'quickjs') problems.push('manifest.runtime.kind 必须是 quickjs');

  const caps = manifest.capabilities || {};
  if (caps.search !== true) problems.push('capabilities.search 必须为 true');
  if (!caps.detail || caps.detail.episodes !== true) problems.push('capabilities.detail.episodes 必须为 true');

  const network = manifest.network || {};
  const origins = Array.isArray(network.origins) ? network.origins : [];
  const mediaOrigins = Array.isArray(network.mediaOrigins) ? network.mediaOrigins : [];
  if (origins.length > 64) problems.push('network.origins 最多 64 项');
  if (mediaOrigins.length > 64) problems.push('network.mediaOrigins 最多 64 项');

  for (const origin of origins.concat(mediaOrigins)) {
    if (!/^https:\/\//.test(origin)) problems.push('网络地址必须是 HTTPS origin：' + origin);
    if (origin.indexOf('*') >= 0 && !/^https:\/\/\*\.[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(origin)) {
      problems.push('通配地址只允许 https://*.<域名>.<后缀> 形式：' + origin);
    }
  }

  const playback = caps.playback || {};
  if ((origins.length || mediaOrigins.length) && !playback.hls && !playback.mp4) {
    problems.push('声明了网络地址就必须支持 hls 或 mp4 之一');
  }

  const updates = manifest.updateUrls;
  if (updates !== undefined) {
    if (!Array.isArray(updates) || updates.length > 8) problems.push('updateUrls 必须是数组且最多 8 项');
    else {
      for (const url of updates) {
        if (typeof url !== 'string' || !/^https:\/\//.test(url)) problems.push('updateUrls 只能是 HTTPS 地址：' + url);
      }
    }
  }

  if (!code || !code.trim()) problems.push('source.js 为空');
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE) problems.push('code 超过 2 MiB');
  if (/^\s*(?:import|export)\s/m.test(code)) problems.push('成品代码不能含 ESM import/export');
  if (/\bimport\s*\(/.test(code)) problems.push('成品代码不能含动态 import()');
  if (/\brequire\s*\(/.test(code)) problems.push('插件不能使用 require()');

  if (!/module\.exports\s*=/.test(code)) problems.push('source.js 必须用 module.exports 导出方法对象');

  return problems;
}

const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
const code = await readFile(resolve(root, 'source.js'), 'utf8');

const problems = checkPackage(manifest, code);
if (problems.length) {
  console.error('校验未通过：');
  for (const problem of problems) console.error('  - ' + problem);
  process.exit(1);
}

const sha256 = createHash('sha256').update(code, 'utf8').digest('hex');
console.log('校验通过：' + manifest.id + ' v' + manifest.version + '，代码 ' + Buffer.byteLength(code, 'utf8') + ' 字节');
console.log('code sha256 = ' + sha256);

if (process.argv.includes('--check')) process.exit(0);

// 与官方 pack-source.mjs 一致：updateUrls 属于包顶层，不写进 manifest。
const { updateUrls, $schema, ...meta } = manifest;

const packaged = {
  schemaVersion: 1,
  manifest: {
    ...meta,
    runtime: { kind: 'quickjs', entry: 'inline' }
  },
  code: code,
  updateUrls: Array.isArray(updateUrls) ? updateUrls : []
};

const outDir = resolve(root, 'release');
await mkdir(outDir, { recursive: true });
const payload = JSON.stringify(packaged) + '\n';

const versionedFile = resolve(outDir, manifest.id + '-v' + manifest.version + '.json');
await writeFile(versionedFile, payload);
console.log('已输出：' + versionedFile);

// 固定地址的「最新包」：manifest.updateUrls 指向它，升级时 URL 不用改。
const latestFile = resolve(outDir, manifest.id + '.json');
await writeFile(latestFile, payload);
console.log('已输出：' + latestFile);
