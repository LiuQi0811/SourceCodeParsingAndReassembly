// @author LiuQi
/**
 * 复制一段文本。
 *
 * 为什么还要留一条老路：`navigator.clipboard` 只在安全上下文里存在（https 或 localhost）。
 * 同事用局域网 IP 打开演示站、或者把产物丢在内网 http 上时，它直接是 undefined——
 * 这时候退回 `execCommand('copy')` + 一个屏幕外的 textarea，虽然老，但到处都能用。
 *
 * 返回值是「到底复制成功没有」，组件拿它决定说「已复制」还是「复制失败」；
 * 这里不抛异常：复制失败是个提示，不是错误。
 */
export async function copyText(text: string): Promise<boolean> {
  const clipboard = (globalThis.navigator as Navigator | undefined)?.clipboard as
    Clipboard | undefined;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // 权限被拒、浏览器把焦点判给别的页面：掉到老办法再试一次
    }
  }
  return legacyCopy(text);
}

/** 屏幕外的 textarea + execCommand：没有 Clipboard API 时的兜底 */
function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const area = document.createElement('textarea');
  try {
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    // 老 API 返回布尔；某些实现直接没有这个方法，按失败算
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    return ok === true;
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
