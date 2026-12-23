import { describe, expect, it } from 'vitest';
import { csvStamp, downloadCsv, parseCsv, toCsv } from './csv';

describe('toCsv', () => {
  it('普通格子直接用逗号连起来，行间是 CRLF', () => {
    expect(
      toCsv([
        ['编号', '标题'],
        ['T-1', '登录页白屏'],
      ]),
    ).toBe('编号,标题\r\nT-1,登录页白屏');
  });

  it('含逗号、引号、换行的格子包引号，内部引号翻倍', () => {
    expect(toCsv([['a,b', 'say "hi"', '两行\n内容']])).toBe('"a,b","say ""hi""","两行\n内容"');
  });

  it('空数组得到空串，空格子保留占位不塌列', () => {
    expect(toCsv([])).toBe('');
    expect(toCsv([['a', '', 'c']])).toBe('a,,c');
  });

  it('公式样子的格子补前导单引号，Excel 不会把它当公式跑', () => {
    expect(toCsv([['=1+1', '+86', '-3', '@SUM(A1)']])).toBe("'=1+1,'+86,'-3,'@SUM(A1)");
  });

  it('带逗号的公式先补引号再包双引号，两件事不互相打架', () => {
    expect(toCsv([['=HYPERLINK("http://x","点我")']])).toBe(
      '"\'=HYPERLINK(""http://x"",""点我"")"',
    );
  });

  it('普通文本不动，空格开头也不算公式', () => {
    expect(toCsv([['a=b', '=/api', '  =']])).toBe("a=b,'=/api,  =");
  });
});

describe('parseCsv', () => {
  it('普通文件按行列切开，引号内的逗号不当分隔', () => {
    expect(parseCsv('编号,标题\r\nT-1,"a,b"')).toEqual([
      ['编号', '标题'],
      ['T-1', 'a,b'],
    ]);
  });

  it('引号里的双引号是转义，换行是内容', () => {
    expect(parseCsv('a,b\n"say ""hi""","两行\n内容"')).toEqual([
      ['a', 'b'],
      ['say "hi"', '两行\n内容'],
    ]);
  });

  it('BOM 与 \r\n / \n / \r 三种行尾都能读，末尾空行不算一行', () => {
    expect(parseCsv('\uFEFFa,b\r\n1,2\n3,4\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(parseCsv('a,b\r1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('导出时补的前导单引号在这里还原：导出再导入转一圈不变', () => {
    const rows = [
      ['=1+1', '+86', '-3', "'纯文本"],
      ['', '空格子', 'a,b', ''],
    ];
    expect(parseCsv(toCsv(rows))).toEqual([
      ['=1+1', '+86', '-3', "'纯文本"],
      ['', '空格子', 'a,b', ''],
    ]);
  });

  it('空文件得到空数组，只有几个逗号的残行也丢掉', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\r\n\r\n')).toEqual([]);
    expect(parseCsv('  ,  ')).toEqual([]);
    expect(parseCsv('a,,\n  ,  ')).toEqual([['a', '', '']]);
  });
});

describe('csvStamp', () => {
  it('月日补零，只要日期不要时间', () => {
    expect(csvStamp(new Date(2026, 11, 2))).toBe('20261202');
    expect(csvStamp(new Date(2026, 0, 5))).toBe('20260105');
  });
});

describe('downloadCsv', () => {
  it('没有 document 的环境直接返回 false，不抛错（测试 / SSR 就是这样）', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'document');
    try {
      expect(downloadCsv('x.csv', 'a,b')).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    }
  });
});
