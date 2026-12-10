<script lang="ts" setup>
	import { computed, nextTick, onMounted, ref, watch } from 'vue'
	import { onLoad, onReady, onShow, onUnload } from '@dcloudio/uni-app'
	import {
		appendMessage,
		clearDeletedChatCards,
		conversationDraftOf,
		deletedChatCardCount,
		conversationMentionMessages,
		findConversation,
		findUser,
		forwardMessages,
		forwardMergedMessages,
		getMessages,
		groupAlbumsOf,
		albumAllUploaded,
		todoAllDone,
		groupMetaOf,
		groupTodosOf,
		groupVotesOf,
		groupCardLabel,
		markConversationRead,
		nowTime,
		qqStore,
		receivePayment,
		receiveText,
		removeMessage,
		removeMessages,
		revokeMessage,
		sendRedPacket,
		rejoinGroup,
		sendText,
		sendTransfer,
		sendLocationMessage,
		sendContactCard,
		sendVideoMessage,
		setConversationDraft,
		sortedConversations,
		takeChatFocus,
		unhideConversation,
		zoneAlbumById,
		zoneAlbumCover,
		zoneAlbumPhotoByUrl,
	} from '@/qq/store'
	import { dueToday, dueTomorrow, isOverdue } from '@/qq/group-due'
	import {
		goBack,
		goCall,
		goChannelDetail,
		goChatHistory,
		goChatInfo,
		goGroupAlbum,
		goGroupCheckin,
		goGroupInfo,
		goGroupTodo,
		goGroupVote,
		goMomentDetail,
		goNotice,
		goOfficialArticle,
		goUserDetail,
		goZoneAlbum,
	} from '@/qq/router'
	import { useConversationGuard } from '@/qq/conversation-guard'
	import { useRejoinConfirm } from '@/qq/use-rejoin-confirm'
	import { openRealFile } from '@/qq/file-open'
	import type { QQConversation, QQGroupCard, QQMergeItem, QQMessage, QQLocationInfo, QQUser } from '@/qq/types'

	const convId = ref('')
	const conv = ref<QQConversation | undefined>()
	const groupMuted = computed(() =>
		conv.value?.type === 'group' ? groupMetaOf(conv.value.id).allMuted : false
	)
	/** 已退出该群：保留历史消息，输入与互动关闭 */
	const leftGroup = computed(() => !!conv.value?.left)
	const { armed: rejoinArmed, tap: rejoinTap } = useRejoinConfirm(() => conv.value?.id || '')

	function doRejoin() {
		const id = conv.value?.id
		if (!id) return
		if (!rejoinTap()) return
		conv.value = findConversation(id)
		messages.value = getMessages(id)
		uni.showToast({ title: '已重新加入群聊', icon: 'none' })
		scrollToBottom()
	}

	function blockedByLeft() {
		if (!leftGroup.value) return false
		uni.showToast({ title: '你已退出该群聊，不能发言', icon: 'none' })
		return true
	}
	const draft = ref('')
	const emojiOpen = ref(false)
	const moreOpen = ref(false)
	const photoOpen = ref(false)
	const voiceMode = ref(false)
	const recording = ref(false)
	const playingId = ref('')
	let recordStart = 0
	let playTimer: ReturnType<typeof setTimeout> | null = null
	const scrollTarget = ref('')
	const messages = ref<QQMessage[]>([])
	const headerInset = ref(0)

	// 长按菜单 & 引用回复
	const menuOpen = ref(false)
	const menuMsg = ref<QQMessage | null>(null)
	const quote = ref<{ id?: string; name: string; text: string } | null>(null)

	// 进入会话时的未读与新消息分隔
	const newCount = ref(0)
	const newFromIndex = ref(-1)

	// 定位高亮
	const highlightId = ref('')
	let highlightTimer: ReturnType<typeof setTimeout> | null = null

	// 多选、批量删除与转发
	const multiMode = ref(false)
	const selectedIds = ref<string[]>([])
	const deleteConfirmOpen = ref(false)
	const forwardOpen = ref(false)
	const selectedCount = computed(() => selectedIds.value.length)
	const forwardMulti = ref(false)
	const forwardTargetIds = ref<string[]>([])
	const mergeOpen = ref<QQGroupCard | null>(null)
	const mergeExpandIndex = ref(-1)
	const forwardTargetCount = computed(() => forwardTargetIds.value.length)
	const cleanConfirmOpen = ref(false)
	/** 聊天里转发的待办 / 投票卡片：右上角跟列表页同一套四档色，用实体当前状态算，不看发卡片那一刻 */
	const cardDueTagOf = (card: any): '' | 'm-late' | 'm-today' | 'm-tomorrow' | 'm-done' => {
		if (!card || card.deleted) return ''
		const convIdNow = conv.value?.id || ''
		if (card.kind === 'todo') {
			const todo = groupTodosOf(convIdNow).find((t) => t.id === card.refId)
			if (!todo) return ''
			// 全员都勾完了：这张卡上的压力同样清零
			if (todoAllDone(todo)) return 'm-done'
			if (todo.joined) return ''
			if (isOverdue(todo.due)) return 'm-late'
			if (dueToday(todo.due)) return 'm-today'
			if (dueTomorrow(todo.due)) return 'm-tomorrow'
			return ''
		}
		if (card.kind === 'vote') {
			const vote = groupVotesOf(convIdNow).find((v) => v.id === card.refId)
			if (!vote || vote.closed) return ''
			if (isOverdue(vote.deadline)) return 'm-late'
			if (dueToday(vote.deadline)) return 'm-today'
			if (dueTomorrow(vote.deadline)) return 'm-tomorrow'
			return ''
		}
		if (card.kind === 'group-album') {
			const album = groupAlbumsOf(convIdNow).find((a) => a.id === card.albumId)
			if (!album) return ''
			// 除我之外全员都传过了：压力清零，换成「已收齐」，别继续挂红橙
			if (albumAllUploaded(album)) return 'm-done'
			if (!album.due) return ''
			if ((album.uploaders || []).includes('me')) return ''
			if (isOverdue(album.due)) return 'm-late'
			if (dueToday(album.due)) return 'm-today'
			if (dueTomorrow(album.due)) return 'm-tomorrow'
			return ''
		}
		return ''
	}
	const cardDueTagText = (card: any) => {
		const kind = cardDueTagOf(card)
		return kind === 'm-late'
			? '已超时'
			: kind === 'm-today'
				? '今天截止'
				: kind === 'm-tomorrow'
					? '明天截止'
					: kind === 'm-done'
						? card.kind === 'todo'
							? '已完工'
							: '已收齐'
						: ''
	}

	const deletedCardCount = computed(
		() => messages.value.filter((msg) => msg.type === 'group-card' && msg.card?.deleted).length
	)
	const allDeletedCardCount = computed(() => deletedChatCardCount())
	const forwardTargets = computed(() =>
		sortedConversations.value.filter((item) => item.id !== convId.value)
	)
	const headerTitle = computed(() =>
		multiMode.value ? `已选择 ${selectedCount.value} 条` : conv.value?.name || '聊天'
	)

	// @ 我提醒
	const dismissedMentionId = ref('')
	const mentionMessages = computed(() =>
		conv.value?.type === 'group' ? conversationMentionMessages(conv.value.id) : []
	)
	const lastMention = computed(() => mentionMessages.value[mentionMessages.value.length - 1])
	const showMentionBanner = computed(
		() => !!lastMention.value && lastMention.value.id !== dismissedMentionId.value
	)
	const mentionSender = computed(() =>
		lastMention.value
			? lastMention.value.senderName || findUser(lastMention.value.senderId).name
			: ''
	)

	// 红包 / 转账
	const payKind = ref<'redpacket' | 'transfer' | ''>('')
	const payAmount = ref('')
	const payNote = ref('')
	const payCardMsg = ref<QQMessage | null>(null)
	const payOpened = ref(false)

	// 视频消息
	const videoMsg = ref<QQMessage | null>(null)
	const videoPlaying = ref(true)
	/** 真实视频的播放进度（秒），只有带 videoSrc 的消息才会更新 */
	const videoCurrent = ref(0)
	const videoTotal = ref(0)
	const videoPercent = computed(() =>
		videoTotal.value ? Math.min(100, (videoCurrent.value / videoTotal.value) * 100) : 0
	)

	// 位置消息
	const locationOpen = ref(false)
	const locationDetail = ref<QQMessage | null>(null)

	// 名片消息
	const contactOpen = ref(false)
	const contactKeyword = ref('')
	const contactCandidates = computed(() => {
		const kw = contactKeyword.value.trim().toLowerCase()
		const list = qqStore.contacts
		if (!kw) return list
		return list.filter((user) => {
			const name = `${user.remark || ''} ${user.name} ${user.qq}`.toLowerCase()
			return name.includes(kw)
		})
	})

	let pressTimer: ReturnType<typeof setTimeout> | null = null

	const menuSenderName = computed(() => {
		const msg = menuMsg.value
		if (!msg) return ''
		if (msg.senderId === 'me') return qqStore.user.name
		if (msg.senderId === 'system') return '系统消息'
		return msg.senderName || findUser(msg.senderId).name
	})

	const canQuote = computed(() => menuMsg.value?.type === 'text')
	const canRevoke = computed(() => menuMsg.value?.senderId === 'me')
	const canCopy = computed(() => menuMsg.value?.type === 'text' && !!menuMsg.value?.text)

	const menuPreview = computed(() => {
		const msg = menuMsg.value
		if (!msg) return ''
		if (msg.type === 'image') return '[图片]'
		if (msg.type === 'voice') return `[语音] ${msg.duration || 0}″`
		if (msg.type === 'video') return `[视频] ${msg.text || ''}`.trim()
		if (msg.type === 'location') return `[位置] ${msg.location?.name || ''}`.trim()
		if (msg.type === 'contact') {
			return `[名片] ${msg.contactCard?.remark || msg.contactCard?.name || ''}`.trim()
		}
		if (msg.type === 'redpacket') return `[红包] ${msg.payment?.note || '恭喜发财'}`
		if (msg.type === 'transfer') return `[转账] ¥${(msg.payment?.amount || 0).toFixed(2)}`
		return msg.text || ''
	})

	let replyTimer: ReturnType<typeof setTimeout> | null = null
	let typingTimer: ReturnType<typeof setTimeout> | null = null

	const EMOJIS = [
		'😀','😄','😁','😆','😊','🙂','😉','😍','🥰','😘','😜','🤪',
		'🤔','😐','😴','😮','🥱','😭','😂','🤣','😡','🥺','😎','🤓',
		'👍','👏','🙏','💪','🤝','✌️','🎉','❤️',
	]

	const moreActions = [
		{ label: '图片', icon: 'image', color: '#12B7F5' },
		{ label: '视频', icon: 'video', color: '#8E54E9' },
		{ label: '文件', icon: 'folder', color: '#4776E6' },
		{ label: '红包', icon: 'lucky-money', color: '#F5576C' },
		{ label: '转账', icon: 'transfer-circle', color: '#F0A020' },
		{ label: '拍摄', icon: 'camera', color: '#32C48D' },
		{ label: '位置', icon: 'location', color: '#FF9F1C' },
		{ label: '语音通话', icon: 'phone', color: '#8E54E9' },
		{ label: '视频通话', icon: 'video', color: '#0A9ED8' },
		{ label: '名片', icon: 'cardbag', color: '#7C828C' },
	]

	const REPLIES = [
		'收到～',
		'这个想法不错，我记一下。',
		'稍等，我看下日程。',
		'好呀，那就这么定了。',
		'哈哈哈哈，你也太逗了。',
		'我这边马上处理。',
		'嗯嗯，你说得对。',
		'晚点给你答复。',
	]

	const subtitle = computed(() => {
		if (!conv.value) return ''
		if (qqStore.typing[conv.value.id]) return '对方正在输入…'
		if (conv.value.type === 'group') return `${conv.value.members || 0} 人`
	 return conv.value.online ? '在线' : '离线'
	})

	const canSend = computed(() => draft.value.trim().length > 0)

	const dayOf = (msg: QQMessage) => msg.day || '今天'

	/** 跨天时在消息上方显示日期条 */
	function dayLabel(index: number) {
		const msg = messages.value[index]
		if (!msg) return ''
		if (index === 0) return dayOf(msg)
		return dayOf(msg) !== dayOf(messages.value[index - 1]) ? dayOf(msg) : ''
	}

	function clockMinutes(time: string): number | null {
		const match = /^(\d{1,2}):(\d{2})$/.exec(time || '')
		if (!match) return null
		return Number(match[1]) * 60 + Number(match[2])
	}

	/** 同一天内，与上一条间隔 5 分钟以上时显示时间 */
	function timeLabel(index: number) {
		const msg = messages.value[index]
		if (!msg || index === 0) return ''
		const prev = messages.value[index - 1]
		if (dayOf(msg) !== dayOf(prev)) return ''
		const current = clockMinutes(msg.time)
		const before = clockMinutes(prev.time)
		if (current === null || before === null) return ''
		return current - before >= 5 ? msg.time : ''
	}

	function statusLabel(msg: QQMessage) {
		if (msg.status === 'sending') return '发送中…'
		if (msg.status === 'sent') return '已送达'
		return conv.value?.type === 'group' ? '已送达' : '已读'
	}

	function jumpToMessage(msgId: string, toast = '') {
		const exists = messages.value.some((item) => item.id === msgId)
		if (!exists) {
			uni.showToast({ title: '原消息已撤回或不存在', icon: 'none' })
			return
		}
		scrollTarget.value = ''
		nextTick(() => {
			scrollTarget.value = `msg-${msgId}`
			highlightId.value = msgId
			if (highlightTimer) clearTimeout(highlightTimer)
			highlightTimer = setTimeout(() => {
				highlightId.value = ''
			}, 1400)
			if (toast) uni.showToast({ title: toast, icon: 'none' })
		})
	}

	/** 点催办气泡回到对应群活动名单面板 */
	function openRemindTarget(msg: QQMessage) {
		const target = msg.remind
		if (!target) return
		const base = (path: string, extra = '') => `/pages/qq/${path}/index?id=${msg.convId}${extra}`
		let url = ''
		if (target.kind === 'notice') url = base('notice', '&open=unread')
		else if (target.kind === 'checkin') url = base('group-checkin', '&open=pending')
		else if (target.kind === 'todo') url = base('group-todo', `&open=${target.itemId || ''}`)
		else if (target.kind === 'vote') url = base('group-vote', `&open=${target.itemId || ''}`)
		else url = base('group-album', `&open=${target.itemId || ''}`)
		uni.navigateTo({ url })
	}

	function jumpToQuote(source: { id?: string; name: string; text: string }) {
		if (!source.id) {
			uni.showToast({ title: '原消息已撤回或不存在', icon: 'none' })
			return
		}
		jumpToMessage(source.id, `已定位到 ${source.name} 的消息`)
	}

	function openHistory() {
		if (conv.value) goChatHistory(conv.value.id)
	}

	// 输入即存草稿，发送清空后消息列表里的「[草稿]」也会同步消失
	watch(draft, (value) => {
		if (conv.value) setConversationDraft(conv.value.id, value)
	})

	const ensureConversation = useConversationGuard(() => convId.value, {
		loadTitle: '会话不存在',
		showTitle: '会话已删除',
		// 删除好友后返回：先清掉旧聊天内容，避免回跳动画里闪出已删除的会话
		onGone: () => {
			conv.value = undefined
			messages.value = []
			draft.value = ''
		},
	})

	onLoad((options: any) => {
		convId.value = options?.id || ''
		conv.value = findConversation(convId.value)
		if (!ensureConversation()) return
		const target = conv.value
		if (!target) return
		draft.value = conversationDraftOf(convId.value)
		messages.value = getMessages(convId.value)
		// 在清空未读之前记下新消息起点，用于聊天页的「以下为新消息」分隔
		const unread = Math.max(0, target.unread || 0)
		newCount.value = Math.min(unread, messages.value.length)
		newFromIndex.value = newCount.value ? messages.value.length - newCount.value : -1
		// 从「我的群聊」重新进入被移除会话的群时，会话自动回到消息列表
		unhideConversation(convId.value)
		markConversationRead(convId.value)
		// 有未读时先停在「以下是新消息」分隔线，否则滑到最新消息
		nextTick(() => {
			if (newCount.value) {
				scrollTarget.value = ''
				nextTick(() => {
					scrollTarget.value = 'unread-divider'
				})
				return
			}
			scrollToBottom()
		})
	})

	onShow(() => {
		// 会话被删除时 useConversationGuard 已清空内容并回跳消息页，这里不再处理
		if (!conv.value) return
		const focusId = takeChatFocus(convId.value)
		if (!focusId) return
		nextTick(() => jumpToMessage(focusId, '已定位到聊天记录'))
	})

	onReady(() => {
		scrollToBottom()
	})

	onUnload(() => {
		if (replyTimer) clearTimeout(replyTimer)
		if (typingTimer) clearTimeout(typingTimer)
		if (highlightTimer) clearTimeout(highlightTimer)
		if (conv.value) {
			setConversationDraft(conv.value.id, draft.value)
			qqStore.typing[conv.value.id] = false
		}
		unbindLongPress()
	})

	function scrollToBottom() {
		// 卡片消息比普通文字高，滚到最后一条消息顶部会把卡片底部（来源行 / 脚注）
		// 留在输入栏后面；统一滚到底部锚点，让整张最新卡片完整露出。
		scrollTarget.value = ''
		nextTick(() => {
			scrollTarget.value = 'chat-bottom'
		})
	}

	function blockedByMute() {
		if (!groupMuted.value) return false
		uni.showToast({ title: '全员禁言中，仅群主和管理员可发言', icon: 'none' })
		return true
	}

	function send() {
		if (!canSend.value || !conv.value) return
		if (blockedByLeft()) return
		if (blockedByMute()) return
		const askMention = /在吗|@/.test(draft.value)
		const sent = sendText(conv.value.id, draft.value)
		if (sent && quote.value) sent.quote = { ...quote.value }
		quote.value = null
		draft.value = ''
		emojiOpen.value = false
		moreOpen.value = false
		messages.value = getMessages(conv.value.id)
		scrollToBottom()
		scheduleReply(askMention)
	}

	function scheduleReply(mentionBack = false) {
		if (!conv.value) return
		const id = conv.value.id
		if (replyTimer) clearTimeout(replyTimer)
		replyTimer = setTimeout(() => {
			qqStore.typing[id] = true
			if (typingTimer) clearTimeout(typingTimer)
			typingTimer = setTimeout(() => {
				qqStore.typing[id] = false
				const target = findConversation(id)
				let senderId = 'u_linjiahe'
				if (target?.type === 'group') {
					senderId = 'u_xujiashu'
				} else if (target) {
					senderId = target.targetId
				}
				const isMention = mentionBack && target?.type === 'group'
				const reply = isMention
					? `@${qqStore.user.name} 我在，马上看一下。`
					: REPLIES[Math.floor(Math.random() * REPLIES.length)]
				receiveText(id, senderId, reply, isMention)
				messages.value = getMessages(id)
				nextTick(() => scrollToBottom())
			}, 1200)
		}, 700)
	}

	function insertEmoji(emoji: string) {
		draft.value += emoji
	}

	function toggleEmoji() {
		emojiOpen.value = !emojiOpen.value
		moreOpen.value = false
		nextTick(() => scrollToBottom())
	}

	function toggleMore() {
		if (moreOpen.value) {
			moreOpen.value = false
			return
		}
		if (blockedByLeft()) return
		moreOpen.value = !moreOpen.value
		emojiOpen.value = false
		nextTick(() => scrollToBottom())
	}

	const DEMO_PHOTOS = [
		'/static/qq/m1.jpg',
		'/static/qq/m2.jpg',
		'/static/qq/m3.jpg',
		'/static/qq/m4.jpg',
		'/static/qq/m5.jpg',
		'/static/qq/m6.jpg',
	]

	const DEMO_VIDEOS = [
		{ cover: '/static/qq/m4.jpg', src: '/static/qq/clip-1.mp4', duration: 6, label: '露营随手拍' },
		{ cover: '/static/qq/m3.jpg', src: '/static/qq/clip-2.mp4', duration: 4, label: '江边夜景' },
		{ cover: '/static/qq/m6.jpg', src: '/static/qq/clip-3.mp4', duration: 6, label: '海边落日' },
	]
	const videoPick = ref(0)

	const DEMO_PLACES: (QQLocationInfo & { distance: string })[] = [
		{
			name: '云龙湖风景区',
			address: '泉山区湖东路 1 号',
			lat: 34.2408,
			lng: 117.1712,
			category: '风景名胜',
			distance: '120m',
		},
		{
			name: '拾光咖啡（云龙湖店）',
			address: '泉山区湖滨路 18 号',
			lat: 34.2456,
			lng: 117.1748,
			category: '咖啡厅',
			distance: '480m',
		},
		{
			name: '彭城广场',
			address: '鼓楼区淮海东路 29 号',
			lat: 34.2611,
			lng: 117.1883,
			category: '商圈',
			distance: '1.2km',
		},
		{
			name: '徐州博物馆',
			address: '云龙区和平路 118 号',
			lat: 34.2554,
			lng: 117.1946,
			category: '文化场馆',
			distance: '2.4km',
		},
	]

	function onMore(label: string) {
		if (blockedByMute()) return
		if (label === '图片') {
			photoOpen.value = true
			moreOpen.value = false
			return
		}
		if (label === '文件') {
			sendFile()
			return
		}
		if (label === '视频') {
			sendVideo()
			return
		}
		if (label === '红包' || label === '转账') {
			openPaySheet(label === '红包' ? 'redpacket' : 'transfer')
			return
		}
		if (label === '位置') {
			moreOpen.value = false
			emojiOpen.value = false
			locationOpen.value = true
			return
		}
		if (label === '名片') {
			moreOpen.value = false
			emojiOpen.value = false
			contactKeyword.value = ''
			contactOpen.value = true
			return
		}
		uni.showToast({ title: `演示：${label}`, icon: 'none' })
	}

	function sendVideo() {
		if (!conv.value) return
		const item = DEMO_VIDEOS[videoPick.value % DEMO_VIDEOS.length]
		videoPick.value += 1
		sendVideoMessage(conv.value.id, item.cover, item.duration, item.label, item.src)
		messages.value = getMessages(conv.value.id)
		moreOpen.value = false
		emojiOpen.value = false
		scrollToBottom()
		scheduleReply()
		uni.showToast({ title: '已发送视频消息', icon: 'none' })
	}

	function sendLocation(place: QQLocationInfo) {
		if (!conv.value) return
		sendLocationMessage(conv.value.id, place)
		messages.value = getMessages(conv.value.id)
		locationOpen.value = false
		moreOpen.value = false
		emojiOpen.value = false
		scrollToBottom()
		scheduleReply()
		uni.showToast({ title: '已发送位置', icon: 'none' })
	}

	function openLocation(msg: QQMessage) {
		if (multiMode.value || !msg.location) return
		locationDetail.value = msg
	}

	function closeLocation() {
		locationDetail.value = null
	}

	function navigateLocation() {
		uni.showToast({ title: '演示：已唤起地图导航', icon: 'none' })
	}

	function sendContact(user: QQUser) {
		if (!conv.value) return
		sendContactCard(conv.value.id, user)
		messages.value = getMessages(conv.value.id)
		contactOpen.value = false
		contactKeyword.value = ''
		scrollToBottom()
		scheduleReply()
		uni.showToast({ title: '已发送名片', icon: 'none' })
	}

	function openContactCard(msg: QQMessage) {
		if (multiMode.value || !msg.contactCard) return
		goUserDetail(msg.contactCard.id)
	}

	function openPaySheet(kind: 'redpacket' | 'transfer') {		if (!conv.value) return
		if (kind === 'transfer' && conv.value.type !== 'single') {
			uni.showToast({ title: '群聊暂不支持转账，试试发红包', icon: 'none' })
			return
		}
		payKind.value = kind
		payAmount.value = kind === 'redpacket' ? '8.88' : '52.00'
		payNote.value = ''
		moreOpen.value = false
		emojiOpen.value = false
	}

	function closePaySheet() {
		payKind.value = ''
	}

	function confirmPay() {
		if (!conv.value || !payKind.value) return
		const amount = Number(payAmount.value)
		if (!Number.isFinite(amount) || amount <= 0) {
			uni.showToast({ title: '请输入正确的金额', icon: 'none' })
			return
		}
		if (payKind.value === 'redpacket' || payKind.value === 'transfer') {
			const sent =
				payKind.value === 'redpacket'
					? sendRedPacket(conv.value.id, amount, payNote.value)
					: sendTransfer(conv.value.id, amount, payNote.value)
			if (!sent) {
				uni.showToast({ title: '零钱余额不足，请先去钱包充值', icon: 'none' })
				return
			}
		}
		const sentKind = payKind.value
		payKind.value = ''
		messages.value = getMessages(conv.value.id)
		scrollToBottom()
		scheduleReply()
		uni.showToast({
			title: sentKind === 'redpacket' ? '红包已发送' : '转账已发送',
			icon: 'none',
		})
	}

	function openPayCard(msg: QQMessage) {
		if (multiMode.value || !msg.payment || !conv.value) return
		if (msg.senderId === 'me') {
			uni.showToast({
				title: msg.type === 'redpacket' ? '你发出的红包，等待领取' : '转账已发出，等待收款',
				icon: 'none',
			})
			return
		}
		payCardMsg.value = msg
		payOpened.value = msg.payment.status === 'received'
	}

	function closePayCard() {
		payCardMsg.value = null
		payOpened.value = false
	}

	function confirmPayCard() {
		if (!payCardMsg.value || !conv.value) return
		receivePayment(conv.value.id, payCardMsg.value.id)
		payOpened.value = true
		messages.value = getMessages(conv.value.id)
		uni.showToast({
			title: payCardMsg.value.type === 'redpacket' ? '红包已存入零钱' : '已确认收款',
			icon: 'none',
		})
	}

	function videoContext() {
		return uni.createVideoContext('chat-video-player')
	}

	function openVideo(msg: QQMessage) {
		if (multiMode.value) return
		videoMsg.value = msg
		videoPlaying.value = true
		videoCurrent.value = 0
		videoTotal.value = msg.videoSrc ? 0 : msg.duration || 0
		// H5 上 uni-video 的 autoplay 不一定会自己响，静音后主动 play 一次，点开就能播
		if (msg.videoSrc) {
			nextTick(() => {
				try {
					videoContext().play()
				} catch {
					/* 组件还没挂上就交给 autoplay 兜底 */
				}
			})
		}
	}

	function closeVideo() {
		if (videoMsg.value?.videoSrc) {
			try {
				videoContext().pause()
			} catch {
				/* 视频组件可能已经卸载，忽略 */
			}
		}
		videoMsg.value = null
		videoPlaying.value = false
		videoCurrent.value = 0
		videoTotal.value = 0
	}

	function toggleVideo() {
		videoPlaying.value = !videoPlaying.value
		if (!videoMsg.value?.videoSrc) return
		const ctx = videoContext()
		if (videoPlaying.value) ctx.play()
		else ctx.pause()
	}

	function onVideoTime(event: { detail?: { currentTime?: number; duration?: number } }) {
		videoCurrent.value = event.detail?.currentTime || 0
		videoTotal.value = event.detail?.duration || 0
	}

	function onVideoEnded() {
		videoPlaying.value = false
	}

	function videoClock(seconds = 0) {
		const total = Math.max(0, Math.round(seconds))
		const minute = Math.floor(total / 60)
		const second = String(total % 60).padStart(2, '0')
		return `${minute}:${second}`
	}

	function dismissMention() {
		if (lastMention.value) dismissedMentionId.value = lastMention.value.id
	}

	function jumpToMention() {
		const msg = lastMention.value
		if (!msg) return
		scrollTarget.value = ''
		nextTick(() => {
			scrollTarget.value = `msg-${msg.id}`
		})
	}

	function sendPhoto(path: string) {
		if (!conv.value) return
		appendMessage(conv.value.id, {
			id: `msg-img-${Date.now()}`,
			convId: conv.value.id,
			senderId: 'me',
			type: 'image',
			image: path,
			text: '[图片]',
			time: nowTime(),
		})
		messages.value = getMessages(conv.value.id)
		photoOpen.value = false
		moreOpen.value = false
		emojiOpen.value = false
		scrollToBottom()
		scheduleReply()
	}

	function sendFile() {
		if (!conv.value) return
		appendMessage(conv.value.id, {
			id: `msg-file-${Date.now()}`,
			convId: conv.value.id,
			senderId: 'me',
			type: 'file',
			text: '需求评审-2024Q4.pdf',
			file: { name: '需求评审-2024Q4.pdf', size: '2.4 MB', kind: 'PDF' },
			time: nowTime(),
		})
		messages.value = getMessages(conv.value.id)
		moreOpen.value = false
		scrollToBottom()
		scheduleReply()
		uni.showToast({ title: '已发送文件', icon: 'none' })
	}

	function startRecord() {
		if (blockedByMute()) return
		recording.value = true
		recordStart = Date.now()
	}

	function endRecord() {
		if (!recording.value) return
		recording.value = false
		const duration = Math.round((Date.now() - (recordStart || Date.now())) / 1000)
		if (duration < 1) {
			uni.showToast({ title: '说话时间太短', icon: 'none' })
			return
		}
		if (!conv.value) return
		appendMessage(conv.value.id, {
			id: `msg-voice-${Date.now()}`,
			convId: conv.value.id,
			senderId: 'me',
			type: 'voice',
			duration,
			time: nowTime(),
		})
		messages.value = getMessages(conv.value.id)
		scrollToBottom()
		uni.showToast({ title: `已发送语音 ${duration}″`, icon: 'none' })
		scheduleReply()
	}

	function playVoice(msg: QQMessage) {
		if (multiMode.value) return
		if (playingId.value === msg.id) {
			playingId.value = ''
			if (playTimer) clearTimeout(playTimer)
			return
		}
		playingId.value = msg.id
		if (playTimer) clearTimeout(playTimer)
		playTimer = setTimeout(() => {
			playingId.value = ''
		}, Math.max(1.6, Math.min(6, msg.duration || 1)) * 1000)
	}

	function previewImage(url: string) {
		if (multiMode.value) return
		uni.previewImage({ urls: [url] })
	}

	/** 把 @全体成员 与 @成员昵称 从正文里拆出来单独着色 */
	function textSegments(text: string) {
		const special = '@全体成员'
		if (text.includes(special)) {
			return text
				.split(new RegExp(`(${special})`, 'g'))
				.filter((seg) => seg.length > 0)
				.map((seg) => ({ text: seg, at: seg === special }))
		}
		return [{ text, at: false }]
	}

	function messageSegments(msg: QQMessage) {
		const text = msg.text || ''
		if (!msg.mentionNames?.length) return textSegments(text)
		const names = [...msg.mentionNames].sort((a, b) => b.length - a.length)
		const pattern = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}))`, 'g')
		return text
			.split(pattern)
			.filter((seg) => seg.length > 0)
			.map((seg) => ({ text: seg, at: names.some((n) => seg === `@${n}`) }))
	}

	function previewMessageImages(msg: QQMessage) {
		if (multiMode.value) return
		if (msg.image) uni.previewImage({ urls: [msg.image] })
	}

	function isLongMergeText(item: QQMergeItem) {
		return item.type === 'text' && (item.text || '').length > 72
	}

	function mergeTextOf(item: QQMergeItem, index: number) {
		const text = item.text || item.preview || ''
		if (!isLongMergeText(item) || mergeExpandIndex.value === index) return text
		return `${text.slice(0, 72).trimEnd()}…`
	}

	function toggleMergeText(index: number) {
		mergeExpandIndex.value = mergeExpandIndex.value === index ? -1 : index
	}

	function previewMergeImage(item: QQMergeItem) {
		if (!item.image) return
		uni.previewImage({ urls: [item.image] })
	}

	function mergeGroupStart(index: number) {
		const items = mergeOpen.value?.mergeItems || []
		const current = items[index]
		const previous = items[index - 1]
		return !previous || !current || previous.senderId !== current.senderId
	}

	function mergeGroupEnd(index: number) {
		const items = mergeOpen.value?.mergeItems || []
		const current = items[index]
		const next = items[index + 1]
		return !next || !current || next.senderId !== current.senderId
	}

	function openProfile(senderId: string) {
		if (multiMode.value || senderId === 'me') return
		goUserDetail(senderId)
	}

	/** 文件气泡：能渲染的（PDF/图片/文本）新标签预览，表格文档压缩包直接落盘下载 */
	function openFileMsg(msg: QQMessage) {
		if (multiMode.value) return
		const file = msg.file
		if (!file || !file.url) {
			uni.showToast({ title: `「${msg.text}」是演示条目，没有真实文件`, icon: 'none' })
			return
		}
		openRealFile({ url: file.url, name: file.name, kind: file.kind })
	}

	function openGroupCard(card: QQGroupCard) {
		if (multiMode.value || !conv.value) return
		if (card.deleted) {
			uni.showToast({ title: card.deletedHint || '原内容已被删除', icon: 'none' })
			return
		}
		if (card.kind === 'merge') {
			mergeOpen.value = card
			mergeExpandIndex.value = -1
			return
		}
		if (card.kind === 'todo') return goGroupTodo(conv.value.id)
		if (card.kind === 'vote') return goGroupVote(conv.value.id)
		if (card.kind === 'channel' && card.channelId) {
			return goChannelDetail(card.channelId, card.refId)
		}
		if (card.kind === 'article') {
			return goOfficialArticle(card.refId)
		}
		if (card.kind === 'group-album') {
			goGroupAlbum(conv.value.id)
			return
		}
		if (card.kind === 'album' && card.albumId) {
			return goZoneAlbum(card.albumId, card.albumOwnerId || 'me', card.refId)
		}
		if (card.kind === 'moment' && card.momentId) {
			return goMomentDetail(card.momentId)
		}
		goGroupCheckin(conv.value.id)
	}

	function momentAlbumOf(card: QQGroupCard) {
		if (card.kind !== 'moment' || !card.albumId || !card.albumName) return null
		const ownerId = card.albumOwnerId || 'me'
		const album = zoneAlbumById(ownerId, card.albumId)
		const photo = album?.photos.find((item) => item.url === card.photoUrl)
		const current = card.photoUrl ? zoneAlbumPhotoByUrl(ownerId, card.photoUrl) : undefined
		const relocated = current && (!album || current.album.id !== album.id) ? current.album : undefined
		const sourceDeleted = !!card.albumDeleted || !album
		return {
			id: (relocated || album)?.id || card.albumId,
			ownerId,
			name: album?.name || card.albumName,
			relocatedName: relocated?.name || '',
			sourceDeleted,
			count: album?.photos.length || 0,
			photoId: (relocated ? current?.photo.id : photo?.id) || '',
			thumb:
				(relocated ? current?.photo.url : photo?.url) ||
				(album ? zoneAlbumCover(album) : card.photoUrl || ''),
			// 只有原相册失效且照片确实找不回来时，才彻底变成灰色不可点击
			deleted: sourceDeleted && !relocated,
		}
	}

	function momentAlbumText(card: QQGroupCard) {
		const info = momentAlbumOf(card)
		if (!info) return ''
		if (info.deleted) return `原相册「${info.name}」已删除`
		if (info.sourceDeleted && info.relocatedName) {
			return `原相册「${info.name}」已删除 · 照片移至「${info.relocatedName}」`
		}
		if (info.relocatedName) return `来自「${info.name}」·移至「${info.relocatedName}」`
		return `来自「${info.name}」 · 共 ${info.count} 张`
	}

	/** 单张照片分享卡记住原相册，照片被跨相册移动后展示来源与当前位置 */
	function albumCardRelocation(card: QQGroupCard) {
		if (card.kind !== 'album' || !card.refId || !card.albumId || !card.originAlbumId) return null
		const ownerId = card.albumOwnerId || 'me'
		const current = zoneAlbumById(ownerId, card.albumId)
		const origin = zoneAlbumById(ownerId, card.originAlbumId)
		const fromName = origin?.name || card.originAlbumName || ''
		const toName = current?.name || ''
		if (!fromName || !toName || fromName === toName) return null
		return { fromName, toName, fromDeleted: !origin }
	}

	function openCardOrigin(card: QQGroupCard, msgId: string, e?: Event) {
		e?.stopPropagation()
		if (multiMode.value) {
			const msg = messages.value.find((item) => item.id === msgId)
			if (msg && msg.type !== 'system') toggleSelect(msgId)
			return
		}
		const info = albumCardRelocation(card)
		if (!info || !card.originAlbumId) return
		if (info.fromDeleted) {
			uni.showToast({ title: '原相册已删除', icon: 'none' })
			return
		}
		const query = [
			`id=${encodeURIComponent(card.originAlbumId)}`,
			`owner=${encodeURIComponent(card.albumOwnerId || 'me')}`,
			'sourceMoved=1',
			`sourceAlbum=${encodeURIComponent(card.albumId || '')}`,
			`sourceName=${encodeURIComponent(info.toName)}`,
		]
		if (card.refId) query.push(`sourcePhoto=${encodeURIComponent(card.refId)}`)
		uni.navigateTo({ url: `/pages/qq/zone-album/index?${query.join('&')}` })
	}

	function momentAlbumMissing(card: QQGroupCard) {
		return !!momentAlbumOf(card)?.deleted
	}

	function momentAlbumRecovered(card: QQGroupCard) {
		const info = momentAlbumOf(card)
		return !!info && info.sourceDeleted && !info.deleted
	}

	function momentAlbumThumb(card: QQGroupCard) {
		return momentAlbumOf(card)?.thumb || ''
	}

	function openMomentAlbum(card: QQGroupCard, e?: Event) {
		e?.stopPropagation()
		if (multiMode.value) return
		const info = momentAlbumOf(card)
		if (!info) return
		if (info.deleted) {
			uni.showToast({ title: '原相册已删除', icon: 'none' })
			return
		}
		goZoneAlbum(info.id, info.ownerId, info.photoId)
	}

	function chatInfo() {
		if (conv.value?.type === 'group') return goGroupInfo(conv.value.id)
		if (conv.value?.type === 'single') return goChatInfo(conv.value.id)
		uni.showToast({ title: '演示：聊天信息设置', icon: 'none' })
	}

	function openNotice() {
		if (conv.value?.type !== 'group') return
		goNotice(conv.value.id)
	}

	const groupNotice = computed(() => {
		if (conv.value?.type !== 'group') return ''
		return conv.value.notice || '暂无群公告'
	})

	/* ---------------- 长按菜单 ---------------- */

	function openMenu(msgId: string) {
		if (multiMode.value) return
		const msg = messages.value.find((m) => m.id === msgId)
		if (!msg || msg.type === 'system') return
		menuMsg.value = msg
		menuOpen.value = true
		emojiOpen.value = false
		moreOpen.value = false
	}

	function closeMenu() {
		menuOpen.value = false
	}

	function copyBySelection(text: string) {
		try {
			const area = document.createElement('textarea')
			area.value = text
			area.style.position = 'fixed'
			area.style.left = '-9999px'
			area.style.top = '0'
			area.setAttribute('readonly', '')
			document.body.appendChild(area)
			area.select()
			const ok = document.execCommand('copy')
			document.body.removeChild(area)
			return ok
		} catch (e) {
			return false
		}
	}

	function onCopy() {
		const text = menuMsg.value?.text || ''
		if (!text) {
			uni.showToast({ title: '该消息暂不支持复制', icon: 'none' })
			return
		}
		const finish = (copied: boolean) => {
			closeMenu()
			uni.showToast({ title: copied ? '已复制到剪贴板' : '复制失败，请长按选择文本', icon: 'none' })
		}
		const clipboard = navigator.clipboard
		if (clipboard && typeof clipboard.writeText === 'function') {
			clipboard
				.writeText(text)
				.then(() => finish(true))
				.catch(() => finish(copyBySelection(text)))
			return
		}
		finish(copyBySelection(text))
	}

	function onQuote() {
		const msg = menuMsg.value
		if (!msg || msg.type !== 'text' || !msg.text) return
		const name =
			msg.senderId === 'me' ? qqStore.user.name : msg.senderName || findUser(msg.senderId).name
		quote.value = { id: msg.id, name, text: msg.text }
		closeMenu()
	}

	function onRevoke() {
		const msg = menuMsg.value
		if (!msg || !conv.value || msg.senderId !== 'me') return
		const id = conv.value.id
		if (!revokeMessage(id, msg.id)) return
		messages.value = getMessages(id)
		closeMenu()
		scrollToBottom()
	}

	function onDeleteMessage() {
		const msg = menuMsg.value
		if (!msg || !conv.value) return
		removeMessage(conv.value.id, msg.id)
		messages.value = getMessages(conv.value.id)
		closeMenu()
		scrollToBottom()
	}

	/* ---------------- 多选 / 批量操作 ---------------- */

	function enterMulti() {
		const msg = menuMsg.value
		if (!msg) return
		multiMode.value = true
		selectedIds.value = [msg.id]
		menuOpen.value = false
		emojiOpen.value = false
		moreOpen.value = false
		photoOpen.value = false
	}

	function exitMulti() {
		multiMode.value = false
		selectedIds.value = []
		deleteConfirmOpen.value = false
		forwardOpen.value = false
	}

	function isSelected(msgId: string) {
		return selectedIds.value.includes(msgId)
	}

	function toggleSelect(msgId: string) {
		selectedIds.value = isSelected(msgId)
			? selectedIds.value.filter((id) => id !== msgId)
			: [...selectedIds.value, msgId]
	}

	function onRowTap(msgId: string) {
		if (!multiMode.value) return
		const msg = messages.value.find((item) => item.id === msgId)
		if (!msg || msg.type === 'system') return
		toggleSelect(msgId)
	}

	function openDeleteConfirm() {
		if (!selectedCount.value) return
		deleteConfirmOpen.value = true
	}

	function closeDeleteConfirm() {
		deleteConfirmOpen.value = false
	}

	function confirmDeleteSelected() {
		if (!conv.value || !selectedCount.value) return
		const count = removeMessages(conv.value.id, selectedIds.value)
		messages.value = getMessages(conv.value.id)
		deleteConfirmOpen.value = false
		multiMode.value = false
		selectedIds.value = []
		uni.showToast({ title: `已删除 ${count} 条消息`, icon: 'none' })
	}

	/* ---------------- 失效分享卡片清理 ---------------- */

	function openCleanConfirm() {
		if (!deletedCardCount.value) return
		cleanConfirmOpen.value = true
	}

	function closeCleanConfirm() {
		cleanConfirmOpen.value = false
	}

	function finishCleanDeletedCards(count: number) {
		if (conv.value) messages.value = getMessages(conv.value.id)
		cleanConfirmOpen.value = false
		if (!count) return
		uni.showToast({ title: `已清理 ${count} 张失效卡片`, icon: 'none' })
		scrollToBottom()
	}

	function confirmCleanDeletedCards() {
		if (!conv.value || !deletedCardCount.value) return
		finishCleanDeletedCards(clearDeletedChatCards(conv.value.id))
	}

	function confirmCleanAllDeletedCards() {
		if (!allDeletedCardCount.value) return
		finishCleanDeletedCards(clearDeletedChatCards())
	}

	function openForwardPicker() {
		if (!selectedCount.value) return
		forwardMulti.value = false
		forwardTargetIds.value = []
		mergeOpen.value = null
		forwardOpen.value = true
	}

	function closeForwardPicker() {
		forwardOpen.value = false
		forwardMulti.value = false
		forwardTargetIds.value = []
	}

	function toggleForwardMulti() {
		forwardMulti.value = !forwardMulti.value
		forwardTargetIds.value = []
	}

	function toggleForwardTarget(targetConvId: string) {
		const index = forwardTargetIds.value.indexOf(targetConvId)
		if (index >= 0) {
			forwardTargetIds.value.splice(index, 1)
			return
		}
		forwardTargetIds.value.push(targetConvId)
	}

	function forwardTo(targetConvId: string) {
		if (!conv.value || !selectedCount.value) return
		const target = findConversation(targetConvId)
		const count = forwardMessages(conv.value.id, selectedIds.value, targetConvId)
		forwardOpen.value = false
		multiMode.value = false
		selectedIds.value = []
		uni.showToast({
			title: count ? `已转发 ${count} 条到 ${target?.name || '会话'}` : '没有可转发的消息',
			icon: 'none',
		})
	}

	function sendMergedForward() {
		if (!conv.value || !selectedCount.value || !forwardTargetCount.value) return
		const count = forwardMergedMessages(conv.value.id, selectedIds.value, forwardTargetIds.value)
		const targets = forwardTargetCount.value
		closeForwardPicker()
		multiMode.value = false
		selectedIds.value = []
		uni.showToast({
			title: count ? `已合并 ${count} 条到 ${targets} 个聊天` : '没有可转发的消息',
			icon: 'none',
		})
	}

	function msgIdFromEvent(event: Event): string | null {
		const target = event.target as HTMLElement | null
		if (!target || typeof target.closest !== 'function') return null
		const row = target.closest('[data-msg]') as HTMLElement | null
		return row ? row.getAttribute('data-msg') : null
	}

	function handleContextMenu(event: MouseEvent) {
		if (multiMode.value) {
			event.preventDefault()
			return
		}
		const id = msgIdFromEvent(event)
		if (!id) return
		event.preventDefault()
		openMenu(id)
	}

	function handleTouchStart(event: TouchEvent) {
		if (multiMode.value) return
		const id = msgIdFromEvent(event)
		if (!id) return
		if (pressTimer) clearTimeout(pressTimer)
		pressTimer = setTimeout(() => openMenu(id), 480)
	}

	function clearPressTimer() {
		if (pressTimer) {
			clearTimeout(pressTimer)
			pressTimer = null
		}
	}

	onMounted(() => {
		document.addEventListener('contextmenu', handleContextMenu)
		document.addEventListener('touchstart', handleTouchStart, { passive: true })
		document.addEventListener('touchend', clearPressTimer)
		document.addEventListener('touchmove', clearPressTimer)
	})

	function unbindLongPress() {
		document.removeEventListener('contextmenu', handleContextMenu)
		document.removeEventListener('touchstart', handleTouchStart)
		document.removeEventListener('touchend', clearPressTimer)
		document.removeEventListener('touchmove', clearPressTimer)
		clearPressTimer()
	}

	function callVoice() {
		if (!conv.value) return
		goCall(conv.value.id, 'voice')
	}

	function callVideo() {
		if (!conv.value) return
		goCall(conv.value.id, 'video')
	}
</script>

<template>
	<view class="chat-page" :class="`chat-font--${qqStore.setting.fontScale}`">
		<qq-navbar
			:title="headerTitle"
			:subtitle="multiMode ? '点击消息选择' : subtitle"
			bg="#F7F8FA"
			:border="true"
		>
			<template #right>
				<view v-if="multiMode" class="chat-hd-text" @tap="exitMulti">取消</view>
				<template v-else>
					<view class="chat-hd-icon" @tap="openHistory">
						<tn-icon name="search" size="19px" color="tn-grey-dark" />
					</view>
					<view class="chat-hd-icon" @tap="callVoice">
						<tn-icon name="phone" size="19px" color="tn-grey-dark" />
					</view>
					<view class="chat-hd-icon" @tap="callVideo">
						<tn-icon name="video" size="20px" color="tn-grey-dark" />
					</view>
					<view class="chat-hd-icon" @tap="chatInfo">
						<tn-icon name="more-horizontal" size="20px" color="tn-grey-dark" />
					</view>
				</template>
			</template>
		</qq-navbar>

		<!-- 全员禁言提示 -->
		<view v-if="groupMuted" class="chat-mute">
			<tn-icon name="notice-no" size="14px" color="#FF9F1C" />
			<text class="chat-mute__text">全员禁言中，仅群主和管理员可发言</text>
		</view>

		<!-- 群公告条 -->
		<view v-if="conv?.type === 'group'" class="chat-notice" @tap="openNotice">
			<tn-icon name="notice-fill" size="15px" color="#12B7F5" />
			<text class="chat-notice__tag">群公告</text>
			<text class="chat-notice__text">{{ groupNotice }}</text>
			<tn-icon name="right" size="12px" color="#9AA0A8" />
		</view>

		<!-- @ 我提醒 -->
		<view v-if="showMentionBanner && !multiMode" class="chat-mention" @tap="jumpToMention">
			<view class="chat-mention__icon">
				<text>@</text>
			</view>
			<view class="chat-mention__main">
				<text class="chat-mention__title">{{ mentionSender }} 在群聊中@了你</text>
				<text class="chat-mention__sub">点这里定位到消息</text>
			</view>
			<text class="chat-mention__close" @tap.stop="dismissMention">知道了</text>
		</view>

		<!-- 消息区 -->
		<scroll-view
			class="chat-body"
			:class="`chat-bg--${qqStore.setting.chatBackground}`"
			scroll-y
			:scroll-into-view="scrollTarget"
			:scroll-with-animation="true"
		>
			<template v-for="(msg, index) in messages" :key="msg.id">
				<view v-if="dayLabel(index)" class="chat-date">
					<text>{{ dayLabel(index) }}</text>
				</view>

				<view v-if="index === newFromIndex && newCount" id="unread-divider" class="chat-unread">
					<view class="chat-unread__line" />
					<text class="chat-unread__text">以下是 {{ newCount }} 条新消息</text>
					<view class="chat-unread__line" />
				</view>

				<view v-if="timeLabel(index)" class="chat-time">
					<text>{{ timeLabel(index) }}</text>
				</view>

				<view
					:id="`msg-${msg.id}`"
					:data-msg="msg.id"
					class="chat-row"
					:class="{
						'chat-row--self': msg.senderId === 'me',
						'chat-row--mention': msg.mentionsMe,
						'chat-row--multi': multiMode && msg.type !== 'system',
						'chat-row--selected': multiMode && isSelected(msg.id),
						'chat-row--flash': highlightId === msg.id,
					}"
					@tap="onRowTap(msg.id)"
				>
				<view
					v-if="multiMode && msg.type !== 'system'"
					class="chat-pick"
					:class="{ 'chat-pick--on': isSelected(msg.id) }"
				>
					<view class="chat-pick__dot" />
				</view>

				<!-- 系统提示 -->
				<view v-if="msg.type === 'system'" class="chat-system">
					<text class="chat-system__text">{{ msg.text }}</text>
				</view>

				<template v-else>
					<view class="chat-avatar" @tap="openProfile(msg.senderId)">
						<qq-avatar
							:name="msg.senderId === 'me' ? qqStore.user.name : findUser(msg.senderId).name"
							:from="msg.senderId === 'me' ? qqStore.user.avatarFrom : findUser(msg.senderId).avatarFrom"
							:to="msg.senderId === 'me' ? qqStore.user.avatarTo : findUser(msg.senderId).avatarTo"
							:size="36"
						/>
					</view>

					<view class="chat-content">
						<view
							v-if="msg.senderId !== 'me' && conv?.type === 'group'"
							class="chat-sender-row"
						>
							<text class="chat-sender">
								{{ msg.senderName || findUser(msg.senderId).name }}
							</text>
							<text v-if="msg.mentionsMe" class="chat-at-tag">@我</text>
						</view>

						<view
							v-if="msg.type === 'text'"
							class="chat-bubble"
							:class="msg.senderId === 'me' ? 'chat-bubble--self' : 'chat-bubble--other'"
							@tap="openRemindTarget(msg)"
						>
							<view
								v-if="msg.quote"
								class="chat-quote-block"
								:class="{ 'chat-quote-block--self': msg.senderId === 'me' }"
								@tap="jumpToQuote(msg.quote)"
							>
								<text class="chat-quote-block__text">
									{{ msg.quote.name }}：{{ msg.quote.text }}
								</text>
								<text class="chat-quote-block__hint">点击定位</text>
							</view>
							<view class="chat-text">
								<text
									v-for="(seg, si) in messageSegments(msg)"
									:key="si"
									:class="{ 'chat-text__at': seg.at }"
								>{{ seg.text }}</text>
							</view>
								<text v-if="msg.remind" class="chat-remind-hint">点击查看名单 ›</text>
						</view>

						<view
							v-else-if="msg.type === 'image'"
							class="chat-bubble chat-bubble--image"
							:class="msg.senderId === 'me' ? 'chat-bubble--self' : 'chat-bubble--other'"
							@tap="previewMessageImages(msg)"
						>
							<image class="chat-image" :src="msg.image" mode="aspectFill" />
						</view>

						<view
							v-else-if="msg.type === 'voice'"
							class="chat-bubble chat-bubble--voice"
							:class="[
								msg.senderId === 'me' ? 'chat-bubble--self' : 'chat-bubble--other',
								{ 'chat-bubble--playing': playingId === msg.id },
							]"
							:style="{ width: `${Math.min(210, 84 + (msg.duration || 0) * 6)}px` }"
							@tap="playVoice(msg)"
						>
							<tn-icon name="voice" size="16px" :color="msg.senderId === 'me' ? 'tn-white' : 'tn-grey-dark'" />
							<view class="voice-waves">
								<view v-for="i in 6" :key="i" class="voice-wave" :style="{ height: `${8 + (i % 3) * 4}px` }" />
							</view>
							<text class="voice-duration">{{ msg.duration }}″</text>
						</view>

						<view
							v-else-if="msg.type === 'file'"
							class="chat-bubble chat-file"
							:class="msg.senderId === 'me' ? 'chat-bubble--self' : 'chat-bubble--other'"
							@tap="openFileMsg(msg)"
						>
							<tn-icon name="folder" size="20px" color="#4776E6" />
							<view class="chat-file__main">
								<text class="chat-file__name">{{ msg.text }}</text>
								<text v-if="msg.file" class="chat-file__meta">{{ msg.file.size }} · {{ msg.file.kind }}</text>
							</view>
							<text v-if="msg.file?.url" class="chat-file__real">可看</text>
						</view>

						<view
							v-else-if="msg.type === 'group-card' && msg.card"
							class="chat-group-card"
							:class="[
								msg.senderId === 'me' ? 'chat-group-card--self' : 'chat-group-card--other',
								{ 'chat-group-card--deleted': msg.card.deleted },
							]"
							@tap="openGroupCard(msg.card)"
						>
							<view class="gc-head">
								<image
									v-if="(msg.card.kind === 'album' || msg.card.kind === 'moment') && msg.card.photoUrl"
									class="gc-photo"
									:src="msg.card.photoUrl"
									mode="aspectFill"
								/>
								<view
									v-else
									class="gc-icon"
									:class="`gc-icon--${msg.card.kind}`"
								>
									<tn-icon
										:name="msg.card.kind === 'todo' ? 'success-circle' : msg.card.kind === 'vote' ? 'comment' : msg.card.kind === 'channel' ? 'team' : msg.card.kind === 'article' ? 'message' : msg.card.kind === 'moment' ? 'message' : msg.card.kind === 'group-album' ? 'image' : msg.card.kind === 'merge' ? 'message' : 'check'"
										size="18px"
										color="#FFFFFF"
									/>
								</view>
								<view class="gc-main">
									<text
										class="gc-title"
										:class="{
											'gc-title--album': msg.card.kind === 'album',
											'gc-title--moment': msg.card.kind === 'moment',
											'gc-title--deleted': msg.card.deleted,
										}"
									>{{ msg.card.title }}</text>
									<text class="gc-sub">
										{{ msg.card.deleted ? (msg.card.deletedSub || '原说说已被作者删除') : msg.card.sub }}
									</text>
									<text
										v-if="msg.card.kind === 'album' && !msg.card.refId && msg.card.desc && !msg.card.deleted"
										class="gc-desc"
									>
										{{ msg.card.desc }}
									</text>
									<view v-if="cardDueTagOf(msg.card)" class="gc-due-row">
										<text
											class="gc-due"
											:class="`gc-due--${cardDueTagOf(msg.card)}`"
											>{{ cardDueTagText(msg.card) }}</text
										>
									</view>
								</view>
								<tn-icon
									v-if="!msg.card.deleted"
									name="right"
									size="13px"
									color="#C9CDD4"
								/>
								<tn-icon v-else name="warning" size="13px" color="#C9CDD4" />
							</view>
							<view
								v-if="!msg.card.deleted && albumCardRelocation(msg.card)"
								class="gc-relocation"
								:class="{ 'gc-relocation--link': !albumCardRelocation(msg.card)?.fromDeleted }"
								@tap.stop="openCardOrigin(msg.card, msg.id, $event)"
							>
								<text class="gc-relocation__glyph">↪</text>
								<view class="gc-relocation__body">
									<view class="gc-relocation__line">
										<text class="gc-relocation__text">{{ albumCardRelocation(msg.card)?.fromDeleted ? '原相册' : '来自' }}「{{ albumCardRelocation(msg.card)?.fromName }}」</text>
										<text
											class="gc-relocation__readonly"
											:class="{
												'gc-relocation__readonly--deleted': albumCardRelocation(msg.card)?.fromDeleted,
												'gc-relocation__readonly--multi': multiMode && !albumCardRelocation(msg.card)?.fromDeleted && !isSelected(msg.id),
												'gc-relocation__readonly--selected': multiMode && isSelected(msg.id) && !albumCardRelocation(msg.card)?.fromDeleted
											}"
										>{{ albumCardRelocation(msg.card)?.fromDeleted ? '已删除' : multiMode ? (isSelected(msg.id) ? '已选中' : '点选') : '可回看' }}</text>
										<tn-icon
											v-if="!albumCardRelocation(msg.card)?.fromDeleted && !multiMode"
											name="right"
											size="10px"
											color="#7C5CFF"
										/>
									</view>
									<text class="gc-relocation__text gc-relocation__text--sub">当前在「{{ albumCardRelocation(msg.card)?.toName }}」</text>
								</view>
							</view>
							<view
								v-if="msg.card.kind === 'moment' && !msg.card.deleted && momentAlbumOf(msg.card)"
								class="gc-source"
								:class="{
									'gc-source--deleted': momentAlbumMissing(msg.card),
									'gc-source--recovered': momentAlbumRecovered(msg.card),
								}"
								@tap.stop="openMomentAlbum(msg.card, $event)"
							>
								<view class="gc-source__thumb">
									<image
										class="gc-source__img"
										:src="momentAlbumThumb(msg.card)"
										mode="aspectFill"
									/>
								</view>
								<text class="gc-source__text">{{ momentAlbumText(msg.card) }}</text>
								<tn-icon
									v-if="!momentAlbumMissing(msg.card)"
									name="right"
									size="11px"
									color="#12B7F5"
								/>
							</view>
							<view class="gc-foot">
								<text
									class="gc-foot__badge"
									:class="{ 'gc-foot__badge--deleted': msg.card.deleted }"
								>
									{{ msg.card.deleted ? (msg.card.deletedBadge || '说说 · 已删除') : (msg.card.badge || groupCardLabel(msg.card)) }}
								</text>
								<text class="gc-foot__hint">
									{{ msg.card.deleted ? (msg.card.deletedHint || '原内容已删除') : msg.card.kind === 'album' ? (msg.card.refId ? '点击查看照片' : '点击查看相册') : msg.card.kind === 'moment' ? '点击查看说说' : msg.card.kind === 'merge' ? '点击查看聊天记录' : '点击查看详情' }}
								</text>
							</view>
						</view>

						<view
							v-else-if="msg.type === 'redpacket' || msg.type === 'transfer'"
							class="chat-pay"
							:class="[
								msg.senderId === 'me' ? 'chat-pay--self' : 'chat-pay--other',
								`chat-pay--${msg.type}`,
								{ 'chat-pay--done': msg.payment?.status === 'received' },
							]"
							@tap="openPayCard(msg)"
						>
							<view class="chat-pay__head">
								<view class="chat-pay__icon">
									<tn-icon
										:name="msg.type === 'redpacket' ? 'lucky-money' : 'transfer-circle'"
										size="22px"
										color="#FFFFFF"
									/>
								</view>
								<view class="chat-pay__main">
									<text class="chat-pay__title">
										{{ msg.type === 'redpacket'
											? (msg.payment?.note || '恭喜发财，大吉大利')
											: (msg.senderId === 'me'
												? `转账给 ${conv?.name || '好友'}`
												: `${msg.senderName || findUser(msg.senderId).name} 转账给你`) }}
									</text>
									<text class="chat-pay__note">
										{{ msg.type === 'redpacket' ? '点开领取红包' : '点开确认收款' }}
									</text>
								</view>
								<text class="chat-pay__amount">¥{{ (msg.payment?.amount || 0).toFixed(2) }}</text>
							</view>
							<view class="chat-pay__foot">
								<text>{{ msg.type === 'redpacket' ? '红包' : '转账' }}</text>
								<text>
									{{ msg.payment?.status === 'received'
										? (msg.type === 'redpacket' ? '已领取' : '已收款')
										: (msg.senderId === 'me' ? '等待对方领取' : '待领取') }}
								</text>
							</view>
						</view>

						<view
							v-else-if="msg.type === 'video'"
							class="chat-video-card"
							:class="msg.senderId === 'me' ? 'chat-video-card--self' : 'chat-video-card--other'"
							@tap="openVideo(msg)"
						>
							<image class="chat-video-card__cover" :src="msg.video || msg.image" mode="aspectFill" />
							<view class="chat-video-card__shade" />
							<view class="chat-video-card__play">
								<tn-icon name="play-fill" size="22px" color="#FFFFFF" />
							</view>
							<text class="chat-video-card__time">{{ videoClock(msg.duration) }}</text>
							<view class="chat-video-card__foot">
								<tn-icon name="video" size="13px" color="rgba(255,255,255,0.82)" />
								<text class="chat-video-card__label">{{ msg.text || '视频' }}</text>
							</view>
						</view>

						<view
							v-else-if="msg.type === 'location' && msg.location"
							class="chat-location-card"
							:class="msg.senderId === 'me' ? 'chat-location-card--self' : 'chat-location-card--other'"
							@tap="openLocation(msg)"
						>
							<view class="loc-map loc-map--card">
								<view class="loc-map__park" />
								<view class="loc-map__water" />
								<view class="loc-map__grid" />
								<view class="loc-map__road loc-map__road--a" />
								<view class="loc-map__road loc-map__road--b" />
								<view class="loc-map__pin">
									<tn-icon name="location" size="17px" color="#FFFFFF" />
								</view>
								<text class="loc-map__badge">位置</text>
							</view>
							<view class="loc-card__body">
								<text class="loc-card__name">{{ msg.location.name }}</text>
								<text class="loc-card__address">{{ msg.location.address }}</text>
							</view>
							<view class="loc-card__foot">
								<text>腾讯地图 · 演示</text>
								<text>点击查看</text>
							</view>
						</view>
						<view
							v-else-if="msg.type === 'contact' && msg.contactCard"
							class="chat-contact-card"
							:class="msg.senderId === 'me' ? 'chat-contact-card--self' : 'chat-contact-card--other'"
							@tap="openContactCard(msg)"
						>
							<view class="contact-card__head">
								<qq-avatar
									:name="msg.contactCard.remark || msg.contactCard.name"
									:from="msg.contactCard.avatarFrom"
									:to="msg.contactCard.avatarTo"
									:size="42"
								/>
								<view class="contact-card__main">
									<text class="contact-card__name">{{ msg.contactCard.remark || msg.contactCard.name }}</text>
									<text class="contact-card__qq">QQ {{ msg.contactCard.qq }}</text>
								</view>
								<view class="contact-card__badge">
									<tn-icon name="cardbag" size="14px" color="#7C828C" />
								</view>
							</view>
							<view v-if="msg.contactCard.signature" class="contact-card__sign">
								{{ msg.contactCard.signature }}
							</view>
							<view class="contact-card__foot">
								<text>个人名片</text>
								<text>点击查看资料</text>
							</view>
						</view>
						<view
									v-if="msg.senderId === 'me'"
							class="chat-status"
							:class="{ 'chat-status--sending': msg.status === 'sending' }"
						>
							{{ statusLabel(msg) }}
						</view>
					</view>
				</template>
			</view>

			</template>

			<view v-if="conv && qqStore.typing[conv.id]" class="chat-typing">
				<view class="typing-dots"><view /><view /><view /></view>
				<text class="chat-typing__text">对方正在输入…</text>
			</view>

			<view id="chat-bottom" class="chat-body__footer" />
		</scroll-view>

		<!-- 多选操作栏 -->
		<view v-if="multiMode" class="chat-multi">
			<view class="chat-multi__info">
				<text class="chat-multi__count">{{ selectedCount }}</text>
				<text class="chat-multi__label">条已选</text>
			</view>
			<view
				class="chat-multi__btn"
				:class="{ 'chat-multi__btn--disabled': !selectedCount }"
				@tap="openForwardPicker"
			>
				<tn-icon name="share" size="18px" color="#12B7F5" />
				<text>转发</text>
			</view>
			<view
				class="chat-multi__btn chat-multi__btn--danger"
				:class="{ 'chat-multi__btn--disabled': !selectedCount }"
				@tap="openDeleteConfirm"
			>
				<tn-icon name="delete" size="18px" color="#FA5151" />
				<text>删除</text>
			</view>
			<view class="chat-multi__cancel" @tap="exitMulti">取消</view>
		</view>

		<!-- 已退出该群：只读提示，替代输入栏 -->
		<view v-else-if="leftGroup" class="chat-left">
			<tn-icon name="notice-forbid" size="15px" color="#9AA0A8" />
			<text class="chat-left__text">你已退出该群聊，仅可查看历史消息</text>
			<text class="chat-left__action" @tap="doRejoin">{{ rejoinArmed ? '确认重新加入' : '重新加入' }}</text>
		</view>

		<!-- 输入栏 -->
		<view v-else class="chat-input" :class="{ 'chat-input--panel': emojiOpen || moreOpen }">
			<view v-if="deletedCardCount" class="chat-clean" @tap="openCleanConfirm">
				<view class="chat-clean__icon">
					<tn-icon name="warning" size="13px" color="#FF9F1C" />
				</view>
				<text class="chat-clean__text">{{ deletedCardCount }} 张分享卡片已失效</text>
				<text class="chat-clean__action">清理</text>
			</view>
			<view v-if="quote" class="chat-quote">
				<view class="chat-quote__bar" />
				<text class="chat-quote__text">回复 {{ quote.name }}：{{ quote.text }}</text>
				<view class="chat-quote__close" @tap="quote = null">
					<tn-icon name="close" size="14px" color="#9AA0A8" />
				</view>
			</view>
			<view class="chat-input__row">
				<view class="chat-input__icon" @tap="voiceMode = !voiceMode; emojiOpen = false; moreOpen = false">
					<tn-icon :name="voiceMode ? 'keyboard' : 'microphone'" size="23px" color="tn-grey-dark" />
				</view>

				<view v-if="!voiceMode" class="chat-input__field">
					<input
						v-model="draft"
						class="chat-input__input"
						:adjust-position="true"
						confirm-type="send"
						placeholder="输入消息…"
						@focus="emojiOpen = false; moreOpen = false; scrollToBottom()"
						@confirm="send"
					/>
				</view>
				<view
					v-else
					class="chat-input__voice"
					:class="{ 'chat-input__voice--active': recording }"
					@touchstart.prevent="startRecord"
					@touchend.prevent="endRecord"
					@touchcancel.prevent="endRecord"
				>
					按住 说话
				</view>

				<view class="chat-input__icon" @tap="toggleEmoji">
					<tn-icon name="emoji-general" size="23px" color="tn-grey-dark" />
				</view>

				<view v-if="canSend && !voiceMode" class="chat-send" @tap="send">
					<text class="chat-send__text">发送</text>
				</view>
				<view
					v-else-if="!voiceMode"
					class="chat-input__icon"
					@tap="toggleMore"
				>
					<tn-icon name="add-circle" size="24px" color="tn-grey-dark" />
				</view>
			</view>

			<!-- 表情面板 -->
			<view v-if="emojiOpen" class="chat-panel chat-emoji">
				<view class="chat-emoji__grid">
					<view
						v-for="emoji in EMOJIS"
						:key="emoji"
						class="chat-emoji__item"
						@tap="insertEmoji(emoji)"
					>
						{{ emoji }}
					</view>
				</view>
			</view>

			<!-- 更多面板 -->
			<view v-if="moreOpen" class="chat-panel chat-more">
				<view
					v-for="action in moreActions"
					:key="action.label"
					class="chat-more__item"
					@tap="onMore(action.label)"
				>
					<view class="chat-more__icon" :style="{ backgroundColor: `${action.color}14` }">
						<tn-icon :name="action.icon" size="22px" :color="action.color" />
					</view>
					<text class="chat-more__label">{{ action.label }}</text>
				</view>
			</view>
		</view>

		<!-- 录音遮罩 -->
		<view v-if="recording" class="record-mask">
			<view class="record-box">
				<view class="record-waves">
					<view v-for="i in 5" :key="i" class="record-wave" />
				</view>
				<text class="record-text">正在录音，松开发送</text>
			</view>
		</view>

		<!-- 相册选择 -->
		<view v-if="photoOpen" class="photo-mask" @tap="photoOpen = false">
			<view class="photo-sheet" @tap.stop>
				<view class="photo-head">
					<text class="photo-head__title">选择图片</text>
					<text class="photo-head__cancel" @tap="photoOpen = false">取消</text>
				</view>
				<view class="photo-grid">
					<view v-for="p in DEMO_PHOTOS" :key="p" class="photo-item" @tap="sendPhoto(p)">
						<image class="photo-item__img" :src="p" mode="aspectFill" />
					</view>
				</view>
				<text class="photo-tip">演示相册 · 点一张直接发送</text>
			</view>
		</view>

		<!-- 红包 / 转账金额面板 -->
		<view v-if="payKind" class="pay-mask" @tap="closePaySheet">
			<view class="pay-sheet" @tap.stop>
				<view class="pay-sheet__head">
					<text class="pay-sheet__title">{{ payKind === 'redpacket' ? '发红包' : '转账' }}</text>
					<text class="pay-sheet__cancel" @tap="closePaySheet">取消</text>
				</view>
				<view class="pay-sheet__amount" :class="`pay-sheet__amount--${payKind}`">
					<text class="pay-sheet__symbol">¥</text>
					<input
						v-model="payAmount"
						class="pay-sheet__input"
						type="digit"
						placeholder="0.00"
					/>
				</view>
				<view class="pay-sheet__quick">
					<text
						v-for="amount in ['5.20', '8.88', '18.88', '52.00']"
						:key="amount"
						class="pay-sheet__chip"
						@tap="payAmount = amount"
					>
						{{ amount }}
					</text>
				</view>
				<input
					v-model="payNote"
					class="pay-sheet__note"
					:placeholder="payKind === 'redpacket' ? '恭喜发财，大吉大利' : '添加转账说明'"
					maxlength="24"
				/>
				<view class="pay-sheet__submit" :class="`pay-sheet__submit--${payKind}`" @tap="confirmPay">
					{{ payKind === 'redpacket' ? '塞进红包并发送' : '确认转账' }}
				</view>
				<text class="pay-sheet__tip">
					{{ payKind === 'redpacket' ? '群聊红包 · 演示环境不产生真实资金' : '单聊转账 · 演示环境不产生真实资金' }}
				</text>
			</view>
		</view>

		<!-- 红包 / 转账详情 -->
		<view v-if="payCardMsg && payCardMsg.payment" class="pay-card-mask" @tap="closePayCard">
			<view
				class="pay-card-box"
				:class="[`pay-card-box--${payCardMsg.type}`, { 'pay-card-box--done': payOpened }]"
				@tap.stop
			>
				<view class="pay-card-avatar">
					<qq-avatar
						:name="payCardMsg.senderId === 'me' ? qqStore.user.name : findUser(payCardMsg.senderId).name"
						:from="payCardMsg.senderId === 'me' ? qqStore.user.avatarFrom : findUser(payCardMsg.senderId).avatarFrom"
						:to="payCardMsg.senderId === 'me' ? qqStore.user.avatarTo : findUser(payCardMsg.senderId).avatarTo"
						:size="52"
					/>
				</view>
				<text class="pay-card-from">
					{{ payCardMsg.senderId === 'me' ? qqStore.user.name : findUser(payCardMsg.senderId).name }}
					{{ payCardMsg.type === 'redpacket' ? '发出的红包' : '向你转账' }}
				</text>
				<view class="pay-card-number">
					<text class="pay-card-symbol">¥</text>
					<text class="pay-card-amount">{{ (payCardMsg.payment.amount || 0).toFixed(2) }}</text>
				</view>
				<text class="pay-card-note">{{ payCardMsg.payment.note }}</text>
				<view
					v-if="!payOpened"
					class="pay-card-open"
					:class="`pay-card-open--${payCardMsg.type}`"
					@tap="confirmPayCard"
				>
					{{ payCardMsg.type === 'redpacket' ? '开' : '确认收款' }}
				</view>
				<view v-else class="pay-card-done">
					<tn-icon name="success-circle-fill" size="17px" color="rgba(255,255,255,0.9)" />
					<text>{{ payCardMsg.type === 'redpacket' ? '已存入零钱' : '已收款' }}</text>
				</view>
				<text class="pay-card-close" @tap="closePayCard">关闭</text>
			</view>
		</view>

		<!-- 视频消息播放器 -->
		<view v-if="videoMsg" class="video-mask" @tap="closeVideo">
			<view class="video-player" @tap.stop>
				<video
					v-if="videoMsg.videoSrc"
					id="chat-video-player"
					class="video-real"
					:src="videoMsg.videoSrc"
					:autoplay="true"
					:muted="true"
					:controls="false"
					:show-center-play-btn="false"
					:show-play-btn="false"
					:show-fullscreen-btn="false"
					:enable-progress-gesture="false"
					object-fit="cover"
					@timeupdate="onVideoTime"
					@ended="onVideoEnded"
				/>
				<template v-else>
					<image class="video-poster" :src="videoMsg.video || videoMsg.image" mode="aspectFill" />
				</template>
				<view class="video-shade" />
				<view class="video-top">
					<text class="video-top__label">{{ videoMsg.text || '视频消息' }}</text>
					<view class="video-top__close" @tap="closeVideo">
						<tn-icon name="close" size="18px" color="#FFFFFF" />
					</view>
				</view>
				<view class="video-center" @tap="toggleVideo">
					<view class="video-center__btn">
						<tn-icon :name="videoPlaying ? 'stop' : 'play-fill'" size="30px" color="#FFFFFF" />
					</view>
				</view>
				<view class="video-bottom">
					<view class="video-progress">
						<view
							class="video-progress__fill"
							:class="{ 'video-progress__fill--real': videoMsg.videoSrc }"
							:style="
								videoMsg.videoSrc
									? { width: `${videoPercent}%` }
									: {
											animationDuration: `${Math.max(3, videoMsg.duration || 10)}s`,
											animationPlayState: videoPlaying ? 'running' : 'paused',
										}
							"
						/>
					</view>
					<view class="video-meta">
						<text>
							{{ videoClock(videoMsg.videoSrc ? videoCurrent : 0) }} /
							{{ videoClock(videoMsg.videoSrc ? videoTotal || videoMsg.duration || 0 : videoMsg.duration) }}
						</text>
						<text>{{ videoMsg.videoSrc ? '本地 mp4 · 真实播放' : '演示播放器 · 无真实视频源' }}</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 位置选择 -->
		<view v-if="locationOpen" class="loc-pick-mask" @tap="locationOpen = false">
			<view class="loc-pick-sheet" @tap.stop>
				<view class="loc-pick-head">
					<view>
						<text class="loc-pick-head__title">发送位置</text>
						<text class="loc-pick-head__sub">选择一个附近地点，发送给当前会话</text>
					</view>
					<text class="loc-pick-head__cancel" @tap="locationOpen = false">取消</text>
				</view>
				<view class="loc-pick-list">
					<view
						v-for="place in DEMO_PLACES"
						:key="place.name"
						class="loc-pick-item"
						@tap="sendLocation(place)"
					>
						<view class="loc-pick-item__icon">
							<tn-icon name="location" size="17px" color="#12B7F5" />
						</view>
						<view class="loc-pick-item__main">
							<view class="loc-pick-item__title-row">
								<text class="loc-pick-item__name">{{ place.name }}</text>
								<text class="loc-pick-item__category">{{ place.category }}</text>
							</view>
							<text class="loc-pick-item__address">{{ place.address }}</text>
						</view>
						<text class="loc-pick-item__distance">{{ place.distance }}</text>
					</view>
				</view>
				<text class="loc-pick-tip">演示地点数据，不会读取真实定位</text>
			</view>
		</view>

		<!-- 名片选择 -->
		<view v-if="contactOpen" class="contact-pick-mask" @tap="contactOpen = false">
			<view class="contact-pick-sheet" @tap.stop>
				<view class="contact-pick-head">
					<view>
						<text class="contact-pick-head__title">发送名片</text>
						<text class="contact-pick-head__sub">选择一位好友，把资料卡片发到当前会话</text>
					</view>
					<text class="contact-pick-head__cancel" @tap="contactOpen = false">取消</text>
				</view>
				<view class="contact-pick-search">
					<tn-icon name="search" size="15px" color="#9AA0A8" />
					<input
						v-model="contactKeyword"
						class="contact-pick-search__input"
						placeholder="搜索好友昵称或 QQ 号"
					/>
				</view>
				<scroll-view class="contact-pick-list" scroll-y>
					<view
						v-for="user in contactCandidates"
						:key="user.id"
						class="contact-pick-item"
						@tap="sendContact(user)"
					>
						<qq-avatar
							:name="user.remark || user.name"
							:from="user.avatarFrom"
							:to="user.avatarTo"
							:size="36"
						/>
						<view class="contact-pick-item__main">
							<text class="contact-pick-item__name">{{ user.remark || user.name }}</text>
							<text class="contact-pick-item__qq">QQ {{ user.qq }}</text>
						</view>
						<tn-icon name="right" size="13px" color="#C9CDD4" />
					</view>
					<view v-if="!contactCandidates.length" class="contact-pick-empty">没有找到匹配的好友</view>
				</scroll-view>
				<text class="contact-pick-tip">名片展示发送当时的好友昵称与资料</text>
			</view>
		</view>

		<!-- 位置详情 -->
		<view v-if="locationDetail?.location" class="loc-view-mask">
			<view class="loc-view">
				<view class="loc-view-map">
					<view class="loc-map__park" />
					<view class="loc-map__water" />
					<view class="loc-map__grid" />
					<view class="loc-map__road loc-map__road--a" />
					<view class="loc-map__road loc-map__road--b" />
					<view class="loc-map__road loc-map__road--c" />
					<view class="loc-view-pin">
						<view class="loc-view-pin__dot">
							<tn-icon name="location" size="24px" color="#FFFFFF" />
						</view>
						<text class="loc-view-pin__label">{{ locationDetail.location.name }}</text>
					</view>
					<view class="loc-view-top">
						<view class="loc-view-top__close" @tap="closeLocation">
							<tn-icon name="close" size="19px" color="#30343B" />
						</view>
						<text class="loc-view-top__tag">演示地图</text>
					</view>
					<text class="loc-view-scale">100 m</text>
				</view>
				<view class="loc-view-panel">
					<text class="loc-view-panel__name">{{ locationDetail.location.name }}</text>
					<text class="loc-view-panel__address">{{ locationDetail.location.address }}</text>
					<view class="loc-view-panel__meta">
						<text>{{ locationDetail.location.category || '位置' }}</text>
						<text v-if="locationDetail.location.lat && locationDetail.location.lng">
							{{ locationDetail.location.lat.toFixed(4) }}, {{ locationDetail.location.lng.toFixed(4) }}
						</text>
					</view>
					<view class="loc-view-actions">
						<view class="loc-view-actions__item" @tap="navigateLocation">
							<tn-icon name="location" size="18px" color="#12B7F5" />
							<text>导航到这里</text>
						</view>
						<view class="loc-view-actions__item loc-view-actions__item--plain" @tap="closeLocation">
							<text>关闭</text>
						</view>
					</view>
					<text class="loc-view-panel__tip">演示位置 · 不调用真实地图与导航</text>
				</view>
			</view>
		</view>

		<!-- 消息长按菜单 -->
		<view v-if="menuOpen" class="chat-mask" @tap="closeMenu">
			<view class="chat-menu" @tap.stop>
				<view class="chat-menu__card">
					<view class="chat-menu__preview">
						<text class="chat-menu__who">{{ menuSenderName }}</text>
						<text class="chat-menu__snippet">{{ menuPreview }}</text>
					</view>
					<view v-if="canCopy" class="chat-menu__item" @tap="onCopy">复制</view>
					<view v-if="canQuote" class="chat-menu__item" @tap="onQuote">引用</view>
					<view class="chat-menu__item" @tap="enterMulti">多选</view>
					<view v-if="canRevoke" class="chat-menu__item chat-menu__item--danger" @tap="onRevoke">
						撤回
					</view>
					<view class="chat-menu__item chat-menu__item--danger" @tap="onDeleteMessage">删除</view>
				</view>
				<view class="chat-menu__card">
					<view class="chat-menu__item" @tap="closeMenu">取消</view>
				</view>
			</view>
		</view>

		<!-- 转发目标选择 -->
		<view v-if="forwardOpen" class="forward-mask" @tap="closeForwardPicker">
			<view class="forward-sheet" @tap.stop>
				<view class="forward-head">
					<text class="forward-head__title">转发给</text>
					<text class="forward-head__sub">已选 {{ selectedCount }} 条消息</text>
					<view class="forward-head__actions">
						<text class="forward-head__mode" @tap="toggleForwardMulti">
							{{ forwardMulti ? '取消多选' : '多选' }}
						</text>
						<text class="forward-head__close" @tap="closeForwardPicker">关闭</text>
					</view>
				</view>
				<scroll-view class="forward-list" scroll-y>
					<view
						v-for="target in forwardTargets"
						:key="target.id"
						class="forward-item"
						:class="{ 'forward-item--selected': forwardMulti && forwardTargetIds.includes(target.id) }"
						@tap="forwardMulti ? toggleForwardTarget(target.id) : forwardTo(target.id)"
					>
						<qq-avatar
							:name="target.name"
							:from="target.avatarFrom"
							:to="target.avatarTo"
							:size="40"
						/>
						<view class="forward-item__main">
							<text class="forward-item__name">{{ target.name }}</text>
							<text class="forward-item__sub">{{ target.type === 'group' ? '群聊' : '好友' }} · {{ target.lastMessage }}</text>
						</view>
						<view v-if="forwardMulti" class="forward-check" :class="{ 'forward-check--on': forwardTargetIds.includes(target.id) }">
							<text v-if="forwardTargetIds.includes(target.id)" class="forward-check__tick">✓</text>
						</view>
						<tn-icon v-else name="right" size="14px" color="#C9CDD4" />
					</view>
					<view v-if="!forwardTargets.length" class="forward-empty">暂无可转发的会话</view>
				</scroll-view>
				<view v-if="forwardMulti" class="forward-foot">
					<text class="forward-foot__count">已选 {{ forwardTargetCount }} 个聊天</text>
					<view
						class="forward-foot__send"
						:class="{ 'forward-foot__send--disabled': !forwardTargetCount }"
						@tap="sendMergedForward"
					>
						合并转发
					</view>
				</view>
			</view>
		</view>

		<!-- 合并转发聊天记录 -->
		<view v-if="mergeOpen" class="merge-mask" @tap="mergeOpen = null">
			<view class="merge-sheet" @tap.stop>
				<view class="merge-head">
					<view>
						<text class="merge-head__title">聊天记录</text>
						<text class="merge-head__sub">来自「{{ mergeOpen.mergeSource || '聊天' }}」 · {{ (mergeOpen.mergeItems || []).length }} 条</text>
					</view>
					<text class="merge-head__close" @tap="mergeOpen = null">关闭</text>
				</view>
				<scroll-view
					class="merge-list"
					:class="{
						'merge-list--short': (mergeOpen.mergeItems || []).length <= 2,
						'merge-list--medium': (mergeOpen.mergeItems || []).length >= 3 && (mergeOpen.mergeItems || []).length <= 4,
					}"
					scroll-y
				>
					<view
						v-for="(item, index) in mergeOpen.mergeItems || []"
						:key="index"
						class="merge-item"
						:class="{
							'merge-item--continuation': !mergeGroupStart(index),
							'merge-item--group-end': mergeGroupEnd(index),
						}"
					>
						<view v-if="mergeGroupStart(index)" class="merge-avatar">{{ item.senderName.slice(0, 1) }}</view>
						<view v-else class="merge-avatar merge-avatar--ghost" />
						<view class="merge-main">
							<view class="merge-meta" :class="{ 'merge-meta--grouped': !mergeGroupStart(index) }">
								<text v-if="mergeGroupStart(index)" class="merge-meta__name">{{ item.senderName }}</text>
								<text class="merge-meta__time">{{ item.time }}</text>
							</view>
							<image
								v-if="item.image && (item.type === 'image' || item.type === 'video')"
								class="merge-image"
								:src="item.image"
								mode="aspectFill"
								@tap="previewMergeImage(item)"
							/>
							<view v-else class="merge-text-wrap">
								<text class="merge-text">
									{{ mergeTextOf(item, index) }}
								</text>
								<text
									v-if="isLongMergeText(item)"
									class="merge-expand"
									@tap="toggleMergeText(index)"
								>
									{{ mergeExpandIndex === index ? '收起' : '展开全文' }}
								</text>
							</view>
						</view>
					</view>
					<view v-if="!(mergeOpen.mergeItems || []).length" class="merge-empty">没有可展示的消息</view>
				</scroll-view>
				<text class="merge-foot">合并转发内容仅供演示，不支持逐条恢复或再次转发</text>
			</view>
		</view>

		<!-- 批量删除确认 -->
		<view v-if="deleteConfirmOpen" class="confirm-mask" @tap="closeDeleteConfirm">
			<view class="confirm-box" @tap.stop>
				<text class="confirm-box__title">删除 {{ selectedCount }} 条消息？</text>
				<text class="confirm-box__sub">删除后不可恢复，仅影响本地演示数据。</text>
				<view class="confirm-box__actions">
					<view class="confirm-box__btn" @tap="closeDeleteConfirm">取消</view>
					<view class="confirm-box__btn confirm-box__btn--danger" @tap="confirmDeleteSelected">删除</view>
				</view>
			</view>
		</view>

		<!-- 失效分享卡片清理确认 -->
		<view v-if="cleanConfirmOpen" class="confirm-mask" @tap="closeCleanConfirm">
			<view class="confirm-box" @tap.stop>
				<text class="confirm-box__title">清理 {{ deletedCardCount }} 张失效卡片？</text>
				<text class="confirm-box__sub">这些分享卡片的原内容已被删除，仅移除聊天里的卡片，清理后不可恢复。</text>
				<view
					v-if="allDeletedCardCount > deletedCardCount"
					class="confirm-box__extra"
					@tap="confirmCleanAllDeletedCards"
				>
					<text>清理全部会话的 {{ allDeletedCardCount }} 张</text>
					<text class="confirm-box__extra-arrow">›</text>
				</view>
				<view class="confirm-box__actions">
					<view class="confirm-box__btn" @tap="closeCleanConfirm">取消</view>
					<view class="confirm-box__btn confirm-box__btn--danger" @tap="confirmCleanDeletedCards">清理</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.chat-page {
		display: flex;
		flex-direction: column;
		height: 100vh;
		width: 100%;
		max-width: 430px;
		margin: 0 auto;
		background-color: var(--qq-bg);
		overflow: hidden;
	}

	.chat-hd-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
	}

	.chat-mute {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		padding: 7px 12px;
		background-color: var(--qq-card-2);
		border-bottom: 1px solid var(--qq-line);
	}

	.chat-mute__text {
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	/* 已退出该群：底部的只读提示条，替代输入栏 */
	.chat-left {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		height: 52px;
		padding: 0 14px;
		background-color: var(--qq-card);
		border-top: 1px solid var(--qq-line);
	}

	.chat-left__text {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.chat-left__action {
		margin-left: 8px;
		font-size: 12px;
		font-weight: 500;
		color: var(--qq-blue, #12b7f5);
	}

	.chat-notice {
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 8px 12px 0;
		padding: 7px 10px;
		border-radius: 8px;
		background-color: var(--qq-blue-light);
	}

	.chat-notice__tag {
		flex-shrink: 0;
		font-size: 10.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.chat-notice__text {
		flex: 1;
		min-width: 0;
		font-size: 11.5px;
		color: var(--qq-text-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-body {
		flex: 1;
		min-height: 0;
		padding: 10px 12px 0;
		box-sizing: border-box;
	}

	.chat-date {
		display: flex;
		justify-content: center;
		margin: 4px 0 12px;
	}

	.chat-date text {
		padding: 3px 8px;
		border-radius: 4px;
		background-color: rgba(0, 0, 0, 0.05);
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.chat-row {
		display: flex;
		margin-bottom: 14px;
	}

	.chat-row--self {
		flex-direction: row-reverse;
	}

	.chat-avatar {
		align-self: flex-start;
	}

	.chat-content {
		max-width: 70%;
		margin-left: 9px;
	}

	.chat-row--self .chat-content {
		margin-left: 0;
		margin-right: 9px;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
	}

	.chat-sender {
		display: block;
		margin-bottom: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.chat-remind-hint {
		display: block;
		margin-top: 4px;
		font-size: 10px;
		line-height: 1.2;
		color: var(--qq-primary, #12b7f5);
		opacity: 0.9;
	}

	.chat-bubble--self .chat-remind-hint {
		color: rgba(255, 255, 255, 0.82);
	}

	.chat-bubble {
		position: relative;
		padding: 9px 12px;
		border-radius: 10px;
		font-size: 14px;
		line-height: 1.5;
		word-break: break-word;
	}

	.chat-bubble--other {
		background-color: var(--qq-card);
		color: var(--qq-text);
		border-top-left-radius: 4px;
	}

	.chat-bubble--self {
		background-color: #12b7f5;
		color: #ffffff;
		border-top-right-radius: 4px;
	}

	.chat-text {
		font-size: 14px;
		line-height: 1.5;
		word-break: break-word;
	}

	.chat-text__at {
		font-weight: 600;
		color: #12b7f5;
	}

	.chat-bubble--self .chat-text__at {
		color: #ffe08a;
	}

	/* 设置里的聊天字号：只影响消息正文与文件 / 名片标题，不改布局 */
	.chat-font--small .chat-text,
	.chat-font--small .chat-file__name,
	.chat-font--small .loc-card__name,
	.chat-font--small .contact-card__name {
		font-size: 12.5px;
	}

	.chat-font--large .chat-text,
	.chat-font--large .chat-file__name,
	.chat-font--large .loc-card__name,
	.chat-font--large .contact-card__name {
		font-size: 16px;
	}

	.chat-quote-block {
		max-width: 200px;
		margin-bottom: 5px;
		padding: 4px 7px;
		border-radius: 5px;
		background-color: rgba(0, 0, 0, 0.05);
	}

	.chat-quote-block--self {
		background-color: rgba(255, 255, 255, 0.2);
	}

	.chat-quote-block__text {
		font-size: 11px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}

	.chat-quote-block--self .chat-quote-block__text {
		color: rgba(255, 255, 255, 0.86);
	}

	.chat-quote {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
		padding: 6px 8px 6px 0;
		border-radius: 8px;
		background-color: var(--qq-card);
	}

	.chat-quote__bar {
		width: 3px;
		align-self: stretch;
		border-radius: 2px;
		background-color: #12b7f5;
	}

	.chat-quote__text {
		flex: 1;
		min-width: 0;
		font-size: 12px;
		color: var(--qq-text-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-quote__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		flex-shrink: 0;
	}

	.photo-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 82;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.photo-sheet {
		padding: 12px 14px calc(16px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.photo-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 12px;
	}

	.photo-head__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.photo-head__cancel {
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.photo-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.photo-item {
		width: calc(33.33% - 4px);
		aspect-ratio: 1;
		border-radius: 8px;
		overflow: hidden;
		background-color: var(--qq-card-2);
	}

	.photo-item__img {
		display: block;
		width: 100%;
		height: 100% !important;
	}

	.photo-tip {
		display: block;
		margin-top: 10px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.chat-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 80;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.32);
	}

	.chat-menu {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 10px calc(10px + env(safe-area-inset-bottom));
	}

	.chat-menu__card {
		margin-bottom: 8px;
		border-radius: 12px;
		overflow: hidden;
		background-color: var(--qq-card);
	}

	.chat-menu__preview {
		padding: 10px 14px;
		border-bottom: 1px solid var(--qq-line);
		background-color: var(--qq-card-2);
	}

	.chat-menu__who {
		display: block;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.chat-menu__snippet {
		display: block;
		margin-top: 2px;
		font-size: 12px;
		color: var(--qq-text-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-menu__item {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 48px;
		border-bottom: 1px solid var(--qq-line);
		font-size: 15px;
		color: var(--qq-text);
	}

	.chat-menu__card .chat-menu__item:last-child {
		border-bottom: none;
	}

	.chat-menu__item--danger {
		color: #fa5151;
	}

	.chat-bubble--image {
		padding: 0;
		background-color: transparent;
		overflow: hidden;
	}

	.chat-image {
		display: block;
		width: 168px;
		height: 168px;
		border-radius: 10px;
		background-color: var(--qq-bg);
	}

	.chat-bubble--voice {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 9px 12px;
	}

	.voice-waves {
		display: flex;
		align-items: center;
		gap: 2px;
		flex: 1;
	}

	.voice-wave {
		width: 2px;
		border-radius: 1px;
		background-color: currentColor;
		opacity: 0.55;
	}

	.chat-bubble--self .voice-wave {
		background-color: var(--qq-card);
	}

	.chat-bubble--other .voice-wave {
		background-color: var(--qq-text-2);
	}

	.voice-duration {
		font-size: 11px;
		opacity: 0.8;
	}

	.chat-bubble--playing .voice-wave {
		animation: voice-beat 0.5s ease-in-out infinite alternate;
		opacity: 1;
	}

	@keyframes voice-beat {
		from {
			transform: scaleY(0.45);
		}
		to {
			transform: scaleY(1.25);
		}
	}

	.chat-file {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.chat-file__main {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.chat-file__name {
		font-size: 13px;
		color: var(--qq-text);
	}

	.chat-file__meta {
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.chat-bubble--self .chat-file__name {
		color: #fff;
	}

	.chat-bubble--self .chat-file__meta {
		color: rgba(255, 255, 255, 0.72);
	}

	.chat-file__real {
		flex: none;
		padding: 1px 4px;
		border-radius: 4px;
		font-size: 9px;
		line-height: 13px;
		color: #32c48d;
		background-color: rgba(50, 196, 141, 0.12);
	}

	/* 自己发的文件气泡是蓝底，绿标签压在上面看不清 */
	.chat-bubble--self .chat-file__real {
		color: #fff;
		background-color: rgba(255, 255, 255, 0.24);
	}

	/* 群互动卡片消息 */
	.chat-group-card {
		width: 232px;
		padding: 12px;
		border-radius: 12px;
		border: 1px solid var(--qq-line);
		background-color: var(--qq-card);
		box-shadow: 0 4px 12px rgba(20, 30, 40, 0.05);
		animation: qq-rise 0.3s ease-out both;
	}

	.gc-due-row {
		margin-top: 4px;
		display: flex;
	}

	.gc-due {
		flex: none;
		height: 15px;
		padding: 0 4px;
		border-radius: 4px;
		font-size: 9px;
		line-height: 15px;
		background-color: rgba(250, 81, 81, 0.12);
		color: #fa5151;
	}

	.gc-due--m-today {
		background-color: rgba(255, 141, 26, 0.14);
		color: #ff8d1a;
	}

	.gc-due--m-tomorrow {
		background-color: rgba(64, 128, 200, 0.12);
		color: #4080c8;
	}

	/* 收齐是好事，用相册主线的绿，别跟压力档抢红橙 */
	.gc-due--m-done {
		background-color: rgba(50, 196, 141, 0.12);
		color: #32c48d;
	}

	.chat-group-card:active {
		opacity: 0.86;
	}

	.chat-group-card--self {
		border-color: var(--qq-blue-light);
	}

	.chat-group-card--deleted {
		border-color: var(--qq-line);
		border-style: dashed;
		background-color: var(--qq-bg);
		box-shadow: none;
	}

	.chat-group-card--deleted .gc-photo {
		opacity: 0.68;
		filter: grayscale(0.7);
	}

	.chat-group-card--deleted .gc-icon {
		opacity: 0.48;
	}

	.gc-head {
		display: flex;
		align-items: flex-start;
		gap: 9px;
	}

	.gc-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 34px;
		height: 34px;
		border-radius: 10px;
	}

	.gc-photo {
		width: 42px;
		height: 42px;
		border-radius: 10px;
		flex-shrink: 0;
		background-color: var(--qq-bg);
	}

	.gc-icon--todo {
		background: linear-gradient(135deg, #18c0ff, #4776e6);
	}

	.gc-icon--vote {
		background: linear-gradient(135deg, #7b5cf0, #4776e6);
	}

	.gc-icon--checkin {
		background: linear-gradient(135deg, #32c48d, #12b7f5);
	}

	.gc-icon--channel {
		background: linear-gradient(135deg, #355c7d, #6c5b7b);
	}

	.gc-icon--article {
		background: linear-gradient(135deg, #ff9a44, #fc6076);
	}

	.gc-icon--group-album {
		background: linear-gradient(135deg, #4776e6, #12b7f5);
	}

	.gc-icon--album {
		background: linear-gradient(135deg, #ff8aa0, #4776e6);
	}

	.gc-icon--moment {
		background: linear-gradient(135deg, #12b7f5, #4776e6);
	}

	.gc-icon--merge {
		background: linear-gradient(135deg, #6d7cff, #9b6cff);
	}

	.gc-main {
		flex: 1;
		min-width: 0;
	}

	.gc-title {
		display: block;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.gc-title--album,
	.gc-title--moment {
		display: -webkit-box;
		white-space: normal;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
	}

	.gc-title--deleted {
		color: var(--qq-text-3);
	}

	.gc-sub {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		line-height: 1.4;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.gc-desc {
		display: -webkit-box;
		margin-top: 4px;
		font-size: 10px;
		line-height: 1.45;
		color: var(--qq-text-2);
		overflow: hidden;
		white-space: normal;
		word-break: break-all;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
	}

	.gc-source {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 8px;
		padding: 5px 7px;
		border-radius: 8px;
		background-color: var(--qq-blue-light);
	}

	.gc-relocation {
		display: flex;
		align-items: flex-start;
		gap: 5px;
		margin-top: 8px;
		padding: 5px 7px;
		border: 1px dashed rgba(124, 92, 255, 0.22);
		border-radius: 8px;
		background-color: rgba(124, 92, 255, 0.07);
	}

	.gc-relocation--link:active {
		border-color: rgba(124, 92, 255, 0.42);
		background-color: rgba(124, 92, 255, 0.12);
	}

	.gc-relocation__glyph {
		flex-shrink: 0;
		font-size: 11px;
		font-weight: 600;
		line-height: 1.4;
		color: #7c5cff;
	}

	.gc-relocation__body {
		flex: 1;
		min-width: 0;
	}

	.gc-relocation__line {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.gc-relocation__text {
		flex: 1;
		min-width: 0;
		font-size: 9.5px;
		line-height: 1.4;
		color: var(--qq-text-2);
		white-space: normal;
		word-break: break-all;
	}

	.gc-relocation__text--sub {
		display: block;
		margin-top: 1px;
	}

	.gc-relocation__readonly {
		flex-shrink: 0;
		padding: 1px 4px;
		border-radius: 4px;
		background-color: rgba(124, 92, 255, 0.12);
		font-size: 8.5px;
		line-height: 1.4;
		color: #7c5cff;
		white-space: nowrap;
	}

	.gc-relocation__readonly--deleted {
		background-color: rgba(224, 90, 90, 0.12);
		color: #d95757;
	}

	.gc-relocation__readonly--multi {
		background-color: rgba(124, 130, 140, 0.12);
		color: var(--qq-text-3);
	}

	.gc-relocation__readonly--selected {
		background-color: rgba(54, 179, 126, 0.14);
		color: #2f9e6e;
	}

	.gc-source--deleted {
		background-color: rgba(124, 130, 140, 0.08);
	}

	.gc-source--recovered {
		align-items: flex-start;
		padding-top: 6px;
		padding-bottom: 6px;
	}

	.gc-source__thumb {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		border-radius: 4px;
		overflow: hidden;
		background-color: var(--qq-card);
	}

	.gc-source__img {
		width: 100%;
		height: 100%;
	}

	.gc-source__text {
		flex: 1;
		min-width: 0;
		font-size: 9.5px;
		font-weight: 500;
		color: #12b7f5;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.gc-source--deleted .gc-source__text {
		color: var(--qq-text-3);
		font-weight: 400;
	}

	.gc-source--recovered .gc-source__text {
		white-space: normal;
		overflow: visible;
		text-overflow: clip;
		line-height: 1.35;
	}

	.gc-source--deleted .gc-source__thumb {
		filter: grayscale(1);
		opacity: 0.65;
	}

	.gc-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--qq-line);
	}

	.gc-foot__badge {
		padding: 2px 6px;
		border-radius: 4px;
		background-color: var(--qq-blue-light);
		font-size: 9.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.gc-foot__badge--deleted {
		background-color: rgba(124, 130, 140, 0.1);
		color: var(--qq-text-3);
	}

	.gc-foot__hint {
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.chat-system {
		width: 100%;
		display: flex;
		justify-content: center;
	}

	.chat-system__text {
		padding: 4px 10px;
		border-radius: 5px;
		background-color: rgba(0, 0, 0, 0.04);
		font-size: 10.5px;
		color: var(--qq-text-3);
		line-height: 1.5;
	}

	.chat-typing {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 4px 10px 45px;
	}

	.typing-dots {
		display: flex;
		gap: 3px;
	}

	.typing-dots view {
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background-color: var(--qq-text-4);
		animation: typing 1.2s infinite ease-in-out;
	}

	.typing-dots view:nth-child(2) {
		animation-delay: 0.2s;
	}

	.typing-dots view:nth-child(3) {
		animation-delay: 0.4s;
	}

	@keyframes typing {
		0%, 60%, 100% { opacity: 0.3; transform: translateY(0); }
		30% { opacity: 1; transform: translateY(-2px); }
	}

	.chat-typing__text {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.chat-body__footer {
		height: 8px;
	}

	/* 输入栏 */
	.chat-input {
		flex-shrink: 0;
		background-color: var(--qq-card-2);
		border-top: 1px solid var(--qq-line);
		padding: 8px 10px calc(8px + env(safe-area-inset-bottom));
	}

	.chat-clean {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-bottom: 8px;
		padding: 7px 9px;
		border: 1px solid rgba(255, 159, 28, 0.18);
		border-radius: 9px;
		background-color: rgba(255, 159, 28, 0.07);
	}

	.chat-clean:active {
		opacity: 0.82;
	}

	.chat-clean__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background-color: rgba(255, 159, 28, 0.14);
		flex-shrink: 0;
	}

	.chat-clean__text {
		flex: 1;
		min-width: 0;
		font-size: 11.5px;
		line-height: 1.35;
		color: var(--qq-text-2);
	}

	.chat-clean__action {
		padding: 3px 7px;
		border-radius: 6px;
		background-color: rgba(255, 159, 28, 0.13);
		font-size: 11.5px;
		font-weight: 600;
		color: #e68a00;
		flex-shrink: 0;
	}

	.chat-input__row {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.chat-input__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 34px;
		flex-shrink: 0;
	}

	.chat-input__field {
		flex: 1;
		display: flex;
		align-items: center;
		height: 36px;
		padding: 0 10px;
		border-radius: 8px;
		background-color: var(--qq-card);
	}

	.chat-input__input {
		width: 100%;
		height: 100%;
		font-size: 14px;
		color: var(--qq-text);
	}

	.chat-input__voice {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 36px;
		border-radius: 8px;
		background-color: var(--qq-card);
		font-size: 13px;
		color: var(--qq-text-2);
	}

	.chat-input__voice--active {
		background-color: var(--qq-blue-light);
		color: #0a9ed8;
	}

	.chat-send {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 32px;
		padding: 0 14px;
		border-radius: 8px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
	}

	.chat-send__text {
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.chat-panel {
		margin-top: 8px;
		border-radius: 10px;
		background-color: var(--qq-card);
		overflow: hidden;
	}

	.chat-emoji {
		padding: 8px 6px;
	}

	.chat-emoji__grid {
		display: flex;
		flex-wrap: wrap;
	}

	.chat-emoji__item {
		width: 12.5%;
		height: 42px;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 22px;
	}

	.chat-more {
		padding: 12px 6px 14px;
	}

	.chat-more__item {
		width: 25%;
		float: left;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 8px 0;
	}

	.chat-more__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 46px;
		height: 46px;
		border-radius: 12px;
	}

	.chat-more__label {
		font-size: 10.5px;
		color: var(--qq-text-2);
	}

	.chat-more::after {
		content: '';
		display: block;
		clear: both;
	}

	.record-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.3);
	}

	.record-box {
		width: 180px;
		padding: 26px 16px;
		border-radius: 16px;
		background-color: rgba(30, 34, 40, 0.92);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
	}

	.record-waves {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.record-wave {
		width: 4px;
		height: 26px;
		border-radius: 3px;
		background: linear-gradient(180deg, #18c0ff, #0a9ed8);
		animation: record-wave 0.8s infinite ease-in-out;
	}

	.record-wave:nth-child(2) { animation-delay: 0.1s; }
	.record-wave:nth-child(3) { animation-delay: 0.2s; }
	.record-wave:nth-child(4) { animation-delay: 0.3s; }
	.record-wave:nth-child(5) { animation-delay: 0.4s; }

	@keyframes record-wave {
		0%, 100% { transform: scaleY(0.5); }
		50% { transform: scaleY(1.15); }
	}

	.record-text {
		font-size: 12px;
		color: #ffffff;
	}

	/* @ 我提醒 */
	.chat-mention {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 8px 12px 0;
		padding: 8px 10px;
		border-radius: 9px;
		border: 1px solid rgba(245, 87, 108, 0.22);
		background: rgba(245, 87, 108, 0.09);
		animation: card-in 0.28s ease-out both;
	}

	.chat-mention__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 24px;
		height: 24px;
		border-radius: 8px;
		background: linear-gradient(135deg, #ff7a86, #f5576c);
		color: #ffffff;
		font-size: 14px;
		font-weight: 700;
	}

	.chat-mention__main {
		flex: 1;
		min-width: 0;
	}

	.chat-mention__title {
		display: block;
		font-size: 11.5px;
		font-weight: 600;
		color: #e8485a;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-mention__sub {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.chat-mention__close {
		flex-shrink: 0;
		padding: 3px 6px;
		border-radius: 5px;
		background: rgba(245, 87, 108, 0.12);
		font-size: 9.5px;
		color: #e8485a;
	}

	.chat-sender-row {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-bottom: 3px;
	}

	.chat-at-tag {
		padding: 1px 4px;
		border-radius: 3px;
		background: rgba(245, 87, 108, 0.14);
		font-size: 8.5px;
		font-weight: 700;
		color: #f5576c;
		line-height: 1.2;
	}

	.chat-row--mention .chat-bubble--other {
		border: 1px solid rgba(245, 87, 108, 0.3);
		background: rgba(245, 87, 108, 0.09);
	}

	/* 红包 / 转账消息 */
	.chat-pay {
		position: relative;
		width: 236px;
		padding: 11px 12px 9px;
		border-radius: 12px;
		overflow: hidden;
		color: #ffffff;
		background: linear-gradient(135deg, #fb7a62, #e23b3b);
		box-shadow: 0 6px 16px rgba(226, 59, 59, 0.2);
		animation: card-in 0.3s ease-out both;
	}

	.chat-pay::after {
		content: '';
		position: absolute;
		right: -22px;
		top: -28px;
		width: 84px;
		height: 84px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.1);
	}

	.chat-pay--transfer {
		background: linear-gradient(135deg, #ffc15a, #f09b18);
		box-shadow: 0 6px 16px rgba(240, 155, 24, 0.2);
	}

	.chat-pay--done {
		filter: saturate(0.78);
		opacity: 0.9;
	}

	.chat-pay:active {
		opacity: 0.86;
	}

	.chat-pay__head {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 9px;
	}

	.chat-pay__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.18);
	}

	.chat-pay__main {
		flex: 1;
		min-width: 0;
	}

	.chat-pay__title {
		display: block;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.35;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chat-pay__note {
		display: block;
		margin-top: 2px;
		font-size: 9px;
		color: rgba(255, 255, 255, 0.72);
	}

	.chat-pay__amount {
		flex-shrink: 0;
		font-size: 16px;
		font-weight: 700;
		letter-spacing: -0.2px;
	}

	.chat-pay__foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 9px;
		padding-top: 7px;
		border-top: 1px solid rgba(255, 255, 255, 0.18);
		font-size: 9px;
		color: rgba(255, 255, 255, 0.72);
	}

	/* 视频消息 */
	.chat-video-card {
		position: relative;
		width: 190px;
		height: 132px;
		border-radius: 10px;
		overflow: hidden;
		background: #15171b;
		box-shadow: 0 4px 14px rgba(20, 30, 40, 0.16);
		animation: card-in 0.3s ease-out both;
	}

	.chat-video-card--other {
		border-top-left-radius: 4px;
	}

	.chat-video-card--self {
		border-top-right-radius: 4px;
	}

	.chat-video-card:active {
		opacity: 0.88;
	}

	.chat-video-card__cover {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.chat-video-card__shade {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(0, 0, 0, 0.08), rgba(0, 0, 0, 0.18) 55%, rgba(0, 0, 0, 0.62));
	}

	.chat-video-card__play {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		display: flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.42);
		background: rgba(0, 0, 0, 0.36);
		backdrop-filter: blur(2px);
	}

	.chat-video-card__time {
		position: absolute;
		right: 7px;
		bottom: 26px;
		padding: 1px 5px;
		border-radius: 4px;
		background: rgba(0, 0, 0, 0.46);
		font-size: 9px;
		color: #ffffff;
	}

	.chat-video-card__foot {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 5px 7px;
	}

	.chat-video-card__label {
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.92);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* 位置消息 */
	.chat-location-card {
		width: 236px;
		border-radius: 12px;
		overflow: hidden;
		border: 1px solid var(--qq-line);
		background-color: var(--qq-card);
		box-shadow: 0 5px 16px rgba(20, 30, 40, 0.08);
		animation: card-in 0.3s ease-out both;
	}

	.chat-location-card--other {
		border-top-left-radius: 4px;
	}

	.chat-location-card--self {
		border-top-right-radius: 4px;
	}

	.chat-location-card:active {
		opacity: 0.88;
	}

	.loc-map {
		position: relative;
		overflow: hidden;
		background: linear-gradient(135deg, #edf5ee 0%, #e4f0ea 52%, #e1f0f8 100%);
	}

	.loc-map--card {
		height: 108px;
	}

	.loc-map__park {
		position: absolute;
		left: -14px;
		top: -22px;
		width: 118px;
		height: 84px;
		border-radius: 38px;
		background: rgba(166, 214, 178, 0.5);
	}

	.loc-map__water {
		position: absolute;
		right: -28px;
		bottom: -42px;
		width: 158px;
		height: 108px;
		border-radius: 48% 52% 42% 58%;
		background: linear-gradient(155deg, #b8dff0, #d7edf8);
		transform: rotate(-11deg);
	}

	.loc-map__grid {
		position: absolute;
		inset: 0;
		opacity: 0.42;
		background-image:
			linear-gradient(rgba(255, 255, 255, 0.8) 1px, transparent 1px),
			linear-gradient(90deg, rgba(255, 255, 255, 0.8) 1px, transparent 1px);
		background-size: 34px 34px;
	}

	.loc-map__road {
		position: absolute;
		left: -18%;
		width: 136%;
		height: 9px;
		border-radius: 8px;
		background: rgba(255, 255, 255, 0.92);
		box-shadow: 0 0 0 1px rgba(118, 139, 147, 0.08);
	}

	.loc-map__road--a {
		top: 20px;
		transform: rotate(-9deg);
	}

	.loc-map__road--b {
		top: 66px;
		transform: rotate(12deg);
	}

	.loc-map__road--c {
		top: 56%;
		transform: rotate(-4deg);
	}

	.loc-map__pin {
		position: absolute;
		left: 50%;
		top: 48%;
		transform: translate(-50%, -50%);
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		border: 2px solid rgba(255, 255, 255, 0.92);
		background: linear-gradient(135deg, #18c0ff, #078fd0);
		box-shadow: 0 5px 12px rgba(10, 158, 216, 0.32);
		z-index: 3;
	}

	.loc-map__pin::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: -4px;
		width: 8px;
		height: 8px;
		transform: translateX(-50%) rotate(45deg);
		border-radius: 1px;
		background: #078fd0;
		z-index: -1;
	}

	.loc-map__badge {
		position: absolute;
		right: 8px;
		top: 8px;
		padding: 2px 7px;
		border-radius: 8px;
		background: rgba(255, 255, 255, 0.86);
		font-size: 9px;
		font-weight: 600;
		color: #0a9ed8;
		backdrop-filter: blur(3px);
	}

	.loc-card__body {
		padding: 10px 12px 7px;
	}

	.loc-card__name {
		display: block;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.loc-card__address {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		line-height: 1.35;
		color: var(--qq-text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.loc-card__foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 12px 8px;
		font-size: 9px;
		color: var(--qq-text-4);
	}

	/* 位置选择面板 */
	.loc-pick-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 86;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.loc-pick-sheet {
		padding: 16px 16px calc(14px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		animation: sheet-up 0.24s ease-out both;
	}

	.loc-pick-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		margin-bottom: 10px;
	}

	.loc-pick-head__title {
		display: block;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.loc-pick-head__sub {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.loc-pick-head__cancel {
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.loc-pick-list {
		border-top: 1px solid var(--qq-line);
	}

	.loc-pick-item {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 11px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.loc-pick-item:active {
		opacity: 0.72;
	}

	.loc-pick-item__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 34px;
		height: 34px;
		border-radius: 11px;
		background: rgba(18, 183, 245, 0.1);
	}

	.loc-pick-item__main {
		flex: 1;
		min-width: 0;
	}

	.loc-pick-item__title-row {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.loc-pick-item__name {
		font-size: 13.5px;
		font-weight: 600;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.loc-pick-item__category {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		background-color: var(--qq-blue-light);
		font-size: 8.5px;
		color: #0a9ed8;
	}

	.loc-pick-item__address {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.loc-pick-item__distance {
		flex-shrink: 0;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.loc-pick-tip {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	/* 位置详情 */
	.loc-view-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 97;
		background-color: var(--qq-card);
	}

	.loc-view {
		display: flex;
		flex-direction: column;
		height: 100%;
		background-color: var(--qq-card);
	}

	.loc-view-map {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		background: linear-gradient(140deg, #eaf4ec 0%, #e2efea 48%, #dcecf6 100%);
	}

	.loc-view-map .loc-map__grid {
		background-size: 52px 52px;
	}

	.loc-view-map .loc-map__road {
		height: 13px;
	}

	.loc-view-map .loc-map__park {
		left: -28px;
		top: -32px;
		width: 230px;
		height: 170px;
		border-radius: 80px;
	}

	.loc-view-map .loc-map__water {
		right: -70px;
		bottom: -100px;
		width: 340px;
		height: 250px;
	}

	.loc-view-top {
		position: absolute;
		top: calc(14px + env(safe-area-inset-top));
		left: 14px;
		right: 14px;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.loc-view-top__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.9);
		box-shadow: 0 4px 12px rgba(20, 30, 40, 0.12);
		backdrop-filter: blur(4px);
	}

	.loc-view-top__tag {
		padding: 5px 10px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.86);
		font-size: 10px;
		color: var(--qq-text-3);
		backdrop-filter: blur(4px);
	}

	.loc-view-pin {
		position: absolute;
		left: 50%;
		top: 46%;
		transform: translate(-50%, -50%);
		display: flex;
		flex-direction: column;
		align-items: center;
		z-index: 4;
	}

	.loc-view-pin__dot {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border-radius: 50%;
		border: 3px solid rgba(255, 255, 255, 0.92);
		background: linear-gradient(135deg, #18c0ff, #078fd0);
		box-shadow: 0 8px 22px rgba(10, 158, 216, 0.38);
	}

	.loc-view-pin__label {
		margin-top: 8px;
		padding: 4px 9px;
		border-radius: 9px;
		background: rgba(255, 255, 255, 0.92);
		font-size: 11px;
		font-weight: 600;
		color: var(--qq-text);
		white-space: nowrap;
		box-shadow: 0 4px 12px rgba(20, 30, 40, 0.1);
	}

	.loc-view-scale {
		position: absolute;
		left: 16px;
		bottom: 14px;
		padding: 3px 7px;
		border-radius: 5px;
		background: rgba(255, 255, 255, 0.82);
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.loc-view-panel {
		flex-shrink: 0;
		padding: 20px 18px calc(18px + env(safe-area-inset-bottom));
		border-radius: 20px 20px 0 0;
		margin-top: -18px;
		position: relative;
		z-index: 6;
		background-color: var(--qq-card);
		box-shadow: 0 -8px 22px rgba(20, 30, 40, 0.08);
	}

	.loc-view-panel__name {
		display: block;
		font-size: 19px;
		font-weight: 700;
		line-height: 1.35;
		color: var(--qq-text);
	}

	.loc-view-panel__address {
		display: block;
		margin-top: 5px;
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.loc-view-panel__meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 10px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.loc-view-actions {
		display: flex;
		gap: 9px;
		margin-top: 16px;
	}

	.loc-view-actions__item {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		height: 44px;
		border-radius: 10px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.loc-view-actions__item:active {
		opacity: 0.86;
	}

	.loc-view-actions__item--plain {
		flex: 0 0 86px;
		background: var(--qq-card-2);
		color: var(--qq-text-2);
	}

	.loc-view-panel__tip {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 9px;
		color: var(--qq-text-4);
	}

	/* 名片消息 */
	.chat-contact-card {
		width: 236px;
		padding: 12px 12px 8px;
		border-radius: 12px;
		border: 1px solid var(--qq-line);
		background-color: var(--qq-card);
		box-shadow: 0 5px 16px rgba(20, 30, 40, 0.07);
		animation: card-in 0.3s ease-out both;
	}

	.chat-contact-card--other {
		border-top-left-radius: 4px;
	}

	.chat-contact-card--self {
		border-top-right-radius: 4px;
	}

	.chat-contact-card:active {
		opacity: 0.86;
	}

	.contact-card__head {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.contact-card__main {
		flex: 1;
		min-width: 0;
	}

	.contact-card__name {
		display: block;
		font-size: 14px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.contact-card__qq {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.contact-card__badge {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 28px;
		height: 28px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
	}

	.contact-card__sign {
		margin-top: 9px;
		padding: 7px 8px;
		border-radius: 7px;
		background-color: var(--qq-card-2);
		font-size: 10px;
		line-height: 1.45;
		color: var(--qq-text-3);
	}

	.contact-card__foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 9px;
		padding-top: 7px;
		border-top: 1px solid var(--qq-line);
		font-size: 9px;
		color: var(--qq-text-4);
	}

	/* 名片选择面板 */
	.contact-pick-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 87;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.contact-pick-sheet {
		padding: 16px 16px calc(12px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		animation: sheet-up 0.24s ease-out both;
	}

	.contact-pick-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		margin-bottom: 12px;
	}

	.contact-pick-head__title {
		display: block;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.contact-pick-head__sub {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.contact-pick-head__cancel {
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.contact-pick-search {
		display: flex;
		align-items: center;
		height: 34px;
		padding: 0 10px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
	}

	.contact-pick-search__input {
		flex: 1;
		height: 100%;
		margin-left: 7px;
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.contact-pick-list {
		height: 42vh;
		margin-top: 8px;
		border-top: 1px solid var(--qq-line);
	}

	.contact-pick-item {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.contact-pick-item:active {
		opacity: 0.72;
	}

	.contact-pick-item__main {
		flex: 1;
		min-width: 0;
	}

	.contact-pick-item__name {
		display: block;
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.contact-pick-item__qq {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.contact-pick-empty {
		padding: 38px 0;
		text-align: center;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.contact-pick-tip {
		display: block;
		margin-top: 8px;
		text-align: center;
		font-size: 9px;
		color: var(--qq-text-4);
	}

	/* 红包 / 转账发送面板 */
	.pay-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 84;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.pay-sheet {
		padding: 14px 16px calc(18px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		animation: sheet-up 0.24s ease-out both;
	}

	@keyframes card-in {
		from { transform: translateY(7px) scale(0.985); }
		to { transform: translateY(0) scale(1); }
	}

	@keyframes sheet-up {
		from { transform: translateY(24px); }
		to { transform: translateY(0); }
	}

	.pay-sheet__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 16px;
	}

	.pay-sheet__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.pay-sheet__cancel {
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.pay-sheet__amount {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 4px 0 12px;
		border-bottom: 1px solid var(--qq-line);
	}

	.pay-sheet__symbol {
		font-size: 21px;
		font-weight: 700;
		color: #e23b3b;
	}

	.pay-sheet__amount--transfer .pay-sheet__symbol {
		color: #f09b18;
	}

	.pay-sheet__input {
		flex: 1;
		height: 42px;
		font-size: 30px;
		font-weight: 700;
		color: var(--qq-text);
	}

	.pay-sheet__quick {
		display: flex;
		gap: 8px;
		margin: 12px 0;
	}

	.pay-sheet__chip {
		padding: 4px 10px;
		border-radius: 14px;
		background-color: var(--qq-card-2);
		font-size: 11px;
		color: var(--qq-text-2);
	}

	.pay-sheet__note {
		height: 40px;
		padding: 0 12px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.pay-sheet__submit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 44px;
		margin-top: 14px;
		border-radius: 10px;
		background: linear-gradient(135deg, #fb7a62, #e23b3b);
		font-size: 14px;
		font-weight: 600;
		color: #ffffff;
	}

	.pay-sheet__submit--transfer {
		background: linear-gradient(135deg, #ffc15a, #f09b18);
	}

	.pay-sheet__submit:active {
		opacity: 0.86;
	}

	.pay-sheet__tip {
		display: block;
		margin-top: 9px;
		text-align: center;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	/* 红包 / 转账详情 */
	.pay-card-mask {
		position: fixed;
		inset: 0;
		z-index: 95;
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgba(10, 12, 16, 0.58);
		backdrop-filter: blur(3px);
	}

	.pay-card-box {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 278px;
		padding: 24px 20px 18px;
		border-radius: 18px;
		overflow: hidden;
		color: #ffffff;
		background: linear-gradient(160deg, #f96851 0%, #df3333 60%, #c91f2b 100%);
		box-shadow: 0 18px 40px rgba(0, 0, 0, 0.28);
		animation: pay-pop 0.26s ease-out both;
	}

	.pay-card-box::after {
		content: '';
		position: absolute;
		left: -34px;
		top: -46px;
		width: 140px;
		height: 140px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.08);
	}

	.pay-card-box--transfer {
		background: linear-gradient(160deg, #ffc65b 0%, #f0a020 62%, #de8810 100%);
	}

	@keyframes pay-pop {
		from { transform: translateY(14px) scale(0.96); }
		to { transform: translateY(0) scale(1); }
	}

	.pay-card-avatar {
		position: relative;
		z-index: 1;
		padding: 2px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.4);
	}

	.pay-card-from {
		margin-top: 9px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.78);
	}

	.pay-card-number {
		display: flex;
		align-items: baseline;
		gap: 3px;
		margin-top: 10px;
	}

	.pay-card-symbol {
		font-size: 16px;
		font-weight: 600;
	}

	.pay-card-amount {
		font-size: 35px;
		font-weight: 700;
		letter-spacing: -0.6px;
	}

	.pay-card-note {
		margin-top: 5px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.8);
		text-align: center;
	}

	.pay-card-open {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 58px;
		height: 58px;
		margin-top: 18px;
		border-radius: 50%;
		background: #ffffff;
		box-shadow: 0 6px 16px rgba(0, 0, 0, 0.16);
		font-size: 22px;
		font-weight: 700;
		color: #d93333;
	}

	.pay-card-open--transfer {
		width: auto;
		height: 38px;
		padding: 0 22px;
		border-radius: 19px;
		font-size: 13px;
		font-weight: 600;
		color: #cc8412;
	}

	.pay-card-open:active {
		transform: scale(0.95);
	}

	.pay-card-done {
		display: flex;
		align-items: center;
		gap: 5px;
		margin-top: 18px;
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.9);
	}

	.pay-card-close {
		margin-top: 13px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.58);
	}

	/* 视频播放器 */
	.video-mask {
		position: fixed;
		inset: 0;
		z-index: 96;
		background: #000000;
	}

	.video-player {
		position: relative;
		width: 100%;
		max-width: 430px;
		height: 100%;
		margin: 0 auto;
		overflow: hidden;
		background: #000000;
	}

	.video-poster {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	/* 真播放的 mp4：铺满弹层，交互都走外面那层自定义 UI */
	.video-real {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.video-progress__fill--real {
		animation: none;
	}

	.video-shade {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.1) 35%, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.7));
	}

	.video-top {
		position: absolute;
		top: calc(16px + env(safe-area-inset-top));
		left: 14px;
		right: 14px;
		z-index: 3;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.video-top__label {
		font-size: 13px;
		color: rgba(255, 255, 255, 0.9);
	}

	.video-top__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: rgba(0, 0, 0, 0.34);
	}

	.video-center {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.video-center__btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 62px;
		height: 62px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.42);
		background: rgba(0, 0, 0, 0.38);
		backdrop-filter: blur(3px);
	}

	.video-bottom {
		position: absolute;
		left: 18px;
		right: 18px;
		bottom: calc(34px + env(safe-area-inset-bottom));
		z-index: 3;
	}

	.video-progress {
		height: 3px;
		border-radius: 2px;
		overflow: hidden;
		background: rgba(255, 255, 255, 0.24);
	}

	.video-progress__fill {
		height: 100%;
		width: 0;
		border-radius: 2px;
		background: #ffffff;
		animation-name: video-fill;
		animation-timing-function: linear;
		animation-fill-mode: forwards;
	}

	@keyframes video-fill {
		from { width: 0; }
		to { width: 100%; }
	}

	.video-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 8px;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.65);
	}

	/* G：多选、批量删除与转发 */
	.chat-hd-text {
		padding: 0 4px;
		font-size: 13px;
		color: #12b7f5;
	}

	.chat-row {
		position: relative;
	}

	.chat-row--multi {
		padding-left: 30px;
	}

	.chat-row--selected {
		border-radius: 10px;
		background-color: var(--qq-blue-light);
	}

	.chat-pick {
		position: absolute;
		left: 3px;
		top: 9px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 1.5px solid #c9cdd4;
		background-color: var(--qq-card);
		box-sizing: border-box;
	}

	.chat-pick--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.chat-pick__dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background-color: #ffffff;
		opacity: 0;
	}

	.chat-pick--on .chat-pick__dot {
		opacity: 1;
	}

	.chat-multi {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 8px 12px calc(8px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--qq-line);
		background-color: var(--qq-card);
	}

	.chat-multi__info {
		display: flex;
		align-items: baseline;
		gap: 3px;
		flex: 1;
		min-width: 0;
	}

	.chat-multi__count {
		font-size: 18px;
		font-weight: 700;
		color: #12b7f5;
	}

	.chat-multi__label {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.chat-multi__btn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		height: 34px;
		padding: 0 8px;
		border-radius: 8px;
		background-color: var(--qq-blue-light);
		font-size: 12px;
		color: #12b7f5;
	}

	.chat-multi__btn--danger {
		color: #fa5151;
		background-color: rgba(250, 81, 81, 0.08);
	}

	.chat-multi__btn--disabled {
		opacity: 0.42;
	}

	.chat-multi__cancel {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 34px;
		padding: 0 7px;
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.forward-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 84;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.forward-sheet {
		max-height: 72vh;
		display: flex;
		flex-direction: column;
		padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.forward-head {
		display: flex;
		align-items: baseline;
		gap: 8px;
		padding-bottom: 10px;
		border-bottom: 1px solid var(--qq-line);
	}

	.forward-head__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.forward-head__sub {
		flex: 1;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.forward-head__actions {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-left: auto;
	}

	.forward-head__mode {
		font-size: 12px;
		color: #12b7f5;
	}

	.forward-head__close {
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.forward-list {
		height: 48vh;
	}

	.forward-item--selected {
		border-radius: 10px;
		background-color: var(--qq-blue-light);
	}

	.forward-check {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: 1px solid var(--qq-line);
		background-color: var(--qq-card);
	}

	.forward-check--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.forward-check__tick {
		font-size: 12px;
		font-weight: 700;
		color: #ffffff;
	}

	.forward-foot {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-top: 10px;
		border-top: 1px solid var(--qq-line);
	}

	.forward-foot__count {
		flex: 1;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.forward-foot__send {
		padding: 8px 16px;
		border-radius: 8px;
		background-color: #12b7f5;
		font-size: 12px;
		font-weight: 600;
		color: #ffffff;
	}

	.forward-foot__send--disabled {
		opacity: 0.42;
	}

	.forward-item {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 2px;
		border-bottom: 1px solid var(--qq-line);
	}

	.forward-item:last-child {
		border-bottom: none;
	}

	.forward-item__main {
		flex: 1;
		min-width: 0;
	}

	.forward-item__name {
		display: block;
		font-size: 13px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.forward-item__sub {
		display: block;
		margin-top: 2px;
		font-size: 10.5px;
		color: var(--qq-text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.forward-empty {
		padding: 26px 0;
		text-align: center;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.merge-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 88;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.38);
	}

	.merge-sheet {
		max-height: 78vh;
		display: flex;
		flex-direction: column;
		padding: 14px 14px calc(10px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.merge-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		padding-bottom: 10px;
		border-bottom: 1px solid var(--qq-line);
	}

	.merge-head__title {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.merge-head__sub {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.merge-head__close {
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.merge-list {
		height: 56vh;
	}

	.merge-list--short {
		height: 30vh;
	}

	.merge-list--medium {
		height: 46vh;
	}

	.merge-item {
		display: flex;
		gap: 9px;
		padding: 10px 0;
	}

	.merge-item--continuation {
		padding-top: 4px;
	}

	.merge-item--group-end {
		border-bottom: 1px solid var(--qq-line);
	}

	.merge-item:last-child {
		border-bottom: none;
	}

	.merge-avatar {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border-radius: 8px;
		flex-shrink: 0;
		background: linear-gradient(135deg, #6d7cff, #9b6cff);
		font-size: 12px;
		font-weight: 600;
		color: #ffffff;
	}

	.merge-avatar--ghost {
		visibility: hidden;
	}

	.merge-main {
		flex: 1;
		min-width: 0;
	}

	.merge-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.merge-meta--grouped {
		justify-content: flex-end;
	}

	.merge-meta__name {
		font-size: 11px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.merge-meta__time {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.merge-text-wrap {
		margin-top: 4px;
	}

	.merge-text {
		display: block;
		padding: 6px 9px;
		border-radius: 8px;
		background-color: var(--qq-bg);
		font-size: 12px;
		line-height: 1.5;
		color: var(--qq-text);
		white-space: pre-wrap;
		word-break: break-word;
	}

	.merge-expand {
		display: inline-block;
		margin-top: 2px;
		font-size: 10px;
		color: #12b7f5;
	}

	.merge-image {
		width: 90px;
		height: 90px;
		margin-top: 4px;
		border-radius: 8px;
		background-color: var(--qq-bg);
	}

	.merge-empty {
		padding: 30px 0;
		text-align: center;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.merge-foot {
		padding: 9px 0 2px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.confirm-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 86;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.4);
	}

	.confirm-box {
		width: 286px;
		padding: 20px 18px 0;
		border-radius: 14px;
		overflow: hidden;
		background-color: var(--qq-card);
		text-align: center;
	}

	.confirm-box__title {
		display: block;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.confirm-box__sub {
		display: block;
		margin-top: 8px;
		font-size: 11.5px;
		line-height: 1.5;
		color: var(--qq-text-3);
	}

	.confirm-box__extra {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 14px -18px 0;
		padding: 11px 18px;
		border-top: 1px solid var(--qq-line);
		font-size: 13px;
		color: #fa5151;
	}

	.confirm-box__extra-arrow {
		font-size: 16px;
		color: var(--qq-text-3);
	}

	.confirm-box__actions {
		display: flex;
		margin: 18px -18px 0;
		border-top: 1px solid var(--qq-line);
	}

	.confirm-box__btn {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 46px;
		font-size: 15px;
		color: var(--qq-text);
	}

	.confirm-box__btn:first-child {
		border-right: 1px solid var(--qq-line);
	}

	.confirm-box__btn--danger {
		color: #fa5151;
		font-weight: 500;
	}

	/* H：时间分组、未读分隔、发送状态与定位高亮 */
	.chat-time {
		display: flex;
		justify-content: center;
		margin: -2px 0 8px;
	}

	.chat-time text {
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.chat-unread {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 2px 2px 12px;
	}

	.chat-unread__line {
		flex: 1;
		height: 1px;
		background-color: rgba(18, 183, 245, 0.28);
	}

	.chat-unread__text {
		padding: 3px 8px;
		border-radius: 9px;
		background-color: var(--qq-blue-light);
		font-size: 9.5px;
		color: #12b7f5;
		white-space: nowrap;
	}

	.chat-status {
		margin-top: 4px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.chat-status--sending {
		color: #12b7f5;
	}

	.chat-row--flash {
		border-radius: 10px;
		background-color: rgba(18, 183, 245, 0.12);
		box-shadow: 0 0 0 1.5px rgba(18, 183, 245, 0.38);
	}

	.chat-quote-block {
		cursor: pointer;
	}

	.chat-quote-block__hint {
		display: block;
		margin-top: 2px;
		font-size: 9px;
		color: #12b7f5;
		text-align: right;
	}

	.chat-quote-block--self .chat-quote-block__hint {
		color: rgba(255, 255, 255, 0.72);
	}
</style>
