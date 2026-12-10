import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// 真沙箱校验：把包丢进一个只有 ECMAScript 内建对象的 vm 上下文里跑。
// 这一点很关键——vm 上下文里没有 URL / TextEncoder / fetch / crypto，
// 和 HGhubX 的 QuickJS 环境更接近；Node 直接 eval 会让这些全局对象蒙混过关。
//
// 用法：node scripts/sandbox-check.mjs [包名过滤]

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = resolve(root, 'release/hghubx');
const filter = process.argv[2] || '';

function makeHost() {
  const store = new Map();
  return {
    // HGhubX 的 host.fetch 是**同步**返回响应对象的，这里用 curl 复刻同步语义。
    // 用异步 fetch 冒充会掩盖真实差异：原生 v1 源直接读返回值，异步对象会让它拿到 Promise。
    fetch: request => {
      const args = ['-sS', '-L', '--max-time', '20', '-X', request.method || 'GET'];
      for (const [key, value] of Object.entries(request.headers || {})) {
        args.push('-H', `${key}: ${value}`);
      }
      if (request.body) args.push('--data-binary', request.body);
      args.push('-w', '\n@@META@@%{http_code}|%{url_effective}');
      args.push('--', request.url);
      let raw;
      try {
        raw = execFileSync('curl', args, { maxBuffer: 64 * 1024 * 1024 });
      } catch (error) {
        return { ok: false, status: 0, url: request.url, headers: {}, text: '', bodyBase64: '' };
      }
      const text = raw.toString('utf8');
      const at = text.lastIndexOf('\n@@META@@');
      const body = at === -1 ? text : text.slice(0, at);
      const meta = at === -1 ? '0|' : text.slice(at + 9);
      const [statusText, finalUrl] = meta.split('|');
      const status = Number(statusText) || 0;
      return {
        ok: status >= 200 && status < 400,
        status,
        url: finalUrl || request.url,
        headers: {},
        text: body,
        bodyBase64: Buffer.from(body, 'utf8').toString('base64')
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

function loadInSandbox(code) {
  const module = { exports: {} };
  const context = vm.createContext({ host: makeHost(), module, exports: module.exports });
  vm.runInContext(code, context, { timeout: 10000 });
  return module.exports;
}

const files = (await readdir(pkgDir)).filter(f => f.endsWith('.json') && f !== 'build-report.json' && (!filter || f.includes(filter)));
let pass = 0;
const failures = [];

for (const file of files) {
  const pkg = JSON.parse(await readFile(resolve(pkgDir, file), 'utf8'));
  const name = pkg.manifest.name;
  try {
    const api = loadInSandbox(pkg.code);
    if (typeof api.home !== 'function') throw new Error('没有导出 home');

    const home = await api.home({ page: 1, size: 12 });
    if (!home.items || !home.items.length) throw new Error('首页没有条目');

    const detail = await api.detail({ id: home.items[0].id });
    if (!detail || !Array.isArray(detail.episodes) || !detail.episodes.length) throw new Error('详情没有剧集');

    const play = await api.playback({ id: home.items[0].id, ep: detail.episodes[0].ep_num });
    if (!play || !play.video_url) throw new Error('播放地址为空');

    const search = await api.search({ q: String(home.items[0].title).slice(0, 2), page: 1, size: 6 });
    if (!Array.isArray(search.items)) throw new Error('搜索返回结构异常');

    pass++;
    console.log(`✓ ${name}：沙箱内 首页 ${home.items.length} / 剧集 ${detail.episodes.length} / 播放 OK`);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    failures.push({ name, message });
    console.log(`✗ ${name}：${message}`);
  }
}

console.log(`\n沙箱通过 ${pass} / ${files.length}`);
if (failures.length) {
  for (const item of failures) console.log(`  - ${item.name}: ${item.message}`);
  process.exitCode = 1;
}
