/**
 * 阶段 1：收集
 *
 * 把各仓库里合格的单文件插件抄进 plugins/，一名一文件（<仓库>__<文件名>.js），
 * 并产出 data/collected.json。判定规则来自校验链，遍历逻辑不掺业务条件。
 * 语法检查（贵操作）在扫描器里批量并发，受 --jobs 控制。
 */
import path from "node:path";
import type { BuildContext, CollectReport } from "../../domain/types.ts";
import type { EventBus } from "../../core/events.ts";
import type { PipelineState } from "../state.ts";
import { AbstractStage, type StageSummary } from "../stage.ts";
import type { FileRepository } from "../../infra/fs-repository.ts";
import { PluginScanner } from "../../infra/plugin-adapter.ts";
import { defaultPluginChain } from "../../infra/validators.ts";

export class CollectStage extends AbstractStage {
  readonly name = "collect";
  private readonly repo: FileRepository;
  private readonly scratch: string;
  private readonly jobs: number;

  constructor(repo: FileRepository, scratchDir: string, jobs: number) {
    super();
    this.repo = repo;
    this.scratch = scratchDir;
    this.jobs = jobs;
  }

  protected async execute(
    state: PipelineState,
    ctx: BuildContext,
    bus: EventBus,
  ): Promise<StageSummary> {
    const scanner = new PluginScanner(this.repo, defaultPluginChain());
    const { plugins, skipped } = await scanner.scan(ctx.workspace, {
      repos: ctx.repos,
      maxDepth: 3,
      jobs: this.jobs,
      scratchDir: this.scratch,
    });

    state.plugins = plugins;
    state.skipped = skipped;
    for (const p of plugins) state.validatedSlugs.add(p.slug);

    if (!ctx.dryRun) {
      this.repo.resetDir(ctx.pluginsDir);
      for (const p of plugins) {
        this.repo.writeText(path.join(ctx.pluginsDir, `${p.slug}.js`), p.code);
      }
      const report: CollectReport = {
        generatedAt: new Date().toISOString(),
        picked: plugins.map((p) => ({
          slug: p.slug,
          repo: p.repo,
          file: p.file,
          id: p.id,
          version: p.version,
          bytes: p.bytes,
        })),
        skipped,
      };
      this.repo.writeJson(path.join(ctx.root, "data", "collected.json"), report);
    }

    const perRepo = new Map<string, number>();
    for (const p of plugins) perRepo.set(p.repo, (perRepo.get(p.repo) ?? 0) + 1);
    for (const [repoName, count] of perRepo) {
      bus.emit({ type: "info", stage: this.name, message: `${repoName.padEnd(24)} ${count}` });
    }
    if (skipped.length) {
      bus.emit({ type: "info", stage: this.name, message: `跳过 ${skipped.length} 个文件` });
    }

    return {
      plugins: plugins.length,
      uniqueIds: new Set(plugins.map((p) => p.id)).size,
      skipped: skipped.length,
      jobs: this.jobs,
    };
  }
}
