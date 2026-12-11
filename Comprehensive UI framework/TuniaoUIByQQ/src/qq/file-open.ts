/**
 * 文件「打开 / 下载」的统一口径。
 *
 * 浏览器原生只会渲染这几类：PDF、图片、纯文本、视频。
 * 表格（xlsx）、Word（docx）、压缩包（zip）点开等于下载，
 * 与其让新标签变成一个空白的下载中转页，不如直接 fetch 成 blob 落盘，
 * 文件名也就跟着保住了。
 */

const RENDERABLE_KINDS = ['PDF', 'JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'MD', 'TXT', 'MP4', 'MOV']

export type FileOpenResult = 'preview' | 'download' | 'missing'

export function canRenderFile(kind: string) {
	const value = String(kind || '').toUpperCase()
	return RENDERABLE_KINDS.includes(value)
}

/** 浏览器能不能直接渲染：决定菜单里说「预览」还是「下载」 */
export function fileActionLabel(kind: string, hasUrl: boolean) {
	if (!hasUrl) return '预览文件'
	return canRenderFile(kind) ? '预览文件' : '下载文件'
}

export function fileActionSub(kind: string, hasUrl: boolean) {
	if (!hasUrl) return '这条只有聊天记录，没有真实附件'
	if (canRenderFile(kind)) return '在新标签打开真实文件，浏览器直接渲染'
	// 说清是哪种类型打不开，别让 zip 也跟着叫「表格/文档」
	return `浏览器不渲染 ${String(kind || '该类型').toUpperCase()}，点开会直接下载原件`
}

/** 走 blob 下载：文件名按原样落盘，不受静态资源 URL 命名影响 */
function saveBlob(url: string, name: string) {
	fetch(url)
		.then((res) => res.blob())
		.then((blob) => {
			const link = document.createElement('a')
			const objectUrl = URL.createObjectURL(blob)
			link.href = objectUrl
			link.download = name
			document.body.appendChild(link)
			link.click()
			document.body.removeChild(link)
			setTimeout(() => URL.revokeObjectURL(objectUrl), 2000)
			uni.showToast({ title: `已下载「${name}」`, icon: 'none' })
		})
		.catch(() => {
			uni.showToast({ title: '下载失败，请稍后再试', icon: 'none' })
		})
}

/**
 * 纯文本（md / txt）不能直接 window.open 静态地址：
 * 开发服务器给这类文件不带 charset，浏览器会按本地编码猜，中文全成乱码。
 * 这里自己 fetch 成文本，再用带 charset 的 blob 打开。
 */
function previewText(url: string) {
	fetch(url, { signal: AbortSignal.timeout(8000) })
		.then((res) => res.text())
		.then((text) => {
			const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
			const objectUrl = URL.createObjectURL(blob)
			window.open(objectUrl, '_blank')
			// 新标签要读完内容，别马上回收
			setTimeout(() => URL.revokeObjectURL(objectUrl), 30000)
		})
		.catch(() => {
			uni.showToast({ title: '打开失败，请稍后再试', icon: 'none' })
		})
}

function isPlainText(kind: string) {
	const value = String(kind || '').toUpperCase()
	return value === 'MD' || value === 'TXT'
}

/** 打开真实文件：能渲染就新标签预览，不能渲染就直接下载 */
export function openRealFile(file: { url?: string; name: string; kind: string }): FileOpenResult {
	if (!file.url) return 'missing'
	if (isPlainText(file.kind)) {
		previewText(file.url)
		return 'preview'
	}
	if (canRenderFile(file.kind)) {
		window.open(file.url, '_blank')
		return 'preview'
	}
	saveBlob(file.url, file.name)
	return 'download'
}
