/**
 * 概览条数字的补间：把「14」「3.5」「6 张」这类展示值拆成「前缀 + 数字 + 后缀」，
 * 再按进度重新拼回去。纯函数，两端（Vue / React）共用同一套规则 ——
 * 数字怎么动、小数保留几位、单位跟在后面，只在这里写一次。
 */

export interface CountParts {
  /** 数字前面的非数字部分（如「约」） */
  prefix: string;
  number: number;
  /** 小数位数：决定补间过程中显示几位，不跟着浮点误差抖 */
  decimals: number;
  /** 数字后面的部分（如「 张」「 个工单」） */
  suffix: string;
}

/**
 * 拆一个展示值。拆不出来（「—」「N/A」这种）返回 null ——
 * 调用方据此决定「这个格子不做补间」，而不是硬猜一个 0。
 */
export function splitCount(value: number | string): CountParts | null {
  const text = String(value);
  const matched = /^(\D*?)(-?\d+(?:\.\d+)?)([\s\S]*)$/.exec(text);
  if (!matched) return null;
  const [, prefix, digits, suffix] = matched;
  const dot = digits.indexOf('.');
  return {
    prefix,
    number: Number(digits),
    decimals: dot < 0 ? 0 : digits.length - dot - 1,
    suffix,
  };
}

/**
 * 这一格该显示成什么。
 *
 * 关键的一条：新值不是数字、而旧值还是数字时**先保持旧值**。列表页每换一次筛选都会
 * 先把概览打成「—」等接口回来，照搬就会「数字 → — → 数字」闪两下，第二个数字还会
 * 从「—」直接蹦出来，补间等于没有。保持旧值等于「旧数先留着，新数回来再滚过去」。
 */
export function nextDisplay(previous: string, value: number | string): string {
  if (splitCount(value) === null && splitCount(previous) !== null) return previous;
  return String(value);
}

/** 缓出：起步快、收尾慢，数字不会像计价器那样匀速跳到最后一刻 */
export function easeOutCubic(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  return 1 - (1 - clamped) ** 3;
}

/**
 * 补间出这一刻该显示的文本。
 *
 * - 终点不是数字（「—」）就直接给终值 —— 没有目标可滚。
 * - 起点不是数字（首屏还是「—」）就从 0 起滚，和「从空白长出来」对上。
 * - 单位、前缀都取**终点**那一边：`6 张 → 14 个工单` 的第一帧是「6 个工单」，
 *   不会滚到一半突然换单位。
 */
export function interpolatedText(
  from: number | string,
  to: number | string,
  progress: number,
): string {
  const tail = splitCount(to);
  if (!tail) return String(to);
  if (progress >= 1) return String(to);
  const head = splitCount(from);
  const start = head ? head.number : 0;
  const value = start + (tail.number - start) * easeOutCubic(progress);
  return `${tail.prefix}${value.toFixed(tail.decimals)}${tail.suffix}`;
}
