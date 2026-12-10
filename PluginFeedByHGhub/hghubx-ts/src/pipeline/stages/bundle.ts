/**
 * 阶段 4：合并多源包（bundle/hghubx-all.json + 分享口令 + 人读清单）
 *
 * 数据来源是 dist/ 里已经成型的单源成品——刻意不直接读 state，
 * 这样"只剩打包这一步"时也能单独运行（阶段可重入）。
 */
import path from "node:path";
import type { BuildContext, SourcePackage } from "../../domain/types.ts";
import type { EventBus } from "../../core/events.ts";
import type { PipelineState } from "../state.ts";
import { AbstractStage, type StageSummary } from "../stage.ts";
import type { FileRepository } from "../../infra/fs-repository.ts";
import { BundleBuilder } from "../../builders/bundle-builder.ts";

export class BundleStage extends AbstractStage {
  readonly name = "bundle";
  private readonly repo: FileRepository;
  private readonly bundleName: string;

  constructor(repo: FileRepository, bundleName: string) {
    super();
    this.repo = repo;
    this.bundleName = bundleName;
  }

  protected async execute(_state: PipelineState, ctx: BuildContext, bus: EventBus): Promise<StageSummary> {
    this.repo.ensureDir(ctx.bundleDir);

    const files = this.repo
      .listDir(ctx.distDir)
      .filter((f) => f.endsWith(".json") && !f.startsWith("_"));

    const builder = new BundleBuilder().named(this.bundleName);
    for (const f of files) {
      const pkg = this.repo.readJson<SourcePackage>(path.join(ctx.distDir, f));
      if (!pkg.manifest || !pkg.code) continue;
      builder.add(pkg);
    }

    const built = builder.build();
    this.repo.writeText(path.join(ctx.bundleDir, `${this.bundleName}.json`), built.raw);
    this.repo.writeText(path.join(ctx.bundleDir, `${this.bundleName}.share.txt`), `${built.shareToken}\n`);
    this.repo.writeJson(path.join(ctx.bundleDir, `${this.bundleName}.index.json`), {
      generatedAt: new Date().toISOString(),
      count: built.bundle.sources.length,
      sources: built.index,
    });

    bus.emit({
      type: "info",
      stage: this.name,
      message: `bundle ${(Buffer.byteLength(built.raw) / 1048576).toFixed(2)} MB · 口令 ${(
        Buffer.byteLength(built.shareToken) / 1048576
      ).toFixed(2)} MB`,
    });

    return {
      sources: built.bundle.sources.length,
      mb: Number((Buffer.byteLength(built.raw) / 1048576).toFixed(2)),
      sha256: this.repo.sha256(built.raw).slice(0, 12),
    };
  }
}