/* QQ 空间相册种子：本人可管理，好友相册用于只读浏览 */
import type { QQZoneAlbum } from './types'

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
	u_linjiahe: [
		{
			id: 'za_lin_light',
			name: '窗边与雪',
			description: '冬天的光落在杯沿',
			coverPhotoId: 'zp_lin_1',
			createdDay: '2026-11-08',
			photos: [
				{ id: 'zp_lin_1', url: '/static/qq/m1.jpg', caption: '初雪那天的第一杯拿铁', day: '1小时前' },
				{ id: 'zp_lin_2', url: '/static/qq/m2.jpg', caption: '美术馆的白墙也很安静', day: '上周' },
				{ id: 'zp_lin_3', url: '/static/qq/m5.jpg', caption: '朋友家的猫来抢镜头', day: '上周' },
			],
		},
		{
			id: 'za_lin_city',
			name: '城市散步',
			description: '走过的地方都记下来',
			coverPhotoId: 'zp_lin_4',
			createdDay: '2026-10-26',
			photos: [
				{ id: 'zp_lin_4', url: '/static/qq/m3.jpg', caption: '江边的灯一盏一盏亮起来', day: '上个月' },
				{ id: 'zp_lin_5', url: '/static/qq/m6.jpg', caption: '赶在落日之前走到海边', day: '上个月' },
			],
		},
	],
	u_suwan: [
		{
			id: 'za_su_coast',
			name: '海边假期',
			description: '落日、海风与没走完的脚印',
			coverPhotoId: 'zp_su_1',
			createdDay: '2026-11-22',
			photos: [
				{ id: 'zp_su_1', url: '/static/qq/m6.jpg', caption: '连岛的落日刚好落在鞋尖', day: '2天前' },
				{ id: 'zp_su_2', url: '/static/qq/m4.jpg', caption: '露营灯串和一顿慢晚餐', day: '4天前' },
				{ id: 'zp_su_3', url: '/static/qq/m2.jpg', caption: '回程前又去看了一场展', day: '5天前' },
			],
		},
		{
			id: 'za_su_desk',
			name: '桌面与日常',
			description: '每天坐下来的地方',
			coverPhotoId: 'zp_su_4',
			createdDay: '2026-11-05',
			photos: [
				{ id: 'zp_su_4', url: '/static/qq/m1.jpg', caption: '暖光台灯和陶瓷杯', day: '上周' },
				{ id: 'zp_su_5', url: '/static/qq/m5.jpg', caption: '桌垫终于不滑手了', day: '上周' },
			],
		},
	],
	u_xujiashu: [
		{
			id: 'za_xu_weekend',
			name: '周末观察',
			description: '把产品放到生活里看一看',
			coverPhotoId: 'zp_xu_1',
			createdDay: '2026-11-16',
			photos: [
				{ id: 'zp_xu_1', url: '/static/qq/m2.jpg', caption: '展览的动线比文案更会讲故事', day: '昨天' },
				{ id: 'zp_xu_2', url: '/static/qq/m3.jpg', caption: '城市夜景适合做一次需求复盘', day: '3天前' },
				{ id: 'zp_xu_3', url: '/static/qq/m4.jpg', caption: '周末去山里换一口气', day: '上周' },
			],
		},
	],
}
