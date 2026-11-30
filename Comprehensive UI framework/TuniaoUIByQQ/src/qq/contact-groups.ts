/* 好友分组演示数据：默认把 17 位好友分成 4 组，可继续新增或调整 */
import type { QQContactGroup } from './types'

export const initialContactGroups: QQContactGroup[] = [
	{
		id: 'g_special',
		name: '特别关心',
		color: '#FF6B81',
		memberIds: ['u_linjiahe', 'u_suwan'],
	},
	{
		id: 'g_work',
		name: '产品与设计',
		color: '#12B7F5',
		memberIds: ['u_xujiashu', 'u_yangman', 'u_zhangke', 'u_fangyuan'],
	},
	{
		id: 'g_dev',
		name: '技术伙伴',
		color: '#8E54E9',
		memberIds: ['u_chenyu', 'u_yansiyuan', 'u_liangxingye'],
	},
	{
		id: 'g_life',
		name: '生活搭子',
		color: '#32C48D',
		memberIds: [
			'u_zhengyinuo',
			'u_songqinghe',
			'u_zhouyuning',
			'u_lizhixia',
			'u_wangyan',
			'u_gunanzhou',
			'u_tangyue',
			'u_heyao',
		],
	},
]

/** 新建分组时循环使用的主题色 */
export const contactGroupColors = ['#FF9F1C', '#5B8DEF', '#F5576C', '#19B5A5', '#9B23EA', '#667EEA']
