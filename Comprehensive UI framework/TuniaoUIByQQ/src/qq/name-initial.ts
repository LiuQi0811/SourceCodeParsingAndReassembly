/* 姓名首字母：群成员按姓氏首字归类，给右侧字母索引条用；表里查不到的统一归到 # */
const GROUPS: Record<string, string> = {
	A: '阿安艾敖',
	B: '白柏包鲍毕卞边卜贝毕',
	C: '曹岑曾柴常车陈成程池褚崔蔡从',
	D: '戴邓狄刁丁董杜段党窦',
	E: '鄂',
	F: '范方房费冯符傅付樊丰',
	G: '甘高葛耿宫龚巩古谷顾关管郭国桂苟',
	H: '韩郝何贺洪侯胡花华黄惠霍和',
	J: '姬吉纪季贾简江姜蒋焦金晋靳敬鞠巨',
	K: '康柯孔匡邝阚',
	L: '赖蓝郎劳雷冷黎李厉连廉梁廖林凌刘柳龙娄卢芦鲁陆路吕罗骆蔺栾',
	M: '马麦满毛茅梅孟米苗闵莫穆慕牟',
	N: '倪聂宁牛农南',
	O: '欧',
	P: '潘庞裴彭皮平蒲朴浦',
	Q: '祁齐钱强乔秦邱丘裘曲屈瞿全权覃',
	R: '任荣阮饶冉',
	S: '桑沙山商尚邵佘申沈盛施石时史舒帅水司宋苏宿隋孙索单',
	T: '谈谭汤唐陶滕田童涂屠台',
	W: '万汪王危韦卫魏温文闻翁巫邬吴伍武',
	X: '奚习夏鲜项向肖谢辛邢幸熊徐许薛荀席解冼',
	Y: '严阎颜晏燕杨姚叶易殷尹应尤于余俞虞禹喻元袁岳云雍',
	Z: '昝臧曾翟詹张章赵甄郑支钟周朱祝庄卓宗邹祖左湛',
}

const TABLE: Record<string, string> = {}
Object.keys(GROUPS).forEach((letter) => {
	Array.from(GROUPS[letter]).forEach((char) => {
		TABLE[char] = letter
	})
})

/** 英文名直接取首字母，中文名查姓氏表，其它归到 # */
export function initialOf(name: string): string {
	const first = Array.from((name || '').trim())[0] || ''
	if (!first) return '#'
	if (/[a-zA-Z]/.test(first)) return first.toUpperCase()
	return TABLE[first] || '#'
}

/** 按字母顺序比较：A–Z 在前，# 永远垫底 */
export function compareInitial(a: string, b: string): number {
	if (a === b) return 0
	if (a === '#') return 1
	if (b === '#') return -1
	return a < b ? -1 : 1
}
