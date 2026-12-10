/**
 * 转换策略（Strategy 模式）
 *
 * "把 HPP 插件变成 HGhubX 源"有多种做法，管道只依赖 TransformStrategy：
 *   1. LegacyConverterStrategy：复用已过验证的 convert.mjs（默认，产物逐字节一致）
 *   2. PassthroughStrategy：sources/ 已是成品，只重新聚合
 *   3. 未来：纯 TS 原生实现，实现同一接口即可
 *
 * 注意是 async 的：底层用 execFile，才能真并发；spawnSync 会把事件循环锁住。
 */
import path from "node:path";
import type { PluginUnit, SourceManifest, SourceUnit } from "../domain/types.ts";
import type { FileRepository } from "./fs-repository.ts";
import { runProcess } from "./process.ts";

export interface TransformOutcome {
  readonly units: SourceUnit[];
  /** 转换失败时的原因（用于报告，不抛异常，避免一个坏插件中断全量） */
  readonly failure?: { slug: string; why: string };
}

/** convert.mjs 写出的逐文件报告（失败也 exit 0，必须读它才知道真相） */
interface ConvertReportEntry {
  readonly file: string;
  readonly id: string;
  readonly status: string;
  readonly notes?: string[];
}

export interface TransformStrategy {
  readonly name: string;
  transform(plugin: PluginUnit, outDir: string): Promise<TransformOutcome>;
}

/** 策略 A：调用现有 convert.mjs。零改动、可回溯，作为默认。 */
export class LegacyConverterStrategy implements TransformStrategy {
  readonly name = "legacy-convert.mjs";
  private readonly repo: FileRepository;
  private readonly converterPath: string;
  private readonly stagingRoot: string;

  constructor(repo: FileRepository, converterPath: string, stagingRoot: string) {
    this.repo = repo;
    this.converterPath = converterPath;
    this.stagingRoot = stagingRoot;
  }

  async transform(plugin: PluginUnit, outDir: string): Promise<TransformOutcome> {
    // 转换器要求输入是"仓库形态"：<in>/plugins/<file>.js
    const inDir = path.join(this.stagingRoot, "in", plugin.slug);
    this.repo.ensureDir(path.join(inDir, "plugins"));
    this.repo.writeText(path.join(inDir, "plugins", `${plugin.slug}.js`), plugin.code);
    this.repo.ensureDir(outDir);

    const r = await runProcess(process.execPath, [this.converterPath, inDir, outDir]);
    if (r.code !== 0) {
      const why = (r.stderr || r.stdout).trim().split("\n").slice(-1)[0] ?? "转换失败";
      return { units: [], failure: { slug: plugin.slug, why } };
    }

    const units = this.readUnits(outDir, plugin.slug);
    // 关键：转换器对单个源失败时仍然 exit 0，只把原因写进 _convert-report.json。
    // 不读这个文件，失败就会静默消失（既有实现里少了 2 个源却毫无记录）。
    const reported = this.readReportFailure(outDir);
    if (reported) return { units, failure: { slug: plugin.slug, why: reported } };
    if (!units.length) return { units, failure: { slug: plugin.slug, why: "转换器未产出任何源" } };
    return { units };
  }

  private readReportFailure(outDir: string): string | null {
    const file = path.join(outDir, "_convert-report.json");
    if (!this.repo.exists(file)) return null;
    try {
      const entries = this.repo.readJson<ConvertReportEntry[]>(file);
      const bad = entries.filter((e) => e.status !== "ok" && e.status !== "success");
      if (!bad.length) return null;
      return bad
        .map((e) => `${e.file}: ${(e.notes ?? []).join(" / ") || e.status}`)
        .join("; ");
    } catch {
      return null;
    }
  }

  private readUnits(outDir: string, slug: string): SourceUnit[] {
    const units: SourceUnit[] = [];
    for (const id of this.repo.listDir(outDir)) {
      const dir = path.join(outDir, id);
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
        bytes: this.repo.size(codeFile),
        slug,
      });
    }
    return units;
  }
}

/** 策略 B：直通。当 sources/ 已经是上一轮产物时，跳过转换只做聚合。 */
export class PassthroughStrategy implements TransformStrategy {
  readonly name = "passthrough";
  private readonly repo: FileRepository;
  private readonly sourcesDir: string;

  constructor(repo: FileRepository, sourcesDir: string) {
    this.repo = repo;
    this.sourcesDir = sourcesDir;
  }

  async transform(plugin: PluginUnit): Promise<TransformOutcome> {
    const dir = path.join(this.sourcesDir, plugin.id);
    const manifestFile = path.join(dir, "manifest.json");
    const codeFile = path.join(dir, "source.js");
    if (!this.repo.exists(manifestFile) || !this.repo.exists(codeFile)) {
      return { units: [], failure: { slug: plugin.slug, why: `sources/${plugin.id} 不存在` } };
    }
    const manifest = this.repo.readJson<SourceManifest>(manifestFile);
    const code = this.repo.readText(codeFile);
    return {
      units: [
        {
          id: manifest.id,
          version: manifest.version,
          manifest,
          code,
          dir,
          bytes: this.repo.size(codeFile),
          slug: plugin.slug,
        },
      ],
    };
  }
}

/** 择优策略：同 id 多版本时选哪个（版本优先，同版本比体积） */
export interface SelectionStrategy {
  readonly name: string;
  better(candidate: SourceUnit, incumbent: SourceUnit): boolean;
}