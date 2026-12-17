<script lang="ts" setup>
	import { computed, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import { useRemindTick } from '@/qq/use-remind-tick'
	import {
		findConversation,
		groupAlbumsOf,
		checkinWaitsOnlyMe,
		groupCheckinOf,
		groupCheckinTodayCount,
		groupTodosOf,
		groupRosterOf,
		nudgeTrailEntries,
		nudgeCooldownLeft,
		groupVotesOf,
		groupMetaOf,
		todoAllDone,
		todoWaitsOnlyMe,
		remindAlbumPendingCount,
		nudgeToastText,
		nudgeActText,
		albumAllUploaded,
		albumWaitsOnlyMe,
		voteWaitsOnlyMe,
		remindAlbumUploaders,
		remindTodoMembers,
		remindCheckinMembers,
		noticeUnreadMemberIds,
		remindNoticeMembers,
		remindCheckinPendingCount,
		remindTodoPendingCount,
	} from '@/qq/store'
	import { useGroupPageGuard } from '@/qq/group-page-guard'
	import { dueToday, dueTomorrow, isOverdue, remainingText } from '@/qq/group-due'

	const convId = ref('')
	/** 「还有 N 人没催」里的人数排除了冷却中的人，冷却过期得自己涨回来 */
	const remindTick = useRemindTick()
	const ensureGroup = useGroupPageGuard(() => convId.value)
	/** 从群信息「N 项待催」进来时带上的档位，落到顶部 tab 上 */
	const wantedTab = ref<'all' | 'late' | 'today' | 'nudge' | 'onlyme'>('all')

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (
			options?.filter === 'nudge' ||
			options?.filter === 'late' ||
			options?.filter === 'today' ||
			options?.filter === 'onlyme'
		) {
			wantedTab.value = options.filter
		}
		if (!ensureGroup()) return
	})

	const conv = computed(() => findConversation(convId.value))
	/** 四类事的公共分母：当前人数 + 已移出成员，和群待办 / 群投票 / 群相册页面同口径 */
	const baseOfConv = computed(() => (conv.value?.members || 128) + groupMetaOf(convId.value).removed.length)
	/** 还差几个人：不足 0 就按 0 算，别报负数 */
	const restOf = (base: number, done: number) => Math.max(0, base - done)

	interface TaskRow {
		key: string
		title: string
		sub: string
		tag: string
		tone: 'blue' | 'purple' | 'green' | 'orange'
		overdue: boolean
		/** 还没逾期但今天/明天就到点的，用橙/蓝标提前提醒 */
		soon: 'today' | 'tomorrow' | null
		/** 这条事里已经催过几个人（remindMap 的条目数） */
		nudged: number
		/** 催过谁、什么时候催的，按时间倒序，点「已催 N 人」时铺开看 */
		nudges: { id: string; name: string; at: string; cooling?: number }[]
		/** 这件事的活动类型：台账面板开着时据此实时重算蓝标 */
		cool?: { convId: string; kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
		/** 这件的催办记录（id → 催的时间），说明条算「还要等几分钟」时要用 */
		remindMap?: Record<string, string>
		/** 同一批人最多被催过几轮：行尾「已催 5 人 · 2 轮」用它，跟台账里每人「已催 N 次」对齐 */
		rounds?: number
		/** 台账副标题：默认「标签 · 标题」，公告这种标题本身很长的改成只写「群公告」 */
		sheetSub?: string
		/** 到点倒计时（「还剩 3 小时 28 分」/「已超时」），算不出来就是空串 */
		left: string
		/** 超时 / 今天到期的待办，行尾给一枚「催一下」，一键 @ 还没完成的成员 */
		canNudge: boolean
		/** 这条事还能催多少人（没完成、也不在冷却里），面板按钮上顺手报数 */
		pending: number
		/** 相册收齐 / 待办全员完工：不再有截止压力，标题后换一枚绿标 */
		done?: boolean
		/** 绿标文案：相册「已收齐」、待办「已完工」 */
		doneText?: string
		/** 这一条还差几个人（已收尾为 0），组头「最紧还差 N 人」用它 */
		rest: number
		/** 缺口正好只剩自己一个人：行内和组头都改说「只差你」 */
		onlyMe?: boolean
		go: () => void
	}

	/** 一件事被催过几轮：取被催过的成员里最多的次数 */
	function maxRounds(times?: Record<string, number>) {
		let n = 0
		Object.keys(times || {}).forEach((id) => {
			const v = times?.[id] || 0
			if (v > n) n = v
		})
		return n
	}

	/** remindMap（id → 催的时间）翻成台账行：最近催的排前面，还在 10 分钟冷却里的带上剩余分钟 */
	function nudgesOf(
		map: Record<string, string> | undefined,
		kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice',
		itemId?: string,
		times?: Record<string, number>
	) {
		void remindTick.value
		return nudgeTrailEntries(map, groupRosterOf(convId.value), times).map((entry) => ({
			...entry,
			cooling: nudgeCooldownLeft(convId.value, kind, itemId, entry.id),
		}))
	}

	function openPage(path: string, extra = '') {
		uni.navigateTo({ url: `/pages/qq/${path}/index?id=${convId.value}${extra}` })
	}

	/** 五类里自己负责的项，按待办 → 投票 → 相册 → 公告 → 签到排 */
	const groups = computed(() => {
		// 同一滴 tick：冷却一过期，「再催一轮 · 还有 N 人」要自己冒出来
		void remindTick.value
		const sections: { key: string; label: string; tone: TaskRow['tone']; rows: TaskRow[] }[] = []

		const todos = groupTodosOf(convId.value).filter((t) => t.assigneeId === 'me' && !t.joined)
		if (todos.length) {
			sections.push({
				key: 'todo',
				label: '群待办',
				tone: 'blue',
				// 已过截止的排前面，先处理最急的
				rows: [...todos]
					.sort((a, b) => Number(isOverdue(b.due)) - Number(isOverdue(a.due)))
					.map((t) => ({
						key: t.id,
						title: t.title,
						sub: (() => {
							const base = t.memberBase || conv.value?.members || 0
							// 只差你 = 别人都做完了，人数按「群人数 - 我」算，别读可能过头的累计数
							if (todoWaitsOnlyMe(t)) return `${Math.max(0, base - 1)} 人完成 · 只差你`
							return todoAllDone(t)
								? `${base} 人全部完成`
								: `${t.doneCount} 人完成 · 还差 ${restOf(base, t.doneCount)} 人`
						})(),
						tag: '待办',
						tone: 'blue' as const,
						overdue: !todoAllDone(t) && isOverdue(t.due),
						onlyMe: todoWaitsOnlyMe(t),
						soon: todoAllDone(t) || isOverdue(t.due)
							? null
							: dueToday(t.due)
								? 'today'
								: dueTomorrow(t.due)
									? 'tomorrow'
									: null,
						done: todoAllDone(t),
						doneText: '已完工',
						// 只差我时缺口就是 1 个人，别用可能超填的 doneCount 相减
						rest: todoWaitsOnlyMe(t) ? 1 : restOf(t.memberBase || conv.value?.members || 0, t.doneCount),
						nudged: Object.keys(t.remindMap || {}).length,
						nudges: nudgesOf(t.remindMap, 'todo', t.id, t.remindTimes),
						cool: { convId: convId.value, kind: 'todo', itemId: t.id },
						remindMap: t.remindMap,
						rounds: maxRounds(t.remindTimes),
						left: todoAllDone(t) ? '' : remainingText(t.due),
						// 和相册同一个口径：还有没做完的人就能催，不再等「过点或今天到点」
						// 全员做完 / 都在 10 分钟冷却里时依旧是 0，按钮点了只会回一句没人可催
						canNudge: remindTodoPendingCount(convId.value, t.id) > 0,
						pending: remindTodoPendingCount(convId.value, t.id),
						go: () => openPage('group-todo', `&open=${t.id}`),
					})),
			})
		}

		const votes = groupVotesOf(convId.value).filter((v) => v.assigneeId === 'me' && !v.closed)
		if (votes.length) {
			sections.push({
				key: 'vote',
				label: '群投票',
				tone: 'purple',
				rows: [...votes]
					.sort((a, b) => Number(isOverdue(b.deadline)) - Number(isOverdue(a.deadline)))
					.map((v) => {
						const total = v.options.reduce((n, o) => n + o.votes, 0)
						return {
							key: v.id,
							title: v.title,
							sub: voteWaitsOnlyMe(v)
								// 只差你一票时别人已经全投过，票数可能被演示数据压低，按群人数减一报更不会自相矛盾
								? `${Math.max(0, baseOfConv.value - 1)} 人已投 · 只差你`
								: restOf(baseOfConv.value, total) === 0
									? `${baseOfConv.value} 人全部投过`
									: `${total} 人已投 · 还差 ${restOf(baseOfConv.value, total)} 人`,
							tag: '投票',
							tone: 'purple' as const,
							onlyMe: voteWaitsOnlyMe(v),
							// 全员投完了就别再标「超时未催」，那是在催一个已经不存在的缺口
							overdue: restOf(baseOfConv.value, total) > 0 && isOverdue(v.deadline),
							soon:
								restOf(baseOfConv.value, total) === 0 || isOverdue(v.deadline)
									? null
									: dueToday(v.deadline)
										? 'today'
										: dueTomorrow(v.deadline)
											? 'tomorrow'
											: null,
							nudged: Object.keys(v.remindMap || {}).length,
							nudges: nudgesOf(v.remindMap, 'vote', v.id, v.remindTimes),
							cool: { convId: convId.value, kind: 'vote', itemId: v.id },
							remindMap: v.remindMap,
							rounds: maxRounds(v.remindTimes),
							// 全员投完了就没什么可倒计时的了，再挂「已超时」会和副标题打架
							left: restOf(baseOfConv.value, total) === 0 ? '' : remainingText(v.deadline),
							canNudge: false,
							pending: 0,
							rest: voteWaitsOnlyMe(v) ? 1 : restOf(baseOfConv.value, total),
							go: () => openPage('group-vote', `&open=${v.id}`),
						}
					}),
			})
		}

		const albums = groupAlbumsOf(convId.value).filter((a) => a.assigneeId === 'me')
		if (albums.length) {
			sections.push({
				key: 'album',
				label: '群相册',
				tone: 'green',
				// 过点的相册排前面，和待办、投票同一个顺序
				rows: [...albums]
					.sort((a, b) => Number(isOverdue(b.due || '')) - Number(isOverdue(a.due || '')))
					.map((a) => {
						const due = a.due || ''
						const late = !!due && isOverdue(due)
						return {
							key: a.id,
							title: a.name,
							sub: albumAllUploaded(a)
								? `${a.photos.length} 张照片 · 全员已传`
								: albumWaitsOnlyMe(a)
									? `${a.photos.length} 张照片 · 只差你这一张`
									: `${a.photos.length} 张照片 · 还差 ${restOf(baseOfConv.value, (a.uploaders || []).length)} 人`,
							tag: '相册',
							tone: 'green' as const,
							onlyMe: albumWaitsOnlyMe(a),
							overdue: !albumAllUploaded(a) && late,
							soon: albumAllUploaded(a) || !due || late
								? null
								: dueToday(due)
									? 'today'
									: dueTomorrow(due)
										? 'tomorrow'
										: null,
							done: albumAllUploaded(a),
							nudged: Object.keys(a.remindMap || {}).length,
							nudges: nudgesOf(a.remindMap, 'album', a.id, a.remindTimes),
							cool: { convId: convId.value, kind: 'album', itemId: a.id },
							remindMap: a.remindMap,
							rounds: maxRounds(a.remindTimes),
							left: albumAllUploaded(a) || !due ? '' : remainingText(due),
							// 不再等「过点或今天到点」：只要这本相册还有没传的人，负责的人就能再催一轮
							canNudge: remindAlbumPendingCount(convId.value, a.id) > 0,
							pending: remindAlbumPendingCount(convId.value, a.id),
							rest: albumWaitsOnlyMe(a) ? 1 : restOf(baseOfConv.value, (a.uploaders || []).length),
							go: () => openPage('group-album', `&open=${a.id}`),
						}
					}),
			})
		}

		// 我发的公告：还有没确认已读的人，就得我盯着催
		const noticeText = conv.value?.notice || ''
		if (noticeText && conv.value?.noticeOwner === 'me') {
			const noticeTotal = conv.value?.members || baseOfConv.value
			const noticeRead = (conv.value?.noticeReadIds || []).length
			const noticeUnread = Math.max(0, noticeTotal - noticeRead)
			// 我不在已读里时，「还差的人」里有一个是我自己，催不动也不该催
			const noticeOthers = Math.max(0, noticeUnread - ((conv.value?.noticeReadIds || []).includes('me') ? 0 : 1))
			const noticeMap = conv.value?.noticeRemindMap
			sections.push({
				key: 'notice',
				label: '群公告',
				tone: 'blue',
				rows: [
					{
						key: 'notice',
						title: noticeText,
						// 副标题要跟「今天 09:30」挤在同一行：375 上「还有 31 人没确认」会被省略号砍掉一半
						sub: `已读 ${noticeRead}/${noticeTotal} · ${noticeOthers ? `${noticeOthers} 人未确认` : '其他人都确认了'}`,
						tag: '公告',
						tone: 'blue' as const,
						overdue: false,
						soon: null,
						nudged: Object.keys(noticeMap || {}).length,
						nudges: nudgesOf(noticeMap, 'notice', undefined, conv.value?.noticeRemindTimes),
						// 面板副标题只说「群公告」：正文太长，塞进去只会被省略号吃掉
						sheetSub: '群公告',
						cool: { convId: convId.value, kind: 'notice' },
						remindMap: noticeMap,
						rounds: maxRounds(conv.value?.noticeRemindTimes),
						left: conv.value?.noticeUpdatedAt || '',
						canNudge: noticeUnreadMemberIds(convId.value).length > 0,
						pending: noticeUnreadMemberIds(convId.value).length,
						rest: noticeOthers,
						go: () => openPage('notice'),
					},
				],
			})
		}

		if (groupCheckinOf(convId.value).assigneeId === 'me') {
			const checkinOnlyMe = checkinWaitsOnlyMe(convId.value)
			sections.push({
				key: 'checkin',
				label: '今日签到',
				tone: 'orange',
				rows: [
					{
						key: 'checkin',
						title: '今天还没来签到的人',
						sub: (() => {
							const done = groupCheckinTodayCount(convId.value)
							// 只差你一个没签 = 其余全员已签，人数按群人数减一报
							if (checkinOnlyMe) return `今日 ${Math.max(0, baseOfConv.value - 1)} 人已签 · 只差你`
							const rest = restOf(baseOfConv.value, done)
							return rest === 0 ? `今日 ${done} 人全签到了` : `今日 ${done} 人已签 · 还差 ${rest} 人`
						})(),
						tag: '签到',
						tone: 'orange' as const,
						overdue: false,
						onlyMe: checkinOnlyMe,
						soon: null,
						nudged: Object.keys(groupCheckinOf(convId.value).remindMap || {}).length,
						nudges: nudgesOf(groupCheckinOf(convId.value).remindMap, 'checkin', undefined, groupCheckinOf(convId.value).remindTimes),
						cool: { convId: convId.value, kind: 'checkin' },
						left: '',
						// 签到不看指派之后的冷却：只要还有没签、又没被催过的人，这一行就能催
						canNudge: remindCheckinPendingCount(convId.value) > 0,
						pending: remindCheckinPendingCount(convId.value),
						// 只差我时缺口就是 1 个人，别用可能被模拟计数带偏的人数相减
						rest: checkinOnlyMe ? 1 : restOf(baseOfConv.value, groupCheckinTodayCount(convId.value)),
						go: () => openPage('group-checkin', '&open=pending'),
					},
				],
			})
		}

		// 组头补一句最紧的缺口：按组内行的顺序取第一条还没收尾的
		return sections.map((section) => {
			const first = section.rows.find((row) => row.rest > 0)
			return {
				...section,
				gap: first?.rest || 0,
				// 缺口只有我自己时，组头也别再报数字
				gapOnlyMe: !!first?.onlyMe,
			}
		})
	})

	/** 我负责的件超时 / 今天到期时，就地 @ 还没完成的成员（一次最多 5 人） */
	function nudgeRow(row: TaskRow) {
		if (row.tag === '相册') {
			const count = remindAlbumUploaders(convId.value, row.key)
			uni.showToast({
				title: count
					? nudgeToastText('album', count, remindAlbumPendingCount(convId.value, row.key))
					: '这些成员 10 分钟内都催过了',
				icon: 'none',
			})
			return
		}
		if (row.tag === '签到') {
			const count = remindCheckinMembers(convId.value)
			uni.showToast({
				title: count
					? nudgeToastText('checkin', count, remindCheckinPendingCount(convId.value))
					: '这些成员 10 分钟内都催过了',
				icon: 'none',
			})
			return
		}
		if (row.tag === '公告') {
			const count = remindNoticeMembers(convId.value, noticeUnreadMemberIds(convId.value))
			uni.showToast({
				title: count
					? nudgeToastText('notice', count, noticeUnreadMemberIds(convId.value).length)
					: '这些人 10 分钟内都催过了',
				icon: 'none',
			})
			return
		}
		if (row.tag !== '待办') return
		const count = remindTodoMembers(convId.value, row.key)
		uni.showToast({
			title: count
				? nudgeToastText('todo', count, remindTodoPendingCount(convId.value, row.key))
				: '这些成员 10 分钟内都催过了',
			icon: 'none',
		})
	}

	/** 点「已催 N 人」铺开的面板：只记事的 key，明细实时从 store 派生，补催后自动长出来 */
	const nudgeKey = ref('')

	const panelRow = computed(() =>
		nudgeKey.value ? groups.value.flatMap((section) => section.rows).find((row) => row.key === nudgeKey.value) : undefined
	)

	function openNudges(row: TaskRow) {
		if (!row.nudged) return
		nudgeKey.value = row.key
	}

	function closeNudges() {
		nudgeKey.value = ''
	}

	/** 面板里直接补催下一批还没被催过的成员 */
	function nudgeAgain() {
		const row = panelRow.value
		if (!row) return
		if (row.tag === '相册') {
			const count = remindAlbumUploaders(convId.value, row.key)
			uni.showToast({
				title: count
					? nudgeToastText('album', count, remindAlbumPendingCount(convId.value, row.key))
					: '这些成员 10 分钟内都催过了',
				icon: 'none',
			})
			return
		}
		if (row.tag === '签到') {
			const count = remindCheckinMembers(convId.value)
			uni.showToast({
				title: count
					? nudgeToastText('checkin', count, remindCheckinPendingCount(convId.value))
					: '这些成员 10 分钟内都催过了',
				icon: 'none',
			})
			return
		}
		if (row.tag === '公告') {
			const count = remindNoticeMembers(convId.value, noticeUnreadMemberIds(convId.value))
			uni.showToast({
				title: count
					? nudgeToastText('notice', count, noticeUnreadMemberIds(convId.value).length)
					: '这些人 10 分钟内都催过了',
				icon: 'none',
			})
			return
		}
		if (row.tag !== '待办') return
		const count = remindTodoMembers(convId.value, row.key)
		uni.showToast({
			title: count
				? nudgeToastText('todo', count, remindTodoPendingCount(convId.value, row.key))
				: '这些成员 10 分钟内都催过了',
			icon: 'none',
		})
	}

	const total = computed(() => groups.value.reduce((n, s) => n + s.rows.length, 0))
	/** 分区里有几件事既超时又没催过，分部标题顺手点出来 */
	const urgentCount = (section: { rows: TaskRow[] }) =>
		section.rows.filter((row) => row.overdue && !row.nudged).length

	/** 全页急件总数，hero 副标题按它换口吻 */
	const urgentTotal = computed(() =>
		groups.value.reduce((n, section) => n + urgentCount(section), 0)
	)

	/** 今天到期但还没逾期的件数：hero 用温和一点的口吻 */
	const todayTotal = computed(() =>
		groups.value.reduce((n, section) => n + section.rows.filter((row) => row.soon === 'today').length, 0)
	)

	/** 今天到期里最紧的那件，hero 顺带把它的倒计时报出来 */
	const nearestLeft = computed(() => {
		const rows = groups.value.flatMap((section) =>
			section.rows.filter((row) => row.soon === 'today' && row.left)
		)
		return rows.length ? rows[0].left : ''
	})

	/** 顶部压力筛选：全部 / 待我催办 / 已超时 / 今天到期，有对应件时才出这一档 */
	const tab = ref<'all' | 'late' | 'today' | 'nudge' | 'onlyme'>('all')

	/**
	 * 还能接着催的件：`canNudge` 已经把「全员做完、还剩的人都在冷却里」算成 false，
	 * 所以不用再附加「一次都没催过」——催过 5 人还剩 88 人的，照样待办。
	 */
	const canNudgeNow = (row: TaskRow) => row.canNudge
	const nudgeTotal = computed(() =>
		groups.value.reduce((n, section) => n + section.rows.filter(canNudgeNow).length, 0)
	)

	const lateTotal = computed(() =>
		groups.value.reduce((n, section) => n + section.rows.filter((row) => row.overdue).length, 0)
	)

	const shownGroups = computed(() => {
		if (tab.value === 'all') return groups.value
		const hit = (row: TaskRow) =>
			tab.value === 'late'
				? row.overdue
				: tab.value === 'today'
					? row.soon === 'today'
					: tab.value === 'nudge'
						? canNudgeNow(row)
						: tab.value === 'onlyme'
							? row.onlyMe
							: true
		return groups.value
			.map((section) => {
				const rows = section.rows.filter(hit)
				// 「已超时」档里把一次都没催过的顶到前面：顶部「催第一条」点下去，必须是眼睛看到的这一行
				const ordered =
					tab.value === 'late' ? rows.slice().sort((a, b) => Number(!!a.nudged) - Number(!!b.nudged)) : rows
				return { ...section, rows: ordered }
			})
			.filter((section) => section.rows.length)
	})

	/** 「已超时」档里一次都没催过的那些：跟着显示顺序走，说明条点名的那条和第一行永远是同一件 */
	const lateUnnudged = computed(() =>
		shownGroups.value.flatMap((section) => section.rows).filter((row) => row.overdue && !row.nudged)
	)

	/** 这行被催过的人里，最短的那份冷却还剩几分钟（0 = 都过了，或者算不出来） */
	function rowCoolLeft(row: TaskRow) {
		if (!row.cool || row.cool.kind === 'notice') return 0
		let min = 0
		nudgesOf(row.remindMap, row.cool.kind, row.cool.itemId).forEach((entry) => {
			if (entry.cooling > 0 && (!min || entry.cooling < min)) min = entry.cooling
		})
		return min
	}

	/** 超时件全催过一轮、还在冷却里：说明条改报等待时间，别就那么空掉 */
	const lateCoolLeft = computed(() => {
		void remindTick.value
		if (!lateTotal.value || lateUnnudged.value.length) return 0
		let min = 0
		shownGroups.value
			.flatMap((section) => section.rows)
			.filter((row) => row.overdue)
			.forEach((row) => {
				const left = rowCoolLeft(row)
				if (left > 0 && (!min || left < min)) min = left
			})
		return min
	})

	/**
	 * 「已超时」档说明条右边那一下：还有没催过的先催它；都催过一轮就在冷却里报等待时长；
	 * 冷却一过，同一个位置换成「再催一轮」，接着挑还没被催过的人。
	 */
	const lateNotice = computed(() => {
		if (lateUnnudged.value.length)
			return { text: `${lateUnnudged.value.length} 件超时还没催过`, act: '催第一条', cool: false }
		if (!lateTotal.value) return null
		const left = lateCoolLeft.value
		if (left) return { text: `${lateTotal.value} 件超时都催过了`, act: `${left} 分钟后可再提醒`, cool: true }
		return { text: `${lateTotal.value} 件超时都催过了`, act: '再催一轮', cool: true }
	})

	function lateAct() {
		if (lateUnnudged.value.length) return nudgeRow(lateUnnudged.value[0])
		if (lateCoolLeft.value) {
			uni.showToast({ title: `刚催过，${lateCoolLeft.value} 分钟后再提醒`, icon: 'none' })
			return
		}
		const next = shownGroups.value
			.flatMap((section) => section.rows)
			.find((row) => row.overdue && canNudgeNow(row))
		if (next) return nudgeRow(next)
		uni.showToast({ title: '这几件都催过了', icon: 'none' })
	}

	const shownTotal = computed(() => shownGroups.value.reduce((n, section) => n + section.rows.length, 0))

	/** 手上这些件里，缺口只剩自己一个人的有几件 */
	const onlyMeTotal = computed(() =>
		groups.value.reduce((n, section) => n + section.rows.filter((row) => row.onlyMe).length, 0)
	)

	// 当前这档被催空 / 被清空时，自动回到「全部」，避免停在一个消失了 tab 的空列表上
	const healTab = () => {
		if (tab.value === 'nudge' && !nudgeTotal.value) tab.value = 'all'
		else if (tab.value === 'late' && !lateTotal.value) tab.value = 'all'
		else if (tab.value === 'today' && !todayTotal.value) tab.value = 'all'
		else if (tab.value === 'onlyme' && !onlyMeTotal.value) tab.value = 'all'
	}
	// 深链带档位进来时先落档，再当场校验这一档有没有货：被催空的档位没有「变化」可等，不能只靠计数 watch
	/** hero 那行「其中 N 件只差你」也是一枚入口：点它就是切到「只差你」档，顺手把列表滚上来 */
	const pickOnlyMe = () => {
		if (!onlyMeTotal.value) return
		tab.value = 'onlyme'
		uni.pageScrollTo({ selector: '#tasks-tabs', duration: 220 })
	}
	/** 深链落档后，最急的那条闪一下，免得进来只看到一片列表还得自己找 */
	const focusKey = ref('')
	let focusDone = false

	watch(
		wantedTab,
		(value) => {
			tab.value = value
			healTab()
		},
		{ immediate: true }
	)

	// 列表是异步算出来的：等它第一次有内容再闪，只有带档位深链进来才闪
	watch(
		shownGroups,
		(groupsNow) => {
			if (focusDone || wantedTab.value === 'all') return
			const first = groupsNow[0]?.rows[0]
			if (!first) return
			focusDone = true
			focusKey.value = first.key
			setTimeout(() => {
				focusKey.value = ''
			}, 2400)
		},
		{ immediate: true }
	)
	// 催空一件后计数会变，这时再把停在空档上的 tab 收回来
	watch([lateTotal, todayTotal, nudgeTotal, onlyMeTotal], healTab)

	const heroSub = computed(() => {
		const name = conv.value ? conv.value.name : '当前群'
		if (urgentTotal.value) return `${name} · ${urgentTotal.value} 件超时还没催，先处理它们`
		if (todayTotal.value) {
			const tail = nearestLeft.value ? `，最近一件${nearestLeft.value}` : '，别拖到晚上'
			return `${name} · 今天有 ${todayTotal.value} 件要截止${tail}`
		}
		return `${name} · 催办时你会排在 @ 列表第一位`
	})
</script>

<template>
	<view class="qq-page tasks-page">
		<qq-navbar title="我负责的事" bg="#F7F8FA" />

		<view class="tasks-hero">
			<view class="tasks-hero__main">
				<text class="tasks-hero__num">{{ total }}</text>
				<text class="tasks-hero__label">件在你手上</text>
			</view>
			<text class="tasks-hero__sub">{{ heroSub }}</text>
			<view v-if="onlyMeTotal" class="tasks-hero__onlyme" @tap="pickOnlyMe">
				<text class="tasks-hero__onlyme-text">其中 {{ onlyMeTotal }} 件只差你，点开就能收尾</text>
				<tn-icon name="right" size="9px" color="#ffe1b8" />
			</view>
		</view>

		<view id="tasks-tabs" v-if="lateTotal || todayTotal || nudgeTotal || onlyMeTotal" class="tasks-tabs">
			<view class="tasks-tab" :class="{ 'tasks-tab--on': tab === 'all' }" @tap="tab = 'all'">
				<text class="tasks-tab__text">全部 {{ total }}</text>
			</view>
			<view
				v-if="nudgeTotal"
				class="tasks-tab tasks-tab--nudge"
				:class="{ 'tasks-tab--on': tab === 'nudge' }"
				@tap="tab = 'nudge'"
			>
				<text class="tasks-tab__text">待我催办 {{ nudgeTotal }}</text>
			</view>
			<view
				v-if="lateTotal"
				class="tasks-tab tasks-tab--late"
				:class="{ 'tasks-tab--on': tab === 'late' }"
				@tap="tab = 'late'"
			>
				<text class="tasks-tab__text">已超时 {{ lateTotal }}</text>
			</view>
			<view
				v-if="todayTotal"
				class="tasks-tab tasks-tab--today"
				:class="{ 'tasks-tab--on': tab === 'today' }"
				@tap="tab = 'today'"
			>
				<text class="tasks-tab__text">今天截止 {{ todayTotal }}</text>
			</view>
			<view
				v-if="onlyMeTotal"
				class="tasks-tab tasks-tab--onlyme"
				:class="{ 'tasks-tab--on': tab === 'onlyme' }"
				@tap="tab = 'onlyme'"
			>
				<text class="tasks-tab__text">只差你 {{ onlyMeTotal }}</text>
			</view>
		</view>

		<view
			v-if="tab === 'late' && lateNotice"
			class="tasks-notice"
			:class="{ 'tasks-notice--cool': lateNotice.cool }"
			@tap="lateAct()"
		>
			<text class="tasks-notice__text">{{ lateNotice.text }}</text>
			<text class="tasks-notice__act">{{ lateNotice.act }}</text>
		</view>

		<view v-for="section in shownGroups" :key="section.key" class="tasks-group">
			<view class="tasks-group__head">
				<text class="tasks-group__label">{{ section.label }}</text>
				<!-- 只有一行时行内已经在报缺口，组头再说一遍是废话 -->
				<text v-if="section.rows.length > 1 && section.gap" class="tasks-group__gap"
					>最紧{{ section.gapOnlyMe ? '只差你' : `还差 ${section.gap} 人` }}</text
				>
				<text v-if="urgentCount(section)" class="tasks-group__urgent">{{ urgentCount(section) }} 件超时未催</text>
				<text class="tasks-group__count">{{ section.rows.length }} 件</text>
			</view>
			<view
				v-for="row in section.rows"
				:key="row.key"
				class="tasks-row"
				:class="{ 'tasks-row--focus': row.key === focusKey }"
				@tap="row.go"
			>
				<view class="tasks-row__tag" :class="'tasks-row__tag--' + row.tone">
					<text class="tasks-row__tag-text">{{ row.tag }}</text>
				</view>
				<view class="tasks-row__main">
					<view class="tasks-row__title-row">
						<text class="tasks-row__title">{{ row.title }}</text>
						<text v-if="row.done" class="tasks-row__soon tasks-row__soon--done">{{ row.doneText || '已收齐' }}</text>
						<text v-else-if="row.overdue" class="tasks-row__overdue">{{ row.nudged ? '已超时' : '超时未催' }}</text>
						<text v-if="row.nudged" class="tasks-row__nudged" @tap.stop="openNudges(row)"
							>已催 {{ row.nudged }} 人{{ row.rounds && row.rounds > 1 ? ` · ${row.rounds} 轮` : '' }}</text
						>
						<text v-if="row.soon" class="tasks-row__soon" :class="`tasks-row__soon--${row.soon}`">
							{{ row.soon === 'today' ? '今天截止' : '明天截止' }}
						</text>
					</view>
					<view class="tasks-row__sub">
						<text class="tasks-row__sub-text" :class="{ 'tasks-row__sub-text--act': row.onlyMe }">{{
							row.sub
						}}</text>
						<text
							v-if="row.left"
							class="tasks-row__left"
							:class="row.overdue ? 'tasks-row__left--late' : `tasks-row__left--${row.soon || 'today'}`"
							>{{ row.left }}</text
						>
					</view>
				</view>
				<view
					v-if="row.canNudge"
					class="tasks-row__nudge"
					:class="{ 'tasks-row__nudge--late': row.overdue }"
					@tap.stop="nudgeRow(row)"
				>
					<text class="tasks-row__nudge-text">催一下</text>
				</view>
				<tn-icon v-else name="right" size="12px" color="#C9CDD4" />
			</view>
		</view>

		<view v-if="total && !shownTotal" class="tasks-blank" @tap="tab = 'all'">
			<text class="tasks-blank__text">这一档暂时没有事，点一下回到全部</text>
		</view>

		<qq-empty
			v-if="!total"
			icon="check"
			title="暂时没有你负责的事"
			sub="待办、投票、相册、公告、签到，指派给自己就会出现"
		/>

		<qq-nudge-sheet
			v-if="panelRow"
			:sub="panelRow.sheetSub || `${panelRow.tag} · ${panelRow.title}`"
			:entries="panelRow.nudges"
			:cool="panelRow.cool"
			:act-text="panelRow.canNudge ? nudgeActText(panelRow.pending) : ''"
			:act-done="!panelRow.pending"
			:late="panelRow.overdue"
			@close="closeNudges"
			@act="nudgeAgain"
		/>

		<text class="tasks-footer">指派给自己后，这里和群信息页的「你负责 N 项」同步</text>
	</view>
</template>

<style lang="scss" scoped>
	.tasks-page {
		padding-bottom: 28px;
	}

	.tasks-hero {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 10px 12px 0;
		padding: 16px;
		border-radius: 14px;
		background: linear-gradient(120deg, #4776e6, #12b7f5);
	}

	.tasks-hero__main {
		display: flex;
		align-items: baseline;
		gap: 6px;
	}

	.tasks-hero__num {
		font-size: 26px;
		font-weight: 700;
		line-height: 30px;
		color: #ffffff;
	}

	.tasks-hero__label {
		font-size: 13px;
		color: rgba(255, 255, 255, 0.92);
	}

	.tasks-hero__sub {
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.78);
	}

	.tasks-hero__onlyme {
		display: flex;
		align-self: flex-start;
		align-items: center;
		gap: 2px;
		margin-left: -6px;
		padding: 2px 7px 2px 6px;
		border-radius: 999px;
		background-color: rgba(255, 225, 184, 0.16);
	}

	.tasks-hero__onlyme-text {
		font-size: 10.5px;
		font-weight: 600;
		color: #ffe1b8;
	}

	.tasks-tabs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin: 10px 12px 0;
	}

	.tasks-tab {
		height: 24px;
		padding: 0 10px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.tasks-tab__text {
		font-size: 11px;
		line-height: 24px;
		color: var(--qq-text-3);
	}

	.tasks-tab--on {
		background-color: rgba(18, 183, 245, 0.12);
	}

	.tasks-tab--on .tasks-tab__text {
		color: #12b7f5;
	}

	.tasks-tab--late .tasks-tab__text {
		color: #fa5151;
	}

	.tasks-tab--late.tasks-tab--on {
		background-color: rgba(250, 81, 81, 0.12);
	}

	.tasks-tab--today .tasks-tab__text {
		color: #ff8d1a;
	}

	.tasks-tab--today.tasks-tab--on {
		background-color: rgba(255, 141, 26, 0.12);
	}

	.tasks-tab--nudge .tasks-tab__text {
		color: #fa5151;
		font-weight: 600;
	}

	.tasks-tab--nudge.tasks-tab--on {
		background-color: #fa5151;
	}

	.tasks-tab--nudge.tasks-tab--on .tasks-tab__text {
		color: #ffffff;
	}

	.tasks-tab--onlyme .tasks-tab__text {
		color: #ff8f1a;
		font-weight: 600;
	}

	.tasks-tab--onlyme.tasks-tab--on {
		background-color: #ff8f1a;
	}

	.tasks-tab--onlyme.tasks-tab--on .tasks-tab__text {
		color: #ffffff;
	}

	.tasks-blank {
		margin: 10px 12px 0;
		padding: 16px;
		border-radius: 14px;
		text-align: center;
		background-color: var(--qq-card);
	}

	.tasks-blank__text {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.tasks-row__sub {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 2px;
	}

	.tasks-row__sub-text {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	/* 只剩自己一个人没做：这句从「报缺口」变成「点我」，跟待办卡同一个橙 */
	.tasks-row__sub-text--act {
		color: #ff8f1a;
	}

	.tasks-row__left {
		flex: none;
		font-size: 10.5px;
		font-weight: 600;
	}

	.tasks-row__left--late {
		color: #fa5151;
	}

	.tasks-row__left--today {
		color: #ff8d1a;
	}

	.tasks-row__left--tomorrow {
		color: #4080c8;
	}

	.tasks-row__nudge {
		flex: none;
		height: 24px;
		padding: 0 10px;
		border-radius: 12px;
		background-color: rgba(255, 141, 26, 0.12);
	}

	.tasks-row__nudge--late {
		background-color: rgba(250, 81, 81, 0.12);
	}

	.tasks-row__nudge-text {
		font-size: 11px;
		line-height: 24px;
		color: #ff8d1a;
	}

	.tasks-row__nudge--late .tasks-row__nudge-text {
		color: #fa5151;
	}

	.tasks-notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 28px;
		margin: 10px 12px 0;
		padding: 0 10px;
		border-radius: 9px;
		background-color: rgba(18, 183, 245, 0.08);
	}

	.tasks-notice__text {
		font-size: 10.5px;
		line-height: 14px;
		color: #12b7f5;
	}

	.tasks-notice__act {
		font-size: 10.5px;
		font-weight: 600;
		line-height: 14px;
		color: #12b7f5;
	}

	// 都催过一轮、还在冷却里：整条退成灰蓝，等时间自己走完
	.tasks-notice--cool {
		background-color: rgba(18, 183, 245, 0.05);
	}

	.tasks-notice--cool .tasks-notice__text,
	.tasks-notice--cool .tasks-notice__act {
		color: #8a9199;
	}

	.tasks-group {
		margin: 12px 12px 0;
		padding: 4px 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.tasks-group__head {
		display: flex;
		align-items: center;
		padding: 10px 0 6px;
	}

	.tasks-group__label {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.tasks-group__gap {
		margin-left: 6px;
		font-size: 10px;
		color: #ff8f1a;
	}

	.tasks-group__urgent {
		margin-left: auto;
		font-size: 10px;
		color: #fa5151;
	}

	.tasks-group__gap + .tasks-group__urgent {
		margin-left: auto;
	}

	.tasks-group__urgent + .tasks-group__count {
		margin-left: 8px;
	}

	.tasks-group__count {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.tasks-row--focus {
		animation: tasks-row-focus 2.4s ease-out both;
	}

	@keyframes tasks-row-focus {
		0% {
			background-color: rgba(255, 143, 26, 0.16);
			box-shadow: inset 3px 0 0 #ff8f1a;
		}
		70% {
			background-color: rgba(255, 143, 26, 0.12);
			box-shadow: inset 3px 0 0 #ff8f1a;
		}
		100% {
			background-color: transparent;
			box-shadow: inset 3px 0 0 rgba(255, 143, 26, 0);
		}
	}

	.tasks-row {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 0;
		border-top: 1px solid var(--qq-line);
	}

	.tasks-row__tag {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 20px;
		border-radius: 6px;
	}

	.tasks-row__tag-text {
		font-size: 10px;
		color: #ffffff;
	}

	.tasks-row__tag--blue {
		background-color: rgba(71, 118, 230, 0.9);
	}

	.tasks-row__tag--purple {
		background-color: rgba(142, 84, 233, 0.9);
	}

	.tasks-row__tag--green {
		background-color: rgba(50, 196, 141, 0.9);
	}

	.tasks-row__tag--orange {
		background-color: rgba(255, 159, 28, 0.9);
	}

	.tasks-row__main {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.tasks-row__title-row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.tasks-row__overdue {
		flex-shrink: 0;
		height: 15px;
		padding: 0 5px;
		border-radius: 7px;
		background-color: rgba(250, 81, 81, 0.12);
		font-size: 9px;
		line-height: 15px;
		color: #fa5151;
	}

	.tasks-row__soon {
		flex-shrink: 0;
		padding: 0 5px;
		height: 15px;
		line-height: 15px;
		border-radius: 4px;
		font-size: 9px;
	}

	.tasks-row__soon--today {
		color: rgb(255, 141, 26);
		background-color: rgba(255, 141, 26, 0.14);
	}

	.tasks-row__soon--tomorrow {
		color: rgb(64, 128, 200);
		background-color: rgba(64, 128, 200, 0.12);
	}

	.tasks-row__soon--done {
		color: rgb(50, 196, 141);
		background-color: rgba(50, 196, 141, 0.12);
	}

	.tasks-row__nudged {
		flex-shrink: 0;
		height: 15px;
		padding: 0 5px;
		border-radius: 7px;
		background-color: rgba(18, 183, 245, 0.12);
		font-size: 9px;
		line-height: 15px;
		color: #12b7f5;
	}

	.tasks-row__title {
		font-size: 13px;
		color: var(--qq-text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tasks-row__sub {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.tasks-footer {
		display: block;
		margin-top: 16px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}
</style>
