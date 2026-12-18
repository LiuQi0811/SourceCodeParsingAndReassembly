import { describe, expect, it } from 'vitest';
import { resolveDetailWide, type DetailField } from './contract';

/*
 * 详情页两列网格的补平规则。
 * 这里的每一条都对应一个真实截图：字段数为奇数时右半格空着，
 * 而「整行字段」又把上下切成两段，所以补平必须按段算，不能只看总数。
 */

function fields(...spec: (boolean | undefined)[]): DetailField[] {
  return spec.map((wide, index) => ({
    key: `f${index}`,
    label: `字段${index}`,
    value: `值${index}`,
    ...(wide === undefined ? {} : { wide }),
  }));
}

describe('resolveDetailWide', () => {
  it('两个普通字段一行并排，谁都不跨列', () => {
    expect(resolveDetailWide(fields(undefined, undefined))).toEqual([false, false]);
  });

  it('三个普通字段：最后一行只落一个，补成整行', () => {
    expect(resolveDetailWide(fields(undefined, undefined, undefined))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('四个普通字段：正好两行，不补', () => {
    expect(resolveDetailWide(fields(undefined, undefined, undefined, undefined))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('整行字段把上下切成两段，前一段的落单也补', () => {
    // p | s / h(补) / d(整行)
    expect(resolveDetailWide(fields(undefined, undefined, undefined, true))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('整行字段后面的单个字段也补，不靠它在不在末尾', () => {
    // d(整行) / x(补)
    expect(resolveDetailWide(fields(true, undefined))).toEqual([true, true]);
  });

  it('本来就声明 wide 的字段原样保留', () => {
    expect(resolveDetailWide(fields(true, true))).toEqual([true, true]);
  });

  it('空列表不炸', () => {
    expect(resolveDetailWide([])).toEqual([]);
  });

  it('不改入参：fields 上的 wide 保持原样', () => {
    const input = fields(undefined, undefined, undefined);
    resolveDetailWide(input);
    expect(input.map((field) => field.wide)).toEqual([undefined, undefined, undefined]);
  });
});
