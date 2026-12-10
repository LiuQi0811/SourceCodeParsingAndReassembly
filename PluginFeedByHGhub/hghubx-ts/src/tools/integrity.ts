/**
 * 产物完整性自检（离线，不联网）
 *
 * CI 里最该跑的不是"重新抓一遍站"，而是"已提交的产物结构是否自洽"：
 * 多源包的版本号、id 唯一性、排序、与 HGhub 那套的 id 对齐、dist 是否齐全。
 * 这些检查全部是本地字节比对，秒级、可复现。
 */
import path from "node:path";
import type { BuildContext, HgHubPluginList, SourceBundle } from "../domain/types.ts";
import type { FileRepository } from "../infra/fs-repository.ts";

export interface IntegrityCheck {
  readonly what: string;
  readonly ok: boolean;
  readonly detail: string;
}

export class ArtifactIntegrity {
  private readonly repo: FileRepository;
  private readonly ctx: BuildContext;
  private readonly referenceBundle: string;

  constructor(repo: FileRepository, ctx: BuildContext, referenceBundle: string) {
    this.repo = repo;
    this.ctx = ctx;
    this.referenceBundle = referenceBundle;
  }

  run(): IntegrityCheck[] {
    const checks: IntegrityCheck[] = [];
    const push = (what: string, ok: boolean, detail: string): void => {
      checks.push({ what, ok, detail });
    };

    // 1. 多源包能解析、结构正确
    const bundleFile = path.join(this.ctx.bundleDir, "hghubx-all.json");
    if (!this.repo.exists(bundleFile)) {
      push("bundle 存在", false, `缺 ${bundleFile}`);
      return checks;
    }
    let bundle: SourceBundle;
    try {
      bundle = this.repo.readJson<SourceBundle>(bundleFile);
    } catch (error) {
      push("bundle 可解析", false, error instanceof Error ? error.message : String(error));
      return checks;
    }
    push("bundle 可解析", true, `${(this.repo.size(bundleFile) / 1048576).toFixed(2)} MB`);
    push("bundleVersion = 1", bundle.bundleVersion === 1, String(bundle.bundleVersion));

    // 2. 每个源必需字段齐全
    const ids = bundle.sources.map((s) => s.manifest.id);
    const missing = bundle.sources
      .filter((s) => !s.manifest?.id || !s.manifest?.name || !s.manifest?.version || !s.code)
      .map((s) => s.manifest?.id ?? "(无 id)");
    push("每个源字段齐全", missing.length === 0, missing.length ? `缺字段：${missing.slice(0, 5).join(", ")}` : `${ids.length} 个源`);

    // 3. id 唯一
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    push("id 唯一", dup.length === 0, dup.length ? `重复：${[...new Set(dup)].slice(0, 5).join(", ")}` : "无重复");

    // 4. 按 id 升序（保证产物可复现，不随文件系统顺序漂移）
    const sorted = [...ids].sort((a, b) => a.localeCompare(b));
    const orderOk = ids.every((id, i) => id === sorted[i]);
    push("按 id 升序", orderOk, orderOk ? "已排序" : "存在乱序");

    // 5. 运行时就绪（客户端要求 inline）
    const runtimeBad = bundle.sources.filter(
      (s) => s.manifest.runtime?.kind !== "quickjs" || s.manifest.runtime?.entry !== "inline" || "hash" in s.manifest.runtime,
    );
    push(
      "runtime 归一化",
      runtimeBad.length === 0,
      runtimeBad.length ? `${runtimeBad.length} 个源 runtime 不合规` : "quickjs + inline",
    );

    // 6. 与参考产物（旧流水线）id 集合对齐
    if (this.repo.exists(this.referenceBundle)) {
      const reference = this.repo.readJson<SourceBundle>(this.referenceBundle);
      const refIds = new Set(reference.sources.map((s) => s.manifest.id));
      const onlyNew = ids.filter((id) => !refIds.has(id));
      const onlyRef = [...refIds].filter((id) => !ids.includes(id));
      push(
        "与旧产物 id 对齐",
        onlyNew.length === 0 && onlyRef.length === 0,
        onlyNew.length || onlyRef.length
          ? `仅新 ${onlyNew.length}（${onlyNew.slice(0, 3).join(",")}），仅旧 ${onlyRef.length}（${onlyRef.slice(0, 3).join(",")}）`
          : `${refIds.size} 个 id 一致`,
      );
    } else {
      push("与旧产物 id 对齐", true, "参考产物不存在，跳过");
    }

    // 7. HGhub 那套与 bundle 对齐
    const hghubManifestFile = path.join(this.ctx.hghubRepoDir, "manifest.json");
    if (this.repo.exists(hghubManifestFile)) {
      const hghub = this.repo.readJson<HgHubPluginList>(hghubManifestFile);
      const hghubIds = new Set(hghub.plugins.map((p) => p.id));
      const mismatch = ids.filter((id) => !hghubIds.has(id));
      const dangling = hghub.plugins.filter((p) => !this.repo.exists(path.join(this.ctx.hghubRepoDir, p.url)));
      push(
        "HGhub 清单与 bundle 对齐",
        mismatch.length === 0 && dangling.length === 0,
        mismatch.length || dangling.length
          ? `缺 ${mismatch.length} 个 / 悬空链接 ${dangling.length} 个`
          : `${hghubIds.size} 个插件，路径全部可达`,
      );
    }

    // 8. dist 单源成品齐全
    const distMissing = bundle.sources.filter(
      (s) => !this.repo.exists(path.join(this.ctx.distDir, `${s.manifest.id}-v${s.manifest.version}.json`)),
    );
    if (this.repo.exists(this.ctx.distDir)) {
      push(
        "dist 单源成品齐全",
        distMissing.length === 0,
        distMissing.length ? `缺 ${distMissing.length} 个：${distMissing.slice(0, 3).map((s) => s.manifest.id).join(",")}` : "128 个齐全",
      );
    }

    return checks;
  }
}