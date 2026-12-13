/* 群互动演示数据：群待办 / 群投票 / 群相册 / 群签到 */
import { virtualIds } from './group-roster-seed'
import type {
	QQGroupAlbum,
	QQGroupCheckin,
	QQGroupTodo,
	QQGroupVote,
} from './types'

export const groupTodos: QQGroupTodo[] = [
	{
		id: 'gt1',
		convId: 'c3',
		title: '确认 Q4 需求评审最终排期',
		creatorId: 'u_linjiahe',
		due: '今天 18:00',
		done: false,
		joined: false,
		doneCount: 86,
		doneIds: [
			'u_linjiahe',
			'u_suwan',
			'u_xujiashu',
			'u_chenyu',
			'u_zhengyinuo',
			'u_yansiyuan',
			'u_songqinghe',
			...virtualIds('c3', 79),
		],
		memberBase: 128,
		createdAt: '今天 09:32',
		sharedAt: '12:43',
	},
	{
		id: 'gt2',
		convId: 'c3',
		title: '补齐首页 / 消息页高保真交互稿',
		creatorId: 'u_suwan',
		due: '明天 12:00',
		done: false,
		joined: false,
		doneCount: 34,
		doneIds: ['u_suwan', 'u_xujiashu', 'u_yansiyuan', ...virtualIds('c3', 31)],
		memberBase: 128,
		// 我盯着的、明天中午才到点：演示「还没到截止也能提前催一轮」
		assigneeId: 'me',
		createdAt: '今天 08:50',
	},
	{
		id: 'gt3',
		convId: 'c3',
		title: '提交本周迭代验收清单',
		creatorId: 'u_chenyu',
		due: '周五 17:00',
		done: true,
		joined: true,
		doneCount: 52,
		doneIds: ['u_linjiahe', 'u_chenyu', 'u_songqinghe', 'me', ...virtualIds('c3', 48)],
		memberBase: 128,
		createdAt: '昨天 19:10',
	},
	{
		id: 'gt4',
		convId: 'c5',
		title: '统一组件命名规范并同步到文档',
		creatorId: 'u_xujiashu',
		due: '明天 20:00',
		done: false,
		joined: false,
		doneCount: 5,
		doneIds: ['u_xujiashu', 'u_suwan', 'u_chenyu'],
		memberBase: 9,
		// 和 gt5 一起构成「两条待办、两个负责人」：明天到点，先催逾期的 gt5，再轮到这条
		assigneeId: 'u_zhengyinuo',
		createdAt: '今天 10:05',
	},
	{
		// 已经催过两轮的：u_yansiyuan 累计 2 次、u_lizhixia 1 次，行尾据此显示「已催 2 次」/「已提醒 09:42」
		id: 'gt5',
		convId: 'c5',
		title: '把设计规范-v2.sketch 拆成独立组件库',
		creatorId: 'u_xujiashu',
		due: '周四 18:00',
		done: false,
		joined: false,
		doneCount: 2,
		doneIds: ['u_xujiashu', 'u_suwan'],
		memberBase: 9,
		assigneeId: 'u_yansiyuan',
		createdAt: '今天 09:20',
		remindMap: { u_yansiyuan: '今天 08:40', u_lizhixia: '今天 08:42' },
		remindTimes: { u_yansiyuan: 2, u_lizhixia: 1 },
	},
	{
		id: 'gt6',
		convId: 'c5',
		title: '导出 11 月组件变更清单给设计',
		creatorId: 'u_chenyu',
		due: '今天 12:00',
		done: true,
		joined: true,
		doneCount: 7,
		doneIds: ['u_chenyu', 'u_xujiashu', 'u_suwan', 'u_zhengyinuo', 'u_gunanzhou', 'u_fangyuan', 'me'],
		memberBase: 9,
		createdAt: '昨天 16:20',
	},
]

export const groupVotes: QQGroupVote[] = [
	{
		id: 'gv1',
		convId: 'c3',
		title: '下期版本优先做哪个功能？',
		desc: '每人一票，截止明晚 18:00',
		options: [
			{ id: 'gv1o1', text: '群互动增强', votes: 38, voters: ['u_suwan', 'u_chenyu', ...virtualIds('c3', 36)] },
			{
				id: 'gv1o2',
				text: '深色模式细节',
				votes: 46,
				voters: ['u_xujiashu', 'u_yansiyuan', ...virtualIds('c3', 80).slice(36, 80)],
			},
			{ id: 'gv1o3', text: '消息性能优化', votes: 27, voters: ['u_zhengyinuo', ...virtualIds('c3', 106).slice(80, 106)] },
		],
		creatorId: 'u_linjiahe',
		createdAt: '今天 10:20',
		deadline: '明天 18:00',
		closed: false,
		// 发起人自己跟进这一场：群信息卡「群投票」那一行才有内容
		assigneeId: 'u_linjiahe',
	},
	{
		id: 'gv2',
		convId: 'c3',
		title: '团建地点定在哪里？',
		desc: '周六下午出发，投票最多的地点胜出',
		options: [
			{ id: 'gv2o1', text: '云龙湖 · 环湖骑行', votes: 22, voters: ['u_linjiahe', ...virtualIds('c3', 21)] },
			{
				id: 'gv2o2',
				text: '大龙湖 · 草坪野餐',
				votes: 17,
				voters: ['u_xujiashu', ...virtualIds('c3', 37).slice(21, 37)],
			},
			{ id: 'gv2o3', text: '户部山 · 老街拍照', votes: 9, voters: [...virtualIds('c3', 46).slice(37, 46)] },
		],
		creatorId: 'u_suwan',
		createdAt: '昨天 16:40',
		deadline: '周五 20:00',
		closed: false,
	},
	{
		// 我自己发起、今天截止、已经催过一轮的一票：卡片上「已催 3 人」「再催 28 人」「结束投票」同时出现
		id: 'gv5',
		convId: 'c3',
		title: '周五团建要不要统一穿队服？',
		desc: '我今天发起，今晚 23:59 截止；票多的那个选项直接执行',
		options: [
			{ id: 'gv5o1', text: '穿，合影统一', votes: 41, voters: [...virtualIds('c3', 41)] },
			{ id: 'gv5o2', text: '不穿，随意点', votes: 33, voters: [...virtualIds('c3', 74).slice(41, 74)] },
			{ id: 'gv5o3', text: '看天气再定', votes: 22, voters: [...virtualIds('c3', 96).slice(74, 96)] },
		],
		creatorId: 'me',
		createdAt: '今天 20:30',
		deadline: '今天 23:59',
		closed: false,
		myVote: 'gv5o2',
		remindMap: {
			[virtualIds('c3', 128)[96]]: '21:52',
			[virtualIds('c3', 128)[97]]: '21:52',
			[virtualIds('c3', 128)[98]]: '21:52',
		},
		// 第一个人下午已经单独催过一次，晚上这轮是第二次：面板上「共 4 次」才对得上
		remindTimes: {
			[virtualIds('c3', 128)[96]]: 2,
			[virtualIds('c3', 128)[97]]: 1,
			[virtualIds('c3', 128)[98]]: 1,
		},
		// 我发起的这场交给陈屿盯：和 gv1 一起构成「两场投票、两个负责人」
		assigneeId: 'u_chenyu',
	},
	{
		id: 'gv3',
		convId: 'c3',
		title: '周会时间调整到几点？',
		desc: '已结束，结果作为下周一执行的参考',
		options: [
			{ id: 'gv3o1', text: '周三 20:00', votes: 41, voters: ['u_linjiahe', 'u_suwan', ...virtualIds('c3', 39)] },
			{
				id: 'gv3o2',
				text: '周四 20:00',
				votes: 33,
				voters: ['u_chenyu', ...virtualIds('c3', 71).slice(39, 71)],
			},
		],
		creatorId: 'u_chenyu',
		createdAt: '周三 11:15',
		deadline: '周三 18:00',
		closed: true,
	},
	{
		id: 'gv4',
		convId: 'c5',
		title: '新来的小猫叫什么名字？',
		// 8 票要落在 8 个真实成员名下：之前只有 2 个 voters，卡片写「已投 8 / 9」而名单只列 2 人
		options: [
			{
				id: 'gv4o1',
				text: '团子',
				votes: 4,
				voters: ['u_xujiashu', 'u_suwan', 'u_chenyu', 'u_linjiahe'],
			},
			{ id: 'gv4o2', text: '芝麻', votes: 2, voters: ['u_gunanzhou', 'u_zhengyinuo'] },
			{ id: 'gv4o3', text: '布丁', votes: 2, voters: ['u_yansiyuan', 'u_lizhixia'] },
		],
		creatorId: 'u_xujiashu',
		createdAt: '今天 09:15',
		deadline: '今天 22:00',
		closed: false,
	},
]

export const groupAlbums: QQGroupAlbum[] = [
	{
		id: 'ga1',
		convId: 'c3',
		name: '团建合影',
		photos: ['/static/qq/m4.jpg', '/static/qq/m6.jpg', '/static/qq/m1.jpg'],
		creatorId: 'u_linjiahe',
		createdAt: '10 月 26 日',
		uploaders: ['u_linjiahe', 'u_suwan', 'u_chenyu'],
		// 周五 18:00 早过点了：演示「收照片已经超时」这一档
		due: '周五 18:00',
		// 昨天下午已经在群里催过一轮：三个人各一次，周予宁下午又被单独催过一次
		remindMap: {
			[virtualIds('c3', 128)[10]]: '昨天 15:20',
			[virtualIds('c3', 128)[11]]: '昨天 15:20',
			[virtualIds('c3', 128)[12]]: '昨天 18:40',
		},
		remindTimes: {
			[virtualIds('c3', 128)[10]]: 1,
			[virtualIds('c3', 128)[11]]: 1,
			[virtualIds('c3', 128)[12]]: 2,
		},
		// 这本截止早过点了，指给许嘉树盯着收尾
		assigneeId: 'u_xujiashu',
	},
	{
		id: 'ga2',
		convId: 'c3',
		name: '评审现场',
		photos: ['/static/qq/m2.jpg', '/static/qq/m3.jpg', '/static/qq/m5.jpg'],
		creatorId: 'u_suwan',
		createdAt: '11 月 08 日',
		uploaders: ['u_suwan', 'u_zhengyinuo'],
		due: '昨天 21:00',
		// 逾期、一次都没催过，又指给我：演示「已超时」档里先点名没催过的
		assigneeId: 'me',
	},
	{
		id: 'ga3',
		convId: 'c3',
		name: '办公室日常',
		photos: ['/static/qq/m1.jpg', '/static/qq/m5.jpg', '/static/qq/m2.jpg', '/static/qq/m4.jpg'],
		creatorId: 'u_zhengyinuo',
		createdAt: '11 月 20 日',
		uploaders: ['u_zhengyinuo', 'me'],
		due: '明天 20:00',
		// 我盯着的这本、明天才到点：演示「还没到截止也能提前催一轮」
		assigneeId: 'me',
	},
	{
		id: 'ga5',
		convId: 'c3',
		name: '年会照片',
		photos: ['/static/qq/m6.jpg', '/static/qq/m3.jpg'],
		creatorId: 'u_chenyu',
		createdAt: '11 月 28 日',
		uploaders: ['u_chenyu', 'u_lizhixia'],
		// 昨天就过点了、昨天下午已经催过两个人：演示「已超时」档里把催过的排到后面，说明条只数没催的
		due: '昨天 19:00',
		assigneeId: 'me',
		remindMap: { u_chenyu: '昨天 16:10', u_lizhixia: '昨天 16:12' },
		remindTimes: { u_chenyu: 1, u_lizhixia: 1 },
	},
	{
		id: 'ga4',
		convId: 'c5',
		name: '猫咪日常',
		photos: ['/static/qq/m5.jpg', '/static/qq/m1.jpg', '/static/qq/m4.jpg'],
		creatorId: 'u_xujiashu',
		uploaders: ['u_xujiashu'],
		createdAt: '11 月 22 日',
		// 上午已经在群里催过一轮：郑一诺、方予安各一次。卡片一打开就能看到「已催 2 人」「再催 5 人」
		remindMap: { u_zhengyinuo: '今天 08:50', u_yansiyuan: '今天 08:52' },
		remindTimes: { u_zhengyinuo: 1, u_yansiyuan: 1 },
	},
]

/** 群签到初始状态，首次访问时拷贝进 store */
/** 本地日期键，避免跨时区把「今天」算错 */
function dayKey(offset = 0) {
	const d = new Date()
	d.setDate(d.getDate() + offset)
	const month = `${d.getMonth() + 1}`.padStart(2, '0')
	const day = `${d.getDate()}`.padStart(2, '0')
	return `${d.getFullYear()}-${month}-${day}`
}

/** 连续 streak 天里落在本周（周一起算）的部分，今天单独由 checked 决定 */
function thisWeekChecked(streak: number) {
	const todayIndex = (new Date().getDay() + 6) % 7
	const days: string[] = []
	for (let i = 1; i <= Math.min(streak, todayIndex); i++) days.push(dayKey(-i))
	return days
}

export function initialCheckin(convId: string): QQGroupCheckin {
	if (convId === 'c5') {
		return {
			convId,
			checked: false,
			streak: 3,
			total: 9,
			todayCount: 4,
			week: thisWeekChecked(3),
			board: [
				{ userId: 'u_xujiashu', time: '08:40', streak: 5 },
				{ userId: 'u_chenyu', time: '09:12', streak: 4 },
				{ userId: 'u_suwan', time: '09:30', streak: 3 },
				// 统计卡写「今日已签 4」，榜单就得真站四个人，不然下面只列得下三个名字
				{ userId: 'u_gunanzhou', time: '09:48', streak: 2 },
			],
			// 今日签到交给严思远盯；上午把他本人催了两轮（08:40 一次、08:52 一次，正好隔过一次冷却），
			// 群信息行尾走「只有一个人」的口径，报「已催 2 次」而不是「已催 1 人」
			assigneeId: 'u_yansiyuan',
			remindMap: { u_yansiyuan: '今天 08:52' },
			remindTimes: { u_yansiyuan: 2 },
		}
	}
	return {
		convId,
		checked: false,
		streak: 6,
		total: 23,
		// c3 今天由我来盯签到：我的任务里才有「今日签到」这一行，能直接催没签的人
		assigneeId: convId === 'c3' ? 'me' : undefined,
		todayCount: 37,
		week: thisWeekChecked(6),
		board: [
			{ userId: 'u_suwan', time: '08:12', streak: 12 },
			{ userId: 'u_chenyu', time: '08:20', streak: 9 },
			{ userId: 'u_xujiashu', time: '08:31', streak: 7 },
			{ userId: 'u_zhengyinuo', time: '08:45', streak: 6 },
			{ userId: 'u_yansiyuan', time: '09:02', streak: 5 },
			{ userId: 'u_lizhixia', time: '09:15', streak: 4 },
			{ userId: 'u_fangyuan', time: '09:28', streak: 3 },
			{ userId: 'u_songqinghe', time: '09:40', streak: 2 },
			// 其余 29 位按名册补位，榜单人数与页头「今日已签 37」对齐
			...virtualIds('c3', 29)
				.map((userId, index) => {
					const minutes = 48 + index * 4
					const time = `${String(9 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
					return { userId, time, streak: 1 + (index % 2) }
				}),
		],
	}
}
