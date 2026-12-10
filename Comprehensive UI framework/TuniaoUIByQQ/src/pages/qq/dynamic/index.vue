<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad, onReady, onShow } from '@dcloudio/uni-app'
	import { addMoment, isContact, momentForViewer, qqStore, zoneAlbumById, zoneAlbumCover, zoneAlbumPhotoById, zoneAlbumsOf, zoneVisitorTotal } from '@/qq/store'
	import type { QQDynamicScope, QQZoneAlbum, QQZonePhoto } from '@/qq/types'
	import { goZone, goZoneAlbum } from '@/qq/router'

	const statusBarHeight = ref(0)
	const albumFilter = ref<{
		id: string
		ownerId: string
		photoId?: string
		/** references：按整本相册反查来源与照片引用；缺省只按来源相册筛选 */
		mode?: 'references'
	} | null>(null)
	const decodeParam = (value: any) => {
		if (!value) return ''
		try {
			return decodeURIComponent(String(value))
		} catch (e) {
			return String(value)
		}
	}
	const photoRelocated = ref(false)
	onLoad((options: any) => {
		photoRelocated.value = false
		try {
			statusBarHeight.value = uni.getSystemInfoSync().statusBarHeight || 0
		} catch (e) {
			statusBarHeight.value = 0
		}
		if (options?.publish === '1') {
			openPublish(options?.album ? String(options.album) : '')
			return
		}
		if (options?.album) {
			const ownerId = options?.owner ? String(options.owner) : 'me'
			const albumId = String(options.album)
			const album = zoneAlbumById(ownerId, albumId)
			const photoId = decodeParam(options?.photo)
			const photoUrlParam = decodeParam(options?.photoUrl)
			const photo =
				album?.photos.find((item) => item.id === photoId) ||
				(album && photoUrlParam
					? album.photos.find((item) => item.url === photoUrlParam)
					: undefined)
			const references = options?.refs === '1' && !photoId
			albumFilter.value = {
				id: album?.id || albumId,
				ownerId,
				// 保留原始照片 ID，照片被移到其他相册时仍能在 onReady / onShow 按当前位置续接
				...(photo ? { photoId: photo.id } : photoId ? { photoId } : {}),
				...(references ? { mode: 'references' as const } : {}),
			}
		}
	})
	const topPad = computed(() => (statusBarHeight.value ? `${statusBarHeight.value}px` : '8px'))

	const filterAlbum = computed(() =>
		albumFilter.value
			? zoneAlbumById(albumFilter.value.ownerId, albumFilter.value.id)
			: undefined
	)
	const filterPhoto = computed(() =>
		albumFilter.value?.photoId
			? filterAlbum.value?.photos.find((photo) => photo.id === albumFilter.value?.photoId)
			: undefined
	)
	const filterPhotoUrl = computed(() => filterPhoto.value?.url || '')
	const filterPhotoLabel = computed(() => filterPhoto.value?.caption?.trim() || '这张照片')
	const filterAlbumName = computed(() => filterAlbum.value?.name || '')
	const filterReferences = computed(
		() => albumFilter.value?.mode === 'references' && !filterPhoto.value
	)
	const filterRelatedSourceCount = computed(() => {
		if (!filterReferences.value || !albumFilter.value) return 0
		return feed.value.filter((moment) => moment.albumId === albumFilter.value!.id).length
	})
	const filterRelatedReferenceCount = computed(() =>
		filterReferences.value ? feed.value.length - filterRelatedSourceCount.value : 0
	)
	const filterTitle = computed(() => {
		if (filterPhoto.value) return `照片「${filterPhotoLabel.value}」`
		if (!filterReferences.value) return `来自相册「${filterAlbumName.value}」`
		if (filterRelatedSourceCount.value && filterRelatedReferenceCount.value) {
			return `用了「${filterAlbumName.value}」的说说`
		}
		if (filterRelatedSourceCount.value) return `来自「${filterAlbumName.value}」的说说`
		return `引用了「${filterAlbumName.value}」照片的说说`
	})
	const filterHint = computed(() => {
		if (filterPhoto.value) {
			const relocated = photoRelocated.value ? ` · 已移至「${filterAlbumName.value}」` : ''
			return `含这张照片 · ${feed.value.length} 条${relocated}`
		}
		if (!filterReferences.value) {
			return `只显示这本相册发布的说说 · ${feed.value.length} 条`
		}
		if (filterRelatedSourceCount.value && filterRelatedReferenceCount.value) {
			return `来源 ${filterRelatedSourceCount.value} 条 · 照片引用 ${filterRelatedReferenceCount.value} 条 · 共 ${feed.value.length} 条`
		}
		if (filterRelatedSourceCount.value) {
			return `只显示这本相册发布的说说 · ${feed.value.length} 条`
		}
		return `配图含本相册照片 · ${feed.value.length} 条`
	})

	function reconcileAlbumFilter() {
		const target = albumFilter.value
		if (!target) return
		const relocated = target.photoId
			? zoneAlbumPhotoById(target.ownerId, target.photoId)
			: undefined
		if (relocated && relocated.album.id !== target.id) {
			albumFilter.value = { ...target, id: relocated.album.id }
			photoRelocated.value = true
			syncFilterRoute()
			// 首屏路由可能在 onReady 后才定型，再补一次地址替换，避免旧相册参数留在地址栏
			setTimeout(() => {
				if (
					albumFilter.value?.id === relocated.album.id &&
					albumFilter.value?.photoId === target.photoId
				) {
					syncFilterRoute()
				}
			}, 120)
			uni.showToast({ title: `照片已移至「${relocated.album.name}」`, icon: 'none' })
			return
		}
		if (!filterAlbum.value) {
			albumFilter.value = null
			photoRelocated.value = false
			syncDynamicRoute()
			uni.showToast({ title: '原相册已删除', icon: 'none' })
			return
		}
		if (target.photoId && !filterPhoto.value) {
			albumFilter.value = { id: target.id, ownerId: target.ownerId }
			photoRelocated.value = false
			syncFilterRoute()
			uni.showToast({ title: '原照片已删除', icon: 'none' })
		}
	}

	onReady(() => {
		reconcileAlbumFilter()
	})

	onShow(() => {
		reconcileAlbumFilter()
	})

	const myMomentCount = computed(() => qqStore.moments.filter((m) => m.userId === 'me').length)
	const zoneAlbumCount = computed(() => zoneAlbumsOf('me').length)

	const filter = ref<'all' | 'friend' | 'photo'>('all')
	const filters = [
		{ key: 'all', label: '全部' },
		{ key: 'friend', label: '好友' },
		{ key: 'photo', label: '图片' },
	] as const

	const visibleMoments = computed(() =>
		qqStore.moments
			.filter((m) => m.userId === 'me' || (m.visibility !== 'self' && isContact(m.userId)))
			.map(momentForViewer)
	)

	const feed = computed(() => {
		let list = visibleMoments.value
		if (albumFilter.value) {
			const target = albumFilter.value
			if (filterPhotoUrl.value) {
				list = list.filter(
					(moment) =>
						moment.userId === target.ownerId &&
						moment.images.includes(filterPhotoUrl.value)
				)
			} else if (filterReferences.value) {
				const photoUrls = new Set(
					(filterAlbum.value?.photos || []).map((photo) => photo.url)
				)
				list = list.filter(
					(moment) =>
						moment.userId === target.ownerId &&
						(moment.albumId === target.id ||
							(photoUrls.size > 0 &&
								moment.images.some((url) => photoUrls.has(url))))
				)
			} else {
				list = list.filter(
					(moment) => moment.userId === target.ownerId && moment.albumId === target.id
				)
			}
		}
		if (filter.value === 'photo') return list.filter((m) => m.images.length > 0)
		if (filter.value === 'friend')
			return list.filter((m) => qqStore.contacts.some((c) => c.id === m.userId))
		return list
	})

	function selectFilter(key: 'all' | 'friend' | 'photo') {
		filter.value = key
		albumFilter.value = null
		photoRelocated.value = false
		syncDynamicRoute()
	}

	function clearAlbumFilter() {
		albumFilter.value = null
		photoRelocated.value = false
		syncDynamicRoute()
	}

	function openFilterAlbum() {
		if (!albumFilter.value) return
		goZoneAlbum(albumFilter.value.id, albumFilter.value.ownerId, filterPhoto.value?.id || '')
	}

	function syncDynamicRoute() {
		if (albumFilter.value) return
		try {
			if (typeof window !== 'undefined' && window.location.hash.includes('?')) {
				window.history.replaceState(
					null,
					'',
					`${window.location.pathname}${window.location.search}#/pages/qq/dynamic/index`
				)
			}
		} catch (e) {
			// 路由参数仅用于首屏筛选，替换失败不影响页面交互
		}
	}

	function syncFilterRoute() {
		if (!albumFilter.value) {
			syncDynamicRoute()
			return
		}
		try {
			if (typeof window === 'undefined') return
			const query = [
				`album=${encodeURIComponent(albumFilter.value.id)}`,
				`owner=${encodeURIComponent(albumFilter.value.ownerId)}`,
			]
			if (filterPhoto.value) query.push(`photo=${encodeURIComponent(filterPhoto.value.id)}`)
			else if (filterReferences.value) query.push('refs=1')
			window.history.replaceState(
				null,
				'',
				`${window.location.pathname}${window.location.search}#/pages/qq/dynamic/index?${query.join('&')}`
			)
		} catch (e) {
			// 照片失效时只替换演示地址，不阻断筛选回退
		}
	}

	/* ---------- 发布动态 ---------- */

	const DEMO_IMAGES = [
		'/static/qq/m1.jpg',
		'/static/qq/m2.jpg',
		'/static/qq/m3.jpg',
		'/static/qq/m4.jpg',
		'/static/qq/m5.jpg',
		'/static/qq/m6.jpg',
	]

	type PickedImage = {
		key: string
		url: string
		albumId?: string
		albumName?: string
	}

	const publishOpen = ref(false)
	const publishText = ref('')
	const pickedImages = ref<PickedImage[]>([])
	const withLocation = ref(true)
	const publishSource = ref<'demo' | 'album'>('demo')
	const publishAlbumId = ref('')
	const publishScope = ref<QQDynamicScope>('friend')
	const PUBLISH_SCOPES: Array<{ id: QQDynamicScope; label: string }> = [
		{ id: 'all', label: '公开' },
		{ id: 'friend', label: '好友' },
		{ id: 'self', label: '自己' },
	]
	const publishScopeLabel = computed(
		() => PUBLISH_SCOPES.find((item) => item.id === publishScope.value)?.label || '好友'
	)
	const publishScopeTip = computed(() => {
		if (publishScope.value === 'self') return '仅自己可见：不会出现在好友空间，也不能转发到聊天。'
		if (publishScope.value === 'friend') return '好友可见：好友能在 QQ 空间里看到这条说说。'
		return '公开：好友与非好友都能看到这条说说。'
	})

	const myAlbums = computed(() => zoneAlbumsOf('me'))
	const publishAlbum = computed(
		() => myAlbums.value.find((album) => album.id === publishAlbumId.value) || null
	)
	const selectedImages = computed(() => pickedImages.value.map((item) => item.url))
	const selectedCount = computed(() => pickedImages.value.length)
	const canPublish = computed(
		() => publishText.value.trim().length > 0 || pickedImages.value.length > 0
	)
	const publishSourceAlbum = computed<{ id: string; name: string } | null>(() => {
		const items = pickedImages.value
		if (!items.length || items.some((item) => !item.albumId)) return null
		const albumId = items[0].albumId as string
		if (items.some((item) => item.albumId !== albumId)) return null
		const album = myAlbums.value.find((item) => item.id === albumId)
		return album ? { id: album.id, name: album.name } : null
	})
	const albumGridHeight = computed(() => {
		const count = publishAlbum.value?.photos.length || 0
		const rows = Math.max(1, Math.ceil(count / 4))
		return `${Math.min(210, rows * 96 + (rows - 1) * 6)}px`
	})

	function openPublish(albumId = '') {
		publishOpen.value = true
		publishText.value = ''
		pickedImages.value = []
		withLocation.value = true
		publishScope.value = qqStore.setting.dynamicScope
		publishSource.value = 'demo'
		const preferredAlbumId =
			albumId || (albumFilter.value?.ownerId === 'me' ? albumFilter.value.id : '')
		const requestedAlbum = myAlbums.value.find((album) => album.id === preferredAlbumId) || null
		if (requestedAlbum) {
			publishSource.value = 'album'
			publishAlbumId.value = requestedAlbum.id
			return
		}
		const firstAlbum = myAlbums.value.find((album) => album.photos.length) || myAlbums.value[0]
		publishAlbumId.value = firstAlbum?.id || ''
	}

	function closePublish() {
		publishOpen.value = false
	}

	function switchPublishSource(source: 'demo' | 'album') {
		publishSource.value = source
		if (source !== 'album') return
		const current = myAlbums.value.find((album) => album.id === publishAlbumId.value)
		if (current) return
		const firstAlbum = myAlbums.value.find((album) => album.photos.length) || myAlbums.value[0]
		publishAlbumId.value = firstAlbum?.id || ''
	}

	function selectPublishAlbum(album: QQZoneAlbum) {
		publishAlbumId.value = album.id
	}

	function isPicked(key: string) {
		return pickedImages.value.some((item) => item.key === key)
	}

	function togglePicked(item: PickedImage) {
		const index = pickedImages.value.findIndex((picked) => picked.key === item.key)
		if (index >= 0) {
			pickedImages.value.splice(index, 1)
			return
		}
		if (pickedImages.value.length >= 4) {
			uni.showToast({ title: '最多选择 4 张图片', icon: 'none' })
			return
		}
		pickedImages.value.push(item)
	}

	function toggleDemoImage(url: string) {
		togglePicked({ key: `demo:${url}`, url })
	}

	function toggleAlbumPhoto(photo: QQZonePhoto) {
		if (!publishAlbum.value) return
		togglePicked({
			key: `album:${publishAlbum.value.id}:${photo.id}`,
			url: photo.url,
			albumId: publishAlbum.value.id,
			albumName: publishAlbum.value.name,
		})
	}

	function doPublish() {
		if (!canPublish.value) return
		addMoment(
			publishText.value,
			selectedImages.value,
			withLocation.value ? '江苏 · 徐州' : undefined,
			publishSourceAlbum.value || undefined,
			publishScope.value,
		)
		closePublish()
		filter.value = 'all'
		albumFilter.value = null
		syncDynamicRoute()
		uni.showToast({ title: '已发布到 QQ 空间', icon: 'none' })
	}
</script>

<template>
	<view class="qq-page qq-page--tab">
		<!-- 顶部 -->
		<view class="dynamic-header">
			<view :style="{ height: topPad }" />
			<view class="dynamic-header__bar">
				<text class="dynamic-header__title">动态</text>
				<view class="dynamic-header__actions">
					<view class="dynamic-header__icon" @tap="openPublish">
						<tn-icon name="camera" size="19px" color="tn-grey-dark" />
					</view>
					<view class="dynamic-header__icon">
						<tn-icon name="message" size="19px" color="tn-grey-dark" />
					</view>
				</view>
			</view>
		</view>

		<!-- 我的空间卡片 -->
		<view class="zone-hero" @tap="goZone('me')">
			<view class="zone-hero__glow zone-hero__glow--one" />
			<view class="zone-hero__glow zone-hero__glow--two" />
			<view class="zone-hero__content">
				<view class="zone-hero__user">
					<qq-avatar
						:name="qqStore.user.name"
						:from="qqStore.user.avatarFrom"
						:to="qqStore.user.avatarTo"
						:size="48"
					/>
					<view class="zone-hero__meta">
						<text class="zone-hero__name">{{ qqStore.user.name }} 的空间</text>
						<text class="zone-hero__desc">记录生活 · 分享此刻</text>
					</view>
				</view>
				<view class="zone-hero__stats">
					<view class="zone-hero__stat">
						<text class="zone-hero__stat-value">{{ zoneVisitorTotal }}</text>
						<text class="zone-hero__stat-label">访客</text>
					</view>
					<view class="zone-hero__stat">
						<text class="zone-hero__stat-value">{{ myMomentCount }}</text>
						<text class="zone-hero__stat-label">说说</text>
					</view>
					<view class="zone-hero__stat">
						<text class="zone-hero__stat-value">{{ zoneAlbumCount }}</text>
						<text class="zone-hero__stat-label">相册</text>
					</view>
					<view class="zone-hero__enter">
						<text class="zone-hero__enter-text">进入空间</text>
						<tn-icon name="right" size="12px" color="tn-white" />
					</view>
				</view>
			</view>
		</view>

		<!-- 筛选 -->
		<view class="dynamic-filter">
			<view
				v-for="item in filters"
				:key="item.key"
				class="dynamic-filter__item"
				:class="{ 'dynamic-filter__item--active': filter === item.key }"
				@tap="selectFilter(item.key)"
			>
				{{ item.label }}
			</view>
			<text class="dynamic-filter__count">{{ feed.length }} 条动态</text>
		</view>

		<view v-if="albumFilter" class="dynamic-album-filter">
			<view class="dynamic-album-filter__icon">
				<image
					v-if="filterPhoto"
					class="dynamic-album-filter__thumb"
					:src="filterPhoto.url"
					mode="aspectFill"
				/>
				<tn-icon v-else name="image" size="16px" color="#12B7F5" />
			</view>
			<view class="dynamic-album-filter__body">
				<text class="dynamic-album-filter__label">{{ filterTitle }}</text>
				<text class="dynamic-album-filter__hint">{{ filterHint }}</text>
			</view>
			<view class="dynamic-album-filter__view" @tap.stop="openFilterAlbum">
				<tn-icon name="image" size="11px" color="#12B7F5" />
				<text>{{ filterPhoto ? '看照片' : '看相册' }}</text>
			</view>
			<view class="dynamic-album-filter__close" @tap.stop="clearAlbumFilter">
				<tn-icon name="close" size="12px" color="tn-grey" />
			</view>
		</view>

		<!-- 动态流 -->
		<view class="dynamic-feed">
			<qq-moment-card
				v-for="moment in feed"
				:key="moment.id"
				:moment="moment"
			/>
			<view v-if="!feed.length" class="dynamic-empty">
				<tn-empty mode="comment" show-tips>
					<template #tips>这里还没有动态</template>
				</tn-empty>
			</view>
			<view class="dynamic-footer">已经到底啦 · 数据来自本地演示</view>
		</view>

		<qq-tabbar active="dynamic" />

		<!-- 发布动态面板 -->
		<view v-if="publishOpen" class="publish-mask" @tap="closePublish">
			<view class="publish-sheet" @tap.stop>
				<view class="publish-head">
					<text class="publish-head__cancel" @tap="closePublish">取消</text>
					<text class="publish-head__title">发表动态</text>
					<view
						class="publish-head__btn"
						:class="{ 'publish-head__btn--disabled': !canPublish }"
						@tap="doPublish"
					>
						发表
					</view>
				</view>

				<textarea
					v-model="publishText"
					class="publish-text"
					placeholder="这一刻的想法…"
					placeholder-class="publish-text__placeholder"
					:maxlength="200"
					auto-height
				/>

				<view class="publish-source">
					<view class="publish-source__tabs">
						<view
							class="publish-source__tab"
							:class="{ 'publish-source__tab--active': publishSource === 'demo' }"
							@tap="switchPublishSource('demo')"
						>
							演示图
						</view>
						<view
							class="publish-source__tab"
							:class="{ 'publish-source__tab--active': publishSource === 'album' }"
							@tap="switchPublishSource('album')"
						>
							我的相册
						</view>
					</view>
					<text class="publish-source__count">已选 {{ selectedCount }}/4</text>
				</view>

				<view v-if="publishSourceAlbum" class="publish-source__album">
					<tn-icon name="camera" size="12px" color="#12B7F5" />
					<text class="publish-source__album-text">
						来自相册「{{ publishSourceAlbum.name }}」
					</text>
				</view>

				<view v-if="publishSource === 'demo'" class="publish-images">
					<scroll-view scroll-x class="publish-images__scroll">
						<view class="publish-images__row">
							<view
								v-for="img in DEMO_IMAGES"
								:key="img"
								class="publish-image"
								@tap="toggleDemoImage(img)"
							>
								<image class="publish-image__img" :src="img" mode="aspectFill" />
								<view v-if="isPicked('demo:' + img)" class="publish-image__check">
									<tn-icon name="check" size="12px" color="tn-white" />
								</view>
							</view>
						</view>
					</scroll-view>
				</view>

				<view v-else class="publish-browser">
					<view v-if="myAlbums.length" class="publish-albums">
						<scroll-view scroll-x class="publish-albums__scroll">
							<view class="publish-albums__row">
								<view
									v-for="album in myAlbums"
									:key="album.id"
									class="publish-album"
									:class="{ 'publish-album--active': publishAlbumId === album.id }"
									@tap="selectPublishAlbum(album)"
								>
									<view class="publish-album__cover">
										<image
											v-if="album.photos.length"
											class="publish-album__cover-img"
											:src="zoneAlbumCover(album)"
											mode="aspectFill"
										/>
										<view v-else class="publish-album__cover-empty">
											<tn-icon name="camera" size="18px" color="tn-grey" />
										</view>
									</view>
									<text class="publish-album__name">{{ album.name }}</text>
									<text class="publish-album__count">{{ album.photos.length }} 张</text>
								</view>
							</view>
						</scroll-view>

						<view v-if="publishAlbum" class="publish-album__browser">
							<scroll-view
								v-if="publishAlbum.photos.length"
								scroll-y
								class="publish-photos__scroll"
								:style="{ height: albumGridHeight }"
							>
								<view class="publish-photos">
									<view
										v-for="photo in publishAlbum.photos"
										:key="photo.id"
										class="publish-photo"
										@tap="toggleAlbumPhoto(photo)"
									>
										<image
											class="publish-photo__img"
											:src="photo.url"
											mode="aspectFill"
										/>
										<view
											v-if="isPicked('album:' + publishAlbum.id + ':' + photo.id)"
											class="publish-image__check"
										>
											<tn-icon name="check" size="12px" color="tn-white" />
										</view>
									</view>
								</view>
							</scroll-view>
							<view v-else class="publish-album-empty">
								<tn-icon name="camera" size="22px" color="tn-grey" />
								<text class="publish-album-empty__title">这个相册还没有照片</text>
								<text class="publish-album-empty__sub">去相册详情添加，或切换其他相册</text>
							</view>
						</view>
					</view>
					<view v-else class="publish-album-empty publish-album-empty--all">
						<tn-icon name="camera" size="22px" color="tn-grey" />
						<text class="publish-album-empty__title">还没有空间相册</text>
						<text class="publish-album-empty__sub">去 QQ 空间新建相册后，再来选择照片</text>
					</view>
				</view>

				<view class="publish-scope">
					<view class="publish-scope__head">
						<tn-icon name="lock" size="15px" color="#5B8FB9" />
						<text class="publish-scope__label">谁可以看</text>
						<text class="publish-scope__current">{{ publishScopeLabel }}</text>
					</view>
					<view class="publish-scope__chips">
						<view
							v-for="item in PUBLISH_SCOPES"
							:key="item.id"
							class="publish-scope__chip"
							:class="{ 'publish-scope__chip--active': publishScope === item.id }"
							@tap="publishScope = item.id"
						>
							<tn-icon
								v-if="publishScope === item.id"
								name="check"
								size="11px"
								color="#12B7F5"
							/>
							<text>{{ item.label }}</text>
						</view>
					</view>
					<text class="publish-scope__tip">{{ publishScopeTip }}</text>
				</view>

				<view class="publish-meta">
					<view class="publish-meta__row" @tap="withLocation = !withLocation">
						<tn-icon name="location" size="16px" color="#12B7F5" />
						<text class="publish-meta__label">所在位置</text>
						<text class="publish-meta__value">
							{{ withLocation ? '江苏 · 徐州' : '不显示' }}
						</text>
						<tn-icon name="right" size="13px" color="#C9CDD4" />
					</view>
					<view class="publish-meta__tip">{{ publishSource === 'album' ? '相册照片最多选 4 张；全部来自同一本相册时会标注来源。' : '点选演示图，或切换到「我的相册」选择照片。' }}</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.dynamic-header {
		position: sticky;
		top: 0;
		z-index: 20;
		background-color: var(--qq-card-2);
	}

	.dynamic-header__bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 44px;
		padding: 0 14px;
	}

	.dynamic-header__title {
		font-size: 19px;
		font-weight: 700;
		color: var(--qq-text);
	}

	.dynamic-header__actions {
		display: flex;
		gap: 4px;
	}

	.dynamic-header__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
	}

	.zone-hero {
		position: relative;
		margin: 4px 12px 0;
		padding: 16px;
		border-radius: 14px;
		background: linear-gradient(120deg, #1aa7ec 0%, #0a83c4 55%, #0a6aa1 100%);
		overflow: hidden;
		box-shadow: 0 10px 22px rgba(10, 131, 196, 0.25);
	}

	.zone-hero__glow {
		position: absolute;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.14);
	}

	.zone-hero__glow--one {
		right: -30px;
		top: -40px;
		width: 140px;
		height: 140px;
	}

	.zone-hero__glow--two {
		right: 40px;
		bottom: -50px;
		width: 110px;
		height: 110px;
		background-color: rgba(255, 255, 255, 0.08);
	}

	.zone-hero__content {
		position: relative;
		z-index: 1;
	}

	.zone-hero__user {
		display: flex;
		align-items: center;
	}

	.zone-hero__meta {
		margin-left: 12px;
	}

	.zone-hero__name {
		font-size: 16px;
		font-weight: 600;
		color: #ffffff;
	}

	.zone-hero__desc {
		display: block;
		margin-top: 4px;
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.72);
	}

	.zone-hero__stats {
		display: flex;
		align-items: flex-end;
		gap: 22px;
		margin-top: 16px;
	}

	.zone-hero__stat {
		display: flex;
		flex-direction: column;
	}

	.zone-hero__stat-value {
		font-size: 17px;
		font-weight: 600;
		color: #ffffff;
		line-height: 1;
	}

	.zone-hero__stat-label {
		margin-top: 4px;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.7);
	}

	.zone-hero__enter {
		display: flex;
		align-items: center;
		gap: 2px;
		margin-left: auto;
		padding: 5px 10px;
		border-radius: 14px;
		background-color: rgba(255, 255, 255, 0.2);
		border: 1px solid rgba(255, 255, 255, 0.24);
	}

	.zone-hero__enter-text {
		font-size: 11px;
		color: #ffffff;
	}

	.dynamic-filter {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 12px 14px 8px;
	}

	.dynamic-filter__item {
		padding: 4px 12px;
		border-radius: 13px;
		background-color: var(--qq-card);
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.dynamic-filter__item--active {
		background-color: var(--qq-blue-light);
		color: #12b7f5;
		font-weight: 600;
	}

	.dynamic-filter__count {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.dynamic-album-filter {
		display: flex;
		align-items: center;
		gap: 9px;
		margin: 0 12px 10px;
		padding: 9px 10px;
		border: 1px solid rgba(18, 183, 245, 0.16);
		border-radius: 11px;
		background-color: var(--qq-blue-light);
	}

	.dynamic-album-filter__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 30px;
		height: 30px;
		border-radius: 8px;
		overflow: hidden;
		background-color: var(--qq-card);
	}

	.dynamic-album-filter__thumb {
		width: 100%;
		height: 100%;
	}

	.dynamic-album-filter__body {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.dynamic-album-filter__label {
		font-size: 11.5px;
		font-weight: 600;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.dynamic-album-filter__hint {
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.dynamic-album-filter__view {
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
		gap: 3px;
		padding: 4px 7px;
		border-radius: 8px;
		background-color: rgba(18, 183, 245, 0.1);
		font-size: 10.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.dynamic-album-filter__close {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 24px;
		height: 24px;
	}

	.dynamic-feed {
		padding: 0 12px;
	}

	.dynamic-empty {
		padding: 40px 0;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.dynamic-footer {
		padding: 6px 0 16px;
		text-align: center;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	/* 发布动态 */
	.publish-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 80;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.publish-sheet {
		max-height: 88vh;
		box-sizing: border-box;
		overflow-y: auto;
		padding: 10px 14px calc(14px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.publish-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 4px 0 10px;
	}

	.publish-head__cancel {
		font-size: 13px;
		color: var(--qq-text-2);
	}

	.publish-head__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.publish-head__btn {
		padding: 6px 14px;
		border-radius: 15px;
		background: linear-gradient(135deg, #36c6ff 0%, #12b7f5 100%);
		font-size: 12.5px;
		color: #ffffff;
	}

	.publish-head__btn--disabled {
		background: var(--qq-bg);
		color: var(--qq-text-3);
	}

	.publish-text {
		display: block;
		width: 100%;
		min-height: 86px;
		box-sizing: border-box;
		font-size: 14px;
		line-height: 1.6;
		color: var(--qq-text);
	}

	.publish-text__placeholder {
		color: var(--qq-text-4);
	}

	.publish-source {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 4px;
	}

	.publish-source__tabs {
		display: flex;
		padding: 2px;
		border-radius: 15px;
		background-color: var(--qq-bg);
	}

	.publish-source__tab {
		padding: 5px 12px;
		border-radius: 13px;
		font-size: 11.5px;
		line-height: 1.3;
		color: var(--qq-text-2);
	}

	.publish-source__tab--active {
		background-color: #12b7f5;
		font-weight: 600;
		color: #ffffff;
	}

	.publish-source__count {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.publish-source__album {
		display: inline-flex;
		align-items: center;
		margin-top: 7px;
		padding: 4px 8px;
		border-radius: 6px;
		background-color: var(--qq-blue-light);
	}

	.publish-source__album-text {
		margin-left: 4px;
		font-size: 10.5px;
		color: #4f93bd;
	}

	.publish-images {
		margin-top: 8px;
	}

	.publish-browser {
		margin-top: 2px;
	}

	.publish-albums {
		margin-top: 8px;
	}

	.publish-albums__scroll {
		width: 100%;
		white-space: nowrap;
	}

	.publish-albums__row {
		display: flex;
		gap: 8px;
	}

	.publish-album {
		flex-shrink: 0;
		width: 94px;
		padding: 5px;
		box-sizing: border-box;
		border: 1px solid transparent;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.publish-album--active {
		border-color: #12b7f5;
		background-color: var(--qq-blue-light);
	}

	.publish-album__cover {
		width: 100%;
		height: 58px;
		border-radius: 7px;
		overflow: hidden;
		background-color: var(--qq-bg);
	}

	.publish-album__cover-img {
		display: block;
		width: 100%;
		height: 100%;
	}

	.publish-album__cover-empty {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
	}

	.publish-album__name {
		display: block;
		overflow: hidden;
		margin-top: 5px;
		font-size: 11px;
		font-weight: 600;
		line-height: 1.3;
		color: var(--qq-text);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.publish-album__count {
		display: block;
		margin-top: 1px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.publish-album__browser {
		margin-top: 8px;
	}

	.publish-photos__scroll {
		width: 100%;
	}

	.publish-photos {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.publish-photo {
		position: relative;
		width: calc(25% - 5px);
		aspect-ratio: 1;
		border-radius: 8px;
		overflow: hidden;
		background-color: var(--qq-card-2);
	}

	.publish-photo__img {
		display: block;
		width: 100%;
		height: 100%;
	}

	.publish-album-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		height: 116px;
		box-sizing: border-box;
		margin-top: 8px;
		padding: 12px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.publish-album-empty--all {
		margin-top: 10px;
	}

	.publish-album-empty__title {
		margin-top: 6px;
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.publish-album-empty__sub {
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.publish-images__scroll {
		width: 100%;
		white-space: nowrap;
	}

	.publish-images__row {
		display: flex;
		gap: 8px;
	}

	.publish-image {
		position: relative;
		flex-shrink: 0;
		width: 66px;
		height: 66px;
		border-radius: 8px;
		overflow: hidden;
		background-color: var(--qq-card-2);
	}

	.publish-image__img {
		display: block;
		width: 100%;
		height: 100%;
	}

	.publish-image__check {
		position: absolute;
		right: 4px;
		top: 4px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 1px solid rgba(255, 255, 255, 0.8);
		background-color: #12b7f5;
	}

	.publish-images__count {
		display: block;
		margin-top: 6px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.publish-scope {
		margin-top: 10px;
		padding: 9px 11px 10px;
		border-radius: 11px;
		background-color: var(--qq-bg);
	}

	.publish-scope__head {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.publish-scope__label {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.publish-scope__current {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.publish-scope__chips {
		display: flex;
		gap: 6px;
		margin-top: 8px;
	}

	.publish-scope__chip {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		gap: 3px;
		height: 30px;
		border-radius: 15px;
		background-color: var(--qq-card);
		font-size: 11.5px;
		color: var(--qq-text-2);
	}

	.publish-scope__chip--active {
		background-color: var(--qq-blue-light);
		font-weight: 600;
		color: #12b7f5;
	}

	.publish-scope__tip {
		display: block;
		margin-top: 7px;
		font-size: 9.5px;
		line-height: 1.45;
		color: var(--qq-text-3);
	}

	.publish-meta {
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--qq-line);
	}

	.publish-meta__row {
		display: flex;
		align-items: center;
		gap: 5px;
		height: 38px;
	}

	.publish-meta__label {
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.publish-meta__value {
		margin-left: auto;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.publish-meta__tip {
		margin-top: 2px;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}
</style>
