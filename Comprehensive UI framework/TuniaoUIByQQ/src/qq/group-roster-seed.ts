/* 群成员名册补位：大群（c3 128 人）除少量「有资料」的好友外，其余成员按固定规则生成，
   保证刷新、清缓存后名字与头像完全一致，也方便按 id 前缀（v_）把演示参与者撒进名单。 */
import type { QQUser } from './types'

const SURNAMES = '沈唐范邵柳顾裴秦许魏黎薛余商柏岑路尹阎简宁祝芦'.split('')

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
]

/** 第 index 个虚拟成员（index 从 0 开始），同一个 index 永远得到同一个人 */
export function virtualGroupMember(convId: string, index: number): QQUser {
	const surname = SURNAMES[(index * 11) % SURNAMES.length]
	const given = GIVEN[(index * 7) % GIVEN.length]
	const [avatarFrom, avatarTo] = PALETTE[index % PALETTE.length]
	return {
		id: `v_${convId}_${String(index + 1).padStart(3, '0')}`,
		name: `${surname}${given}`,
		qq: `30${String(100000 + index * 137).slice(0, 6)}`,
		avatarFrom,
		avatarTo,
		avatarText: surname,
		signature: '群成员',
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
