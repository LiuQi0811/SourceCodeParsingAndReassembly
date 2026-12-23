// 导出 CSV：只做「二维字符串 → 文本」与「文本 → 浏览器下载」两件事。
// 领域包不碰它（规则里没有表格），页面用列定义拼好行再交过来。

/** 需要包引号的字符：逗号、引号、换行；否则 Excel 会把一格拆成两格 */
function needsQuote(cell: string): boolean {
  return /[",\n\r]/.test(cell);
}

/**
 * Excel / WPS 会把 = + - @ 开头的格子当公式执行（`=1+1`、`=HYPERLINK(...)` 甚至能外连）。
 * 导出的是用户填的内容，不该被当成代码：前面补一个制表符标记成文本。
 * 只处理以这几个字符开头的格子，正常的数字（`-3` 这种）也会被当文本，代价可以接受。
 */
function askText(cell: string): string {
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
}

/**
 * 二维数组转 CSV 文本。
 * - 以 = + - @ 开头的格子补前导单引号，避免 Excel 当公式执行
 * - 含逗号 / 引号 / 换行的格子用双引号包住，内部双引号翻倍（RFC 4180）
 * - 行尾统一用 \r\n，Excel 与 WPS 都认
 * - 末尾不补多余空行
 */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = askText(cell ?? '');
          return needsQuote(value) ? `"${value.replace(/"/g, '""')}"` : value;
        })
        .join(','),
    )
    .join('\r\n');
}

/**
 * 读回来时把 askText 补的那个单引号去掉：只认「引号 + 公式字符」这一种组合，
 * 用户自己写的 `'` 开头文本（如 `'s-Hertogenbosch`）原样保留。
 */
function unaskText(cell: string): string {
  return /^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell;
}

/**
 * CSV 文本 → 二维数组，与 toCsv 对称。
 * - 认 RFC 4180 的引号：格子里的逗号、换行、成对双引号都能读回来
 * - 行尾 \r\n / \n / \r 都算换行；开头的 BOM 去掉（Excel 另存为就会带）
 * - 导出时补的前导单引号在这里还原，`导出 → 导入`能原样转一圈
 * - 全空的行丢掉：文件末尾的空行、手抖多敲的回车、只有几个逗号的残行都不该变成一条记录
 */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        // 引号里的两个双引号是一个字符（RFC 4180 的转义），单个双引号才是收尾
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += char;
  }
  // 最后一行没有换行结尾：非空才收，否则会在末尾多出一条空行
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows
    .map((line) => line.map(unaskText))
    .filter((line) => line.some((item) => item.trim() !== ''));
}

/** 文件名里的时间戳：2026-12-02 → 20261202，避免冒号与斜杠 */
export function csvStamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/**
 * 触发浏览器下载。加 BOM 是为了让 Excel 按 UTF-8 打开中文，
 * 否则中文列名会变成乱码；没有 document 的环境（测试 / SSR）直接跳过。
 */
export function downloadCsv(filename: string, content: string): boolean {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return false;

  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
