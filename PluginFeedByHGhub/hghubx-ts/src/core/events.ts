/**
 * 事件总线 + 观察者（Observer 模式）
 *
 * 管道本身不 print，只发事件；控制台、JSON 报告、测试断言各自订阅。
 * 好处：换输出形态（CI 里只输出 JSON）不用碰业务代码。
 */
export type PipelineEvent =
  | { type: "stage:start"; stage: string; total?: number }
  | { type: "stage:progress"; stage: string; done: number; total: number }
  | { type: "stage:done"; stage: string; summary: Record<string, unknown> }
  | { type: "stage:failed"; stage: string; error: string }
  | { type: "warn"; stage: string; message: string }
  | { type: "info"; stage: string; message: string };

export type Listener = (event: PipelineEvent) => void;

export class EventBus {
  private readonly listeners: Listener[] = [];

  subscribe(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  emit(event: PipelineEvent): void {
    for (const l of this.listeners) l(event);
  }
}

/** 控制台观察者：把事件渲染成人看的输出 */
export class ConsoleReporter {
  private readonly quiet: boolean;

  constructor(quiet = false) {
    this.quiet = quiet;
  }

  readonly listener: Listener = (event) => {
    switch (event.type) {
      case "stage:start":
        if (!this.quiet) console.log(`\n▶ ${event.stage}`);
        break;
      case "stage:progress":
        if (!this.quiet && event.done % 25 === 0) {
          console.log(`  ...${event.done}/${event.total}`);
        }
        break;
      case "stage:done":
        if (!this.quiet) {
          const detail = Object.entries(event.summary)
            .map(([k, v]) => `${k}=${String(v)}`)
            .join(" ");
          console.log(`✓ ${event.stage}${detail ? `  ${detail}` : ""}`);
        }
        break;
      case "stage:failed":
        console.error(`✗ ${event.stage}: ${event.error}`);
        break;
      case "warn":
        console.warn(`  ! ${event.message}`);
        break;
      case "info":
        if (!this.quiet) console.log(`  ${event.message}`);
        break;
      default:
        break;
    }
  };
}

/** 收集型观察者：给测试或 CI 用，跑完一次性取回全部事件 */
export class EventCollector {
  readonly events: PipelineEvent[] = [];
  readonly listener: Listener = (event) => {
    this.events.push(event);
  };
}