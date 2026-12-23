// 附件字段的值怎么放、怎么读、怎么给人看。
//
// 存的是 JSON 数组串（`[{name,url,size,type}]`），不是逗号串：附件天然带三四个属性，
// 塞成 `url1,url2` 之后文件名要从 URL 尾段反推、大小根本拿不回来。JSON 串在库里还是一个
// 文本列，真后端换成 jsonb / 对象表也不影响这一层的函数签名。
//
// 这一层只做纯函数：解析失败不抛（坏数据不该把详情页整页打崩），让人看见「0 个附件」而不是白屏。

export interface AttachmentItem {
  /** 原始文件名，给人看的 */
  name: string;
  /** 可直接打开的地址（对象存储的地址或本服务的下载口） */
  url: string;
  /** 字节数；老数据 / 外部链接可能没有 */
  size?: number;
  /** MIME 类型，用来挑图标；没有就按扩展名猜 */
  type?: string;
}

const EMPTY = '[]';

/** 按字节数给一句人话：512 B / 12.4 KB / 3.1 MB。拿不到大小给空串，界面上就不占位 */
export function formatBytes(size?: number): string {
  if (size === undefined || size === null || !Number.isFinite(size) || size < 0) return '';
  if (size < 1024) return `${Math.round(size)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  // 到了两位数的量级小数没意义：10 MB 比 10.3 MB 好读
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/**
 * 从字段值里读附件。认三种写法，都是真实数据里见过的东西：
 * - JSON 数组（正常情况）
 * - 单个对象 `{name,url}`（有人手写成一条）
 * - 纯 URL 串（老数据 / 手工填的，名字取路径末段）
 * 认不出来的项一律丢掉，不猜。
 */
export function parseAttachments(raw: string | undefined | null): AttachmentItem[] {
  const text = String(raw ?? '').trim();
  if (text === '' || text === EMPTY) return [];

  const fromValue = (value: unknown): AttachmentItem | null => {
    if (typeof value === 'string') {
      const url = value.trim();
      if (!url) return null;
      return { name: nameFromUrl(url), url };
    }
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const url = typeof row.url === 'string' ? row.url.trim() : '';
    if (!url) return null;
    const name =
      typeof row.name === 'string' && row.name.trim() ? row.name.trim() : nameFromUrl(url);
    const size = Number(row.size);
    const type = typeof row.type === 'string' ? row.type : undefined;
    return {
      name,
      url,
      ...(Number.isFinite(size) && size >= 0 ? { size } : {}),
      ...(type ? { type } : {}),
    };
  };

  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list.map(fromValue).filter((item): item is AttachmentItem => item !== null);
    } catch {
      // 半截 JSON（被人手改过、或者写库时被截断）：当没附件，别让页面崩在这儿
      return [];
    }
  }
  // 不是 JSON：按逗号 / 换行拆成 URL 列表
  return text
    .split(/[,;\n]/)
    .map((part) => fromValue(part))
    .filter((item): item is AttachmentItem => item !== null);
}

/** URL 的末段当文件名（解码一下，中文名才看得懂）；解不出来就用整串 */
export function nameFromUrl(url: string): string {
  const clean = url.split(/[?#]/)[0];
  const last = clean.split('/').filter(Boolean).pop() ?? clean;
  try {
    return decodeURIComponent(last) || last;
  } catch {
    return last;
  }
}

/** 写回字段值：空数组给 `'[]'`（不是空串），免得「清空附件」和「没这个字段」混在一起 */
export function serializeAttachments(items: readonly AttachmentItem[]): string {
  if (items.length === 0) return EMPTY;
  return JSON.stringify(
    items.map((item) => ({
      name: item.name,
      url: item.url,
      ...(item.size !== undefined ? { size: item.size } : {}),
      ...(item.type ? { type: item.type } : {}),
    })),
  );
}

/** 往已有值后面追加（上传完一条就追加一条），重复 URL 不重复收 */
export function appendAttachment(
  raw: string | undefined | null,
  item: AttachmentItem,
): AttachmentItem[] {
  const items = parseAttachments(raw);
  if (items.some((one) => one.url === item.url)) return items;
  return [...items, item];
}

/** 列表列用的一句话：`2 个附件` / `无`。CSV 导出也走这一句 */
export function attachmentSummary(
  raw: string | undefined | null,
  words: { count: (n: number) => string; empty: string },
): string {
  const items = parseAttachments(raw);
  return items.length === 0 ? words.empty : words.count(items.length);
}

/**
 * accept 语法判断：`image/*`、`.pdf`、`application/pdf` 混写，逗号分隔。
 * 空串表示不限。按扩展名或 MIME 命中任一即通过 —— 用户拖进来的 File 未必带 type。
 */
export function isAccepted(file: { name: string; type?: string }, accept?: string): boolean {
  const rules = String(accept ?? '')
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean);
  if (rules.length === 0) return true;

  const name = file.name.toLowerCase();
  const type = (file.type ?? '').toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';

  return rules.some((rule) => {
    if (rule.startsWith('.')) return ext === rule;
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/** 图标分档：界面按这个挑颜色 / 字形，具体长相归 css */
export type AttachmentKind = 'image' | 'pdf' | 'doc' | 'sheet' | 'slide' | 'archive' | 'file';

export function attachmentKind(item: { name: string; type?: string }): AttachmentKind {
  const type = (item.type ?? '').toLowerCase();
  const name = item.name.toLowerCase();
  if (type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/.test(name))
    return 'image';
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (/\.(docx?|rtf|md|txt)$/.test(name) || type.includes('word') || type.startsWith('text/'))
    return 'doc';
  if (/\.(xlsx?|csv)$/.test(name) || type.includes('spreadsheet') || type.includes('excel'))
    return 'sheet';
  if (/\.(pptx?|key)$/.test(name) || type.includes('presentation')) return 'slide';
  if (/\.(zip|rar|7z|tar|gz)$/.test(name) || type.includes('zip')) return 'archive';
  return 'file';
}

const GLYPHS: Record<AttachmentKind, string> = {
  image: 'IMG',
  pdf: 'PDF',
  doc: 'DOC',
  sheet: 'XLS',
  slide: 'PPT',
  archive: 'ZIP',
  file: 'FILE',
};

/**
 * 图标位上的三个字母。用文字而不是图形字体：一眼认得出，也不给打包多塞一个字体文件。
 * 表单一处、详情页一处，字形从这里取，两边才不会是两套。
 */
export function attachmentGlyph(item: { name: string; type?: string }): string {
  return GLYPHS[attachmentKind(item)];
}
