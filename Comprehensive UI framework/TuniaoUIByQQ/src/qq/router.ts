/* 页面跳转统一封装：Tab 页用 reLaunch，避免页面栈无限增长 */
import { ref } from 'vue'
import { findConversation, openConversationWith } from './store'

export const TAB_PATHS = {
	message: '/pages/qq/message/index',
	contact: '/pages/qq/contact/index',
	channel: '/pages/qq/channel/index',
	dynamic: '/pages/qq/dynamic/index',
	mine: '/pages/qq/mine/index',
} as const

export type QQTabName = keyof typeof TAB_PATHS

export function goTab(name: QQTabName) {
	uni.reLaunch({ url: TAB_PATHS[name] })
}

export function goPage(url: string) {
	uni.navigateTo({ url })
}

export function goChatByConversation(convId: string) {
	uni.navigateTo({ url: `/pages/qq/chat/index?id=${convId}` })
}

/** 从联系人资料卡发起聊天 */
export function goChatWithUser(userId: string) {
	const convId = openConversationWith(userId)
	uni.navigateTo({ url: `/pages/qq/chat/index?id=${convId}` })
}

export function goUserDetail(userId: string) {
	uni.navigateTo({ url: `/pages/qq/contact-detail/index?id=${userId}` })
}

export function goSearch() {
	uni.navigateTo({ url: '/pages/qq/search/index' })
}

export function goSettings() {
	uni.navigateTo({ url: '/pages/qq/settings/index' })
}

export function goScan() {
	uni.navigateTo({ url: '/pages/qq/scan/index' })
}

export function goMyGroups() {
	uni.navigateTo({ url: '/pages/qq/my-groups/index' })
}

export function goNewGroup() {
	uni.navigateTo({ url: '/pages/qq/new-group/index' })
}

export function goNewFriends() {
	uni.navigateTo({ url: '/pages/qq/new-friends/index' })
}

/** 好友分组管理列表 */
export function goContactGroups() {
	uni.navigateTo({ url: '/pages/qq/contact-groups/index' })
}

/** 单个分组的成员编辑 */
export function goContactGroup(groupId: string) {
	uni.navigateTo({ url: `/pages/qq/contact-group/index?id=${encodeURIComponent(groupId)}` })
}

export function goGroupInfo(convId: string) {
	uni.navigateTo({ url: `/pages/qq/group-info/index?id=${convId}` })
}

export function goChatInfo(convId: string) {
	uni.navigateTo({ url: `/pages/qq/chat-info/index?id=${convId}` })
}

export function goOfficial() {
	uni.navigateTo({ url: '/pages/qq/official/index' })
}

export function goOfficialArticle(articleId: string) {
	uni.navigateTo({ url: `/pages/qq/official-article/index?id=${articleId}` })
}

export function goWallet() {
	uni.navigateTo({ url: '/pages/qq/wallet/index' })
}

export function goMembers(convId: string, manage = false, invite = false) {
	const query = `${manage ? '&manage=1' : ''}${invite ? '&invite=1' : ''}`
	uni.navigateTo({ url: `/pages/qq/members/index?id=${convId}${query}` })
}

export function goGroupManage(convId: string) {
	uni.navigateTo({ url: `/pages/qq/group-manage/index?id=${convId}` })
}

export function goGroupFiles(convId: string) {
	uni.navigateTo({ url: `/pages/qq/group-files/index?id=${convId}` })
}

/** filter：落地就停在某一档压力筛选上（群信息页提示条直达用） */
export function goGroupTodo(convId: string, filter?: string) {
	const tail = filter ? `&filter=${filter}` : ''
	uni.navigateTo({ url: `/pages/qq/group-todo/index?id=${convId}${tail}` })
}

export function goGroupVote(convId: string, tab?: string) {
	const tail = tab ? `&tab=${tab}` : ''
	uni.navigateTo({ url: `/pages/qq/group-vote/index?id=${convId}${tail}` })
}

export function goGroupAlbum(convId: string, filter?: string) {
	const tail = filter ? `&filter=${filter}` : ''
	uni.navigateTo({ url: `/pages/qq/group-album/index?id=${convId}${tail}` })
}

export function goGroupCheckin(convId: string) {
	uni.navigateTo({ url: `/pages/qq/group-checkin/index?id=${convId}` })
}

/** 我负责的事：四条活动线的指派汇总页 */
export function goMyGroupTasks(convId: string, filter?: 'nudge' | 'late' | 'today' | 'onlyme') {
	const tail = filter ? `&filter=${filter}` : ''
	uni.navigateTo({ url: `/pages/qq/my-tasks/index?id=${convId}${tail}` })
}

export function goCall(convId: string, mode: 'voice' | 'video') {
	uni.navigateTo({ url: `/pages/qq/call/index?id=${convId}&mode=${mode}` })
}

export function goNotice(convId: string) {
	uni.navigateTo({ url: `/pages/qq/notice/index?id=${convId}` })
}

export function goChatHistory(convId: string) {
	uni.navigateTo({ url: `/pages/qq/chat-history/index?id=${convId}` })
}

export function goFavorites() {
	uni.navigateTo({ url: '/pages/qq/favorites/index' })
}

export function goMyFiles() {
	uni.navigateTo({ url: '/pages/qq/my-files/index' })
}

export function goDrafts() {
	uni.navigateTo({ url: '/pages/qq/drafts/index' })
}

export function goChannelDetail(channelId: string, postId?: string) {
	const query = [`id=${encodeURIComponent(channelId)}`]
	if (postId) query.push(`post=${encodeURIComponent(postId)}`)
	uni.navigateTo({ url: `/pages/qq/channel-detail/index?${query.join('&')}` })
}

export function goZone(userId: string) {
	uni.navigateTo({ url: `/pages/qq/zone/index?id=${userId}` })
}

/** 本人空间相册列表 */
export function goZoneAlbums() {
	uni.navigateTo({ url: '/pages/qq/zone-albums/index' })
}

/** 单个空间相册详情；ownerId 用于查看好友相册，photoId 可直接打开某张照片，restoredIds 用于回跳后高亮恢复照片，moved 用于直接进入「刚移入」筛选 */
export function goZoneAlbum(
	albumId: string,
	ownerId = 'me',
	photoId = '',
	restoredIds: string[] = [],
	moved = false
) {
	const query = [
		`id=${encodeURIComponent(albumId)}`,
		`owner=${encodeURIComponent(ownerId)}`,
	]
	if (photoId) query.push(`photo=${encodeURIComponent(photoId)}`)
	if (restoredIds.length) query.push(`restored=${restoredIds.map(encodeURIComponent).join(',')}`)
	if (moved) query.push('moved=1')
	uni.navigateTo({
		url: `/pages/qq/zone-album/index?${query.join('&')}`,
	})
}

/** 打开说说发布面板；album 用于从相册进入时默认选中该相册 */
export function goPublishMoment(albumId = '') {
	const query = ['publish=1']
	if (albumId) query.push(`album=${encodeURIComponent(albumId)}`)
	uni.reLaunch({
		url: `/pages/qq/dynamic/index?${query.join('&')}`,
	})
}

/** 按相册来源筛选动态流 */
export function goDynamicByAlbum(albumId: string, ownerId = 'me') {
	uni.reLaunch({
		url: `/pages/qq/dynamic/index?album=${encodeURIComponent(albumId)}&owner=${encodeURIComponent(ownerId)}`,
	})
}

/** 按整本相册反查：来源是这本相册，或配图包含这本相册的照片 */
export function goDynamicByAlbumReferences(albumId: string, ownerId = 'me') {
	uni.reLaunch({
		url: `/pages/qq/dynamic/index?album=${encodeURIComponent(albumId)}&owner=${encodeURIComponent(ownerId)}&refs=1`,
	})
}

/** 按单张照片反查用过它的说说 */
export function goDynamicByPhoto(albumId: string, photoId: string, ownerId = 'me') {
	const query = [
		`album=${encodeURIComponent(albumId)}`,
		`owner=${encodeURIComponent(ownerId)}`,
		`photo=${encodeURIComponent(photoId)}`,
	].join('&')
	uni.reLaunch({
		url: `/pages/qq/dynamic/index?${query}`,
	})
}

/** 说说详情与评论 */
export function goMomentDetail(momentId: string) {
	uni.navigateTo({
		url: `/pages/qq/moment-detail/index?id=${encodeURIComponent(momentId)}`,
	})
}

/** 本人空间的访客记录（仅自己可见） */
export function goZoneVisitors() {
	uni.navigateTo({ url: '/pages/qq/zone-visitors/index' })
}

/** 指定用户的留言板，默认本人 */
export function goGuestbook(userId: string = 'me') {
	uni.navigateTo({ url: `/pages/qq/zone-guestbook/index?id=${encodeURIComponent(userId)}` })
}

/** 返回上一页，没有页面栈时回消息首页 */
export function goBack(fallback: string = TAB_PATHS.message) {
	const pages = getCurrentPages()
	if (pages.length > 1) {
		uni.navigateBack({ delta: 1 })
	} else {
		uni.reLaunch({ url: fallback })
	}
}

/** 群页面只接受群会话，单聊 id 不能渲染成群资料 */
export function isGroupConversation(convId: string) {
	return findConversation(convId)?.type === 'group'
}

/** 单聊信息页只接受单聊会话，群聊 id 不能渲染成好友聊天信息 */
export function isSingleConversation(convId: string) {
	return findConversation(convId)?.type === 'single'
}

let missingNotice = ''

/** 取出一次性缺失提示，避免多次回跳重复弹 toast */
export function takeMissingNotice() {
	const notice = missingNotice
	missingNotice = ''
	return notice
}

/** 会话已删除或不存在时立即回消息列表，由消息页读取一次性提示 */
export function goMissingConversation(message: string = '会话不存在') {
	missingNotice = message
	uni.reLaunch({ url: TAB_PATHS.message })
}

/** 用户回跳提示交给联系人页消费，避免 Tab 页复用时 onShow 不再触发 */
export const missingUserTip = ref('')

/** 用户已删除或不存在时立即回联系人页，联系人页监听提示引用后弹 toast */
export function goMissingUser(message: string = '用户不存在') {
	missingUserTip.value = message
	uni.reLaunch({ url: TAB_PATHS.contact })
}
