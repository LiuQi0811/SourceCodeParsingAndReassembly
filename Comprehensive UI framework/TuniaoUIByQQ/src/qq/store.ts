/* 全局共享状态：单页应用内所有页面共享同一份内存数据，不依赖 Pinia */
import { computed, reactive } from 'vue'
import {
	channels,
	channelPosts,
	contacts,
	conversations,
	currentUser,
	friendRequests,
	messages,
	moments,
	officialAccounts,
} from './data'
import { groupAlbums, groupTodos, groupVotes, initialCheckin } from './group-activity'
import { initialGroupFiles } from './group-files'
import { walletSeed } from './wallet'
import { initialContactGroups, contactGroupColors } from './contact-groups'
import { initialZoneAlbums } from './zone-album-seeds'
import { initialZoneBoards, initialZoneVisitors, zoneVisitorBaseTotal } from './zone'
import { virtualGroupMembers, virtualMemberById } from './group-roster-seed'

/** 演示默认群主：林嘉禾 */
const DEFAULT_GROUP_OWNER = 'u_linjiahe'
import { dueToday, isOverdue } from './group-due'
import type {
	QQChannel,
	QQChannelPost,
	QQConversation,
	QQFriendRequest,
	QQGroupAlbum,
	QQGroupCard,
	QQGroupCheckin,
	QQGroupFile,
	QQGroupMeta,
	QQGroupRemovedDetail,
	QQGroupTodo,
	QQGroupVote,
	QQMoment,
	QQMessage,
	QQMergeItem,
	QQLocationInfo,
	QQOfficialAccount,
	QQOfficialArticle,
	QQUser,
	QQChatBackground,
	QQComment,
	QQDevice,
	QQDynamicScope,
	QQFontScale,
	QQWalletBill,
	QQWalletBillType,
	QQGuestbookEntry,
	QQZoneVisitor,
	QQZoneAlbum,
	QQZonePhoto,
	QQContactGroup,
} from './types'

export const qqStore = reactive({
	loggedIn: false,
	user: currentUser,
	contacts,
	contactGroups: initialContactGroups,
	conversations,
	moments,
	channels,
	channelPosts,
	officialAccounts,
	messages,
	friendRequests,
	setting: {
		notify: true,
		sound: true,
		vibrate: true,
		enterSend: true,
		dark: false,
		/** 聊天字号 */
		fontScale: 'standard' as QQFontScale,
		/** 聊天背景 */
		chatBackground: 'default' as QQChatBackground,
		/** 加好友需要验证 */
		friendVerify: true,
		/** 动态权限范围 */
		dynamicScope: 'friend' as QQDynamicScope,
		/** 黑名单用户 id */
		blockedIds: [] as string[],
	},
	// 登录设备（演示数据，退出其他设备后持久化）
	devices: [
		{ id: 'dev-current', name: 'Windows · 豆包浏览器', platform: 'H5 网页版', time: '正在使用', current: true },
		{ id: 'dev-phone', name: 'iPhone 15 Pro', platform: 'QQ 移动端', time: '今天 08:12' },
		{ id: 'dev-office', name: '办公室台式机', platform: 'Windows QQ', time: '昨天 19:40' },
	] as QQDevice[],
	// 会话是否处于“对方正在输入”状态
	typing: {} as Record<string, boolean>,
	// 从聊天记录页返回时要定位的消息
	focusConvId: '',
	focusMessageId: '',
	// 逐人催办的 10 分钟冷却记录（键：会话:成员:事项），跟随快照持久化
	remindStamps: {} as Record<string, number>,
	// 群管理状态（管理员 / 已移出成员 / 全员禁言 / 入群审批）
	groupMeta: {} as Record<string, QQGroupMeta>,
	// 群互动：待办 / 投票 / 相册 / 签到
	groupTodos,
	groupVotes,
	groupAlbums,
	groupCheckins: {} as Record<string, QQGroupCheckin>,
	// 群文件：按会话 id 保存，上传后会随演示快照持久化
	groupFiles: initialGroupFiles,
	// 钱包余额与账单（本地演示，充值 / 提现 / 红包转账共用）
	wallet: walletSeed,
	// QQ 空间访客与各用户的留言板
	zoneVisitors: initialZoneVisitors,
	zoneBoards: initialZoneBoards,
	// QQ 空间相册，按空间主人分组；本人可管理，好友相册只读展示
	// 必须深拷贝种子，避免持久化恢复和相册编辑改动模块级初始数据
	zoneAlbums: JSON.parse(JSON.stringify(initialZoneAlbums)) as Record<string, QQZoneAlbum[]>,
	// 跨相册移动历史，按时间顺序保存，支持从最近一次开始连续撤销
	zoneMoveHistory: [] as ZoneMoveUndoRecord[],
	// 快照写满时被丢掉的内联照片：只活在本次会话里，相册页据此提示「刚才 N 张没存住」，
	// 不进快照（刷新后照片本来就没有了，再提示也没意义）
	lastPhotoDrop: null as null | {
		convId: string
		albumId: string
		albumName: string
		count: number
		at: number
	},
})

let seq = 0
const uid = (prefix: string) => `${prefix}-${Date.now()}-${++seq}`

/** 所有出现过的用户，删除好友后资料页 / 群成员仍能找回 */
const knownUsers = new Map<string, QQUser>()
qqStore.contacts.forEach((user) => knownUsers.set(user.id, user))
qqStore.friendRequests.forEach((request) => knownUsers.set(request.user.id, request.user))

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
export const nowTime = () => {
	const d = new Date()
	return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 未读消息总数（Tabbar 角标） */
export const unreadTotal = computed(() =>
	qqStore.conversations
		.filter((conv) => !conv.hidden)
		.reduce((sum, conv) => sum + Math.max(0, conv.unread), 0)
)

/** 置顶会话在前，其余保持原顺序 */
/** 消息列表可见的会话：群聊「移除会话」后只隐藏，不再出现在列表与未读合计里 */
export const sortedConversations = computed(() =>
	qqStore.conversations
		.filter((conv) => !conv.hidden)
		.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
)

export const totalContacts = computed(() => qqStore.contacts.length)

/* ---------------- 好友分组 ---------------- */

export const totalContactGroups = computed(() => qqStore.contactGroups.length)

export function findContactGroup(groupId: string) {
	return qqStore.contactGroups.find((group) => group.id === groupId)
}

/** 分组内的好友；删除好友后成员 id 仍会保留，但不会出现在列表里 */
export function contactsInGroup(groupId: string): QQUser[] {
	const group = findContactGroup(groupId)
	if (!group) return []
	return qqStore.contacts.filter((contact) => group.memberIds.includes(contact.id))
}

export function contactGroupCount(groupId: string) {
	return contactsInGroup(groupId).length
}

export function isContactInGroup(groupId: string, userId: string) {
	return !!findContactGroup(groupId)?.memberIds.includes(userId)
}

/** 新建分组，空名称或重名时返回 null */
export function createContactGroup(name: string): QQContactGroup | null {
	const text = name.trim().slice(0, 8)
	if (!text || qqStore.contactGroups.some((group) => group.name === text)) return null
	const group: QQContactGroup = {
		id: uid('cg'),
		name: text,
		color: contactGroupColors[qqStore.contactGroups.length % contactGroupColors.length],
		memberIds: [],
	}
	qqStore.contactGroups.push(group)
	return group
}

/** 重命名分组，空名称或重名时返回 false */
export function renameContactGroup(groupId: string, name: string) {
	const group = findContactGroup(groupId)
	const text = name.trim().slice(0, 8)
	if (!group || !text || qqStore.contactGroups.some((item) => item.id !== groupId && item.name === text)) {
		return false
	}
	group.name = text
	return true
}

export function deleteContactGroup(groupId: string) {
	const index = qqStore.contactGroups.findIndex((group) => group.id === groupId)
	if (index < 0) return false
	qqStore.contactGroups.splice(index, 1)
	return true
}

/** 勾选 / 取消分组里的好友，返回操作后是否在组内 */
export function toggleContactGroupMember(groupId: string, userId: string) {
	const group = findContactGroup(groupId)
	if (!group || !qqStore.contacts.some((contact) => contact.id === userId)) return false
	const index = group.memberIds.indexOf(userId)
	if (index > -1) {
		group.memberIds.splice(index, 1)
		return false
	}
	group.memberIds.push(userId)
	return true
}

/** 待处理的好友申请数（联系人页角标） */
export const pendingFriendCount = computed(
	() => qqStore.friendRequests.filter((r) => r.status === 'pending').length
)

/** 公众号未读文章数（联系人页角标） */
export const officialUnreadTotal = computed(() =>
	qqStore.officialAccounts.reduce(
		(sum, account) => sum + account.articles.filter((article) => !article.read).length,
		0
	)
)

/** 单个公众号的未读文章数 */
export function officialUnreadOf(accountId: string) {
	const account = qqStore.officialAccounts.find((item) => item.id === accountId)
	return account ? account.articles.filter((article) => !article.read).length : 0
}

/** 按状态拆分：待处理 / 已处理 */
export const pendingRequests = computed<QQFriendRequest[]>(() =>
	qqStore.friendRequests.filter((r) => r.status === 'pending')
)

export const handledRequests = computed<QQFriendRequest[]>(() =>
	qqStore.friendRequests.filter((r) => r.status !== 'pending')
)

/* ---------------- 隐私与登录设备 ---------------- */

export const blockedCount = computed(() => qqStore.setting.blockedIds.length)

export function isBlocked(userId: string) {
	return qqStore.setting.blockedIds.includes(userId)
}

/** 移入 / 移出黑名单，返回操作后是否处于黑名单 */
export function toggleBlockedUser(userId: string) {
	const ids = qqStore.setting.blockedIds
	const index = ids.indexOf(userId)
	if (index > -1) {
		ids.splice(index, 1)
		return false
	}
	ids.push(userId)
	return true
}

export const otherDeviceCount = computed(() => qqStore.devices.filter((d) => !d.current).length)

/** 退出除当前以外的全部登录设备 */
export function removeOtherDevices() {
	for (let i = qqStore.devices.length - 1; i >= 0; i--) {
		if (!qqStore.devices[i].current) qqStore.devices.splice(i, 1)
	}
}

/** 所有出现过的用户，含已删除好友；用于群成员预览等需要保留历史资料的场景 */
export function knownUsersOf(): QQUser[] {
	qqStore.contacts.forEach((user) => knownUsers.set(user.id, user))
	qqStore.friendRequests.forEach((request) => knownUsers.set(request.user.id, request.user))
	return Array.from(knownUsers.values())
}

/** 前端小分队演示成员：与群成员页、共同群聊使用同一份名单 */
export const FRONTEND_GROUP_MEMBER_IDS = ['u_linjiahe', 'u_suwan', 'u_chenyu', 'u_gunanzhou', 'me', 'u_xujiashu', 'u_zhengyinuo', 'u_yansiyuan', 'u_lizhixia']

/** 演示共同群聊：产品设计组包含全部联系人，前端小分队包含群成员页展示的 9 位成员；已移出群组的成员不再返回该群 */
export function sharedGroupsOf(userId: string): QQConversation[] {
	return qqStore.conversations.filter((item) => {
		if (item.type !== 'group') return false
		if (groupMetaOf(item.id).removed.includes(userId)) return false
		if (item.id === 'c5') return FRONTEND_GROUP_MEMBER_IDS.includes(userId)
		return item.id === 'c3'
	})
}

export function findUserOrNull(id: string): QQUser | null {
	if (id === 'me') return qqStore.user
	// 恢复本地快照后联系人可能变化，查询前同步一次，删除好友后仍能找到资料
	qqStore.contacts.forEach((user) => knownUsers.set(user.id, user))
	qqStore.friendRequests.forEach((request) => knownUsers.set(request.user.id, request.user))
	return (
		qqStore.contacts.find((u) => u.id === id) ||
		knownUsers.get(id) ||
		qqStore.friendRequests.find((r) => r.user.id === id)?.user ||
		// 大群里自动补位的成员不在联系人里，按 id 现生成
		virtualMemberById(id) ||
		null
	)
}

export function findUser(id: string): QQUser {
	return findUserOrNull(id) || qqStore.user
}

/** 是否已经是好友 */
export function isContact(id: string) {
	return id !== 'me' && qqStore.contacts.some((u) => u.id === id)
}

/** 评论只展示本人和仍在好友关系中的作者；删除好友后不再出现对方评论 */
export function commentsVisibleToViewer(comments: QQComment[]) {
	return comments.filter((comment) => comment.userId === 'me' || isContact(comment.userId))
}

/** 说说列表展示副本：过滤已删除好友的评论并同步评论数，不修改原始快照 */
export function momentForViewer(moment: QQMoment): QQMoment {
	const comments = commentsVisibleToViewer(moment.comments)
	if (comments.length === moment.comments.length) return moment
	return { ...moment, comments }
}

/** 空间内容只对本人和好友开放；删除好友后旧空间链接不再展示内容 */
export function canViewUserSpace(userId: string) {
	return userId === 'me' || isContact(userId)
}

/** 某个人待处理的好友申请（用于资料页“同意申请”） */
export function pendingRequestOf(userId: string) {
	return qqStore.friendRequests.find((r) => r.user.id === userId && r.status === 'pending')
}

export function findConversation(id: string): QQConversation | undefined {
	return qqStore.conversations.find((c) => c.id === id)
}

function defaultGroupMeta(): QQGroupMeta {
	return {
		ownerId: DEFAULT_GROUP_OWNER,
		admins: ['u_suwan', 'u_chenyu'],
		removed: [],
		allMuted: false,
		approval: false,
	}
}

/** 群主 id：群主可以转让，未设置时回落到演示默认值 */
export function groupOwnerOf(convId: string): string {
	return groupMetaOf(convId).ownerId || DEFAULT_GROUP_OWNER
}

/** 管理员 id 列表（不含群主）：群信息页和成员页共用，避免两处各写一份种子 */
export function groupAdminIdsOf(convId: string): string[] {
	const meta = groupMetaOf(convId)
	return meta.admins.filter((id) => id !== meta.ownerId)
}

/** 转让群主：新群主从管理员列表里摘掉，原群主降为普通成员，并留一条系统消息 */
export function setGroupOwner(convId: string, userId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group') return false
	const meta = ensureGroupMeta(convId)
	const from = meta.ownerId || DEFAULT_GROUP_OWNER
	if (!userId || userId === from || userId === 'me') return false
	if (meta.removed.includes(userId)) return false
	meta.ownerId = userId
	meta.admins = meta.admins.filter((id) => id !== userId)
	if (from !== 'me' && !meta.admins.includes(from)) meta.admins.push(from)
	const next = findUserOrNull(userId)
	const text = `你已将群主转让给「${next?.name || '该成员'}」`
	const time = nowTime()
	ensureMessages(convId).push({
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text,
		time,
	})
	conv.lastMessage = text
	conv.time = time
	return true
}

function ensureGroupMeta(convId: string): QQGroupMeta {
	if (!qqStore.groupMeta[convId]) qqStore.groupMeta[convId] = defaultGroupMeta()
	return qqStore.groupMeta[convId]
}

/** 取某个群的群管理状态；只读访问不创建缓存，避免旧群页面挂载时把已删缓存写回 */
export function groupMetaOf(convId: string): QQGroupMeta {
	return qqStore.groupMeta[convId] || defaultGroupMeta()
}

export function setGroupAdmin(convId: string, userId: string, isAdmin: boolean) {
	const meta = ensureGroupMeta(convId)
	if (isAdmin) {
		if (!meta.admins.includes(userId)) meta.admins.push(userId)
	} else {
		meta.admins = meta.admins.filter((id) => id !== userId)
	}
}

export function removeGroupMember(convId: string, userId: string) {
	const meta = ensureGroupMeta(convId)
	// 重复调用不重复计数；移出管理员时同步从管理员列表移除，群管理页不再残留
	if (meta.removed.includes(userId)) return
	meta.removed.push(userId)
	meta.admins = meta.admins.filter((id) => id !== userId)
	const conv = findConversation(convId)
	if (conv && conv.members && conv.members > 1) conv.members -= 1
	// 被移出成员如果原本完成过群待办、投过群投票，从参与者名单里去掉并同步累计数
	detachMemberFromGroupActivity(convId, userId)
	if (!conv) return
	const user = findUserOrNull(userId)
	const text = `你已将「${user?.name || '该成员'}」移出群聊`
	const time = nowTime()
	ensureMessages(convId).push({
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text,
		time,
	})
	conv.lastMessage = text
	conv.time = time
	// 被移出的成员可能原本在今日签到榜里，签到卡片人数要同步扣减
	syncCheckinChatCards(convId)
}

export function renameGroup(convId: string, name: string) {
	const conv = findConversation(convId)
	const next = name.trim()
	if (conv && next && conv.name !== next) {
		conv.name = next
		// 签到卡片标题带群名，改名后一并刷新
		syncCheckinChatCards(convId)
	}
}

export function setGroupAllMuted(convId: string, allMuted: boolean) {
	ensureGroupMeta(convId).allMuted = allMuted
}

export function setGroupApproval(convId: string, approval: boolean) {
	ensureGroupMeta(convId).approval = approval
}

/** 编辑群公告：更新公告正文与编辑信息，并写一条系统消息同步会话预览 */
export function updateGroupNotice(convId: string, text: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group') return false
	const content = text.trim()
	if (!content) return false
	conv.notice = content
	conv.noticeOwner = 'me'
	conv.noticeUpdatedAt = '刚刚'
	// 换了新版公告，旧版本已读记录与催办记录作废
	conv.noticeVersion = (conv.noticeVersion || 0) + 1
	conv.noticeReadIds = []
	conv.noticeRemindMap = {}
	ensureMessages(convId).push({
		id: `m_notice_${Date.now()}`,
		convId,
		senderId: 'system',
		type: 'system',
		text: '你更新了群公告',
		time: nowTime(),
	})
	conv.lastMessage = '你更新了群公告'
	conv.time = nowTime()
	return true
}

/** 在群里发一条 @全体成员 提醒查看群公告 */
export function remindAllNotice(convId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group') return false
	const text = '@全体成员 请查看最新群公告，并在公告页确认已读。'
	ensureMessages(convId).push({
		id: `m_at_all_${Date.now()}`,
		convId,
		senderId: 'me',
		senderName: '我',
		type: 'text',
		text,
		mentionsAll: true,
		time: nowTime(),
		status: 'sent',
	})
	conv.lastMessage = '你@了全体成员'
	conv.time = nowTime()
	conv.noticeRemindAt = nowTime()
	conv.noticeRemindVersion = conv.noticeVersion || 0
	return true
}

/** @ 之后会话列表的预览文案：一个人写名字，多个人写「某某等 N 人」，再带上事项名 */
function mentionPreview(names: string[], label?: string) {
	const who = names.length === 1 ? names[0] : `${names[0]}等 ${names.length} 人`
	return label ? `你@了${who} · ${label}` : `你@了${who}`
}

/** 在群里 @ 一批成员：统一拼文本、带 mentionNames、刷新预览，返回实际 @ 到的人数 */
function atMembersInGroup(
	convId: string,
	names: string[],
	sentence: string,
	label?: string,
	remind?: { kind: 'notice' | 'todo' | 'vote' | 'album' | 'checkin'; itemId?: string }
) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group' || !names.length) return 0
	ensureMessages(convId).push({
		id: `m_at_member_${Date.now()}`,
		convId,
		senderId: 'me',
		senderName: '我',
		type: 'text',
		text: `${names.map((name) => `@${name}`).join(' ')} ${sentence}`,
		mentionNames: names,
		remind,
		time: nowTime(),
		status: 'sent',
	})
	conv.lastMessage = mentionPreview(names, label)
	conv.time = nowTime()
	return names.length
}

/** 单独催办的冷却表：同一群、同一件事、同一个人 10 分钟内只 @ 一次；存进状态里，刷新后仍然有效 */
function remindStampMap(): Record<string, number> {
	if (!qqStore.remindStamps) qqStore.remindStamps = {}
	return qqStore.remindStamps
}

const REMIND_COOLDOWN_MS = 10 * 60 * 1000

export type RemindOutcome = 'sent' | 'self' | 'repeat' | 'missing'

/** 同一群、同一件事、同一个人是否还在 10 分钟冷却里 */
function isRemindCooling(convId: string, userId: string, topic: string) {
	const last = remindStampMap()[`${convId}:${userId}:${topic}`] || 0
	return Date.now() - last < REMIND_COOLDOWN_MS
}

function stampRemind(convId: string, userId: string, topic: string) {
	remindStampMap()[`${convId}:${userId}:${topic}`] = Date.now()
}

export type RemindKind = 'notice' | 'todo' | 'vote' | 'album' | 'checkin'

/** 冷却用的「同一件事」标识；签到按自然日重置 */
export function remindTopicOf(kind: RemindKind, itemId?: string) {
	if (kind === 'notice') return 'notice'
	if (kind === 'checkin') return 'checkin:' + new Date().toDateString()
	return `${kind}:${itemId || ''}`
}

/** 某件事还在 10 分钟冷却里的成员 id，面板按钮据此算「这次还能 @ 几个人」 */
export function coolingRemindIds(convId: string, kind: RemindKind, itemId?: string) {
	const topic = remindTopicOf(kind, itemId)
	const ids: string[] = []
	for (const key of Object.keys(remindStampMap())) {
		const prefix = `${convId}:`
		if (!key.startsWith(prefix) || !key.endsWith(`:${topic}`)) continue
		const userId = key.slice(prefix.length, key.length - topic.length - 1)
		if (isRemindCooling(convId, userId, topic)) ids.push(userId)
	}
	return ids
}

/**
 * 单独催一位成员：五个群活动面板共用这一条路径。
 * topic 用来区分「同一件事」，例如 notice / todo:td1 / vote:gv1 / album:al1 / checkin:2026-12-04。
 */
export function remindOneMember(
	convId: string,
	userId: string,
	sentence: string,
	topic: string,
	label?: string,
	remind?: { kind: 'notice' | 'todo' | 'vote' | 'album' | 'checkin'; itemId?: string }
): RemindOutcome {
	if (userId === 'me') return 'self'
	const user = findUserOrNull(userId)
	if (!user) return 'missing'
	if (isRemindCooling(convId, userId, topic)) return 'repeat'
	stampRemind(convId, userId, topic)
	atMembersInGroup(convId, [user.name], sentence, label, remind)
	return 'sent'
}

/** 催办概况：`已催 2 人 · 最近 10:57 @林嘉禾`，没有人被催过时返回空串 */
export function remindSummary(map?: Record<string, string>, times?: Record<string, number>): string {
	const entries = Object.entries(map || {})
	if (!entries.length) return ''
	// 取最后写进来的那一项：map 的值只有 HH:mm，按字符串比大小会把昨晚 21:52 排在凌晨 03:xx 之后
	const [lastId, lastTime] = entries[entries.length - 1]
	const user = findUserOrNull(lastId)
	// 同一被催两次以上才提次数，免得每行都多一段噪音
	const total = entries.reduce((sum, [id]) => sum + (times?.[id] || 1), 0)
	if (total > entries.length) {
		return `已催 ${entries.length} 人 · 共 ${total} 次 · 最近 ${lastTime} @${user ? user.name : '成员'}`
	}
	return `已催 ${entries.length} 人 · 最近 ${lastTime} @${user ? user.name : '成员'}`
}

/** 催办台账的面板行：谁 · 几点催的，按时间新到旧；名字先查名册（大群补位成员也在里面） */
export function nudgeTrailEntries(
	map: Record<string, string> | undefined,
	roster: { id: string; name: string }[],
	times?: Record<string, number>
): { id: string; name: string; at: string; times: number }[] {
	return Object.entries(map || {})
		.map(([id, at]) => ({
			id,
			name: id === 'me' ? '我' : roster.find((user) => user.id === id)?.name || '群成员',
			at,
			// 同一个人被催过几轮：行尾「已催 5 人 · 2 轮」点开台账，每个人后面也得对得上
			times: Math.max(1, times?.[id] || 1),
		}))
		.sort(byTrailTime)
}

/**
 * 台账里的时刻换算成「相对今天 0 点」的分钟数：`今天 08:50`、`昨天 18:40`、`前天`都认得，
 * 纯 `HH:mm` 当作今天。不能直接比字符串——`"今天 08:52"` 的首字符码点比 `"12:01"` 大，
 * 种子记录和新催的记录混在一起时，最新的那行会被排到最底下。
 */
function trailMinutes(at: string): number | null {
	const day = at.startsWith('前天') ? -2 : at.startsWith('昨天') ? -1 : 0
	const match = /(\d{1,2}):(\d{2})/.exec(at)
	if (!match) return null
	return day * 1440 + Number(match[1]) * 60 + Number(match[2])
}

/** 台账排序：按真实时刻新到旧；认不出时刻的排最后，别插在中间 */
export function byTrailTime(a: { at: string }, b: { at: string }) {
	const x = trailMinutes(a.at)
	const y = trailMinutes(b.at)
	if (x === null && y === null) return 0
	if (x === null) return 1
	if (y === null) return -1
	return y - x
}

/** 台账行内用：这个人此刻还在不在 10 分钟冷却里，还剩几分钟；0 表示可以再催 */
export function nudgeCooldownLeft(
	convId: string,
	kind: RemindKind,
	itemId: string | undefined,
	userId: string
) {
	const last = remindStampMap()[`${convId}:${userId}:${remindTopicOf(kind, itemId)}`] || 0
	if (!last) return 0
	const left = last + REMIND_COOLDOWN_MS - Date.now()
	return left > 0 ? Math.ceil(left / 60000) : 0
}

/** 记下「某件事里某位成员刚被催过」，五个面板统一用这个写各自的 remindMap */
export function markReminded(
	kind: 'todo' | 'vote' | 'album' | 'checkin',
	itemId: string,
	userId: string
) {
	if (userId === 'me') return false
	let target: { remindMap?: Record<string, string>; remindTimes?: Record<string, number> } | undefined
	if (kind === 'todo') target = qqStore.groupTodos.find((t) => t.id === itemId)
	else if (kind === 'vote') target = qqStore.groupVotes.find((v) => v.id === itemId)
	else if (kind === 'album') target = qqStore.groupAlbums.find((a) => a.id === itemId)
	else target = ensureGroupCheckin(itemId)
	if (!target) return false
	// 先删再写，让这个人排到 map 末尾——「最近 @谁」取的是最后一项
	const map = { ...(target.remindMap || {}) }
	delete map[userId]
	map[userId] = nowTime()
	target.remindMap = map
	target.remindTimes = { ...(target.remindTimes || {}), [userId]: (target.remindTimes?.[userId] || 0) + 1 }
	return true
}

/** 记录「某位成员已被提醒看公告」，供已读面板展示「已提醒 HH:mm」 */
export function markNoticeReminded(convId: string, userId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group' || userId === 'me') return false
	const user = findUserOrNull(userId)
	if (!user) return false
	const noticeMap = { ...(conv.noticeRemindMap || {}) }
	delete noticeMap[userId]
	noticeMap[userId] = nowTime()
	conv.noticeRemindMap = noticeMap
	conv.noticeRemindTimes = {
		...(conv.noticeRemindTimes || {}),
		[userId]: (conv.noticeRemindTimes?.[userId] || 0) + 1
	}
	return true
}

/** 公告里还没确认已读、又不在 10 分钟冷却里的成员：「我发的公告」那一行靠它决定催谁 */
export function noticeUnreadMemberIds(convId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group') return []
	const read = new Set(conv.noticeReadIds || [])
	return groupRosterOf(convId)
		.filter((user) => user.id !== 'me' && !read.has(user.id))
		.filter((user) => !isRemindCooling(convId, user.id, 'notice'))
		.map((user) => user.id)
}

/** 在群里 @ 指定成员，催他们看群公告 */
export function remindNoticeMembers(convId: string, userIds: string[]) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group') return 0
	const eligible = userIds.filter((id) => id !== 'me' && !isRemindCooling(convId, id, 'notice')).slice(0, 5)
	if (!eligible.length) return 0
	eligible.forEach((id) => stampRemind(convId, id, 'notice'))
	const names = eligible.flatMap((id) => {
		const user = findUserOrNull(id)
		return user ? [user.name] : []
	})
	if (!atMembersInGroup(convId, names, '请查看群公告并确认已读。', '群公告', { kind: 'notice' })) return 0
	const remindMap = { ...(conv.noticeRemindMap || {}) }
	const times = { ...(conv.noticeRemindTimes || {}) }
	eligible.forEach((id) => {
		delete remindMap[id]
		remindMap[id] = nowTime()
		times[id] = (times[id] || 0) + 1
	})
	conv.noticeRemindMap = remindMap
	conv.noticeRemindTimes = times
	return eligible.length
}

/** 标记或取消本人已读当前版本群公告 */
export function toggleNoticeAck(convId: string, ack: boolean) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group') return false
	const ids = conv.noticeReadIds ? [...conv.noticeReadIds] : []
	const has = ids.includes('me')
	if (ack && !has) ids.push('me')
	else if (!ack && has) ids.splice(ids.indexOf('me'), 1)
	else return true
	conv.noticeReadIds = ids
	return true
}

/** 群会话「移除会话」：只从消息列表隐藏，群数据与聊天记录保留 */
export function hideConversation(convId: string) {
	const conv = findConversation(convId)
	if (!conv) return false
	conv.hidden = true
	conv.unread = 0
	return true
}

/** 重新进入会话时恢复显示 */
export function unhideConversation(convId: string) {
	const conv = findConversation(convId)
	if (!conv || !conv.hidden) return false
	delete conv.hidden
	return true
}

/** 我的群聊列表：包含被移除出消息列表但仍在群里的会话 */
export const groupConversations = computed(() =>
	qqStore.conversations.filter((conv) => conv.type === 'group')
)

/* ---------------- 群文件 ---------------- */

function ensureGroupFiles(convId: string): QQGroupFile[] {
	if (!qqStore.groupFiles[convId]) qqStore.groupFiles[convId] = []
	return qqStore.groupFiles[convId]
}

/** 取某个群的群文件列表；只读访问不创建缓存，避免旧群文件页挂载时把已删缓存写回 */
export function groupFilesOf(convId: string): QQGroupFile[] {
	return qqStore.groupFiles[convId] || []
}

/** 上传一个群文件：插入列表顶部，归属“我”，时间取当前时刻 */
export function addGroupFile(
	convId: string,
	input: Omit<QQGroupFile, 'id' | 'time' | 'owner'>
): QQGroupFile {
	const file: QQGroupFile = {
		...input,
		id: uid('gf'),
		time: `今天 ${nowTime()}`,
		owner: '我',
		ownerId: 'me',
	}
	ensureGroupFiles(convId).unshift(file)
	// 上传即落群聊，群成员立刻能在消息流里看到这份文件
	shareGroupFile(convId, file.id)
	return file
}

/** 把群文件发到群聊（上传时自动调用，也支持在文件菜单里再发一次） */
export function shareGroupFile(convId: string, fileId: string) {
	const file = ensureGroupFiles(convId).find((item) => item.id === fileId)
	if (!file) return null
	const message = sendGroupFileMessage(convId, file)
	file.sharedAt = nowTime()
	return message
}

/** 把群文件发送到当前群聊，生成一条真实可回看的文件消息 */
export function sendGroupFileMessage(convId: string, file: QQGroupFile) {
	return appendMessage(convId, {
		id: uid('msg-file'),
		convId,
		senderId: 'me',
		type: 'file',
		text: file.name,
		file: { name: file.name, size: file.size, kind: file.kind, url: file.url },
		time: nowTime(),
	})
}

/** 收藏转发的载荷：图片走图片气泡，文件走可点开的文件气泡，链接/文字/语音落成文本 */
export interface FavForwardPayload {
	type: 'image' | 'file' | 'link' | 'text' | 'voice'
	title: string
	desc?: string
	image?: string
	url?: string
	duration?: number
}

/** 把一条收藏发到指定会话（单聊和群聊都行），返回发出去的消息；没找到会话返回 null */
export function sendFavoriteMessage(convId: string, payload: FavForwardPayload) {
	const conv = findConversation(convId)
	if (!conv) return null
	const base = {
		id: uid('msg-fav'),
		convId,
		senderId: 'me',
		time: nowTime(),
	}
	if (payload.type === 'image' && payload.image) {
		return appendMessage(convId, { ...base, type: 'image', text: payload.title, image: payload.image })
	}
	if (payload.type === 'file' && payload.url) {
		// 「51 KB · 群文件」这种描述里，前半段就是文件大小
		const size = (payload.desc || '').split('·')[0].trim()
		const kind = (payload.title.split('.').pop() || 'file').toLowerCase()
		return appendMessage(convId, {
			...base,
			type: 'file',
			text: payload.title,
			file: { name: payload.title, size, kind, url: payload.url },
		})
	}
	if (payload.type === 'voice') {
		const seconds = payload.duration || 10
		return appendMessage(convId, {
			...base,
			type: 'text',
			text: `[语音 ${seconds}″] ${payload.desc || payload.title}`,
		})
	}
	const line =
		payload.type === 'link'
			? `${payload.title}${payload.desc ? `\n${payload.desc}` : ''}`
			: payload.title
	return appendMessage(convId, { ...base, type: 'text', text: line })
}

/* ---------------- 群互动 ---------------- */

/** 成员离开群后，把它从群待办完成名单、群投票选项名单里摘掉，并同步累计人数与票数；摘之前先记下参与记录，便于重新邀请时复原 */
function detachMemberFromGroupActivity(convId: string, userId: string) {
	const detail: QQGroupRemovedDetail = { todoIds: [], votes: [] }
	for (const todo of qqStore.groupTodos) {
		if (todo.convId !== convId || !todo.doneIds || !todo.doneIds.includes(userId)) continue
		todo.doneIds = todo.doneIds.filter((id) => id !== userId)
		todo.doneCount = Math.max(0, todo.doneCount - 1)
		detail.todoIds.push(todo.id)
		syncTodoChatCards(todo)
	}
	for (const vote of qqStore.groupVotes) {
		if (vote.convId !== convId) continue
		let changed = false
		for (const option of vote.options) {
			if (!option.voters || !option.voters.includes(userId)) continue
			option.voters = option.voters.filter((id) => id !== userId)
			option.votes = Math.max(0, option.votes - 1)
			detail.votes.push({ voteId: vote.id, optionId: option.id })
			changed = true
		}
		if (changed) syncVoteChatCards(vote)
	}
	if (detail.todoIds.length || detail.votes.length) {
		const meta = ensureGroupMeta(convId)
		meta.removedDetail = { ...(meta.removedDetail || {}), [userId]: detail }
	}
}

/** 重新邀请一位曾被移出的成员：人数回涨，待办完成数与投票票数按移出时记下的记录复原 */
export function restoreGroupMember(convId: string, userId: string) {
	const meta = ensureGroupMeta(convId)
	const index = meta.removed.indexOf(userId)
	if (index < 0) return false
	meta.removed.splice(index, 1)
	const conv = findConversation(convId)
	if (conv) conv.members = (conv.members || 0) + 1
	const detail = meta.removedDetail?.[userId]
	if (detail) {
		for (const todoId of detail.todoIds) {
			const todo = qqStore.groupTodos.find((t) => t.id === todoId)
			if (!todo) continue
			const doneIds = todo.doneIds || (todo.doneIds = [])
			if (!doneIds.includes(userId)) doneIds.push(userId)
			todo.doneCount += 1
			syncTodoChatCards(todo)
		}
		for (const record of detail.votes) {
			const vote = qqStore.groupVotes.find((v) => v.id === record.voteId)
			const option = vote?.options.find((o) => o.id === record.optionId)
			if (!vote || !option) continue
			const voters = option.voters || (option.voters = [])
			if (!voters.includes(userId)) voters.push(userId)
			option.votes += 1
			syncVoteChatCards(vote)
		}
		if (meta.removedDetail) delete meta.removedDetail[userId]
	}
	if (conv) {
		const user = findUserOrNull(userId)
		const text = `你邀请「${user?.name || '该成员'}」加入了群聊`
		const time = nowTime()
		ensureMessages(convId).push({
			id: uid('msg'),
			convId,
			senderId: 'system',
			type: 'system',
			text,
			time,
		})
		conv.lastMessage = text
		conv.time = time
	}
	// 签到榜只做过滤不删数据，人数与名次会随 removed 恢复自动回来
	syncCheckinChatCards(convId)
	return true
}

export function groupTodosOf(convId: string): QQGroupTodo[] {
	return qqStore.groupTodos.filter((t) => t.convId === convId)
}

/**
 * 某群今天要收尾的件数：还没完成的今天到期待办 + 今天截止的进行中投票 + 今天截止的相册
 * （签到单独算，不混进来）
 */
export function groupTodayDueCount(convId: string): number {
	const todos = groupTodosOf(convId).filter((t) => !t.joined && dueToday(t.due)).length
	const votes = groupVotesOf(convId).filter((v) => !v.closed && dueToday(v.deadline)).length
	const albums = groupAlbumsOf(convId).filter(
		(a) => !!a.due && dueToday(a.due) && albumWaitsMe(a)
	).length
	return todos + votes + albums
}

/** 某群里「别人负责、已逾期、还没催过」的待办数：消息列表挂在群名后面报个数 */
export function groupUrgentNudgeCount(convId: string): number {
	return groupTodosOf(convId).filter(
		(t) =>
			!!t.assigneeId &&
			t.assigneeId !== 'me' &&
			!t.joined &&
			// 负责人自己已经做完的，催他等于骚扰
			!(t.doneIds || []).includes(t.assigneeId) &&
			isOverdue(t.due) &&
			!(t.remindMap || {})[t.assigneeId]
	).length
}

export type GroupAlbumUrgent = { albumId: string; name: string; due: string; assigneeId: string }

/**
 * 某群里「别人负责、已经过了收图时间、还没催过负责人」的相册。
 * 口径与待办的 groupUrgentNudgeCount 一致，消息列表红标把两边相加。
 */
export function groupAlbumUrgentItems(convId: string): GroupAlbumUrgent[] {
	return groupAlbumsOf(convId)
		.filter(
			(a) =>
				!!a.assigneeId &&
				a.assigneeId !== 'me' &&
				!!a.due &&
				// 负责人已经交过图的，别再去催
				!(a.uploaders || []).includes(a.assigneeId) &&
				isOverdue(a.due) &&
				!(a.remindMap || {})[a.assigneeId]
		)
		.map((a) => ({
			albumId: a.id,
			name: a.name,
			due: a.due as string,
			assigneeId: a.assigneeId as string,
		}))
}

export function addGroupTodo(convId: string, title: string, due: string) {
	const text = title.trim()
	if (!text) return null
	const todo: QQGroupTodo = {
		id: uid('todo'),
		convId,
		title: text,
		creatorId: 'me',
		due: due || '今天 18:00',
		done: false,
		joined: false,
		doneCount: 0,
		doneIds: [],
		memberBase: findConversation(convId)?.members || 1,
		createdAt: '刚刚',
	}
	qqStore.groupTodos.unshift(todo)
	// 发起即落群聊：群卡片随发布一起进消息流，预览也从这里刷新
	shareGroupTodo(convId, todo.id)
	return todo
}

/** 把待办指派给某位成员：记下对象并发一条系统消息，卡片副文案跟着变 */
export function assignGroupTodo(convId: string, todoId: string, userId: string) {
	const todo = qqStore.groupTodos.find((item) => item.id === todoId)
	const conv = findConversation(convId)
	if (!todo || !conv || conv.left) return false
	const target = userId === 'me' ? qqStore.user : findUserOrNull(userId)
	if (!target) return false
	// 换个负责人算「转交」，文案和首次指派区分开
	const prevName = todo.assigneeId && todo.assigneeId !== userId
		? (todo.assigneeId === 'me' ? qqStore.user.name : findUserOrNull(todo.assigneeId)?.name || '')
		: ''
	todo.assigneeId = userId
	todo.assigneeLog = [...(todo.assigneeLog || []), { userId, at: nowTime() }]
	const text = prevName
		? (userId === 'me' ? `你把待办从 ${prevName} 转给了自己` : `你把待办从 ${prevName} 转交给了 ${target.name}`)
		: (userId === 'me' ? '你把这条待办指派给了自己' : `你把待办指派给了 ${target.name}`)
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text,
		time: nowTime(),
	})
	if (userId !== 'me') atMembersInGroup(convId, [target.name], '这条待办交给你了，记得跟进', '群待办')
	return true
}

/** 取消指派 */
export function clearGroupTodoAssignee(convId: string, todoId: string) {
	const todo = qqStore.groupTodos.find((item) => item.id === todoId)
	if (!todo || !todo.assigneeId) return false
	const prevName = todo.assigneeId === 'me' ? '' : findUserOrNull(todo.assigneeId)?.name || ''
	delete todo.assigneeId
	todo.assigneeLog = [...(todo.assigneeLog || []), { userId: '', at: nowTime() }]
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text: prevName ? `你解除了 ${prevName} 的待办负责人` : '你自己不再负责这条待办',
		time: nowTime(),
	})
	return true
}

/** 待办卡片副文案，发起与完成联动共用 */
function todoCardSub(todo: QQGroupTodo) {
	return `截止 ${todo.due} · 累计 ${todo.doneCount} 人完成`
}

/** 投票卡片副文案，发起、结束与投票联动共用 */
function voteCardSub(vote: QQGroupVote) {
	const total = vote.options.reduce((sum, option) => sum + option.votes, 0)
	return `${vote.closed ? '已结束' : '截止 ' + vote.deadline} · 累计 ${total} 票`
}

/** 把一条待办发到群聊（发起时自动调用，也支持手动再发一次） */
export function shareGroupTodo(convId: string, todoId: string) {
	const todo = qqStore.groupTodos.find((t) => t.id === todoId)
	if (!todo) return false
	sendGroupCard(convId, {
		kind: 'todo',
		refId: todo.id,
		title: todo.title,
		sub: todoCardSub(todo),
		badge: '群待办',
	})
	todo.sharedAt = nowTime()
	return true
}

/** 有资料的同群成员（不含已移出），名单类面板统一从这里取 */
export function groupRosterOf(convId: string): QQUser[] {
	const meta = groupMetaOf(convId)
	if (convId === 'c5') {
		return FRONTEND_GROUP_MEMBER_IDS.filter((id) => !meta.removed.includes(id)).flatMap((id) => {
			const user = findUserOrNull(id)
			return user ? [user] : []
		})
	}
	const known = knownUsersOf()
		.filter((user) => !meta.removed.includes(user.id))
		.flatMap((user) => (findUserOrNull(user.id) ? [user] : []))
	// 大群里没有资料的成员按固定规则补位。名册里不含「我」（known 只来自联系人和好友申请），
	// 群人数（members）却把我算在内，所以先留一个位置给我，否则「名册 + 我」比群人数多 1，
	// 面板上就会出现「未投票 17」却列出 18 行这种差一
	const total = findConversation(convId)?.members || known.length + 1
	const fillers = virtualGroupMembers(convId, Math.max(0, total - 1 - known.length)).filter(
		(user) => !meta.removed.includes(user.id)
	)
	return [...known, ...fillers]
}

/** 在群里 @ 还没完成待办的成员（一次最多 5 人），返回实际 @ 到的人数 */
export function remindTodoMembers(convId: string, todoId: string) {
	const conv = findConversation(convId)
	const todo = qqStore.groupTodos.find((t) => t.id === todoId)
	if (!conv || conv.type !== 'group' || !todo) return 0
	const doneIds = todo.doneIds || []
	const topic = `todo:${todo.id}`
	const pending = groupRosterOf(convId)
		.filter((user) => user.id !== 'me' && !doneIds.includes(user.id))
		.filter((user) => !isRemindCooling(convId, user.id, topic))
	// 负责人排在第一位，一次只有 5 个名额时先 @ 到他
	const ordered = todo.assigneeId
		? [
				...pending.filter((user) => user.id === todo.assigneeId),
				...pending.filter((user) => user.id !== todo.assigneeId),
		  ]
		: pending
	const members = ordered.slice(0, 5)
	members.forEach((user) => stampRemind(convId, user.id, topic))
	const names = members.map((user) => user.name)
	const count = atMembersInGroup(convId, names, `请尽快完成群待办：${todo.title}`, '群待办', { kind: 'todo', itemId: todo.id })
	if (count) members.forEach((user) => markReminded('todo', todo.id, user.id))
	return count
}

/** 这条待办里还有多少人「没完成、也不在冷却里」，面板用来提示还能催几个 */
/**
 * 一次批量催最多 @ 五个人，toast 得把余额说出来，
 * 否则「@5 人」像在宣布催完了，行尾却还写着「还差 88 人」。
 * 两个页面（群信息、我负责的事）共用这一句，免得同一动作两种说法：
 * 一句话里只有「催的是哪件事」和「还差多少人在做什么」两处变量。
 */
export const NUDGE_TOAST = {
	todo: { act: '做待办', left: '没做完' },
	album: { act: '传照片', left: '没交图' },
	checkin: { act: '打卡', left: '没打卡' },
	notice: { act: '看公告', left: '未确认' },
} as const

/**
 * 台账面板底部那句按钮：两个页面同一句话，
 * 别一边写「再催一轮 · 还有 88 人没催」一边写「再催下一批（还差 88 人）」。
 */
export function nudgeActText(pending: number) {
	return pending > 0 ? `再催下一批（还差 ${pending} 人）` : '这些人都催过了'
}

export function nudgeToastText(kind: keyof typeof NUDGE_TOAST, count: number, left: number) {
	const { act, left: unit } = NUDGE_TOAST[kind]
	return `已在群里 @${count} 人${act}${left > 0 ? `，还有 ${left} 人${unit}` : '，这次全 @ 到了'}`
}

export function remindTodoPendingCount(convId: string, todoId: string) {
	const conv = findConversation(convId)
	const todo = qqStore.groupTodos.find((t) => t.id === todoId)
	if (!conv || conv.type !== 'group' || !todo) return 0
	const doneIds = todo.doneIds || []
	const topic = `todo:${todo.id}`
	return groupRosterOf(convId).filter(
		(user) => user.id !== 'me' && !doneIds.includes(user.id) && !isRemindCooling(convId, user.id, topic)
	).length
}

/** 我完成 / 取消完成某条待办 */
function syncTodoChatCards(todo: QQGroupTodo) {
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'todo' &&
				message.card.refId === todo.id &&
				!message.card.deleted
			) {
				message.card.sub = todoCardSub(todo)
				message.card.badge = '群待办'
				touched.add(convId)
			}
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

export function toggleGroupTodo(todoId: string) {
	const todo = qqStore.groupTodos.find((t) => t.id === todoId)
	if (!todo) return false
	todo.joined = !todo.joined
	todo.done = todo.joined
	todo.doneCount = Math.max(0, todo.doneCount + (todo.joined ? 1 : -1))
	const doneIds = todo.doneIds || (todo.doneIds = [])
	const index = doneIds.indexOf('me')
	if (todo.joined && index < 0) doneIds.push('me')
	if (!todo.joined && index >= 0) doneIds.splice(index, 1)
	syncTodoChatCards(todo)
	return todo.joined
}

export function removeGroupTodo(todoId: string) {
	const index = qqStore.groupTodos.findIndex((t) => t.id === todoId)
	if (index < 0) return false
	qqStore.groupTodos.splice(index, 1)
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'todo' &&
				message.card.refId === todoId &&
				!message.card.deleted
			) {
				message.card.deleted = true
				message.card.sub = '原群待办已删除'
				message.card.deletedSub = '原群待办已删除'
				message.card.deletedBadge = '群待办 · 已删除'
				message.card.deletedHint = '原群待办已删除'
				touched.add(convId)
			}
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
	return true
}

export function groupVotesOf(convId: string): QQGroupVote[] {
	return qqStore.groupVotes.filter((v) => v.convId === convId)
}

export function groupAlbumsOf(convId: string): QQGroupAlbum[] {
	return qqStore.groupAlbums.filter((a) => a.convId === convId)
}

/** 相册还在等我交图：已经传过的相册不再算我头上的截止压力（与聊天卡标同一口径） */
export function albumWaitsMe(album: QQGroupAlbum): boolean {
	return !(album.uploaders || []).includes('me')
}

/** 名单里每个人（含我）都勾完了：这条待办已经完工，截止压力不再成立 */
export function todoAllDone(todo: QQGroupTodo): boolean {
	const conv = findConversation(todo.convId)
	if (!conv || conv.type !== 'group') return false
	const done = new Set(todo.doneIds || [])
	const roster = groupRosterOf(todo.convId)
	// 我自己也算一个人：roster 里是别人的名单，我这边要单独确认，否则「全员完成」会把我漏掉
	return roster.length > 0 && roster.every((user) => done.has(user.id)) && done.has('me')
}

/**
 * 只差我这一票/一勾/一张：除我之外全员都到位了，缺口正好是我自己。
 * 这种时候界面该直接点我，而不是继续报「还差 18 人」。
 */
export function todoWaitsOnlyMe(todo: QQGroupTodo): boolean {
	const done = new Set(todo.doneIds || [])
	// 我自己勾过了就不算「只差你」；roster 是别人的名单，「我」要单独看
	if (done.has('me')) return false
	const roster = groupRosterOf(todo.convId)
	return roster.length > 0 && roster.every((user) => done.has(user.id))
}

/** 相册版：除我之外全员都传过了，只等我交 */
export function albumWaitsOnlyMe(album: QQGroupAlbum): boolean {
	const uploaded = new Set(album.uploaders || [])
	if (uploaded.has('me')) return false
	const roster = groupRosterOf(album.convId)
	return roster.length > 0 && roster.every((user) => uploaded.has(user.id))
}

/** 投票版：除我之外全员都投过了，只等我这一票（票数是模拟值，这里只认真实 voters 名单） */
export function voteWaitsOnlyMe(vote: QQGroupVote): boolean {
	if (vote.closed) return false
	const voted = new Set(vote.options.flatMap((option) => option.voters || []))
	if (voted.has('me')) return false
	// 名册里带着我，判断「只差我」要把自己排除，否则这个分支永远成立不了
	const roster = groupRosterOf(vote.convId).filter((user) => user.id !== 'me')
	return roster.length > 0 && roster.every((user) => voted.has(user.id))
}

/** 除我之外的人都传过了：这本相册已经收齐，截止压力不再成立 */
export function albumAllUploaded(album: QQGroupAlbum): boolean {
	const conv = findConversation(album.convId)
	if (!conv || conv.type !== 'group') return false
	const uploaded = new Set(album.uploaders || [])
	const rest = groupRosterOf(album.convId).filter((user) => user.id !== 'me')
	// 收齐是「包括我在内都传了」，我这一张没交就不算收齐
	return rest.length > 0 && rest.every((user) => uploaded.has(user.id)) && uploaded.has('me')
}

export function createGroupVote(
	convId: string,
	title: string,
	optionTexts: string[],
	deadline = '明天 18:00'
) {
	const text = title.trim()
	const options = optionTexts.map((o) => o.trim()).filter(Boolean)
	if (!text || options.length < 2) return null
	const vote: QQGroupVote = {
		id: uid('vote'),
		convId,
		title: text,
		options: options.map((o, i) => ({ id: `${uid('vo')}-${i}`, text: o, votes: 0, voters: [] })),
		creatorId: 'me',
		createdAt: '刚刚',
		deadline,
		closed: false,
	}
	qqStore.groupVotes.unshift(vote)
	// 发起即落群聊，预览与卡片票数从这里开始联动
	shareGroupVote(convId, vote.id)
	return vote
}

/** 把一条投票发到群聊（发起时自动调用，也支持手动再发一次） */
export function shareGroupVote(convId: string, voteId: string) {
	const vote = qqStore.groupVotes.find((v) => v.id === voteId)
	if (!vote) return false
	sendGroupCard(convId, {
		kind: 'vote',
		refId: vote.id,
		title: vote.title,
		sub: voteCardSub(vote),
		badge: vote.closed ? '群投票 · 已结束' : '群投票',
	})
	vote.sharedAt = nowTime()
	return true
}

/** 投一票：每人只能投一次，已结束不可投 */
function syncVoteChatCards(vote: QQGroupVote) {
	const sub = voteCardSub(vote)
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'vote' &&
				message.card.refId === vote.id &&
				!message.card.deleted
			) {
				message.card.sub = sub
				message.card.badge = vote.closed ? '群投票 · 已结束' : '群投票'
				touched.add(convId)
			}
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

export function voteGroupPoll(voteId: string, optionId: string) {
	const vote = qqStore.groupVotes.find((v) => v.id === voteId)
	if (!vote || vote.closed || vote.myVote) return false
	const option = vote.options.find((o) => o.id === optionId)
	if (!option) return false
	option.votes += 1
	const voters = option.voters || (option.voters = [])
	if (!voters.includes('me')) voters.push('me')
	vote.myVote = optionId
	syncVoteChatCards(vote)
	return true
}

/** 在群里 @ 还没投票的成员（一次最多 5 人），返回实际 @ 到的人数 */
export function remindVoteMembers(convId: string, voteId: string) {
	const conv = findConversation(convId)
	const vote = qqStore.groupVotes.find((v) => v.id === voteId)
	if (!conv || conv.type !== 'group' || !vote) return 0
	const voted = new Set(vote.options.flatMap((option) => option.voters || []))
	const topic = `vote:${vote.id}`
	const pending = groupRosterOf(convId)
		.filter((user) => user.id !== 'me' && !voted.has(user.id))
		.filter((user) => !isRemindCooling(convId, user.id, topic))
	// 负责人先 @，一次 5 个名额时不会被挤掉
	const ordered = vote.assigneeId
		? [
				...pending.filter((user) => user.id === vote.assigneeId),
				...pending.filter((user) => user.id !== vote.assigneeId),
		  ]
		: pending
	const members = ordered.slice(0, 5)
	members.forEach((user) => stampRemind(convId, user.id, topic))
	const names = members.map((user) => user.name)
	const count = atMembersInGroup(convId, names, `记得来投一票：${vote.title}`, '群投票', { kind: 'vote', itemId: vote.id })
	if (count) members.forEach((user) => markReminded('vote', vote.id, user.id))
	return count
}

/** 还有多少未投票成员等着被催：与 remindVoteMembers 同一套过滤（排除自己、已投、10 分钟冷却） */
export function remindVotePendingCount(convId: string, voteId: string): number {
	const conv = findConversation(convId)
	const vote = qqStore.groupVotes.find((v) => v.id === voteId)
	if (!conv || conv.type !== 'group' || !vote) return 0
	const voted = new Set(vote.options.flatMap((option) => option.voters || []))
	const topic = `vote:${vote.id}`
	return groupRosterOf(convId).filter(
		(user) => user.id !== 'me' && !voted.has(user.id) && !isRemindCooling(convId, user.id, topic)
	).length
}

/** 把投票指派给某位成员跟进：记下对象并发系统消息 */
export function assignGroupVote(convId: string, voteId: string, userId: string) {
	const vote = qqStore.groupVotes.find((item) => item.id === voteId)
	const conv = findConversation(convId)
	if (!vote || !conv || conv.left) return false
	const target = userId === 'me' ? qqStore.user : findUserOrNull(userId)
	if (!target) return false
	const prevName = vote.assigneeId && vote.assigneeId !== userId
		? (vote.assigneeId === 'me' ? qqStore.user.name : findUserOrNull(vote.assigneeId)?.name || '')
		: ''
	vote.assigneeId = userId
	vote.assigneeLog = [...(vote.assigneeLog || []), { userId, at: nowTime() }]
	const text = prevName
		? (userId === 'me' ? `你把投票从 ${prevName} 转给了自己` : `你把投票从 ${prevName} 转交给了 ${target.name}`)
		: (userId === 'me' ? '你把这条投票指派给了自己' : `你把投票指派给了 ${target.name}`)
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text,
		time: nowTime(),
	})
	if (userId !== 'me') atMembersInGroup(convId, [target.name], '这个投票交给你盯了，记得催大家投', '群投票')
	return true
}

/** 取消投票指派 */
export function clearGroupVoteAssignee(convId: string, voteId: string) {
	const vote = qqStore.groupVotes.find((item) => item.id === voteId)
	if (!vote || !vote.assigneeId) return false
	const prevName = vote.assigneeId === 'me' ? '' : findUserOrNull(vote.assigneeId)?.name || ''
	delete vote.assigneeId
	vote.assigneeLog = [...(vote.assigneeLog || []), { userId: '', at: nowTime() }]
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text: prevName ? `你解除了 ${prevName} 的投票负责人` : '你自己不再负责这个投票',
		time: nowTime(),
	})
	return true
}

export function closeGroupVote(voteId: string) {
	const vote = qqStore.groupVotes.find((v) => v.id === voteId)
	if (!vote) return false
	vote.closed = true
	syncVoteChatCards(vote)
	return true
}

export function createGroupAlbum(convId: string, name: string, photos: string[] = [], due = '') {
	const text = name.trim()
	if (!text) return null
	const album: QQGroupAlbum = {
		id: uid('album'),
		convId,
		name: text,
		photos: [...photos],
		creatorId: 'me',
		createdAt: '刚刚',
		uploaders: ['me'],
	}
	if (due) album.due = due
	qqStore.groupAlbums.unshift(album)
	// 发起即落群聊，列表与卡片张数从这里开始联动
	shareGroupAlbum(convId, album.id)
	return album
}

/** 群相册卡片副文案：张数 + 最近更新时间 */
function groupAlbumSub(album: QQGroupAlbum) {
	return `${album.photos.length} 张照片 · 更新于 ${nowTime()}`
}

/** 把群相册卡片发到群聊（新建相册时自动调用，也支持手动再发一次） */
export function shareGroupAlbum(convId: string, albumId: string) {
	const album = qqStore.groupAlbums.find((a) => a.id === albumId)
	if (!album) return false
	sendGroupCard(convId, {
		kind: 'group-album',
		refId: convId,
		albumId: album.id,
		title: album.name,
		sub: groupAlbumSub(album),
		badge: '群相册',
	})
	album.sharedAt = nowTime()
	return true
}

/** 相册增删照片后回写已发出的卡片，避免群里的卡片还停在旧张数 */
export function syncGroupAlbumChatCards(album: QQGroupAlbum) {
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'group-album' &&
				message.card.refId === album.convId &&
				message.card.albumId === album.id &&
				!message.card.deleted
			) {
				message.card.sub = groupAlbumSub(album)
				touched.add(convId)
			}
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

export function addPhotoToAlbum(albumId: string, photo: string) {
	const album = qqStore.groupAlbums.find((a) => a.id === albumId)
	if (!album || !photo) return
	album.photos.push(photo)
	if (!album.uploaders) album.uploaders = []
	if (!album.uploaders.includes('me')) album.uploaders.push('me')
	syncGroupAlbumChatCards(album)
}

/** 改一本相册收照片的截止：写空串就是清掉，和待办/投票共用同一套「今天 18:00」写法 */
export function setGroupAlbumDue(convId: string, albumId: string, due: string) {
	const album = qqStore.groupAlbums.find((item) => item.id === albumId)
	const conv = findConversation(convId)
	if (!album || !conv || conv.left) return false
	album.due = due || undefined
	return true
}

/** 把相册指派给某位成员盯进度：记下对象并发系统消息 */
export function assignGroupAlbum(convId: string, albumId: string, userId: string) {
	const album = qqStore.groupAlbums.find((item) => item.id === albumId)
	const conv = findConversation(convId)
	if (!album || !conv || conv.left) return false
	const target = userId === 'me' ? qqStore.user : findUserOrNull(userId)
	if (!target) return false
	const prevName = album.assigneeId && album.assigneeId !== userId
		? (album.assigneeId === 'me' ? qqStore.user.name : findUserOrNull(album.assigneeId)?.name || '')
		: ''
	album.assigneeId = userId
	album.assigneeLog = [...(album.assigneeLog || []), { userId, at: nowTime() }]
	const text = prevName
		? (userId === 'me' ? `你把相册从 ${prevName} 转给了自己` : `你把相册从 ${prevName} 转交给了 ${target.name}`)
		: (userId === 'me' ? '你把相册盯进了自己的待办' : `你把相册指派给了 ${target.name}`)
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text,
		time: nowTime(),
	})
	if (userId !== 'me') atMembersInGroup(convId, [target.name], '这本相册交给你盯了，记得催大家传图', '群相册')
	return true
}

/** 取消相册指派 */
export function clearGroupAlbumAssignee(convId: string, albumId: string) {
	const album = qqStore.groupAlbums.find((item) => item.id === albumId)
	if (!album || !album.assigneeId) return false
	const prevName = album.assigneeId === 'me' ? '' : findUserOrNull(album.assigneeId)?.name || ''
	delete album.assigneeId
	album.assigneeLog = [...(album.assigneeLog || []), { userId: '', at: nowTime() }]
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text: prevName ? `你解除了 ${prevName} 的相册负责人` : '你自己不再负责这本相册',
		time: nowTime(),
	})
	return true
}

/** 这本相册还能催多少人：没传过图、也不在 10 分钟冷却里的成员数 */
export function remindAlbumPendingCount(convId: string, albumId: string): number {
	const conv = findConversation(convId)
	const album = qqStore.groupAlbums.find((a) => a.id === albumId)
	if (!conv || conv.type !== 'group' || !album) return 0
	const uploaded = new Set(album.uploaders || [])
	const topic = `album:${album.id}`
	return groupRosterOf(convId).filter(
		(user) => user.id !== 'me' && !uploaded.has(user.id) && !isRemindCooling(convId, user.id, topic)
	).length
}

export function remindAlbumUploaders(convId: string, albumId: string) {
	const album = qqStore.groupAlbums.find((a) => a.id === albumId)
	if (!album) return 0
	const uploaded = new Set(album.uploaders || [])
	const topic = `album:${album.id}`
	const pending = groupRosterOf(convId)
		.filter((user) => user.id !== 'me' && !uploaded.has(user.id))
		.filter((user) => !isRemindCooling(convId, user.id, topic))
	// 负责人先 @，5 个名额时不会被挤掉
	const ordered = album.assigneeId
		? [
				...pending.filter((user) => user.id === album.assigneeId),
				...pending.filter((user) => user.id !== album.assigneeId),
		  ]
		: pending
	const members = ordered.slice(0, 5)
	members.forEach((user) => stampRemind(convId, user.id, topic))
	const names = members.map((user) => user.name)
	const count = atMembersInGroup(convId, names, `相册「${album.name}」还没收到你的照片，来补几张吧。`, '群相册', { kind: 'album', itemId: album.id })
	if (count) members.forEach((user) => markReminded('album', album.id, user.id))
	return count
}

function ensureGroupCheckin(convId: string): QQGroupCheckin {
	if (!qqStore.groupCheckins[convId]) {
		const seed = initialCheckin(convId)
		qqStore.groupCheckins[convId] = { ...seed, board: [...seed.board] }
	}
	return qqStore.groupCheckins[convId]
}

/** 取群签到状态；只读访问不创建缓存，避免旧群签到页挂载时把已删缓存写回 */
export function groupCheckinOf(convId: string): QQGroupCheckin {
	const state = qqStore.groupCheckins[convId]
	if (state) return state
	const seed = initialCheckin(convId)
	return { ...seed, board: [...seed.board] }
}

/** 群签到今日人数：从累计值里扣掉已移出且在签到榜里的成员 */
export function groupCheckinTodayCount(convId: string): number {
	const state = groupCheckinOf(convId)
	const removed = groupMetaOf(convId).removed
	const removedChecked = state.board.filter((entry) => removed.includes(entry.userId)).length
	return Math.max(0, state.todayCount - removedChecked)
}

/** 只差我签到：我没签，而名单里除我之外的人全在今日签到榜上 */
export function checkinWaitsOnlyMe(convId: string): boolean {
	const state = groupCheckinOf(convId)
	if (state.checked) return false
	const roster = groupRosterOf(convId)
	if (!roster.length) return false
	const checked = new Set(state.board.map((entry) => entry.userId))
	return roster.every((user) => checked.has(user.id))
}

/** 群签到卡片的人数 / 连续天数回写，成员变化和本人签到后都复用 */
function syncCheckinChatCards(convId: string) {
	const conv = findConversation(convId)
	const state = groupCheckinOf(convId)
	const touched = new Set<string>()
	for (const [targetConvId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'checkin' &&
				message.card.refId === convId &&
				!message.card.deleted
			) {
				message.card.title = `${conv?.name || '群聊'} · 今日打卡`
				message.card.sub = `连续 ${state.streak} 天 · 今日 ${groupCheckinTodayCount(convId)} 人已签到`
				message.card.badge = '群签到'
				touched.add(targetConvId)
			}
		}
	}
	for (const targetConvId of touched) syncConversationPreview(targetConvId)
}

/** 把今日打卡卡片发到群聊（手动分享时调用，重复分享会刷新时间） */
export function shareGroupCheckin(convId: string) {
	const conv = findConversation(convId)
	if (!conv) return false
	const state = ensureGroupCheckin(convId)
	sendGroupCard(convId, {
		kind: 'checkin',
		refId: convId,
		title: `${conv.name || '群聊'} · 今日打卡`,
		sub: `连续 ${state.streak} 天 · 今日 ${groupCheckinTodayCount(convId)} 人已签到`,
		badge: '群签到',
	})
	state.sharedAt = nowTime()
	return true
}

/** 今天还没签到、又不在 10 分钟冷却里的成员数：决定「催一下」还点不点得动 */
export function remindCheckinPendingCount(convId: string) {
	const state = groupCheckinOf(convId)
	const checked = new Set(state.board.map((entry) => entry.userId))
	const topic = 'checkin:' + new Date().toDateString()
	return groupRosterOf(convId).filter(
		(user) => user.id !== 'me' && !checked.has(user.id) && !isRemindCooling(convId, user.id, topic)
	).length
}

/** 在群里 @ 今天还没签到的成员（一次最多 5 人） */
export function remindCheckinMembers(convId: string) {
	const state = groupCheckinOf(convId)
	const checked = new Set(state.board.map((entry) => entry.userId))
	const topic = 'checkin:' + new Date().toDateString()
	const pending = groupRosterOf(convId)
		.filter((user) => user.id !== 'me' && !checked.has(user.id))
		.filter((user) => !isRemindCooling(convId, user.id, topic))
	// 负责人排最前，一次只能 @ 5 人时先 @ 到他
	const members = state.assigneeId
		? [
				...pending.filter((user) => user.id === state.assigneeId),
				...pending.filter((user) => user.id !== state.assigneeId),
			].slice(0, 5)
		: pending.slice(0, 5)
	members.forEach((user) => stampRemind(convId, user.id, topic))
	const names = members.map((user) => user.name)
	const count = atMembersInGroup(convId, names, '今天还没打卡，记得来群里签到。', '群签到', { kind: 'checkin' })
	if (count) members.forEach((user) => markReminded('checkin', convId, user.id))
	return count
}

/** 把今日签到指派给某位成员盯着：记下对象并发系统消息 */
export function assignGroupCheckin(convId: string, userId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.left) return false
	const target = userId === 'me' ? qqStore.user : findUserOrNull(userId)
	if (!target) return false
	const state = ensureGroupCheckin(convId)
	const prevName = state.assigneeId && state.assigneeId !== userId
		? (state.assigneeId === 'me' ? qqStore.user.name : findUserOrNull(state.assigneeId)?.name || '')
		: ''
	state.assigneeId = userId
	state.assigneeLog = [...(state.assigneeLog || []), { userId, at: nowTime() }]
	const text = prevName
		? (userId === 'me' ? `你把签到从 ${prevName} 转给了自己` : `你把签到从 ${prevName} 转交给了 ${target.name}`)
		: (userId === 'me' ? '你把今天的签到指派给了自己' : `你把今天的签到指派给了 ${target.name}`)
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text,
		time: nowTime(),
	})
	if (userId !== 'me') atMembersInGroup(convId, [target.name], '今天的签到交给你盯了，记得催大家打卡', '群签到')
	return true
}

/** 取消今日签到的负责人 */
export function clearGroupCheckinAssignee(convId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.left) return false
	const state = ensureGroupCheckin(convId)
	if (!state.assigneeId) return false
	const prevName = state.assigneeId === 'me' ? '' : findUserOrNull(state.assigneeId)?.name || ''
	state.assigneeId = ''
	state.assigneeLog = [...(state.assigneeLog || []), { userId: '', at: nowTime() }]
	appendMessage(convId, {
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text: prevName ? `你解除了 ${prevName} 的签到负责人` : '你自己不再负责今天的签到',
		time: nowTime(),
	})
	return true
}

/** 群签到：同一会话一天只能签一次（演示用内存状态） */
export function checkInGroup(convId: string) {
	const state = ensureGroupCheckin(convId)
	if (state.checked) return false
	state.checked = true
	state.time = nowTime()
	state.streak += 1
	state.total += 1
	state.todayCount += 1
	state.board.unshift({ userId: 'me', time: state.time, streak: state.streak })
	const today = new Date()
	const key = `${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, '0')}-${`${today.getDate()}`.padStart(2, '0')}`
	if (!state.week.includes(key)) state.week.push(key)
	syncCheckinChatCards(convId)
	return true
}

function ensureMessages(convId: string): QQMessage[] {
	if (!qqStore.messages[convId]) qqStore.messages[convId] = []
	return qqStore.messages[convId]
}

/** 取某个会话的消息列表；只读访问不创建消息桶，避免旧聊天页挂载时写回空会话 */
export function getMessages(convId: string): QQMessage[] {
	return qqStore.messages[convId] || []
}

/** 清空未读 */
export function markConversationRead(convId: string) {
	const conv = findConversation(convId)
	if (conv) conv.unread = 0
}

/** 从聊天记录页指定一条消息，回到聊天页后定位并高亮 */
export function setChatFocus(convId: string, msgId: string) {
	qqStore.focusConvId = convId
	qqStore.focusMessageId = msgId
}

export function takeChatFocus(convId: string): string {
	// 进入的会话和待定位会话不一致时，清掉上一次未消费的焦点，避免旧会话再次打开时幽灵高亮
	if (qqStore.focusConvId !== convId) {
		qqStore.focusConvId = ''
		qqStore.focusMessageId = ''
		return ''
	}
	const id = qqStore.focusMessageId
	qqStore.focusConvId = ''
	qqStore.focusMessageId = ''
	return id
}

/** 会话草稿（存在 conversations 上，随本地快照一起持久化） */
export function conversationDraftOf(convId: string) {
	return findConversation(convId)?.draft || ''
}

export function setConversationDraft(convId: string, text: string) {
	const conv = findConversation(convId)
	if (!conv) return
	if (!text.trim()) {
		delete conv.draft
		delete conv.draftTime
		return
	}
	if (conv.draft === text && conv.draftTime) return
	conv.draft = text
	conv.draftTime = nowTime()
}

/** 群聊中 @ 我的消息（消息列表用 hasUnreadMention 结合未读数判断是否显示 @我 徽标） */
export function conversationMentionMessages(convId: string) {
	return (qqStore.messages[convId] || []).filter(
		(msg) => msg.mentionsMe && msg.senderId !== 'me'
	)
}

export function hasUnreadMention(conv: QQConversation) {
	if (conv.unread <= 0) return false
	return conversationMentionMessages(conv.id).length > 0
}

function previewOf(msg: QQMessage) {
	if (msg.type === 'image') return '[图片]'
	if (msg.type === 'voice') return `[语音] ${msg.duration || 0}"`
	if (msg.type === 'video') return `[视频] ${msg.text || ''}`.trim()
	if (msg.type === 'redpacket') return `[红包] ${msg.payment?.note || '恭喜发财'}`
	if (msg.type === 'transfer') return `[转账] ¥${(msg.payment?.amount || 0).toFixed(2)}`
	if (msg.type === 'location') return `[位置] ${msg.location?.name || msg.text || ''}`.trim()
	if (msg.type === 'contact') {
		const card = msg.contactCard
		return `[名片] ${card?.remark || card?.name || msg.text || ''}`.trim()
	}
	if (msg.type === 'group-card' && msg.card) {
		if (msg.card.deleted) return `[${groupCardLabel(msg.card)}] ${msg.card.deletedHint || '原内容已删除'}`
		if (msg.card.kind === 'merge') {
			return `[聊天记录] ${(msg.card.mergeItems || []).length} 条消息`
		}
		return `[${groupCardLabel(msg.card)}] ${msg.card.title}`
	}
	return msg.text || ''
}

/** 会话列表预览：群聊里别人发来的消息加发送者前缀，自己和系统消息不加 */
function conversationPreviewOf(conv: QQConversation, msg: QQMessage) {
	const base = previewOf(msg)
	if (conv.type !== 'group' || msg.senderId === 'me' || msg.senderId === 'system') return base
	const sender = msg.senderName || findUser(msg.senderId).name
	return `${sender}：${base}`
}

/** 群卡片（含频道卡片）在列表、聊天记录与预览里的统一标签 */
export function groupCardLabel(card: QQGroupCard) {
	if (card.kind === 'todo') return '群待办'
	if (card.kind === 'vote') return '群投票'
	if (card.kind === 'channel') return '频道'
	if (card.kind === 'article') return '公众号文章'
	if (card.kind === 'album') return '空间相册'
	if (card.kind === 'group-album') return '群相册'
	if (card.kind === 'moment') return '说说'
	if (card.kind === 'merge') return '合并转发'
	return '群签到'
}

/** 旧快照的合并卡可能还保留旧预览，启动恢复后按最后一条消息重算 */
export function repairMergeConversationPreviews() {
	let changed = 0
	for (const conv of qqStore.conversations) {
		const list = qqStore.messages[conv.id] || []
		const last = list[list.length - 1]
		if (
			!last ||
			last.type !== 'group-card' ||
			!last.card ||
			last.card.kind !== 'merge' ||
			last.card.deleted
		) {
			continue
		}
		const preview = conversationPreviewOf(conv, last)
		if (conv.lastMessage !== preview) {
			conv.lastMessage = preview
			changed += 1
		}
	}
	return changed
}

/** 模拟自己消息的送达过程：发送中 → 已送达 → 单聊已读 */
function simulateDelivery(convId: string, msgId: string) {
	const findMessage = () => (qqStore.messages[convId] || []).find((item) => item.id === msgId)
	setTimeout(() => {
		const msg = findMessage()
		if (!msg || msg.status !== 'sending') return
		msg.status = 'sent'
		const conv = findConversation(convId)
		if (conv?.type !== 'single') return
		setTimeout(() => {
			const current = findMessage()
			if (current && current.status === 'sent') current.status = 'read'
		}, 900)
	}, 450)
}

/** 追加一条消息，并同步会话的最后一条与时间 */
export function appendMessage(convId: string, msg: QQMessage) {
	const list = ensureMessages(convId)
	if (msg.senderId === 'me' && msg.type !== 'system') msg.status = 'sending'
	list.push(msg)
	if (msg.senderId === 'me' && msg.type !== 'system') simulateDelivery(convId, msg.id)
	const conv = findConversation(convId)
	if (!conv) return msg
	conv.lastMessage = conversationPreviewOf(conv, msg)
	conv.time = nowTime()
	conv.unread = 0
	return msg
}

/** 用消息列表的最后一条刷新会话预览 */
function latestMessageTimeOf(list: QQMessage[]): string {
	let latest = ''
	let latestRank = -1
	for (const msg of list) {
		const time = msg.time || ''
		const match = /^(\d{1,2}):(\d{2})$/.exec(time)
		const rank = match ? Number(match[1]) * 60 + Number(match[2]) : -1
		if (rank >= latestRank) {
			latest = time || latest
			latestRank = rank
		}
	}
	return latest || list[list.length - 1]?.time || ''
}

function syncConversationPreview(convId: string, recalcTime = false) {
	const conv = findConversation(convId)
	if (!conv) return
	const list = getMessages(convId)
	const last = list[list.length - 1]
	if (!last) {
		conv.lastMessage = '开始聊天吧'
		conv.time = ''
		return
	}
	conv.lastMessage = conversationPreviewOf(conv, last)
	if (recalcTime) conv.time = latestMessageTimeOf(list)
}

/** 删除一条消息，复用批量删除的预览与会话时间处理 */
export function removeMessage(convId: string, msgId: string) {
	removeMessages(convId, [msgId])
}

/** 撤回自己的消息：原位替换为系统提示，并同步会话列表预览与时间 */
export function revokeMessage(convId: string, msgId: string) {
	const list = getMessages(convId)
	const index = list.findIndex((msg) => msg.id === msgId)
	if (index < 0 || list[index].senderId !== 'me') return false
	removeMessage(convId, msgId)
	const time = nowTime()
	list.splice(Math.min(index, list.length), 0, {
		id: `msg-sys-${Date.now()}`,
		convId,
		senderId: 'system',
		type: 'system',
		text: '你撤回了一条消息',
		time,
	})
	const conv = findConversation(convId)
	if (conv) {
		conv.lastMessage = '你撤回了一条消息'
		conv.time = time
		conv.unread = 0
	}
	return true
}

/** 批量删除消息，返回实际删除的条数 */
export function removeMessages(convId: string, msgIds: string[]) {
	const list = getMessages(convId)
	const ids = new Set(msgIds)
	const conv = findConversation(convId)
	const before = list.length
	const removedMessages: QQMessage[] = []
	for (let i = list.length - 1; i >= 0; i--) {
		if (ids.has(list[i].id)) {
			removedMessages.push(list[i])
			list.splice(i, 1)
		}
	}
	const removed = before - list.length
	if (removed > 0) {
		// 只有删掉当前会话时间对应的消息才重算时间；删中间旧消息时保留原会话时间，
		// 兼容“会话时间比已加载消息更新”的演示数据。
		const affectedTime = !!conv && removedMessages.some((msg) => msg.time === conv.time)
		syncConversationPreview(convId, affectedTime)
	}
	return removed
}

/** 统计失效分享卡片：传入会话只算当前会话，不传则统计全部会话 */
export function deletedChatCardCount(convId?: string) {
	if (convId) {
		return getMessages(convId).filter((msg) => msg.type === 'group-card' && msg.card?.deleted).length
	}
	return Object.values(qqStore.messages).reduce(
		(total, list) =>
			total + list.filter((msg) => msg.type === 'group-card' && msg.card?.deleted).length,
		0
	)
}

/** 清理失效分享卡片（说说 / 相册 / 照片）：传入会话只清当前会话，不传则清理全部会话 */
export function clearDeletedChatCards(convId?: string) {
	const scopes: [string, QQMessage[]][] = convId
		? [[convId, getMessages(convId)]]
		: Object.entries(qqStore.messages)
	let removed = 0
	for (const [scopeId, list] of scopes) {
		const ids = list
			.filter((msg) => msg.type === 'group-card' && msg.card?.deleted)
			.map((msg) => msg.id)
		if (ids.length) removed += removeMessages(scopeId, ids)
	}
	return removed
}

/**
 * 把多条消息转发到另一个会话。
 * 转发后以“我”的身份出现在目标会话，引用关系和 @ 状态不带走。
 */
export function forwardMessages(sourceConvId: string, msgIds: string[], targetConvId: string) {
	const sourceList = getMessages(sourceConvId)
	const targetConv = findConversation(targetConvId)
	const ids = new Set(msgIds)
	const selected = sourceList.filter((msg) => ids.has(msg.id) && msg.type !== 'system')
	for (const msg of selected) {
		const copy: QQMessage = {
			...msg,
			id: uid('msg'),
			convId: targetConvId,
			senderId: 'me',
			senderName: undefined,
			mentionsMe: false,
			quote: undefined,
			time: nowTime(),
		}
		if (msg.payment) {
			copy.payment = {
				...msg.payment,
				status: 'pending',
				toId: targetConv?.type === 'single' ? targetConv.targetId : undefined,
			}
		}
		appendMessage(targetConvId, copy)
	}
	return selected.length
}

/** 合并转发卡里的单条消息快照：只保留展示所需字段，避免把 @、引用和支付状态带过去 */
function mergeItemOf(msg: QQMessage): QQMergeItem {
	const senderName = msg.senderId === 'me' ? '我' : msg.senderName || findUser(msg.senderId).name
	let preview = previewOf(msg)
	if (msg.type === 'file') {
		preview = `[文件] ${msg.text || ''}${msg.file?.size ? ` · ${msg.file.size}` : ''}`.trim()
	}
	return {
		senderId: msg.senderId,
		senderName,
		type: msg.type,
		text: msg.type === 'text' ? msg.text : undefined,
		image: msg.image,
		preview,
		time: msg.time,
	}
}

/**
 * 把多条消息合并成一张「聊天记录」卡，并分别发到多个会话。
 * 每个目标各收到一张同样的卡，点开可查看合并前的消息快照。
 */
export function forwardMergedMessages(
	sourceConvId: string,
	msgIds: string[],
	targetConvIds: string[]
) {
	const sourceList = getMessages(sourceConvId)
	const ids = new Set(msgIds)
	const selected = sourceList.filter((msg) => ids.has(msg.id) && msg.type !== 'system')
	const targets = [...new Set(targetConvIds)].filter((id) => findConversation(id))
	if (!selected.length || !targets.length) return 0
	const mergeItems = selected.map(mergeItemOf)
	const sourceName = findConversation(sourceConvId)?.name || '聊天'
	for (const targetConvId of targets) {
		appendMessage(targetConvId, {
			id: uid('msg'),
			convId: targetConvId,
			senderId: 'me',
			type: 'group-card',
			card: {
				kind: 'merge',
				refId: uid('merge'),
				title: '聊天记录',
				sub: `${mergeItems.length} 条消息 · 来自「${sourceName}」`,
				badge: '合并转发',
				mergeSource: sourceName,
				mergeItems,
			},
			time: nowTime(),
		})
	}
	return mergeItems.length
}

/** 我发送文字消息 */
export function sendText(convId: string, text: string) {
	const content = text.trim()
	if (!content) return null
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'text',
		text: content,
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 对方发来文字消息（mentionsMe 用于群聊 @ 提醒） */
export function receiveText(convId: string, senderId: string, text: string, mentionsMe = false) {
	const user = findUser(senderId)
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId,
		senderName: user.name,
		type: 'text',
		text,
		time: nowTime(),
	}
	if (mentionsMe) msg.mentionsMe = true
	return appendMessage(convId, msg)
}

/** 金额保留两位小数，避免浮点误差累积 */
function roundMoney(value: number) {
	return Math.round((Number(value) || 0) * 100) / 100
}

/** 追加一条钱包账单 */
export function addWalletBill(
	amount: number,
	direction: 'income' | 'expense',
	title: string,
	type: QQWalletBillType,
	subtitle?: string
): QQWalletBill {
	const bill: QQWalletBill = {
		id: uid('wallet-bill'),
		type,
		title,
		subtitle,
		amount: roundMoney(Math.abs(amount)),
		direction,
		day: '今天',
		time: nowTime(),
		serial: `QQW${String(Date.now()).slice(-12)}`,
	}
	qqStore.wallet.bills.unshift(bill)
	return bill
}

/** 钱包是否够付 */
export function walletCanAfford(amount: number) {
	return roundMoney(amount) > 0 && roundMoney(amount) <= qqStore.wallet.balance + 0.0001
}

/** 钱包支出：成功时扣余额并写一条支出账单 */
export function walletSpend(amount: number, title: string, type: QQWalletBillType, subtitle?: string) {
	const value = roundMoney(amount)
	if (!walletCanAfford(value)) return false
	qqStore.wallet.balance = roundMoney(qqStore.wallet.balance - value)
	addWalletBill(value, 'expense', title, type, subtitle)
	return true
}

/** 钱包入账：增加余额并写一条收入账单 */
export function walletReceive(amount: number, title: string, type: QQWalletBillType, subtitle?: string) {
	const value = roundMoney(amount)
	if (value <= 0) return false
	qqStore.wallet.balance = roundMoney(qqStore.wallet.balance + value)
	addWalletBill(value, 'income', title, type, subtitle)
	return true
}

/** 充值到零钱（演示走微信支付） */
export function rechargeWallet(amount: number) {
	return walletReceive(amount, '充值到账', 'recharge', '微信支付（演示）')
}

/** 提现到演示银行卡 */
export function withdrawWallet(amount: number) {
	return walletSpend(amount, '提现到银行卡', 'withdraw', '招商银行储蓄卡（8888）')
}

/** 我发一个红包 */
export function sendRedPacket(convId: string, amount: number, note: string) {
	const value = roundMoney(Math.max(0.01, Number(amount) || 0))
	const conv = findConversation(convId)
	if (!walletSpend(value, `发红包 · ${conv?.name || '群聊'}`, 'redpacket', note.trim() || '恭喜发财，大吉大利')) {
		return null
	}
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'redpacket',
		text: note,
		payment: {
			amount: value,
			note: note.trim() || '恭喜发财，大吉大利',
			status: 'pending',
		},
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 我发一笔转账（仅单聊） */
export function sendTransfer(convId: string, amount: number, note: string) {
	const value = roundMoney(Math.max(0.01, Number(amount) || 0))
	const conv = findConversation(convId)
	const target = conv?.type === 'single' ? findUser(conv.targetId) : null
	if (!walletSpend(value, `转账给${target?.name || '好友'}`, 'transfer', note.trim() || '转账')) {
		return null
	}
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'transfer',
		text: note,
		payment: {
			amount: value,
			note: note.trim() || '转账',
			status: 'pending',
			toId: conv?.type === 'single' ? conv.targetId : undefined,
		},
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 我发一条视频消息（本地演示，仅封面 + 模拟播放） */
export function sendVideoMessage(convId: string, cover: string, duration: number, label = '', src = '') {
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'video',
		video: cover,
		image: cover,
		duration,
		videoSrc: src || undefined,
		text: label,
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 我发一条位置消息（本地演示，不接真实地图） */
export function sendLocationMessage(convId: string, location: QQLocationInfo) {
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'location',
		text: location.name,
		location,
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 我发一张好友名片 */
export function sendContactCard(convId: string, user: QQUser) {
	const snapshot: QQUser = {
		...user,
		tags: user.tags ? [...user.tags] : undefined,
	}
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'contact',
		text: snapshot.remark || snapshot.name,
		contactCard: snapshot,
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 点开别人发来的红包 / 转账，标记为已领取并存入零钱 */
export function receivePayment(convId: string, msgId: string) {
	const msg = (qqStore.messages[convId] || []).find((item) => item.id === msgId)
	if (!msg || !msg.payment || msg.senderId === 'me') return false
	if (msg.payment.status === 'received') return false
	msg.payment.status = 'received'
	const sender = findUser(msg.senderId)
	const amount = roundMoney(msg.payment.amount)
	if (msg.type === 'redpacket') {
		walletReceive(amount, `收到${sender.name}的红包`, 'redpacket', `来自${sender.name}`)
	} else {
		walletReceive(amount, `收到${sender.name}的转账`, 'transfer', msg.payment.note || '转账')
	}
	return true
}

/** 把群待办 / 群投票 / 群签到以卡片消息发到群聊 */
export function sendGroupCard(convId: string, card: QQGroupCard) {
	const msg: QQMessage = {
		id: uid('msg'),
		convId,
		senderId: 'me',
		type: 'group-card',
		card,
		time: nowTime(),
	}
	return appendMessage(convId, msg)
}

/** 置顶 / 取消置顶 */
export function togglePin(convId: string) {
	const conv = findConversation(convId)
	if (conv) conv.pinned = !conv.pinned
}

/** 免打扰开关 */
export function toggleMute(convId: string) {
	const conv = findConversation(convId)
	if (conv) conv.muted = !conv.muted
}

/** 清空一个会话的聊天记录，保留会话本身并留下一条系统提示 */
export function clearConversationMessages(convId: string) {
	const list = ensureMessages(convId)
	const removed = list.length
	const time = nowTime()
	list.splice(0, list.length)
	list.push({
		id: `clear-${Date.now()}`,
		convId,
		senderId: 'system',
		type: 'system',
		text: '你清空了聊天记录',
		time,
	})
	const conv = findConversation(convId)
	if (conv) {
		conv.unread = 0
		conv.time = time
		delete conv.draft
		delete conv.draftTime
		syncConversationPreview(convId)
	}
	return removed
}

/** 删除会话，同时清掉该会话的消息桶，避免快照长期保留无法再进入的历史 */
/** 退出群聊：保留会话与历史消息，标记为只读 */
export function leaveGroup(convId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group' || conv.left) return false
	conv.left = true
	conv.unread = 0
	// 自己不再是群成员，人数与名册补位同步减一
	if (conv.members && conv.members > 1) conv.members -= 1
	const time = nowTime()
	ensureMessages(convId).push({
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text: '你已退出该群聊',
		time,
	})
	conv.lastMessage = '你已退出该群聊，仅可查看历史消息'
	conv.time = time
	return true
}

/** 重新加入刚退出的群：人数补回，输入与互动恢复 */
export function rejoinGroup(convId: string) {
	const conv = findConversation(convId)
	if (!conv || conv.type !== 'group' || !conv.left) return false
	conv.left = false
	conv.members = (conv.members || 0) + 1
	const time = nowTime()
	ensureMessages(convId).push({
		id: uid('msg'),
		convId,
		senderId: 'system',
		type: 'system',
		text: '你已重新加入该群聊',
		time,
	})
	conv.lastMessage = '你已重新加入该群聊'
	conv.time = time
	return true
}

/** 群是否处于「已退出」只读态：历史可看，但不能再产生任何写操作 */
export function groupIsReadOnly(convId: string) {
	const conv = findConversation(convId)
	return !!conv?.left
}

export function removeConversation(convId: string) {
	const index = qqStore.conversations.findIndex((c) => c.id === convId)
	const removed = index > -1 ? qqStore.conversations[index] : undefined
	if (index > -1) qqStore.conversations.splice(index, 1)
	delete qqStore.messages[convId]
	// 群会话删除 / 退出后清掉该群的配置、文件、签到、待办、投票和相册缓存
	if (removed?.type === 'group') clearGroupCaches(convId)
	// 会话被删除后同步清掉待定位焦点，避免旧链接回跳或重建会话时仍高亮旧消息
	if (qqStore.focusConvId === convId) {
		qqStore.focusConvId = ''
		qqStore.focusMessageId = ''
	}
}

/** 退出或删除群聊后清理按 convId 保存的群维度缓存 */
function clearGroupCaches(convId: string) {
	delete qqStore.groupMeta[convId]
	delete qqStore.groupFiles[convId]
	delete qqStore.groupCheckins[convId]
	qqStore.groupTodos = qqStore.groupTodos.filter((todo) => todo.convId !== convId)
	qqStore.groupVotes = qqStore.groupVotes.filter((vote) => vote.convId !== convId)
	qqStore.groupAlbums = qqStore.groupAlbums.filter((album) => album.convId !== convId)
}

/** 更新当前登录用户的个人资料（演示环境只改本地 store，并随快照持久化） */
export function updateProfile(patch: Partial<Pick<QQUser, 'name' | 'signature' | 'region' | 'avatarFrom' | 'avatarTo' | 'gender'>>) {
	const user = qqStore.user
	if (typeof patch.name === 'string') {
		const name = patch.name.trim().slice(0, 12)
		if (name) user.name = name
	}
	if (typeof patch.signature === 'string') user.signature = patch.signature.trim().slice(0, 40)
	if (typeof patch.region === 'string') {
		const region = patch.region.trim().slice(0, 20)
		if (region) user.region = region
	}
	if (typeof patch.avatarFrom === 'string') user.avatarFrom = patch.avatarFrom
	if (typeof patch.avatarTo === 'string') user.avatarTo = patch.avatarTo
	if (patch.gender === 'male' || patch.gender === 'female') user.gender = patch.gender
	return user
}

/** 设置 / 清除好友备注，并同步单聊会话标题 */
export function updateContactRemark(userId: string, remark: string) {
	const user = qqStore.contacts.find((u) => u.id === userId)
	if (!user) return false
	const clean = remark.trim().slice(0, 20)
	if (clean) user.remark = clean
	else delete user.remark
	qqStore.conversations.forEach((conv) => {
		if (conv.type === 'single' && conv.targetId === userId) {
			conv.name = user.remark || user.name
		}
	})
	return true
}

/** 保存好友标签 */
export function updateContactTags(userId: string, tags: string[]) {
	const user = qqStore.contacts.find((u) => u.id === userId)
	if (!user) return false
	const clean = Array.from(
		new Set(tags.map((tag) => tag.trim().slice(0, 10)).filter(Boolean))
	).slice(0, 8)
	user.tags = clean
	return true
}

/** 删除好友：移除联系人关系和单聊会话，历史消息留在内存里 */
export function deleteFriend(userId: string) {
	const index = qqStore.contacts.findIndex((u) => u.id === userId)
	if (index < 0) return false
	qqStore.contacts.splice(index, 1)
	// 删除好友时同步移出所有好友分组，避免重新添加后静默回到旧分组
	for (const group of qqStore.contactGroups) {
		const memberIndex = group.memberIds.indexOf(userId)
		if (memberIndex > -1) group.memberIds.splice(memberIndex, 1)
	}
	const removedConvIds = qqStore.conversations
		.filter((conv) => conv.type === 'single' && conv.targetId === userId)
		.map((conv) => conv.id)
	qqStore.conversations = qqStore.conversations.filter(
		(conv) => !(conv.type === 'single' && conv.targetId === userId)
	)
	if (removedConvIds.includes(qqStore.focusConvId)) {
		qqStore.focusConvId = ''
		qqStore.focusMessageId = ''
	}
	return true
}

/** 和某个好友开启聊天（已有会话直接复用） */
export function openConversationWith(userId: string) {
	const exist = qqStore.conversations.find((c) => c.type === 'single' && c.targetId === userId)
	if (exist) return exist.id
	const user = findUser(userId)
	const time = nowTime()
	const welcome = '你们已经是好友了，开始聊天吧'
	const conv: QQConversation = {
		id: uid('c'),
		type: 'single',
		targetId: userId,
		name: user.remark || user.name,
		avatarFrom: user.avatarFrom,
		avatarTo: user.avatarTo,
		avatarText: user.avatarText,
		lastMessage: welcome,
		time,
		unread: 0,
		online: user.online,
	}
	qqStore.conversations.unshift(conv)
	qqStore.messages[conv.id] = [
		{
			id: uid('msg'),
			convId: conv.id,
			senderId: 'system',
			type: 'system',
			text: welcome,
			time,
		},
	]
	return conv.id
}

/** 创建群聊，返回新会话 id */
export function createGroup(memberIds: string[]) {
	const members = memberIds.map((id) => findUser(id)).filter(Boolean)
	if (!members.length) return null
	const name =
		members.length <= 2
			? members.map((m) => m.name).join('、')
			: `${members[0].name}、${members[1].name}等${members.length}人`
	const conv: QQConversation = {
		id: uid('g'),
		type: 'group',
		targetId: uid('group'),
		name,
		avatarFrom: '#4776e6',
		avatarTo: '#8e54e9',
		lastMessage: `你邀请 ${members.map((m) => m.name).join('、')} 加入了群聊`,
		time: nowTime(),
		unread: 0,
		members: members.length + 1,
	}
	qqStore.conversations.unshift(conv)
	qqStore.messages[conv.id] = [
		{
			id: uid('msg'),
			convId: conv.id,
			senderId: 'system',
			type: 'system',
			text: `你邀请 ${members.map((m) => m.name).join('、')} 加入了群聊`,
			time: nowTime(),
		},
	]
	return conv.id
}

/** 把一个人加入好友并生成会话；重复调用会复用已有会话 */
function startFriendConversation(user: QQUser) {
	if (user.id === 'me') return null
	if (!qqStore.contacts.some((c) => c.id === user.id)) {
		qqStore.contacts.push({ ...user })
	}
	const contact = qqStore.contacts.find((c) => c.id === user.id)
	if (contact) knownUsers.set(user.id, contact)
	const pending = qqStore.friendRequests.find((r) => r.user.id === user.id && r.status === 'pending')
	if (pending) pending.status = 'accepted'
	const convId = openConversationWith(user.id)
	const text = '你们已经是好友了，开始聊天吧'
	const list = ensureMessages(convId)
	if (!list.some((item) => item.type === 'system' && item.text === text)) {
		list.push({
			id: uid('msg'),
			convId,
			senderId: 'system',
			type: 'system',
			text,
			time: nowTime(),
		})
	}
	const conv = findConversation(convId)
	if (conv) {
		conv.lastMessage = text
		conv.time = nowTime()
	}
	return convId
}

/** 从资料页直接加好友（演示为“申请已通过”） */
export function addFriend(userId: string) {
	if (!userId || userId === 'me') return null
	const user = findUser(userId)
	if (user.id !== userId) return null
	return startFriendConversation(user)
}

/** 同意好友申请：加入联系人列表，并生成一条会话 */
export function acceptFriendRequest(requestId: string) {
	const request = qqStore.friendRequests.find((r) => r.id === requestId)
	if (!request || request.status !== 'pending') return null
	request.status = 'accepted'
	return startFriendConversation(request.user)
}

/** 拒绝好友申请 */
export function rejectFriendRequest(requestId: string) {
	const request = qqStore.friendRequests.find((r) => r.id === requestId)
	if (!request || request.status !== 'pending') return
	request.status = 'rejected'
}

/** 点赞 / 取消点赞 */
export function toggleLike(momentId: string) {
	const moment = qqStore.moments.find((m) => m.id === momentId)
	if (!moment) return
	moment.liked = !moment.liked
	moment.likes += moment.liked ? 1 : -1
}

/** 评论动态；replyToId 有值时作为一级回复挂在指定评论下 */
export function addComment(momentId: string, content: string, replyToId = '') {
	const moment = qqStore.moments.find((m) => m.id === momentId)
	const text = content.trim()
	if (!moment || !text) return
	moment.comments.push({
		id: uid('mc'),
		userId: 'me',
		content: text,
		time: '刚刚',
		replyToId: replyToId || undefined,
	})
}

/** 删除评论；删除父评论时一并移除它的一级回复 */
export function removeComment(momentId: string, commentId: string) {
	const moment = qqStore.moments.find((m) => m.id === momentId)
	if (!moment) return
	const target = moment.comments.find((comment) => comment.id === commentId)
	if (!target) return
	moment.comments = moment.comments.filter(
		(comment) => comment.id !== commentId && comment.replyToId !== commentId
	)
}

/** 给某条说说评论点赞 / 取消点赞 */
export function toggleCommentLike(momentId: string, commentId: string) {
	const comment = qqStore.moments
		.find((moment) => moment.id === momentId)
		?.comments.find((item) => item.id === commentId)
	if (!comment) return
	comment.liked = !comment.liked
	comment.likes = Math.max(0, (comment.likes || 0) + (comment.liked ? 1 : -1))
}

/** 发布一条自己的动态 */
export function addMoment(
	content: string,
	images: string[] = [],
	location?: string,
	album?: { id: string; name: string },
	visibility: QQDynamicScope = qqStore.setting.dynamicScope,
) {
	const text = content.trim()
	if (!text && !images.length) return null
	const moment: QQMoment = {
		id: uid('m'),
		userId: 'me',
		content: text,
		images: [...images],
		location,
		albumId: album?.id,
		albumName: album?.name,
		visibility,
		time: '刚刚',
		likes: 0,
		liked: false,
		comments: [],
	}
	qqStore.moments.unshift(moment)
	return moment
}

/** 删除一条说说，返回是否删除成功 */
export function deleteMoment(momentId: string) {
	const index = qqStore.moments.findIndex((moment) => moment.id === momentId)
	if (index < 0) return false
	qqStore.moments.splice(index, 1)
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'moment' &&
				message.card.momentId === momentId
			) {
				message.card.deleted = true
				message.card.sub = '原说说已被作者删除'
				message.card.deletedHint = '原说说已被作者删除'
				touched.add(convId)
			}
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
	return true
}

/** 频道加入 / 退出 */
export function toggleChannel(channel: QQChannel) {
	channel.joined = !channel.joined
}

/** 某个频道的动态，置顶优先，其余保持发布顺序 */
export function channelPostsOf(channelId: string) {
	return qqStore.channelPosts.filter((post) => post.channelId === channelId).sort((a, b) => Number(b.pinned) - Number(a.pinned))
}

export function channelPostOf(postId: string) {
	return qqStore.channelPosts.find((post) => post.id === postId)
}

/** 点赞 / 取消点赞频道动态 */
export function toggleChannelPostLike(post: QQChannelPost) {
	post.liked = !post.liked
	post.likes += post.liked ? 1 : -1
	if (post.likes < 0) post.likes = 0
}

/** 我在频道动态下发表评论 */
export function addChannelComment(postId: string, content: string) {
	const post = channelPostOf(postId)
	const text = content.trim()
	if (!post || !text) return null
	const comment = {
		id: uid('ch-comment'),
		userId: 'me',
		name: qqStore.user.name,
		content: text,
		time: nowTime(),
	}
	post.comments.push(comment)
	return comment
}

/** 在频道里发布一条动态（不选图片时按纯文字发布） */
export function publishChannelPost(channelId: string, content: string, images: string[] = []) {
	const text = content.trim()
	if (!text && !images.length) return null
	const post: QQChannelPost = {
		id: uid('ch-post'),
		channelId,
		authorId: 'me',
		authorName: qqStore.user.name,
		authorFrom: qqStore.user.avatarFrom,
		authorTo: qqStore.user.avatarTo,
		content: text || '分享了一张图片',
		images: [...images],
		time: nowTime(),
		likes: 0,
		liked: false,
		comments: [],
	}
	qqStore.channelPosts.unshift(post)
	return post
}

/** 频道动态卡片跟随正文 / 标签变化，删除后统一置灰 */
function syncChannelPostChatCards(post: QQChannelPost, removed = false) {
	const channel = qqStore.channels.find((item) => item.id === post.channelId)
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'channel' &&
				message.card.refId === post.id
			) {
				if (removed) {
					message.card.deleted = true
					message.card.sub = '原频道动态已删除'
					message.card.deletedSub = '原频道动态已删除'
					message.card.deletedBadge = '频道 · 已删除'
					message.card.deletedHint = '原频道动态已删除'
				} else if (!message.card.deleted) {
					message.card.title = channel?.name || '频道动态'
					message.card.sub = post.content.length > 42 ? `${post.content.slice(0, 42)}…` : post.content
					message.card.badge = post.tag
				}
				message.text = `[频道] ${message.card.title}`
				touched.add(convId)
			}
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

/** 编辑自己发布的频道动态，只改正文与配图 */
export function updateChannelPost(postId: string, content: string, images: string[]) {
	const post = channelPostOf(postId)
	const text = content.trim()
	if (!post || (!text && !images.length)) return null
	post.content = text || '分享了一张图片'
	post.images = [...images]
	post.edited = true
	syncChannelPostChatCards(post)
	return post
}

/** 删除一条频道动态 */
export function removeChannelPost(postId: string) {
	const index = qqStore.channelPosts.findIndex((post) => post.id === postId)
	if (index === -1) return false
	const post = qqStore.channelPosts[index]
	qqStore.channelPosts.splice(index, 1)
	syncChannelPostChatCards(post, true)
	return true
}

/** 把频道动态分享成一张聊天卡片 */
export function shareChannelPostToChat(post: QQChannelPost, convId: string) {
	const channel = qqStore.channels.find((item) => item.id === post.channelId)
	const card: QQGroupCard = {
		kind: 'channel',
		refId: post.id,
		channelId: post.channelId,
		title: channel?.name || '频道动态',
		sub: post.content.length > 42 ? `${post.content.slice(0, 42)}…` : post.content,
		badge: post.tag,
	}
	return appendMessage(convId, {
		id: uid('msg-channel'),
		convId,
		senderId: 'me',
		type: 'group-card',
		text: `[频道] ${card.title}`,
		card,
		time: nowTime(),
	})
}

/** 按 id 找到公众号 */
export function officialAccountOf(accountId: string): QQOfficialAccount | undefined {
	return qqStore.officialAccounts.find((account) => account.id === accountId)
}

/** 按 id 找到公众号文章 */
export function officialArticleOf(articleId: string): QQOfficialArticle | undefined {
	for (const account of qqStore.officialAccounts) {
		const article = account.articles.find((item) => item.id === articleId)
		if (article) return article
	}
	return undefined
}

/** 打开文章时标为已读，联系人角标会同步减少 */
export function markOfficialArticleRead(articleId: string) {
	const article = officialArticleOf(articleId)
	if (!article || article.read) return false
	article.read = true
	return true
}

/** 把公众号文章分享成一张聊天卡片 */
export function shareOfficialArticleToChat(article: QQOfficialArticle, convId: string) {
	const account = officialAccountOf(article.accountId)
	const card: QQGroupCard = {
		kind: 'article',
		refId: article.id,
		officialId: article.accountId,
		title: article.title,
		sub: `${account?.name || '公众号'} · ${article.summary}`,
	}
	return appendMessage(convId, {
		id: uid('msg-article'),
		convId,
		senderId: 'me',
		type: 'group-card',
		text: `[公众号文章] ${article.title}`,
		card,
		time: nowTime(),
	})
}

/** 相册删除后，把聊天里这本相册的整本卡片与照片卡片一起置灰 */
export function markZoneAlbumChatCardsDeleted(ownerId: string, album: QQZoneAlbum) {
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type !== 'group-card' ||
				message.card?.kind !== 'album' ||
				message.card.albumId !== album.id ||
				message.card.albumOwnerId !== ownerId ||
				message.card.deleted
			) {
				continue
			}
			message.card.deleted = true
			message.card.sub = message.card.refId ? '所属相册已被作者删除' : '原相册已被作者删除'
			message.card.deletedSub = message.card.sub
			message.card.deletedBadge = '空间相册 · 已删除'
			message.card.deletedHint = '原相册已删除'
			message.text = `[空间相册] ${message.card.title}`
			touched.add(convId)
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

/** 删除一张或多张照片后，把对应的单张照片卡片置灰 */
export function markZonePhotoChatCardsDeleted(
	ownerId: string,
	albumId: string,
	photos: QQZonePhoto[]
) {
	const ids = new Set(photos.map((photo) => photo.id))
	if (!ids.size) return
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type !== 'group-card' ||
				message.card?.kind !== 'album' ||
				message.card.albumId !== albumId ||
				message.card.albumOwnerId !== ownerId ||
				!message.card.refId ||
				!ids.has(message.card.refId) ||
				message.card.deleted
			) {
				continue
			}
			message.card.deleted = true
			message.card.sub = '原照片已被作者删除'
			message.card.deletedSub = '原照片已被作者删除'
			message.card.deletedBadge = '空间相册 · 已删除'
			message.card.deletedHint = '原照片已删除'
			message.text = `[空间相册] ${message.card.title}`
			touched.add(convId)
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

/** 照片在相册之间移动后，把单张照片卡片改指到目标相册 */
export function relocateZonePhotoChatCards(
	ownerId: string,
	fromAlbum: QQZoneAlbum,
	toAlbum: QQZoneAlbum,
	photos: QQZonePhoto[]
) {
	const moved = new Map(photos.map((photo) => [photo.id, photo]))
	if (!moved.size) return
	const owner = findUser(ownerId)
	const ownerLabel = ownerId === 'me' ? '我' : owner.name
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type !== 'group-card' ||
				message.card?.kind !== 'album' ||
				message.card.albumId !== fromAlbum.id ||
				message.card.albumOwnerId !== ownerId ||
				!message.card.refId ||
				message.card.deleted
			) {
				continue
			}
			const photo = moved.get(message.card.refId)
			if (!photo) continue
			if (!message.card.originAlbumId) message.card.originAlbumId = fromAlbum.id
			if (!message.card.originAlbumName) message.card.originAlbumName = fromAlbum.name
			message.card.albumId = toAlbum.id
			message.card.title = photo.caption?.trim() || '相册照片'
			message.card.sub = `${ownerLabel} · ${toAlbum.name}`
			message.card.photoUrl = photo.url
			message.text = `[空间相册] ${message.card.title}`
			touched.add(convId)
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

/** 相册改名、封面或照片数量变化后，同步聊天里的整本相册卡片与照片卡片 */
export function syncZoneAlbumChatCards(ownerId: string, album: QQZoneAlbum) {
	const owner = findUser(ownerId)
	const ownerLabel = ownerId === 'me' ? '我' : owner.name
	const cover = zoneAlbumCover(album)
	const touched = new Set<string>()
	// 来源相册改名后，照片卡要在相册仍可查时把最终名称记下来，
	// 否则来源相册之后被删除，只读来源行会继续显示改名前的旧名字。
	for (const messages of Object.values(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type === 'group-card' &&
				message.card?.kind === 'album' &&
				message.card.albumOwnerId === ownerId &&
				message.card.originAlbumId === album.id
			) {
				message.card.originAlbumName = album.name
			}
		}
	}
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type !== 'group-card' ||
				message.card?.kind !== 'album' ||
				message.card.albumId !== album.id ||
				message.card.albumOwnerId !== ownerId ||
				message.card.deleted
			) {
				continue
			}
			if (message.card.refId) {
				const photo = album.photos.find((item) => item.id === message.card?.refId)
				if (!photo) continue
				message.card.title = photo.caption?.trim() || '相册照片'
				message.card.sub = `${ownerLabel} · ${album.name}`
				message.card.photoUrl = photo.url
			} else {
				message.card.title = album.name
				message.card.sub = `${ownerLabel} · 空间相册 · ${album.photos.length} 张`
				message.card.photoUrl = cover
				const desc = album.description?.trim()
				if (desc) message.card.desc = desc
				else delete message.card.desc
			}
			message.text = `[空间相册] ${message.card.title}`
			touched.add(convId)
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

/** 把一张空间相册照片分享成聊天卡片，点开回到对应相册照片 */
export function shareZonePhotoToChat(
	ownerId: string,
	album: QQZoneAlbum,
	photo: QQZonePhoto,
	convId: string
) {
	const owner = findUser(ownerId)
	const card: QQGroupCard = {
		kind: 'album',
		refId: photo.id,
		title: photo.caption?.trim() || '相册照片',
		sub: `${ownerId === 'me' ? '我' : owner.name} · ${album.name}`,
		albumId: album.id,
		albumOwnerId: ownerId,
		photoUrl: photo.url,
		originAlbumId: album.id,
		originAlbumName: album.name,
	}
	return appendMessage(convId, {
		id: uid('msg-album'),
		convId,
		senderId: 'me',
		type: 'group-card',
		text: `[空间相册] ${card.title}`,
		card,
		time: nowTime(),
	})
}

/** 把整本空间相册分享成聊天卡片，点开回到相册照片墙 */
export function shareZoneAlbumToChat(ownerId: string, album: QQZoneAlbum, convId: string) {
	if (!album.photos.length) return null
	const owner = findUser(ownerId)
	const cover = zoneAlbumCover(album)
	const card: QQGroupCard = {
		kind: 'album',
		refId: '',
		title: album.name,
		sub: `${ownerId === 'me' ? '我' : owner.name} · 空间相册 · ${album.photos.length} 张`,
		albumId: album.id,
		albumOwnerId: ownerId,
		photoUrl: cover,
		desc: album.description?.trim() || undefined,
	}
	return appendMessage(convId, {
		id: uid('msg-album'),
		convId,
		senderId: 'me',
		type: 'group-card',
		text: `[空间相册] ${card.title}`,
		card,
		time: nowTime(),
	})
}

/** 说说卡片标题：无正文时用配图兜底 */
export function momentCardTitle(moment: QQMoment) {
	return moment.content.trim() || '分享了一张照片'
}

/** 说说卡片副标题：作者、时间与编辑标记；相册来源改用卡片内的来源胶囊 */
export function momentCardSub(moment: QQMoment) {
	const author = findUser(moment.userId)
	const parts = [moment.userId === 'me' ? '我' : author.name, moment.time]
	if (moment.edited) parts.push('已编辑')
	return parts.join(' · ')
}

/** 编辑说说后，把已转发到各会话的卡片同步为最新正文、首图与相册来源 */
export function syncMomentChatCards(moment: QQMoment) {
	const title = momentCardTitle(moment)
	const sub = momentCardSub(moment)
	const photoUrl = moment.images[0] || ''
	const touched = new Set<string>()
	for (const [convId, messages] of Object.entries(qqStore.messages)) {
		for (const message of messages) {
			if (
				message.type !== 'group-card' ||
				message.card?.kind !== 'moment' ||
				message.card.momentId !== moment.id ||
				message.card.deleted
			) {
				continue
			}
			message.card.title = title
			message.card.sub = sub
			message.card.photoUrl = photoUrl
			if (moment.albumId && moment.albumName) {
				message.card.albumId = moment.albumId
				message.card.albumOwnerId = moment.userId
				message.card.albumName = moment.albumName
				if (moment.albumDeleted) message.card.albumDeleted = true
				else delete message.card.albumDeleted
			} else {
				delete message.card.albumId
				delete message.card.albumOwnerId
				delete message.card.albumName
				delete message.card.albumDeleted
			}
			message.text = `[说说] ${title}`
			touched.add(convId)
		}
	}
	for (const convId of touched) syncConversationPreview(convId)
}

/** 把一条说说分享成聊天卡片，点开回到说说详情 */
export function shareMomentToChat(moment: QQMoment, convId: string) {
	if (moment.visibility === 'self') return null
	const title = momentCardTitle(moment)
	const card: QQGroupCard = {
		kind: 'moment',
		refId: moment.id,
		title,
		sub: momentCardSub(moment),
		momentId: moment.id,
		momentOwnerId: moment.userId,
		photoUrl: moment.images[0] || '',
	}
	if (moment.albumId && moment.albumName) {
		card.albumId = moment.albumId
		card.albumOwnerId = moment.userId
		card.albumName = moment.albumName
		if (moment.albumDeleted) card.albumDeleted = true
	}
	return appendMessage(convId, {
		id: uid('msg-moment'),
		convId,
		senderId: 'me',
		type: 'group-card',
		text: `[说说] ${title}`,
		card,
		time: nowTime(),
	})
}

/** 创建一个演示频道，加入并置顶展示 */
export function createChannel(name: string, desc: string) {	const channel: QQChannel = {
		id: uid('ch'),
		name: name.trim() || '我的频道',
		desc: desc.trim() || '记录值得分享的日常。',
		members: '1',
		emoji: '✨',
		from: '#5b8def',
		to: '#7c5cff',
		joined: true,
		tags: ['新频道'],
	}
	qqStore.channels.unshift(channel)
	return channel
}

export function momentsOfUser(userId: string, viewerId = 'me'): QQMoment[] {
	return qqStore.moments.filter(
		(m) => m.userId === userId && (m.visibility !== 'self' || viewerId === userId)
	)
}

export function momentVisibilityLabel(visibility?: QQDynamicScope) {
	if (visibility === 'self') return '仅自己可见'
	if (visibility === 'friend') return '好友可见'
	return '公开'
}

/** 修改单条说说的可见范围，返回是否更新成功 */
export function setMomentVisibility(momentId: string, visibility: QQDynamicScope) {
	const moment = qqStore.moments.find((item) => item.id === momentId)
	if (!moment) return false
	moment.visibility = visibility
	return true
}

/** 编辑本人说说的文字 / 配图 / 位置，互动数据保持不变 */
export function editMoment(
	momentId: string,
	content: string,
	images: string[],
	location?: string,
) {
	const moment = qqStore.moments.find((item) => item.id === momentId)
	if (!moment || moment.userId !== 'me') return false
	const text = content.trim()
	const nextImages = images.slice(0, 4)
	if (!text && !nextImages.length) return false
	const imagesChanged =
		nextImages.length !== moment.images.length ||
		nextImages.some((image, index) => image !== moment.images[index])
	moment.content = text
	moment.images = nextImages
	if (imagesChanged) {
		delete moment.albumId
		delete moment.albumName
		delete moment.albumDeleted
	}
	if (location?.trim()) moment.location = location.trim()
	else delete moment.location
	moment.edited = true
	syncMomentChatCards(moment)
	return true
}

/* ---------------- QQ 空间访客与留言板 ---------------- */

const visibleZoneVisitors = computed(() =>
	qqStore.zoneVisitors.filter((visitor) => visitor.userId === 'me' || isContact(visitor.userId))
)

export const zoneVisitorTotal = computed(() => zoneVisitorBaseTotal + visibleZoneVisitors.value.length)

/** 某个空间展示的总访客数：本人用真实演示数据，好友空间用 QQ 号生成稳定的演示数值 */
export function zoneVisitorTotalOf(userId: string) {
	if (userId === 'me') return zoneVisitorTotal.value
	const user = findUser(userId)
	const seed = (user.qq || user.id).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)
	return 50 + (seed % 160)
}

export const todayVisitorCount = computed(
	() => visibleZoneVisitors.value.filter((visitor) => visitor.day === '今天').length
)

/* ---------------- QQ 空间相册 ---------------- */

/** 某个空间的相册列表，好友空间默认没有可管理相册 */
export function zoneAlbumsOf(userId: string): QQZoneAlbum[] {
	return qqStore.zoneAlbums[userId] || []
}

export function zoneAlbumById(userId: string, albumId: string) {
	return zoneAlbumsOf(userId).find((album) => album.id === albumId)
}

/** 按照片地址在某个空间的全部相册里查找当前位置 */
export function zoneAlbumPhotoByUrl(userId: string, url: string) {
	if (!url) return undefined
	for (const album of zoneAlbumsOf(userId)) {
		const photo = album.photos.find((item) => item.url === url)
		if (photo) return { album, photo }
	}
	return undefined
}

/** 按照片 ID 在某个空间的全部相册里查找当前位置 */
export function zoneAlbumPhotoById(userId: string, photoId: string) {
	if (!photoId) return undefined
	for (const album of zoneAlbumsOf(userId)) {
		const photo = album.photos.find((item) => item.id === photoId)
		if (photo) return { album, photo }
	}
	return undefined
}

/** 某个空间全部相册里的照片总数 */
export function zoneAlbumPhotoCount(userId: string) {
	return zoneAlbumsOf(userId).reduce((sum, album) => sum + album.photos.length, 0)
}

/** 相册封面：优先用指定封面，没有就取第一张照片 */
export function zoneAlbumCover(album: QQZoneAlbum): string {
	const cover = album.photos.find((photo) => photo.id === album.coverPhotoId)
	return cover?.url || album.photos[0]?.url || ''
}

/** 新建相册，空名称或重名时返回 null */
export function createZoneAlbum(userId: string, name: string, description = ''): QQZoneAlbum | null {
	const text = name.trim().slice(0, 12)
	if (!text) return null
	const list = qqStore.zoneAlbums[userId] || (qqStore.zoneAlbums[userId] = [])
	if (list.some((album) => album.name === text)) return null
	const album: QQZoneAlbum = {
		id: uid('za'),
		name: text,
		description: description.trim().slice(0, 30),
		createdDay: new Date().toISOString().slice(0, 10),
		photos: [],
	}
	list.unshift(album)
	return album
}

/** 相册名称或存续状态变化后，回写说说来源并同步已转发的说说卡片 */
function syncMomentAlbumSource(userId: string, album: QQZoneAlbum, deleted = false) {
	let touched = false
	for (const moment of qqStore.moments) {
		if (moment.userId !== userId || moment.albumId !== album.id) continue
		moment.albumName = album.name
		if (deleted) moment.albumDeleted = true
		else delete moment.albumDeleted
		syncMomentChatCards(moment)
		touched = true
	}
	return touched
}

/** 重命名相册，空名称或重名时返回 false */
export function renameZoneAlbum(userId: string, albumId: string, name: string) {
	const album = zoneAlbumById(userId, albumId)
	const text = name.trim().slice(0, 12)
	if (!album || !text) return false
	if (zoneAlbumsOf(userId).some((item) => item.id !== albumId && item.name === text)) return false
	album.name = text
	syncZoneAlbumChatCards(userId, album)
	syncMomentAlbumSource(userId, album)
	return true
}

/** 同时更新相册名称和描述，空名称或重名时返回 false */
export function updateZoneAlbumInfo(
	userId: string,
	albumId: string,
	name: string,
	description: string
) {
	const album = zoneAlbumById(userId, albumId)
	const text = name.trim().slice(0, 12)
	if (!album || !text) return false
	if (zoneAlbumsOf(userId).some((item) => item.id !== albumId && item.name === text)) return false
	album.name = text
	album.description = description.trim().slice(0, 30)
	syncZoneAlbumChatCards(userId, album)
	syncMomentAlbumSource(userId, album)
	return true
}

export function deleteZoneAlbum(userId: string, albumId: string) {
	const list = qqStore.zoneAlbums[userId]
	if (!list) return false
	const index = list.findIndex((album) => album.id === albumId)
	if (index < 0) return false
	const [album] = list.splice(index, 1)
	pruneZoneMoveUndo(userId, [], albumId)
	syncMomentAlbumSource(userId, album, true)
	markZoneAlbumChatCardsDeleted(userId, album)
	return true
}

/** 向相册添加演示照片，返回实际新增数量 */
export function addZonePhotos(userId: string, albumId: string, urls: string[]) {
	const album = zoneAlbumById(userId, albumId)
	if (!album) return 0
	const valid = urls.filter((url) => !!url)
	if (!valid.length) return 0
	const photos: QQZonePhoto[] = valid.map((url) => ({
		id: uid('zp'),
		url,
		caption: '刚刚添加的演示照片',
		day: '刚刚',
	}))
	album.photos.unshift(...photos)
	if (!album.coverPhotoId) album.coverPhotoId = photos[0].id
	syncZoneAlbumChatCards(userId, album)
	return photos.length
}

export function deleteZonePhoto(userId: string, albumId: string, photoId: string) {
	const album = zoneAlbumById(userId, albumId)
	if (!album) return false
	const index = album.photos.findIndex((photo) => photo.id === photoId)
	if (index < 0) return false
	const [photo] = album.photos.splice(index, 1)
	pruneZoneMoveUndo(userId, [photoId])
	if (album.coverPhotoId === photoId) album.coverPhotoId = album.photos[0]?.id
	markZonePhotoChatCardsDeleted(userId, albumId, [photo])
	syncZoneAlbumChatCards(userId, album)
	return true
}

/** 批量删除照片，返回实际删除数量；封面被删时落到剩余第一张 */
export function deleteZonePhotos(userId: string, albumId: string, photoIds: string[]) {
	const album = zoneAlbumById(userId, albumId)
	if (!album || !photoIds.length) return 0
	const ids = new Set(photoIds)
	const before = album.photos.length
	const removed = album.photos.filter((photo) => ids.has(photo.id))
	album.photos = album.photos.filter((photo) => !ids.has(photo.id))
	const after = album.photos.length
	if (before === after) return 0
	pruneZoneMoveUndo(userId, removed.map((photo) => photo.id))
	if (!album.photos.some((photo) => photo.id === album.coverPhotoId)) {
		album.coverPhotoId = album.photos[0]?.id
	}
	markZonePhotoChatCardsDeleted(userId, albumId, removed)
	syncZoneAlbumChatCards(userId, album)
	return before - after
}

export interface ZoneMoveUndoRecord {
	userId: string
	fromAlbumId: string
	toAlbumId: string
	photoIds: string[]
	fromPhotoIds: string[]
	toPhotoIds: string[]
	fromCoverPhotoId?: string
	toCoverPhotoId?: string
}

/**
 * 删除照片或相册后处理移动历史：只移除确实被这次删除影响的历史记录，
 * 避免删掉无关照片时把其他仍可撤销的移动一起作废。
 */
export function pruneZoneMoveUndo(userId?: string, removedPhotoIds: string[] = [], removedAlbumId = '') {
	const history = qqStore.zoneMoveHistory
	if (!history.length) return
	const ids = new Set(removedPhotoIds)
	const affected = history.some((undo) => {
		if (userId && undo.userId !== userId) return false
		if (removedAlbumId && (undo.fromAlbumId === removedAlbumId || undo.toAlbumId === removedAlbumId)) {
			return true
		}
		return undo.photoIds.some((id) => ids.has(id))
	})
	if (!affected) return
	if (userId) {
		qqStore.zoneMoveHistory = history.filter((undo) => {
			if (undo.userId !== userId) return true
			if (removedAlbumId && (undo.fromAlbumId === removedAlbumId || undo.toAlbumId === removedAlbumId)) {
				return false
			}
			return !undo.photoIds.some((id) => ids.has(id))
		})
	} else {
		qqStore.zoneMoveHistory = []
	}
}

function orderZonePhotos(photos: QQZonePhoto[], orderedIds: string[]) {
	const byId = new Map(photos.map((photo) => [photo.id, photo]))
	const ordered = orderedIds
		.map((id) => byId.get(id))
		.filter((photo): photo is QQZonePhoto => !!photo)
	const extras = photos.filter((photo) => !orderedIds.includes(photo.id))
	return [...ordered, ...extras]
}

/** 在空间内的相册之间移动照片，返回实际移动数量；照片的点赞和评论原样保留 */
export function moveZonePhotos(
	userId: string,
	fromAlbumId: string,
	toAlbumId: string,
	photoIds: string[],
	remember = true
): { moved: number; syncedMoments: number; keptMoments: number } {
	const empty = { moved: 0, syncedMoments: 0, keptMoments: 0 }
	if (fromAlbumId === toAlbumId || !photoIds.length) return empty
	const from = zoneAlbumById(userId, fromAlbumId)
	const to = zoneAlbumById(userId, toAlbumId)
	if (!from || !to) return empty
	const ids = new Set(photoIds)
	const moving = from.photos.filter((photo) => ids.has(photo.id))
	if (!moving.length) return empty
	if (remember) {
		qqStore.zoneMoveHistory.push({
			userId,
			fromAlbumId,
			toAlbumId,
			photoIds: moving.map((photo) => photo.id),
			fromPhotoIds: from.photos.map((photo) => photo.id),
			toPhotoIds: to.photos.map((photo) => photo.id),
			fromCoverPhotoId: from.coverPhotoId,
			toCoverPhotoId: to.coverPhotoId,
		})
		if (qqStore.zoneMoveHistory.length > 8) qqStore.zoneMoveHistory.shift()
	}
	from.photos = from.photos.filter((photo) => !ids.has(photo.id))
	if (!from.photos.some((photo) => photo.id === from.coverPhotoId)) {
		from.coverPhotoId = from.photos[0]?.id
	}
	to.photos.unshift(...moving)
	if (!to.photos.some((photo) => photo.id === to.coverPhotoId)) {
		to.coverPhotoId = moving[0].id
	}
	syncZoneAlbumChatCards(userId, from)
	syncZoneAlbumChatCards(userId, to)
	relocateZonePhotoChatCards(userId, from, to, moving)

	const movedUrls = new Set(moving.map((photo) => photo.url))
	const sourceUrls = new Set(from.photos.map((photo) => photo.url))
	const targetUrls = new Set(to.photos.map((photo) => photo.url))
	let syncedMoments = 0
	let keptMoments = 0
	for (const moment of qqStore.moments) {
		if (moment.userId !== userId || moment.albumId !== from.id) continue
		if (!moment.images.some((url) => movedUrls.has(url))) continue
		const allInTarget = moment.images.length > 0 && moment.images.every((url) => targetUrls.has(url))
		const anyInSource = moment.images.some((url) => sourceUrls.has(url))
		if (allInTarget && !anyInSource) {
			moment.albumId = to.id
			moment.albumName = to.name
			delete moment.albumDeleted
			syncMomentChatCards(moment)
			syncedMoments += 1
		} else {
			keptMoments += 1
		}
	}
	return { moved: moving.length, syncedMoments, keptMoments }
}

/**
 * 撤销最近一次相册移动：把照片移回原相册，并按移动前的快照恢复两本相册的照片顺序和封面。
 * 历史按时间顺序保存，每次撤销最近一步，可连续撤销直到历史清空。
 */
export function undoZonePhotoMove() {
	const history = qqStore.zoneMoveHistory
	const undo = history[history.length - 1]
	if (!undo) return null
	const from = zoneAlbumById(undo.userId, undo.fromAlbumId)
	const to = zoneAlbumById(undo.userId, undo.toAlbumId)
	const stillInTarget = !!to && undo.photoIds.every((id) => to.photos.some((photo) => photo.id === id))
	if (!from || !to || !stillInTarget) {
		qqStore.zoneMoveHistory = []
		return null
	}
	const result = moveZonePhotos(undo.userId, undo.toAlbumId, undo.fromAlbumId, undo.photoIds, false)
	if (!result.moved) {
		qqStore.zoneMoveHistory = []
		return null
	}
	from.photos = orderZonePhotos(from.photos, undo.fromPhotoIds)
	to.photos = orderZonePhotos(to.photos, undo.toPhotoIds)
	if (undo.fromCoverPhotoId && from.photos.some((photo) => photo.id === undo.fromCoverPhotoId)) {
		from.coverPhotoId = undo.fromCoverPhotoId
	} else if (!undo.fromCoverPhotoId) {
		from.coverPhotoId = undefined
	}
	if (undo.toCoverPhotoId && to.photos.some((photo) => photo.id === undo.toCoverPhotoId)) {
		to.coverPhotoId = undo.toCoverPhotoId
	} else if (!undo.toCoverPhotoId) {
		to.coverPhotoId = undefined
	}
	syncZoneAlbumChatCards(undo.userId, from)
	syncZoneAlbumChatCards(undo.userId, to)
	history.pop()
	return {
		restored: result.moved,
		syncedMoments: result.syncedMoments,
		fromName: from.name,
		toName: to.name,
		fromAlbumId: undo.fromAlbumId,
		toAlbumId: undo.toAlbumId,
		photoIds: [...undo.photoIds],
		remaining: history.filter((item) => item.userId === undo.userId).length,
	}
}

/** 最近一次移动是否仍可撤销：两本相册都在且照片仍在目标相册 */
function liveZoneMoveUndo(userId: string) {
	const history = qqStore.zoneMoveHistory
	const undo = history[history.length - 1]
	if (!undo || undo.userId !== userId) return null
	const from = zoneAlbumById(userId, undo.fromAlbumId)
	const to = zoneAlbumById(userId, undo.toAlbumId)
	if (!from || !to) return null
	const stillInTarget = undo.photoIds.every((id) => to.photos.some((photo) => photo.id === id))
	if (!stillInTarget) return null
	return {
		undo,
		from,
		to,
		remaining: history.filter((item) => item.userId === userId).length,
	}
}

/** 查询指定相册是否处在最近一次移动的任一端；来源和目标相册都能拿到撤销摘要 */
export function zonePhotoMoveUndoSummary(userId: string, albumId: string) {
	const live = liveZoneMoveUndo(userId)
	if (!live) return null
	const { undo, from, to } = live
	if (albumId !== undo.fromAlbumId && albumId !== undo.toAlbumId) return null
	const photos = undo.photoIds
		.map((id) => to.photos.find((photo) => photo.id === id))
		.filter((photo): photo is QQZonePhoto => !!photo)
		.map((photo) => ({ id: photo.id, url: photo.url }))
	return {
		count: undo.photoIds.length,
		fromAlbumId: from.id,
		toAlbumId: to.id,
		fromName: from.name,
		toName: to.name,
		role: albumId === from.id ? ('from' as const) : ('to' as const),
		photos,
		remaining: live.remaining,
	}
}

/** 相册列表用的最近移动摘要：不限定某一端，只保留仍可撤销的记录 */
export function zonePhotoMoveUndoOverview(userId: string) {
	const live = liveZoneMoveUndo(userId)
	if (!live) return null
	const photos = live.undo.photoIds
		.map((id) => live.to.photos.find((photo) => photo.id === id))
		.filter((photo): photo is QQZonePhoto => !!photo)
		.map((photo) => ({ id: photo.id, url: photo.url }))
	return {
		count: live.undo.photoIds.length,
		fromAlbumId: live.from.id,
		toAlbumId: live.to.id,
		fromName: live.from.name,
		toName: live.to.name,
		photos,
		remaining: live.remaining,
	}
}

/** 照片是否刚由最近一次移动移入当前相册；返回来源相册 ID 与名称，否则为空 */
export function zonePhotoMoveOrigin(userId: string, albumId: string, photoId: string) {
	const live = liveZoneMoveUndo(userId)
	if (!live || live.undo.toAlbumId !== albumId || !live.undo.photoIds.includes(photoId)) return null
	return { albumId: live.from.id, name: live.from.name }
}

/** 按给定的完整照片 ID 顺序重排相册，返回是否成功；封面按 ID 绑定，不随顺序改变 */
export function reorderZonePhotos(userId: string, albumId: string, photoIds: string[]) {
	const album = zoneAlbumById(userId, albumId)
	if (!album || album.photos.length < 2 || photoIds.length !== album.photos.length) return false
	const ids = new Set(photoIds)
	if (ids.size !== album.photos.length) return false
	if (!album.photos.every((photo) => ids.has(photo.id))) return false
	const byId = new Map(album.photos.map((photo) => [photo.id, photo]))
	const ordered = photoIds.map((id) => byId.get(id)).filter((photo): photo is QQZonePhoto => !!photo)
	if (ordered.length !== album.photos.length) return false
	album.photos = ordered
	return true
}

/** 相册里的单张照片 */
function zonePhotoById(userId: string, albumId: string, photoId: string): QQZonePhoto | undefined {
	return zoneAlbumById(userId, albumId)?.photos.find((photo) => photo.id === photoId)
}

/** 切换照片点赞，返回切换后的状态 */
export function toggleZonePhotoLike(userId: string, albumId: string, photoId: string) {
	const photo = zonePhotoById(userId, albumId, photoId)
	if (!photo) return null
	photo.liked = !photo.liked
	photo.likes = Math.max(0, (photo.likes || 0) + (photo.liked ? 1 : -1))
	return photo.liked
}

/** 给照片写评论，返回是否成功 */
export function addZonePhotoComment(userId: string, albumId: string, photoId: string, content: string) {
	const photo = zonePhotoById(userId, albumId, photoId)
	const text = content.trim().slice(0, 60)
	if (!photo || !text) return false
	if (!photo.comments) photo.comments = []
	photo.comments.push({
		id: uid('zc'),
		userId: qqStore.user.id,
		name: qqStore.user.name,
		content: text,
		time: '刚刚',
	})
	return true
}

/** 删除照片评论：本人相册主人可删任意评论，好友相册只能删自己的 */
export function deleteZonePhotoComment(
	userId: string,
	albumId: string,
	photoId: string,
	commentId: string
) {
	const photo = zonePhotoById(userId, albumId, photoId)
	if (!photo?.comments) return false
	const index = photo.comments.findIndex((comment) => comment.id === commentId)
	if (index < 0) return false
	const comment = photo.comments[index]
	if (userId !== 'me' && comment.userId !== qqStore.user.id) return false
	photo.comments.splice(index, 1)
	return true
}

export function setZoneAlbumCover(userId: string, albumId: string, photoId: string) {
	const album = zoneAlbumById(userId, albumId)
	if (!album || !album.photos.some((photo) => photo.id === photoId)) return false
	album.coverPhotoId = photoId
	syncZoneAlbumChatCards(userId, album)
	return true
}

/** 修改单张照片的文案，保存后同步聊天里的照片卡片 */
export function updateZonePhotoCaption(
	userId: string,
	albumId: string,
	photoId: string,
	caption: string
) {
	const album = zoneAlbumById(userId, albumId)
	const photo = album?.photos.find((item) => item.id === photoId)
	if (!album || !photo) return false
	const next = caption.trim().slice(0, 40)
	if (next === (photo.caption || '').trim()) return false
	photo.caption = next
	syncZoneAlbumChatCards(userId, album)
	return true
}

/** 按今天 / 昨天 / 前天 / 更早分组，空分组直接略过 */
export const zoneVisitorGroups = computed(() => {
	const order = ['今天', '昨天', '前天', '更早']
	return order
		.map((day) => ({
			day,
			list: visibleZoneVisitors.value.filter((visitor) => visitor.day === day),
		}))
		.filter((group) => group.list.length)
})

/** 某个用户空间的留言，按存储顺序展示 */
export function guestbookOf(userId: string): QQGuestbookEntry[] {
	return (qqStore.zoneBoards[userId] || []).filter(
		(entry) => entry.userId === 'me' || isContact(entry.userId)
	)
}

/** 留言板上“今天”的留言数 */
export function todayGuestbookCount(userId: string) {
	return guestbookOf(userId).filter((entry) => entry.day === '今天').length
}

/** 在指定用户的空间留言 */
export function addGuestbookEntry(userId: string, content: string): QQGuestbookEntry | null {
	const text = content.trim()
	if (!text) return null
	const entry: QQGuestbookEntry = {
		id: uid('gb'),
		userId: 'me',
		content: text,
		day: '今天',
		time: '刚刚',
	}
	if (!qqStore.zoneBoards[userId]) qqStore.zoneBoards[userId] = []
	qqStore.zoneBoards[userId].unshift(entry)
	return entry
}

/** 删除一条留言，返回是否删除成功 */
export function deleteGuestbookEntry(userId: string, entryId: string) {
	const list = qqStore.zoneBoards[userId]
	if (!list) return false
	const index = list.findIndex((entry) => entry.id === entryId)
	if (index < 0) return false
	list.splice(index, 1)
	return true
}

/** 登录态写入本地缓存，刷新页面仍保持登录 */
export function login() {
	qqStore.loggedIn = true
	uni.setStorageSync('qq-demo-logged-in', '1')
}

export function logout() {
	qqStore.loggedIn = false
	uni.removeStorageSync('qq-demo-logged-in')
}

export function restoreLoginState() {
	try {
		qqStore.loggedIn = uni.getStorageSync('qq-demo-logged-in') === '1'
	} catch (e) {
		qqStore.loggedIn = false
	}
}

/** 深色模式：切换 html 上的 qq-dark 并持久化（H5 专用，其它端静默跳过） */
export function applyTheme() {
	// #ifdef H5
	if (typeof document !== 'undefined') {
		document.documentElement.classList.toggle('qq-dark', qqStore.setting.dark)
	}
	// #endif
	try {
		uni.setStorageSync('qq-demo-dark', qqStore.setting.dark ? '1' : '0')
	} catch (e) {
		/* ignore */
	}
}

export function restoreTheme() {
	try {
		qqStore.setting.dark = uni.getStorageSync('qq-demo-dark') === '1'
	} catch (e) {
		qqStore.setting.dark = false
	}
	applyTheme()
}
