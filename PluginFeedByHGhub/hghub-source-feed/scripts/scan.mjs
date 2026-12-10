import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 从只读上游（../hghub-hongguo-plugins）抽取每个源的元数据，生成统一清单 registry.json。
// 只读，不修改上游任何文件。

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const upstream = resolve(root, '..', 'hghub-hongguo-plugins');

const catalog = JSON.parse(await readFile(resolve(upstream, 'src/catalog.json'), 'utf8'));

// 找出 `export const meta = {` 后面的对象字面量，按括号配对截取（跳过字符串和注释）。
function extractMetaLiteral(code) {
  const marker = code.search(/export\s+const\s+meta\s*=\s*\{/);
  if (marker < 0) return null;
  const start = code.indexOf('{', marker);
  let depth = 0;
  let i = start;
  let quote = '';
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (quote) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') { const nl = code.indexOf('\n', i); i = nl < 0 ? code.length : nl + 1; continue; }
    if (ch === '/' && next === '*') { const end = code.indexOf('*/', i + 2); i = end < 0 ? code.length : end + 2; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; i += 1; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(start, i + 1);
    }
    i += 1;
  }
  return null;
}

// 靠源码特征判断能否直接过 HGhubX（宿主能力缺口），仅用于提示，不改代码。
function detectBlockers(code) {
  const rules = [
    [/\bcenc\b/i, 'CENC 加密，需要宿主解密能力'],
    [/localStorage/i, '依赖 WebView 登录态'],
    [/webview/i, '依赖 WebView'],
    [/['"]external['"]|external:\s*true/, '依赖外链播放器'],
    [/responseType:\s*['"]arrayBuffer['"]/, '依赖二进制响应'],
    [/\btransform:\s*\{/, '依赖插件侧封面解密']
  ];
  return rules.filter(([re]) => re.test(code)).map(([, reason]) => reason);
}

const sources = [];
const ASSET_HOST = /^(pic|img|image|cdn|static|assets|media|v|s)\./i;

function hostsOf(code) {
  const found = new Set();
  const re = /https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})/gi;
  let m;
  while ((m = re.exec(code)) !== null) {
    const host = m[1].toLowerCase();
    if (ASSET_HOST.test(host)) continue;
    found.add(host);
  }
  return Array.from(found).slice(0, 8);
}

for (const entry of catalog.plugins) {
  const code = await readFile(resolve(upstream, entry.file), 'utf8');
  const literal = extractMetaLiteral(code);
  if (!literal) throw new Error('无法解析 meta：' + entry.file);
  const meta = new Function('return (' + literal + ')')();
  const domains = Array.isArray(meta.linkDomains) ? meta.linkDomains : [];
  const hosts = domains.length ? domains : hostsOf(code);

  sources.push({
    id: entry.id,
    name: meta.name || entry.name,
    version: meta.version || catalog.version,
    description: meta.description || '',
    mature: meta.mature === true,
    protocol: meta.protocol,
    kind: meta.kind,
    homepage: meta.homepage,
    domains: hosts,
    file: entry.file,
    dist: entry.dist,
    special: entry.special || null,
    hghubxBlockers: detectBlockers(code)
  });
  console.log(`扫描 ${entry.id} · ${meta.name} · 域名 ${sources[sources.length - 1].domains.length}`);
}

const registry = {
  version: catalog.version,
  upstream: 'hghub-hongguo-plugins',
  count: sources.length,
  sources
};

await writeFile(resolve(root, 'registry.json'), JSON.stringify(registry, null, 2) + '\n');
console.log(`已生成 registry.json：${sources.length} 个源，版本 ${catalog.version}`);
