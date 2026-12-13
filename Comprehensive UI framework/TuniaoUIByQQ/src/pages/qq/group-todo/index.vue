<script lang="ts" setup>
	import { computed, nextTick, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		addGroupTodo,
		assignGroupTodo,
		clearGroupTodoAssignee,
		findConversation,
		findUser,
		groupMetaOf,
		groupRosterOf,
		groupTodosOf,
		remindTodoMembers,
		remindTodoPendingCount,
		remindOneMember,
		markReminded,
		remindSummary,
		removeGroupTodo,
		shareGroupTodo,
		toggleGroupTodo,
		todoAllDone,
		todoWaitsOnlyMe,
		findUserOrNull,
		nudgeTrailEntries,
		nudgeCooldownLeft,
} from '@/qq/store'
	import { goChatByConversation } from '@/qq/router'
	import { dueToday, dueTomorrow, isOverdue } from '@/qq/group-due'
	import { useGroupPageGuard, useGroupReadOnly } from '@/qq/group-page-guard'
	import { useRemindTick } from '@/qq/use-remind-tick'
	import type { QQGroupTodo } from '@/qq/types'

	const convId = ref('c3')
	const remindTick = useRemindTick()
	const conv = computed(() => findConversation(convId.value))
	const todos = computed(() => groupTodosOf(convId.value))
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)
	const filter = ref<'all' | 'todo' | 'done' | 'mine' | 'assigned' | 'today' | 'urgent' | 'onlyme'>('all')
	const assignedCount = computed(() => todos.value.filter((t) => t.assigneeId === 'me').length)
	/** 今天就要到点、还没完成的条数：顶部胶囊和橙标共用一套判定 */
	const todayCount = computed(() => todos.value.filter((t) => !t.joined && dueToday(t.due)).length)
	/** 我负责、别人都勾了、只剩我一件：顶部这枚橙胶囊跳进来就落在这一档 */
	const onlyMeCount = computed(
		() => todos.value.filter((t) => t.assigneeId === 'me' && todoWaitsOnlyMe(t)).length
	)
	/** 别人负责、已过点、还没催过：和消息列表红标、群信息红点同一套判定 */
	const urgentCount = computed(
		() =>
			todos.value.filter(
				(t) =>
					!!t.assigneeId &&
					t.assigneeId !== 'me' &&
					!t.joined &&
					isOverdue(t.due) &&
					!(t.remindMap || {})[t.assigneeId]
			).length
	)
	// 「我负责的」只在真的接手过事项时出现，避免空标签占位
	// 数字统一拆成胶囊右侧的小徽标，和群投票那排 tab 同一做法
	const countOf = (key: string) => {
		if (key === 'all') return todos.value.length
		if (key === 'todo') return todos.value.filter((t) => !t.joined).length
		if (key === 'done') return doneCount.value
		if (key === 'mine') return mineCount.value
		if (key === 'urgent') return urgentCount.value
		if (key === 'today') return todayCount.value
		if (key === 'onlyme') return onlyMeCount.value
		return assignedCount.value
	}
	// 只有「全部」永远在；其余档位 0 件时不占位，窄屏那排胶囊能少滑一屏
	const tabs = computed(() => {
		// 这里直接数，不走 countOf：countOf 依赖下面才声明的 doneCount / mineCount，
		// watch(tabs) 在 setup 阶段就会求值，走 countOf 会踩 TDZ
		const open = todos.value.filter((t) => !t.joined).length
		const done = todos.value.filter((t) => t.joined).length
		const mine = todos.value.filter((t) => t.creatorId === 'me').length
		return [
			{ key: 'all', label: '全部' },
			...(open || !done ? [{ key: 'todo', label: '待完成' }] : []),
			...(done ? [{ key: 'done', label: '已完成' }] : []),
			...(mine ? [{ key: 'mine', label: '我发起的' }] : []),
			...(urgentCount.value ? [{ key: 'urgent', label: '待催', tone: 'urgent' as const }] : []),
			...(todayCount.value ? [{ key: 'today', label: '今天截止', tone: 'today' as const }] : []),
			...(onlyMeCount.value ? [{ key: 'onlyme', label: '只差你', tone: 'onlyme' as const }] : []),
			...(assignedCount.value ? [{ key: 'assigned', label: '我负责的' }] : []),
		]
	})

	// 当前档位被清空（比如最后一条勾完，「待完成」整枚消失）就自动回「全部」
	watch(tabs, (list) => {
		if (!list.some((t) => t.key === filter.value)) filter.value = 'all'
	})
	const createShow = ref(false)
	const todoAction = ref<QQGroupTodo | null>(null)
	const deleteTodoTarget = ref<QQGroupTodo | null>(null)
	const shareTipOpen = ref(false)
	const shareTipContent = ref('现在去群聊看看这张待办卡片吗？')
	const loading = ref(true)
	const title = ref('')
	const dueOptions = ['今天 18:00', '明天 12:00', '周五 17:00']
	const due = ref(dueOptions[0])

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		// 群信息页的橙色/红色提示条带 filter 进来，落地就是那一档，不用再手点
		const want = options?.filter
		if (want === 'urgent' || want === 'today' || want === 'assigned' || want === 'todo' || want === 'onlyme') {
			filter.value = want
		}
		if (options?.open) {
			const target = groupTodosOf(convId.value).find((t) => t.id === options.open)
			if (target) {
				openDetail(target)
				detailTab.value = 'pending'
			}
		}
		setTimeout(() => {
			loading.value = false
		}, 420)
	})

	const pendingCount = computed(() => todos.value.filter((t) => !t.joined).length)
	const doneCount = computed(() => todos.value.filter((t) => t.joined).length)
	const mineCount = computed(() => todos.value.filter((t) => t.creatorId === 'me').length)

	const shown = computed(() => {
		if (filter.value === 'todo') return todos.value.filter((t) => !t.joined)
		if (filter.value === 'done') return todos.value.filter((t) => t.joined)
		if (filter.value === 'mine') return todos.value.filter((t) => t.creatorId === 'me')
		if (filter.value === 'assigned') return todos.value.filter((t) => t.assigneeId === 'me')
		if (filter.value === 'today') return todos.value.filter((t) => !t.joined && dueToday(t.due))
		if (filter.value === 'onlyme')
			return todos.value.filter((t) => t.assigneeId === 'me' && todoWaitsOnlyMe(t))
		if (filter.value === 'urgent')
			return todos.value.filter(
				(t) =>
					!!t.assigneeId &&
					t.assigneeId !== 'me' &&
					!t.joined &&
					isOverdue(t.due) &&
					!(t.remindMap || {})[t.assigneeId]
			)
		return todos.value
	})

	/** 别人负责 + 没过完 + 已过点 + 还没催过：任何一个档里这一条都该给「催一下」，与顶部「待催 N」同一套判定 */
	const canNudgeOf = (todo: QQGroupTodo) =>
		!todoAllDone(todo) &&
		!!todo.assigneeId &&
		todo.assigneeId !== 'me' &&
		!todo.joined &&
		isOverdue(todo.due) &&
		!(todo.remindMap || {})[todo.assigneeId]

	/** 就地催负责人：催完这条自己就从「待催」档消失，不用回群信息页绕一圈 */
	function nudgeUrgent(todo: QQGroupTodo) {
		const userId = todo.assigneeId
		if (!userId) return
		const user = findUserOrNull(userId)
		if (!user) return
		const out = remindOneMember(
			convId.value,
			userId,
			`「${todo.title}」已经过了截止时间，麻烦尽快收个尾`,
			`todo:${todo.id}`,
			'群待办',
			{ kind: 'todo', itemId: todo.id }
		)
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('todo', todo.id, userId)
		uni.showToast({ title: `已在群里催 @${user.name}`, icon: 'none' })
	}

	// 老待办按移出前人数算；移出后新建的待办按创建时人数算，避免分母永远偏大
	const baseOf = (todo: QQGroupTodo) =>
		todo.memberBase || (conv.value?.members || 128) + groupMetaOf(convId.value).removed.length

	const progressOf = (todo: QQGroupTodo) => Math.min(100, Math.round((todo.doneCount / baseOf(todo)) * 100))

	/** 点名单里的某个人，看他在这条待办上的状态 */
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
		const todo = detail.value
		if (!todo) return
		const doneIds = todo.doneIds || []
		const done = member.id === 'me' ? todo.joined : doneIds.includes(member.id)
		const reminded = todo.remindMap?.[member.id]
		memberCard.value = {
			id: member.id,
			actionText: done || member.id === 'me' || reminded ? '' : '在群里提醒他',
			name: member.name,
			avatarFrom: member.id === 'me' ? '#12B7F5' : member.avatarFrom,
			avatarTo: member.id === 'me' ? '#4776E6' : member.avatarTo,
			subtitle: todo.title,
			headline: done ? '已完成' : '未完成',
			tone: done ? 'ok' : 'off',
			lines: [
				{ label: '截止时间', value: todo.due },
				{ label: '群进度', value: `${todo.doneCount} / ${baseOf(todo)} 人（${progressOf(todo)}%）` },
				{ label: '催办记录', value: reminded ? `已提醒 ${reminded}` : '还没催过' },
			],
			note: '完成名单为演示数据，只覆盖名单里出现过的成员',
		}
	}

	/** 档案里的按钮：直接催这一次，催完把档案收起去看行尾的「已提醒」 */
	function remindFromCard() {
		if (blocked()) return
		const card = memberCard.value
		if (!card) return
		memberCard.value = null
		remindMember({ id: card.id, name: card.name })
	}

	/** 待办详情面板：完成 / 未完成名单 */
	const detail = ref<QQGroupTodo | null>(null)
	const detailTab = ref<'done' | 'pending'>('done')
	const roster = computed(() => groupRosterOf(convId.value))
	/** 待办详情里「已催 N 人」点开的台账，与投票页、相册共用 qq-nudge-sheet */
	const nudgeSheet = ref<{
		sub: string
		entries: { id: string; name: string; at: string; cooling?: number }[]
	
		cool?: { convId: string; kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
	} | null>(null)
	const detailTrailCount = computed(() => Object.keys(detail.value?.remindMap || {}).length)

	function openDetailTrail() {
		const todo = detail.value
		if (!todo) return
		const entries = nudgeTrailEntries(todo.remindMap, roster.value, todo.remindTimes).map((entry) => ({
			...entry,
			cooling: nudgeCooldownLeft(convId.value, 'todo', todo.id, entry.id),
		}))
		if (!entries.length) return
		nudgeSheet.value = {
			sub: `群待办 · ${todo.title}`,
			entries,
			cool: { convId: convId.value, kind: 'todo', itemId: todo.id },
		}
	}

	/** 指派面板：候选人是「我」+ 当前名册 */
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
	const assigneeNameOf = (todo: QQGroupTodo | null) => {
		if (!todo || !todo.assigneeId) return ''
		return todo.assigneeId === 'me' ? '我' : findUser(todo.assigneeId).name
	}
	const detailAssignee = computed(() => assigneeNameOf(detail.value))
	/** 这位负责人上次被催的时刻，与群信息卡同一个 remindMap */
	const detailNudgedAt = computed(() => {
		const todo = detail.value
		if (!todo || !todo.assigneeId) return ''
		return (todo.remindMap || {})[todo.assigneeId] || ''
	})
	/** 全员都勾完了：卡片换一枚绿标，红橙蓝的压力档让位 */
	const doneTagOf = (todo: QQGroupTodo) => todoAllDone(todo)
	/** 进度行：报「还差几个人」比只报「累计几人完成」更知道离收尾多远 */
	const doneLineOf = (todo: QQGroupTodo) => {
		// 先看是不是只剩自己：roster 是别人的名单，全部完成也可能只是「别人都做完了」
		// 只差你时别人已经全做完，人数直接取「群人数 - 我」，不读累计数（累计数可能被演示数据填过头）
		const base = todo.memberBase || conv.value?.members || 0
		if (todoWaitsOnlyMe(todo)) return `${Math.max(0, base - 1)} 人完成 · 只差你`
		if (todoAllDone(todo)) return `${todo.doneCount} 人全部完成`
		const rest = Math.max(0, base - todo.doneCount)
		return `累计 ${todo.doneCount} 人完成 · 还差 ${rest} 人`
	}
	/** 列表卡的超时标记：逾期且负责人还没被催过，直接说「超时未催」 */
	const overdueTagOf = (todo: QQGroupTodo) => {
		if (todoAllDone(todo) || todo.joined || !isOverdue(todo.due)) return ''
		// 自己负责的逾期件不叫「未催」，那是该自己去做
		if (todo.assigneeId && todo.assigneeId !== 'me' && !(todo.remindMap || {})[todo.assigneeId])
			return '超时未催'
		return '已超时'
	}
	/** 还没过点、但今天就要到期的，给一枚橙标，和红标接成一条时间压力 */
	const todayDueOf = (todo: QQGroupTodo) =>
		!todoAllDone(todo) && !todo.joined && !isOverdue(todo.due) && dueToday(todo.due)
	/** 明天才到点：比今天的浅一档，只提醒「快到日子了」 */
	const tomorrowDueOf = (todo: QQGroupTodo) =>
		!todoAllDone(todo) &&
		!todo.joined &&
		!isOverdue(todo.due) &&
		!dueToday(todo.due) &&
		dueTomorrow(todo.due)
	/** 指派给我时说「我负责」，说「指派给 我」很别扭 */
	const assigneeChipOf = (todo: QQGroupTodo | null) => {
		if (!todo || !todo.assigneeId) return ''
		return todo.assigneeId === 'me' ? '我负责' : `指派给 ${assigneeNameOf(todo)}`
	}
	/** 负责人自己已经勾完了：卡片和详情都要说清「剩下的人还在等」 */
	const detailAssigneeDone = computed(() => {
		const todo = detail.value
		if (!todo || !todo.assigneeId) return false
		return (todo.doneIds || []).includes(todo.assigneeId)
	})
	/** 指派变更记录：面板脚注与详情里的一行小字共用同一口径 */
	const assignHistoryOf = (todo: QQGroupTodo | null) => {
		const log = todo?.assigneeLog || []
		if (!log.length) return ''
		const last = log[log.length - 1]
		const who = last.userId ? (last.userId === 'me' ? '我' : findUser(last.userId).name) : '（取消）'
		return `已变更 ${log.length} 次 · 最近 ${last.at} ${last.userId ? `转给 ${who}` : '取消'}`
	}
	/** 完整变更流水：谁在几点接手 / 取消 */
	const assignLogRows = (todo: QQGroupTodo | null) =>
		(todo?.assigneeLog || []).map((entry) => ({
			at: entry.at,
			text: entry.userId
				? `转给 ${entry.userId === 'me' ? '我' : findUser(entry.userId).name}`
				: '取消指派',
		}))
	const logOpen = ref(false)
	const assigneeDoneOf = (todo: QQGroupTodo) =>
		!!todo.assigneeId && (todo.doneIds || []).includes(todo.assigneeId)
	const openAssign = () => {
		if (blocked() || !detail.value) return
		assignOpen.value = true
	}
	const pickAssignee = (member: { id: string; name: string }) => {
		if (blocked() || !detail.value) return
		const todo = detail.value
		// 再点一次当前负责人就是取消指派
		if (todo.assigneeId === member.id) {
			clearAssignee()
			return
		}
		const ok = assignGroupTodo(convId.value, todo.id, member.id)
		assignOpen.value = false
		uni.showToast({
			title: ok ? `已指派给 ${member.name}` : '已经指派给这位成员了',
			icon: 'none',
		})
	}
	const clearAssignee = () => {
		if (blocked() || !detail.value) return
		const ok = clearGroupTodoAssignee(convId.value, detail.value.id)
		assignOpen.value = false
		uni.showToast({ title: ok ? '已取消指派' : '还没有指派', icon: 'none' })
	}
	const assignState = (member: { id: string; name: string }) => {
		const todo = detail.value
		if (!todo) return '选择'
		if (todo.assigneeId === member.id) return '已指派'
		return (todo.doneIds || []).includes(member.id) ? '已完成' : '选择'
	}
	const assignDone = (member: { id: string; name: string }) => {
		const todo = detail.value
		if (!todo) return false
		return todo.assigneeId === member.id || (todo.doneIds || []).includes(member.id)
	}

	const detailDoneCount = computed(() => {
		const todo = detail.value
		if (!todo) return 0
		return Math.min(baseOf(todo), todo.doneCount)
	})
	const detailPendingCount = computed(() => {
		const todo = detail.value
		if (!todo) return 0
		return Math.max(0, baseOf(todo) - detailDoneCount.value)
	})
	const detailDoneMembers = computed(() => {
		const ids = detail.value?.doneIds || []
		return roster.value.filter((user) => ids.includes(user.id))
	})
	const detailPendingMembers = computed(() => {
		const ids = detail.value?.doneIds || []
		// 名册里可能带着我（小群名册含 me），先剔掉再由 mePending 补一条「我」
		const pending = roster.value.filter((user) => user.id !== 'me' && !ids.includes(user.id))
		// 我还没勾时把自己摆在未完成名单最前面，
		// 否则「只差你」的文案下会跟着一句「所有成员都已完成」
		const mePending = !ids.includes('me')
			? [{ id: 'me', name: '我', avatarFrom: '#12B7F5', avatarTo: '#4776E6' }]
			: []
		// 负责人置顶，方便一眼看到「这条到底谁在跟」
		const assigneeId = detail.value?.assigneeId
		if (!assigneeId) return [...mePending, ...pending]
		return [
			...mePending.filter((user) => user.id === assigneeId),
			...pending.filter((user) => user.id === assigneeId),
			...mePending.filter((user) => user.id !== assigneeId),
			...pending.filter((user) => user.id !== assigneeId),
		]
	})

	function openDetail(todo: QQGroupTodo) {
		detail.value = todo
		logOpen.value = false
		// 只差我这一份时直接落「未完成」，让用户一眼看见那一个还空着的人是自己
		detailTab.value = todo.joined || todoWaitsOnlyMe(todo) ? 'pending' : 'done'
	}

	function closeDetail() {
		detail.value = null
		logOpen.value = false
	}

	/** 只有「未完成/未投票/未上传/未签到」页的行才有催办按钮 */
	function memberAction(user: { id: string }) {
		if (detailTab.value !== 'pending' || user.id === 'me') return ''
		const at = detail.value?.remindMap?.[user.id]
		if (!at) return '提醒'
		const n = detail.value?.remindTimes?.[user.id] || 1
		return n > 1 ? `已催 ${n} 次` : `已提醒 ${at}`
	}

	/** 未完成名单里给负责人打个标，本人仍显示「我」 */
	function memberSub(user: { id: string }) {
		if (detailTab.value === 'pending' && detail.value?.assigneeId === user.id) return '负责人'
		// 名字已经是「我」了，副标题再写一遍是重复
		return ''
	}

	/** 已经被催过的行，标签置灰 */
	function memberDone(user: { id: string }) {
		return !(detailTab.value !== 'pending') && !!detail.value?.remindMap?.[user.id]
	}


	/** 底部按钮直接说清这次能 @ 几个人：10 分钟冷却里的人不再重复 @ */
	function footerLabel() {
		// 只差我这一勾：底下没人可催，该我自己点
		if (detail.value && todoWaitsOnlyMe(detail.value)) return '就等你勾了，别催别人'
		if (!detail.value) return ''
		// 冷却到点后按钮人数要自己变，这里读一下 tick 让模板跟着重算
		void remindTick.value
		// 与 remindTodoMembers 同源，别再出现「说能催 2 人、点下去说都催过了」
		const rest = remindTodoPendingCount(convId.value, detail.value.id)
		if (!rest) return '这些人 10 分钟内都催过了'
		if (rest > 5) return `在群里提醒 5 人（还剩 ${rest} 人）`
		return `在群里提醒 ${rest} 人`
	}

	const remindMeta = computed(() => remindSummary(detail.value?.remindMap, detail.value?.remindTimes))

	/** 页脚没可做的事（就差我勾 / 剩下全在冷却）时把按钮置灰、点了也不弹提示 */
	const footerIdle = computed(() => {
		const todo = detail.value
		if (!todo) return false
		if (todoWaitsOnlyMe(todo)) return true
		void remindTick.value
		// 和 remindTodoMembers 同一套名单口径，避免页脚说能催、点下去却说都催过了
		return remindTodoPendingCount(convId.value, todo.id) === 0
	})

	/** 名册之外还有多少人：只能说清总数，别再写「按模拟计数」 */
	const rosterNote = computed(() => {
		const rosterLen = detailDoneMembers.value.length + detailPendingMembers.value.length
		const off = Math.max(0, detailDoneCount.value + detailPendingCount.value - rosterLen)
		return off > 0 ? `名册 ${rosterLen} 人，另有 ${off} 人只在群人数里、没有资料` : '列表按群名册展示'
	})


	function remindMember(user: { id: string; name: string }) {
		if (blocked()) return
		const todo = detail.value
		if (!todo) return
		const out = remindOneMember(convId.value, user.id, `请尽快完成群待办：${todo.title}`, `todo:${todo.id}`, '群待办', { kind: 'todo', itemId: todo.id })
		if (out === 'repeat') {
			uni.showToast({ title: '刚提醒过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('todo', todo.id, user.id)
		uni.showToast({ title: `已在群里 @${user.name}`, icon: 'none' })
	}

	/** 直接催当前负责人一次，不用展开名单 */
	function nudgeAssignee() {
		if (blocked()) return
		const todo = detail.value
		const id = todo?.assigneeId
		if (!todo || !id) return
		if (id === 'me') {
			uni.showToast({ title: '这条待办在你自己手上', icon: 'none' })
			return
		}
		const user = findUserOrNull(id)
		if (!user) return
		const out = remindOneMember(convId.value, id, `请尽快完成群待办：${todo.title}`, `todo:${todo.id}`, '群待办', { kind: 'todo', itemId: todo.id })
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('todo', todo.id, id)
		uni.showToast({ title: `已在群里催 @${user.name}`, icon: 'none' })
	}

	function remindPending() {
		if (blocked()) return
		const todo = detail.value
		if (!todo) return
		// 只剩我这一份没交：别去催没完成名单，直接提醒自己
		if (todoWaitsOnlyMe(todo)) {
			uni.showToast({ title: '就差你这一份，回列表点一下', icon: 'none' })
			return
		}
		const count = remindTodoMembers(convId.value, todo.id)
		if (!count) {
			uni.showToast({ title: detailPendingMembers.value.length ? '这些成员 10 分钟内都催过了' : '没有可提醒的未完成成员', icon: 'none' })
			return
		}
		detail.value = null
		uni.showToast({ title: `已在群里 @${count} 位未完成成员`, icon: 'none' })
	}

	const creatorName = (id: string) => (id === 'me' ? '我' : findUser(id).name)

	const tabsWrap = ref<any>(null)
	/** 标签条是横滑的：切到靠后的档位时把它推到可见区，别只露半枚胶囊 */
	function revealTab(key: string) {
		nextTick(() => {
			const wrap = (tabsWrap.value && (tabsWrap.value.$el || tabsWrap.value)) as HTMLElement | null
			if (!wrap || typeof wrap.querySelector !== 'function') return
			const nodes = Array.from(wrap.querySelectorAll('.todo-tab')) as HTMLElement[]
			// 渲染顺序与 tabs 数组一一对应，按下标取，不靠文案匹配
			const idx = tabs.value.findIndex((t) => t.key === key)
			const el = idx >= 0 ? nodes[idx] : null
			if (!el) return
			const left = el.offsetLeft - 12
			const right = left + el.offsetWidth + 12
			if (right > wrap.scrollLeft + wrap.clientWidth || left < wrap.scrollLeft) {
				wrap.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
			}
		})
	}

	function selectFilter(key: string) {
		filter.value = key as typeof filter.value
		revealTab(key)
	}

	function toggle(todo: QQGroupTodo) {
		if (blocked()) return
		const next = toggleGroupTodo(todo.id)
		uni.showToast({ title: next ? '已标记完成' : '已恢复为待完成', icon: 'none' })
	}

	function shareToChat(todo: QQGroupTodo) {
		if (blocked()) return
		const again = !!todo.sharedAt
		shareGroupTodo(convId.value, todo.id)
		shareTipOpen.value = true
		shareTipContent.value = again ? '已经再发一次，去群聊看看卡片吧' : '待办卡片已发到群聊，去看看吗？'
	}

	function goShareChat() {
		shareTipOpen.value = false
		setTimeout(() => goChatByConversation(convId.value), 180)
	}

	function openCreate() {
		if (blocked()) return
		title.value = ''
		due.value = dueOptions[0]
		createShow.value = true
	}

	function closeCreate() {
		createShow.value = false
	}

	function saveTodo() {
		if (blocked()) return
		if (!title.value.trim()) {
			uni.showToast({ title: '请填写待办内容', icon: 'none' })
			return
		}
		addGroupTodo(convId.value, title.value, due.value)
		createShow.value = false
		filter.value = 'all'
		uni.showToast({ title: '待办已发布到群聊', icon: 'none' })
	}

	function onMore(todo: QQGroupTodo) {
		todoAction.value = todo
	}

	function onTodoAction(key: string) {
		const todo = todoAction.value
		todoAction.value = null
		if (!todo || key !== 'delete') return
		deleteTodoTarget.value = todo
	}

	function closeTodoDelete() {
		deleteTodoTarget.value = null
	}

	function doDeleteTodo() {
		const todo = deleteTodoTarget.value
		if (!todo) return
		closeTodoDelete()
		removeGroupTodo(todo.id)
		uni.showToast({ title: '已删除待办', icon: 'none' })
	}

	const emptyText = computed(() => {
		if (filter.value === 'done') return '还没有完成的待办'
		if (filter.value === 'mine') return '我还没有发起过待办'
		if (filter.value === 'todo') return '当前没有待完成的待办'
		if (filter.value === 'today') return '今天没有要到点的待办'
		if (filter.value === 'urgent') return '没有等着催的件'
		if (filter.value === 'onlyme') return '没有只差你一件的待办'
		return '群里还没有待办'
	})
</script>

<template>
	<view class="qq-page todo-page">
		<qq-navbar title="群待办" bg="#F7F8FA">
			<template #right>
				<view class="todo-hd" @tap="openCreate" :class="{ 'is-ro': readOnly }">
					<tn-icon name="add" size="22px" color="tn-grey-dark" />
				</view>
			</template>
		</qq-navbar>

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<!-- 汇总 -->
		<view class="todo-hero">
			<view class="todo-hero__deco todo-hero__deco--a" />
			<view class="todo-hero__deco todo-hero__deco--b" />
			<view class="todo-hero__top">
				<view>
					<text class="todo-hero__eyebrow">群待办 · {{ conv ? conv.name : '群聊' }}</text>
					<text class="todo-hero__title">{{ pendingCount }} 项待完成</text>
				</view>
				<view class="todo-hero__icon">
					<tn-icon name="check" size="24px" color="#FFFFFF" />
				</view>
			</view>
			<view class="todo-hero__stats">
				<text class="todo-hero__stat">已完成 {{ doneCount }}</text>
				<text class="todo-hero__divider">·</text>
				<text class="todo-hero__stat">共 {{ todos.length }} 项</text>
				<text class="todo-hero__stat todo-hero__stat--right">我发起的 {{ mineCount }}</text>
			</view>
		</view>

		<!-- 筛选 -->
		<view ref="tabsWrap" class="todo-tabs">
			<view
				v-for="tab in tabs"
				:key="tab.key"
				class="todo-tab"
				:class="{
					'todo-tab--active': filter === tab.key,
					'todo-tab--urgent': tab.tone === 'urgent',
					'todo-tab--today': tab.tone === 'today',
					'todo-tab--onlyme': tab.tone === 'onlyme',
				}"
				@tap="selectFilter(tab.key)"
			>
				<text class="todo-tab__text">{{ tab.label }}</text>
				<text class="todo-tab__count">{{ countOf(tab.key) }}</text>
			</view>
		</view>

		<!-- 列表 -->
		<qq-skeleton v-if="loading" variant="list" :rows="3" />
		<view v-else-if="shown.length" class="todo-list">
			<view
				v-for="todo in shown"
				:key="todo.id"
				class="todo-card"
				:class="{ 'todo-card--done': todo.joined }"
			>
				<view class="todo-card__check" :class="{ 'todo-card__check--on': todo.joined }" @tap="toggle(todo)">
					<tn-icon v-if="todo.joined" name="check" size="15px" color="#FFFFFF" />
				</view>
				<view class="todo-card__main" @tap="openDetail(todo)">
					<view class="todo-card__top">
						<text class="todo-card__title">{{ todo.title }}</text>
						<view v-if="todo.assigneeId" class="todo-card__assign">
							<text
								>{{ assigneeChipOf(todo) }}{{ assigneeDoneOf(todo) ? ' · 已完成' : '' }}</text
							>
						</view>
						<view v-if="todo.creatorId === 'me'" class="todo-card__more" @tap.stop="onMore(todo)">
							<tn-icon name="more-horizontal" size="17px" color="#9AA0A8" />
						</view>
					</view>
					<view class="todo-card__meta">
						<qq-avatar
							:name="creatorName(todo.creatorId)"
							:from="todo.creatorId === 'me' ? '#12B7F5' : findUser(todo.creatorId).avatarFrom"
							:to="todo.creatorId === 'me' ? '#4776E6' : findUser(todo.creatorId).avatarTo"
							:size="16"
						/>
						<text class="todo-card__meta-text">{{ creatorName(todo.creatorId) }} 发起</text>
						<text class="todo-card__dot">·</text>
						<text class="todo-card__due">截止 {{ todo.due }}</text>
						<text v-if="doneTagOf(todo)" class="todo-card__overdue todo-card__overdue--done"
							>已完工</text
						>
						<text v-else-if="overdueTagOf(todo)" class="todo-card__overdue">{{ overdueTagOf(todo) }}</text>
						<text v-else-if="todayDueOf(todo)" class="todo-card__overdue todo-card__overdue--today"
							>今天截止</text
						>
						<text v-else-if="tomorrowDueOf(todo)" class="todo-card__overdue todo-card__overdue--tomorrow"
							>明天截止</text
						>
					</view>
					<view class="todo-card__progress-row">
						<view class="todo-card__track">
							<view class="todo-card__bar" :style="{ width: `${progressOf(todo)}%` }" />
						</view>
						<text
							class="todo-card__count"
							:class="{ 'todo-card__count--act': todoWaitsOnlyMe(todo) }"
							v-if="todoWaitsOnlyMe(todo)"
							@tap.stop="toggle(todo)"
							>{{ doneLineOf(todo) }}<text class="todo-card__count-go">›</text></text
						>
						<text v-else class="todo-card__count">{{ doneLineOf(todo) }}</text>
					</view>

					<view class="todo-card__acts">
						<view v-if="canNudgeOf(todo)" class="todo-card__nudge" @tap.stop="nudgeUrgent(todo)">
							<text>催一下</text>
						</view>
						<view class="todo-card__share" @tap.stop="shareToChat(todo)">
							<tn-icon name="share-triangle" size="12px" color="#12B7F5" />
							<text>{{ todo.sharedAt ? `再发一次 · ${todo.sharedAt}` : '发到群聊' }}</text>
						</view>
					</view>
				</view>
			</view>
		</view>

		<!-- 空态 -->
		<qq-empty
			v-else
			icon="success-circle"
			:title="emptyText"
			sub="发起一个待办，让群里的事情有着落"
			action-text="发起待办"
			@action="openCreate"
		/>

		<text class="todo-footer">群待办为本地演示数据</text>

		<!-- 待办详情 -->
		<qq-roster-sheet
			:visible="!!detail"
			:title="'待办详情'"
			:subtitle="
				detail && todoWaitsOnlyMe(detail)
					? `别人都完成了，就差你（已完成 ${detailDoneCount} 人）`
					: `已完成 ${detailDoneCount} 人 · 未完成 ${detailPendingCount} 人`
			"
			:tabs="[
				{ key: 'done', label: `已完成 ${detailDoneCount}` },
				{ key: 'pending', label: `未完成 ${detailPendingCount}` },
			]"
			:active-tab="detailTab"
			:members="detailTab === 'done' ? detailDoneMembers : detailPendingMembers"
			:state-text="detailTab === 'done' ? '已完成' : '未完成'"
			:note="detail ? rosterNote : ''"
			:empty-text="detailTab === 'done' ? '还没有成员完成' : '所有成员都已完成'"
			:footer-text="footerLabel()"
			:footer-idle="footerIdle"
			:action-of="memberAction"
			:action-done-of="memberDone"
			:sub-of="memberSub"
			:meta-text="remindMeta"
			accent="#12B7F5"
			@tab-change="detailTab = $event === 'pending' ? 'pending' : 'done'"
			@footer="remindPending"
			@member-action="remindMember"
			@row-tap="openMemberCard"
			@close="closeDetail"
		>
			<template #header>
				<template v-if="detail">
					<text class="todo-detail__name">{{ detail.title }}</text>
					<text class="todo-detail__meta">{{ creatorName(detail.creatorId) }} 发起 · 截止 {{ detail.due }}</text>
					<view class="todo-detail__assign-row">
						<view class="todo-detail__assign" @tap="openAssign">
							<tn-icon name="user" size="12px" color="#12B7F5" />
							<text class="todo-detail__assign-text">
								{{
									detailAssignee
										? `${assigneeChipOf(detail)}${detailAssigneeDone ? ' · 已完成' : ''}`
										: '指派给成员'
								}}
							</text>
							<tn-icon name="right" size="10px" color="#12B7F5" />
						</view>
						<text v-if="detailNudgedAt" class="todo-detail__nudged">上次 {{ detailNudgedAt }}</text>
						<view
							v-if="detailAssignee && detail.assigneeId !== 'me' && !detailAssigneeDone"
							class="todo-detail__nudge"
							@tap.stop="nudgeAssignee"
						>
							<text class="todo-detail__nudge-text">催他</text>
						</view>
					</view>
					<view
						v-if="(detail.assigneeLog || []).length > 1"
						class="todo-detail__log"
						@tap="logOpen = !logOpen"
					>
						<text class="todo-detail__log-text">负责人{{ assignHistoryOf(detail) }}</text>
						<tn-icon
							:name="logOpen ? 'up' : 'down'"
							size="10px"
							color="#9AA0A8"
						/>
					</view>
					<view v-if="logOpen && (detail.assigneeLog || []).length > 1" class="todo-log">
						<view v-for="(row, i) in assignLogRows(detail)" :key="i" class="todo-log__row">
							<text class="todo-log__at">{{ row.at }}</text>
							<text class="todo-log__text">{{ row.text }}</text>
						</view>
					</view>
					<view class="todo-detail__progress">
						<view class="todo-detail__track">
							<view class="todo-detail__bar" :style="{ width: `${progressOf(detail)}%` }" />
						</view>
						<text class="todo-detail__pct">{{ progressOf(detail) }}%</text>
					</view>
					<view v-if="detailTrailCount" class="qq-trail-chip" @tap.stop="openDetailTrail">
						<text>已催 {{ detailTrailCount }} 人 ›</text>
					</view>
				</template>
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
			subtitle="指派后会在群里留一条系统消息，卡片也会标出负责人"
			:tabs="[]"
			active-tab=""
			:members="assignMembers"
			state-text="选择"
			:action-of="assignState"
			:action-done-of="assignDone"
			:sub-of="() => ''"
			:note="
				detailAssignee
					? `当前指派给 ${detailAssignee} · 再点一次可取消｜${assignHistoryOf(detail)}`
					: `还没指派，点一位成员即可指派${assignHistoryOf(detail) ? '｜' + assignHistoryOf(detail) : ''}`
			"
			accent="#12B7F5"
			@row-tap="pickAssignee"
			@member-action="pickAssignee"
			@close="assignOpen = false"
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
			accent="#12B7F5"
			@action="remindFromCard"
			@close="memberCard = null"
		/>

		<!-- 新建待办 -->
		<view v-if="createShow" class="todo-mask" @tap="closeCreate">
			<view class="todo-sheet" @tap.stop>
				<view class="todo-sheet__head">
					<text class="todo-sheet__title">发起群待办</text>
					<view class="todo-sheet__close" @tap="closeCreate">
						<tn-icon name="close" size="15px" color="#9AA0A8" />
					</view>
				</view>
				<text class="todo-sheet__label">待办内容</text>
				<textarea
					v-model="title"
					class="todo-sheet__input"
					maxlength="60"
					placeholder="例如：确认下周评审的最终排期"
					:adjust-position="true"
				/>
				<text class="todo-sheet__count">{{ title.length }} / 60</text>
				<text class="todo-sheet__label">截止时间</text>
				<view class="todo-sheet__dues">
					<view
						v-for="opt in dueOptions"
						:key="opt"
						class="todo-sheet__due"
						:class="{ 'todo-sheet__due--active': due === opt }"
						@tap="due = opt"
					>
						<text>{{ opt }}</text>
					</view>
				</view>
				<view class="todo-sheet__submit" @tap="saveTodo">
					<text>发布待办</text>
				</view>
				<text class="todo-sheet__tip">发布后会立刻在群里发出待办卡片，成员可直接勾选完成</text>
			</view>
		</view>
		<qq-action-menu
			:visible="!!todoAction"
			:title="todoAction ? todoAction.title : ''"
			:description="todoAction ? `${todoAction.doneCount} 人已完成 · ${todoAction.due}` : ''"
			:items="[
				{ key: 'delete', label: '删除待办', sub: '群聊卡片会同步标记为已失效', danger: true },
			]"
			@close="todoAction = null"
			@select="onTodoAction"
		/>
		<view v-if="deleteTodoTarget" class="todo-confirm-mask" @tap="closeTodoDelete">
			<view class="todo-confirm" @tap.stop>
				<text class="todo-confirm__title">删除待办</text>
				<text class="todo-confirm__sub">
					《{{ deleteTodoTarget.title }}》删除后，群聊中的待办卡片会同步标记为已失效。
				</text>
				<view class="todo-confirm__btns">
					<view class="todo-confirm__btn" @tap="closeTodoDelete">
						<text class="todo-confirm__btn-text">取消</text>
					</view>
					<view class="todo-confirm__btn todo-confirm__btn--danger" @tap="doDeleteTodo">
						<text class="todo-confirm__btn-text todo-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>
		<qq-share-tip :visible="shareTipOpen" :content="shareTipContent" @close="shareTipOpen = false" @go="goShareChat" />
	</view>
</template>

<style lang="scss" scoped>
	.todo-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: calc(28px + env(safe-area-inset-bottom));
		background-color: var(--qq-card-2);
	}

	.todo-hd {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
	}

	.todo-hero {
		position: relative;
		margin: 6px 12px 0;
		padding: 16px;
		border-radius: 16px;
		background: linear-gradient(135deg, #12b7f5 0%, #4776e6 100%);
		overflow: hidden;
	}

	.todo-hero__deco {
		position: absolute;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.todo-hero__deco--a {
		right: -28px;
		top: -42px;
		width: 120px;
		height: 120px;
	}

	.todo-hero__deco--b {
		right: 36px;
		bottom: -52px;
		width: 86px;
		height: 86px;
		background-color: rgba(255, 255, 255, 0.08);
	}

	.todo-hero__top {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
	}

	.todo-hero__eyebrow {
		display: block;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.76);
	}

	.todo-hero__title {
		display: block;
		margin-top: 6px;
		font-size: 24px;
		font-weight: 700;
		color: #ffffff;
		letter-spacing: 0.5px;
	}

	.todo-hero__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 13px;
		background-color: rgba(255, 255, 255, 0.16);
	}

	.todo-hero__stats {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		margin-top: 14px;
	}

	.todo-hero__stat {
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.88);
	}

	.todo-hero__stat--right {
		margin-left: auto;
	}

	.todo-hero__divider {
		margin: 0 6px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.55);
	}

	.todo-tabs {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 12px 12px 0;
		/* 标签多到五个时窄屏会换行，这里改成横滑、不压缩文字 */
		overflow-x: auto;
		scrollbar-width: none;

		&::-webkit-scrollbar {
			display: none;
		}
	}

	.todo-tab {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: center;
		height: 28px;
		padding: 0 12px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.todo-tab__text {
		white-space: nowrap;
	}

	.todo-tab--active {
		background-color: var(--qq-blue-light);
	}

	.todo-tab--urgent .todo-tab__text {
		color: #fa5151;
	}

	.todo-tab--urgent.todo-tab--active {
		background-color: rgba(250, 81, 81, 0.1);
	}

	.todo-tab__text {
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.todo-tab__count {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 15px;
		height: 15px;
		margin-left: 4px;
		padding: 0 4px;
		border-radius: 7.5px;
		background-color: rgba(154, 160, 168, 0.14);
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.todo-tab--active .todo-tab__count {
		background-color: rgba(18, 183, 245, 0.14);
		color: #12b7f5;
	}

	.todo-tab--urgent .todo-tab__count {
		color: #fa5151;
		background-color: rgba(250, 81, 81, 0.12);
	}

	.todo-tab--urgent.todo-tab--active .todo-tab__count {
		color: #fa5151;
	}

	.todo-tab--today .todo-tab__count {
		color: #ff8d1a;
		background-color: rgba(255, 141, 26, 0.14);
	}

	.todo-tab--today.todo-tab--active .todo-tab__count {
		color: #ff8d1a;
	}

	.todo-tab--active .todo-tab__text {
		font-weight: 600;
		color: #12b7f5;
	}

	/* 压力档激活时文字跟着档位走，别被统一蓝盖掉 */
	.todo-tab--urgent.todo-tab--active .todo-tab__text {
		color: #fa5151;
	}

	.todo-tab--today .todo-tab__text {
		color: #ff8d1a;
	}

	.todo-tab--today.todo-tab--active {
		background-color: rgba(255, 141, 26, 0.1);
	}

	.todo-tab--onlyme .todo-tab__count {
		color: #ff8f1a;
		background-color: rgba(255, 143, 26, 0.14);
	}

	.todo-tab--onlyme.todo-tab--active .todo-tab__count {
		color: #ff8f1a;
	}

	.todo-tab--onlyme .todo-tab__text {
		color: #ff8f1a;
	}

	.todo-tab--onlyme.todo-tab--active {
		background-color: rgba(255, 143, 26, 0.1);
	}

	.todo-tab--onlyme.todo-tab--active .todo-tab__text {
		color: #ff8f1a;
	}

	.todo-tab--today.todo-tab--active .todo-tab__text {
		color: #ff8d1a;
	}

	.todo-list {
		margin: 10px 12px 0;
	}

	.todo-card {
		display: flex;
		align-items: flex-start;
		margin-bottom: 9px;
		padding: 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.todo-card--done {
		opacity: 0.78;
	}

	.todo-card__check {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 22px;
		height: 22px;
		margin-top: 1px;
		border-radius: 50%;
		border: 1.5px solid var(--qq-line-strong);
		background-color: var(--qq-card);
	}

	.todo-card__check--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.todo-card__main {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.todo-card__top {
		display: flex;
		align-items: flex-start;
		gap: 6px;
	}

	.todo-card__title {
		flex: 1;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.45;
		color: var(--qq-text);
	}

	.todo-card__assign {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		height: 18px;
		padding: 0 6px;
		border-radius: 9px;
		background: rgba(18, 183, 245, 0.12);

		text {
			font-size: 10px;
			line-height: 18px;
			color: #12b7f5;
		}
	}

	.todo-card--done .todo-card__title {
		color: var(--qq-text-3);
		text-decoration: line-through;
	}

	.todo-card__more {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 22px;
		height: 22px;
	}

	.todo-card__meta {
		display: flex;
		align-items: center;
		margin-top: 8px;
	}

	.todo-card__meta-text,
	.todo-card__due,
	.todo-card__dot {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.todo-card__meta-text {
		margin-left: 5px;
	}

	.todo-card__dot {
		margin: 0 4px;
	}

	.todo-card__overdue {
		margin-left: 6px;
		padding: 0 5px;
		height: 15px;
		line-height: 15px;
		border-radius: 4px;
		font-size: 9px;
		color: rgb(250, 81, 81);
		background-color: rgba(250, 81, 81, 0.12);
	}

	.todo-card__overdue--tomorrow {
		color: rgb(64, 128, 200);
		background-color: rgba(64, 128, 200, 0.12);
	}

	.todo-card__overdue--today {
		color: rgb(255, 141, 26);
		background-color: rgba(255, 141, 26, 0.14);
	}

	.todo-card__overdue--done {
		color: rgb(50, 196, 141);
		background-color: rgba(50, 196, 141, 0.12);
	}

	.todo-card__progress-row {
		display: flex;
		align-items: center;
		margin-top: 10px;
	}

	.todo-card__track {
		position: relative;
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background-color: var(--qq-line);
		overflow: hidden;
	}

	.todo-card__bar {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		border-radius: 2px;
		background: linear-gradient(90deg, #12b7f5, #4776e6);
		transition: width 0.35s ease;
	}

	.todo-card__count {
		flex-shrink: 0;
		margin-left: 9px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	/* 只剩自己没做：这句就是按钮，点一下直接勾掉 */
	.todo-card__count--act {
		color: #ff8f1a;
		text-decoration: underline dashed;
		text-underline-offset: 3px;
		padding: 2px 0;
	}

	.todo-card__count-go {
		margin-left: 2px;
		font-size: 12px;
		color: #ff8f1a;
	}

	.todo-card__acts {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
		margin-top: 8px;
	}

	.todo-card__nudge {
		display: flex;
		align-items: center;
		gap: 3px;
		height: 24px;
		padding: 0 9px;
		border-radius: 12px;
		background-color: rgba(250, 81, 81, 0.12);
		font-size: 10px;
		font-weight: 600;
		color: #fa5151;
	}

	.todo-card__share {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 3px 8px;
		border-radius: 10px;
		background-color: var(--qq-blue-light);
		font-size: 10px;
		font-weight: 500;
		color: #12b7f5;
	}

	.todo-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 58px 24px 0;
	}

	.todo-empty__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background-color: var(--qq-card);
	}

	.todo-empty__text {
		margin-top: 14px;
		font-size: 14px;
		color: var(--qq-text-2);
	}

	.todo-empty__sub {
		margin-top: 6px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.todo-empty__btn {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 34px;
		margin-top: 18px;
		padding: 0 18px;
		border-radius: 17px;
		background-color: var(--qq-blue-light);
		color: #12b7f5;
		font-size: 12.5px;
		font-weight: 600;
	}

	.todo-footer {
		display: block;
		padding: 18px 0 6px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.todo-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 60;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.42);
	}

	.todo-sheet {
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 18px 16px calc(20px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
	}

	.todo-sheet__head {
		display: flex;
		align-items: center;
	}

	.todo-sheet__title {
		flex: 1;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.todo-sheet__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
	}

	.todo-sheet__label {
		display: block;
		margin-top: 16px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.todo-sheet__input {
		width: 100%;
		height: 78px;
		box-sizing: border-box;
		margin-top: 8px;
		padding: 11px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		line-height: 1.5;
		color: var(--qq-text);
	}

	.todo-sheet__count {
		display: block;
		margin-top: 4px;
		text-align: right;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.todo-sheet__dues {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}

	.todo-sheet__due {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 30px;
		padding: 0 11px;
		border-radius: 8px;
		background-color: var(--qq-card-2);
		font-size: 11px;
		color: var(--qq-text-2);
	}

	.todo-sheet__due--active {
		background-color: var(--qq-blue-light);
		color: #12b7f5;
		font-weight: 600;
	}

	.todo-sheet__submit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 44px;
		margin-top: 20px;
		border-radius: 12px;
		background: linear-gradient(135deg, #18c0ff 0%, #0a9ed8 100%);
		color: #ffffff;
		font-size: 15px;
		font-weight: 600;
	}

	.todo-sheet__tip {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.todo-confirm-mask {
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

	.todo-confirm {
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

	.todo-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.todo-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.todo-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.todo-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.todo-confirm__btn--danger {
		background-color: #fa5151;
	}

	.todo-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.todo-confirm__btn-text--danger {
		color: #ffffff;
	}


	.todo-detail__name {
		margin-top: 10px;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.45;
		color: var(--qq-text);
	}

	.todo-detail__meta {
		margin-top: 5px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.todo-detail__assign-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.todo-detail__nudged {
		font-size: 10px;
		line-height: 15px;
		color: var(--qq-text-3);
	}

	.todo-detail__nudge {
		display: flex;
		align-items: center;
		height: 15px;
		padding: 0 7px;
		border-radius: 8px;
		background-color: rgba(18, 183, 245, 0.12);
	}

	.todo-detail__nudge-text {
		font-size: 10px;
		line-height: 15px;
		color: #12b7f5;
	}

	.todo-detail__assign {
		display: flex;
		width: fit-content;
		align-items: center;
		gap: 4px;
		height: 24px;
		margin-top: 8px;
		padding: 0 8px;
		border-radius: 12px;
		background: rgba(18, 183, 245, 0.1);

		text {
			font-size: 10.5px;
			color: #12b7f5;
		}
	}

	.todo-detail__log {
		display: flex;
		align-items: center;
		gap: 4px;
		width: fit-content;
		margin-top: 6px;
	}

	.todo-detail__log-text {
		font-size: 10px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}

	.todo-log {
		margin-top: 6px;
		padding: 6px 8px;
		border-radius: 8px;
		background: var(--qq-card-2);
	}

	.todo-log__row {
		display: flex;
		align-items: center;
		gap: 8px;

		& + & {
			margin-top: 4px;
		}
	}

	.todo-log__at {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.todo-log__text {
		font-size: 10px;
		color: var(--qq-text-2);
	}

	.todo-detail__progress {
		display: flex;
		align-items: center;
		margin-top: 12px;
	}

	.todo-detail__track {
		position: relative;
		flex: 1;
		height: 5px;
		border-radius: 2.5px;
		background-color: var(--qq-line);
		overflow: hidden;
	}

	.todo-detail__bar {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		border-radius: 2.5px;
		background: linear-gradient(90deg, #12b7f5, #4776e6);
		transition: width 0.3s ease;
	}

	.todo-detail__pct {
		flex-shrink: 0;
		margin-left: 8px;
		font-size: 10px;
		font-weight: 600;
		color: #12b7f5;
	}

	.todo-detail__sub {
		margin-top: 6px;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	@media (max-width: 380px) {
		.todo-hero {
			margin: 6px 10px 0;
			padding: 13px;
		}

		.todo-hero__title {
			font-size: 21px;
		}

		.todo-tabs,
		.todo-list {
			margin-left: 10px;
			margin-right: 10px;
		}

		.todo-card {
			padding: 12px;
		}
	}
</style>
