#!/usr/bin/env node
/**
 * 入口：解析参数 → 组装对象图 → 交给 CommandInvoker
 *
 * 这里刻意不写业务：所有"做什么"都在 src/pipeline 与 src/cli，
 * main 只负责把依赖接上（依赖方向：main → cli → pipeline → infra → domain）。
 */
import { assertKnownFlags, createContext, parseArgs } from "./core/config.ts";
import { ConsoleReporter, EventBus } from "./core/events.ts";
import { DiskFileRepository } from "./infra/fs-repository.ts";
import { CommandInvoker, CommandRegistry } from "./cli/commands.ts";

function usage(): void {
  console.log(`hghubx-ts — HPP(HGhub) ⇄ HGhubX 聚合流水线（TypeScript + 设计模式）

用法：
  node --experimental-strip-types src/main.ts <命令> [选项]

命令：
  all       收集 → 转换 → 打包 → 合并 → HGhub 仓库（默认）
  hghubx    只出 HGhubX：plugins → sources → dist → bundle/
  hghub     只出原生 HGhub：hghub-bundle/manifest.json + plugins/
  repack    复用已有 sources/，只重打包与合并（秒级）
  collect    只扫描与校验（配合 --dry-run 预览）
  build      收集 + 转换去重，落 sources/
  verify    把产物与 hghubx-all 的旧产物逐字节比对
  live      联网验证每个源真能不能用（首页/搜索/播放），出清单
  sync      拉上游最新提交 → 合并重建 → 报告升版清单
  curate    按 live 结果生成精选包（全量包保持不变）

选项：
  --jobs N          子进程并发数（默认 6）
  --no-cache        关闭增量缓存，强制全量重转
  --strict          有源转换失败就非零退出（CI 用）
  --repos a,b,c     指定聚合哪些仓库目录（默认 10 个）
  --name  xxx       多源包文件名（默认 hghubx-all）
  --converter path  指定旧转换器（默认 ../hghubx-all/tools/convert.mjs）
  --verifier path   指定官方 verify-source.mjs（默认 $HGHUBX_REPO 或 /tmp/HGhubX）
  --timeout N       live 命令的单源超时毫秒数（默认 150000）
  --retries N       live 命令失败重试次数（默认 0，建议 1 用于剔除偶发）
  --only a,b,c      live 命令只验这几个源
  --proxy url       sync 命令拉上游时的代理（如 http://127.0.0.1:7899）
  --out path        输出根目录（默认本目录）
  --dry-run         只扫描不落盘
  --quiet           安静模式
  --json            仅输出阶段事件 JSON（给 CI 用）
  --help            显示这段说明`);
}

const flags = parseArgs(process.argv);

if (process.argv.includes("--help") || flags.command === "help") {
  usage();
  process.exit(0);
}

try {
  assertKnownFlags(process.argv);
  const ctx = createContext(flags);
  const bus = new EventBus();
  const reporter = new ConsoleReporter(flags.quiet || flags.json);
  if (flags.json) {
    bus.subscribe((event) => console.log(JSON.stringify(event)));
  } else {
    bus.subscribe(reporter.listener);
  }

  const registry = CommandRegistry.standard(ctx, flags.bundleName);
  const invoker = new CommandInvoker(registry);
  const repo = new DiskFileRepository();
  process.exitCode = await invoker.execute(flags.command, ctx, bus, repo, {
    bundleName: flags.bundleName,
    jobs: flags.jobs,
    cache: flags.useCache,
    strict: flags.strict,
    verifier: flags.verifier ?? undefined,
    timeoutMs: flags.timeoutMs,
    retries: flags.retries,
    only: flags.only ?? undefined,
    proxy: flags.proxy ?? undefined,
  });
} catch (error) {
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
