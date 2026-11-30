// 错误信息的统一出口：把任意 thrown 值收敛成「一句话 + 细节」，再经 reportError 落日志。
// 两端壳的错误边界、全局 errorHandler、未捕获异常监听都走这一条链路，界面拿到的永远是同一份结构。

export interface ErrorSummary {
  /** 一句话结论，适合直接显示在界面上 */
  message: string;
  /** 调用栈等细节，可能为空串，界面上放进等宽小字 */
  detail: string;
}

const MAX_DETAIL_LENGTH = 600;
const UNKNOWN_MESSAGE = '未知错误';

function truncateDetail(text: string): string {
  if (text.length <= MAX_DETAIL_LENGTH) return text;
  return `${text.slice(0, MAX_DETAIL_LENGTH)}\n…（已截断）`;
}

/**
 * 把 `throw` 出来的任何东西整理成 ErrorSummary。
 * 纯函数，不打印、不改全局状态 —— React 的 getDerivedStateFromError 里也能安全调用。
 */
export function summarizeError(error: unknown): ErrorSummary {
  if (error instanceof Error) {
    const message = error.message.trim() || error.name || UNKNOWN_MESSAGE;
    const raw = error.stack ?? `${error.name}: ${error.message}`;
    // 栈的第一行就是 "Name: message"，message 已经单独显示了，细节从调用帧开始更有用
    const frames = raw
      .split('\n')
      .slice(1)
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n');
    return { message, detail: truncateDetail(frames) };
  }

  if (typeof error === 'string') {
    const message = error.trim();
    return { message: message || UNKNOWN_MESSAGE, detail: '' };
  }

  if (error && typeof error === 'object') {
    const maybe = (error as { message?: unknown }).message;
    if (typeof maybe === 'string' && maybe.trim()) {
      return { message: maybe.trim(), detail: '' };
    }
    try {
      return { message: JSON.stringify(error), detail: '' };
    } catch {
      return { message: String(error), detail: '' };
    }
  }

  if (error === null || error === undefined) {
    return { message: UNKNOWN_MESSAGE, detail: '' };
  }

  return { message: String(error), detail: '' };
}

/** 统一日志格式：`[tds] <场景>：<结论>`，有调用栈就换行附上。返回整理好的 summary 方便调用方复用 */
export function reportError(error: unknown, context = '未捕获的错误'): ErrorSummary {
  const summary = summarizeError(error);
  const head = `[tds] ${context}：${summary.message}`;
  if (summary.detail) {
    console.error(`${head}\n${summary.detail}`);
  } else {
    console.error(head);
  }
  return summary;
}

/** 只要求能挂/摘监听，测试里可以传假的 target */
export interface GlobalErrorTarget {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
}

function resolveTarget(): GlobalErrorTarget | undefined {
  if (typeof window === 'undefined') return undefined;
  return window as unknown as GlobalErrorTarget;
}

/**
 * 挂上 window 的 `error` / `unhandledrejection` 监听：这两类错误不会经过组件树的错误边界，
 * 不拦就只能靠人盯控制台。返回卸载函数。
 */
export function installGlobalErrorLogging(target?: GlobalErrorTarget): () => void {
  const scope = target ?? resolveTarget();
  if (!scope) return () => {};

  const onError = (event: unknown) => {
    const detail = event as { error?: unknown; message?: string } | null;
    reportError(detail?.error ?? detail?.message ?? UNKNOWN_MESSAGE, '未捕获的运行时错误');
  };

  const onRejection = (event: unknown) => {
    const detail = event as { reason?: unknown } | null;
    reportError(detail?.reason ?? UNKNOWN_MESSAGE, '未处理的 Promise 拒绝');
  };

  scope.addEventListener('error', onError);
  scope.addEventListener('unhandledrejection', onRejection);

  return () => {
    scope.removeEventListener('error', onError);
    scope.removeEventListener('unhandledrejection', onRejection);
  };
}
