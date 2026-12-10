<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import {
		findUserOrNull,
		hasUnreadMention,
		markConversationRead,
		groupAlbumsOf,
		albumWaitsMe,
		albumWaitsOnlyMe,
		todoWaitsOnlyMe,
		voteWaitsOnlyMe,
		groupTodayDueCount,
		groupAlbumUrgentItems,
		groupTodosOf,
		groupVotesOf,
		markReminded,
		remindOneMember,
		groupUrgentNudgeCount,
		qqStore,
		hideConversation,
		removeConversation,
		sortedConversations,
		toggleMute,
		togglePin,
	} from '@/qq/store'
	import {
		goChatByConversation,
		goGroupAlbum,
		goGroupTodo,
		goGroupVote,
		goNewGroup,
		goScan,
		goSearch,
		goTab,
		takeMissingNotice,
	} from '@/qq/router'
	import { dueToday, isOverdue, remainingText } from '@/qq/group-due'
	import type { QQConversation } from '@/qq/types'

	/** 这个群有几件「别人负责、逾期、还没催」的事 */
	const urgentOf = (conv: QQConversation) =>
		conv.type === 'group' && !conv.left
			? groupUrgentNudgeCount(conv.id) + groupAlbumUrgentItems(conv.id).length
			: 0
	/** 没有急件、但今天有件要收尾的群：换成橙标，位置和急件红标同一个 */
	const todayOf = (conv: QQConversation) =>
		conv.type === 'group' && !conv.left ? groupTodayDueCount(conv.id) : 0

	type DueItem = { key: string; kind: 'todo' | 'vote' | 'album'; title: string; due: string }
	const dueSheet = ref<{ conv: QQConversation; items: DueItem[] } | null>(null)

	/** 点橙标就地摊开今天这几件，省一次「进群 → 找入口」 */
	function openDueSheet(conv: QQConversation) {
		const todos = groupTodosOf(conv.id)
			.filter((t) => !t.joined && dueToday(t.due))
			.map((t) => ({ key: `t-${t.id}`, kind: 'todo' as const, title: t.title, due: t.due }))
		const votes = groupVotesOf(conv.id)
			.filter((v) => !v.closed && dueToday(v.deadline))
			.map((v) => ({ key: `v-${v.id}`, kind: 'vote' as const, title: v.title, due: v.deadline }))
		const albums = groupAlbumsOf(conv.id)
			.filter((a) => !!a.due && dueToday(a.due) && albumWaitsMe(a))
			.map((a) => ({ key: `ga-${a.id}`, kind: 'album' as const, title: a.name, due: a.due as string }))
		dueSheet.value = { conv, items: [...todos, ...votes, ...albums] }
	}

	type UrgentItem = {
		key: string
		kind: 'todo' | 'album'
		label: string
		todoId?: string
		albumId?: string
		title: string
		due: string
		assigneeId: string
		assigneeName: string
	}
	const urgentSheet = ref<{ conv: QQConversation; items: UrgentItem[] } | null>(null)

	/** 红标就地摊开「谁负责、哪一件、还剩多久」，行内一步催掉；待办和相册同一张清单 */
	function urgentItemsOf(conv: QQConversation): UrgentItem[] {
		const todos: UrgentItem[] = groupTodosOf(conv.id)
			.filter(
				(t) =>
					!!t.assigneeId &&
					t.assigneeId !== 'me' &&
					!t.joined &&
					isOverdue(t.due) &&
					!((t.remindMap || {})[t.assigneeId as string] || '')
			)
			.map((t) => ({
				key: `u-${t.id}`,
				kind: 'todo',
				label: '群待办',
				todoId: t.id,
				title: t.title,
				due: t.due,
				assigneeId: t.assigneeId as string,
				assigneeName: findUserOrNull(t.assigneeId as string)?.name || '成员',
			}))
		const albums: UrgentItem[] = groupAlbumUrgentItems(conv.id).map((a) => ({
			key: `a-${a.albumId}`,
			kind: 'album',
			label: '群相册',
			albumId: a.albumId,
			title: a.name,
			due: a.due,
			assigneeId: a.assigneeId,
			assigneeName: findUserOrNull(a.assigneeId)?.name || '成员',
		}))
		return [...todos, ...albums]
	}

	function openUrgentSheet(conv: QQConversation) {
		urgentSheet.value = { conv, items: urgentItemsOf(conv) }
	}

	function nudgeUrgent(item: UrgentItem) {
		const conv = urgentSheet.value?.conv
		if (!conv) return
		const isAlbum = item.kind === 'album'
		const out = remindOneMember(
			conv.id,
			item.assigneeId,
			isAlbum ? `相册「${item.title}」已经过收图时间了，等你补几张` : `请尽快完成群待办：${item.title}`,
			isAlbum ? `album:${item.albumId}` : '群待办',
			isAlbum ? '群相册' : '群待办',
			isAlbum ? { kind: 'album', itemId: item.albumId } : { kind: 'todo', itemId: item.todoId }
		)
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		if (isAlbum && item.albumId) markReminded('album', item.albumId, item.assigneeId)
		else if (item.todoId) markReminded('todo', item.todoId, item.assigneeId)
		uni.showToast({ title: `已在群里催 @${item.assigneeName}`, icon: 'none' })
		const left = urgentItemsOf(conv)
		if (!left.length) urgentSheet.value = null
		else urgentSheet.value = { conv, items: left }
	}

	function goDueItem(item: DueItem) {
		const conv = dueSheet.value?.conv
		dueSheet.value = null
		if (!conv) return
		if (item.kind === 'todo') goGroupTodo(conv.id)
		else if (item.kind === 'album') goGroupAlbum(conv.id)
		else goGroupVote(conv.id)
	}

	type OverviewItem = {
		key: string
		convId: string
		convName: string
		kind: 'todo' | 'vote' | 'album'
		title: string
		due: string
		/** 别人负责、已过点、还没催过：行尾给一枚「催他」 */
		urgent?: { todoId?: string; albumId?: string; assigneeId: string; assigneeName: string }
		/** 缺口正好只剩自己：条带和清单里直接说「只差你」 */
		onlyMe?: boolean
	}
	const overviewOpen = ref(false)

	/** 跨群要收尾的件：今天到期的 + 已经过点的，都算今天得处理；待办 / 投票 / 相册一起收 */
	function overviewItemsOf(conv: QQConversation): OverviewItem[] {
		const todos = groupTodosOf(conv.id)
			.filter((t) => !t.joined && (dueToday(t.due) || isOverdue(t.due)))
			.map((t) => ({
				key: `o-t-${t.id}`,
				convId: conv.id,
				convName: conv.name,
				kind: 'todo' as const,
				title: t.title,
				due: t.due,
				onlyMe: todoWaitsOnlyMe(t),
				urgent:
					!!t.assigneeId &&
					t.assigneeId !== 'me' &&
					isOverdue(t.due) &&
					!((t.remindMap || {})[t.assigneeId as string] || '')
						? {
								todoId: t.id,
								assigneeId: t.assigneeId as string,
								assigneeName: findUserOrNull(t.assigneeId as string)?.name || '成员',
							}
						: undefined,
			}))
		const votes = groupVotesOf(conv.id)
			.filter((v) => !v.closed && (dueToday(v.deadline) || isOverdue(v.deadline)))
			.map((v) => ({
				key: `o-v-${v.id}`,
				convId: conv.id,
				convName: conv.name,
				kind: 'vote' as const,
				title: v.title,
				due: v.deadline,
				onlyMe: voteWaitsOnlyMe(v),
			}))
		const albums = groupAlbumsOf(conv.id)
			.filter((a) => !!a.due && (dueToday(a.due) || isOverdue(a.due)) && albumWaitsMe(a))
			.map((a) => ({
				key: `o-a-${a.id}`,
				convId: conv.id,
				convName: conv.name,
				kind: 'album' as const,
				title: a.name,
				due: a.due as string,
				onlyMe: albumWaitsOnlyMe(a),
				urgent:
					!!a.assigneeId &&
					a.assigneeId !== 'me' &&
					isOverdue(a.due as string) &&
					!((a.remindMap || {})[a.assigneeId] || '')
						? {
								albumId: a.id,
								assigneeId: a.assigneeId,
								assigneeName: findUserOrNull(a.assigneeId)?.name || '成员',
							}
						: undefined,
			}))
		// 已过点的排前面，同一群先说最急的
		return [...todos, ...votes, ...albums].sort(
			(a, b) => Number(isOverdue(b.due)) - Number(isOverdue(a.due))
		)
	}

	const todayGroupList = computed(() =>
		sortedConversations.value.filter(
			(conv) => conv.type === 'group' && !conv.left && overviewItemsOf(conv).length > 0
		)
	)
	const todayTotal = computed(() =>
		todayGroupList.value.reduce((sum, conv) => sum + overviewItemsOf(conv).length, 0)
	)
	/** 今天这几件里，缺口只剩自己一个人的有几件 */
	const todayOnlyMe = computed(() =>
		todayGroupList.value.reduce(
			(sum, conv) => sum + overviewItemsOf(conv).filter((item) => item.onlyMe).length,
			0
		)
	)
	const overviewItems = computed<OverviewItem[]>(() =>
		todayGroupList.value.flatMap((conv) => overviewItemsOf(conv))
	)
	/** 面板里只留已过点的件，急着催的时候一键筛出来 */
	const overviewLateOnly = ref(false)
	const overviewLateCount = computed(
		() => overviewItems.value.filter((item) => isOverdue(item.due)).length
	)
	const overviewShown = computed(() =>
		overviewLateOnly.value
			? overviewItems.value.filter((item) => isOverdue(item.due))
			: overviewItems.value
	)

	/** 跨群清单里就地催办：和急件面板同一套提醒口径 */
	function nudgeOverview(item: OverviewItem) {
		const urgent = item.urgent
		if (!urgent) return
		const isAlbum = item.kind === 'album'
		const out = remindOneMember(
			item.convId,
			urgent.assigneeId,
			isAlbum
				? `相册「${item.title}」今天要收尾了，等你补几张`
				: `请尽快完成群待办：${item.title}`,
			isAlbum ? `album:${urgent.albumId}` : '群待办',
			isAlbum ? '群相册' : '群待办',
			isAlbum ? { kind: 'album', itemId: urgent.albumId } : { kind: 'todo', itemId: urgent.todoId }
		)
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		if (isAlbum && urgent.albumId) markReminded('album', urgent.albumId, urgent.assigneeId)
		else if (urgent.todoId) markReminded('todo', urgent.todoId, urgent.assigneeId)
		uni.showToast({ title: `已在群里催 @${urgent.assigneeName}`, icon: 'none' })
	}

	/** 每次打开都从「全部」看起 */
	function openOverview() {
		overviewLateOnly.value = false
		overviewOpen.value = true
	}

	function goOverviewItem(item: OverviewItem) {
		overviewOpen.value = false
		overviewLateOnly.value = false
		if (item.kind === 'album') goGroupAlbum(item.convId)
		else if (item.kind === 'todo') goGroupTodo(item.convId)
		else goGroupVote(item.convId)
	}

	const statusBarHeight = ref(0)
	const showActions = ref(false)
	const swipeOpenId = ref('')
	const deleteTarget = ref<QQConversation | null>(null)

	function showMissingNotice() {
		const notice = takeMissingNotice()
		if (notice) {
			setTimeout(() => uni.showToast({ title: notice, icon: 'none', duration: 1600 }), 300)
		}
	}

	onLoad(() => {
		try {
			statusBarHeight.value = uni.getSystemInfoSync().statusBarHeight || 0
		} catch (e) {
			statusBarHeight.value = 0
		}
		showMissingNotice()
	})

	onShow(() => {
		showMissingNotice()
	})

	const topPad = computed(() => (statusBarHeight.value ? `${statusBarHeight.value}px` : '8px'))
	const list = sortedConversations

	function openChat(conv: QQConversation) {
		// 左滑操作条展开时，点击只负责收起，不进入会话
		if (swipeOpenId.value) return
		markConversationRead(conv.id)
		goChatByConversation(conv.id)
	}

	function onSwipeClose(id: string) {
		if (swipeOpenId.value === id) swipeOpenId.value = ''
	}

	function swipeOptions(conv: QQConversation) {
		return [
			{
				text: conv.pinned ? '取消置顶' : '置顶',
				bg: '#12B7F5',
				color: '#ffffff',
				icon: 'home-totop',
			},
			{
				text: conv.muted ? '取消免打扰' : '免打扰',
				bg: '#E9ECF0',
				color: '#41454C',
				icon: conv.muted ? 'notice' : 'notice-no',
			},
			{ text: '删除', bg: '#FA5151', color: '#ffffff', icon: 'delete' },
		]
	}

	function onSwipe(option: any, conv: QQConversation) {
		const text = option?.text || ''
		if (text === '删除') {
			askDeleteConversation(conv)
			return
		}
		if (text.includes('置顶')) {
			togglePin(conv.id)
			uni.showToast({ title: conv.pinned ? '已取消置顶' : '已置顶', icon: 'none' })
			return
		}
		if (text.includes('免打扰')) toggleMute(conv.id)
	}

	function askDeleteConversation(conv: QQConversation) {
		deleteTarget.value = conv
	}

	function closeDeleteConversation() {
		deleteTarget.value = null
	}

	function doDeleteConversation() {
		const conv = deleteTarget.value
		if (!conv) return
		closeDeleteConversation()
		swipeOpenId.value = ''
		// 群会话只做「移除会话」：群数据与聊天记录都保留，仍可从联系人 · 群聊找回
		if (conv.type === 'group') {
			hideConversation(conv.id)
			uni.showToast({ title: '已从会话列表移除', icon: 'none' })
			return
		}
		removeConversation(conv.id)
		uni.showToast({ title: '已删除该会话', icon: 'none' })
	}

	function onAction(key: string) {
		showActions.value = false
		if (key === 'group') return goNewGroup()
		if (key === 'scan') return goScan()
		if (key === 'channel') return goTab('channel')
		if (key === 'search') return goSearch()
	}

	const actions = [
		{ key: 'group', label: '发起群聊', icon: 'team', color: '#12B7F5' },
		{ key: 'search', label: '加好友', icon: 'search', color: '#FF9F1C' },
		{ key: 'scan', label: '扫一扫', icon: 'scan', color: '#32C48D' },
		{ key: 'channel', label: '逛频道', icon: 'discover-planet', color: '#8E54E9' },
	]
</script>

<template>
	<view class="qq-page qq-page--tab">
		<!-- 顶部：头像 / 搜索 / 加号 -->
		<view class="msg-header">
			<view :style="{ height: topPad }" />
			<view class="msg-header__bar">
				<view @tap="goTab('mine')">
					<qq-avatar
						:name="qqStore.user.name"
						:from="qqStore.user.avatarFrom"
						:to="qqStore.user.avatarTo"
						:size="32"
						:online="true"
					/>
				</view>
				<view class="msg-header__search" @tap="goSearch">
					<tn-icon name="search" size="14px" color="tn-grey" />
					<text class="msg-header__search-text">搜索</text>
					<tn-icon name="microphone" size="15px" color="tn-grey" />
				</view>
				<view class="msg-header__add" @tap="showActions = true">
					<tn-icon name="add" size="19px" color="tn-white" />
				</view>
			</view>
		</view>

		<!-- 跨群今日总览 -->
		<view v-if="todayTotal" class="msg-today" @tap="openOverview">
			<text class="msg-today__dot" />
			<text class="msg-today__text"
				>今天 {{ todayGroupList.length }} 个群 · {{ todayTotal }} 件要收尾</text
			>
			<text v-if="todayOnlyMe" class="msg-today__onlyme">其中 {{ todayOnlyMe }} 件只差你</text>
			<tn-icon name="right" size="12px" color="#C9CDD4" />
		</view>

		<!-- 会话列表 -->
		<view class="msg-list">
			<view v-for="conv in list" :key="conv.id" class="msg-list__item">
				<qq-swipe
					:options="swipeOptions(conv)"
					@select="onSwipe($event, conv)"
					@open="swipeOpenId = conv.id"
					@close="onSwipeClose(conv.id)"
				>
					<view
						class="conv"
						:class="{ 'conv--pinned': conv.pinned, 'conv--left': conv.left }"
						@tap="openChat(conv)"
					>
						<qq-avatar
							:name="conv.name"
							:from="conv.avatarFrom"
							:to="conv.avatarTo"
							:text="conv.avatarText"
							:group="conv.type === 'group'"
							:online="!!conv.online"
							:size="46"
						/>
						<view class="conv__main">
							<view class="conv__top">
								<view class="conv__name-row">
									<text class="conv__name">{{ conv.name }}</text>
									<text v-if="conv.type === 'group' && !conv.left" class="qq-chip">
										{{ conv.members }}人
									</text>
									<text
										v-if="urgentOf(conv)"
										class="conv__urgent"
										@tap.stop="openUrgentSheet(conv)"
										>超时未催 {{ urgentOf(conv) }}</text
									>
									<text
										v-else-if="todayOf(conv)"
										class="conv__urgent conv__urgent--today"
										@tap.stop="openDueSheet(conv)"
										>今天 {{ todayOf(conv) }}</text
									>
					<text v-if="conv.left" class="conv__left-chip">已退出</text>
									<tn-icon
										v-if="conv.muted"
										name="notice-no"
										size="12px"
										color="#A6AAB2"
									/>
								</view>
								<text class="conv__time">{{ conv.time }}</text>
							</view>
							<view class="conv__bottom">
								<view class="conv__preview-wrap">
									<text v-if="hasUnreadMention(conv)" class="conv__at">@我</text>
									<text v-if="conv.draft" class="conv__draft">[草稿]</text>
									<text
										class="conv__preview"
										:class="{ 'conv__preview--unread': conv.unread > 0 }"
									>
										{{ conv.draft || conv.lastMessage }}
									</text>
								</view>
								<view class="conv__right">
									<view v-if="conv.pinned" class="conv__pin">
										<tn-icon name="home-totop" size="12px" color="#12B7F5" />
									</view>
									<view
										v-if="conv.unread > 0"
										class="qq-badge"
										:class="{ 'qq-badge--dot': conv.muted }"
									>
										{{ conv.muted ? '' : conv.unread > 99 ? '99+' : conv.unread }}
									</view>
								</view>
							</view>
						</view>
					</view>
				</qq-swipe>
			</view>

			<view v-if="!list.length" class="msg-empty">
				<tn-empty mode="message" show-tips>
					<template #tips>还没有会话，去联系人页打个招呼吧</template>
				</tn-empty>
			</view>

			<view v-else class="msg-footer">左滑会话可置顶 / 免打扰 / 删除</view>
		</view>

		<!-- 加号菜单 -->
		<view v-if="showActions" class="action-mask" @tap="showActions = false">
			<view class="action-sheet" @tap.stop>
				<view class="action-sheet__grid">
					<view
						v-for="action in actions"
						:key="action.key"
						class="action-sheet__item"
						@tap="onAction(action.key)"
					>
						<view class="action-sheet__icon" :style="{ backgroundColor: action.color }">
							<tn-icon :name="action.icon" size="22px" color="tn-white" />
						</view>
						<text class="action-sheet__label">{{ action.label }}</text>
					</view>
				</view>
				<view class="action-sheet__cancel" @tap="showActions = false">取消</view>
			</view>
		</view>

		<!-- 急件：点红标就地摊开，行内直接催 -->
		<view v-if="urgentSheet" class="due-mask" @tap="urgentSheet = null">
			<view class="due-sheet" @tap.stop>
				<view class="due-sheet__hd">
					<text class="due-sheet__title"
						>{{ urgentSheet.conv.name }} · {{ urgentSheet.items.length }} 件超时没催</text
					>
					<text class="due-sheet__close" @tap="urgentSheet = null">关闭</text>
				</view>
				<view v-for="item in urgentSheet.items" :key="item.key" class="due-sheet__row">
					<text class="due-sheet__dot due-sheet__dot--late" />
					<view class="due-sheet__main">
						<text class="due-sheet__name">{{ item.title }}</text>
						<text class="due-sheet__sub"
							>{{ item.label }} · {{ item.assigneeName }} 负责 · 截止 {{ item.due
							}}<text class="due-sheet__left due-sheet__left--late"> · 已超时</text></text
						>
					</view>
					<view class="due-sheet__act" @tap.stop="nudgeUrgent(item)">
						<text class="due-sheet__act-text">催他</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 跨群今日清单 -->
		<view v-if="overviewOpen" class="due-mask" @tap="overviewOpen = false">
			<view class="due-sheet" @tap.stop>
				<view class="due-sheet__hd">
					<text class="due-sheet__title"
						>今天 {{ todayGroupList.length }} 个群 · {{ todayTotal }} 件</text
					>
					<text class="due-sheet__close" @tap="overviewOpen = false">关闭</text>
				</view>
				<view v-if="overviewLateCount" class="due-sheet__seg">
					<view
						class="due-sheet__seg-btn"
						:class="{ 'due-sheet__seg-btn--on': !overviewLateOnly }"
						@tap="overviewLateOnly = false"
					>
						<text class="due-sheet__seg-text">全部 {{ overviewItems.length }}</text>
					</view>
					<view
						class="due-sheet__seg-btn due-sheet__seg-btn--late"
						:class="{ 'due-sheet__seg-btn--on': overviewLateOnly }"
						@tap="overviewLateOnly = true"
					>
						<text class="due-sheet__seg-text">只看超时 {{ overviewLateCount }}</text>
					</view>
				</view>
				<view
					v-for="item in overviewShown"
					:key="item.key"
					class="due-sheet__row"
					@tap="goOverviewItem(item)"
				>
					<text
						class="due-sheet__dot"
						:class="
							item.urgent
								? 'due-sheet__dot--late'
								: `due-sheet__dot--${item.kind === 'album' ? 'album' : item.kind === 'todo' ? 'todo' : 'vote'}`
						"
					/>
					<view class="due-sheet__main">
						<text class="due-sheet__name"
							>{{ item.title }}<text v-if="item.onlyMe" class="due-sheet__onlyme">只差你</text></text
						>
						<text class="due-sheet__sub"
							>{{ item.convName }} · {{ item.kind === 'album' ? '群相册' : item.kind === 'todo' ? '群待办' : '群投票' }} · 截止
							{{ item.due }}<text v-if="remainingText(item.due)" class="due-sheet__left"
								> · {{ remainingText(item.due) }}</text
							></text
						>
					</view>
					<view v-if="item.urgent" class="due-sheet__act" @tap.stop="nudgeOverview(item)">
						<text class="due-sheet__act-text">催他</text>
					</view>
					<tn-icon v-else name="right" size="13px" color="#C9CDD4" />
				</view>
			</view>
		</view>

		<!-- 今天要收尾的件：点橙标就地摊开 -->
		<view v-if="dueSheet" class="due-mask" @tap="dueSheet = null">
			<view class="due-sheet" @tap.stop>
				<view class="due-sheet__hd">
					<text class="due-sheet__title">{{ dueSheet.conv.name }} · 今天 {{ dueSheet.items.length }} 件</text>
					<text class="due-sheet__close" @tap="dueSheet = null">关闭</text>
				</view>
				<view
					v-for="item in dueSheet.items"
					:key="item.key"
					class="due-sheet__row"
					@tap="goDueItem(item)"
				>
					<text class="due-sheet__dot" :class="`due-sheet__dot--${item.kind}`" />
					<view class="due-sheet__main">
						<text class="due-sheet__name">{{ item.title }}</text>
						<text class="due-sheet__sub"
							>{{ item.kind === 'todo' ? '群待办' : item.kind === 'album' ? '群相册' : '群投票' }} · 截止
							{{ item.due }}<text v-if="remainingText(item.due)" class="due-sheet__left"
								> · {{ remainingText(item.due) }}</text
							></text
						>
					</view>
					<tn-icon name="right" size="13px" color="#C9CDD4" />
				</view>
			</view>
		</view>

		<view v-if="deleteTarget" class="msg-delete-mask" @tap="closeDeleteConversation">
			<view class="msg-delete-confirm" @tap.stop>
				<text class="msg-delete-confirm__title">
					{{ deleteTarget.type === 'group' ? '移除会话' : '删除会话' }}
				</text>
				<text class="msg-delete-confirm__sub">
					{{
						deleteTarget.type === 'group'
							? `确定把「${deleteTarget.name}」从消息列表移除吗？群聊记录会保留，可在联系人 · 群聊中找回。`
							: `确定删除「${deleteTarget.name}」的会话吗？演示快照中的会话记录也会一并移除。`
					}}
				</text>
				<view class="msg-delete-confirm__btns">
					<view class="msg-delete-confirm__btn" @tap="closeDeleteConversation">
						<text class="msg-delete-confirm__btn-text">取消</text>
					</view>
					<view class="msg-delete-confirm__btn msg-delete-confirm__btn--danger" @tap="doDeleteConversation">
						<text class="msg-delete-confirm__btn-text msg-delete-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>

		<qq-tabbar active="message" />
	</view>
</template>

<style lang="scss" scoped>
	.msg-header {
		position: sticky;
		top: 0;
		z-index: 20;
		background: linear-gradient(180deg, var(--qq-card) 0%, var(--qq-card-2) 100%);
	}

	.msg-header__bar {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 48px;
		padding: 0 14px 8px;
	}

	.msg-header__search {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 5px;
		height: 32px;
		padding: 0 10px;
		border-radius: 16px;
		background-color: var(--qq-bg);
	}

	.msg-header__search-text {
		flex: 1;
		font-size: 12.5px;
		color: var(--qq-text-3);
	}

	.msg-header__add {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
		box-shadow: 0 4px 10px rgba(18, 183, 245, 0.25);
	}

	.msg-list {
		padding-top: 6px;
	}

	.conv {
		display: flex;
		align-items: center;
		padding: 12px 14px;
		background-color: var(--qq-card);
	}

	.conv--pinned {
		background-color: var(--qq-card-2);
	}

	.conv__main {
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.conv__top {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.conv__name-row {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
	}

	.conv__name {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
		max-width: 180px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.conv__time {
		flex-shrink: 0;
		margin-left: 8px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.conv__bottom {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 5px;
	}

	.conv__preview-wrap {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
	}

	.conv__draft {
		flex-shrink: 0;
		font-size: 12px;
		color: #fa5151;
		margin-right: 3px;
	}

	.conv__at {
		flex-shrink: 0;
		margin-right: 4px;
		padding: 1px 4px;
		border-radius: 3px;
		background: rgba(245, 87, 108, 0.12);
		font-size: 9.5px;
		font-weight: 700;
		color: #f5576c;
		line-height: 1.3;
	}

	.conv__preview {
		min-width: 0;
		font-size: 12.5px;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.conv--left .conv__name {
		color: var(--qq-text-3);
	}

	.conv__left-chip {
		display: inline-flex;
		align-items: center;
		height: 16px;
		padding: 0 6px;
		border-radius: 8px;
		background-color: rgba(250, 81, 81, 0.1);
		color: #e8706c;
		font-size: 10px;
	}

	.conv__urgent {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		height: 16px;
		padding: 0 6px;
		border-radius: 8px;
		background-color: rgba(250, 81, 81, 0.12);
		color: rgb(250, 81, 81);
		font-size: 10px;
	}

	.conv__urgent--today {
		background-color: rgba(255, 141, 26, 0.14);
		color: rgb(255, 141, 26);
	}

	.msg-today {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 8px 12px 0;
		padding: 0 12px;
		height: 34px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.msg-today__dot {
		width: 6px;
		height: 6px;
		border-radius: 3px;
		background-color: #ff8d1a;
	}

	.msg-today__text {
		flex: 1;
		min-width: 0;
		font-size: 11.5px;
		color: var(--qq-text-2);
	}

	.msg-today__onlyme {
		flex: none;
		font-size: 10.5px;
		font-weight: 600;
		color: #ff8f1a;
	}

	.due-sheet__onlyme {
		flex: none;
		margin-left: 6px;
		padding: 1px 5px;
		border-radius: 4px;
		font-size: 9px;
		color: #ff8f1a;
		background-color: rgba(255, 143, 26, 0.12);
	}

	.due-sheet__seg {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 14px 8px;
	}

	.due-sheet__seg-btn {
		height: 24px;
		padding: 0 10px;
		border-radius: 12px;
		background-color: rgba(154, 160, 168, 0.12);
	}

	.due-sheet__seg-btn--on {
		background-color: rgba(18, 183, 245, 0.12);
	}

	.due-sheet__seg-btn--late .due-sheet__seg-text {
		color: #fa5151;
	}

	.due-sheet__seg-btn--late.due-sheet__seg-btn--on {
		background-color: rgba(250, 81, 81, 0.12);
	}

	.due-sheet__seg-text {
		font-size: 11px;
		line-height: 24px;
		color: var(--qq-text-3);
	}

	.due-sheet__seg-btn--on .due-sheet__seg-text {
		font-weight: 600;
		color: #12b7f5;
	}

	.due-sheet__seg-btn--late.due-sheet__seg-btn--on .due-sheet__seg-text {
		color: #fa5151;
	}

	.due-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12100;
		display: flex;
		align-items: flex-end;
		width: 100%;
		max-width: 430px;
		padding-bottom: calc(54px + env(safe-area-inset-bottom));
		box-sizing: border-box;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.due-sheet {
		width: 100%;
		padding: 16px 16px 24px;
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		box-sizing: border-box;
	}

	.due-sheet__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 6px;
	}

	.due-sheet__title {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text-1);
	}

	.due-sheet__close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.due-sheet__row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 48px;
		border-top: 1px solid var(--qq-line);
	}

	.due-sheet__dot {
		flex: none;
		width: 6px;
		height: 6px;
		border-radius: 3px;
		background-color: #ff8d1a;
	}

	.due-sheet__dot--vote {
		background-color: #8e54e9;
	}

	.due-sheet__dot--todo {
		background-color: #ff8d1a;
	}

	.due-sheet__dot--album {
		background-color: #32c48d;
	}

	.due-sheet__main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.due-sheet__name {
		font-size: 13px;
		color: var(--qq-text-1);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.due-sheet__sub {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.due-sheet__left {
		color: #ff8d1a;
	}

	.due-sheet__left--late {
		color: #fa5151;
	}

	.due-sheet__dot--late {
		background-color: #fa5151;
	}

	.due-sheet__act {
		flex: none;
		height: 24px;
		padding: 0 10px;
		border-radius: 12px;
		background-color: rgba(250, 81, 81, 0.12);
	}

	.due-sheet__act-text {
		font-size: 11px;
		line-height: 24px;
		color: #fa5151;
	}

	.conv__preview--unread {
		color: #5d626b;
	}

	.conv__right {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		margin-left: 8px;
	}

	.conv__pin {
		display: flex;
		align-items: center;
	}

	.msg-footer {
		padding: 18px 0 calc(18px + env(safe-area-inset-bottom));
		text-align: center;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.msg-empty {
		padding: 60px 0;
	}

	.msg-delete-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12100;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		max-width: 430px;
		padding: 0 24px;
		box-sizing: border-box;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.msg-delete-confirm {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 304px;
		box-sizing: border-box;
		padding: 24px 20px 18px;
		border-radius: 18px;
		background-color: var(--qq-card);
		text-align: center;
	}

	.msg-delete-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.msg-delete-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.msg-delete-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.msg-delete-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.msg-delete-confirm__btn--danger {
		background-color: #fa5151;
	}

	.msg-delete-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.msg-delete-confirm__btn-text--danger {
		color: #ffffff;
	}

	/* 加号菜单 */
	.action-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 80;
		background-color: rgba(0, 0, 0, 0.42);
		display: flex;
		align-items: flex-end;
		justify-content: center;
	}

	.action-sheet {
		width: 100%;
		max-width: 430px;
		padding: 8px 12px calc(12px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card-2);
		animation: sheet-up 0.22s ease;
	}

	@keyframes sheet-up {
		from {
			transform: translateY(100%);
		}
		to {
			transform: translateY(0);
		}
	}

	.action-sheet__grid {
		display: flex;
		background-color: var(--qq-card);
		border-radius: 12px;
		padding: 16px 8px;
	}

	.action-sheet__item {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
	}

	.action-sheet__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 46px;
		height: 46px;
		border-radius: 12px;
	}

	.action-sheet__label {
		font-size: 11.5px;
		color: var(--qq-text-2);
	}

	.action-sheet__cancel {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 48px;
		margin-top: 8px;
		border-radius: 12px;
		background-color: var(--qq-card);
		font-size: 15px;
		font-weight: 500;
		color: var(--qq-text);
	}
</style>
