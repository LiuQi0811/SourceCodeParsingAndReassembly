import { describe, expect, it } from 'vitest';
import {
  appendAttachment,
  attachmentKind,
  attachmentSummary,
  formatBytes,
  isAccepted,
  nameFromUrl,
  parseAttachments,
  serializeAttachments,
  type AttachmentItem,
} from './attachment';
import { configureApi } from './api';
import { uploadFile, UploadError, DEFAULT_MAX_UPLOAD } from './upload';

const words = { count: (n: number) => `${n} 个附件`, empty: '无' };

describe('formatBytes', () => {
  it('按量级换单位，两位数量级不再留小数', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(12_698)).toBe('12 KB');
    expect(formatBytes(6_400)).toBe('6.3 KB');
    expect(formatBytes(3_250_000)).toBe('3.1 MB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });

  it('没有大小就给空串，界面上不占位', () => {
    expect(formatBytes(undefined)).toBe('');
    expect(formatBytes(-1)).toBe('');
    expect(formatBytes(Number.NaN)).toBe('');
  });
});

describe('parseAttachments', () => {
  it('读 JSON 数组，缺 name 的用 URL 末段补', () => {
    const raw = JSON.stringify([
      { name: '需求.pdf', url: 'http://x/a/%E9%9C%80%E6%B1%82.pdf', size: 2048 },
    ]);
    const items = parseAttachments(raw);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: '需求.pdf', size: 2048 });
  });

  it('单个对象也认（有人手写成一条）', () => {
    expect(parseAttachments('{"url":"http://x/plan.xlsx"}')).toEqual([
      { name: 'plan.xlsx', url: 'http://x/plan.xlsx' },
    ]);
  });

  it('纯 URL 串按逗号 / 换行拆开', () => {
    expect(parseAttachments('http://x/a.png\nhttp://x/b.png').map((one) => one.name)).toEqual([
      'a.png',
      'b.png',
    ]);
  });

  it('空值、空数组、半截 JSON 都当没附件，不抛', () => {
    expect(parseAttachments('')).toEqual([]);
    expect(parseAttachments('[]')).toEqual([]);
    expect(parseAttachments(undefined)).toEqual([]);
    expect(parseAttachments('[{"name":"断在这')).toEqual([]);
  });
});

describe('serializeAttachments', () => {
  it('空数组写 []，不是空串', () => {
    expect(serializeAttachments([])).toBe('[]');
  });

  it('出去再回来一条不少', () => {
    const items: AttachmentItem[] = [
      { name: 'a.png', url: 'http://x/a.png', size: 12, type: 'image/png' },
      { name: 'b.pdf', url: 'http://x/b.pdf' },
    ];
    expect(parseAttachments(serializeAttachments(items))).toEqual(items);
  });
});

describe('appendAttachment', () => {
  it('往后追加，同一个 URL 不重复收', () => {
    const first = appendAttachment('[]', { name: 'a.png', url: 'http://x/a.png' });
    expect(first).toHaveLength(1);
    const again = appendAttachment(serializeAttachments(first), {
      name: 'a.png',
      url: 'http://x/a.png',
    });
    expect(again).toHaveLength(1);
    const second = appendAttachment(serializeAttachments(first), {
      name: 'b.png',
      url: 'http://x/b.png',
    });
    expect(second.map((one) => one.name)).toEqual(['a.png', 'b.png']);
  });
});

describe('attachmentSummary', () => {
  it('列表列的一句话', () => {
    expect(attachmentSummary('[]', words)).toBe('无');
    expect(attachmentSummary('', words)).toBe('无');
    expect(attachmentSummary(serializeAttachments([{ name: 'a', url: 'u1' }]), words)).toBe(
      '1 个附件',
    );
  });
});

describe('isAccepted', () => {
  it('扩展名、通配 MIME、精确 MIME 三种写法都认', () => {
    expect(isAccepted({ name: 'a.png', type: 'image/png' }, 'image/*')).toBe(true);
    expect(isAccepted({ name: 'a.pdf', type: '' }, '.pdf')).toBe(true);
    expect(isAccepted({ name: 'a.pdf', type: 'application/pdf' }, 'application/pdf')).toBe(true);
    expect(isAccepted({ name: 'a.zip', type: 'application/zip' }, 'image/*,.pdf')).toBe(false);
  });

  it('没写 accept 就是全收', () => {
    expect(isAccepted({ name: 'a.bin' }, '')).toBe(true);
    expect(isAccepted({ name: 'a.bin' }, undefined)).toBe(true);
  });
});

describe('attachmentKind', () => {
  it('按 MIME 或扩展名分档，分不出来算 file', () => {
    expect(attachmentKind({ name: 'a.png', type: 'image/png' })).toBe('image');
    expect(attachmentKind({ name: 'a.PDF' })).toBe('pdf');
    expect(attachmentKind({ name: 'a.docx' })).toBe('doc');
    expect(attachmentKind({ name: 'a.csv', type: 'text/csv' })).toBe('doc');
    expect(attachmentKind({ name: 'a.xlsx' })).toBe('sheet');
    expect(attachmentKind({ name: 'a.pptx' })).toBe('slide');
    expect(attachmentKind({ name: 'a.zip' })).toBe('archive');
    expect(attachmentKind({ name: 'a.unknownext' })).toBe('file');
  });
});

describe('nameFromUrl', () => {
  it('取末段并解码，带查询串也不影响', () => {
    expect(nameFromUrl('http://x/files/%E9%99%84%E4%BB%B6.png?sig=1')).toBe('附件.png');
    expect(nameFromUrl('http://x/')).toBe('x');
  });
});

describe('uploadFile', () => {
  const file = (name: string, content: string, type = 'text/plain') =>
    new File([content], name, { type });

  const stubFetch = (payload: unknown, status = 200) => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(payload), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  };

  it('发原始字节 + 编码过的文件名，回包落成一条附件', async () => {
    const { calls, fetchImpl } = stubFetch({
      url: 'http://localhost:8099/api/_files/u1/需求.pdf',
      name: '需求.pdf',
      size: 7,
      type: 'application/pdf',
    });
    configureApi({ baseUrl: 'http://localhost:8099/api', fetchImpl });

    const item = await uploadFile(file('需求.pdf', 'content', 'application/pdf'));
    expect(item).toMatchObject({ name: '需求.pdf', size: 7, type: 'application/pdf' });
    expect(calls[0].url).toBe('http://localhost:8099/api/upload');
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['x-file-name']).toBe(encodeURIComponent('需求.pdf'));
    expect(headers['content-type']).toBe('application/pdf');
    // 二进制没被 stringify 成 JSON
    expect(calls[0].init.body).toBeInstanceOf(ArrayBuffer);
  });

  it('超上限 / 空文件在上传前就拦住', async () => {
    configureApi({ baseUrl: '', fetchImpl: stubFetch({}).fetchImpl });
    const big = new File(['x'], 'big.bin');
    Object.defineProperty(big, 'size', { value: DEFAULT_MAX_UPLOAD + 1 });
    await expect(uploadFile(big)).rejects.toBeInstanceOf(UploadError);
    await expect(uploadFile(new File([], 'empty.bin'))).rejects.toBeInstanceOf(UploadError);
  });

  it('回包里没有地址就算失败，不静默存一条坏记录', async () => {
    configureApi({ baseUrl: 'http://x/api', fetchImpl: stubFetch({ name: 'a.png' }).fetchImpl });
    await expect(uploadFile(file('a.png', 'x', 'image/png'))).rejects.toBeInstanceOf(UploadError);
  });

  it('没带类型的文件按八位字节流发', async () => {
    const { calls, fetchImpl } = stubFetch({ url: 'http://x/api/_files/u1/a.bin' });
    configureApi({ baseUrl: 'http://x/api', fetchImpl });
    await uploadFile(new File(['x'], 'a.bin'));
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/octet-stream');
  });
});
