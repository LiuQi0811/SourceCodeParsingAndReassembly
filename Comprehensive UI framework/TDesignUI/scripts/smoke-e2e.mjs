/**
 * 端到端冒烟：真浏览器把两端的主链路各走一遍。
 *
 * 它不进门禁（`npm test` 只跑 packages），因为是「真开浏览器、真连假后端」的慢测试：
 * 需要三个进程同时在跑（mock 8099 + Vue 5180 + React 5190），且本机要装 Edge 或 Chrome。
 * 用法：先 `npm run mock:api` / `npm run dev:vue` / `npm run dev:react`，再 `npm run smoke`。
 */
import { chromium } from 'playwright';

/* page.evaluate 的入参会被序列化到浏览器里执行：这几个名字在那边是全局 */
/* global document, getComputedStyle, innerWidth, innerHeight */

const VUE = process.env.SMOKE_VUE_URL ?? 'http://localhost:5180';
const REACT = process.env.SMOKE_REACT_URL ?? 'http://localhost:5190';
const API = process.env.SMOKE_API_URL ?? 'http://localhost:8099/api';
const ONLY = process.env.SMOKE_ONLY ?? '';
const ACCOUNT = { user: 'admin', pass: 'admin' };

const results = [];
let failed = 0;

function check(name, ok, detail = '') {
  results.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —— ${detail}` : ''}`);
}

/** 先找本机装的 Edge / Chrome，都没有再退回 playwright 自带的 chromium（需要先 `npx playwright install`） */
async function launchBrowser() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      const browser = await chromium.launch({ channel, headless: true });
      return { browser, channel };
    } catch {
      // 这个通道没装，试下一个
    }
  }
  const browser = await chromium.launch({ headless: true });
  return { browser, channel: 'chromium' };
}

/**
 * 首访要先现编译几百个模块，等 networkidle 很容易在冷启动时超时；
 * 改成「等到页面真的画出目标元素」，慢一点但稳定。
 */
async function openPage(page, url, selector = 'tbody tr') {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator(selector).first().waitFor({ timeout: 60000 });
}

/** 配了 VITE_API_BASE 就要登录：进受保护页会被踢到 /login，用演示账号登进去 */
async function login(page, base) {
  await openPage(page, `${base}/customers?pageSize=20`, 'input, tbody tr');
  if (!page.url().includes('/login')) return false;
  const inputs = page.locator('input');
  await inputs.nth(0).fill(ACCOUNT.user);
  await inputs.nth(1).fill(ACCOUNT.pass);
  await page.getByRole('button', { name: /登录/ }).click();
  await page.waitForTimeout(900);
  await openPage(page, `${base}/customers?pageSize=20`);
  return true;
}

/** 删 C-1001：种子里它被 5 个工单引用，一定删不掉，正好用来验「删不掉 + 去处」这条链路 */
async function deleteReferencedCustomer(page) {
  const row = page.locator('tbody tr', { hasText: 'C-1001' }).first();
  await row.getByRole('button', { name: '删除' }).click();
  await page.locator('.t-popconfirm').getByRole('button', { name: '确定' }).click();
  await page.waitForTimeout(1000);
}

async function readErrorLinks(page) {
  const links = await page
    .locator('.tds-alert-link')
    .evaluateAll((els) => els.map((a) => [a.textContent.trim(), a.getAttribute('href')]));
  return links;
}

/** 日期面板：弹层里点开日期框，看面板在不在视口内、点一格有没有写回输入框 */
async function datePanelChecks(page, label, base) {
  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.getByRole('button', { name: '新建工单' }).click();
  await page.waitForTimeout(500);

  const input = page.locator('.t-dialog .t-date-picker input').first();
  const placeholder = await input.getAttribute('placeholder');
  check(`${label} 日期框有占位文案`, placeholder === '请选择日期', String(placeholder));

  await input.scrollIntoViewIfNeeded();
  await input.click();
  await page.waitForTimeout(500);

  const panel = await page.evaluate(() => {
    const node = [...document.querySelectorAll('[class*="date-picker__panel"]')].find(
      (n) => n.getBoundingClientRect().height > 0,
    );
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return {
      y: Math.round(rect.y),
      bottom: Math.round(rect.bottom),
      right: Math.round(rect.right),
      opacity: getComputedStyle(node).opacity,
      vw: innerWidth,
      vh: innerHeight,
    };
  });
  check(
    `${label} 日期面板在视口内、不是透明壳`,
    Boolean(panel) &&
      panel.opacity === '1' &&
      panel.y >= 0 &&
      panel.bottom <= panel.vh &&
      panel.right <= panel.vw,
    JSON.stringify(panel),
  );

  await page.locator('.t-date-picker__cell', { hasText: /^15$/ }).first().click();
  await page.waitForTimeout(400);
  const value = await input.inputValue();
  check(`${label} 点日期格写回输入框`, /-15$/.test(value), value);
  await page.keyboard.press('Escape');
}

/**
 * 语言开关：壳上的「中文 / English」按钮。
 * 起始语言跟着 `navigator.language` 走（playwright 的 Edge 多半是 en-US），
 * 所以先把 localStorage 定死成 zh-CN 再 reload，从同一个起点看它怎么变。
 */
async function localeChecks(page, label, base) {
  await openPage(page, `${base}/customers?pageSize=20`);
  await page.evaluate(() => localStorage.setItem('tds-locale', 'zh-CN'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });

  const zhSwitch = await page.getByRole('button', { name: '中文' }).count();
  const zhLogout = await page.getByRole('button', { name: '退出登录' }).count();
  check(
    `${label} 壳上有语言开关、中文文案是默认`,
    zhSwitch === 1 && zhLogout === 1,
    `语言 ${zhSwitch} / 退出 ${zhLogout}`,
  );

  await page.getByRole('button', { name: '中文' }).click();
  await page.waitForTimeout(400);
  const enSwitch = await page.getByRole('button', { name: 'English' }).count();
  const enLogout = await page.getByRole('button', { name: 'Log out' }).count();
  check(
    `${label} 切到英文：语言按钮与壳文案一起换`,
    enSwitch === 1 && enLogout === 1,
    `语言 ${enSwitch} / 退出 ${enLogout}`,
  );

  const stored = await page.evaluate(() => localStorage.getItem('tds-locale'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  const stillEn = await page.getByRole('button', { name: 'Log out' }).count();
  check(
    `${label} 刷新后还是英文（落盘生效）`,
    stored === 'en-US' && stillEn === 1,
    `${stored} / 退出 ${stillEn}`,
  );

  // 收尾：切回中文并清掉键，别把状态留给后面的断言
  await page.getByRole('button', { name: 'English' }).click();
  await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.removeItem('tds-locale'));
}

async function runVue(browser) {
  const page = await browser.newPage();
  const loggedIn = await login(page, VUE);
  check(
    `Vue 登录（${ACCOUNT.user}）`,
    (await page.locator('tbody tr').count()) === 6,
    `列表 ${await page.locator('tbody tr').count()} 行`,
  );
  if (!loggedIn) check('Vue 走的是登录页', false, '没被踢到 /login，检查 VITE_API_BASE');

  await deleteReferencedCustomer(page);
  const links = await readErrorLinks(page);
  check('Vue 删被引用的客户：横幅给出处', links.length === 5, `${links.length} 条`);
  check('Vue 去处指向详情页', links[0]?.[1] === '/tickets/T-1', JSON.stringify(links[0]));

  await page.locator('.tds-alert-link').first().click();
  await page.waitForTimeout(900);
  check('Vue 点去处落到工单详情', page.url().endsWith('/tickets/T-1'), page.url());
  check('Vue 详情页渲染', (await page.locator('h1').first().innerText()) === '工单详情');

  await openPage(page, `${VUE}/tickets?keyword=T-1&pageSize=20`);
  const hits = await page.locator('tbody tr').count();
  check('Vue 编号进搜索：keyword=T-1', hits === 6, `${hits} 条`);

  await datePanelChecks(page, 'Vue', VUE);
  await localeChecks(page, 'Vue', VUE);
  await page.close();
}

async function runReact(browser) {
  const page = await browser.newPage();
  const loggedIn = await login(page, REACT);
  check(`React 登录（${ACCOUNT.user}）`, (await page.locator('tbody tr').count()) === 6);
  if (!loggedIn) check('React 走的是登录页', false, '没被踢到 /login，检查 VITE_API_BASE');

  await deleteReferencedCustomer(page);
  const links = await readErrorLinks(page);
  check('React 删被引用的客户：横幅给出处', links.length === 5, `${links.length} 条`);

  await page.locator('.tds-alert-link').first().click();
  await page.waitForTimeout(900);
  check('React 点去处落到工单详情', page.url().endsWith('/tickets/T-1'), page.url());
  check('React 详情页渲染', (await page.locator('h1').first().innerText()) === '工单详情');

  await datePanelChecks(page, 'React', REACT);
  await localeChecks(page, 'React', REACT);
  await page.close();
}

async function main() {
  const seed = await fetch(`${API}/customers`, {
    headers: { Authorization: 'Bearer mock-u-admin' },
  })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  if (seed?.total !== 6) {
    console.error(
      `假后端不是种子状态（customers.total=${seed?.total ?? '拿不到'}），先重启 \`npm run mock:api\` 再跑`,
    );
    process.exit(2);
  }

  const { browser, channel } = await launchBrowser();
  console.log(`浏览器：${channel}\n`);
  try {
    if (ONLY !== 'react') await runVue(browser);
    if (ONLY !== 'vue') await runReact(browser);
  } finally {
    await browser.close();
  }

  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('冒烟脚本自己挂了：', error);
  process.exit(3);
});
