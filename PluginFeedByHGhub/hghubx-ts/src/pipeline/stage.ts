/**
 * 阶段抽象（Template Method 模式）
 *
 * run() 固定了"发开始事件 → 执行 → 发完成/失败事件 → 计时"的骨架，
 * 子类只实现 execute()。所有阶段因此自动获得统一的日志与错误口径。
 */
import type { BuildContext } from "../domain/types.ts";
import type { EventBus } from "../core/events.ts";
import type { PipelineState } from "./state.ts";

export type StageSummary = Record<string, unknown>;

export abstract class AbstractStage {
  abstract readonly name: string;

  async run(state: PipelineState, ctx: BuildContext, bus: EventBus): Promise<StageSummary> {
    bus.emit({ type: "stage:start", stage: this.name });
    const startedAt = Date.now();
    try {
      const summary = await this.execute(state, ctx, bus);
      bus.emit({
        type: "stage:done",
        stage: this.name,
        summary: { ...summary, ms: Date.now() - startedAt },
      });
      return summary;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      bus.emit({ type: "stage:failed", stage: this.name, error: message });
      throw error;
    }
  }

  protected abstract execute(
    state: PipelineState,
    ctx: BuildContext,
    bus: EventBus,
  ): Promise<StageSummary>;
}
