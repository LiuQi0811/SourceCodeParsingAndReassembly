<script lang="ts" setup>
	import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
	import { onLoad, onPageScroll, onReady, onShow } from '@dcloudio/uni-app'
	import {
		findConversation,
		findUserOrNull,
		groupAdminIdsOf,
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
	import { compareInitial, initialOf } from '@/qq/name-initial'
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
		scheduleMeasure(600)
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

	const adminIds = computed(() => groupAdminIdsOf(convId.value))

	function roleOf(id: string): MemberRow['role'] {
		if (id === groupOwnerOf(convId.value)) return 'owner'
		if (adminIds.value.includes(id)) return 'admin'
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

	/** 角色筛选：全部 / 群主 / 管理员 / 成员，计数用过滤前的人数，不随搜索变 */
	const roleFilter = ref<'all' | 'owner' | 'admin' | 'member'>('all')

	const roleTabs = computed(() => {
		const count = (role: MemberRow['role']) => roster.value.filter((r) => r.role === role).length
		return [
			{ key: 'all' as const, label: '全部', count: roster.value.length },
			{ key: 'owner' as const, label: '群主', count: count('owner') },
			{ key: 'admin' as const, label: '管理员', count: count('admin') },
			{ key: 'member' as const, label: '成员', count: count('member') },
		]
	})

	const filtered = computed(() => {
		const role = roleFilter.value
		const base = role === 'all' ? roster.value : roster.value.filter((r) => r.role === role)
		const kw = keyword.value.trim()
		if (!kw) return base
		// 名字、备注、QQ 号、群昵称都能搜到
		return base.filter((row) =>
			[row.user.name, row.user.qq || '', row.user.signature || ''].some((field) => field.includes(kw))
		)
	})

	const ownerRows = computed(() => filtered.value.filter((r) => r.role === 'owner'))
	const adminRows = computed(() => filtered.value.filter((r) => r.role === 'admin'))
	const memberRows = computed(() => filtered.value.filter((r) => r.role === 'member'))

	/** 我自己单独置顶，不参与字母分组：QQ 的成员页也是这个惯例 */
	const meRow = computed(() => memberRows.value.find((r) => r.user.id === 'me') || null)

	const memberOthers = computed(() => memberRows.value.filter((r) => r.user.id !== 'me'))

	/** 群成员按姓氏首字母分组，A–Z 在前，# 垫底 */
	const letterGroups = computed(() => {
		const map: Record<string, MemberRow[]> = {}
		memberOthers.value.forEach((row) => {
			const key = initialOf(row.user.name)
			if (!map[key]) map[key] = []
			map[key].push(row)
		})
		return Object.keys(map)
			.sort(compareInitial)
			.map((letter) => ({ letter, rows: map[letter] }))
	})

	const letters = computed(() => letterGroups.value.map((group) => group.letter))

	/** 长名单才挂字母条：成员类基本等于全部，群主/管理员只有几个人，挂着反而挡路 */
	const showIndex = computed(() => roleFilter.value === 'all' || roleFilter.value === 'member')

	const activeLetter = ref('')
	/** 每个字母组头的绝对滚动位置，量一次缓存，点击跳转和滚动高亮都用它 */
	const letterOffsets = ref<Record<string, number>>({})
	/** 字母条要贴着页面右缘，真实视口可能比页面宽，所以位置靠测量得出 */
	const indexLeft = ref(392)

	/** uni-app H5 真正滚动的不是 window，而是 uni-app 里那个 overflow:auto 的 div，跳转和监听都要落到它身上 */
	let scroller: HTMLElement | null = null
	let scrollerBound = false

	function findScroller(): HTMLElement | null {
		if (scroller && document.contains(scroller)) return scroller
		// 这个滚动容器挂在 body 下、没有 class，只能按「overflow:auto 且内容超屏」认出来
		const found = Array.from(document.querySelectorAll('div')).find((el) => {
			const style = getComputedStyle(el)
			return style.overflowY === 'auto' && el.scrollHeight - el.clientHeight > 20
		})
		scroller = (found as HTMLElement) || null
		if (scroller && !scrollerBound) {
			scroller.addEventListener('scroll', onScrollerScroll, { passive: true })
			scrollerBound = true
		}
		return scroller
	}

	function onScrollerScroll() {
		const list = letters.value
		if (!list.length || !scroller) return
		let current = list[0]
		list.forEach((key) => {
			const offset = letterOffsets.value[key]
			if (offset !== undefined && offset <= scroller!.scrollTop + 70) current = key
		})
		activeLetter.value = current
	}

	let measureTimer: ReturnType<typeof setTimeout> | null = null

	// 页面宽度在首屏渲染后还会变一次，统一走延迟重测，避免索引条按旧宽度定位
	function scheduleMeasure(delay = 300) {
		if (measureTimer) clearTimeout(measureTimer)
		measureTimer = setTimeout(() => {
			measureTimer = null
			measureLetters()
		}, delay)
	}

	function onWindowResize() {
		scheduleMeasure(120)
	}

	function measureLetters() {
		nextTick(() => {
			const box = findScroller()
			const top = box ? box.scrollTop : 0
			// 页面上可能同时留有切换动画期间的旧页面实例，取最后一个才是当前页
			const holders = document.querySelectorAll('.members-page')
			const page = holders[holders.length - 1] as HTMLElement | undefined
			// uni 的 createSelectorQuery 在这个视口里算出的 right 会偏大，直接读 DOM 的矩形才准
			if (page) indexLeft.value = Math.round(page.getBoundingClientRect().right - 13)
			const nodes = page ? Array.from(page.querySelectorAll('.members-group__text')) : []
			if (!nodes.length) return
			const map: Record<string, number> = {}
			letters.value.forEach((key, index) => {
				const el = nodes[index]
				if (el) map[key] = el.getBoundingClientRect().top + top
			})
			letterOffsets.value = map
			if (!activeLetter.value) activeLetter.value = letters.value[0]
		})
	}

	function jumpToLetter(letter: string) {
		activeLetter.value = letter
		const offset = letterOffsets.value[letter]
		const box = findScroller()
		if (offset === undefined || !box) return
		box.scrollTop = Math.max(0, offset - 10)
	}

	// 滚动时高亮当前所在的字母：取最后一个已经越过视口上沿的组头
	onPageScroll((e) => {
		const list = letters.value
		if (!list.length) return
		let current = list[0]
		list.forEach((key) => {
			const offset = letterOffsets.value[key]
			if (offset !== undefined && offset <= e.scrollTop + 70) current = key
		})
		activeLetter.value = current
	})

	watch(letterGroups, () => scheduleMeasure(300))

	onReady(() => {
		measureLetters()
		scheduleMeasure(400)
		scheduleMeasure(1400)
		if (typeof window !== 'undefined') window.addEventListener('resize', onWindowResize)
	})

	onUnmounted(() => {
		if (scroller && scrollerBound) scroller.removeEventListener('scroll', onScrollerScroll)
		scroller = null
		scrollerBound = false
		if (measureTimer) clearTimeout(measureTimer)
		measureTimer = null
		if (typeof window !== 'undefined') window.removeEventListener('resize', onWindowResize)
	})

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

		<view class="members-role">
			<view
				v-for="tab in roleTabs"
				:key="tab.key"
				class="members-role__pill"
				:class="{ 'members-role__pill--on': roleFilter === tab.key }"
				@tap="roleFilter = tab.key"
			>
				<text class="members-role__label">{{ tab.label }}</text>
				<text class="members-role__count">{{ tab.count }}</text>
			</view>
		</view>

		<view v-if="ownerRows.length" class="members-card">
			<view class="members-card__title">群主<text class="members-card__num">{{ ownerRows.length }}</text></view>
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
			<view class="members-card__title">管理员<text class="members-card__num">{{ adminRows.length }}</text></view>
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
			<view class="members-card__title">群成员<text class="members-card__num">{{ memberRows.length }}</text></view>

			<!-- 我自己单独置顶，不跟着字母走 -->
			<view v-if="meRow" class="member-row" @tap="openMember(meRow)">
				<qq-avatar
					:name="meRow.user.name"
					:from="meRow.user.avatarFrom"
					:to="meRow.user.avatarTo"
					:size="42"
					:online="!!meRow.user.online"
				/>
				<view class="member-row__main">
					<text class="member-row__name">
						{{ meRow.user.name }}
						<text class="member-row__me">我</text>
					</text>
					<text class="member-row__sub">{{ meRow.user.signature }}</text>
				</view>
				<text class="member-row__role member-row__role--none">{{ roleLabel(meRow.role) }}</text>
				<tn-icon v-if="manageMode" class="member-row__more" name="more-horizontal" size="16px" color="#9AA0A8" />
			</view>

			<view v-for="group in letterGroups" :key="group.letter" class="members-group">
				<view class="members-group__text">{{ group.letter }}</view>
				<view
					v-for="row in group.rows"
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
					<text class="member-row__role member-row__role--none">{{ roleLabel(row.role) }}</text>
					<tn-icon v-if="manageMode" class="member-row__more" name="more-horizontal" size="16px" color="#9AA0A8" />
				</view>
			</view>
		</view>

		<qq-empty
			v-if="!filtered.length"
			icon="search"
			:title="keyword ? `没有找到「${keyword}」` : '这一类暂时没有人'"
			:sub="keyword ? '换个昵称或备注试试' : '换一类看看'"
			compact
		/>

		<text class="members-footer">群成员数据为本地演示</text>

		<!-- 右侧字母索引：点一下跳到该字母段，滚动时高亮跟着走 -->
		<view v-if="letters.length > 1 && showIndex" class="members-index" :style="{ left: `${indexLeft}px` }">
			<view
				v-for="key in letters"
				:key="key"
				class="members-index__item"
				:class="{ 'members-index__item--on': activeLetter === key }"
				@tap.stop="jumpToLetter(key)"
			>
				<text class="members-index__text">{{ key }}</text>
			</view>
		</view>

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

	/* 角色筛选胶囊：计数写在标签后面，选中是蓝底蓝字 */
	.members-role {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 8px 12px 0;
		padding-bottom: 2px;
		overflow-x: auto;
	}

	.members-role__pill {
		display: flex;
		align-items: center;
		gap: 4px;
		flex: none;
		height: 26px;
		box-sizing: border-box;
		padding: 0 10px;
		border-radius: 999px;
		background-color: var(--qq-card);
	}

	.members-role__pill--on {
		background-color: rgba(18, 183, 245, 0.12);
	}

	.members-role__label {
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.members-role__count {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.members-role__pill--on .members-role__label {
		font-weight: 600;
		color: #12b7f5;
	}

	.members-role__pill--on .members-role__count {
		color: rgba(18, 183, 245, 0.72);
	}

	html.qq-dark .members-role__pill {
		background-color: rgba(255, 255, 255, 0.06);
	}

	html.qq-dark .members-role__pill--on {
		background-color: rgba(18, 183, 245, 0.18);
	}

	.members-card {
		margin: 10px 12px 0;
		/* 右侧一行留白给字母索引条，避免行尾图标被压住 */
		padding: 4px 16px 4px 14px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.members-card__title {
		padding: 10px 0 6px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.members-card__num {
		margin-left: 5px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.members-group__text {
		padding: 7px 0 2px;
		font-size: 9.5px;
		font-weight: 500;
		color: var(--qq-text-3);
		letter-spacing: 0.5px;
	}

	.member-row {
		display: flex;
		align-items: center;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.members-card > .member-row:last-child,
	.members-card > .members-group:last-child .member-row:last-child {
		border-bottom: none;
	}

	.members-index {
		position: fixed;
		top: 50%;
		transform: translateY(-50%);
		z-index: 20;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 4px 0;
		border-radius: 9px;
		background-color: var(--qq-card-glass);
		box-shadow: 0 4px 14px rgba(26, 32, 44, 0.1);
	}

	.members-index__item {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 12px;
		height: 14px;
		border-radius: 4px;
	}

	.members-index__text {
		font-size: 8px;
		color: var(--qq-text-2);
	}

	.members-index__item--on {
		background-color: rgba(18, 183, 245, 0.14);
	}

	.members-index__item--on .members-index__text {
		font-weight: 600;
		color: #12b7f5;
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
