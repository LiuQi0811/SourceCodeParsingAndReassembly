import { describe, expect, it } from 'vitest';
import {
  SCREEN_PRESET_MAX,
  buildScreenPreset,
  parseScreenPreset,
  serializeScreenPreset,
} from './preset';

describe('整屏预置', () => {
  it('把 location.search 收成一段预置：前导问号与 hash 都去掉', () => {
    expect(buildScreenPreset('?status=doing&pageSize=20')?.query).toBe('status=doing&pageSize=20');
    expect(buildScreenPreset('status=doing')?.query).toBe('status=doing');
    expect(buildScreenPreset('?status=doing#top')?.query).toBe('status=doing');
  });

  it('空查询串不收：默认状态发出去没有信息量', () => {
    expect(buildScreenPreset('')).toBeNull();
    expect(buildScreenPreset('?')).toBeNull();
    expect(buildScreenPreset('   ')).toBeNull();
  });

  it('打包 → 解析：查询串与日期都回来了', () => {
    const preset = buildScreenPreset('?status=doing&sort=-updatedAt', '2026-12-24')!;
    const text = serializeScreenPreset(preset);
    expect(text).toContain('"kind":"tds-screen"');
    expect(parseScreenPreset(text)).toEqual({
      query: 'status=doing&sort=-updatedAt',
      at: '2026-12-24',
    });
  });

  it('前后多一句聊天话也认：按第一个 { 到最后一个 } 截出来解析', () => {
    const text = `你试试这个：{"kind":"tds-screen","v":1,"query":"status=open","at":"2026-12-24"} 就这样`;
    expect(parseScreenPreset(text)?.query).toBe('status=open');
  });

  it('不是我们的东西一律不收', () => {
    expect(parseScreenPreset('')).toBeNull();
    expect(parseScreenPreset('随便一句话')).toBeNull();
    expect(parseScreenPreset('{"kind":"other","v":1,"query":"a=1"}')).toBeNull();
    expect(parseScreenPreset('{"kind":"tds-screen","v":9,"query":"a=1"}')).toBeNull();
    expect(parseScreenPreset('{"kind":"tds-screen","v":1}')).toBeNull();
    expect(parseScreenPreset('{"kind":"tds-screen","v":1,"query":""}')).toBeNull();
    expect(parseScreenPreset('{"kind":"tds-screen","v":1,"query":"a=1",}')).toBeNull();
  });

  it('超长的不收：那不是一屏的设置，是别的东西', () => {
    const long = `{"kind":"tds-screen","v":1,"query":"${'a'.repeat(SCREEN_PRESET_MAX + 1)}"}`;
    expect(parseScreenPreset(long)).toBeNull();
  });

  it('日期坏掉只丢日期，查询串照用', () => {
    const text = '{"kind":"tds-screen","v":1,"query":"status=open","at":"昨天"}';
    expect(parseScreenPreset(text)).toEqual({ query: 'status=open', at: '' });
  });
});
