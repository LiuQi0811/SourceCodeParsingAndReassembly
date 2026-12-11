/**
 * 门面（Facade 模式）
 *
 * 对外只暴露一个 run()：把"该跑哪几个阶段、按什么顺序、用哪个策略"封在里面。
 * CLI / 测试 / 未来的 HTTP 端点都只依赖这个门面。
 */
import path from "node:path";
import type { BuildContext } from "../domain/types.ts";
import type { EventBus } from "../core/events.ts";
import { DiskFileRepository, type FileRepository } from "../infra/fs-repository.ts";
import { LegacyConverterStrategy, PassthroughStrategy, type TransformStrategy } from "../infra/transform.ts";
import { IncrementalCache } from "../infra/cache.ts";
import { PipelineState } from "./state.ts";
import type { AbstractStage, StageSummary } from "./stage.ts";
import { CollectStage } from "./stages/collect.ts";
import { BuildStage, VersionFirstSelection } from "./stages/build.ts";
import { PackStage } from "./stages/pack.ts";
import { BundleStage } from "./stages/bundle.ts";
import { HgHubStage } from "./stages/hghub.ts";

export type StageName = "collect" | "build" | "pack" | "bundle" | "hghub";

export interface RunResult {
  readonly summaries: Partial<Record<StageName, StageSummary>>;
  readonly state: PipelineState;
}

export interface FacadeOptions {
  readonly bundleName?: string;
  /** 子进程并发数 */
  readonly jobs?: number;
  /** 是否启用增量缓存 */
  readonly cache?: boolean;
  /** 严格模式：有源转换失败就以非零退出码结束（CI 用） */
  readonly strict?: boolean;
  /** 官方 verify-source.mjs 路径（仅在 live 命令里用） */
  readonly verifier?: string;
  /** 单源验证超时（毫秒） */
  readonly timeoutMs?: number;
  /** live 命令的失败重试次数 */
  readonly retries?: number;
  /** live 命令只验这几个源 */
  readonly only?: ReadonlyArray<string>;
  /** sync 命令拉上游时用的代理 */
  readonly proxy?: string;
}

export class PipelineFacade {
  private readonly repo: FileRepository;
  private readonly bus: EventBus;
  private readonly ctx: BuildContext;
  private readonly bundleName: string;
  private readonly jobs: number;
  private readonly cache: IncrementalCache | null;

  constructor(ctx: BuildContext, repo: FileRepository, bus: EventBus, options: FacadeOptions = {}) {
    this.ctx = ctx;
    this.repo = repo;
    this.bus = bus;
    this.bundleName = options.bundleName ?? "hghubx-all";
    this.jobs = Math.max(1, options.jobs ?? 6);
    this.cache =
      options.cache === false ? null : new IncrementalCache(repo, path.join(ctx.root, ".cache"));
  }

  /** 选转换策略：有旧转换器就用它（可回溯），否则直通 */
  private resolveTransform(): TransformStrategy {
    const converter = this.ctx.legacyConverter;
    if (converter && this.repo.exists(converter)) {
      return new LegacyConverterStrategy(this.repo, converter, this.ctx.stagingDir);
    }
    return new PassthroughStrategy(this.repo, this.ctx.sourcesDir);
  }

  private stage(name: StageName, repo: FileRepository, ctx: BuildContext): AbstractStage {
    switch (name) {
      case "collect":
        return new CollectStage(repo, path.join(ctx.root, ".verify-tmp"), this.jobs);
      case "build":
        return new BuildStage(repo, this.resolveTransform(), new VersionFirstSelection(), this.cache, this.jobs);
      case "pack":
        return new PackStage(repo);
      case "bundle":
        return new BundleStage(repo, this.bundleName);
      case "hghub":
        return new HgHubStage(repo, path.join(ctx.root, ".verify-tmp"), this.jobs);
      default: {
        const never: never = name;
        throw new Error(`未知阶段 ${String(never)}`);
      }
    }
  }

  async run(stages: ReadonlyArray<StageName>): Promise<RunResult> {
    const state = new PipelineState();
    const summaries: Partial<Record<StageName, StageSummary>> = {};
    for (const name of stages) {
      summaries[name] = await this.stage(name, this.repo, this.ctx).run(state, this.ctx, this.bus);
    }
    return { summaries, state };
  }

  get cacheStats(): { hits: number; misses: number } {
    return this.cache?.stats ?? { hits: 0, misses: 0 };
  }

  static create(ctx: BuildContext, bus: EventBus, options: FacadeOptions = {}): PipelineFacade {
    return new PipelineFacade(ctx, new DiskFileRepository(), bus, options);
  }
}

/** 常用组合：全量、仅聚合、仅打包 */
export const PIPELINES: Record<string, ReadonlyArray<StageName>> = {
  all: ["collect", "build", "pack", "bundle", "hghub"],
  hghubx: ["collect", "build", "pack", "bundle"],
  hghub: ["collect", "build", "hghub"],
  repack: ["pack", "bundle"],
  collect: ["collect"],
  build: ["collect", "build"],
};
