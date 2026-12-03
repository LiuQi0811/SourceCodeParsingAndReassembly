<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		FRONTEND_GROUP_MEMBER_IDS,
		findConversation,
		findUser,
		findUserOrNull,
		groupMetaOf,
		knownUsersOf,
		remindAllNotice,
		remindNoticeMembers,
		toggleNoticeAck,
		updateGroupNotice,
	} from '@/qq/store'
	import { useGroupPageGuard } from '@/qq/group-page-guard'

	const convId = ref('c3')
	const acknowledged = computed(() => (conv.value?.noticeReadIds || []).includes('me'))
	const likes = ref(12)
	const liked = ref(false)
	const ensureGroup = useGroupPageGuard(() => convId.value)

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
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

	/** 已读头像演示名单，移出成员后不再显示在已读列表里 */
	const READER_IDS = ['u_suwan', 'u_chenyu', 'u_zhengyinuo', 'u_xujiashu']
	const removedMembers = computed(() => groupMetaOf(convId.value).removed)
	const removedReaders = computed(() =>
		READER_IDS.filter((id) => removedMembers.value.includes(id)).length
	)
	const readAvatars = computed(() => {
		if (noticeVersion.value === 0) {
			return READER_IDS.filter((id) => !removedMembers.value.includes(id)).map((id) => findUser(id))
		}
		return readIds.value.slice(0, 4).map((id) => findUser(id))
	})
	const readMoreText = computed(() =>
		noticeVersion.value > 0 && readCount.value === 0 ? '新版公告，暂无成员已读' : `等 ${readCount.value} 人已读`
	)
	const initialTotal = computed(() => total.value + removedMembers.value.length)
	const baseRead = computed(() =>
		Math.max(0, initialTotal.value - Math.ceil(initialTotal.value * 0.25) - removedReaders.value)
	)
	/** 公告版本：0 为初始演示公告（沿用 75% 已读的模拟数据），每编辑一次 +1 */
	const noticeVersion = computed(() => conv.value?.noticeVersion || 0)
	const readIds = computed(() => conv.value?.noticeReadIds || [])
	const readCount = computed(() =>
		noticeVersion.value === 0
			? Math.min(total.value, baseRead.value)
			: Math.min(total.value, readIds.value.length)
	)
	const readPercent = computed(() =>
		total.value ? Math.round((readCount.value / total.value) * 100) : 0
	)

	const noticeText = computed(() => conv.value?.notice || '暂无群公告')

	/** 已读成员面板 */
	const readOpen = ref(false)
	const readTab = ref<'read' | 'unread'>('read')

	/** 有资料的同群成员（列表只展示这部分，其余人数按模拟值计入） */
	const memberRoster = computed(() => {
		const meta = groupMetaOf(convId.value)
		const ids = convId.value === 'c5' ? FRONTEND_GROUP_MEMBER_IDS : knownUsersOf().map((user) => user.id)
		return ids
			.filter((id) => !meta.removed.includes(id))
			.flatMap((id) => {
				const user = findUserOrNull(id)
				return user ? [user] : []
			})
	})

	const readMemberIds = computed(() => {
		// 版本 0 的示例已读成员 + 名单里真实确认过的人（例如本人）
		const base = noticeVersion.value === 0 ? READER_IDS.filter((id) => !removedMembers.value.includes(id)) : []
		const extra = readIds.value.filter((id) => !base.includes(id))
		return [...extra, ...base]
	})
	const readMembers = computed(() =>
		readMemberIds.value.flatMap((id) => {
			const user = findUserOrNull(id)
			return user ? [user] : []
		})
	)
	const unreadMembers = computed(() => memberRoster.value.filter((user) => !readMemberIds.value.includes(user.id)))
	const remindMap = computed(() => conv.value?.noticeRemindMap || {})
	const remindedCount = computed(
		() => unreadMembers.value.filter((user) => remindMap.value[user.id]).length
	)

	function remindedAt(userId: string) {
		return remindMap.value[userId] || ''
	}
	const unreadCount = computed(() => Math.max(0, total.value - readCount.value))

	function openReader(tab: 'read' | 'unread' = 'read') {
		readTab.value = tab
		readOpen.value = true
	}

	function revealAck() {
		if (!toggleNoticeAck(convId.value, false)) return
		uni.showToast({ title: '已撤回已读状态', icon: 'none' })
	}

	function remind(user: { id: string; name: string }) {
		if (user.id === 'me') {
			uni.showToast({ title: '自己确认一下就好', icon: 'none' })
			return
		}
		if (!remindNoticeMembers(convId.value, [user.id])) {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		readOpen.value = false
		uni.showToast({ title: `${remindedAt(user.id) ? '已再次提醒' : '已在群里 @'}${user.name}`, icon: 'none' })
	}

	/** 这版公告是否已经提醒过全体成员 */
	const reminded = computed(() =>
		conv.value?.noticeRemindVersion === noticeVersion.value && !!conv.value?.noticeRemindAt
	)
	const remindLabel = computed(() => (reminded.value ? '再次提醒' : '提醒全体'))
	const remindPanelLabel = computed(() =>
		reminded.value ? '再次提醒全体成员' : '在群里提醒全体成员'
	)

	/** 3 秒内连点视为误触，避免刷屏 */
	let lastRemindAt = 0

	/** 在群里发 @全体成员 提醒查看公告，落到聊天页与消息列表预览 */
	function remindAllInGroup() {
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
		editText.value = conv.value?.notice || ''
		editOpen.value = true
	}

	function closeEdit() {
		editOpen.value = false
	}

	function submitEdit() {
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
				<view class="notice-hd" @tap="onEdit">
					<text class="notice-hd__text">编辑</text>
				</view>
			</template>
		</qq-navbar>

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
		<view v-if="readOpen" class="notice-reader-mask" @tap="readOpen = false">
			<view class="notice-reader" @tap.stop>
				<view class="notice-reader__head">
					<view class="notice-reader__title-row">
						<text class="notice-reader__title">群公告已读</text>
						<text class="notice-reader__close" @tap="readOpen = false">关闭</text>
					</view>
					<text class="notice-reader__sub">已读 {{ readCount }} 人 · 未读 {{ unreadCount }} 人</text>
					<view class="notice-reader__tabs">
						<view
							class="notice-reader__tab"
							:class="{ 'notice-reader__tab--on': readTab === 'read' }"
							@tap="readTab = 'read'"
						>
							<text class="notice-reader__tab-text">已读 {{ readMembers.length }}</text>
						</view>
						<view
							class="notice-reader__tab"
							:class="{ 'notice-reader__tab--on': readTab === 'unread' }"
							@tap="readTab = 'unread'"
						>
							<text class="notice-reader__tab-text">未读 {{ unreadMembers.length }}</text>
						</view>
					</view>
				</view>

				<scroll-view scroll-y class="notice-reader__list">
					<template v-if="readTab === 'read'">
						<view v-for="user in readMembers" :key="user.id" class="notice-reader__row">
							<qq-avatar :name="user.name" :from="user.avatarFrom" :to="user.avatarTo" :size="34" />
							<view class="notice-reader__info">
								<text class="notice-reader__name">{{ user.name }}</text>
								<text class="notice-reader__meta">{{ user.id === 'me' ? '我 · 已确认已读' : '已确认已读' }}</text>
							</view>
							<text v-if="user.id === 'me'" class="notice-reader__act" @tap="revealAck">撤回</text>
							<text v-else class="notice-reader__state">已读</text>
						</view>
						<view v-if="!readMembers.length" class="notice-reader__empty">
							<text class="notice-reader__empty-text">暂无成员确认已读</text>
						</view>
						<view v-if="readCount > readMembers.length" class="notice-reader__note">
							<text class="notice-reader__note-text">列表仅展示有资料的成员，其余 {{ readCount - readMembers.length }} 人按模拟计数</text>
						</view>
					</template>
					<template v-else>
						<view v-for="user in unreadMembers" :key="user.id" class="notice-reader__row">
							<qq-avatar :name="user.name" :from="user.avatarFrom" :to="user.avatarTo" :size="34" />
							<view class="notice-reader__info">
								<text class="notice-reader__name">{{ user.name }}</text>
								<text class="notice-reader__meta">{{ user.id === 'me' ? '我 · 还没确认' : '还没确认' }}</text>
							</view>
							<text
								v-if="remindedAt(user.id)"
								class="notice-reader__act notice-reader__act--done"
								@tap="remind(user)"
							>已提醒 {{ remindedAt(user.id) }}</text>
							<text v-else class="notice-reader__act" @tap="remind(user)">提醒</text>
						</view>
						<view v-if="!unreadMembers.length" class="notice-reader__empty">
							<text class="notice-reader__empty-text">所有成员都已确认</text>
						</view>
						<view v-else-if="remindedCount" class="notice-reader__note">
							<text class="notice-reader__note-text">已单独提醒 {{ remindedCount }} 位成员，点头像右侧标签可再次提醒</text>
						</view>
					</template>
				</scroll-view>

				<view class="notice-reader__foot">
					<view class="notice-reader__btn" @tap="remindAllInGroup">
						<text class="notice-reader__btn-text">{{ remindPanelLabel }}</text>
					</view>
				</view>
			</view>
		</view>

		<view class="notice-footer">
			<view class="notice-btn" :class="{ 'notice-btn--done': acknowledged }" @tap="toggleAck">
				<tn-icon :name="acknowledged ? 'check' : 'notice'" size="15px" :color="acknowledged ? '#8A9099' : '#FFFFFF'" />
				<text class="notice-btn__text">{{ acknowledged ? '已知晓' : '我已知晓' }}</text>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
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

	.notice-reader-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12110;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		max-width: 430px;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.notice-reader {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-height: 74vh;
		overflow: hidden;
		box-sizing: border-box;
		padding: 16px 16px calc(14px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.notice-reader__title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.notice-reader__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.notice-reader__close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.notice-reader__sub {
		margin-top: 4px;
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.notice-reader__tabs {
		display: flex;
		gap: 8px;
		margin-top: 12px;
	}

	.notice-reader__tab {
		padding: 5px 12px;
		border-radius: 13px;
		background-color: var(--qq-card-2);
	}

	.notice-reader__tab--on {
		background-color: rgba(18, 183, 245, 0.12);
	}

	.notice-reader__tab-text {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.notice-reader__tab--on .notice-reader__tab-text {
		font-weight: 600;
		color: #12b7f5;
	}

	.notice-reader__list {
		flex: 1;
		height: 0;
		min-height: 80px;
		margin-top: 8px;
		overflow: hidden;
	}

	.notice-reader__row {
		display: flex;
		align-items: center;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.notice-reader__row:last-child {
		border-bottom: none;
	}

	.notice-reader__info {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		margin-left: 10px;
		min-width: 0;
	}

	.notice-reader__name {
		font-size: 13px;
		color: var(--qq-text);
	}

	.notice-reader__meta {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.notice-reader__state {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.notice-reader__act {
		padding: 4px 10px;
		border-radius: 11px;
		font-size: 11px;
		color: #12b7f5;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.notice-reader__act--done {
		color: var(--qq-text-3);
		background-color: var(--qq-card-2);
	}

	.notice-reader__empty {
		padding: 26px 0;
		text-align: center;
	}

	.notice-reader__empty-text {
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.notice-reader__note {
		padding: 10px 0 4px;
	}

	.notice-reader__note-text {
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.notice-reader__foot {
		flex: none;
		margin-top: 10px;
	}

	.notice-reader__btn {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		border-radius: 20px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.notice-reader__btn-text {
		font-size: 13px;
		font-weight: 600;
		color: #12b7f5;
	}

	.notice-tip {
		display: flex;
		align-items: flex-start;
		gap: 5px;
		padding: 12px 4px 0;
	}

	.notice-tip__text {
		flex: 1;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.notice-remind {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 10px;
		padding: 7px 10px;
		border-radius: 8px;
		background-color: var(--qq-card-2);
	}

	.notice-remind__text {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.notice-tip__act {
		flex: none;
		padding: 2px 0 0 4px;
		font-size: 10px;
		color: #12b7f5;
	}

	.notice-edit-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12100;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		max-width: 430px;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.notice-edit {
		width: 100%;
		box-sizing: border-box;
		padding: 18px 16px calc(16px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.notice-edit__head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.notice-edit__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.notice-edit__sub {
		font-size: 11px;
		line-height: 16px;
		color: var(--qq-text-3);
	}

	.notice-edit__input {
		width: 100%;
		height: 132px;
		margin-top: 12px;
		padding: 11px 12px;
		box-sizing: border-box;
		border-radius: 10px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		line-height: 20px;
		color: var(--qq-text);
	}

	.notice-edit__placeholder {
		color: var(--qq-text-4);
	}

	.notice-edit__meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 7px;
	}

	.notice-edit__hint {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.notice-edit__count {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.notice-edit__btns {
		display: flex;
		gap: 10px;
		margin-top: 14px;
	}

	.notice-edit__btn {
		flex: 1;
		height: 42px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.notice-edit__btn--primary {
		background-color: #12b7f5;
	}

	.notice-edit__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.notice-edit__btn-text--primary {
		color: #ffffff;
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
