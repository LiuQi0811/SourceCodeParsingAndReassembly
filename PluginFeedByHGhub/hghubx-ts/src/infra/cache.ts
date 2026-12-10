/**
 * 增量缓存（Cache-Aside 模式）
 *
 * 转换一个插件要起一次 convert.mjs（约 270ms）。改一个插件就把 203 个全转一遍很浪费，
 * 所以按「插件内容 sha256」缓存转换结果：命中就直接复用上次的 manifest + 源码。
 *
 * 目录结构：.cache/units/<slug>/{meta.json, <sourceId>/{manifest.json,source.js}}
 * 只按内容哈希命中，插件改了内容就自动失效，不会拿到过期产物。
 */
import path from "node:path";
import type { FileRepository } from "./fs-repository.ts";

export interface CachedUnit {
  readonly id: string;
  readonly manifest: unknown;
  readonly code: string;
  /** 缓存里的源目录，可直接复制 */
  readonly dir: string;
}

export class IncrementalCache {
  private readonly repo: FileRepository;
  private readonly dir: string;
  private hits = 0;
  private misses = 0;

  constructor(repo: FileRepository, dir: string) {
    this.repo = repo;
    this.dir = dir;
  }

  private unitDir(slug: string): string {
    return path.join(this.dir, "units", slug.replace(/[^a-zA-Z0-9._-]/g, "-"));
  }

  /** 命中返回缓存目录，否则 null（哈希不一致视为未命中） */
  hit(slug: string, hash: string): string | null {
    const dir = this.unitDir(slug);
    const metaFile = path.join(dir, "meta.json");
    if (!this.repo.exists(metaFile)) {
      this.misses += 1;
      return null;
    }
    try {
      const meta = this.repo.readJson<{ hash: string }>(metaFile);
      if (meta.hash !== hash) {
        this.misses += 1;
        return null;
      }
    } catch {
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return dir;
  }

  /** 转换成功后写入缓存（整目录复制，保留原始产物字节） */
  put(slug: string, hash: string, fromDir: string): void {
    const dir = this.unitDir(slug);
    this.repo.removeDir(dir);
    this.repo.copyDir(fromDir, dir);
    this.repo.writeJson(path.join(dir, "meta.json"), { hash });
  }

  /**
   * 读出缓存目录下的全部源。
   * 注意：转换器一次可能产出多个 id，所以是「一级子目录各一个源」，不是单文件。
   */
  readUnits(dir: string): CachedUnit[] {
    const units: CachedUnit[] = [];
    for (const entry of this.repo.listDirEntries(dir)) {
      if (!entry.isDirectory()) continue;
      const unitDir = path.join(dir, entry.name);
      const manifestFile = path.join(unitDir, "manifest.json");
      const codeFile = path.join(unitDir, "source.js");
      if (!this.repo.exists(manifestFile) || !this.repo.exists(codeFile)) continue;
      units.push({
        id: entry.name,
        manifest: this.repo.readJson<unknown>(manifestFile),
        code: this.repo.readText(codeFile),
        dir: unitDir,
      });
    }
    return units;
  }

  get stats(): { hits: number; misses: number } {
    return { hits: this.hits, misses: this.misses };
  }
}
