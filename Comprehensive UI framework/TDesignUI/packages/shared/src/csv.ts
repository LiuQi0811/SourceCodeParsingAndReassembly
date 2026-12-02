// 导出 CSV：只做「二维字符串 → 文本」与「文本 → 浏览器下载」两件事。
// 领域包不碰它（规则里没有表格），页面用列定义拼好行再交过来。

/** 需要包引号的字符：逗号、引号、换行；否则 Excel 会把一格拆成两格 */
function needsQuote(cell: string): boolean {
  return /[",\n\r]/.test(cell);
}

/**
 * 二维数组转 CSV 文本。
 * - 含逗号 / 引号 / 换行的格子用双引号包住，内部双引号翻倍（RFC 4180）
 * - 行尾统一用 \r\n，Excel 与 WPS 都认
 * - 末尾不补多余空行
 */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell ?? '';
          return needsQuote(value) ? `"${value.replace(/"/g, '""')}"` : value;
        })
        .join(','),
    )
    .join('\r\n');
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
