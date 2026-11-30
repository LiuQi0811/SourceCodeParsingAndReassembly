#!/usr/bin/env node
// 生成一个空白应用：只含壳、主题、一条空白路由，不含任何 demo 领域
// 用法：npm run gen:app -- myapp --stack vue|react|both [--title 我的应用] [--port 5200]
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appsDir = path.join(rootDir, 'apps');
const templatesDir = path.join(rootDir, 'templates');

const STACKS = ['vue', 'react', 'both'];
const NAME_RE = /^[a-z][a-z0-9-]{1,29}$/;

function usage() {
  console.log(`用法:
  npm run gen:app -- <name> [--stack vue|react|both] [--title 中文名] [--port 起始端口]

示例:
  npm run gen:app -- billing --stack vue --title 账单中心
  npm run gen:app -- billing --stack both --port 5200`);
}

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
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
    const text = raw
      .replace(/__APP_NAME__/g, tokens.appName)
      .replace(/__PACKAGE_NAME__/g, tokens.packageName)
      .replace(/__APP_TITLE__/g, tokens.title)
      .replace(/__PORT__/g, String(tokens.port));
    await writeFile(target, text, 'utf8');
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

  for (const plan of plans) {
    const target = path.join(appsDir, plan.dir);
    if (await exists(target)) throw new Error(`目录已存在：apps/${plan.dir}`);
    await copyTemplate(path.join(templatesDir, plan.stack), target, {
      appName: plan.dir,
      packageName: `@tdesignui/${plan.dir}`,
      title: plan.stack === 'both' ? `${title}（${plan.stack}）` : title,
      port: plan.port,
    });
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
