/**
 * 分级包（Curated Bundle）
 *
 * 主 bundle 保留全部源，不做删减；这里另出一份"验证过能用"的子集，
 * 让用户导入后不至于满屏报错。两个产物并存，随时可切。
 *
 * 入选规则：
 *   1. live 验证通过（首页/搜索/播放至少一项真跑通）；
 *   2. 或官方原因明确是登录墙——站点活着、插件正常，只是游客看不了新片，
 *      这种属于"能用但要账号"，不该当坏源剔掉。
 *
 * 只读现有 bundle 与报告，不改任何源；产物落在 `curated/`。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

interface SourcePackage {
  readonly manifest: {
    id: string;
    name: string;
    version: string;
    description?: string;
  };
  readonly code: string;
}

interface BundleFile {
  readonly bundleVersion: number;
  readonly sources: SourcePackage[];
}

interface ReportEntry {
  readonly id: string;
  readonly verdict: "pass" | "fail" | "error";
  readonly reason: string;
  readonly message: string;
}

interface Report {
  readonly generatedAt: string;
  readonly results: ReportEntry[];
}

export interface CurateOptions {
  readonly bundlePath: string;
  readonly reportPath: string;
  readonly outDir: string;
  readonly name: string;
  /** 额外放行的原因模式，默认只放行登录墙 */
  readonly allow?: ReadonlyArray<RegExp>;
}

export interface CurateResult {
  readonly selected: string[];
  readonly excluded: number;
  readonly allowlisted: string[];
  readonly mb: number;
  readonly sha256: string;
}

const DEFAULT_ALLOW: ReadonlyArray<RegExp> = [/需登录|会员墙/];

export class Curator {
  private readonly options: CurateOptions;

  constructor(options: CurateOptions) {
    this.options = options;
  }

  /** 选出 id 清单；报告里没有的源一律不进（没有证据就不放行） */
  select(report: Report): { selected: string[]; allowlisted: string[]; excluded: number } {
    const allow = this.options.allow ?? DEFAULT_ALLOW;
    const selected: string[] = [];
    const allowlisted: string[] = [];
    for (const r of report.results) {
      if (r.verdict === "pass") {
        selected.push(r.id);
        continue;
      }
      if (allow.some((re) => re.test(`${r.reason} ${r.message}`))) {
        selected.push(r.id);
        allowlisted.push(r.id);
      }
    }
    return { selected, allowlisted, excluded: report.results.length - selected.length };
  }

  run(): CurateResult {
    const bundle = JSON.parse(fs.readFileSync(this.options.bundlePath, "utf8")) as BundleFile;
    const report = JSON.parse(fs.readFileSync(this.options.reportPath, "utf8")) as Report;
    const { selected, allowlisted, excluded } = this.select(report);
    const keep = new Set(selected);

    const sources = bundle.sources
      .filter((s) => keep.has(s.manifest.id))
      .sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
    if (sources.length === 0) throw new Error("没有源入选：检查报告路径是否与 bundle 对应");

    const outDir = this.options.outDir;
    fs.mkdirSync(outDir, { recursive: true });

    // 1) HGhubX 多源包（与主 bundle 同格式，浏览器/客户端都能直接吃）
    const raw = JSON.stringify({ bundleVersion: 1, sources });
    fs.writeFileSync(path.join(outDir, `${this.options.name}.json`), raw, "utf8");

    // 2) 分享口令（体积大，gitignore）
    const gz = zlib.gzipSync(Buffer.from(raw, "utf8"), { level: zlib.constants.Z_BEST_COMPRESSION });
    fs.writeFileSync(path.join(outDir, `${this.options.name}.share.txt`), `hghubx-bundle://${gz.toString("base64url")}\n`, "utf8");

    // 3) 人读清单，写清筛选依据，避免以后不知道这 30 个是怎么来的
    fs.writeFileSync(
      path.join(outDir, `${this.options.name}.index.json`),
      `${JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          count: sources.length,
          policy: "live 验证通过；另放行官方原因为登录墙的源",
          verifiedAt: report.generatedAt,
          allowlisted,
          sources: sources.map((s) => ({
            id: s.manifest.id,
            name: s.manifest.name,
            version: s.manifest.version,
            bytes: s.code.length,
          })),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    // 4) HGhub(HPP 1.0) 侧：只挑同样这批，落 manifest + 单文件
    const hgDir = path.join(outDir, "hghub");
    fs.mkdirSync(path.join(hgDir, "plugins"), { recursive: true });
    const plugins = sources.map((s) => {
      const file = `${s.manifest.id}.js`;
      fs.writeFileSync(path.join(hgDir, "plugins", file), s.code, "utf8");
      return {
        id: s.manifest.id,
        name: s.manifest.name,
        version: s.manifest.version,
        url: `plugins/${file}`,
        description: s.manifest.description ?? "",
      };
    });
    fs.writeFileSync(
      path.join(hgDir, "manifest.json"),
      `${JSON.stringify(
        {
          name: `HGhub 插件合集（精选 ${String(sources.length)} 源）`,
          description: "只含 live 验证通过的源；全量版见同目录上一级的 hghub-bundle/manifest.json",
          plugins,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    return {
      selected: sources.map((s) => s.manifest.id),
      excluded,
      allowlisted,
      mb: Number((Buffer.byteLength(raw) / 1048576).toFixed(2)),
      sha256: crypto.createHash("sha256").update(raw, "utf8").digest("hex"),
    };
  }
}