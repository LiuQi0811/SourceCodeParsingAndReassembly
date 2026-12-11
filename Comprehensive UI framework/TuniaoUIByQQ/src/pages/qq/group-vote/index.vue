<script lang="ts" setup>
	import { computed, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		assignGroupVote,
		clearGroupVoteAssignee,
		closeGroupVote,
		createGroupVote,
		findConversation,
		findUser,
		groupMetaOf,
		groupRosterOf,
		groupVotesOf,
		remindVoteMembers,
		remindVotePendingCount,
		remindOneMember,
		markReminded,
		remindSummary,
		nudgeCooldownLeft,
	byTrailTime,
		shareGroupVote,
		voteGroupPoll,
		voteWaitsOnlyMe,
			findUserOrNull,
} from '@/qq/store'
	import { goChatByConversation } from '@/qq/router'
	import { dueToday, dueTomorrow, isOverdue } from '@/qq/group-due'
	import { useGroupPageGuard, useGroupReadOnly } from '@/qq/group-page-guard'
	import { useRemindTick } from '@/qq/use-remind-tick'
	import type { QQGroupVote, QQGroupVoteOption } from '@/qq/types'

	/** 投票截止也和待办共用四档：已超时红、今天橙、明天蓝 */
	const deadlineTagOf = (vote: QQGroupVote) => {
		if (vote.closed) return ''
		if (isOverdue(vote.deadline)) return 'm-late'
		if (dueToday(vote.deadline)) return 'm-today'
		if (dueTomorrow(vote.deadline)) return 'm-tomorrow'
		return ''
	}
	const deadlineTagText = (vote: QQGroupVote) => {
		const kind = deadlineTagOf(vote)
		return kind === 'm-late' ? '已超时' : kind === 'm-today' ? '今天截止' : kind === 'm-tomorrow' ? '明天截止' : ''
	}

	const convId = ref('c3')
	const remindTick = useRemindTick()
	const conv = computed(() => findConversation(convId.value))
	const votes = computed(() => groupVotesOf(convId.value))
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)
	const tab = ref<'active' | 'closed' | 'assigned' | 'late' | 'today' | 'onlyme'>('active')

	const createShow = ref(false)
	const endTarget = ref<QQGroupVote | null>(null)
	const shareTipOpen = ref(false)
	const shareTipContent = ref('现在去群聊看看这张投票卡片吗？')
	const loading = ref(true)
	const title = ref('')
	const optionTexts = ref<string[]>(['', ''])
	const deadlineOptions = ['明天 18:00', '周五 20:00', '今天 22:00']
	const deadline = ref(deadlineOptions[0])

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		// 群信息页提示条带 tab 进来，直接停在「已超时 / 今天截止」那一档
		const want = options?.tab
		if (want === 'late' || want === 'today' || want === 'closed' || want === 'assigned' || want === 'onlyme') {
			tab.value = want
		}
		if (options?.open) {
			const target = groupVotesOf(convId.value).find((v) => v.id === options.open)
			if (target) {
				openPart(target)
				// 只有显式点名「未投票」才强制停在这一档，其余交给 openPart 判断
				if (options.open === 'pending') partTab.value = 'pending'
			}
		}
		setTimeout(() => {
			loading.value = false
		}, 420)
	})

	const activeVotes = computed(() => votes.value.filter((v) => !v.closed))
	const closedVotes = computed(() => votes.value.filter((v) => v.closed))
	const assignedVotes = computed(() => votes.value.filter((v) => v.assigneeId === 'me'))
	/** 进行中的投票里已经过点的、今天截止的，各成一档压力胶囊 */
	const lateVotes = computed(() => activeVotes.value.filter((v) => isOverdue(v.deadline)))
	const todayVotes = computed(() =>
		activeVotes.value.filter((v) => !isOverdue(v.deadline) && dueToday(v.deadline))
	)
	/** 我负责、别人都投了、只剩我这一票：和群信息那枚橙标同一套判定 */
	const onlyMeVotes = computed(() =>
		activeVotes.value.filter((v) => v.assigneeId === 'me' && voteWaitsOnlyMe(v))
	)
	// 「我负责的」只有接手过投票才出现，避免空标签；超时 / 今天截止只在有货时出现
	// 和群待办同一套收放：「进行中」有货才站，全结束了就让位给「已结束」；其余 0 件不占位
	const tabs = computed(() => {
		const active = activeVotes.value.length
		const closed = closedVotes.value.length
		return [
			...(active || !closed ? [{ key: 'active', label: '进行中' }] : []),
			...(lateVotes.value.length ? [{ key: 'late', label: '已超时' }] : []),
			...(todayVotes.value.length ? [{ key: 'today', label: '今天截止' }] : []),
			...(onlyMeVotes.value.length ? [{ key: 'onlyme', label: '只差你' }] : []),
			...(closed ? [{ key: 'closed', label: '已结束' }] : []),
			...(assignedVotes.value.length ? [{ key: 'assigned', label: '我负责的' }] : []),
		]
	})

	// 当前档位被清空（比如最后一个进行中投票结束）就自动挪回一个还在的档
	// immediate：进来时就可能没有「进行中」（全结束了 / 从群信息带 tab 进来落到空档）
	// 同时盯 tab：onLoad 是晚于 setup 的现实，URL 带一个已经被清空的档（比如只差你投完了）
	// 时只 watch(tabs) 不会重算，会停在一条空列表上
	watch(
		[tabs, tab],
		() => {
			const list = tabs.value
			if (list.some((t) => t.key === tab.value)) return
			tab.value = (list[0]?.key || 'active') as typeof tab.value
		},
		{ immediate: true }
	)
	const countOf = (key: string) => {
		if (key === 'late') return lateVotes.value.length
		if (key === 'today') return todayVotes.value.length
		if (key === 'onlyme') return onlyMeVotes.value.length
		if (key === 'assigned') return assignedVotes.value.length
		return key === 'active' ? activeVotes.value.length : closedVotes.value.length
	}
	const shown = computed(() => {
		if (tab.value === 'late') return lateVotes.value
		if (tab.value === 'today') return todayVotes.value
		if (tab.value === 'onlyme') return onlyMeVotes.value
		if (tab.value === 'assigned') return assignedVotes.value
		return tab.value === 'active' ? activeVotes.value : closedVotes.value
	})

	function selectTab(key: string) {
		tab.value = key as typeof tab.value
	}

	const totalOf = (vote: QQGroupVote) => vote.options.reduce((sum, o) => sum + o.votes, 0)

	const percentOf = (vote: QQGroupVote, option: QQGroupVoteOption) => {
		const total = totalOf(vote)
		if (!total) return 0
		return Math.round((option.votes / total) * 100)
	}

	const leadingId = (vote: QQGroupVote) => {
		let best = vote.options[0]
		vote.options.forEach((o) => {
			if (o.votes > best.votes) best = o
		})
		return best?.id
	}

	const creatorName = (id: string) => (id === 'me' ? '我' : findUser(id).name)

	/** 分母与待办同口径：当前人数 + 已移出成员 */
	const baseOf = (vote: QQGroupVote) =>
		(vote.convId === convId.value ? conv.value?.members || 128 : 128) + groupMetaOf(vote.convId).removed.length

	/** 单选投票，票数即已投票人数（上限为群人数） */
	const votedCountOf = (vote: QQGroupVote) => Math.min(baseOf(vote), totalOf(vote))
	const pendingCountOf = (vote: QQGroupVote) => Math.max(0, baseOf(vote) - votedCountOf(vote))
	/** 全员投过了：票数已经追平群人数 */
	const votedAllOf = (vote: QQGroupVote) => pendingCountOf(vote) === 0
	/** 卡片行尾的参与入口：只差我时直接点我；全员投完改口；否则报还差几人 */
	const partLabelOf = (vote: QQGroupVote) =>
		// 只差我这一票时票数已经被群人数封顶，「128 / 128 · 只差你」自相矛盾，直接报人数
		voteWaitsOnlyMe(vote)
			? `${Math.max(0, baseOf(vote) - 1)} 人已投 · 只差你`
			: votedAllOf(vote)
				? `全员已投 ${votedCountOf(vote)} 人`
				: `已投 ${votedCountOf(vote)} / ${baseOf(vote)} · 还差 ${pendingCountOf(vote)} 人`

	/** 档案里的按钮：直接催这一次，催完收起档案 */
	function remindFromCard() {
		if (blocked()) return
		const card = memberCard.value
		if (!card) return
		memberCard.value = null
		remindMember({ id: card.id, name: card.name })
	}

	/** 参与情况面板 */
	const partOpen = ref(false)
	const partVote = ref<QQGroupVote | null>(null)
	/** 点名单里的某个人，看他投给了哪个选项 */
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
		const vote = partVote.value
		if (!vote) return
		const picked = vote.options.find((option) => (option.voters || []).includes(member.id))
		const reminded = vote.remindMap?.[member.id]
		const total = vote.options.reduce((sum, option) => sum + option.votes, 0)
		memberCard.value = {
			id: member.id,
			actionText: picked || member.id === 'me' || reminded ? '' : '在群里提醒他',
			name: member.name,
			avatarFrom: member.id === 'me' ? '#12B7F5' : member.avatarFrom,
			avatarTo: member.id === 'me' ? '#4776E6' : member.avatarTo,
			subtitle: vote.title,
			headline: picked ? `投给「${picked.text}」` : '未投票',
			tone: picked ? 'ok' : 'off',
			lines: [
				{ label: '所选项票数', value: picked ? `${picked.votes} 票` : '—' },
				{ label: '总票数', value: `${total} 票` },
				{ label: '催办记录', value: reminded ? `已提醒 ${reminded}` : '还没催过' },
			],
			note: '投票名单为演示数据，只覆盖名单里出现过的成员',
		}
	}
	const partTab = ref<'voted' | 'pending'>('voted')
	const roster = computed(() => groupRosterOf(convId.value))

	const voterIds = computed(() => {
		const set = new Set<string>()
		partVote.value?.options.forEach((option) => (option.voters || []).forEach((id) => set.add(id)))
		return set
	})
	const partVotedMembers = computed(() => roster.value.filter((user) => voterIds.value.has(user.id)))
	const partPendingMembers = computed(() => {
		// 名册里可能带着我（小群名册含 me），先剔掉再由 mePending 补一条「我」，
		// 否则同一份名单里会出现「我」和「江屿」两行
		const pending = roster.value.filter((user) => user.id !== 'me' && !voterIds.value.has(user.id))
		// 我还没投时把自己摆在未投票名单最前面
		const mePending = voterIds.value.has('me')
			? []
			: [{ id: 'me', name: '我', avatarFrom: '#12B7F5', avatarTo: '#4776E6' }]
		const assigneeId = partVote.value?.assigneeId
		if (!assigneeId) return [...mePending, ...pending]
		// 负责人置顶，未投票名单里先看到他
		return [
			...mePending.filter((user) => user.id === assigneeId),
			...pending.filter((user) => user.id === assigneeId),
			...mePending.filter((user) => user.id !== assigneeId),
			...pending.filter((user) => user.id !== assigneeId),
		]
	})

	/** 投票指派：候选人是「我」+ 当前名册 */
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
	const partAssignee = computed(() => {
		const vote = partVote.value
		if (!vote || !vote.assigneeId) return ''
		return vote.assigneeId === 'me' ? '我' : findUser(vote.assigneeId).name
	})
	const partAssigneeChip = computed(() => {
		const vote = partVote.value
		if (!vote || !vote.assigneeId) return ''
		return vote.assigneeId === 'me' ? '我负责' : `指派给 ${partAssignee.value}`
	})
	/** 这位负责人上次被催的时刻，与群信息卡同一个 remindMap */
	const partNudgedAt = computed(() => {
		const vote = partVote.value
		if (!vote || !vote.assigneeId) return ''
		return (vote.remindMap || {})[vote.assigneeId] || ''
	})
	const assignHistoryOf = (vote: QQGroupVote | null) => {
		const log = vote?.assigneeLog || []
		if (!log.length) return ''
		const last = log[log.length - 1]
		const who = last.userId ? (last.userId === 'me' ? '我' : findUser(last.userId).name) : ''
		return `已变更 ${log.length} 次 · 最近 ${last.at} ${last.userId ? `转给 ${who}` : '取消'}`
	}
	const assignLogRows = (vote: QQGroupVote | null) =>
		(vote?.assigneeLog || []).map((entry) => ({
			at: entry.at,
			text: entry.userId
				? `转给 ${entry.userId === 'me' ? '我' : findUser(entry.userId).name}`
				: '取消指派',
		}))
	const logOpen = ref(false)
	const partAssigneeVoted = computed(() => {
		const vote = partVote.value
		if (!vote || !vote.assigneeId) return false
		return voterIds.value.has(vote.assigneeId)
	})
	const openAssign = () => {
		if (blocked() || !partVote.value) return
		assignOpen.value = true
	}
	const pickAssignee = (member: { id: string; name: string }) => {
		if (blocked() || !partVote.value) return
		const vote = partVote.value
		if (vote.assigneeId === member.id) {
			clearAssignee()
			return
		}
		const ok = assignGroupVote(convId.value, vote.id, member.id)
		assignOpen.value = false
		uni.showToast({
			title: ok ? `已指派给 ${member.name}` : '已经指派给这位成员了',
			icon: 'none',
		})
	}
	const clearAssignee = () => {
		if (blocked() || !partVote.value) return
		const ok = clearGroupVoteAssignee(convId.value, partVote.value.id)
		assignOpen.value = false
		uni.showToast({ title: ok ? '已取消指派' : '还没有指派', icon: 'none' })
	}
	const assignState = (member: { id: string; name: string }) => {
		const vote = partVote.value
		if (!vote) return '选择'
		if (vote.assigneeId === member.id) return '已指派'
		return voterIds.value.has(member.id) ? '已投票' : '选择'
	}
	const assignDone = (member: { id: string; name: string }) => {
		const vote = partVote.value
		if (!vote) return false
		return vote.assigneeId === member.id || voterIds.value.has(member.id)
	}

	/** 未投票名单里给负责人打标 */
	function memberSub(user: { id: string }) {
		if (partTab.value === 'pending' && partVote.value?.assigneeId === user.id) return '负责人'
		// 名字已经是「我」了，副标题再写一遍是重复
		return ''
	}

	/** 票数追平后「未投票」档就没了，停在那一档会空白，回落到已投票 */
	watch(
		() => (partVote.value ? votedAllOf(partVote.value) : false),
		(all) => {
			if (all) partTab.value = 'voted'
		},
	)

	function openPart(vote: QQGroupVote) {
		partVote.value = vote
		logOpen.value = false
		// 只差我这一票时直接落「未投票」，让用户看见那个还空着的人是自己
		partTab.value = voteWaitsOnlyMe(vote) ? 'pending' : 'voted'
		partOpen.value = true
	}

	function closePart() {
		partOpen.value = false
		logOpen.value = false
	}

	/** 只有「未完成/未投票/未上传/未签到」页的行才有催办按钮 */
	function memberAction(user: { id: string }) {
		if (partTab.value !== 'pending' || user.id === 'me') return ''
		const at = partVote.value?.remindMap?.[user.id]
		if (!at) return '提醒'
		const n = partVote.value?.remindTimes?.[user.id] || 1
		return n > 1 ? `已催 ${n} 次` : `已提醒 ${at}`
	}

	/** 已经被催过的行，标签置灰 */
	function memberDone(user: { id: string }) {
		return !(partTab.value !== 'pending') && !!partVote.value?.remindMap?.[user.id]
	}


	/** 底部按钮直接说清这次能 @ 几个人：10 分钟冷却里的人不再重复 @ */
	function footerLabel() {
		if (partVote.value && votedAllOf(partVote.value)) return '全员都投过了，不用再催'
		// 只差我这一票：底下谁都不用催，该我自己去投
		if (partVote.value && voteWaitsOnlyMe(partVote.value)) return '就等你投了，别催别人'
		if (!partVote.value) return ''
		// 冷却到点后按钮人数要自己变，这里读一下 tick 让模板跟着重算
		void remindTick.value
		// 与 remindVoteMembers 同源，避免页脚说能催、点下去却说都催过了
		const rest = remindVotePendingCount(convId.value, partVote.value.id)
		if (!rest) return '这些人 10 分钟内都催过了'
		if (rest > 5) return `在群里提醒 5 人（还剩 ${rest} 人）`
		return `在群里提醒 ${rest} 人`
	}

	/** 页脚没可做的事（全员投过 / 就差我 / 剩下全在冷却）时把按钮置灰、点了也不弹提示 */
	const footerIdle = computed(() => {
		const vote = partVote.value
		if (!vote) return false
		if (votedAllOf(vote) || voteWaitsOnlyMe(vote)) return true
		void remindTick.value
		// 和 remindVoteMembers 同一套名单口径，避免页脚说能催、点下去却说都催过了
		return remindVotePendingCount(convId.value, vote.id) === 0
	})

	/** 名册之外还有多少人：只能说清总数，别再写「按模拟计数」 */
	const rosterNote = computed(() => {
		const vote = partVote.value
		if (!vote) return ''
		const rosterLen = partVotedMembers.value.length + partPendingMembers.value.length
		const off = Math.max(0, votedCountOf(vote) + pendingCountOf(vote) - rosterLen)
		return off > 0 ? `名册 ${rosterLen} 人，另有 ${off} 人只在群人数里、没有资料` : '列表按群名册展示'
	})

	/** 这张投票还能催几个人：未投票、不在 10 分钟冷却里，和 remindVoteMembers 同一套过滤 */
	const votePendingOf = (vote: QQGroupVote) => {
		void remindTick.value
		return remindVotePendingCount(convId.value, vote.id)
	}

	/** 卡片行尾「催一下」：过点或今天截止、还有人能催就出，一轮催满 5 人后变「再催 5 人」 */
	const canNudgeVote = (vote: QQGroupVote) =>
		!vote.closed &&
		!votedAllOf(vote) &&
		(isOverdue(vote.deadline) || dueToday(vote.deadline)) &&
		votePendingOf(vote) > 0

	/** 过点红、今天橙，跟卡片右上那枚截止标同一档 */
	const nudgeToneOf = (vote: QQGroupVote) => (isOverdue(vote.deadline) ? 'late' : 'today')

	/** 没催过就是「催一下」；催过还没催完，报还能催几个，别让人以为催不动了 */
	const nudgeLabelOf = (vote: QQGroupVote) => {
		const pending = votePendingOf(vote)
		const track = voteNudgeTrail(vote)
		if (pending >= 5) return track ? '再催 5 人' : '催一下'
		return pending ? `催剩下 ${pending} 人` : '催一下'
	}

	function nudgeVote(vote: QQGroupVote) {
		if (blocked()) return
		const n = remindVoteMembers(convId.value, vote.id)
		if (!n) {
			uni.showToast({ title: '未投票的成员 10 分钟内都催过了', icon: 'none' })
			return
		}
		uni.showToast({ title: `已在群里 @${n} 位未投票成员`, icon: 'none' })
	}

	/** 催过之后行尾留一条小字痕迹：催了几个人、最近一次几点 */
	const voteNudgeTrail = (vote: QQGroupVote) => {
		const map = vote.remindMap || {}
		const times = Object.keys(map).map((id) => map[id])
		if (!times.length) return null
		return { count: times.length, at: times.sort()[times.length - 1] }
	}

	/** 点痕迹铺开这张投票的催办台账，只读，不给「再催一轮」 */
	const nudgeSheet = ref<{
		sub: string
		entries: { id: string; name: string; at: string; cooling?: number }[]
		cool?: { convId: string; kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
	} | null>(null)

	function openVoteTrail(vote: QQGroupVote) {
		const map = vote.remindMap || {}
		const entries = Object.entries(map)
			.map(([id, at]) => ({
				id,
				name: id === 'me' ? '我' : findUserOrNull(id)?.name || '群成员',
				at,
				cooling: nudgeCooldownLeft(convId.value, 'vote', vote.id, id),
			}))
			.sort(byTrailTime)
		if (!entries.length) return
		nudgeSheet.value = {
			sub: `群投票 · ${vote.title}`,
			entries,
			cool: { convId: convId.value, kind: 'vote', itemId: vote.id },
		}
	}

	const remindMeta = computed(() => remindSummary(partVote.value?.remindMap, partVote.value?.remindTimes))


	/** 直接催当前负责人投票 */
	function nudgeAssignee() {
		if (blocked()) return
		const vote = partVote.value
		const id = vote?.assigneeId
		if (!vote || !id) return
		if (id === 'me') {
			uni.showToast({ title: '这个投票在你自己手上', icon: 'none' })
			return
		}
		const user = findUserOrNull(id)
		if (!user) return
		const out = remindOneMember(convId.value, id, `记得来投一票：${vote.title}`, `vote:${vote.id}`, '群投票', { kind: 'vote', itemId: vote.id })
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('vote', vote.id, id)
		uni.showToast({ title: `已在群里催 @${user.name}`, icon: 'none' })
	}

	function remindMember(user: { id: string; name: string }) {
		if (blocked()) return
		const vote = partVote.value
		if (!vote) return
		const out = remindOneMember(convId.value, user.id, `记得来投一票：${vote.title}`, `vote:${vote.id}`, '群投票', { kind: 'vote', itemId: vote.id })
		if (out === 'repeat') {
			uni.showToast({ title: '刚提醒过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('vote', vote.id, user.id)
		uni.showToast({ title: `已在群里 @${user.name}`, icon: 'none' })
	}

	function remindPendingVoters() {
		if (blocked()) return
		const vote = partVote.value
		if (!vote) return
		if (votedAllOf(vote)) {
			uni.showToast({ title: '全员都投过了', icon: 'none' })
			return
		}
		// 只差我这张票：别去催别人，直接提示我自己去投
		if (voteWaitsOnlyMe(vote)) {
			uni.showToast({ title: '就差你这一票，点选项投一下', icon: 'none' })
			return
		}
		const count = remindVoteMembers(convId.value, vote.id)
		if (!count) {
			uni.showToast({ title: partPendingMembers.value.length ? '这些成员 10 分钟内都催过了' : '没有可提醒的未投票成员', icon: 'none' })
			return
		}
		partOpen.value = false
		uni.showToast({ title: `已在群里 @${count} 位未投票成员`, icon: 'none' })
	}

	function onVote(vote: QQGroupVote, option: QQGroupVoteOption) {
		if (blocked()) return
		if (vote.closed) {
			uni.showToast({ title: '投票已结束', icon: 'none' })
			return
		}
		if (vote.myVote) {
			uni.showToast({ title: '每人只能投一票', icon: 'none' })
			return
		}
		if (voteGroupPoll(vote.id, option.id)) {
			uni.showToast({ title: '投票成功', icon: 'none' })
		}
	}

	function openCreate() {
		if (blocked()) return
		title.value = ''
		optionTexts.value = ['', '']
		deadline.value = deadlineOptions[0]
		createShow.value = true
	}

	function closeCreate() {
		createShow.value = false
	}

	function addOption() {
		if (optionTexts.value.length >= 5) {
			uni.showToast({ title: '最多 5 个选项', icon: 'none' })
			return
		}
		optionTexts.value.push('')
	}

	function removeOption(index: number) {
		if (optionTexts.value.length <= 2) return
		optionTexts.value.splice(index, 1)
	}

	function saveVote() {
		if (blocked()) return
		if (!title.value.trim()) {
			uni.showToast({ title: '请填写投票主题', icon: 'none' })
			return
		}
		if (optionTexts.value.filter((o) => o.trim()).length < 2) {
			uni.showToast({ title: '至少填写 2 个选项', icon: 'none' })
			return
		}
		createGroupVote(convId.value, title.value, optionTexts.value, deadline.value)
		createShow.value = false
		tab.value = 'active'
		uni.showToast({ title: '投票已发起到群聊', icon: 'none' })
	}

	function endVote(vote: QQGroupVote) {
		endTarget.value = vote
	}

	function confirmEndVote() {
		const vote = endTarget.value
		if (!vote) return
		endTarget.value = null
		closeGroupVote(vote.id)
		tab.value = 'closed'
		uni.showToast({ title: '投票已结束', icon: 'none' })
	}

	function shareToChat(vote: QQGroupVote) {
		if (blocked()) return
		const again = !!vote.sharedAt
		shareGroupVote(convId.value, vote.id)
		shareTipOpen.value = true
		shareTipContent.value = again ? '已经再发一次，去群聊看看卡片吧' : '投票卡片已发到群聊，去看看吗？'
	}

	function goShareChat() {
		shareTipOpen.value = false
		setTimeout(() => goChatByConversation(convId.value), 180)
	}
</script>

<template>
	<view class="qq-page vote-page">
		<qq-navbar title="群投票" bg="#F7F8FA">
			<template #right>
				<view class="vote-hd" @tap="openCreate" :class="{ 'is-ro': readOnly }">
					<tn-icon name="add" size="22px" color="tn-grey-dark" />
				</view>
			</template>
		</qq-navbar>

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<view class="vote-hero">
			<view class="vote-hero__deco vote-hero__deco--a" />
			<view class="vote-hero__deco vote-hero__deco--b" />
			<view class="vote-hero__top">
				<view>
					<text class="vote-hero__eyebrow">群投票 · {{ conv ? conv.name : '群聊' }}</text>
					<text class="vote-hero__title">{{ activeVotes.length }} 个投票进行中</text>
				</view>
				<view class="vote-hero__icon">
					<tn-icon name="comment" size="24px" color="#FFFFFF" />
				</view>
			</view>
			<view class="vote-hero__stats">
				<text class="vote-hero__stat">累计 {{ votes.length }} 个投票</text>
				<text class="vote-hero__stat vote-hero__stat--right">已结束 {{ closedVotes.length }} 个</text>
			</view>
		</view>

		<view class="vote-tabs">
			<view
				v-for="item in tabs"
				:key="item.key"
				class="vote-tab"
				:class="{
					'vote-tab--active': tab === item.key,
					'vote-tab--late': item.key === 'late',
					'vote-tab--today': item.key === 'today',
					'vote-tab--onlyme': item.key === 'onlyme',
				}"
				@tap="selectTab(item.key)"
			>
				<text class="vote-tab__text">{{ item.label }}</text>
				<text class="vote-tab__count">{{ countOf(item.key) }}</text>
			</view>
		</view>

		<qq-skeleton v-if="loading" variant="vote" :rows="2" />
		<view v-else-if="shown.length" class="vote-list">
			<view v-for="vote in shown" :key="vote.id" class="vote-card">
				<view class="vote-card__top">
					<view class="vote-card__status" :class="{ 'vote-card__status--closed': vote.closed }">
						<view class="vote-card__dot" />
						<text>{{ vote.closed ? '已结束' : '进行中' }}</text>
					</view>
					<text class="vote-card__deadline">{{ vote.closed ? '已截止' : '截止 ' + vote.deadline }}</text>
					<text
						v-if="deadlineTagOf(vote)"
						class="vote-card__deadline-tag"
						:class="`vote-card__deadline-tag--${deadlineTagOf(vote)}`"
						>{{ deadlineTagText(vote) }}</text
					>
				</view>

				<text class="vote-card__title">{{ vote.title }}</text>
				<text v-if="vote.desc" class="vote-card__desc">{{ vote.desc }}</text>

				<view class="vote-card__meta">
					<qq-avatar
						:name="creatorName(vote.creatorId)"
						:from="vote.creatorId === 'me' ? '#8E54E9' : findUser(vote.creatorId).avatarFrom"
						:to="vote.creatorId === 'me' ? '#4776E6' : findUser(vote.creatorId).avatarTo"
						:size="16"
					/>
					<text class="vote-card__meta-text">{{ creatorName(vote.creatorId) }} 发起</text>
					<text class="vote-card__sep">·</text>
					<text class="vote-card__meta-text">累计 {{ totalOf(vote) }} 票</text>
					<text v-if="vote.myVote" class="vote-card__voted">已投票</text>
					<text
						class="vote-card__part"
						:class="{
							'vote-card__part--act': voteWaitsOnlyMe(vote),
							'vote-card__part--done': !voteWaitsOnlyMe(vote) && votedAllOf(vote),
						}"
						@tap.stop="openPart(vote)"
					>
						{{ partLabelOf(vote) }} ›
					</text>
				</view>

				<view class="vote-options">
					<view
						v-for="option in vote.options"
						:key="option.id"
						class="vote-opt"
						:class="{
							'vote-opt--chosen': vote.myVote === option.id,
							'vote-opt--leading': leadingId(vote) === option.id && (vote.closed || vote.myVote),
						}"
						@tap="onVote(vote, option)"
					>
						<view class="vote-opt__bar" :style="{ width: percentOf(vote, option) + '%' }" />
						<view class="vote-opt__main">
							<text class="vote-opt__text">{{ option.text }}</text>
							<view class="vote-opt__right">
								<text v-if="leadingId(vote) === option.id && vote.closed" class="vote-opt__lead">领先</text>
								<text class="vote-opt__percent">{{ percentOf(vote, option) }}%</text>
								<tn-icon
									v-if="vote.myVote === option.id"
									name="check"
									size="15px"
									color="#12B7F5"
								/>
							</view>
						</view>
					</view>
				</view>

				<view class="vote-card__foot">
					<text class="vote-card__foot-text">
						{{ vote.closed ? '投票已结束，结果仅供查看' : '点击选项投票，每人仅限一票' }}
					</text>
					<view class="vote-card__actions">
						<view
							v-if="!vote.closed && !votedAllOf(vote) && voteNudgeTrail(vote)"
							class="vote-card__trail"
							@tap.stop="openVoteTrail(vote)"
						>
							<!-- 时间留给点开的台账，这里只报人数：「已催 8 人 · 21:05」比「再发一次 · 21:05」还长，四枚一起排会顶出卡片 -->
							<text>已催 {{ voteNudgeTrail(vote)!.count }} 人</text>
						</view>
						<view
							v-if="canNudgeVote(vote)"
							class="vote-card__nudge"
							:class="`vote-card__nudge--${nudgeToneOf(vote)}`"
							@tap.stop="nudgeVote(vote)"
						>
							<text>{{ nudgeLabelOf(vote) }}</text>
						</view>
						<view class="vote-card__share" @tap.stop="shareToChat(vote)">
							<tn-icon name="share-triangle" size="11px" color="#12B7F5" />
							<text>{{ vote.sharedAt ? `再发一次 · ${vote.sharedAt}` : '发到群聊' }}</text>
						</view>
						<view
							v-if="!vote.closed && vote.creatorId === 'me'"
							class="vote-card__end"
							@tap.stop="endVote(vote)"
						>
							<text>结束投票</text>
						</view>
					</view>
				</view>
			</view>
		</view>

		<qq-empty
			v-else
			icon="comment"
			:title="
				tab === 'active'
					? '还没有进行中的投票'
					: tab === 'closed'
						? '还没有已结束的投票'
						: tab === 'onlyme'
							? '没有只差你一票的投票'
							: '还没有你负责的投票'
			"
			sub="发起一个投票，听听大家的想法，也能在参与情况里指派负责人"
			action-text="发起投票"
			@action="openCreate"
		/>

		<text class="vote-footer">群投票为本地演示数据</text>

		<!-- 这张投票催过谁：行尾「已催 N 人」点开的只读台账 -->
		<qq-nudge-sheet
			v-if="nudgeSheet"
			:cool="nudgeSheet.cool"
			:sub="nudgeSheet.sub"
			:entries="nudgeSheet.entries"
			@close="nudgeSheet = null"
		/>

		<!-- 参与情况 -->
		<qq-roster-sheet
			:visible="partOpen"
			:title="'投票参与情况'"
			:subtitle="
				partVote
					? votedAllOf(partVote)
						? `${votedCountOf(partVote)} 人全部投过了，结果可以定了`
						: voteWaitsOnlyMe(partVote)
							? '别人都投过了，就等你这一票'
							: `已投票 ${votedCountOf(partVote)} 人 · 还差 ${pendingCountOf(partVote)} 人`
					: ''
			"
			:tabs="
				partVote && votedAllOf(partVote)
					? [{ key: 'voted', label: `已投票 ${votedCountOf(partVote)}` }]
					: [
							{ key: 'voted', label: `已投票 ${partVote ? votedCountOf(partVote) : 0}` },
							{ key: 'pending', label: `未投票 ${partVote ? pendingCountOf(partVote) : 0}` },
						]
			"
			:active-tab="partTab"
			:members="partTab === 'voted' ? partVotedMembers : partPendingMembers"
			:state-text="partTab === 'voted' ? '已投票' : '未投票'"
			:note="rosterNote"
			:empty-text="partTab === 'voted' ? '还没有成员投票' : '所有成员都已投票'"
			:footer-text="footerLabel()"
			:footer-idle="footerIdle"
			:action-of="memberAction"
			:action-done-of="memberDone"
			:sub-of="memberSub"
			:meta-text="remindMeta"
			accent="#12B7F5"
			@tab-change="partTab = $event === 'pending' ? 'pending' : 'voted'"
			@footer="remindPendingVoters"
			@member-action="remindMember"
			@row-tap="openMemberCard"
			@close="closePart"
		>
			<template #header>
				<text v-if="partVote" class="vote-part__name">{{ partVote.title }}</text>
				<view v-if="partVote" class="vote-part__assign-row">
					<view class="vote-part__assign" @tap="openAssign">
						<tn-icon name="user" size="12px" color="#12B7F5" />
						<text class="vote-part__assign-text">
							{{
								partAssignee
									? `${partAssigneeChip}${partAssigneeVoted ? ' · 已投票' : ''}`
									: '指派给成员'
							}}
						</text>
						<tn-icon name="right" size="10px" color="#12B7F5" />
					</view>
					<text v-if="partNudgedAt" class="vote-part__nudged">上次 {{ partNudgedAt }}</text>
					<view
						v-if="partAssignee && partVote.assigneeId !== 'me' && !partAssigneeVoted"
						class="vote-part__nudge"
						@tap.stop="nudgeAssignee"
					>
						<text class="vote-part__nudge-text">催他</text>
					</view>
				</view>
				<view
					v-if="partVote && (partVote.assigneeLog || []).length > 1"
					class="vote-part__log"
					@tap="logOpen = !logOpen"
				>
					<text class="vote-part__log-text">负责人{{ assignHistoryOf(partVote) }}</text>
					<tn-icon :name="logOpen ? 'up' : 'down'" size="10px" color="#9AA0A8" />
				</view>
				<view v-if="logOpen && partVote && (partVote.assigneeLog || []).length > 1" class="vote-log">
					<view v-for="(row, i) in assignLogRows(partVote)" :key="i" class="vote-log__row">
						<text class="vote-log__at">{{ row.at }}</text>
						<text class="vote-log__text">{{ row.text }}</text>
					</view>
				</view>
			</template>
		</qq-roster-sheet>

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
				partAssignee
					? `当前指派给 ${partAssignee} · 再点一次可取消｜${assignHistoryOf(partVote)}`
					: `还没指派，点一位成员即可指派${assignHistoryOf(partVote) ? '｜' + assignHistoryOf(partVote) : ''}`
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

		<!-- 发起投票 -->
		<view v-if="createShow" class="vote-mask" @tap="closeCreate">
			<view class="vote-sheet" @tap.stop>
				<view class="vote-sheet__head">
					<text class="vote-sheet__title">发起群投票</text>
					<view class="vote-sheet__close" @tap="closeCreate">
						<tn-icon name="close" size="15px" color="#9AA0A8" />
					</view>
				</view>

				<text class="vote-sheet__label">投票主题</text>
				<input
					v-model="title"
					class="vote-sheet__input"
					maxlength="40"
					placeholder="例如：下期版本优先做哪个功能？"
					confirm-type="done"
				/>

				<text class="vote-sheet__label">选项（2 ~ 5 个）</text>
				<view v-for="(opt, index) in optionTexts" :key="index" class="vote-sheet__row">
					<view class="vote-sheet__index">{{ index + 1 }}</view>
					<input
						v-model="optionTexts[index]"
						class="vote-sheet__opt"
						maxlength="30"
						:placeholder="'选项 ' + (index + 1)"
						confirm-type="done"
					/>
					<view v-if="optionTexts.length > 2" class="vote-sheet__remove" @tap="removeOption(index)">
						<tn-icon name="close-circle" size="15px" color="#C9CDD4" />
					</view>
				</view>
				<view v-if="optionTexts.length < 5" class="vote-sheet__add" @tap="addOption">
					<tn-icon name="add-circle" size="15px" color="#12B7F5" />
					<text class="vote-sheet__add-text">添加选项</text>
				</view>

				<text class="vote-sheet__label">截止时间</text>
				<view class="vote-sheet__dues">
					<view
						v-for="opt in deadlineOptions"
						:key="opt"
						class="vote-sheet__due"
						:class="{ 'vote-sheet__due--active': deadline === opt }"
						@tap="deadline = opt"
					>
						<text>{{ opt }}</text>
					</view>
				</view>

				<view class="vote-sheet__submit" @tap="saveVote">
					<text>发布投票</text>
				</view>
				<text class="vote-sheet__tip">发布后会立刻在群里发出投票卡片，票数实时同步</text>
			</view>
		</view>
		<!-- 结束投票确认：页面内面板，避免系统弹窗在切换页签后残留 -->
		<view v-if="endTarget" class="vote-end-mask" @tap="endTarget = null">
			<view class="vote-end" @tap.stop>
				<text class="vote-end__title">结束投票</text>
				<text class="vote-end__sub">确定结束「{{ endTarget.title }}」吗？结束后不能再投票。</text>
				<view class="vote-end__btns">
					<view class="vote-end__btn" @tap="endTarget = null">
						<text class="vote-end__btn-text">取消</text>
					</view>
					<view class="vote-end__btn vote-end__btn--primary" @tap="confirmEndVote">
						<text class="vote-end__btn-text vote-end__btn-text--primary">结束投票</text>
					</view>
				</view>
			</view>
		</view>
		<qq-share-tip :visible="shareTipOpen" :content="shareTipContent" @close="shareTipOpen = false" @go="goShareChat" />
	</view>
</template>

<style lang="scss" scoped>
	.vote-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: calc(28px + env(safe-area-inset-bottom));
		background-color: var(--qq-card-2);
	}

	.vote-hd {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
	}

	.vote-hero {
		position: relative;
		margin: 6px 12px 0;
		padding: 16px;
		border-radius: 16px;
		background: linear-gradient(135deg, #7b5cf0 0%, #4776e6 100%);
		overflow: hidden;
	}

	.vote-hero__deco {
		position: absolute;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.1);
	}

	.vote-hero__deco--a {
		right: -34px;
		top: -50px;
		width: 132px;
		height: 132px;
	}

	.vote-hero__deco--b {
		right: 42px;
		bottom: -58px;
		width: 92px;
		height: 92px;
	}

	.vote-hero__top {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
	}

	.vote-hero__eyebrow {
		display: block;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.72);
	}

	.vote-hero__title {
		display: block;
		margin-top: 6px;
		font-size: 23px;
		font-weight: 700;
		color: #ffffff;
		letter-spacing: 0.3px;
	}

	.vote-hero__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 13px;
		background-color: rgba(255, 255, 255, 0.15);
	}

	.vote-hero__stats {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		margin-top: 14px;
	}

	.vote-hero__stat {
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.82);
	}

	.vote-hero__stat--right {
		margin-left: auto;
	}

	.vote-tabs {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 12px 12px 0;
		overflow-x: auto;
		white-space: nowrap;
		scrollbar-width: none;
	}

	.vote-tabs::-webkit-scrollbar {
		display: none;
	}

	.vote-tab {
		display: flex;
		/* 五枚胶囊挤到 375 时会被 flex 压缩把「进行中」折成两行，这里钉住内容宽 */
		flex: none;
		align-items: center;
		height: 29px;
		padding: 0 12px;
		border-radius: 14.5px;
		white-space: nowrap;
		background-color: var(--qq-card);
	}

	.vote-tab--active {
		background-color: var(--qq-blue-light);
	}

	.vote-tab__text {
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.vote-tab--active .vote-tab__text {
		font-weight: 600;
		color: #12b7f5;
	}

	.vote-tab__count {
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

	.vote-tab--active .vote-tab__count {
		background-color: rgba(18, 183, 245, 0.14);
		color: #12b7f5;
	}

	.vote-tab--late .vote-tab__text,
	.vote-tab--late .vote-tab__count {
		color: #fa5151;
	}

	.vote-tab--late .vote-tab__count {
		background-color: rgba(250, 81, 81, 0.12);
	}

	.vote-tab--late.vote-tab--active {
		background-color: rgba(250, 81, 81, 0.1);
	}

	.vote-tab--today .vote-tab__text,
	.vote-tab--today .vote-tab__count {
		color: #ff8d1a;
	}

	.vote-tab--today .vote-tab__count {
		background-color: rgba(255, 141, 26, 0.14);
	}

	.vote-tab--today.vote-tab--active {
		background-color: rgba(255, 141, 26, 0.12);
	}

	.vote-tab--onlyme .vote-tab__text,
	.vote-tab--onlyme .vote-tab__count {
		color: #ff8f1a;
	}

	.vote-tab--onlyme .vote-tab__count {
		background-color: rgba(255, 143, 26, 0.14);
	}

	.vote-tab--onlyme.vote-tab--active {
		background-color: rgba(255, 143, 26, 0.12);
	}

	.vote-list {
		margin: 10px 12px 0;
	}

	.vote-card {
		margin-bottom: 10px;
		padding: 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.vote-card__top {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.vote-card__status {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 10px;
		font-weight: 600;
		color: #12b7f5;
	}

	.vote-card__dot {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background-color: #12b7f5;
	}

	.vote-card__status--closed {
		color: var(--qq-text-3);
	}

	.vote-card__status--closed .vote-card__dot {
		background-color: var(--qq-text-4);
	}

	.vote-card__deadline {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.vote-card__deadline-tag {
		margin-left: 6px;
		padding: 0 5px;
		height: 15px;
		line-height: 15px;
		border-radius: 4px;
		font-size: 9px;
	}

	.vote-card__deadline-tag--m-late {
		color: rgb(250, 81, 81);
		background-color: rgba(250, 81, 81, 0.12);
	}

	.vote-card__deadline-tag--m-today {
		color: rgb(255, 141, 26);
		background-color: rgba(255, 141, 26, 0.14);
	}

	.vote-card__deadline-tag--m-tomorrow {
		color: rgb(64, 128, 200);
		background-color: rgba(64, 128, 200, 0.12);
	}

	.vote-card__title {
		display: block;
		margin-top: 8px;
		font-size: 15px;
		font-weight: 600;
		line-height: 1.45;
		color: var(--qq-text);
	}

	.vote-card__desc {
		display: block;
		margin-top: 4px;
		font-size: 11px;
		line-height: 1.5;
		color: var(--qq-text-3);
	}

	.vote-card__meta {
		display: flex;
		align-items: center;
		margin-top: 10px;
	}

	.vote-card__meta-text,
	.vote-card__sep {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.vote-card__sep {
		margin: 0 4px;
	}

	.vote-card__voted {
		margin-left: auto;
		padding: 1px 6px;
		border-radius: 4px;
		background-color: var(--qq-blue-light);
		font-size: 9.5px;
		color: #12b7f5;
	}

	.vote-options {
		margin-top: 11px;
	}

	.vote-opt {
		position: relative;
		margin-bottom: 7px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
		overflow: hidden;
	}

	.vote-opt__bar {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		border-radius: 9px;
		background-color: rgba(18, 183, 245, 0.13);
		transition: width 0.4s ease;
	}

	.vote-opt--chosen {
		outline: 1px solid rgba(18, 183, 245, 0.6);
	}

	.vote-opt--chosen .vote-opt__bar {
		background-color: rgba(18, 183, 245, 0.2);
	}

	.vote-opt__main {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		height: 38px;
		padding: 0 12px;
	}

	.vote-opt__text {
		flex: 1;
		min-width: 0;
		font-size: 12.5px;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.vote-opt--chosen .vote-opt__text {
		font-weight: 600;
		color: #12b7f5;
	}

	.vote-opt__right {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		margin-left: 8px;
	}

	.vote-opt__percent {
		font-size: 10.5px;
		color: var(--qq-text-2);
	}

	.vote-opt__lead {
		margin-right: 5px;
		padding: 0 4px;
		border-radius: 3px;
		background-color: rgba(255, 159, 28, 0.12);
		font-size: 9px;
		color: #ff9f1c;
	}

	.vote-opt__right .tn-icon {
		margin-left: 5px;
	}

	.vote-card__foot {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		row-gap: 6px;
		margin-top: 10px;
	}

	.vote-card__foot-text {
		/* 窄屏下右侧三枚按钮会把这句话压成省略号，改成允许折行：宁可多一行也不截断 */
		flex: 1 1 auto;
		min-width: 0;
		white-space: normal;
		line-height: 1.5;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.vote-card__actions {
		display: flex;
		align-items: center;
		/* 「再发一次 · 21:05」比「发到群聊」宽 38px，四枚一起排会顶出卡片右边，所以自己也要能折行 */
		justify-content: flex-end;
		flex-shrink: 0;
		flex-wrap: wrap;
		max-width: 100%;
		min-width: 0;
		gap: 6px;
		/* 胶囊里的字不折行：「再催 5 人」被压成两行比按钮换行还难看 */
		white-space: nowrap;
		/* auto 而不是 8px：一行放不下换到下一行时，整组仍贴右边，不会孤零零缩在行首 */
		margin-left: auto;
	}

	.vote-card__share {
		display: flex;
		align-items: center;
		gap: 3px;
		height: 24px;
		padding: 0 8px;
		border-radius: 12px;
		background-color: var(--qq-blue-light);
		font-size: 10px;
		font-weight: 500;
		color: #12b7f5;
	}

	.vote-card__nudge {
		display: flex;
		align-items: center;
		height: 24px;
		padding: 0 9px;
		border-radius: 12px;
		font-size: 10px;
		font-weight: 600;
	}

	.vote-card__nudge--late {
		background-color: rgba(250, 81, 81, 0.12);
		color: #fa5151;
	}

	.vote-card__nudge--today {
		background-color: rgba(255, 141, 26, 0.12);
		color: #ff8d1a;
	}

	.vote-card__trail {
		display: flex;
		align-items: center;
		height: 24px;
		padding: 0 9px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.vote-card__end {
		display: flex;
		align-items: center;
		height: 24px;
		padding: 0 9px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 10.5px;
		color: var(--qq-red);
	}

	.vote-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 58px 24px 0;
	}

	.vote-empty__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background-color: var(--qq-card);
	}

	.vote-empty__text {
		margin-top: 14px;
		font-size: 14px;
		color: var(--qq-text-2);
	}

	.vote-empty__sub {
		margin-top: 6px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.vote-empty__btn {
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

	.vote-footer {
		display: block;
		padding: 18px 0 6px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.vote-mask {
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

	.vote-sheet {
		width: 100%;
		max-width: 430px;
		max-height: 84vh;
		box-sizing: border-box;
		padding: 18px 16px calc(20px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		overflow-y: auto;
	}

	.vote-sheet__head {
		display: flex;
		align-items: center;
	}

	.vote-sheet__title {
		flex: 1;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.vote-sheet__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
	}

	.vote-sheet__label {
		display: block;
		margin-top: 15px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.vote-sheet__input {
		width: 100%;
		height: 40px;
		box-sizing: border-box;
		margin-top: 8px;
		padding: 0 11px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		color: var(--qq-text);
	}

	.vote-sheet__row {
		display: flex;
		align-items: center;
		margin-top: 8px;
	}

	.vote-sheet__index {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		margin-right: 8px;
		border-radius: 50%;
		background-color: var(--qq-blue-light);
		font-size: 10.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.vote-sheet__opt {
		flex: 1;
		height: 38px;
		box-sizing: border-box;
		padding: 0 11px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.vote-sheet__remove {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin-left: 6px;
	}

	.vote-sheet__add {
		display: flex;
		align-items: center;
		gap: 5px;
		margin-top: 9px;
		padding-left: 30px;
	}

	.vote-sheet__add-text {
		font-size: 11.5px;
		color: #12b7f5;
	}

	.vote-sheet__dues {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}

	.vote-sheet__due {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 30px;
		padding: 0 10px;
		border-radius: 8px;
		background-color: var(--qq-card-2);
		font-size: 11px;
		color: var(--qq-text-2);
	}

	.vote-sheet__due--active {
		background-color: var(--qq-blue-light);
		color: #12b7f5;
		font-weight: 600;
	}

	.vote-sheet__submit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 44px;
		margin-top: 20px;
		border-radius: 12px;
		background: linear-gradient(135deg, #7b5cf0 0%, #4776e6 100%);
		color: #ffffff;
		font-size: 15px;
		font-weight: 600;
	}

	.vote-sheet__tip {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.vote-end-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 70;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 24px;
		background-color: rgba(0, 0, 0, 0.42);
	}

	.vote-end {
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

	.vote-end__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.vote-end__sub {
		margin-top: 10px;
		font-size: 13px;
		line-height: 1.6;
		color: var(--qq-text-3);
	}

	.vote-end__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.vote-end__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.vote-end__btn--primary {
		background-color: #7b5cf0;
	}

	.vote-end__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.vote-end__btn-text--primary {
		color: #ffffff;
	}


	.vote-card__part {
		margin-left: auto;
		font-size: 10px;
		color: #12b7f5;
	}

	.vote-card__part--done {
		color: #32c48d;
	}

	/* 只差我这一票：蓝的「还差 N 人」换成橙的行动提示 */
	.vote-card__part--act {
		color: #ff8f1a;
	}

	.vote-part__name {
		margin-top: 10px;
		font-size: 14px;
		font-weight: 500;
		line-height: 1.45;
		color: var(--qq-text);
	}

	.vote-part__log {
		display: flex;
		align-items: center;
		gap: 4px;
		width: fit-content;
		margin-top: 6px;
	}

	.vote-part__log-text {
		font-size: 10px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}

	.vote-log {
		margin-top: 6px;
		padding: 6px 8px;
		border-radius: 8px;
		background: var(--qq-card-2);
	}

	.vote-log__row {
		display: flex;
		align-items: center;
		gap: 8px;

		& + & {
			margin-top: 4px;
		}
	}

	.vote-log__at {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.vote-log__text {
		font-size: 10px;
		color: var(--qq-text-2);
	}

	.vote-part__assign-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.vote-part__nudged {
		font-size: 10px;
		line-height: 15px;
		color: var(--qq-text-3);
	}

	.vote-part__nudge {
		display: flex;
		align-items: center;
		height: 15px;
		padding: 0 7px;
		border-radius: 8px;
		background-color: rgba(18, 183, 245, 0.12);
	}

	.vote-part__nudge-text {
		font-size: 10px;
		line-height: 15px;
		color: #12b7f5;
	}

	.vote-part__assign {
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

	@media (max-width: 380px) {
		.vote-hero {
			margin: 6px 10px 0;
			padding: 13px;
		}

		.vote-hero__title {
			font-size: 20px;
		}

		.vote-tabs,
		.vote-list {
			margin-left: 10px;
			margin-right: 10px;
		}

		.vote-card {
			padding: 13px 12px;
		}

		.vote-opt {
			min-height: 42px;
			padding: 8px 10px;
		}
	}
</style>
