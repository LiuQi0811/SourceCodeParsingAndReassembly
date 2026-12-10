/**
 * 源包 / 多源包 构造器（Factory + Builder 模式）
 *
 * - SourcePackageFactory：单文件成品的唯一构造入口，runtime 归一化只在这里做。
 * - BundleBuilder：链式拼接多源包，负责排序、分享口令、索引。
 *   "怎么拼"和"拼什么"分离，测试时可以只 build 不落盘。
 */
import zlib from "node:zlib";
import crypto from "node:crypto";
import type {
  BundleIndexEntry,
  SourceBundle,
  SourceManifest,
  SourcePackage,
  SourceUnit,
} from "../domain/types.ts";

/** 工厂：把磁盘上的 manifest 归一化成客户端要的单文件成品 */
export class SourcePackageFactory {
  create(manifest: SourceManifest, code: string): SourcePackage {
    const normalized: SourceManifest = {
      ...manifest,
      runtime: { kind: "quickjs", entry: "inline" },
    };
    delete normalized.runtime.hash;
    return { schemaVersion: 1, manifest: normalized, code, updateUrls: [] };
  }
}

export interface BuiltBundle {
  readonly bundle: SourceBundle;
  /** 落盘用的紧凑 JSON（不含换行），与旧产物逐字节一致 */
  readonly raw: string;
  /** hghubx-bundle:// 分享口令 */
  readonly shareToken: string;
  readonly index: BundleIndexEntry[];
}

export class BundleBuilder {
  private readonly sources: SourcePackage[] = [];
  private name = "hghubx-all";

  named(name: string): this {
    this.name = name;
    return this;
  }

  add(pkg: SourcePackage): this {
    this.sources.push(pkg);
    return this;
  }

  addAll(pkgs: Iterable<SourcePackage>): this {
    for (const p of pkgs) this.sources.push(p);
    return this;
  }

  /** 同一 id 只保留一个（后加入者不会覆盖已完成的那条） */
  dedupeById(): this {
    const seen = new Set<string>();
    const kept: SourcePackage[] = [];
    for (const p of this.sources) {
      if (seen.has(p.manifest.id)) continue;
      seen.add(p.manifest.id);
      kept.push(p);
    }
    this.sources.length = 0;
    this.sources.push(...kept);
    return this;
  }

  build(): BuiltBundle {
    const sorted = [...this.sources].sort((a, b) =>
      String(a.manifest.id).localeCompare(String(b.manifest.id)),
    );
    const bundle: SourceBundle = { bundleVersion: 1, sources: sorted };
    const raw = JSON.stringify(bundle);
    const gz = zlib.gzipSync(Buffer.from(raw, "utf8"), { level: zlib.constants.Z_BEST_COMPRESSION });
    return {
      bundle,
      raw,
      shareToken: `hghubx-bundle://${gz.toString("base64url")}`,
      index: sorted.map((p) => ({
        id: p.manifest.id,
        name: p.manifest.name,
        version: p.manifest.version,
        origins: (p.manifest.network?.origins ?? []).length,
        mediaOrigins: (p.manifest.network?.mediaOrigins ?? []).length,
        bytes: p.code.length,
      })),
    };
  }

  /** 单源分享口令：hghubx-src:// + gzip(JSON) */
  static singleShareToken(pkg: SourcePackage): string {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(pkg), "utf8"), {
      level: zlib.constants.Z_BEST_COMPRESSION,
    });
    return `hghubx-src://${gz.toString("base64url")}`;
  }

  static codeDigest(code: string): string {
    return crypto.createHash("sha256").update(code, "utf8").digest("hex").slice(0, 12);
  }

  get size(): number {
    return this.sources.length;
  }

  get bundleName(): string {
    return this.name;
  }

  /** 工厂方法：直接从 SourceUnit 造包，省掉调用方手工拼装 */
  static factory = new SourcePackageFactory();
}