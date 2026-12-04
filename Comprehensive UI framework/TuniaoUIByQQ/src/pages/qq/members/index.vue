<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import {
		findConversation,
		findUserOrNull,
		groupMetaOf,
		groupOwnerOf,
		groupRosterOf,
		qqStore,
		removeGroupMember,
		restoreGroupMember,
		setGroupAdmin,
	} from '@/qq/store'
	import { goMissingConversation, goUserDetail, isGroupConversation } from '@/qq/router'
	import { useGroupReadOnly } from '@/qq/group-page-guard'
	import type { QQUser } from '@/qq/types'

	const convId = ref('')
	const keyword = ref('')
	const manageMode = ref(false)
	const sheetRow = ref<MemberRow | null>(null)
	const removeRow = ref<MemberRow | null>(null)
	const inviteOpen = ref(false)
	let missingRedirected = false

	const ensureGroup = () => {
		if (missingRedirected) return false
		if (isGroupConversation(convId.value)) return true
		missingRedirected = true
		goMissingConversation('群聊不存在')
		return false
	}

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		manageMode.value = options?.manage === '1'
		if (options?.invite === '1') inviteOpen.value = true
	})

	onShow(() => {
		const pages = getCurrentPages()
		const current = pages[pages.length - 1] as any
		const id = current?.options?.id
		if (id) convId.value = id
		ensureGroup()
	})

	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)
	const conv = computed(() => findConversation(convId.value))
	const total = computed(() => conv.value?.members || 128)
	const meta = computed(() => groupMetaOf(convId.value))

	interface MemberRow {
		user: QQUser
		role: 'owner' | 'admin' | 'member'
		title?: string
	}

	const SEED_ADMINS = ['u_suwan', 'u_chenyu']

	function roleOf(id: string): MemberRow['role'] {
		if (id === groupOwnerOf(convId.value)) return 'owner'
		if (meta.value.admins.includes(id) || SEED_ADMINS.includes(id)) return 'admin'
		return 'member'
	}

	/** 群成员列表：与各活动名单共用同一份名册（大群里含自动补位的成员），自己排在最前 */
	const roster = computed<MemberRow[]>(() => {
		const rows: MemberRow[] = []
		const removed = meta.value.removed
		const push = (user: QQUser) => {
			if (removed.includes(user.id)) return
			rows.push({ user, role: roleOf(user.id) })
		}
		push(qqStore.user)
		groupRosterOf(convId.value).forEach((user) => {
			if (user.id !== 'me') push(user)
		})
		return rows.slice(0, Math.max(1, total.value))
	})

	const filtered = computed(() => {
		const kw = keyword.value.trim()
		if (!kw) return roster.value
		// 名字、备注、QQ 号、群昵称都能搜到
		return roster.value.filter((row) =>
			[row.user.name, row.user.qq || '', row.user.signature || ''].some((field) => field.includes(kw))
		)
	})

	const ownerRows = computed(() => filtered.value.filter((r) => r.role === 'owner'))
	const adminRows = computed(() => filtered.value.filter((r) => r.role === 'admin'))
	const memberRows = computed(() => filtered.value.filter((r) => r.role === 'member'))

	function roleLabel(role: MemberRow['role']) {
		if (role === 'owner') return '群主'
		if (role === 'admin') return '管理员'
		return ''
	}

	function openMember(row: MemberRow) {
		if (manageMode.value) {
			sheetRow.value = row
			return
		}
		if (row.user.id === 'me') {
			uni.showToast({ title: '这是你自己', icon: 'none' })
			return
		}
		goUserDetail(row.user.id)
	}

	function toggleManage() {
		if (blocked()) return
		manageMode.value = !manageMode.value
		if (!manageMode.value) {
			sheetRow.value = null
			removeRow.value = null
		}
	}

	function closeSheet() {
		sheetRow.value = null
	}

	function sheetViewProfile() {
		if (!sheetRow.value) return
		const id = sheetRow.value.user.id
		closeSheet()
		if (id === 'me') {
			uni.showToast({ title: '这是你自己', icon: 'none' })
			return
		}
		goUserDetail(id)
	}

	function sheetToggleAdmin() {
		if (blocked()) return
		const row = sheetRow.value
		if (!row) return
		const next = row.role !== 'admin'
		setGroupAdmin(convId.value, row.user.id, next)
		closeSheet()
		uni.showToast({ title: next ? '已设为管理员' : '已取消管理员', icon: 'none' })
	}

	function sheetRemove() {
		const row = sheetRow.value
		if (!row) return
		removeRow.value = row
		closeSheet()
	}

	function closeRemove() {
		removeRow.value = null
	}

	function doRemove() {
		if (blocked()) return
		const row = removeRow.value
		if (!row) return
		removeGroupMember(convId.value, row.user.id)
		removeRow.value = null
		// 搜索只剩被移出的成员时清空关键词，避免 127 人的群停在空结果页
		if (keyword.value.trim() && !filtered.value.length) keyword.value = ''
		uni.showToast({ title: '已移出群聊', icon: 'none' })
	}

	/** 可邀请的人：最近被移出本群的成员，重新邀请后人数与参与记录一起回来 */
	const removedRows = computed(() =>
		meta.value.removed.flatMap((id) => {
			const user = findUserOrNull(id)
			return user ? [user] : []
		})
	)

	function onInvite() {
		if (blocked()) return
		inviteOpen.value = true
	}

	function doInvite(user: QQUser) {
		if (blocked()) return
		if (!restoreGroupMember(convId.value, user.id)) return
		uni.showToast({ title: `已邀请「${user.name}」加入群聊`, icon: 'none' })
		if (!removedRows.value.length) inviteOpen.value = false
	}
</script>

<template>
	<view class="qq-page members-page" :class="{ 'members-page--manage': manageMode }">
		<qq-navbar title="群成员" bg="#F7F8FA">
			<template #right>
				<view class="members-hd" :class="{ 'is-ro': readOnly }" @tap="toggleManage">
					<text class="members-hd__text">{{ manageMode ? '完成' : '管理' }}</text>
				</view>
			</template>
		</qq-navbar>

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<view class="members-head">
			<view class="members-head__text">
				<text class="members-head__count">共 {{ total }} 人</text>
				<text v-if="total > roster.length" class="members-head__tips">演示只展示部分成员</text>
				<text v-if="manageMode" class="members-head__tips members-head__tips--manage">管理模式：点击成员可设为管理员或移出群聊</text>
			</view>
			<view v-if="!readOnly" class="members-head__invite" @tap="onInvite">
				<tn-icon name="my-add" size="15px" color="#12B7F5" />
				<text class="members-head__invite-text">邀请</text>
			</view>
		</view>

		<view class="members-search">
			<tn-icon name="search" size="16px" color="#9AA0A8" />
			<input
				v-model="keyword"
				class="members-search__input"
				placeholder="搜索群成员"
				confirm-type="search"
			/>
		</view>

		<view v-if="ownerRows.length" class="members-card">
			<view class="members-card__title">群主</view>
			<view
				v-for="row in ownerRows"
				:key="row.user.id"
				class="member-row"
				@tap="openMember(row)"
			>
				<qq-avatar
					:name="row.user.name"
					:from="row.user.avatarFrom"
					:to="row.user.avatarTo"
					:size="42"
					:online="!!row.user.online"
				/>
				<view class="member-row__main">
					<text class="member-row__name">{{ row.user.name }}</text>
					<text class="member-row__sub">{{ row.user.signature }}</text>
				</view>
				<text class="member-row__role member-row__role--owner">群主</text>
				<tn-icon v-if="manageMode" class="member-row__more" name="more-horizontal" size="16px" color="#9AA0A8" />
			</view>
		</view>

		<view v-if="adminRows.length" class="members-card">
			<view class="members-card__title">管理员</view>
			<view
				v-for="row in adminRows"
				:key="row.user.id"
				class="member-row"
				@tap="openMember(row)"
			>
				<qq-avatar
					:name="row.user.name"
					:from="row.user.avatarFrom"
					:to="row.user.avatarTo"
					:size="42"
					:online="!!row.user.online"
				/>
				<view class="member-row__main">
					<text class="member-row__name">{{ row.user.name }}</text>
					<text class="member-row__sub">{{ row.user.signature }}</text>
				</view>
				<text class="member-row__role">管理员</text>
				<tn-icon v-if="manageMode" class="member-row__more" name="more-horizontal" size="16px" color="#9AA0A8" />
			</view>
		</view>

		<view v-if="memberRows.length" class="members-card">
			<view class="members-card__title">群成员</view>
			<view
				v-for="row in memberRows"
				:key="row.user.id"
				class="member-row"
				@tap="openMember(row)"
			>
				<qq-avatar
					:name="row.user.name"
					:from="row.user.avatarFrom"
					:to="row.user.avatarTo"
					:size="42"
					:online="!!row.user.online"
				/>
				<view class="member-row__main">
					<text class="member-row__name">
						{{ row.user.name }}
						<text v-if="row.user.id === 'me'" class="member-row__me">我</text>
					</text>
					<text class="member-row__sub">{{ row.user.signature }}</text>
				</view>
				<text class="member-row__role member-row__role--none">{{ roleLabel(row.role) }}</text>
				<tn-icon v-if="manageMode" class="member-row__more" name="more-horizontal" size="16px" color="#9AA0A8" />
			</view>
		</view>

		<qq-empty v-if="!filtered.length" icon="search" :title="`没有找到「${keyword}」`" sub="换个昵称或备注试试" compact />

		<text class="members-footer">群成员数据为本地演示</text>

		<!-- 邀请进群：只列出可邀请的成员，避免与好友列表混淆 -->
		<view v-if="inviteOpen" class="mbs-mask" @tap="inviteOpen = false">
			<view class="mbs" @tap.stop>
				<view class="mbs-head mbs-head--invite">
					<view class="mbs-head__main">
						<text class="mbs-head__name">邀请进群</text>
						<text class="mbs-head__sub">从最近退出的成员里重新邀请，群人数会同步增加</text>
					</view>
				</view>

				<view v-if="removedRows.length" class="mbs-actions">
					<view
						v-for="user in removedRows"
						:key="user.id"
						class="mbs-action mbs-action--invite"
						@tap="doInvite(user)"
					>
						<qq-avatar :name="user.name" :from="user.avatarFrom" :to="user.avatarTo" :size="34" />
						<view class="mbs-action__main">
							<text class="mbs-action__name">{{ user.name }}</text>
							<text class="mbs-action__hint">已退出本群</text>
						</view>
						<text class="mbs-action__invite">邀请</text>
					</view>
				</view>
				<view v-else class="mbs-invite-empty">
					<text class="mbs-invite-empty__text">当前没有已退出的成员</text>
				</view>

				<view class="mbs-cancel" @tap="inviteOpen = false">
					<text class="mbs-cancel__text">取消</text>
				</view>
			</view>
		</view>

		<!-- 成员管理操作面板 -->
		<view v-if="sheetRow" class="mbs-mask" @tap="closeSheet">
			<view class="mbs" @tap.stop>
				<view class="mbs-head">
					<qq-avatar
						:name="sheetRow.user.name"
						:from="sheetRow.user.avatarFrom"
						:to="sheetRow.user.avatarTo"
						:size="46"
					/>
					<view class="mbs-head__main">
						<text class="mbs-head__name">{{ sheetRow.user.name }}</text>
						<text class="mbs-head__sub">
							{{ sheetRow.role === 'owner' ? '群主' : sheetRow.role === 'admin' ? '管理员' : '群成员' }}
							· {{ conv?.name }}
						</text>
					</view>
				</view>

				<view class="mbs-actions">
					<view class="mbs-action" @tap="sheetViewProfile">
						<tn-icon name="my-simple" size="17px" color="#12B7F5" />
						<text class="mbs-action__text">查看资料</text>
					</view>
					<view v-if="sheetRow.role !== 'owner'" class="mbs-action" @tap="sheetToggleAdmin">
						<tn-icon name="level" size="17px" color="#FF9F1C" />
						<text class="mbs-action__text">{{ sheetRow.role === 'admin' ? '取消管理员' : '设为管理员' }}</text>
					</view>
					<view
						v-if="sheetRow.role !== 'owner' && sheetRow.user.id !== 'me'"
						class="mbs-action"
						@tap="sheetRemove"
					>
						<tn-icon name="reduce-circle" size="17px" color="#FA5151" />
						<text class="mbs-action__text mbs-action__text--danger">移出群聊</text>
					</view>
				</view>

				<view class="mbs-cancel" @tap="closeSheet">
					<text class="mbs-cancel__text">取消</text>
				</view>
			</view>
		</view>

		<!-- 移出成员确认：使用页面内面板，避免系统弹窗在后续页面留下空壳 -->
		<view v-if="removeRow" class="mbs-mask" @tap="closeRemove">
			<view class="mbs mbs-confirm" @tap.stop>
				<text class="mbs-confirm__title">移出群聊</text>
				<text class="mbs-confirm__sub">
					确定将「{{ removeRow.user.name }}」移出本群吗？移出后 TA 不再出现在群成员、签到榜和共同群聊里。
				</text>
				<view class="mbs-confirm__btns">
					<view class="mbs-confirm__btn" @tap="closeRemove">
						<text class="mbs-confirm__btn-text">取消</text>
					</view>
					<view class="mbs-confirm__btn mbs-confirm__btn--danger" @tap="doRemove">
						<text class="mbs-confirm__btn-text mbs-confirm__btn-text--danger">移出</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.members-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 26px;
		background-color: var(--qq-card-2);
	}

	.members-head {
		display: flex;
		align-items: center;
		padding: 8px 16px 10px;
	}

	.members-head__text {
		flex: 1;
		min-width: 0;
	}

	.members-head__count {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.members-head__tips {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.members-head__invite {
		display: flex;
		align-items: center;
		gap: 3px;
		height: 28px;
		padding: 0 12px;
		border-radius: 14px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.members-head__invite-text {
		font-size: 11.5px;
		color: #12b7f5;
	}

	.members-search {
		display: flex;
		align-items: center;
		height: 36px;
		margin: 0 12px 4px;
		padding: 0 12px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.members-search__input {
		flex: 1;
		height: 100%;
		margin-left: 8px;
		font-size: 13px;
		color: var(--qq-text);
	}

	.members-card {
		margin: 10px 12px 0;
		padding: 4px 14px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.members-card__title {
		padding: 10px 0 6px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.member-row {
		display: flex;
		align-items: center;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.member-row:last-child {
		border-bottom: none;
	}

	.member-row__main {
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.member-row__name {
		display: block;
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.member-row__me {
		margin-left: 5px;
		font-size: 9px;
		color: #12b7f5;
	}

	.member-row__sub {
		display: block;
		margin-top: 3px;
		font-size: 11px;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.member-row__role {
		flex-shrink: 0;
		padding: 2px 6px;
		border-radius: 4px;
		background-color: var(--qq-bg);
		font-size: 9.5px;
		color: var(--qq-text-2);
	}

	.member-row__role--owner {
		background-color: rgba(255, 159, 28, 0.1);
		color: #ff9f1c;
	}

	.member-row__role--none {
		background-color: transparent;
	}

	.members-empty {
		padding: 46px 0;
		text-align: center;
	}

	.members-empty__text {
		font-size: 12.5px;
		color: var(--qq-text-3);
	}

	.members-footer {
		display: block;
		margin-top: 18px;
		text-align: center;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.members-hd__text {
		font-size: 13px;
		color: #12b7f5;
	}

	.members-head__tips--manage {
		color: #12b7f5;
	}

	.member-row__more {
		margin-left: 6px;
	}

	.mbs-mask {
		position: fixed;
		inset: 0;
		z-index: 999;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.4);
	}

	.mbs {
		width: 100%;
		max-width: 430px;
		margin: 0 auto;
		padding: 16px 12px calc(12px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-bg);
	}

	.mbs-head {
		display: flex;
		align-items: center;
		padding: 2px 6px 14px;
	}

	.mbs-head__main {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-left: 12px;
	}

	.mbs-head__name {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.mbs-head__sub {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.mbs-actions {
		border-radius: 12px;
		background-color: var(--qq-card);
		overflow: hidden;
	}

	.mbs-action {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 14px 16px;
		border-bottom: 1px solid var(--qq-line);
	}

	.mbs-action:last-child {
		border-bottom: none;
	}

	.mbs-action__text {
		font-size: 13.5px;
		color: var(--qq-text);
	}

	.mbs-action__text--danger {
		color: #fa5151;
	}

	.mbs-head--invite {
		padding-bottom: 10px;
	}

	.mbs-action--invite {
		gap: 10px;
	}

	.mbs-action__main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.mbs-action__name {
		font-size: 13.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.mbs-action__hint {
		margin-top: 2px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.mbs-action__invite {
		font-size: 12.5px;
		color: #12b7f5;
	}

	.mbs-invite-empty {
		padding: 26px 0;
		text-align: center;
	}

	.mbs-invite-empty__text {
		font-size: 12.5px;
		color: var(--qq-text-3);
	}

	.mbs-cancel {
		margin-top: 8px;
		padding: 13px 0;
		border-radius: 12px;
		background-color: var(--qq-card);
		text-align: center;
	}

	.mbs-cancel__text {
		font-size: 13.5px;
		color: var(--qq-text-2);
	}

	.mbs-confirm {
		padding: 22px 18px calc(16px + env(safe-area-inset-bottom));
	}

	.mbs-confirm__title {
		display: block;
		text-align: center;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.mbs-confirm__sub {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 12.5px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.mbs-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 18px;
	}

	.mbs-confirm__btn {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 42px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.mbs-confirm__btn--danger {
		background-color: rgba(250, 81, 81, 0.1);
	}

	.mbs-confirm__btn-text {
		font-size: 14px;
		color: var(--qq-text);
	}

	.mbs-confirm__btn-text--danger {
		color: #fa5151;
		font-weight: 600;
	}
</style>
