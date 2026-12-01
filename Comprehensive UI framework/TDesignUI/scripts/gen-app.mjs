#!/usr/bin/env node
// 生成一个空白应用：只含壳、主题、一条空白路由，不含任何 demo 领域
// 用法：npm run gen:app -- myapp --stack vue|react|both [--title 我的应用] [--port 5200]
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appsDir = path.join(rootDir, 'apps');
const packagesDir = path.join(rootDir, 'packages');
const templatesDir = path.join(rootDir, 'templates');

const STACKS = ['vue', 'react', 'both'];
const NAME_RE = /^[a-z][a-z0-9-]{1,29}$/;

function usage() {
  console.log(`用法:
  npm run gen:app -- <name> [--stack vue|react|both] [--title 中文名] [--port 起始端口] [--shared]

示例:
  npm run gen:app -- billing --stack vue --title 账单中心
  npm run gen:app -- billing --stack both --port 5200
  npm run gen:app -- inventory --stack both --title 库存盘点 --shared
      --shared：同时生成 packages/<name>-domain，应用的路由表改为从该包再导出`);
}

/** 开关型参数：出现即 true，不需要取值 */
const BOOLEAN_FLAGS = new Set(['shared', 'help']);

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`参数 --${key} 缺少取值`);
      flags[key] = value;
      i += 1;
    } else {
      rest.push(arg);
    }
  }
  return { name: rest[0], flags };
}

/** 扫描现有应用的端口，保证新应用不撞车 */
async function usedPorts() {
  const entries = await readdir(appsDir, { withFileTypes: true });
  const ports = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const config = path.join(appsDir, entry.name, 'vite.config.ts');
    try {
      const text = await readFile(config, 'utf8');
      const match = text.match(/port:\s*(\d+)/);
      if (match) ports.push(Number(match[1]));
    } catch {
      // 没有 vite.config.ts 的目录跳过
    }
  }
  return ports;
}

/**
 * 模板里带占位符，占位符被替换后行宽会变，直接落盘就不再符合 prettier 规范；
 * 所以生成时按目标路径解析一次仓库配置再格式化，生成完 `format:check` 就是绿的。
 */
async function writeFormatted(file, text) {
  const config = (await resolveConfig(file)) ?? {};
  await writeFile(file, await format(text, { ...config, filepath: file }), 'utf8');
}

async function copyTemplate(fromDir, toDir, tokens) {
  const entries = await readdir(fromDir, { withFileTypes: true });
  await mkdir(toDir, { recursive: true });
  for (const entry of entries) {
    const source = path.join(fromDir, entry.name);
    const target = path.join(toDir, entry.name);
    if (entry.isDirectory()) {
      await copyTemplate(source, target, tokens);
      continue;
    }
    const raw = await readFile(source, 'utf8');
    // .env.example 这类文件没有 prettier parser，原样复制
    if (entry.name.startsWith('.')) {
      await writeFile(target, raw, 'utf8');
      continue;
    }
    const text = raw
      .replace(/__APP_NAME__/g, tokens.appName)
      .replace(/__PACKAGE_NAME__/g, tokens.packageName)
      .replace(/__APP_TITLE__/g, tokens.title)
      .replace(/__PORT__/g, String(tokens.port));
    await writeFormatted(target, text);
  }
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

/** --shared：新应用自带一个领域包，路由表、产品信息从第一天起就是「两端一份」。 */
async function writeDomainPackage(targetDir, { name, title, domainPackage }) {
  if (await exists(targetDir)) throw new Error(`目录已存在：packages/${name}-domain`);
  const srcDir = path.join(targetDir, 'src');
  await mkdir(srcDir, { recursive: true });

  const pkg = {
    name: domainPackage,
    version: '0.1.0',
    private: true,
    type: 'module',
    main: './src/index.ts',
    types: './src/index.ts',
    exports: {
      '.': { types: './src/index.ts', default: './src/index.ts' },
    },
    dependencies: { '@tdesignui/shared': '*' },
  };
  await writeFormatted(path.join(targetDir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);

  await writeFormatted(
    path.join(srcDir, 'index.ts'),
    `// ${domainPackage} —— 本应用的业务领域，纯 TS
// 禁止 import vue / react / tdesign-*：领域逻辑两端共用，UI 才分叉

export const APP_SPEC = {
  product: '${title}',
  version: '0.1.0',
} as const;

export * from './routes';
`,
    'utf8',
  );

  await writeFile(
    path.join(srcDir, 'routes.ts'),
    `// 路由表：两端共用同一份路径定义，页面组件在各端自己的 router 里映射
export interface RouteMeta {
  key: string;
  path: string;
  title: string;
  /** 导航栏上显示的名字 */
  navLabel: string;
}

export const ROUTES: readonly RouteMeta[] = [
  { key: 'home', path: '/', title: '首页', navLabel: '首页' },
];

export function routePathOf(key: string): string {
  const route = ROUTES.find((item) => item.key === key);
  if (!route) throw new Error(\`未知路由 key: \${key}\`);
  return route.path;
}
`,
    'utf8',
  );

  await writeFormatted(
    path.join(srcDir, 'routes.test.ts'),
    `import { describe, expect, it } from 'vitest';
import { ROUTES, routePathOf } from './routes';

describe('${name} 路由表', () => {
  it('首页路径是根路径', () => {
    expect(routePathOf('home')).toBe('/');
  });

  it('key 不重复', () => {
    const keys = ROUTES.map((route) => route.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('未知 key 直接报错，不返回空路径', () => {
    expect(() => routePathOf('nope')).toThrow('未知路由 key: nope');
  });
});
`,
    'utf8',
  );
}

/** 把应用里那份本地路由表换成「从领域包再导出」，并补上依赖。 */
async function wireSharedDomain(appDir, { domainPackage }) {
  const routesFile = path.join(appDir, 'src', 'routes.ts');
  await writeFormatted(
    routesFile,
    `// 路由表来自 ${domainPackage}：两端共用同一份路径定义
export { ROUTES, routePathOf } from '${domainPackage}';
export type { RouteMeta } from '${domainPackage}';
`,
  );

  const pkgFile = path.join(appDir, 'package.json');
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8'));
  pkg.dependencies = { ...pkg.dependencies, [domainPackage]: '*' };
  // 依赖按包名排序，避免每次生成的顺序都不一样
  pkg.dependencies = Object.fromEntries(
    Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b)),
  );
  await writeFormatted(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
}

async function main() {
  const { name, flags } = parseArgs(process.argv.slice(2));
  if (!name || name === 'help' || flags.help) {
    usage();
    return;
  }
  if (!NAME_RE.test(name)) {
    throw new Error(`名称不合法：${name}（只允许小写字母开头、字母/数字/连字符，2~30 字符）`);
  }

  const stack = flags.stack ?? 'vue';
  if (!STACKS.includes(stack)) throw new Error(`--stack 只能是 ${STACKS.join(' / ')}`);
  const title = flags.title ?? name;
  const basePort = flags.port ? Number(flags.port) : Math.max(...(await usedPorts()), 5190) + 10;
  if (!Number.isInteger(basePort) || basePort < 1024 || basePort > 65535) {
    throw new Error(`端口不合法：${flags.port}`);
  }

  const plans =
    stack === 'both'
      ? [
          { stack: 'vue', dir: `${name}-vue`, port: basePort },
          { stack: 'react', dir: `${name}-react`, port: basePort + 10 },
        ]
      : [{ stack, dir: name, port: basePort }];

  const domainPackage = `@tdesignui/${name}-domain`;
  if (flags.shared) {
    await writeDomainPackage(path.join(packagesDir, `${name}-domain`), {
      name,
      title,
      domainPackage,
    });
    console.log(`✓ packages/${name}-domain  (${domainPackage})`);
  }

  for (const plan of plans) {
    const target = path.join(appsDir, plan.dir);
    if (await exists(target)) throw new Error(`目录已存在：apps/${plan.dir}`);
    await copyTemplate(path.join(templatesDir, plan.stack), target, {
      appName: plan.dir,
      packageName: `@tdesignui/${plan.dir}`,
      title: plan.stack === 'both' ? `${title}（${plan.stack}）` : title,
      port: plan.port,
    });
    if (flags.shared) {
      await wireSharedDomain(target, {
        domainPackage,
        title: plan.stack === 'both' ? `${title}（${plan.stack}）` : title,
      });
    }
    console.log(`✓ apps/${plan.dir}  (${plan.stack}, port ${plan.port})`);
  }

  console.log(`\n下一步：
  npm install
  ${plans.map((plan) => `npm run dev --workspace=@tdesignui/${plan.dir}`).join('\n  ')}`);
}

main().catch((error) => {
  console.error(`\n✗ ${error.message}`);
  process.exit(1);
});
