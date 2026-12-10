import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// 垫片里的 md5/sha/选择器都是手写的，必须对着 Node 的 crypto 校准，
// 否则线上表现就是「包能导入、请求签名全错」。

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const libSource = await readFile(resolve(root, 'hghubx/runtime/hpp-lib.js'), 'utf8');
const lib = new Function(libSource + '\nreturn __HPP_LIB__;')();

const enc = text => new Uint8Array(Buffer.from(text, 'utf8'));
const hex = bytes => Buffer.from(bytes).toString('hex');

test('md5 与 Node crypto 一致', () => {
  for (const sample of ['', 'a', 'abc', '短剧标题-中文', 'x'.repeat(1000)]) {
    const expected = createHash('md5').update(Buffer.from(sample, 'utf8')).digest('hex');
    assert.equal(hex(lib.md5(enc(sample))), expected);
  }
});

test('sha256 与 Node crypto 一致', () => {
  for (const sample of ['', 'a', 'abc', '咖啡续命', 'y'.repeat(777)]) {
    const expected = createHash('sha256').update(Buffer.from(sample, 'utf8')).digest('hex');
    assert.equal(hex(lib.sha256(enc(sample))), expected);
  }
});

test('sha1 与 Node crypto 一致', () => {
  for (const sample of ['', 'abc', '中文测试']) {
    const expected = createHash('sha1').update(Buffer.from(sample, 'utf8')).digest('hex');
    assert.equal(hex(lib.sha1(enc(sample))), expected);
  }
});

test('hmac-sha256 与 Node crypto 一致', () => {
  const expected = createHmac('sha256', 'secret-key').update('payload').digest('hex');
  assert.equal(hex(lib.hmacSha256(enc('secret-key'), enc('payload'))), expected);
});

test('digest 按名称分发', () => {
  assert.equal(hex(lib.digest('MD5', enc('abc'))), createHash('md5').update('abc').digest('hex'));
  assert.equal(hex(lib.digest('sha256', enc('abc'))), createHash('sha256').update('abc').digest('hex'));
  assert.throws(() => lib.digest('crc32', enc('abc')));
});

test('html.parse 支持上游用到的选择器形态', () => {
  const html = `
    <div id="MainContent_header_nav"><a class="page-number">1</a><a class="page-number">2</a></div>
    <ul class="myui-vodlist"><li><a class="myui-vodlist__thumb" title="片名A" href="/v/1"><img src="//img/a.jpg"></a></li>
    <li><a title="片名B" href="/v/2"><img data-src="//img/b.jpg"></a></li></ul>
    <div class="virow"><div class="NTMitem"><a title="片名C">x</a></div></div>
    <h1> 详情 &amp; 标题 </h1>
    <video><source src="https://cdn/x.m3u8"></video>
    <script>var a = "<div>不该被解析</div>";</script>
  `;
  const doc = lib.parseHtml(html);

  assert.equal(doc.select('.page-number').length, 2);
  assert.equal(doc.select('.myui-vodlist > li').length, 2);
  assert.equal(doc.select('.virow > .NTMitem').length, 1);
  assert.equal(doc.first('h1').text(), '详情 & 标题');
  assert.equal(doc.first('video source').attr('src'), 'https://cdn/x.m3u8');
  assert.equal(doc.first('.myui-vodlist li a').attr('title'), '片名A');
  assert.equal(doc.first('img').attr('data-src'), null);
  assert.equal(doc.select('img')[1].attr('data-src'), '//img/b.jpg');
  assert.equal(doc.select('div').length > 0, true);
  // script 内容里的尖括号不能污染树
  assert.equal(doc.select('script div').length, 0);
});

test('html.parse 处理自闭合标签与缺失闭合', () => {
  const doc = lib.parseHtml('<div><img src="a"><br><p>段落</p><span>尾巴');
  assert.equal(doc.select('div img').length, 1);
  assert.equal(doc.first('p').text(), '段落');
  assert.equal(doc.first('span').text(), '尾巴');
});
