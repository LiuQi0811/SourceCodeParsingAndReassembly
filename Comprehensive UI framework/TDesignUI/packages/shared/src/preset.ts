// 把「这一屏」打包成一段可以贴在 IM 里的文本，别人粘回来就复原同一屏。
//
// 不打包列设置、不做自定义编码：列表的状态（筛选、关键字、页码、排序、列显示/顺序/宽度）
// 本来就全在 URL 查询串里 —— 那一串就是这个页面的完整说明书。这里只负责给它加一层
// 版本号与用途标记，免得把一段随便的 JSON、一个别的站点的链接当成预置套进来。
//
// 为什么不是一条链接：站内链接绑死了部署地址，换个环境（5173 / 5180 / 线上）就点不开；
// 查询串与环境无关，谁在哪台机器上粘都能落到自己那一份后端上。
/** 预置文本的标记：不是这个 kind 就不认，防止误贴别的 JSON */
export const SCREEN_PRESET_KIND = 'tds-screen';
/** 格式版本：以后要加字段就升这个数，老文本按老版本解析 */
export const SCREEN_PRESET_VERSION = 1;
/** 一段查询串的上限：真到几千字符那是别的东西，不该当预置收 */
export const SCREEN_PRESET_MAX = 4000;

export interface ScreenPreset {
  /** 规范化后的查询串，不带前导问号、不含 hash */
  query: string;
  /** 打包时间（YYYY-MM-DD），只作人读的线索 */
  at: string;
}

/** 日期戳：预置文本里只留到天，谁什么时候发的这句够用了 */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * 把 location.search（带不带问号都行）收成一段预置。
 * 空查询串返回 null：一屏「什么都没设」的默认列表，发出去没有信息量。
 */
export function buildScreenPreset(search: string, at: string = today()): ScreenPreset | null {
  const query = String(search ?? '')
    .split('#')[0]!
    .replace(/^\?/, '')
    .trim();
  if (!query) return null;
  return { query, at };
}

/** 预置 → 可直接写进剪贴板/聊天框的一行 JSON */
export function serializeScreenPreset(preset: ScreenPreset): string {
  return JSON.stringify({ kind: SCREEN_PRESET_KIND, v: SCREEN_PRESET_VERSION, ...preset });
}

/**
 * 解析一段粘回来的文本。宁可多挡几层：
 * 不是 JSON、kind 不对、版本不认识、查询串为空或超长 —— 一律 null，调用方给一句人话。
 * 末尾多一句聊天上下文（「你试试这个：{...}」）也认：按第一个 { 到最后一个 } 截一段再试。
 */
export function parseScreenPreset(text: string): ScreenPreset | null {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let source: unknown;
  try {
    source = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof source !== 'object' || source === null) return null;
  const one = source as Record<string, unknown>;
  if (one.kind !== SCREEN_PRESET_KIND) return null;
  if (one.v !== SCREEN_PRESET_VERSION) return null;
  if (typeof one.query !== 'string') return null;
  const query = one.query.replace(/^\?/, '').trim();
  if (!query || query.length > SCREEN_PRESET_MAX) return null;
  const at = typeof one.at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(one.at) ? one.at : '';
  return { query, at };
}
