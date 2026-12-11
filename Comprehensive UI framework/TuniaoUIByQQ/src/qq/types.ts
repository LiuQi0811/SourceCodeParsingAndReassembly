/* QQ 原型的数据结构定义 */

/** 聊天字号档位 */
export type QQFontScale = 'small' | 'standard' | 'large'

/** 聊天背景主题 */
export type QQChatBackground = 'default' | 'cloud' | 'mint' | 'peach'

/** 动态权限范围 */
export type QQDynamicScope = 'all' | 'friend' | 'self'

/** 登录设备 */
export interface QQDevice {
	id: string
	name: string
	platform: string
	time: string
	current?: boolean
}

export interface QQUser {
	id: string
	name: string
	qq: string
	avatarFrom: string
	avatarTo: string
	avatarText?: string
	index?: string
	remark?: string
	signature?: string
	online?: boolean
	vip?: boolean
	level?: number
	gender?: 'male' | 'female'
	region?: string
	birthday?: string
	tags?: string[]
}

/** 好友分组（本地演示，一个好友可以同时在多个分组） */
export interface QQContactGroup {
	id: string
	name: string
	/** 分组主题色，用于圆点和头部渐变 */
	color: string
	memberIds: string[]
}

export type QQConvType = 'single' | 'group' | 'service'

/** 公众号文章（本地演示） */
export interface QQOfficialArticle {
	id: string
	accountId: string
	title: string
	summary: string
	cover: string
	/** 列表展示的发布时间 */
	time: string
	/** 排序用的发布时间，越大越新 */
	order: number
	read: boolean
	content: string[]
}

/** 订阅的公众号 */
export interface QQOfficialAccount {
	id: string
	name: string
	desc: string
	category: string
	avatarFrom: string
	avatarTo: string
	avatarText?: string
	verified?: boolean
	articles: QQOfficialArticle[]
}

export interface QQConversation {
	id: string
	type: QQConvType
	targetId: string
	name: string
	avatarFrom: string
	avatarTo: string
	avatarText?: string
	/** 自己已退出该群（会话保留，只读） */
	left?: boolean
	lastMessage: string
	time: string
	unread: number
	pinned?: boolean
	muted?: boolean
	online?: boolean
	members?: number
	draft?: string
	/** 草稿最近编辑时间，用于草稿箱展示 */
	draftTime?: string
	/** 已从消息列表移除（群会话专用）：群数据与记录仍在，可从「联系人 · 群聊」找回 */
	hidden?: boolean
	/** 群公告 */
	notice?: string
	/** 群公告最后编辑人（'me' 表示本人编辑过） */
	noticeOwner?: string
	/** 群公告最后编辑时间文案 */
	noticeUpdatedAt?: string
	/** 群公告版本号，每次编辑 +1，用于重置已读记录 */
	noticeVersion?: number
	/** 当前版本公告下已确认已读的成员 id（含 'me'），演示数据 */
	noticeReadIds?: string[]
	/** 上次在群里提醒查看公告的时间文案 */
	noticeRemindAt?: string
	/** 上次提醒对应的公告版本，用于判断这版公告是否已经提醒过 */
	noticeRemindVersion?: number
	/** 这版公告下已单独催过的成员：成员 id → 提醒时间，用于列表上显示「已提醒」 */
	noticeRemindMap?: Record<string, string>
	/** 每人累计被催了几次，口径同 remindTimes */
	noticeRemindTimes?: Record<string, number>
	/** 群号 */
	groupNo?: string
}

export type QQMessageType =
	| 'text'
	| 'image'
	| 'voice'
	| 'file'
	| 'system'
	| 'group-card'
	| 'video'
	| 'redpacket'
	| 'transfer'
	| 'location'
	| 'contact'

export type QQGroupCardKind =
	| 'todo'
	| 'vote'
	| 'checkin'
	| 'channel'
	| 'article'
	| 'album'
	| 'group-album'
	| 'moment'
	| 'merge'

/** 合并转发卡里的单条消息快照，用于打开「聊天记录」面板 */
export interface QQMergeItem {
	senderId: string
	senderName: string
	type: QQMessageType
	text?: string
	image?: string
	preview?: string
	time: string
}

/** 位置消息里保存的地点信息（本地演示，不接地图 SDK） */
export interface QQLocationInfo {
	name: string
	address: string
	/** 用于展示的模拟坐标 */
	lat?: number
	lng?: number
	category?: string
}

/** 群文件（本地演示，上传记录会随演示快照持久化） */
export interface QQGroupFile {
	id: string
	name: string
	size: string
	bytes: number
	time: string
	owner: string
	/** 上传者 id；名字可能已不在群里（已退群 / 被移出），页面据此显示离开标记 */
	ownerId?: string
	icon: string
	color: string
	kind: string
	/** 真实文件在 static 目录里的地址；有值表示这条能真预览 / 真下载，没有就是纯演示条目 */
	url?: string
	/** 原件是本次会话从本机选的（blob 地址，不写进本地快照），刷新后失效 */
	local?: boolean
	/** 最近一次把文件卡片发到群聊的时间；为空表示还没发过 */
	sharedAt?: string
}

/** 文件消息里保存的文件摘要 */
export interface QQFileInfo {
	name: string
	size: string
	kind: string
	/** 真实文件地址；有值时点气泡能直接打开真文件，没有就是演示条目 */
	url?: string
}

/** 发到群聊里的群互动卡片（待办 / 投票 / 签到） */
export interface QQGroupCard {
	kind: QQGroupCardKind
	refId: string
	title: string
	sub: string
	badge?: string
	/** 频道卡片额外记录频道 id，点卡片时回到频道详情 */
	channelId?: string
	/** 公众号文章卡片记录公众号 id */
	officialId?: string
	/** 空间相册卡片记录相册 id、空间主人与照片地址，点卡片回到这张照片 */
	albumId?: string
	albumOwnerId?: string
	photoUrl?: string
	/** 单张照片卡片分享时所在相册，跨相册移动后据此展示来源与当前位置 */
	originAlbumId?: string
	originAlbumName?: string
	/** 整本相册卡片展示的相册描述，随相册信息编辑同步 */
	desc?: string
	/** 说说卡片记录说说 id，点卡片回到说说详情 */
	momentId?: string
	momentOwnerId?: string
	/** 合并转发卡里的消息快照与来源会话名 */
	mergeItems?: QQMergeItem[]
	mergeSource?: string
	/** 说说来源相册，用于聊天卡片内的来源胶囊 */
	albumName?: string
	albumDeleted?: boolean
	/** 原内容已删除时置为 true，卡片保留但不再跳转 */
	deleted?: boolean
	/** 失效卡片的说明文案；不填时按说说默认处理 */
	deletedSub?: string
	deletedBadge?: string
	deletedHint?: string
}

/** 红包 / 转账的卡片状态 */
export interface QQPaymentInfo {
	amount: number
	note?: string
	status: 'pending' | 'received'
	/** 目标用户，群聊红包可为空 */
	toId?: string
}

export interface QQMessage {
	id: string
	convId: string
	senderId: string
	senderName?: string
	type: QQMessageType
	text?: string
	image?: string
	duration?: number
	card?: QQGroupCard
	payment?: QQPaymentInfo
	/** 视频消息封面 */
	video?: string
	/** 真实视频文件（有值就能点开真播放，没有就退回封面演示） */
	videoSrc?: string
	/** 位置消息 */
	location?: QQLocationInfo
	/** 名片消息（保存发送当时的好友资料快照） */
	contactCard?: QQUser
	/** 文件消息（保存文件名、大小与类型） */
	file?: QQFileInfo
	/** 群聊中这条消息是否 @ 了我 */
	mentionsMe?: boolean
	/** 群聊中这条消息是否 @ 了全体成员 */
	mentionsAll?: boolean
	/** 这条消息 @ 的成员昵称，用于正文里逐段着色 */
	mentionNames?: string[]
	/** 催办消息指向的群活动，点气泡可回到对应名单面板 */
	remind?: { kind: 'notice' | 'todo' | 'vote' | 'album' | 'checkin'; itemId?: string }
	time: string
	/** 消息所属日期分组，缺省为今天（历史记录用“昨天 / 周一”等） */
	day?: string
	/** 自己发出的消息的送达状态（演示用） */
	status?: 'sending' | 'sent' | 'read'
	/** 引用回复的原消息摘要 */
	quote?: {
		id?: string
		name: string
		text: string
	}
}

export interface QQComment {
	id: string
	userId: string
	/** 频道等场景里展示固定昵称，避免依赖联系人表 */
	name?: string
	content: string
	time: string
	/** 回复某条评论时记录父评论 id（只支持一级回复） */
	replyToId?: string
	/** 评论点赞数；种子评论没有时按 0 处理 */
	likes?: number
	liked?: boolean
}

export interface QQMoment {
	id: string
	userId: string
	content: string
	images: string[]
	location?: string
	/** 配图来源相册（可选，仅说说配图来自同一本本人相册时记录） */
	albumId?: string
	albumName?: string
	/** 来源相册已被删除，保留旧名称用于灰态展示 */
	albumDeleted?: boolean
	/** 这条说说的可见范围，旧快照没有该字段时按公开处理 */
	visibility?: QQDynamicScope
	/** 编辑过文字 / 配图 / 位置后标记，旧快照没有该字段时按未编辑处理 */
	edited?: boolean
	time: string
	likes: number
	liked: boolean
	comments: QQComment[]
}

/** QQ 空间访客记录（本地演示） */
export interface QQZoneVisitor {
	id: string
	userId: string
	/** 今天 / 昨天 / 前天 / 更早 */
	day: string
	time: string
	/** 来访来源：手机QQ / QQ空间 / 电脑QQ */
	source: string
}

/** QQ 空间留言板条目 */
export interface QQGuestbookEntry {
	id: string
	userId: string
	content: string
	/** 今天 / 昨天 / 更早 */
	day: string
	time: string
}

/** QQ 空间相册里的一张照片 */
export interface QQZonePhoto {
	id: string
	url: string
	caption?: string
	day?: string
	/** 点赞总数（含我自己的赞） */
	likes?: number
	/** 当前用户是否已点赞 */
	liked?: boolean
	/** 照片评论 */
	comments?: QQComment[]
}

/** QQ 空间相册（按空间主人分组存放） */
export interface QQZoneAlbum {
	id: string
	name: string
	description: string
	/** 封面照片 id；空相册为空 */
	coverPhotoId?: string
	createdDay: string
	photos: QQZonePhoto[]
}

export interface QQChannel {
	id: string
	name: string
	desc: string
	members: string
	emoji: string
	from: string
	to: string
	joined?: boolean
	tags?: string[]
}

/** 频道动态 */
export interface QQChannelPost {
	id: string
	channelId: string
	/** 作者 id；内置演示动态可缺省，发布/编辑过的本人动态固定为 me */
	authorId?: string
	authorName: string
	authorFrom: string
	authorTo: string
	content: string
	images: string[]
	time: string
	likes: number
	liked: boolean
	comments: QQComment[]
	pinned?: boolean
	tag?: string
	/** 发布后编辑过 */
	edited?: boolean
}

/** 新的朋友申请 */
export interface QQFriendRequest {
	id: string
	user: QQUser
	source: string
	message?: string
	time: string
	status: 'pending' | 'accepted' | 'rejected'
}

/** 群管理状态（本地演示） */
/** 成员被移出时暂存的参与记录，重新邀请进群后按原样恢复 */
export interface QQGroupRemovedDetail {
	/** 已完成过的群待办 id */
	todoIds: string[]
	/** 投过的群投票：投票 id + 选项 id */
	votes: { voteId: string; optionId: string }[]
}

export interface QQGroupMeta {
	/** 群主用户 id；老快照里没有这个字段时按林嘉禾算 */
	ownerId?: string
	/** 管理员用户 id（不含群主） */
	admins: string[]
	/** 已移出群聊的用户 id */
	removed: string[]
	/** 移出时的参与记录，键为用户 id；重新邀请后清掉 */
	removedDetail?: Record<string, QQGroupRemovedDetail>
	/** 全员禁言 */
	allMuted: boolean
	/** 入群审批 */
	approval: boolean
}

/** 群待办 */
export interface QQGroupTodo {
	id: string
	convId: string
	title: string
	creatorId: string
	due: string
	done: boolean
	/** 我是否已完成 */
	joined: boolean
	/** 群内完成人数 */
	doneCount: number
	/** 已完成成员 id（演示名单，只覆盖页面上出现过的成员），移出成员时用于精确扣减 */
	doneIds?: string[]
	/** 创建时的群人数，作为历史进度分母；缺省时回退到当前成员 + 已移出成员 */
	memberBase?: number
	/** 逐人催办记录：成员 id → 最近一次被提醒的时间 */
	remindMap?: Record<string, string>
	/** 每人累计被催了几次（remindMap 只存最近一次时间，同一人被催两次看不出来） */
	remindTimes?: Record<string, number>
	/** 被指派的人；为空表示还没指派 */
	assigneeId?: string
	/** 指派变更记录：userId 为空表示取消指派 */
	assigneeLog?: { userId: string; at: string }[]
	createdAt: string
	/** 最近一次发到群聊的时间；为空表示还没发过 */
	sharedAt?: string
}

/** 群投票选项 */
export interface QQGroupVoteOption {
	id: string
	text: string
	votes: number
	/** 投过该选项的成员 id（演示名单），移出成员时用于精确扣减 */
	voters?: string[]
}

/** 群投票 */
export interface QQGroupVote {
	id: string
	convId: string
	title: string
	desc?: string
	options: QQGroupVoteOption[]
	creatorId: string
	createdAt: string
	deadline: string
	closed: boolean
	/** 我投的选项 id */
	myVote?: string
	/** 最近一次发到群聊的时间；为空表示还没发过 */
	sharedAt?: string
	/** 逐人催办记录：成员 id → 最近一次被提醒的时间 */
	remindMap?: Record<string, string>
	/** 每人累计被催了几次（remindMap 只存最近一次时间，同一人被催两次看不出来） */
	remindTimes?: Record<string, number>
	/** 被指派跟进的人；为空表示还没指派 */
	assigneeId?: string
	/** 指派变更记录：userId 为空表示取消指派 */
	assigneeLog?: { userId: string; at: string }[]
}

/** 群相册 */
export interface QQGroupAlbum {
	id: string
	convId: string
	name: string
	photos: string[]
	creatorId: string
	createdAt: string
	/** 至少传过一张照片的成员；旧快照没有这个字段时按空数组处理 */
	uploaders?: string[]
	/** 最近一次把相册卡片发到群聊的时间；为空表示还没发过 */
	sharedAt?: string
	/** 这本相册收照片的截止文案，和待办/投票共用「今天 18:00 / 周五 17:00」这套写法 */
	due?: string
	/** 逐人催办记录：成员 id → 最近一次被提醒的时间 */
	remindMap?: Record<string, string>
	/** 每人累计被催了几次（remindMap 只存最近一次时间，同一人被催两次看不出来） */
	remindTimes?: Record<string, number>
	/** 被指派盯这本相册的人；为空表示还没指派 */
	assigneeId?: string
	/** 指派变更记录：userId 为空表示取消指派 */
	assigneeLog?: { userId: string; at: string }[]
}

/** 群签到榜条目 */
export interface QQGroupCheckinEntry {
	userId: string
	time: string
	streak: number
}

/** 群签到状态（每个群一份） */
export interface QQGroupCheckin {
	convId: string
	checked: boolean
	time?: string
	streak: number
	total: number
	todayCount: number
	board: QQGroupCheckinEntry[]
	/** 本周实际签到日期（YYYY-MM-DD），本周签到周历据此渲染 */
	week: string[]
	/** 最近一次把签到卡片发到群聊的时间；为空表示还没发过 */
	sharedAt?: string
	/** 逐人催办记录：成员 id → 最近一次被提醒的时间 */
	remindMap?: Record<string, string>
	/** 每人累计被催了几次（remindMap 只存最近一次时间，同一人被催两次看不出来） */
	remindTimes?: Record<string, number>
	/** 今日签到的负责人 */
	assigneeId?: string
	/** 负责人变更流水 */
	assigneeLog?: { userId: string; at: string }[]
}

/** 钱包账单类型 */
export type QQWalletBillType = 'recharge' | 'withdraw' | 'transfer' | 'redpacket' | 'payment' | 'bonus' | 'refund'

/** 钱包账单 */
export interface QQWalletBill {
	id: string
	type: QQWalletBillType
	title: string
	subtitle?: string
	/** 正数，方向由 direction 决定 */
	amount: number
	direction: 'income' | 'expense'
	day: string
	time: string
	serial: string
}

/** 钱包状态 */
export interface QQWalletState {
	/** 零钱余额 */
	balance: number
	bills: QQWalletBill[]
}


