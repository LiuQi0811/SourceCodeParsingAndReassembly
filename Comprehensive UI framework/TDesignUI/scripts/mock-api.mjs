#!/usr/bin/env node
// 本地联调用的假后端：支持筛选 / 分页 / 统计，GET / POST / PUT / DELETE，数据存在内存里，重启即清空。
// 用法：npm run mock:api（默认 8099），然后给应用配 VITE_API_BASE=http://localhost:8099/api
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8099);

const ALL = 'all';

// 两个演示账号：admin 能读能写，viewer 只能读 —— 用来现场看按钮级权限
const accounts = {
  admin: {
    id: 'u-admin',
    password: 'admin',
    name: '管理员',
    roles: ['admin'],
    permissions: ['tickets:read', 'tickets:write'],
  },
  viewer: {
    id: 'u-viewer',
    password: 'viewer',
    name: '只读访客',
    roles: ['viewer'],
    permissions: ['tickets:read'],
  },
};

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  roles: [...user.roles],
  permissions: [...user.permissions],
});

/** 认 `Authorization: Bearer mock-<id>`，认不出来就是没登录 */
const currentUser = (req) => {
  const header = String(req.headers.authorization ?? '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token.startsWith('mock-')) return null;
  return Object.values(accounts).find((user) => `mock-${user.id}` === token) ?? null;
};

const titles = [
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

const seed = titles.map(([title, owner, priority, status], index) => ({
  id: `T-${index + 1}`,
  title,
  owner,
  priority,
  status,
  // 数字与日期字段：让服务端分页、表单校验和双端列渲染都有真实数据可看
  hours: [6, 3.5, 8, 1, 12, 2][index % 6],
  dueAt: `2026-12-${String(2 + (index % 20)).padStart(2, '0')}`,
  note: index % 3 === 0 ? '已定位到接口层，待补回归' : '',
  updatedAt: `2026-11-${String(14 + index).padStart(2, '0')}`,
}));

let rows = [...seed];
let seq = seed.length + 1;

const json = (res, status, body) => {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization',
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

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

/** 关键字打标题、负责人和备注，priority / status 支持 all */
const filterRows = (params) => {
  const keyword = (params.get('keyword') ?? '').trim().toLowerCase();
  const priority = params.get('priority') ?? ALL;
  const status = params.get('status') ?? ALL;
  return rows.filter((row) => {
    if (keyword && !`${row.title} ${row.owner} ${row.note}`.toLowerCase().includes(keyword))
      return false;
    if (priority !== ALL && row.priority !== priority) return false;
    if (status !== ALL && row.status !== status) return false;
    return true;
  });
};

const summarize = (list) => {
  const summary = { open: 0, doing: 0, done: 0 };
  for (const row of list) {
    if (summary[row.status] !== undefined) summary[row.status] += 1;
  }
  return summary;
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  const path = url.pathname.replace(/^\/api/, '');
  const [, resource, id] = path.split('/');

  if (req.method === 'OPTIONS') return json(res, 204, undefined);

  console.log(`${req.method} ${path}${url.search}`);

  // ------------------------------- 登录 -------------------------------
  if (resource === 'auth') {
    if (req.method === 'POST' && id === 'login') {
      const body = await readBody(req);
      const user = accounts[String(body.username ?? '')];
      if (!user || user.password !== String(body.password ?? '')) {
        return json(res, 401, { message: '账号或密码不对（admin/admin、viewer/viewer）' });
      }
      return json(res, 200, { token: `mock-${user.id}`, user: publicUser(user) });
    }
    if (req.method === 'GET' && id === 'me') {
      const user = currentUser(req);
      return user ? json(res, 200, publicUser(user)) : json(res, 401, { message: '登录态无效' });
    }
    if (req.method === 'POST' && id === 'logout') return json(res, 204, undefined);
    return json(res, 404, { message: `没有这个接口：${path}` });
  }

  if (resource !== 'tickets') return json(res, 404, { message: `没有这个接口：${path}` });

  // 业务接口都要求登录：前端收到 401 会自动清会话并跳登录页
  const user = currentUser(req);
  if (!user) return json(res, 401, { message: '请先登录' });

  if (req.method === 'GET' && !id) {
    // 服务端分页：只回这一页，total 是筛选后的总数，summary 也是筛选后的口径
    const filtered = filterRows(url.searchParams);
    const pageSize = Math.max(1, Number(url.searchParams.get('pageSize')) || filtered.length || 10);
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const page = Math.min(Math.max(1, Number(url.searchParams.get('page')) || 1), totalPages);
    const start = (page - 1) * pageSize;
    const pageRows = filtered.slice(start, start + pageSize);
    return json(res, 200, {
      rows: pageRows,
      total: filtered.length,
      page,
      pageSize,
      summary: summarize(filtered),
    });
  }

  if (req.method === 'POST' && !id) {
    const body = await readBody(req);
    const item = {
      id: `T-${seq++}`,
      title: String(body.title ?? '').trim(),
      owner: String(body.owner ?? '').trim(),
      priority: body.priority ?? 'p0',
      status: body.status ?? 'open',
      // 数字原样收（JSON 里就是 number），日期与备注按字符串收
      hours: Number(body.hours) || 0,
      dueAt: String(body.dueAt ?? ''),
      note: String(body.note ?? '').trim(),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    rows = [item, ...rows];
    return json(res, 201, item);
  }

  const index = rows.findIndex((row) => row.id === id);
  if (index === -1) return json(res, 404, { message: `没有这条工单：${id}` });

  if (req.method === 'PUT' || req.method === 'PATCH') {
    const body = await readBody(req);
    rows = rows.map((row, i) =>
      i === index
        ? {
            ...row,
            title: String(body.title ?? row.title).trim(),
            owner: String(body.owner ?? row.owner).trim(),
            priority: body.priority ?? row.priority,
            status: body.status ?? row.status,
            hours: body.hours === undefined ? row.hours : Number(body.hours) || 0,
            dueAt: body.dueAt === undefined ? row.dueAt : String(body.dueAt),
            note: body.note === undefined ? row.note : String(body.note).trim(),
            updatedAt: new Date().toISOString().slice(0, 10),
          }
        : row,
    );
    return json(res, 200, rows[index]);
  }

  if (req.method === 'DELETE') {
    rows = rows.filter((_, i) => i !== index);
    return json(res, 204, undefined);
  }

  return json(res, 405, { message: `${req.method} 不支持` });
});

server.listen(port, () => {
  console.log(`假后端已启动：http://localhost:${port}/api/tickets`);
  console.log(`给应用配置：VITE_API_BASE=http://localhost:${port}/api`);
  console.log(`共 ${rows.length} 条种子数据，默认每页 10 条`);
});
