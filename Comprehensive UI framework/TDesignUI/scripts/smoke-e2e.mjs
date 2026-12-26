/**
 * 端到端冒烟：真浏览器把两端的主链路各走一遍。
 *
 * 它不进门禁（`npm test` 只跑 packages），因为是「真开浏览器、真连假后端」的慢测试：
 * 需要三个进程同时在跑（mock 8099 + Vue 5180 + React 5190），且本机要装 Edge 或 Chrome。
 * 用法：先 `npm run mock:api` / `npm run dev:vue` / `npm run dev:react`，再 `npm run smoke`。
 */
import fs from 'node:fs';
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
  // 登录页文案可能已经是英文（本机存过 en-US，或 CI 的浏览器语言就是 en），两种都认
  await page.getByRole('button', { name: /登录|Sign in/ }).click();
  await page.waitForTimeout(900);
  await openPage(page, `${base}/customers?pageSize=20`);
  return true;
}

/** 删 C-1001：种子里它被 5 个工单引用，一定删不掉，正好用来验「删不掉 + 去处」这条链路 */
async function deleteReferencedCustomer(page) {
  const row = page.locator('tbody tr', { hasText: 'C-1001' }).first();
  // 两端都认：起点被账号偏好拽成英文时，这一步也不该先挂（那不是它要验的东西）
  await row.getByRole('button', { name: /^(删除|Delete)$/ }).click();
  await page
    .locator('.t-popconfirm')
    .getByRole('button', { name: /^(确定|OK)$/ })
    .click();
  await page.waitForTimeout(1000);
}

async function readErrorLinks(page) {
  const links = await page
    .locator('.tds-alert-link')
    .evaluateAll((els) => els.map((a) => [a.textContent.trim(), a.getAttribute('href')]));
  return links;
}

/**
 * 反向区：客户详情页下面的「该客户的工单」。
 * 验四件事：只取前两条、点一行能到那条工单、点「看全部」带着客户上下文回列表、
 * 回到列表后那一行上下文说得清「你在看哪家」—— 这是关联双向打通的另一半。
 */
async function reverseChecks(page, label, base) {
  await openPage(page, `${base}/customers/C-1001`, '.tds-related');
  // 卡壳先到、行后到（React 得等一次请求）：先等第一行出来，再数
  await page.waitForSelector('.tds-related-row', { timeout: 15000 }).catch(() => null);
  const title = await page.locator('.tds-related-title').first().innerText();
  check(`${label} 反向区标题`, title === '该客户的工单', title);
  const rows = await page.locator('.tds-related-row').count();
  check(`${label} 反向区只取前 2 条`, rows === 2, `${rows} 行`);
  const tags = await page.locator('.tds-related .tds-pill').allInnerTexts();
  check(`${label} 反向区带状态胶囊`, tags.join(',') === '处理中,待处理', tags.join(','));
  const more = await page.locator('.tds-related-more').innerText();
  check(`${label} 反向区给出「看全部 3 条」`, more === '看全部 3 条', more);

  // 这一块长在字段卡下面，宽度与左缘必须跟上面那张卡一致，否则一眼就看出是两块拼的
  const aligned = await page.evaluate(() => {
    const card = document.querySelector('.tds-detail-sections')?.getBoundingClientRect();
    const related = document.querySelector('.tds-related')?.getBoundingClientRect();
    if (!card || !related) return null;
    return (
      Math.round(card.left) === Math.round(related.left) &&
      Math.round(card.width) === Math.round(related.width)
    );
  });
  check(`${label} 反向区与字段卡同宽同左缘`, aligned === true, String(aligned));

  await page.locator('.tds-related-row').first().click();
  await page.waitForTimeout(800);
  check(`${label} 点反向区一行落到工单详情`, page.url().endsWith('/tickets/T-1'), page.url());

  await openPage(page, `${base}/customers/C-1001`, '.tds-related');
  await page.locator('.tds-related-more').click();
  await page.waitForTimeout(900);
  const url = new URL(page.url());
  check(
    `${label} 看全部带上客户上下文`,
    url.pathname === '/tickets' && url.searchParams.get('customerId') === 'C-1001',
    page.url(),
  );
  const scope = await page.locator('.tds-scope').innerText();
  check(
    `${label} 列表页认这个上下文`,
    scope.includes('徐州云仓供应链有限公司') && scope.includes('看全部工单'),
    scope.replace(/\n/g, ' / '),
  );
  const listRows = await page.locator('tbody tr').count();
  check(`${label} 上下文只筛出 3 条`, listRows === 3, `${listRows} 行`);
}

/**
 * 逾期可筛：查询条上多一格「不限 / 只看逾期」，筛的是「截止日早于今天且还没做完」。
 * 断两件事：筛出来的日期确实都早于今天；这一格能原样进出链接（刷新、分享都不丢）。
 */
async function overdueChecks(page, label, base) {
  await openPage(page, `${base}/tickets?pageSize=20`);
  const allRows = await page.locator('tbody tr').count();
  check(`${label} 逾期前是全部工单`, allRows === 14, `${allRows} 行`);

  await page.getByText('只看逾期', { exact: true }).first().click();
  await page.waitForTimeout(900);
  const url = new URL(page.url());
  check(`${label} 逾期筛选写进链接`, url.searchParams.get('overdue') === '1', url.search);

  // 顺着表头找到「截止日期」那一列，逐行比今天：筛出来的一个都不许在今天或以后
  const verdict = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('thead th')].map((th) => th.innerText.trim());
    const index = heads.findIndex((text) => text.includes('截止'));
    const pad = (value) => String(value).padStart(2, '0');
    const now = new Date();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const dates = [...document.querySelectorAll('tbody tr')].map(
      (row) => row.children[index]?.innerText.trim() ?? '',
    );
    return { index, today, dates };
  });
  const late = verdict.dates.filter((date) => date !== '' && date < verdict.today).length;
  check(
    `${label} 逾期筛出来的都早于今天`,
    verdict.index >= 0 && verdict.dates.length > 0 && late === verdict.dates.length,
    `${late}/${verdict.dates.length} 早于 ${verdict.today}`,
  );
  check(
    `${label} 逾期确实筛掉了一部分`,
    verdict.dates.length < allRows,
    `${verdict.dates.length} / ${allRows}`,
  );

  // 直接带链接进来：行数得跟点出来的那一份一致，否则「分享一条链接」就不可信
  await openPage(page, `${base}/tickets?overdue=1&pageSize=20`);
  const again = await page.locator('tbody tr').count();
  check(`${label} 逾期链接往返行数一致`, again === verdict.dates.length, `${again} 行`);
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

/** 导航栏五项：中文一套、英文一套，缺一项就是字典里少了 nav.<key> */
async function navTexts(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.tds-app-shell a.tds-link, nav a.tds-link')].map((a) =>
      a.textContent.trim(),
    ),
  );
}

/** 账号里那份语言偏好：直接从 localStorage 拿 token 打接口，别信界面自己的说法 */
async function remoteLocale(page) {
  return page.evaluate(
    async ({ api }) => {
      const raw = localStorage.getItem('tds-auth');
      let token;
      try {
        const parsed = JSON.parse(raw ?? '{}');
        token = parsed.token ?? parsed.value?.token ?? '';
      } catch {
        token = '';
      }
      const res = await fetch(`${api}/me/preferences/tds-locale`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return { status: res.status, body: await res.text() };
    },
    { api: API },
  );
}

/** 弹层里的日期占位与保存/取消按钮 —— 两端共用同一个 FormSection，问法一样 */
async function dialogChecks(page, label, lang) {
  const zh = lang === 'zh';
  await page.getByRole('button', { name: zh ? '新建工单' : 'New ticket' }).click();
  const dialog = page.locator('.t-dialog:visible').first();
  await dialog.waitFor({ timeout: 20000 });

  const title = await dialog.getByText(zh ? '新建工单' : 'New ticket', { exact: true }).count();
  const field = await dialog.getByText(zh ? '工单标题' : 'Ticket title', { exact: true }).count();
  const dateHint = await dialog
    .locator('input[placeholder="' + (zh ? '请选择日期' : 'Pick a date') + '"]')
    .count();
  const save = await dialog
    .getByRole('button', { name: zh ? '保存' : 'Save', exact: true })
    .count();
  const cancel = await dialog
    .getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true })
    .count();
  check(
    `${label} ${zh ? '中文' : '英文'}弹层：标题 / 字段名 / 日期占位 / 保存取消`,
    title === 1 && field === 1 && dateHint === 1 && save === 1 && cancel === 1,
    `${title}/${field}/${dateHint}/${save}/${cancel}`,
  );

  await dialog.getByRole('button', { name: zh ? '保存' : 'Save', exact: true }).click();
  await page.waitForTimeout(500);
  const message = zh ? '工单标题不能为空' : 'Ticket title is required';
  const hits = await dialog.getByText(message, { exact: false }).count();
  check(`${label} ${zh ? '中文' : '英文'}校验消息`, hits >= 1, message);

  await dialog.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
  await page.waitForTimeout(400);
}

/**
 * 写操作的回执：保存成功要在底部出声音，3 秒后自己退场。
 * 只测保存不测删除 —— 删除会动种子行数，后面对 total 的断言就全得跟着改。
 */
async function toastChecks(page, label, base) {
  await openPage(page, `${base}/tickets?pageSize=20`);
  const row = page.locator('tbody tr').first();
  await row.getByRole('button', { name: /^(修改|Edit)$/ }).click();
  const dialog = page.locator('.t-dialog:visible').first();
  await dialog.waitFor({ timeout: 20000 });
  // 标题写成固定的一句：连跑几轮也不会越接越长
  await dialog.locator('input').first().fill('冒烟：保存回执');
  await dialog.getByRole('button', { name: /^(保存|Save)$/ }).click();
  await page.waitForTimeout(700);
  const text = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 保存成功出回执`, /已保存|Saved/.test(text), text || '没有 toast');
  // TTL：等它自己走，别一直堆在屏幕底部
  await page.waitForTimeout(3200);
  const left = await page.locator('.tds-toast').count();
  check(`${label} 回执 3 秒后退场`, left === 0, `还剩 ${left} 条`);
}

/**
 * 双语文案与账号同步：第三到第九刀搬进字典的东西，在这里各留一条回归断言。
 * 起点先钉中文（浏览器语言不可控），再靠点按钮切，最后用「清空本机 + 重登」验账号同步。
 */
async function i18nChecks(page, label, base) {
  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.evaluate(() => localStorage.setItem('tds-locale', 'zh-CN'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });

  const zhNav = await navTexts(page);
  check(
    `${label} 中文导航五项`,
    ['首页', '应用列表', '新建应用', '客户', '工单'].every((t) => zhNav.includes(t)),
    zhNav.join(' | '),
  );

  const zhHeader = await page.getByRole('columnheader', { name: '工单标题' }).count();
  // 概览数字是补间滚上去的：等它落到终值再数，别在读到的半路上判失败
  const zhStat = await page
    .getByText('14 个工单', { exact: false })
    .first()
    .waitFor({ timeout: 5000 })
    .then(
      () => 1,
      () => 0,
    );
  const zhFilter = await page.getByText('全部优先级', { exact: false }).count();
  const zhEdit = await page.getByRole('button', { name: '修改' }).count();
  check(
    `${label} 中文：表头 / 统计 / 筛选 / 行内按钮`,
    zhHeader === 1 && zhStat >= 1 && zhFilter >= 1 && zhEdit >= 14,
    `${zhHeader}/${zhStat}/${zhFilter}/${zhEdit}`,
  );

  const zhToolbar = await Promise.all(
    ['概览', '筛选', '重置条件', '新建工单', '导出 CSV', '存为视图'].map(
      async (t) => await page.getByText(t, { exact: true }).count(),
    ),
  );
  check(
    `${label} 中文：区块标题与工具栏`,
    zhToolbar.every((n) => n >= 1),
    zhToolbar.join('/'),
  );

  const zhPager = await page.getByText('第 1 / 1 页，共 14 条', { exact: false }).count();
  const zhColumns = await page.getByText('列设置 · 13/13', { exact: false }).count();
  const zhOps = await page.getByRole('columnheader', { name: '操作' }).count();
  check(
    `${label} 中文 ui-kit 文案：分页脚注 / 列设置 / 操作列`,
    zhPager >= 1 && zhColumns >= 1 && zhOps >= 1,
    `${zhPager}/${zhColumns}/${zhOps}`,
  );

  // 概览条不再报「匹配结果 N」：远端模式下它就是筛选后的总数，和后一块「共 N 个」是同一个数字
  const zhMatchedIdle = await page.getByText('匹配结果', { exact: false }).count();
  check(`${label} 中文概览条：不报重复的「匹配结果」`, zhMatchedIdle === 0, `${zhMatchedIdle}`);

  // TDesign 的复选框点击会被内部 span 拦住，直接点外壳并忽略命中检测
  const rowBox = page.locator('tbody tr').first().locator('.t-checkbox').first();
  await rowBox.scrollIntoViewIfNeeded();
  await rowBox.click({ force: true });
  await page.waitForTimeout(300);
  const zhSelected = await page.getByText('已选 1 条', { exact: false }).count();
  check(`${label} 中文批量栏：已选 1 条`, zhSelected >= 1, `${zhSelected}`);
  await rowBox.click({ force: true });
  await page.waitForTimeout(300);

  await dialogChecks(page, label, 'zh');

  // 切英文：导航、正文、弹层一起换
  await page.getByRole('button', { name: '中文' }).click();
  await page.waitForTimeout(600);
  const enNav = await navTexts(page);
  check(
    `${label} 英文导航五项`,
    ['Home', 'Apps', 'New app', 'Customers', 'Tickets'].every((t) => enNav.includes(t)),
    enNav.join(' | '),
  );

  const enHeader = await page.getByRole('columnheader', { name: 'Ticket title' }).count();
  const enStat = await page.getByText('14 tickets', { exact: false }).count();
  const enFilter = await page.getByText('All Priority', { exact: false }).count();
  const enEdit = await page.getByRole('button', { name: 'Edit', exact: true }).count();
  check(
    `${label} 英文：表头 / 统计 / 筛选 / 行内按钮`,
    enHeader === 1 && enStat >= 1 && enFilter >= 1 && enEdit >= 14,
    `${enHeader}/${enStat}/${enFilter}/${enEdit}`,
  );

  const enPager = await page.getByText('Page 1 / 1 · 14 rows', { exact: false }).count();
  const enColumns = await page.getByText('Columns · 13/13', { exact: false }).count();
  // 「20 / page」是 TDesign 自己的分页文案 —— 证明 ConfigProvider 的语言包也换了。
  // 总条数（14 items）已经关掉：脚注里已经有一句「14 rows」，两处一起显示就是同一句话说两遍
  const tdsItems = await page.getByText('14 items', { exact: false }).count();
  const tdsPerPage = await page.getByText('20 / page', { exact: false }).count();
  check(
    `${label} 英文 ui-kit 与 TDesign 分页：脚注 / 列设置 / 总条数不重复 / 20 per page`,
    enPager >= 1 && enColumns >= 1 && tdsItems === 0 && tdsPerPage >= 1,
    `${enPager}/${enColumns}/${tdsItems}/${tdsPerPage}`,
  );

  await dialogChecks(page, label, 'en');

  // 存视图的默认名也得跟着语言走：这句以前是领域层按中文硬拼的
  await openPage(page, `${base}/tickets?status=doing`);
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(400);
  // 筛出子集后也不该多冒一块「Matched」—— 概览条只讲总量与状态分布
  const enMatchedFiltered = await page.getByText('Matched', { exact: false }).count();
  check(
    `${label} 英文概览条：筛出子集也不报「Matched」`,
    enMatchedFiltered === 0,
    `${enMatchedFiltered}`,
  );
  await page.getByRole('button', { name: 'Save view' }).click();
  await page.waitForTimeout(400);
  const enDoingName = await page.locator('.tds-views-input input').first().inputValue();
  check(
    `${label} 英文存视图：状态筛选拼出 In progress`,
    enDoingName === 'In progress',
    enDoingName,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await openPage(page, `${base}/tickets`);
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.getByRole('button', { name: 'Save view' }).click();
  await page.waitForTimeout(400);
  const enAllName = await page.locator('.tds-views-input input').first().inputValue();
  check(`${label} 英文存视图：空筛选拼出 All tickets`, enAllName === 'All tickets', enAllName);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 账号偏好：切英文后应当已经写回后端
  await page.waitForTimeout(900);
  const pref = await remoteLocale(page);
  check(
    `${label} 语言已写回账号偏好（en-US）`,
    pref.status === 200 && pref.body.includes('"en-US"'),
    `${pref.status} ${pref.body.slice(0, 80)}`,
  );

  // 换设备：清掉本机存储 → 重新登录 → 语言自己回来
  await page.evaluate(() => localStorage.clear());
  await login(page, base);
  await page.waitForTimeout(1200);
  const backEn = await page.getByRole('button', { name: 'Log out' }).count();
  check(`${label} 清空本机后重登：英文自动回来`, backEn === 1, `退出按钮 ${backEn}`);

  // 反向钉住：切回中文、再当新设备登录，必须还是中文（防「总是英文」的假通过）
  await page.getByRole('button', { name: 'English' }).click();
  await page.waitForTimeout(1000);
  await page.evaluate(() => localStorage.clear());
  await login(page, base);
  await page.waitForTimeout(1200);
  const backZh = await page.getByRole('button', { name: '退出登录' }).count();
  check(`${label} 切回中文后重登：保持中文`, backZh === 1, `退出按钮 ${backZh}`);
}

/**
 * 多标签页：一个标签页切语言，另一个不刷新也跟着换（靠 storage 事件广播）。
 * 和上面的 i18nChecks 分开放，是因为它需要第二个 page —— 同 context 才共享 localStorage。
 */
async function tabSyncChecks(context, page, label, base) {
  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.evaluate(() => localStorage.setItem('tds-locale', 'zh-CN'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });

  const other = await context.newPage();
  await openPage(other, `${base}/tickets?pageSize=20`);
  await other.locator('tbody tr').first().waitFor({ timeout: 60000 });
  const otherZh = await other.getByRole('columnheader', { name: '工单标题' }).count();
  check(`${label} 第二个标签页起始是中文`, otherZh === 1, `表头 ${otherZh}`);

  // 第一页切英文 —— 第二页不做任何操作，应当自己跟上
  await page.getByRole('button', { name: '中文' }).click();
  await other.waitForTimeout(900);
  const otherEn = await other.getByRole('columnheader', { name: 'Ticket title' }).count();
  const otherEnButton = await other.getByRole('button', { name: 'English' }).count();
  check(
    `${label} 第一页切英文：第二页不刷新跟着换`,
    otherEn === 1 && otherEnButton === 1,
    `表头 ${otherEn} / 按钮 ${otherEnButton}`,
  );

  // 反向：从第二页切回中文，第一页跟上（证明广播是双向的，不是单次巧合）
  await other.getByRole('button', { name: 'English' }).click();
  await page.waitForTimeout(900);
  const backZh = await page.getByRole('columnheader', { name: '工单标题' }).count();
  check(`${label} 第二页切回中文：第一页跟着回中文`, backZh === 1, `表头 ${backZh}`);

  await other.close();
}

/**
 * 视觉基线：把上一版调过的几条硬指标变成断言 —— 宽表看不看得出「右边还有列」、
 * 表头吸不吸顶、首列冻没冻住、弹层在窄窗口会不会溢出、深色下阴影还走不走 token。
 * 只看布局与计算样式，不截图（截图留给人工核对）。
 */
async function visualChecks(page, label, base) {
  const view = page.viewportSize() ?? { width: 1440, height: 900 };

  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.waitForTimeout(500);

  // 筛选不占一张卡：它排在页面底色上，这一屏只留列表一块白
  const queryFlat = await page.evaluate(() => {
    const query = document.querySelector('.tds-panel--query');
    return query ? getComputedStyle(query).backgroundColor : null;
  });
  check(`${label} 筛选区不再是一张卡`, queryFlat === 'rgba(0, 0, 0, 0)', String(queryFlat));

  // 概览条与筛选是同一个状态：点「待处理」那格，那格点亮、链接带上 status、表格只剩待处理的行。
  // 三件事缺一件都说明它只是个装饰性的数字
  const statBefore = await page.evaluate(() => ({
    clickable: document.querySelectorAll('.tds-stat[data-clickable="true"]').length,
    active: document.querySelectorAll('.tds-stat[data-active="true"]').length,
  }));
  await page.locator('.tds-stat[data-clickable="true"]').first().click();
  await page.waitForTimeout(800);
  const afterOn = await page.evaluate(() => ({
    active: document.querySelectorAll('.tds-stat[data-active="true"]').length,
    rows: document.querySelectorAll('.tds-table tbody tr').length,
    badges: [...document.querySelectorAll('.tds-table tbody .tds-pill')].map((node) =>
      node.textContent.trim(),
    ),
  }));
  const statUrl = page.url();
  check(
    `${label} 概览条点一格：那格点亮、链接带上筛选`,
    statBefore.clickable === 3 &&
      statBefore.active === 0 &&
      afterOn.active === 1 &&
      /[?&]status=/.test(statUrl),
    JSON.stringify({ statBefore, afterOn, statUrl }),
  );
  check(
    `${label} 概览条与表格联动：点完只剩那一个状态的行`,
    afterOn.rows > 0 && new Set(afterOn.badges).size === 1,
    JSON.stringify(afterOn),
  );

  // 一主三让：生效那格常亮，其余可点的格子退到三级色（圆点半透明），但还能被悬停指回来
  const dimmed = await page.evaluate(() => {
    const bar = document.querySelector('.tds-statbar');
    const active = bar?.querySelector('.tds-stat[data-active="true"] .tds-stat-value');
    const others = [
      ...(bar?.querySelectorAll('.tds-stat[data-clickable="true"]:not([data-active])') ?? []),
    ];
    return {
      hasActive: bar?.getAttribute('data-has-active') ?? '',
      activeColor: active ? getComputedStyle(active).color : '',
      otherColors: others.map(
        (node) => getComputedStyle(node.querySelector('.tds-stat-value')).color,
      ),
      otherDotOpacity: others.length
        ? getComputedStyle(others[0].querySelector('.tds-stat-label'), '::before').opacity
        : '',
    };
  });
  check(
    `${label} 概览条：生效那格常亮，其余格退到三级色`,
    dimmed.hasActive === 'true' &&
      dimmed.activeColor !== dimmed.otherColors[0] &&
      dimmed.otherColors.length === 2 &&
      dimmed.otherColors.every((color) => color === 'rgb(134, 144, 156)') &&
      Number(dimmed.otherDotOpacity) < 1,
    JSON.stringify(dimmed),
  );

  // 再点一次退回全部：概览条不该是个只能进不能出的开关
  await page.locator('.tds-stat[data-active="true"]').click();
  await page.waitForTimeout(800);
  const afterOff = await page.evaluate(() => ({
    active: document.querySelectorAll('.tds-stat[data-active="true"]').length,
  }));
  check(`${label} 概览条再点一次退回全部`, afterOff.active === 0, JSON.stringify(afterOff));
  // 这一段改过筛选与链接，后面的断言仍要从同一个起点跑
  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.waitForTimeout(500);

  // 筛选的选项是分段控件：一条灰底轨道 + 一块浮在上面的选中片，不是一排描边按钮
  const seg = await page.evaluate(() => {
    const track = document.querySelector('.tds-seg');
    const on = track?.querySelector('.t-tag--light');
    const off = track?.querySelector('.t-tag--outline');
    if (!track || !on) return null;
    const t = getComputedStyle(track);
    const a = getComputedStyle(on);
    const b = off ? getComputedStyle(off) : null;
    return {
      trackBg: t.backgroundColor,
      onBg: a.backgroundColor,
      radius: a.borderTopLeftRadius,
      offBorder: b?.borderTopWidth ?? '',
    };
  });
  check(
    `${label} 筛选是分段控件：轨道上浮一块选中片`,
    Boolean(seg) &&
      seg.trackBg !== 'rgba(0, 0, 0, 0)' &&
      seg.onBg !== seg.trackBg &&
      seg.radius === '999px' &&
      seg.offBorder === '0px',
    JSON.stringify(seg),
  );

  // 卡片靠底色与圆角浮起来：不描边、20px 圆角；控件是圆头灰底；表格行 54px
  const skin = await page.evaluate(() => {
    const panel = document.querySelector('.tds-panel:not(.tds-panel--query)');
    const input = document.querySelector('.tds-query .t-input');
    const th = document.querySelector('.tds-table thead th');
    const tr = document.querySelector('.tds-table tbody tr');
    const p = panel ? getComputedStyle(panel) : null;
    const i = input ? getComputedStyle(input) : null;
    const h = th ? getComputedStyle(th) : null;
    return {
      panelBorder: p?.borderTopWidth ?? '',
      panelRadius: p?.borderTopLeftRadius ?? '',
      inputRadius: i?.borderTopLeftRadius ?? '',
      inputBg: i?.backgroundColor ?? '',
      thBg: h?.backgroundColor ?? '',
      rowH: tr ? Math.round(tr.getBoundingClientRect().height) : 0,
    };
  });
  check(
    `${label} 面板不描边、圆角 20px`,
    skin.panelBorder === '0px' && skin.panelRadius === '20px',
    `${skin.panelBorder} / ${skin.panelRadius}`,
  );
  check(
    `${label} 搜索框是圆头灰底`,
    skin.inputRadius === '999px' && skin.inputBg !== 'rgb(255, 255, 255)',
    `${skin.inputRadius} / ${skin.inputBg}`,
  );
  check(
    `${label} 表头不铺底色、行高 54px`,
    skin.thBg === 'rgb(255, 255, 255)' && skin.rowH === 54,
    `${skin.thBg} / ${skin.rowH}px`,
  );

  // 行内状态与详情页页头、详情字段是同一个胶囊：同高、同圆角、同字号。
  // 三处只要有一处退回 TDesign 原始的 10px 圆角方标签，这条就红
  const rowPill = await page.evaluate(() => {
    const tag = document.querySelector('.tds-table tbody .tds-pill.t-tag');
    if (!tag) return null;
    const s = getComputedStyle(tag);
    const r = tag.getBoundingClientRect();
    return {
      radius: s.borderTopLeftRadius,
      height: Math.round(r.height),
      fontSize: s.fontSize,
      weight: s.fontWeight,
    };
  });
  check(
    `${label} 行内状态是胶囊：24px 高、pill 圆角`,
    Boolean(rowPill) &&
      rowPill.radius === '999px' &&
      rowPill.height === 24 &&
      rowPill.fontSize === '12px' &&
      Number(rowPill.weight) >= 600,
    JSON.stringify(rowPill),
  );

  const wide = await page.evaluate(() => {
    const wrap = document.querySelector('.tds-table-wrap');
    if (!wrap) return null;
    const th = wrap.querySelector('thead th');
    const pins = [...wrap.querySelectorAll('.tds-table-pin')];
    const end = wrap.querySelector('thead th.tds-table-pin-end');
    const endStyle = end ? getComputedStyle(end) : null;
    return {
      scrollable: wrap.scrollWidth > wrap.clientWidth + 2,
      hasMore: wrap.classList.contains('has-more-right'),
      sticky: th ? getComputedStyle(th).position : '',
      pins: pins.length,
      pinLeft: pins[1] ? getComputedStyle(pins[1]).left : '',
      endPosition: endStyle?.position ?? '',
      endRight: endStyle?.right ?? '',
      endOpaque: endStyle ? endStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' : false,
    };
  });
  check(
    `${label} 宽表：右缘提示「右边还有列」`,
    Boolean(wide) && wide.scrollable && wide.hasMore,
    JSON.stringify(wide),
  );
  check(`${label} 表头吸顶`, wide?.sticky === 'sticky', String(wide?.sticky));
  check(
    `${label} 首列冻结：勾选列与编号列各自钉住`,
    wide?.pins >= 2 && wide?.pinLeft === '48px',
    `${wide?.pins} 个冻结单元格 / 编号列 left=${wide?.pinLeft}`,
  );
  // 13 列的表一屏放不下，操作列钉在右边：滚到中间也随时能「修改 / 删除」
  check(
    `${label} 操作列钉在右边：宽表滚开也在手边`,
    wide?.endPosition === 'sticky' && wide?.endRight === '0px' && wide?.endOpaque === true,
    `${wide?.endPosition} right=${wide?.endRight} 底色=${wide?.endOpaque}`,
  );

  // 滚动位置要等框架把 scroll 事件跑完再读 class（Vue/React 都占一两个 tick）
  await page.evaluate(() => {
    document.querySelector('.tds-table-wrap').scrollTo({ left: 320 });
  });
  await page.waitForTimeout(250);
  const leftCut = await page.evaluate(() =>
    document.querySelector('.tds-table-wrap').classList.contains('has-left-scroll'),
  );
  await page.evaluate(() => {
    document.querySelector('.tds-table-wrap').scrollTo({ left: 0 });
  });
  await page.waitForTimeout(200);
  check(`${label} 横向滚开：冻结列画出分隔`, leftCut);

  // 弹层：常态宽度下整块落在视口里，保存按钮吸在滚动区底部
  await page
    .getByRole('button', { name: /新建工单|New ticket/ })
    .first()
    .click();
  await page.locator('.t-dialog').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  const dialog = await page.evaluate(() => {
    const d = document.querySelector('.t-dialog');
    const body = document.querySelector('.t-dialog__body');
    const actions = document.querySelector('.t-dialog__body .tds-form-actions');
    const grid = document.querySelector('.tds-form-fields--grid');
    if (!d || !body || !actions) return null;
    const dr = d.getBoundingClientRect();
    const br = body.getBoundingClientRect();
    const ar = actions.getBoundingClientRect();
    return {
      w: Math.round(dr.width),
      bottom: Math.round(dr.bottom),
      vh: innerHeight,
      cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
      actionsInside: ar.top >= br.top - 1 && ar.bottom <= br.bottom + 1,
    };
  });
  check(
    `${label} 弹层：整块落在视口内`,
    Boolean(dialog) && dialog.bottom <= dialog.vh,
    `bottom ${dialog?.bottom} / ${dialog?.vh}`,
  );
  check(`${label} 弹层：保存与取消吸在滚动区底部`, Boolean(dialog?.actionsInside));

  // 段里只有一个字段、段名又和字段名一样时（「处理备注」），标题不该把同一句话说两遍
  const repeatedTitles = await page.evaluate(() => {
    const titles = [...document.querySelectorAll('.tds-form-group-title')].map((node) =>
      node.textContent.trim(),
    );
    const labels = [...document.querySelectorAll('.tds-form-label')].map((node) =>
      node.textContent.trim(),
    );
    return titles.filter((title) => labels.includes(title));
  });
  check(
    `${label} 弹层：段标题不跟字段名重复`,
    repeatedTitles.length === 0,
    JSON.stringify(repeatedTitles),
  );

  // 窄窗口：宽度让到视口里，两列并成一列
  await page.setViewportSize({ width: 520, height: 680 });
  await page.waitForTimeout(600);
  const narrow = await page.evaluate(() => {
    const d = document.querySelector('.t-dialog');
    const grid = document.querySelector('.tds-form-fields--grid');
    if (!d) return null;
    return {
      w: Math.round(d.getBoundingClientRect().width),
      vw: innerWidth,
      cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
    };
  });
  check(
    `${label} 窄窗口：弹层让到视口内`,
    Boolean(narrow) && narrow.w <= narrow.vw - 31,
    `${narrow?.w} ≤ ${narrow?.vw} - 32`,
  );
  check(`${label} 窄窗口：两列并成一列`, narrow?.cols === 1, `${narrow?.cols} 列`);

  await page.locator('.t-dialog__close').first().click();
  await page.waitForTimeout(400);
  await page.setViewportSize(view);

  // 深色：阴影 token 跟着主题换值（深色底上单靠阴影看不见，值必须不同）
  const lightShade = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--tds-scroll-shade').trim(),
  );
  await page.evaluate(() => localStorage.setItem('tds-theme', 'dark'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  const dark = await page.evaluate(() => ({
    mode: document.documentElement.getAttribute('theme-mode'),
    shade: getComputedStyle(document.documentElement).getPropertyValue('--tds-scroll-shade').trim(),
  }));
  check(`${label} 深色：theme-mode 切到 dark`, dark.mode === 'dark', String(dark.mode));
  check(
    `${label} 深色：滚动阴影 token 与浅色不同`,
    Boolean(lightShade) && Boolean(dark.shade) && lightShade !== dark.shade,
    `浅 ${lightShade} / 深 ${dark.shade}`,
  );
  await page.evaluate(() => localStorage.setItem('tds-theme', 'light'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);

  // 详情页同样不该出现「段标题＝字段名」的两行重复
  await openPage(page, `${base}/tickets/T-1`, '.tds-detail-grid');
  await page.waitForTimeout(400);
  const repeatedDetail = await page.evaluate(() => {
    const titles = [...document.querySelectorAll('.tds-detail-group-title')].map((node) =>
      node.textContent.trim(),
    );
    const labels = [...document.querySelectorAll('.tds-detail-label')].map((node) =>
      node.textContent.trim(),
    );
    return titles.filter((title) => labels.includes(title));
  });
  check(
    `${label} 详情页：段标题不跟字段名重复`,
    repeatedDetail.length === 0,
    JSON.stringify(repeatedDetail),
  );

  // 详情正文整页只留一张白卡，段与段之间靠发丝线分开；字段本身不画线
  const detailSkin = await page.evaluate(() => {
    const card = document.querySelector('.tds-detail-sections');
    const groups = document.querySelectorAll('.tds-detail-group');
    const second = groups[1] ?? null;
    const field = document.querySelector('.tds-detail-field');
    const c = card ? getComputedStyle(card) : null;
    const s = second ? getComputedStyle(second) : null;
    const f = field ? getComputedStyle(field) : null;
    return {
      radius: c?.borderTopLeftRadius ?? '',
      bg: c?.backgroundColor ?? '',
      divider: s?.borderTopWidth ?? '',
      line: f?.borderBottomWidth ?? '',
    };
  });
  check(
    `${label} 详情页：正文是一张卡、段间发丝线、字段不画线`,
    detailSkin.radius === '20px' &&
      detailSkin.bg === 'rgb(255, 255, 255)' &&
      detailSkin.divider === '1px' &&
      detailSkin.line === '0px',
    `${detailSkin.radius} / ${detailSkin.bg} / ${detailSkin.divider} / ${detailSkin.line}`,
  );

  // 处理记录：字段卡下面一条只读时间线。种子给 T-1 留了两笔，所以一打开就该有内容；
  // 时间显示成 MM-DD HH:mm，而且这一块得和字段卡同宽同左缘——三块卡宽度不一就显碎
  await page.waitForSelector('.tds-activity-item', { timeout: 15000 }).catch(() => null);
  const activity = await page.evaluate(() => {
    const root = document.querySelector('.tds-activity');
    const sections = document.querySelector('.tds-detail-sections');
    const items = [...document.querySelectorAll('.tds-activity-item')];
    const times = items.map(
      (item) => item.querySelector('.tds-activity-time')?.textContent?.trim() ?? '',
    );
    const r = root?.getBoundingClientRect() ?? null;
    const s = sections?.getBoundingClientRect() ?? null;
    return {
      title: document.querySelector('.tds-activity-title')?.textContent?.trim() ?? '',
      count: items.length,
      lines: items.map(
        (item) => item.querySelector('.tds-activity-line')?.textContent?.trim() ?? '',
      ),
      times,
      aligned:
        r && s
          ? Math.round(r.left) === Math.round(s.left) && Math.round(r.width) === Math.round(s.width)
          : false,
      below: r && s ? r.top > s.top : false,
    };
  });
  check(`${label} 处理记录：标题是「处理记录」`, activity.title === '处理记录', activity.title);
  check(`${label} 处理记录：种子两笔都列出来了`, activity.count >= 2, `条数 ${activity.count}`);
  check(
    `${label} 处理记录：一句话说清谁把什么改成什么`,
    activity.lines.every((line) => line.includes('把') && line.includes('改成')),
    JSON.stringify(activity.lines),
  );
  check(
    `${label} 处理记录：时间形如 MM-DD HH:mm`,
    activity.times.every((time) => /^\d{2}-\d{2} \d{2}:\d{2}$/.test(time)),
    JSON.stringify(activity.times),
  );
  check(
    `${label} 处理记录：与字段卡同宽同左缘、排在它下面`,
    activity.aligned && activity.below,
    `同宽同左缘 ${activity.aligned} / 在其下 ${activity.below}`,
  );

  // 详情页页头：标题右边跟一枚状态胶囊，下面一行元信息（编号 · 更新时间）。
  // 胶囊必须是「挨着标题」而不是另起一行，元信息必须是两条 label/value
  const hero = await page.evaluate(() => {
    const line = document.querySelector('.tds-hero-line');
    const title = line?.querySelector('h1') ?? null;
    const badge = document.querySelector('.tds-hero-badge.t-tag');
    const items = [...document.querySelectorAll('.tds-hero-meta li')].map((node) => ({
      label: node.querySelector('.tds-hero-meta-label')?.textContent?.trim() ?? '',
      value: node.querySelector('.tds-hero-meta-value')?.textContent?.trim() ?? '',
    }));
    const t = title ? title.getBoundingClientRect() : null;
    const b = badge ? badge.getBoundingClientRect() : null;
    return {
      inLine: Boolean(line && title && badge && line.contains(badge)),
      sameRow: Boolean(t && b && Math.abs(t.top + t.height / 2 - (b.top + b.height / 2)) < 6),
      height: b ? Math.round(b.height) : 0,
      badgeText: badge?.textContent?.trim() ?? '',
      items,
    };
  });
  check(
    `${label} 详情页：页头有状态胶囊 + 元信息行`,
    hero.inLine &&
      hero.sameRow &&
      hero.height === 24 &&
      hero.badgeText.length > 0 &&
      hero.items.length === 2 &&
      hero.items.every((item) => item.label.length > 0 && item.value.length > 0),
    JSON.stringify(hero),
  );

  // 页头关键事实：标题下面一排小卡（工时 / 截止日期），字段区里不该再出现同样两项
  const facts = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.tds-hero-facts li')].map((node) => ({
      label: node.querySelector('.tds-hero-fact-label')?.textContent?.trim() ?? '',
      value: node.querySelector('.tds-hero-fact-value')?.textContent?.trim() ?? '',
    }));
    const fieldLabels = [...document.querySelectorAll('.tds-detail-label')].map((node) =>
      node.textContent.trim(),
    );
    const card = document.querySelector('.tds-hero-facts li');
    const s = card ? getComputedStyle(card) : null;
    return {
      items,
      dup: items.filter((item) => fieldLabels.includes(item.label)).map((item) => item.label),
      bg: s?.backgroundColor ?? '',
    };
  });
  check(
    `${label} 详情页：关键事实成一排小卡，字段区不重复`,
    facts.items.length === 2 &&
      facts.items.every((item) => item.label.length > 0 && item.value.length > 0) &&
      facts.dup.length === 0 &&
      facts.bg !== 'rgba(0, 0, 0, 0)',
    JSON.stringify(facts),
  );

  // 日期说人话：值不该只是一个孤零零的 ISO 串，得带上「逾期 N 天 / 剩 N 天 / 今天到期」这类处境
  const dueFact = facts.items.find((item) => /截止日期|Due/.test(item.label));
  check(
    `${label} 详情页：日期事实说人话（原值 · 逾期 / 剩余）`,
    Boolean(dueFact) &&
      /^\d{4}-\d{2}-\d{2} · /.test(dueFact.value) &&
      /(逾期 \d+ 天|剩 \d+ 天|今天到期|days overdue|days left|Due today)$/.test(dueFact.value),
    JSON.stringify(dueFact),
  );

  // 条件事实：T-1 是处理中，截止日期该在；T-3 已完成，这一格该自己收起来
  await openPage(page, `${base}/tickets/T-3`, '.tds-hero-facts li');
  const doneFacts = await page.evaluate(() =>
    [...document.querySelectorAll('.tds-hero-fact-label')].map((node) => node.textContent.trim()),
  );
  check(
    `${label} 详情页：条件事实随状态收起（已完成不再提醒截止日期）`,
    doneFacts.length === 1 && !doneFacts.some((text) => /截止日期|Due/.test(text)),
    JSON.stringify(doneFacts),
  );

  // 条件也能落在关联记录上（when.via）：T-9 是处理中，但它那家客户 C-1003 还在待签约 ——
  // 催截止日期没意义。收起它的理由和 T-3 的「已完成」不同，走的也是另一条代码
  await openPage(page, `${base}/tickets/T-9`, '.tds-hero-facts li');
  const pendingView = await page.evaluate(() => ({
    facts: [...document.querySelectorAll('.tds-hero-fact-label')].map((node) =>
      node.textContent.trim(),
    ),
    fields: [...document.querySelectorAll('.tds-detail-label')].map((node) =>
      node.textContent.trim(),
    ),
  }));
  check(
    `${label} 详情页：条件事实看关联记录（客户待签约不催截止日期）`,
    pendingView.facts.length === 1 && !pendingView.facts.some((text) => /截止日期|Due/.test(text)),
    JSON.stringify(pendingView.facts),
  );

  // 收起不等于删掉：这一格该落回「处理安排」的字段区。条件会随记录变，
  // 数据不能因为它此刻不适合上页头就从页面上消失
  check(
    `${label} 详情页：收起的事实落回字段区，不是消失`,
    pendingView.fields.some((text) => /截止日期|Due date/.test(text)),
    JSON.stringify(pendingView.fields),
  );

  // 已暂停的客户仍算「还在合作」：T-5 待处理 + 客户 C-1005 已暂停，截止日期该留着。
  // 前面的用例会顺手把「待处理那屏第一条」改成已完成，可能正好轮到它 —— 这里先把这一格摆回
  // 「未完成」，断言要验的是「客户已暂停 ≠ 不催截止日期」，不该被跑动顺序左右
  await page.evaluate(async () => {
    const read = await fetch('http://localhost:8099/api/tickets/T-5', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    const item = read.ok ? await read.json() : null;
    if (item?.status === 'open') return;
    await fetch('http://localhost:8099/api/tickets/T-5', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'open' }),
    });
  });
  // 这条要等关联记录取回来才会多出第二格，所以先等格子数
  await openPage(page, `${base}/tickets/T-5`, '.tds-hero-facts li');
  await page
    .waitForFunction(() => document.querySelectorAll('.tds-hero-facts li').length === 2, {
      timeout: 4000,
    })
    .catch(() => {});
  const pausedFacts = await page.evaluate(() =>
    [...document.querySelectorAll('.tds-hero-fact-label')].map((node) => node.textContent.trim()),
  );
  check(
    `${label} 详情页：关联客户已暂停仍提截止日期`,
    pausedFacts.length === 2 && pausedFacts.some((text) => /截止日期|Due/.test(text)),
    JSON.stringify(pausedFacts),
  );
  // 多选关联的 when.via：T-4 抄送的两家里有「杭州拾光文化传媒」（还在待签约），
  // 任一命中就把抄送名单提到页头。名单要等那几家取回来才比得出来，先等格子数
  await openPage(page, `${base}/tickets/T-4`, '.tds-hero-facts li');
  await page
    .waitForFunction(() => document.querySelectorAll('.tds-hero-facts li').length === 3, {
      timeout: 4000,
    })
    .catch(() => {});
  const ccOnView = await page.evaluate(() => ({
    facts: [...document.querySelectorAll('.tds-hero-facts li')].map((node) =>
      node.textContent.trim(),
    ),
    fields: [...document.querySelectorAll('.tds-detail-label')].map((node) =>
      node.textContent.trim(),
    ),
  }));
  check(
    `${label} 详情页：多选关联里有一家待签约就提抄送名单`,
    ccOnView.facts.filter((text) => /抄送客户|CC customers/.test(text)).length === 1,
    JSON.stringify(ccOnView.facts),
  );
  // 同一份名单只在一处说：上了页头，字段区就让位（和单选事实同一条规矩）
  check(
    `${label} 详情页：抄送名单上了页头就不在字段区重复`,
    !ccOnView.fields.some((text) => /抄送客户|CC customers/.test(text)),
    JSON.stringify(ccOnView.fields),
  );
  // T-1 抄送的只有「南京恒晟建材集团」（合作中）→ 页头不提，名单留在字段区
  await openPage(page, `${base}/tickets/T-1`, '.tds-hero-facts li');
  const ccOffView = await page.evaluate(() => ({
    facts: [...document.querySelectorAll('.tds-hero-fact-label')].map((node) =>
      node.textContent.trim(),
    ),
    fields: [...document.querySelectorAll('.tds-detail-label')].map((node) =>
      node.textContent.trim(),
    ),
  }));
  check(
    `${label} 详情页：多选关联里都在合作就不提抄送名单`,
    !ccOffView.facts.some((text) => /抄送客户|CC customers/.test(text)) &&
      ccOffView.fields.some((text) => /抄送客户|CC customers/.test(text)),
    JSON.stringify(ccOffView),
  );
  // 跨字段派生：已用额度这一格不该只报一个「4,200,000」，得顺手说清占了授信多少 ——
  // 金额要人自己去除是设计偷懒。C-1005 是暂停状态，故意超额（140%），演示「超额」这条文案
  await openPage(page, `${base}/customers/C-1005`, '.tds-hero-facts li');
  const overFact = await page.evaluate(() =>
    [...document.querySelectorAll('.tds-hero-facts li')]
      .map((node) => ({
        label: node.querySelector('.tds-hero-fact-label')?.textContent?.trim() ?? '',
        value: node.querySelector('.tds-hero-fact-value')?.textContent?.trim() ?? '',
      }))
      .find((item) => /已用额度|Used credit/.test(item.label)),
  );
  check(
    `${label} 详情页：金额事实带占比（超额会说超额）`,
    /^420,000 · /.test(overFact?.value ?? '') &&
      /(超额 140%|140% over)$/.test(overFact?.value ?? ''),
    JSON.stringify(overFact),
  );

  await openPage(page, `${base}/customers/C-1001`, '.tds-hero-facts li');
  const useFact = await page.evaluate(() =>
    [...document.querySelectorAll('.tds-hero-facts li')]
      .map((node) => ({
        label: node.querySelector('.tds-hero-fact-label')?.textContent?.trim() ?? '',
        value: node.querySelector('.tds-hero-fact-value')?.textContent?.trim() ?? '',
      }))
      .find((item) => /已用额度|Used credit/.test(item.label)),
  );
  check(
    `${label} 详情页：金额事实带占比（未超额说占额）`,
    /^1,200,000 · /.test(useFact?.value ?? '') &&
      /(占额 60%|60% of limit)$/.test(useFact?.value ?? ''),
    JSON.stringify(useFact),
  );

  await openPage(page, `${base}/tickets/T-1`, '.tds-detail-label');
  await page.waitForTimeout(500);

  // 页头已经说了编号 / 状态 / 更新时间，字段区不该再说一遍 —— 同一句话出现两次，
  // 读的人会以为它们不是同一件事
  const heroLabels = await page.evaluate(() =>
    [...document.querySelectorAll('.tds-detail-label')].map((node) => node.textContent.trim()),
  );
  const repeatedHead = heroLabels.filter((text) => ['编号', '状态', '更新时间'].includes(text));
  check(
    `${label} 详情页：编号 / 状态 / 更新时间不在字段区重复`,
    repeatedHead.length === 0,
    JSON.stringify(repeatedHead),
  );

  // 动效是设计的一部分，不是「顺手加个 transition」：三档时长必须走 token，
  // 且只碰 opacity / transform。这里钉住两头 —— 该动的地方真的在动、该停的地方真的停
  const motion = await page.evaluate(() => {
    const group = document.querySelector('.tds-detail-group');
    const link = document.querySelector('.tds-link');
    const g = group ? getComputedStyle(group) : null;
    const l = link ? getComputedStyle(link) : null;
    return {
      groupAnim: g?.animationDuration ?? '',
      groupName: g?.animationName ?? '',
      linkTrans: l?.transitionDuration ?? '',
    };
  });
  check(
    `${label} 动效走 token：卡片有进场、链接有过渡`,
    motion.groupAnim === '0.2s' && motion.groupName === 'tds-rise-in' && motion.linkTrans !== '0s',
    `${motion.groupAnim} ${motion.groupName} / ${motion.linkTrans}`,
  );

  // 系统里关掉动效的人应当立刻看到结果：时长压到 1ms，而不是留着 200ms 的动画
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(120);
  const reduced = await page.evaluate(() => {
    const group = document.querySelector('.tds-detail-group');
    const link = document.querySelector('.tds-link');
    return {
      anim: group ? getComputedStyle(group).animationDuration : '',
      trans: link ? getComputedStyle(link).transitionDuration : '',
    };
  });
  check(
    `${label} 关掉动效就立刻到位`,
    reduced.anim === '0.001s' && reduced.trans === '0.001s',
    `${reduced.anim} / ${reduced.trans}`,
  );
  await page.emulateMedia({ reducedMotion: null });
}

/**
 * CSV 导入：一份表里「能进的」和「要改的」分开摆，问题行指到具体行号；
 * 确认之后只落能进的那几行，跑完自己把假后端重置回种子。
 * 断言的是「坏行不该拖着好行一起报废」——这正是导入最容易做歪的地方。
 */
async function importChecks(page, label, base) {
  await openPage(page, `${base}/tickets?pageSize=20`);
  // 弹层文案是中文，先钉死语言：上一节验完双语，可能停在英文
  await page.evaluate(() => localStorage.setItem('tds-locale', 'zh-CN'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });

  await page.getByRole('button', { name: '导入 CSV' }).click();
  const dialog = page.locator('.t-dialog:visible').first();
  await dialog.waitFor({ timeout: 20000 });
  check(`${label} 导入弹层打得开`, (await dialog.locator('.tds-import-pick').count()) === 1);

  // 表头用字段名也能认（认 key / 中文列名 / 字典里的列名三种写法）；
  // 第 3 行优先级写成 p9：该只拦这一行
  const csv = [
    'title,owner,priority,status,hours,dueAt,customerId,ccCustomerIds,note',
    '冒烟导入-好行,陈默,p2,open,3,2026-12-30,C-1001,C-1004,冒烟导入备注',
    '冒烟导入-坏行,陈默,p9,open,3,2026-12-30,C-1001,,',
  ].join('\n');
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'smoke-import.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });
  await page.waitForTimeout(500);

  const ready = await dialog
    .locator('.tds-import-ready')
    .innerText()
    .catch(() => '');
  const bad = await dialog
    .locator('.tds-import-bad')
    .innerText()
    .catch(() => '');
  const issues = await dialog.locator('.tds-import-issues li').allInnerTexts();
  check(
    `${label} 导入预览：1 行能进、1 行要改`,
    ready.includes('1') && bad.includes('1'),
    `${ready || '—'} / ${bad || '—'}`,
  );
  check(
    `${label} 问题行指到第 3 行`,
    issues.length === 1 && issues[0].includes('第 3 行'),
    issues.join(' | ') || `没有清单（ready=${ready} bad=${bad}）`,
  );

  await dialog.getByRole('button', { name: /导入 1 条/ }).click();
  await page.waitForTimeout(1000);
  const toast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 好行真的落库了`, /已导入 1 条/.test(toast), toast || '没有 toast');
  const created = await page.locator('tbody tr').filter({ hasText: '冒烟导入-好行' }).count();
  check(`${label} 导入的记录出现在列表里`, created === 1, `${created} 行`);

  // 收尾：这一条不该留在种子里，后面所有对条数的断言都指望它干净
  await fetch(`${API}/_reset`, { method: 'POST' }).catch(() => null);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  const total = await page.locator('tbody tr').count();
  check(`${label} 重置后回到 14 行`, total === 14, `${total} 行`);
}

/**
 * 附件：一行 JSON 串背后是「上传 → 落值 → 保存 → 读回」四步。
 * 断言的是这条链路真的通了——上传成功但没存进记录，是这个功能最容易出的错。
 */
async function attachmentChecks(page, label, base) {
  // 详情页没有表格行：等标题出来就算画完了
  await openPage(page, `${base}/tickets/T-1`, 'h1');
  await page.evaluate(() => localStorage.setItem('tds-locale', 'zh-CN'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(900);

  // 种子这条本来没有附件：详情里该是一句「无附件」，而不是一个破折号
  const empty = await page
    .locator('.tds-attach-none')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 详情：没有附件时说「无附件」`, empty.trim() === '无附件', empty || '没找到空态');

  await page.getByRole('button', { name: /编辑/ }).first().click();
  const dialog = page.locator('.t-dialog:visible').first();
  await dialog.waitFor({ timeout: 20000 });
  check(`${label} 表单里有附件控件`, (await dialog.locator('.tds-attach').count()) === 1);

  // 1x1 的 PNG：只验链路，不验画质
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const pick = async () =>
    dialog.locator('input[type=file]').setInputFiles({
      name: '冒烟截图.png',
      mimeType: 'image/png',
      buffer: png,
    });

  await pick();
  await page.waitForTimeout(1600);
  const items = dialog.locator('.tds-attach-item');
  const firstLine = await items
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 上传后表单里出现这一行`,
    (await items.count()) === 1 && firstLine.includes('冒烟截图.png'),
    firstLine || '没有行',
  );

  // 点 × 只该去掉这一条，而不是清空整列
  await items.first().locator('.tds-attach-x').click();
  await page.waitForTimeout(500);
  check(`${label} 点 × 能去掉附件`, (await dialog.locator('.tds-attach-item').count()) === 0);

  await pick();
  await page.waitForTimeout(1600);
  await dialog.getByRole('button', { name: /^保存$/ }).click();
  await page.waitForTimeout(2200);
  const rows = page.locator('.tds-attach-list .tds-attach-item');
  const saved = await rows.count();
  const href = saved > 0 ? await rows.first().getAttribute('href') : null;
  check(
    `${label} 保存后详情页能点开附件`,
    saved === 1 && /\/api\/_files\//.test(href ?? ''),
    `${saved} 行 / ${href}`,
  );

  // 列表那一列是摘要：「1 个附件」，不是一串 JSON
  await openPage(page, `${base}/tickets?keyword=T-1&pageSize=20`);
  await page.waitForTimeout(1400);
  const line = await page
    .locator('tbody tr')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 列表附件列显示「1 个附件」`,
    /1 个附件/.test(line),
    line.replace(/\s+/g, ' ').slice(0, 160),
  );

  // 收尾：附件与记录都回到种子
  await fetch(`${API}/_reset`, { method: 'POST' }).catch(() => null);
}

async function navChecks(page, label, base) {
  // 1) 详情：上下条按列表顺序给出相邻记录，位置也对得上
  await openPage(page, `${base}/tickets/T-1`, 'h1');
  await page.waitForTimeout(1200);
  const nav = page.locator('.tds-detail-nav').first();
  const navCount = await nav.count();
  const navText = navCount ? (await nav.innerText()).replace(/\s+/g, ' ') : '';
  check(`${label} 详情：第一条只画下一条`, navCount === 1 && /上一条/.test(navText), navText);
  const pos = await page
    .locator('.tds-detail-nav-pos')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 详情：位置说「第 1 / 14 条」`, /1 \/ 14/.test(pos), pos);

  // 2) 键盘 ↓：得真的换一条，位置与地址一起动
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(1600);
  const afterPos = await page
    .locator('.tds-detail-nav-pos')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 详情：按 ↓ 走到下一条`,
    /\/tickets\/T-2$/.test(page.url()) && /2 \/ 14/.test(afterPos),
    `${page.url()} · ${afterPos}`,
  );

  // 3) 键盘 E：打开编辑弹层，Esc 关掉，别把后面的用例带进弹层
  await page.keyboard.press('e');
  const dialog = page.locator('.t-dialog:visible').first();
  const opened = await dialog
    .waitFor({ timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  check(`${label} 详情：按 E 打开编辑弹层`, opened);
  if (opened) await page.keyboard.press('Escape');
  await page.waitForTimeout(600);

  // 4) 列表：按 / 把光标送进搜索框
  await openPage(page, `${base}/tickets`, 'h1');
  await page.waitForTimeout(900);
  const hint = await page
    .locator('.tds-shortcut-hint')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 列表：筛选标题栏有「/」提示`, /\//.test(hint), hint);
  await page.locator('h1').first().click();
  await page.keyboard.press('/');
  await page.waitForTimeout(250);
  const focused = await page.evaluate(() => document.activeElement?.className ?? '');
  check(`${label} 列表：按 / 光标进搜索框`, /t-input__inner/.test(focused), focused);
  await page.keyboard.press('Escape');
}

async function shareChecks(page, label, base) {
  // 带一个筛选进去：分享的价值就在于「把这一组条件原样交出去」
  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);

  const button = page.getByRole('button', { name: '复制链接' }).first();
  check(`${label} 列表：筛选栏有「复制链接」`, (await button.count()) === 1);

  await button.click();
  await page.waitForTimeout(500);
  // 回执就写在按钮上，两秒后自还原
  const after = await page
    .locator('.tds-panel-actions')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 列表：复制后说「链接已复制」`,
    /链接已复制/.test(after),
    after.replace(/\s+/g, ' '),
  );

  const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check(
    `${label} 列表：剪贴板里是这一屏的地址`,
    copied.includes('/tickets') && copied.includes('status=open'),
    copied,
  );

  // 两秒后回到原文案，不是一直亮着「已复制」
  await page.waitForTimeout(2200);
  const restored = await page
    .locator('.tds-panel-actions')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 列表：回执两秒后自动还原`,
    /复制链接/.test(restored),
    restored.replace(/\s+/g, ' '),
  );
}

const SHARED_API = 'http://localhost:8099/api/shared-preferences/views:tickets';

// 共享区的读回：没存过是 404，返回 null 好区分「空」和「没这个端点」
async function readSharedView(page) {
  return page.evaluate(async (url) => {
    const res = await fetch(url, { headers: { Authorization: 'Bearer mock-u-admin' } });
    if (res.status === 404) return null;
    return res.json();
  }, SHARED_API);
}

async function sharedViewChecks(page, label, base) {
  // 先把共享区清干净：每端各跑一遍，上一端留下的条目会让「共享给同事」直接显示成「取消共享」
  await page.evaluate(async (url) => {
    await fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer mock-u-admin' } });
  }, SHARED_API);
  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);

  const saveBtn = page.getByRole('button', { name: '存为视图' }).first();
  check(`${label} 视图：筛选栏有「存为视图」`, (await saveBtn.count()) === 1);
  await saveBtn.click();
  await page.locator('.tds-views-input input').first().fill('冒烟共享视图');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);

  // 自己的视图被选中、还没发布：按钮是「共享给同事」
  const shareBtn = page.getByRole('button', { name: '共享给同事' }).first();
  check(`${label} 视图：存完视图出现「共享给同事」`, (await shareBtn.count()) === 1);
  await shareBtn.click();
  await page.waitForTimeout(900);

  const hint = await page
    .locator('.tds-views')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 视图：发布后说「已共享给同事」`,
    /已共享给同事/.test(hint),
    hint.replace(/\s+/g, ' '),
  );

  const stored = await readSharedView(page);
  check(
    `${label} 视图：共享区真存下了，发布者是 admin`,
    Array.isArray(stored?.value) &&
      stored.value.some((one) => one.name === '冒烟共享视图' && one.owner === 'u-admin'),
    JSON.stringify(stored).slice(0, 160),
  );

  // 发布过的那条：按钮翻成「取消共享」，改名 / 删除还在（还是自己的视图）
  const unshareBtn = page.getByRole('button', { name: '取消共享' }).first();
  check(`${label} 视图：发布过的按钮翻成「取消共享」`, (await unshareBtn.count()) === 1);
  check(
    `${label} 视图：发布后自己那份视图仍可改名`,
    (await page.getByRole('button', { name: '重命名' }).count()) === 1,
  );

  await unshareBtn.click();
  await page.waitForTimeout(900);
  const hint2 = await page
    .locator('.tds-views')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 视图：撤回后说「已取消共享」`,
    /已取消共享/.test(hint2),
    hint2.replace(/\s+/g, ' '),
  );
  const after = await readSharedView(page);
  check(
    `${label} 视图：撤回后共享区清空`,
    after === null || !Array.isArray(after.value) || after.value.length === 0,
    JSON.stringify(after).slice(0, 120),
  );

  // 权限边界落在端点这一层：只读账号能读、写被 403 挡回来
  const perms = await page.evaluate(async (url) => {
    const read = await fetch(url, { headers: { Authorization: 'Bearer mock-u-viewer' } });
    const write = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: 'Bearer mock-u-viewer', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 1, value: [] }),
    });
    return { read: read.status, write: write.status };
  }, SHARED_API);
  check(
    `${label} 视图：只读账号能读共享区`,
    perms.read === 200 || perms.read === 404,
    `read=${perms.read}`,
  );
  check(`${label} 视图：只读账号写共享区被 403 挡`, perms.write === 403, `write=${perms.write}`);

  // 同事共享出来的视图：能套用，但改名 / 置顶 / 删除一概不给
  await openPage(page, `${base}/tickets?status=done&page=2&sort=dueAt&pageSize=20`);
  await page.waitForTimeout(900);
  const searchNow = new URL(page.url()).search.replace(/^\?/, '');
  await page.evaluate(
    async ({ url, search }) => {
      await fetch(url, {
        method: 'PUT',
        headers: { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: 1,
          value: [
            {
              id: 'view-teammate',
              name: '同事的已完成',
              search,
              pinned: false,
              owner: 'u-editor',
              ownerName: '林一',
            },
          ],
        }),
      });
    },
    { url: SHARED_API, search: searchNow },
  );
  await page.reload();
  await page.waitForTimeout(900);
  const sharedBar = await page
    .locator('.tds-views')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 视图：同事共享的视图能套用，并说明是谁共享的`,
    /林一/.test(sharedBar),
    sharedBar.replace(/\s+/g, ' '),
  );
  check(
    `${label} 视图：套用同事的视图时改名 / 删除都不给`,
    (await page.getByRole('button', { name: '重命名' }).count()) === 0 &&
      (await page.getByRole('button', { name: '删除视图' }).count()) === 0,
    sharedBar.replace(/\s+/g, ' '),
  );
  // 收尾：把共享区清空，下一端从干净的状态开始
  await page.evaluate(async (url) => {
    await fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer mock-u-admin' } });
  }, SHARED_API);
}

// 批量改任意枚举字段：勾一条 → 选字段 → 选值 → 一次 PATCH。改的是状态，改完该行会从「待处理」这屏消失
async function batchEditChecks(page, label, base) {
  // 「待处理」这屏有哪些工单，用接口记下来：改完看差集，就知道到底改了哪一条
  const openIds = () =>
    page.evaluate(async () => {
      const res = await fetch('http://localhost:8099/api/tickets?status=open&page=1&pageSize=200', {
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
      const body = await res.json();
      return (body.rows ?? []).map((row) => row.id);
    });

  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);
  const before = await page.locator('tbody tr').count();
  const beforeIds = await openIds();

  // TDesign 的复选框点击会被内部 span 拦住，直接点外壳并忽略命中检测
  const box = page.locator('tbody tr').first().locator('.t-checkbox').first();
  await box.scrollIntoViewIfNeeded();
  await box.click({ force: true });
  await page.waitForTimeout(400);

  const edit = page.getByRole('button', { name: '批量修改' }).first();
  check(`${label} 批量：勾上一条就出现「批量修改」`, (await edit.count()) === 1);
  await edit.click();
  await page.waitForTimeout(500);

  const dialog = page.locator('.t-dialog').first();
  const first = await dialog.innerText().catch(() => '');
  check(
    `${label} 批量：弹层先问改哪个字段`,
    /要改的字段/.test(first) && /改成/.test(first),
    first.replace(/\s+/g, ' ').slice(0, 140),
  );
  check(
    `${label} 批量：标题跟着当前字段走`,
    /批量改优先级/.test(first),
    first.replace(/\s+/g, ' ').slice(0, 60),
  );

  // 换成状态：值那一排要跟着换成状态三档，而不是还挂着优先级的 P0/P1/P2
  await dialog.getByText('状态', { exact: true }).first().click();
  await page.waitForTimeout(400);
  const swapped = await dialog.innerText().catch(() => '');
  check(
    `${label} 批量：换字段后值换成状态三档`,
    /待处理/.test(swapped) &&
      /处理中/.test(swapped) &&
      /已完成/.test(swapped) &&
      !/P0 紧急/.test(swapped),
    swapped.replace(/\s+/g, ' ').slice(0, 140),
  );
  check(
    `${label} 批量：标题跟着换成状态`,
    /批量改状态/.test(swapped),
    swapped.replace(/\s+/g, ' ').slice(0, 40),
  );

  await dialog.getByText('已完成', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await dialog.getByRole('button', { name: '确定修改' }).first().click();
  await page.waitForTimeout(1500);

  const toast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 批量：改完说「已更新 1 条」`, /已更新 1 条/.test(toast), toast || '没有 toast');

  // 一次 PATCH 真落库：这屏（待处理）正好少掉一条，而少掉的那条确实变成已完成
  const afterIds = await openIds();
  const gone = beforeIds.filter((id) => !afterIds.includes(id));
  check(
    `${label} 批量：一次 PATCH 只挪走一条`,
    gone.length === 1,
    `少了 ${gone.join(' / ') || '无'}`,
  );
  const stored = gone.length
    ? await page.evaluate(async (id) => {
        const res = await fetch(`http://localhost:8099/api/tickets/${id}`, {
          headers: { Authorization: 'Bearer mock-u-admin' },
        });
        return res.ok ? res.json() : null;
      }, gone[0])
    : null;
  check(
    `${label} 批量：改的那条落库成已完成`,
    stored?.status === 'done',
    `${gone[0] ?? '?'} status=${stored?.status}`,
  );
  const after = await page.locator('tbody tr').count();
  check(
    `${label} 批量：改完这条从「待处理」这屏消失`,
    after === before - 1,
    `${before} → ${after}`,
  );
}

// 批量改多个字段：一行一个字段，再加一行就同时改两个 —— 落库仍是一次 PATCH，
// 两个字段都得真的写进去（优先级默认 P0、状态挑已完成），少写一个就等于没做到
async function batchMultiFieldChecks(page, label, base) {
  const openIds = () =>
    page.evaluate(async () => {
      const res = await fetch('http://localhost:8099/api/tickets?status=open&page=1&pageSize=200', {
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
      const body = await res.json();
      return (body.rows ?? []).map((row) => row.id);
    });

  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);
  const beforeIds = await openIds();
  const target = beforeIds[0] ?? '';

  const box = page.locator('tbody tr').first().locator('.t-checkbox').first();
  await box.scrollIntoViewIfNeeded();
  await box.click({ force: true });
  await page.waitForTimeout(400);

  await page.getByRole('button', { name: '批量修改' }).first().click();
  await page.waitForTimeout(500);
  const dialog = page.locator('.t-dialog').first();
  // 列头 + 一行清单 = 2 行；再加一档才有第二行
  const rowsOf = () => dialog.locator('.tds-batch-row').count();
  check(`${label} 批量多字段：打开时只有一行清单`, (await rowsOf()) === 2, `${await rowsOf()} 行`);

  await dialog.getByRole('button', { name: '再加一个字段' }).first().click();
  await page.waitForTimeout(400);
  check(`${label} 批量多字段：加一行后有两行清单`, (await rowsOf()) === 3, `${await rowsOf()} 行`);
  const two = await dialog.innerText().catch(() => '');
  check(
    `${label} 批量多字段：标题说清是几个字段`,
    /批量改 2 个字段/.test(two),
    two.replace(/\s+/g, ' ').slice(0, 40),
  );
  // 加满两个枚举字段后不该再给「再加一个字段」：能改的字段就这两个
  check(
    `${label} 批量多字段：字段加满后收起「再加一个字段」`,
    (await dialog.getByRole('button', { name: '再加一个字段' }).count()) === 0,
  );

  // 第二行：字段挑状态、值挑已完成；第一行留在优先级默认的 P0
  const second = dialog.locator('.tds-batch-row').nth(2);
  await second.getByText('状态', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await second.getByText('已完成', { exact: true }).first().click();
  await page.waitForTimeout(300);

  await dialog.getByRole('button', { name: '确定修改' }).first().click();
  await page.waitForTimeout(1600);
  const toast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 批量多字段：改完说「已更新 1 条」`,
    /已更新 1 条/.test(toast),
    toast || '没有 toast',
  );

  const stored = target
    ? await page.evaluate(async (id) => {
        const res = await fetch(`http://localhost:8099/api/tickets/${id}`, {
          headers: { Authorization: 'Bearer mock-u-admin' },
        });
        return res.ok ? res.json() : null;
      }, target)
    : null;
  check(
    `${label} 批量多字段：一次 PATCH 把状态与优先级都写进去`,
    stored?.status === 'done' && stored?.priority === 'p0',
    `${target} status=${stored?.status} priority=${stored?.priority}`,
  );
  const afterIds = await openIds();
  check(
    `${label} 批量多字段：改的那条离开「待处理」这屏`,
    !afterIds.includes(target),
    `剩 ${afterIds.length} 条`,
  );

  // 减一行：重新打开，加一行再移除，清单回到一行、标题也退回字段名
  const again = page.locator('tbody tr').first().locator('.t-checkbox').first();
  await again.scrollIntoViewIfNeeded();
  await again.click({ force: true });
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '批量修改' }).first().click();
  await page.waitForTimeout(500);
  await dialog.getByRole('button', { name: '再加一个字段' }).first().click();
  await page.waitForTimeout(300);
  await dialog
    .locator('.tds-batch-row')
    .nth(2)
    .getByRole('button', { name: '移除' })
    .first()
    .click();
  await page.waitForTimeout(400);
  check(
    `${label} 批量多字段：移除一行后只剩一行清单`,
    (await rowsOf()) === 2,
    `${await rowsOf()} 行`,
  );
  const back = await dialog.innerText().catch(() => '');
  check(
    `${label} 批量多字段：标题退回单个字段名`,
    /批量改优先级/.test(back),
    back.replace(/\s+/g, ' ').slice(0, 40),
  );
  // 收尾：关掉弹层、取消勾选，别把「已选 1 条」的批量栏留给下一条用例
  await dialog.getByRole('button', { name: '取消' }).first().click();
  await page.waitForTimeout(300);
  const clear = page.getByRole('button', { name: '清空选择' }).first();
  if (await clear.count()) {
    await clear.click();
    await page.waitForTimeout(300);
  }
}

// 批量改完能整批撤回：回执条说清改成了什么；点撤回后每条都回到原值，
// 而「别人抢先改过的那条」不动 —— 别把别人的改动盖回去
/*
 * 这一组：把「能带走、能顺着走、能撤、不会被别人盖掉、附件能存」这五件事各验一遍。
 * 它开头就把假后端打回种子：自己造数据，不靠前序用例留下的状态。
 */
async function batch5Checks(page, label, base) {
  await page.evaluate(async () => {
    await fetch('http://localhost:8099/api/_reset', { method: 'POST' });
  });

  // ---------- ① 详情页导出处理记录 ----------
  await openPage(
    page,
    `${base}/tickets/T-1?from=${encodeURIComponent('status=open')}`,
    '.tds-activity',
  );
  await page.waitForTimeout(900);
  check(
    `${label} 处理记录：这一屏上有「导出 CSV」`,
    (await page.locator('.tds-activity-export').count()) === 1,
  );
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('.tds-activity-export').first().click(),
  ]);
  const actFile = download.suggestedFilename();
  check(
    `${label} 处理记录：文件按记录编号与日期命名`,
    /^tickets-activity-T-1-\d{8}\.csv$/.test(actFile),
    actFile,
  );
  const actCsv = fs.readFileSync(await download.path(), 'utf8');
  check(
    `${label} 处理记录：表头是时间/操作人/字段/原值/新值`,
    /时间,操作人,字段,原值,新值/.test(actCsv.split(/\r?\n/)[0] ?? ''),
    actCsv.split(/\r?\n/)[0] ?? '',
  );
  const listedRows = await page.locator('.tds-activity-item').count();
  const csvRows = actCsv.trim().split(/\r?\n/).length - 1;
  check(
    `${label} 处理记录：导出的条数就是屏上那几条`,
    csvRows === listedRows,
    `csv=${csvRows} 屏上=${listedRows}`,
  );

  // ---------- ② 上一条 / 下一条跟着来源筛选走 ----------
  const doingIds = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets?status=doing&page=1&pageSize=200', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    const body = await res.json();
    return (body.rows ?? []).map((row) => row.id);
  });
  await openPage(page, `${base}/tickets?status=doing&pageSize=20`);
  await page.waitForTimeout(800);
  await page
    .locator('tbody tr')
    .first()
    .click({ position: { x: 320, y: 14 } });
  await page.waitForTimeout(1500);
  const positionText = (await page.locator('.tds-detail-nav').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  check(
    `${label} 上下条：位置说明按进来那一屏算，不是全表`,
    positionText.includes(`/ ${doingIds.length} 条`),
    positionText,
  );
  await page.locator('.tds-detail-nav a').last().click();
  await page.waitForTimeout(1500);
  const nextId = new URL(page.url()).pathname.split('/').pop();
  check(
    `${label} 上下条：下一条还在「处理中」那一屏里`,
    doingIds.includes(nextId),
    `${nextId} 不在 ${doingIds.join(',')}`,
  );

  // ---------- ③ 撤回窗口跨刷新还在 ----------
  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(800);
  const boxes = page.locator('tbody tr .t-checkbox');
  for (let i = 0; i < 2; i += 1) {
    await boxes.nth(i).scrollIntoViewIfNeeded();
    await boxes.nth(i).click({ force: true });
    await page.waitForTimeout(200);
  }
  await page.getByRole('button', { name: '批量修改' }).first().click();
  await page.waitForTimeout(500);
  const undoDialog = page.locator('.t-dialog').first();
  const undoRow = undoDialog.locator('.tds-batch-row').nth(1);
  await undoRow.getByText('状态', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await undoRow.getByText('已完成', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await undoDialog.getByRole('button', { name: '确定修改' }).first().click();
  await page.waitForTimeout(1800);
  check(`${label} 撤回窗口：改完先有回执条`, (await page.locator('.tds-notice').count()) === 1);
  // 刷新这一页：窗口是从 sessionStorage 读回来的
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1200);
  check(`${label} 撤回窗口：刷新之后回执还在`, (await page.locator('.tds-notice').count()) === 1);
  await page.locator('.tds-notice__action').first().click();
  await page.waitForTimeout(2400);
  const undoToast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 撤回窗口：刷新后照样整批退回去`, /已撤回 2 条/.test(undoToast), undoToast);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1000);
  check(
    `${label} 撤回窗口：撤完再刷新，回执不会再冒出来`,
    (await page.locator('.tds-notice').count()) === 0,
  );

  // ---------- ④ 共享视图逐条 CAS：撞车时谁输谁看见对方 ----------
  // 注意：page.evaluate 的函数体在浏览器里跑，Node 侧的变量得一个个传进去
  const apiBase = 'http://localhost:8099/api';
  const sharedKey = encodeURIComponent('views:tickets');
  const readShared = () =>
    page.evaluate(
      async (arg) => {
        const res = await fetch(`${arg.api}/shared-preferences/${arg.key}`, {
          headers: { Authorization: 'Bearer mock-u-admin' },
        });
        return res.ok ? res.json() : null;
      },
      { api: apiBase, key: sharedKey },
    );
  const viewHintText = async () =>
    (
      (await page
        .locator('.tds-views .tds-hint')
        .first()
        .innerText()
        .catch(() => '')) || ''
    ).replace(/\s+/g, ' ');
  const conflictText = async () =>
    (
      (await page
        .locator('.tds-conflict')
        .first()
        .innerText()
        .catch(() => '')) || ''
    ).replace(/\s+/g, ' ');

  await openPage(page, `${base}/tickets?status=open`);
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: '存为视图' }).first().click();
  await page.waitForTimeout(400);
  await page.locator('.tds-views input').first().fill('待处理清单');
  await page.getByRole('button', { name: '保存', exact: true }).first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '共享给同事' }).first().click();
  await page.waitForTimeout(1600);
  const firstShared = await readShared();
  const sharedEntryId = firstShared?.value?.[0]?.id ?? '';
  check(
    `${label} 逐条 CAS：发布按条写，回来 rev=1 并记在我名下`,
    firstShared?.value?.[0]?.rev === 1 && firstShared?.value?.[0]?.owner === 'u-admin',
    JSON.stringify(firstShared?.value?.[0] ?? null),
  );

  // 接口自己的规矩：不带 If-Match 就不给写，也不提供「谁最后写谁赢」
  const noMatch = await page.evaluate(
    async (arg) => {
      const res = await fetch(`${arg.api}/shared-views/${arg.key}/${arg.id}`, {
        method: 'PUT',
        headers: { Authorization: 'Bearer mock-u-editor', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, view: { name: '没带版本', search: '', pinned: false } }),
      });
      return res.status;
    },
    { api: apiBase, key: sharedKey, id: sharedEntryId },
  );
  check(`${label} 逐条 CAS：不带 If-Match 直接 428 挡住`, noMatch === 428, `status=${noMatch}`);

  // 同事真的插队：拿着他看到的第 1 版改成了第 2 版
  const stolen = await page.evaluate(
    async (arg) => {
      const res = await fetch(`${arg.api}/shared-views/${arg.key}/${arg.id}`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer mock-u-editor',
          'Content-Type': 'application/json',
          'If-Match': '1',
        },
        body: JSON.stringify({
          version: 1,
          view: { name: '工单编辑的视图', search: 'status=doing', pinned: false },
        }),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    { api: apiBase, key: sharedKey, id: sharedEntryId },
  );
  check(
    `${label} 逐条 CAS：同事带着他看到的版本把它改成了第 2 版`,
    stolen.status === 200 && stolen.body?.rev === 2,
    JSON.stringify(stolen.body ?? null),
  );

  // 页面还以为自己是第 1 版：点「取消共享」该被 409 挡住
  await page.getByRole('button', { name: '取消共享' }).first().click();
  await page.waitForTimeout(1600);
  const conflict = await conflictText();
  check(
    `${label} 逐条 CAS：撞车时出提示条，说清是谁改的`,
    /刚被别人改过/.test(conflict) && /工单编辑/.test(conflict),
    conflict.slice(0, 120),
  );
  check(
    `${label} 逐条 CAS：撤共享撞车给的是「照样撤掉」，不是「用我这版覆盖」`,
    /照样撤掉/.test(conflict) && /他刚改过这条/.test(conflict),
    conflict.slice(0, 120),
  );
  const kept = await readShared();
  check(
    `${label} 逐条 CAS：我还没点之前一条都没动，共享区还是他那版`,
    kept?.value?.[0]?.rev === 2 && kept?.value?.[0]?.owner === 'u-editor',
    JSON.stringify(kept?.value?.[0] ?? null),
  );

  // 点「照样撤掉」：拿 409 给的 rev 再删一次，这次才真撤
  await page.getByRole('button', { name: '照样撤掉' }).first().click();
  await page.waitForTimeout(1600);
  const afterUnshare = await readShared();
  check(
    `${label} 逐条 CAS：「照样撤掉」之后共享区真的空了`,
    afterUnshare === null,
    JSON.stringify(afterUnshare),
  );
  check(
    `${label} 逐条 CAS：撤完说「已取消共享」，冲突条收掉`,
    /已取消共享/.test(await viewHintText()) && (await page.locator('.tds-conflict').count()) === 0,
    await viewHintText(),
  );

  // 发布撞车：同事趁我还没点就先把同一条建了出来，我这一点就该被挡
  await page.evaluate(
    async (arg) => {
      await fetch(`${arg.api}/shared-views/${arg.key}/${arg.id}`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer mock-u-editor',
          'Content-Type': 'application/json',
          'If-Match': '0',
        },
        body: JSON.stringify({
          version: 1,
          view: { name: '工单编辑的视图', search: 'status=doing', pinned: false },
        }),
      });
    },
    { api: apiBase, key: sharedKey, id: sharedEntryId },
  );
  await page.getByRole('button', { name: '共享给同事' }).first().click();
  await page.waitForTimeout(1600);
  check(
    `${label} 逐条 CAS：发布撞车时主按钮是「用我这版覆盖」`,
    /用我这版覆盖/.test(await conflictText()),
    (await conflictText()).slice(0, 120),
  );
  await page.getByRole('button', { name: '用我这版覆盖' }).first().click();
  await page.waitForTimeout(1600);
  const overwritten = await readShared();
  check(
    `${label} 逐条 CAS：点「用我这版覆盖」才真写，回来后是我名下的第 2 版`,
    overwritten?.value?.[0]?.owner === 'u-admin' && overwritten?.value?.[0]?.rev === 2,
    JSON.stringify(overwritten?.value?.[0] ?? null),
  );

  // 再让同事改成第 3 版，这次选放弃：不写就是不写
  await page.evaluate(
    async (arg) => {
      await fetch(`${arg.api}/shared-views/${arg.key}/${arg.id}`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer mock-u-editor',
          'Content-Type': 'application/json',
          'If-Match': '2',
        },
        body: JSON.stringify({
          version: 1,
          view: { name: '工单编辑的视图', search: 'status=doing', pinned: false },
        }),
      });
    },
    { api: apiBase, key: sharedKey, id: sharedEntryId },
  );
  await page.getByRole('button', { name: '取消共享' }).first().click();
  await page.waitForTimeout(1600);
  check(
    `${label} 逐条 CAS：又撞一次，提示条还在，说的是同一件事`,
    /刚被别人改过/.test(await conflictText()),
    (await conflictText()).slice(0, 120),
  );
  await page.getByRole('button', { name: '放弃，看他的' }).first().click();
  await page.waitForTimeout(1400);
  const afterDrop = await readShared();
  check(
    `${label} 逐条 CAS：放弃就真不写，共享区还是他那版`,
    afterDrop?.value?.[0]?.owner === 'u-editor' &&
      afterDrop?.value?.[0]?.rev === 3 &&
      (await page.locator('.tds-conflict').count()) === 0,
    JSON.stringify(afterDrop?.value?.[0] ?? null),
  );
  check(
    `${label} 逐条 CAS：放弃之后回一句「已改成他那版」`,
    /已改成他那版/.test(await viewHintText()),
    await viewHintText(),
  );

  // 收尾：把共享区清干净，下一端从空状态开始
  await page.evaluate(
    async (arg) => {
      await fetch(`${arg.api}/shared-preferences/${arg.key}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
    },
    { api: apiBase, key: sharedKey },
  );

  // ---------- ⑤ 客户：合同扫描件 ----------
  await openPage(page, `${base}/customers`);
  await page.waitForTimeout(800);
  const custRow = (await page.locator('tbody tr').first().innerText()).replace(/\s+/g, ' ');
  check(`${label} 客户合同：列表里出附件摘要`, /2 个附件/.test(custRow), custRow.slice(0, 90));
  await openPage(page, `${base}/customers/C-1001`, 'h1');
  await page.waitForTimeout(1000);
  const custBody = await page.locator('body').innerText();
  check(
    `${label} 客户合同：详情里摆出两份扫描件`,
    custBody.includes('合同扫描件') &&
      custBody.includes('云仓年度框架合同-2024.pdf') &&
      custBody.includes('补充协议-2025扫描件.jpg'),
  );
  await page.getByRole('button', { name: '编辑客户' }).first().click();
  await page.waitForTimeout(800);
  const custDialog = await page.locator('.t-dialog').first().innerText();
  check(`${label} 客户合同：编辑弹层里也有这一栏`, custDialog.includes('合同扫描件'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
}

async function batchUndoChecks(page, label, base) {
  const openIds = () =>
    page.evaluate(async () => {
      const res = await fetch('http://localhost:8099/api/tickets?status=open&page=1&pageSize=200', {
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
      const body = await res.json();
      return (body.rows ?? []).map((row) => row.id);
    });

  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);
  const beforeIds = await openIds();
  const targets = beforeIds.slice(0, 2);
  check(`${label} 批量撤回：起手有两条待处理可勾`, targets.length === 2, `${beforeIds.length} 条`);

  const boxes = page.locator('tbody tr .t-checkbox');
  for (let i = 0; i < 2; i += 1) {
    await boxes.nth(i).scrollIntoViewIfNeeded();
    await boxes.nth(i).click({ force: true });
    await page.waitForTimeout(250);
  }

  await page.getByRole('button', { name: '批量修改' }).first().click();
  await page.waitForTimeout(500);
  const dialog = page.locator('.t-dialog').first();
  const only = dialog.locator('.tds-batch-row').nth(1);
  await only.getByText('状态', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await only.getByText('处理中', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await dialog.getByRole('button', { name: '确定修改' }).first().click();
  await page.waitForTimeout(1600);

  // 回执条：说清几条、改成了什么，并挂两个出口
  const notice = page.locator('.tds-notice').first();
  check(`${label} 批量撤回：改完列表上方出现回执条`, (await notice.count()) === 1);
  const noticeText = (await notice.innerText().catch(() => '')).replace(/\s+/g, ' ');
  check(
    `${label} 批量撤回：回执说清几条改成了什么`,
    /刚把 2 条改成状态 处理中/.test(noticeText),
    noticeText.slice(0, 60),
  );
  check(
    `${label} 批量撤回：回执上有「撤回这次批量」与「知道了」`,
    (await notice.locator('.tds-notice__action').count()) === 1 &&
      (await notice.locator('.tds-notice__dismiss').count()) === 1,
  );

  // 别人抢先改过其中一条：撤回时该跳它，另一条照退
  const hijacked = targets[1];
  const stolen = await page.evaluate(async (id) => {
    const res = await fetch(`http://localhost:8099/api/tickets/${id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'open' }),
    });
    return res.ok;
  }, hijacked);
  check(`${label} 批量撤回：造一条「别人抢先改回」的记录`, stolen === true);

  await notice.locator('.tds-notice__action').first().click();
  await page.waitForTimeout(2200);
  const toast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 批量撤回：只退没被碰过的那条，另一条报出来`,
    /撤回 1 条；1 条已被人改过/.test(toast),
    toast || '没有 toast',
  );
  check(
    `${label} 批量撤回：撤完回执条自己收起来`,
    (await page.locator('.tds-notice').count()) === 0,
  );

  const stored = await page.evaluate(
    async ([a, b]) => {
      const read = async (id) => {
        const res = await fetch(`http://localhost:8099/api/tickets/${id}`, {
          headers: { Authorization: 'Bearer mock-u-admin' },
        });
        return res.ok ? res.json() : null;
      };
      return [await read(a), await read(b)];
    },
    [targets[0], hijacked],
  );
  check(
    `${label} 批量撤回：真改回了原值`,
    stored[0]?.status === 'open' && stored[1]?.status === 'open',
    `${stored[0]?.id}=${stored[0]?.status} ${stored[1]?.id}=${stored[1]?.status}`,
  );

  // 再改一批，用「知道了」关掉：值留着，回执走
  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);
  const one = page.locator('tbody tr .t-checkbox').first();
  await one.scrollIntoViewIfNeeded();
  await one.click({ force: true });
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '批量修改' }).first().click();
  await page.waitForTimeout(500);
  const single = dialog.locator('.tds-batch-row').nth(1);
  await single.getByText('优先级', { exact: true }).first().click();
  await page.waitForTimeout(250);
  await single.getByText('P0 紧急', { exact: true }).first().click();
  await page.waitForTimeout(250);
  await dialog.getByRole('button', { name: '确定修改' }).first().click();
  await page.waitForTimeout(1600);
  const closing = page.locator('.tds-notice').first();
  check(`${label} 批量撤回：只改一个字段时回执说的是字段名`, (await closing.count()) === 1);
  const closingText = (await closing.innerText().catch(() => '')).replace(/\s+/g, ' ');
  check(
    `${label} 批量撤回：回执按字段名念`,
    /刚把 1 条改成优先级 P0 紧急/.test(closingText),
    closingText.slice(0, 60),
  );
  await closing.locator('.tds-notice__dismiss').first().click();
  await page.waitForTimeout(600);
  check(
    `${label} 批量撤回：点「知道了」只收起回执，不回退`,
    (await page.locator('.tds-notice').count()) === 0,
  );
}

// 撤回一条处理记录：改回去、值真回来了、这件事本身也进流水；值已经变了的那条不给按钮
async function revertChecks(page, label, base) {
  // 先改一次工时，让「处理记录」最新一条是本轮改动 —— 只有这样才有可撤的那条
  const seeded = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets/T-1', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ hours: 12 }),
    });
    return res.ok;
  });
  check(`${label} 撤回：先把工时改成 12，造一条能撤的流水`, seeded === true);

  // 详情页没有表格行：等「处理记录」那一块出来就算画完了
  await openPage(page, `${base}/tickets/T-1`, '.tds-activity');
  await page.waitForTimeout(1400);
  await page.locator('.tds-activity').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  const first = page.locator('.tds-activity-item').first();
  const firstText = (await first.innerText()).replace(/\s+/g, ' ');
  check(
    `${label} 撤回：最新一条就是刚才那次改动`,
    /从 6 改成 12/.test(firstText),
    firstText.slice(0, 90),
  );

  const undo = first.locator('.tds-activity-revert');
  check(`${label} 撤回：这条右侧挂出「撤回」`, (await undo.count()) === 1);

  await undo.click();
  await page.waitForTimeout(1800);
  const toast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 撤回：回执说清撤回的是哪个字段`,
    /已把预计工时（小时）撤回/.test(toast),
    toast || '没有 toast',
  );

  const afterText = (await page.locator('.tds-activity-item').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  check(
    `${label} 撤回：改回去这件事本身也进流水`,
    /从 12 改成 6/.test(afterText),
    afterText.slice(0, 90),
  );

  const stored = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets/T-1', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    return res.ok ? res.json() : null;
  });
  check(`${label} 撤回：工时真回到 6 了`, Number(stored?.hours) === 6, `hours=${stored?.hours}`);

  // 撤不回的那条不给按钮：它改的是「6 → 12」，现在值已经是 6，再撤一次等于把中间那次也抹掉
  const staleButtons = await page
    .locator('.tds-activity-item')
    .nth(1)
    .locator('.tds-activity-revert')
    .count();
  check(
    `${label} 撤回：值已经不是它改成的那个值，就不给按钮`,
    staleButtons === 0,
    `按钮数 ${staleButtons}`,
  );
}

// 详情页按字段筛流水：一条单子被改过几轮之后，「工时到底被谁动过」得能只看这一列
async function activityFilterChecks(page, label, base) {
  await openPage(page, `${base}/tickets/T-1`, '.tds-activity');
  await page.waitForTimeout(1100);
  const section = page.locator('.tds-activity').first();
  await section.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  const allRows = await section.locator('.tds-activity-item').count();
  const seg = section.locator('.tds-seg').first();
  check(
    `${label} 流水筛选：处理记录里有一行按字段筛`,
    (await seg.count()) === 1,
    `seg ${await seg.count()}`,
  );
  const segText = (await seg.innerText().catch(() => '')).replace(/\s+/g, ' ');
  check(
    `${label} 流水筛选：选项是「全部字段」加上真出现过的字段`,
    /全部字段/.test(segText) && /预计工时（小时）/.test(segText),
    segText.slice(0, 80),
  );

  // 只看工时：筛出来的每一条都得是那个字段，条数也该跟着变
  await seg.getByText('预计工时（小时）', { exact: true }).first().click();
  await page.waitForTimeout(700);
  const hoursRows = await section.locator('.tds-activity-item').count();
  const lines = await section.locator('.tds-activity-line').allInnerTexts();
  check(
    `${label} 流水筛选：只看工时，剩下全是工时那几条`,
    hoursRows > 0 && hoursRows < allRows && lines.every((line) => /工时/.test(line)),
    `${allRows} → ${hoursRows}`,
  );
  const countText = (
    await section
      .locator('.tds-activity-count')
      .innerText()
      .catch(() => '')
  ).trim();
  check(
    `${label} 流水筛选：条数跟着筛出来的走`,
    new RegExp(`共 ${hoursRows} 条`).test(countText),
    countText,
  );

  // 点回全部：一行不少地回来
  await seg.getByText('全部字段', { exact: true }).first().click();
  await page.waitForTimeout(700);
  const backRows = await section.locator('.tds-activity-item').count();
  check(
    `${label} 流水筛选：点回「全部字段」恢复原样`,
    backRows === allRows,
    `${hoursRows} → ${backRows}（应回到 ${allRows}）`,
  );
}

async function runVue(browser) {
  // 语言钉死中文：CI 的 chromium 默认是 en-US，不钉的话「工单详情」「新建工单」这些断言
  // 在本地能过、到 CI 全红。断言要验的是字典切换，不该跟着浏览器语言漂。
  // 剪贴板权限要显式给：headless 里 writeText 会被拒，不看权限的用例就测不到「链接已复制」
  const context = await browser.newContext({
    locale: 'zh-CN',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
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
  await toastChecks(page, 'Vue', VUE);
  await reverseChecks(page, 'Vue', VUE);
  await overdueChecks(page, 'Vue', VUE);
  await localeChecks(page, 'Vue', VUE);
  await i18nChecks(page, 'Vue', VUE);
  await visualChecks(page, 'Vue', VUE);
  await importChecks(page, 'Vue', VUE);
  await attachmentChecks(page, 'Vue', VUE);
  await navChecks(page, 'Vue', VUE);
  await shareChecks(page, 'Vue', VUE);
  await sharedViewChecks(page, 'Vue', VUE);
  await batchEditChecks(page, 'Vue', VUE);
  await batchMultiFieldChecks(page, 'Vue', VUE);
  await batchUndoChecks(page, 'Vue', VUE);
  await revertChecks(page, 'Vue', VUE);
  await activityFilterChecks(page, 'Vue', VUE);
  await tabSyncChecks(context, page, 'Vue', VUE);
  await batch5Checks(page, 'Vue', VUE);
  await round3Checks(page, 'Vue', VUE);
  await totalChecks(page, 'Vue', VUE);
  await historyChecks(page, 'Vue', VUE);
  await cellEditChecks(page, 'Vue', VUE);
  await groupChecks(page, 'Vue', VUE);
  await context.close();
}

async function runReact(browser) {
  // 剪贴板权限要显式给：headless 里 writeText 会被拒，不看权限的用例就测不到「链接已复制」
  const context = await browser.newContext({
    locale: 'zh-CN',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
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
  await toastChecks(page, 'React', REACT);
  await reverseChecks(page, 'React', REACT);
  await overdueChecks(page, 'React', REACT);
  await localeChecks(page, 'React', REACT);
  await i18nChecks(page, 'React', REACT);
  await visualChecks(page, 'React', REACT);
  await importChecks(page, 'React', REACT);
  await attachmentChecks(page, 'React', REACT);
  await navChecks(page, 'React', REACT);
  await shareChecks(page, 'React', REACT);
  await sharedViewChecks(page, 'React', REACT);
  await batchEditChecks(page, 'React', REACT);
  await batchMultiFieldChecks(page, 'React', REACT);
  await batchUndoChecks(page, 'React', REACT);
  await revertChecks(page, 'React', REACT);
  await activityFilterChecks(page, 'React', REACT);
  await tabSyncChecks(context, page, 'React', REACT);
  await batch5Checks(page, 'React', REACT);
  await round3Checks(page, 'React', REACT);
  await totalChecks(page, 'React', REACT);
  await historyChecks(page, 'React', REACT);
  await cellEditChecks(page, 'React', REACT);
  await groupChecks(page, 'React', REACT);
  await context.close();
}

// 本轮三项：整屏预置（分享/套用）、服务端操作单（清掉本地回执也能撤）、附件失败留行重试
async function round3Checks(page, label, base) {
  await page.evaluate(async () => {
    await fetch('http://localhost:8099/api/_reset', { method: 'POST' });
  });

  // ---------- ① 分享这一屏：复制出来的是这一屏的查询串 ----------
  await openPage(page, `${base}/tickets?status=open&pageSize=20&sort=dueAt:desc`);
  await page.waitForTimeout(900);
  check(
    `${label} 整屏预置：列表头上有「分享这一屏」「套用预置」`,
    // 三颗：预置两颗 + 操作单历史一颗；用名字认，别用数量认死
    (await page.getByRole('button', { name: '分享这一屏' }).count()) === 1 &&
      (await page.getByRole('button', { name: '套用预置' }).count()) === 1,
  );

  let clip = '';
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'])
    .catch(() => null);
  await page.getByRole('button', { name: '分享这一屏' }).first().click();
  await page.waitForTimeout(700);
  clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  const copiedToast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 整屏预置：点一下就复制了，还给一句提示`,
    /已复制/.test(copiedToast) || clip !== '',
    `toast=${copiedToast} clip=${clip}`,
  );
  check(
    `${label} 整屏预置：复制的是一行能念出来的 JSON`,
    clip.includes('"kind":"tds-screen"') && clip.includes('"v":1') && clip.includes('status=open'),
    clip,
  );
  const clipQuery = (() => {
    try {
      return JSON.parse(clip).query;
    } catch {
      return '';
    }
  })();
  check(
    `${label} 整屏预置：筛选、每页条数、排序都装进去了`,
    /status=open/.test(clipQuery) && /pageSize=20/.test(clipQuery) && /sort=dueAt/.test(clipQuery),
    clipQuery,
  );

  // ---------- ② 套用预置：粘回来就还原同一屏 ----------
  await page.getByRole('button', { name: '套用预置' }).first().click();
  await page.waitForTimeout(500);
  check(
    `${label} 整屏预置：点「套用预置」先开一个粘贴框`,
    (await page.locator('.tds-preset-panel').count()) === 1,
  );
  await page
    .locator('.tds-preset-input')
    .first()
    .fill(
      `同事发来的：{"kind":"tds-screen","v":1,"query":"status=doing&pageSize=10","at":"2026-12-25"} 就这样`,
    );
  await page.locator('.tds-preset-panel').getByRole('button', { name: '套用' }).first().click();
  await page.waitForTimeout(2000);
  const appliedSearch = new URL(page.url()).search;
  check(
    `${label} 整屏预置：套用后地址里的筛选跟着变`,
    /status=doing/.test(appliedSearch) && /pageSize=10/.test(appliedSearch),
    appliedSearch,
  );
  const doingTotal = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets?status=doing&pageSize=200', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    const body = await res.json();
    return body.total;
  });
  await page.waitForTimeout(600);
  check(
    `${label} 整屏预置：表里那几行就是「处理中」那一屏`,
    (await page.locator('tbody tr').count()) === doingTotal,
    `行=${await page.locator('tbody tr').count()} 接口=${doingTotal}`,
  );

  // 前后带聊天文字也认；读不懂的那种就停在原地，别把人带跑
  const beforeBad = page.url();
  await page.getByRole('button', { name: '套用预置' }).first().click();
  await page.waitForTimeout(500);
  await page.locator('.tds-preset-input').first().fill('随便一句话，里面没有预置');
  await page.locator('.tds-preset-panel').getByRole('button', { name: '套用' }).first().click();
  await page.waitForTimeout(800);
  check(
    `${label} 整屏预置：读不懂就原地不动，也不关框`,
    page.url() === beforeBad && (await page.locator('.tds-preset-panel').count()) === 1,
  );
  const badHint = await page
    .locator('.tds-preset-panel')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 整屏预置：框里说清哪里不对`, /读不懂/.test(badHint), badHint);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // ---------- ③ 服务端操作单：把本地回执抹掉，撤销照样能走 ----------
  await openPage(page, `${base}/tickets?status=open&pageSize=20`);
  await page.waitForTimeout(900);
  const boxes = page.locator('tbody tr .t-checkbox');
  for (let i = 0; i < 2; i += 1) {
    await boxes.nth(i).scrollIntoViewIfNeeded();
    await boxes.nth(i).click({ force: true });
    await page.waitForTimeout(200);
  }
  await page.getByRole('button', { name: '批量修改' }).first().click();
  await page.waitForTimeout(500);
  const batchDialog = page.locator('.t-dialog').first();
  const statusRow = batchDialog.locator('.tds-batch-row').nth(1);
  await statusRow.getByText('状态', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await statusRow.getByText('处理中', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await batchDialog.getByRole('button', { name: '确定修改' }).first().click();
  await page.waitForTimeout(1800);
  check(`${label} 操作单：改完先有回执条`, (await page.locator('.tds-notice').count()) === 1);

  const cleared = await page.evaluate(() =>
    Object.keys(sessionStorage).filter((key) => key.includes('batch-undo')),
  );
  await page.evaluate(() => {
    Object.keys(sessionStorage)
      .filter((key) => key.includes('batch-undo'))
      .forEach((key) => sessionStorage.removeItem(key));
  });
  check(`${label} 操作单：本地那份回执确实被抹掉了`, cleared.length === 1, cleared.join(','));

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1600);
  const restoredText = await page
    .locator('.tds-notice')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 操作单：本地没有回执，回执条从服务端捡回来`,
    (await page.locator('.tds-notice').count()) === 1 && /撤回这次批量/.test(restoredText),
    restoredText.replace(/\s+/g, ' '),
  );
  const serverBatch = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets/batches/latest', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    const body = await res.json();
    return body.batch ? `${body.batch.id}:${body.batch.rows.length}` : '';
  });
  check(`${label} 操作单：服务端留着这张单子`, /^B\d+:\d+$/.test(serverBatch), serverBatch);

  await page.locator('.tds-notice__action').first().click();
  await page.waitForTimeout(2400);
  const serverUndoToast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  check(`${label} 操作单：按单子一次退干净`, /已撤回 2 条/.test(serverUndoToast), serverUndoToast);
  const doingLeft = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets?status=doing&pageSize=200', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    const body = await res.json();
    return body.total;
  });
  check(
    `${label} 操作单：退回去之后「处理中」不多这两条`,
    doingLeft === doingTotal,
    String(doingLeft),
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1400);
  check(
    `${label} 操作单：撤过再刷新，回执不会复活`,
    (await page.locator('.tds-notice').count()) === 0,
  );

  // ---------- ④ 附件：传失败留一行，点重试原文件再传 ----------
  await openPage(page, `${base}/customers`, 'tbody tr');
  await page.waitForTimeout(900);
  await page
    .getByRole('button', { name: /新建客户|新建/ })
    .first()
    .click();
  await page.waitForTimeout(800);
  check(`${label} 附件：表单里有拖放区`, (await page.locator('.tds-attach-drop').count()) === 1);

  await page.route('**/api/upload', (route) => route.fulfill({ status: 500, body: 'boom' }));
  await page
    .locator('.tds-attach-input')
    .first()
    .setInputFiles({
      name: '对账说明.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 smoke'),
    });
  await page.waitForTimeout(1600);
  check(
    `${label} 附件：传不上去也留一行，不让人重挑文件`,
    (await page.locator('.tds-attach-item.is-failed').count()) === 1,
  );
  const failedText = await page
    .locator('.tds-attach-item.is-failed')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 附件：失败那行写着文件名和原因`,
    /对账说明\.pdf/.test(failedText) && /失败/.test(failedText),
    failedText.replace(/\s+/g, ' '),
  );
  check(`${label} 附件：行尾有「重试」`, (await page.locator('.tds-attach-retry').count()) === 1);

  await page.unroute('**/api/upload');
  await page.locator('.tds-attach-retry').first().click();
  await page.waitForTimeout(2200);
  check(
    `${label} 附件：重试成功后失败行消失`,
    (await page.locator('.tds-attach-item.is-failed').count()) === 0,
  );
  const attachList = await page
    .locator('.tds-attach-list')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 附件：重试传上去的就是那个文件`,
    /对账说明\.pdf/.test(attachList) && (await page.locator('.tds-attach-item').count()) === 1,
    attachList.replace(/\s+/g, ' '),
  );

  // 拖着文件经过时给个高亮：以前变量名拼错，这条样式从没亮过
  await page.evaluate(() => {
    const drop = document.querySelector('.tds-attach-drop');
    const event = document.createEvent('Event');
    event.initEvent('dragover', true, true);
    drop.dispatchEvent(event);
  });
  await page.waitForTimeout(300);
  check(
    `${label} 附件：拖着文件经过时拖放区会亮`,
    (await page.locator('.tds-attach-drop.is-drag').count()) === 1,
  );
  await page.evaluate(() => {
    const drop = document.querySelector('.tds-attach-drop');
    const event = document.createEvent('Event');
    event.initEvent('dragleave', true, true);
    drop.dispatchEvent(event);
  });
  await page.waitForTimeout(300);
  check(
    `${label} 附件：拖出去就灭`,
    (await page.locator('.tds-attach-drop.is-drag').count()) === 0,
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}

/**
 * 列表合计行：底部那行数字要跟着「筛选后的全部命中行」走，
 * 不是这一页的小计 —— 换个 pageSize 数字不该变，换个筛选数字必须变。
 */
async function totalChecks(page, label, base) {
  // 页面口径的格式化：千分位 + 最多两位小数（与 formatTotal 一致）
  const fmt = (value) =>
    value === null || value === undefined
      ? '—'
      : Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });

  const apiTotals = async (query, token = 'mock-u-admin') => {
    const payload = await page.evaluate(
      async ({ q, tk }) => {
        const res = await fetch(`http://localhost:8099/api/${q}`, {
          headers: { Authorization: `Bearer ${tk}` },
        });
        return res.ok ? res.json() : null;
      },
      { q: query, tk: token },
    );
    return payload?.totals ?? null;
  };

  const footText = async () =>
    (
      (await page
        .locator('.tds-table tfoot')
        .first()
        .innerText()
        .catch(() => '')) ?? ''
    )
      .replace(/\s+/g, ' ')
      .trim();

  // ---------- ① 工单列表底部有合计，数字与接口一致 ----------
  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.waitForTimeout(1000);
  const allTotals = await apiTotals('tickets?pageSize=20');
  check(
    `${label} 合计行：工单列表底部有一行合计，首格写着「合计」`,
    (await page.locator('.tds-table tfoot').count()) === 1 && (await footText()).startsWith('合计'),
    await footText(),
  );
  check(
    `${label} 合计行：工时合计与接口给的数一致`,
    allTotals !== null && (await footText()).includes(fmt(allTotals.hours)),
    `foot=${await footText()} api=${JSON.stringify(allTotals)}`,
  );

  // ---------- ② 不是当前页小计：每页 5 条时合计还是全量 ----------
  await openPage(page, `${base}/tickets?pageSize=5`);
  await page.waitForTimeout(1000);
  const rowsOnPage = await page.locator('tbody tr').count();
  check(
    `${label} 合计行：一页只有 5 行时合计仍是全量口径（不是这一页小计）`,
    rowsOnPage === 5 && (await footText()).includes(fmt(allTotals.hours)),
    `行数=${rowsOnPage} foot=${await footText()}`,
  );

  // ---------- ③ 换筛选，合计跟着变 ----------
  await openPage(page, `${base}/tickets?status=done&pageSize=20`);
  await page.waitForTimeout(1000);
  const doneTotals = await apiTotals('tickets?status=done&pageSize=20');
  check(
    `${label} 合计行：筛成「已完成」后合计跟着变，仍与接口一致`,
    doneTotals !== null &&
      (await footText()).includes(fmt(doneTotals.hours)) &&
      !(await footText()).includes(fmt(allTotals.hours)),
    `foot=${await footText()} api=${JSON.stringify(doneTotals)}`,
  );

  // ---------- ④ 求和与平均两种口径各就各位 ----------
  await openPage(page, `${base}/customers?pageSize=20`);
  await page.waitForTimeout(1000);
  const custTotals = await apiTotals('customers?pageSize=20');
  check(
    `${label} 合计行：授信额度求和、已用额度求平均，两列各算各的`,
    custTotals !== null &&
      (await footText()).includes(fmt(custTotals.creditLimit)) &&
      (await footText()).includes(fmt(custTotals.usedCredit)),
    `foot=${await footText()} api=${JSON.stringify(custTotals)}`,
  );

  // ---------- ⑤ 读权限挡住的字段不进合计 ----------
  const viewerTotals = await apiTotals('customers?pageSize=20', 'mock-u-viewer');
  check(
    `${label} 合计行：没额度查看权限的账号，回包里没有额度合计`,
    viewerTotals !== null && !('creditLimit' in viewerTotals) && !('usedCredit' in viewerTotals),
    JSON.stringify(viewerTotals),
  );

  // ---------- ⑥ 切英文：标签跟着换 ----------
  await page.getByRole('button', { name: '中文' }).click();
  await page.waitForTimeout(600);
  check(
    `${label} 合计行：切英文后首格写 Total`,
    (await footText()).startsWith('Total'),
    await footText(),
  );
  await page.getByRole('button', { name: 'English' }).click();
  await page.waitForTimeout(400);
}

/**
 * 操作单历史：改过的一批要能在右抽屉里翻出来，撤过的留痕、按钮收掉。
 * 这条链是「回执关掉之后怎么办」——所以每一步都从抽屉出发，不靠屏幕上方那条回执。
 */
async function historyChecks(page, label, base) {
  await page.evaluate(async () => {
    await fetch('http://localhost:8099/api/_reset', { method: 'POST' });
  });
  await openPage(page, `${base}/tickets?pageSize=20`);
  await page.waitForTimeout(900);

  // 勾两条改成「处理中」，造一批出来
  for (const index of [0, 1]) {
    const box = page.locator('tbody tr').nth(index).locator('.t-checkbox').first();
    await box.scrollIntoViewIfNeeded();
    await box.click({ force: true });
    await page.waitForTimeout(250);
  }
  await page.getByRole('button', { name: '批量修改' }).first().click();
  // 等批量弹层真的画出来：这一屏上还有别的 Dialog（预置、导入），按「有改动清单」认人
  await page.locator('.tds-batch-rows').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  const dialog = page
    .locator('.t-dialog')
    .filter({ has: page.locator('.tds-batch-rows') })
    .first();
  await dialog.getByText('状态', { exact: true }).first().click();
  await page.waitForTimeout(350);
  await dialog.getByText('处理中', { exact: true }).first().click();
  await page.waitForTimeout(250);
  await dialog
    .getByRole('button', { name: /确定修改/ })
    .first()
    .click();
  await page.waitForTimeout(1800);

  check(
    `${label} 操作单历史：列表头上有「操作单历史」`,
    (await page.getByRole('button', { name: '操作单历史' }).count()) === 1,
  );
  await page.getByRole('button', { name: '操作单历史' }).first().click();
  await page.waitForTimeout(1400);
  check(
    `${label} 操作单历史：点开右抽屉，刚改的那批在里面`,
    (await page.locator('.tds-batch-item').count()) >= 1,
  );
  const opened = await page
    .locator('.tds-batch-item')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 操作单历史：一行说清时间、几条、改成什么、动了哪几条`,
    /条/.test(opened) && /处理中/.test(opened) && /T-/.test(opened),
    opened.replace(/\s+/g, ' '),
  );
  check(
    `${label} 操作单历史：还能撤的那张带按钮`,
    (await page.locator('.tds-batch-item-undo').count()) === 1,
  );

  // 从抽屉里撤回：单子变「已撤回」，按钮收掉，列表也跟着回来
  await page.locator('.tds-batch-item-undo').first().click();
  await page.waitForTimeout(2200);
  const undone = await page
    .locator('.tds-batch-item')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 操作单历史：撤过之后留痕说「已撤回」，按钮不再出现`,
    /已撤回/.test(undone) && (await page.locator('.tds-batch-item-undo').count()) === 0,
    undone.replace(/\s+/g, ' '),
  );
  const afterUndo = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8099/api/tickets/batches', {
      headers: { Authorization: 'Bearer mock-u-admin' },
    });
    const body = await res.json();
    return (body.rows ?? []).map((one) => ({ id: one.id, reverted: one.reverted }));
  });
  check(
    `${label} 操作单历史：服务端那张单子也标成已撤回`,
    afterUndo.length >= 1 && afterUndo[0].reverted === true,
    JSON.stringify(afterUndo),
  );

  // Esc 关掉抽屉：盖住半屏的东西要能被键盘收走
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  check(
    `${label} 操作单历史：按 Esc 关上`,
    (await page.locator('.tds-batch-drawer').count()) === 0,
  );

  // 没改过的业务：抽屉照样打得开，写一句「还没有批量改过」
  await openPage(page, `${base}/customers?pageSize=20`);
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: '操作单历史' }).first().click();
  await page.waitForTimeout(1200);
  const empty = await page
    .locator('.tds-batch-drawer-note')
    .first()
    .innerText()
    .catch(() => '');
  check(
    `${label} 操作单历史：没有单子时说「还没有批量改过」，不摆一张空表`,
    /还没有批量改过/.test(empty) && (await page.locator('.tds-batch-item').count()) === 0,
    empty.replace(/\s+/g, ' '),
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}

// ---------- ⑤ 就地改一格：点一下、改完、合计跟着走、撞车不静默 ----------
async function cellEditChecks(page, label, base) {
  await fetch(`${API}/_reset`, { method: 'POST' });
  await openPage(page, `${base}/tickets?pageSize=20`);

  const headers = await page.locator('thead th').allInnerTexts();
  const at = (text) => headers.findIndex((header) => header.includes(text));
  const idAt = at('编号');
  const statusAt = at('状态');
  const priorityAt = at('优先级');
  const hoursAt = at('预计工时');

  const firstRow = page.locator('tbody tr').first();
  const rowId = (await firstRow.locator('td').nth(idAt).innerText()).trim();

  // 三列可改、其余列不长按钮：整张表处处可点，反而没人敢动
  const editable = await firstRow.locator('button.tds-cell-editable').count();
  check(
    `${label} 就地改：状态、优先级、工时三列可改，其余列不长按钮`,
    editable === 3,
    `${editable} 个`,
  );

  const servedOf = (id) =>
    page.evaluate(
      async (arg) => {
        const res = await fetch(`${arg.api}/tickets/${arg.id}`, {
          headers: { Authorization: 'Bearer mock-u-admin' },
        });
        return res.ok ? await res.json() : null;
      },
      { api: API, id },
    );

  // 这一趟动过哪些字段，收尾按它写回去：反向区、详情页的事实卡都还依赖种子那份
  const before = await servedOf(rowId);

  // 点开状态格：候选与列里同一套文案
  await firstRow.locator('td').nth(statusAt).locator('button.tds-cell-editable').click();
  const select = page.locator('tbody tr').first().locator('select.tds-cell-control');
  await select.waitFor({ state: 'visible', timeout: 8000 });
  const options = await select.locator('option').allInnerTexts();
  check(
    `${label} 就地改：点状态格弹出下拉，三个候选都在`,
    options.length === 3 && options.includes('处理中'),
    options.join('/'),
  );

  // 选「待处理」：回执、行内标签、服务端一起变。种子首行本来就是「处理中」，
  // 挑一个真不一样的档位，不然这一步什么都没发出去也会「通过」
  await select.selectOption({ label: '待处理' });
  await page.waitForTimeout(900);
  const toast = await page
    .locator('.tds-toast')
    .first()
    .innerText()
    .catch(() => '');
  const tagText = await page.locator('tbody tr').first().locator('td').nth(statusAt).innerText();
  const served = await servedOf(rowId);
  check(
    `${label} 就地改：状态改成待处理，回执、标签、服务端一起变`,
    /改好了|Updated/.test(toast) && /待处理/.test(tagText) && served?.status === 'open',
    `toast=${toast} 标签=${tagText.replace(/\s+/g, '')} 服务端=${served?.status}`,
  );

  // 优先级：降一档（种子首行是 P0，再选 P0 等于没动）
  await page
    .locator('tbody tr')
    .first()
    .locator('td')
    .nth(priorityAt)
    .locator('button.tds-cell-editable')
    .click();
  const prioritySelect = page.locator('tbody tr').first().locator('select.tds-cell-control');
  await prioritySelect.waitFor({ state: 'visible', timeout: 8000 });
  await prioritySelect.selectOption({ label: 'P2 普通' });
  await page.waitForTimeout(900);
  const afterPriority = await servedOf(rowId);
  check(
    `${label} 就地改：优先级降到 P2，服务端跟着变`,
    afterPriority?.priority === 'p2',
    `priority=${afterPriority?.priority}`,
  );

  // 数字列：工时 +1 后回车，合计那一行一定跟着走（+1 就必然不是原来的数）
  const totalBefore = (await page.locator('.tds-table-total').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  const nextHours = Number(afterPriority?.hours ?? 1) + 1;
  await page
    .locator('tbody tr')
    .first()
    .locator('td')
    .nth(hoursAt)
    .locator('button.tds-cell-editable')
    .click();
  const hoursInput = page.locator('tbody tr').first().locator('input.tds-cell-control');
  await hoursInput.waitFor({ state: 'visible', timeout: 8000 });
  await hoursInput.fill(String(nextHours));
  await hoursInput.press('Enter');
  await page.waitForTimeout(900);
  const totalAfter = (await page.locator('.tds-table-total').first().innerText()).replace(
    /\s+/g,
    ' ',
  );
  const afterHours = await servedOf(rowId);
  check(
    `${label} 就地改：工时回车就生效，合计那一行跟着变`,
    afterHours?.hours === nextHours && totalBefore !== totalAfter,
    `服务端=${afterHours?.hours} 合计 ${totalBefore} → ${totalAfter}`,
  );

  // Esc：退出编辑，一个请求都不发
  await page
    .locator('tbody tr')
    .first()
    .locator('td')
    .nth(hoursAt)
    .locator('button.tds-cell-editable')
    .click();
  const cancelInput = page.locator('tbody tr').first().locator('input.tds-cell-control');
  await cancelInput.waitFor({ state: 'visible', timeout: 8000 });
  await cancelInput.press('Escape');
  await page.waitForTimeout(500);
  const afterCancel = await servedOf(rowId);
  check(
    `${label} 就地改：Esc 退出编辑，一个请求都不发`,
    afterCancel?.hours === nextHours && (await page.locator('.tds-cell-editing').count()) === 0,
    `服务端=${afterCancel?.hours}`,
  );

  // 撞车：别人先改了这条（页面还拿着旧版本），这一次改不进去，红边说清原因
  await page.evaluate(
    async (arg) => {
      await fetch(`${arg.api}/tickets/${arg.id}`, {
        method: 'PUT',
        headers: { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });
    },
    { api: API, id: rowId },
  );
  await page
    .locator('tbody tr')
    .first()
    .locator('td')
    .nth(statusAt)
    .locator('button.tds-cell-editable')
    .click();
  const conflictSelect = page.locator('tbody tr').first().locator('select.tds-cell-control');
  await conflictSelect.waitFor({ state: 'visible', timeout: 8000 });
  await conflictSelect.selectOption({ label: '处理中' });
  await page.waitForTimeout(1200);
  const errorCell = page.locator('.tds-cell-editing.is-error').first();
  const errorTitle = await errorCell.getAttribute('title').catch(() => null);
  check(
    `${label} 就地改：别人先改了这条，改不进去且红边说清原因`,
    /别人改过|已被别人改过|回滚/.test(errorTitle ?? ''),
    errorTitle ?? '没有红边',
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 客户表：等级列也是同一套（枚举换一档）
  await openPage(page, `${base}/customers?pageSize=20`);
  const customerHeaders = await page.locator('thead th').allInnerTexts();
  const levelAt = customerHeaders.findIndex((header) => header.includes('等级'));
  // 客户表也是多选表：第一个 td 是勾选框，编号要按表头文字找列
  const customerIdAt = customerHeaders.findIndex((header) => header.includes('编号'));
  const cFirst = page.locator('tbody tr').first();
  const cId = (await cFirst.locator('td').nth(customerIdAt).innerText()).trim();
  const customerBeforeLevel = await page.evaluate(
    async (arg) => {
      const res = await fetch(`${arg.api}/customers/${arg.id}`, {
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
      return res.ok ? (await res.json()).level : null;
    },
    { api: API, id: cId },
  );
  await cFirst.locator('td').nth(levelAt).locator('button.tds-cell-editable').click();
  const levelSelect = page.locator('tbody tr').first().locator('select.tds-cell-control');
  await levelSelect.waitFor({ state: 'visible', timeout: 8000 });
  // 首行客户种子就是「战略客户」，换一档才真有点击之外的写请求
  await levelSelect.selectOption({ label: '重点客户' });
  await page.waitForTimeout(900);
  const customerLevel = await page.evaluate(
    async (arg) => {
      const res = await fetch(`${arg.api}/customers/${arg.id}`, {
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
      return res.ok ? (await res.json()).level : null;
    },
    { api: API, id: cId },
  );
  check(
    `${label} 就地改：客户等级换一档也走同一套`,
    customerLevel === 'major',
    `level=${customerLevel}`,
  );

  // 收尾写回种子：反向区按「C-1001 前两条工单的状态」断言、详情页的事实卡也看这条的完成态，
  // 这一趟改过的字段留在库上，后面的用例就会莫名其妙地红
  await page.evaluate(
    async (arg) => {
      const headers = { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' };
      await fetch(`${arg.api}/tickets/${arg.ticketId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          status: arg.before.status,
          priority: arg.before.priority,
          hours: arg.before.hours,
        }),
      });
      await fetch(`${arg.api}/customers/${arg.customerId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ level: arg.beforeLevel }),
      });
    },
    { api: API, ticketId: rowId, before, customerId: cId, beforeLevel: customerBeforeLevel },
  );
}

/*
 * 列表分组：按某一枚举列把这一屏切成几块，组头带条数、能收起来，
 * 分组轴跟着列设置一起进链接与账号偏好——分享出去是同一屏，刷新回来还是同一屏。
 */
async function groupChecks(page, label, base) {
  await fetch(`${API}/_reset`, { method: 'POST' });
  // 干净起点：分组也记在账号的列视图偏好里，上一轮留下的 group 会让后面每张表都先分好块
  await fetch(`${API}/me/preferences/column-view:tickets`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer mock-u-admin' },
  }).catch(() => null);
  await openPage(page, `${base}/tickets?pageSize=20`);

  // 分组下拉：不分组 + spec 里标了 group 的两列。列名由 spec 决定，页面不写死
  const picker = page.locator('.tds-group-picker-select').first();
  const options = await picker.locator('option').allInnerTexts();
  check(
    `${label} 分组：下拉里是「不分组 + 优先级 + 状态」三项`,
    options.length === 3 &&
      /不分组/.test(options[0]) &&
      options.some((text) => /优先级/.test(text)) &&
      options.some((text) => /状态/.test(text)),
    options.join('/'),
  );

  // 按状态切块：组头条数加起来必须等于本页行数，合计行照旧在
  await picker.selectOption({ label: '状态' });
  await page.waitForTimeout(700);
  const groupRows = page.locator('tbody tr.tds-group-row');
  const groupCount = await groupRows.count();
  const counts = await page.locator('tbody tr.tds-group-row .tds-group-count').allInnerTexts();
  const numbers = counts.map((text) => Number(text.replace(/[^0-9]/g, ''))).filter((n) => n > 0);
  const dataRows = await page.locator('tbody tr:not(.tds-group-row)').count();
  const sum = numbers.reduce((total, value) => total + value, 0);
  check(
    `${label} 分组：按状态切块，组头条数加起来等于本页行数`,
    groupCount > 1 && sum === dataRows && (await page.locator('.tds-table-total').count()) === 1,
    `${groupCount} 块 ${counts.join('|')} 行 ${dataRows}`,
  );

  // 收起第一块：行就少掉这一块的条数，别的块照旧铺着
  const firstToggle = groupRows.first().locator('button.tds-group-toggle');
  const rowsBeforeCollapse = await page.locator('tbody tr:not(.tds-group-row)').count();
  await firstToggle.click();
  await page.waitForTimeout(400);
  const rowsAfterCollapse = await page.locator('tbody tr:not(.tds-group-row)').count();
  const expanded = await firstToggle.getAttribute('aria-expanded');
  check(
    `${label} 分组：点组头收起这一块，少掉的行正好是它的条数`,
    expanded === 'false' && rowsBeforeCollapse - rowsAfterCollapse === numbers[0],
    `${rowsBeforeCollapse} → ${rowsAfterCollapse}，第一块 ${numbers[0]} 条`,
  );

  // 换轴：块按 P0/P1/P2 重排，收起来的那些键换了轴就不作数，一律展开
  await picker.selectOption({ label: '优先级' });
  await page.waitForTimeout(800);
  const priorityHeads = await page
    .locator('tbody tr.tds-group-row .tds-group-label')
    .allInnerTexts();
  const stillCollapsed = await page
    .locator('tbody tr.tds-group-row button.tds-group-toggle[aria-expanded="false"]')
    .count();
  check(
    `${label} 分组：换到优先级轴，块按 P0/P1/P2 重排且折叠清空`,
    priorityHeads.some((text) => /P0|P1|P2/.test(text)) && stillCollapsed === 0,
    `${priorityHeads.join('|')} 仍在折叠 ${stillCollapsed}`,
  );

  // 链接记住：分组轴跟着列设置进 URL，刷新回来还是分好块的同一屏
  const carried = new URL(page.url()).searchParams.get('group');
  await page.reload();
  await page.locator('tbody tr').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  const headsAfterReload = await page.locator('tbody tr.tds-group-row').count();
  check(
    `${label} 分组：分组写进链接，刷新回来还是同一屏`,
    carried === 'priority' && headsAfterReload > 1,
    `group=${carried} 组头 ${headsAfterReload}`,
  );

  // 链接里指着一个不存在的列：不分组，表照常铺开（坏链接不该把列表弄空）
  await openPage(page, `${base}/tickets?pageSize=20&group=nope`);
  const unknownHeads = await page.locator('tbody tr.tds-group-row').count();
  const plainRows = await page.locator('tbody tr:not(.tds-group-row)').count();
  check(
    `${label} 分组：链接里的分组列不存在时不分组，表照常铺开`,
    unknownHeads === 0 && plainRows >= 10,
    `组头 ${unknownHeads} 行 ${plainRows}`,
  );

  // 收尾：把这一趟写进账号的列视图偏好清掉，后面几张表别接着按优先级分块
  await page.evaluate(
    async (arg) => {
      await fetch(`${arg.api}/me/preferences/column-view:tickets`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer mock-u-admin' },
      });
    },
    { api: API },
  );
}

async function main() {
  // 起点确定：假后端会把内存表落盘，上一轮建过、改过的记录都还在。
  // 所以先回种子，再校验——跑一次冒烟不该先要求人手动重启假后端
  const seedReset = await fetch(`${API}/_reset`, { method: 'POST' })
    .then((res) => res.ok)
    .catch(() => false);
  if (!seedReset) console.log('提示：没能把假后端重置成种子（下面的条数断言会说出实际值）\n');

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

  // 起点必须确定：语言偏好跟账号走，登录后会把远端那份 pull 回来。上一轮要是停在英文
  // （比如手动体验、或者某次中途失败），这一轮的第一句「删除」就点不到 —— 先把它写回中文。
  const reset = await fetch(`${API}/me/preferences/tds-locale`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer mock-u-admin', 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, value: 'zh-CN' }),
  })
    .then((res) => res.ok)
    .catch(() => false);
  if (!reset) console.log('提示：没能把账号语言偏好重置成中文（下面每处仍然显式钉中文）\n');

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
