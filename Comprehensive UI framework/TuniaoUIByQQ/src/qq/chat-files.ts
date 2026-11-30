/* 聊天文件汇总：把分散在各会话里的文件消息整理成“我的文件”列表 */
import { messages as initialMessages } from './data'
import { findUser, qqStore } from './store'
import type { QQFileInfo } from './types'

const DEMO_FILE_SEED_KEY = 'qq-demo-file-seed-v1'

/**
 * 旧快照还没有聊天文件消息时补一批演示文件；只补一次，之后用户删除也不会反复出现。
 * App 启动、恢复快照之后调用。
 */
export function ensureDemoChatFiles() {
	try {
		if (uni.getStorageSync(DEMO_FILE_SEED_KEY) === '1') return
	} catch (e) {
		/* 首次运行时 storage 可能还不可用，继续补数据即可 */
	}
	Object.entries(initialMessages).forEach(([convId, list]) => {
		const files = list.filter((msg) => msg.type === 'file' && msg.file)
		if (!files.length) return
		if (!qqStore.messages[convId]) qqStore.messages[convId] = []
		const target = qqStore.messages[convId]
		files.forEach((msg) => {
			if (target.some((item) => item.id === msg.id)) return
			// 按 HH:mm 插回相近的时间位置，避免新增文件总排在会话末尾
			const index = target.findIndex((item) => item.time && msg.time && item.time > msg.time)
			target.splice(index === -1 ? target.length : index, 0, msg)
		})
	})
	try {
		uni.setStorageSync(DEMO_FILE_SEED_KEY, '1')
	} catch (e) {
		/* ignore */
	}
}

export interface QQChatFileEntry {
	/** 消息 id，用于跳回聊天后定位 */
	id: string
	convId: string
	convName: string
	convType: 'single' | 'group' | 'service'
	senderId: string
	senderName: string
	sentByMe: boolean
	file: QQFileInfo
	sizeBytes: number
	time: string
	day?: string
	timestamp: number
}

/** 把 “2.4 MB / 640 KB” 这类展示文案还原成字节数 */
export function parseFileSize(text: string) {
	const match = String(text || '').match(/([\d.]+)\s*(GB|MB|KB|B)/i)
	if (!match) return 0
	const value = Number(match[1])
	const unit = match[2].toUpperCase()
	if (unit === 'GB') return value * 1024 ** 3
	if (unit === 'MB') return value * 1024 ** 2
	if (unit === 'KB') return value * 1024
	return value
}

export function formatBytes(bytes: number) {
	if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
	if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
	if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
	return `${bytes} B`
}

/** 文件类型对应的图标和颜色，群文件页与我的文件页保持同一套视觉 */
export function fileVisualOf(kind: string) {
	const value = String(kind || '').toUpperCase()
	if (['ZIP', 'RAR', '7Z'].includes(value)) return { icon: 'folder', color: '#32C48D' }
	if (['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'SKETCH'].includes(value)) {
		return { icon: 'image', color: '#8E54E9' }
	}
	if (['MP4', 'MOV', 'AVI'].includes(value)) return { icon: 'video', color: '#12B7F5' }
	if (['XLS', 'XLSX', 'CSV'].includes(value)) return { icon: 'folder', color: '#FF9F1C' }
	if (['PDF'].includes(value)) return { icon: 'folder', color: '#E5484D' }
	if (['DOC', 'DOCX', 'MD', 'TXT'].includes(value)) return { icon: 'folder', color: '#4776E6' }
	return { icon: 'folder', color: '#7C828C' }
}

function dayOffset(day?: string) {
	if (!day) return 0
	if (day === '昨天') return 1
	if (day === '前天') return 2
	const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'].indexOf(day)
	if (week > -1) {
		const today = new Date().getDay()
		const diff = (today - week + 7) % 7
		return diff === 0 ? 7 : diff
	}
	return 3
}

function timestampOf(day?: string, time?: string) {
	const [hour, minute] = String(time || '00:00').split(':').map(Number)
	const date = new Date()
	date.setDate(date.getDate() - dayOffset(day))
	date.setHours(hour || 0, minute || 0, 0, 0)
	return date.getTime()
}

/** 收集当前会话列表里所有文件消息，按时间倒序 */
export function collectChatFiles(): QQChatFileEntry[] {
	const entries: QQChatFileEntry[] = []
	qqStore.conversations.forEach((conv) => {
		const messages = qqStore.messages[conv.id] || []
		messages.forEach((msg) => {
			if (msg.type !== 'file' || !msg.file) return
			const sender = msg.senderId === 'me' ? qqStore.user : findUser(msg.senderId)
			entries.push({
				id: msg.id,
				convId: conv.id,
				convName: conv.name,
				convType: conv.type,
				senderId: msg.senderId,
				senderName: msg.senderId === 'me' ? qqStore.user.name : msg.senderName || sender?.name || '未知成员',
				sentByMe: msg.senderId === 'me',
				file: msg.file,
				sizeBytes: parseFileSize(msg.file.size),
				time: msg.time,
				day: msg.day,
				timestamp: timestampOf(msg.day, msg.time),
			})
		})
	})
	return entries.sort((a, b) => b.timestamp - a.timestamp)
}
