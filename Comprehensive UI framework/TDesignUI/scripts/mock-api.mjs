#!/usr/bin/env node
// 本地联调用的假后端：按集合（collection）提供筛选 / 分页 / 统计与 GET / POST / PUT / DELETE，数据在内存里，重启即清空。
// 用法：npm run mock:api（默认 8099），然后给应用配 VITE_API_BASE=http://localhost:8099/api
// 加一个实体只要往 collections 里再放一份配置：字段名、枚举、搜索列都在配置里，不再改路由代码。
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] ?? 8099);

// 写操作人为慢一点：MOCK_WRITE_DELAY=1500 时每个写请求晚 1.5 秒才回，
// 「保存中」这种只在请求挂起时看得见的状态才验得了（默认 0，行为不变）
const writeDelay = Math.max(0, Number(process.env.MOCK_WRITE_DELAY ?? 0) || 0);
const slowWrite = () =>
  writeDelay > 0 ? new Promise((done) => setTimeout(done, writeDelay)) : null;

const ALL = 'all';

// 四个演示账号：admin 能读能写，editor 能写工单但不能改「处理备注」，
// clerk 能管客户但没有 customers:credit——授信额度对他整列隐身，表单里也不该出现，
// viewer 只能读
// 权限按「实体:动作」命名，和 gen:feature 产出的 <ENTITY>_PERMISSION_WRITE 对齐；
// 字段级权限（如 tickets:note）由 collections.<集合>.fieldPermissions 声明
// 角色权限单独放一份常量：刷新端点在运行时改账号的 permissions，如果直接引用账号对象，
// 「改成 admin 再改回 editor」会读到被改脏的自己，永远回不去
const rolePermissions = {
  admin: [
    'tickets:read',
    'tickets:write',
    'tickets:note',
    'customers:read',
    'customers:write',
    'customers:credit',
  ],
  // 少了 tickets:note：能改工单，但改不了处理备注
  editor: ['tickets:read', 'tickets:write', 'customers:read'],
  // 少了 customers:credit：客户能建能改，就是看不见授信额度
  clerk: ['tickets:read', 'customers:read', 'customers:write'],
  viewer: ['tickets:read', 'customers:read'],
};

const accounts = {
  admin: {
    id: 'u-admin',
    password: 'admin',
    name: '管理员',
    roles: ['admin'],
    permissions: [...rolePermissions.admin],
  },
  editor: {
    id: 'u-editor',
    password: 'editor',
    name: '工单编辑',
    roles: ['editor'],
    permissions: [...rolePermissions.editor],
  },
  clerk: {
    id: 'u-clerk',
    password: 'clerk',
    name: '客户专员',
    roles: ['clerk'],
    permissions: [...rolePermissions.clerk],
  },
  viewer: {
    id: 'u-viewer',
    password: 'viewer',
    name: '只读访客',
    roles: ['viewer'],
    permissions: [...rolePermissions.viewer],
  },
};

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  roles: [...user.roles],
  permissions: [...user.permissions],
});

/**
 * 凭证：access token 形如 `mock-<userId>`，续期换出来的带序号 `mock-<userId>~<n>`。
 * 序号没实际校验作用，只为了肉眼能看出「换过新的」。
 * revokedAccess 收被 /auth/expire 主动作废的 token，refreshTokens 是 refresh token → userId。
 */
const revokedAccess = new Set();
const refreshTokens = new Map();
let tokenSeq = 0;
const issueAccess = (user) => `mock-${user.id}~${++tokenSeq}`;
const issueRefresh = (user) => {
  const token = `rt-${user.id}-${++tokenSeq}`;
  refreshTokens.set(token, user.id);
  return token;
};
const userById = (id) => Object.values(accounts).find((user) => user.id === id) ?? null;
const bearer = (req) => {
  const header = String(req.headers.authorization ?? '');
  return header.startsWith('Bearer ') ? header.slice(7) : '';
};

/** 认 `Authorization: Bearer mock-<id>[~n]`，认不出来或已被作废就是没登录 */
const currentUser = (req) => {
  const token = bearer(req);
  if (!token.startsWith('mock-') || revokedAccess.has(token)) return null;
  const [id] = token.slice(5).split('~');
  return userById(id);
};

/* ------------------------------- 种子数据 ------------------------------- */

const ticketTitles = [
  ['登录页偶发白屏', '陈默', 'p0', 'doing'],
  ['列表分页在深色模式下错位', '林一', 'p1', 'open'],
  ['导出 Excel 缺表头', '周舟', 'p2', 'done'],
  ['详情页返回丢失筛选条件', '苏晚', 'p1', 'doing'],
  ['批量操作没有二次确认', '陈默', 'p0', 'open'],
  ['移动端表格横向滚动卡顿', '林一', 'p2', 'doing'],
  ['通知角标数量不刷新', '周舟', 'p1', 'open'],
  ['头像上传后不裁剪', '苏晚', 'p2', 'open'],
  ['日期筛选跨时区少一天', '陈默', 'p0', 'doing'],
  ['搜索框回车触发两次请求', '林一', 'p1', 'done'],
  ['空态文案与设计稿不一致', '周舟', 'p2', 'open'],
  ['权限不足时没有提示', '苏晚', 'p1', 'doing'],
  ['表格列宽在 2K 屏下失效', '陈默', 'p2', 'open'],
  ['导出超过 1 万行超时', '林一', 'p0', 'done'],
];

const ticketSeed = ticketTitles.map(([title, owner, priority, status], index) => ({
  id: `T-${index + 1}`,
  title,
  owner,
  priority,
  status,
  // 数字与日期字段：让服务端分页、表单校验和双端列渲染都有真实数据可看
  hours: [6, 3.5, 8, 1, 12, 2][index % 6],
  dueAt: `2026-12-${String(2 + (index % 20)).padStart(2, '0')}`,
  // 关联字段：存的是 customers 集里的编号，和前端下拉给的值一致
  customerId: `C-${1001 + (index % 6)}`,
  // 多选关联：逗号分隔的客户编号，和表单里多选出来的值同形；
  // 只挑与主客户同等级的另一家——跟级联候选收窄后的结果是同一套数。
  // 每 6 条里再捎上「杭州拾光文化传媒」（C-1003，还在待签约），
  // 给页头事实「抄送里有人待签约」的多选判断留一份真实数据（任一命中即算）
  ccCustomerIds:
    index % 3 === 0 ? `C-${1001 + (((index % 6) + 3) % 6)}${index % 6 === 3 ? ',C-1003' : ''}` : '',
  // 规则要求「P0 / 工时 ≥12 / 战略客户」必须带备注，种子得自己先合规
  // （strategic 是 C-1001 与 C-1004，即 index % 6 为 0 或 3 的那几条）
  note:
    priority === 'p0' || index % 6 === 4 || index % 6 === 0 || index % 6 === 3
      ? '已定位到接口层，待补回归'
      : '',
  updatedAt: `2026-11-${String(14 + index).padStart(2, '0')}`,
}));

const customerSeed = [
  {
    id: 'C-1001',
    name: '徐州云仓供应链有限公司',
    owner: '张立',
    level: 'strategic',
    status: 'active',
    creditLimit: 2000000,
    usedCredit: 1200000,
    signedAt: '2024-03-12',
    note: '月结 60 天，季度对账',
    // 合同扫描件：附件字段存 JSON 串（客户端只当字符串收，列表出摘要、详情出文件行）
    contracts: JSON.stringify([
      {
        name: '云仓年度框架合同-2024.pdf',
        url: 'https://example.com/contracts/yuncang-2024.pdf',
        size: 2480000,
        type: 'application/pdf',
      },
      {
        name: '补充协议-2025扫描件.jpg',
        url: 'https://example.com/contracts/yuncang-2025-addon.jpg',
        size: 1320000,
        type: 'image/jpeg',
      },
    ]),
    updatedAt: '2026-11-28',
  },
  {
    id: 'C-1002',
    name: '苏州蓝湾商贸',
    owner: '李雯',
    level: 'major',
    status: 'active',
    creditLimit: 800000,
    usedCredit: 560000,
    signedAt: '2025-01-06',
    note: '',
    updatedAt: '2026-11-25',
  },
  {
    id: 'C-1003',
    name: '杭州拾光文化传媒',
    owner: '王卓',
    level: 'normal',
    status: 'pending',
    creditLimit: 120000,
    usedCredit: 30000,
    signedAt: '2026-10-30',
    note: '合同法务审核中',
    updatedAt: '2026-11-20',
  },
  {
    id: 'C-1004',
    name: '南京恒晟建材集团',
    owner: '赵敏',
    level: 'strategic',
    status: 'active',
    creditLimit: 5000000,
    usedCredit: 4850000,
    signedAt: '2023-07-18',
    note: '战略框架协议，年框采购',
    updatedAt: '2026-11-18',
  },
  {
    id: 'C-1005',
    name: '合肥新禾生鲜',
    owner: '陈屿',
    level: 'major',
    status: 'paused',
    creditLimit: 300000,
    usedCredit: 420000,
    signedAt: '2025-05-21',
    note: '回款逾期，暂停发货',
    updatedAt: '2026-11-12',
  },
  {
    id: 'C-1006',
    name: '上海远洲物流',
    owner: '孙可',
    level: 'normal',
    status: 'active',
    creditLimit: 450000,
    usedCredit: 180000,
    signedAt: '2025-09-09',
    note: '',
    updatedAt: '2026-11-06',
  },
];

/* ------------------------------- 集合配置 ------------------------------- */
// 列合计要算哪些字段、按什么口径：与 spec 里的 `total` 声明一一对应。
// 放在这里而不是各集合配置里，是因为它只影响 GET 列表的回包（totals 字段），
// 与写接口怎么收字段无关；改了 spec 的 total 记得同步这张表。
const MOCK_TOTAL_FIELDS = {
  tickets: [{ key: 'hours', kind: 'sum' }],
  customers: [
    { key: 'creditLimit', kind: 'sum' },
    { key: 'usedCredit', kind: 'avg' },
  ],
};

// texts / numbers / dates 决定写接口怎么收字段；enums 里 status: true 的那一项用于顶部统计；
// searchKeys 是关键字搜索聊覆盖的列，filters 是允许出现在查询串里的枚举参数。
// 日期字段要单独列在 dates 里：当成 texts 存会让空串原样落库，当成 numbers 会被 Number() 变成 0。
const collections = {
  tickets: {
    idPrefix: 'T-',
    title: '工单',
    // 报「哪条记录删不掉」时用它取人话名字：工单用 title，客户用 name
    nameField: 'title',
    texts: ['title', 'owner', 'note', 'customerId', 'ccCustomerIds'],
    // 附件列：库里是一段 JSON 数组串，收数组 / 单对象 / 串都认，统一归一（见 pick）
    jsons: ['attachments'],
    numbers: ['hours'],
    dates: ['dueAt'],
    enums: [
      { key: 'priority', fallback: 'p0', values: ['p0', 'p1', 'p2'] },
      { key: 'status', fallback: 'open', status: true, values: ['open', 'doing', 'done'] },
    ],
    filters: ['priority', 'status'],
    // 逾期筛选：?overdue=1 取「截止日早于今天且状态不是 done」的
    // 与领域层 isTicketOverdue 同一口径，只是因为假后端不该引日期工具，就地算
    overdue: { dateKey: 'dueAt', statusKey: 'status', skip: ['done'] },
    // 隐藏筛选：真实后端按 customerId 精确筛，链接 ?customerId=C-1001 才有意义
    extraFilters: ['customerId'],
    // 编号也进搜索：界面写着「搜索工单标题 / 编号 / 负责人」，链接带 ?keyword=T-1 才筛得出那一条
    searchKeys: ['id', 'title', 'owner', 'note'],
    // 字段级写权限：改这几个字段要额外权限，光有 <集合>:write 不够
    // labels 只用于 403 文案，让报错能说出字段的中文名
    fieldPermissions: { note: 'tickets:note' },
    // 错误消息里要说清是哪个字段、哪个值，所以字段中文名得齐：
    // 以前只有那几个出过 422 的字段，导入接口一上来就把「priority 没有这个取值」这种话漏给用户了
    labels: {
      title: '工单标题',
      owner: '负责人',
      priority: '优先级',
      status: '状态',
      hours: '预计工时',
      dueAt: '截止日期',
      note: '处理备注',
    },
    // 导出 CSV 时枚举要出中文：真后端本来就有这张字典，假后端也得有一份才拼得出表
    valueLabels: {
      priority: { p0: 'P0 紧急', p1: 'P1 高', p2: 'P2 普通' },
      status: { open: '待处理', doing: '处理中', done: '已完成' },
    },
    // 关联列导的是对方的名字而不是编号（编号落在文件里还得自己 vlookup），
    // requires 是目标集合的读权限：连客户都看不了的人，也别从文件里拿到客户名单
    relations: {
      customerId: { collection: 'customers', labelField: 'name', requires: 'customers:read' },
      ccCustomerIds: { collection: 'customers', labelField: 'name', requires: 'customers:read' },
    },
    // 关系字段在「删不掉」的文案里要有个中文名：客户 / 抄送客户，别把 customerId 直接甩给用户
    relationLabels: { customerId: '客户', ccCustomerIds: '抄送客户' },
    // 名称唯一由服务端兜底：前端那份名单可能是旧的，两边同时提交时要能给出字段级 422
    uniqueFields: ['title'],
    // 同步出口超过这么多行就回 413、改走后台任务：演示里 10 条就能看见两条分支
    asyncExportAbove: 10,
    // 处理记录：写接口按这张名单比对前后值，变了的字段各记一条流水；
    // 详情页 GET /tickets/:id/activity 取出来念成「谁把什么改成什么」。
    // 名单外的字段（编号、更新时间）不记：那些是系统在动，不是人在处理
    activity: {
      keys: ['title', 'status', 'priority', 'owner', 'hours', 'dueAt', 'customerId', 'note'],
      limit: 50,
    },
    seed: ticketSeed,
  },
  customers: {
    idPrefix: 'C-',
    title: '客户',
    // 报「哪条记录删不掉」时用它取人话名字：客户用 name，工单用 title
    nameField: 'name',
    texts: ['name', 'owner', 'note'],
    // 合同扫描件：库里是一段 JSON 数组串，收数组 / 单对象 / 串都认（见 pick）
    jsons: ['contracts'],
    numbers: ['creditLimit', 'usedCredit'],
    enums: [
      { key: 'level', fallback: 'normal', values: ['strategic', 'major', 'normal'] },
      { key: 'status', fallback: 'pending', status: true, values: ['active', 'pending', 'paused'] },
    ],
    filters: ['level', 'status'],
    // 多选筛选：这个字段的查询串是逗号串（status=active,pending），命中其中任一即算
    multiFilters: ['status'],
    // 区间筛选：查询串里出现 <key>From / <key>To 就按闭区间筛，坏参数当没填。
    // 带 permission 的那条同时受读权限约束——看不见的字段，自己拼链接也筛不了
    ranges: [
      { key: 'creditLimit', type: 'number', permission: 'customers:credit' },
      { key: 'usedCredit', type: 'number', permission: 'customers:credit' },
      { key: 'signedAt', type: 'date' },
    ],
    searchKeys: ['id', 'name', 'owner', 'note'],
    // 字段级读权限：额度是商业条款，没权限的人在回包里根本看不到这个字段
    fieldReadPermissions: {
      creditLimit: 'customers:credit',
      usedCredit: 'customers:credit',
    },
    labels: {
      name: '客户名称',
      owner: '负责人',
      level: '客户等级',
      status: '合作状态',
      creditLimit: '授信额度（元）',
      usedCredit: '已用额度（元）',
      signedAt: '签约日期',
      note: '合作备注',
      contracts: '合同扫描件',
    },
    valueLabels: {
      level: { strategic: '战略客户', major: '重点客户', normal: '普通客户' },
      status: { active: '合作中', pending: '待签约', paused: '已暂停' },
    },
    uniqueFields: ['name'],
    seed: customerSeed,
  },
};

/** 每个集合一个可变状态：rows 是内存表，seq 只增不减（删掉最大编号再新建也不复活旧号） */
const state = Object.fromEntries(
  Object.entries(collections).map(([name, config]) => {
    const maxSeq = config.seed.reduce((acc, row) => {
      const num = Number.parseInt(String(row.id).replace(config.idPrefix, ''), 10);
      return Number.isNaN(num) ? acc : Math.max(acc, num);
    }, 0);
    return [name, { rows: [...config.seed], seq: maxSeq + 1 }];
  }),
);

/**
 * 处理记录：记录编号 → 一条条流水（旧在前，读的时候倒过来）。
 * 它不进 collections —— 不是能增删改的资源，只由写接口旁路记账、由
 * GET /<集合>/:id/activity 读出来。一次保存改了几个字段就落几条，
 * 时间与操作人共用同一份，界面上才是「一次操作、几处改动」。
 */
const activityLog = new Map();
let activitySeq = 0;
const activityOf = (id) => [...(activityLog.get(id) ?? [])];
const recordActivity = (resource, before, after, user) => {
  const spec = collections[resource]?.activity;
  if (!spec) return;
  const at = stampNow();
  for (const key of spec.keys) {
    const from = String(before?.[key] ?? '');
    const to = String(after?.[key] ?? '');
    if (from === to) continue;
    const log = activityLog.get(after.id) ?? [];
    log.push({
      id: `${after.id}-A${++activitySeq}`,
      at,
      actor: user?.name ?? '',
      field: key,
      from,
      to,
    });
    activityLog.set(after.id, log);
  }
};

// 种子流水：前两条工单各给一两笔，详情页一打开就有内容可看（重启即回到这份）
function seedActivity() {
  const push = (row, at, actor, field, from, to) => {
    if (!row) return;
    const log = activityLog.get(row.id) ?? [];
    log.push({ id: `${row.id}-A${++activitySeq}`, at, actor, field, from, to });
    activityLog.set(row.id, log);
  };
  const [first, second] = state.tickets.rows;
  push(first, '2026-12-18 09:12:40', '陈默', 'status', 'open', 'doing');
  push(first, '2026-12-19 16:03:11', '林一', 'hours', '8', '12');
  push(second, '2026-12-20 10:25:07', '陈默', 'dueAt', '2026-12-24', '2026-12-27');
}
seedActivity();

/**
 * 关系反查：谁还在引用这条记录。
 * spec 里写了「工单的 customerId 指向 customers」，删客户之前就得先按这张关系表倒着查一遍——
 * 否则删掉之后，工单上的客户列只剩一个查不到的编号。
 */
const referencesOf = (resource, id) => {
  const found = [];
  for (const [key, config] of Object.entries(collections)) {
    for (const [field, relation] of Object.entries(config.relations ?? {})) {
      if (relation.collection !== resource) continue;
      const hits = state[key].rows.filter((row) => {
        const raw = String(row[field] ?? '');
        if (raw === '') return false;
        // 多选关联是逗号串：被抄送的客户同样算「有人在用」
        return raw === id || raw.split(',').some((item) => item.trim() === id);
      });
      if (hits.length === 0) continue;
      found.push({
        resource: key,
        resourceTitle: config.title ?? key,
        // 字段中文名：别把 customerId 直接甩给用户看
        fieldLabel: config.relationLabels?.[field] ?? config.labels?.[field] ?? field,
        count: hits.length,
        ids: hits.map((row) => String(row.id)),
      });
    }
  }
  return found;
};

/** 一条记录的人话名字：客户用 name，工单用 title，取不到就退回编号 */
const displayNameOf = (resource, id) => {
  const config = collections[resource];
  const row = state[resource].rows.find((item) => String(item.id) === id);
  if (!row || !config) return id;
  const name = String(row[config.nameField ?? 'id'] ?? '').trim();
  return name === '' ? id : name;
};

/** 把反查结果拼成一句：3 个工单在用（客户 / 抄送客户），先改掉它们再删 */
const describeReferences = (parts) =>
  parts.map((part) => `${part.count} 个${part.resourceTitle}（${part.fieldLabel}）`).join('、');

/**
 * 账号偏好：按 userId 存一份 JSON（列设置这类「我的视角」）。
 * 重启即清空——演示环境不需要持久化，真后端换成一张 preferences 表即可。
 */
const preferences = new Map();
/**
 * 集合级共享偏好：按偏好键存一份，不分账号（共享视图就存在这里）。
 * 写要这个集合的写权限，读只要登录——和真后端「一份 collection 级配置」同一个意思。
 */
const sharedPreferences = new Map();
/**
 * 后台导出任务：同步出口嫌大的活转成任务，前端轮询到 done 再来取文件。
 * 表里只存算好的文本（真后端会落对象存储），重启即清空。
 */
const exportJobs = new Map();
let exportJobSeq = 0;
/**
 * 批量变更的操作单：一次 PATCH 一批，服务端把「谁、什么时候、每条改前改后」记一张单子。
 * 撤回不再依赖前端手里抄的旧值 —— 换台电脑、关掉标签页重开，只要单子还在就能退。
 * 按 `${集合}:${用户}` 分桶，只看得到自己那几批；24 小时或撤过就作废。
 */
const batchLedger = new Map();
let batchSeq = 0;
const BATCH_TTL = 24 * 60 * 60 * 1000;
/** 一个人最多留几张单子：只为了「刚改完能退」，不是审计日志 */
const BATCH_KEEP = 10;
const batchKeyOf = (resource, user) => `${resource}:${user?.id ?? ''}`;
const batchAlive = (batch, now = Date.now()) =>
  !batch.undoneAt && now - (Number(batch.createdMs) || 0) < BATCH_TTL;
/** 最近一张还能撤的单子：跨标签页、跨设备都从这张开始 */
function latestBatch(resource, user) {
  const list = batchLedger.get(batchKeyOf(resource, user)) ?? [];
  const now = Date.now();
  return [...list].reverse().find((batch) => batchAlive(batch, now)) ?? null;
}
/** 任务多久就绪：假后端用一段固定延迟模拟「排队 + 生成」，够前端演示轮询 */
const exportJobDelay = () => Number(process.env.MOCK_JOB_MS ?? 1500);
const EXPORT_JOB_TTL = 10 * 60 * 1000;
/**
 * 进度按时间线性推进：真后端是「写了多少行」，这里没有真写盘的过程，
 * 就按已过去的时间比例折算，页面看到的数字照样是从小到大、到点满格。
 */
const exportJobProcessed = (job, now) => {
  if (job.cancelled) return 0;
  if (now >= job.readyAt) return job.total;
  const span = Math.max(1, job.readyAt - job.createdAt);
  const ratio = Math.min(1, Math.max(0, (now - job.createdAt) / span));
  return Math.min(job.total, Math.floor(job.total * ratio));
};

/**
 * 落盘：内存里的表在重启之后还在——否则「导入 200 行、刷新一下就全没了」，
 * 这个假后端就演示不了一次写一批的场景。
 * 文件在 scripts/.mock-state/state.json（不进版本库）；POST /api/_reset 回到种子。
 */
const STATE_DIR = join(dirname(fileURLToPath(import.meta.url)), '.mock-state');
const STATE_FILE = join(STATE_DIR, 'state.json');
// 上传的文件本身落这里：库里只存 URL，文件不进 JSON（几十 KB 的图塞进 state.json 会把落盘拖垮）
const UPLOAD_DIR = join(STATE_DIR, 'uploads');
const MAX_UPLOAD = 10 * 1024 * 1024;
// 种子快照：reset 要能一字不差地回到刚启动的样子，包括 seq（否则编号会接着脏数据往下走）
const seedState = Object.fromEntries(
  Object.entries(state).map(([name, store]) => [
    name,
    { rows: store.rows.map((row) => ({ ...row })), seq: store.seq },
  ]),
);

const clearPersisted = () => {
  try {
    rmSync(STATE_FILE, { force: true });
  } catch {
    // 删不掉就算了：下次写入会覆盖它
  }
};

const writePersisted = () => {
  try {
    mkdirSync(STATE_DIR, { recursive: true });
    const payload = {
      collections: Object.fromEntries(
        Object.entries(state).map(([name, store]) => [name, { rows: store.rows, seq: store.seq }]),
      ),
      activity: [...activityLog.entries()],
      activitySeq,
      // 操作单一起落盘：后端重启之后「刚改完还能退」仍然成立
      batches: [...batchLedger.entries()],
      batchSeq,
    };
    // 先写临时文件再改名：写一半被中断时，盘上还是上一份完整的，不会留下半截 JSON
    writeFileSync(`${STATE_FILE}.tmp`, JSON.stringify(payload));
    renameSync(`${STATE_FILE}.tmp`, STATE_FILE);
  } catch (error) {
    console.warn(`落盘失败（不影响本次请求）：${error.message}`);
  }
};

// 一次请求里可能连写好几条（批量改、导入），攒一下再落：150ms 内只写一次
let persistTimer = null;
const persist = () => {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    writePersisted();
  }, 150);
  persistTimer.unref?.();
};

const loadPersisted = () => {
  if (!existsSync(STATE_FILE)) return false;
  try {
    const payload = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
    for (const [name, snap] of Object.entries(payload.collections ?? {})) {
      if (!state[name] || !Array.isArray(snap?.rows)) continue;
      state[name] = { rows: snap.rows, seq: Number(snap.seq) || state[name].seq };
    }
    activityLog.clear();
    for (const [id, log] of payload.activity ?? []) activityLog.set(id, log);
    activitySeq = Number(payload.activitySeq) || activitySeq;
    batchLedger.clear();
    for (const [key, list] of payload.batches ?? []) {
      if (Array.isArray(list)) batchLedger.set(String(key), list);
    }
    batchSeq = Number(payload.batchSeq) || batchSeq;
    return true;
  } catch (error) {
    console.warn(`读回落盘失败，按种子启动：${error.message}`);
    clearPersisted();
    return false;
  }
};

const resetState = () => {
  for (const [name, snap] of Object.entries(seedState)) {
    state[name] = { rows: snap.rows.map((row) => ({ ...row })), seq: snap.seq };
  }
  activityLog.clear();
  activitySeq = 0;
  seedActivity();
  // 操作单也回到空：下一次冒烟不该看到上一轮遗留的「刚改完等撤回」
  batchLedger.clear();
  batchSeq = 0;
  preferences.clear();
  sharedPreferences.clear();
  exportJobs.clear();
  // 回到种子时连上传的文件一起清掉：否则每跑一次冒烟就在 .mock-state 里积一堆孤儿文件
  try {
    rmSync(UPLOAD_DIR, { recursive: true, force: true });
  } catch {
    // 删不掉不影响「数据回到种子」这件事
  }
  clearPersisted();
};

const json = (res, status, body) => {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-file-name,if-match',
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

/** 导出出的是文件，不是 JSON：前端靠 content-type 判断「拿到文本」还是「还是 JSON」 */
const sendCsv = (res, body) => {
  res.writeHead(200, {
    'content-type': 'text/csv; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization,x-file-name,if-match',
  });
  res.end(body);
};

// CSV 转义与前端 shared/csv.ts 同一套口径：含逗号 / 引号 / 换行的格子包引号，
// 以 = + - @ 开头的格子补一个单引号——用户填的内容不能变成 Excel 会执行的公式。
const csvCell = (value) => {
  const raw = value === null || value === undefined ? '' : String(value);
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

const toCsvText = (rows) =>
  rows.map((row) => row.map((cell) => csvCell(cell)).join(',')).join('\r\n');

/**
 * 列定义协议：`key:表头` 逗号分隔，顺序就是文件里的顺序。
 * key 与表头都是 encodeURIComponent 之后的，所以表头里带逗号、冒号、引号都不会散；
 * 解不开的（老客户端直接拼中文）就按原样用，别把请求判成坏的。
 */
const decodePart = (part) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

const parseCsvColumns = (raw) =>
  String(raw ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => {
      const at = part.indexOf(':');
      return at < 0
        ? { key: decodePart(part), label: decodePart(part) }
        : { key: decodePart(part.slice(0, at)), label: decodePart(part.slice(at + 1)) };
    });

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (cause) {
        reject(cause);
      }
    });
    req.on('error', reject);
  });

/**
 * 二进制正文：上传走这条。超过上限就不再攒数据（但把请求读完），
 * 这样还能回一个 413 说清原因——直接断连的话前端只看到「网络错误」。
 */
const readBinary = (req, limit) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let overflow = false;
    req.on('data', (chunk) => {
      if (overflow) return;
      size += chunk.length;
      if (size > limit) {
        overflow = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (overflow) {
        const error = new Error(`文件超过 ${Math.round(limit / 1024 / 1024)}MB`);
        error.status = 413;
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });

/** 下载时按扩展名给 content-type：浏览器要能直接预览图片、PDF */
const contentTypeOf = (name) => {
  const ext = String(name).split('.').pop()?.toLowerCase() ?? '';
  const table = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
    txt: 'text/plain; charset=utf-8',
    csv: 'text/csv; charset=utf-8',
    json: 'application/json; charset=utf-8',
    zip: 'application/zip',
  };
  return table[ext] ?? 'application/octet-stream';
};

// 写操作的版本号精确到秒（本地时间）：只到日期的话，同一天两个人先后改就撞不上 409
const stampNow = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

const statusEnum = (config) => config.enums.find((item) => item.status) ?? config.enums[0];

const filterRows = (config, rows, params) => {
  const keyword = (params.get('keyword') ?? '').trim().toLowerCase();
  // 逾期筛选要一个「今天」：取本地日历天，和前端 dayDelta 一样不看时分秒
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  // 逾期不是等值筛选，单独一条规则挂在集合配置上（dateKey / statusKey / skip）
  const overdue = config.overdue;
  const onlyOverdue = Boolean(overdue) && params.get('overdue') === '1';
  const multi = config.multiFilters ?? [];
  const wanted = [...config.filters, ...(config.extraFilters ?? [])]
    .map((key) => [key, params.get(key) ?? ALL])
    .filter(([, value]) => value !== ALL)
    // 多选字段按逗号拆开：与前端数组语义一致（命中其中一个取值就算）
    .map(([key, value]) =>
      multi.includes(key)
        ? [
            key,
            value
              .split(',')
              .map((item) => item.trim())
              .filter((item) => item !== ''),
          ]
        : [key, value],
    );
  return rows.filter((row) => {
    if (keyword) {
      const haystack = config.searchKeys
        .map((key) => String(row[key] ?? ''))
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    // 逾期：做成状态一步就完事的不算逾期；日期不成形的宁可漏报，也不当逾期报
    if (onlyOverdue) {
      if ((overdue.skip ?? []).includes(row[overdue.statusKey])) return false;
      const due = String(row[overdue.dateKey] ?? '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due >= todayIso) return false;
    }
    return wanted.every(([key, value]) =>
      Array.isArray(value) ? value.includes(row[key]) : row[key] === value,
    );
  });
};

/**
 * 区间筛选：`<key>From` / `<key>To` 两头都空就是不筛，只给一头就是单边比较，闭区间。
 * 数字转成 Number、日期按 `YYYY-MM-DD` 字符串比大小（ISO 串的字典序就是时间序）；
 * 解析不出来的那一头当没填，两头反了就换过来——与前端 match<Entity> 同一套口径。
 * `hidden` 是当前账号读不到的字段：那几行字段前端连列都没有，区间参数也不该生效。
 */
const filterByRanges = (config, rows, params, hidden = []) => {
  const ranges = (config.ranges ?? []).filter((range) => !hidden.includes(range.key));
  if (ranges.length === 0) return rows;
  const readEnd = (raw, type) => {
    const text = String(raw ?? '').trim();
    if (text === '') return null;
    if (type === 'number') {
      const num = Number(text);
      return Number.isFinite(num) ? num : null;
    }
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
  };
  return rows.filter((row) =>
    ranges.every((range) => {
      let from = readEnd(params.get(`${range.key}From`), range.type);
      let to = readEnd(params.get(`${range.key}To`), range.type);
      if (from === null && to === null) return true;
      if (from !== null && to !== null && from > to) [from, to] = [to, from];
      const value =
        range.type === 'number' ? Number(row[range.key] ?? 0) : String(row[range.key] ?? '');
      if (from !== null && value < from) return false;
      if (to !== null && value > to) return false;
      return true;
    }),
  );
};

/**
 * 排序：与前端 sort<Entity>s 同一套规则 —— 数字按大小、其余按中文本地化比较，
 * 空值沉底，同值按编号兜底。sort 为空就保持插入顺序（新增的在最前）。
 */
const sortRows = (rows, params) => {
  // 多列排序统一走 sorts=列:方向,列:方向；老调用方仍可只传 sort / order
  const raw = params.get('sorts') ?? '';
  const entries = raw
    ? raw
        .split(',')
        .map((part) => {
          const [key, order] = part.split(':');
          return key ? { key, direction: order === 'desc' ? -1 : 1 } : null;
        })
        .filter(Boolean)
    : [];
  if (entries.length === 0) {
    const key = params.get('sort') ?? '';
    if (!key) return rows;
    entries.push({ key, direction: params.get('order') === 'desc' ? -1 : 1 });
  }
  return [...rows].sort((left, right) => {
    for (const { key, direction } of entries) {
      const a = left[key];
      const b = right[key];
      if (typeof a === 'number' && typeof b === 'number') {
        if (a !== b) return (a - b) * direction;
        continue;
      }
      const textA = String(a ?? '');
      const textB = String(b ?? '');
      if (textA === '' || textB === '') {
        if (textA !== textB) return textA === '' ? 1 : -1;
        continue;
      }
      const delta = textA.localeCompare(textB, 'zh-Hans-CN');
      if (delta !== 0) return delta * direction;
    }
    return String(left.id).localeCompare(String(right.id));
  });
};

/** 顶部统计：按状态枚举计数，口径与前端 summarize 一致 */ const summarize = (config, rows) => {
  const meta = statusEnum(config);
  const summary = Object.fromEntries(meta.values.map((value) => [value, 0]));
  for (const row of rows) {
    if (summary[row[meta.key]] !== undefined) summary[row[meta.key]] += 1;
  }
  return summary;
};

/**
 * 附件列的归一：库里只放一段 JSON 数组串。
 * 前端正常传串；手写请求可能传数组、单个对象、空串——都收下，坏 JSON 存成空数组。
 */
const toAttachmentJson = (value) => {
  const asList = (input) => {
    if (Array.isArray(input)) return input;
    if (input && typeof input === 'object') return [input];
    if (typeof input !== 'string' || input.trim() === '') return [];
    try {
      const parsed = JSON.parse(input);
      if (Array.isArray(parsed)) return parsed;
      return parsed && typeof parsed === 'object' ? [parsed] : [];
    } catch {
      return [];
    }
  };
  return JSON.stringify(asList(value));
};

const pick = (config, body, base = {}) => {
  const record = { ...base };
  for (const key of config.texts) {
    record[key] = body[key] === undefined ? (base[key] ?? '') : String(body[key]).trim();
  }
  for (const key of config.numbers) {
    record[key] = body[key] === undefined ? (base[key] ?? 0) : Number(body[key]) || 0;
  }
  // 日期是字符串（YYYY-MM-DD），不参与 trim 以外的任何转换；不传就保持原值
  for (const key of config.dates ?? []) {
    record[key] = body[key] === undefined ? (base[key] ?? '') : String(body[key]).trim();
  }
  for (const item of config.enums) {
    const value = body[item.key];
    record[item.key] = value === undefined ? (base[item.key] ?? item.fallback) : String(value);
  }
  // 附件这类「一段 JSON 串」的列：数组 / 单个对象 / 空都归一成数组串，
  // 否则 String([{...}]) 会把整列存成 [object Object]，文件信息就丢了
  for (const key of config.jsons ?? []) {
    record[key] = toAttachmentJson(body[key] === undefined ? base[key] : body[key]);
  }
  return record;
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  const path = url.pathname.replace(/^\/api/, '');
  const [, resource, id, action] = path.split('/');

  if (req.method === 'OPTIONS') return json(res, 204, undefined);

  console.log(`${req.method} ${path}${url.search}`);

  // 写请求按需慢一拍（MOCK_WRITE_DELAY>0 时才生效），让「保存中」来得及被看见
  if (req.method !== 'GET') {
    const slow = slowWrite();
    if (slow) await slow;
    // 写成功就落盘（攒 150ms 一次）：4xx/5xx 不写，免得把被拒的请求也当成一次改动
    res.on('finish', () => {
      if (res.statusCode < 400) persist();
    });
  }

  // 回到种子：验收 / 冒烟开跑前调一下，就不必为了「把数据弄干净」重启进程。
  // 不进登录校验：它管的是这台假后端本身，不是某个账号的数据
  if (req.method === 'POST' && path === '/_reset') {
    resetState();
    return json(res, 200, {
      ok: true,
      counts: Object.fromEntries(
        Object.entries(state).map(([name, store]) => [name, store.rows.length]),
      ),
    });
  }

  // ------------------------------- 登录 -------------------------------
  if (resource === 'auth') {
    if (req.method === 'POST' && id === 'login') {
      const body = await readBody(req);
      const user = accounts[String(body.username ?? '')];
      if (!user || user.password !== String(body.password ?? '')) {
        return json(res, 401, { message: '账号或密码不对（admin/admin、viewer/viewer）' });
      }
      return json(res, 200, {
        token: `mock-${user.id}`,
        user: publicUser(user),
        refreshToken: issueRefresh(user),
      });
    }
    // 续期：不要求 access token 有效（过期了才来换），只认 refresh token。
    // 轮换：旧 refresh 用掉即删，第二次拿同一个来换必然 401。
    if (req.method === 'POST' && id === 'refresh') {
      const body = await readBody(req);
      const given = String(body.refreshToken ?? '');
      const userId = refreshTokens.get(given);
      if (!userId) return json(res, 401, { message: '续期凭证无效或已用过' });
      refreshTokens.delete(given);
      const user = userById(userId);
      if (!user) return json(res, 401, { message: '续期凭证对应的账号不存在' });
      return json(res, 200, {
        token: issueAccess(user),
        user: publicUser(user),
        refreshToken: issueRefresh(user),
      });
    }
    // 演示/实测用：把手上这个 access token 作废，模拟「到期」。
    // 前端下一次请求就会 401 → 静默续期 → 重放成功，页面不该被踢出去。
    if (req.method === 'POST' && id === 'expire') {
      const token = bearer(req);
      if (!currentUser(req)) return json(res, 401, { message: '登录态无效' });
      revokedAccess.add(token);
      return json(res, 200, { revoked: true });
    }
    if (req.method === 'GET' && id === 'me') {
      const user = currentUser(req);
      return user ? json(res, 200, publicUser(user)) : json(res, 401, { message: '登录态无效' });
    }
    // 演示用：把自己换成另一个角色。真实系统里这是后台改的（改完要刷新才拿到），
    // 这里只能给个入口，否则「刷新权限」永远刷不出变化 —— 只换权限，token 不动
    if (req.method === 'POST' && id === 'demo-role') {
      const user = currentUser(req);
      if (!user) return json(res, 401, { message: '登录态无效' });
      const body = await readBody(req);
      const role = String(body.role ?? '');
      if (!Object.prototype.hasOwnProperty.call(rolePermissions, role)) {
        return json(res, 400, { message: '角色只能是 admin / editor / viewer' });
      }
      user.roles = [role];
      user.permissions = [...rolePermissions[role]];
      return json(res, 200, publicUser(user));
    }
    if (req.method === 'POST' && id === 'logout') return json(res, 204, undefined);
    return json(res, 404, { message: `没有这个接口：${path}` });
  }

  // ---------------------------- 账号偏好（列设置等） ----------------------------
  // GET /me/preferences/<key> → 200 { version, value } / 404「没存过」
  // PUT 同一路径 + { version, value } → 200；只要求登录，不要求集合写权限（viewer 也能存自己的视角）
  if (resource === 'me' && id === 'preferences') {
    const user = currentUser(req);
    if (!user) return json(res, 401, { message: '请先登录' });
    const key = decodeURIComponent(path.split('/')[3] ?? '');
    if (!key) return json(res, 400, { message: '偏好键不能为空' });
    const saved = preferences.get(user.id) ?? {};
    if (req.method === 'GET') {
      return saved[key] === undefined
        ? json(res, 404, { message: '没有存过' })
        : json(res, 200, saved[key]);
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readBody(req);
      if (!body || typeof body !== 'object' || typeof body.version !== 'number') {
        return json(res, 400, { message: '偏好体要 { version, value }' });
      }
      preferences.set(user.id, { ...saved, [key]: { version: body.version, value: body.value } });
      return json(res, 200, { saved: true });
    }
    if (req.method === 'DELETE') {
      delete saved[key];
      preferences.set(user.id, saved);
      return json(res, 204, undefined);
    }
    return json(res, 404, { message: `没有这个接口：${path}` });
  }

  // ---------------------------- 集合级共享偏好（共享视图） ----------------------------
  // GET /shared-preferences/<key> → 登录即可读；PUT 要这个集合的写权限，403 说清缺哪个
  if (resource === 'shared-preferences') {
    const user = currentUser(req);
    if (!user) return json(res, 401, { message: '请先登录' });
    const key = decodeURIComponent(path.split('/')[2] ?? '');
    if (!key) return json(res, 400, { message: '偏好键不能为空' });
    if (req.method === 'GET') {
      const savedShared = sharedPreferences.get(key);
      return savedShared === undefined
        ? json(res, 404, { message: '没有存过' })
        : json(res, 200, savedShared);
    }
    // 键形如 views:tickets：共享的是某个集合的视角，要那个集合的写权限
    const collection = key.includes(':') ? key.slice(key.indexOf(':') + 1) : key;
    const permission = `${collection}:write`;
    if (!(user.permissions ?? []).includes(permission)) {
      return json(res, 403, { message: `没有 ${permission} 权限` });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readBody(req);
      if (!body || typeof body !== 'object' || typeof body.version !== 'number') {
        return json(res, 400, { message: '偏好体要 { version, value }' });
      }
      sharedPreferences.set(key, { version: body.version, value: body.value });
      return json(res, 200, { saved: true });
    }
    if (req.method === 'DELETE') {
      sharedPreferences.delete(key);
      return json(res, 204, undefined);
    }
    return json(res, 404, { message: `没有这个接口：${path}` });
  }

  // ---------------------- 共享视图：逐条按版本写（If-Match CAS） ----------------------
  // 整份 PUT 是「读-改-写」：两个人同时发布两条不同视图时，后写的那个把前一个抹掉，
  // 而且双方都以为成功。这里把「比版本」和「写」放进同一个请求里，谁输了谁收到 409。
  // PUT    /shared-views/<键>/<条目>，头 If-Match: <rev>
  // DELETE 同一路径同样要 If-Match：撤掉的是不是我看到的那一版，得先看清楚
  if (resource === 'shared-views') {
    const user = currentUser(req);
    if (!user) return json(res, 401, { message: '请先登录' });
    const key = decodeURIComponent(path.split('/')[2] ?? '');
    const itemId = decodeURIComponent(path.split('/')[3] ?? '');
    if (!key || !itemId) {
      return json(res, 400, { message: '路径要写成 /shared-views/<键>/<条目>' });
    }
    const collection = key.includes(':') ? key.slice(key.indexOf(':') + 1) : key;
    const permission = `${collection}:write`;
    if (!(user.permissions ?? []).includes(permission)) {
      return json(res, 403, { message: `没有 ${permission} 权限` });
    }
    // 不带 If-Match 直接 428：这个接口不提供「谁最后写谁赢」，别让人以为它和整份 PUT 一样
    const rawMatch = req.headers['if-match'];
    if (typeof rawMatch !== 'string' || rawMatch.trim() === '') {
      return json(res, 428, { message: '这个接口要带 If-Match: <rev>；新建一条用 0' });
    }
    const expected = Number(rawMatch.trim());
    if (!Number.isInteger(expected) || expected < 0) {
      return json(res, 400, { message: 'If-Match 要写一个非负整数' });
    }
    const store = sharedPreferences.get(key);
    const rows = store && Array.isArray(store.value) ? store.value : [];
    const current = rows.find((item) => item && item.id === itemId) ?? null;
    const currentRev = typeof current?.rev === 'number' ? current.rev : 0;
    // 冲突回包里带上服务端这一条：前端要说清「被谁、什么时候改的」，不能只说一句「失败了」
    if (currentRev !== expected) {
      return json(res, 409, {
        message: current
          ? `这条已经被${current.ownerName || '别人'}改到第 ${currentRev} 版`
          : '这条已经被撤掉了',
        rev: currentRev,
        row: current,
      });
    }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (!body || typeof body !== 'object' || typeof body.view !== 'object' || !body.view) {
        return json(res, 400, { message: '要 { version, view }' });
      }
      const view = body.view;
      // id 认路径：body 里塞个别的 id 只能骗自己，存下来的键必须和 If-Match 说的是同一条
      const next = {
        id: itemId,
        name: typeof view.name === 'string' ? view.name : '',
        search: typeof view.search === 'string' ? view.search : '',
        pinned: view.pinned === true,
        owner: user.id,
        ownerName: user.name ?? '',
        rev: currentRev + 1,
        updatedAt: stampNow(),
      };
      const value = [next, ...rows.filter((item) => item && item.id !== itemId)];
      const version = typeof body.version === 'number' ? body.version : 1;
      sharedPreferences.set(key, { version, value });
      return json(res, 200, { rev: next.rev, row: next });
    }
    if (req.method === 'DELETE') {
      const value = rows.filter((item) => item && item.id !== itemId);
      // 最后一条被撤走就把整份键删掉：读的人拿到 404，与「从来没共享过」一致
      if (value.length > 0) {
        const version = store && typeof store.version === 'number' ? store.version : 1;
        sharedPreferences.set(key, { version, value });
      } else {
        sharedPreferences.delete(key);
      }
      return json(res, 200, { rev: 0, row: null });
    }
    return json(res, 405, { message: '共享视图这一条只认 PUT 与 DELETE' });
  }

  // 后台导出任务不属于任何集合的 CRUD：状态与文件按任务 id 统一回，认登录也认人
  if (resource === 'export-jobs') {
    const user = currentUser(req);
    if (!user) return json(res, 401, { message: '请先登录' });
    const job = exportJobs.get(id);
    if (!job || job.userId !== user.id) return json(res, 404, { message: '没有这个导出任务' });
    const now = Date.now();
    const ready = now >= job.readyAt;
    if (req.method === 'GET' && action === 'file') {
      // 取消掉的任务不会再出文件：410 让前端知道是「没了」，而不是「还没好」
      if (job.cancelled) return json(res, 410, { message: '任务已取消' });
      // 文件只在就绪后给：没生成完就取，拿到的是半份表
      if (!ready) return json(res, 409, { message: '任务还没生成完' });
      return sendCsv(res, job.text);
    }
    // 取消是幂等的：已经停了的任务再删一次也回同样的状态，页面不用区分先后
    if (req.method === 'DELETE') {
      job.cancelled = true;
      job.cancelledAt = now;
      return json(res, 200, { id: job.id, status: 'cancelled', rows: job.rows });
    }
    if (req.method === 'GET') {
      return json(res, 200, {
        id: job.id,
        status: job.cancelled ? 'cancelled' : ready ? 'done' : 'pending',
        rows: job.rows,
        total: job.total,
        processed: exportJobProcessed(job, now),
      });
    }
    return json(res, 404, { message: `没有这个接口：${path}` });
  }

  // --------------------------- 附件上传 / 下载 ---------------------------
  // 上传：正文就是文件本身（不套 JSON、不 base64），文件名单放 x-file-name 头。
  // 回包 { name, url, size, type }，字段控件把 url 塞进附件数组，保存记录时只存这段 JSON。
  if (req.method === 'POST' && path === '/upload') {
    const uploadUser = currentUser(req);
    if (!uploadUser) return json(res, 401, { message: '请先登录' });
    let buffer;
    try {
      buffer = await readBinary(req, MAX_UPLOAD);
    } catch (error) {
      return json(res, error.status ?? 400, { message: error.message });
    }
    if (buffer.length === 0) return json(res, 400, { message: '文件是空的' });
    const name = decodePart(String(req.headers['x-file-name'] ?? '')) || 'file';
    const fileId = `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    mkdirSync(UPLOAD_DIR, { recursive: true });
    writeFileSync(join(UPLOAD_DIR, fileId), buffer);
    // 地址用请求自己的 host：浏览器、冒烟、人手动点开都能落到这台假后端上
    const origin = `http://${req.headers.host ?? `localhost:${port}`}`;
    return json(res, 201, {
      name,
      url: `${origin}/api/_files/${fileId}/${encodeURIComponent(name)}`,
      size: buffer.length,
      type: String(req.headers['content-type'] ?? 'application/octet-stream'),
    });
  }

  // 下载：/api/_files/<id>/<名字>。名字只为看起来像人话，定位只认 id
  if (resource === '_files' && req.method === 'GET') {
    const fileId = String(id ?? '').replace(/[^a-zA-Z0-9]/g, '');
    const file = join(UPLOAD_DIR, fileId);
    if (!fileId || !existsSync(file)) return json(res, 404, { message: '文件不在了' });
    const body = readFileSync(file);
    res.writeHead(200, {
      'content-type': contentTypeOf(decodePart(action)),
      'content-length': body.length,
      'access-control-allow-origin': '*',
    });
    return res.end(body);
  }

  const config = collections[resource];
  if (!config) return json(res, 404, { message: `没有这个接口：${path}` });
  const store = state[resource];

  // 业务接口都要求登录：前端收到 401 会自动清会话并跳登录页
  const user = currentUser(req);
  if (!user) return json(res, 401, { message: '请先登录' });

  // 写操作看权限：viewer 只能读，按钮在前端已经藏了，这里再兜一层
  // 建导出任务本质是读（有读权限就能导），不该被写权限挡住
  const needWrite = req.method !== 'GET' && !(req.method === 'POST' && id === 'export-jobs');
  if (needWrite && !user.permissions.includes(`${resource}:write`)) {
    return json(res, 403, { message: `没有 ${resource}:write 权限` });
  }

  // 字段级读权限：没权限的字段不出现在回包里——前端就算想做也拿不到值
  // 这一份名单三处共用：出参剥字段、排序不认、区间筛选不认
  const hiddenReadFields = Object.keys(config.fieldReadPermissions ?? {}).filter(
    (key) => !user.permissions.includes(config.fieldReadPermissions[key]),
  );
  const hideUnreadable = (row) => {
    if (hiddenReadFields.length === 0) return row;
    const copy = { ...row };
    for (const key of hiddenReadFields) delete copy[key];
    return copy;
  };

  /**
   * 列合计：算的是筛选后全部命中行（与 total 同一时刻的口径），不是这一页。
   * 字段表与 spec 的 `total` 声明一一对应；读权限挡住的字段一律不算 ——
   * 否则「列看不见、总额却漏出来」，比不显示更糟。
   */
  const totalsOf = (collection, rows, hidden) => {
    const fields = MOCK_TOTAL_FIELDS[collection] ?? [];
    const totals = {};
    for (const field of fields) {
      if (hidden.includes(field.key)) continue;
      let sum = 0;
      let count = 0;
      for (const row of rows) {
        const value = Number(row[field.key]);
        if (row[field.key] === null || row[field.key] === undefined || !Number.isFinite(value))
          continue;
        sum += value;
        count += 1;
      }
      totals[field.key] = field.kind === 'avg' ? (count === 0 ? null : sum / count) : sum;
    }
    return totals;
  };

  // 唯一键：前端手上那份名单可能是旧的，两个人在两个页面同时建同名记录时，
  // 只能由服务端拦，并且把「哪个字段、怎么说」一起回出去（422 + errors），界面直接标到输入框
  const duplicateField = (body, exceptId) => {
    for (const key of config.uniqueFields ?? []) {
      const value = String(body?.[key] ?? '').trim();
      if (!value) continue;
      const taken = store.rows.some(
        (row) => row.id !== exceptId && String(row[key] ?? '').trim() === value,
      );
      if (taken) return { key, value };
    }
    return null;
  };
  const rejectDuplicate = (found) => {
    const label = config.labels?.[found.key] ?? found.key;
    const message = `${label}「${found.value}」已经有人在用了`;
    return json(res, 422, { message, errors: { [found.key]: message } });
  };

  // 读权限字段不参与排序：前端会先把这种排序从状态里摘掉，这里再兜一层——
  // 就算有人自己拼链接，排序的次序本身也不该由看不见的字段决定
  const sortableParams = () => {
    const hidden = hiddenReadFields;
    if (hidden.length === 0) return url.searchParams;
    const copy = new URLSearchParams(url.searchParams);
    const kept = (copy.get('sorts') ?? '')
      .split(',')
      .filter((part) => part && !hidden.includes(part.split(':')[0]));
    if (kept.length > 0) copy.set('sorts', kept.join(','));
    else copy.delete('sorts');
    const single = copy.get('sort') ?? '';
    if (single && hidden.includes(single)) copy.delete('sort');
    return copy;
  };

  // CSV 正文的拼法只有一份：同步出口与后台任务都走它，两份文件逐格一致
  const buildExportCsv = (searchParams) => {
    const columns = parseCsvColumns(searchParams.get('columns'));
    const filtered = filterByRanges(
      config,
      filterRows(config, store.rows, searchParams),
      searchParams,
      hiddenReadFields,
    );
    const sorted = sortRows(filtered, sortableParams());
    // 只导勾选的那几条：id 也由服务端筛，页面不用先把全量拉下来
    const ids = (searchParams.get('ids') ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== '');
    const picked = ids.length > 0 ? sorted.filter((row) => ids.includes(String(row.id))) : sorted;
    // 看不见的列不能借文件溜出去：读权限没给的列，表头与正文里都不出现
    const gates = config.fieldReadPermissions ?? {};
    const visible = columns.filter((column) => {
      if (gates[column.key] && !user.permissions.includes(gates[column.key])) return false;
      const relation = config.relations?.[column.key];
      return !relation?.requires || user.permissions.includes(relation.requires);
    });
    // 关联列按对方记录的名字出（和界面上的列一致），多选用「、」连起来
    const relationCell = (column, row) => {
      const relation = config.relations[column.key];
      const targetIds = String(row[column.key] ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '');
      if (targetIds.length === 0) return '—';
      return targetIds
        .map((targetId) => {
          const hit = state[relation.collection].rows.find((item) => String(item.id) === targetId);
          return hit ? String(hit[relation.labelField] ?? targetId) : targetId;
        })
        .join('、');
    };
    const header = visible.map((column) => column.label);
    const body = picked.map((row) =>
      visible.map((column) => {
        if (config.relations?.[column.key]) return relationCell(column, row);
        // 附件列和界面上的列一个口径：出「2 个附件」，不把 JSON 串写进表格
        if (config.jsons?.includes(column.key)) {
          const count = JSON.parse(toAttachmentJson(row[column.key])).length;
          return count === 0 ? '—' : `${count} 个附件`;
        }
        const labels = config.valueLabels?.[column.key];
        const raw = row[column.key];
        return labels && labels[String(raw)] !== undefined ? labels[String(raw)] : raw;
      }),
    );
    return { text: toCsvText([header, ...body]), rows: sorted.length, columns };
  };

  // 处理记录：GET /<集合>/:id/activity，最近一条在最上。
  // 只读接口，写权限管不着它；名单里没有 activity 的业务直接 404，与「没有这个接口」一个说法
  if (req.method === 'GET' && id && action === 'activity') {
    if (!config.activity) return json(res, 404, { message: `没有这个接口：${path}` });
    const all = activityOf(id);
    const limit = config.activity.limit ?? 50;
    return json(res, 200, { rows: all.slice(-limit).reverse(), total: all.length });
  }

  // 服务端导出：同一套筛选与排序，但不分页——一次返回全部命中行。
  // 给了 columns 就由这里出 CSV 文件（列与顺序跟页面一致）；没给还是回 JSON 行，前端自己拼。
  if (req.method === 'GET' && id === 'export') {
    const built = buildExportCsv(url.searchParams);
    if (built.columns.length === 0) {
      const filtered = filterByRanges(
        config,
        filterRows(config, store.rows, url.searchParams),
        url.searchParams,
        hiddenReadFields,
      );
      const sorted = sortRows(filtered, sortableParams());
      return json(res, 200, { rows: sorted.map(hideUnreadable), total: sorted.length });
    }
    // 数据量过了这道线就不再同步出文件：网关会超时，改走后台任务（413 + code 让前端认得出）
    const asyncAbove = config.asyncExportAbove ?? Number.POSITIVE_INFINITY;
    if (built.rows > asyncAbove) {
      return json(res, 413, {
        code: 'export_too_large',
        message: `${built.rows} 条超出同步导出的上限（${asyncAbove} 条），请改用后台导出`,
      });
    }
    return sendCsv(res, built.text);
  }

  // 建后台任务：查询串与同步出口同一套，任务里存的是算好的文本
  if (req.method === 'POST' && id === 'export-jobs') {
    const built = buildExportCsv(url.searchParams);
    const jobId = `job-${++exportJobSeq}`;
    const now = Date.now();
    exportJobs.set(jobId, {
      id: jobId,
      userId: user.id,
      resource,
      text: built.text,
      rows: built.rows,
      total: built.rows,
      cancelled: false,
      createdAt: now,
      readyAt: now + exportJobDelay(),
    });
    // 顺手清掉过期任务：演示环境没人做清理线程
    for (const [key, job] of exportJobs) {
      if (now - job.createdAt > EXPORT_JOB_TTL) exportJobs.delete(key);
    }
    return json(res, 202, { id: jobId, status: 'pending', total: built.rows });
  }

  // 批量导入：POST /<集合>/import + body { rows: [{ line, input }] }。
  // 逐行落库，坏行只回自己那一行（带行号与字段），好行照收——
  // 一份表里有三行写错，不该让另外两百行跟着陪跑，人也不需要整份重传。
  // 行号用客户端表格里的行号（表头算第 1 行），界面照着它说话才指得准。
  // 这里只看「能不能安全落库」（权限、类型、关联存在、唯一键），
  // 业务规则（截止日不能倒着写之类）在生成出来的领域层里已经先过了一遍
  if (req.method === 'POST' && id === 'import') {
    const body = await readBody(req);
    const incoming = Array.isArray(body.rows) ? body.rows : [];
    if (incoming.length === 0) return json(res, 400, { message: 'rows 不能为空' });
    if (incoming.length > 500) {
      return json(res, 400, { message: `一次最多导入 500 行，这次 ${incoming.length} 行` });
    }
    const labelOf = (key) => config.labels?.[key] ?? config.relationLabels?.[key] ?? key;
    const writeGates = config.fieldPermissions ?? {};
    const readGates = config.fieldReadPermissions ?? {};
    const relations = config.relations ?? {};
    // 唯一键的库内快照；本批已收的值也要加进去，否则同一份表里两条同名能一起过
    const takenNames = new Map(
      (config.uniqueFields ?? []).map((key) => [
        key,
        new Set(
          store.rows.map((row) => String(row[key] ?? '').trim()).filter((value) => value !== ''),
        ),
      ]),
    );
    const created = [];
    const errors = [];
    // 一次导入算同一个时刻：同一批进来的记录，updatedAt 该是一样的
    const stamp = stampNow();
    for (const entry of incoming) {
      const line = Number.isFinite(Number(entry?.line)) ? Number(entry.line) : 0;
      const input = entry?.input && typeof entry.input === 'object' ? entry.input : {};
      const fail = (field, message) => errors.push({ line, field, message });
      // 权限：看不见的字段不许借导入写进来，改不了的字段也一样（与单条新建同一口径）
      let blocked = false;
      for (const [key, permission] of Object.entries(writeGates)) {
        if (input[key] === undefined || String(input[key]).trim() === '') continue;
        if (user.permissions.includes(permission)) continue;
        fail(key, `没有改「${labelOf(key)}」的权限（需要 ${permission}）`);
        blocked = true;
      }
      for (const [key, permission] of Object.entries(readGates)) {
        if (input[key] === undefined || String(input[key]).trim() === '') continue;
        if (user.permissions.includes(permission)) continue;
        fail(key, `看不见「${labelOf(key)}」，也就不能导入它（需要 ${permission}）`);
        blocked = true;
      }
      if (blocked) continue;
      // 类型：枚举认取值、数字要真数字、日期是 YYYY-MM-DD。
      // 脏值一旦进库，列表排序、筛选、统计处处都要跟着兜，不如挡在门口
      for (const item of config.enums) {
        const raw = input[item.key];
        if (raw === undefined || String(raw).trim() === '') continue;
        if (item.values.includes(String(raw))) continue;
        fail(item.key, `「${labelOf(item.key)}」没有这个取值：${raw}`);
        blocked = true;
      }
      for (const key of config.numbers ?? []) {
        const raw = input[key];
        if (raw === undefined || String(raw).trim() === '') continue;
        if (Number.isFinite(Number(raw))) continue;
        fail(key, `「${labelOf(key)}」要填数字：${raw}`);
        blocked = true;
      }
      for (const key of config.dates ?? []) {
        const raw = String(input[key] ?? '').trim();
        if (raw === '' || /^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;
        fail(key, `「${labelOf(key)}」要写成 YYYY-MM-DD：${raw}`);
        blocked = true;
      }
      // 关联：指向不存在的记录等于断链，宁可这一行不进库
      for (const [key, relation] of Object.entries(relations)) {
        const raw = String(input[key] ?? '').trim();
        if (raw === '') continue;
        for (const target of raw
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item !== '')) {
          const hit = state[relation.collection].rows.some((row) => String(row.id) === target);
          if (hit) continue;
          fail(key, `「${labelOf(key)}」里没有这条记录：${target}`);
          blocked = true;
        }
      }
      if (blocked) continue;
      for (const key of config.uniqueFields ?? []) {
        const value = String(input[key] ?? '').trim();
        if (value === '') continue;
        if (!takenNames.get(key).has(value)) continue;
        fail(key, `「${labelOf(key)}」为「${value}」的已经有人在用了`);
        blocked = true;
      }
      if (blocked) continue;
      const item = {
        id: `${config.idPrefix}${store.seq++}`,
        ...pick(config, input),
        updatedAt: stamp,
      };
      for (const key of config.uniqueFields ?? []) {
        const value = String(item[key] ?? '').trim();
        if (value !== '') takenNames.get(key).add(value);
      }
      created.push(item);
    }
    // 文件第 1 行排在最前：人按表格顺序看的，列表也该是这个顺序
    store.rows = [...created, ...store.rows];
    return json(res, 201, { created: created.map(hideUnreadable), errors });
  }

  if (req.method === 'GET' && !id) {
    // 服务端分页：只回这一页，total 是筛选后的总数，summary 也是筛选后的口径
    const filtered = filterByRanges(
      config,
      filterRows(config, store.rows, url.searchParams),
      url.searchParams,
      hiddenReadFields,
    );
    // 排序在分页之前：客户端翻到第 2 页看到的仍是全局升序，而不是「每页内部排一下」
    const sorted = sortRows(filtered, sortableParams());
    const pageSize = Math.max(1, Number(url.searchParams.get('pageSize')) || sorted.length || 10);
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const page = Math.min(Math.max(1, Number(url.searchParams.get('page')) || 1), totalPages);
    const start = (page - 1) * pageSize;
    return json(res, 200, {
      rows: sorted.slice(start, start + pageSize).map(hideUnreadable),
      total: sorted.length,
      page,
      pageSize,
      summary: summarize(config, filtered),
      // 列合计：与 total 同一时刻的口径（筛选后全部命中行，不是这一页）
      totals: totalsOf(resource, filtered, hiddenReadFields),
    });
  }

  // 批量删除：DELETE /<集合> + body { ids }，一次删一批；不存在的编号只体现在 missing 里。
  // 只要有一条还被引用就整批不动：删一半留一半，用户还得再猜哪条成了
  if (req.method === 'DELETE' && !id) {
    const body = await readBody(req);
    const ids = Array.isArray(body.ids) ? body.ids.map((item) => String(item)) : [];
    if (ids.length === 0) return json(res, 400, { message: 'ids 不能为空' });
    const wanted = new Set(ids);
    const blocked = ids
      .map((item) => ({ id: item, references: referencesOf(resource, item) }))
      .filter((entry) => entry.references.length > 0);
    if (blocked.length > 0) {
      const parts = blocked
        .slice(0, 3)
        .map(
          (entry) =>
            `${displayNameOf(resource, entry.id)} 被 ${describeReferences(entry.references)} 用着`,
        );
      const rest = blocked.length > 3 ? ` 等 ${blocked.length} 条` : '';
      return json(res, 409, {
        code: 'record_referenced',
        message: `${parts.join('；')}${rest}，先改掉这些记录的关联字段再删`,
        references: blocked,
      });
    }
    const before = store.rows.length;
    store.rows = store.rows.filter((row) => !wanted.has(row.id));
    // 删掉的记录，流水一并清掉（与单条删除同一口径）
    for (const item of wanted) activityLog.delete(item);
    const deleted = before - store.rows.length;
    return json(res, 200, { deleted, missing: ids.length - deleted });
  }

  // 批量改字段：PATCH /<集合> + body { ids, patch }，只收枚举字段（与前端 BatchPatch 同一口径）；
  // 不存在的编号只体现在 missing 里，改成功的统一刷新 updatedAt。
  // 带 expected（编号 → 客户端手上的 updatedAt）时逐条校验：对不上的不写，回在 conflicts 里，
  // 这样「别人先改过的那几条」不会被一次批量悄悄盖掉。
  if (req.method === 'PATCH' && !id) {
    const body = await readBody(req);
    const ids = Array.isArray(body.ids) ? body.ids.map((item) => String(item)) : [];
    if (ids.length === 0) return json(res, 400, { message: 'ids 不能为空' });
    const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};
    const allowed = new Map(config.enums.map((enumField) => [enumField.key, enumField.values]));
    const clean = {};
    for (const [key, value] of Object.entries(patch)) {
      if (!allowed.has(key)) {
        return json(res, 400, { message: `批量修改只开放枚举字段：${key} 不在此列` });
      }
      if (!allowed.get(key).includes(value)) {
        return json(res, 400, { message: `${key} 不是合法取值：${value}` });
      }
      clean[key] = value;
    }
    if (Object.keys(clean).length === 0) return json(res, 400, { message: 'patch 不能为空' });
    const expected = body.expected && typeof body.expected === 'object' ? body.expected : {};
    const wanted = new Set(ids);
    const stamp = stampNow();
    let updated = 0;
    const conflicts = [];
    // 要回执才攒单子：不是每次批量都要撤，白留 24 小时的单据只会让人误点
    const wantReceipt = body.receipt === true;
    const receipts = [];
    store.rows = store.rows.map((row) => {
      if (!wanted.has(row.id)) return row;
      // 客户端没给这一条的版本号（比如没打开过那一页）就按「没冲突」处理，不硬拦
      const seen = expected[row.id];
      if (typeof seen === 'string' && seen !== row.updatedAt) {
        conflicts.push({ id: row.id, updatedAt: row.updatedAt });
        return row;
      }
      updated += 1;
      // 批量改也是人做的事，一样进处理记录：一次改 5 条就落 5 条流水（各自的旧值不同）
      const next = { ...row, ...clean, updatedAt: stamp };
      recordActivity(resource, row, next, user);
      if (wantReceipt) {
        // 改前的值按「这次改到的字段」逐个抄：撤回要的是这几列，不是整行
        const before = {};
        for (const key of Object.keys(clean)) before[key] = String(row[key] ?? '');
        receipts.push({ id: row.id, updatedAt: stamp, before, after: { ...clean } });
      }
      return next;
    });
    let batch = null;
    if (wantReceipt && receipts.length > 0) {
      const key = batchKeyOf(resource, user);
      const list = batchLedger.get(key) ?? [];
      batch = {
        id: `B${++batchSeq}`,
        resource,
        actor: user?.name ?? '',
        actorId: user?.id ?? '',
        createdAt: stamp,
        createdMs: Date.now(),
        changes: Object.entries(clean).map(([field, value]) => ({ key: field, value })),
        rows: receipts,
      };
      list.push(batch);
      // 只留最近的几张：这里管的是「刚改完能退」，不是留档
      batchLedger.set(key, list.slice(-BATCH_KEEP));
      persist();
    }
    return json(res, 200, {
      updated,
      missing: ids.length - updated - conflicts.length,
      conflicts,
      ...(batch ? { batch } : {}),
    });
  }

  // 最近一张还能撤的单子：换台电脑、关掉标签页重开，也从这个入口把回执找回来
  if (req.method === 'GET' && id === 'batches' && action === 'latest') {
    return json(res, 200, { batch: latestBatch(resource, user) });
  }

  // 操作单历史：自己名下最近几批（含已撤回、已过期），最近的在前。
  // 这是「我刚改过什么」的凭据，不是审计日志 —— 所以按人分桶、只留 10 张、24 小时作废，
  // 别人看不到你改过什么，这里也不会因为时间久了就造假数据出来。
  if (req.method === 'GET' && id === 'batches' && !action) {
    const list = batchLedger.get(batchKeyOf(resource, user)) ?? [];
    const now = Date.now();
    const rows = [...list].reverse().map((batch) => ({
      id: batch.id,
      resource: batch.resource,
      actor: batch.actor,
      actorId: batch.actorId,
      createdAt: batch.createdAt,
      createdMs: batch.createdMs,
      changes: batch.changes,
      count: batch.rows.length,
      rowIds: batch.rows.map((row) => row.id),
      reverted: Boolean(batch.undoneAt),
      undoneAt: batch.undoneAt ?? '',
      alive: batchAlive(batch, now),
      // 撤不了、也没撤过：过了 24 小时窗口。页面上「已过期」与「已撤回」要分开说
      expired: !batch.undoneAt && now - (Number(batch.createdMs) || 0) >= BATCH_TTL,
    }));
    return json(res, 200, { rows, total: rows.length });
  }

  // 撤回一张操作单：服务端逐行比对「现在还等于当时改成的值」才退回改前的值，
  // 别人在这期间动过的那几条原样留着。退回去本身也是写，照样进处理记录。
  if (req.method === 'POST' && id === 'batches' && action) {
    const key = batchKeyOf(resource, user);
    const list = batchLedger.get(key) ?? [];
    const batch = list.find((one) => one.id === action);
    if (!batch) return json(res, 404, { message: '这次批量变更不在了，刷新看看现在的值' });
    if (batch.undoneAt) return json(res, 409, { message: '这批已经退回去了' });
    const stamp = stampNow();
    const byId = new Map(batch.rows.map((row) => [row.id, row]));
    let reverted = 0;
    let skipped = 0;
    const ids = [];
    store.rows = store.rows.map((row) => {
      const receipt = byId.get(row.id);
      if (!receipt) return row;
      // 只看我们改过的那几列：还等于当时改成的值，才说明这段时间没人动过它
      const untouched = Object.entries(receipt.after).every(
        ([field, value]) => String(row[field] ?? '') === String(value ?? ''),
      );
      if (!untouched) {
        skipped += 1;
        return row;
      }
      const next = { ...row, ...receipt.before, updatedAt: stamp };
      recordActivity(resource, row, next, user);
      reverted += 1;
      ids.push(row.id);
      return next;
    });
    batch.undoneAt = stamp;
    persist();
    return json(res, 200, { reverted, skipped, ids });
  }

  if (req.method === 'POST' && !id) {
    const body = await readBody(req);
    const duplicate = duplicateField(body, null);
    if (duplicate) return rejectDuplicate(duplicate);
    // 新建时也一样：读不到的字段不许自己填一个值进来
    for (const [key, permission] of Object.entries(config.fieldReadPermissions ?? {})) {
      if (!(key in body)) continue;
      if (user.permissions.includes(permission)) continue;
      return json(res, 403, {
        message: `看不见「${config.labels?.[key] ?? key}」，也就不能填它（需要 ${permission}）`,
      });
    }
    const item = {
      id: `${config.idPrefix}${store.seq++}`,
      ...pick(config, body),
      updatedAt: stampNow(),
    };
    store.rows = [item, ...store.rows];
    return json(res, 201, hideUnreadable(item));
  }

  const index = store.rows.findIndex((row) => row.id === id);
  if (index === -1) return json(res, 404, { message: `没有这条记录：${id}` });

  // 详情页：GET /<集合>/:id 回单条，找不到已经在上面回 404
  if (req.method === 'GET') return json(res, 200, hideUnreadable(store.rows[index]));

  // 写回同一条：只回写进去的字段，读不到的一律不返

  if (req.method === 'PUT' || req.method === 'PATCH') {
    const body = await readBody(req);
    const current = store.rows[index];
    // 乐观更新带的版本号：跟服务端当前值不一致就 409，让前端回滚，而不是悄悄覆盖别人的改动
    if (
      body.force !== true &&
      typeof body.expectedUpdatedAt === 'string' &&
      body.expectedUpdatedAt !== current.updatedAt
    ) {
      return json(res, 409, {
        message: `这条已被别人改过（服务端 ${current.updatedAt}），你的改动已回滚`,
        current: hideUnreadable(current),
      });
    }
    delete body.expectedUpdatedAt;
    // force 是「我用我的版本覆盖」的开关，不是字段，别写进记录
    delete body.force;
    // 字段级权限：值真的变了才拦，原样带回不算「改」（表单会把只读字段一起提交）
    const fieldPermissions = config.fieldPermissions ?? {};
    for (const [key, permission] of Object.entries(fieldPermissions)) {
      if (!(key in body)) continue;
      if (String(body[key] ?? '') === String(current[key] ?? '')) continue;
      if (user.permissions.includes(permission)) continue;
      return json(res, 403, {
        message: `没有改「${config.labels?.[key] ?? key}」的权限（需要 ${permission}）`,
      });
    }
    // 看不见的字段也不能闭着眼改：连读权限都没有，就别借着写接口把它改掉
    const readGates = config.fieldReadPermissions ?? {};
    for (const [key, permission] of Object.entries(readGates)) {
      if (!(key in body)) continue;
      if (user.permissions.includes(permission)) continue;
      return json(res, 403, {
        message: `看不见「${config.labels?.[key] ?? key}」，也就不能改它（需要 ${permission}）`,
      });
    }
    const item = {
      ...current,
      ...pick(config, body, current),
      updatedAt: stampNow(),
    };
    const duplicate = duplicateField(item, id);
    if (duplicate) return rejectDuplicate(duplicate);
    store.rows = store.rows.map((row, i) => (i === index ? item : row));
    // 落库成功才记账：改之前的值与被拦下的改动都不算「处理过」
    recordActivity(resource, current, item, user);
    return json(res, 200, hideUnreadable(item));
  }

  if (req.method === 'DELETE') {
    // 还有别人指着这条：删了就是断链，说清谁在用，让前端把这句话原样显示
    const target = String(store.rows[index].id);
    const references = referencesOf(resource, target);
    if (references.length > 0) {
      return json(res, 409, {
        code: 'record_referenced',
        message: `${displayNameOf(resource, target)} 还被 ${describeReferences(references)} 用着，先改掉这些记录的关联字段再删`,
        references,
      });
    }
    store.rows = store.rows.filter((_, i) => i !== index);
    // 记录没了，它那些流水也一起走：留着只会在以后同号记录上串账
    activityLog.delete(target);
    return json(res, 204, undefined);
  }

  return json(res, 405, { message: `${req.method} 不支持` });
});

const restored = loadPersisted();

server.listen(port, () => {
  console.log(`假后端已启动：http://localhost:${port}/api`);
  console.log(`可用集合：${Object.keys(collections).join(' / ')}`);
  console.log(`给应用配置：VITE_API_BASE=http://localhost:${port}/api`);
  console.log(
    restored
      ? '已读回上次落盘的数据（POST /api/_reset 回到种子）'
      : '数据在内存里，写操作会落盘到 scripts/.mock-state（POST /api/_reset 回到种子）',
  );
});
