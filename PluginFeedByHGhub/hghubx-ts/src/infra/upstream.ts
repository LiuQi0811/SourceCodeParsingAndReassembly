/**
 * 上游追踪（Upstream）
 *
 * 本地的 10 个插件仓库是"快照"，不跟着上游走。这个模块负责：
 *   1. 把上游仓库浅克隆到 `.upstream/`（不进 git，随时可删）；
 *   2. 每次 pull 只取最新一次提交，并记录是否真的变了；
 *   3. 对比上游 meta 版本与当前 sources/ 的版本，得出"新增/升版/未变"。
 *
 * 关键约束：只读上游，绝不回写那 10 个快照目录——升版靠 build 阶段的
 * "同 id 取版本最高者"完成，快照本身保持原样。
 */
import fs from "node:fs";
import path from "node:path";
import { runProcess } from "./process.ts";

export interface UpstreamSpec {
  /** 落盘目录名，建议 `owner-repo` */
  readonly dir: string;
  readonly url: string;
}

export interface PullResult {
  readonly dir: string;
  readonly url: string;
  readonly ok: boolean;
  readonly note: string;
  /** 本次是否拉到新提交 */
  readonly changed: boolean;
}

export interface VersionDiff {
  readonly added: ReadonlyArray<string>;
  readonly updated: ReadonlyArray<{ id: string; from: string; to: string }>;
  readonly same: number;
}

/** 从插件源码里抠 meta.id / meta.version；抠不到就跳过 */
function readMeta(file: string): { id: string; version: string } | null {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const head = text.slice(0, 4000);
  const id = /export\s+const\s+meta\s*=\s*\{[\s\S]{0,600}?\bid\s*:\s*["']([^"']+)/.exec(head);
  const version = /export\s+const\s+meta\s*=\s*\{[\s\S]{0,600}?\bversion\s*:\s*["']([^"']+)/.exec(head);
  if (!id) return null;
  return { id: id[1], version: version ? version[1] : "" };
}

export class UpstreamSync {
  private readonly baseDir: string;
  private readonly proxy: string | null;

  constructor(baseDir: string, proxy: string | null) {
    this.baseDir = baseDir;
    this.proxy = proxy;
  }

  private gitArgs(): string[] {
    return this.proxy ? ["-c", `http.proxy=${this.proxy}`, "-c", `https.proxy=${this.proxy}`] : [];
  }

  private async head(dir: string): Promise<string> {
    const r = await runProcess("git", ["-C", dir, "rev-parse", "--short", "HEAD"]);
    return r.code === 0 ? r.stdout.trim() : "";
  }

  /** 拉取全部上游；单个失败不影响其余 */
  async pull(specs: readonly UpstreamSpec[]): Promise<{ dirs: string[]; results: PullResult[] }> {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const results: PullResult[] = [];
    const dirs: string[] = [];

    for (const spec of specs) {
      const target = path.join(this.baseDir, spec.dir);
      const before = fs.existsSync(target) ? await this.head(target) : "";

      if (!fs.existsSync(target)) {
        const clone = await runProcess(
          "git",
          [...this.gitArgs(), "clone", "--depth", "1", spec.url, target],
          300_000,
        );
        if (clone.code !== 0) {
          results.push({
            dir: spec.dir,
            url: spec.url,
            ok: false,
            changed: false,
            note: `克隆失败：${clone.stderr.split("\n").slice(-2).join(" ").trim().slice(0, 120)}`,
          });
          continue;
        }
        const sha = await this.head(target);
        results.push({ dir: spec.dir, url: spec.url, ok: true, changed: true, note: `首次克隆 @${sha}` });
        dirs.push(target);
        continue;
      }

      const fetch = await runProcess(
        "git",
        [...this.gitArgs(), "-C", target, "fetch", "--depth", "1", "origin"],
        120_000,
      );
      if (fetch.code !== 0) {
        results.push({
          dir: spec.dir,
          url: spec.url,
          ok: false,
          changed: false,
          note: `拉取失败：${fetch.stderr.split("\n").slice(-1).join("").trim().slice(0, 120)}`,
        });
        dirs.push(target);
        continue;
      }
      await runProcess("git", ["-C", target, "reset", "--hard", "FETCH_HEAD"]);
      const after = await this.head(target);
      results.push({
        dir: spec.dir,
        url: spec.url,
        ok: true,
        changed: after !== before,
        note: after === before ? `无变化 @${after}` : `${before || "?"} → ${after}`,
      });
      dirs.push(target);
    }

    return { dirs, results };
  }

  /** 上游插件 meta 版本 vs 当前 sources/ 里已产出的版本 */
  diffAgainst(sourcesDir: string, upstreamDirs: readonly string[]): VersionDiff {
    const built = new Map<string, string>();
    if (fs.existsSync(sourcesDir)) {
      for (const entry of fs.readdirSync(sourcesDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        try {
          const manifest = JSON.parse(
            fs.readFileSync(path.join(sourcesDir, entry.name, "manifest.json"), "utf8"),
          ) as { id: string; version: string };
          built.set(manifest.id, manifest.version);
        } catch {
          /* 产物损坏时忽略，check 阶段会报 */
        }
      }
    }

    const added: string[] = [];
    const updated: Array<{ id: string; from: string; to: string }> = [];
    let same = 0;
    const seen = new Set<string>();

    for (const dir of upstreamDirs) {
      const walk = (current: string): void => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
          if (entry.name === ".git") continue;
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) {
            walk(full);
            continue;
          }
          if (!full.endsWith(".js")) continue;
          const meta = readMeta(full);
          if (!meta || seen.has(meta.id)) continue;
          seen.add(meta.id);
          const current_ = built.get(meta.id);
          if (current_ === undefined) added.push(meta.id);
          else if (current_ !== meta.version) updated.push({ id: meta.id, from: current_, to: meta.version });
          else same += 1;
        }
      };
      if (fs.existsSync(dir)) walk(dir);
    }

    return { added, updated, same };
  }
}