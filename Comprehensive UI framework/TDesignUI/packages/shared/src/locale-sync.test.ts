import { beforeEach, describe, expect, it, vi } from 'vitest';

// 偏好通道换成假实现：这层要测的是「什么时候读、什么时候写」，不是 http
const { readMock, writeMock } = vi.hoisted(() => ({ readMock: vi.fn(), writeMock: vi.fn() }));
vi.mock('./preferences', () => ({
  readRemotePreference: readMock,
  writeRemotePreference: writeMock,
}));

import { LOCALE_STORAGE_KEY, createLocaleStore, type LocaleCode } from './i18n';
import { LOCALE_REMOTE_VERSION, attachLocaleAccount } from './locale-sync';

type FakeAuth = {
  get: () => { token: string };
  subscribe: (listener: (snapshot: { token: string }) => void) => () => void;
  emit: (token: string) => void;
};

function fakeAuth(token = ''): FakeAuth {
  const listeners = new Set<(snapshot: { token: string }) => void>();
  let current = { token };
  return {
    get: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit: (next) => {
      current = { token: next };
      listeners.forEach((listener) => listener(current));
    },
  };
}

const makeStore = (initial: LocaleCode = 'zh-CN') => createLocaleStore(initial, null);
// pull 是异步的：让微任务跑完再看结果
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  readMock.mockReset();
  writeMock.mockReset();
  writeMock.mockResolvedValue(true);
});

describe('attachLocaleAccount', () => {
  it('登录后读到远端语言：切过去，且不把这次切换写回远端', async () => {
    readMock.mockResolvedValue('en-US');
    const store = makeStore('zh-CN');
    const auth = fakeAuth('tok-1');
    const stop = attachLocaleAccount(auth, { store });

    await flush();
    expect(readMock).toHaveBeenCalledWith(LOCALE_STORAGE_KEY, LOCALE_REMOTE_VERSION);
    expect(store.get()).toBe('en-US');
    expect(writeMock).not.toHaveBeenCalled();
    stop();
  });

  it('远端没存过：保持本机语言', async () => {
    readMock.mockResolvedValue(null);
    const store = makeStore('zh-CN');
    const stop = attachLocaleAccount(fakeAuth('tok-1'), { store });

    await flush();
    expect(store.get()).toBe('zh-CN');
    expect(writeMock).not.toHaveBeenCalled();
    stop();
  });

  it('远端存了本版不认识的语言：忽略，不覆盖本机', async () => {
    readMock.mockResolvedValue('fr-FR');
    const store = makeStore('zh-CN');
    const stop = attachLocaleAccount(fakeAuth('tok-1'), { store });

    await flush();
    expect(store.get()).toBe('zh-CN');
    stop();
  });

  it('用户切换语言：写回远端，键与版本和本地一致', async () => {
    readMock.mockResolvedValue(null);
    const store = makeStore('zh-CN');
    const stop = attachLocaleAccount(fakeAuth('tok-1'), { store });
    await flush();

    store.set('en-US');
    expect(writeMock).toHaveBeenCalledWith(LOCALE_STORAGE_KEY, LOCALE_REMOTE_VERSION, 'en-US');
    stop();
  });

  it('从匿名到登录：再读一次（启动时还没 token）', async () => {
    readMock.mockResolvedValueOnce(null);
    const store = makeStore('zh-CN');
    const auth = fakeAuth('');
    const stop = attachLocaleAccount(auth, { store });
    await flush();
    expect(store.get()).toBe('zh-CN');

    readMock.mockResolvedValue('en-US');
    auth.emit('tok-2');
    await flush();
    expect(store.get()).toBe('en-US');
    expect(readMock).toHaveBeenCalledTimes(2);
    stop();
  });

  it('取消订阅后切换不再写回', async () => {
    readMock.mockResolvedValue(null);
    const store = makeStore('zh-CN');
    const stop = attachLocaleAccount(fakeAuth('tok-1'), { store });
    await flush();
    stop();

    store.set('en-US');
    expect(writeMock).not.toHaveBeenCalled();
  });
});
