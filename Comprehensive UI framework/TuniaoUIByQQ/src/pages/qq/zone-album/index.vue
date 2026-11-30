<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		addZonePhotoComment,
		addZonePhotos,
		deleteZonePhoto,
		deleteZonePhotoComment,
		findUser,
		setZoneAlbumCover,
		toggleZonePhotoLike,
		zoneAlbumById,
		zoneAlbumCover,
	} from '@/qq/store'
	import { zonePhotoOptions } from '@/qq/zone'
	import { goBack } from '@/qq/router'
	import type { QQComment, QQZonePhoto } from '@/qq/types'

	const ownerId = ref('me')
	const albumId = ref('')
	const manageMode = ref(false)
	const pickerOpen = ref(false)
	const selectedUrls = ref<string[]>([])
	const commentPhotoId = ref('')
	const commentText = ref('')
	const viewerOpen = ref(false)
	const viewerIndex = ref(0)

	onLoad((options: any) => {
		ownerId.value = options?.owner || 'me'
		albumId.value = options?.id || ''
	})

	const isOwner = computed(() => ownerId.value === 'me')
	const owner = computed(() => findUser(ownerId.value))
	const ownerLabel = computed(() => (isOwner.value ? '我的相册' : `${owner.value.name}的相册`))
	const album = computed(() => zoneAlbumById(ownerId.value, albumId.value))
	const photos = computed(() => album.value?.photos || [])
	const cover = computed(() => (album.value ? zoneAlbumCover(album.value) : ''))
	const viewerPhoto = computed(() => photos.value[viewerIndex.value])
	const commentPhoto = computed(() => photos.value.find((photo) => photo.id === commentPhotoId.value))
	const comments = computed(() => commentPhoto.value?.comments || [])
	const commentListHeight = computed(() => `${Math.min(236, Math.max(112, comments.value.length * 78 + 8))}px`)

	function toggleManage() {
		if (!isOwner.value) return
		manageMode.value = !manageMode.value
	}

	function openViewer(index: number) {
		if (!photos.value.length || manageMode.value) return
		viewerIndex.value = Math.min(Math.max(index, 0), photos.value.length - 1)
		viewerOpen.value = true
	}

	function closeViewer() {
		viewerOpen.value = false
	}

	function onViewerChange(event: any) {
		const current = Number(event?.detail?.current ?? 0)
		if (Number.isNaN(current)) return
		viewerIndex.value = Math.min(Math.max(current, 0), Math.max(photos.value.length - 1, 0))
	}

	function onPhotoTap(photo: QQZonePhoto, index: number) {
		if (!isOwner.value || !manageMode.value) {
			openViewer(index)
			return
		}
		uni.showActionSheet({
			itemList: ['设为封面', '删除照片'],
			success: (res) => {
				if (res.tapIndex === 0) setCover(photo.id)
				if (res.tapIndex === 1) confirmDelete(photo)
			},
		})
	}

	function setCover(photoId: string) {
		if (!album.value || !isOwner.value) return
		if (setZoneAlbumCover(ownerId.value, album.value.id, photoId)) {
			uni.showToast({ title: '封面已更新', icon: 'none' })
		}
	}

	function confirmDelete(photo: QQZonePhoto) {
		if (!isOwner.value) return
		uni.showModal({
			title: '删除照片',
			content: '确定从相册里删除这张照片吗？',
			confirmColor: '#FA5151',
			success: (res) => {
				if (!res.confirm || !album.value) return
				if (deleteZonePhoto(ownerId.value, album.value.id, photo.id)) {
					uni.showToast({ title: '照片已删除', icon: 'none' })
				}
			},
		})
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
		uni.showModal({
			title: '删除评论',
			content: '确定删除这条评论吗？',
			confirmColor: '#FA5151',
			success: (res) => {
				if (!res.confirm || !album.value || !commentPhoto.value) return
				if (
					deleteZonePhotoComment(
						ownerId.value,
						album.value.id,
						commentPhoto.value.id,
						comment.id
					)
				) {
					uni.showToast({ title: '评论已删除', icon: 'none' })
				}
			},
		})
	}
</script>

<template>
	<view class="qq-page album-detail-page">
		<template v-if="album">
			<view class="album-detail-hero" :class="{ 'album-detail-hero--empty': !cover }">
				<image v-if="cover" class="album-detail-hero__bg" :src="cover" mode="aspectFill" />
				<view class="album-detail-hero__mask" />

				<qq-navbar bg="transparent" color="#ffffff" :border="false" title="相册">
					<template #right>
						<view v-if="isOwner" class="album-detail-manage" @tap="toggleManage">
							{{ manageMode ? '完成' : '管理' }}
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
				</view>
			</view>

			<view class="album-photo-section">
				<view class="album-photo-section__head">
					<text class="album-photo-section__title">照片</text>
					<text class="album-photo-section__count">{{ photos.length }} 张</text>
					<text v-if="manageMode" class="album-photo-section__hint">点照片可设封面或删除</text>
				</view>

				<view v-if="photos.length" class="album-photo-grid">
					<view
						v-for="(photo, index) in photos"
						:key="photo.id"
						class="album-photo"
						:class="{ 'album-photo--manage': manageMode }"
						@tap="onPhotoTap(photo, index)"
					>
						<image class="album-photo__image" :src="photo.url" mode="aspectFill" />
						<view v-if="photo.id === album.coverPhotoId" class="album-photo__cover">封面</view>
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
								<text>{{ photo.comments?.length || 0 }}</text>
							</view>
						</view>
						<view v-if="manageMode" class="album-photo__manage">
							<tn-icon name="menu-set" size="14px" color="#FFFFFF" />
						</view>
					</view>
				</view>

				<view v-else class="album-photo-empty">
					<qq-empty
						icon="image"
						title="这个相册还是空的"
						:sub="isOwner ? '从演示相册里选几张照片放进来' : 'TA 还没有往这个相册里放照片'"
						:action-text="isOwner ? '添加照片' : ''"
						@action="openPicker"
					/>
				</view>
			</view>

			<view v-if="isOwner && !manageMode && photos.length" class="album-add" @tap="openPicker">
				<tn-icon name="add" size="17px" color="tn-white" />
				<text>添加照片</text>
			</view>
			<view v-else-if="isOwner && manageMode" class="album-manage-tip">管理模式：点任意照片，可设为封面或从相册删除</view>

			<view class="album-detail-footer">
				{{ isOwner ? '照片、点赞和评论只保存在当前浏览器的演示快照里，不会上传服务器' : '这是 TA 的相册，不能修改；点赞和评论只保存在当前浏览器' }}
			</view>

			<!-- 全屏照片查看器 -->
			<view v-if="viewerOpen && viewerPhoto" class="album-viewer">
				<view class="album-viewer__top">
					<view class="album-viewer__close" @tap="closeViewer">
						<tn-icon name="left" size="17px" color="#FFFFFF" />
					</view>
					<text class="album-viewer__counter">{{ viewerIndex + 1 }} / {{ photos.length }}</text>
					<view class="album-viewer__spacer" />
				</view>

				<swiper
					class="album-viewer__swiper"
					:current="viewerIndex"
					:circular="false"
					:duration="240"
					@change="onViewerChange"
				>
					<swiper-item
						v-for="photo in photos"
						:key="photo.id"
						class="album-viewer__slide"
					>
						<image class="album-viewer__image" :src="photo.url" mode="aspectFit" />
					</swiper-item>
				</swiper>

				<view class="album-viewer__bottom">
					<text class="album-viewer__owner">{{ ownerLabel }} · {{ album.name }}</text>
					<text class="album-viewer__caption">{{ viewerPhoto.caption || '这张照片' }}</text>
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
							<text>评论 {{ viewerPhoto.comments?.length || 0 }}</text>
						</view>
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
	</view>
</template>

<style lang="scss" scoped>
	.album-detail-page {
		min-height: 100vh;
		padding-bottom: 28px;
		background-color: var(--qq-bg);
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

	.album-detail-manage {
		padding: 5px 12px;
		border: 1px solid rgba(255, 255, 255, 0.28);
		border-radius: 12px;
		background-color: rgba(255, 255, 255, 0.2);
		font-size: 11.5px;
		color: #ffffff;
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

	.album-viewer__close {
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

	.album-viewer__spacer {
		width: 34px;
		height: 34px;
		flex-shrink: 0;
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

		.album-comment__list {
			height: 210px;
		}
	}
</style>
