<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		canViewUserSpace,
		findUser,
		findUserOrNull,
		guestbookOf,
		momentForViewer,
		momentsOfUser,
		qqStore,
		todayGuestbookCount,
		zoneAlbumCover,
		zoneAlbumsOf,
		zoneVisitorTotalOf,
	} from '@/qq/store'
	import { goChatWithUser, goGuestbook, goMissingUser, goZoneAlbum, goZoneAlbums, goZoneVisitors } from '@/qq/router'
	import { initialZoneAlbums } from '@/qq/zone-album-seeds'
	import type { QQMoment, QQUser, QQZoneAlbum } from '@/qq/types'

	const userId = ref('me')
	const user = ref<QQUser>(qqStore.user)
	const tab = ref<'feed' | 'album' | 'guestbook'>('feed')

	onLoad((options: any) => {
		userId.value = options?.id || 'me'
		const owner = findUserOrNull(userId.value)
		if (!owner) {
			goMissingUser()
			return
		}
		if (!canViewUserSpace(owner.id)) {
			goMissingUser('该好友空间不可见')
			return
		}
		user.value = owner
	})

	const isSelf = computed(() => userId.value === 'me')

	const feed = computed<QQMoment[]>(() => momentsOfUser(userId.value).map(momentForViewer))

	const albums = computed(() => {
		if (isSelf.value) return zoneAlbumsOf(userId.value)
		return initialZoneAlbums[userId.value] || []
	})

	const photos = computed(() => {
		if (isSelf.value || albums.value.length) {
			return albums.value.flatMap((album) => album.photos.map((photo) => photo.url))
		}
		return feed.value.flatMap((m) => m.images)
	})

	const albumCount = computed(() => albums.value.length)
	const albumTitle = computed(() => {
		if (isSelf.value) return '空间相册'
		return albums.value.length ? `${user.value.name} 的相册` : '空间相册'
	})
	const albumMeta = computed(() =>
		albums.value.length ? `${albumCount.value} 个 · ${photos.value.length} 张` : `${photos.value.length} 张照片`
	)

	const guestbook = computed(() => guestbookOf(userId.value))
	const guestbookToday = computed(() => todayGuestbookCount(userId.value))
	const visitorTotal = computed(() => zoneVisitorTotalOf(userId.value))

	function onPublish() {
		uni.reLaunch({ url: '/pages/qq/dynamic/index?publish=1' })
	}

	function onMessage() {
		goChatWithUser(user.value.id)
	}

	function onVisitors() {
		if (!isSelf.value) {
			uni.showToast({ title: '访客记录仅空间主人可见', icon: 'none' })
			return
		}
		goZoneVisitors()
	}

	function onGuestbook() {
		goGuestbook(userId.value)
	}

	function onPhotos() {
		if (!isSelf.value) {
			tab.value = 'album'
			return
		}
		goZoneAlbums()
	}

	function preview(index: number) {
		uni.previewImage({ urls: photos.value, current: index })
	}

	function albumCover(album: QQZoneAlbum) {
		return zoneAlbumCover(album)
	}

	function openFriendAlbum(album: QQZoneAlbum) {
		goZoneAlbum(album.id, user.value.id)
	}
</script>

<template>
	<view
		class="qq-page zone-page"
	>
		<!-- 空间头部 -->
		<view
			class="zone-head"
			:style="{ backgroundImage: `linear-gradient(160deg, ${user.avatarFrom} 0%, ${user.avatarTo} 55%, #0a83c4 100%)` }"
		>
			<qq-navbar bg="transparent" color="tn-white" :border="false" title="QQ空间">
				<template #right>
					<view class="zone-head__icon">
						<tn-icon name="more-horizontal" size="20px" color="tn-white" />
					</view>
				</template>
			</qq-navbar>

			<view class="zone-head__profile">
				<qq-avatar
					:name="user.name"
					:from="user.avatarFrom"
					:to="user.avatarTo"
					:size="68"
				/>
				<view class="zone-head__info">
					<view class="zone-head__name-row">
						<text class="zone-head__name">{{ isSelf ? qqStore.user.name : user.name }}</text>
						<text v-if="user.vip" class="zone-head__vip">SVIP</text>
					</view>
					<text class="zone-head__desc">{{ user.signature }}</text>
				</view>
			</view>

			<view class="zone-head__stats">
				<view class="zone-stat zone-stat--link" @tap="onVisitors">
					<text class="zone-stat__value">{{ visitorTotal }}</text>
					<view class="zone-stat__label-line">
						<text class="zone-stat__label">访客</text>
						<tn-icon name="right" size="9px" color="rgba(255,255,255,0.7)" />
					</view>
				</view>
				<view class="zone-stat">
					<text class="zone-stat__value">{{ feed.length }}</text>
					<text class="zone-stat__label">说说</text>
				</view>
				<view class="zone-stat zone-stat--link" @tap="onPhotos">
					<text class="zone-stat__value">{{ photos.length }}</text>
					<view class="zone-stat__label-line">
						<text class="zone-stat__label">照片</text>
						<tn-icon name="right" size="9px" color="rgba(255,255,255,0.7)" />
					</view>
				</view>
				<view class="zone-head__action" @tap="isSelf ? onPublish() : onMessage()">
					{{ isSelf ? '发布说说' : '发消息' }}
				</view>
			</view>
		</view>

		<!-- Tab -->
		<view class="zone-tabs">
			<view
				class="zone-tab"
				:class="{ 'zone-tab--active': tab === 'feed' }"
				@tap="tab = 'feed'"
			>
				说说
			</view>
			<view
				class="zone-tab"
				:class="{ 'zone-tab--active': tab === 'album' }"
				@tap="tab = 'album'"
			>
				相册
			</view>
			<view
				class="zone-tab"
				:class="{ 'zone-tab--active': tab === 'guestbook' }"
				@tap="tab = 'guestbook'"
			>
				留言
				<text v-if="guestbook.length" class="zone-tab__badge">{{ guestbook.length }}</text>
			</view>
			<text class="zone-tabs__hint">{{ isSelf ? '我的空间' : `${user.name} 的空间` }}</text>
		</view>

		<!-- 说说 -->
		<view v-if="tab === 'feed'" class="zone-feed">
			<qq-moment-card
				v-for="moment in feed"
				:key="moment.id"
				:moment="moment"
				:show-all="true"
			/>
			<view v-if="!feed.length" class="zone-empty">
				<tn-empty mode="comment" show-tips>
					<template #tips>{{ isSelf ? '还没有发布说说' : 'TA 还没有发布说说' }}</template>
				</tn-empty>
			</view>
			<view class="zone-footer">空间内容为本地演示数据</view>
		</view>

		<!-- 相册 -->
		<view v-else-if="tab === 'album'" class="zone-album">
			<view class="zone-album__head">
				<view class="zone-album__head-info">
					<text class="zone-album__title">{{ albumTitle }}</text>
					<text class="zone-album__meta">{{ albumMeta }}</text>
				</view>
				<view v-if="isSelf" class="zone-album__manage" @tap="goZoneAlbums()">
					<tn-icon name="menu-set" size="13px" color="#7C5CFF" />
					<text>管理</text>
				</view>
			</view>

			<view v-if="!isSelf && albums.length" class="friend-album-grid">
				<view
					v-for="album in albums"
					:key="album.id"
					class="friend-album"
					@tap="openFriendAlbum(album)"
				>
					<image
						v-if="albumCover(album)"
						class="friend-album__image"
						:src="albumCover(album)"
						mode="aspectFill"
					/>
					<view v-else class="friend-album__placeholder">
						<tn-icon name="image" size="24px" color="rgba(255,255,255,0.66)" />
						<text>空相册</text>
					</view>
					<view class="friend-album__shade" />
					<view class="friend-album__badge">{{ album.photos.length }} 张</view>
					<view class="friend-album__meta">
						<text class="friend-album__name">{{ album.name }}</text>
						<text class="friend-album__desc">{{ album.description || '还没有写描述' }}</text>
					</view>
				</view>
			</view>

			<view v-else-if="photos.length" class="album-grid">
				<image
					v-for="(photo, index) in photos"
					:key="photo + index"
					class="album-item"
					:src="photo"
					mode="aspectFill"
					@tap="preview(index)"
				/>
			</view>
			<view v-else class="zone-empty">
				<tn-empty mode="data" show-tips>
					<template #tips>{{ isSelf ? '相册还是空的' : 'TA 还没有公开照片' }}</template>
				</tn-empty>
			</view>
			<view class="zone-footer">{{ photos.length }} 张照片</view>
		</view>

		<!-- 留言 -->
		<view v-else class="zone-guestbook">
			<view class="zone-guestbook__compose" @tap="onGuestbook">
				<qq-avatar
					:name="qqStore.user.name"
					:from="qqStore.user.avatarFrom"
					:to="qqStore.user.avatarTo"
					:size="34"
				/>
				<text class="zone-guestbook__compose-text">
					{{ isSelf ? '给自己的空间留一句话…' : `给 ${user.name} 留言…` }}
				</text>
				<view class="zone-guestbook__compose-btn">去留言</view>
			</view>

			<view v-if="guestbook.length" class="zone-guestbook__card">
				<view class="zone-guestbook__head">
					<text class="zone-guestbook__title">最新留言</text>
					<text class="zone-guestbook__count">共 {{ guestbook.length }} 条 · 今天 {{ guestbookToday }} 条</text>
				</view>

				<view
					v-for="entry in guestbook.slice(0, 3)"
					:key="entry.id"
					class="zone-guestbook__item"
				>
					<qq-avatar
						:name="findUser(entry.userId).name"
						:from="findUser(entry.userId).avatarFrom"
						:to="findUser(entry.userId).avatarTo"
						:size="32"
					/>
					<view class="zone-guestbook__item-body">
						<view class="zone-guestbook__item-line">
							<text class="zone-guestbook__item-name">
								{{ entry.userId === 'me' ? qqStore.user.name : findUser(entry.userId).name }}
							</text>
							<text class="zone-guestbook__item-time">{{ entry.day }} {{ entry.time }}</text>
						</view>
						<text class="zone-guestbook__item-content">{{ entry.content }}</text>
					</view>
				</view>

				<view class="zone-guestbook__more" @tap="onGuestbook">
					查看全部 {{ guestbook.length }} 条留言
					<tn-icon name="right" size="12px" color="tn-grey" />
				</view>
			</view>

			<view v-else class="zone-empty">
				<qq-empty
					icon="comment"
					title="留言板还是空的"
					:sub="isSelf ? '等朋友来踩踩，或者自己先写一句' : '来踩踩，留下第一句话'"
				/>
			</view>

			<view class="zone-footer">留言板为本地演示，内容会保存在当前浏览器</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.zone-page {
		padding-bottom: 24px;
	}

	.zone-head {
		position: relative;
		padding-bottom: 16px;
		overflow: hidden;
	}

	.zone-head :deep(.qq-navbar) {
		position: relative;
		z-index: 3;
	}

	.zone-head::after {
		content: '';
		position: absolute;
		right: -60px;
		top: -50px;
		width: 210px;
		height: 210px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.zone-head__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.16);
	}

	.zone-head__profile {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		padding: 6px 16px 0;
	}

	.zone-head__info {
		flex: 1;
		min-width: 0;
		margin-left: 12px;
	}

	.zone-head__name-row {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.zone-head__name {
		font-size: 19px;
		font-weight: 700;
		color: #ffffff;
	}

	.zone-head__vip {
		padding: 2px 5px;
		border-radius: 4px;
		background: linear-gradient(135deg, #ffe2a1, #f0bb4d);
		color: #4a3410;
		font-size: 9px;
		font-weight: 700;
	}

	.zone-head__desc {
		display: block;
		margin-top: 5px;
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.78);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.zone-head__stats {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 26px;
		padding: 16px 16px 0;
	}

	.zone-stat {
		display: flex;
		flex-direction: column;
	}

	.zone-stat--link {
		position: relative;
	}

	.zone-stat__label-line {
		display: flex;
		align-items: center;
		gap: 2px;
		margin-top: 4px;
	}

	.zone-stat__label-line .zone-stat__label {
		margin-top: 0;
	}

	.zone-stat__value {
		font-size: 16px;
		font-weight: 700;
		color: #ffffff;
		line-height: 1;
	}

	.zone-stat__label {
		margin-top: 4px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.7);
	}

	.zone-head__action {
		margin-left: auto;
		padding: 7px 14px;
		border-radius: 15px;
		background-color: rgba(255, 255, 255, 0.2);
		border: 1px solid rgba(255, 255, 255, 0.26);
		font-size: 11.5px;
		color: #ffffff;
	}

	.zone-tabs {
		display: flex;
		align-items: center;
		gap: 18px;
		padding: 12px 16px 10px;
		background-color: var(--qq-bg);
	}

	.zone-tab {
		position: relative;
		padding-bottom: 4px;
		font-size: 13.5px;
		color: var(--qq-text-2);
	}

	.zone-tab--active {
		font-size: 14.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.zone-tab--active::after {
		content: '';
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		bottom: 0;
		width: 16px;
		height: 3px;
		border-radius: 2px;
		background: linear-gradient(90deg, #18c0ff, #0a9ed8);
	}

	.zone-tab__badge {
		margin-left: 3px;
		padding: 0 4px;
		border-radius: 7px;
		background-color: var(--qq-line);
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.zone-tabs__hint {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.zone-feed {
		padding: 0 12px;
	}

	.zone-empty {
		padding: 50px 0;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.zone-album {
		padding: 0 12px;
	}

	.zone-album__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 14px;
		margin-bottom: 8px;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.zone-album__head-info {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.zone-album__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.zone-album__meta {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.zone-album__manage {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 5px 10px;
		border-radius: 999px;
		background-color: rgba(124, 92, 255, 0.12);
		font-size: 11.5px;
		color: #7c5cff;
	}

	.friend-album-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.friend-album {
		position: relative;
		overflow: hidden;
		width: calc(50% - 4px);
		aspect-ratio: 4 / 5;
		border-radius: 12px;
		background: linear-gradient(150deg, #8d84b7, #c38aa0);
	}

	.friend-album__image {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.friend-album__placeholder {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 5px;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.7);
	}

	.friend-album__shade {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgba(12, 15, 26, 0.12) 42%, rgba(12, 15, 26, 0.8) 100%);
	}

	.friend-album__badge {
		position: absolute;
		left: 8px;
		top: 8px;
		padding: 2px 6px;
		border-radius: 6px;
		background-color: rgba(10, 14, 24, 0.42);
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.86);
		backdrop-filter: blur(6px);
	}

	.friend-album__meta {
		position: absolute;
		left: 10px;
		right: 10px;
		bottom: 10px;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.friend-album__name {
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
		text-shadow: 0 1px 8px rgba(8, 12, 20, 0.35);
	}

	.friend-album__desc {
		overflow: hidden;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.7);
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.album-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 6px;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.album-item {
		width: calc(33.33% - 3px);
		aspect-ratio: 1;
		border-radius: 6px;
		background-color: var(--qq-bg);
	}

	.zone-footer {
		padding: 12px 0;
		text-align: center;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.zone-guestbook {
		padding: 0 12px;
	}

	.zone-guestbook__compose {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 10px 12px;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.zone-guestbook__compose-text {
		flex: 1;
		min-width: 0;
		font-size: 12px;
		color: var(--qq-text-4);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.zone-guestbook__compose-btn {
		padding: 5px 12px;
		border-radius: 11px;
		background: linear-gradient(135deg, #12b7f5, #0a9ddb);
		font-size: 11px;
		color: #ffffff;
	}

	.zone-guestbook__card {
		margin-top: 10px;
		padding: 2px 13px 4px;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.zone-guestbook__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px 1px 4px;
	}

	.zone-guestbook__title {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.zone-guestbook__count {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.zone-guestbook__item {
		display: flex;
		gap: 9px;
		padding: 9px 0;
		border-top: 1px solid var(--qq-line);
	}

	.zone-guestbook__item-body {
		flex: 1;
		min-width: 0;
	}

	.zone-guestbook__item-line {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}

	.zone-guestbook__item-name {
		font-size: 12px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.zone-guestbook__item-time {
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.zone-guestbook__item-content {
		display: block;
		margin-top: 3px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--qq-text);
		word-break: break-word;
	}

	.zone-guestbook__more {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		margin-top: 2px;
		padding: 9px 0;
		border-top: 1px solid var(--qq-line);
		font-size: 11px;
		color: var(--qq-text-3);
	}
</style>
