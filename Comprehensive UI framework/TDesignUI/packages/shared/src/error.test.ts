import { describe, expect, it, vi } from 'vitest';
import { installGlobalErrorLogging, reportError, summarizeError } from './error';

/** 造一个指定栈的 Error，避免依赖运行环境的栈格式 */
function errorWithStack(message: string, frames: string[]): Error {
  const error = new Error(message);
  error.stack = ['Error: ' + message, ...frames].join('\n');
  return error;
}

/** 记录 add/remove 的假 target，并允许手动派发事件 */
function fakeTarget() {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const target = {
    addEventListener(type: string, listener: (event: unknown) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    removeEventListener(type: string, listener: (event: unknown) => void) {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((item) => item !== listener),
      );
    },
  };
  const dispatch = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  const count = (type: string) => (listeners.get(type) ?? []).length;
  return { target, dispatch, count };
}

describe('summarizeError', () => {
  it('Error 取 message，细节从调用帧开始，不含重复的首行', () => {
    const error = errorWithStack('列表加载失败', [
      '    at fetchApps (app-api.ts:42:7)',
      '    at App (App.vue:9:1)',
    ]);
    const summary = summarizeError(error);
    expect(summary.message).toBe('列表加载失败');
    expect(summary.detail).toBe('at fetchApps (app-api.ts:42:7)\nat App (App.vue:9:1)');
  });

  it('Error 的 message 为空时退回 name，避免界面上一片空白', () => {
    const error = errorWithStack('', ['    at anon (x.ts:1:1)']);
    expect(summarizeError(error).message).toBe('Error');
  });

  it('没有 stack 时用 name + message 兜底，detail 为空', () => {
    const error = new Error('炸了');
    delete (error as { stack?: string }).stack;
    const summary = summarizeError(error);
    expect(summary.message).toBe('炸了');
    expect(summary.detail).toBe('');
  });

  it('超长调用栈截断到 600 字以内并给出提示', () => {
    const frames = Array.from({ length: 200 }, (_, i) => `    at fn${i} (file${i}.ts:1:1)`);
    const summary = summarizeError(errorWithStack('长栈', frames));
    expect(summary.detail.length).toBeLessThan(660);
    expect(summary.detail.endsWith('…（已截断）')).toBe(true);
  });

  it('字符串原样当 message，纯空白视为未知错误', () => {
    expect(summarizeError('后端返回 500').message).toBe('后端返回 500');
    expect(summarizeError('   ').message).toBe('未知错误');
  });

  it('null / undefined / 数字都能收敛成可显示文案', () => {
    expect(summarizeError(null).message).toBe('未知错误');
    expect(summarizeError(undefined).message).toBe('未知错误');
    expect(summarizeError(404).message).toBe('404');
  });

  it('类异常对象取 message；没有 message 时退到 JSON', () => {
    expect(summarizeError({ message: ' 接口超时 ' }).message).toBe('接口超时');
    expect(summarizeError({ code: 'E_TIMEOUT' }).message).toBe('{"code":"E_TIMEOUT"}');
  });

  it('循环引用对象不会把序列化抛出去', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(summarizeError(circular).message).toBe('[object Object]');
  });
});

describe('reportError', () => {
  it('按 "[tds] 场景：结论" 打日志，并把 summary 返回给调用方', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const summary = reportError(new Error('渲染失败'), '页面渲染失败');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toContain('[tds] 页面渲染失败：渲染失败');
    expect(summary.message).toBe('渲染失败');
    spy.mockRestore();
  });
});

describe('installGlobalErrorLogging', () => {
  it('挂上 error / unhandledrejection，并把它们都落进控制台', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fake = fakeTarget();
    installGlobalErrorLogging(fake.target);

    fake.dispatch('error', { error: new Error('脚本崩了') });
    fake.dispatch('unhandledrejection', { reason: '接口失败' });

    expect(spy).toHaveBeenCalledTimes(2);
    expect(String(spy.mock.calls[0]?.[0])).toContain('未捕获的运行时错误：脚本崩了');
    expect(String(spy.mock.calls[1]?.[0])).toContain('未处理的 Promise 拒绝：接口失败');
    spy.mockRestore();
  });

  it('事件里没有 error/reason 时也能兜住，卸载后不再触发', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fake = fakeTarget();
    const uninstall = installGlobalErrorLogging(fake.target);

    fake.dispatch('unhandledrejection', {});
    expect(String(spy.mock.calls[0]?.[0])).toContain('未处理的 Promise 拒绝：未知错误');

    uninstall();
    expect(fake.count('error')).toBe(0);
    expect(fake.count('unhandledrejection')).toBe(0);
    fake.dispatch('error', { message: '卸载后不该再记' });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('没有 window 的环境（vitest 跑在 node）返回空卸载函数，不报错', () => {
    // 这里不传 target，走的就是 resolveTarget() 的 undefined 分支
    const uninstall = installGlobalErrorLogging();
    expect(typeof uninstall).toBe('function');
    expect(() => uninstall()).not.toThrow();
  });
});
