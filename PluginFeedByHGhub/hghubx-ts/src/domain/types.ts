/**
 * 领域模型（Domain Layer）
 *
 * 只描述"是什么"，不含任何 IO / 进程 / 文件系统细节。
 * 上层（pipeline / builders）依赖这些类型，而不是依赖某个脚本的参数顺序。
 */

/** 源标识，例如 `4kav`、`91porn` */
export type SourceId = string;

/** 一个收集到磁盘上的 HPP 1.0 插件文件（还没转换） */
export interface PluginUnit {
  /** 落盘文件名（不含 .js），形如 `hghub-plugin_2__4kav` */
  readonly slug: string;
  /** 来源仓库目录名 */
  readonly repo: string;
  /** 相对项目根的文件路径，仅用于报告 */
  readonly file: string;
  readonly id: SourceId;
  readonly version: string;
  readonly bytes: number;
  readonly code: string;
}

/** 被跳过的文件及原因 */
export interface SkippedFile {
  readonly rel: string;
  readonly why: string;
}

/** collect 阶段的报告（可序列化，对应 data/collected.json） */
export interface CollectReport {
  readonly generatedAt: string;
  readonly picked: ReadonlyArray<{
    slug: string;
    repo: string;
    file: string;
    id: string;
    version: string;
    bytes: number;
  }>;
  readonly skipped: ReadonlyArray<SkippedFile>;
}

/** HGhubX v1 源 manifest（磁盘上的 manifest.json） */
export interface SourceManifest {
  schemaVersion: number;
  id: SourceId;
  name: string;
  version: string;
  apiVersion?: string;
  description?: string;
  author?: string;
  runtime: { kind: string; entry: string; hash?: string };
  network: {
    origins: string[];
    mediaOrigins: string[];
    publishOrigins: string[];
    [key: string]: unknown;
  };
  capabilities?: Record<string, unknown>;
  [key: string]: unknown;
}

/** 一个转换完成、落在 sources/<id>/ 的源 */
export interface SourceUnit {
  readonly id: SourceId;
  readonly version: string;
  readonly manifest: SourceManifest;
  readonly code: string;
  /** 该源在 staging 中的目录，供复制使用 */
  readonly dir: string;
  readonly bytes: number;
  /** 由哪个插件 slug 转换而来 */
  readonly slug: string;
}

/** 单文件成品（dist/<id>-v<ver>.json） */
export interface SourcePackage {
  schemaVersion: number;
  manifest: SourceManifest;
  code: string;
  updateUrls: string[];
}

/** 多源包（bundle/hghubx-all.json） */
export interface SourceBundle {
  bundleVersion: 1;
  sources: SourcePackage[];
}

/** bundle 的人读清单条目 */
export interface BundleIndexEntry {
  id: string;
  name: string;
  version: string;
  origins: number;
  mediaOrigins: number;
  bytes: number;
}

/** HGhub（HPP 1.0）插件仓库清单 */
export interface HgHubPluginList {
  name: string;
  description: string;
  plugins: Array<{
    id: string;
    name: string;
    version: string;
    description?: string;
    /** 相对 manifest.json 的路径 */
    url: string;
  }>;
}

/** 去重决策记录（对应 data/dedupe.json） */
export interface DedupeReport {
  readonly generatedAt: string;
  readonly pluginFiles: number;
  readonly built: number;
  readonly uniqueIds: number;
  readonly kept: ReadonlyArray<{ id: string; version: string; from: string }>;
  readonly dropped: ReadonlyArray<{
    id: string;
    version: string;
    from: string;
    keptVersion: string;
  }>;
  readonly failed: ReadonlyArray<{ slug: string; why: string }>;
}

/** 构建全局上下文：所有路径与开关在这里集中，避免散落的 process.argv */
export interface BuildContext {
  /** hghubx-ts 自身根目录 */
  readonly root: string;
  /** 插件仓库的父目录（默认 hghubx-ts 的上一级） */
  readonly workspace: string;
  readonly pluginsDir: string;
  readonly stagingDir: string;
  readonly sourcesDir: string;
  readonly distDir: string;
  readonly bundleDir: string;
  readonly hghubRepoDir: string;
  /** 是否复用旧的 convert.mjs 做转换（策略开关） */
  readonly legacyConverter: string | null;
  readonly dryRun: boolean;
  /** 要聚合的插件仓库目录名 */
  readonly repos: ReadonlyArray<string>;
}