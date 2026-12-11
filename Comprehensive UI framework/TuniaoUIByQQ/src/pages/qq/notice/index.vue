<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		findConversation,
		findUser,
		findUserOrNull,
		groupMetaOf,
		groupRosterOf,
		coolingRemindIds,
		remindAllNotice,
		remindNoticeMembers,
		remindOneMember,
		markNoticeReminded,
		nudgeTrailEntries,
		nudgeCooldownLeft,
		remindSummary,
		toggleNoticeAck,
		updateGroupNotice,
	} from '@/qq/store'
	import { useGroupPageGuard, useGroupReadOnly } from '@/qq/group-page-guard'
	import { useRemindTick } from '@/qq/use-remind-tick'

	const convId = ref('c3')
	const remindTick = useRemindTick()
	const acknowledged = computed(() => (conv.value?.noticeReadIds || []).includes('me'))
	const likes = ref(12)
	const liked = ref(false)
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		if (options?.open === 'unread') openReader('unread')
	})

	const conv = computed(() => findConversation(convId.value))

	const publisher = computed(() => {
		if (conv.value?.noticeOwner === 'me') {
			return { name: '江屿', role: '群主', from: '#12B7F5', to: '#0A83C4' }
		}
		return convId.value === 'c5'
			? { name: '许嘉树', role: '管理员', from: '#12B7F5', to: '#0A83C4' }
			: { name: '林嘉禾', role: '群主', from: '#FF6B6B', to: '#F5576C' }
	})

	const publishedAt = computed(() => conv.value?.noticeUpdatedAt || '今天 09:30')

	const total = computed(() => conv.value?.members || 128)

	const removedMembers = computed(() => groupMetaOf(convId.value).removed)
	/** 公告版本：0 为初始演示公告，已读同样取种子里的真实集合，每编辑一次 +1 */
	const noticeVersion = computed(() => conv.value?.noticeVersion || 0)
	const readIds = computed(() => conv.value?.noticeReadIds || [])
	/** 已读名单直接取公告的已读集合（剔掉已移出成员），头像也按这个顺序出 */
	const readMemberIds = computed(() => {
		const removed = removedMembers.value
		return readIds.value.filter((id) => !removed.includes(id))
	})
	const readAvatars = computed(() => readMemberIds.value.slice(0, 4).map((id) => findUser(id)))
	const readPercent = computed(() =>
		total.value ? Math.round((readCount.value / total.value) * 100) : 0
	)

	const noticeText = computed(() => conv.value?.notice || '暂无群公告')

	/** 已读成员面板 */
	const readOpen = ref(false)
	const readTab = ref<'read' | 'unread'>('read')

	/** 群成员名册：与待办 / 投票 / 相册共用同一份（大群里含自动补位的成员） */
	const memberRoster = computed(() => groupRosterOf(convId.value))

	/** 名册里没有「我」，但群人数是含我的：用我替换最后一位补位成员，保证「已读 + 未读 = 群人数」 */
	const allMembers = computed(() => {
		const roster = memberRoster.value
		const mine = findUserOrNull('me')
		if (!mine || roster.some((user) => user.id === 'me')) return roster
		const cap = Math.max(0, total.value - 1)
		return [mine, ...roster.slice(0, cap)]
	})
	const readMembers = computed(() =>
		allMembers.value.filter((user) => readMemberIds.value.includes(user.id))
	)
	const unreadMembers = computed(() =>
		allMembers.value.filter((user) => !readMemberIds.value.includes(user.id))
	)
	const readCount = computed(() => Math.min(total.value, readMembers.value.length))
	/** 未读人数直接数名单，不再用「群人数 - 已读」，避免我确认后和名册对不上 */
	const unreadCount = computed(() => unreadMembers.value.length)
	/** 我也还没确认：副标题要标明这一位是自己，不然读者会把「未读 32」当成 32 个别人 */
	const minePending = computed(() => !readMemberIds.value.includes('me'))
	const readMoreText = computed(() =>
		readCount.value === 0 ? '暂无成员已读' : `等 ${readCount.value} 人已读`
	)
	const remindMap = computed(() => conv.value?.noticeRemindMap || {})
	const remindTimes = computed(() => conv.value?.noticeRemindTimes || {})
	const remindedCount = computed(
		() => unreadMembers.value.filter((user) => remindMap.value[user.id]).length
	)

	function remindedAt(userId: string) {
		return remindMap.value[userId] || ''
	}
	const remindMeta = computed(() => remindSummary(remindMap.value, remindTimes.value))

	/** 「已催 N 人」点开的台账：与待办、投票、相册、签到共用 qq-nudge-sheet */
	const nudgeSheet = ref<{
		sub: string
		entries: { id: string; name: string; at: string; cooling?: number }[]
		cool?: { convId: string; kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
	} | null>(null)

	function openTrail() {
		const entries = nudgeTrailEntries(remindMap.value, allMembers.value).map((entry) => ({
			...entry,
			cooling: nudgeCooldownLeft(convId.value, 'notice', undefined, entry.id),
		}))
		if (!entries.length) return
		nudgeSheet.value = {
			sub: '群公告 · 已读确认',
			entries,
			cool: { convId: convId.value, kind: 'notice' },
		}
	}

	function openReader(tab: 'read' | 'unread' = 'read') {
		readTab.value = tab
		readOpen.value = true
	}

	function revealAck() {
		if (!toggleNoticeAck(convId.value, false)) return
		uni.showToast({ title: '已撤回已读状态', icon: 'none' })
	}

	/** 行内说明：已读页都是「已确认已读」，未读页本人多一个「我」前缀 */
	function readerSub(user: { id: string }) {
		if (readTab.value === 'read') return user.id === 'me' ? '我 · 已确认已读' : '已确认已读'
		return user.id === 'me' ? '我 · 还没确认' : '还没确认'
	}

	/** 行尾标签：已读页只有本人能撤回，未读页都能点提醒 */
	function readerAction(user: { id: string }) {
		if (readTab.value === 'read') return user.id === 'me' ? '撤回' : ''
		const at = remindedAt(user.id)
		if (!at) return '提醒'
		const n = remindTimes.value[user.id] || 1
		return n > 1 ? `已催 ${n} 次` : `已提醒 ${at}`
	}

	function readerActionDone(user: { id: string }) {
		return readTab.value === 'unread' && !!remindedAt(user.id)
	}

	/** 单独提醒某位成员看公告：10 分钟内同一个人不重复 @ */
	function remindOneNotice(user: { id: string; name: string }) {
		if (blocked()) return
		if (user.id === 'me') {
			uni.showToast({ title: '自己确认一下就好', icon: 'none' })
			return
		}
		const out = remindOneMember(convId.value, user.id, '请查看群公告并确认已读。', 'notice', '群公告', { kind: 'notice' })
		if (out === 'repeat') {
			uni.showToast({ title: '刚提醒过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markNoticeReminded(convId.value, user.id)
		readOpen.value = false
		uni.showToast({ title: `已在群里 @${user.name}`, icon: 'none' })
	}

	/** 面板里点行尾标签：已读页撤回自己的确认，未读页催办该成员 */
	function onReaderAction(user: { id: string; name: string }) {
		if (blocked()) return
		if (readTab.value === 'read') revealAck()
		else remindOneNotice(user)
	}

	/** 面板里点某一行看小档案：已读的人看「什么时候确认的」，没读的人看催过几次 */
	const memberCard = ref<{
		id: string
		actionText: string
		name: string
		avatarFrom: string
		avatarTo: string
		subtitle: string
		headline: string
		tone: 'ok' | 'off'
		lines: { label: string; value: string }[]
		note: string
	} | null>(null)

	function openMemberCard(member: { id: string; name: string; avatarFrom: string; avatarTo: string }) {
		const read = readMemberIds.value.includes(member.id)
		const at = remindedAt(member.id)
		const mine = member.id === 'me'
		memberCard.value = {
			id: member.id,
			actionText: read || mine || at ? '' : '在群里提醒他',
			name: member.name,
			avatarFrom: mine ? '#12B7F5' : member.avatarFrom,
			avatarTo: mine ? '#4776E6' : member.avatarTo,
			subtitle: '群公告',
			headline: read ? '已确认已读' : '还没确认',
			tone: read ? 'ok' : 'off',
			lines: [
				{ label: '公告已读', value: `${readCount.value} / ${total.value} 人` },
				...(mine
					? [{ label: '我的操作', value: acknowledged.value ? '已点「我已知晓」' : '还没点「我已知晓」' }]
					: []),
				{
					label: '催办记录',
					value: !at
						? '还没催过'
						: (remindTimes.value[user.id] || 1) > 1
							? `已催 ${remindTimes.value[user.id]} 次 · 最近 ${at}`
							: `已提醒 ${at}`
				},
			],
			note: mine
				? '本人的已读状态来自公告页底部「我已知晓」，切页后不再可撤回'
				: '已读与未读两页加起来正好是群成员总数',
		}
	}


	/** 档案里的按钮：直接催这一次，催完收起档案 */
	function remindFromCard() {
		if (blocked()) return
		const card = memberCard.value
		if (!card) return
		memberCard.value = null
		remindOneNotice({ id: card.id, name: card.name })
	}

	/** 这版公告是否已经提醒过全体成员 */
	const reminded = computed(() =>
		conv.value?.noticeRemindVersion === noticeVersion.value && !!conv.value?.noticeRemindAt
	)
	const remindLabel = computed(() => (reminded.value ? '再次提醒' : '提醒全体'))
	/** 底部主按钮：按未读人数与 10 分钟冷却，说清这次能 @ 几个人（我自己不能 @ 自己，要从人里剔掉） */
	function remindPanelLabel() {
		// 冷却到点后按钮人数要自己变
		void remindTick.value
		const cooling = coolingRemindIds(convId.value, 'notice')
		const rest = unreadMembers.value.filter(
			(user) => user.id !== 'me' && !cooling.includes(user.id)
		).length
		if (!rest) return '这些人 10 分钟内都催过了'
		if (rest > 5) return `在群里提醒 5 人（还剩 ${rest} 人）`
		return `在群里提醒 ${rest} 人`
	}

	/** 小字入口：仍然保留 @全体成员 这条更重的提醒 */
	const remindAllLabel = computed(() => (reminded.value ? '再次 @全体成员' : '改为 @全体成员'))

	/** 3 秒内连点视为误触，避免刷屏 */
	let lastRemindAt = 0

	/** 未读页底部批量：一次 @ 未读里的 5 个人，走逐人冷却 */
	function remindUnreadInGroup() {
		if (blocked()) return
		const count = remindNoticeMembers(convId.value, unreadMembers.value.map((user) => user.id))
		if (!count) {
			uni.showToast({ title: '这些成员 10 分钟内都催过了', icon: 'none' })
			return
		}
		readOpen.value = false
		uni.showToast({ title: `已在群里 @${count} 位未读成员`, icon: 'none' })
	}

	/** 在群里发 @全体成员 提醒查看公告，落到聊天页与消息列表预览 */
	function remindAllInGroup() {
		if (blocked()) return
		const now = Date.now()
		if (now - lastRemindAt < 3000) {
			uni.showToast({ title: '刚提醒过，请稍后再试', icon: 'none' })
			return
		}
		const again = reminded.value
		if (!remindAllNotice(convId.value)) {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		lastRemindAt = now
		readOpen.value = false
		uni.showToast({ title: again ? '已再次提醒全体成员' : '已在群里提醒全体成员', icon: 'none' })
	}


	const editOpen = ref(false)
	const editText = ref('')
	const EDIT_MAX = 200

	function onEdit() {
		if (blocked()) return
		editText.value = conv.value?.notice || ''
		editOpen.value = true
	}

	function closeEdit() {
		editOpen.value = false
	}

	function submitEdit() {
		if (blocked()) return
		const content = editText.value.trim()
		if (!content) {
			uni.showToast({ title: '公告内容不能为空', icon: 'none' })
			return
		}
		if (content === (conv.value?.notice || '')) {
			uni.showToast({ title: '公告内容没有变化', icon: 'none' })
			return
		}
		if (!updateGroupNotice(convId.value, content)) {
			uni.showToast({ title: '发布失败，请重试', icon: 'none' })
			return
		}
		editOpen.value = false
		uni.showToast({ title: '群公告已更新', icon: 'none' })
	}

	function toggleAck() {
		if (blocked()) return
		const next = !acknowledged.value
		if (!toggleNoticeAck(convId.value, next)) return
		uni.showToast({ title: next ? '已标记为已知晓' : '已取消知晓', icon: 'none' })
	}

	function onLike() {
		liked.value = !liked.value
		likes.value += liked.value ? 1 : -1
	}

	function copyNotice() {
		uni.setClipboardData({
			data: noticeText.value,
			success: () => uni.showToast({ title: '公告已复制', icon: 'none' }),
		})
	}
</script>

<template>
	<view class="qq-page notice-page">
		<qq-navbar title="群公告" bg="#F7F8FA">
			<template #right>
				<view class="notice-hd" @tap="onEdit" :class="{ 'is-ro': readOnly }">
					<text class="notice-hd__text">编辑</text>
				</view>
			</template>
		</qq-navbar>

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<view class="notice-body">
			<view class="notice-card">
				<view class="notice-author">
					<qq-avatar :name="publisher.name" :from="publisher.from" :to="publisher.to" :size="38" />
					<view class="notice-author__main">
						<view class="notice-author__row">
							<text class="notice-author__name">{{ publisher.name }}</text>
							<text class="notice-author__role">{{ publisher.role }}</text>
						</view>
						<text class="notice-author__meta">{{ conv ? conv.name : '群聊' }} · {{ publishedAt }}</text>
					</view>
					<view class="notice-author__tag">
						<tn-icon name="notice-fill" size="12px" color="#12B7F5" />
						<text class="notice-author__tag-text">公告</text>
					</view>
				</view>

				<text class="notice-text">{{ noticeText }}</text>

				<view class="notice-foot">
					<view class="notice-reaction" :class="{ 'notice-reaction--on': liked }" @tap="onLike">
						<text class="notice-reaction__emoji">👍</text>
						<text class="notice-reaction__num">{{ likes }}</text>
					</view>
					<view class="notice-foot__spacer" />
					<text class="notice-foot__copy" @tap="copyNotice">复制公告</text>
				</view>
			</view>

			<view class="notice-read">
				<view class="notice-read__top" @tap="openReader('read')">
					<text class="notice-read__label">已读</text>
					<view class="notice-read__enter">
						<text class="notice-read__num">{{ readCount }} / {{ total }}</text>
						<text class="notice-read__chev">›</text>
					</view>
				</view>
				<view class="notice-read__bar">
					<view class="notice-read__fill" :style="{ width: `${readPercent}%` }" />
				</view>
				<view class="notice-read__avatars">
					<view v-for="user in readAvatars" :key="user.id" class="notice-read__avatar">
						<qq-avatar :name="user.name" :from="user.avatarFrom" :to="user.avatarTo" :size="24" />
					</view>
					<text class="notice-read__more">{{ readMoreText }}</text>
					<view class="notice-read__spacer" />
					<text class="notice-read__detail" @tap.stop="openReader(readTab)">查看成员</text>
				</view>
			</view>

			<view v-if="reminded" class="notice-remind" @tap="remindAllInGroup">
				<tn-icon name="time" size="12px" color="#8A9099" />
				<text class="notice-remind__text">已于 {{ conv?.noticeRemindAt }} 在群里提醒全体成员</text>
			</view>

			<view class="notice-tip">
				<tn-icon name="safe" size="13px" color="#8A9099" />
				<text class="notice-tip__text">群公告仅本群成员可见，重要通知建议同时 @全体成员</text>
				<text class="notice-tip__act" @tap="remindAllInGroup">{{ remindLabel }}</text>
			</view>
		</view>

		<!-- 编辑公告面板 -->
		<view v-if="editOpen" class="notice-edit-mask" @tap="closeEdit">
			<view class="notice-edit" @tap.stop>
				<view class="notice-edit__head">
					<text class="notice-edit__title">编辑群公告</text>
					<text class="notice-edit__sub">发布后本群成员会看到新公告，需重新确认已读</text>
				</view>
				<textarea
					v-model="editText"
					class="notice-edit__input"
					:maxlength="EDIT_MAX"
					placeholder="填写群公告，例如会议时间、地点或注意事项"
					placeholder-class="notice-edit__placeholder"
				/>
				<view class="notice-edit__meta">
					<text class="notice-edit__hint">仅群主与管理员可编辑</text>
					<text class="notice-edit__count">{{ editText.length }} / {{ EDIT_MAX }}</text>
				</view>
				<view class="notice-edit__btns">
					<view class="notice-edit__btn" @tap="closeEdit">
						<text class="notice-edit__btn-text">取消</text>
					</view>
					<view class="notice-edit__btn notice-edit__btn--primary" @tap="submitEdit">
						<text class="notice-edit__btn-text notice-edit__btn-text--primary">发布</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 已读成员面板 -->
		<qq-roster-sheet
			:visible="readOpen"
			:title="'群公告已读'"
			:subtitle="
				unreadCount
					? `已读 ${readCount} 人 · 未读 ${unreadCount} 人${minePending ? '（含你）' : ''}`
					: `已读 ${readCount} 人 · 全员已确认`
			"
			:tabs="[
				{ key: 'read', label: `已读 ${readMembers.length}` },
				{ key: 'unread', label: `未读 ${unreadMembers.length}` },
			]"
			:active-tab="readTab"
			:members="readTab === 'read' ? readMembers : unreadMembers"
			:state-text="readTab === 'read' ? '已读' : '还没确认'"
			:sub-of="readerSub"
			:action-of="readerAction"
			:action-done-of="readerActionDone"
			:note="
				readTab === 'read'
					? readCount > readMembers.length
						? `列表仅展示有资料的成员，其余 ${readCount - readMembers.length} 人按模拟计数`
						: ''
					: unreadMembers.length && remindedCount
						? `已单独提醒 ${remindedCount} 位成员，点右侧标签可再次提醒`
						: ''
			"
			:empty-text="readTab === 'read' ? '暂无成员确认已读' : '所有成员都已确认'"
			:footer-text="remindPanelLabel()"
			:alt-text="remindAllLabel"
			:meta-text="remindMeta"
			accent="#12B7F5"
			@tab-change="readTab = $event === 'unread' ? 'unread' : 'read'"
			@member-action="onReaderAction"
			@footer="remindUnreadInGroup"
			@alt="remindAllInGroup"
			@row-tap="openMemberCard"
			@close="readOpen = false"
		>
			<template #header>
				<view v-if="remindedCount" class="notice-part__trail">
					<view class="qq-trail-chip" @tap.stop="openTrail">
						<text>已催 {{ remindedCount }} 人 ›</text>
					</view>
				</view>
			</template>
		</qq-roster-sheet>

		<qq-nudge-sheet
			v-if="nudgeSheet"
			:cool="nudgeSheet.cool"
			:sub="nudgeSheet.sub"
			:entries="nudgeSheet.entries"
			@close="nudgeSheet = null"
		/>

		<qq-member-sheet
			v-if="memberCard"
			:visible="!!memberCard"
			:name="memberCard.name"
			:avatar-from="memberCard.avatarFrom"
			:avatar-to="memberCard.avatarTo"
			:subtitle="memberCard.subtitle"
			:headline="memberCard.headline"
			:tone="memberCard.tone"
			:lines="memberCard.lines"
			:note="memberCard.note"
			:action-text="memberCard.actionText"
			@action="remindFromCard"
			@close="memberCard = null"
		/>

		<view class="notice-footer">
			<view class="notice-btn" :class="{ 'notice-btn--done': acknowledged }" @tap="toggleAck">
				<tn-icon :name="acknowledged ? 'check' : 'notice'" size="15px" :color="acknowledged ? '#8A9099' : '#FFFFFF'" />
				<text class="notice-btn__text">{{ acknowledged ? '已知晓' : '我已知晓' }}</text>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	/* 胶囊按内容宽度收：uni-view 默认拉满整行，直接放 chip 会变成一条通栏 */
	.notice-part__trail {
		display: flex;
		justify-content: flex-start;
		margin: 6px 0 2px;
	}

	.notice-page {
		padding-bottom: calc(78px + env(safe-area-inset-bottom));
	}

	.notice-hd__text {
		font-size: 13px;
		color: #12b7f5;
	}

	.notice-body {
		padding: 10px 12px 0;
	}

	.notice-card {
		padding: 16px;
		border-radius: 12px;
		background-color: var(--qq-card);
		box-shadow: 0 1px 2px rgba(20, 30, 40, 0.04);
	}

	.notice-author {
		display: flex;
		align-items: center;
	}

	.notice-author__main {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin-left: 10px;
		min-width: 0;
	}

	.notice-author__row {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.notice-author__name {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.notice-author__role {
		padding: 1px 5px;
		border-radius: 4px;
		background-color: rgba(18, 183, 245, 0.1);
		font-size: 9px;
		color: #12b7f5;
	}

	.notice-author__meta {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.notice-author__tag {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 3px 7px;
		border-radius: 10px;
		background-color: rgba(18, 183, 245, 0.08);
	}

	.notice-author__tag-text {
		font-size: 9px;
		color: #12b7f5;
	}

	.notice-text {
		display: block;
		margin-top: 14px;
		font-size: 14px;
		line-height: 1.85;
		color: var(--qq-text-2);
		word-break: break-word;
		white-space: pre-wrap;
	}

	.notice-foot {
		display: flex;
		align-items: center;
		margin-top: 18px;
		padding-top: 12px;
		border-top: 1px solid var(--qq-line);
	}

	.notice-reaction {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 9px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		border: 1px solid transparent;
	}

	.notice-reaction--on {
		background-color: rgba(18, 183, 245, 0.1);
		border-color: rgba(18, 183, 245, 0.35);
	}

	.notice-reaction__emoji {
		font-size: 12px;
	}

	.notice-reaction__num {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.notice-reaction--on .notice-reaction__num {
		color: #12b7f5;
	}

	.notice-foot__spacer {
		flex: 1;
	}

	.notice-foot__copy {
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.notice-read {
		margin-top: 10px;
		padding: 14px 16px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.notice-read__top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.notice-read__label {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.notice-read__num {
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.notice-read__bar {
		margin-top: 8px;
		height: 4px;
		border-radius: 2px;
		background-color: var(--qq-card-2);
		overflow: hidden;
	}

	.notice-read__fill {
		height: 100%;
		border-radius: 2px;
		background: linear-gradient(90deg, #12b7f5, #4fc3ff);
		transition: width 0.25s ease;
	}

	.notice-read__avatars {
		display: flex;
		align-items: center;
		margin-top: 12px;
	}

	.notice-read__avatar {
		margin-right: -6px;
	}

	.notice-read__more {
		margin-left: 12px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.notice-read__enter {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.notice-read__chev {
		font-size: 14px;
		line-height: 1;
		color: var(--qq-text-4);
	}

	.notice-read__spacer {
		flex: 1;
	}

	.notice-read__detail {
		margin-left: 8px;
		font-size: 10px;
		color: #12b7f5;
	}

	.notice-footer {
		position: fixed;
		left: 50%;
		transform: translateX(-50%);
		bottom: 0;
		width: 100%;
		max-width: 430px;
		padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
		background-color: var(--qq-card-glass);
		border-top: 1px solid var(--qq-line);
		backdrop-filter: blur(12px);
	}

	.notice-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		height: 44px;
		border-radius: 10px;
		background-color: #12b7f5;
	}

	.notice-btn--done {
		background-color: var(--qq-card-2);
	}

	.notice-btn__text {
		font-size: 14px;
		font-weight: 500;
		color: #ffffff;
	}

	.notice-btn--done .notice-btn__text {
		color: var(--qq-text-4);
	}
</style>
