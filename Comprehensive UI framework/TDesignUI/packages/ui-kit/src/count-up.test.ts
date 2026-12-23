import { describe, expect, it } from 'vitest';
import { easeOutCubic, interpolatedText, nextDisplay, splitCount } from './count-up';

describe('splitCount', () => {
  it('纯数字按整数解析，小数位是 0', () => {
    expect(splitCount(14)).toEqual({ prefix: '', number: 14, decimals: 0, suffix: '' });
    expect(splitCount('6')).toEqual({ prefix: '', number: 6, decimals: 0, suffix: '' });
  });

  it('小数按写出来的位数保留（3.5 是一位）', () => {
    expect(splitCount('3.5')).toEqual({ prefix: '', number: 3.5, decimals: 1, suffix: '' });
    expect(splitCount('3.50')).toEqual({ prefix: '', number: 3.5, decimals: 2, suffix: '' });
  });

  it('单位这类后缀原样留住：它要一直跟在数字后面', () => {
    expect(splitCount('6 张').suffix).toBe(' 张');
    expect(splitCount('14 个工单')).toEqual({
      prefix: '',
      number: 14,
      decimals: 0,
      suffix: ' 个工单',
    });
  });

  it('拆不出数字的展示值给 null，调用方据此跳过补间', () => {
    expect(splitCount('—')).toBeNull();
    expect(splitCount('N/A')).toBeNull();
    expect(splitCount('')).toBeNull();
  });
});

describe('easeOutCubic', () => {
  it('两端钉住 0 与 1，中间偏快', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    // 线性到一半是 0.5，缓出到一半应该已经走过 7/8
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5);
  });

  it('进度越界也不跳出去', () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(3)).toBe(1);
  });
});

describe('interpolatedText', () => {
  it('起点与终点都是精确值', () => {
    expect(interpolatedText(0, 14, 0)).toBe('0');
    expect(interpolatedText(0, 14, 1)).toBe('14');
  });

  it('中途按缓出算，小数位跟着终点走', () => {
    expect(interpolatedText(0, 14, 0.5)).toBe('12');
    expect(interpolatedText(2, 3.5, 0.5)).toBe('3.3');
  });

  it('单位取终点那一边：不会出现「6 个工单 → 14 张」这种混搭', () => {
    expect(interpolatedText('6 张', '14 个工单', 0)).toBe('6 个工单');
    expect(interpolatedText('6 张', '14 个工单', 1)).toBe('14 个工单');
  });

  it('起点还不是数字时从 0 起滚，终点不是数字时直接给终值', () => {
    // 首屏概览还是「—」，真值回来这一格就从 0 长上去
    expect(interpolatedText('—', 14, 0.3)).toBe('9');
    expect(interpolatedText('—', 14, 0)).toBe('0');
    // 屏幕上的真值是「—」之前，没有可滚的目标
    expect(interpolatedText(0, '—', 0.3)).toBe('—');
    expect(interpolatedText('—', '—', 0.3)).toBe('—');
  });
});

describe('nextDisplay', () => {
  it('真值换成数字时直接用新值', () => {
    expect(nextDisplay('6 张', 14)).toBe('14');
    expect(nextDisplay('6 张', '14 个工单')).toBe('14 个工单');
  });

  it('加载中的「—」不顶掉手里的数字：先留着旧的，等真值回来再滚', () => {
    expect(nextDisplay('6 张', '—')).toBe('6 张');
    expect(nextDisplay('14', 0)).toBe('0');
  });

  it('手里本来就没有数字时，「—」照常显示', () => {
    expect(nextDisplay('—', '—')).toBe('—');
    expect(nextDisplay('', '—')).toBe('—');
    expect(nextDisplay('—', 14)).toBe('14');
  });
});
