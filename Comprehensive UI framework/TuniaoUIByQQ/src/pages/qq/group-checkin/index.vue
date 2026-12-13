<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		checkInGroup,
		checkinWaitsOnlyMe,
		findConversation,
		findUser,
		groupCheckinOf,
		groupCheckinTodayCount,
		groupMetaOf,
		groupRosterOf,
		coolingRemindIds,
		remindCheckinMembers,
		remindOneMember,
		markReminded,
		nudgeTrailEntries,
		nudgeCooldownLeft,
		remindSummary,
		shareGroupCheckin,
		assignGroupCheckin,
		clearGroupCheckinAssignee,
		findUserOrNull,
	} from '@/qq/store'
	import { goChatByConversation } from '@/qq/router'
	import { useGroupPageGuard, useGroupReadOnly } from '@/qq/group-page-guard'
	import { useRemindTick } from '@/qq/use-remind-tick'

	const convId = ref('c3')
	const remindTick = useRemindTick()
	const conv = computed(() => findConversation(convId.value))
	const state = computed(() => groupCheckinOf(convId.value))
	const pop = ref(false)
	const shareTipOpen = ref(false)
	const shareTipContent = ref('现在去群聊看看这张签到卡片吗？')
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		if (options?.open === 'pending') {
			boardTab.value = 'pending'
			boardOpen.value = true
		}
	})

	const dateText = computed(() => {
		const d = new Date()
		const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
		return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${week}`
	})

	/** 本地日期键，与 store 里写入 week 的格式保持一致 */
	function dateKey(date: Date) {
		const month = `${date.getMonth() + 1}`.padStart(2, '0')
		const day = `${date.getDate()}`.padStart(2, '0')
		return `${date.getFullYear()}-${month}-${day}`
	}

	/** 本周周历：过去几天读 state.week 的真实记录，今天看是否已签，未来置灰 */
	const weekDays = computed(() => {
		const now = new Date()
		const todayIndex = (now.getDay() + 6) % 7
		const monday = new Date(now)
		monday.setDate(now.getDate() - todayIndex)
		return ['一', '二', '三', '四', '五', '六', '日'].map((label, index) => {
			const date = new Date(monday)
			date.setDate(monday.getDate() + index)
			const isToday = index === todayIndex
			const future = index > todayIndex
			return {
				label,
				date: date.getDate(),
				key: dateKey(date),
				today: isToday,
				future,
				done: isToday ? state.value.checked : !future && state.value.week.includes(dateKey(date)),
			}
		})
	})

	const weekDone = computed(() => weekDays.value.filter((day) => day.done).length)
	const weekMissed = computed(() => weekDays.value.filter((day) => !day.done && !day.future).length)

	function tapWeekDay(day: { date: number; done: boolean; future: boolean }) {
		if (day.future) {
			uni.showToast({ title: '还没到这一天', icon: 'none' })
			return
		}
		uni.showToast({ title: `${day.date} 日 · ${day.done ? '已签到' : '未签到'}`, icon: 'none' })
	}

	/** 今日签到榜原始顺序：按签到时间升序，早签的在前，名次才对得上「按签到时间排序」 */
	const boardSorted = computed(() =>
		state.value.board
			// 已移出群聊的成员不再出现在今日签到榜，避免旧成员留在当前名次里
			.filter((entry) => !groupMetaOf(convId.value).removed.includes(entry.userId))
			.slice()
			.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
	)
	/** 全员名次（含我）：榜单里别人跳过我的位置继续排，我的名次单独显示在置顶那行 */
	const rankedAll = computed(() =>
		boardSorted.value.map((entry, index) => ({
			...entry,
			rank: index + 1,
			user: findUser(entry.userId),
			isMe: entry.userId === 'me',
		}))
	)
	/** 我签到后不再挤进榜单名次里，而是单独一条置顶，名字和「第 N 名」都看得见 */
	const meRankRow = computed(() => rankedAll.value.find((row) => row.isMe) || null)
	const rankRows = computed(() => rankedAll.value.filter((row) => !row.isMe).slice(0, 10))
	/** 榜单卡只放前 10 行，更多人要看全部时进面板；面板里带名次、签到时间与连签天数 */
	const rankAllOpen = ref(false)
	const rankAllMembers = computed(() =>
		rankedAll.value.map((row) => ({
			id: row.userId,
			name: row.userId === 'me' ? '我' : row.user.name,
			avatarFrom: row.userId === 'me' ? '#12B7F5' : row.user.avatarFrom,
			avatarTo: row.userId === 'me' ? '#4776E6' : row.user.avatarTo,
		}))
	)

	function rankSubOf(member: { id: string }) {
		const row = rankedAll.value.find((item) => item.userId === member.id)
		if (!row) return ''
		return `第 ${row.rank} 名 · ${row.time} 签到 · 连签 ${row.streak} 天`
	}

	function openRankAllRow(member: { id: string }) {
		const row = rankedAll.value.find((item) => item.userId === member.id)
		if (row) openProfile(row)
	}

	/** 点榜单某一行，看这个人的签到小档案 */
	const profile = ref<{
		userId: string
		rank: number
		name: string
		avatarFrom: string
		avatarTo: string
		time: string
		streak: number
		checked: boolean
	} | null>(null)

	function openProfile(row: { userId: string; rank: number; time: string; streak: number; user: { name: string; avatarFrom: string; avatarTo: string } }) {
		profile.value = {
			userId: row.userId,
			rank: row.rank,
			name: row.user.name,
			avatarFrom: row.userId === 'me' ? '#12B7F5' : row.user.avatarFrom,
			avatarTo: row.userId === 'me' ? '#4776E6' : row.user.avatarTo,
			time: row.time,
			streak: row.streak,
			checked: true,
		}
	}

	/** 从名单面板点人：今天签过就复用榜单数据，没签就按断签展示 */
	function openMemberProfile(member: { id: string; name: string; avatarFrom: string; avatarTo: string }) {
		const board = state.value.board.filter((entry) => !groupMetaOf(convId.value).removed.includes(entry.userId))
		const index = board.findIndex((entry) => entry.userId === member.id)
		if (index >= 0) {
			openProfile({ ...board[index], rank: index + 1, user: findUser(member.id) })
			return
		}
		profile.value = {
			userId: member.id,
			rank: 0,
			name: member.name,
			avatarFrom: member.id === 'me' ? '#12B7F5' : member.avatarFrom,
			avatarTo: member.id === 'me' ? '#4776E6' : member.avatarTo,
			time: '',
			streak: 0,
			checked: false,
		}
	}

	/** 近 7 天：连续天数是从今天往回数的，今天必为已签 */
	const profileDays = computed(() => {
		const streak = profile.value?.streak || 0
		const now = new Date()
		return ['一', '二', '三', '四', '五', '六', '日'].map((_, index) => {
			const back = 6 - index
			const date = new Date(now)
			date.setDate(now.getDate() - back)
			return {
				label: '日一二三四五六'[date.getDay()],
				date: date.getDate(),
				today: back === 0,
				done: back < streak,
			}
		})
	})

	/** 今日已签人数同步扣除已移出且原本在签到榜里的成员 */
	const todayCount = computed(() => groupCheckinTodayCount(convId.value))
	/** 只差我一个没签：别人全签了，主卡和名单都该直说 */
	const onlyMe = computed(() => checkinWaitsOnlyMe(convId.value))
	/** 展示用的今日人数：只差你一个时其余全员必然已签，别让统计卡报一个比群人数还少了十几人的数 */
	const membersBase = computed(() => conv.value?.members ?? 128)
	const todayShown = computed(() => {
		// 全群签完时名单本身就是全群，统计卡别报一个比名单小的数
		if (allDone.value) return Math.max(todayCount.value, membersBase.value)
		return onlyMe.value ? Math.max(todayCount.value, Math.max(0, membersBase.value - 1)) : todayCount.value
	})

	function doCheckin() {
		if (blocked()) return
		if (state.value.checked) {
			uni.showToast({ title: '今天已经签到过了', icon: 'none' })
			return
		}
		if (!checkInGroup(convId.value)) return
		pop.value = true
		uni.showToast({ title: `签到成功，已连续 ${state.value.streak} 天`, icon: 'none' })
		setTimeout(() => {
			pop.value = false
		}, 700)
	}

	function shareCheckin() {
		if (blocked()) return
		const again = !!state.value.sharedAt
		if (!shareGroupCheckin(convId.value)) return
		shareTipOpen.value = true
		shareTipContent.value = again ? '已经再发一次，去群聊看看卡片吧' : '今日打卡卡片已发到群聊，去看看吗？'
	}

	/** 今日签到名单面板 */
	const boardOpen = ref(false)
	const boardTab = ref<'checked' | 'pending'>('checked')
	const roster = computed(() => groupRosterOf(convId.value))
	const checkedIds = computed(() => new Set(state.value.board.map((entry) => entry.userId)))
	const checkedMembers = computed(() => roster.value.filter((user) => checkedIds.value.has(user.id)))
	const pendingMembers = computed(() => {
		// 名册里可能带着我（小群名册含 me），先剔掉再由 mePending 补一条「我」
		const pending = roster.value.filter((user) => user.id !== 'me' && !checkedIds.value.has(user.id))
		// 我还没签时把自己摆在未签到名单最前面
		const mePending = state.value.checked
			? []
			: [{ id: 'me', name: '我', avatarFrom: '#12B7F5', avatarTo: '#4776E6' }]
		const assigneeId = state.value.assigneeId
		if (!assigneeId) return [...mePending, ...pending]
		// 负责人置顶，未签到名单里先看到他
		return [
			...mePending.filter((user) => user.id === assigneeId),
			...pending.filter((user) => user.id === assigneeId),
			...mePending.filter((user) => user.id !== assigneeId),
			...pending.filter((user) => user.id !== assigneeId),
		]
	})

	/** 全群今天都签完了：我签了、名册里每个人也都在今日榜上 —— 此时没人可催，页脚该说「签完了」而不是「都催过了」 */
	const allDone = computed(() => {
		if (!state.value.checked) return false
		if (!roster.value.length) return false
		return roster.value.every((user) => checkedIds.value.has(user.id))
	})

	/** 今日签到的负责人 */
	const assignOpen = ref(false)
	const assignMembers = computed(() => [
		{ id: 'me', name: '我', avatarFrom: '#12B7F5', avatarTo: '#4776E6' },
		...roster.value.filter((user) => user.id !== 'me').map((user) => ({
			id: user.id,
			name: user.name,
			avatarFrom: user.avatarFrom,
			avatarTo: user.avatarTo,
		})),
	])
	const checkinAssignee = computed(() => {
		const id = state.value.assigneeId
		if (!id) return ''
		return id === 'me' ? '我' : findUserOrNull(id)?.name || ''
	})
	/** 这位负责人上次被催的时刻，与群信息卡同一个 remindMap */
	const checkinNudgedAt = computed(() => {
		const id = state.value.assigneeId
		if (!id) return ''
		return (state.value.remindMap || {})[id] || ''
	})
	const assignHistoryOf = computed(() => {
		const log = state.value.assigneeLog || []
		if (!log.length) return ''
		const last = log[log.length - 1]
		const who = last.userId
			? last.userId === 'me'
				? '我'
				: findUserOrNull(last.userId)?.name || ''
			: ''
		return `已变更 ${log.length} 次 · 最近 ${last.at} ${last.userId ? `转给 ${who}` : '取消'}`
	})
	/** 直接催当前负责人打卡 */
	function nudgeAssignee() {
		if (blocked()) return
		const id = state.value.assigneeId
		if (!id) return
		if (id === 'me') {
			uni.showToast({ title: '今天的签到在你自己手上', icon: 'none' })
			return
		}
		const user = findUserOrNull(id)
		if (!user) return
		const out = remindOneMember(
			convId.value,
			id,
			'今天的签到交给你盯了，记得催大家打卡',
			'checkin:' + new Date().toDateString(),
			'群签到',
			{ kind: 'checkin' }
		)
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('checkin', convId.value, id)
		uni.showToast({ title: `已在群里催 @${user.name}`, icon: 'none' })
	}

	function openAssign() {
		if (blocked()) return
		assignOpen.value = true
	}
	function clearAssignee() {
		if (blocked()) return
		const ok = clearGroupCheckinAssignee(convId.value)
		assignOpen.value = false
		uni.showToast({ title: ok ? '已取消指派' : '还没有指派', icon: 'none' })
	}
	function pickAssignee(member: { id: string; name: string }) {
		if (blocked()) return
		if (state.value.assigneeId === member.id) {
			clearAssignee()
			return
		}
		const ok = assignGroupCheckin(convId.value, member.id)
		assignOpen.value = false
		uni.showToast({
			title: ok ? `已指派给 ${member.name}` : '已经指派给这位成员了',
			icon: 'none',
		})
	}
	function assignState(member: { id: string; name: string }) {
		if (state.value.assigneeId === member.id) return '已指派'
		return checkedIds.value.has(member.id) ? '已签到' : '选择'
	}
	function assignDone(member: { id: string; name: string }) {
		return state.value.assigneeId === member.id || checkedIds.value.has(member.id)
	}
	/** 未签到名单里给负责人打标 */
	function memberSub(user: { id: string }) {
		if (boardTab.value !== 'pending') return ''
		return state.value.assigneeId === user.id ? '负责人' : ''
	}

	function openBoard() {
		// 只差我一个没签时直接落「未签到」，别让用户再点一下
		boardTab.value = onlyMe.value ? 'pending' : 'checked'
		boardOpen.value = true
	}

	/** 只有「未完成/未投票/未上传/未签到」页的行才有催办按钮 */
	function memberAction(user: { id: string }) {
		if (boardTab.value !== 'pending' || user.id === 'me') return ''
		const at = state.value.remindMap?.[user.id]
		if (!at) return '提醒'
		const n = state.value.remindTimes?.[user.id] || 1
		return n > 1 ? `已催 ${n} 次` : `已提醒 ${at}`
	}

	/** 已经被催过的行，标签置灰 */
	function memberDone(user: { id: string }) {
		return !(boardTab.value !== 'pending') && !!state.value.remindMap?.[user.id]
	}


	/** 底部按钮直接说清这次能 @ 几个人：10 分钟冷却里的人不再重复 @ */
	function footerLabel() {
		// 冷却到点后按钮人数要自己变，这里读一下 tick 让模板跟着重算
		void remindTick.value
		if (onlyMe.value) return '就等你签了，别催别人'
		if (allDone.value) return `今天全群 ${checkedMembers.value.length} 人都签完了`
		const cooling = coolingRemindIds(convId.value, 'checkin', '')
		// 名单里含我自己，但「提醒 N 人」只算别人
		const rest = pendingMembers.value.filter((user) => user.id !== 'me' && !cooling.includes(user.id)).length
		if (!rest) return '这些人 10 分钟内都催过了'
		if (rest > 5) return `在群里提醒 5 人（还剩 ${rest} 人）`
		return `在群里提醒 ${rest} 人`
	}

	const remindMeta = computed(() => remindSummary(state.value.remindMap, state.value.remindTimes))

	/** 「已催 N 人」点开的台账：与待办、投票、相册、公告共用 qq-nudge-sheet */
	const nudgeSheet = ref<{
		sub: string
		entries: { id: string; name: string; at: string; cooling?: number }[]
		cool?: { convId: string; kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
	} | null>(null)
	const trailCount = computed(() => Object.keys(state.value.remindMap || {}).length)

	function openTrail() {
		const s = state.value
		if (!s) return
		const entries = nudgeTrailEntries(s.remindMap, roster.value, s.remindTimes).map((entry) => ({
			...entry,
			cooling: nudgeCooldownLeft(convId.value, 'checkin', undefined, entry.id),
		}))
		if (!entries.length) return
		nudgeSheet.value = {
			sub: '群签到 · 今日打卡',
			entries,
			cool: { convId: convId.value, kind: 'checkin' },
		}
	}

	/** 页脚没可做的事（全群签完 / 就差我签 / 剩下全在冷却）时把按钮置灰、点了也不弹提示 */
	const footerIdle = computed(() => {
		if (allDone.value) return true
		if (onlyMe.value) return true
		void remindTick.value
		const cooling = coolingRemindIds(convId.value, 'checkin', '')
		return pendingMembers.value.filter((user) => user.id !== 'me' && !cooling.includes(user.id)).length === 0
	})

	/** 名册之外还有多少人：只能说清总数，别再写「按模拟计数」 */
	const rosterNote = computed(() => {
		const rosterLen = checkedMembers.value.length + pendingMembers.value.length
		const off = Math.max(0, membersBase.value - rosterLen)
		return off > 0 ? `名册 ${rosterLen} 人，另有 ${off} 人只在群人数里、没有资料` : '列表按群名册展示'
	})


	function remindMember(user: { id: string; name: string }) {
		if (blocked()) return
		const out = remindOneMember(convId.value, user.id, '今天还没打卡，记得来群里签到。', 'checkin:' + new Date().toDateString(), '群签到', { kind: 'checkin' })
		if (out === 'repeat') {
			uni.showToast({ title: '刚提醒过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('checkin', convId.value, user.id)
		uni.showToast({ title: `已在群里 @${user.name}`, icon: 'none' })
	}

	function remindPendingCheckin() {
		if (blocked()) return
		// 缺口的就我一个，底部按钮直接签到，不去 @ 一张已经全签的名单
		if (onlyMe.value) {
			boardOpen.value = false
			doCheckin()
			return
		}
		if (!pendingMembers.value.length) {
			uni.showToast({ title: allDone.value ? '今天全群都签完了，没人要催' : '今天没有未签到的成员', icon: 'none' })
			return
		}
		const count = remindCheckinMembers(convId.value)
		if (!count) {
			uni.showToast({ title: pendingMembers.value.length ? '这些成员 10 分钟内都催过了' : '没有可提醒的未签到成员', icon: 'none' })
			return
		}
		boardOpen.value = false
		uni.showToast({ title: `已在群里 @${count} 位未签到成员`, icon: 'none' })
	}

	function goShareChat() {
		shareTipOpen.value = false
		setTimeout(() => goChatByConversation(convId.value), 180)
	}
</script>

<template>
	<view class="qq-page checkin-page">
		<qq-navbar title="群签到" bg="#F7F8FA" />

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<!-- 签到主卡 -->
		<view class="checkin-hero">
			<view class="checkin-hero__deco checkin-hero__deco--a" />
			<view class="checkin-hero__deco checkin-hero__deco--b" />
			<view class="checkin-hero__top">
				<text class="checkin-hero__eyebrow">群签到 · {{ conv ? conv.name : '群聊' }}</text>
				<text class="checkin-hero__date">{{ dateText }}</text>
			</view>

			<view class="checkin-main">
				<view class="checkin-ring" :class="{ 'checkin-ring--pop': pop }">
					<text class="checkin-ring__num">{{ state.streak }}</text>
					<text class="checkin-ring__unit">天</text>
					<text class="checkin-ring__label">连续签到</text>
				</view>
				<view class="checkin-main__right">
					<view
						class="checkin-btn"
						:class="{ 'checkin-btn--checked': state.checked, 'is-ro': readOnly }"
						@tap="doCheckin"
					>
						<tn-icon :name="state.checked ? 'check' : 'success-circle'" size="16px" color="#4776E6" />
						<text class="checkin-btn__text">{{ state.checked ? '今日已签到' : '立即签到' }}</text>
					</view>
					<text class="checkin-main__tip" :class="{ 'checkin-main__tip--act': !state.checked && onlyMe }">
						{{
							state.checked
								? '明天再来，保持连续签到'
								: onlyMe
									? '今天就差你一个，签一下收尾'
									: '签到 +1 天，解锁群勋章'
						}}
					</text>
					<text v-if="state.checked" class="checkin-main__time">签到于 {{ state.time }}</text>
				</view>
			</view>

			<view class="checkin-stats">
				<view class="checkin-stat" @tap="openBoard">
					<text class="checkin-stat__num">{{ todayShown }}</text>
					<text class="checkin-stat__label">今日已签 ›</text>
				</view>
				<view class="checkin-stat__line" />
				<view class="checkin-stat">
					<text class="checkin-stat__num">{{ state.total }}</text>
					<text class="checkin-stat__label">我的累计</text>
				</view>
				<view class="checkin-stat__line" />
				<view class="checkin-stat">
					<text class="checkin-stat__num">{{ state.streak }}</text>
					<text class="checkin-stat__label">连续天数</text>
				</view>
			</view>
		</view>

		<view class="checkin-share" @tap="shareCheckin">
			<tn-icon name="share-triangle" size="13px" color="#12B7F5" />
			<text>{{ state.sharedAt ? `再发一次 · ${state.sharedAt}` : '分享今日打卡到群聊' }}</text>
		</view>

		<!-- 今日签到名单 -->
		<qq-roster-sheet
			:visible="boardOpen"
			:title="'今日签到'"
			:subtitle="
				allDone
					? `全群 ${checkedMembers.length} 人今天都签了`
					: onlyMe
						? '别人都签了，就等你'
						: `已签到 ${todayShown} 人 · 未签到 ${Math.max(0, membersBase - todayShown)} 人`
			"
			:tabs="[
				{ key: 'checked', label: `已签到 ${allDone ? checkedMembers.length : todayShown}` },
				{ key: 'pending', label: allDone ? '未签到 0' : onlyMe ? '未签到 1' : '未签到' },
			]"
			:active-tab="boardTab"
			:members="boardTab === 'checked' ? checkedMembers : pendingMembers"
			:state-text="boardTab === 'checked' ? '已签到' : '未签到'"
			:note="rosterNote"
			:empty-text="boardTab === 'checked' ? '今天还没有人签到' : '所有成员都已签到'"
			:footer-text="footerLabel()"
			:footer-idle="footerIdle"
			:action-of="memberAction"
			:action-done-of="memberDone"
			:sub-of="memberSub"
			:meta-text="remindMeta"
			accent="#FF7A45"
			@tab-change="boardTab = $event"
			@close="boardOpen = false"
			@footer="remindPendingCheckin"
			@member-action="remindMember"
			@row-tap="openMemberProfile"
		>
			<template #header>
				<view class="checkin-part__assign-row">
					<view class="checkin-part__assign" @tap="openAssign">
						<tn-icon name="user" size="12px" color="#FF7A45" />
						<text class="checkin-part__assign-text">
							{{
								checkinAssignee
									? `${checkinAssignee === '我' ? '我负责' : `指派给 ${checkinAssignee}`}${
											checkedIds.has(state.assigneeId || '') ? ' · 已签到' : ''
										}`
									: '指派给成员'
							}}
						</text>
						<tn-icon name="right" size="10px" color="#FF7A45" />
					</view>
					<text v-if="checkinNudgedAt" class="checkin-part__nudged">上次 {{ checkinNudgedAt }}</text>
					<view
						v-if="checkinAssignee && state.assigneeId !== 'me' && !checkedIds.has(state.assigneeId || '')"
						class="checkin-part__nudge"
						@tap.stop="nudgeAssignee"
					>
						<text class="checkin-part__nudge-text">催他</text>
					</view>
				</view>
				<view v-if="trailCount" class="checkin-part__trail">
					<view class="qq-trail-chip" @tap.stop="openTrail">
						<text>已催 {{ trailCount }} 人 ›</text>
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

		<qq-roster-sheet
			:visible="assignOpen"
			title="指派给谁"
			subtitle="指派后会在群里留一条系统消息，催办时也会先 @ 他"
			:tabs="[]"
			active-tab=""
			:members="assignMembers"
			state-text="选择"
			:action-of="assignState"
			:action-done-of="assignDone"
			:sub-of="() => ''"
			:note="
				checkinAssignee
					? `当前指派给 ${checkinAssignee} · 再点一次可取消｜${assignHistoryOf}`
					: `还没指派，点一位成员即可指派${assignHistoryOf ? '｜' + assignHistoryOf : ''}`
			"
			accent="#FF7A45"
			@row-tap="pickAssignee"
			@member-action="pickAssignee"
			@close="assignOpen = false"
		/>

		<!-- 本周 -->
		<view class="checkin-card">
			<view class="checkin-card__head">
				<text class="checkin-card__title">本周签到</text>
				<text class="checkin-card__sub">本周已签 {{ weekDone }} 天 · 缺签 {{ weekMissed }} 天</text>
			</view>
			<view class="week-row">
				<view
					v-for="day in weekDays"
					:key="day.key"
					class="week-day"
					:class="{ 'week-day--future': day.future }"
					@tap="tapWeekDay(day)"
				>
					<view
						class="week-day__dot"
						:class="{ 'week-day__dot--done': day.done, 'week-day__dot--today': day.today }"
					>
						<tn-icon v-if="day.done" name="check" size="12px" color="#FFFFFF" />
						<text v-else class="week-day__dot-text">{{ day.date }}</text>
					</view>
					<text class="week-day__label" :class="{ 'week-day__label--today': day.today }">周{{ day.label }}</text>
					<text v-if="day.today" class="week-day__now">今天</text>
				</view>
			</view>
		</view>

		<!-- 排行榜 -->
		<view class="checkin-card">
			<view class="checkin-card__head">
				<text class="checkin-card__title">今日签到榜</text>
				<text class="checkin-card__sub">按签到时间排序</text>
			</view>
			<view class="rank-list">
				<view v-if="meRankRow" class="rank-row rank-row--me" @tap="openProfile(meRankRow)">
					<view class="rank-no rank-no--me"><text>我</text></view>
					<qq-avatar name="我" from="#12B7F5" to="#4776E6" :size="30" />
					<view class="rank-main">
						<text class="rank-name">
							我
							<text class="rank-me">刚签</text>
						</text>
						<text class="rank-sub">连续签到 {{ meRankRow.streak }} 天 · 今日第 {{ meRankRow.rank }} 名</text>
					</view>
					<text class="rank-time">{{ meRankRow.time }}</text>
					<text class="rank-go">›</text>
				</view>
				<view
					v-for="row in rankRows"
					:key="row.userId + row.rank"
					class="rank-row"
					@tap="openProfile(row)"
				>
					<view class="rank-no" :class="'rank-no--' + row.rank">
						<text>{{ row.rank }}</text>
					</view>
					<qq-avatar
						:name="row.user.name"
						:from="row.isMe ? '#12B7F5' : row.user.avatarFrom"
						:to="row.isMe ? '#4776E6' : row.user.avatarTo"
						:size="30"
					/>
					<view class="rank-main">
						<text class="rank-name">
							{{ row.user.name }}
							<text v-if="row.isMe" class="rank-me">我</text>
						</text>
						<text class="rank-sub">连续签到 {{ row.streak }} 天</text>
					</view>
					<text class="rank-time">{{ row.time }}</text>
					<text class="rank-go">›</text>
				</view>
			</view>
			<view v-if="rankedAll.length > 10" class="rank-more" @tap="rankAllOpen = true">
				<text class="rank-more__text">查看全部 {{ rankedAll.length }} 人签到</text>
				<tn-icon name="right" size="11px" color="#FF7A45" />
			</view>
			<text v-if="!state.checked" class="rank-tip">签到后你会出现在榜单里</text>
		</view>

		<qq-roster-sheet
			:visible="rankAllOpen"
			title="今日签到榜"
			:subtitle="`按签到时间排序 · 共 ${rankedAll.length} 人已签`"
			:tabs="[]"
			active-tab=""
			:members="rankAllMembers"
			state-text=""
			:sub-of="rankSubOf"
			empty-text="今天还没有人签到"
			accent="#FF7A45"
			:z-index="12120"
			@close="rankAllOpen = false"
			@row-tap="openRankAllRow"
		/>

		<text class="checkin-footer">群签到为本地演示数据 · 每天可签到一次</text>
		<qq-member-sheet
			v-if="profile"
			:visible="!!profile"
			:name="profile.name"
			:avatar-from="profile.avatarFrom"
			:avatar-to="profile.avatarTo"
			:subtitle="profile.checked ? `今日第 ${profile.rank} 名 · ${profile.time} 签到` : '今天还没签到，连签已断'"
			note="连续天数取自今日签到榜，历史格子按连续天数倒推"
			@close="profile = null"
		>
			<template #body>
				<view class="profile-streak">
					<text class="profile-streak__num" :class="{ 'profile-streak__num--off': !profile.checked }">{{ profile.streak }}</text>
					<text class="profile-streak__unit">{{ profile.checked ? '天连续签到' : '天（今天未签，已归零）' }}</text>
				</view>
				<text class="profile-label">最近 7 天</text>
				<view class="profile-week">
					<view v-for="day in profileDays" :key="day.date" class="profile-day">
						<text class="profile-day__label">{{ day.label }}</text>
						<view class="profile-day__dot" :class="{ 'profile-day__dot--done': day.done, 'profile-day__dot--today': day.today }">
							<text class="profile-day__num" :class="{ 'profile-day__num--done': day.done }">{{ day.date }}</text>
						</view>
					</view>
				</view>
			</template>
		</qq-member-sheet>

		<qq-share-tip :visible="shareTipOpen" :content="shareTipContent" @close="shareTipOpen = false" @go="goShareChat" />
	</view>
</template>

<style lang="scss" scoped>
	.checkin-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: calc(28px + env(safe-area-inset-bottom));
		background-color: var(--qq-card-2);
	}

	.checkin-hero {
		position: relative;
		margin: 6px 12px 0;
		padding: 16px;
		border-radius: 18px;
		background: linear-gradient(135deg, #ff9f1c 0%, #ff7a45 58%, #fa5151 120%);
		overflow: hidden;
	}

	.checkin-hero__deco {
		position: absolute;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.checkin-hero__deco--a {
		right: -36px;
		top: -58px;
		width: 140px;
		height: 140px;
	}

	.checkin-hero__deco--b {
		left: -46px;
		bottom: -70px;
		width: 130px;
		height: 130px;
		background-color: rgba(255, 255, 255, 0.08);
	}

	.checkin-hero__top {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.checkin-hero__eyebrow {
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.78);
	}

	.checkin-hero__date {
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.9);
	}

	.checkin-main {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		margin-top: 14px;
	}

	.checkin-ring {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		width: 96px;
		height: 96px;
		border-radius: 50%;
		border: 1.5px dashed rgba(255, 255, 255, 0.6);
		background-color: rgba(255, 255, 255, 0.12);
	}

	.checkin-ring--pop {
		animation: ring-pop 0.65s ease;
	}

	@keyframes ring-pop {
		0% {
			transform: scale(0.86);
		}
		40% {
			transform: scale(1.06);
		}
		100% {
			transform: scale(1);
		}
	}

	.checkin-ring__num {
		font-size: 30px;
		font-weight: 700;
		line-height: 1;
		color: #ffffff;
	}

	.checkin-ring__unit {
		margin-top: 1px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.86);
	}

	.checkin-ring__label {
		margin-top: 5px;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.72);
	}

	.checkin-main__right {
		flex: 1;
		min-width: 0;
		margin-left: 18px;
	}

	.checkin-btn {
		display: inline-flex;
		align-items: center;
		height: 36px;
		padding: 0 16px;
		border-radius: 18px;
		background-color: #ffffff;
		box-shadow: 0 6px 14px rgba(120, 40, 0, 0.18);
	}

	.checkin-btn--checked {
		background-color: rgba(255, 255, 255, 0.88);
	}

	.checkin-btn__text {
		margin-left: 5px;
		font-size: 12.5px;
		font-weight: 600;
		color: #4776e6;
	}

	.checkin-main__tip {
		display: block;
		margin-top: 8px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.8);
	}

	.checkin-main__tip--act {
		color: #ffd9a0;
		font-weight: 600;
	}

	.checkin-main__time {
		display: block;
		margin-top: 3px;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.62);
	}

	.checkin-stats {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		margin-top: 16px;
		padding-top: 13px;
		border-top: 1px solid rgba(255, 255, 255, 0.16);
	}

	.checkin-stat {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.checkin-stat__num {
		font-size: 17px;
		font-weight: 700;
		color: #ffffff;
	}

	.checkin-stat__label {
		margin-top: 3px;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.72);
	}

	.checkin-stat__line {
		width: 1px;
		height: 22px;
		background-color: rgba(255, 255, 255, 0.18);
	}

	.checkin-part__assign-row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 2px;
	}

	/* 胶囊要按内容宽度收：uni-view 默认拉满整行，直接放 chip 会变成一条通栏 */
	.checkin-part__trail {
		display: flex;
		justify-content: flex-start;
		margin: 6px 0 2px;
	}

	.checkin-part__nudged {
		font-size: 10px;
		line-height: 15px;
		color: var(--qq-text-3);
	}

	.checkin-part__nudge {
		display: flex;
		align-items: center;
		height: 15px;
		padding: 0 7px;
		border-radius: 8px;
		background-color: rgba(255, 122, 69, 0.12);
	}

	.checkin-part__nudge-text {
		font-size: 10px;
		line-height: 15px;
		color: #ff7a45;
	}

	.checkin-part__assign {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		height: 24px;
		padding: 0 8px;
		margin-bottom: 2px;
		border-radius: 12px;
		background-color: rgba(255, 122, 69, 0.12);
	}

	.checkin-part__assign-text {
		font-size: 11px;
		line-height: 24px;
		color: #ff7a45;
		white-space: nowrap;
	}

	.checkin-share {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		height: 34px;
		margin: 10px auto 0;
		padding: 0 16px;
		width: fit-content;
		border-radius: 17px;
		background-color: var(--qq-card);
		border: 1px solid var(--qq-line);
		font-size: 11.5px;
		font-weight: 500;
		color: #12b7f5;
	}

	.checkin-card {
		margin: 10px 12px 0;
		padding: 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.checkin-card__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.checkin-card__title {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.checkin-card__sub {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.week-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 14px;
	}

	.week-day {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.week-day__dot {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 1px solid var(--qq-line);
		background-color: var(--qq-card-2);
	}

	.week-day__dot--done {
		border-color: transparent;
		background: linear-gradient(135deg, #ffb03a, #ff7a45);
	}

	.week-day__dot--today {
		box-shadow: 0 0 0 3px rgba(255, 159, 28, 0.16);
	}

	.week-day__dot-text {
		font-size: 10px;
		font-weight: 600;
		color: #ff9f1c;
	}

	.week-day__label {
		margin-top: 6px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.week-day__now {
		display: block;
		margin-top: 2px;
		font-size: 8.5px;
		color: #ff7a45;
	}

	.week-day--future .week-day__dot-text,
	.week-day--future .week-day__label {
		opacity: 0.4;
	}

	.week-day__label--today {
		font-weight: 600;
		color: #ff9f1c;
	}

	.rank-go {
		margin-left: 6px;
		font-size: 14px;
		color: var(--qq-text-3);
	}








	.profile-streak {
		display: flex;
		align-items: baseline;
		margin: 16px 0 4px;
	}

	.profile-streak__num {
		font-size: 26px;
		font-weight: 700;
		line-height: 1;
		color: #ff9f1c;
	}

	.profile-streak__num--off {
		color: var(--qq-text-3);
	}

	.profile-streak__unit {
		margin-left: 5px;
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.profile-label {
		display: block;
		margin-top: 12px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.profile-week {
		display: flex;
		justify-content: space-between;
		margin-top: 8px;
	}

	.profile-day {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 34px;
	}

	.profile-day__label {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.profile-day__dot {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin-top: 5px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.profile-day__dot--done {
		background-color: rgba(255, 159, 28, 0.16);
	}

	.profile-day__dot--today {
		box-shadow: 0 0 0 1px rgba(255, 159, 28, 0.6);
	}

	.profile-day__num {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.profile-day__num--done {
		font-weight: 600;
		color: #ff9f1c;
	}

	.profile-note {
		display: block;
		margin-top: 14px;
		font-size: 10px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}

	.rank-list {
		margin-top: 6px;
	}

	.rank-row {
		display: flex;
		align-items: center;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.rank-row:last-child {
		border-bottom: none;
	}

	/* 我这条单独置顶：橙底表示「我的收尾」，不再借用蓝色底 */
	.rank-row--me {
		margin: 0 -6px;
		padding-left: 6px;
		padding-right: 6px;
		border-radius: 9px;
		border-bottom-color: transparent;
		background-color: rgba(255, 143, 26, 0.1);
	}


	.rank-no {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		margin-right: 9px;
		border-radius: 6px;
		background-color: var(--qq-card-2);
		font-size: 10px;
		font-weight: 600;
		color: var(--qq-text-3);
	}

	.rank-no--1 {
		background: linear-gradient(135deg, #ffd76e, #ff9f1c);
		color: #7a4300;
	}

	.rank-no--2 {
		background: linear-gradient(135deg, #d7e2f0, #aebfd4);
		color: #43546b;
	}

	.rank-no--3 {
		background: linear-gradient(135deg, #f3d3b6, #d0a078);
		color: #6a4527;
	}

	/* 「我」那枚名次位：橙底橙字，和榜首金银铜三档区分开 */
	.rank-no--me {
		background-color: rgba(255, 143, 26, 0.16);
		font-size: 9px;
		color: #ff8f1a;
	}

	.rank-main {
		flex: 1;
		min-width: 0;
		margin-left: 9px;
	}

	.rank-name {
		font-size: 12.5px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.rank-me {
		margin-left: 4px;
		padding: 0 3px;
		border-radius: 3px;
		background-color: rgba(255, 143, 26, 0.14);
		font-size: 8.5px;
		font-weight: 600;
		color: #ff8f1a;
	}

	.rank-sub {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.rank-time {
		flex-shrink: 0;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	/* 榜单只放前 10 行，剩下的人走这个入口看全部 */
	.rank-more {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		margin-top: 8px;
		padding: 8px 0 2px;
		border-top: 1px solid var(--qq-line);
	}

	.rank-more__text {
		font-size: 11px;
		color: #ff7a45;
	}

	.rank-tip {
		display: block;
		margin-top: 8px;
		text-align: center;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}


	.checkin-footer {
		display: block;
		padding: 18px 0 6px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}
</style>
