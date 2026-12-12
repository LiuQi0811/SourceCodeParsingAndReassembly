/**
 * 端到端冒烟：真浏览器把两端的主链路各走一遍。
 *
 * 它不进门禁（`npm test` 只跑 packages），因为是「真开浏览器、真连假后端」的慢测试：
 * 需要三个进程同时在跑（mock 8099 + Vue 5180 + React 5190），且本机要装 Edge 或 Chrome。
 * 用法：先 `npm run mock:api` / `npm run dev:vue` / `npm run dev:react`，再 `npm run smoke`。
 */
import { chromium } from 'playwright';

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

/** 配了 VITE_API_BASE 就要登录：进受保护页会被踢到 /login，用演示账号登进去 */
async function login(page, base) {
  await page.goto(`${base}/customers?pageSize=20`, { waitUntil: 'networkidle' });
  if (!page.url().includes('/login')) return false;
  const inputs = page.locator('input');
  await inputs.nth(0).fill(ACCOUNT.user);
  await inputs.nth(1).fill(ACCOUNT.pass);
  await page.getByRole('button', { name: /登录/ }).click();
  await page.waitForTimeout(900);
  await page.goto(`${base}/customers?pageSize=20`, { waitUntil: 'networkidle' });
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

  await page.goto(`${VUE}/tickets?keyword=T-1&pageSize=20`, { waitUntil: 'networkidle' });
  const hits = await page.locator('tbody tr').count();
  check('Vue 编号进搜索：keyword=T-1', hits === 6, `${hits} 条`);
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
