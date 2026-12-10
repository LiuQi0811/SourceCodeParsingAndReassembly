/**
 * 阶段 2：转换 + 去重
 *
 * 每个插件走一次 TransformStrategy（并发，--jobs 控制），得到若干 SourceUnit；
 * 再按 SelectionStrategy 在同 id 的多条里择优，落到 sources/<id>/。
 *
 * 带增量：按插件内容 sha256 命中缓存时直接复用上次转换结果，
 * 改一个插件不会重转 203 个。`--no-cache` 可强制全量重转。
 */
import path from "node:path";
import type { BuildContext, DedupeReport, SourceManifest, SourceUnit } from "../../domain/types.ts";
import type { EventBus } from "../../core/events.ts";
import type { PipelineState } from "../state.ts";
import { AbstractStage, type StageSummary } from "../stage.ts";
import type { FileRepository } from "../../infra/fs-repository.ts";
import type { SelectionStrategy, TransformStrategy } from "../../infra/transform.ts";
import type { IncrementalCache } from "../../infra/cache.ts";
import { mapLimit } from "../../infra/concurrency.ts";
import { compareVersions } from "../../domain/semver.ts";

/** 择优策略：版本高优先；同版本比体积（大的一般是修得更多的版本） */
export class VersionFirstSelection implements SelectionStrategy {
  readonly name = "version-first";

  better(candidate: SourceUnit, incumbent: SourceUnit): boolean {
    const delta = compareVersions(candidate.version, incumbent.version);
    if (delta !== 0) return delta > 0;
    return candidate.bytes > incumbent.bytes;
  }
}

interface PluginOutcome {
  readonly units: SourceUnit[];
  readonly failure?: { slug: string; why: string };
  readonly cached: boolean;
}

export class BuildStage extends AbstractStage {
  readonly name = "build";
  private readonly repo: FileRepository;
  private readonly strategy: TransformStrategy;
  private readonly selection: SelectionStrategy;
  private readonly cache: IncrementalCache | null;
  private readonly jobs: number;

  constructor(
    repo: FileRepository,
    strategy: TransformStrategy,
    selection: SelectionStrategy,
    cache: IncrementalCache | null,
    jobs: number,
  ) {
    super();
    this.repo = repo;
    this.strategy = strategy;
    this.selection = selection;
    this.cache = cache;
    this.jobs = jobs;
  }

  protected async execute(
    state: PipelineState,
    ctx: BuildContext,
    bus: EventBus,
  ): Promise<StageSummary> {
    this.repo.resetDir(ctx.stagingDir);
    this.repo.resetDir(ctx.sourcesDir);

    const plugins = [...state.plugins].sort((a, b) => a.slug.localeCompare(b.slug));
    let done = 0;

    const outcomes = await mapLimit(plugins, this.jobs, async (plugin): Promise<PluginOutcome> => {
      const hash = this.repo.sha256(plugin.code);

      // 1. 缓存命中：直接复用上次的 manifest + source.js
      const cachedDir = this.cache?.hit(plugin.slug, hash) ?? null;
      if (cachedDir) {
        const cached = this.cache?.readUnits(cachedDir) ?? [];
        if (cached.length) {
          done += 1;
          bus.emit({ type: "stage:progress", stage: this.name, done, total: plugins.length });
          return {
            units: cached.map((u) => this.toSourceUnit(u.manifest as SourceManifest, u.code, u.dir, plugin.slug)),
            cached: true,
          };
        }
      }

      // 2. 未命中：走转换策略
      const outDir = path.join(ctx.stagingDir, "out", plugin.slug);
      const outcome = await this.strategy.transform(plugin, outDir);
      if (outcome.units.length && !outcome.failure && this.cache) {
        this.cache.put(plugin.slug, hash, outDir);
      }
      done += 1;
      bus.emit({ type: "stage:progress", stage: this.name, done, total: plugins.length });
      return { units: outcome.units, failure: outcome.failure, cached: false };
    });

    const built: SourceUnit[] = [];
    for (const outcome of outcomes) {
      built.push(...outcome.units);
      if (outcome.failure) {
        state.failures.push(outcome.failure);
        bus.emit({ type: "warn", stage: this.name, message: `${outcome.failure.slug}: ${outcome.failure.why}` });
      }
    }

    // 补偿：convert.mjs 的 extractChannels() 会真的联网调用插件拉分类，
    // 高并发下容易超时，导致 capabilities.catalog.categories 从 true 悄悄变 false
    // （首页分类直接消失）。这里只对"看起来漏了分类"的源串行重试一次，
    // 让产物不随网络抖动漂移；仍然拿不到就保留原结果，不编造。
    const pluginBySlug = new Map(plugins.map((p) => [p.slug, p]));
    const suspects = built.filter(
      (u) =>
        !(u.manifest.catalog as { channels?: unknown[] } | undefined)?.channels?.length &&
        /getCategories\s*\(/.test(pluginBySlug.get(u.slug)?.code ?? ""),
    );
    if (suspects.length) {
      bus.emit({
        type: "info",
        stage: this.name,
        message: `分类缺失 ${suspects.length} 个，串行补偿重试`,
      });
      for (const unit of suspects) {
        const plugin = pluginBySlug.get(unit.slug);
        if (!plugin) continue;
        const retryDir = path.join(ctx.stagingDir, "retry", unit.slug);
        const retry = await this.strategy.transform(plugin, retryDir);
        const replacement = retry.units.find(
          (u) => u.id === unit.id && (u.manifest.catalog as { channels?: unknown[] } | undefined)?.channels?.length,
        );
        if (!replacement) continue;
        const index = built.indexOf(unit);
        if (index >= 0) built[index] = replacement;
        if (this.cache) this.cache.put(plugin.slug, this.repo.sha256(plugin.code), retryDir);
      }
    }

    // 同 id 择优
    const best = new Map<string, SourceUnit>();
    for (const unit of built) {
      const incumbent = best.get(unit.id);
      if (!incumbent || this.selection.better(unit, incumbent)) best.set(unit.id, unit);
    }

    const selected = [...best.values()].sort((a, b) => a.id.localeCompare(b.id));
    state.built = built;
    state.selected = selected;

    if (!ctx.dryRun) {
      for (const unit of selected) {
        this.repo.copyDir(unit.dir, path.join(ctx.sourcesDir, unit.id));
      }
      const report: DedupeReport = {
        generatedAt: new Date().toISOString(),
        pluginFiles: plugins.length,
        built: built.length,
        uniqueIds: best.size,
        kept: selected.map((u) => ({ id: u.id, version: u.version, from: u.slug })),
        dropped: built
          .filter((u) => best.get(u.id) !== u)
          .map((u) => ({
            id: u.id,
            version: u.version,
            from: u.slug,
            keptVersion: best.get(u.id)?.version ?? "0",
          })),
        failed: state.failures,
      };
      this.repo.writeJson(path.join(ctx.root, "data", "dedupe.json"), report);
      this.repo.removeDir(ctx.stagingDir);
    }

    const cachedCount = outcomes.filter((o) => o.cached).length;
    return {
      transform: this.strategy.name,
      built: built.length,
      unique: best.size,
      failed: state.failures.length,
      cached: cachedCount,
      jobs: this.jobs,
    };
  }

  private toSourceUnit(
    manifest: SourceManifest,
    code: string,
    dir: string,
    slug: string,
  ): SourceUnit {
    return {
      id: manifest.id,
      version: manifest.version,
      manifest,
      code,
      dir,
      bytes: Buffer.byteLength(code),
      slug,
    };
  }
}
