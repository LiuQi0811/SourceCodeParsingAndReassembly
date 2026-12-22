// 日期戳统一由这里生成：两个框架、所有领域写出来的格式完全一样
import type { Translate } from './i18n';

export function formatDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 一条日期相对今天的三种处境；`unknown` 表示没填或不是日期，界面上退回「—」 */
export type DayDeltaKind = 'overdue' | 'today' | 'upcoming' | 'unknown';

export interface DayDelta {
  kind: DayDeltaKind;
  /** 差多少天，永远是正数；`today` 与 `unknown` 时为 0 */
  days: number;
}

/** 只取日期头 `YYYY-MM-DD`，丢掉时区尾巴：库里存的是日期，不是时刻 */
const DAY_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * 某一天离「今天」还有多远。按**日历天**算，不看时分秒 ——
 * 用 UTC 构造两端再相减，绕开夏令时那天「一天不是 86400 秒」的坑。
 * `today` 可注入，测试与截图才不会隔一天就变一个数。
 */
export function dayDelta(value: string | null | undefined, today: Date = new Date()): DayDelta {
  const match = DAY_PREFIX.exec(String(value ?? '').trim());
  if (!match) return { kind: 'unknown', days: 0 };
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((target - base) / 86_400_000);
  if (days === 0) return { kind: 'today', days: 0 };
  return days < 0 ? { kind: 'overdue', days: -days } : { kind: 'upcoming', days };
}

/** 把处境翻成一句话：逾期 3 天 / 今天到期 / 剩 3 天。键在 messages.ts，两门语言各一份 */
export function dayDeltaText(delta: DayDelta, t: Translate): string {
  if (delta.kind === 'unknown') return t('date.none');
  if (delta.kind === 'today') return t('date.today');
  if (delta.kind === 'overdue') return t('date.overdue', { n: delta.days });
  return t('date.upcoming', { n: delta.days });
}

/**
 * 「原值 + 人话」：`2026-12-02 · 逾期 20 天`。
 * 摘要里两者都要 —— 只给日期，读者得自己减今天；只给天数，又不知道确切是哪天。
 * 空值不拼一个孤零零的分隔符，直接退回「—」。
 */
export function dateWithDelta(
  value: string | null | undefined,
  t: Translate,
  today: Date = new Date(),
): string {
  const delta = dayDelta(value, today);
  if (delta.kind === 'unknown') return t('date.none');
  return `${String(value).trim().slice(0, 10)} · ${dayDeltaText(delta, t)}`;
}
