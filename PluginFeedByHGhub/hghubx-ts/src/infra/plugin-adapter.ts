/**
 * 插件扫描 + 元信息读取（Adapter 模式）
 *
 * 输入是"散落在若干仓库里的 .js 文件"，输出统一的 PluginUnit。
 *
 * 两段式：
 *   1. 枚举 + 廉价规则过滤（纯内存，毫秒级）
 *   2. 对幸存者批量并发跑 `node --check`（贵检查，受 --jobs 控制）
 * 这样"贵检查"只跑在真正可能是插件的文件上，且不再串行。
 */
import path from "node:path";
import vm from "node:vm";
import type { PluginUnit, SkippedFile } from "../domain/types.ts";
import type { FileRepository } from "./fs-repository.ts";
import type { Validator } from "./validators.ts";
import { mapLimit } from "./concurrency.ts";
import { nodeSyntaxChecker } from "./process.ts";

export interface ScanOptions {
  /** 要扫描的仓库目录名（相对 workspace） */
  readonly repos: ReadonlyArray<string>;
  /** 递归深度上限，防止扫到 node_modules 深处 */
  readonly maxDepth?: number;
  /** 语法检查并发数 */
  readonly jobs?: number;
  /** 语法检查脚本落盘目录 */
  readonly scratchDir: string;
}

export interface ScanResult {
  readonly plugins: PluginUnit[];
  readonly skipped: SkippedFile[];
}

/** 从插件源码里抽 meta（先用沙箱 eval，失败再退回正则，兼容两种写法） */
export class MetaExtractor {
  extract(code: string): { id: string; name: string; version: string; description: string } {
    const text = this.viaSandbox(code) ?? this.viaRegex(code);
    return { id: text.id, name: text.name, version: text.version, description: text.description };
  }

  /** 沙箱执行：只取 meta，插件主体（export default）在此不执行 */
  private viaSandbox(code: string): { id: string; name: string; version: string; description: string } | null {
    try {
      const head = code.replace(/export\s+default[\s\S]*$/, "");
      const body = head.replace(/export\s+const\s+meta\s*=/, "globalThis.__meta =");
      const sandbox: Record<string, unknown> = {};
      vm.createContext(sandbox);
      vm.runInContext(`${body}\n;globalThis.__out = globalThis.__meta;`, sandbox, { timeout: 500 });
      const meta = sandbox.__out as Record<string, unknown> | undefined;
      if (!meta || typeof meta !== "object" || !meta.id) return null;
      return {
        id: String(meta.id),
        name: String(meta.name ?? meta.id),
        version: String(meta.version ?? "0"),
        description: String(meta.description ?? ""),
      };
    } catch {
      return null;
    }
  }

  /** 正则兜底：与旧脚本同一套匹配，保证 id / version 逐字一致 */
  private viaRegex(code: string): { id: string; name: string; version: string; description: string } {
    const pick = (field: string): string => {
      const re = new RegExp(`export\\s+const\\s+meta\\s*=\\s*\\{[\\s\\S]*?${field}:\\s*["'\`]([^"'\`]+)["'\`]`);
      return (code.match(re) ?? [])[1] ?? "";
    };
    const id = pick("id");
    return { id, name: pick("name") || id, version: pick("version") || "0", description: pick("description") };
  }
}

interface Candidate {
  readonly slug: string;
  readonly repo: string;
  readonly file: string;
  readonly code: string;
}

export class PluginScanner {
  private readonly repo: FileRepository;
  private readonly validator: Validator;
  private readonly extractor = new MetaExtractor();

  constructor(repo: FileRepository, validator: Validator) {
    this.repo = repo;
    this.validator = validator;
  }

  async scan(workspace: string, options: ScanOptions): Promise<ScanResult> {
    const maxDepth = options.maxDepth ?? 3;
    const candidates: Candidate[] = [];
    const skipped: SkippedFile[] = [];

    const walk = (dir: string, repoName: string, depth: number): void => {
      if (depth > maxDepth) return;
      for (const entry of this.repo.listDirEntries(dir)) {
        if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, repoName, depth + 1);
          continue;
        }
        if (!entry.name.endsWith(".js")) continue;

        const rel = path.relative(workspace, full);
        const code = this.repo.readText(full);
        const verdict = this.validator.check({
          fileName: entry.name,
          relPath: rel,
          code,
          bytes: Buffer.byteLength(code),
        });
        if (!verdict.ok) {
          skipped.push({ rel, why: verdict.why ?? "未通过校验" });
          continue;
        }
        const base = path.basename(rel, ".js");
        candidates.push({
          slug: `${repoName}__${base}`.replace(/[^a-zA-Z0-9._-]/g, "-"),
          repo: repoName,
          file: rel,
          code,
        });
      }
    };

    for (const repoName of options.repos) {
      const dir = path.join(workspace, repoName);
      if (!this.repo.exists(dir)) {
        skipped.push({ rel: repoName, why: "目录不存在" });
        continue;
      }
      walk(dir, repoName, 0);
    }

    // 贵检查：并发跑 node --check
    this.repo.ensureDir(options.scratchDir);
    const jobs = options.jobs ?? 6;
    const verdicts = await mapLimit(candidates, jobs, async (candidate, index) => {
      const probe = path.join(options.scratchDir, `${index}.mjs`);
      this.repo.writeText(probe, candidate.code);
      const result = await nodeSyntaxChecker(probe);
      this.repo.removeDir(probe);
      return result;
    });

    const plugins: PluginUnit[] = [];
    candidates.forEach((candidate, index) => {
      const verdict = verdicts[index];
      if (!verdict.ok) {
        skipped.push({ rel: candidate.file, why: verdict.why ?? "语法检查未通过" });
        return;
      }
      const meta = this.extractor.extract(candidate.code);
      if (!meta.id) {
        skipped.push({ rel: candidate.file, why: "meta 缺少 id" });
        return;
      }
      plugins.push({
        slug: candidate.slug,
        repo: candidate.repo,
        file: candidate.file,
        id: meta.id,
        version: meta.version,
        bytes: candidate.code.length,
        code: candidate.code,
      });
    });

    return { plugins, skipped };
  }
}