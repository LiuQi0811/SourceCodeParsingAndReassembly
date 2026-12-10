import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let built = false;
async function build() {
  if (built) return;
  await run(process.execPath, [resolve(root, 'scripts/build.mjs')], { cwd: root });
  built = true;
}

test('HGhub 清单：条目数与 registry 一致，URL 为绝对 HTTPS', async () => {
  await build();
  const registry = JSON.parse(await readFile(resolve(root, 'registry.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(resolve(root, 'release/hghub/manifest.json'), 'utf8'));

  assert.equal(manifest.plugins.length, registry.count);
  assert.equal(manifest.plugins.length, 40);
  for (const plugin of manifest.plugins) {
    assert.match(plugin.url, /^https:\/\/.+\.js$/);
    assert.ok(plugin.id && plugin.name && plugin.version);
  }
});

test('HGhub 插件文件：数量一致且每个都自包含', async () => {
  await build();
  const registry = JSON.parse(await readFile(resolve(root, 'registry.json'), 'utf8'));
  const files = await readdir(resolve(root, 'release/hghub/plugins'));
  assert.equal(files.length, registry.count);

  for (const file of files) {
    const code = await readFile(resolve(root, 'release/hghub/plugins', file), 'utf8');
    assert.ok(!/^\s*import\s/m.test(code), file + ' 残留 ESM import');
    assert.ok(code.includes('export const meta') || code.includes('export default'), file + ' 缺少插件导出');
    assert.ok(Buffer.byteLength(code) <= 2 * 1024 * 1024, file + ' 超过 2 MiB');
  }
});

test('HGhubX 源包：每个都能解析且入口为 inline', async () => {
  await build();
  const index = JSON.parse(await readFile(resolve(root, 'release/index.json'), 'utf8'));
  assert.ok(index.hghubx.count >= 1);

  for (const item of index.hghubx.sources) {
    const file = resolve(root, 'release/hghubx', item.id + '-v' + item.version + '.json');
    const pkg = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(pkg.schemaVersion, 1);
    assert.equal(pkg.manifest.id, item.id);
    assert.equal(pkg.manifest.runtime.entry, 'inline');
    assert.ok(pkg.code.length > 100);
    assert.equal(item.deepLink, 'hghubx://import?url=' + encodeURIComponent(item.packageUrl));
  }
});

test('入口页：注入了数据且没有未替换的占位符', async () => {
  await build();
  const html = await readFile(resolve(root, 'release/index.html'), 'utf8');
  assert.ok(!html.includes('__DATA__'));
  assert.ok(!html.includes('__MANIFEST_URL__'));
  assert.ok(html.includes('hghub/manifest.json'));
});
