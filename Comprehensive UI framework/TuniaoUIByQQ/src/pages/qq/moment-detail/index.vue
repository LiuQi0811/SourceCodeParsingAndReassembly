<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		addComment,
		commentsVisibleToViewer,
		deleteMoment,
		editMoment,
		findUser,
		isContact,
		momentVisibilityLabel,
		qqStore,
		removeComment,
		setMomentVisibility,
		shareMomentToChat,
		sortedConversations,
		toggleCommentLike,
		toggleLike,
		zoneAlbumById,
		zoneAlbumCover,
		zoneAlbumPhotoByUrl,
	} from '@/qq/store'
	import type { QQComment, QQConversation, QQDynamicScope } from '@/qq/types'
	import { goUserDetail, goZoneAlbum } from '@/qq/router'
	import { zonePhotoOptions } from '@/qq/zone'

	const momentId = ref('')
	const draft = ref('')
	const likesOpen = ref(false)
	const moreOpen = ref(false)
	const moreMode = ref<'menu' | 'report'>('menu')
	const shareOpen = ref(false)
	const shareKeyword = ref('')
	const shareSelected = ref<string[]>([])
	const viewerOpen = ref(false)
	const viewerIndex = ref(0)
	const composerFocused = ref(false)
	const commentInput = ref<any>(null)
	const replyTarget = ref<{ commentId: string; userId: string; name: string } | null>(null)
	const reportReasons = ['垃圾广告', '不实信息', '侵权内容']
	const confirmState = ref<{
		kind: 'comment' | 'moment'
		title: string
		content: string
		comment?: QQComment
	} | null>(null)
	const scopeOpen = ref(false)
	const scopeDraft = ref<QQDynamicScope>('all')
	const MOMENT_SCOPES: Array<{
		id: QQDynamicScope
		label: string
		desc: string
		icon: string
	}> = [
		{ id: 'all', label: '公开', desc: '所有人可见', icon: 'my' },
		{ id: 'friend', label: '好友', desc: '好友可见', icon: 'team' },
		{ id: 'self', label: '仅自己', desc: '只有我能看到', icon: 'lock' },
	]
	const editOpen = ref(false)
	const editText = ref('')
	const editImages = ref<string[]>([])
	const editLocation = ref('')
	const EDIT_IMAGES = zonePhotoOptions.map((photo) => photo.url)
	const EDIT_LOCATIONS = [
		{ value: '', label: '不显示' },
		{ value: '江苏 · 徐州', label: '江苏 · 徐州' },
		{ value: '徐州 · 云龙湖', label: '徐州 · 云龙湖' },
		{ value: '徐州 · 美术馆', label: '徐州 · 美术馆' },
	]
	const editLocationOptions = computed(() => {
		if (!editLocation.value) return EDIT_LOCATIONS
		if (EDIT_LOCATIONS.some((item) => item.value === editLocation.value)) return EDIT_LOCATIONS
		return [EDIT_LOCATIONS[0], { value: editLocation.value, label: editLocation.value }, ...EDIT_LOCATIONS.slice(1)]
	})
	const editDirty = computed(() => {
		const current = moment.value
		if (!current) return false
		return (
			editText.value.trim() !== current.content.trim() ||
			editImages.value.length !== current.images.length ||
			editImages.value.some((image, index) => image !== current.images[index]) ||
			editLocation.value !== (current.location || '')
		)
	})
	const editCanSave = computed(
		() => editDirty.value && (!!editText.value.trim() || editImages.value.length > 0)
	)
	const editImageChoices = computed(() => {
		const extra = editImages.value.filter((image) => !EDIT_IMAGES.includes(image))
		return extra.length ? [...extra, ...EDIT_IMAGES] : EDIT_IMAGES
	})

	onLoad((options: any) => {
		momentId.value = options?.id ? String(options.id) : ''
	})

	const moment = computed(() => qqStore.moments.find((item) => item.id === momentId.value) || null)
	const author = computed(() => (moment.value ? findUser(moment.value.userId) : qqStore.user))
	const contentText = computed(() => moment.value?.content.trim() || '分享了一张照片')
	const imageLayout = computed(() => `moment-detail__images--${Math.min(4, moment.value?.images.length || 0)}`)
	const viewerImages = computed(() => moment.value?.images || [])
	const likeSamples = computed(() => {
		if (!moment.value || !moment.value.likes) return []
		const others = qqStore.contacts.filter((user) => user.id !== moment.value?.userId)
		const list = moment.value.liked ? [qqStore.user, ...others] : others
		return list.slice(0, Math.min(6, moment.value.likes))
	})
	const likePreview = computed(() => likeSamples.value.slice(0, 3))
	const likeExtra = computed(() =>
		moment.value ? Math.max(0, moment.value.likes - likeSamples.value.length) : 0
	)
	const likeSummary = computed(() => {
		const count = moment.value?.likes || 0
		return count ? `${count} 人觉得很赞` : '还没有人点赞'
	})
	const composerPlaceholder = computed(() => (replyTarget.value ? `回复 ${replyTarget.value.name}…` : '说点什么…'))
	const canDeleteAllComments = computed(() => moment.value?.userId === 'me')
	const isOwnMoment = computed(() => moment.value?.userId === 'me')
	const visibleComments = computed(() =>
		moment.value ? commentsVisibleToViewer(moment.value.comments) : []
	)
	const commentThreads = computed(() => {
		const comments = visibleComments.value
		return comments
			.filter((comment) => !comment.replyToId)
			.map((comment) => ({
				comment,
				replies: comments.filter((reply) => reply.replyToId === comment.id),
			}))
	})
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
	const shareSub = computed(() => {
		if (!moment.value) return ''
		const parts = [isOwnMoment.value ? '我' : author.value.name, moment.value.time]
		if (moment.value.albumName) parts.push(`来自「${moment.value.albumName}」`)
		return parts.join(' · ')
	})
	const showVisibility = computed(
		() => !!moment.value?.visibility && moment.value.visibility !== 'all'
	)
	const sourceAlbum = computed(() =>
		moment.value?.albumId
			? zoneAlbumById(moment.value.userId || 'me', moment.value.albumId)
			: undefined
	)
	const sourceCurrentPhoto = computed(() => {
		if (!moment.value?.images.length) return undefined
		return zoneAlbumPhotoByUrl(moment.value.userId || 'me', moment.value.images[0])
	})
	const sourceRelocatedAlbum = computed(() => {
		const current = sourceCurrentPhoto.value?.album
		if (!current) return undefined
		if (sourceAlbum.value && current.id === sourceAlbum.value.id) return undefined
		return current
	})
	const sourceTargetAlbum = computed(() => sourceRelocatedAlbum.value || sourceAlbum.value)
	const albumSourceDeleted = computed(
		() => !!moment.value?.albumDeleted && !sourceRelocatedAlbum.value
	)
	const albumSourceCover = computed(
		() =>
			sourceCurrentPhoto.value?.photo.url ||
			(sourceAlbum.value ? zoneAlbumCover(sourceAlbum.value) : '')
	)
	const albumSourceText = computed(() => {
		if (!moment.value) return ''
		if (moment.value.albumDeleted) {
			if (sourceRelocatedAlbum.value) {
				return `原相册「${moment.value.albumName}」已删除 · 照片移至「${sourceRelocatedAlbum.value.name}」`
			}
			return `原相册「${moment.value.albumName}」已删除`
		}
		if (sourceAlbum.value) {
			if (sourceRelocatedAlbum.value) {
				return `来自相册「${sourceAlbum.value.name}」·移至「${sourceRelocatedAlbum.value.name}」`
			}
			return `来自相册「${sourceAlbum.value.name}」 · 共 ${sourceAlbum.value.photos.length} 张`
		}
		if (sourceRelocatedAlbum.value) {
			return `照片在「${sourceRelocatedAlbum.value.name}」`
		}
		return `来自相册「${moment.value.albumName}」`
	})
	const visibilityLabel = computed(() => momentVisibilityLabel(moment.value?.visibility))
	const scopeDraftLabel = computed(() => momentVisibilityLabel(scopeDraft.value))
	const isDeletedFriendMoment = computed(
		() => !!moment.value && moment.value.userId !== 'me' && !isContact(moment.value.userId)
	)
	const canViewMoment = computed(
		() =>
			!moment.value ||
			moment.value.userId === 'me' ||
			(moment.value.visibility !== 'self' && !isDeletedFriendMoment.value)
	)
	const missingTitle = computed(() => {
		if (!moment.value) return '这条说说不存在'
		if (isDeletedFriendMoment.value) return '该好友动态不可见'
		return '这条说说仅作者可见'
	})
	const missingSub = computed(() => {
		if (!moment.value) return '可能已经被删除，请返回动态'
		if (isDeletedFriendMoment.value) return '删除好友后不再展示对方动态'
		return '仅自己可见的内容不会向好友展示'
	})

	function openAuthor() {
		if (!moment.value || moment.value.userId === 'me') return
		goUserDetail(moment.value.userId)
	}

	function openAlbum() {
		if (!moment.value?.albumId) return
		const targetAlbum = sourceTargetAlbum.value
		if (!targetAlbum) {
			if (moment.value.albumDeleted) uni.showToast({ title: '原相册已删除', icon: 'none' })
			return
		}
		const targetPhotoId =
			sourceCurrentPhoto.value?.album.id === targetAlbum.id ? sourceCurrentPhoto.value.photo.id : ''
		goZoneAlbum(targetAlbum.id, moment.value.userId || 'me', targetPhotoId)
	}

	function openImageViewer(index: number) {
		if (!moment.value?.images.length) return
		viewerIndex.value = Math.min(Math.max(index, 0), moment.value.images.length - 1)
		viewerOpen.value = true
	}

	function closeImageViewer() {
		viewerOpen.value = false
		viewerIndex.value = 0
	}

	function onLike() {
		if (!moment.value) return
		toggleLike(moment.value.id)
	}

	function onCommentLike(comment: QQComment) {
		if (!moment.value) return
		toggleCommentLike(moment.value.id, comment.id)
	}

	function openLikes() {
		if (!moment.value?.likes) return
		likesOpen.value = true
	}

	function focusComment() {
		composerFocused.value = false
		setTimeout(() => {
			composerFocused.value = true
			commentInput.value?.focus?.()
		}, 60)
	}

	function startReply(comment: QQComment) {
		replyTarget.value = {
			commentId: comment.replyToId || comment.id,
			userId: comment.userId,
			name: commentUser(comment.userId).name,
		}
		focusComment()
	}

	function cancelReply() {
		replyTarget.value = null
	}

	function canDeleteComment(comment: QQComment) {
		return comment.userId === 'me' || canDeleteAllComments.value
	}

	function deleteComment(comment: QQComment) {
		if (!moment.value || !canDeleteComment(comment)) return
		confirmState.value = {
			kind: 'comment',
			title: '删除评论',
			content: `确定删除「${commentUser(comment.userId).name}」的这条评论？`,
			comment
		}
	}

	function closeConfirm() {
		confirmState.value = null
	}

	function doConfirmDelete() {
		const target = confirmState.value
		const current = moment.value
		if (!target || !current) return
		confirmState.value = null
		if (target.kind === 'comment' && target.comment) {
			removeComment(current.id, target.comment.id)
			if (replyTarget.value?.commentId === target.comment.id) replyTarget.value = null
			uni.showToast({ title: '评论已删除', icon: 'none' })
			return
		}
		if (target.kind === 'moment') {
			removeMomentAfterConfirm(current.id)
		}
	}

	function removeMomentAfterConfirm(id: string) {
		if (!deleteMoment(id)) return
		uni.showToast({ title: '说说已删除', icon: 'none' })
		setTimeout(() => uni.reLaunch({ url: '/pages/qq/dynamic/index' }), 700)
	}

	function submitComment() {
		if (!moment.value) return
		if (!draft.value.trim()) {
			uni.showToast({ title: '先写一句评论', icon: 'none' })
			return
		}
		const text = draft.value.trim()
		const content = replyTarget.value ? `回复 @${replyTarget.value.name}：${text}` : text
		addComment(moment.value.id, content, replyTarget.value?.commentId)
		draft.value = ''
		replyTarget.value = null
		composerFocused.value = false
		commentInput.value?.blur?.()
	}

	function openCommentUser(userId: string) {
		if (userId === 'me') return
		goUserDetail(userId)
	}

	function commentUser(userId: string) {
		return findUser(userId)
	}

	function openSharePanel() {
		if (!moment.value) return
		if (moment.value.visibility === 'self') {
			uni.showToast({ title: '仅自己可见的说说不能转发', icon: 'none' })
			return
		}
		likesOpen.value = false
		moreOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
		shareOpen.value = true
	}

	function closeSharePanel() {
		shareOpen.value = false
		shareKeyword.value = ''
		shareSelected.value = []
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
		if (!moment.value) return
		if (!shareSelected.value.length) {
			uni.showToast({ title: '先选择要转发的聊天', icon: 'none' })
			return
		}
		const names: string[] = []
		for (const convId of shareSelected.value) {
			const conv = sortedConversations.value.find((item) => item.id === convId)
			if (!conv) continue
			const card = shareMomentToChat(moment.value, convId)
			if (card) names.push(conv.name)
		}
		if (!names.length) {
			closeSharePanel()
			uni.showToast({ title: '仅自己可见的说说不能转发', icon: 'none' })
			return
		}
		closeSharePanel()
		uni.showToast({
			title: names.length === 1 ? `已转发到「${names[0]}」` : `已转发到 ${names.length} 个聊天`,
			icon: 'none',
		})
	}

	function openMore() {
		likesOpen.value = false
		shareOpen.value = false
		moreMode.value = 'menu'
		moreOpen.value = true
	}

	function openMomentScope() {
		if (!moment.value || !isOwnMoment.value) return
		moreOpen.value = false
		likesOpen.value = false
		shareOpen.value = false
		scopeDraft.value = moment.value.visibility || 'all'
		scopeOpen.value = true
	}

	function saveMomentScope() {
		if (!moment.value) return
		const applied = setMomentVisibility(moment.value.id, scopeDraft.value)
		scopeOpen.value = false
		uni.showToast({
			title: applied
				? `已设为「${momentVisibilityLabel(scopeDraft.value)}」`
				: '修改失败，请重试',
			icon: 'none',
		})
	}

	function openMomentEdit() {
		if (!moment.value || !isOwnMoment.value) return
		moreOpen.value = false
		likesOpen.value = false
		shareOpen.value = false
		editText.value = moment.value.content
		editImages.value = [...moment.value.images]
		editLocation.value = moment.value.location || ''
		editOpen.value = true
	}

	function toggleEditImage(image: string) {
		if (editImages.value.includes(image)) {
			editImages.value = editImages.value.filter((item) => item !== image)
			return
		}
		if (editImages.value.length >= 4) {
			uni.showToast({ title: '最多选择 4 张配图', icon: 'none' })
			return
		}
		editImages.value = [...editImages.value, image]
	}

	function saveMomentEdit() {
		if (!moment.value || !editCanSave.value) return
		const applied = editMoment(moment.value.id, editText.value, editImages.value, editLocation.value)
		if (!applied) {
			uni.showToast({ title: '保存失败，请检查内容', icon: 'none' })
			return
		}
		editOpen.value = false
		uni.showToast({ title: '说说已编辑', icon: 'none' })
	}

	function openReport() {
		moreMode.value = 'report'
	}

	function submitReport() {
		moreOpen.value = false
		moreMode.value = 'menu'
		uni.showToast({ title: '已提交举报（演示）', icon: 'none' })
	}

	function copyMomentText() {
		if (!moment.value) return
		moreOpen.value = false
		uni.setClipboardData({
			data: contentText.value,
			success: () => uni.showToast({ title: '说说文字已复制', icon: 'none' }),
			fail: () => uni.showToast({ title: '复制失败，请手动选择', icon: 'none' }),
		})
	}

	function deleteOwnMoment() {
		const id = moment.value?.id
		if (!id || !isOwnMoment.value) return
		moreOpen.value = false
		confirmState.value = {
			kind: 'moment',
			title: '删除说说',
			content: '删除后这条说说、配图和评论都会从本地演示快照中移除，且不可恢复。'
		}
	}

	function backFromMissing() {
		uni.navigateBack({
			fail: () => uni.reLaunch({ url: '/pages/qq/dynamic/index' }),
		})
	}
</script>

<template>
	<view class="qq-page moment-detail-page">
		<qq-navbar title="说说详情" />

		<template v-if="moment && canViewMoment">
			<scroll-view scroll-y class="moment-detail-scroll">
				<view class="moment-detail-card">
					<view class="moment-detail-head">
						<view class="moment-detail-author" @tap="openAuthor">
							<qq-avatar
								:name="author.name"
								:from="author.avatarFrom"
								:to="author.avatarTo"
								:text="author.avatarText"
								:size="44"
							/>
							<view class="moment-detail-author__meta">
								<view class="qq-flex">
									<text class="moment-detail-author__name">{{ author.name }}</text>
									<text v-if="author.vip" class="qq-vip">SVIP</text>
									<text v-if="author.online" class="moment-detail-author__online">在线</text>
								</view>
								<view class="moment-detail-author__subline">
									<text class="moment-detail-author__time">{{ moment.time }}</text>
									<text v-if="moment.edited" class="moment-detail-edited">已编辑</text>
									<text
										v-if="showVisibility"
										class="moment-detail-scope"
										:class="{ 'moment-detail-scope--self': moment.visibility === 'self' }"
									>
										{{ visibilityLabel }}
									</text>
								</view>
							</view>
						</view>
						<view class="moment-detail-more" @tap="openMore">
							<tn-icon name="more-horizontal" size="19px" color="tn-grey" />
						</view>
					</view>

					<text class="moment-detail-content">{{ contentText }}</text>

					<view
						v-if="moment.albumName"
						class="moment-detail-album"
						:class="{
							'moment-detail-album--link': !!moment.albumId && !!sourceTargetAlbum,
							'moment-detail-album--deleted': albumSourceDeleted,
						}"
						@tap.stop="openAlbum"
					>
						<image
							v-if="albumSourceCover && !albumSourceDeleted"
							class="moment-detail-album-cover"
							:src="albumSourceCover"
							mode="aspectFill"
						/>
						<tn-icon
							v-else
							name="camera"
							size="13px"
							:color="albumSourceDeleted ? '#9AA0A8' : '#5B8FB9'"
						/>
						<text class="moment-detail-album__text">{{ albumSourceText }}</text>
						<tn-icon
							v-if="moment.albumId && !!sourceTargetAlbum"
							name="right"
							size="10px"
							color="#5B8FB9"
						/>
					</view>

					<view
						v-if="moment.images.length"
						class="moment-detail-images"
						:class="imageLayout"
					>
						<image
							v-for="(image, index) in moment.images"
							:key="image"
							class="moment-detail-image"
							:src="image"
							mode="aspectFill"
							@tap="openImageViewer(index)"
						/>
					</view>

					<view v-if="moment.location" class="moment-detail-location">
						<tn-icon name="location" size="13px" color="tn-blue" />
						<text>{{ moment.location }}</text>
					</view>

					<view class="moment-detail-actions">
						<view
							class="moment-detail-action"
							:class="{ 'moment-detail-action--liked': moment.liked }"
							@tap="onLike"
						>
							<tn-icon
								:name="moment.liked ? 'like-fill' : 'like'"
								size="19px"
								:color="moment.liked ? '#FA5151' : '#7C828C'"
							/>
							<text>{{ moment.likes || '点赞' }}</text>
						</view>
						<view class="moment-detail-action" @tap="focusComment">
							<tn-icon name="comment" size="19px" color="#7C828C" />
							<text>{{ visibleComments.length || '评论' }}</text>
						</view>
						<view class="moment-detail-action moment-detail-action--muted" @tap="openSharePanel">
							<tn-icon name="share-triangle" size="19px" color="#9AA0A8" />
							<text>转发</text>
						</view>
					</view>
				</view>

				<view
					class="moment-detail-likes"
					:class="{ 'moment-detail-likes--empty': !moment.likes }"
					@tap="openLikes"
				>
					<view v-if="likePreview.length" class="moment-detail-likes__avatars">
						<qq-avatar
							v-for="user in likePreview"
							:key="user.id"
							class="moment-detail-likes__avatar"
							:name="user.name"
							:from="user.avatarFrom"
							:to="user.avatarTo"
							:text="user.avatarText"
							:size="24"
						/>
					</view>
					<text class="moment-detail-likes__text">{{ likeSummary }}</text>
					<text v-if="likeExtra" class="moment-detail-likes__extra">还有 {{ likeExtra }} 人</text>
					<tn-icon
						v-if="moment.likes"
						name="right"
						size="13px"
						color="tn-grey"
						class="moment-detail-likes__arrow"
					/>
				</view>

				<view class="moment-detail-comments">
					<view class="moment-detail-comments__head">
						<text class="moment-detail-comments__title">评论</text>
						<text class="moment-detail-comments__count">{{ visibleComments.length }}</text>
					</view>

					<view v-if="commentThreads.length" class="moment-detail-comment-list">
						<view
							v-for="thread in commentThreads"
							:key="thread.comment.id"
							class="moment-detail-comment-thread"
						>
							<view class="moment-detail-comment">
								<view class="moment-detail-comment__avatar" @tap="openCommentUser(thread.comment.userId)">
									<qq-avatar
										:name="commentUser(thread.comment.userId).name"
										:from="commentUser(thread.comment.userId).avatarFrom"
										:to="commentUser(thread.comment.userId).avatarTo"
										:text="commentUser(thread.comment.userId).avatarText"
										:size="30"
									/>
								</view>
								<view class="moment-detail-comment__body">
									<view class="moment-detail-comment__top">
										<text class="moment-detail-comment__name" @tap="openCommentUser(thread.comment.userId)">
											{{ commentUser(thread.comment.userId).name }}
										</text>
										<text class="moment-detail-comment__time">{{ thread.comment.time }}</text>
									</view>
									<text class="moment-detail-comment__text">{{ thread.comment.content }}</text>
									<view class="moment-detail-comment__actions">
										<text class="moment-detail-comment__action" @tap.stop="startReply(thread.comment)">回复</text>
										<text
											v-if="canDeleteComment(thread.comment)"
											class="moment-detail-comment__action moment-detail-comment__action--danger"
											@tap.stop="deleteComment(thread.comment)"
										>
											删除
										</text>
										<view
											class="moment-detail-comment__like"
											:class="{ 'moment-detail-comment__like--active': thread.comment.liked }"
											@tap.stop="onCommentLike(thread.comment)"
										>
											<tn-icon
												:name="thread.comment.liked ? 'like-fill' : 'like'"
												size="13px"
												:color="thread.comment.liked ? '#FA5151' : '#9AA0A8'"
											/>
											<text>{{ thread.comment.likes || '赞' }}</text>
										</view>
									</view>
								</view>
							</view>

							<view v-if="thread.replies.length" class="moment-detail-replies">
								<view
									v-for="reply in thread.replies"
									:key="reply.id"
									class="moment-detail-comment moment-detail-comment--reply"
								>
									<view class="moment-detail-comment__avatar" @tap="openCommentUser(reply.userId)">
										<qq-avatar
											:name="commentUser(reply.userId).name"
											:from="commentUser(reply.userId).avatarFrom"
											:to="commentUser(reply.userId).avatarTo"
											:text="commentUser(reply.userId).avatarText"
											:size="24"
										/>
									</view>
									<view class="moment-detail-comment__body">
										<view class="moment-detail-comment__top">
											<text class="moment-detail-comment__name" @tap="openCommentUser(reply.userId)">
												{{ commentUser(reply.userId).name }}
											</text>
											<text class="moment-detail-comment__time">{{ reply.time }}</text>
										</view>
										<text class="moment-detail-comment__text">{{ reply.content }}</text>
										<view class="moment-detail-comment__actions">
											<text class="moment-detail-comment__action" @tap.stop="startReply(reply)">回复</text>
											<text
												v-if="canDeleteComment(reply)"
												class="moment-detail-comment__action moment-detail-comment__action--danger"
												@tap.stop="deleteComment(reply)"
											>
												删除
											</text>
											<view
												class="moment-detail-comment__like"
												:class="{ 'moment-detail-comment__like--active': reply.liked }"
												@tap.stop="onCommentLike(reply)"
											>
												<tn-icon
													:name="reply.liked ? 'like-fill' : 'like'"
													size="12px"
													:color="reply.liked ? '#FA5151' : '#9AA0A8'"
												/>
												<text>{{ reply.likes || '赞' }}</text>
											</view>
										</view>
									</view>
								</view>
							</view>
						</view>
					</view>

					<view v-else class="moment-detail-comment-empty">
						<tn-icon name="comment" size="24px" color="tn-grey" />
						<text>还没有评论，来说第一句</text>
					</view>
				</view>

				<view class="moment-detail-footer">评论与点赞只保存在当前浏览器的演示快照里</view>
			</scroll-view>

			<view class="moment-composer">
				<view v-if="replyTarget" class="moment-composer__reply">
					<text class="moment-composer__reply-text">
						正在回复 <text class="moment-composer__reply-name">@{{ replyTarget.name }}</text>
					</text>
					<view class="moment-composer__reply-close" @tap="cancelReply">
						<tn-icon name="close" size="11px" color="tn-grey" />
					</view>
				</view>
				<view class="moment-composer__row">
					<input
						ref="commentInput"
						v-model="draft"
						class="moment-composer__input"
						:focus="composerFocused"
						confirm-type="send"
						:placeholder="composerPlaceholder"
						placeholder-class="moment-composer__placeholder"
						@confirm="submitComment"
					/>
					<view
						class="moment-composer__send"
						:class="{ 'moment-composer__send--active': draft.trim() }"
						@tap="submitComment"
					>
						发送
					</view>
				</view>
			</view>

			<view v-if="likesOpen" class="moment-like-mask" @tap="likesOpen = false">
				<view class="moment-like-sheet" @tap.stop>
					<view class="moment-like-sheet__handle" />
					<view class="moment-like-sheet__head">
						<text class="moment-like-sheet__title">点赞的人</text>
						<text class="moment-like-sheet__count">{{ moment.likes }} 人</text>
					</view>
					<scroll-view scroll-y class="moment-like-sheet__list">
						<view
							v-for="user in likeSamples"
							:key="user.id"
							class="moment-like-person"
							@tap="openCommentUser(user.id)"
						>
							<qq-avatar
								:name="user.name"
								:from="user.avatarFrom"
								:to="user.avatarTo"
								:text="user.avatarText"
								:size="36"
							/>
							<view class="moment-like-person__body">
								<text class="moment-like-person__name">{{ user.name }}</text>
								<text class="moment-like-person__desc">
									{{ user.id === 'me' ? '我' : '好友' }} · 赞过这条说说
								</text>
							</view>
							<tn-icon name="like-fill" size="14px" color="#FA5151" />
						</view>
						<view v-if="likeExtra" class="moment-like-sheet__extra">
							还有 {{ likeExtra }} 人没有展示
						</view>
						<text class="moment-like-sheet__note">演示环境只展示部分本地联系人</text>
					</scroll-view>
				</view>
			</view>

			<view v-if="shareOpen && moment" class="moment-share-mask" @tap="closeSharePanel">
				<view class="moment-share-sheet" @tap.stop>
					<view class="moment-share-sheet__handle" />
					<view class="moment-share-sheet__head">
						<view class="moment-share-sheet__head-info">
							<text class="moment-share-sheet__title">转发这条说说</text>
							<text class="moment-share-sheet__sub">可多选聊天，确认后一起发送</text>
						</view>
						<view class="moment-share-sheet__close" @tap="closeSharePanel">
							<tn-icon name="close" size="15px" color="tn-grey" />
						</view>
					</view>

					<view class="moment-share-preview">
						<image
							v-if="moment.images[0]"
							class="moment-share-preview__thumb"
							:src="moment.images[0]"
							mode="aspectFill"
						/>
						<view v-else class="moment-share-preview__icon">
							<tn-icon name="message" size="20px" color="#FFFFFF" />
						</view>
						<view class="moment-share-preview__body">
							<text class="moment-share-preview__text">{{ contentText }}</text>
							<text class="moment-share-preview__meta">{{ shareSub }}</text>
						</view>
						<text class="moment-share-preview__tag">说说</text>
					</view>

					<view class="moment-share-search">
						<tn-icon name="search" size="13px" color="tn-grey" />
						<input
							v-model="shareKeyword"
							class="moment-share-search__input"
							confirm-type="search"
							placeholder="搜索好友或群聊"
							placeholder-class="moment-share-search__placeholder"
						/>
						<view v-if="shareKeyword" class="moment-share-search__clear" @tap.stop="shareKeyword = ''">
							<tn-icon name="close" size="9px" color="#FFFFFF" />
						</view>
					</view>

					<text class="moment-share-tip">会以一张说说卡片发送，点开后回到这条说说。</text>

					<scroll-view class="moment-share-list" scroll-y :show-scrollbar="false">
						<view
							v-for="conv in shareTargets"
							:key="conv.id"
							class="moment-share-row"
							:class="{ 'moment-share-row--selected': shareSelected.includes(conv.id) }"
							@tap="toggleShareTarget(conv)"
						>
							<qq-avatar
								:name="conv.name"
								:from="conv.avatarFrom"
								:to="conv.avatarTo"
								:text="conv.name.slice(0, 1)"
								:size="38"
							/>
							<view class="moment-share-row__main">
								<text class="moment-share-row__name">{{ conv.name }}</text>
								<text class="moment-share-row__meta">
									{{ conv.type === 'group' ? '群聊' : '单聊' }}
									<text v-if="conv.members"> · {{ conv.members }} 人</text>
								</text>
							</view>
							<view
								class="moment-share-check"
								:class="{ 'moment-share-check--on': shareSelected.includes(conv.id) }"
							>
								<tn-icon
									v-if="shareSelected.includes(conv.id)"
									name="check"
									size="12px"
									color="#FFFFFF"
								/>
							</view>
						</view>
						<view v-if="!shareTargets.length" class="moment-share-empty">
							没有找到相关聊天
						</view>
					</scroll-view>

					<view class="moment-share-foot">
						<view class="moment-share-foot__info">
							<text class="moment-share-foot__count">
								{{ shareSelected.length ? `已选 ${shareSelected.length} 个聊天` : '选择要转发的聊天' }}
							</text>
							<text class="moment-share-foot__hint">搜索不会清空已选</text>
						</view>
						<view
							class="moment-share-foot__btn"
							:class="{ 'moment-share-foot__btn--disabled': !shareSelected.length }"
							@tap="sendShareTargets"
						>
							转发
						</view>
					</view>
				</view>
			</view>

			<view v-if="moreOpen" class="moment-more-mask" @tap="moreOpen = false">
				<view class="moment-more-sheet" @tap.stop>
					<view class="moment-more-sheet__handle" />
					<view class="moment-more-sheet__head">
						<text class="moment-more-sheet__title">{{ moreMode === 'menu' ? '更多操作' : '举报这条说说' }}</text>
						<text class="moment-more-sheet__sub">
							{{ moreMode === 'menu' ? '仅影响当前浏览器的本地演示' : '请选择举报原因，演示环境不会真正提交' }}
						</text>
					</view>
					<view v-if="moreMode === 'menu'" class="moment-more-action" @tap="copyMomentText">
						<view class="moment-more-action__icon moment-more-action__icon--copy">
							<tn-icon name="copy" size="17px" color="#5B8FB9" />
						</view>
						<text class="moment-more-action__text">复制说说文字</text>
						<tn-icon name="right" size="11px" color="tn-grey" />
					</view>
					<view v-if="moreMode === 'menu' && isOwnMoment" class="moment-more-action" @tap="openMomentEdit">
						<view class="moment-more-action__icon moment-more-action__icon--edit">
							<tn-icon name="edit" size="17px" color="#12B7F5" />
						</view>
						<text class="moment-more-action__text">编辑这条说说</text>
						<tn-icon name="right" size="11px" color="tn-grey" />
					</view>
					<view v-if="moreMode === 'menu' && !isOwnMoment" class="moment-more-action" @tap="openReport">
						<view class="moment-more-action__icon moment-more-action__icon--report">
							<tn-icon name="warning" size="17px" color="#F0A020" />
						</view>
						<text class="moment-more-action__text">举报这条说说</text>
						<tn-icon name="right" size="11px" color="tn-grey" />
					</view>
					<view v-if="moreMode === 'menu' && isOwnMoment" class="moment-more-action" @tap="openMomentScope">
						<view class="moment-more-action__icon moment-more-action__icon--scope">
							<tn-icon name="lock" size="17px" color="#12B7F5" />
						</view>
						<text class="moment-more-action__text">修改可见范围</text>
						<text class="moment-more-action__value">{{ visibilityLabel }}</text>
						<tn-icon name="right" size="11px" color="tn-grey" />
					</view>
					<view v-if="moreMode === 'menu' && isOwnMoment" class="moment-more-action" @tap="deleteOwnMoment">
						<view class="moment-more-action__icon moment-more-action__icon--danger">
							<tn-icon name="delete" size="17px" color="#FA5151" />
						</view>
						<text class="moment-more-action__text moment-more-action__text--danger">删除这条说说</text>
						<tn-icon name="right" size="11px" color="tn-grey" />
					</view>

					<view v-if="moreMode === 'report'">
						<view
							v-for="reason in reportReasons"
							:key="reason"
							class="moment-more-action"
							@tap="submitReport"
						>
							<view class="moment-more-action__icon moment-more-action__icon--report">
								<tn-icon name="warning" size="16px" color="#F0A020" />
							</view>
							<text class="moment-more-action__text">{{ reason }}</text>
							<tn-icon name="right" size="11px" color="tn-grey" />
						</view>
						<view class="moment-more-action moment-more-action--cancel" @tap="moreOpen = false">
							<text class="moment-more-action__text moment-more-action__text--cancel">取消</text>
						</view>
					</view>
				</view>
			</view>

			<view v-if="scopeOpen" class="moment-scope-mask" @tap="scopeOpen = false">
				<view class="moment-scope-sheet" @tap.stop>
					<view class="moment-scope-sheet__handle" />
					<view class="moment-scope-sheet__head">
						<text class="moment-scope-sheet__title">修改可见范围</text>
						<text class="moment-scope-sheet__sub">
							当前为「{{ visibilityLabel }}」，保存后立即生效
						</text>
					</view>
					<view class="moment-scope-options">
						<view
							v-for="item in MOMENT_SCOPES"
							:key="item.id"
							class="moment-scope-option"
							:class="{ 'moment-scope-option--active': scopeDraft === item.id }"
							@tap="scopeDraft = item.id"
						>
							<view
								class="moment-scope-option__icon"
								:class="{ 'moment-scope-option__icon--active': scopeDraft === item.id }"
							>
								<tn-icon
									:name="item.icon"
									size="17px"
									:color="scopeDraft === item.id ? '#12B7F5' : '#9AA0A8'"
								/>
							</view>
							<view class="moment-scope-option__body">
								<text class="moment-scope-option__label">{{ item.label }}</text>
								<text class="moment-scope-option__desc">{{ item.desc }}</text>
							</view>
							<tn-icon
								v-if="scopeDraft === item.id"
								name="check"
								size="13px"
								color="#12B7F5"
							/>
						</view>
					</view>
					<text class="moment-scope-tip">
						仅自己可见不会出现在好友空间，也不能转发到聊天；已经发到聊天的旧卡片不会撤回。
					</text>
					<view class="moment-scope-save" @tap="saveMomentScope">
						保存为「{{ scopeDraftLabel }}」
					</view>
				</view>
			</view>

			<view v-if="editOpen && moment" class="moment-edit-mask" @tap="editOpen = false">
				<view class="moment-edit-sheet" @tap.stop>
					<view class="moment-edit-sheet__handle" />
					<view class="moment-edit-head">
						<view class="moment-edit-head__info">
							<text class="moment-edit-head__title">编辑说说</text>
							<text class="moment-edit-head__sub">点赞和评论会保留，仅修改内容本身</text>
						</view>
						<view class="moment-edit-head__close" @tap="editOpen = false">
							<tn-icon name="close" size="14px" color="tn-grey" />
						</view>
					</view>

					<view class="moment-edit-body">
						<view class="moment-edit-text-wrap">
							<textarea
								v-model="editText"
								class="moment-edit-text"
								maxlength="200"
								:auto-height="true"
								placeholder="写点什么…"
								placeholder-class="moment-edit-text__placeholder"
							/>
							<text class="moment-edit-count">{{ editText.length }}/200</text>
						</view>

						<view class="moment-edit-section">
							<view class="moment-edit-section__head">
								<text class="moment-edit-section__label">配图</text>
								<text class="moment-edit-section__count">{{ editImages.length }}/4</text>
							</view>
							<view class="moment-edit-images">
								<view
									v-for="image in editImageChoices"
									:key="image"
									class="moment-edit-image"
									:class="{ 'moment-edit-image--active': editImages.includes(image) }"
									@tap="toggleEditImage(image)"
								>
									<image class="moment-edit-image__img" :src="image" mode="aspectFill" />
									<view v-if="editImages.includes(image)" class="moment-edit-image__check">
										<tn-icon name="check" size="10px" color="#FFFFFF" />
									</view>
								</view>
							</view>
						</view>

						<view class="moment-edit-section">
							<view class="moment-edit-section__head">
								<text class="moment-edit-section__label">所在位置</text>
								<text class="moment-edit-section__count">{{ editLocation || '不显示' }}</text>
							</view>
							<view class="moment-edit-locations">
								<view
									v-for="item in editLocationOptions"
									:key="item.value || 'none'"
									class="moment-edit-location"
									:class="{ 'moment-edit-location--active': editLocation === item.value }"
									@tap="editLocation = item.value"
								>
									<tn-icon
										v-if="item.value"
										name="location"
										size="12px"
										:color="editLocation === item.value ? '#12B7F5' : '#9AA0A8'"
									/>
									<text>{{ item.label }}</text>
								</view>
							</view>
						</view>

						<text class="moment-edit-tip">
							修改配图后会移除原相册来源标记；已经发到聊天的说说卡片保留发送时的预览。
						</text>
					</view>

					<view
						class="moment-edit-save"
						:class="{ 'moment-edit-save--disabled': !editCanSave }"
						@tap="saveMomentEdit"
					>
						保存修改
					</view>
				</view>
			</view>

			<qq-moment-viewer
				v-if="viewerOpen && moment"
				v-model:index="viewerIndex"
				:open="viewerOpen"
				:images="viewerImages"
				:author-name="author.name"
				:author-from="author.avatarFrom"
				:author-to="author.avatarTo"
				:author-text="author.avatarText"
				:time="moment.time"
				:content="contentText"
				:edited="moment.edited"
				@close="closeImageViewer"
			/>
		</template>

		<view v-else class="moment-detail-missing">
			<qq-empty
				icon="warning"
				:title="missingTitle"
				:sub="missingSub"
				action-text="返回"
				@action="backFromMissing"
			/>
		</view>

		<!-- 删除评论 / 说说确认：页面内面板，避免系统弹窗遮住详情 -->
		<view v-if="confirmState" class="md-confirm-mask" @tap="closeConfirm">
			<view class="md-confirm" @tap.stop>
				<text class="md-confirm__title">{{ confirmState.title }}</text>
				<text class="md-confirm__sub">{{ confirmState.content }}</text>
				<view class="md-confirm__btns">
					<view class="md-confirm__btn" @tap="closeConfirm">
						<text class="md-confirm__btn-text">取消</text>
					</view>
					<view class="md-confirm__btn md-confirm__btn--danger" @tap="doConfirmDelete">
						<text class="md-confirm__btn-text md-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.moment-detail-page {
		display: flex;
		flex-direction: column;
		height: 100vh;
		overflow: hidden;
		background-color: var(--qq-bg);
	}

	.moment-detail-scroll {
		flex: 1;
		height: 0;
		box-sizing: border-box;
		padding: 10px 12px calc(88px + env(safe-area-inset-bottom));
	}

	.moment-detail-card {
		padding: 13px 14px 10px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.moment-detail-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.moment-detail-author {
		display: flex;
		align-items: center;
		min-width: 0;
	}

	.moment-detail-author__meta {
		min-width: 0;
		margin-left: 10px;
	}

	.moment-detail-author__name {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-detail-author__online {
		margin-left: 5px;
		font-size: 9px;
		color: #12b7f5;
	}

	.moment-detail-author__subline {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 3px;
	}

	.moment-detail-author__time {
		display: block;
		margin-top: 0;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.moment-detail-edited {
		padding: 1px 6px;
		border-radius: 4px;
		background-color: var(--qq-bg);
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.moment-detail-scope {
		padding: 1px 6px;
		border-radius: 4px;
		background-color: var(--qq-blue-light);
		font-size: 9px;
		color: #5b8fb9;
	}

	.moment-detail-scope--self {
		background-color: rgba(124, 130, 140, 0.1);
		color: #7c828c;
	}

	.moment-detail-more {
		padding: 5px;
	}

	.moment-detail-content {
		display: block;
		margin-top: 12px;
		font-size: 15px;
		line-height: 1.7;
		color: var(--qq-text);
		word-break: break-all;
	}

	.moment-detail-album {
		display: inline-flex;
		align-items: center;
		margin-top: 10px;
		padding: 4px 9px;
		border-radius: 7px;
		background-color: var(--qq-blue-light);
	}

	.moment-detail-album--link {
		cursor: pointer;
	}

	.moment-detail-album__text {
		margin: 0 3px 0 4px;
		font-size: 11px;
		color: #5b8fb9;
	}

	.moment-detail-album-cover {
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		border-radius: 5px;
		background-color: var(--qq-card-2);
	}

	.moment-detail-album--deleted {
		background-color: var(--qq-card-2);
	}

	.moment-detail-album--deleted .moment-detail-album__text {
		color: var(--qq-text-4);
	}

	.moment-detail-images {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 11px;
	}

	.moment-detail-image {
		width: calc(33.33% - 4px);
		height: auto !important;
		aspect-ratio: 1;
		border-radius: 8px;
		background-color: var(--qq-bg);
	}

	.moment-detail__images--1 .moment-detail-image {
		width: 100%;
		aspect-ratio: 4 / 3;
	}

	.moment-detail__images--2 .moment-detail-image,
	.moment-detail__images--4 .moment-detail-image {
		width: calc(50% - 3px);
	}

	.moment-detail-location {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		margin-top: 10px;
		font-size: 11px;
		color: #5b8fb9;
	}

	.moment-detail-actions {
		display: flex;
		align-items: center;
		gap: 24px;
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--qq-line);
	}

	.moment-detail-action {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 3px 0;
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.moment-detail-action--liked {
		color: #fa5151;
	}

	.moment-detail-action--muted {
		color: var(--qq-text-3);
	}

	.moment-detail-likes {
		display: flex;
		align-items: center;
		margin-top: 10px;
		padding: 9px 12px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.moment-detail-likes--empty {
		opacity: 0.72;
	}

	.moment-detail-likes__avatars {
		display: flex;
		align-items: center;
		margin-right: 8px;
	}

	.moment-detail-likes__avatar {
		margin-left: -6px;
		border: 1px solid var(--qq-card);
	}

	.moment-detail-likes__avatar:first-child {
		margin-left: 0;
	}

	.moment-detail-likes__text {
		font-size: 11.5px;
		color: #5b8fb9;
	}

	.moment-detail-likes__extra {
		margin-left: 4px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-detail-likes__arrow {
		margin-left: auto;
	}

	.moment-detail-comments {
		margin-top: 10px;
		padding: 13px 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.moment-detail-comments__head {
		display: flex;
		align-items: center;
	}

	.moment-detail-comments__title {
		font-size: 13.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-detail-comments__count {
		margin-left: 6px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.moment-detail-comment-list {
		margin-top: 8px;
	}

	.moment-detail-comment-thread {
		padding: 10px 0;
		border-top: 1px solid var(--qq-line);
	}

	.moment-detail-comment-thread:first-child {
		padding-top: 0;
		border-top: 0;
	}

	.moment-detail-comment {
		display: flex;
		padding: 0;
	}

	.moment-detail-comment__avatar {
		display: flex;
		flex-shrink: 0;
		align-items: flex-start;
	}

	.moment-detail-comment__body {
		position: relative;
		flex: 1;
		min-width: 0;
		margin-left: 9px;
		padding-bottom: 2px;
	}

	.moment-detail-comment__top {
		display: flex;
		align-items: center;
	}

	.moment-detail-comment__name {
		font-size: 11.5px;
		font-weight: 600;
		color: #4f93bd;
	}

	.moment-detail-comment__time {
		margin-left: auto;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-detail-comment__text {
		display: block;
		margin-top: 4px;
		font-size: 13px;
		line-height: 1.55;
		color: var(--qq-text);
		word-break: break-all;
	}

	.moment-detail-comment__actions {
		display: flex;
		align-items: center;
		margin-top: 4px;
	}

	.moment-detail-comment__action {
		margin-right: 13px;
		font-size: 10px;
		color: #5b8fb9;
	}

	.moment-detail-comment__action--danger {
		color: #fa5151;
	}

	.moment-detail-comment__like {
		display: flex;
		align-items: center;
		margin-left: auto;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-detail-comment__like text {
		margin-left: 3px;
	}

	.moment-detail-comment__like--active {
		color: #fa5151;
	}

	.moment-detail-replies {
		margin-top: 7px;
		margin-left: 39px;
		padding: 8px 10px;
		border-radius: 10px;
		background-color: var(--qq-bg);
	}

	.moment-detail-comment--reply {
		padding: 7px 0;
		border-top: 1px solid var(--qq-line);
	}

	.moment-detail-comment--reply:first-child {
		padding-top: 0;
		border-top: 0;
	}

	.moment-detail-comment--reply:last-child {
		padding-bottom: 0;
	}

	.moment-detail-comment--reply .moment-detail-comment__text {
		font-size: 12.5px;
	}

	.moment-detail-comment-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 22px 0 18px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.moment-detail-comment-empty text {
		margin-top: 6px;
	}

	.moment-detail-footer {
		padding: 16px 0 6px;
		font-size: 10px;
		color: var(--qq-text-3);
		text-align: center;
	}

	.moment-detail-missing {
		display: flex;
		align-items: center;
		justify-content: center;
		height: calc(100vh - 160px);
	}

	.moment-composer {
		position: fixed;
		z-index: 20;
		left: 50%;
		right: auto;
		bottom: 0;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 9px 12px calc(9px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--qq-line);
		background-color: var(--qq-card);
		transform: translateX(-50%);
	}

	.moment-composer__reply {
		display: flex;
		align-items: center;
		width: 100%;
		box-sizing: border-box;
		margin-bottom: 7px;
		padding: 5px 9px;
		border-radius: 9px;
		background-color: rgba(18, 183, 245, 0.08);
	}

	.moment-composer__reply-text {
		flex: 1;
		min-width: 0;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.moment-composer__reply-name {
		color: #5b8fb9;
		font-weight: 600;
	}

	.moment-composer__reply-close {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		margin-left: 8px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
	}

	.moment-composer__row {
		display: flex;
		align-items: center;
		width: 100%;
	}

	.moment-composer__input {
		flex: 1;
		height: 34px;
		padding: 0 13px;
		border-radius: 17px;
		background-color: var(--qq-bg);
		font-size: 13px;
		color: var(--qq-text);
	}

	.moment-composer__placeholder {
		color: var(--qq-text-3);
	}

	.moment-composer__send {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 32px;
		margin-left: 8px;
		padding: 0 14px;
		border-radius: 16px;
		background-color: var(--qq-card-2);
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text-3);
	}

	.moment-composer__send--active {
		background-color: #12b7f5;
		color: #ffffff;
	}

	.moment-like-mask {
		position: fixed;
		z-index: 40;
		inset: 0;
		background-color: rgba(10, 12, 20, 0.38);
	}

	.moment-like-sheet {
		position: absolute;
		left: 50%;
		bottom: 0;
		width: 100%;
		max-width: 430px;
		max-height: 64vh;
		box-sizing: border-box;
		padding: 8px 14px calc(14px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
		transform: translateX(-50%);
	}

	.moment-like-sheet__handle {
		width: 34px;
		height: 4px;
		margin: 0 auto 10px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.moment-like-sheet__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 9px;
	}

	.moment-like-sheet__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-like-sheet__count {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.moment-like-sheet__list {
		max-height: 46vh;
	}

	.moment-like-person {
		display: flex;
		align-items: center;
		padding: 8px 0;
		border-top: 1px solid var(--qq-line);
	}

	.moment-like-person__body {
		flex: 1;
		min-width: 0;
		margin-left: 10px;
	}

	.moment-like-person__name {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-like-person__desc {
		display: block;
		margin-top: 2px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-like-sheet__extra {
		padding: 12px 0 4px;
		border-top: 1px solid var(--qq-line);
		font-size: 11px;
		color: var(--qq-text-3);
		text-align: center;
	}

	.moment-like-sheet__note {
		display: block;
		padding: 10px 0 2px;
		font-size: 9.5px;
		color: var(--qq-text-4);
		text-align: center;
	}

	.moment-share-mask {
		position: fixed;
		z-index: 40;
		inset: 0;
		background-color: rgba(10, 12, 20, 0.38);
	}

	.moment-share-sheet {
		position: absolute;
		left: 50%;
		bottom: 0;
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 430px;
		max-height: 72vh;
		box-sizing: border-box;
		padding: 8px 14px calc(12px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		transform: translateX(-50%);
	}

	.moment-share-sheet__handle {
		width: 34px;
		height: 4px;
		flex-shrink: 0;
		margin: 0 auto 9px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.moment-share-sheet__head {
		display: flex;
		flex-shrink: 0;
		align-items: flex-start;
		justify-content: space-between;
	}

	.moment-share-sheet__head-info {
		min-width: 0;
	}

	.moment-share-sheet__title {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-share-sheet__sub {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-share-sheet__close {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.moment-share-preview {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		margin-top: 11px;
		padding: 9px 10px;
		border-radius: 11px;
		background-color: var(--qq-bg);
	}

	.moment-share-preview__thumb {
		width: 44px;
		height: 44px;
		flex-shrink: 0;
		border-radius: 8px;
		background-color: var(--qq-card-2);
	}

	.moment-share-preview__icon {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 8px;
		background: linear-gradient(135deg, #12b7f5, #4776e6);
	}

	.moment-share-preview__body {
		flex: 1;
		min-width: 0;
		margin-left: 9px;
	}

	.moment-share-preview__text {
		display: -webkit-box;
		font-size: 11.5px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--qq-text);
		overflow: hidden;
		word-break: break-all;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
	}

	.moment-share-preview__meta {
		display: block;
		margin-top: 3px;
		font-size: 9.5px;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.moment-share-preview__tag {
		flex-shrink: 0;
		margin-left: 7px;
		padding: 2px 5px;
		border-radius: 4px;
		background-color: var(--qq-blue-light);
		font-size: 9px;
		font-weight: 600;
		color: #12b7f5;
	}

	.moment-share-search {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		height: 32px;
		margin-top: 10px;
		padding: 0 11px;
		border-radius: 16px;
		background-color: var(--qq-bg);
	}

	.moment-share-search__input {
		flex: 1;
		height: 32px;
		margin-left: 6px;
		font-size: 12px;
		color: var(--qq-text);
	}

	.moment-share-search__placeholder {
		color: var(--qq-text-3);
	}

	.moment-share-search__clear {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 15px;
		height: 15px;
		border-radius: 8px;
		background-color: #c9cdd4;
	}

	.moment-share-tip {
		display: block;
		flex-shrink: 0;
		padding: 8px 2px 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-share-list {
		flex: 1;
		min-height: 0;
		max-height: 38vh;
		margin-top: 3px;
	}

	.moment-share-row {
		display: flex;
		align-items: center;
		padding: 8px 6px;
		border-top: 1px solid var(--qq-line);
		border-radius: 9px;
	}

	.moment-share-row--selected {
		border-top-color: transparent;
		background-color: var(--qq-blue-light);
	}

	.moment-share-row__main {
		flex: 1;
		min-width: 0;
		margin-left: 10px;
	}

	.moment-share-row__name {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.moment-share-row__meta {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-share-check {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 25px;
		height: 25px;
		box-sizing: border-box;
		border: 1.5px solid var(--qq-line-strong);
		border-radius: 50%;
	}

	.moment-share-check--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.moment-share-foot {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: 10px;
		margin-top: 6px;
		padding-top: 10px;
		border-top: 1px solid var(--qq-line);
	}

	.moment-share-foot__info {
		flex: 1;
		min-width: 0;
	}

	.moment-share-foot__count {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-share-foot__hint {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-share-foot__btn {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 92px;
		height: 38px;
		border-radius: 19px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
		font-size: 13.5px;
		font-weight: 600;
		color: #ffffff;
	}

	.moment-share-foot__btn--disabled {
		opacity: 0.42;
	}

	.moment-share-empty {
		padding: 24px 0 12px;
		font-size: 11px;
		color: var(--qq-text-3);
		text-align: center;
	}

	.moment-more-mask {
		position: fixed;
		z-index: 40;
		inset: 0;
		background-color: rgba(10, 12, 20, 0.38);
	}

	.moment-more-sheet {
		position: absolute;
		left: 50%;
		bottom: 0;
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 8px 12px calc(12px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		transform: translateX(-50%);
	}

	.moment-more-sheet__handle {
		width: 34px;
		height: 4px;
		margin: 0 auto 8px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.moment-more-sheet__head {
		padding: 6px 3px 10px;
	}

	.moment-more-sheet__title {
		display: block;
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-more-sheet__sub {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-more-action {
		display: flex;
		align-items: center;
		box-sizing: border-box;
		padding: 11px 3px;
		border-top: 1px solid var(--qq-line);
	}

	.moment-more-action__icon {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
	}

	.moment-more-action__icon--copy {
		background-color: rgba(91, 143, 185, 0.12);
	}

	.moment-more-action__icon--report {
		background-color: rgba(240, 160, 32, 0.13);
	}

	.moment-more-action__icon--danger {
		background-color: rgba(250, 81, 81, 0.1);
	}

	.moment-more-action__icon--scope {
		background-color: rgba(18, 183, 245, 0.1);
	}

	.moment-more-action__icon--edit {
		background-color: rgba(18, 183, 245, 0.1);
	}

	.moment-more-action__text {
		flex: 1;
		margin-left: 11px;
		font-size: 13px;
		color: var(--qq-text);
	}

	.moment-more-action__text--danger {
		color: #fa5151;
	}

	.moment-more-action__value {
		flex-shrink: 0;
		margin-left: 8px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-more-action--cancel {
		justify-content: center;
	}

	.moment-more-action__text--cancel {
		flex: none;
		margin-left: 0;
		color: var(--qq-text-3);
	}

	.moment-scope-mask {
		position: fixed;
		z-index: 45;
		inset: 0;
		background-color: rgba(10, 12, 20, 0.38);
	}

	.moment-scope-sheet {
		position: absolute;
		left: 50%;
		bottom: 0;
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 8px 12px calc(12px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		transform: translateX(-50%);
	}

	.moment-scope-sheet__handle {
		width: 34px;
		height: 4px;
		margin: 0 auto 8px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.moment-scope-sheet__head {
		padding: 6px 3px 10px;
	}

	.moment-scope-sheet__title {
		display: block;
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-scope-sheet__sub {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.moment-scope-options {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}

	.moment-scope-option {
		display: flex;
		align-items: center;
		box-sizing: border-box;
		padding: 9px 10px;
		border-radius: 11px;
		background-color: var(--qq-bg);
	}

	.moment-scope-option--active {
		background-color: var(--qq-blue-light);
	}

	.moment-scope-option__icon {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.moment-scope-option__icon--active {
		background-color: rgba(255, 255, 255, 0.72);
	}

	.moment-scope-option__body {
		display: flex;
		flex: 1;
		flex-direction: column;
		margin-left: 10px;
	}

	.moment-scope-option__label {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-scope-option__desc {
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-scope-tip {
		display: block;
		padding: 9px 3px 10px;
		font-size: 9.5px;
		line-height: 1.55;
		color: var(--qq-text-3);
	}

	.moment-scope-save {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		border-radius: 20px;
		background: linear-gradient(135deg, #36c6ff 0%, #12b7f5 100%);
		font-size: 12.5px;
		font-weight: 600;
		color: #ffffff;
	}

	.moment-edit-mask {
		position: fixed;
		z-index: 50;
		inset: 0;
		background-color: rgba(10, 12, 20, 0.46);
	}

	.moment-edit-sheet {
		position: absolute;
		left: 50%;
		bottom: 0;
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 430px;
		max-height: 90vh;
		box-sizing: border-box;
		padding: 8px 14px calc(12px + env(safe-area-inset-bottom));
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
		transform: translateX(-50%);
	}

	.moment-edit-sheet__handle {
		width: 34px;
		height: 4px;
		margin: 0 auto 8px;
		border-radius: 2px;
		background-color: var(--qq-line);
	}

	.moment-edit-head {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: space-between;
		padding: 4px 2px 10px;
	}

	.moment-edit-head__info {
		display: flex;
		flex-direction: column;
	}

	.moment-edit-head__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-edit-head__sub {
		margin-top: 3px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-edit-head__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 14px;
		background-color: var(--qq-bg);
	}

	.moment-edit-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}

	.moment-edit-text-wrap {
		position: relative;
		box-sizing: border-box;
		padding: 10px 12px 20px;
		border-radius: 12px;
		background-color: var(--qq-bg);
	}

	.moment-edit-text {
		width: 100%;
		height: 74px;
		box-sizing: border-box;
		font-size: 13px;
		line-height: 1.6;
		color: var(--qq-text);
	}

	.moment-edit-text__placeholder {
		color: var(--qq-text-3);
	}

	.moment-edit-count {
		position: absolute;
		right: 12px;
		bottom: 7px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.moment-edit-section {
		margin-top: 13px;
	}

	.moment-edit-section__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 2px 7px;
	}

	.moment-edit-section__label {
		font-size: 11.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.moment-edit-section__count {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.moment-edit-images {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}

	.moment-edit-image {
		position: relative;
		box-sizing: border-box;
		aspect-ratio: 1;
		border: 1.5px solid transparent;
		border-radius: 11px;
		overflow: hidden;
		background-color: var(--qq-bg);
	}

	.moment-edit-image--active {
		border-color: #12b7f5;
	}

	.moment-edit-image__img {
		display: block;
		width: 100%;
		height: 100%;
	}

	.moment-edit-image__check {
		position: absolute;
		top: 5px;
		right: 5px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 9px;
		background-color: #12b7f5;
		box-shadow: 0 2px 6px rgba(18, 183, 245, 0.3);
	}

	.moment-edit-locations {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.moment-edit-location {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		box-sizing: border-box;
		padding: 7px 10px;
		border-radius: 9px;
		background-color: var(--qq-bg);
		font-size: 10.5px;
		color: var(--qq-text-2);
	}

	.moment-edit-location--active {
		background-color: var(--qq-blue-light);
		color: #12b7f5;
	}

	.moment-edit-tip {
		display: block;
		padding: 11px 2px 4px;
		font-size: 9px;
		line-height: 1.55;
		color: var(--qq-text-3);
	}

	.moment-edit-save {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		height: 42px;
		margin-top: 10px;
		border-radius: 21px;
		background: linear-gradient(135deg, #36c6ff 0%, #12b7f5 100%);
		font-size: 12.5px;
		font-weight: 600;
		color: #ffffff;
		box-shadow: 0 8px 18px rgba(18, 183, 245, 0.22);
	}

	.moment-edit-save--disabled {
		opacity: 0.42;
		box-shadow: none;
	}

	.md-confirm-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12000;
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

	.md-confirm {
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

	.md-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.md-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.md-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.md-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.md-confirm__btn--danger {
		background-color: #fa5151;
	}

	.md-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.md-confirm__btn-text--danger {
		color: #ffffff;
	}

</style>
