/* 群成员名册补位：大群（c3 128 人）除少量「有资料」的好友外，其余成员按固定规则生成，
   保证刷新、清缓存后名字与头像完全一致，也方便按 id 前缀（v_）把演示参与者撒进名单。 */
import type { QQUser } from './types'

const SURNAMES = '沈唐范邵柳顾裴秦许魏黎薛余商柏岑路尹阎简宁祝芦叶邓曾程丁段冯韩何胡洪'.split('')

const GIVEN = [
	'知远',
	'若初',
	'亦舟',
	'清越',
	'向晚',
	'闻笛',
	'南乔',
	'沐言',
	'青禾',
	'叙白',
	'落衡',
	'行舟',
	'见山',
	'临溪',
	'星野',
	'予安',
	'寒山',
	'慕白',
	'怀瑾',
	'若水',
	'一鸣',
	'子昂',
	'语嫣',
	'书宁',
	'沐辰',
	'亦然',
	'泊远',
	'思齐',
	'允初',
	'牧之',
	'云舒',
	'嘉树',
	'楚言',
	'遥岑',
	'听澜',
	'照野',
	'敬亭',
	'若邻',
	'拾光',
	'屿川',
]

/** 单字名：让名册里混进一部分「沈舟」「顾岚」这种两字姓名，别全是一种节奏 */
const MONO_NAMES = ['舟', '禾', '岚', '岑', '溪', '野', '亭', '洲', '岩', '澜', '川', '叙']

/** 补位成员的签名：不再全场统一写「群成员」，从这组短句里按 id 固定取一条 */
const SIGNATURES = [
	'今天也要开心呀',
	'咖啡续命中',
	'在忙，消息晚点回',
	'早睡早起身体好',
	'慢慢来，比较快',
	'周末去爬山',
	'认真生活，好好吃饭',
	'摸鱼摸到鱼塘干了',
	'看书 / 听歌 / 发呆',
	'打工人的一天',
	'天气好就出去走走',
	'不许熬夜了',
	'在做一件小事',
	'路过的风景',
	'把日子过成想要的样子',
	'喜欢安静的地方',
	'一杯美式，一支笔',
	'想去看海',
	'认真搬砖中',
]

const PALETTE: [string, string][] = [
	['#7F7FD5', '#86A8E7'],
	['#F78CA0', '#F9748F'],
	['#43C6AC', '#191654'],
	['#FDC830', '#F37335'],
	['#667EEA', '#764BA2'],
	['#2AF598', '#009EFD'],
	['#FF9A9E', '#FECFEF'],
	['#A18CD1', '#FBC2EB'],
	['#84FAB0', '#8FD3F4'],
	['#F6D365', '#FDA085'],
	['#5B8DEF', '#3B5BDB'],
	['#FF6B6B', '#EE5A6F'],
	['#12C2E9', '#C471ED'],
	['#11998E', '#38EF7D'],
	['#F7971E', '#FFD200'],
	['#8E2DE2', '#4A00E0'],
	['#F857A6', '#FF5858'],
	['#396AFC', '#2948FF'],
]

/** 姓 × 名两个名字空间，用「乘一个与空间互质的奇数取模」做置换：128 人以内不会撞名 */
const DOUBLE_SPACE = SURNAMES.length * GIVEN.length
const MONO_SPACE = SURNAMES.length * MONO_NAMES.length
const slotOfDouble = (order: number) => (order * 97) % DOUBLE_SPACE
const slotOfMono = (order: number) => (order * 97) % MONO_SPACE

/** 第 index 个虚拟成员（index 从 0 开始），同一个 index 永远得到同一个人 */
export function virtualGroupMember(convId: string, index: number): QQUser {
	// 每 6 人里挑 1 个用单字名（「祝岩」「阎岚」），其余用双字名，两种节奏交替出现
	const mono = index % 6 === 4
	// 双字名用的是「把单字名剔掉之后」的序号，保证置换后仍然一对一、不重名
	const doubleOrder = index - Math.floor((index + 2) / 6)
	const slot = mono ? slotOfMono(Math.floor(index / 6)) : slotOfDouble(doubleOrder)
	const names = mono ? MONO_NAMES : GIVEN
	const surname = SURNAMES[slot % SURNAMES.length]
	const given = names[Math.floor(slot / SURNAMES.length) % names.length]
	const [avatarFrom, avatarTo] = PALETTE[index % PALETTE.length]
	// 17 与 17 条签名互质，相邻 index 一定换句，不会整段重复
	const signature = SIGNATURES[(index * 2 + Math.floor(index / SIGNATURES.length)) % SIGNATURES.length]
	return {
		id: `v_${convId}_${String(index + 1).padStart(3, '0')}`,
		name: `${surname}${given}`,
		qq: `30${String(100000 + index * 137).slice(0, 6)}`,
		avatarFrom,
		avatarTo,
		avatarText: surname,
		signature,
	}
}

/** 一次生成 count 个虚拟成员 */
export function virtualGroupMembers(convId: string, count: number): QQUser[] {
	return Array.from({ length: Math.max(0, count) }, (_, index) => virtualGroupMember(convId, index))
}

/** 按 id（v_c3_007）反解虚拟成员，找不到就返回 null */
export function virtualMemberById(id: string): QQUser | null {
	const matched = /^v_(c\d+)_(\d+)$/.exec(id)
	if (!matched) return null
	const index = Number(matched[2]) - 1
	if (!Number.isFinite(index) || index < 0) return null
	return virtualGroupMember(matched[1], index)
}

/** 取前 count 个虚拟成员工号（种子数据里撒参与者用） */
export function virtualIds(convId: string, count: number): string[] {
	return virtualGroupMembers(convId, count).map((user) => user.id)
}
