<script lang="ts" setup>
	import { computed, ref, watch } from 'vue'
	import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
	import {
		addZonePhotoComment,
		addZonePhotos,
		deleteZonePhoto,
		deleteZonePhotoComment,
		deleteZonePhotos,
		canViewUserSpace,
		commentsVisibleToViewer,
		findUser,
		findUserOrNull,
		moveZonePhotos,
		reorderZonePhotos,
		setZoneAlbumCover,
		shareZoneAlbumToChat,
		shareZonePhotoToChat,
		sortedConversations,
		qqStore,
		toggleZonePhotoLike,
		undoZonePhotoMove,
		updateZonePhotoCaption,
		zoneAlbumById,
		zoneAlbumCover,
		zoneAlbumsOf,
		zonePhotoMoveOrigin,
		zonePhotoMoveUndoSummary,
	} from '@/qq/store'
	import {
		zonePhotoOptions,
		zonePhotoTimeBucket,
		zonePhotoMatchesKeyword,
		zonePhotoMatchesTimeFilter,
		zonePhotoDemoInfo,
	} from '@/qq/zone'
	import type { ZonePhotoTimeFilter } from '@/qq/zone'
	import { MOVE_ACTION_MS, MOVE_RESULT_MS, RESTORE_CONFIRM_MS, RESTORE_HIGHLIGHT_MS } from '@/qq/feedback'
	import { goBack, goDynamicByAlbumReferences, goDynamicByPhoto, goMissingUser, goPublishMoment, goZoneAlbum } from '@/qq/router'
	import type { QQComment, QQConversation, QQZonePhoto } from '@/qq/types'

	type PhotoFilter = ZonePhotoTimeFilter | 'moved'

	const ownerId = ref('me')
	const albumId = ref('')
	const manageMode = ref(false)
	const pickerOpen = ref(false)
	const selectedUrls = ref<string[]>([])
	const selectMode = ref(false)
	const selectedIds = ref<string[]>([])
	const moveOpen = ref(false)
	const moveTargetId = ref('')
	const sortOpen = ref(false)
	const sortDraftIds = ref<string[]>([])
	const sortDragId = ref('')
	const sortOverId = ref('')
	const photoFilter = ref<PhotoFilter>('all')
	const photoKeyword = ref('')
	const searchOpen = ref(false)
	const commentPhotoId = ref('')
	const commentText = ref('')
	const viewerOpen = ref(false)
	const viewerIndex = ref(0)
	const viewerMenuOpen = ref(false)
	const photoInfoOpen = ref(false)
	const shareOpen = ref(false)
	const shareMode = ref<'photo' | 'album'>('photo')
	const shareKeyword = ref('')
	const shareSelected = ref<string[]>([])
	const captionEditOpen = ref(false)
	const captionDraft = ref('')
	const captionPhotoId = ref('')
	const routePhotoId = ref('')
	const routeMoved = ref(false)
	/** 从聊天照片卡的来源行进入原相册时，提示照片已移到目标相册 */
	const sourceMovedHint = ref<{
		albumId: string
		albumName: string
		photoId: string
	} | null>(null)
	const moveUndoHint = ref<{
		count: number
		targetName: string
		synced: number
		kept: number
		done?: boolean
		filterCleared?: boolean
	} | null>(null)
	const lastMoveUndo = ref<{
		count: number
		role: 'from' | 'to'
		albumName: string
		albumId: string
		photos: { id: string; url: string }[]
		remaining: number
	} | null>(null)
	const recentRestoredIds = ref<string[]>([])
	const restoredConfirm = ref<{
		count: number
		photoIds: string[]
	} | null>(null)
	/** 删除照片 / 评论共用的页面内确认状态 */
	const confirmState = ref<{
		kind: 'batch' | 'photo' | 'comment'
		title: string
		content: string
		confirmText: string
		ids?: string[]
		photo?: QQZonePhoto
		comment?: QQComment
	} | null>(null)
	const photoActionOpen = ref(false)
	const photoActionTarget = ref<QQZonePhoto | null>(null)
	/** 来源端「已恢复」条的照片缩略图，直接在当前相册解析 */
	const restoredConfirmPhotos = computed(() => {
		const target = restoredConfirm.value
		const current = album.value
		if (!target || !current) return []
		return target.photoIds
			.map((id) => current.photos.find((photo) => photo.id === id))
			.filter((photo): photo is QQZonePhoto => Boolean(photo))
			.slice(0, 3)
			.map((photo) => ({ id: photo.id, url: photo.url }))
	})
	const recentReturnTo = ref<{
		albumId: string
		albumName: string
		count: number
		photoIds: string[]
	} | null>(null)
	/** 回跳卡左侧显示本次恢复照片，最多 3 张，来源相册里解析地址 */
	const returnPhotos = computed(() => {
		const target = recentReturnTo.value
		if (!target) return []
		const album = zoneAlbumById(ownerId.value, target.albumId)
		if (!album) return []
		return target.photoIds
			.map((id) => album.photos.find((photo) => photo.id === id))
			.filter((photo): photo is QQZonePhoto => Boolean(photo))
			.slice(0, 3)
			.map((photo) => ({ id: photo.id, url: photo.url }))
	})
	let moveUndoTimer: ReturnType<typeof setTimeout> | null = null
	let restoredTimer: ReturnType<typeof setTimeout> | null = null
	let restoredConfirmTimer: ReturnType<typeof setTimeout> | null = null
	let returnTimer: ReturnType<typeof setTimeout> | null = null

	onLoad((options: any) => {
		ownerId.value = options?.owner || 'me'
		if (!findUserOrNull(ownerId.value)) {
			goMissingUser()
			return
		}
		if (!canViewUserSpace(ownerId.value)) {
			goMissingUser('该好友空间不可见')
			return
		}
		albumId.value = options?.id || ''
		routePhotoId.value = options?.photo ? String(options.photo) : ''
		const routeRestoredIds = options?.restored
			? String(options.restored)
					.split(',')
					.map((id) => id.trim())
					.filter(Boolean)
			: []
		routeMoved.value = String(options?.moved || '') === '1'
		if (String(options?.sourceMoved || '') === '1') {
			sourceMovedHint.value = {
				albumId: String(options?.sourceAlbum || ''),
				albumName: String(options?.sourceName || '当前相册'),
				photoId: String(options?.sourcePhoto || ''),
			}
		}
		refreshLastMoveUndo()
		if (routeMoved.value) {
			setTimeout(() => {
				if (recentMovedIds.value.length) photoFilter.value = 'moved'
			}, 0)
		}
		if (routeRestoredIds.length) {
			setTimeout(() => {
				revealRestoredPhotos(routeRestoredIds)
				highlightRestored(routeRestoredIds)
				showRestoredConfirm(routeRestoredIds)
			}, 0)
		}
		if (routePhotoId.value) {
			setTimeout(openRoutePhoto, 0)
		} else {
			// 整本相册卡片不带照片 ID，相册被删除时直接提示并返回
			setTimeout(() => {
				if (album.value) return
				uni.showToast({ title: '这个相册已被删除', icon: 'none' })
				setTimeout(() => goBack(), 500)
			}, 0)
		}
	})

	onUnload(() => {
		if (moveUndoTimer) clearTimeout(moveUndoTimer)
		if (restoredTimer) clearTimeout(restoredTimer)
		if (restoredConfirmTimer) clearTimeout(restoredConfirmTimer)
		if (returnTimer) clearTimeout(returnTimer)
	})

	onShow(() => {
		refreshLastMoveUndo()
	})

	const isOwner = computed(() => ownerId.value === 'me')
	const owner = computed(() => findUser(ownerId.value))
	const ownerLabel = computed(() => (isOwner.value ? '我的相册' : `${owner.value.name}的相册`))
	const album = computed(() => zoneAlbumById(ownerId.value, albumId.value))
	const relatedMoments = computed(() => {
		const current = album.value
		if (!current) return []
		const photoUrls = new Set(current.photos.map((photo) => photo.url))
		return qqStore.moments.filter(
			(moment) =>
				moment.userId === ownerId.value &&
				(moment.albumId === current.id ||
					(photoUrls.size > 0 && moment.images.some((url) => photoUrls.has(url)))) &&
				(moment.userId === 'me' || moment.visibility !== 'self')
		)
	})
	const relatedMomentCount = computed(() => relatedMoments.value.length)
	const relatedMomentSourceCount = computed(
		() => (album.value ? relatedMoments.value.filter((moment) => moment.albumId === album.value!.id).length : 0)
	)
	const relatedMomentReferenceCount = computed(
		() => relatedMomentCount.value - relatedMomentSourceCount.value
	)
	const relatedMomentLabel = computed(() => {
		if (!relatedMomentCount.value) return ''
		if (relatedMomentSourceCount.value && relatedMomentReferenceCount.value) {
			return `${relatedMomentCount.value} 条说说与这本相册相关`
		}
		if (relatedMomentSourceCount.value) {
			return `${relatedMomentCount.value} 条说说用了这本相册`
		}
		return `${relatedMomentCount.value} 条说说引用了本相册照片`
	})
	const photos = computed(() => album.value?.photos || [])
	const recentMovedIds = computed(() => {
		const current = album.value
		if (!current) return []
		return current.photos
			.filter((photo) => !!zonePhotoMoveOrigin(ownerId.value, current.id, photo.id))
			.map((photo) => photo.id)
	})
	const keywordPhotos = computed(() =>
		photos.value.filter((photo) => zonePhotoMatchesKeyword(photo, photoKeyword.value))
	)
	const filteredPhotos = computed(() => {
		const filter = photoFilter.value
		if (filter === 'moved') {
			return keywordPhotos.value.filter((photo) => recentMovedIds.value.includes(photo.id))
		}
		return keywordPhotos.value.filter((photo) => zonePhotoMatchesTimeFilter(photo, filter))
	})
	const visiblePhotos = computed(() => (manageMode.value ? photos.value : filteredPhotos.value))
	const searchActive = computed(() => !!photoKeyword.value.trim())
	const photoFilterOptions = computed<{ key: PhotoFilter; label: string; count: number }[]>(() => {
		const counts = { today: 0, yesterday: 0, earlier: 0 }
		keywordPhotos.value.forEach((photo) => {
			counts[zonePhotoTimeBucket(photo)] += 1
		})
		const options: { key: PhotoFilter; label: string; count: number }[] = [
			{ key: 'all', label: '全部', count: keywordPhotos.value.length },
			{ key: 'today', label: '今天', count: counts.today },
			{ key: 'yesterday', label: '昨天', count: counts.yesterday },
			{ key: 'earlier', label: '更早', count: counts.earlier },
		]
		if (recentMovedIds.value.length) {
			options.push({
				key: 'moved',
				label: '刚移入',
				count: keywordPhotos.value.filter((photo) => recentMovedIds.value.includes(photo.id))
					.length,
			})
		}
		return options
	})
	watch(recentMovedIds, (ids) => {
		if (!ids.length && photoFilter.value === 'moved') {
			photoFilter.value = 'all'
			viewerIndex.value = 0
		}
	})
	const cover = computed(() => (album.value ? zoneAlbumCover(album.value) : ''))
	const canShareAlbum = computed(() => !!album.value && photos.value.length > 0)
	const viewerPhoto = computed(() => visiblePhotos.value[viewerIndex.value])
	const viewerPhotoInfo = computed(() =>
		viewerPhoto.value
			? zonePhotoDemoInfo(viewerPhoto.value)
			: { width: 0, height: 0, size: 0, location: '—', device: '—' }
	)
	const viewerPhotoSize = computed(() => formatFileSize(viewerPhotoInfo.value.size))
	const viewerMoveOrigin = computed(() =>
		viewerPhoto.value && album.value
			? zonePhotoMoveOrigin(ownerId.value, album.value.id, viewerPhoto.value.id)
			: null
	)
	const viewerIsCover = computed(
		() => !!album.value && !!viewerPhoto.value && album.value.coverPhotoId === viewerPhoto.value.id
	)
	function photoRelatedMoments(photo: QQZonePhoto) {
		if (!album.value) return []
		return qqStore.moments.filter(
			(moment) =>
				moment.userId === ownerId.value &&
				moment.images.includes(photo.url) &&
				(moment.userId === 'me' || moment.visibility !== 'self')
		)
	}

	function photoRelatedMomentCount(photo: QQZonePhoto) {
		return photoRelatedMoments(photo).length
	}

	function openPhotoMoments(photo: QQZonePhoto) {
		if (!album.value || !photoRelatedMomentCount(photo)) return
		goDynamicByPhoto(album.value.id, photo.id, ownerId.value)
	}

	const viewerRelatedMoments = computed(() => {
		const photo = viewerPhoto.value
		return photo ? photoRelatedMoments(photo) : []
	})
	const viewerRelatedMomentCount = computed(() => viewerRelatedMoments.value.length)
	const captionPhoto = computed(() => photos.value.find((photo) => photo.id === captionPhotoId.value))
	const captionCanSave = computed(() => {
		const photo = captionPhoto.value
		if (!photo) return false
		return captionDraft.value.trim() !== (photo.caption || '').trim()
	})
	const commentPhoto = computed(() => photos.value.find((photo) => photo.id === commentPhotoId.value))
	const comments = computed(() =>
		commentPhoto.value ? commentsVisibleToViewer(commentPhoto.value.comments || []) : []
	)
	function photoCommentCount(photo?: QQZonePhoto) {
		return photo ? commentsVisibleToViewer(photo.comments || []).length : 0
	}
	const commentListHeight = computed(() => `${Math.min(236, Math.max(112, comments.value.length * 78 + 8))}px`)
	const selectedPhotos = computed(() =>
		photos.value.filter((photo) => selectedIds.value.includes(photo.id))
	)
	const selectedCount = computed(() => selectedPhotos.value.length)
	const allSelected = computed(
		() => photos.value.length > 0 && selectedCount.value === photos.value.length
	)
	const manageActionLabel = computed(() =>
		selectMode.value ? '取消' : manageMode.value ? '完成' : '管理'
	)
	const moveUndoSub = computed(() => {
		const hint = moveUndoHint.value
		if (!hint) return ''
		if (hint.done) {
			return hint.filterCleared ? '已自动切回全部照片' : '恢复照片已标记 · 2.6 秒后收起'
		}
		const parts: string[] = []
		if (hint.synced) parts.push(`${hint.synced} 条来源已同步`)
		if (hint.kept) parts.push(`${hint.kept} 条来源保留在原相册`)
		return parts.length ? parts.join(' · ') : '未影响说说来源'
	})
	const moveAlbums = computed(() => {
		if (!isOwner.value || !album.value) return []
		return zoneAlbumsOf(ownerId.value).filter((item) => item.id !== album.value?.id)
	})
	const moveTarget = computed(() => moveAlbums.value.find((item) => item.id === moveTargetId.value))
	const moveImpact = computed(() => {
		const selected = selectedPhotos.value
		if (!album.value || !selected.length) {
			return { photoCount: 0, total: 0, synced: 0, kept: 0, referenceOnly: 0 }
		}
		const selectedUrls = new Set(selected.map((photo) => photo.url))
		const sourceUrls = new Set(
			photos.value
				.filter((photo) => !selectedIds.value.includes(photo.id))
				.map((photo) => photo.url)
		)
		const targetUrls = new Set([
			...(moveTarget.value?.photos || []).map((photo) => photo.url),
			...selected.map((photo) => photo.url),
		])
		const referencedPhotos = selected.filter((photo) => photoRelatedMomentCount(photo) > 0)
		const references = qqStore.moments.filter(
			(moment) =>
				moment.userId === ownerId.value &&
				(moment.userId === 'me' || moment.visibility !== 'self') &&
				moment.images.some((url) => selectedUrls.has(url))
		)
		let synced = 0
		let kept = 0
		for (const moment of references) {
			if (moment.albumId !== album.value.id) continue
			const allInTarget = moment.images.length > 0 && moment.images.every((url) => targetUrls.has(url))
			const anyInSource = moment.images.some((url) => sourceUrls.has(url))
			if (allInTarget && !anyInSource) synced += 1
			else kept += 1
		}
		const sourceTotal = synced + kept
		return {
			photoCount: referencedPhotos.length,
			total: references.length,
			synced,
			kept,
			referenceOnly: references.length - sourceTotal,
		}
	})
	const sortPhotos = computed(() => {
		const byId = new Map(photos.value.map((photo) => [photo.id, photo]))
		return sortDraftIds.value
			.map((id) => byId.get(id))
			.filter((photo): photo is QQZonePhoto => !!photo)
	})
	const sortChanged = computed(
		() =>
			sortDraftIds.value.length !== photos.value.length ||
			sortDraftIds.value.some((id, index) => photos.value[index]?.id !== id)
	)
	const shareTargets = computed(() => {
		const keyword = shareKeyword.value.trim().toLowerCase()
		return sortedConversations.value
			.filter((conv) => conv.type === 'single' || conv.type === 'group')
			.filter(
				(conv) =>
					!keyword ||
					conv.name.toLowerCase().includes(keyword) ||
					(conv.groupNo || '').includes(keyword)
			)
	})

	function toggleManage() {
		if (!isOwner.value) return
		if (selectMode.value) {
			exitSelectMode()
			return
		}
		manageMode.value = !manageMode.value
		if (manageMode.value) {
			const hadNarrowed =
				photoFilter.value !== 'all' || !!photoKeyword.value.trim() || searchOpen.value
			photoFilter.value = 'all'
			photoKeyword.value = ''
			searchOpen.value = false
			viewerIndex.value = 0
			if (hadNarrowed) {
				uni.showToast({ title: '已切回全部照片管理', icon: 'none' })
			}
		} else {
			exitSelectMode()
			closeSortPanel()
		}
	}

	function enterSelectMode() {
		if (!isOwner.value || !manageMode.value || !photos.value.length) return
		closeSortPanel()
		selectedIds.value = []
		selectMode.value = true
	}

	function exitSelectMode() {
		selectMode.value = false
		selectedIds.value = []
		moveOpen.value = false
		moveTargetId.value = ''
	}

	function isPhotoSelected(photoId: string) {
		return selectedIds.value.includes(photoId)
	}

	function togglePhotoSelection(photo: QQZonePhoto) {
		if (!selectMode.value) return
		const index = selectedIds.value.indexOf(photo.id)
		if (index > -1) {
			selectedIds.value.splice(index, 1)
			return
		}
		selectedIds.value.push(photo.id)
	}

	function toggleSelectAll() {
		if (allSelected.value) {
			selectedIds.value = []
			return
		}
		selectedIds.value = photos.value.map((photo) => photo.id)
	}

	function openSortPanel() {
		if (!isOwner.value || !manageMode.value || selectMode.value) return
		if (photos.value.length < 2) {
			uni.showToast({ title: '至少需要 2 张照片才能排序', icon: 'none' })
			return
		}
		sortDraftIds.value = photos.value.map((photo) => photo.id)
		sortDragId.value = ''
		sortOverId.value = ''
		sortOpen.value = true
	}

	function closeSortPanel() {
		sortOpen.value = false
		sortDraftIds.value = []
		sortDragId.value = ''
		sortOverId.value = ''
	}

	function moveSortTo(photoId: string, targetIndex: number) {
		const fromIndex = sortDraftIds.value.indexOf(photoId)
		if (fromIndex < 0 || targetIndex < 0 || targetIndex >= sortDraftIds.value.length) return
		if (fromIndex === targetIndex) return
		const next = [...sortDraftIds.value]
		const [id] = next.splice(fromIndex, 1)
		next.splice(targetIndex, 0, id)
		sortDraftIds.value = next
	}

	function moveSortBy(photoId: string, delta: number) {
		const fromIndex = sortDraftIds.value.indexOf(photoId)
		if (fromIndex < 0) return
		moveSortTo(photoId, fromIndex + delta)
	}

	function onSortDragStart(photo: QQZonePhoto, event: any) {
		sortDragId.value = photo.id
		sortOverId.value = photo.id
		if (event?.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move'
			event.dataTransfer.setData('text/plain', photo.id)
		}
	}

	function onSortDragEnter(photoId: string) {
		if (sortDragId.value && sortDragId.value !== photoId) sortOverId.value = photoId
	}

	function onSortDrop(photoId: string) {
		if (sortDragId.value && sortDragId.value !== photoId) {
			const fromIndex = sortDraftIds.value.indexOf(sortDragId.value)
			const toIndex = sortDraftIds.value.indexOf(photoId)
			if (fromIndex > -1 && toIndex > -1) {
				const next = [...sortDraftIds.value]
				const [id] = next.splice(fromIndex, 1)
				next.splice(toIndex, 0, id)
				sortDraftIds.value = next
			}
		}
		sortDragId.value = ''
		sortOverId.value = ''
	}

	function onSortDragEnd() {
		sortDragId.value = ''
		sortOverId.value = ''
	}

	function confirmSort() {
		if (!album.value || !isOwner.value) return
		if (!sortChanged.value) {
			uni.showToast({ title: '顺序没有变化', icon: 'none' })
			return
		}
		if (!reorderZonePhotos(ownerId.value, album.value.id, sortDraftIds.value)) {
			uni.showToast({ title: '排序保存失败', icon: 'none' })
			return
		}
		closeSortPanel()
		uni.showToast({ title: '照片顺序已更新', icon: 'none' })
	}

	function setPhotoFilter(filter: PhotoFilter) {
		const option = photoFilterOptions.value.find((item) => item.key === filter)
		if (!option) return
		if (filter !== 'all' && !option.count && filter !== photoFilter.value) {
			uni.showToast({ title: '这个时间范围还没有照片', icon: 'none' })
			return
		}
		photoFilter.value = filter
		viewerIndex.value = 0
	}

	function resetPhotoFilter() {
		photoFilter.value = 'all'
	}

	function toggleSearch() {
		if (searchOpen.value) {
			photoKeyword.value = ''
			searchOpen.value = false
			viewerIndex.value = 0
			return
		}
		searchOpen.value = true
	}

	function clearPhotoSearch() {
		photoKeyword.value = ''
		viewerIndex.value = 0
	}

	function resetSearchAndFilter() {
		photoKeyword.value = ''
		photoFilter.value = 'all'
		viewerIndex.value = 0
	}

	/** 从聊天卡片进入时，直接打开被分享的那张照片 */
	function openRoutePhoto() {
		if (!routePhotoId.value) return
		if (!album.value) {
			uni.showToast({ title: '这个相册已被删除', icon: 'none' })
			setTimeout(() => goBack(), 500)
			return
		}
		manageMode.value = false
		photoKeyword.value = ''
		// 带 moved=1 直达照片时保留「刚移入」筛选，避免关掉查看器后跳出本次移动范围
		photoFilter.value = routeMoved.value && recentMovedIds.value.length ? 'moved' : 'all'
		searchOpen.value = false
		const index = visiblePhotos.value.findIndex((photo) => photo.id === routePhotoId.value)
		if (index < 0) {
			uni.showToast({ title: '这张照片已被删除', icon: 'none' })
			return
		}
		openViewer(index)
	}

	function openViewer(index: number) {
		if (!visiblePhotos.value.length || manageMode.value) return
		viewerIndex.value = Math.min(Math.max(index, 0), visiblePhotos.value.length - 1)
		viewerMenuOpen.value = false
		photoInfoOpen.value = false
		shareOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
		captionEditOpen.value = false
		captionDraft.value = ''
		captionPhotoId.value = ''
		viewerOpen.value = true
	}

	function closeViewer() {
		viewerOpen.value = false
		viewerMenuOpen.value = false
		photoInfoOpen.value = false
		shareOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
		captionEditOpen.value = false
		captionDraft.value = ''
		captionPhotoId.value = ''
	}

	/** 查看器里的移入来源胶囊：收起查看器并回到来源相册，便于核对原相册剩余照片 */
	function openViewerOrigin() {
		const origin = viewerMoveOrigin.value
		if (!origin) return
		closeViewer()
		goZoneAlbum(origin.albumId, ownerId.value)
	}

	/** 照片信息里的移入来源行：同样回到来源相册，信息面板与查看器一起收起 */
	function openInfoOrigin() {
		openViewerOrigin()
	}

	/** 查看器菜单里的撤销移入：先收起查看器，再复用相册页的撤销完成态 */
	function undoViewerMove() {
		if (!viewerMoveOrigin.value) return
		closeViewer()
		applyMoveUndo()
	}

	function openViewerMenu() {
		if (!viewerOpen.value || !viewerPhoto.value) return
		photoInfoOpen.value = false
		shareOpen.value = false
		captionEditOpen.value = false
		viewerMenuOpen.value = true
	}

	function closeViewerMenu() {
		viewerMenuOpen.value = false
	}

	function openCaptionEditor() {
		if (!isOwner.value || !viewerPhoto.value) return
		captionPhotoId.value = viewerPhoto.value.id
		captionDraft.value = viewerPhoto.value.caption || ''
		viewerMenuOpen.value = false
		photoInfoOpen.value = false
		shareOpen.value = false
		captionEditOpen.value = true
	}

	function closeCaptionEditor() {
		captionEditOpen.value = false
		captionDraft.value = ''
		captionPhotoId.value = ''
	}

	function saveCaptionEdit() {
		const photo = captionPhoto.value
		if (!album.value || !photo || !captionCanSave.value) return
		if (!updateZonePhotoCaption(ownerId.value, album.value.id, photo.id, captionDraft.value)) {
			closeCaptionEditor()
			uni.showToast({ title: '文案没有变化', icon: 'none' })
			return
		}
		closeCaptionEditor()
		uni.showToast({ title: '照片文案已更新', icon: 'none' })
	}

	function openPhotoInfo() {
		closeViewerMenu()
		photoInfoOpen.value = true
	}

	function closePhotoInfo() {
		photoInfoOpen.value = false
	}

	function openSharePanel() {
		if (!album.value || !viewerPhoto.value) return
		viewerMenuOpen.value = false
		photoInfoOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
		shareMode.value = 'photo'
		shareOpen.value = true
	}

	function openAlbumSharePanel() {
		if (!album.value) return
		if (!canShareAlbum.value) {
			uni.showToast({ title: '这个相册还没有照片', icon: 'none' })
			return
		}
		viewerMenuOpen.value = false
		photoInfoOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
		shareMode.value = 'album'
		shareOpen.value = true
	}

	function publishMomentFromAlbum() {
		if (!isOwner.value || !album.value || !photos.value.length) return
		goPublishMoment(album.value.id)
	}

	function openRelatedMoments() {
		if (!album.value || !relatedMomentCount.value) return
		goDynamicByAlbumReferences(album.value.id, ownerId.value)
	}

	function openViewerRelatedMoments() {
		const photo = viewerPhoto.value
		if (!album.value || !photo || !viewerRelatedMomentCount.value) return
		goDynamicByPhoto(album.value.id, photo.id, ownerId.value)
	}

	function closeSharePanel() {
		shareOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
		shareMode.value = 'photo'
	}

	function toggleShareTarget(conv: QQConversation) {
		const index = shareSelected.value.indexOf(conv.id)
		if (index >= 0) {
			shareSelected.value.splice(index, 1)
			return
		}
		shareSelected.value.push(conv.id)
	}

	function sendShareTargets() {
		if (!album.value) return
		if (!shareSelected.value.length) {
			uni.showToast({ title: '先选择要分享的聊天', icon: 'none' })
			return
		}
		const names: string[] = []
		for (const convId of shareSelected.value) {
			const conv = sortedConversations.value.find((item) => item.id === convId)
			if (!conv) continue
			const card =
				shareMode.value === 'album'
					? shareZoneAlbumToChat(ownerId.value, album.value, convId)
					: viewerPhoto.value
						? shareZonePhotoToChat(ownerId.value, album.value, viewerPhoto.value, convId)
						: null
			if (card) names.push(conv.name)
		}
		if (!names.length) {
			closeSharePanel()
			uni.showToast({ title: '分享失败，请稍后再试', icon: 'none' })
			return
		}
		closeSharePanel()
		uni.showToast({
			title: names.length === 1 ? `已分享到「${names[0]}」` : `已分享到 ${names.length} 个聊天`,
			icon: 'none',
		})
	}

	function formatFileSize(bytes: number) {
		if (!bytes) return '未知'
		if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
		return `${(bytes / 1024 / 1024).toFixed(1)} MB`
	}

	async function copyViewerCaption() {
		const text = viewerPhoto.value?.caption?.trim() || ''
		if (!text) {
			uni.showToast({ title: '这张照片还没有文案', icon: 'none' })
			return
		}
		let copied = false
		try {
			if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(text)
				copied = true
			}
		} catch {
			copied = false
		}
		if (!copied && typeof document !== 'undefined') {
			try {
				const field = document.createElement('textarea')
				field.value = text
				field.style.position = 'fixed'
				field.style.opacity = '0'
				document.body.appendChild(field)
				field.select()
				copied = document.execCommand('copy')
				field.remove()
			} catch {
				copied = false
			}
		}
		if (!copied) {
			uni.showToast({ title: '复制失败，请长按文案复制', icon: 'none' })
			return
		}
		closeViewerMenu()
		uni.showToast({ title: '文案已复制', icon: 'none' })
	}

	async function saveViewerPhoto() {
		const photo = viewerPhoto.value
		if (!photo) return
		if (typeof document === 'undefined' || typeof fetch === 'undefined') {
			uni.showToast({ title: '当前端暂不支持保存照片', icon: 'none' })
			return
		}
		try {
			const response = await fetch(photo.url)
			if (!response.ok) throw new Error('download failed')
			const blob = await response.blob()
			const albumName = (album.value?.name || 'QQ相册').replace(/[\\/:*?"<>|]/g, '-')
			const ext = photo.url.toLowerCase().endsWith('.png') ? 'png' : 'jpg'
			const objectUrl = URL.createObjectURL(blob)
			const link = document.createElement('a')
			link.href = objectUrl
			link.download = `QQ相册-${albumName}-${viewerIndex.value + 1}.${ext}`
			document.body.appendChild(link)
			link.click()
			link.remove()
			setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
			closeViewerMenu()
			uni.showToast({ title: '照片已开始下载', icon: 'none' })
		} catch {
			uni.showToast({ title: '保存失败，请稍后再试', icon: 'none' })
		}
	}

	function setViewerCover() {
		if (!isOwner.value || !viewerPhoto.value) return
		if (viewerIsCover.value) {
			uni.showToast({ title: '这张已经是封面', icon: 'none' })
			return
		}
		setCover(viewerPhoto.value.id)
		closeViewerMenu()
	}

	function onViewerChange(event: any) {
		const current = Number(event?.detail?.current ?? 0)
		if (Number.isNaN(current)) return
		viewerIndex.value = Math.min(
			Math.max(current, 0),
			Math.max(visiblePhotos.value.length - 1, 0)
		)
	}

	function onPhotoTap(photo: QQZonePhoto, index: number) {
		if (!isOwner.value || !manageMode.value) {
			openViewer(index)
			return
		}
		if (selectMode.value) {
			togglePhotoSelection(photo)
			return
		}
		photoActionTarget.value = photo
		photoActionOpen.value = true
	}

	function onPhotoActionSelect(key: string) {
		const photo = photoActionTarget.value
		photoActionOpen.value = false
		photoActionTarget.value = null
		if (!photo) return
		if (key === 'cover') setCover(photo.id)
		if (key === 'delete') confirmDelete(photo)
	}

	function setCover(photoId: string) {
		if (!album.value || !isOwner.value) return
		if (setZoneAlbumCover(ownerId.value, album.value.id, photoId)) {
			uni.showToast({ title: '封面已更新', icon: 'none' })
		}
	}

	function setSelectedCover() {
		if (!album.value || !isOwner.value) return
		if (selectedCount.value !== 1) {
			uni.showToast({ title: '请只选择 1 张照片', icon: 'none' })
			return
		}
		if (setZoneAlbumCover(ownerId.value, album.value.id, selectedPhotos.value[0].id)) {
			uni.showToast({ title: '封面已更新', icon: 'none' })
			exitSelectMode()
		}
	}

	function openMovePicker() {
		if (!album.value || !isOwner.value) return
		if (!selectedCount.value) {
			uni.showToast({ title: '先选择照片', icon: 'none' })
			return
		}
		if (!moveAlbums.value.length) {
			uni.showToast({ title: '还没有其他相册', icon: 'none' })
			return
		}
		moveTargetId.value = moveAlbums.value[0].id
		moveOpen.value = true
	}

	function closeMovePicker() {
		moveOpen.value = false
		moveTargetId.value = ''
	}

	function refreshLastMoveUndo() {
		if (!isOwner.value || !album.value) {
			lastMoveUndo.value = null
			return
		}
		const summary = zonePhotoMoveUndoSummary(ownerId.value, album.value.id)
		lastMoveUndo.value = summary
			? {
					count: summary.count,
					role: summary.role,
					albumName: summary.role === 'from' ? summary.toName : summary.fromName,
					albumId: summary.role === 'from' ? summary.toAlbumId : summary.fromAlbumId,
					photos: summary.photos,
					remaining: summary.remaining,
				}
			: null
	}

	function dismissMoveUndo() {
		if (moveUndoTimer) clearTimeout(moveUndoTimer)
		moveUndoTimer = null
		moveUndoHint.value = null
	}

	function showMoveUndo(count: number, targetName: string, targetId: string, synced: number, kept: number) {
		dismissMoveUndo()
		moveUndoHint.value = { count, targetName, synced, kept }
		lastMoveUndo.value = { count, role: 'from', albumName: targetName, albumId: targetId, photos: [], remaining: 1 }
		refreshLastMoveUndo()
		moveUndoTimer = setTimeout(() => {
			moveUndoHint.value = null
			moveUndoTimer = null
		}, MOVE_ACTION_MS)
	}

	function showMoveUndoDone(count: number, filterCleared: boolean) {
		dismissMoveUndo()
		moveUndoHint.value = { count, targetName: '', synced: 0, kept: 0, done: true, filterCleared }
		moveUndoTimer = setTimeout(() => {
			moveUndoHint.value = null
			moveUndoTimer = null
		}, MOVE_RESULT_MS)
	}

	function clearRestoredHighlight() {
		if (restoredTimer) clearTimeout(restoredTimer)
		restoredTimer = null
		recentRestoredIds.value = []
	}

	function highlightRestored(photoIds: string[]) {
		clearRestoredHighlight()
		if (!photoIds.length) return
		recentRestoredIds.value = [...photoIds]
		restoredTimer = setTimeout(() => {
			recentRestoredIds.value = []
			restoredTimer = null
		}, RESTORE_HIGHLIGHT_MS)
	}

	function clearRestoredConfirm() {
		if (restoredConfirmTimer) clearTimeout(restoredConfirmTimer)
		restoredConfirmTimer = null
		restoredConfirm.value = null
	}

	function showRestoredConfirm(photoIds: string[]) {
		clearRestoredConfirm()
		if (!photoIds.length) return
		restoredConfirm.value = { count: photoIds.length, photoIds: [...photoIds] }
		restoredConfirmTimer = setTimeout(() => {
			restoredConfirm.value = null
			restoredConfirmTimer = null
		}, RESTORE_CONFIRM_MS)
	}

	/** 来源端确认条：点缩略图或整条都打开恢复后的照片，并继续高亮这批恢复范围 */
	function openRestoredConfirmPhoto(photoId: string) {
		const target = restoredConfirm.value
		if (!target) return
		clearRestoredConfirm()
		photoFilter.value = 'all'
		photoKeyword.value = ''
		searchOpen.value = false
		const index = visiblePhotos.value.findIndex((photo) => photo.id === photoId)
		if (index >= 0) openViewer(index)
	}

	function clearRecentReturn() {
		if (returnTimer) clearTimeout(returnTimer)
		returnTimer = null
		recentReturnTo.value = null
	}

	function showRecentReturn(
		albumId: string,
		albumName: string,
		count: number,
		photoIds: string[]
	) {
		clearRecentReturn()
		recentReturnTo.value = { albumId, albumName, count, photoIds }
		returnTimer = setTimeout(() => {
			recentReturnTo.value = null
			returnTimer = null
		}, RESTORE_CONFIRM_MS)
	}

	function openSourceMovedTarget() {
		const hint = sourceMovedHint.value
		if (!hint) return
		const target = zoneAlbumById(ownerId.value, hint.albumId)
		if (!target) {
			uni.showToast({ title: '目标相册已删除', icon: 'none' })
			return
		}
		goZoneAlbum(hint.albumId, ownerId.value, hint.photoId)
	}

	function openReturnedAlbum() {
		const target = recentReturnTo.value
		if (!target) return
		const restoredIds = [...target.photoIds]
		clearRecentReturn()
		goZoneAlbum(target.albumId, ownerId.value, '', restoredIds)
	}

	/** 回跳卡缩略图单独点击：直接打开来源相册里的这张照片，并继续高亮本批恢复范围 */
	function openReturnedPhoto(photoId: string) {
		const target = recentReturnTo.value
		if (!target) return
		const restoredIds = [...target.photoIds]
		clearRecentReturn()
		goZoneAlbum(target.albumId, ownerId.value, photoId, restoredIds)
	}

	/** 来源相册的移出去向条 / 目标相册的移入来源条：进入记录另一端的相册 */
	function openMoveAlbum() {
		const undo = lastMoveUndo.value
		if (!undo) return
		// 从来源相册回跳目标时直接聚焦刚移入，其他方向仍按普通相册打开
		goZoneAlbum(undo.albumId, ownerId.value, '', [], undo.role === 'from')
	}

	/** 常驻条里的移入照片缩略图：来源端跳到目标照片，目标端就地打开查看器 */
	function openMovePhoto(photoId: string) {
		const undo = lastMoveUndo.value
		if (!undo) return
		if (undo.role === 'from') {
			goZoneAlbum(undo.albumId, ownerId.value, photoId, [], true)
			return
		}
		photoFilter.value = 'all'
		photoKeyword.value = ''
		searchOpen.value = false
		const index = visiblePhotos.value.findIndex((photo) => photo.id === photoId)
		if (index >= 0) openViewer(index)
	}

	function revealRestoredPhotos(photoIds: string[]) {
		const visibleIds = new Set(visiblePhotos.value.map((photo) => photo.id))
		if (!photoIds.some((id) => !visibleIds.has(id))) return false
		photoKeyword.value = ''
		searchOpen.value = false
		photoFilter.value = 'all'
		viewerIndex.value = 0
		return true
	}

	function applyMoveUndo() {
		const valid = !!album.value && !!zonePhotoMoveUndoSummary(ownerId.value, album.value.id)
		const result = valid ? undoZonePhotoMove() : null
		dismissMoveUndo()
		lastMoveUndo.value = null
		if (!result) {
			refreshLastMoveUndo()
			uni.showToast({ title: '移动记录已失效，无法撤销', icon: 'none' })
			return
		}
		if (!album.value?.photos.length) manageMode.value = false
		let filterCleared = false
		if (albumId.value === result.fromAlbumId) {
			filterCleared = revealRestoredPhotos(result.photoIds)
			highlightRestored(result.photoIds)
			showMoveUndoDone(result.restored, filterCleared)
		}
		if (albumId.value === result.toAlbumId) {
			showRecentReturn(result.fromAlbumId, result.fromName, result.restored, result.photoIds)
		}
		uni.showToast({
			title: filterCleared
				? `已撤销 · 已切回全部照片`
				: `已撤销，${result.restored} 张照片已回到「${result.fromName}」`,
			icon: 'none',
		})
		refreshLastMoveUndo()
	}

	function pickMoveTarget(albumIdValue: string) {
		moveTargetId.value = albumIdValue
	}

	function confirmMove() {
		if (!album.value || !isOwner.value) return
		if (!selectedCount.value) {
			uni.showToast({ title: '先选择照片', icon: 'none' })
			return
		}
		const target = moveTarget.value
		if (!target) {
			uni.showToast({
				title: moveAlbums.value.length ? '先选一个目标相册' : '还没有其他相册',
				icon: 'none',
			})
			return
		}
		const result = moveZonePhotos(ownerId.value, album.value.id, target.id, selectedIds.value)
		if (!result.moved) return
		showMoveUndo(result.moved, target.name, target.id, result.syncedMoments, result.keptMoments)
		closeMovePicker()
		exitSelectMode()
		if (!album.value?.photos.length) manageMode.value = false
	}

	function confirmBatchDelete() {
		if (!album.value || !isOwner.value) return
		const count = selectedCount.value
		if (!count) {
			uni.showToast({ title: '先选择照片', icon: 'none' })
			return
		}
		const relatedPhotoCount = selectedPhotos.value.filter(
			(photo) => photoRelatedMomentCount(photo) > 0
		).length
		const content = relatedPhotoCount
			? `选中的 ${count} 张照片里有 ${relatedPhotoCount} 张被说说引用。删除后照片墙上的相关说说入口会消失，说说里的图片仍会保留。确定删除吗？`
			: `确定删除选中的 ${count} 张照片吗？封面会自动落到剩余第一张。`
		confirmState.value = {
			kind: 'batch',
			title: '删除照片',
			content,
			confirmText: '删除',
			ids: [...selectedIds.value]
		}
	}

	function confirmDelete(photo: QQZonePhoto) {
		if (!isOwner.value) return
		const relatedCount = photoRelatedMomentCount(photo)
		const content = relatedCount
			? `这张照片正被 ${relatedCount} 条说说引用。删除后照片墙上的相关说说入口会消失，说说里的图片仍会保留。确定删除吗？`
			: '确定从相册里删除这张照片吗？'
		confirmState.value = {
			kind: 'photo',
			title: '删除照片',
			content,
			confirmText: '删除',
			photo
		}
	}

	function closeDeleteConfirm() {
		confirmState.value = null
	}

	function doConfirmDelete() {
		const target = confirmState.value
		const current = album.value
		if (!target || !current) return
		confirmState.value = null
		if (target.kind === 'batch') {
			const deleted = deleteZonePhotos(ownerId.value, current.id, target.ids || [])
			if (!deleted) return
			refreshLastMoveUndo()
			uni.showToast({ title: `已删除 ${deleted} 张照片`, icon: 'none' })
			exitSelectMode()
			if (!album.value?.photos.length) manageMode.value = false
			return
		}
		if (target.kind === 'photo') {
			if (!target.photo) return
			if (deleteZonePhoto(ownerId.value, current.id, target.photo.id)) {
				refreshLastMoveUndo()
				uni.showToast({ title: '照片已删除', icon: 'none' })
				if (!album.value?.photos.length) {
					manageMode.value = false
					exitSelectMode()
				}
			}
			return
		}
		if (target.kind === 'comment' && target.comment) {
			const photo = commentPhoto.value
			if (!photo) return
			if (deleteZonePhotoComment(ownerId.value, current.id, photo.id, target.comment.id)) {
				uni.showToast({ title: '评论已删除', icon: 'none' })
			}
		}
	}

	function openPicker() {
		if (!isOwner.value) return
		selectedUrls.value = []
		pickerOpen.value = true
	}

	function closePicker() {
		pickerOpen.value = false
		selectedUrls.value = []
	}

	function toggleOption(url: string) {
		const index = selectedUrls.value.indexOf(url)
		if (index > -1) {
			selectedUrls.value.splice(index, 1)
			return
		}
		if (selectedUrls.value.length >= 6) {
			uni.showToast({ title: '一次最多选 6 张', icon: 'none' })
			return
		}
		selectedUrls.value.push(url)
	}

	function confirmAdd() {
		if (!album.value || !isOwner.value || !selectedUrls.value.length) return
		const count = addZonePhotos(ownerId.value, album.value.id, selectedUrls.value)
		closePicker()
		uni.showToast({ title: `已添加 ${count} 张照片`, icon: 'none' })
	}

	function toggleLike(photo: QQZonePhoto) {
		if (!album.value || manageMode.value) return
		toggleZonePhotoLike(ownerId.value, album.value.id, photo.id)
	}

	function toggleViewerLike() {
		if (viewerPhoto.value) toggleLike(viewerPhoto.value)
	}

	function openViewerComments() {
		closeViewerMenu()
		closePhotoInfo()
		closeSharePanel()
		if (viewerPhoto.value) openComments(viewerPhoto.value)
	}

	function openComments(photo: QQZonePhoto) {
		commentPhotoId.value = photo.id
		commentText.value = ''
	}

	function closeComments() {
		commentPhotoId.value = ''
		commentText.value = ''
	}

	function sendComment() {
		if (!album.value || !commentPhoto.value) return
		if (!commentText.value.trim()) {
			uni.showToast({ title: '先写一句评论', icon: 'none' })
			return
		}
		if (addZonePhotoComment(ownerId.value, album.value.id, commentPhoto.value.id, commentText.value)) {
			commentText.value = ''
		}
	}

	function commentUser(comment: QQComment) {
		return findUser(comment.userId)
	}

	function canDeleteComment(comment: QQComment) {
		return isOwner.value || comment.userId === 'me'
	}

	function removeComment(comment: QQComment) {
		if (!album.value || !commentPhoto.value) return
		confirmState.value = {
			kind: 'comment',
			title: '删除评论',
			content: '确定删除这条评论吗？',
			confirmText: '删除',
			comment
		}
	}
</script>

<template>
	<view class="qq-page album-detail-page" :class="{ 'album-detail-page--select': selectMode }">
		<template v-if="album">
			<view class="album-detail-hero" :class="{ 'album-detail-hero--empty': !cover }">
				<image v-if="cover" class="album-detail-hero__bg" :src="cover" mode="aspectFill" />
				<view class="album-detail-hero__mask" />

				<qq-navbar bg="transparent" color="#ffffff" :border="false" title="相册">
					<template #right>
						<view class="album-detail-head-actions">
							<view
								class="album-detail-share"
								:class="{ 'album-detail-share--disabled': !canShareAlbum }"
								@tap="openAlbumSharePanel"
							>
								分享
							</view>
							<view v-if="isOwner" class="album-detail-manage" @tap="toggleManage">
								{{ manageActionLabel }}
							</view>
						</view>
					</template>
				</qq-navbar>

				<view class="album-detail-hero__body">
					<text class="album-detail-hero__owner">{{ ownerLabel }}</text>
					<text class="album-detail-hero__name">{{ album.name }}</text>
					<text class="album-detail-hero__desc">
						{{ album.description || '还没有写描述' }}
					</text>
					<view class="album-detail-hero__meta">
						<text>{{ album.photos.length }} 张照片</text>
						<view class="album-detail-hero__dot" />
						<text>创建于 {{ album.createdDay }}</text>
					</view>
					<view
						v-if="relatedMomentCount"
						class="album-detail-hero__moments"
						@tap.stop="openRelatedMoments"
					>
						<tn-icon name="message" size="12px" color="#FFFFFF" />
						<text>{{ relatedMomentLabel }}</text>
						<tn-icon name="right" size="10px" color="rgba(255,255,255,0.72)" />
					</view>
				</view>
			</view>

			<view
				v-if="sourceMovedHint"
				class="album-return album-return--inline album-return--source-moved"
				@tap="openSourceMovedTarget"
			>
				<view class="album-return__icon">
					<text class="album-return__glyph">↗</text>
				</view>
				<view class="album-return__body">
					<text class="album-return__title">这张照片已移到「{{ sourceMovedHint.albumName }}」</text>
					<text class="album-return__sub">原相册里已不再显示 · 点这里去查看</text>
				</view>
				<tn-icon name="right" size="12px" color="#12B7F5" />
			</view>

			<view
				v-if="restoredConfirm && restoredConfirmPhotos.length"
				class="album-return album-return--inline album-return--restored-confirm"
				@tap="openRestoredConfirmPhoto(restoredConfirmPhotos[0].id)"
			>
				<view class="album-return__thumbs">
					<view
						v-for="(photo, index) in restoredConfirmPhotos"
						:key="photo.id"
						class="album-return__thumb"
						:style="{ zIndex: 10 - index }"
						@tap.stop="openRestoredConfirmPhoto(photo.id)"
					>
						<image class="album-return__thumb-img" :src="photo.url" mode="aspectFill" />
					</view>
				</view>
				<view class="album-return__body">
					<text class="album-return__title">{{ restoredConfirm.count }} 张照片已恢复</text>
					<text class="album-return__sub">点这里查看 · 本次恢复照片已高亮</text>
				</view>
				<tn-icon name="right" size="12px" color="#18B47B" />
			</view>

			<view
				v-if="recentReturnTo && photos.length"
				class="album-return album-return--inline"
				@tap="openReturnedAlbum"
			>
				<view v-if="returnPhotos.length" class="album-return__thumbs">
					<view
						v-for="(photo, index) in returnPhotos"
						:key="photo.id"
						class="album-return__thumb"
						:style="{ zIndex: 10 - index }"
						@tap.stop="openReturnedPhoto(photo.id)"
					>
						<image class="album-return__thumb-img" :src="photo.url" mode="aspectFill" />
					</view>
				</view>
				<view v-else class="album-return__icon">
					<text class="album-return__glyph">↩</text>
				</view>
				<view class="album-return__body">
					<text class="album-return__title">照片已回到「{{ recentReturnTo.albumName }}」</text>
					<text class="album-return__sub">{{ recentReturnTo.count }} 张 · 点这里查看</text>
				</view>
				<tn-icon name="right" size="12px" color="#9AA0A8" />
			</view>

			<view
				v-if="lastMoveUndo?.role === 'from' && !moveUndoHint && photos.length"
				class="album-return album-return--inline album-return--outbound"
				@tap="openMoveAlbum"
			>
				<view v-if="lastMoveUndo.photos.length" class="album-return__thumbs">
					<view
						v-for="(photo, index) in lastMoveUndo.photos.slice(0, 3)"
						:key="photo.id"
						class="album-return__thumb"
						:style="{ zIndex: 10 - index }"
						@tap.stop="openMovePhoto(photo.id)"
					>
						<image class="album-return__thumb-img" :src="photo.url" mode="aspectFill" />
					</view>
				</view>
				<view v-else class="album-return__icon">
					<text class="album-return__glyph">→</text>
				</view>
				<view class="album-return__body">
					<text class="album-return__title">
						{{ lastMoveUndo.count }} 张已移入「{{ lastMoveUndo.albumName }}」
					</text>
					<text class="album-return__sub">
						{{ lastMoveUndo.remaining > 1 ? `点这里查看照片当前位置 · 还有 ${lastMoveUndo.remaining - 1} 步可撤销` : '点这里查看照片当前位置' }}
					</text>
				</view>
				<view class="album-return__actions">
					<text class="album-return__undo" @tap.stop="applyMoveUndo">撤销</text>
					<tn-icon name="right" size="12px" color="#9AA0A8" />
				</view>
			</view>

			<view
				v-if="lastMoveUndo?.role === 'to' && !moveUndoHint"
				class="album-return album-return--inline album-return--outbound"
				@tap="openMoveAlbum"
			>
				<view v-if="lastMoveUndo.photos.length" class="album-return__thumbs">
					<view
						v-for="(photo, index) in lastMoveUndo.photos.slice(0, 3)"
						:key="photo.id"
						class="album-return__thumb"
						:style="{ zIndex: 10 - index }"
						@tap.stop="openMovePhoto(photo.id)"
					>
						<image class="album-return__thumb-img" :src="photo.url" mode="aspectFill" />
					</view>
				</view>
				<view v-else class="album-return__icon">
					<text class="album-return__glyph">↩</text>
				</view>
				<view class="album-return__body">
					<text class="album-return__title">
						{{ lastMoveUndo.count }} 张刚从「{{ lastMoveUndo.albumName }}」移入
					</text>
					<text class="album-return__sub">
						{{ lastMoveUndo.remaining > 1 ? `点这里查看来源相册 · 还有 ${lastMoveUndo.remaining - 1} 步可撤销` : '点这里查看来源相册' }}
					</text>
				</view>
				<view class="album-return__actions">
					<text class="album-return__undo" @tap.stop="applyMoveUndo">撤销</text>
					<tn-icon name="right" size="12px" color="#9AA0A8" />
				</view>
			</view>

			<view
				v-if="isOwner && photos.length"
				class="album-moment-entry"
				@tap="publishMomentFromAlbum"
			>
				<view class="album-moment-entry__icon">
					<tn-icon name="camera" size="18px" color="#12B7F5" />
				</view>
				<view class="album-moment-entry__body">
					<text class="album-moment-entry__title">用这本相册发说说</text>
					<text class="album-moment-entry__sub">选最多 4 张照片，发布后自动标注来源</text>
				</view>
				<tn-icon name="right" size="14px" color="tn-grey" />
			</view>

			<view class="album-photo-section">
				<view class="album-photo-section__head">
					<text class="album-photo-section__title">照片</text>
					<text class="album-photo-section__count">{{ visiblePhotos.length }} 张</text>
					<text v-if="selectMode" class="album-photo-section__hint">已选 {{ selectedCount }} 张</text>
					<view v-else-if="manageMode && photos.length" class="album-photo-section__tools">
						<text class="album-photo-section__sort" @tap="openSortPanel">排序</text>
						<text class="album-photo-section__select" @tap="enterSelectMode">批量选择</text>
					</view>
					<view
						v-else-if="photos.length"
						class="album-photo-section__search"
						:class="{ 'album-photo-section__search--active': searchOpen }"
						@tap="toggleSearch"
					>
						<tn-icon name="search" size="12px" />
						<text>{{ searchOpen ? '取消' : '搜索' }}</text>
					</view>
				</view>

				<view v-if="!manageMode && searchOpen && photos.length" class="album-search">
					<tn-icon name="search" size="13px" />
					<input
						v-model="photoKeyword"
						class="album-search__input"
						confirm-type="search"
						placeholder="搜索照片文案或日期"
						placeholder-class="album-search__placeholder"
					/>
					<view v-if="photoKeyword" class="album-search__clear" @tap.stop="clearPhotoSearch">
						<tn-icon name="close" size="9px" color="#FFFFFF" />
					</view>
				</view>

				<view v-if="!manageMode && photos.length >= 2" class="album-time-filter">
					<view
						v-for="option in photoFilterOptions"
						:key="option.key"
						class="album-time-filter__chip"
						:class="{
							'album-time-filter__chip--active': photoFilter === option.key,
							'album-time-filter__chip--moved': option.key === 'moved',
							'album-time-filter__chip--disabled':
								option.key !== 'all' && !option.count && photoFilter !== option.key,
						}"
						@tap="setPhotoFilter(option.key)"
					>
						<text>{{ option.label }}</text>
						<text class="album-time-filter__count">{{ option.count }}</text>
					</view>
				</view>

				<view v-if="visiblePhotos.length" class="album-photo-grid">
					<view
						v-for="(photo, index) in visiblePhotos"
						:key="photo.id"
						class="album-photo"
						:class="{
							'album-photo--manage': manageMode,
							'album-photo--selected': isPhotoSelected(photo.id),
							'album-photo--restored':
								recentRestoredIds.includes(photo.id) && !isPhotoSelected(photo.id),
						}"
						@tap="onPhotoTap(photo, index)"
					>
						<image class="album-photo__image" :src="photo.url" mode="aspectFill" />
						<view v-if="photo.id === album.coverPhotoId" class="album-photo__cover">封面</view>
						<view
							v-if="recentMovedIds.includes(photo.id) && !recentRestoredIds.includes(photo.id)"
							class="album-photo__moved"
						>
							刚移入
						</view>
						<view
							v-if="recentRestoredIds.includes(photo.id)"
							class="album-photo__restored"
						>
							已恢复
						</view>
						<view
							v-if="!manageMode && photoRelatedMomentCount(photo)"
							class="album-photo__moments"
							@tap.stop="openPhotoMoments(photo)"
						>
							<text>{{ photoRelatedMomentCount(photo) }} 说说</text>
						</view>
						<view v-if="!manageMode" class="album-photo__social">
							<view
								class="album-photo__pill album-photo__like"
								:class="{ 'album-photo__like--active': photo.liked }"
								@tap.stop="toggleLike(photo)"
							>
								<tn-icon
									:name="photo.liked ? 'like-fill' : 'like'"
									size="11px"
									:color="photo.liked ? '#FF6B81' : 'rgba(255,255,255,0.82)'"
								/>
								<text>{{ photo.likes || 0 }}</text>
							</view>
							<view class="album-photo__pill" @tap.stop="openComments(photo)">
								<tn-icon name="comment" size="11px" color="rgba(255,255,255,0.82)" />
								<text>{{ photoCommentCount(photo) }}</text>
							</view>
						</view>
						<view v-if="manageMode && !selectMode" class="album-photo__manage">
							<tn-icon name="menu-set" size="14px" color="#FFFFFF" />
						</view>
						<view
							v-if="selectMode"
							class="album-photo__select"
							:class="{ 'album-photo__select--active': isPhotoSelected(photo.id) }"
						>
							<tn-icon
								v-if="isPhotoSelected(photo.id)"
								name="check"
								size="12px"
								color="#FFFFFF"
							/>
						</view>
					</view>
				</view>

				<view v-else-if="photos.length" class="album-photo-empty">
					<qq-empty
						v-if="searchActive"
						icon="search"
						title="没有找到相关照片"
						sub="换个关键词，或者回到全部照片"
						action-text="查看全部照片"
						@action="resetSearchAndFilter"
					/>
					<qq-empty
						v-else
						icon="image"
						title="这个时间段还没有照片"
						sub="换一个时间段，或者回到全部照片"
						action-text="查看全部"
						@action="resetPhotoFilter"
					/>
				</view>

				<view v-else class="album-photo-empty">
					<qq-empty
						icon="image"
						title="这个相册还是空的"
						:sub="isOwner ? '从演示相册里选几张照片放进来' : 'TA 还没有往这个相册里放照片'"
						:action-text="isOwner ? '添加照片' : ''"
						@action="openPicker"
					/>
					<view
						v-if="isOwner && lastMoveUndo?.role === 'from' && !moveUndoHint"
						class="album-empty-undo"
						@tap="applyMoveUndo"
					>
						<tn-icon name="undo" size="14px" color="#7c5cff" />
						<text>
							撤销上次移动：{{ lastMoveUndo.count }} 张已移到「{{ lastMoveUndo.albumName }}」{{ lastMoveUndo.remaining > 1 ? ` · 还有 ${lastMoveUndo.remaining - 1} 步` : '' }}
						</text>
					</view>
					<view v-if="recentReturnTo" class="album-return" @tap="openReturnedAlbum">
						<view v-if="returnPhotos.length" class="album-return__thumbs">
							<view
								v-for="(photo, index) in returnPhotos"
								:key="photo.id"
								class="album-return__thumb"
								:style="{ zIndex: 10 - index }"
								@tap.stop="openReturnedPhoto(photo.id)"
							>
								<image class="album-return__thumb-img" :src="photo.url" mode="aspectFill" />
							</view>
						</view>
						<view v-else class="album-return__icon">
							<text class="album-return__glyph">↩</text>
						</view>
						<view class="album-return__body">
							<text class="album-return__title">照片已回到「{{ recentReturnTo.albumName }}」</text>
							<text class="album-return__sub">{{ recentReturnTo.count }} 张 · 点这里查看</text>
						</view>
						<tn-icon name="right" size="12px" color="#9AA0A8" />
					</view>
				</view>
			</view>

			<view v-if="isOwner && selectMode" class="album-batch-bar">
				<view class="album-batch-bar__all" @tap="toggleSelectAll">
					<view
						class="album-batch-bar__check"
						:class="{ 'album-batch-bar__check--active': allSelected }"
					>
						<tn-icon v-if="allSelected" name="check" size="11px" color="#FFFFFF" />
					</view>
					<text>{{ allSelected ? '取消全选' : '全选' }}</text>
				</view>
				<view class="album-batch-bar__actions">
					<view
						class="album-batch-bar__btn"
						:class="{ 'album-batch-bar__btn--disabled': selectedCount !== 1 }"
						@tap="setSelectedCover"
					>
						设为封面
					</view>
					<view
						class="album-batch-bar__btn"
						:class="{ 'album-batch-bar__btn--disabled': !selectedCount }"
						@tap="openMovePicker"
					>
						移动
					</view>
					<view
						class="album-batch-bar__btn album-batch-bar__btn--danger"
						:class="{ 'album-batch-bar__btn--disabled': !selectedCount }"
						@tap="confirmBatchDelete"
					>
						删除{{ selectedCount ? ` ${selectedCount}` : '' }}
					</view>
				</view>
			</view>

			<view
				v-if="isOwner && !manageMode && photos.length && !searchOpen"
				class="album-add"
				@tap="openPicker"
			>
				<tn-icon name="add" size="17px" color="tn-white" />
				<text>添加照片</text>
			</view>
			<view v-else-if="isOwner && manageMode && !selectMode" class="album-manage-tip">
				<text class="album-manage-tip__text">
					管理模式：点照片可设封面或删除；「排序」调整顺序，「批量选择」批量设封面、移动或删除
				</text>
			</view>

			<view class="album-detail-footer">
				{{ isOwner ? '照片、点赞和评论只保存在当前浏览器的演示快照里，不会上传服务器' : '这是 TA 的相册，不能修改；点赞和评论只保存在当前浏览器' }}
			</view>

			<!-- 全屏照片查看器 -->
			<view v-if="viewerOpen && viewerPhoto" class="album-viewer">
				<view class="album-viewer__top">
					<view class="album-viewer__close" @tap="closeViewer">
						<tn-icon name="left" size="17px" color="#FFFFFF" />
					</view>
					<text class="album-viewer__counter">{{ viewerIndex + 1 }} / {{ visiblePhotos.length }}</text>
					<view class="album-viewer__more" @tap="openViewerMenu">
						<tn-icon name="more-horizontal" size="20px" color="#FFFFFF" />
					</view>
				</view>

				<swiper
					class="album-viewer__swiper"
					:current="viewerIndex"
					:circular="false"
					:duration="240"
					@change="onViewerChange"
				>
					<swiper-item
						v-for="photo in visiblePhotos"
						:key="photo.id"
						class="album-viewer__slide"
					>
						<image class="album-viewer__image" :src="photo.url" mode="aspectFit" />
					</swiper-item>
				</swiper>

				<view class="album-viewer__bottom">
					<text class="album-viewer__owner">{{ ownerLabel }} · {{ album.name }}</text>
					<text class="album-viewer__caption">{{ viewerPhoto.caption || '这张照片' }}</text>
					<view v-if="viewerMoveOrigin" class="album-viewer__origin" @tap.stop="openViewerOrigin">
						<text class="album-viewer__origin-glyph">↩</text>
						<text>本次移入自「{{ viewerMoveOrigin.name }}」</text>
						<text class="album-viewer__origin-arrow">›</text>
					</view>
					<view
						v-if="viewerRelatedMomentCount"
						class="album-viewer__related"
						@tap.stop="openViewerRelatedMoments"
					>
						<tn-icon name="message" size="12px" color="#FFFFFF" />
						<text>{{ viewerRelatedMomentCount }} 条说说用了这张照片</text>
						<tn-icon name="right" size="10px" color="rgba(255,255,255,0.72)" />
					</view>
					<view class="album-viewer__meta">
						<text>{{ viewerPhoto.day }}</text>
						<view class="album-viewer__dot" />
						<text>第 {{ viewerIndex + 1 }} 张</text>
					</view>
					<view class="album-viewer__actions">
						<view
							class="album-viewer__action"
							:class="{ 'album-viewer__action--active': viewerPhoto.liked }"
							@tap="toggleViewerLike"
						>
							<tn-icon
								:name="viewerPhoto.liked ? 'like-fill' : 'like'"
								size="16px"
								:color="viewerPhoto.liked ? '#FF8AA0' : 'rgba(255,255,255,0.9)'"
							/>
							<text>{{ viewerPhoto.liked ? '已赞' : '点赞' }} {{ viewerPhoto.likes || 0 }}</text>
						</view>
						<view class="album-viewer__action" @tap="openViewerComments">
							<tn-icon name="comment" size="16px" color="rgba(255,255,255,0.9)" />
							<text>评论 {{ photoCommentCount(viewerPhoto) }}</text>
						</view>
					</view>
				</view>
			</view>

			<!-- 查看器照片操作 -->
			<view
				v-if="viewerMenuOpen && viewerPhoto"
				class="album-viewer-menu-mask"
				@tap="closeViewerMenu"
			>
				<view class="album-viewer-menu" @tap.stop>
					<view class="album-viewer-menu__grip" />
					<view class="album-viewer-menu__head">
						<image
							class="album-viewer-menu__thumb"
							:src="viewerPhoto.url"
							mode="aspectFill"
						/>
						<view class="album-viewer-menu__head-info">
							<text class="album-viewer-menu__title">照片操作</text>
							<text class="album-viewer-menu__caption">
								{{ viewerPhoto.caption || '这张照片' }}
							</text>
						</view>
						<view class="album-viewer-menu__close" @tap="closeViewerMenu">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<view
						class="album-viewer-menu__grid"
						:class="{ 'album-viewer-menu__grid--four': !isOwner }"
					>
						<view class="album-viewer-menu__action" @tap="openPhotoInfo">
							<view class="album-viewer-menu__icon album-viewer-menu__icon--blue">
								<tn-icon name="image-text" size="18px" color="#12B7F5" />
							</view>
							<text>照片信息</text>
						</view>
						<view
							v-if="isOwner"
							class="album-viewer-menu__action"
							@tap="openCaptionEditor"
						>
							<view class="album-viewer-menu__icon album-viewer-menu__icon--yellow">
								<tn-icon name="edit" size="18px" color="#F2A51A" />
							</view>
							<text>编辑文案</text>
						</view>
						<view class="album-viewer-menu__action" @tap="openSharePanel">
							<view class="album-viewer-menu__icon album-viewer-menu__icon--pink">
								<tn-icon name="share-triangle" size="18px" color="#FF6B81" />
							</view>
							<text>分享</text>
						</view>
						<view class="album-viewer-menu__action" @tap="copyViewerCaption">
							<view class="album-viewer-menu__icon album-viewer-menu__icon--purple">
								<tn-icon name="copy" size="18px" color="#7C5CFF" />
							</view>
							<text>复制文案</text>
						</view>
						<view
							v-if="isOwner"
							class="album-viewer-menu__action"
							:class="{ 'album-viewer-menu__action--done': viewerIsCover }"
							@tap="setViewerCover"
						>
							<view class="album-viewer-menu__icon album-viewer-menu__icon--orange">
								<tn-icon
									name="star-fill"
									size="18px"
									:color="viewerIsCover ? '#9AA0A8' : '#FF9F1C'"
								/>
							</view>
							<text>{{ viewerIsCover ? '已是封面' : '设为封面' }}</text>
						</view>
						<view class="album-viewer-menu__action" @tap="saveViewerPhoto">
							<view class="album-viewer-menu__icon album-viewer-menu__icon--green">
								<tn-icon name="download" size="18px" color="#18B47B" />
							</view>
							<text>保存照片</text>
						</view>
					</view>

					<view
						v-if="isOwner && viewerMoveOrigin"
						class="album-viewer-menu__undo"
						@tap="undoViewerMove"
					>
						<view class="album-viewer-menu__icon album-viewer-menu__icon--purple">
							<text class="album-viewer-menu__glyph">↺</text>
						</view>
						<view class="album-viewer-menu__undo-body">
							<text class="album-viewer-menu__undo-title">撤销本次移入</text>
							<text class="album-viewer-menu__undo-sub">
								照片回到「{{ viewerMoveOrigin.name }}」
							</text>
						</view>
						<tn-icon name="right" size="12px" color="#7C5CFF" />
					</view>

					<view class="album-viewer-menu__cancel" @tap="closeViewerMenu">取消</view>
				</view>
			</view>

			<!-- 编辑照片文案 -->
			<view
				v-if="captionEditOpen && captionPhoto && album"
				class="album-caption-mask"
				@tap="closeCaptionEditor"
			>
				<view class="album-caption" @tap.stop>
					<view class="album-caption__grip" />
					<view class="album-caption__head">
						<image class="album-caption__thumb" :src="captionPhoto.url" mode="aspectFill" />
						<view class="album-caption__head-info">
							<text class="album-caption__title">编辑照片文案</text>
							<text class="album-caption__sub">{{ album.name }} · 最多 40 字</text>
						</view>
						<view class="album-caption__close" @tap="closeCaptionEditor">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>
					<view class="album-caption__field">
						<input
							v-model="captionDraft"
							class="album-caption__input"
							maxlength="40"
							placeholder="给这张照片写一句文案"
							confirm-type="done"
							@confirm="saveCaptionEdit"
						/>
					</view>
					<view class="album-caption__foot">
						<text class="album-caption__count">{{ captionDraft.length }}/40</text>
						<view
							class="album-caption__save"
							:class="{ 'album-caption__save--disabled': !captionCanSave }"
							@tap="saveCaptionEdit"
						>
							保存
						</view>
					</view>
				</view>
			</view>

			<!-- 分享照片到聊天 -->
			<view v-if="shareOpen && album" class="album-share-mask" @tap="closeSharePanel">
				<view class="album-share" @tap.stop>
					<view class="album-share__grip" />
					<view class="album-share__head">
						<view class="album-share__head-info">
							<text class="album-share__title">分享到聊天</text>
							<text class="album-share__sub">
								{{ shareMode === 'album' ? '可多选聊天，确认后一起发送这本相册' : '可多选聊天，确认后一起发送这张照片' }}
							</text>
						</view>
						<view class="album-share__close" @tap="closeSharePanel">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<view class="album-share__photo">
						<image
							class="album-share__thumb"
							:src="shareMode === 'album' ? cover : viewerPhoto?.url"
							mode="aspectFill"
						/>
						<view class="album-share__photo-info">
							<text class="album-share__caption">
								{{ shareMode === 'album' ? album.name : (viewerPhoto?.caption || '这张照片') }}
							</text>
							<text class="album-share__album">
								{{ shareMode === 'album' ? `${album.photos.length} 张照片 · 创建于 ${album.createdDay}` : `${ownerLabel} · ${album.name}` }}
							</text>
						</view>
						<text class="album-share__tag">空间相册</text>
					</view>

					<view class="album-share__search">
						<tn-icon name="search" size="13px" />
						<input
							v-model="shareKeyword"
							class="album-share__input"
							confirm-type="search"
							placeholder="搜索好友或群聊"
							placeholder-class="album-share__placeholder"
						/>
						<view v-if="shareKeyword" class="album-share__clear" @tap.stop="shareKeyword = ''">
							<tn-icon name="close" size="9px" color="#FFFFFF" />
						</view>
					</view>

					<text class="album-share__tip">
						{{ shareMode === 'album' ? '会以一张相册卡片发送，点开后直接回到这本相册。' : '会以一张相册卡片发送，点开后直接回到这张照片。' }}
					</text>

					<scroll-view class="album-share__list" scroll-y :show-scrollbar="false">
						<view
							v-for="conv in shareTargets"
							:key="conv.id"
							class="album-share__row"
							:class="{ 'album-share__row--selected': shareSelected.includes(conv.id) }"
							@tap="toggleShareTarget(conv)"
						>
							<qq-avatar
								:name="conv.name"
								:from="conv.avatarFrom"
								:to="conv.avatarTo"
								:text="conv.name.slice(0, 1)"
								:size="38"
							/>
							<view class="album-share__row-main">
								<text class="album-share__row-name">{{ conv.name }}</text>
								<text class="album-share__row-meta">
									{{ conv.type === 'group' ? '群聊' : '单聊' }}
									<text v-if="conv.members"> · {{ conv.members }} 人</text>
								</text>
							</view>
							<view
								class="album-share__check"
								:class="{ 'album-share__check--on': shareSelected.includes(conv.id) }"
							>
								<tn-icon
									v-if="shareSelected.includes(conv.id)"
									name="check"
									size="12px"
									color="#FFFFFF"
								/>
							</view>
						</view>
						<view v-if="!shareTargets.length" class="album-share__empty">
							没有找到相关聊天
						</view>
					</scroll-view>

					<view class="album-share__foot">
						<view class="album-share__foot-info">
							<text class="album-share__foot-count">
								{{ shareSelected.length ? `已选 ${shareSelected.length} 个聊天` : '选择要分享的聊天' }}
							</text>
							<text class="album-share__foot-hint">搜索不会清空已选</text>
						</view>
						<view
							class="album-share__foot-btn"
							:class="{ 'album-share__foot-btn--disabled': !shareSelected.length }"
							@tap="sendShareTargets"
						>
							分享
						</view>
					</view>
				</view>
			</view>

			<!-- 照片信息面板 -->
			<view v-if="photoInfoOpen && viewerPhoto" class="album-photo-info-mask" @tap="closePhotoInfo">
				<view class="album-photo-info" @tap.stop>
					<view class="album-photo-info__grip" />
					<view class="album-photo-info__head">
						<text class="album-photo-info__title">照片信息</text>
						<view class="album-photo-info__close" @tap="closePhotoInfo">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<view class="album-photo-info__summary">
						<image
							class="album-photo-info__thumb"
							:src="viewerPhoto.url"
							mode="aspectFill"
						/>
						<view class="album-photo-info__summary-info">
							<text class="album-photo-info__album">
								{{ ownerLabel }} · {{ album.name }}
							</text>
							<text class="album-photo-info__caption">
								{{ viewerPhoto.caption || '这张照片' }}
							</text>
							<text class="album-photo-info__seq">
								第 {{ viewerIndex + 1 }} / {{ visiblePhotos.length }} 张
							</text>
						</view>
					</view>

					<view class="album-photo-info__grid">
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">所属相册</text>
							<text class="album-photo-info__value">{{ album.name }}</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">上传者</text>
							<text class="album-photo-info__value">{{ isOwner ? '我' : owner.name }}</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">照片时间</text>
							<text class="album-photo-info__value">{{ viewerPhoto.day || '未标记' }}</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">互动</text>
							<text class="album-photo-info__value">
								{{ viewerPhoto.likes || 0 }} 赞 ·
								{{ photoCommentCount(viewerPhoto) }} 评论
							</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">图片尺寸</text>
							<text class="album-photo-info__value">
								{{ viewerPhotoInfo.width }} × {{ viewerPhotoInfo.height }}
							</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">文件大小</text>
							<text class="album-photo-info__value">{{ viewerPhotoSize }}</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">拍摄地点</text>
							<text class="album-photo-info__value">{{ viewerPhotoInfo.location }}</text>
						</view>
						<view class="album-photo-info__cell">
							<text class="album-photo-info__label">拍摄设备</text>
							<text class="album-photo-info__value">{{ viewerPhotoInfo.device }}</text>
						</view>
						<view
							v-if="viewerMoveOrigin"
							class="album-photo-info__cell album-photo-info__cell--full album-photo-info__cell--link"
							@tap.stop="openInfoOrigin"
						>
							<text class="album-photo-info__label">移入来源</text>
							<view class="album-photo-info__link">
								<text class="album-photo-info__value">
									来自「{{ viewerMoveOrigin.name }}」
								</text>
								<text class="album-photo-info__link-arrow">›</text>
							</view>
						</view>
					</view>

					<view class="album-photo-info__note">
						地点、设备、尺寸和文件大小均为本地演示信息，未读取真实 EXIF。
					</view>
					<view
						v-if="viewerMoveOrigin"
						class="album-photo-info__note album-photo-info__note--origin"
					>
						「移入来源」可点，直接回到来源相册；撤销或再次移动后入口消失。
					</view>
				</view>
			</view>

			<!-- 照片评论面板 -->
			<view v-if="commentPhoto" class="album-comment-mask" @tap="closeComments">
				<view class="album-comment-sheet" @tap.stop>
					<view class="album-comment__grip" />
					<view class="album-comment__head">
						<image class="album-comment__thumb" :src="commentPhoto.url" mode="aspectFill" />
						<view class="album-comment__head-info">
							<text class="album-comment__title">照片评论</text>
							<text class="album-comment__caption">{{ commentPhoto.caption || '这张照片' }}</text>
							<text class="album-comment__meta">
								{{ commentPhoto.likes || 0 }} 赞 · {{ comments.length }} 条评论
							</text>
						</view>
						<view class="album-comment__close" @tap="closeComments">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<scroll-view
						class="album-comment__list"
						scroll-y
						:show-scrollbar="false"
						:style="{ height: commentListHeight }"
					>
						<view v-if="!comments.length" class="album-comment__empty">
							还没有评论，说点什么吧
						</view>
						<view v-for="comment in comments" :key="comment.id" class="album-comment__row">
							<qq-avatar
								:name="comment.name || commentUser(comment).name"
								:from="commentUser(comment).avatarFrom"
								:to="commentUser(comment).avatarTo"
								:size="28"
							/>
							<view class="album-comment__body">
								<view class="album-comment__body-head">
									<text class="album-comment__name">
										{{ comment.name || commentUser(comment).name }}
									</text>
									<text class="album-comment__time">{{ comment.time }}</text>
								</view>
								<text class="album-comment__content">{{ comment.content }}</text>
								<text
									v-if="canDeleteComment(comment)"
									class="album-comment__delete"
									@tap="removeComment(comment)"
								>
									删除
								</text>
							</view>
						</view>
					</scroll-view>

					<view class="album-comment__compose">
						<input
							v-model="commentText"
							class="album-comment__input"
							maxlength="60"
							placeholder="写评论，最多 60 字"
							confirm-type="send"
							@confirm="sendComment"
						/>
						<view
							class="album-comment__send"
							:class="{ 'album-comment__send--active': commentText.trim() }"
							@tap="sendComment"
						>
							发送
						</view>
					</view>
				</view>
			</view>

			<!-- 调整照片顺序面板 -->
			<view v-if="isOwner && sortOpen" class="album-picker-mask" @tap="closeSortPanel">
				<view class="album-picker album-sort" @tap.stop>
					<view class="album-picker__grip" />
					<view class="album-picker__head">
						<view>
							<text class="album-picker__title">调整照片顺序</text>
							<text class="album-picker__sub">
								拖动行，或点右侧箭头上下移动；封面照片不会变
							</text>
						</view>
						<view class="album-picker__close" @tap="closeSortPanel">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<scroll-view class="album-sort__scroll" scroll-y :show-scrollbar="false">
						<view
							v-for="(photo, index) in sortPhotos"
							:key="photo.id"
							class="album-sort__row"
							:class="{
								'album-sort__row--dragging': sortDragId === photo.id,
								'album-sort__row--over': sortOverId === photo.id && sortDragId !== photo.id,
							}"
							draggable="true"
							@dragstart="onSortDragStart(photo, $event)"
							@dragenter.prevent="onSortDragEnter(photo.id)"
							@dragover.prevent="onSortDragEnter(photo.id)"
							@drop.prevent="onSortDrop(photo.id)"
							@dragend="onSortDragEnd"
						>
							<view class="album-sort__grip">
								<tn-icon name="menu-sorts" size="15px" color="#8b93a5" />
							</view>
							<view class="album-sort__thumb">
								<image class="album-sort__image" :src="photo.url" mode="aspectFill" />
								<text v-if="photo.id === album.coverPhotoId" class="album-sort__cover">
									封面
								</text>
							</view>
							<view class="album-sort__info">
								<text class="album-sort__caption">
									{{ photo.caption || '未命名照片' }}
								</text>
								<text class="album-sort__meta">
									第 {{ index + 1 }} 张 · {{ photo.day || '未标注时间' }}
								</text>
							</view>
							<view class="album-sort__actions">
								<view
									class="album-sort__arrow"
									:class="{ 'album-sort__arrow--disabled': index === 0 }"
									@tap.stop="moveSortBy(photo.id, -1)"
								>
									<tn-icon name="up" size="14px" color="#8b93a5" />
								</view>
								<view
									class="album-sort__arrow"
									:class="{
										'album-sort__arrow--disabled': index === sortPhotos.length - 1,
									}"
									@tap.stop="moveSortBy(photo.id, 1)"
								>
									<tn-icon name="down" size="14px" color="#8b93a5" />
								</view>
							</view>
						</view>
					</scroll-view>

					<view class="album-sort__footer">
						<view class="album-sort__cancel" @tap="closeSortPanel">取消</view>
						<view
							class="album-sort__save"
							:class="{ 'album-sort__save--disabled': !sortChanged }"
							@tap="confirmSort"
						>
							{{ sortChanged ? '保存顺序' : '顺序未变化' }}
						</view>
					</view>
				</view>
			</view>

			<!-- 移动到其他相册面板 -->
			<view v-if="isOwner && moveOpen" class="album-picker-mask" @tap="closeMovePicker">
				<view class="album-picker album-move" @tap.stop>
					<view class="album-picker__grip" />
					<view class="album-picker__head">
						<view>
							<text class="album-picker__title">移动到相册</text>
							<text class="album-picker__sub">
								已选 {{ selectedCount }} 张，点赞和评论会一起带走
							</text>
						</view>
						<view class="album-picker__close" @tap="closeMovePicker">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<view v-if="moveImpact.total" class="album-move__notice">
						<text class="album-move__notice-title">
							{{ moveImpact.photoCount }} 张照片被 {{ moveImpact.total }} 条说说引用
						</text>
						<text v-if="moveImpact.synced" class="album-move__notice-line">
							移动后 {{ moveImpact.synced }} 条说说的来源会同步到{{ moveTarget ? `「${moveTarget.name}」` : '目标相册' }}
						</text>
						<text v-if="moveImpact.kept" class="album-move__notice-line">
							{{ moveImpact.kept }} 条还引用了本相册其他照片，来源会保留在「{{ album.name }}」
						</text>
						<text v-if="moveImpact.referenceOnly" class="album-move__notice-line">
							其中 {{ moveImpact.referenceOnly }} 条来自其他相册，移动后会按照片引用计入{{ moveTarget ? `「${moveTarget.name}」` : '目标相册' }}
						</text>
					</view>

					<scroll-view class="album-move__scroll" scroll-y :show-scrollbar="false">
						<view v-if="!moveAlbums.length" class="album-move__empty">
							<text class="album-move__empty-title">还没有其他相册</text>
							<text class="album-move__empty-sub">先回到相册总览新建一个，再回来移动照片</text>
						</view>
						<view
							v-for="target in moveAlbums"
							:key="target.id"
							class="album-move__row"
							:class="{ 'album-move__row--active': moveTargetId === target.id }"
							@tap="pickMoveTarget(target.id)"
						>
							<image
								v-if="zoneAlbumCover(target)"
								class="album-move__cover"
								:src="zoneAlbumCover(target)"
								mode="aspectFill"
							/>
							<view v-else class="album-move__cover album-move__cover--empty">
								<tn-icon name="image" size="16px" color="tn-grey" />
							</view>
							<view class="album-move__info">
								<text class="album-move__name">{{ target.name }}</text>
								<text class="album-move__meta">
									{{ target.photos.length }} 张照片 · {{ target.description || '还没有描述' }}
								</text>
							</view>
							<view
								class="album-move__radio"
								:class="{ 'album-move__radio--active': moveTargetId === target.id }"
							>
								<tn-icon
									v-if="moveTargetId === target.id"
									name="check"
									size="11px"
									color="#FFFFFF"
								/>
							</view>
						</view>
					</scroll-view>

					<view
						class="album-picker__button"
						:class="{ 'album-picker__button--active': moveTarget }"
						@tap="confirmMove"
					>
						{{ selectedCount ? `移动 ${selectedCount} 张照片` : '请选择照片' }}
					</view>
				</view>
			</view>

			<!-- 添加照片面板 -->
			<view v-if="isOwner && pickerOpen" class="album-picker-mask" @tap="closePicker">
				<view class="album-picker" @tap.stop>
					<view class="album-picker__grip" />
					<view class="album-picker__head">
						<view>
							<text class="album-picker__title">添加照片</text>
							<text class="album-picker__sub">从 6 张演示图里选择，可多选</text>
						</view>
						<view class="album-picker__close" @tap="closePicker">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<scroll-view class="album-picker__scroll" scroll-y :show-scrollbar="false">
						<view class="album-picker__grid">
							<view
								v-for="option in zonePhotoOptions"
								:key="option.url"
								class="album-option"
								:class="{ 'album-option--active': selectedUrls.includes(option.url) }"
								@tap="toggleOption(option.url)"
							>
								<image class="album-option__image" :src="option.url" mode="aspectFill" />
								<view class="album-option__shade" />
								<text class="album-option__tag">{{ option.tag }}</text>
								<view v-if="selectedUrls.includes(option.url)" class="album-option__check">
									<tn-icon name="check" size="12px" color="tn-white" />
								</view>
							</view>
						</view>
					</scroll-view>

					<view
						class="album-picker__button"
						:class="{ 'album-picker__button--active': selectedUrls.length }"
						@tap="confirmAdd"
					>
						{{ selectedUrls.length ? `添加 ${selectedUrls.length} 张照片` : '请选择照片' }}
					</view>
				</view>
			</view>
		</template>

		<view v-else class="album-missing">
			<qq-empty
				icon="warning"
				title="这个相册不存在"
				sub="可能已经被删除，请返回相册列表"
				action-text="返回"
				@action="goBack()"
			/>
		</view>

		<!-- 删除照片 / 评论确认：页面内面板，避免系统弹窗遮住相册与评论 -->
		<qq-action-menu
			:visible="photoActionOpen"
			title="管理照片"
			description="封面和删除操作会即时保存到本地演示数据"
			:items="[
				{ key: 'cover', label: '设为封面', sub: '相册列表和分享卡片会同步更新' },
				{ key: 'delete', label: '删除照片', sub: '相关说说引用和评论会同步处理', danger: true },
			]"
			@close="photoActionOpen = false"
			@select="onPhotoActionSelect"
		/>
		<view v-if="confirmState" class="album-confirm-mask" @tap="closeDeleteConfirm">
			<view class="album-confirm" @tap.stop>
				<text class="album-confirm__title">{{ confirmState.title }}</text>
				<text class="album-confirm__sub">{{ confirmState.content }}</text>
				<view class="album-confirm__btns">
					<view class="album-confirm__btn" @tap="closeDeleteConfirm">
						<text class="album-confirm__btn-text">取消</text>
					</view>
					<view class="album-confirm__btn album-confirm__btn--danger" @tap="doConfirmDelete">
						<text class="album-confirm__btn-text album-confirm__btn-text--danger">
							{{ confirmState.confirmText }}
						</text>
					</view>
				</view>
			</view>
		</view>

		<view
			v-if="moveUndoHint"
			class="album-undo"
			:class="{ 'album-undo--done': moveUndoHint.done }"
			@tap.stop
		>
			<view class="album-undo__icon">
				<tn-icon name="check" size="14px" color="#FFFFFF" />
			</view>
			<view class="album-undo__body">
				<text v-if="moveUndoHint.done" class="album-undo__title">
					已撤销 · {{ moveUndoHint.count }} 张已恢复
				</text>
				<text v-else class="album-undo__title">
					已移动 {{ moveUndoHint.count }} 张到「{{ moveUndoHint.targetName }}」
				</text>
				<text class="album-undo__sub">{{ moveUndoSub }}</text>
			</view>
			<text v-if="!moveUndoHint.done" class="album-undo__action" @tap.stop="applyMoveUndo">撤销</text>
			<text v-if="!moveUndoHint.done" class="album-undo__close" @tap.stop="dismissMoveUndo">×</text>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.album-detail-page {
		min-height: 100vh;
		padding-bottom: 28px;
		background-color: var(--qq-bg);
	}

	.album-detail-page--select {
		padding-bottom: calc(92px + env(safe-area-inset-bottom));
	}

	.album-detail-hero {
		position: relative;
		overflow: hidden;
		padding-bottom: 20px;
		background: linear-gradient(150deg, #5c7cff, #9b5cff);
		border-bottom-left-radius: 18px;
		border-bottom-right-radius: 18px;
	}

	.album-detail-hero--empty {
		background: linear-gradient(150deg, #8d84b7, #c38aa0);
	}

	.album-detail-hero__bg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.album-detail-hero__mask {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(10, 12, 22, 0.24) 0%, rgba(10, 12, 22, 0.78) 100%);
	}

	.album-detail-hero :deep(.qq-navbar) {
		position: relative;
		z-index: 3;
	}

	.album-detail-head-actions {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.album-detail-share,
	.album-detail-manage {
		padding: 5px 12px;
		border: 1px solid rgba(255, 255, 255, 0.28);
		border-radius: 12px;
		background-color: rgba(255, 255, 255, 0.2);
		font-size: 11.5px;
		color: #ffffff;
	}

	.album-detail-share--disabled {
		opacity: 0.5;
	}

	.album-detail-hero__body {
		position: relative;
		z-index: 2;
		padding: 68px 16px 0;
	}

	.album-detail-hero__owner {
		display: block;
		margin-bottom: 6px;
		font-size: 9.5px;
		letter-spacing: 0.6px;
		color: rgba(255, 255, 255, 0.6);
	}

	.album-detail-hero__name {
		display: block;
		font-size: 23px;
		font-weight: 700;
		line-height: 1.2;
		color: #ffffff;
		text-shadow: 0 2px 10px rgba(8, 12, 20, 0.3);
	}

	.album-detail-hero__desc {
		display: block;
		margin-top: 7px;
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.8);
	}

	.album-detail-hero__meta {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-top: 13px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.7);
	}

	.album-detail-hero__dot {
		width: 3px;
		height: 3px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.42);
	}

	.album-detail-hero__moments {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-top: 10px;
		padding: 4px 8px;
		border: 1px solid rgba(255, 255, 255, 0.22);
		border-radius: 11px;
		background-color: rgba(255, 255, 255, 0.13);
		font-size: 10px;
		color: #ffffff;
		backdrop-filter: blur(6px);
	}

	.album-moment-entry {
		display: flex;
		align-items: center;
		margin: 12px 12px 0;
		padding: 10px 12px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.album-moment-entry__icon {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background-color: var(--qq-blue-light);
	}

	.album-moment-entry__body {
		flex: 1;
		min-width: 0;
		margin-left: 10px;
	}

	.album-moment-entry__title {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		line-height: 1.3;
		color: var(--qq-text);
	}

	.album-moment-entry__sub {
		display: block;
		margin-top: 2px;
		font-size: 10px;
		line-height: 1.35;
		color: var(--qq-text-3);
	}

	.album-photo-section {
		margin: 12px 12px 0;
		padding: 2px 10px 10px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.album-photo-section__head {
		display: flex;
		align-items: center;
		padding: 10px 2px 7px;
	}

	.album-photo-section__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-photo-section__count {
		margin-left: 5px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.album-photo-section__hint {
		margin-left: auto;
		font-size: 9.5px;
		color: #7c5cff;
	}

	.album-photo-section__tools {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}

	.album-photo-section__sort {
		padding: 3px 9px;
		border-radius: 10px;
		background-color: rgba(124, 92, 255, 0.1);
		font-size: 9.5px;
		color: #7c5cff;
	}

	.album-photo-section__select {
		padding: 3px 9px;
		border-radius: 10px;
		background-color: rgba(18, 183, 245, 0.1);
		font-size: 9.5px;
		color: var(--qq-blue);
	}

	.album-photo-section__search {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: 4px;
		height: 26px;
		margin-left: auto;
		padding: 0 9px 0 8px;
		border-radius: 13px;
		background-color: var(--qq-bg);
		font-size: 10px;
		color: var(--qq-text-3);
		transition:
			background-color 0.18s ease,
			color 0.18s ease;
	}

	.album-photo-section__search--active {
		background-color: rgba(18, 183, 245, 0.1);
		color: var(--qq-blue);
	}

	.album-search {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		margin: -1px 2px 8px;
		padding: 0 9px;
		border: 1px solid var(--qq-line);
		border-radius: 10px;
		background-color: var(--qq-bg);
		animation: album-search-in 0.18s ease-out;
	}

	.album-search__input {
		flex: 1;
		min-width: 0;
		height: 100%;
		font-size: 11px;
		color: var(--qq-text);
	}

	.album-search__placeholder {
		color: var(--qq-text-4);
	}

	.album-search__clear {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 17px;
		height: 17px;
		border-radius: 50%;
		background-color: rgba(124, 132, 148, 0.45);
	}

	@keyframes album-search-in {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.album-time-filter {
		display: flex;
		align-items: center;
		gap: 5px;
		margin: -1px 2px 8px;
	}

	.album-time-filter__chip {
		display: flex;
		align-items: center;
		gap: 4px;
		height: 26px;
		padding: 0 10px;
		border: 1px solid transparent;
		border-radius: 13px;
		background-color: var(--qq-bg);
		font-size: 10px;
		color: var(--qq-text-3);
		transition:
			background-color 0.18s ease,
			color 0.18s ease,
			border-color 0.18s ease;
	}

	.album-time-filter__chip--active {
		border-color: rgba(18, 183, 245, 0.3);
		background-color: rgba(18, 183, 245, 0.1);
		font-weight: 600;
		color: var(--qq-blue);
	}

	.album-time-filter__chip--moved.album-time-filter__chip--active {
		border-color: rgba(124, 92, 255, 0.34);
		background-color: rgba(124, 92, 255, 0.12);
		color: #7c5cff;
	}

	.album-time-filter__chip--disabled {
		opacity: 0.42;
	}

	.album-time-filter__count {
		font-size: 8.5px;
		color: currentColor;
		opacity: 0.7;
	}

	.album-photo-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 4px;
	}

	.album-photo {
		position: relative;
		overflow: hidden;
		aspect-ratio: 1;
		border-radius: 6px;
		background-color: var(--qq-bg);
	}

	.album-photo__image {
		width: 100%;
		height: 100%;
		display: block;
	}

	.album-photo--manage .album-photo__image {
		filter: brightness(0.72);
	}

	.album-photo--selected {
		box-shadow: inset 0 0 0 2px var(--qq-blue);
	}

	.album-photo--selected .album-photo__image {
		filter: brightness(0.92);
	}

	.album-photo--restored::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 2px solid rgba(0, 181, 120, 0.78);
		border-radius: 6px;
		pointer-events: none;
		z-index: 3;
	}

	.album-photo--restored .album-photo__image {
		filter: brightness(0.96) saturate(1.06);
	}

	.album-photo__restored {
		position: absolute;
		left: 50%;
		bottom: 28px;
		transform: translateX(-50%);
		padding: 1px 5px;
		border-radius: 5px;
		background-color: rgba(0, 181, 120, 0.9);
		font-size: 8.5px;
		line-height: 1.5;
		color: #ffffff;
		white-space: nowrap;
		pointer-events: none;
		z-index: 4;
		animation: album-restored-in 0.22s ease-out;
	}

	@keyframes album-restored-in {
		from {
			opacity: 0;
			transform: translate(-50%, 3px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}

	.album-photo__moments {
		position: absolute;
		top: 5px;
		right: 5px;
		display: inline-flex;
		align-items: center;
		height: 18px;
		padding: 0 6px;
		border-radius: 9px;
		background-color: rgba(12, 24, 34, 0.56);
		font-size: 9.5px;
		font-weight: 600;
		color: #ffffff;
		z-index: 3;
	}

	.album-photo__cover {
		position: absolute;
		left: 5px;
		top: 5px;
		padding: 1px 5px;
		border-radius: 5px;
		background-color: rgba(18, 183, 245, 0.82);
		font-size: 8.5px;
		color: #ffffff;
	}

	.album-photo__moved {
		position: absolute;
		right: 5px;
		bottom: 27px;
		padding: 1px 5px;
		border-radius: 5px;
		background-color: rgba(101, 72, 255, 0.9);
		font-size: 8.5px;
		line-height: 1.5;
		color: #ffffff;
		white-space: nowrap;
		box-shadow: 0 2px 7px rgba(50, 28, 155, 0.3);
		z-index: 3;
		pointer-events: none;
	}

	.album-photo__social {
		position: absolute;
		left: 5px;
		right: 5px;
		bottom: 5px;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.album-photo__pill {
		display: flex;
		align-items: center;
		gap: 2px;
		height: 18px;
		padding: 0 5px;
		border-radius: 9px;
		background-color: rgba(10, 14, 22, 0.46);
		backdrop-filter: blur(4px);
		font-size: 9px;
		color: rgba(255, 255, 255, 0.86);
	}

	.album-photo__like--active {
		color: #ff8aa0;
	}

	.album-photo__manage {
		position: absolute;
		right: 5px;
		bottom: 5px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background-color: rgba(10, 14, 22, 0.5);
	}

	.album-photo__select {
		position: absolute;
		right: 5px;
		top: 5px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		box-sizing: border-box;
		border: 1px solid rgba(255, 255, 255, 0.58);
		border-radius: 50%;
		background-color: rgba(10, 14, 22, 0.36);
		backdrop-filter: blur(6px);
	}

	.album-photo__select--active {
		border-color: var(--qq-blue);
		background-color: var(--qq-blue);
	}

	.album-photo-empty {
		padding: 2px 0 4px;
	}

	.album-add {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		height: 44px;
		margin: 12px 12px 0;
		border-radius: 13px;
		background: linear-gradient(135deg, #7c5cff, #ff7a9c);
		box-shadow: 0 5px 14px rgba(124, 92, 255, 0.23);
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.album-manage-tip {
		margin: 11px 16px 0;
		padding: 9px 11px;
		border-radius: 9px;
		background-color: rgba(124, 92, 255, 0.09);
		font-size: 10px;
		line-height: 1.5;
		color: #7c5cff;
	}

	.album-manage-tip__text {
		display: block;
	}

	.album-empty-undo {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		margin: 12px 16px 0;
		padding: 9px 12px;
		border-radius: 9px;
		background-color: rgba(124, 92, 255, 0.09);
		font-size: 10px;
		line-height: 1.5;
		color: #7c5cff;
	}

	.album-return {
		display: flex;
		align-items: center;
		gap: 9px;
		margin: 12px 16px 0;
		padding: 10px 12px;
		border: 1px solid rgba(0, 181, 120, 0.2);
		border-radius: 11px;
		background: linear-gradient(135deg, rgba(0, 181, 120, 0.1), rgba(18, 183, 245, 0.06));
	}

	.album-return--source-moved {
		border-color: rgba(18, 183, 245, 0.24);
		background: linear-gradient(135deg, rgba(18, 183, 245, 0.12), rgba(124, 92, 255, 0.06));
	}

	.album-return--source-moved .album-return__icon {
		background-color: #12b7f5;
	}

	.album-return__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background-color: rgba(0, 181, 120, 0.92);
	}

	.album-return__glyph {
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		color: #ffffff;
	}

	.album-return__thumbs {
		display: flex;
		flex-shrink: 0;
		padding-left: 8px;
	}

	.album-return__thumb {
		position: relative;
		width: 30px;
		height: 30px;
		margin-left: -8px;
		border: 2px solid var(--qq-card);
		border-radius: 8px;
		overflow: hidden;
		background-color: var(--qq-bg);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
	}

	.album-return__thumb:first-child {
		margin-left: 0;
	}

	.album-return__thumb-img {
		width: 100%;
		height: 100%;
	}

	.album-return__body {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		gap: 2px;
	}

	.album-return__title {
		font-size: 10px;
		font-weight: 600;
		line-height: 1.45;
		color: var(--qq-text-1);
		word-break: break-word;
	}

	.album-return__sub {
		font-size: 9px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}

	.album-return--inline {
		margin: 10px 16px 0;
		padding: 8px 10px;
		gap: 8px;
	}

	.album-return--inline .album-return__icon {
		width: 24px;
		height: 24px;
	}

	.album-return--inline .album-return__glyph {
		font-size: 12px;
	}

	.album-return--outbound {
		border-color: rgba(124, 92, 255, 0.22);
		background: linear-gradient(135deg, rgba(124, 92, 255, 0.1), rgba(18, 183, 245, 0.05));
	}

	.album-return--outbound .album-return__icon {
		background-color: rgba(124, 92, 255, 0.92);
	}

	.album-return--restored-confirm {
		border-color: rgba(0, 181, 120, 0.3);
		background: linear-gradient(135deg, rgba(0, 181, 120, 0.14), rgba(18, 183, 245, 0.07));
	}

	.album-return__actions {
		display: flex;
		align-items: center;
		flex-shrink: 0;
		gap: 3px;
	}

	.album-return__undo {
		padding: 2px 6px;
		border-radius: 6px;
		background-color: rgba(124, 92, 255, 0.14);
		font-size: 9px;
		font-weight: 600;
		line-height: 1.4;
		color: #7c5cff;
	}

	.album-batch-bar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 6000;
		display: flex;
		align-items: center;
		justify-content: space-between;
		max-width: 430px;
		box-sizing: border-box;
		margin: 0 auto;
		padding: 9px 16px calc(9px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--qq-line);
		background-color: var(--qq-card-glass);
		box-shadow: 0 -8px 26px rgba(22, 28, 40, 0.08);
		backdrop-filter: blur(14px);
	}

	.album-batch-bar__all {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 10.5px;
		color: var(--qq-text-2);
	}

	.album-batch-bar__check {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 17px;
		height: 17px;
		box-sizing: border-box;
		border: 1px solid var(--qq-line-strong);
		border-radius: 50%;
		background-color: var(--qq-card);
	}

	.album-batch-bar__check--active {
		border-color: var(--qq-blue);
		background-color: var(--qq-blue);
	}

	.album-batch-bar__actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.album-batch-bar__btn {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 34px;
		padding: 0 13px;
		border: 1px solid rgba(18, 183, 245, 0.36);
		border-radius: 17px;
		background-color: rgba(18, 183, 245, 0.08);
		font-size: 10.5px;
		color: var(--qq-blue);
	}

	.album-batch-bar__btn--danger {
		border-color: var(--qq-red);
		background-color: var(--qq-red);
		color: #ffffff;
	}

	.album-batch-bar__btn--disabled {
		opacity: 0.36;
	}

	.album-undo {
		position: fixed;
		left: 50%;
		bottom: calc(20px + env(safe-area-inset-bottom));
		z-index: 6100;
		display: flex;
		align-items: center;
		width: min(398px, calc(100vw - 32px));
		box-sizing: border-box;
		padding: 11px 12px;
		border: 1px solid rgba(255, 255, 255, 0.1);
		border-radius: 15px;
		background-color: rgba(31, 35, 44, 0.95);
		box-shadow: 0 12px 30px rgba(15, 19, 26, 0.22);
		transform: translateX(-50%);
		backdrop-filter: blur(16px);
	}

	.album-undo__icon {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 25px;
		height: 25px;
		margin-right: 9px;
		border-radius: 50%;
		background-color: #12b7f5;
	}

	.album-undo--done {
		border-color: rgba(47, 174, 106, 0.28);
	}

	.album-undo--done .album-undo__icon {
		background-color: #2fae6a;
	}

	.album-undo--done .album-undo__sub {
		color: rgba(255, 255, 255, 0.74);
	}

	.album-undo__body {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.album-undo__title {
		font-size: 11px;
		font-weight: 600;
		line-height: 1.45;
		color: #ffffff;
		word-break: break-all;
	}

	.album-undo__sub {
		font-size: 9.5px;
		line-height: 1.45;
		color: rgba(255, 255, 255, 0.62);
	}

	.album-undo__action {
		flex: none;
		margin-left: 10px;
		padding: 4px 7px;
		font-size: 10.5px;
		font-weight: 600;
		color: #8cddff;
	}

	.album-undo__close {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		margin-left: 2px;
		font-size: 16px;
		line-height: 1;
		color: rgba(255, 255, 255, 0.55);
	}

	.album-detail-footer {
		padding: 12px 20px 4px;
		text-align: center;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.album-viewer {
		position: fixed;
		inset: 0;
		z-index: 11000;
		overflow: hidden;
		background-color: #07080c;
		color: #ffffff;
		animation: album-viewer-in 0.2s ease-out;
	}

	@keyframes album-viewer-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	.album-viewer__swiper {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.album-viewer__slide {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.album-viewer__image {
		display: block;
		width: 100%;
		height: 100%;
	}

	.album-viewer__top {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		z-index: 3;
		display: flex;
		align-items: center;
		gap: 10px;
		box-sizing: border-box;
		padding: calc(env(safe-area-inset-top) + 10px) 16px 22px;
		background: linear-gradient(180deg, rgba(0, 0, 0, 0.64), rgba(0, 0, 0, 0));
	}

	.album-viewer__close,
	.album-viewer__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border: 1px solid rgba(255, 255, 255, 0.18);
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
		backdrop-filter: blur(8px);
		flex-shrink: 0;
	}

	.album-viewer__more {
		transition:
			background-color 0.18s ease,
			transform 0.18s ease;
	}

	.album-viewer__more:active {
		background-color: rgba(255, 255, 255, 0.2);
		transform: scale(0.94);
	}

	.album-viewer__counter {
		flex: 1;
		text-align: center;
		font-size: 12px;
		letter-spacing: 0.6px;
		color: rgba(255, 255, 255, 0.78);
	}

	.album-viewer__bottom {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 3;
		box-sizing: border-box;
		padding: 54px 20px calc(16px + env(safe-area-inset-bottom));
		background: linear-gradient(180deg, rgba(7, 8, 12, 0), rgba(7, 8, 12, 0.86) 34%, #07080c);
	}

	.album-viewer__owner {
		display: block;
		margin-bottom: 7px;
		font-size: 9.5px;
		letter-spacing: 0.4px;
		color: rgba(255, 255, 255, 0.56);
	}

	.album-viewer__caption {
		display: block;
		font-size: 16px;
		font-weight: 600;
		line-height: 1.45;
		color: #ffffff;
		text-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
	}

	.album-viewer__origin {
		display: flex;
		align-items: center;
		gap: 5px;
		width: fit-content;
		margin-top: 7px;
		padding: 3px 9px 3px 7px;
		border: 1px solid rgba(169, 155, 255, 0.34);
		border-radius: 999px;
		background-color: rgba(124, 92, 255, 0.18);
		font-size: 10px;
		line-height: 1.4;
		color: rgba(255, 255, 255, 0.88);
	}

	.album-viewer__origin-glyph {
		font-size: 11px;
		line-height: 1;
		color: #b8aaff;
	}

	.album-viewer__origin-arrow {
		margin-left: 1px;
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		color: rgba(255, 255, 255, 0.7);
	}

	.album-viewer__origin:active {
		background-color: rgba(124, 92, 255, 0.3);
	}

	.album-viewer__related {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-top: 7px;
		padding: 4px 8px;
		border: 1px solid rgba(255, 255, 255, 0.2);
		border-radius: 11px;
		background-color: rgba(255, 255, 255, 0.13);
		font-size: 10px;
		color: #ffffff;
	}

	.album-viewer__meta {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-top: 7px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.62);
	}

	.album-viewer__dot {
		width: 3px;
		height: 3px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.36);
	}

	.album-viewer__actions {
		display: flex;
		align-items: center;
		gap: 9px;
		margin-top: 15px;
	}

	.album-viewer__action {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 38px;
		padding: 0 14px;
		border: 1px solid rgba(255, 255, 255, 0.13);
		border-radius: 19px;
		background-color: rgba(255, 255, 255, 0.1);
		font-size: 11px;
		color: rgba(255, 255, 255, 0.9);
		backdrop-filter: blur(10px);
	}

	.album-viewer__action--active {
		border-color: rgba(255, 107, 129, 0.35);
		background-color: rgba(255, 107, 129, 0.16);
		color: #ff8aa0;
	}

	.album-viewer-menu-mask {
		position: fixed;
		inset: 0;
		z-index: 12000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(4, 7, 12, 0.48);
		animation: album-sheet-mask-in 0.18s ease-out;
	}

	.album-viewer-menu {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 14px calc(10px + env(safe-area-inset-bottom));
		border-radius: 22px 22px 0 0;
		background-color: var(--qq-card);
		animation: album-sheet-up 0.22s cubic-bezier(0.22, 0.8, 0.3, 1);
	}

	.album-viewer-menu__grip,
	.album-photo-info__grip {
		width: 32px;
		height: 4px;
		margin: 2px auto 10px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.album-viewer-menu__head {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-bottom: 14px;
	}

	.album-viewer-menu__thumb {
		width: 42px;
		height: 42px;
		border-radius: 9px;
		flex-shrink: 0;
	}

	.album-viewer-menu__head-info {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
	}

	.album-viewer-menu__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-viewer-menu__caption {
		margin-top: 3px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.album-viewer-menu__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-bg);
		flex-shrink: 0;
	}

	.album-viewer-menu__grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}

	.album-viewer-menu__grid--four {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.album-viewer-menu__action {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		gap: 7px;
		height: 72px;
		border-radius: 12px;
		background-color: var(--qq-bg);
		font-size: 10.5px;
		color: var(--qq-text);
		transition:
			background-color 0.16s ease,
			transform 0.16s ease,
			opacity 0.16s ease;
	}

	.album-viewer-menu__action:active {
		background-color: var(--qq-line);
		transform: scale(0.96);
	}

	.album-viewer-menu__action--done {
		opacity: 0.48;
	}

	.album-viewer-menu__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
	}

	.album-viewer-menu__icon--blue {
		background-color: rgba(18, 183, 245, 0.11);
	}

	.album-viewer-menu__icon--purple {
		background-color: rgba(124, 92, 255, 0.11);
	}

	.album-viewer-menu__glyph {
		font-size: 17px;
		font-weight: 600;
		line-height: 1;
		color: #7c5cff;
	}

	.album-viewer-menu__icon--pink {
		background-color: rgba(255, 107, 129, 0.12);
	}

	.album-viewer-menu__icon--orange {
		background-color: rgba(255, 159, 28, 0.12);
	}

	.album-viewer-menu__icon--green {
		background-color: rgba(24, 180, 123, 0.12);
	}

	.album-viewer-menu__icon--yellow {
		background-color: rgba(242, 165, 26, 0.13);
	}

	.album-viewer-menu__undo {
		display: flex;
		align-items: center;
		gap: 9px;
		margin-top: 8px;
		padding: 8px 10px;
		border: 1px solid rgba(124, 92, 255, 0.16);
		border-radius: 12px;
		background-color: rgba(124, 92, 255, 0.06);
	}

	.album-viewer-menu__undo:active {
		background-color: rgba(124, 92, 255, 0.11);
	}

	.album-viewer-menu__undo-body {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		gap: 2px;
	}

	.album-viewer-menu__undo-title {
		font-size: 11px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--qq-text);
	}

	.album-viewer-menu__undo-sub {
		font-size: 9.5px;
		line-height: 1.35;
		color: var(--qq-text-3);
	}

	.album-viewer-menu__cancel {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 38px;
		margin-top: 8px;
		border-radius: 10px;
		background-color: var(--qq-bg);
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.album-caption-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		width: 100%;
		max-width: 430px;
		transform: translateX(-50%);
		z-index: 12500;
		display: flex;
		align-items: flex-end;
		background-color: rgba(4, 7, 12, 0.55);
		animation: album-sheet-mask-in 0.18s ease-out;
	}

	.album-caption {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 16px calc(10px + env(safe-area-inset-bottom));
		border-radius: 22px 22px 0 0;
		background-color: var(--qq-card);
		animation: album-sheet-up 0.22s cubic-bezier(0.22, 0.8, 0.3, 1);
	}

	.album-caption__grip {
		width: 32px;
		height: 4px;
		margin: 2px auto 10px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.album-caption__head {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-bottom: 6px;
	}

	.album-caption__thumb {
		width: 42px;
		height: 42px;
		border-radius: 9px;
		flex-shrink: 0;
	}

	.album-caption__head-info {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
	}

	.album-caption__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-caption__sub {
		margin-top: 3px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.album-caption__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-bg);
		flex-shrink: 0;
	}

	.album-caption__field {
		margin-top: 8px;
		padding: 6px 12px;
		border-radius: 13px;
		background-color: var(--qq-card-2);
	}

	.album-caption__input {
		width: 100%;
		height: 38px;
		font-size: 13px;
		color: var(--qq-text);
	}

	.album-caption__foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 10px;
	}

	.album-caption__count {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.album-caption__save {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 66px;
		height: 34px;
		border-radius: 17px;
		background-color: #12b7f5;
		font-size: 12px;
		font-weight: 600;
		color: #fff;
		transition:
			opacity 0.16s ease,
			transform 0.16s ease;
	}

	.album-caption__save:active {
		transform: scale(0.96);
	}

	.album-caption__save--disabled {
		opacity: 0.4;
	}

	.album-share-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		width: 100%;
		max-width: 430px;
		transform: translateX(-50%);
		z-index: 12000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(4, 7, 12, 0.55);
		animation: album-sheet-mask-in 0.18s ease-out;
	}

	.album-share {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-height: 82vh;
		box-sizing: border-box;
		padding: 8px 16px calc(10px + env(safe-area-inset-bottom));
		border-radius: 22px 22px 0 0;
		background-color: var(--qq-card);
		animation: album-sheet-up 0.22s cubic-bezier(0.22, 0.8, 0.3, 1);
	}

	.album-share__grip {
		width: 32px;
		height: 4px;
		margin: 2px auto 10px;
		border-radius: 2px;
		background-color: var(--qq-line);
		align-self: center;
	}

	.album-share__head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
	}

	.album-share__head-info {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 3px;
	}

	.album-share__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-share__sub {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.album-share__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background-color: var(--qq-bg);
		flex-shrink: 0;
	}

	.album-share__photo {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 12px;
		padding: 9px 10px;
		border: 1px solid var(--qq-line);
		border-radius: 14px;
		background-color: var(--qq-bg);
	}

	.album-share__thumb {
		width: 44px;
		height: 44px;
		border-radius: 9px;
		flex-shrink: 0;
	}

	.album-share__photo-info {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		gap: 3px;
	}

	.album-share__caption {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-share__album {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.album-share__tag {
		padding: 2px 6px;
		border-radius: 4px;
		background-color: var(--qq-blue-light);
		font-size: 9px;
		font-weight: 600;
		color: #12b7f5;
		flex-shrink: 0;
	}

	.album-share__search {
		display: flex;
		align-items: center;
		gap: 7px;
		height: 34px;
		box-sizing: border-box;
		margin-top: 10px;
		padding: 0 11px;
		border-radius: 17px;
		background-color: var(--qq-bg);
	}

	.album-share__input {
		flex: 1;
		height: 34px;
		font-size: 11.5px;
		color: var(--qq-text);
	}

	.album-share__placeholder {
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.album-share__clear {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background-color: var(--qq-text-4);
		opacity: 0.7;
	}

	.album-share__tip {
		display: block;
		padding: 9px 2px 4px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.album-share__list {
		max-height: 42vh;
		margin: 0 -4px;
		padding: 0 4px;
		box-sizing: border-box;
	}

	.album-share__row {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 6px;
		border-bottom: 1px solid var(--qq-line);
		border-radius: 10px;
	}

	.album-share__row--selected {
		border-bottom-color: transparent;
		background-color: var(--qq-blue-light);
	}

	.album-share__row:last-child {
		border-bottom: none;
	}

	.album-share__row-main {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		gap: 2px;
	}

	.album-share__row-name {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 13px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.album-share__row-meta {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.album-share__check {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 25px;
		height: 25px;
		box-sizing: border-box;
		border: 1.5px solid var(--qq-line-strong);
		border-radius: 50%;
		flex-shrink: 0;
	}

	.album-share__check--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.album-share__foot {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 8px;
		padding-top: 10px;
		border-top: 1px solid var(--qq-line);
		flex-shrink: 0;
	}

	.album-share__foot-info {
		min-width: 0;
		flex: 1;
	}

	.album-share__foot-count {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-share__foot-hint {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.album-share__foot-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 92px;
		height: 38px;
		border-radius: 19px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
		font-size: 13.5px;
		font-weight: 600;
		color: #ffffff;
		flex-shrink: 0;
	}

	.album-share__foot-btn--disabled {
		opacity: 0.42;
	}

	.album-share__empty {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 92px;
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.album-photo-info-mask {
		position: fixed;
		inset: 0;
		z-index: 12000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(4, 7, 12, 0.55);
		animation: album-sheet-mask-in 0.18s ease-out;
	}

	.album-photo-info {
		width: 100%;
		max-height: 86vh;
		box-sizing: border-box;
		overflow-y: auto;
		-webkit-overflow-scrolling: touch;
		padding: 8px 16px calc(14px + env(safe-area-inset-bottom));
		border-radius: 22px 22px 0 0;
		background-color: var(--qq-card);
		animation: album-sheet-up 0.22s cubic-bezier(0.22, 0.8, 0.3, 1);
	}

	.album-photo-info__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1px 0 12px;
	}

	.album-photo-info__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-photo-info__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background-color: var(--qq-bg);
	}

	.album-photo-info__summary {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px;
		border: 1px solid var(--qq-line);
		border-radius: 14px;
		background-color: var(--qq-bg);
	}

	.album-photo-info__thumb {
		width: 62px;
		height: 62px;
		border-radius: 10px;
		flex-shrink: 0;
	}

	.album-photo-info__summary-info {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
	}

	.album-photo-info__album {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.album-photo-info__caption {
		margin-top: 4px;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--qq-text);
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}

	.album-photo-info__seq {
		margin-top: 4px;
		font-size: 9px;
		color: var(--qq-text-4);
	}

	.album-photo-info__grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1px;
		margin-top: 12px;
		overflow: hidden;
		border-radius: 12px;
		background-color: var(--qq-line);
	}

	.album-photo-info__cell {
		display: flex;
		min-height: 52px;
		box-sizing: border-box;
		flex-direction: column;
		gap: 3px;
		padding: 9px 10px;
		background-color: var(--qq-card);
	}

	.album-photo-info__cell--full {
		grid-column: 1 / -1;
	}

	.album-photo-info__cell--link {
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.album-photo-info__cell--link:active {
		background-color: var(--qq-card-2);
	}

	.album-photo-info__link {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.album-photo-info__link-arrow {
		flex: none;
		font-size: 14px;
		line-height: 1;
		color: rgba(124, 92, 255, 0.8);
	}

	.album-photo-info__label {
		font-size: 9px;
		color: var(--qq-text-4);
	}

	.album-photo-info__value {
		font-size: 11px;
		line-height: 1.35;
		color: var(--qq-text);
		word-break: break-all;
	}

	.album-photo-info__note {
		margin-top: 10px;
		padding: 0 2px;
		font-size: 9.5px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.album-photo-info__note--origin {
		margin-top: 2px;
	}

	@keyframes album-sheet-mask-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes album-sheet-up {
		from {
			opacity: 0;
			transform: translateY(18px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.album-confirm-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12600;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		max-width: 430px;
		padding: 0 24px;
		box-sizing: border-box;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.album-confirm {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 304px;
		box-sizing: border-box;
		padding: 24px 20px 18px;
		border-radius: 18px;
		background-color: var(--qq-card);
		text-align: center;
	}

	.album-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.album-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.album-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.album-confirm__btn--danger {
		background-color: #fa5151;
	}

	.album-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.album-confirm__btn-text--danger {
		color: #ffffff;
	}

	.album-comment-mask {
		position: fixed;
		inset: 0;
		z-index: 12000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(12, 18, 20, 0.5);
	}

	.album-comment-sheet {
		display: flex;
		flex-direction: column;
		width: 100%;
		box-sizing: border-box;
		max-height: 74vh;
		padding: 8px 16px calc(12px + env(safe-area-inset-bottom));
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
	}

	.album-comment__grip {
		width: 34px;
		height: 4px;
		margin: 0 auto 9px;
		border-radius: 2px;
		background-color: var(--qq-line-strong);
		opacity: 0.55;
	}

	.album-comment__head {
		display: flex;
		align-items: flex-start;
		gap: 9px;
	}

	.album-comment__thumb {
		width: 42px;
		height: 42px;
		border-radius: 8px;
		flex-shrink: 0;
	}

	.album-comment__head-info {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		gap: 2px;
	}

	.album-comment__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-comment__caption {
		overflow: hidden;
		font-size: 10.5px;
		color: var(--qq-text-3);
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.album-comment__meta {
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.album-comment__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
		flex-shrink: 0;
	}

	.album-comment__list {
		height: 236px;
		margin-top: 8px;
		border-top: 1px solid var(--qq-line);
		border-bottom: 1px solid var(--qq-line);
	}

	.album-comment__empty {
		padding: 48px 0;
		text-align: center;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.album-comment__row {
		display: flex;
		gap: 8px;
		padding: 9px 0;
	}

	.album-comment__row:not(:last-child) {
		border-bottom: 1px solid var(--qq-line);
	}

	.album-comment__body {
		flex: 1;
		min-width: 0;
	}

	.album-comment__body-head {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.album-comment__name {
		font-size: 10.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.album-comment__time {
		font-size: 9px;
		color: var(--qq-text-4);
	}

	.album-comment__content {
		display: block;
		margin-top: 3px;
		font-size: 11.5px;
		line-height: 1.55;
		color: var(--qq-text);
		word-break: break-word;
	}

	.album-comment__delete {
		display: inline-block;
		margin-top: 3px;
		font-size: 9px;
		color: #fa5151;
	}

	.album-comment__compose {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-top: 10px;
	}

	.album-comment__input {
		flex: 1;
		height: 36px;
		padding: 0 12px;
		border-radius: 18px;
		background-color: var(--qq-card-2);
		font-size: 11.5px;
		color: var(--qq-text);
	}

	.album-comment__send {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 36px;
		padding: 0 14px;
		border-radius: 18px;
		background-color: var(--qq-card-2);
		font-size: 11.5px;
		font-weight: 600;
		color: var(--qq-text-4);
		flex-shrink: 0;
	}

	.album-comment__send--active {
		background: linear-gradient(135deg, #7c5cff, #ff7a9c);
		color: #ffffff;
	}

	.album-picker-mask {
		position: fixed;
		inset: 0;
		z-index: 12000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(12, 18, 20, 0.5);
	}

	.album-picker {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
	}

	.album-picker__grip {
		width: 34px;
		height: 4px;
		margin: 0 auto 9px;
		border-radius: 2px;
		background-color: var(--qq-line-strong);
		opacity: 0.55;
	}

	.album-picker__head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
	}

	.album-picker__title {
		display: block;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-picker__sub {
		display: block;
		margin-top: 4px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.album-picker__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.album-picker__scroll {
		max-height: 290px;
		margin-top: 10px;
	}

	.album-picker__grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 5px;
	}

	.album-option {
		position: relative;
		overflow: hidden;
		aspect-ratio: 1;
		border-radius: 7px;
		border: 1.5px solid transparent;
		box-sizing: border-box;
	}

	.album-option--active {
		border-color: #12b7f5;
	}

	.album-option__image {
		width: 100%;
		height: 100%;
		display: block;
	}

	.album-option__shade {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(10, 14, 22, 0) 45%, rgba(10, 14, 22, 0.62) 100%);
	}

	.album-option__tag {
		position: absolute;
		left: 6px;
		bottom: 5px;
		font-size: 9px;
		color: rgba(255, 255, 255, 0.9);
	}

	.album-option__check {
		position: absolute;
		right: 5px;
		top: 5px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background-color: #12b7f5;
	}

	.album-picker__button {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 42px;
		margin-top: 12px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text-3);
	}

	.album-picker__button--active {
		background: linear-gradient(135deg, #7c5cff, #ff7a9c);
		color: #ffffff;
	}

	.album-sort {
		max-width: 430px;
		margin: 0 auto;
	}

	.album-sort__scroll {
		max-height: 330px;
		margin-top: 10px;
	}

	.album-sort__row {
		display: flex;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		margin-bottom: 7px;
		padding: 7px 8px;
		border: 1px solid transparent;
		border-radius: 11px;
		background-color: var(--qq-card-2);
		cursor: grab;
		user-select: none;
		transition: opacity 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
	}

	.album-sort__row--dragging {
		opacity: 0.48;
		cursor: grabbing;
	}

	.album-sort__row--over {
		border-color: rgba(18, 183, 245, 0.5);
		background-color: rgba(18, 183, 245, 0.08);
	}

	.album-sort__grip {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 14px;
		cursor: grab;
	}

	.album-sort__thumb {
		position: relative;
		overflow: hidden;
		flex-shrink: 0;
		width: 46px;
		height: 46px;
		border-radius: 8px;
		background-color: var(--qq-bg);
	}

	.album-sort__image {
		display: block;
		width: 100%;
		height: 100%;
	}

	.album-sort__cover {
		position: absolute;
		left: 3px;
		bottom: 3px;
		padding: 1px 3px;
		border-radius: 4px;
		background-color: rgba(18, 183, 245, 0.84);
		font-size: 8px;
		color: #ffffff;
	}

	.album-sort__info {
		flex: 1;
		min-width: 0;
	}

	.album-sort__caption {
		display: block;
		overflow: hidden;
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.album-sort__meta {
		display: block;
		margin-top: 3px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.album-sort__actions {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		gap: 4px;
	}

	.album-sort__arrow {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 22px;
		border-radius: 7px;
		background-color: var(--qq-card);
	}

	.album-sort__arrow--disabled {
		opacity: 0.3;
	}

	.album-sort__footer {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 11px;
	}

	.album-sort__cancel {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 0.9;
		height: 42px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text-3);
	}

	.album-sort__save {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 1.35;
		height: 42px;
		border-radius: 12px;
		background: linear-gradient(135deg, #12b7f5, #7c5cff);
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.album-sort__save--disabled {
		background: var(--qq-card-2);
		color: var(--qq-text-4);
	}

	.album-move {
		max-width: 430px;
		margin: 0 auto;
	}

	.album-move__notice {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin: 10px 16px 0;
		padding: 9px 11px;
		border-radius: 9px;
		background-color: rgba(242, 165, 26, 0.1);
		border: 1px solid rgba(242, 165, 26, 0.16);
	}

	.album-move__notice-title {
		font-size: 10.5px;
		font-weight: 600;
		color: #b87a12;
	}

	.album-move__notice-line {
		font-size: 9.5px;
		line-height: 1.5;
		color: var(--qq-text-2);
	}

	.album-move__scroll {
		max-height: 300px;
		margin-top: 10px;
	}

	.album-move__row {
		display: flex;
		align-items: center;
		gap: 10px;
		box-sizing: border-box;
		margin-bottom: 7px;
		padding: 8px 9px;
		border: 1px solid transparent;
		border-radius: 11px;
		background-color: var(--qq-card-2);
	}

	.album-move__row--active {
		border-color: rgba(18, 183, 245, 0.4);
		background-color: rgba(18, 183, 245, 0.08);
	}

	.album-move__cover {
		display: block;
		flex-shrink: 0;
		width: 42px;
		height: 42px;
		border-radius: 8px;
		background-color: var(--qq-bg);
	}

	.album-move__cover--empty {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.album-move__info {
		flex: 1;
		min-width: 0;
	}

	.album-move__name {
		display: block;
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-move__meta {
		display: block;
		margin-top: 3px;
		overflow: hidden;
		font-size: 9.5px;
		color: var(--qq-text-4);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.album-move__radio {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 20px;
		height: 20px;
		box-sizing: border-box;
		border: 1px solid var(--qq-line-strong);
		border-radius: 50%;
		background-color: var(--qq-card);
	}

	.album-move__radio--active {
		border-color: var(--qq-blue);
		background-color: var(--qq-blue);
	}

	.album-move__empty {
		padding: 26px 12px 20px;
		text-align: center;
	}

	.album-move__empty-title {
		display: block;
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-move__empty-sub {
		display: block;
		margin-top: 5px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.album-missing {
		padding-top: 70px;
	}

	@media (max-width: 375px) {
		.album-detail-hero__name {
			font-size: 21px;
		}

		.album-picker__scroll {
			max-height: 250px;
		}

		.album-move__scroll {
			max-height: 240px;
		}

		.album-sort__scroll {
			max-height: 285px;
		}

		.album-sort__thumb {
			width: 42px;
			height: 42px;
		}

		.album-batch-bar {
			padding-right: 12px;
			padding-left: 12px;
		}

		.album-batch-bar__actions {
			gap: 6px;
		}

		.album-batch-bar__btn {
			padding: 0 10px;
			font-size: 10px;
		}

		.album-comment__list {
			height: 210px;
		}
	}
</style>
