/**
 * 阶段 5：生成原生 HGhub（HPP 1.0）插件仓库
 *
 * 与 HGhubX 那套共用同一批插件与同一份去重结果，
 * 保证同一 id 在两端版本一致（这是聚合包里最容易出错的地方）。
 *
 * 语法自检不再重复：collect 阶段已经对同一批插件跑过 node --check，
 * 这里直接复用结论（state.validatedSlugs）；单独跑本阶段时才现场并发检查。
 */
import path from "node:path";
import type { BuildContext, HgHubPluginList } from "../../domain/types.ts";
import type { EventBus } from "../../core/events.ts";
import type { PipelineState } from "../state.ts";
import { AbstractStage, type StageSummary } from "../stage.ts";
import type { FileRepository } from "../../infra/fs-repository.ts";
import { nodeSyntaxChecker } from "../../infra/process.ts";
import { mapLimit } from "../../infra/concurrency.ts";

export class HgHubStage extends AbstractStage {
  readonly name = "hghub";
  private readonly repo: FileRepository;
  private readonly scratch: string;
  private readonly jobs: number;

  constructor(repo: FileRepository, scratchDir: string, jobs: number) {
    super();
    this.repo = repo;
    this.scratch = scratchDir;
    this.jobs = jobs;
  }

  protected async execute(
    state: PipelineState,
    ctx: BuildContext,
    bus: EventBus,
  ): Promise<StageSummary> {
    const outDir = ctx.hghubRepoDir;
    const outPlugins = path.join(outDir, "plugins");
    this.repo.resetDir(outDir);
    this.repo.ensureDir(outPlugins);
    this.repo.ensureDir(this.scratch);

    // 以 HGhubX 侧选中的源为准，取同名插件文件，保证两端对齐
    const chosen: Array<{ id: string; slug: string }> = state.selected.length
      ? state.selected.map((u) => ({ id: u.id, slug: u.slug }))
      : this.repo.listDir(ctx.sourcesDir).map((id) => ({ id, slug: id }));

    const readable = chosen.filter((item) => {
      const exists = this.repo.exists(path.join(ctx.pluginsDir, `${item.slug}.js`));
      if (!exists) bus.emit({ type: "warn", stage: this.name, message: `${item.id}: 源插件缺失 ${item.slug}.js` });
      return exists;
    });

    // 只对"本次运行没验证过"的插件做语法检查，且并发执行
    const verdicts = await mapLimit(readable, this.jobs, async (item, index) => {
      if (state.validatedSlugs.has(item.slug)) return { ok: true };
      const code = this.repo.readText(path.join(ctx.pluginsDir, `${item.slug}.js`));
      const probe = path.join(this.scratch, `hghub-${index}.mjs`);
      this.repo.writeText(probe, code);
      const result = await nodeSyntaxChecker(probe);
      this.repo.removeDir(probe);
      return result;
    });

    const entries: HgHubPluginList["plugins"] = [];
    const broken: Array<{ id: string; why: string }> = [];

    readable.forEach((item, index) => {
      const verdict = verdicts[index];
      if (!verdict.ok) {
        broken.push({ id: item.id, why: verdict.why ?? "语法检查未通过" });
        return;
      }
      const code = this.repo.readText(path.join(ctx.pluginsDir, `${item.slug}.js`));
      const pick = (field: string): string | undefined =>
        (code.match(
          new RegExp(`export\\s+const\\s+meta\\s*=\\s*\\{[\\s\\S]*?${field}:\\s*["'\`]([^"'\`]+)["'\`]`),
        ) ?? [])[1];
      const description = pick("description");
      this.repo.writeText(path.join(outPlugins, `${item.id}.js`), code);
      const entry: HgHubPluginList["plugins"][number] = {
        id: item.id,
        name: pick("name") ?? item.id,
        version: pick("version") ?? "0",
        url: `plugins/${item.id}.js`,
      };
      if (description) entry.description = description;
      entries.push(entry);
    });

    entries.sort((a, b) => a.id.localeCompare(b.id));
    const manifest: HgHubPluginList = {
      name: `HGhub 插件合集（${entries.length} 源）`,
      description:
        "由 PluginFeedByHGhub 下各仓库插件去重合并而成；同一批源另提供 HGhubX v1 版本的 bundle/hghubx-all.json",
      plugins: entries,
    };
    this.repo.writeText(path.join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    if (broken.length) {
      bus.emit({ type: "warn", stage: this.name, message: `跳过 ${broken.length} 个插件` });
    }

    return {
      plugins: entries.length,
      skipped: broken.length,
      reuseValidated: state.validatedSlugs.size,
    };
  }
}
