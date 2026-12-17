<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import { useRemindTick } from '@/qq/use-remind-tick'
	import {
		findConversation,
		findUserOrNull,
		groupAlbumsOf,
		groupCheckinOf,
		groupCheckinTodayCount,
		groupFilesOf,
		groupAdminIdsOf,
		groupMetaOf,
		groupOwnerOf,
		groupRosterOf,
		groupTodosOf,
		groupUrgentNudgeCount,
		groupVotesOf,
		leaveGroup,
		markReminded,
		noticeUnreadMemberIds,
		remindNoticeMembers,
		nudgeTrailEntries,
		nudgeCooldownLeft,
		byTrailTime,
		qqStore,
		remindOneMember,
		remindTodoPendingCount,
		remindTodoMembers,
		remindAlbumPendingCount,
		nudgeToastText,
		nudgeActText,
		remindCheckinPendingCount,
		remindCheckinMembers,
		albumAllUploaded,
		albumWaitsOnlyMe,
		todoWaitsOnlyMe,
		voteWaitsOnlyMe,
		checkinWaitsOnlyMe,
		todoAllDone,
		removeConversation,
	} from '@/qq/store'
	import {
		TAB_PATHS,
		goChatHistory,
		goGroupAlbum,
		goGroupCheckin,
		goGroupFiles,
		goGroupManage,
		goGroupTodo,
		goGroupVote,
		goMembers,
		goMyGroupTasks,
		goNotice,
		goUserDetail,
	} from '@/qq/router'
	import { useGroupPageGuard } from '@/qq/group-page-guard'
	import { useRejoinConfirm } from '@/qq/use-rejoin-confirm'
	import type { QQGroupVote } from '@/qq/types'
	import { dueDate, dueToday, isOverdue } from '@/qq/group-due'

	const convId = ref('')
	/** 冷却会自己过期：每 20 秒推一次，行尾红点/「催他」跟着时间回正 */
	const remindTick = useRemindTick()
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const quitOpen = ref(false)

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
	})

	const conv = computed(() => findConversation(convId.value))
	const meta = computed(() => groupMetaOf(convId.value))

	const ownerId = computed(() => groupOwnerOf(convId.value))
	const adminIds = computed(() => groupAdminIdsOf(convId.value))

	// 名单口径统一由 groupRosterOf 提供：c5 用真实群成员，c3 用全量已知用户，均过滤已移出成员
	// 展示顺序和 QQ 一致：群主在第一个，接着管理员，再轮到普通成员
	const members = computed(() => {
		const all = groupRosterOf(convId.value).filter((user) => user.id !== 'me')
		const owner = all.filter((user) => user.id === ownerId.value)
		const admins = all.filter((user) => user.id !== ownerId.value && adminIds.value.includes(user.id))
		const others = all.filter((user) => user.id !== ownerId.value && !adminIds.value.includes(user.id))
		return [...owner, ...admins, ...others].slice(0, 8)
	})

	/** 头像角标：群主一个金色「主」，管理员一个蓝色「管」 */
	function badgeOf(id: string) {
		if (id === ownerId.value) return '主'
		if (adminIds.value.includes(id)) return '管'
		return ''
	}

	const memberTotal = computed(() => conv.value?.members || members.value.length + 1)

	const notice = computed(() => conv.value?.notice || '暂无群公告')

	/** 公告作者与时间，编辑过就显示本人 */
	const noticeMeta = computed(() => {
		if (conv.value?.noticeOwner === 'me') return '江屿 · ' + (conv.value?.noticeUpdatedAt || '刚刚')
		const ownerName = findUserOrNull(groupOwnerOf(convId.value))?.name || '林嘉禾'
		const author = convId.value === 'c5' ? '许嘉树 · 管理员' : `${ownerName} · 群主`
		return `${author} · 今天 09:30`
	})

	/** 公告已读进度：直接统计公告的已读集合（已移出的成员不再计入），和公告页同一份数 */
	const noticeVersion = computed(() => conv.value?.noticeVersion || 0)
	const noticeReadCount = computed(() => {
		const total = conv.value?.members || 0
		const removed = groupMetaOf(convId.value).removed
		const read = (conv.value?.noticeReadIds || []).filter((id) => !removed.includes(id)).length
		return Math.min(total, read)
	})
	const noticeReadPercent = computed(() => {
		const total = conv.value?.members || 0
		if (!total) return 0
		return Math.round((noticeReadCount.value / total) * 100)
	})
	const noticeUnreadCount = computed(() => Math.max(0, (conv.value?.members || 0) - noticeReadCount.value))
	/** 我还没确认已读吗：卡头要把「你」和「未读的人」分开说，页脚能催 31 人才对得上 */
	const noticeMinePending = computed(() => !(conv.value?.noticeReadIds || []).includes('me'))
	/**
	 * 我是发布人时，卡上那句「你还没看」就是错的——我自己不用向自己确认已读。
	 * 换成中性的「你发的」，橙色标签只留给「我是被通知的人、还没点」。
	 */
	const noticeMineLabel = computed(() => {
		if (conv.value?.noticeOwner === 'me') return '你发的'
		return noticeMinePending.value ? '你还没看' : ''
	})

	/** 未读里除我之外的人数：这才是「能催几个」的口径 */
	const noticeUnreadOthers = computed(() => Math.max(0, noticeUnreadCount.value - (noticeMinePending.value ? 1 : 0)))
	const noticeReminded = computed(
		() => conv.value?.noticeRemindVersion === noticeVersion.value && !!conv.value?.noticeRemindAt
	)
	/** 只催过一部分人（在公告行或「我负责的事」里一次 @ 几个）：卡片不能一直说「尚未提醒全体」 */
	const noticePartReminded = computed(() => Object.keys(conv.value?.noticeRemindMap || {}).length)
	/** 催过的人里最近那次时刻，卡片直接报「最近 HH:mm」：比的是真实时刻，不是字符串 */
	const noticePartAt = computed(() => {
		const map = conv.value?.noticeRemindMap || {}
		const latest = Object.entries(map)
			.map(([id, at]) => ({ id, at }))
			.sort(byTrailTime)[0]
		return latest?.at || ''
	})

	const files = computed(() => groupFilesOf(convId.value).slice(0, 3))

	const todoPending = computed(() => groupTodosOf(convId.value).filter((t) => !t.joined).length)
	const todoLate = computed(() => groupUrgentNudgeCount(convId.value))
	const todoToday = computed(
		() =>
			groupTodosOf(convId.value).filter(
				(t) => !todoAllDone(t) && !t.joined && !isOverdue(t.due) && dueToday(t.due)
			).length
	)
	/** 待办里只差我一件的条数：顶部胶囊先用这个口径，再轮到「今天截止」 */
	const todoOnlyMe = computed(
		() => groupTodosOf(convId.value).filter((t) => t.assigneeId === 'me' && todoWaitsOnlyMe(t)).length
	)
	/** 投票里只差我一票的个数：和待办同一套优先级，先于「今天截止」 */
	const voteOnlyMe = computed(
		() =>
			groupVotesOf(convId.value).filter((v) => !v.closed && v.assigneeId === 'me' && voteWaitsOnlyMe(v))
				.length
	)
	/** 顶部汇总条：同一套口径里真正需要动手的几件事（待办 / 投票 / 相册 / 签到），最多四条，放不下可横滑 */
	type AlertChip = { key: string; kind: 'late' | 'today' | 'onlyme'; text: string; go: () => void }
	const alertChips = computed<AlertChip[]>(() => {
		if (conv.value?.left) return []
		const chips: AlertChip[] = []
		if (todoLate.value) {
			chips.push({
				key: 'todo-late',
				kind: 'late',
				text: `待办 ${todoLate.value} 项超时`,
				go: () => goGroupTodo(convId.value, 'urgent')
			})
		} else if (todoOnlyMe.value) {
			// 别人都勾了、只剩我这一件：说「只差你」比说「今天截止」更该动手
			chips.push({
				key: 'todo-onlyme',
				kind: 'onlyme',
				text: `待办 ${todoOnlyMe.value} 项只差你`,
				go: () => goGroupTodo(convId.value, 'onlyme')
			})
		} else if (todoToday.value) {
			chips.push({
				key: 'todo-today',
				kind: 'today',
				text: `待办 ${todoToday.value} 项今天截止`,
				go: () => goGroupTodo(convId.value, 'today')
			})
		}
		if (voteLate.value) {
			chips.push({
				key: 'vote-late',
				kind: 'late',
				text: `投票 ${voteLate.value} 个过点`,
				go: () => goGroupVote(convId.value, 'late')
			})
		} else if (voteOnlyMe.value) {
			chips.push({
				key: 'vote-onlyme',
				kind: 'onlyme',
				text: `投票 ${voteOnlyMe.value} 个只差你`,
				go: () => goGroupVote(convId.value, 'onlyme')
			})
		} else if (voteToday.value) {
			chips.push({
				key: 'vote-today',
				kind: 'today',
				text: `投票 ${voteToday.value} 个今天截止`,
				go: () => goGroupVote(convId.value, 'today')
			})
		}
		// 相册也进汇总：和格子同一口径，过点优先、其次只差我这一张，最后才是今天截止
		if (albumLate.value) {
			chips.push({
				key: 'album-late',
				kind: 'late',
				text: `相册 ${albumLate.value} 本过点`,
				go: () => goGroupAlbum(convId.value, 'late')
			})
		} else if (albumOnlyMe.value) {
			chips.push({
				key: 'album-onlyme',
				kind: 'onlyme',
				text: `相册 ${albumOnlyMe.value} 本只差你`,
				go: () => goGroupAlbum(convId.value, 'onlyme')
			})
		} else if (albumToday.value) {
			chips.push({
				key: 'album-today',
				kind: 'today',
				text: `相册 ${albumToday.value} 本今天截止`,
				go: () => goGroupAlbum(convId.value, 'today')
			})
		}
		// 签到没有筛选档可跳，但口径要跟另外三条线一致：只剩我一个人没签时，直接说「只差你签」
		if (!checkin.value.checked) {
			chips.push({
				key: 'checkin',
				kind: onlyMeKinds.value.checkin ? 'onlyme' : 'today',
				text: onlyMeKinds.value.checkin ? '今天只差你签' : '今天还没签',
				go: onCheckin
			})
		}
		// 四条线各自判断完再统一排队：红（过点）永远最左，其次橙（只差你），最后今天截止，
		// 免得「待办只差你」挡在「相册过点」前面，看页头还得自己找哪枚最急
		const order: Record<AlertChip['kind'], number> = { late: 0, onlyme: 1, today: 2 }
		return chips.sort((a, b) => order[a.kind] - order[b.kind])
	})	/** 和群投票格子一个口径：过点优先于今天，都没有才报总数 */
	const todoAlert = computed<'late' | 'today' | ''>(() =>
		todoLate.value ? 'late' : todoToday.value ? 'today' : ''
	)
	/** 四条线各自「只差我」的件数：卡头加总，群互动格子各报各的 */
	const onlyMeKinds = computed(() => ({
		todo: groupTodosOf(convId.value).filter(
			(t) => t.assigneeId === 'me' && !t.joined && todoWaitsOnlyMe(t)
		).length,
		vote: groupVotesOf(convId.value).filter(
			(v) => !v.closed && v.assigneeId === 'me' && voteWaitsOnlyMe(v)
		).length,
		album: groupAlbumsOf(convId.value).filter((a) => a.assigneeId === 'me' && albumWaitsOnlyMe(a)).length,
		checkin:
			groupCheckinOf(convId.value).assigneeId === 'me' && checkinWaitsOnlyMe(convId.value) ? 1 : 0,
	}))

	const todoSub = computed(() => {
		// 只差你排在压力标前面：「今天截止」那枚胶囊页头已经有了，格子里更值得说「收尾只需你」
		if (onlyMeKinds.value.todo) return `只差你 ${onlyMeKinds.value.todo} 项`
		if (todoAlert.value === 'late') return `${todoLate.value} 项已超时`
		if (todoAlert.value === 'today') return `${todoToday.value} 项今天截止`
		return `${todoPending.value} 项待完成`
	})
	const voteActive = computed(() => groupVotesOf(convId.value).filter((v) => !v.closed).length)
	const activeVotes = computed(() => groupVotesOf(convId.value).filter((v) => !v.closed))
	const voteLate = computed(() => activeVotes.value.filter((v) => isOverdue(v.deadline)).length)
	const voteToday = computed(
		() => activeVotes.value.filter((v) => !isOverdue(v.deadline) && dueToday(v.deadline)).length
	)
	/** 群互动格子只有一行位置：还没关掉的投票里，先说过点的，再说今天截止的，都没有才报总数 */
	const voteAlert = computed<'late' | 'today' | ''>(() =>
		voteLate.value ? 'late' : voteToday.value ? 'today' : ''
	)
	const voteSub = computed(() => {
		if (onlyMeKinds.value.vote) return '只差你这一票'
		if (voteAlert.value === 'late') return `${voteLate.value} 个已超时`
		if (voteAlert.value === 'today') return `${voteToday.value} 个今天截止`
		return `${voteActive.value} 个进行中`
	})
	const albumCount = computed(() => groupAlbumsOf(convId.value).length)
	const albumPhotos = computed(() => groupAlbumsOf(convId.value).reduce((n, a) => n + a.photos.length, 0))
	/** 相册也有了截止文案，格子跟着待办/投票一起说压力：过点优先，其次今天 */
	// 全员传完 / 全员勾完的件已经收尾，不再占「过点 / 今天截止」的名额
	const albumLate = computed(
		() =>
			groupAlbumsOf(convId.value).filter(
				(a) => !!a.due && isOverdue(a.due) && !albumAllUploaded(a)
			).length
	)
	/** 相册里只差我一张的：页头胶囊先于「今天截止」说这件事 */
	const albumOnlyMe = computed(
		() => groupAlbumsOf(convId.value).filter((a) => a.assigneeId === 'me' && albumWaitsOnlyMe(a)).length
	)
	const albumToday = computed(
		() =>
			groupAlbumsOf(convId.value).filter(
				(a) => !!a.due && !isOverdue(a.due) && dueToday(a.due) && !albumAllUploaded(a)
			).length
	)
	const albumAlert = computed<'late' | 'today' | ''>(() =>
		albumLate.value ? 'late' : albumToday.value ? 'today' : ''
	)
	const albumSub = computed(() => {
		if (onlyMeKinds.value.album) return '只差你这一张'
		if (albumAlert.value === 'late') return `${albumLate.value} 本已超时`
		if (albumAlert.value === 'today') return `${albumToday.value} 本今天截止`
		return `${albumCount.value} 本 · ${albumPhotos.value} 张`
	})
	const checkedToday = computed(() => groupCheckinTodayCount(convId.value))
	const checkin = computed(() => groupCheckinOf(convId.value))
	/** 今天还没签就把格子染成「今天」档的橙，签完回到人数 */
	const checkinSub = computed(() => {
		if (checkin.value.checked) return `今日 ${checkedToday.value} 人已签`
		if (onlyMeKinds.value.checkin) return '只差你一个'
		return '今天还没签'
	})

	/** 一行里只有一件、且负责人不是自己时，才在行尾给一个直接催办的口子 */
	type OwnerNudge = {
		userId: string
		sentence: string
		topic: string
		label: string
		/** 这条要催的事叫什么，卡头浅蓝条直接点名 */
		title: string
		remind: { kind: 'todo' | 'vote' | 'album' | 'checkin'; itemId?: string }
		markId: string
		/** 按钮文字：一条线只有一件事时用默认「催他」，多件事时点名「催这场」 */
		short?: string
		/** 这次要催的「这件事 + 这个人」一次都没催过：卡头浅蓝条据此点名 */
		fresh?: boolean
	}
	type OwnerRow = {
		key: string
		label: string
		names: string
		mine: boolean
		go: () => void
		nudge?: OwnerNudge
		/** 这条线刚催过负责人时记下的时刻，行尾顺手回显 */
		nudgedAt?: string
		/** 同一个人被催过几次：超过一次时行尾报「已催 N 次」，不再只报时刻 */
		nudgedTimes?: number
		/** 这条线上被催过的人数：催的不是负责人（只催了其他成员）时，行尾也得有入口 */
		nudgedCount?: number
		/** 整条线全都躺在冷却里、这一轮没人可催：卡头据此报「刚催过 N 分钟」 */
		coolLeft?: number
		/** 这条线的负责人：冷却判定要按「这件事 + 这个人」查同一张表 */
		ownerId?: string
		/** 这条线对应那件事的催办台账（整件事催过谁），点行尾时刻铺开看 */
		trail?: {
			map?: Record<string, string>
			title: string
			/** 这件事的活动类型与 id：台账行内据此查 10 分钟冷却 */
			cool?: { kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
			/** 每人被催过几次：台账行内点「第 N 轮」，和「我负责的事」行尾「· N 轮」对齐 */
			times?: Record<string, number>
		}
		/** 这行不是「催某个人」而是「催一批人」：公告催未确认、签到催未打卡、我负责的待办催未完成 */
		bulk?: 'notice' | 'checkin' | 'todo'
		/** 批量催的时候要带上「哪件事」：待办按条催，得知道是哪一条 */
		bulkId?: string
		/** 行尾一句灰字：签到这种没有单一负责人的线，报「还差 N 人」比报名字有用 */
		extra?: string
		/** 批量催的线还有几个人没催：卡头浅蓝条和行尾灰字吃同一个数 */
		pending?: number
		/** 行尾按钮的文案：没有单一负责人时也得说清点下去会发生什么 */
		nudgeText?: string
		/** 只有一件事、已过截止、又还没催过：行首点个红点并置顶 */
		urgent?: boolean
		/** 没人逾期，但有今天到点的事：橙点，比红点轻一档 */
		soon?: boolean
	}

	/** 同类事项全在冷却里时，整条线最短的那段剩余分钟；还有一场没催就给 0 */
	function minCoolingLeft(rows: { id: string; assigneeId?: string }[], kind: 'todo' | 'vote' | 'album'): number {
		let min = 0
		for (const r of rows) {
			if (!r.assigneeId || r.assigneeId === 'me') continue
			const left = nudgeCooldownLeft(convId.value, kind, r.id, r.assigneeId)
			if (left > 0 && (!min || left < min)) min = left
		}
		return min
	}

	/**
	 * 同一类事有好几件时挑一件来催：只挑有负责人、不是我、当前不在冷却里的，
	 * 按截止时间从近到远——最紧急的那件先催，催完进了冷却，下一次自然会轮到下一件。
	 */
	function pickNudgeTarget<Row extends { id: string; assigneeId?: string }>(
		rows: Row[],
		kind: 'todo' | 'vote' | 'album',
		dueOf: (row: Row) => string | undefined
	): Row | null {
		const cands = rows.filter(
			(r) =>
				!!r.assigneeId &&
				r.assigneeId !== 'me' &&
				nudgeCooldownLeft(convId.value, kind, r.id, r.assigneeId) === 0
		)
		if (!cands.length) return null
		return cands.sort((a, b) => {
			const x = dueDate(dueOf(a) || '')?.getTime() ?? Number.MAX_SAFE_INTEGER
			const y = dueDate(dueOf(b) || '')?.getTime() ?? Number.MAX_SAFE_INTEGER
			return x - y
		})[0]
	}

	/**
	 * 同类事项不止一件事时，台账合成一条：同一个人只留最近那次，行尾只报人数。
	 * 只有一件事时仍按单件事走，蓝标照旧按「这件事 + 这个人」查冷却。
	 */
	function mergeTrailOf(
		rows: { id: string; title: string; remindMap?: Record<string, string>; remindTimes?: Record<string, number> }[],
		kind: 'todo' | 'vote' | 'album'
	): OwnerRow['trail'] {
		const withMap = rows.filter((r) => r.remindMap && Object.keys(r.remindMap).length)
		if (!withMap.length) return undefined
		if (rows.length === 1) {
			const one = withMap[0]
			return {
				map: one.remindMap!,
				title: one.title,
				cool: { kind, itemId: one.id },
				times: one.remindTimes,
			}
		}
		const entries = withMap.flatMap((r) => Object.entries(r.remindMap!).map(([id, at]) => ({ id, at })))
		entries.sort(byTrailTime)
		const map: Record<string, string> = {}
		for (const e of entries) if (!map[e.id]) map[e.id] = e.at
		// 合成一条时人的轮次取各件事里的最大值：台账「第 N 轮」说的是这个人被催得最狠的那一次
		const times: Record<string, number> = {}
		withMap.forEach((r) => {
			Object.entries(r.remindTimes || {}).forEach(([id, n]) => {
				if (n > (times[id] || 0)) times[id] = n
			})
		})
		// 量词跟着线走：待办论「条」、相册论「本」、投票论「场」
		const unit = kind === 'todo' ? '条' : kind === 'album' ? '本' : '场'
		return { map, times, title: `共 ${rows.length} ${unit}` }
	}

	/** 四条活动线里各自指派了谁：给群信息页一张汇总卡 */
	const owners = computed(() => {
		// 读一滴 tick：冷却过期的瞬间，红点和「催他」要自己回来，不能等用户手动刷新
		void remindTick.value
		const nameOf = (id: string) => (id === 'me' ? '我' : findUserOrNull(id)?.name || '')
		const rows: OwnerRow[] = []
		const todos = groupTodosOf(convId.value).filter((t) => t.assigneeId && !t.joined)
		if (todos.length) {
			const names = [...new Set(todos.map((t) => nameOf(t.assigneeId!)))]
			const single = todos.length === 1 ? todos[0] : null
			// 别人手上逾期、又还没人催过的，才算这张卡要动手的急件；自己逾期该自己去做
			// 判「该不该动手」看的是 10 分钟冷却而不是有没有催过：催完红点先灭，人被晾 10 分钟就再亮回来
			const urgentTodo = todos.find(
				(t) =>
					t.assigneeId !== 'me' &&
					isOverdue(t.due) &&
					nudgeCooldownLeft(convId.value, 'todo', t.id, t.assigneeId!) === 0
			)
			// 行尾「催他」优先催急件；没有急件就按截止从近到远挑一条没在冷却里的（多件时轮流催）
			const target = urgentTodo || pickNudgeTarget(todos, 'todo', (t) => t.due)
			const todoUrgent = !!urgentTodo
			// 没有急件时，看有没有今天就要到点的
			const todoSoon = !todoUrgent && todos.some((t) => !isOverdue(t.due) && dueToday(t.due))
			// 多件待办也把台账合成一条，行尾只报人数；只有一件时照旧带 cooldown 那块
			const todoTrail = mergeTrailOf(
				todos.map((t) => ({ id: t.id, title: t.title, remindMap: t.remindMap, remindTimes: t.remindTimes })),
				'todo'
			)
			// 刚催完急件后按钮会消失，但行尾的「已催 HH:MM」要留着，否则催没催过就看不出来了
			const lateNudged = todos.find((t) => isOverdue(t.due) && (t.remindMap || {})[t.assigneeId!])
			const todoNudgedAt = target
				? (target.remindMap || {})[target.assigneeId!]
				: lateNudged
					? (lateNudged.remindMap || {})[lateNudged.assigneeId!]
					: undefined
			// 这条待办是我自己负责的：没有「别人」可催，行尾改成报还差几人、一键 @ 没完成的
			const myTodo = target
				? undefined
				: todos.find((t) => t.assigneeId === 'me' && remindTodoPendingCount(convId.value, t.id) > 0)
			const myTodoPending = myTodo ? remindTodoPendingCount(convId.value, myTodo.id) : 0
			rows.push({
				key: 'todo',
				label: '群待办',
				names: `${names.slice(0, 2).join('、')}${names.length > 2 ? ` 等 ${names.length} 人` : ''} 负责`,
				mine: todos.some((t) => t.assigneeId === 'me'),
				go: () => goGroupTodo(convId.value),
				bulk: myTodo ? 'todo' : undefined,
				bulkId: myTodo?.id,
				nudgeText: myTodo ? '催一下' : undefined,
				extra: myTodo ? `还差 ${myTodoPending} 人` : '',
				pending: myTodo ? myTodoPending : 0,
				nudge:
					target && target.assigneeId !== 'me'
						? {
								userId: target.assigneeId!,
								sentence: `请尽快完成群待办：${target.title}`,
								topic: `todo:${target.id}`,
								label: '群待办',
								title: target.title,
								remind: { kind: 'todo', itemId: target.id },
								markId: target.id,
								short: single ? '催他' : '催这条',
								fresh: !(target.remindMap || {})[target.assigneeId!],
							}
						: undefined,
				nudgedAt: todoNudgedAt,
				ownerId: single ? single.assigneeId : target?.assigneeId || lateNudged?.assigneeId,
				nudgedTimes: single ? (single.remindTimes || {})[single.assigneeId!] : undefined,
				nudgedCount: todoTrail ? Object.keys(todoTrail.map || {}).length : undefined,
				coolLeft: target ? 0 : minCoolingLeft(todos, 'todo'),
				trail: todoTrail,
				urgent: todoUrgent,
				soon: todoSoon,
			})
		}
		const votes = groupVotesOf(convId.value).filter((v) => v.assigneeId && !v.closed)
		if (votes.length) {
			const names = [...new Set(votes.map((v) => nameOf(v.assigneeId!)))]
			const single = votes.length === 1 ? votes[0] : null
			// 多场投票时行尾也得留台账入口，不然催过谁在卡上完全看不见
			const voteTrail = mergeTrailOf(votes, 'vote')
			// 多场时也点一场来催：按截止从近到远挑最紧急、且不在冷却里的那一场
			const nudgeVote = pickNudgeTarget(votes, 'vote', (v) => v.deadline)
			// 和待办同一套：冷却里就不摆「催他」，过期自己回来
			const voteReady = !!nudgeVote && nudgeVote.assigneeId !== 'me'
			rows.push({
				key: 'vote',
				label: '群投票',
				names: `${names.slice(0, 2).join('、')}${names.length > 2 ? ` 等 ${names.length} 人` : ''} 负责`,
				mine: votes.some((v) => v.assigneeId === 'me'),
				go: () => goGroupVote(convId.value),
				nudge:
					voteReady
						? {
								userId: nudgeVote!.assigneeId!,
								sentence: `记得来投一票：${nudgeVote!.title}`,
								topic: `vote:${nudgeVote!.id}`,
								label: '群投票',
								title: nudgeVote!.title,
								remind: { kind: 'vote', itemId: nudgeVote!.id },
								markId: nudgeVote!.id,
								short: single ? '催他' : '催这场',
								fresh: !(nudgeVote!.remindMap || {})[nudgeVote!.assigneeId!],
							}
						: undefined,
				nudgedAt: single ? (single.remindMap || {})[single.assigneeId!] : undefined,
				nudgedTimes: single ? (single.remindTimes || {})[single.assigneeId!] : undefined,
				nudgedCount: voteTrail ? Object.keys(voteTrail.map || {}).length : undefined,
				coolLeft: nudgeVote ? 0 : minCoolingLeft(votes, 'vote'),
				ownerId: single?.assigneeId,
				trail: voteTrail,
			})
		}
		const albums = groupAlbumsOf(convId.value).filter((a) => a.assigneeId)
		if (albums.length) {
			const names = [...new Set(albums.map((a) => nameOf(a.assigneeId!)))]
			const single = albums.length === 1 ? albums[0] : null
			const albumTrail = mergeTrailOf(
				albums.map((a) => ({
					id: a.id,
					title: a.name,
					remindMap: a.remindMap,
					remindTimes: a.remindTimes,
				})),
				'album'
			)
			// 多本相册也按「截止最近的先催」轮着来，一本都没得催才整段换成冷却提示
			const nudgeAlbum = pickNudgeTarget(albums, 'album', (a) => a.due)
			const albumReady = !!nudgeAlbum
			rows.push({
				key: 'album',
				label: '群相册',
				names: `${names.slice(0, 2).join('、')}${names.length > 2 ? ` 等 ${names.length} 人` : ''} 负责`,
				mine: albums.some((a) => a.assigneeId === 'me'),
				go: () => goGroupAlbum(convId.value),
				nudge:
					albumReady
						? {
								userId: nudgeAlbum!.assigneeId!,
								sentence: `记得给相册传点照片：${nudgeAlbum!.name}`,
								topic: `album:${nudgeAlbum!.id}`,
								label: '群相册',
								title: nudgeAlbum!.name,
								remind: { kind: 'album', itemId: nudgeAlbum!.id },
								markId: nudgeAlbum!.id,
								short: single ? '催他' : '催这本',
								// 这本 + 这个人一次都没催过，卡头浅蓝条才点名
								fresh: !(nudgeAlbum!.remindMap || {})[nudgeAlbum!.assigneeId!],
							}
						: undefined,
				nudgedAt: single ? (single.remindMap || {})[single.assigneeId!] : undefined,
				nudgedTimes: single ? (single.remindTimes || {})[single.assigneeId!] : undefined,
				nudgedCount: albumTrail ? Object.keys(albumTrail.map || {}).length : undefined,
				coolLeft: albumReady ? 0 : minCoolingLeft(albums, 'album'),
				ownerId: single?.assigneeId,
				trail: albumTrail,
			})
		}
		// 我发的公告也算一条线：卡头「你负责 N 项」已经把它数进去，列表里不能少这一行
		const noticeMap = conv.value?.noticeRemindMap
		const noticeTimes = conv.value?.noticeRemindTimes
		const noticeMine = !!conv.value?.notice && conv.value?.noticeOwner === 'me'
		const noticePending = noticeMine ? noticeUnreadMemberIds(convId.value).length : 0
		const noticeNudgedCount = noticeMap ? Object.keys(noticeMap).length : 0
		if (noticeMine && (noticePending > 0 || noticeNudgedCount > 0)) {
			rows.push({
				key: 'notice',
				label: '群公告',
				names: '我 负责',
				mine: true,
				go: () => goNotice(convId.value),
				bulk: noticePending > 0 ? 'notice' : undefined,
				nudgeText: '催一下',
				pending: noticePending,
				nudgedCount: noticeNudgedCount || undefined,
				trail:
					noticeNudgedCount > 0
						? {
								map: noticeMap,
								title: '群公告',
								times: noticeTimes,
								cool: { kind: 'notice' },
							}
						: undefined,
			})
		}
		const checkinOwner = groupCheckinOf(convId.value).assigneeId
		if (checkinOwner) {
			// 签到按自然日换 topic，今天催过的人明天自然又能催
			const checkinReady =
				checkinOwner !== 'me' && nudgeCooldownLeft(convId.value, 'checkin', undefined, checkinOwner) === 0
			// 我盯签到的时候没有「某个负责人」可催，催的是今天还没打卡的那批人
			const checkinPending = checkinOwner === 'me' ? remindCheckinPendingCount(convId.value) : 0
			rows.push({
				key: 'checkin',
				label: '今日签到',
				names: `${nameOf(checkinOwner)} 负责`,
				mine: checkinOwner === 'me',
				go: () => goGroupCheckin(convId.value),
				nudge:
					checkinReady
						? {
								userId: checkinOwner,
								sentence: '今天的签到交给你盯了，记得催大家打卡',
								topic: 'checkin:' + new Date().toDateString(),
								label: '群签到',
								title: '今日签到',
								remind: { kind: 'checkin' },
								markId: convId.value,
							}
						: undefined,
				ownerId: checkinOwner,
				bulk: checkinPending > 0 ? 'checkin' : undefined,
				nudgeText: checkinOwner === 'me' ? '催一下' : undefined,
				extra: checkinOwner === 'me' ? (checkinPending > 0 ? `还差 ${checkinPending} 人` : '今天全员签到了') : '',
				pending: checkinPending,
				nudgedAt: (groupCheckinOf(convId.value).remindMap || {})[checkinOwner],
				nudgedTimes: (groupCheckinOf(convId.value).remindTimes || {})[checkinOwner],
				nudgedCount: groupCheckinOf(convId.value).remindMap
					? Object.keys(groupCheckinOf(convId.value).remindMap!).length
					: undefined,
				trail: groupCheckinOf(convId.value).remindMap
					? {
							map: groupCheckinOf(convId.value).remindMap,
							title: '今日签到',
							// 签到是「一个人可以被催好几轮」的典型：轮次不传，台账就说不出「第 2 轮」
							times: groupCheckinOf(convId.value).remindTimes,
							cool: { kind: 'checkin' },
						}
					: undefined,
			})
		}
		// 逾期又没人催的那行排到最前，卡里第一眼就是该动手的
		return rows.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent))
	})

	/**
	 * 点行尾「已催 HH:mm」铺开这件事的催办台账。
	 * 只记行 key，明细每帧从 owners 现算——这样面板开着的时候接着催，
	 * 名单会当场长出新的一批，不用关掉重开。
	 */
	const trailKey = ref('')
	const trailRow = computed(() => owners.value.find((row) => row.key === trailKey.value))
	const trailPanel = computed(() => {
		void remindTick.value
		const row = trailRow.value
		if (!row?.trail) return null
		const cool = row.trail.cool
		// 和时间回显同一套口径：名字查名册（大群补位成员在册），冷却按活动类型查同一张冷却表
		const entries = nudgeTrailEntries(row.trail.map, groupRosterOf(convId.value), row.trail.times).map((entry) => ({
			...entry,
			cooling: cool ? nudgeCooldownLeft(convId.value, cool.kind, cool.itemId, entry.id) : 0,
		}))
		if (!entries.length) return null
		return {
			// 签到这类「整条线就一件事、标题和行名一样」的别把自己重复两遍
			sub: row.label === row.trail.title ? row.label : `${row.label} · ${row.trail.title}`,
			entries,
			// 面板开着的时候也按这张冷却表重算，蓝标会自己走到 0
			cool: cool ? { convId: convId.value, ...cool } : undefined,
			row,
		}
	})

	/** 批量催的线在台账里还能接着催：面板底部直接给一个「再催下一批」 */
	const trailActText = computed(() => {
		const row = trailRow.value
		if (!row?.bulk) return ''
		const left = row.pending || 0
		return left > 0 ? nudgeActText(left) : ''
	})

	function openTrail(row: OwnerRow) {
		if (!row.trail) return
		trailKey.value = row.key
	}

	function closeTrail() {
		trailKey.value = ''
	}

	/** 面板底部的「再催下一批」：名单在上面，点完当场多出几行 */
	function nudgeAgainInTrail() {
		const row = trailRow.value
		if (row?.bulk) nudgeBulk(row)
	}

	/**
	 * 行尾回显，和「我负责的事」同一套说法：催过几个人 + 最多催了几轮。
	 * 只有一个人时别写「1 人」——那是负责人自己，说「已催 2 次」更像人话；只催过一次就只报时刻。
	 */
	function nudgedLabel(row: OwnerRow) {
		const people = row.nudgedCount || 0
		let rounds = row.nudgedTimes || 1
		const times = row.trail?.times
		if (times) {
			Object.keys(times).forEach((id) => {
				if (times[id] > rounds) rounds = times[id]
			})
		}
		if (!people) return `已提醒 ${row.nudgedAt}`
		if (people === 1) return rounds > 1 ? `已催 ${rounds} 次` : `已提醒 ${row.nudgedAt}`
		return rounds > 1 ? `已催 ${people} 人 · ${rounds} 轮` : `已催 ${people} 人`
	}

	/** 卡片行尾的「催他」：只催这一行的负责人，冷却与各详情页共用同一套 topic */
	function nudgeOwner(row: OwnerRow) {
		const n = row.nudge
		if (!n) return
		const user = findUserOrNull(n.userId)
		if (!user) return
		const out = remindOneMember(convId.value, n.userId, n.sentence, n.topic, n.label, n.remind)
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded(n.remind.kind, n.markId, n.userId)
		uni.showToast({ title: `已在群里催 @${user.name}`, icon: 'none' })
	}

	/**
	 * 行尾的「催一下」：这三条线要催的都不是某一个人，而是一批人——
	 * 公告催没确认的、签到催今天没打卡的、我负责的待办催还没做完的。
	 */
	function nudgeBulk(row: OwnerRow) {
		if (row.bulk === 'notice') {
			const ids = noticeUnreadMemberIds(convId.value)
			if (!ids.length) {
				uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
				return
			}
			const n = remindNoticeMembers(convId.value, ids)
			if (!n) {
				uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
				return
			}
			uni.showToast({ title: nudgeToastText('notice', n, noticeUnreadMemberIds(convId.value).length), icon: 'none' })
			return
		}
		if (row.bulk === 'checkin') {
			const n = remindCheckinMembers(convId.value)
			if (!n) {
				uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
				return
			}
			uni.showToast({ title: nudgeToastText('checkin', n, remindCheckinPendingCount(convId.value)), icon: 'none' })
			return
		}
		if (row.bulk === 'todo' && row.bulkId) {
			const n = remindTodoMembers(convId.value, row.bulkId)
			if (!n) {
				uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
				return
			}
			uni.showToast({ title: nudgeToastText('todo', n, remindTodoPendingCount(convId.value, row.bulkId)), icon: 'none' })
		}
	}

	/** 指派了别人、这一轮还没催过的线，卡头顺手报个数 */
	/**
 * 卡头浅蓝条：只点名「这次要催的那件 + 那个人」一次都还没催过的线。
 * 多件事的线催过别人之后，行尾照旧报人数，但不再自称「还没催」。
 */
	const pendingNudgeRows = computed(() =>
		owners.value.filter((row) => {
			// 催一批人的线：还有没催到的人、这一轮又一个人都没催过，才算「还没催」
			if (row.bulk) return (row.pending || 0) > 0 && !row.nudgedCount
			return !!row.nudge && (row.nudge.fresh ?? !row.nudgedAt)
		})
	)

	/** 浅蓝条里点名的第一件事：批量行没有「某件事」，就报这一整行的名字 */
	const pendingTitle = computed(() => {
		const first = pendingNudgeRows.value[0]
		return first?.nudge?.title || first?.label || ''
	})

	/** 有人负责、但这会儿都在 10 分钟冷却里：卡头别再退回「指派后催办先 @ 他」 */
	const coolingRows = computed(() => {
		void remindTick.value
		return owners.value.filter((row) => {
			if (row.coolLeft) return true
			if (!row.ownerId || row.ownerId === 'me' || !row.trail?.cool) return false
			const cool = row.trail.cool
			return nudgeCooldownLeft(convId.value, cool.kind, cool.itemId, row.ownerId) > 0
		})
	})

	/** 冷却里最短的那个还剩几分钟，卡头直接报出来 */
	const coolingLeftText = computed(() => {
		const lefts = coolingRows.value.map((row) => {
			if (row.coolLeft) return row.coolLeft
			const cool = row.trail!.cool!
			return nudgeCooldownLeft(convId.value, cool.kind, cool.itemId, row.ownerId!)
		})
		return lefts.length ? Math.min(...lefts) : 0
	})

	/** 卡头的提醒条：直接催其中第一条，省得逐行找 */
	function nudgeFirstPending() {
		const first = pendingNudgeRows.value[0]
		if (!first) return
		if (first.bulk) nudgeBulk(first)
		else nudgeOwner(first)
	}

	/** 自己负责的待办里已经过截止的数量，卡片右上角顺带提醒 */
	const myOverdueCount = computed(
		() =>
			groupTodosOf(convId.value).filter((t) => t.assigneeId === 'me' && !t.joined && isOverdue(t.due))
				.length
	)

	/**
	 * 卡片右上角的红标：报的是「件数」，和点进去那页的「待我催办 N」同一个口径——
	 * 我负责、且这会儿真能催出人的件（全员做完、剩下的人都在 10 分钟冷却里，就不算）。
	 * 以前这里只数「带截止日的待办/相册、且一次没催过」，c3 明明写着 1 项，点进去却是 6 件。
	 */
	const myNudgeCount = computed(() => {
		const todos = groupTodosOf(convId.value).filter(
			(t) => t.assigneeId === 'me' && !t.joined && remindTodoPendingCount(convId.value, t.id) > 0
		).length
		const albums = groupAlbumsOf(convId.value).filter(
			(a) => a.assigneeId === 'me' && remindAlbumPendingCount(convId.value, a.id) > 0
		).length
		const notice =
			conv.value?.noticeOwner === 'me' && noticeUnreadMemberIds(convId.value).length > 0 ? 1 : 0
		const checkin =
			groupCheckinOf(convId.value).assigneeId === 'me' && remindCheckinPendingCount(convId.value) > 0 ? 1 : 0
		return todos + albums + notice + checkin
	})

	/** 五类里自己负责了几项，卡片右上角直接报数：报的数要和「我负责的事」里的事数对得上 */
	const myOwnerCount = computed(() => {
		const count = (list: { assigneeId?: string }[]) => list.filter((item) => item.assigneeId === 'me').length
		return (
			count(groupTodosOf(convId.value).filter((t) => !t.joined)) +
			count(groupVotesOf(convId.value).filter((v) => !v.closed)) +
			count(groupAlbumsOf(convId.value)) +
			(groupCheckinOf(convId.value).assigneeId === 'me' ? 1 : 0) +
			// 自己发的公告还有别人没确认，才算我手上的一件事
			(conv.value?.notice && conv.value?.noticeOwner === 'me' && noticeUnreadOthers.value > 0 ? 1 : 0)
		)
	})

	/** 我负责的件里缺口只剩自己的有几件：卡头在「你负责 N 项」旁点一句 */
	const myOnlyMeCount = computed(() => {
		const kinds = onlyMeKinds.value
		return kinds.todo + kinds.vote + kinds.album + kinds.checkin
	})

	function onTodo() {
		goGroupTodo(convId.value)
	}

	function onVote() {
		goGroupVote(convId.value)
	}

	function onAlbum() {
		goGroupAlbum(convId.value)
	}

	function onCheckin() {
		goGroupCheckin(convId.value)
	}

	function onInvite() {
		// 复用成员页的邀请面板：那里能直接看到最近退出的人并重新拉回
		goMembers(convId.value, false, true)
	}

	function onAllMembers() {
		goMembers(convId.value)
	}

	function onFile(name: string) {
		goGroupFiles(convId.value)
	}

	function onSearchHistory() {
		goChatHistory(convId.value)
	}

	function onNotice() {
		goNotice(convId.value)
	}

	/** 「已读 96 / 128」这行直接跳公告页的未读名单，省得进去再切一次页签 */
	function onNoticeUnread() {
		if (!noticeUnreadCount.value) {
			onNotice()
			return
		}
		uni.navigateTo({ url: `/pages/qq/notice/index?id=${convId.value}&open=unread` })
	}

	const { armed: rejoinArmed, tap: rejoinTap } = useRejoinConfirm(() => convId.value)

	function doRejoin() {
		if (!rejoinTap()) return
		uni.showToast({ title: '已重新加入群聊', icon: 'none' })
	}

	function onGroupManage() {
		goGroupManage(convId.value)
	}

	function onNickname() {
		if (conv.value?.left) {
			uni.showToast({ title: '你已退出该群聊，仅可查看', icon: 'none' })
			return
		}
		uni.showToast({ title: '演示：修改我在本群的昵称', icon: 'none' })
	}

	function onQuit() {
		if (!conv.value || conv.value.left) return
		quitOpen.value = true
	}

	function doQuit() {
		if (!conv.value || conv.value.left) return
		quitOpen.value = false
		leaveGroup(convId.value)
		uni.showToast({ title: '已退出群聊', icon: 'none' })
		setTimeout(() => {
			uni.reLaunch({ url: TAB_PATHS.message })
		}, 600)
	}
</script>

<template>
	<view v-if="conv" class="qq-page group-page">
		<qq-navbar title="群聊信息" bg="#F7F8FA" />

		<!-- 群头部 -->
		<view class="group-head">
			<qq-avatar
				:name="conv.name"
				:from="conv.avatarFrom"
				:to="conv.avatarTo"
				:text="conv.name.slice(0, 1)"
				:size="56"
			/>
			<view class="group-head__main">
				<view class="group-head__name-row">
					<text class="group-head__name">{{ conv.name }}</text>
					<view class="group-head__chips">
						<text v-if="conv.muted" class="group-head__muted">免打扰</text>
						<text v-if="meta.allMuted" class="group-head__muted group-head__muted--mute">全员禁言</text>
						<text v-if="conv.left" class="group-head__muted group-head__muted--left">已退出</text>
					</view>
				</view>
				<text class="group-head__meta">
					{{ memberTotal }} 人<text v-if="conv.groupNo"> · 群号 {{ conv.groupNo }}</text>
				</text>
			</view>
			<view v-if="!conv.left" class="group-head__invite" @tap="onInvite">
				<tn-icon name="my-add" size="15px" color="#12B7F5" />
				<text class="group-head__invite-text">邀请</text>
			</view>
			<view v-else class="group-head__invite group-head__invite--join" @tap="doRejoin">
				<tn-icon name="my-add" size="15px" color="#12B7F5" />
				<text class="group-head__invite-text">{{ rejoinArmed ? '确认加入' : '重新加入' }}</text>
			</view>
		</view>

		<!-- 今日未收尾汇总 -->
		<view v-if="alertChips.length" class="group-alert">
			<view
				v-for="chip in alertChips"
				:key="chip.key"
				class="group-alert__chip"
				:class="`group-alert__chip--${chip.kind}`"
				@tap="chip.go()"
			>
				<text class="group-alert__dot" />
				<text class="group-alert__text">{{ chip.text }}</text>
			</view>
		</view>

		<!-- 群公告 -->
		<view class="group-card group-notice-card" @tap="onNotice">
			<view class="group-card__head">
				<tn-icon name="notice-fill" size="15px" color="#12B7F5" />
				<text class="group-card__title">群公告</text>
				<text class="group-card__extra">{{ noticeMeta }}</text>
				<tn-icon name="right" size="11px" color="#C2C6CC" />
			</view>
			<text class="group-notice">{{ notice }}</text>
			<view class="group-notice__status">
				<view class="group-notice__bar">
					<view class="group-notice__fill" :style="{ width: `${noticeReadPercent}%` }" />
				</view>
				<view class="group-notice__row">
					<view class="group-notice__reads" @tap.stop="onNoticeUnread">
						<text class="group-notice__read">已读 {{ noticeReadCount }} / {{ conv?.members || 0 }}</text>
						<text v-if="noticeUnreadOthers" class="group-notice__unread">未读 {{ noticeUnreadOthers }} 人</text>
						<text
							v-if="noticeMineLabel"
							class="group-notice__unread"
							:class="{
								'group-notice__unread--mine': conv?.noticeOwner !== 'me',
								'group-notice__unread--owner': conv?.noticeOwner === 'me',
							}"
							>{{ noticeMineLabel }}</text
						>
						<tn-icon v-if="noticeUnreadCount" name="right" size="9px" color="#FF9F1C" />
					</view>
					<text v-if="noticeReminded" class="group-notice__remind">已于 {{ conv?.noticeRemindAt }} 提醒全体</text>
					<text v-else-if="noticePartReminded" class="group-notice__hint"
						>已提醒 {{ noticePartReminded }} 人{{ noticePartAt ? ` · 最近 ${noticePartAt}` : '' }}</text
					>
					<text v-else class="group-notice__hint">尚未提醒全体</text>
				</view>
			</view>
		</view>

		<!-- 群成员 -->
		<view class="group-card">
			<view class="group-card__head">
				<text class="group-card__title">群成员</text>
				<view class="group-card__link" @tap="onAllMembers">
					<text>全部 {{ memberTotal }} 人</text>
					<tn-icon name="right" size="12px" color="#9AA0A8" />
				</view>
			</view>
			<view class="member-grid">
				<view class="member-grid__item" @tap="goUserDetail('me')">
					<qq-avatar
						:name="qqStore.user.name"
						:from="qqStore.user.avatarFrom"
						:to="qqStore.user.avatarTo"
						:size="44"
					/>
					<text class="member-grid__name">我</text>
				</view>
				<view
					v-for="member in members"
					:key="member.id"
					class="member-grid__item"
					@tap="goUserDetail(member.id)"
				>
					<view class="member-grid__avatar">
						<qq-avatar
							:name="member.name"
							:from="member.avatarFrom"
							:to="member.avatarTo"
							:size="44"
						/>
						<text
							v-if="badgeOf(member.id)"
							class="member-grid__badge"
							:class="{ 'member-grid__badge--owner': badgeOf(member.id) === '主' }"
						>
							{{ badgeOf(member.id) }}
						</text>
					</view>
					<text class="member-grid__name">{{ member.name }}</text>
				</view>
				<view v-if="!conv.left" class="member-grid__item" @tap="onInvite">
					<view class="member-grid__add">
						<tn-icon name="add" size="19px" color="#9AA0A8" />
					</view>
					<text class="member-grid__name">邀请</text>
				</view>
			</view>
		</view>

		<!-- 群文件 -->
		<view class="group-card">
			<view class="group-card__head">
				<text class="group-card__title">群文件</text>
				<view class="group-card__link" @tap="onFile('全部')">
					<text>全部文件</text>
					<tn-icon name="right" size="12px" color="#9AA0A8" />
				</view>
			</view>
			<view v-for="file in files" :key="file.id" class="group-file" @tap="onFile(file.name)">
				<view class="group-file__icon" :style="{ backgroundColor: `${file.color}16` }">
					<tn-icon :name="file.icon" size="17px" :color="file.color" />
				</view>
				<view class="group-file__main">
					<text class="group-file__name">{{ file.name }}</text>
					<text class="group-file__meta">{{ file.size }} · {{ file.time }}</text>
				</view>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<!-- 群互动 -->
		<view class="group-card">
			<view class="group-card__head">
				<text class="group-card__title">群互动</text>
				<view class="group-card__link" @tap="onGroupManage">
					<text>群管理</text>
					<tn-icon name="right" size="12px" color="#9AA0A8" />
				</view>
			</view>
			<view class="group-inter">
				<view class="group-inter__item" :class="{ 'is-ro': conv.left }" @tap="onTodo">
					<view class="group-inter__icon group-inter__icon--blue">
						<tn-icon name="check" size="17px" color="#4776E6" />
						<text v-if="todoPending" class="group-inter__badge">{{ todoPending }}</text>
					</view>
					<text class="group-inter__label">群待办</text>
					<text
						class="group-inter__sub"
						:class="{
							'group-inter__sub--late': todoAlert === 'late',
							'group-inter__sub--today': todoAlert === 'today',
							'group-inter__sub--onlyme': !!onlyMeKinds.todo,
						}"
						>{{ todoSub }}</text
					>
				</view>
				<view class="group-inter__item" :class="{ 'is-ro': conv.left }" @tap="onVote">
					<view class="group-inter__icon group-inter__icon--purple">
						<tn-icon name="comment" size="17px" color="#8E54E9" />
						<text v-if="voteActive" class="group-inter__badge group-inter__badge--purple">{{ voteActive }}</text>
					</view>
					<text class="group-inter__label">群投票</text>
					<text
						class="group-inter__sub"
						:class="{
							'group-inter__sub--late': voteAlert === 'late',
							'group-inter__sub--today': voteAlert === 'today',
							'group-inter__sub--onlyme': !!onlyMeKinds.vote,
						}"
						>{{ voteSub }}</text
					>
				</view>
				<view class="group-inter__item" :class="{ 'is-ro': conv.left }" @tap="onAlbum">
					<view class="group-inter__icon group-inter__icon--green">
						<tn-icon name="image" size="17px" color="#32C48D" />
					</view>
					<text class="group-inter__label">群相册</text>
					<text
						class="group-inter__sub"
						:class="{
							'group-inter__sub--late': albumAlert === 'late',
							'group-inter__sub--today': albumAlert === 'today',
							'group-inter__sub--onlyme': !!onlyMeKinds.album,
						}"
						>{{ albumSub }}</text
					>
				</view>
				<view class="group-inter__item" :class="{ 'is-ro': conv.left }" @tap="onCheckin">
					<view class="group-inter__icon group-inter__icon--orange">
						<tn-icon name="success-circle" size="17px" color="#FF9F1C" />
						<text v-if="!checkin.checked" class="group-inter__badge group-inter__badge--orange group-inter__badge--dot" />
					</view>
					<text class="group-inter__label">群签到</text>
					<text
						class="group-inter__sub"
						:class="{
							'group-inter__sub--today': !checkin.checked && !onlyMeKinds.checkin,
							'group-inter__sub--onlyme': !checkin.checked && !!onlyMeKinds.checkin,
						}"
						>{{ checkinSub }}</text
					>
				</view>
			</view>
		</view>

		<!-- 谁在负责 -->
		<view v-if="owners.length" class="group-card">
			<view class="group-card__head">
				<text class="group-card__title">谁在负责</text>
				<view
					v-if="myOwnerCount"
					class="group-card__hint-wrap"
					@tap="goMyGroupTasks(convId, myNudgeCount ? 'nudge' : undefined)"
				>
					<text v-if="myNudgeCount" class="group-card__overdue">{{ myNudgeCount }} 件待催</text>
					<text v-else-if="myOverdueCount" class="group-card__overdue">{{ myOverdueCount }} 项超时</text>
					<!-- 红标和橙标并存：红标是「别人欠催」，橙标是「一次收尾」的入口，
					     点它直达「我负责的事」里只差你那一档，逐条收掉 -->
					<view
						v-if="myOnlyMeCount"
						class="group-card__onlyme"
						@tap.stop="goMyGroupTasks(convId, 'onlyme')"
					>
						<text class="group-card__onlyme-text">{{ myOnlyMeCount }} 项只差你</text>
						<tn-icon name="right" size="9px" color="#ff8f1a" />
					</view>
					<view class="group-card__hint group-card__hint--mine">
						<text>你负责 {{ myOwnerCount }} 项</text>
						<tn-icon name="right" size="10px" color="#32c48d" />
					</view>
				</view>
				<text v-else-if="coolingRows.length" class="group-card__hint"
					>刚催过，{{ coolingLeftText }} 分钟后再提醒</text
				>
				<text v-else class="group-card__hint">指派后催办先 @ 他</text>
			</view>
			<view v-if="pendingNudgeRows.length" class="group-card__pending" @tap="nudgeFirstPending">
				<text class="group-card__pending-text">
					{{ pendingNudgeRows.length === 1 ? pendingTitle : `${pendingNudgeRows.length} 条` }} 还没催
				</text>
				<text class="group-card__pending-act">催第一条</text>
			</view>
			<view v-for="row in owners" :key="row.key" class="group-cell" @tap="row.go">
				<view v-if="row.urgent" class="group-cell__dot" />
				<view v-else-if="row.soon" class="group-cell__dot group-cell__dot--soon" />
				<text class="group-cell__label">{{ row.label }}</text>
				<text
					class="group-cell__value"
					:class="{ 'group-cell__value--mine': row.mine, 'group-cell__value--urgent': row.urgent }"
				>
					{{ row.names }}
				</text>
				<text v-if="row.extra" class="group-cell__extra">{{ row.extra }}</text>
				<text v-if="row.nudgedAt || (row.nudgedCount || 0) > 1" class="group-cell__nudged" @tap.stop="openTrail(row)"
					>{{ nudgedLabel(row) }}</text
				>
				<view
					v-if="row.nudge || row.bulk"
					class="group-cell__nudge"
					@tap.stop="row.bulk ? nudgeBulk(row) : nudgeOwner(row)"
				>
					<text class="group-cell__nudge-text">{{ row.nudge?.short || row.nudgeText || '催他' }}</text>
				</view>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<!-- 群设置 -->
		<view class="group-card">
			<view class="group-cell" @tap="onGroupManage">
				<text class="group-cell__label">群管理</text>
				<text v-if="meta.approval" class="group-cell__value">入群审批</text>
				<text v-if="meta.allMuted" class="group-cell__value">全员禁言</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="group-cell">
				<text class="group-cell__label">消息免打扰</text>
				<tn-switch v-model="conv.muted" active-color="tn-blue" />
			</view>
			<view class="group-cell">
				<text class="group-cell__label">置顶聊天</text>
				<tn-switch v-model="conv.pinned" active-color="tn-blue" />
			</view>
			<view class="group-cell" @tap="onNickname">
				<text class="group-cell__label">我在本群的昵称</text>
				<text class="group-cell__value">{{ qqStore.user.name }}</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="group-cell" @tap="onSearchHistory">
				<text class="group-cell__label">查找聊天记录</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<view v-if="!conv?.left" class="group-quit" @tap="onQuit">退出群聊</view>
		<view v-else class="group-quit group-quit--join" @tap="doRejoin">
			{{ rejoinArmed ? '再点一次确认加入' : '重新加入群聊' }}
		</view>

		<view class="group-tip">
			群资料为演示数据 · 退出后历史消息仍可查看，也能在聊天页重新加入
		</view>

		<qq-nudge-sheet
			v-if="trailPanel"
			:cool="trailPanel.cool"
			:sub="trailPanel.sub"
			:entries="trailPanel.entries"
			:act-text="trailActText"
			@act="nudgeAgainInTrail"
			@close="closeTrail"
		/>

		<!-- 退出群聊确认 -->
		<view v-if="quitOpen" class="group-mask" @tap="quitOpen = false">
			<view class="group-sheet" @tap.stop>
				<text class="group-sheet__title">退出群聊</text>
				<text class="group-sheet__sub">会话与历史消息会保留，变为只读</text>
				<view class="group-sheet__note">
					确定退出「{{ conv.name }}」吗？退出后将不再接收该群消息，仍可翻看历史记录，也能在本页或聊天页重新加入。
				</view>
				<view class="group-sheet__actions">
					<view class="group-sheet__btn" @tap="quitOpen = false">取消</view>
					<view class="group-sheet__btn group-sheet__btn--danger" @tap="doQuit">退出</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.group-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 28px;
		background-color: var(--qq-card-2);
	}

	.group-head {
		display: flex;
		align-items: center;
		margin: 6px 12px 0;
		padding: 16px 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.group-head__main {
		flex: 1;
		min-width: 0;
		margin-left: 12px;
	}

	.group-head__name-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		row-gap: 4px;
	}

	.group-head__name {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.group-head__chips {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px;
	}

	.group-head__muted {
		flex-shrink: 0;
		white-space: nowrap;
		padding: 1px 5px;
		border-radius: 4px;
		background-color: var(--qq-bg);
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.group-head__muted--left {
		background-color: rgba(250, 81, 81, 0.1);
		color: #e8706c;
	}

	.group-head__muted--mute {
		background-color: rgba(255, 159, 28, 0.1);
		color: #ff9f1c;
	}

	.group-head__meta {
		display: block;
		margin-top: 5px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.group-head__invite {
		flex-shrink: 0;
		white-space: nowrap;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 5px 10px;
		border-radius: 13px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.group-head__invite-text {
		font-size: 11.5px;
		color: #12b7f5;
	}

	.group-alert {
		margin: 10px 12px 0;
		display: flex;
		gap: 4px;
		// 窄屏放不下四枚时换行而不是藏进横滑里，免得第四枚「只差你签」只露半截
		flex-wrap: wrap;
		overflow-x: auto;
	}

	/* 四枚胶囊（待办 / 投票 / 相册 / 签到）同屏时 430 下会顶到右缘外，
	   这里收紧内边距与点字间距，四枚刚好落在 406 里，不再需要横滑 */
	.group-alert__chip {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		height: 26px;
		padding: 0 9px;
		border-radius: 13px;
		background-color: rgba(250, 81, 81, 0.1);
	}

	.group-alert__chip--today {
		background-color: rgba(255, 141, 26, 0.12);
	}

	.group-alert__chip--onlyme {
		background-color: rgba(255, 143, 26, 0.12);
	}

	.group-alert__chip--onlyme .group-alert__dot {
		background-color: #ff8f1a;
	}

	.group-alert__chip--onlyme .group-alert__text {
		color: #ff8f1a;
	}

	.group-alert__dot {
		width: 5px;
		height: 5px;
		border-radius: 3px;
		background-color: #fa5151;
	}

	.group-alert__chip--today .group-alert__dot {
		background-color: #ff8d1a;
	}

	.group-alert__text {
		font-size: 11px;
		color: #fa5151;
	}

	.group-alert__chip--today .group-alert__text {
		color: #ff8d1a;
	}

	.group-card {
		margin: 12px 12px 0;
		padding: 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.group-card__head {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.group-card__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.group-card__hint-wrap {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}

	.group-card__overdue {
		height: 15px;
		padding: 0 5px;
		border-radius: 7px;
		background-color: rgba(250, 81, 81, 0.12);
		font-size: 9px;
		line-height: 15px;
		color: #fa5151;
	}

	.group-card__onlyme {
		flex: none;
		display: flex;
		align-items: center;
		gap: 1px;
		padding: 1px 4px;
		border-radius: 4px;
		background-color: rgba(255, 143, 26, 0.12);
	}

	.group-card__onlyme-text {
		font-size: 9.5px;
		font-weight: 600;
		color: #ff8f1a;
	}

	.group-card__hint {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.group-card__hint--mine {
		display: flex;
		align-items: center;
		flex: none;
		white-space: nowrap;
		gap: 1px;
		font-weight: 600;
		color: #32c48d;
	}

	.group-card__pending {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 28px;
		margin-top: 10px;
		padding: 0 10px;
		border-radius: 9px;
		background-color: rgba(18, 183, 245, 0.08);
	}

	.group-card__pending-text {
		font-size: 10.5px;
		line-height: 14px;
		color: #12b7f5;
	}

	.group-card__pending-act {
		font-size: 10.5px;
		font-weight: 600;
		line-height: 14px;
		color: #12b7f5;
	}

	.group-card__extra {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.group-card__link {
		display: flex;
		align-items: center;
		gap: 1px;
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.group-notice__status {
		margin-top: 9px;
		padding-top: 9px;
		border-top: 1px solid var(--qq-line);
	}

	.group-notice__bar {
		height: 3px;
		border-radius: 2px;
		background-color: var(--qq-line);
		overflow: hidden;
	}

	.group-notice__fill {
		height: 100%;
		border-radius: 2px;
		background: linear-gradient(90deg, #12b7f5, #4fc3ff);
		transition: width 0.25s ease;
	}

	.group-notice__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 7px;
	}

	.group-notice__reads {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.group-notice__read {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.group-notice__unread {
		font-size: 10px;
		color: #ff9f1c;
	}

	/* 发布人自己那句「你发的」是中性的，不该有催促意味 */
	.group-notice__unread.group-notice__unread--owner {
		color: var(--qq-text-4);
	}

	/* 「你还没看」单独用标签样式，别和「未读 N 人」混成一句 */
	.group-notice__unread--mine {
		padding: 1px 6px;
		border-radius: 8px;
		color: #fff;
		background: #ff9f1c;
	}

	html.qq-dark .group-notice__unread--mine {
		color: #ffcf9a;
		background: rgba(255, 159, 28, 0.18);
	}

	.group-notice__remind {
		font-size: 10px;
		color: #12b7f5;
	}

	.group-notice__hint {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.group-notice {
		display: block;
		margin-top: 9px;
		padding: 9px 10px;
		border-radius: 8px;
		background-color: var(--qq-card-2);
		font-size: 12.5px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.member-grid {
		display: flex;
		flex-wrap: wrap;
		margin-top: 10px;
	}

	.member-grid__item {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
		width: 20%;
		margin-bottom: 12px;
	}

	.member-grid__avatar {
		position: relative;
	}

	/* 角色角标：群主金、管理员蓝，压在头像右上角 */
	.member-grid__badge {
		position: absolute;
		right: -3px;
		top: -3px;
		min-width: 14px;
		height: 14px;
		padding: 0 3px;
		box-sizing: border-box;
		border-radius: 7px;
		font-size: 9px;
		line-height: 14px;
		text-align: center;
		color: #fff;
		background-color: #12b7f5;
	}

	.member-grid__badge--owner {
		background-color: #ffb020;
	}

	.member-grid__name {
		max-width: 100%;
		font-size: 10px;
		color: var(--qq-text-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.member-grid__add {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 11px;
		border: 1px dashed var(--qq-line-strong);
		background-color: var(--qq-card-2);
		box-sizing: border-box;
	}

	.group-file {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.group-file:last-child {
		border-bottom: none;
		padding-bottom: 2px;
	}

	.group-file__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border-radius: 9px;
		flex-shrink: 0;
	}

	.group-file__main {
		flex: 1;
		min-width: 0;
	}

	.group-file__name {
		display: block;
		font-size: 12.5px;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.group-file__meta {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.group-inter {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 6px;
		padding: 4px 0 12px;
	}

	.group-inter__item {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 9px 0 8px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.group-inter__icon {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 10px;
	}

	.group-inter__icon--blue {
		background-color: rgba(71, 118, 230, 0.1);
	}

	.group-inter__icon--purple {
		background-color: rgba(142, 84, 233, 0.1);
	}

	.group-inter__icon--green {
		background-color: rgba(50, 196, 141, 0.1);
	}

	.group-inter__icon--orange {
		background-color: rgba(255, 159, 28, 0.1);
	}

	.group-inter__badge {
		position: absolute;
		right: -4px;
		top: -5px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 14px;
		height: 14px;
		padding: 0 3px;
		border-radius: 7px;
		background-color: #fa5151;
		font-size: 8px;
		font-weight: 600;
		color: #ffffff;
	}

	.group-inter__badge--purple {
		background-color: #8e54e9;
	}

	.group-inter__badge--orange {
		background-color: #ff9f1c;
	}

	.group-inter__badge--dot {
		right: -2px;
		top: -2px;
		width: 8px;
		min-width: 8px;
		height: 8px;
		padding: 0;
		border-radius: 4px;
	}

	.group-inter__label {
		margin-top: 6px;
		font-size: 11.5px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.group-inter__sub {
		margin-top: 2px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.group-inter__sub--late {
		color: #fa5151;
	}

	.group-inter__sub--today {
		color: #ff8d1a;
	}

	.group-inter__sub--onlyme {
		color: #ff8f1a;
		font-weight: 600;
	}

	.group-cell {
		display: flex;
		align-items: center;
		/* 7px 而不是 8px：375 上「郑一诺、严思远 负责」+「已催 2 人 · 2 轮」只差 1px 放不下 */
		gap: 7px;
		min-height: 46px;
		border-bottom: 1px solid var(--qq-line);
	}

	.group-cell:last-child {
		border-bottom: none;
	}

	/* 行名不许被挤断：「群待办」在 375 上曾被挤成两行，是名字让位而不是标题让位 */
	.group-cell__label {
		flex: 0 0 auto;
		white-space: nowrap;
		font-size: 13px;
		color: var(--qq-text);
	}

	/* 负责人姓名是这行里最长的变量，空间不够时由它出省略号 */
	.group-cell__value {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		text-align: right;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.group-cell__value--mine {
		font-weight: 600;
		color: #32c48d;
	}

	.group-cell__dot {
		flex-shrink: 0;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background-color: rgb(250, 81, 81);
	}

	.group-cell__dot--soon {
		background-color: rgb(255, 141, 26);
	}

	.group-cell__value--urgent {
		color: rgb(250, 81, 81);
	}

	.group-cell__nudge {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		height: 15px;
		padding: 0 7px;
		border-radius: 8px;
		background-color: rgba(18, 183, 245, 0.12);
	}

	.group-cell__extra {
		flex-shrink: 0;
		white-space: nowrap;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.group-cell__nudged {
		flex-shrink: 0;
		white-space: nowrap;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.group-cell__nudge-text {
		font-size: 10px;
		line-height: 15px;
		color: #12b7f5;
	}

	.group-quit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 46px;
		margin: 16px 12px 0;
		border-radius: 12px;
		background-color: var(--qq-card);
		font-size: 14px;
		color: #fa5151;
	}

	.group-quit--join {
		color: #12b7f5;
		font-weight: 600;
	}

	.group-tip {
		margin-top: 12px;
		text-align: center;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.group-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 90;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.42);
	}

	.group-sheet {
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 18px 16px calc(16px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.group-sheet__title {
		display: block;
		font-size: 16px;
		font-weight: 600;
		text-align: center;
		color: var(--qq-text);
	}

	.group-sheet__sub {
		display: block;
		margin-top: 5px;
		text-align: center;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.group-sheet__note {
		margin-top: 14px;
		padding: 11px 12px;
		border-radius: 10px;
		background-color: rgba(250, 81, 81, 0.07);
		font-size: 12.5px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.group-sheet__actions {
		display: flex;
		gap: 10px;
		margin-top: 14px;
	}

	.group-sheet__btn {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		color: var(--qq-text-2);
	}

	.group-sheet__btn--danger {
		background-color: rgba(250, 81, 81, 0.1);
		color: #fa5151;
		font-weight: 600;
	}
</style>
