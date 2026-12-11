/* 演示数据持久化：把当前内存 store 快照到 localStorage，刷新后恢复；不接后端 */
import { watch } from 'vue'
import type {
	QQChatBackground,
	QQChannelPost,
	QQContactGroup,
	QQDevice,
	QQDynamicScope,
	QQFontScale,
	QQGroupAlbum,
	QQGroupCheckin,
	QQGroupFile,
	QQGroupMeta,
	QQGroupTodo,
	QQGroupVote,
	QQGuestbookEntry,
	QQOfficialAccount,
	QQUser,
	QQWalletState,
	QQZoneAlbum,
	QQZoneVisitor,
} from './types'
import { qqStore, pruneZoneMoveUndo, repairMergeConversationPreviews, syncGroupAlbumChatCards } from './store'
import { conversations as seedConversations } from './data'
import { groupVotes as seedVotes } from './group-activity'
import type { ZoneMoveUndoRecord } from './store'
import { initialZoneAlbums } from './zone-album-seeds'

const STORAGE_KEY = 'qq-demo-state'
const VERSION = 2
const SAVE_DELAY = 160

function isMoveUndoRecord(undo: ZoneMoveUndoRecord | null | undefined): undo is ZoneMoveUndoRecord {
	return (
		!!undo &&
		typeof undo.userId === 'string' &&
		typeof undo.fromAlbumId === 'string' &&
		typeof undo.toAlbumId === 'string' &&
		Array.isArray(undo.photoIds) &&
		Array.isArray(undo.fromPhotoIds) &&
		Array.isArray(undo.toPhotoIds)
	)
}

interface PersistedState {
	version: number
	savedAt: string
	/** 当前登录用户的可编辑资料 */
	user?: QQUser
	contacts: typeof qqStore.contacts
	contactGroups?: QQContactGroup[]
	conversations: typeof qqStore.conversations
	messages: typeof qqStore.messages
	moments: typeof qqStore.moments
	channels: typeof qqStore.channels
	officialAccounts?: QQOfficialAccount[]
	channelPosts?: QQChannelPost[]
	wallet?: QQWalletState
	zoneVisitors?: QQZoneVisitor[]
	zoneBoards?: Record<string, QQGuestbookEntry[]>
	zoneAlbums?: Record<string, QQZoneAlbum[]>
	zoneMoveHistory?: ZoneMoveUndoRecord[]
	/** 旧快照兼容：只有最近一次记录，恢复时并入 history */
	zoneMoveUndo?: ZoneMoveUndoRecord | null
	friendRequests: typeof qqStore.friendRequests
	groupMeta: Record<string, QQGroupMeta>
	groupTodos: QQGroupTodo[]
	groupVotes: QQGroupVote[]
	groupAlbums: QQGroupAlbum[]
	groupCheckins: Record<string, QQGroupCheckin>
	groupFiles: Record<string, QQGroupFile[]>
	/** 逐人催办的 10 分钟冷却（键：会话:成员:事项 → 毫秒时间戳） */
	remindStamps?: Record<string, number>
	devices: QQDevice[]
	setting: {
		notify: boolean
		sound: boolean
		vibrate: boolean
		enterSend: boolean
		fontScale: QQFontScale
		chatBackground: QQChatBackground
		friendVerify: boolean
		dynamicScope: QQDynamicScope
		blockedIds: string[]
	}
}

let started = false
let saveTimer: ReturnType<typeof setTimeout> | null = null
let restoring = false
// 重置后到页面刷新前暂停写入，避免把旧内存状态又写回本地
let paused = false

function makeSnapshot(): PersistedState {
	return {
		version: VERSION,
		savedAt: new Date().toISOString(),
		user: { ...qqStore.user },
		contacts: qqStore.contacts,
		contactGroups: qqStore.contactGroups,
		conversations: qqStore.conversations,
		messages: qqStore.messages,
		moments: qqStore.moments,
		channels: qqStore.channels,
		officialAccounts: qqStore.officialAccounts,
		channelPosts: qqStore.channelPosts,
		wallet: qqStore.wallet,
		zoneVisitors: qqStore.zoneVisitors,
		zoneBoards: qqStore.zoneBoards,
		zoneAlbums: qqStore.zoneAlbums,
		zoneMoveHistory: qqStore.zoneMoveHistory,
		friendRequests: qqStore.friendRequests,
		groupMeta: qqStore.groupMeta,
		groupTodos: qqStore.groupTodos,
		groupVotes: qqStore.groupVotes,
		groupAlbums: qqStore.groupAlbums,
		groupCheckins: qqStore.groupCheckins,
		groupFiles: qqStore.groupFiles,
		remindStamps: { ...qqStore.remindStamps },
		devices: qqStore.devices,
		setting: {
			notify: qqStore.setting.notify,
			sound: qqStore.setting.sound,
			vibrate: qqStore.setting.vibrate,
			enterSend: qqStore.setting.enterSend,
			fontScale: qqStore.setting.fontScale,
			chatBackground: qqStore.setting.chatBackground,
			friendVerify: qqStore.setting.friendVerify,
			dynamicScope: qqStore.setting.dynamicScope,
			blockedIds: [...qqStore.setting.blockedIds],
		},
	}
}

/**
 * 快照写不下时的兜底：把相册里 data: 开头的内联照片从内存里剔掉。
 * 这些图是用户当场从本机选的，一张 60 KB 上下，是快照里唯一的大头；
 * 宁可刷新后少这几张，也不要把整份演示数据（聊天、待办、投票）一起写崩。
 */
function dropInlinePhotos(): number {
	let dropped = 0
	let first: { convId: string; albumId: string; albumName: string } | null = null
	for (const album of qqStore.groupAlbums) {
		const photos = album.photos || []
		const inline = photos.filter((photo) => String(photo).startsWith('data:'))
		if (!inline.length) continue
		const keep = photos.filter((photo) => !String(photo).startsWith('data:'))
		photos.splice(0, photos.length, ...keep)
		// 这些内联图只会是「我」上传的，撤掉照片的同时也要把上传记录撤回，
		// 否则「已传 4 / 128」会停在那个再也不会有人兑现的数字上
		if (album.uploaders) album.uploaders = album.uploaders.filter((id) => id !== 'me')
		syncGroupAlbumChatCards(album)
		dropped += inline.length
		if (!first) first = { convId: album.convId, albumId: album.id, albumName: album.name }
	}
	if (first) {
		// 留下来给相册页提示「刚才这几张没存住 · 重新选图」，只存内存、不写快照
		qqStore.lastPhotoDrop = { ...first, count: dropped, at: Date.now() }
	}
	return dropped
}

/**
 * 快照里不留本机选的临时地址：blob: 只在创建它的那次会话有效，
 * 写进本地快照后刷新会变成一条「点开是 ERR_FILE_NOT_FOUND」的死链接。
 * 直接从序列化里剔掉 url，内存里那份仍然可用，当前会话照常能预览。
 */
function dropSessionUrls(key: string, value: unknown) {
	if (key === 'url' && typeof value === 'string' && value.startsWith('blob:')) return undefined
	return value
}

/** 立即写入本地快照（重置或离开页面前可主动调用） */
export function persistNow() {
	if (restoring || paused) return
	try {
		uni.setStorageSync(STORAGE_KEY, JSON.stringify(makeSnapshot(), dropSessionUrls))
	} catch (e) {
		const dropped = dropInlinePhotos()
		if (!dropped) {
			console.warn('[qq-demo] 保存演示数据失败', e)
			return
		}
		console.warn(`[qq-demo] 本机存储不够，已丢掉 ${dropped} 张内联照片后重试`)
		try {
			uni.setStorageSync(STORAGE_KEY, JSON.stringify(makeSnapshot(), dropSessionUrls))
			uni.showToast({
				title: `本机存储不够，刚传的 ${dropped} 张照片没存住`,
				icon: 'none',
			})
		} catch (e2) {
			console.warn('[qq-demo] 丢掉内联照片后仍然保存失败', e2)
		}
	}
}

function schedulePersist() {
	if (restoring || paused || saveTimer) return
	saveTimer = setTimeout(() => {
		saveTimer = null
		persistNow()
	}, SAVE_DELAY)
}

function replaceArray<T>(target: T[], value: unknown) {
	if (!Array.isArray(value)) return
	target.splice(0, target.length, ...(value as T[]))
}

function restorePersistedState() {
	let saved: PersistedState | null = null
	try {
		const raw = uni.getStorageSync(STORAGE_KEY)
		saved = raw ? (JSON.parse(raw) as PersistedState) : null
	} catch (e) {
		console.warn('[qq-demo] 读取演示数据失败，使用初始 mock', e)
	}
	if (!saved || saved.version !== VERSION) return

	restoring = true
	try {
		let mergedVotes: QQGroupVote[] = []
		// 个人资料按字段恢复，旧快照没有 user 时保留初始 mock
		if (saved.user && typeof saved.user === 'object') {
			const user = saved.user
			if (typeof user.name === 'string' && user.name.trim()) qqStore.user.name = user.name
			if (typeof user.signature === 'string') qqStore.user.signature = user.signature
			if (typeof user.region === 'string' && user.region.trim()) qqStore.user.region = user.region
			if (typeof user.avatarFrom === 'string') qqStore.user.avatarFrom = user.avatarFrom
			if (typeof user.avatarTo === 'string') qqStore.user.avatarTo = user.avatarTo
			if (user.gender === 'male' || user.gender === 'female') qqStore.user.gender = user.gender
		}

		if (saved.remindStamps && typeof saved.remindStamps === 'object') {
			Object.keys(qqStore.remindStamps).forEach((key) => delete qqStore.remindStamps[key])
			Object.entries(saved.remindStamps).forEach(([key, value]) => {
				if (typeof value === 'number') qqStore.remindStamps[key] = value
			})
		}
		replaceArray(qqStore.contacts, saved.contacts)
		if (Array.isArray(saved.contactGroups)) replaceArray(qqStore.contactGroups, saved.contactGroups)
		replaceArray(qqStore.conversations, saved.conversations)
		// 公告已读改成真实成员集合后，旧快照里那批模拟 id 不再对得上，版本 0 的公告按种子重设一次（本人确认保留）
		qqStore.conversations.forEach((conv) => {
			if (!conv.noticeReadIds || (conv.noticeVersion || 0) !== 0) return
			const seed = seedConversations.find((item) => item.id === conv.id)
			if (!seed?.noticeReadIds) return
			const mine = conv.noticeReadIds.includes('me')
			conv.noticeReadIds = mine ? [...seed.noticeReadIds, 'me'] : [...seed.noticeReadIds]
		})
		replaceArray(qqStore.moments, saved.moments)
		replaceArray(qqStore.channels, saved.channels)
		if (Array.isArray(saved.officialAccounts)) replaceArray(qqStore.officialAccounts, saved.officialAccounts)
		if (Array.isArray(saved.channelPosts)) replaceArray(qqStore.channelPosts, saved.channelPosts)
		if (saved.wallet && typeof saved.wallet.balance === 'number' && Array.isArray(saved.wallet.bills)) {
			qqStore.wallet.balance = saved.wallet.balance
			replaceArray(qqStore.wallet.bills, saved.wallet.bills)
		}
		if (Array.isArray(saved.zoneVisitors)) replaceArray(qqStore.zoneVisitors, saved.zoneVisitors)
		// 旧快照没有留言板字段时保留初始演示留言
		if (saved.zoneBoards && typeof saved.zoneBoards === 'object') {
			Object.keys(qqStore.zoneBoards).forEach((key) => delete qqStore.zoneBoards[key])
			Object.entries(saved.zoneBoards).forEach(([userId, entries]) => {
				if (Array.isArray(entries)) qqStore.zoneBoards[userId] = entries
			})
		}
		// 旧快照没有相册字段时保留初始演示相册
		if (saved.zoneAlbums && typeof saved.zoneAlbums === 'object') {
			Object.keys(qqStore.zoneAlbums).forEach((key) => delete qqStore.zoneAlbums[key])
			Object.entries(saved.zoneAlbums).forEach(([userId, albums]) => {
				if (Array.isArray(albums)) qqStore.zoneAlbums[userId] = albums
			})
		}
		// 旧快照只有本人相册时，补齐新增的好友相册种子（深拷贝，避免改动模块级种子）
		Object.entries(initialZoneAlbums).forEach(([userId, albums]) => {
			if (!qqStore.zoneAlbums[userId]) {
				qqStore.zoneAlbums[userId] = JSON.parse(JSON.stringify(albums)) as QQZoneAlbum[]
			}
		})
		// 移动历史随快照恢复；旧快照只有一条记录时并入数组，最多保留 8 步
		const history = Array.isArray(saved.zoneMoveHistory)
			? saved.zoneMoveHistory
			: saved.zoneMoveUndo
				? [saved.zoneMoveUndo]
				: []
		qqStore.zoneMoveHistory = history.filter(isMoveUndoRecord).slice(-8)
		// T 版本快照里的照片没有点赞/评论字段，按 photo id 从种子里补默认值，保留已有互动
		Object.entries(qqStore.zoneAlbums).forEach(([userId, albums]) => {
			const seeds = initialZoneAlbums[userId] || []
			albums.forEach((album) => {
				const seedAlbum = seeds.find((item) => item.id === album.id)
				if (!seedAlbum || !Array.isArray(album.photos)) return
				album.photos.forEach((photo) => {
					const seedPhoto = seedAlbum.photos.find((item) => item.id === photo.id)
					if (!seedPhoto) return
					if (typeof photo.likes !== 'number') photo.likes = seedPhoto.likes
					if (typeof photo.liked !== 'boolean') photo.liked = seedPhoto.liked
					if (!Array.isArray(photo.comments)) {
						photo.comments = JSON.parse(JSON.stringify(seedPhoto.comments || []))
					}
				})
			})
		})
		replaceArray(qqStore.friendRequests, saved.friendRequests)
		replaceArray(qqStore.groupTodos, saved.groupTodos)
		// 之后新加的种子投票（比如我自己发起的那张）补回快照里，不然早就存过盘的演示永远看不到它
		mergedVotes = (Array.isArray(saved.groupVotes) ? saved.groupVotes : []).slice()
		seedVotes.forEach((vote) => {
			if (mergedVotes.some((item) => item.id === vote.id)) return
			mergedVotes.push(JSON.parse(JSON.stringify(vote)) as QQGroupVote)
		})
		console.info('[qq-demo] 恢复投票', mergedVotes.map((v) => v.id).join(','))
		replaceArray(qqStore.groupVotes, mergedVotes)

		replaceArray(qqStore.groupAlbums, saved.groupAlbums)

		if (saved.messages && typeof saved.messages === 'object') {
			// 直接替换引用，避免改动 data.ts 里作为基线的 messages 对象
			qqStore.messages = saved.messages
		}

		if (saved.groupMeta && typeof saved.groupMeta === 'object') {
			Object.keys(qqStore.groupMeta).forEach((key) => delete qqStore.groupMeta[key])
			Object.assign(qqStore.groupMeta, saved.groupMeta)
		}

		if (saved.groupCheckins && typeof saved.groupCheckins === 'object') {
			Object.keys(qqStore.groupCheckins).forEach((key) => delete qqStore.groupCheckins[key])
			Object.assign(qqStore.groupCheckins, saved.groupCheckins)
		}

		// 旧快照没有 groupFiles 字段时保留初始群文件，不影响已有演示进度
		if (saved.groupFiles && typeof saved.groupFiles === 'object') {
			Object.keys(qqStore.groupFiles).forEach((key) => delete qqStore.groupFiles[key])
			Object.assign(qqStore.groupFiles, saved.groupFiles)
		}

		if (Array.isArray(saved.devices)) {
			replaceArray(qqStore.devices, saved.devices)
		}

		if (saved.setting) {
			qqStore.setting.notify = !!saved.setting.notify
			qqStore.setting.sound = !!saved.setting.sound
			qqStore.setting.vibrate = !!saved.setting.vibrate
			qqStore.setting.enterSend = !!saved.setting.enterSend
			qqStore.setting.fontScale = saved.setting.fontScale || 'standard'
			qqStore.setting.chatBackground = saved.setting.chatBackground || 'default'
			qqStore.setting.friendVerify =
				typeof saved.setting.friendVerify === 'boolean' ? saved.setting.friendVerify : true
			qqStore.setting.dynamicScope = saved.setting.dynamicScope || 'friend'
			qqStore.setting.blockedIds = Array.isArray(saved.setting.blockedIds)
				? [...saved.setting.blockedIds]
				: []
		}
	} finally {
		restoring = false
	}
}

/**
 * App 启动时调用：先恢复快照，再开始监听。
 * 先恢复再 watch，避免初始 mock 覆盖掉已保存的演示进度。
 */
export function initPersistence() {
	if (started) return
	started = true
	restorePersistedState()
	watch(qqStore, schedulePersist, { deep: true })
	// 快照里的撤销记录可能因手工改库或旧版本写入而失效，启动后按相册数据校验一次；
	// 放在 watch 之后，失效记录被清空时也能立刻触发快照回写。
	pruneZoneMoveUndo()
	// 旧版本只给合并卡写过 `[合并转发] 聊天记录`，这里按最后一条消息补成新的预览，
	// 放在 watch 之后，修复结果会随即写回本地快照。
	repairMergeConversationPreviews()
}

/** 清空本地演示快照，不处理登录态与主题（由调用方决定是否一并重置） */
export function clearPersistedState() {
	paused = true
	if (saveTimer) {
		clearTimeout(saveTimer)
		saveTimer = null
	}
	try {
		uni.removeStorageSync(STORAGE_KEY)
	} catch (e) {
		/* ignore */
	}
}
