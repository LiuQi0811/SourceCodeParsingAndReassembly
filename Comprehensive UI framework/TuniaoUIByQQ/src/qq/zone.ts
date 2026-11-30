/* QQ 空间相册、访客与留言板的本地演示数据 */
import type { QQGuestbookEntry, QQZoneAlbum, QQZoneVisitor } from './types'

/** 历史访客总数基数，加上演示访客后正好 128 */
export const zoneVisitorBaseTotal = 116

export const initialZoneVisitors: QQZoneVisitor[] = [
	{ id: 'zv1', userId: 'u_linjiahe', day: '今天', time: '08:42', source: 'QQ空间' },
	{ id: 'zv2', userId: 'u_suwan', day: '今天', time: '07:56', source: '手机QQ' },
	{ id: 'zv3', userId: 'u_zhengyinuo', day: '今天', time: '06:18', source: 'QQ空间' },
	{ id: 'zv4', userId: 'u_yangman', day: '今天', time: '00:42', source: '手机QQ' },
	{ id: 'zv5', userId: 'u_chenyu', day: '昨天', time: '23:16', source: '电脑QQ' },
	{ id: 'zv6', userId: 'u_xujiashu', day: '昨天', time: '21:30', source: '手机QQ' },
	{ id: 'zv7', userId: 'u_songqinghe', day: '昨天', time: '18:05', source: 'QQ空间' },
	{ id: 'zv8', userId: 'u_zhouyuning', day: '昨天', time: '12:44', source: '手机QQ' },
	{ id: 'zv9', userId: 'u_fangyuan', day: '前天', time: '22:10', source: '手机QQ' },
	{ id: 'zv10', userId: 'u_lizhixia', day: '前天', time: '16:32', source: 'QQ空间' },
	{ id: 'zv11', userId: 'u_zhangke', day: '更早', time: '3天前 09:20', source: '电脑QQ' },
	{ id: 'zv12', userId: 'u_liangxingye', day: '更早', time: '3天前 00:12', source: '手机QQ' },
]

export const initialZoneBoards: Record<string, QQGuestbookEntry[]> = {
	me: [
		{ id: 'gb_me_1', userId: 'u_suwan', content: '路过踩踩，空间越来越好看啦～', day: '今天', time: '10:26' },
		{ id: 'gb_me_2', userId: 'u_linjiahe', content: '那张江边夜景拍得好，下次带三脚架再去一次。', day: '今天', time: '09:14' },
		{ id: 'gb_me_3', userId: 'u_zhengyinuo', content: '年糕说想来你工位巡视一下 🐱', day: '昨天', time: '21:05' },
		{ id: 'gb_me_4', userId: 'u_chenyu', content: '代码和诗都别熬夜写。', day: '昨天', time: '18:22' },
		{ id: 'gb_me_5', userId: 'u_yangman', content: '露营灯串那张，构图很舒服。', day: '2天前', time: '12:40' },
		{ id: 'gb_me_6', userId: 'u_songqinghe', content: '下次咖啡店见，记得带上相机。', day: '2天前', time: '09:05' },
		{ id: 'gb_me_7', userId: 'u_fangyuan', content: '沙发。', day: '3天前', time: '22:18' },
		{ id: 'gb_me_8', userId: 'u_zhangke', content: '来踩踩，别忘了回访我的空间。', day: '3天前', time: '16:30' },
	],
	u_linjiahe: [
		{ id: 'gb_lin_1', userId: 'me', content: '窗边那杯拿铁，下次给我留个位置。', day: '今天', time: '09:20' },
		{ id: 'gb_lin_2', userId: 'u_suwan', content: '雪景和热拿铁太配了。', day: '今天', time: '08:10' },
		{ id: 'gb_lin_3', userId: 'u_chenyu', content: '这家书店我收藏了。', day: '昨天', time: '20:02' },
	],
	u_suwan: [
		{ id: 'gb_su_1', userId: 'me', content: '连岛的风看起来就很舒服。', day: '昨天', time: '19:36' },
		{ id: 'gb_su_2', userId: 'u_zhengyinuo', content: '下次一起去看海！', day: '昨天', time: '17:12' },
	],
}

/** 添加照片面板里的 6 张演示图 */
export const zonePhotoOptions = [
	{ url: '/static/qq/m1.jpg', caption: '窗边的拿铁', tag: '咖啡' },
	{ url: '/static/qq/m2.jpg', caption: '美术馆白墙', tag: '看展' },
	{ url: '/static/qq/m3.jpg', caption: '江边夜色', tag: '城市' },
	{ url: '/static/qq/m4.jpg', caption: '露营灯串', tag: '山野' },
	{ url: '/static/qq/m5.jpg', caption: '工位巡游的年糕', tag: '猫' },
	{ url: '/static/qq/m6.jpg', caption: '海边的帆布鞋', tag: '海' },
]

/** 本人空间的默认相册；照片与本人说说里的 3 张图保持一致 */
export const initialZoneAlbums: Record<string, QQZoneAlbum[]> = {
	me: [
		{
			id: 'za_life',
			name: '生活随拍',
			description: '日常里的一点光',
			coverPhotoId: 'zp_life_1',
			createdDay: '2026-11-12',
			photos: [
				{
					id: 'zp_life_1',
					url: '/static/qq/m3.jpg',
					caption: '加班后下楼，江边只剩灯光和风',
					day: '3小时前',
				},
				{
					id: 'zp_life_2',
					url: '/static/qq/m5.jpg',
					caption: '年糕在工位旁边赖了一整个下午',
					day: '昨天',
				},
				{
					id: 'zp_life_3',
					url: '/static/qq/m4.jpg',
					caption: '露营灯串亮起来的那一刻',
					day: '2天前',
				},
			],
		},
		{
			id: 'za_trip',
			name: '旅行计划',
			description: '下次出发再把它填满',
			createdDay: '2026-11-20',
			photos: [],
		},
	],
}
