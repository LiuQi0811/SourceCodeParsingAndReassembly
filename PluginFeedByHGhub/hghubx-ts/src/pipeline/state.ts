/**
 * 管道状态（共享上下文对象）
 *
 * 阶段之间只通过这个对象交接结果，避免"上一步写文件、下一步再读回来"的隐式耦合。
 * 同时保留落盘（报告/产物），两者互不替代。
 */
import type { PluginUnit, SourceUnit, SkippedFile } from "../domain/types.ts";

export class PipelineState {
  plugins: PluginUnit[] = [];
  skipped: SkippedFile[] = [];
  /** 转换成功的全部源（同 id 可能有多条） */
  built: SourceUnit[] = [];
  /** 去重后选中的源 */
  selected: SourceUnit[] = [];
  failures: Array<{ slug: string; why: string }> = [];
  /** collect 阶段已通过 node --check 的插件 slug，后续阶段不必重复检查 */
  validatedSlugs = new Set<string>();

  reset(): void {
    this.plugins = [];
    this.skipped = [];
    this.built = [];
    this.selected = [];
    this.failures = [];
    this.validatedSlugs.clear();
  }
}
