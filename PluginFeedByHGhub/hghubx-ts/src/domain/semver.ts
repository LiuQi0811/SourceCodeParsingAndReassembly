/**
 * 值对象：版本号（Value Object 模式）
 *
 * 旧脚本里是 `cmpVersion(a,b)` 一段散函数；这里做成不可变值对象，
 * 比较逻辑只存在一处，且天然可测。
 */
export class SemVer {
  private readonly parts: ReadonlyArray<number>;

  private constructor(parts: number[]) {
    // 数组本身也要冻结：只冻结对象的话，外部仍能 push 进去改值（单测会抓这个）
    this.parts = Object.freeze([...parts]);
    Object.freeze(this);
  }

  /** 宽松解析：`1.0.4` / `v2.3` / `1.0.0-beta.2` / 空值 均可 */
  static parse(input: string | number | null | undefined): SemVer {
    const raw = String(input ?? "0").replace(/^v/i, "");
    const parts = raw
      .split(/[.\-+_]/)
      .map((x) => Number.parseInt(x, 10))
      .map((n) => (Number.isFinite(n) ? n : 0));
    return new SemVer(parts.length ? parts : [0]);
  }

  /** 比较：返回负数/0/正数，语义同 `Array.prototype.sort` 的比较器 */
  compareTo(other: SemVer): number {
    const len = Math.max(this.parts.length, other.parts.length);
    for (let i = 0; i < len; i += 1) {
      const delta = (this.parts[i] ?? 0) - (other.parts[i] ?? 0);
      if (delta !== 0) return delta;
    }
    return 0;
  }

  toString(): string {
    return this.parts.join(".");
  }
}

/** 便捷比较器，给排序/择优用 */
export function compareVersions(a: string, b: string): number {
  return SemVer.parse(a).compareTo(SemVer.parse(b));
}