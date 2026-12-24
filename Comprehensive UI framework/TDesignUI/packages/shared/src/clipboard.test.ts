// @vitest-environment jsdom
// @author LiuQi
// 这个文件的默认环境是 node（没有 document / navigator.clipboard），
// 而复制本身就长在浏览器上：单独点名用 jsdom，别为了它去改整个 shared 项目的环境。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from './clipboard';

/** 换掉 navigator.clipboard：jsdom 里它默认不存在，局域网 IP 的真实浏览器里也一样 */
function stubClipboard(writeText?: (text: string) => Promise<void>) {
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

function stubExecCommand(ok: boolean) {
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn(() => ok),
  });
}

afterEach(() => {
  // 还原，免得后面其它用例看到一个假的 clipboard / execCommand
  delete (globalThis.navigator as { clipboard?: unknown }).clipboard;
  delete (document as { execCommand?: unknown }).execCommand;
});

describe('copyText', () => {
  it('有 Clipboard API 就走它，并原样传文本', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);

    await expect(copyText('http://localhost:5190/tickets?status=open')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('http://localhost:5190/tickets?status=open');
  });

  it('Clipboard 被拒时退回 execCommand，并把临时 textarea 收干净', async () => {
    stubClipboard(() => Promise.reject(new Error('NotAllowedError')));
    stubExecCommand(true);

    const before = document.body.childElementCount;
    await expect(copyText('x')).resolves.toBe(true);
    // 兜底路径不能在页面里留下一个看不见的 textarea
    expect(document.body.childElementCount).toBe(before);
  });

  it('两条路都不通就回 false，而不是抛出去', async () => {
    stubClipboard(undefined);
    stubExecCommand(false);

    await expect(copyText('x')).resolves.toBe(false);
  });
});
