/**
 * 装一个 pre-commit 钩子：只有在本次提交动到 TDesignUI 时才跑 verify:fast。
 *
 * 为什么不是「全仓库每个提交都跑」：父仓还管着别的项目（PyManagement、visual-lowcode-editor 等），
 * 提交那些代码时跑一遍前端门禁纯属浪费两分钟。
 *
 * 用法：`npm run hooks:install`（opt-in，不装也不会影响任何东西）。
 * 卸掉：删掉 `<父仓>/.git/hooks/pre-commit` 即可；临时跳过：`git commit --no-verify`。
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 路径里有中文和空格，必须走 fileURLToPath，不能手撕 pathname
const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');
const SELF = 'Comprehensive UI framework/TDesignUI';

function git(args) {
  return execFileSync('git', args, { cwd: projectRoot, encoding: 'utf8' }).trim();
}

let gitDir;
try {
  gitDir = resolve(projectRoot, git(['rev-parse', '--git-dir']));
} catch {
  console.error('这个目录不在 git 仓库里，装不了钩子。');
  process.exit(1);
}

const hookPath = join(gitDir, 'hooks', 'pre-commit');

if (existsSync(hookPath)) {
  console.error(`已经有一个 pre-commit 了：${hookPath}`);
  console.error('是别人写的就先备份或合并，确认没用再删掉重跑本命令。');
  process.exit(1);
}

// 钩子里只看「暂存区里有没有 TDesignUI 的改动」：--diff-filter=ACMR 排除删除，
// 纯删文件不必跑门禁
//
// 为什么要挑 npm 入口：Windows 上 nodejs 目录里的 \`npm\` 是个 \`#!/usr/bin/env bash\` 的脚本，
// 从 Git 的 sh 里跑会报 "No such file or directory"（踩过）。所以先试 npm，不行就绕到
// \`node <node目录>/node_modules/npm/bin/npm-cli.js\`——node.exe 是原生程序，最不容易出岔子。
const script = `#!/bin/sh
# 由 TDesignUI 的 \`npm run hooks:install\` 生成。删掉本文件即可卸载。
# 只在本次提交动到 TDesignUI 时才跑门禁；其他项目直接放行。
changed=$(git diff --cached --name-only --diff-filter=ACMR | grep -F '${SELF}/')
if [ -z "$changed" ]; then
  exit 0
fi

run_npm() {
  if npm --version >/dev/null 2>&1; then
    npm run "$1"
    return $?
  fi
  node_bin=$(command -v node 2>/dev/null)
  if [ -n "$node_bin" ]; then
    cli="$(dirname "$node_bin")/node_modules/npm/bin/npm-cli.js"
    if [ -f "$cli" ]; then
      "$node_bin" "$cli" run "$1"
      return $?
    fi
  fi
  return 127
}

echo "[pre-commit] 本次提交动到 TDesignUI，先跑 verify:fast（typecheck / test / lint / format:check）…"
cd "${SELF}" || exit 1
run_npm verify:fast
status=$?
if [ $status -eq 127 ]; then
  echo "[pre-commit] 找不到可用的 npm，跳过 TDesignUI 门禁（PATH 里没有 node？）" >&2
  exit 0
fi
if [ $status -ne 0 ]; then
  echo "" >&2
  echo "[pre-commit] 门禁没过，提交被拦下。" >&2
  echo "            修完再提交；确实要跳过就 git commit --no-verify" >&2
  exit 1
fi
exit 0
`;

writeFileSync(hookPath, script, { encoding: 'utf8' });
try {
  chmodSync(hookPath, 0o755);
} catch {
  // Windows 上 chmod 不可用也无所谓，git 自己认 shebang
}

console.log(`装好了：${hookPath}`);
console.log(`规则：暂存区里出现 "${SELF}/" 下的改动时，跑 verify:fast；其他提交直接放行。`);
