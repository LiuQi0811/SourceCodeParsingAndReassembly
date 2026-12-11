/**
 * 配置解析（集中化，替代散落在每个脚本头部的 process.argv 解析）
 */
import path from "node:path";
import url from "node:url";
import type { BuildContext } from "../domain/types.ts";

/** 默认聚合的仓库（与旧流水线一致；新增仓库只改这里） */
export const DEFAULT_REPOS = [
  "hghub-plugin_2",
  "HGhub-Plugin",
  "hghub-plugins",
  "hghub-plugins_1",
  "hghub-plugins_2",
  "hghub-plugins_3",
  "HGhub-plugins_4",
  "huangguo-plugin",
  "hghub-plugin_1",
  "hghub-hongguo-plugins",
] as const;

export const PROJECT_ROOT = path.resolve(
  path.dirname(url.fileURLToPath(import.meta.url)),
  "..",
  "..",
);

export interface CliFlags {
  readonly command: string;
  readonly json: boolean;
  readonly quiet: boolean;
  readonly dryRun: boolean;
  readonly repos: string[] | null;
  readonly bundleName: string;
  readonly legacyConverter: string | null;
  readonly out: string | null;
  /** 子进程并发数，默认 6 */
  readonly jobs: number;
  /** 是否启用增量缓存，默认 true */
  readonly useCache: boolean;
  /** 严格模式：转换失败即非零退出 */
  readonly strict: boolean;
  /** 官方 verify-source.mjs 的路径（默认取 $HGHUBX_REPO 或 /tmp/HGhubX） */
  readonly verifier: string | null;
  /** 单源验证超时（毫秒） */
  readonly timeoutMs: number;
  /** live 命令失败重试次数 */
  readonly retries: number;
  /** live 命令只验这几个源 */
  readonly only: string[] | null;
}

const VALUE_FLAGS = new Set(["--repos", "--name", "--converter", "--out", "--jobs", "--verifier", "--timeout", "--retries", "--only"]);
const BOOLEAN_FLAGS = new Set(["--json", "--quiet", "--dry-run", "--no-cache", "--strict"]);

export function parseArgs(argv: string[]): CliFlags {
  const args = argv.slice(2);
  const command = args.find((a) => !a.startsWith("-")) ?? "all";
  const read = (flag: string): string | null => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
  };
  const reposArg = read("--repos");
  const onlyArg = read("--only");
  const jobsArg = Number.parseInt(read("--jobs") ?? "6", 10);
  const timeoutArg = Number.parseInt(read("--timeout") ?? "150000", 10);
  const retriesArg = Number.parseInt(read("--retries") ?? "0", 10);
  return {
    command,
    json: args.includes("--json"),
    quiet: args.includes("--quiet"),
    dryRun: args.includes("--dry-run"),
    repos: reposArg ? reposArg.split(",").map((s) => s.trim()).filter(Boolean) : null,
    bundleName: read("--name") ?? "hghubx-all",
    legacyConverter: read("--converter"),
    out: read("--out"),
    jobs: Number.isFinite(jobsArg) && jobsArg > 0 ? jobsArg : 6,
    useCache: !args.includes("--no-cache"),
    strict: args.includes("--strict"),
    verifier: read("--verifier"),
    timeoutMs: Number.isFinite(timeoutArg) && timeoutArg > 0 ? timeoutArg : 150_000,
    retries: Number.isFinite(retriesArg) && retriesArg > 0 ? retriesArg : 0,
    only: onlyArg ? onlyArg.split(",").map((s2) => s2.trim()).filter(Boolean) : null,
  };
}

export function createContext(flags: CliFlags): BuildContext {
  const root = flags.out ? path.resolve(flags.out) : PROJECT_ROOT;
  const workspace = path.resolve(PROJECT_ROOT, "..");
  return {
    root,
    workspace,
    pluginsDir: path.join(root, "plugins"),
    stagingDir: path.join(root, ".staging"),
    sourcesDir: path.join(root, "sources"),
    distDir: path.join(root, "dist"),
    bundleDir: path.join(root, "bundle"),
    hghubRepoDir: path.join(root, "hghub-bundle"),
    legacyConverter:
      flags.legacyConverter ?? path.join(PROJECT_ROOT, "..", "hghubx-all", "tools", "convert.mjs"),
    dryRun: flags.dryRun,
    repos: flags.repos ?? [...DEFAULT_REPOS],
  };
}

export function assertKnownFlags(argv: string[]): void {
  for (const a of argv.slice(2)) {
    if (a.startsWith("--") && !VALUE_FLAGS.has(a) && !BOOLEAN_FLAGS.has(a)) {
      throw new Error(`未知参数 ${a}`);
    }
  }
}
