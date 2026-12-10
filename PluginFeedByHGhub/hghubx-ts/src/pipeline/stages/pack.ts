/**
 * 阶段 3：打包成单源成品（dist/<id>-v<ver>.json + 单源分享口令）
 */
import path from "node:path";
import type { BuildContext, SourceManifest, SourcePackage, SourceUnit } from "../../domain/types.ts";
import type { EventBus } from "../../core/events.ts";
import type { PipelineState } from "../state.ts";
import { AbstractStage, type StageSummary } from "../stage.ts";
import type { FileRepository } from "../../infra/fs-repository.ts";
import { BundleBuilder, SourcePackageFactory } from "../../builders/bundle-builder.ts";

export class PackStage extends AbstractStage {
  readonly name = "pack";
  private readonly repo: FileRepository;
  private readonly factory = new SourcePackageFactory();

  constructor(repo: FileRepository) {
    super();
    this.repo = repo;
  }

  protected async execute(state: PipelineState, ctx: BuildContext, bus: EventBus): Promise<StageSummary> {
    this.repo.resetDir(ctx.distDir);
    this.repo.ensureDir(path.join(ctx.distDir, "share"));

    const units = state.selected.length ? state.selected : this.loadFromDisk(ctx);
    const rows: Array<Record<string, unknown>> = [];
    let totalBytes = 0;

    for (const unit of units) {
      const pkg = this.factory.create(unit.manifest, unit.code);
      const json = `${JSON.stringify(pkg, null, 2)}\n`;
      const base = `${unit.manifest.id}-v${unit.manifest.version}`;
      this.repo.writeText(path.join(ctx.distDir, `${base}.json`), json);
      this.repo.writeText(
        path.join(ctx.distDir, "share", `${base}.share.txt`),
        `${BundleBuilder.singleShareToken(pkg)}\n`,
      );

      const bytes = Buffer.byteLength(json);
      totalBytes += bytes;
      rows.push({
        id: unit.manifest.id,
        name: unit.manifest.name,
        version: unit.manifest.version,
        bytes,
        codeBytes: Buffer.byteLength(unit.code),
        sha256: BundleBuilder.codeDigest(unit.code),
        channels: ((unit.manifest.catalog as { channels?: unknown[] } | undefined)?.channels ?? []).length,
        origins: (unit.manifest.network?.origins ?? []).length,
        mediaOrigins: (unit.manifest.network?.mediaOrigins ?? []).length,
      });
    }

    this.repo.writeJson(path.join(ctx.distDir, "_index.json"), rows);

    const big = rows.filter((r) => Number(r.bytes) > 300 * 1024);
    if (big.length) {
      bus.emit({
        type: "info",
        stage: this.name,
        message: `体积偏大：${big.map((r) => `${r.id}:${(Number(r.bytes) / 1024).toFixed(0)}KB`).join(", ")}`,
      });
    }

    return { packages: units.length, totalKB: Math.round(totalBytes / 1024) };
  }

  /** sources/ 已存在时（只跑 pack 的场景），从磁盘恢复 */
  private loadFromDisk(ctx: BuildContext): SourceUnit[] {
    const units: SourceUnit[] = [];
    for (const name of this.repo.listDir(ctx.sourcesDir).sort()) {
      const dir = path.join(ctx.sourcesDir, name);
      const manifestFile = path.join(dir, "manifest.json");
      const codeFile = path.join(dir, "source.js");
      if (!this.repo.exists(manifestFile) || !this.repo.exists(codeFile)) continue;
      const manifest = this.repo.readJson<SourceManifest>(manifestFile);
      const code = this.repo.readText(codeFile);
      units.push({
        id: manifest.id,
        version: manifest.version,
        manifest,
        code,
        dir,
        bytes: Buffer.byteLength(code),
        slug: name,
      });
    }
    return units;
  }
}

export type { SourcePackage };