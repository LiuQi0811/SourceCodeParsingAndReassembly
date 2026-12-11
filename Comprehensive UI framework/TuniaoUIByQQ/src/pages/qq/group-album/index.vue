<script lang="ts" setup>
	import { computed, ref, watch } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
	addPhotoToAlbum,
	assignGroupAlbum,
	clearGroupAlbumAssignee,
	createGroupAlbum,
	findConversation,
	findUserOrNull,
	groupAlbumsOf,
	groupRosterOf,
	coolingRemindIds,
	remindAlbumUploaders,
	remindOneMember,
	markReminded,
	remindSummary,
	nudgeCooldownLeft,
	byTrailTime,
	qqStore,
	setGroupAlbumDue,
	shareGroupAlbum,
	albumAllUploaded,
	albumWaitsOnlyMe,
} from '@/qq/store'
	import { useGroupPageGuard, useGroupReadOnly } from '@/qq/group-page-guard'
	import { dueToday, dueTomorrow, isOverdue } from '@/qq/group-due'
	import { useRemindTick } from '@/qq/use-remind-tick'
	import type { QQGroupAlbum } from '@/qq/types'

	const convId = ref('c3')
	const remindTick = useRemindTick()
	const conv = computed(() => findConversation(convId.value))
	const albums = computed(() => groupAlbumsOf(convId.value))

	/** 截止文案落在哪一档：超时红、今天橙、明天蓝，解析不出就不出标 */
	const dueToneOf = (due?: string) => {
		const text = due || ''
		if (!text) return ''
		if (isOverdue(text)) return 'late'
		if (dueToday(text)) return 'today'
		if (dueTomorrow(text)) return 'tomorrow'
		return ''
	}

	/** 相册封面右上角那枚截止标：超时红、今天橙、明天蓝，全员传完就变绿「收齐」，没填截止就不出 */
	const albumDueTagOf = (album: QQGroupAlbum) =>
		albumAllUploaded(album) ? 'done' : dueToneOf(album.due)

	const albumDueText = (album: QQGroupAlbum) => {
		const tag = albumDueTagOf(album)
		if (tag === 'late') return '超时'
		if (tag === 'today') return '今天'
		if (tag === 'tomorrow') return '明天'
		if (tag === 'done') return '收齐'
		return ''
	}
	const activeId = ref('')
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)

	const createShow = ref(false)
	const albumName = ref('')
	const coverOptions = ['/static/qq/m1.jpg', '/static/qq/m4.jpg', '/static/qq/m5.jpg', '/static/qq/m6.jpg']
	const selectedCover = ref(coverOptions[0])

	/** 收图截止面板：三档现成文案 + 清除，选完封面色标和压力档立刻跟着变 */
	const dueShow = ref(false)
	const dueOptions = ['今天 23:00', '明天 20:00', '周五 18:00']
	/** 新建相册时就一起定截止，省得建完再点一次 */
	const newDue = ref('')

	function openDue() {
		if (readOnly.value) return
		dueShow.value = true
	}

	function pickDue(due: string) {
		if (blocked()) return
		const album = active.value
		if (!album) return
		setGroupAlbumDue(convId.value, album.id, due)
		dueShow.value = false
		uni.showToast({ title: due ? `截止改成 ${due}` : '已清除截止', icon: 'none' })
	}

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		const filter = options?.filter
		if (
			filter === 'late' ||
			filter === 'today' ||
			filter === 'mine' ||
			filter === 'all' ||
			filter === 'onlyme'
		) {
			albumFilter.value = filter
		}
		if (options?.open) activeId.value = options.open
		// 落到筛出来的第一本；这一档没货就退回「全部」，别让相册条只剩「新建」
		const pool = visibleAlbums.value
		if (pool.length && !pool.some((a) => a.id === activeId.value)) activeId.value = pool[0].id
		if (!pool.length) albumFilter.value = 'all'
		if (options?.open) {
			openPeople()
			// 只有显式点名「未上传」才强制停在这一档，其余交给 openPeople 判断
			if (options.open === 'pending') peopleTab.value = 'pending'
		}
	})
	const active = computed(() => albums.value.find((a) => a.id === activeId.value) || albums.value[0])

	const totalPhotos = computed(() => albums.value.reduce((sum, a) => sum + a.photos.length, 0))

	const heroPhotos = computed(() => {
		const list: string[] = []
		albums.value.forEach((a) => {
			if (a.photos[0] && list.length < 3) list.push(a.photos[0])
		})
		return list
	})

	function selectAlbum(album: QQGroupAlbum) {
		activeId.value = album.id
	}

	function previewPhoto(index: number) {
		if (!active.value?.photos.length) return
		uni.previewImage({
			current: active.value.photos[index],
			urls: active.value.photos,
		})
	}

	/**
	 * 选中的图压到 720 长边、JPEG 0.72 再转 base64：直接存 blob URL 刷新就失效，
	 * 原图 base64 又会把 localStorage 撑爆，这个尺寸一张 40–70 KB，够演示又存得住。
	 */
	function shrinkPhoto(path: string): Promise<string> {
		return new Promise((resolve) => {
			const img = new Image()
			img.onload = () => {
				const max = 720
				const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1))
				const w = Math.max(1, Math.round((img.width || 1) * scale))
				const h = Math.max(1, Math.round((img.height || 1) * scale))
				const canvas = document.createElement('canvas')
				canvas.width = w
				canvas.height = h
				const ctx = canvas.getContext('2d')
				if (!ctx) {
					resolve(path)
					return
				}
				ctx.drawImage(img, 0, 0, w, h)
				try {
					resolve(canvas.toDataURL('image/jpeg', 0.72))
				} catch (e) {
					resolve(path)
				}
			}
			img.onerror = () => resolve(path)
			img.src = path
		})
	}

	/** 从本机挑图，上传后相册张数、「已传 X / 128」和聊天里的相册卡片一起跟着变 */
	function addPhoto() {
		if (blocked()) return
		if (!active.value) {
			uni.showToast({ title: '请先新建相册', icon: 'none' })
			return
		}
		const albumId = active.value.id
		uni.chooseImage({
			count: 9,
			sizeType: ['compressed'],
			success: (res) => {
				const paths = (res.tempFilePaths || []) as string[]
				if (!paths.length) return
				Promise.all(paths.map((path) => shrinkPhoto(path))).then((urls) => {
					urls.forEach((url) => addPhotoToAlbum(albumId, url))
					uni.showToast({
						title: urls.length > 1 ? `已添加 ${urls.length} 张照片` : '照片已添加',
						icon: 'none',
					})
				})
			},
			fail: () => {
				uni.showToast({ title: '没有选到图片', icon: 'none' })
			},
		})
	}	

	/** 快照写满时被丢掉的这轮照片：在本群相册上留一条可以重传的提示 */
	const photoDropNotice = computed(() => {
		const drop = qqStore.lastPhotoDrop
		if (!drop || !active.value) return null
		if (drop.convId !== convId.value) return null
		return drop
	})

	function reuploadDropped() {
		qqStore.lastPhotoDrop = null
		addPhoto()
	}

	function dismissPhotoDrop() {
		qqStore.lastPhotoDrop = null
	}

	function openCreate() {
		if (blocked()) return
		albumName.value = ''
		selectedCover.value = coverOptions[0]
		newDue.value = ''
		createShow.value = true
	}

	function closeCreate() {
		createShow.value = false
	}

	function saveAlbum() {
		if (blocked()) return
		if (!albumName.value.trim()) {
			uni.showToast({ title: '请填写相册名称', icon: 'none' })
			return
		}
		const album = createGroupAlbum(convId.value, albumName.value, [selectedCover.value], newDue.value)
		if (!album) return
		activeId.value = album.id
		createShow.value = false
		uni.showToast({
			title: newDue.value ? `相册已创建 · 截止 ${newDue.value}` : '相册已创建并已发到群聊',
			icon: 'none',
		})
	}

	/** 谁给这本相册传过照片 */
	const peopleOpen = ref(false)
	const peopleTab = ref<'uploaded' | 'pending'>('uploaded')
	/** 「已催 N 人」点开的那张台账：谁被催过、几点催的，和投票页共用 qq-nudge-sheet */
	const nudgeSheet = ref<{
		sub: string
		entries: { id: string; name: string; at: string; cooling?: number }[]
		cool?: { convId: string; kind: 'todo' | 'vote' | 'album' | 'checkin' | 'notice'; itemId?: string }
	} | null>(null)
	const roster = computed(() => groupRosterOf(convId.value))
	/** 点名单里的某个人，看他这本相册传没传 */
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
		const album = active.value
		if (!album) return
		const uploaded = (album.uploaders || []).includes(member.id)
		const reminded = album.remindMap?.[member.id]
		memberCard.value = {
			id: member.id,
			actionText: uploaded || member.id === 'me' || reminded ? '' : '在群里提醒他',
			name: member.name,
			avatarFrom: member.id === 'me' ? '#12B7F5' : member.avatarFrom,
			avatarTo: member.id === 'me' ? '#4776E6' : member.avatarTo,
			subtitle: `相册「${album.name}」`,
			headline: uploaded ? '已上传' : '未上传',
			tone: uploaded ? 'ok' : 'off',
			lines: [
				{ label: '相册照片', value: `${album.photos.length} 张` },
				{ label: '上传人数', value: `${uploadedCount.value} 人` },
				{ label: '催办记录', value: reminded ? `已提醒 ${reminded}` : '还没催过' },
			],
			note: '上传名单为演示数据，只覆盖名单里出现过的成员',
		}
	}

	const uploadedIds = computed(() => new Set(active.value?.uploaders || []))
	const uploadedMembers = computed(() => roster.value.filter((user) => uploadedIds.value.has(user.id)))
	const pendingMembers = computed(() => {
		// 名册里可能已经带着我（小群名册含 me），这里统一先剔掉，再由 mePending 补一条「我」，
		// 免得名单里冒出两行（一行「我」、一行「江屿」）
		const pending = roster.value.filter((user) => user.id !== 'me' && !uploadedIds.value.has(user.id))
		// 我还没传时把自己摆在未上传名单最前面，
		// 否则「只差你这一张」的面板里一列人、却没有我
		const mePending = uploadedIds.value.has('me')
			? []
			: [{ id: 'me', name: '我', avatarFrom: '#12B7F5', avatarTo: '#4776E6' }]
		const assigneeId = active.value?.assigneeId
		if (!assigneeId) return [...mePending, ...pending]
		// 负责人置顶，未上传名单里先看到他
		return [
			...mePending.filter((user) => user.id === assigneeId),
			...pending.filter((user) => user.id === assigneeId),
			...mePending.filter((user) => user.id !== assigneeId),
			...pending.filter((user) => user.id !== assigneeId),
		]
	})

	/** 除我以外的待传成员是不是都已经被催过一轮：九人小群一把催完时用来改口 */
	const allOthersNudged = computed(() => {
		const others = pendingMembers.value.filter((user) => user.id !== 'me')
		return others.length > 0 && others.every((user) => !!active.value?.remindMap?.[user.id])
	})

	/** 相册指派：候选人是「我」+ 当前名册 */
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
	const albumAssignee = computed(() => {
		const album = active.value
		if (!album || !album.assigneeId) return ''
		return album.assigneeId === 'me' ? '我' : findUserOrNull(album.assigneeId)?.name || ''
	})
	/** 这位负责人上次被催的时刻，与群信息卡同一个 remindMap */
	const albumNudgedAt = computed(() => {
		const album = active.value
		if (!album || !album.assigneeId) return ''
		return (album.remindMap || {})[album.assigneeId] || ''
	})
	/** 只看我负责的相册：和待办、投票的「我负责的」同一口径 */
	const mineAlbums = computed(() => albums.value.filter((a) => a.assigneeId === 'me'))
	/** 收照片已经过点的相册、今天要收的相册：和群信息格子、封面标同一套判定 */
	// 全员传完的相册已经收尾，不再占「已超时 / 今天截止」两档的名额
	const lateAlbums = computed(() =>
		albums.value.filter((a) => !!a.due && isOverdue(a.due) && !albumAllUploaded(a))
	)
	const todayAlbums = computed(() =>
		albums.value.filter(
			(a) => !!a.due && !isOverdue(a.due) && dueToday(a.due) && !albumAllUploaded(a)
		)
	)
	/** 我负责、别人都传了、只差我这一张：和群信息那枚橙标、页头胶囊同一套判定 */
	const onlyMeAlbums = computed(() =>
		albums.value.filter((a) => a.assigneeId === 'me' && albumWaitsOnlyMe(a))
	)
	type AlbumFilter = 'all' | 'mine' | 'late' | 'today' | 'onlyme'
	const albumFilter = ref<AlbumFilter>('all')
	const visibleAlbums = computed(() => {
		if (albumFilter.value === 'mine') return mineAlbums.value
		if (albumFilter.value === 'late') return lateAlbums.value
		if (albumFilter.value === 'today') return todayAlbums.value
		if (albumFilter.value === 'onlyme') return onlyMeAlbums.value
		return albums.value
	})
	function selectAlbumFilter(key: AlbumFilter) {
		albumFilter.value = key
		// 切档时若当前相册不在范围内，顺手切到该档第一本，不然下面照片区还停在别的相册
		const pool = visibleAlbums.value
		if (!pool.length) return
		if (!pool.some((a) => a.id === activeId.value)) activeId.value = pool[0].id
	}
	const albumOwnerOf = (album: QQGroupAlbum) => {
		if (!album.assigneeId) return ''
		return album.assigneeId === 'me' ? '我负责' : `${findUserOrNull(album.assigneeId)?.name || ''}负责`
	}
	const assignHistoryOf = (album: QQGroupAlbum | null) => {
		const log = album?.assigneeLog || []
		if (!log.length) return ''
		const last = log[log.length - 1]
		const who = last.userId
			? last.userId === 'me'
				? '我'
				: findUserOrNull(last.userId)?.name || ''
			: ''
		return `已变更 ${log.length} 次 · 最近 ${last.at} ${last.userId ? `转给 ${who}` : '取消'}`
	}
	/** 直接催当前负责人传图 */
	const nudgeAssignee = () => {
		if (blocked()) return
		const album = active.value
		const id = album?.assigneeId
		if (!album || !id) return
		if (id === 'me') {
			uni.showToast({ title: '这本相册在你自己手上', icon: 'none' })
			return
		}
		const user = findUserOrNull(id)
		if (!user) return
		const out = remindOneMember(convId.value, id, `记得给相册传点照片：${album.name}`, `album:${album.id}`, '群相册', { kind: 'album', itemId: album.id })
		if (out === 'repeat') {
			uni.showToast({ title: '刚催过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('album', album.id, id)
		uni.showToast({ title: `已在群里催 @${user.name}`, icon: 'none' })
	}
	const openAssign = () => {
		if (blocked() || !active.value) return
		assignOpen.value = true
	}
	const clearAssignee = () => {
		if (blocked() || !active.value) return
		const ok = clearGroupAlbumAssignee(convId.value, active.value.id)
		assignOpen.value = false
		uni.showToast({ title: ok ? '已取消指派' : '还没有指派', icon: 'none' })
	}
	const pickAssignee = (member: { id: string; name: string }) => {
		if (blocked() || !active.value) return
		const album = active.value
		if (album.assigneeId === member.id) {
			clearAssignee()
			return
		}
		const ok = assignGroupAlbum(convId.value, album.id, member.id)
		assignOpen.value = false
		uni.showToast({
			title: ok ? `已指派给 ${member.name}` : '已经指派给这位成员了',
			icon: 'none',
		})
	}
	const assignState = (member: { id: string; name: string }) => {
		const album = active.value
		if (!album) return '选择'
		if (album.assigneeId === member.id) return '已指派'
		return uploadedIds.value.has(member.id) ? '已上传' : '选择'
	}
	const assignDone = (member: { id: string; name: string }) => {
		const album = active.value
		if (!album) return false
		return album.assigneeId === member.id || uploadedIds.value.has(member.id)
	}

	/** 未上传名单里给负责人打标 */
	function memberSub(user: { id: string }) {
		if (peopleTab.value === 'pending' && active.value?.assigneeId === user.id) return '负责人'
		// 名字已经是「我」了，副标题再写一遍是重复
		return ''
	}
	// 名册里没有「我」，但我自己传的照片也要算进「已传 N 人」
	const uploadedCount = computed(
		() => uploadedMembers.value.length + (uploadedIds.value.has('me') ? 1 : 0)
	)
	const albumBase = computed(() => conv.value?.members || roster.value.length)
	const pendingCount = computed(() => Math.max(0, albumBase.value - uploadedCount.value))
	/** 群人数里有一部分人不在名册里（只有总数、没有头像和签名），面板得说实话 */
	const offRosterCount = computed(() => Math.max(0, albumBase.value - roster.value.length - 1))
	/** 页脚那句话已经没可做的事（全员交齐 / 除我以外都催过 / 全在冷却）时，按钮置灰不再可点 */
	const footerIdle = computed(() => {
		if (albumCollected.value) return true
		if (albumOnlyMe.value) return false
		void remindTick.value
		const cooling = coolingRemindIds(convId.value, 'album', active.value?.id || '')
		return pendingMembers.value.filter((user) => user.id !== 'me' && !cooling.includes(user.id)).length === 0
	})
	/** 名单里除我之外全员都传过：参与面板就别再报「未上传 114 人」这种自相矛盾的数字 */
	const albumCollected = computed(() => !!active.value && albumAllUploaded(active.value))
	/** 只差我这一张：别人都交了，面板该直接点我 */
	const albumOnlyMe = computed(() => !!active.value && albumWaitsOnlyMe(active.value))
	/** 交齐后「未上传」档就没了，停在那一档会空白，回落到已上传 */
	watch(albumCollected, (all) => {
		if (all) peopleTab.value = 'uploaded'
	})

	function openPeople() {
		if (!active.value) return
		// 已交齐只有「已上传」一档；只差我这一张时直接落「未上传」，让用户看见那个人是自己
		peopleTab.value = !albumCollected.value && albumWaitsOnlyMe(active.value) ? 'pending' : 'uploaded'
		peopleOpen.value = true
	}

	/** 只有「未完成/未投票/未上传/未签到」页的行才有催办按钮 */
	function memberAction(user: { id: string }) {
		if (peopleTab.value !== 'pending' || user.id === 'me') return ''
		const at = active.value?.remindMap?.[user.id]
		if (!at) return '提醒'
		const n = active.value?.remindTimes?.[user.id] || 1
		return n > 1 ? `已催 ${n} 次` : `已提醒 ${at}`
	}

	/** 已经被催过的行，标签置灰 */
	function memberDone(user: { id: string }) {
		return !(peopleTab.value !== 'pending') && !!active.value?.remindMap?.[user.id]
	}


	/** 底部按钮直接说清这次能 @ 几个人：10 分钟冷却里的人不再重复 @ */
	function footerLabel() {
		if (albumCollected.value) return '全员都传过了，不用再催'
		if (albumOnlyMe.value) return '我来补这一张'
		// 冷却到点后按钮人数要自己变，这里读一下 tick 让模板跟着重算
		void remindTick.value
		const cooling = coolingRemindIds(convId.value, 'album', active.value?.id || '')
		// 名单里含我自己，但「提醒 N 人」只算别人
		const rest = pendingMembers.value.filter((user) => user.id !== 'me' && !cooling.includes(user.id)).length
		if (!rest) {
			// 「催不动了」有两种原因：全都在冷却，或者已经挨个催过一轮。
			// 九人小群一把催完时第二种最常见，别再说「10 分钟内都催过了」误导人
			return allOthersNudged.value ? '除你以外的成员都催过了' : '这些人 10 分钟内都催过了'
		}
		if (rest > 5) return `在群里提醒 5 人（还剩 ${rest} 人）`
		return `在群里提醒 ${rest} 人`
	}

	const remindMeta = computed(() => remindSummary(active.value?.remindMap, active.value?.remindTimes))

	/** 卡片上那枚「催未传」：和面板页脚同一套冷却过滤，一眼看出这次能 @ 几个 */
	const nudgeUploadRest = computed(() => {
		// 冷却到点后人数要自己变，读一下 tick
		void remindTick.value
		const album = active.value
		if (!album || albumCollected.value || albumOnlyMe.value) return 0
		const cooling = coolingRemindIds(convId.value, 'album', album.id)
		return pendingMembers.value.filter((user) => user.id !== 'me' && !cooling.includes(user.id)).length
	})
	/** 收齐了、只差我、或者压根没人可催时不出这枚 */
	const canNudgeUploaders = computed(
		() => !!active.value && !albumCollected.value && !albumOnlyMe.value
	)
	const nudgeUploadLabel = computed(() => {
		if (!nudgeUploadRest.value) return active.value?.remindMap ? '刚催过' : '催一下'
		// 已经催过一轮时换个说法，和左边那枚「已催 N 人」对得上；第一次催才写「催未传」
		const prefix = nudgeTrailCount.value ? '再催' : '催未传'
		return `${prefix} ${Math.min(5, nudgeUploadRest.value)} 人`
	})
	/** 已经催过多少人：这枚痕迹会一直留在卡头，点开是参与面板的催办台账 */
	const nudgeTrailCount = computed(() => Object.keys(active.value?.remindMap || {}).length)
	/** 「已催 N 人」= 打开那张催办台账：谁被催过、什么时候催的，按时间新到旧 */
	function openNudgeTrail() {
		const album = active.value
		if (!album) return
		const map = album.remindMap || {}
		const entries = Object.entries(map)
			.map(([id, at]) => ({
				id,
				// 大群名册里是补位成员，名字得从 roster 里取，不能只查好友表
				name: id === 'me' ? '我' : roster.value.find((user) => user.id === id)?.name || '群成员',
				at,
				cooling: nudgeCooldownLeft(convId.value, 'album', album.id, id),
			}))
			.sort(byTrailTime)
		if (!entries.length) return
		nudgeSheet.value = {
			sub: `群相册 · ${album.name}`,
			entries,
			cool: { convId: convId.value, kind: 'album', itemId: album.id },
		}
	}
	/** 过点红、今天橙；还没到今天的就用蓝色，别提前报压力 */
	const nudgeUploadTone = computed(() => {
		const tone = dueToneOf(active.value?.due)
		return tone === 'late' ? 'late' : tone === 'today' ? 'today' : 'normal'
	})


	/** 档案里的按钮：直接催这一次，催完收起档案 */
	function remindFromCard() {
		if (blocked()) return
		const card = memberCard.value
		if (!card) return
		memberCard.value = null
		remindMember({ id: card.id, name: card.name })
	}

	function remindMember(user: { id: string; name: string }) {
		if (blocked()) return
		const album = active.value
		if (!album) return
		const out = remindOneMember(convId.value, user.id, `相册「${album.name}」还没收到你的照片，来补几张吧。`, `album:${album.id}`, '群相册', { kind: 'album', itemId: album.id })
		if (out === 'repeat') {
			uni.showToast({ title: '刚提醒过，10 分钟内不重复 @', icon: 'none' })
			return
		}
		if (out !== 'sent') {
			uni.showToast({ title: '提醒失败，请重试', icon: 'none' })
			return
		}
		markReminded('album', album.id, user.id)
		uni.showToast({ title: `已在群里 @${user.name}`, icon: 'none' })
	}

	function remindUploaders() {
		if (blocked()) return
		if (!active.value) return
		if (albumCollected.value) {
			uni.showToast({ title: '全员都传过了', icon: 'none' })
			return
		}
		// 只差自己这一张：这个按钮不是催办，是直接补一张
		if (albumOnlyMe.value) {
			addPhoto()
			return
		}
		const count = remindAlbumUploaders(convId.value, active.value.id)
		if (!count) {
			uni.showToast({
				title: allOthersNudged.value
					? '除你以外的成员都催过了'
					: pendingMembers.value.length
						? '这些成员 10 分钟内都催过了'
						: '没有可提醒的成员',
				icon: 'none',
			})
			return
		}
		peopleOpen.value = false
		uni.showToast({ title: `已在群里 @${count} 位成员`, icon: 'none' })
	}

	function shareAlbum() {
		if (blocked()) return
		if (!active.value) return
		if (!shareGroupAlbum(convId.value, active.value.id)) return
		uni.showToast({ title: active.value.sharedAt ? '已再发一次' : '已发到群聊', icon: 'none' })
	}
</script>

<template>
	<view class="qq-page album-page">
		<qq-navbar title="群相册" bg="#F7F8FA">
			<template #right>
				<view class="album-hd" @tap="openCreate" :class="{ 'is-ro': readOnly }">
					<tn-icon name="add" size="22px" color="tn-grey-dark" />
				</view>
			</template>
		</qq-navbar>

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<!-- 相册汇总 -->
		<view class="album-hero">
			<view class="album-hero__deco" />
			<view class="album-hero__main">
				<text class="album-hero__eyebrow">群相册 · {{ conv ? conv.name : '群聊' }}</text>
				<text class="album-hero__title">{{ albums.length }} 个相册</text>
				<text class="album-hero__sub">共 {{ totalPhotos }} 张照片，记录群里的每个瞬间</text>
			</view>
			<view class="album-hero__stack">
				<image
					v-for="(photo, index) in heroPhotos"
					:key="photo + index"
					class="album-hero__pic"
					:class="'album-hero__pic--' + (index + 1)"
					:src="photo"
					mode="aspectFill"
				/>
				<view v-if="!heroPhotos.length" class="album-hero__empty">
					<tn-icon name="image" size="22px" color="rgba(255,255,255,0.7)" />
				</view>
			</view>
		</view>

		<view
			v-if="mineAlbums.length || lateAlbums.length || todayAlbums.length || onlyMeAlbums.length"
			class="album-filter"
		>
			<view
				class="album-filter__item"
				:class="{ 'album-filter__item--on': albumFilter === 'all' }"
				@tap="selectAlbumFilter('all')"
			>
				<text class="album-filter__text">全部 {{ albums.length }}</text>
			</view>
			<view
				v-if="mineAlbums.length"
				class="album-filter__item"
				:class="{ 'album-filter__item--on': albumFilter === 'mine' }"
				@tap="selectAlbumFilter('mine')"
			>
				<text class="album-filter__text">我负责的 {{ mineAlbums.length }}</text>
			</view>
			<view
				v-if="lateAlbums.length"
				class="album-filter__item album-filter__item--late"
				:class="{ 'album-filter__item--on': albumFilter === 'late' }"
				@tap="selectAlbumFilter('late')"
			>
				<text class="album-filter__text">已超时 {{ lateAlbums.length }}</text>
			</view>
			<view
				v-if="todayAlbums.length"
				class="album-filter__item album-filter__item--today"
				:class="{ 'album-filter__item--on': albumFilter === 'today' }"
				@tap="selectAlbumFilter('today')"
			>
				<text class="album-filter__text">今天截止 {{ todayAlbums.length }}</text>
			</view>
			<view
				v-if="onlyMeAlbums.length"
				class="album-filter__item album-filter__item--onlyme"
				:class="{ 'album-filter__item--on': albumFilter === 'onlyme' }"
				@tap="selectAlbumFilter('onlyme')"
			>
				<text class="album-filter__text">只差你 {{ onlyMeAlbums.length }}</text>
			</view>
		</view>

		<!-- 相册切换 -->
		<scroll-view class="album-scroll" scroll-x>
			<view class="album-row">
				<view
					v-for="album in visibleAlbums"
					:key="album.id"
					class="album-card"
					:class="{ 'album-card--active': activeId === album.id }"
					@tap="selectAlbum(album)"
				>
					<image v-if="album.photos[0]" class="album-card__cover" :src="album.photos[0]" mode="aspectFill" />
					<view v-else class="album-card__cover album-card__cover--empty">
						<tn-icon name="image" size="19px" color="#9AA0A8" />
					</view>
					<view class="album-card__mask" />
					<text
						v-if="albumDueTagOf(album)"
						class="album-card__due"
						:class="`album-card__due--${albumDueTagOf(album)}`"
						>{{ albumDueText(album) }}</text
					>
					<view v-if="album.assigneeId" class="album-card__owner">
						<text class="album-card__owner-text">{{ albumOwnerOf(album) }}</text>
					</view>
					<text class="album-card__name">{{ album.name }}</text>
					<text class="album-card__count">{{ album.photos.length }} 张</text>
				</view>
				<view class="album-card album-card--new" @tap="openCreate" :class="{ 'is-ro': readOnly }">
					<view class="album-card__new">
						<tn-icon name="add" size="18px" color="#9AA0A8" />
						<text class="album-card__new-text">新建相册</text>
					</view>
				</view>
			</view>
		</scroll-view>

		<!-- 当前相册照片 -->
		<view v-if="active" class="album-gallery">
			<view class="album-gallery__head">
				<view class="album-gallery__title-row">
					<text class="album-gallery__title">{{ active.name }}</text>
					<text class="album-gallery__count">{{ active.photos.length }} 张照片</text>
					<view
						class="album-gallery__due"
						:class="`album-gallery__due--${albumAllUploaded(active) ? 'done' : dueToneOf(active.due) || 'none'}`"
						@tap.stop="openDue"
					>
						<text class="album-gallery__due-text">{{
							active.due ? `截止 ${active.due}` : '设收图截止'
						}}</text>
					</view>
					<view class="album-gallery__share" @tap.stop="shareAlbum">
						<tn-icon name="share-triangle" size="12px" color="#12B7F5" />
						<text class="album-gallery__share-text">
							{{ active.sharedAt ? `再发一次 · ${active.sharedAt}` : '发到群聊' }}
						</text>
					</view>
				</view>
				<view class="album-gallery__meta-row">
					<text class="album-gallery__meta">创建于 {{ active.createdAt }}</text>
					<view class="album-gallery__people" @tap.stop="openPeople">
						<text
							class="album-gallery__people-text"
							:class="{ 'album-gallery__people-text--act': albumOnlyMe }"
							>{{
								albumCollected
									? '全员已交齐'
									: albumOnlyMe
										? '还差你 1 张'
										: `已传 ${uploadedCount} / ${albumBase}`
							}} ›</text
						>
					</view>
					<view
						v-if="nudgeTrailCount"
						class="album-gallery__trail"
						@tap.stop="openNudgeTrail"
					>
						<text>已催 {{ nudgeTrailCount }} 人</text>
					</view>
					<view
						v-if="canNudgeUploaders"
						class="album-gallery__nudge"
						:class="[
							`album-gallery__nudge--${nudgeUploadTone}`,
							{ 'album-gallery__nudge--idle': !nudgeUploadRest },
						]"
						@tap.stop="remindUploaders"
					>
						<text>{{ nudgeUploadLabel }}</text>
					</view>
				</view>
			</view>

			<view v-if="photoDropNotice" class="album-gallery__drop">
				<text class="album-gallery__drop__text"
					>本机存储不够，刚才 {{ photoDropNotice.count }} 张照片没存住</text
				>
				<text class="album-gallery__drop__act" @tap.stop="reuploadDropped">重新选图</text>
				<text class="album-gallery__drop__close" @tap.stop="dismissPhotoDrop">×</text>
			</view>

			<view class="album-grid">
				<view
					v-for="(photo, index) in active.photos"
					:key="photo + index"
					class="album-tile"
					@tap="previewPhoto(index)"
				>
					<image class="album-tile__img" :src="photo" mode="aspectFill" />
				</view>
				<view class="album-tile album-tile--add" @tap="addPhoto">
					<tn-icon name="add" size="20px" color="#9AA0A8" />
					<text class="album-tile__add-text">添加照片</text>
				</view>
			</view>
			<text class="album-gallery__tip">点击照片查看大图 · 「添加照片」从本机选图，压缩后存进演示数据</text>
		</view>

		<qq-empty
			v-else
			icon="image"
			title="还没有相册"
			sub="创建一个相册，把群里的照片收在一起"
			action-text="新建相册"
			@action="openCreate"
		/>

		<text class="album-footer">群相册为本地演示数据</text>

		<!-- 上传情况 -->
		<qq-roster-sheet
			:visible="peopleOpen && !!active"
			:title="active ? active.name : ''"
			:subtitle="
				albumCollected
					? `${albumBase} 人全部交齐，可以发到群聊了`
					: albumOnlyMe
						? `别人都交齐了，就等你这一张（其余 ${albumBase - 1} 人都传了）`
						: `已上传 ${uploadedCount} 人 · 未上传 ${pendingCount} 人`
			"
			:tabs="
				albumCollected
					? [{ key: 'uploaded', label: `已上传 ${uploadedCount}` }]
					: albumOnlyMe
						? [
								{ key: 'uploaded', label: `已上传 ${albumBase - 1}` },
								{ key: 'pending', label: `未上传 ${pendingCount || 1}` },
							]
						: [
								{ key: 'uploaded', label: `已上传 ${uploadedCount}` },
								{ key: 'pending', label: '未上传' },
							]
			"
			:active-tab="peopleTab"
			:members="peopleTab === 'uploaded' ? uploadedMembers : pendingMembers"
			:state-text="peopleTab === 'uploaded' ? '已上传' : '未上传'"
			:note="
				peopleTab === 'uploaded'
					? offRosterCount > 0
						? `名册 ${roster.length} 人，另有 ${offRosterCount} 人只在群人数里、没有资料`
						: '列表按群名册展示'
					: ''
			"
			:empty-text="
				peopleTab === 'uploaded' ? '还没有人上传' : albumOnlyMe ? '别人都交齐了，就差你这一张' : '所有成员都传过了'
			"
			:footer-text="footerLabel()"
			:footer-idle="footerIdle"
			:action-of="memberAction"
			:action-done-of="memberDone"
			:sub-of="memberSub"
			:meta-text="remindMeta"
			accent="#32C48D"
			@tab-change="peopleTab = $event"
			@close="peopleOpen = false"
			@footer="remindUploaders"
			@member-action="remindMember"
			@row-tap="openMemberCard"
		>
			<template #header>
				<view v-if="active" class="album-part__assign-row">
					<view class="album-part__assign" @tap="openAssign">
						<tn-icon name="user" size="12px" color="#32C48D" />
						<text class="album-part__assign-text">
							{{
								albumAssignee
									? `${albumAssignee === '我' ? '我负责' : `指派给 ${albumAssignee}`}${
											uploadedIds.has(active.assigneeId || '') ? ' · 已上传' : ''
										}`
									: '指派给成员'
							}}
						</text>
						<tn-icon name="right" size="10px" color="#32C48D" />
					</view>
					<text v-if="albumNudgedAt" class="album-part__nudged">上次 {{ albumNudgedAt }}</text>
					<view
						v-if="albumAssignee && active.assigneeId !== 'me' && !uploadedIds.has(active.assigneeId || '')"
						class="album-part__nudge"
						@tap.stop="nudgeAssignee"
					>
						<text class="album-part__nudge-text">催他</text>
					</view>
				</view>
			</template>
		</qq-roster-sheet>

		<qq-nudge-sheet
			v-if="nudgeSheet"
			:cool="nudgeSheet.cool"
			:sub="nudgeSheet.sub"
			:entries="nudgeSheet.entries"
			@close="nudgeSheet = null"
		/>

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
				albumAssignee
					? `当前指派给 ${albumAssignee} · 再点一次可取消｜${assignHistoryOf(active)}`
					: `还没指派，点一位成员即可指派${assignHistoryOf(active) ? '｜' + assignHistoryOf(active) : ''}`
			"
			accent="#32C48D"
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
			accent="#32C48D"
			@action="remindFromCard"
			@close="memberCard = null"
		/>

		<!-- 收图截止 -->
		<view v-if="dueShow" class="album-mask" @tap="dueShow = false">
			<view class="album-sheet" @tap.stop>
				<view class="album-sheet__head">
					<text class="album-sheet__title">设置收图截止</text>
					<view class="album-sheet__close" @tap="dueShow = false">
						<tn-icon name="close" size="15px" color="#9AA0A8" />
					</view>
				</view>
				<text class="album-sheet__label">过点后封面标和群信息格子会一起变红</text>
				<view class="album-due__list">
					<view
						v-for="opt in dueOptions"
						:key="opt"
						class="album-due__opt"
						:class="{ 'album-due__opt--on': active && active.due === opt }"
						@tap="pickDue(opt)"
					>
						<view class="album-due__tone" :class="`album-due__tone--${dueToneOf(opt)}`" />
						<text class="album-due__text">{{ opt }}</text>
						<text class="album-due__hint">{{
							dueToneOf(opt) === 'late' ? '已过点' : dueToneOf(opt) === 'today' ? '今天' : '明天'
						}}</text>
						<tn-icon v-if="active && active.due === opt" name="check" size="13px" color="#32C48D" />
					</view>
					<view class="album-due__opt" @tap="pickDue('')">
						<text class="album-due__text">清除截止</text>
					</view>
				</view>
				<text class="album-sheet__tip">和待办、投票用的是同一套截止写法，改完立刻生效</text>
			</view>
		</view>

		<!-- 新建相册 -->
		<view v-if="createShow" class="album-mask" @tap="closeCreate">
			<view class="album-sheet" @tap.stop>
				<view class="album-sheet__head">
					<text class="album-sheet__title">新建群相册</text>
					<view class="album-sheet__close" @tap="closeCreate">
						<tn-icon name="close" size="15px" color="#9AA0A8" />
					</view>
				</view>

				<text class="album-sheet__label">相册名称</text>
				<input
					v-model="albumName"
					class="album-sheet__input"
					maxlength="16"
					placeholder="例如：团建合影"
					confirm-type="done"
				/>

				<text class="album-sheet__label">选择封面</text>
				<view class="album-sheet__covers">
					<view
						v-for="cover in coverOptions"
						:key="cover"
						class="album-sheet__cover"
						:class="{ 'album-sheet__cover--active': selectedCover === cover }"
						@tap="selectedCover = cover"
					>
						<image class="album-sheet__cover-img" :src="cover" mode="aspectFill" />
						<view v-if="selectedCover === cover" class="album-sheet__check">
							<tn-icon name="check" size="12px" color="#FFFFFF" />
						</view>
					</view>
				</view>

				<text class="album-sheet__label">收图截止</text>
				<view class="album-due__picks">
					<view class="album-due__pick" :class="{ 'album-due__pick--on': !newDue }" @tap="newDue = ''">
						<text class="album-due__pick-text">不设</text>
					</view>
					<view
						v-for="opt in dueOptions"
						:key="opt"
						class="album-due__pick"
						:class="{ 'album-due__pick--on': newDue === opt }"
						@tap="newDue = opt"
					>
						<text class="album-due__pick-text">{{ opt }}</text>
					</view>
				</view>

				<view class="album-sheet__submit" @tap="saveAlbum">
					<text>创建相册</text>
				</view>
				<text class="album-sheet__tip">创建后会立刻在群里发出相册卡片，可继续添加照片</text>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.album-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: calc(28px + env(safe-area-inset-bottom));
		background-color: var(--qq-card-2);
	}

	.album-hd {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
	}

	.album-hero {
		position: relative;
		display: flex;
		align-items: center;
		margin: 6px 12px 0;
		padding: 18px 16px;
		border-radius: 16px;
		background: linear-gradient(135deg, #1b2b4b 0%, #2d5fa8 58%, #12b7f5 130%);
		overflow: hidden;
	}

	.album-hero__deco {
		position: absolute;
		right: -40px;
		top: -60px;
		width: 150px;
		height: 150px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.07);
	}

	.album-hero__main {
		position: relative;
		z-index: 1;
		flex: 1;
		min-width: 0;
	}

	.album-hero__eyebrow {
		display: block;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.66);
	}

	.album-hero__title {
		display: block;
		margin-top: 6px;
		font-size: 23px;
		font-weight: 700;
		color: #ffffff;
	}

	.album-hero__sub {
		display: block;
		margin-top: 6px;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.7);
	}

	.album-hero__stack {
		position: relative;
		width: 92px;
		height: 72px;
		flex-shrink: 0;
	}

	.album-hero__pic {
		position: absolute;
		width: 56px;
		height: 56px;
		border-radius: 8px;
		border: 2px solid rgba(255, 255, 255, 0.82);
		box-shadow: 0 6px 14px rgba(0, 0, 0, 0.22);
	}

	.album-hero__pic--1 {
		left: 0;
		top: 6px;
		transform: rotate(-8deg);
	}

	.album-hero__pic--2 {
		left: 20px;
		top: 0;
		z-index: 2;
		transform: rotate(2deg);
	}

	.album-hero__pic--3 {
		left: 38px;
		top: 10px;
		transform: rotate(9deg);
	}

	.album-hero__empty {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 60px;
		height: 60px;
		margin: 4px 0 0 16px;
		border-radius: 10px;
		border: 1px dashed rgba(255, 255, 255, 0.35);
	}

	.album-scroll {
		margin-top: 12px;
		white-space: nowrap;
	}

	.album-row {
		display: inline-flex;
		align-items: stretch;
		padding: 0 12px;
	}

	.album-filter {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 12px 12px 0;
		overflow-x: auto;
	}

	.album-filter__item {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		height: 26px;
		padding: 0 12px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.album-filter__item--on {
		background-color: rgba(50, 196, 141, 0.14);
	}

	/* 两枚压力胶囊不激活时只染字色，激活才铺底，和群待办/投票的胶囊同一做法 */
	.album-filter__item--late .album-filter__text {
		color: #fa5151;
	}

	.album-filter__item--today .album-filter__text {
		color: #ff8d1a;
	}

	.album-filter__item--late.album-filter__item--on {
		background-color: rgba(250, 81, 81, 0.12);
	}

	.album-filter__item--today.album-filter__item--on {
		background-color: rgba(255, 141, 26, 0.12);
	}

	.album-filter__item--onlyme .album-filter__text {
		color: #ff8f1a;
	}

	.album-filter__item--onlyme.album-filter__item--on {
		background-color: rgba(255, 143, 26, 0.12);
	}

	.album-filter__text {
		font-size: 11px;
		color: var(--qq-text-3);
		white-space: nowrap;
	}

	.album-filter__item--on .album-filter__text {
		font-weight: 600;
		color: #32c48d;
	}

	/* 压力档激活时保留自己的红/橙，只借「全部」那套加粗，不和绿色状态混在一起 */
	.album-filter__item--late.album-filter__item--on .album-filter__text {
		color: #fa5151;
	}

	.album-filter__item--today.album-filter__item--on .album-filter__text {
		color: #ff8d1a;
	}

	.album-filter__item--onlyme.album-filter__item--on .album-filter__text {
		color: #ff8f1a;
	}

	.album-card__owner {
		position: absolute;
		top: 6px;
		left: 6px;
		z-index: 2;
		display: flex;
		align-items: center;
		height: 16px;
		padding: 0 6px;
		border-radius: 8px;
		background: rgba(50, 196, 141, 0.88);
	}

	.album-card__owner-text {
		font-size: 9px;
		line-height: 16px;
		color: #ffffff;
	}

	.album-card__due {
		position: absolute;
		top: 6px;
		right: 6px;
		z-index: 2;
		display: flex;
		align-items: center;
		height: 16px;
		padding: 0 6px;
		border-radius: 8px;
		font-size: 9px;
		font-weight: 600;
		line-height: 16px;
		color: #ffffff;
	}

	.album-card__due--late {
		background-color: rgba(250, 81, 81, 0.92);
	}

	.album-card__due--today {
		background-color: rgba(255, 141, 26, 0.94);
	}

	.album-card__due--tomorrow {
		background-color: rgba(64, 128, 200, 0.92);
	}

	.album-card__due--done {
		background-color: rgba(50, 196, 141, 0.92);
	}

	.album-card {
		position: relative;
		flex-shrink: 0;
		width: 112px;
		height: 88px;
		margin-right: 9px;
		border-radius: 12px;
		overflow: hidden;
		border: 1.5px solid transparent;
	}

	.album-card--active {
		border-color: #12b7f5;
	}

	.album-card__cover {
		width: 100%;
		height: 100%;
		display: block;
	}

	.album-card__cover--empty {
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: var(--qq-card);
	}

	.album-card__mask {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 52px;
		background: linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.66) 100%);
	}

	.album-card__name {
		position: absolute;
		left: 8px;
	right: 8px;
		bottom: 17px;
		font-size: 11.5px;
		font-weight: 600;
		color: #ffffff;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.album-card__count {
		position: absolute;
		left: 8px;
		bottom: 5px;
		font-size: 9px;
		color: rgba(255, 255, 255, 0.76);
	}

	.album-card--new {
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: var(--qq-card);
		border: 1px dashed var(--qq-line-strong);
	}

	.album-card__new {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
	}

	.album-card__new-text {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.album-gallery {
		margin: 14px 12px 0;
	}

	/* 标题行塞进截止胶囊后一行放不下两列，改成上下两行：标题在上，创建/已传在下 */
	.album-gallery__head {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 3px;
	}

	.album-gallery__title-row {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	/* 标题行现在要同时放标题、张数、截止、发到群聊，名字太长就截断，别把胶囊挤到第二行 */
	.album-gallery__title {
		max-width: 140px;
		overflow: hidden;
		font-size: 15px;
		font-weight: 600;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--qq-text);
	}

	.album-gallery__share {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		margin-left: 8px;
		padding: 3px 8px;
		border-radius: 11px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.album-gallery__share-text {
		margin-left: 3px;
		font-size: 9.5px;
		color: #12b7f5;
	}

	.album-gallery__count {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.album-gallery__meta {
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.album-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 7px;
		margin-top: 10px;
	}

	.album-tile {
		position: relative;
		aspect-ratio: 1;
		border-radius: 9px;
		overflow: hidden;
		background-color: var(--qq-card);
	}

	.album-tile__img {
		width: 100%;
		height: 100%;
		display: block;
	}

	.album-tile--add {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 5px;
		border: 1px dashed var(--qq-line-strong);
		background-color: transparent;
	}

	.album-tile__add-text {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.album-gallery__tip {
		display: block;
		margin-top: 9px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.album-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 58px 24px 0;
	}

	.album-empty__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background-color: var(--qq-card);
	}

	.album-empty__text {
		margin-top: 14px;
		font-size: 14px;
		color: var(--qq-text-2);
	}

	.album-empty__sub {
		margin-top: 6px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.album-empty__btn {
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


	.album-gallery__meta-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 6px;
		row-gap: 6px;
		margin-top: 3px;
	}

	/* 几枚都别被 flex 压窄，否则「截止 周五 18:00」会被折成两行 */
	.album-gallery__meta,
	.album-gallery__due,
	.album-gallery__people,
	.album-gallery__trail,
	.album-gallery__nudge {
		flex-shrink: 0;
		white-space: nowrap;
	}

	/* 卡头直接催未上传的人：不必先点开「已传 100 / 128」再找页脚按钮 */
	.album-gallery__nudge {
		padding: 2px 7px;
		border-radius: 10px;
		font-size: 9.5px;
		font-weight: 500;
		background-color: rgba(255, 141, 26, 0.12);
		color: #ff8d1a;

		&--normal {
			background-color: rgba(18, 183, 245, 0.12);
			color: #12b7f5;
		}

		&--late {
			background-color: rgba(250, 81, 81, 0.12);
			color: #fa5151;
		}

		&--idle {
			background-color: var(--qq-card-2);
			color: var(--qq-text-3);
		}
	}

	/* 快照写满被迫丢掉那几张内联图后，在相册里留一条能就地重传的提示 */
	.album-gallery__drop {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		padding: 8px 10px;
		border-radius: 10px;
		background-color: rgba(255, 141, 26, 0.1);

		&__text {
			flex: 1;
			min-width: 0;
			font-size: 11px;
			line-height: 1.4;
			color: #ff8d1a;
		}

		&__act {
			flex-shrink: 0;
			padding: 4px 10px;
			border-radius: 10px;
			background-color: #ff8d1a;
			font-size: 11px;
			font-weight: 600;
			color: #fff;
			white-space: nowrap;
		}

		&__close {
			flex-shrink: 0;
			padding: 0 2px;
			font-size: 13px;
			color: var(--qq-text-3);
		}
	}

	/* 已经催过多少人的痕迹：和投票卡那枚一样只报人数，具体时间点开台账看 */
	.album-gallery__trail {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		padding: 2px 7px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
		font-size: 9.5px;
		color: var(--qq-text-3);
		white-space: nowrap;
	}

	.album-gallery__people {
		padding: 2px 7px;
		border-radius: 10px;
		background-color: rgba(50, 196, 141, 0.12);
	}

	/* meta 行中间那枚截止胶囊：没设是灰底灰字，设了按档染色 */	.album-gallery__due {
		padding: 2px 7px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.album-gallery__due-text {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.album-gallery__due--late {
		background-color: rgba(250, 81, 81, 0.12);
	}

	.album-gallery__due--late .album-gallery__due-text {
		color: #fa5151;
	}

	.album-gallery__due--today {
		background-color: rgba(255, 141, 26, 0.12);
	}

	.album-gallery__due--today .album-gallery__due-text {
		color: #ff8d1a;
	}

	.album-gallery__due--tomorrow {
		background-color: rgba(64, 128, 200, 0.12);
	}

	.album-gallery__due--tomorrow .album-gallery__due-text {
		color: #4080c8;
	}

	.album-gallery__due--done {
		background-color: rgba(50, 196, 141, 0.12);
	}

	.album-gallery__due--done .album-gallery__due-text {
		color: #32c48d;
	}

	.album-due__picks {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 8px;
	}

	.album-due__pick {
		display: flex;
		align-items: center;
		height: 30px;
		padding: 0 12px;
		border-radius: 15px;
		background-color: var(--qq-card-2);
	}

	.album-due__pick--on {
		background-color: rgba(50, 196, 141, 0.14);
	}

	.album-due__pick-text {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.album-due__pick--on .album-due__pick-text {
		font-weight: 600;
		color: #32c48d;
	}

	.album-due__list {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 10px;
	}

	.album-due__opt {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 44px;
		padding: 0 12px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.album-due__opt--on {
		background-color: rgba(50, 196, 141, 0.12);
	}

	.album-due__tone {
		width: 8px;
		height: 8px;
		border-radius: 4px;
		background-color: var(--qq-text-3);
	}

	.album-due__tone--late {
		background-color: #fa5151;
	}

	.album-due__tone--today {
		background-color: #ff8d1a;
	}

	.album-due__tone--tomorrow {
		background-color: #4080c8;
	}

	.album-due__text {
		flex: 1;
		font-size: 12.5px;
		color: var(--qq-text-1);
	}

	.album-due__hint {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.album-gallery__people-text {
		font-size: 9.5px;
		color: #32c48d;
	}

	/* 只差我这一张：绿的「已传满」会自相矛盾，换成橙色欠一 */
	.album-gallery__people-text--act {
		color: #ff8f1a;
	}

	.album-part__assign-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.album-part__nudged {
		font-size: 10px;
		line-height: 15px;
		color: var(--qq-text-3);
	}

	.album-part__nudge {
		display: flex;
		align-items: center;
		height: 15px;
		padding: 0 7px;
		border-radius: 8px;
		background-color: rgba(50, 196, 141, 0.12);
	}

	.album-part__nudge-text {
		font-size: 10px;
		line-height: 15px;
		color: #32c48d;
	}

	.album-part__assign {
		display: flex;
		width: fit-content;
		align-items: center;
		gap: 4px;
		height: 24px;
		margin-top: 8px;
		padding: 0 8px;
		border-radius: 12px;
		background: rgba(50, 196, 141, 0.12);
	}

	.album-part__assign-text {
		font-size: 10.5px;
		color: #32c48d;
	}

	.album-footer {
		display: block;
		padding: 18px 0 6px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.album-mask {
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

	.album-sheet {
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 18px 16px calc(20px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
	}

	.album-sheet__head {
		display: flex;
		align-items: center;
	}

	.album-sheet__title {
		flex: 1;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-sheet__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
	}

	.album-sheet__label {
		display: block;
		margin-top: 15px;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.album-sheet__input {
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

	.album-sheet__covers {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}

	.album-sheet__cover {
		position: relative;
		width: 72px;
		height: 56px;
		border-radius: 8px;
		overflow: hidden;
		border: 2px solid transparent;
	}

	.album-sheet__cover--active {
		border-color: #12b7f5;
	}

	.album-sheet__cover-img {
		width: 100%;
		height: 100%;
		display: block;
	}

	.album-sheet__check {
		position: absolute;
		right: 3px;
		bottom: 3px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 17px;
		height: 17px;
		border-radius: 50%;
		background-color: #12b7f5;
	}

	.album-sheet__submit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 44px;
		margin-top: 20px;
		border-radius: 12px;
		background: linear-gradient(135deg, #18c0ff 0%, #0a9ed8 100%);
		color: #ffffff;
		font-size: 15px;
		font-weight: 600;
	}

	.album-sheet__tip {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}
</style>
