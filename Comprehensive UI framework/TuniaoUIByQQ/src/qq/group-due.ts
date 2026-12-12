/** 群待办截止文案解析：「今天 18:00 / 昨天 21:00 / 明天 12:00 / 周五 17:00」转成真实时间点 */
export function dueDate(due: string): Date | null {
	const text = (due || '').trim()
	const now = new Date()
	const hm = text.match(/(\d{1,2}):(\d{2})/)
	const hour = hm ? Number(hm[1]) : 23
	const minute = hm ? Number(hm[2]) : 59
	const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute)
	if (text.startsWith('今天')) return target
	if (text.startsWith('昨天')) return new Date(target.getTime() - 24 * 3600 * 1000)
	if (text.startsWith('明天')) return new Date(target.getTime() + 24 * 3600 * 1000)
	const week = text.match(/周([一二三四五六日天])/)
	if (week) {
		const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 }
		const want = map[week[1]]
		const today = now.getDay() === 0 ? 7 : now.getDay()
		target.setDate(target.getDate() + (want - today))
		return target
	}
	return null
}

/** 截止文案是否已经过点；解析不出来的一律当未超时，避免误报 */
export function isOverdue(due: string): boolean {
	const at = dueDate(due)
	return !!at && at.getTime() < Date.now()
}

/** 截止时间是不是就在今天（还没过点）：用来提前给一枚橙色「今天到期」 */
export function dueToday(due: string): boolean {
	const at = dueDate(due)
	if (!at || at.getTime() < Date.now()) return false
	const now = new Date()
	return (
		at.getFullYear() === now.getFullYear() &&
		at.getMonth() === now.getMonth() &&
		at.getDate() === now.getDate()
	)
}

/** 截止时间是不是明天：今天橙、明天蓝，让压力条往前多看一天 */
export function dueTomorrow(due: string): boolean {
	const at = dueDate(due)
	if (!at) return false
	const t = new Date(Date.now() + 24 * 3600 * 1000)
	return (
		at.getFullYear() === t.getFullYear() && at.getMonth() === t.getMonth() && at.getDate() === t.getDate()
	)
}

/** 还剩多久：给「今天 N 件」面板补一句人话，超时就直说已超时 */
export function remainingText(due: string): string {
	const at = dueDate(due)
	if (!at) return ''
	const left = at.getTime() - Date.now()
	if (left < 0) return '已超时'
	const minutes = Math.floor(left / 60000)
	if (minutes < 60) return `还剩 ${Math.max(1, minutes)} 分钟`
	const hours = Math.floor(minutes / 60)
	if (hours < 24) {
		const rest = minutes % 60
		return rest ? `还剩 ${hours} 小时 ${rest} 分` : `还剩 ${hours} 小时`
	}
	return `还剩 ${Math.round(hours / 24)} 天`
}
