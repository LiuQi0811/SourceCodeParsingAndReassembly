<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
	import {
		createZoneAlbum,
		deleteZoneAlbum,
		qqStore,
		undoZonePhotoMove,
		updateZoneAlbumInfo,
		zoneAlbumCover,
		zoneAlbumById,
		zoneAlbumPhotoCount,
		zoneAlbumsOf,
		zonePhotoMoveUndoOverview,
	} from '@/qq/store'
	import { goDynamicByAlbumReferences, goZoneAlbum } from '@/qq/router'
	import { LIST_RESTORE_MS } from '@/qq/feedback'
	import type { QQZoneAlbum, QQZonePhoto } from '@/qq/types'

	const ownerId = 'me'
	const albums = computed(() => zoneAlbumsOf(ownerId))
	const totalPhotos = computed(() => zoneAlbumPhotoCount(ownerId))
	const lastMoveUndo = ref<{
		count: number
		fromAlbumId: string
		toAlbumId: string
		fromName: string
		toName: string
		photos: { id: string; url: string }[]
		remaining: number
	} | null>(null)
	const recentListUndo = ref<{
		count: number
		fromName: string
		photos: { id: string; url: string }[]
	} | null>(null)
	const recentRestoredAlbum = ref<{
		albumId: string
		count: number
		photoIds: string[]
		photos: { id: string; url: string }[]
	} | null>(null)
	let restoredTimer: ReturnType<typeof setTimeout> | null = null
	let listUndoTimer: ReturnType<typeof setTimeout> | null = null

	const deleteTarget = ref<QQZoneAlbum | null>(null)
	const actionOpen = ref(false)
	const actionAlbum = ref<QQZoneAlbum | null>(null)
	const deleteContent = ref('')

	function closeDeleteConfirm() {
		deleteTarget.value = null
		deleteContent.value = ''
	}

	function refreshLastMoveUndo() {
		lastMoveUndo.value = zonePhotoMoveUndoOverview(ownerId)
	}

	function clearRestoredAlbum() {
		if (restoredTimer) clearTimeout(restoredTimer)
		restoredTimer = null
		recentRestoredAlbum.value = null
	}

	function photosInAlbum(albumId: string, photoIds: string[]) {
		const album = zoneAlbumById(ownerId, albumId)
		return photoIds
			.map((id) => album?.photos.find((photo) => photo.id === id))
			.filter((photo): photo is QQZonePhoto => !!photo)
			.map((photo) => ({ id: photo.id, url: photo.url }))
	}

	function highlightRestoredAlbum(albumId: string, count: number, photoIds: string[]) {
		clearRestoredAlbum()
		recentRestoredAlbum.value = {
			albumId,
			count,
			photoIds,
			photos: photosInAlbum(albumId, photoIds),
		}
		restoredTimer = setTimeout(() => {
			recentRestoredAlbum.value = null
			restoredTimer = null
		}, LIST_RESTORE_MS)
	}

	function clearRecentListUndo() {
		if (listUndoTimer) clearTimeout(listUndoTimer)
		listUndoTimer = null
		recentListUndo.value = null
	}

	function showRecentListUndo(
		count: number,
		fromName: string,
		albumId: string,
		photoIds: string[]
	) {
		clearRecentListUndo()
		recentListUndo.value = {
			count,
			fromName,
			photos: photosInAlbum(albumId, photoIds),
		}
		listUndoTimer = setTimeout(() => {
			recentListUndo.value = null
			listUndoTimer = null
		}, LIST_RESTORE_MS)
	}

	function openAlbum(album: QQZoneAlbum) {
		const restoredIds =
			recentRestoredAlbum.value?.albumId === album.id ? [...recentRestoredAlbum.value.photoIds] : []
		goZoneAlbum(album.id, ownerId, '', restoredIds)
	}

	function openReceivedAlbum(album: QQZoneAlbum) {
		// 点「刚移入」标记时直接进入目标相册的刚移入筛选；记录失效则按普通相册打开
		const undo = lastMoveUndo.value
		if (!undo || undo.toAlbumId !== album.id) {
			openAlbum(album)
			return
		}
		goZoneAlbum(album.id, ownerId, '', [], true)
	}

	function openSentAlbum(album: QQZoneAlbum) {
		// 点「已移出」标记时跳到目标相册的刚移入筛选；记录失效则按普通相册打开
		const undo = lastMoveUndo.value
		if (!undo || undo.fromAlbumId !== album.id) {
			openAlbum(album)
			return
		}
		goZoneAlbum(undo.toAlbumId, ownerId, '', [], true)
	}

	function openMoveBanner() {
		// 横幅本身就是入口：进行中看目标刚移入，完成态看来源恢复照片
		const undo = lastMoveUndo.value
		if (undo) {
			goZoneAlbum(undo.toAlbumId, ownerId, '', [], true)
			return
		}
		const restored = recentRestoredAlbum.value
		if (restored) {
			goZoneAlbum(restored.albumId, ownerId, '', [...restored.photoIds])
		}
	}

	function openMovePhoto(photoId: string) {
		// 点横幅缩略图直接落到目标相册并打开这张照片；记录失效则回到横幅默认入口
		const undo = lastMoveUndo.value
		if (!undo || !undo.photos.some((photo) => photo.id === photoId)) {
			openMoveBanner()
			return
		}
		goZoneAlbum(undo.toAlbumId, ownerId, photoId, [], true)
	}

	function openRestoredPhoto(photoId: string) {
		// 点完成横幅缩略图落到来源相册，打开这张刚恢复的照片并继续高亮本次恢复范围
		const restored = recentRestoredAlbum.value
		if (!restored || !restored.photos.some((photo) => photo.id === photoId)) {
			openMoveBanner()
			return
		}
		goZoneAlbum(restored.albumId, ownerId, photoId, [...restored.photoIds])
	}

	onLoad(() => refreshLastMoveUndo())
	onShow(() => refreshLastMoveUndo())
	onUnload(() => {
		clearRestoredAlbum()
		clearRecentListUndo()
	})

	function applyListUndo() {
		const result = undoZonePhotoMove()
		refreshLastMoveUndo()
		if (!result) {
			uni.showToast({ title: '移动记录已失效，无法撤销', icon: 'none' })
			return
		}
		highlightRestoredAlbum(result.fromAlbumId, result.restored, result.photoIds)
		showRecentListUndo(result.restored, result.fromName, result.fromAlbumId, result.photoIds)
		uni.showToast({
			title: `已撤销，${result.restored} 张照片回到「${result.fromName}」`,
			icon: 'none',
		})
	}

	const albumMomentCounts = computed<Record<string, number>>(() => {
		const counts: Record<string, number> = {}
		albums.value.forEach((album) => {
			const photoUrls = new Set(album.photos.map((photo) => photo.url))
			counts[album.id] = qqStore.moments.filter(
				(moment) =>
					moment.userId === ownerId &&
					(moment.albumId === album.id ||
						(photoUrls.size > 0 && moment.images.some((url) => photoUrls.has(url)))) &&
					(moment.userId === 'me' || moment.visibility !== 'self')
			).length
		})
		return counts
	})

	const sheetOpen = ref(false)
	const sheetMode = ref<'create' | 'edit'>('create')
	const editingId = ref('')
	const nameInput = ref('')
	const descInput = ref('')

	const editingAlbum = computed(() => albums.value.find((album) => album.id === editingId.value))
	const sheetTitle = computed(() => (sheetMode.value === 'create' ? '新建相册' : '编辑相册信息'))
	const sheetTip = computed(() =>
		sheetMode.value === 'create'
			? '创建后会进入相册，可以继续添加演示照片'
			: '名称最多 12 个字，描述最多 30 个字；照片和封面都不会受影响'
	)
	const canSubmit = computed(() => {
		const name = nameInput.value.trim()
		if (!name) return false
		if (sheetMode.value === 'create') return true
		const album = editingAlbum.value
		if (!album) return false
		return name !== album.name || descInput.value.trim() !== album.description
	})

	function openAlbumMoments(album: QQZoneAlbum) {
		if (!albumMomentCounts.value[album.id]) {
			goZoneAlbum(album.id)
			return
		}
		goDynamicByAlbumReferences(album.id, ownerId)
	}

	function closeSheet() {
		sheetOpen.value = false
		nameInput.value = ''
		descInput.value = ''
		editingId.value = ''
	}

	function openCreate() {
		sheetMode.value = 'create'
		editingId.value = ''
		nameInput.value = ''
		descInput.value = ''
		sheetOpen.value = true
	}

	function openEdit(album: QQZoneAlbum) {
		sheetMode.value = 'edit'
		editingId.value = album.id
		nameInput.value = album.name
		descInput.value = album.description
		sheetOpen.value = true
	}

	function submitSheet() {
		if (!nameInput.value.trim()) {
			uni.showToast({ title: '请输入相册名称', icon: 'none' })
			return
		}
		if (!canSubmit.value) {
			uni.showToast({ title: '名称和描述还没有变化', icon: 'none' })
			return
		}
		const name = nameInput.value.trim()
		if (sheetMode.value === 'create') {
			const album = createZoneAlbum(ownerId, name, descInput.value)
			if (!album) {
				uni.showToast({ title: '名称不能为空或重复', icon: 'none' })
				return
			}
			closeSheet()
			uni.showToast({ title: '相册已创建', icon: 'none' })
			setTimeout(() => goZoneAlbum(album.id), 350)
			return
		}
		if (!updateZoneAlbumInfo(ownerId, editingId.value, name, descInput.value)) {
			uni.showToast({ title: '名称不能为空或重复', icon: 'none' })
			return
		}
		refreshLastMoveUndo()
		closeSheet()
		uni.showToast({ title: '相册信息已更新', icon: 'none' })
	}

	function onMore(album: QQZoneAlbum) {
		actionAlbum.value = album
		actionOpen.value = true
	}

	function onActionSelect(key: string) {
		const album = actionAlbum.value
		actionOpen.value = false
		actionAlbum.value = null
		if (!album) return
		if (key === 'edit') openEdit(album)
		if (key === 'open') goZoneAlbum(album.id)
		if (key === 'delete') confirmDelete(album)
	}

	function albumRelatedMomentCount(album: QQZoneAlbum) {
		return qqStore.moments.filter(
			(moment) =>
				moment.userId === ownerId &&
				moment.albumId === album.id &&
				(moment.userId === 'me' || moment.visibility !== 'self')
		).length
	}

	function albumOtherPhotoReferencedMomentCount(album: QQZoneAlbum) {
		const photoUrls = new Set(album.photos.map((photo) => photo.url))
		if (!photoUrls.size) return 0
		return qqStore.moments.filter(
			(moment) =>
				moment.userId === ownerId &&
				moment.albumId !== album.id &&
				(moment.userId === 'me' || moment.visibility !== 'self') &&
				moment.images.some((url) => photoUrls.has(url))
		).length
	}

	function confirmDelete(album: QQZoneAlbum) {
		const relatedCount = albumRelatedMomentCount(album)
		const otherReferencedCount = albumOtherPhotoReferencedMomentCount(album)
		const base = `确定删除「${album.name}」吗？相册里的 ${album.photos.length} 张照片会一起移除。`
		let content = base
		if (relatedCount && otherReferencedCount) {
			content = `${base} 有 ${relatedCount} 条说说以相册为来源，另有 ${otherReferencedCount} 条说说引用了其中的照片。删除后来源标记和照片墙的相关入口都会失效，说说正文与图片仍会保留。`
		} else if (relatedCount) {
			content = `${base} 有 ${relatedCount} 条说说以这本相册为来源，删除后来源会标记失效，说说正文和图片仍会保留。`
		} else if (otherReferencedCount) {
			content = `${base} 有 ${otherReferencedCount} 条说说引用了其中的照片。删除后照片墙的相关入口会失效，说说正文与图片仍会保留。`
		}
		deleteTarget.value = album
		deleteContent.value = content
	}

	function doDeleteAlbum() {
		const album = deleteTarget.value
		if (!album) return
		closeDeleteConfirm()
		if (deleteZoneAlbum(ownerId, album.id)) {
			refreshLastMoveUndo()
			uni.showToast({ title: '相册已删除', icon: 'none' })
		}
	}

	/** 供模板判断空封面 */
	function albumCover(album: QQZoneAlbum) {
		return zoneAlbumCover(album)
	}
</script>

<template>
	<view class="qq-page albums-page">
		<qq-navbar title="我的相册">
			<template #right>
				<view class="albums-add" @tap="openCreate">
					<tn-icon name="add" size="19px" color="tn-grey-dark" />
				</view>
			</template>
		</qq-navbar>

		<view class="albums-hero">
			<view class="albums-hero__eyebrow">QQ 空间 · 相册</view>
			<text class="albums-hero__title">把生活收进相册</text>
			<text class="albums-hero__desc">照片会保存在当前浏览器，刷新后继续留在这里。</text>
			<view class="albums-hero__stats">
				<view class="albums-hero__stat">
					<text class="albums-hero__value">{{ albums.length }}</text>
					<text class="albums-hero__label">个相册</text>
				</view>
				<view class="albums-hero__line" />
				<view class="albums-hero__stat">
					<text class="albums-hero__value">{{ totalPhotos }}</text>
					<text class="albums-hero__label">张照片</text>
				</view>
			</view>
		</view>

		<view v-if="lastMoveUndo" class="albums-undo" @tap="openMoveBanner">
			<view v-if="lastMoveUndo.photos.length" class="albums-undo__thumbs">
				<image
					v-for="photo in lastMoveUndo.photos.slice(0, 3)"
					:key="photo.id"
					class="albums-undo__thumb"
					:src="photo.url"
					mode="aspectFill"
					@tap.stop="openMovePhoto(photo.id)"
				/>
			</view>
			<view v-else class="albums-undo__icon">
				<text class="albums-undo__glyph">↺</text>
			</view>
			<view class="albums-undo__body">
				<text class="albums-undo__title">最近一次移动 · {{ lastMoveUndo.count }} 张</text>
				<text class="albums-undo__desc">
					「{{ lastMoveUndo.fromName }}」→「{{ lastMoveUndo.toName }}」{{ lastMoveUndo.remaining > 1 ? ` · 共 ${lastMoveUndo.remaining} 步可撤销` : '' }}
				</text>
			</view>
			<view class="albums-undo__action" @tap.stop="applyListUndo">撤销</view>
			<text class="albums-undo__chev">›</text>
		</view>

		<view v-else-if="recentListUndo" class="albums-undo albums-undo--done" @tap="openMoveBanner">
			<view v-if="recentListUndo.photos.length" class="albums-undo__thumbs">
				<image
					v-for="photo in recentListUndo.photos.slice(0, 3)"
					:key="photo.id"
					class="albums-undo__thumb albums-undo__thumb--done"
					:src="photo.url"
					mode="aspectFill"
					@tap.stop="openRestoredPhoto(photo.id)"
				/>
			</view>
			<view v-else class="albums-undo__icon">
				<text class="albums-undo__glyph">✓</text>
			</view>
			<view class="albums-undo__body">
				<text class="albums-undo__title">
					已撤销 · {{ recentListUndo.count }} 张已回到「{{ recentListUndo.fromName }}」
				</text>
				<text class="albums-undo__desc">来源相册卡已点亮，可点开查看恢复照片</text>
			</view>
			<text class="albums-undo__chev albums-undo__chev--done">›</text>
		</view>

		<view class="albums-section">
			<view class="albums-section__head">
				<text class="albums-section__title">全部相册</text>
				<text class="albums-section__count">{{ albums.length }} 个</text>
			</view>

			<view v-if="albums.length" class="albums-grid">
				<view
					v-for="album in albums"
					:key="album.id"
					class="album-card"
					:class="{
						'album-card--restored': recentRestoredAlbum?.albumId === album.id,
						'album-card--received': lastMoveUndo?.toAlbumId === album.id,
						'album-card--sent': lastMoveUndo?.fromAlbumId === album.id,
					}"
					@tap="openAlbum(album)"
				>
					<view class="album-card__cover">
						<image
							v-if="albumCover(album)"
							class="album-card__image"
							:src="albumCover(album)"
							mode="aspectFill"
						/>
						<view v-else class="album-card__placeholder">
							<tn-icon name="image" size="27px" color="rgba(255,255,255,0.68)" />
							<text>空相册</text>
						</view>
						<view class="album-card__shade" />
						<view
							v-if="recentRestoredAlbum?.albumId === album.id"
							class="album-card__restored"
						>
							✓ {{ recentRestoredAlbum.count }} 张已恢复
						</view>
						<view
							v-if="lastMoveUndo?.fromAlbumId === album.id"
							class="album-card__sent"
							@tap.stop="openSentAlbum(album)"
						>
							→ {{ lastMoveUndo.count }} 张已移出 ›
						</view>
						<view
							v-if="lastMoveUndo?.toAlbumId === album.id"
							class="album-card__received"
							@tap.stop="openReceivedAlbum(album)"
						>
							↑ {{ lastMoveUndo.count }} 张刚移入 ›
						</view>
						<view class="album-card__badges">
							<view class="album-card__badge">{{ album.photos.length }} 张</view>
							<view
								v-if="albumMomentCounts[album.id]"
								class="album-card__badge album-card__badge--moments"
								@tap.stop="openAlbumMoments(album)"
							>
								{{ albumMomentCounts[album.id] }} 说说
							</view>
						</view>
						<view class="album-card__more" @tap.stop="onMore(album)">
							<tn-icon name="more-horizontal" size="15px" color="#FFFFFF" />
						</view>
						<view class="album-card__meta">
							<text class="album-card__name">{{ album.name }}</text>
							<text class="album-card__desc">{{ album.description || '还没有写描述' }}</text>
						</view>
					</view>
				</view>
			</view>

			<view v-else class="albums-empty">
				<qq-empty
					icon="image"
					title="还没有相册"
					sub="新建一个相册，把想留下的照片放进去"
					action-text="新建相册"
					@action="openCreate"
				/>
			</view>
		</view>

		<view class="albums-footer">相册按空间主人保存，好友空间仅可浏览</view>

		<!-- 新建 / 重命名面板 -->
		<view v-if="sheetOpen" class="album-mask" @tap="closeSheet">
			<view class="album-sheet" @tap.stop>
				<view class="album-sheet__grip" />
				<view class="album-sheet__head">
					<text class="album-sheet__title">{{ sheetTitle }}</text>
					<view class="album-sheet__close" @tap="closeSheet">
						<tn-icon name="close" size="15px" color="tn-grey" />
					</view>
				</view>

				<view class="album-sheet__input-box">
					<input
						v-model="nameInput"
						class="album-sheet__input"
						maxlength="12"
						placeholder="给相册起个名字"
						placeholder-class="album-sheet__placeholder"
						confirm-type="done"
						@confirm="submitSheet"
					/>
					<text class="album-sheet__length">{{ nameInput.length }}/12</text>
				</view>

				<view class="album-sheet__input-box album-sheet__desc-box">
					<input
						v-model="descInput"
						class="album-sheet__input"
						maxlength="30"
						placeholder="写一句描述（可选）"
						placeholder-class="album-sheet__placeholder"
						confirm-type="done"
						@confirm="submitSheet"
					/>
					<text class="album-sheet__length">{{ descInput.length }}/30</text>
				</view>

				<view
					class="album-sheet__button"
					:class="{ 'album-sheet__button--active': canSubmit }"
					@tap="submitSheet"
				>
					{{ sheetMode === 'create' ? '创建相册' : '保存修改' }}
				</view>
				<text class="album-sheet__tip">{{ sheetTip }}</text>
			</view>
		</view>
		<qq-action-menu
			:visible="actionOpen"
			:title="actionAlbum ? actionAlbum.name : ''"
			:description="actionAlbum ? '点按管理这本相册' : ''"
			:items="[
				{ key: 'edit', label: '编辑信息', sub: '修改相册名称和描述' },
				{ key: 'open', label: '打开相册', sub: '查看照片、评论和分享入口' },
				{ key: 'delete', label: '删除相册', sub: '关联说说与照片引用会同步处理', danger: true },
			]"
			@close="actionOpen = false"
			@select="onActionSelect"
		/>
		<!-- 删除相册确认：页面内面板，避免系统弹窗残留在列表页 -->
		<view v-if="deleteTarget" class="album-confirm-mask" @tap="closeDeleteConfirm">
			<view class="album-confirm" @tap.stop>
				<text class="album-confirm__title">删除相册</text>
				<text class="album-confirm__sub">{{ deleteContent }}</text>
				<view class="album-confirm__btns">
					<view class="album-confirm__btn" @tap="closeDeleteConfirm">
						<text class="album-confirm__btn-text">取消</text>
					</view>
					<view class="album-confirm__btn album-confirm__btn--danger" @tap="doDeleteAlbum">
						<text class="album-confirm__btn-text album-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.albums-page {
		min-height: 100vh;
		padding-bottom: 28px;
		background-color: var(--qq-bg);
	}

	.albums-add {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.albums-hero {
		margin: 12px 12px 0;
		padding: 18px 16px 15px;
		border-radius: 16px;
		background: linear-gradient(145deg, #7c5cff 0%, #ff7a9c 100%);
		box-shadow: 0 8px 22px rgba(124, 92, 255, 0.23);
	}

	.albums-hero__eyebrow {
		font-size: 9.5px;
		letter-spacing: 1px;
		color: rgba(255, 255, 255, 0.62);
	}

	.albums-hero__title {
		display: block;
		margin-top: 6px;
		font-size: 20px;
		font-weight: 700;
		color: #ffffff;
	}

	.albums-hero__desc {
		display: block;
		margin-top: 7px;
		font-size: 10.5px;
		line-height: 1.6;
		color: rgba(255, 255, 255, 0.75);
	}

	.albums-hero__stats {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 16px;
	}

	.albums-hero__stat {
		display: flex;
		align-items: baseline;
		gap: 4px;
	}

	.albums-hero__value {
		font-size: 23px;
		font-weight: 700;
		line-height: 1;
		color: #ffffff;
	}

	.albums-hero__label {
		font-size: 10px;
		color: rgba(255, 255, 255, 0.7);
	}

	.albums-hero__line {
		width: 1px;
		height: 18px;
		background-color: rgba(255, 255, 255, 0.25);
	}

	.albums-undo {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 10px 12px 0;
		padding: 9px 10px;
		border: 1px solid rgba(124, 92, 255, 0.14);
		border-radius: 12px;
		background-color: var(--qq-card);
		box-shadow: 0 2px 10px rgba(30, 36, 48, 0.04);
		cursor: pointer;
	}

	.albums-undo:active {
		opacity: 0.88;
	}

	.albums-undo__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 30px;
		height: 30px;
		border-radius: 9px;
		background-color: rgba(124, 92, 255, 0.1);
	}

	.albums-undo__glyph {
		font-size: 16px;
		font-weight: 600;
		line-height: 1;
		color: #7c5cff;
	}

	.albums-undo__thumbs {
		display: flex;
		align-items: center;
		flex: none;
		height: 24px;
	}

	.albums-undo__thumb {
		flex: none;
		width: 24px;
		height: 24px;
		margin-left: -6px;
		border: 2px solid var(--qq-card);
		border-radius: 7px;
		background-color: var(--qq-card-2);
		box-sizing: border-box;
	}

	.albums-undo__thumb:first-child {
		margin-left: 0;
	}

	.albums-undo__thumb--done {
		border-color: rgba(47, 174, 106, 0.42);
	}

	.albums-undo__thumb:active {
		opacity: 0.82;
	}

	.albums-undo__body {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		gap: 2px;
	}

	.albums-undo__title {
		font-size: 11px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--qq-text);
	}

	.albums-undo__desc {
		font-size: 9.5px;
		line-height: 1.45;
		word-break: break-all;
		color: var(--qq-text-3);
	}

	.albums-undo__action {
		flex: none;
		padding: 5px 10px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 600;
		color: #7c5cff;
		background-color: rgba(124, 92, 255, 0.1);
	}

	.albums-undo__chev {
		flex: none;
		font-size: 14px;
		line-height: 1;
		color: rgba(124, 92, 255, 0.72);
	}

	.albums-undo__chev--done {
		color: rgba(47, 174, 106, 0.8);
	}

	.albums-undo--done {
		border-color: rgba(47, 174, 106, 0.2);
		background-color: rgba(47, 174, 106, 0.06);
	}

	.albums-undo--done .albums-undo__icon {
		background-color: rgba(47, 174, 106, 0.12);
	}

	.albums-undo--done .albums-undo__glyph {
		color: #2fae6a;
	}

	.albums-undo--done .albums-undo__desc {
		color: #2fae6a;
	}

	.albums-section {
		margin: 13px 12px 0;
	}

	.albums-section__head {
		display: flex;
		align-items: center;
		padding: 0 2px 9px;
	}

	.albums-section__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.albums-section__count {
		margin-left: 5px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.albums-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}

	.album-card {
		position: relative;
		overflow: hidden;
		border-radius: 13px;
		background-color: var(--qq-card);
		box-shadow: 0 3px 12px rgba(30, 36, 48, 0.05);
	}

	.album-card--restored::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 2px solid rgba(0, 181, 120, 0.78);
		border-radius: 13px;
		pointer-events: none;
		z-index: 6;
	}

	.album-card__restored {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		padding: 4px 9px;
		border-radius: 9px;
		background-color: rgba(0, 181, 120, 0.92);
		font-size: 10px;
		font-weight: 600;
		line-height: 1.4;
		color: #ffffff;
		white-space: nowrap;
		box-shadow: 0 4px 14px rgba(0, 112, 76, 0.28);
		pointer-events: none;
		z-index: 7;
		animation: album-card-restored-in 0.24s ease-out;
	}

	@keyframes album-card-restored-in {
		from {
			opacity: 0;
			transform: translate(-50%, calc(-50% + 4px)) scale(0.94);
		}
		to {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1);
		}
	}

	.album-card--received::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 2px solid rgba(124, 92, 255, 0.82);
		border-radius: 13px;
		pointer-events: none;
		z-index: 6;
	}

	.album-card--sent::after {
		content: '';
		position: absolute;
		inset: 0;
		border: 1px dashed rgba(124, 92, 255, 0.5);
		border-radius: 13px;
		pointer-events: none;
		z-index: 6;
	}

	.album-card__sent {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		padding: 4px 9px;
		border: 1px solid rgba(255, 255, 255, 0.22);
		border-radius: 9px;
		background-color: rgba(16, 22, 32, 0.66);
		font-size: 10px;
		font-weight: 600;
		line-height: 1.4;
		color: rgba(255, 255, 255, 0.94);
		white-space: nowrap;
		box-shadow: 0 4px 14px rgba(10, 14, 24, 0.24);
		pointer-events: auto;
		cursor: pointer;
		z-index: 7;
		transition: transform 0.15s ease;
		animation: album-card-restored-in 0.24s ease-out;
	}

	.album-card__sent:active {
		transform: translate(-50%, -50%) scale(0.94);
	}

	.album-card__received {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		padding: 4px 9px;
		border-radius: 9px;
		background-color: rgba(101, 72, 255, 0.94);
		font-size: 10px;
		font-weight: 600;
		line-height: 1.4;
		color: #ffffff;
		white-space: nowrap;
		box-shadow: 0 4px 14px rgba(72, 46, 190, 0.3);
		pointer-events: auto;
		cursor: pointer;
		z-index: 7;
		transition: transform 0.15s ease;
		animation: album-card-restored-in 0.24s ease-out;
	}

	.album-card__received:active {
		transform: translate(-50%, -50%) scale(0.94);
	}

	.album-card__cover {
		position: relative;
		aspect-ratio: 4 / 5;
		overflow: hidden;
		background: linear-gradient(145deg, #b8b1ff, #ffc2d0);
	}

	.album-card__image {
		width: 100%;
		height: 100%;
		display: block;
	}

	.album-card__placeholder {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 7px;
		width: 100%;
		height: 100%;
		background: linear-gradient(150deg, #8d84b7, #c38aa0);
	}

	.album-card__placeholder text {
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.7);
	}

	.album-card__shade {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(10, 14, 24, 0.05) 25%, rgba(10, 14, 24, 0.75) 100%);
	}

	.album-card__badges {
		position: absolute;
		left: 9px;
		top: 9px;
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.album-card__badge {
		padding: 2px 6px;
		border-radius: 7px;
		background-color: rgba(12, 18, 24, 0.42);
		font-size: 9px;
		color: rgba(255, 255, 255, 0.9);
		backdrop-filter: blur(4px);
	}

	.album-card__badge--moments {
		background-color: rgba(18, 122, 255, 0.34);
		box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18);
	}

	.album-card__more {
		position: absolute;
		right: 7px;
		top: 7px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 25px;
		height: 25px;
		border-radius: 50%;
		background-color: rgba(12, 18, 24, 0.38);
	}

	.album-card__meta {
		position: absolute;
		left: 10px;
		right: 8px;
		bottom: 9px;
	}

	.album-card__name {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		color: #ffffff;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.album-card__desc {
		display: block;
		margin-top: 3px;
		font-size: 9px;
		color: rgba(255, 255, 255, 0.72);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.albums-empty {
		padding: 4px 0 22px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.albums-footer {
		padding: 12px 20px 4px;
		text-align: center;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.album-confirm-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12100;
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

	.album-mask {
		position: fixed;
		inset: 0;
		z-index: 12000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(12, 18, 20, 0.46);
	}

	.album-sheet {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
	}

	.album-sheet__grip {
		width: 34px;
		height: 4px;
		margin: 0 auto 9px;
		border-radius: 2px;
		background-color: var(--qq-line-strong);
		opacity: 0.55;
	}

	.album-sheet__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.album-sheet__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.album-sheet__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.album-sheet__input-box {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 12px;
		padding: 11px 12px;
		border-radius: 10px;
		background-color: var(--qq-bg);
	}

	.album-sheet__desc-box {
		margin-top: 9px;
	}

	.album-sheet__input {
		flex: 1;
		height: 24px;
		font-size: 13.5px;
		color: var(--qq-text);
		background: transparent;
	}

	.album-sheet__placeholder {
		color: var(--qq-text-4);
	}

	.album-sheet__length {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.album-sheet__button {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 42px;
		margin-top: 14px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text-3);
	}

	.album-sheet__button--active {
		background: linear-gradient(135deg, #7c5cff, #ff7a9c);
		color: #ffffff;
	}

	.album-sheet__tip {
		display: block;
		margin-top: 9px;
		text-align: center;
		font-size: 10px;
		line-height: 1.5;
		color: var(--qq-text-4);
	}

	@media (max-width: 375px) {
		.albums-hero__title {
			font-size: 18px;
		}

		.album-card__name {
			font-size: 12px;
		}
	}
</style>
