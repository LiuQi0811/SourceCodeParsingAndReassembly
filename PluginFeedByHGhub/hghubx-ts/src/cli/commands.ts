/**
 * 命令层（Command 模式 + 注册表）
 *
 * 每个子命令是一个对象：知道自己叫什么、跑哪些阶段、怎么汇报。
 * 新增一条命令不需要改调度器，只往注册表里塞一项。
 */
import fs from "node:fs";
import path from "node:path";
import type { BuildContext } from "../domain/types.ts";
import type { EventBus } from "../core/events.ts";
import { PIPELINES, PipelineFacade, type FacadeOptions, type StageName } from "../pipeline/facade.ts";
import type { FileRepository } from "../infra/fs-repository.ts";
import { ArtifactIntegrity } from "../tools/integrity.ts";
import { LiveVerifier } from "../tools/live-verify.ts";
import { UpstreamSync } from "../infra/upstream.ts";
import { Curator } from "../tools/curate.ts";
import { UPSTREAM_REPOS } from "../core/config.ts";

export interface Command {
  readonly name: string;
  readonly description: string;
  execute(ctx: BuildContext, bus: EventBus, repo: FileRepository, options: FacadeOptions): Promise<number>;
}

/** 跑某条标准管道的通用命令 */
export class PipelineCommand implements Command {
  readonly name: string;
  readonly description: string;
  private readonly stages: ReadonlyArray<StageName>;

  constructor(name: string, description: string, stages: ReadonlyArray<StageName>) {
    this.name = name;
    this.description = description;
    this.stages = stages;
  }

  async execute(
    ctx: BuildContext,
    bus: EventBus,
    repo: FileRepository,
    options: FacadeOptions,
  ): Promise<number> {
    const facade = new PipelineFacade(ctx, repo, bus, options);
    const result = await facade.run(this.stages);
    const bundleSummary = result.summaries.bundle;
    const buildSummary = result.summaries.build;
    const cacheStats = facade.cacheStats;
    if (buildSummary && options.cache !== false) {
      console.log(
        `缓存：命中 ${cacheStats.hits} / 未命中 ${cacheStats.misses}（${String(buildSummary.jobs)} 路并发）`,
      );
    }
    const failed = Number(result.summaries.build?.failed ?? 0);
    if (options.strict && failed > 0) {
      console.error(`\n✗ 严格模式：${failed} 个源转换失败`);
      return 1;
    }
    if (bundleSummary) {
      console.log(
        `\nbundle 就绪：${String(bundleSummary.sources)} 个源 · ${String(bundleSummary.mb)} MB · sha256:${String(
          bundleSummary.sha256,
        )}`,
      );
    }
    return 0;
  }
}

/**
 * 自检命令：把本次产物与参考产物（旧流水线的 hghubx-all/bundle）做逐字节比对。
 * 这是"新实现没改变行为"的证据，而不是靠肉眼看。
 */
export class VerifyCommand implements Command {
  readonly name = "verify";
  readonly description = "把新产物与 hghubx-all 的旧产物做一致性校验";
  private readonly reference: string;
  private readonly target: string;

  constructor(reference: string, target: string) {
    this.reference = reference;
    this.target = target;
  }

  async execute(): Promise<number> {
    const checks: Array<{ what: string; ok: boolean; detail: string }> = [];
    const compare = (what: string, a: string, b: string): void => {
      const left = fs.existsSync(a) ? fs.readFileSync(a, "utf8") : null;
      const right = fs.existsSync(b) ? fs.readFileSync(b, "utf8") : null;
      if (left === null || right === null) {
        checks.push({ what, ok: false, detail: `缺文件 ${left === null ? a : b}` });
        return;
      }
      if (left === right) {
        checks.push({ what, ok: true, detail: `${(Buffer.byteLength(left) / 1048576).toFixed(2)} MB 完全一致` });
        return;
      }
      const ids = (t: string): string[] => {
        const parsed = JSON.parse(t) as { sources?: Array<{ manifest: { id: string } }> };
        return (parsed.sources ?? []).map((s) => s.manifest.id);
      };
      try {
        const aIds = ids(left);
        const bIds = ids(right);
        const onlyA = aIds.filter((x) => !bIds.includes(x));
        const onlyB = bIds.filter((x) => !aIds.includes(x));
        checks.push({
          what,
          ok: onlyA.length === 0 && onlyB.length === 0,
          detail: `字节不同（${Buffer.byteLength(left)} vs ${Buffer.byteLength(right)}）；仅旧有 ${onlyA.length}、仅新有 ${onlyB.length}`,
        });
      } catch {
        checks.push({ what, ok: false, detail: "字节不同且无法按 JSON 解析" });
      }
    };

    compare("HGhubX bundle", this.reference, this.target);

    for (const c of checks) {
      console.log(`${c.ok ? "✓" : "✗"} ${c.what} — ${c.detail}`);
    }
    return checks.every((c) => c.ok) ? 0 : 1;
  }
}

/** 离线自检：产物结构自洽 + 与旧产物 id 对齐，不联网，秒级。CI 里跑这个。 */
export class CheckCommand implements Command {
  readonly name = "check";
  readonly description = "离线校验产物完整性（结构、唯一性、双端对齐、dist 齐全）";
  private readonly referenceBundle: string;

  constructor(referenceBundle: string) {
    this.referenceBundle = referenceBundle;
  }

  async execute(ctx: BuildContext, _bus: EventBus, repo: FileRepository): Promise<number> {
    const checks = new ArtifactIntegrity(repo, ctx, this.referenceBundle).run();
    for (const c of checks) {
      console.log(`${c.ok ? "✓" : "✗"} ${c.what} — ${c.detail}`);
    }
    return checks.every((c) => c.ok) ? 0 : 1;
  }
}

/** 现场验证：并发跑官方 verify-source.mjs，出"能用/不能用"清单。会真实联网。 */
export class LiveVerifyCommand implements Command {
  readonly name = "live";
  readonly description = "联网验证每个源是否真能用（首页/搜索/播放），出清单";

  async execute(
    ctx: BuildContext,
    _bus: EventBus,
    _repo: FileRepository,
    options: FacadeOptions,
  ): Promise<number> {
    const verifier =
      options.verifier ??
      path.join(process.env.HGHUBX_REPO ?? "/tmp/HGhubX", "scripts", "verify-source.mjs");
    const reportsDir = path.join(ctx.root, "reports");
    const report = await new LiveVerifier({
      verifier,
      sourcesDir: ctx.sourcesDir,
      reportsDir,
      jobs: options.jobs ?? 6,
      timeoutMs: options.timeoutMs ?? 150_000,
      retries: options.retries ?? 0,
      only: options.only ?? undefined,
    }).run();

    console.log(
      `\n结果：✅ ${String(report.passed)} 通过 / ❌ ${String(report.failed)} 失败 / ⛔ ${String(
        report.errored,
      )} 异常（共 ${String(report.total)} 个）`,
    );
    console.log(`清单：${path.relative(process.cwd(), path.join(reportsDir, "live-verify.md"))}`);
    const byReason = new Map<string, number>();
    for (const r of report.results) {
      if (r.verdict === "pass") continue;
      const key = r.reason;
      byReason.set(key, (byReason.get(key) ?? 0) + 1);
    }
    for (const [reason, count] of [...byReason.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  · ${reason} — ${String(count)} 个`);
    }
    return 0;
  }
}

/**
 * 上游同步：拉最新提交 → 合并重建 → 报告升版清单。
 *
 * 只读上游，不改本地 10 个快照目录；升版由 build 的"同 id 取最高版本"完成。
 */
export class SyncCommand implements Command {
  readonly name = "sync";
  readonly description = "拉上游最新提交，合并重建并列出升版/新增/无变化";

  async execute(
    ctx: BuildContext,
    bus: EventBus,
    repo: FileRepository,
    options: FacadeOptions,
  ): Promise<number> {
    const sync = new UpstreamSync(path.join(ctx.root, ".upstream"), options.proxy ?? null);
    console.log(`▶ 拉取上游 ${String(UPSTREAM_REPOS.length)} 个仓库${options.proxy ? `（代理 ${options.proxy}）` : ""}`);
    const { dirs, results } = await sync.pull(UPSTREAM_REPOS);
    for (const r of results) {
      console.log(`${r.ok ? "✓" : "✗"} ${r.dir} — ${r.note}`);
    }
    const usable = results.filter((r) => r.ok).length;
    if (usable === 0) {
      console.error("\n✗ 一个上游都没拉到，检查网络或 --proxy 后重试");
      return 1;
    }

    const diff = sync.diffAgainst(ctx.sourcesDir, dirs);
    if (diff.added.length || diff.updated.length) {
      console.log(
        `\n上游相对当前产物：新增 ${String(diff.added.length)}、升版 ${String(diff.updated.length)}、未变 ${String(diff.same)}`,
      );
      for (const u of diff.updated.slice(0, 30)) console.log(`  ↑ ${u.id} ${u.from} → ${u.to}`);
      if (diff.added.length) console.log(`  + ${diff.added.join(", ")}`);
    } else {
      console.log(`\n上游与当前产物版本一致（比对 ${String(diff.same)} 个），无需重建`);
      return 0;
    }

    // 扫描器按"相对 workspace 的目录名"找仓库，所以这里转成相对路径再合并
    const relDirs = dirs.map((d) => path.relative(ctx.workspace, d));
    const merged = { ...ctx, repos: [...ctx.repos, ...relDirs] };
    const facade = new PipelineFacade(merged, repo, bus, options);
    const result = await facade.run(PIPELINES.all);
    const bundleSummary = result.summaries.bundle;
    if (bundleSummary) {
      console.log(
        `\nbundle 就绪：${String(bundleSummary.sources)} 个源 · ${String(bundleSummary.mb)} MB · sha256:${String(bundleSummary.sha256)}`,
      );
    }
    return 0;
  }
}

/**
 * 分级包：从全量 bundle 里挑出"验证过能用"的子集，另出一份。
 * 全量包不动，两个入口并存。
 */
export class CurateCommand implements Command {
  readonly name = "curate";
  readonly description = "按 live 验证结果生成精选包（全量包不动）";

  async execute(ctx: BuildContext): Promise<number> {
    const bundlePath = path.join(ctx.bundleDir, "hghubx-all.json");
    const reportPath = path.join(ctx.root, "reports", "live-verify.json");
    if (!fs.existsSync(reportPath)) {
      console.error(`✗ 缺少验证报告 ${reportPath}，先跑 live`);
      return 1;
    }
    const result = new Curator({
      bundlePath,
      reportPath,
      outDir: path.join(ctx.root, "curated"),
      name: "hghubx-curated",
    }).run();

    console.log(`精选包：${String(result.selected.length)} 个源 · ${String(result.mb)} MB · sha256:${result.sha256.slice(0, 12)}`);
    console.log(`排除 ${String(result.excluded)} 个；其中 ${String(result.allowlisted.length)} 个按"需登录"放行：${result.allowlisted.join(", ") || "无"}`);
    console.log(`产物：curated/hghubx-curated.json（HGhubX）、curated/hghub/manifest.json（HGhub）`);
    return 0;
  }
}

export class CommandRegistry {
  private readonly commands = new Map<string, Command>();

  register(command: Command): this {
    this.commands.set(command.name, command);
    return this;
  }

  get(name: string): Command | undefined {
    return this.commands.get(name);
  }

  list(): Command[] {
    return [...this.commands.values()];
  }

  static standard(ctx: BuildContext, bundleName: string): CommandRegistry {
    const registry = new CommandRegistry();
    registry
      .register(new PipelineCommand("all", "收集 → 转换 → 打包 → 合并 → HGhub", PIPELINES.all))
      .register(new PipelineCommand("hghubx", "只出 HGhubX 那套（bundle）", PIPELINES.hghubx))
      .register(new PipelineCommand("hghub", "只出原生 HGhub 插件仓库", PIPELINES.hghub))
      .register(new PipelineCommand("repack", "复用 sources/ 重新打包与合并", PIPELINES.repack))
      .register(new PipelineCommand("collect", "只做收集与校验（配合 --dry-run 预览）", PIPELINES.collect))
      .register(new PipelineCommand("build", "收集 + 转换去重，落 sources/", PIPELINES.build));
    registry.register(new LiveVerifyCommand());
    registry.register(new SyncCommand());
    registry.register(new CurateCommand());
    registry.register(new CheckCommand(path.join(ctx.workspace, "hghubx-all", "bundle", "hghubx-all.json")));
    registry.register(
      new VerifyCommand(
        path.join(ctx.workspace, "hghubx-all", "bundle", "hghubx-all.json"),
        path.join(ctx.bundleDir, `${bundleName}.json`),
      ),
    );
    return registry;
  }
}

export class CommandInvoker {
  private readonly registry: CommandRegistry;

  constructor(registry: CommandRegistry) {
    this.registry = registry;
  }

  async execute(
    name: string,
    ctx: BuildContext,
    bus: EventBus,
    repo: FileRepository,
    options: FacadeOptions,
  ): Promise<number> {
    const command = this.registry.get(name);
    if (!command) {
      const names = this.registry.list().map((c) => c.name).join(", ");
      throw new Error(`未知命令 "${name}"，可用：${names}`);
    }
    return command.execute(ctx, bus, repo, options);
  }
}
