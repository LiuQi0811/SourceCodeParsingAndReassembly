import { describe, expect, it } from 'vitest';
import { clearPersisted, readPersisted, writePersisted } from './storage';
import type { KeyValueStorage } from './theme';

/** 假存储：能记下调用次数，也能模拟「写不进去」的配额错误 */
function makeFakeStorage(seed: Record<string, string> = {}, failWrite = false) {
  const data: Record<string, string> = { ...seed };
  const calls = { writes: 0, removes: 0 };
  const storage: KeyValueStorage = {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      calls.writes += 1;
      if (failWrite) throw new Error('QuotaExceededError');
      data[key] = value;
    },
    removeItem: (key) => {
      calls.removes += 1;
      delete data[key];
    },
  };
  return { data, calls, storage };
}

interface Sample {
  name: string;
}

const isSample = (value: unknown): value is Sample =>
  typeof value === 'object' && value !== null && typeof (value as Sample).name === 'string';

const KEY = 'tds-sample';
const VERSION = 2;

describe('readPersisted', () => {
  it('存过就原样读回', () => {
    const fake = makeFakeStorage();
    expect(writePersisted(fake.storage, KEY, VERSION, { name: '甲' })).toBe(true);
    expect(readPersisted(fake.storage, KEY, VERSION, isSample)).toEqual({ name: '甲' });
  });

  it('没有 storage 返回 null', () => {
    expect(readPersisted(null, KEY, VERSION, isSample)).toBeNull();
  });

  it('从没写过返回 null', () => {
    expect(readPersisted(makeFakeStorage().storage, KEY, VERSION, isSample)).toBeNull();
  });

  it('JSON 坏了返回 null，而不是抛错', () => {
    const fake = makeFakeStorage({ [KEY]: '{not-json' });
    expect(() => readPersisted(fake.storage, KEY, VERSION, isSample)).not.toThrow();
    expect(readPersisted(fake.storage, KEY, VERSION, isSample)).toBeNull();
  });

  it('版本号不一致就丢弃', () => {
    const fake = makeFakeStorage({ [KEY]: JSON.stringify({ version: 1, value: { name: '旧' } }) });
    expect(readPersisted(fake.storage, KEY, VERSION, isSample)).toBeNull();
  });

  it('结构不对就丢弃（手改过 localStorage 也能兜住）', () => {
    const fake = makeFakeStorage({
      [KEY]: JSON.stringify({ version: VERSION, value: { nope: 1 } }),
    });
    expect(readPersisted(fake.storage, KEY, VERSION, isSample)).toBeNull();
  });

  it('裸值（没有壳）也当作无效', () => {
    const fake = makeFakeStorage({ [KEY]: JSON.stringify({ name: '甲' }) });
    expect(readPersisted(fake.storage, KEY, VERSION, isSample)).toBeNull();
  });

  it('getItem 抛错时返回 null', () => {
    const storage: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => undefined,
    };
    expect(readPersisted(storage, KEY, VERSION, isSample)).toBeNull();
  });
});

describe('writePersisted', () => {
  it('写进去的是带版本号的壳', () => {
    const fake = makeFakeStorage();
    writePersisted(fake.storage, KEY, VERSION, { name: '乙' });
    expect(JSON.parse(fake.data[KEY])).toEqual({ version: VERSION, value: { name: '乙' } });
  });

  it('配额满时返回 false 且不抛错', () => {
    const fake = makeFakeStorage({}, true);
    expect(() => writePersisted(fake.storage, KEY, VERSION, { name: '乙' })).not.toThrow();
    expect(writePersisted(fake.storage, KEY, VERSION, { name: '乙' })).toBe(false);
  });

  it('没有 storage 时返回 false', () => {
    expect(writePersisted(null, KEY, VERSION, { name: '乙' })).toBe(false);
  });
});

describe('clearPersisted', () => {
  it('删掉之后读不到', () => {
    const fake = makeFakeStorage();
    writePersisted(fake.storage, KEY, VERSION, { name: '丙' });
    clearPersisted(fake.storage, KEY);
    expect(fake.data[KEY]).toBeUndefined();
    expect(readPersisted(fake.storage, KEY, VERSION, isSample)).toBeNull();
  });

  it('storage 没有 removeItem 也不报错', () => {
    const storage: KeyValueStorage = {
      getItem: () => null,
      setItem: () => undefined,
    };
    expect(() => clearPersisted(storage, KEY)).not.toThrow();
  });

  it('removeItem 抛错也不报错', () => {
    const storage: KeyValueStorage = {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(() => clearPersisted(storage, KEY)).not.toThrow();
  });
});
