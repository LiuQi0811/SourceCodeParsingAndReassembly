<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		addChannelComment,
		channelPostOf,
		channelPostsOf,
		publishChannelPost,
		qqStore,
		removeChannelPost,
		shareChannelPostToChat,
		toggleChannel,
		toggleChannelPostLike,
		updateChannelPost,
	} from '@/qq/store'
	import { goBack } from '@/qq/router'
	import type { QQChannel, QQChannelPost, QQConversation } from '@/qq/types'

	const channel = ref<QQChannel | null>(null)
	const channelId = ref('')
	const focusPostId = ref('')
	const exitOpen = ref(false)

	const posts = computed(() => (channel.value ? channelPostsOf(channel.value.id) : []))
	const joined = computed(() => Boolean(channel.value?.joined))

	onLoad((options: any) => {
		channelId.value = options?.id || ''
		focusPostId.value = options?.post || ''
		channel.value = qqStore.channels.find((item) => item.id === channelId.value) || null
		if (!channel.value) {
			uni.showToast({ title: '频道不存在', icon: 'none' })
			setTimeout(() => goBack(), 500)
			return
		}
		if (focusPostId.value) {
			const post = channelPostOf(focusPostId.value)
			if (!post || post.channelId !== channel.value.id) {
				focusPostId.value = ''
				uni.showToast({ title: '这条动态已被删除', icon: 'none' })
			}
		}
		// 从聊天卡片进入时把对应动态滚到视野中间
		setTimeout(() => {
			if (!focusPostId.value) return
			try {
				const el = document.getElementById(`channel-post-${focusPostId.value}`)
				el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
			} catch (e) {
				/* 非 H5 端忽略 */
			}
		}, 380)
	})

	function onJoin() {
		if (!channel.value) return
		if (channel.value.joined) {
			exitOpen.value = true
			return
		}
		toggleChannel(channel.value)
		uni.showToast({ title: '已加入频道', icon: 'none' })
	}

	function doExitChannel() {
		if (!channel.value) return
		toggleChannel(channel.value)
		exitOpen.value = false
		uni.showToast({ title: '已退出频道', icon: 'none' })
	}

	function onLike(post: QQChannelPost) {
		toggleChannelPostLike(post)
	}

	function previewImages(post: QQChannelPost, index: number) {
		uni.previewImage({ urls: post.images, current: post.images[index] })
	}

	/* 发布 / 编辑动态 */
	const composeOpen = ref(false)
	const composeText = ref('')
	const composeImages = ref<string[]>([])
	const editingPostId = ref('')
	const demoImages = ['/static/qq/m1.jpg', '/static/qq/m2.jpg', '/static/qq/m3.jpg', '/static/qq/m4.jpg', '/static/qq/m5.jpg', '/static/qq/m6.jpg']

	const isMine = (post: QQChannelPost) =>
		post.authorId === 'me' ||
		(!post.authorId &&
			post.authorName === qqStore.user.name &&
			post.authorFrom === qqStore.user.avatarFrom &&
			post.authorTo === qqStore.user.avatarTo)

	function openCompose() {
		composeText.value = ''
		composeImages.value = []
		editingPostId.value = ''
		commentOpen.value = false
		shareOpen.value = false
		postMenuOpen.value = false
		composeOpen.value = true
	}

	function openEdit(post: QQChannelPost) {
		if (!isMine(post)) return
		composeText.value = post.content
		composeImages.value = [...post.images]
		editingPostId.value = post.id
		commentOpen.value = false
		shareOpen.value = false
		postMenuOpen.value = false
		composeOpen.value = true
	}

	function toggleComposeImage(image: string) {
		const index = composeImages.value.indexOf(image)
		if (index >= 0) composeImages.value.splice(index, 1)
		else if (composeImages.value.length < 3) composeImages.value.push(image)
		else uni.showToast({ title: '最多选 3 张图片', icon: 'none' })
	}

	function submitCompose() {
		if (!channel.value) return
		if (editingPostId.value) {
			const edited = updateChannelPost(editingPostId.value, composeText.value, composeImages.value)
			if (!edited) {
				uni.showToast({ title: '写点什么或保留一张图片', icon: 'none' })
				return
			}
			composeOpen.value = false
			editingPostId.value = ''
			uni.showToast({ title: '修改已保存', icon: 'none' })
			return
		}
		const post = publishChannelPost(channel.value.id, composeText.value, composeImages.value)
		if (!post) {
			uni.showToast({ title: '写点什么或选一张图片', icon: 'none' })
			return
		}
		composeOpen.value = false
		uni.showToast({ title: '动态已发布', icon: 'none' })
		setTimeout(() => {
			try {
				document.getElementById(`channel-post-${post.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
			} catch (e) {
				/* 非 H5 端忽略 */
			}
		}, 320)
	}

	/* 我的动态菜单 */
	const postMenuOpen = ref(false)
	const menuPost = ref<QQChannelPost | null>(null)
	const deleteTarget = ref<QQChannelPost | null>(null)

	function openPostMenu(post: QQChannelPost) {
		if (!isMine(post)) return
		menuPost.value = post
		postMenuOpen.value = true
	}

	function closePostMenu() {
		postMenuOpen.value = false
		menuPost.value = null
	}

	function startEditMenu() {
		if (menuPost.value) openEdit(menuPost.value)
	}

	function confirmDeletePost() {
		const post = menuPost.value
		if (!post) return
		deleteTarget.value = post
		postMenuOpen.value = false
		menuPost.value = null
	}

	function doDeletePost() {
		const post = deleteTarget.value
		if (!post) return
		deleteTarget.value = null
		removeChannelPost(post.id)
		if (commentPost.value?.id === post.id) closeComments()
		if (sharePost.value?.id === post.id) closeShare()
		uni.showToast({ title: '动态已删除', icon: 'none' })
	}

	/* 评论面板 */
	const commentPost = ref<QQChannelPost | null>(null)
	const commentOpen = ref(false)
	const commentText = ref('')

	function avatarGradient(name: string) {
		const palettes = [
			['#4facfe', '#00c6fb'],
			['#8e54e9', '#4776e6'],
			['#ff9a44', '#fc6076'],
			['#00b09b', '#96c93d'],
			['#c94b4b', '#4b134f'],
		]
		let sum = 0
		for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i)
		const pair = palettes[sum % palettes.length]
		return { from: pair[0], to: pair[1] }
	}

	function openComments(post: QQChannelPost) {
		commentPost.value = post
		commentText.value = ''
		commentOpen.value = true
	}

	function closeComments() {
		commentOpen.value = false
		commentPost.value = null
		commentText.value = ''
	}

	function submitComment() {
		if (!commentPost.value) return
		const text = commentText.value.trim()
		if (!text) {
			uni.showToast({ title: '写点什么再发送', icon: 'none' })
			return
		}
		addChannelComment(commentPost.value.id, text)
		commentText.value = ''
		uni.showToast({ title: '评论已发送', icon: 'none' })
	}

	/* 分享面板 */
	const sharePost = ref<QQChannelPost | null>(null)
	const shareOpen = ref(false)
	const shareConversations = computed<QQConversation[]>(() => qqStore.conversations.slice(0, 10))

	function openShare(post: QQChannelPost) {
		sharePost.value = post
		shareOpen.value = true
	}

	function closeShare() {
		shareOpen.value = false
		sharePost.value = null
	}

	function onShareTo(conv: QQConversation) {
		if (!sharePost.value) return
		shareChannelPostToChat(sharePost.value, conv.id)
		shareOpen.value = false
		const name = conv.name
		sharePost.value = null
		uni.showToast({ title: `已分享到「${name}」`, icon: 'none' })
	}
</script>

<template>
	<view class="qq-page channel-detail-page">
		<!-- 频道头图 -->
		<view
			v-if="channel"
			class="cd-hero"
			:style="{ backgroundImage: `linear-gradient(160deg, ${channel.from} 0%, ${channel.to} 58%, #0a83c4 100%)` }"
		>
			<qq-navbar bg="transparent" color="#FFFFFF" :border="false" />

			<view class="cd-hero__body">
				<view class="cd-hero__top">
					<view class="cd-hero__cover">
						<text class="cd-hero__emoji">{{ channel.emoji }}</text>
					</view>
					<view
						class="cd-join"
						:class="{ 'cd-join--joined': joined }"
						@tap="onJoin"
					>
						<text class="cd-join__text">{{ joined ? '已加入' : '+ 加入频道' }}</text>
					</view>
				</view>

				<text class="cd-hero__name">{{ channel.name }}</text>
				<text class="cd-hero__desc">{{ channel.desc }}</text>

				<view class="cd-hero__meta">
					<view class="cd-meta">
						<tn-icon name="team" size="13px" color="rgba(255,255,255,0.8)" />
						<text class="cd-meta__text">{{ channel.members }} 成员</text>
					</view>
					<view class="cd-meta">
						<tn-icon name="comment" size="13px" color="rgba(255,255,255,0.8)" />
						<text class="cd-meta__text">{{ posts.length }} 条动态</text>
					</view>
					<text v-if="joined" class="cd-hero__joined-tip">点击可退出</text>
				</view>

				<scroll-view
					v-if="channel.tags?.length"
					class="cd-tags"
					scroll-x
					:show-scrollbar="false"
				>
					<view class="cd-tags__row">
						<view v-for="tag in channel.tags" :key="tag" class="cd-tag">
							<text class="cd-tag__text"># {{ tag }}</text>
						</view>
					</view>
				</scroll-view>
			</view>
		</view>

		<!-- 动态流 -->
		<view v-if="channel" class="cd-feed">
			<view class="cd-feed__hd">
				<text class="cd-feed__title">最新动态</text>
				<view class="cd-feed__hd-right">
					<text class="cd-feed__count">{{ posts.length }} 条</text>
					<view class="cd-compose-entry" @tap="openCompose">
						<tn-icon name="add" size="13px" color="tn-white" />
						<text class="cd-compose-entry__text">发动态</text>
					</view>
				</view>
			</view>

			<view
				v-for="post in posts"
				:id="`channel-post-${post.id}`"
				:key="post.id"
				class="cd-post"
				:class="{ 'cd-post--focus': focusPostId === post.id }"
			>
				<view class="cd-post__hd">
					<qq-avatar
						:name="post.authorName"
						:from="post.authorFrom"
						:to="post.authorTo"
						:size="38"
					/>
					<view class="cd-post__author">
						<view class="cd-post__name-row">
							<text class="cd-post__name">{{ post.authorName }}</text>
							<text v-if="post.pinned" class="cd-post__pinned">置顶</text>
							<text v-if="post.tag" class="cd-post__tag">{{ post.tag }}</text>
							<text v-if="post.edited" class="cd-post__edited">已编辑</text>
						</view>
						<text class="cd-post__time">{{ post.time }}</text>
					</view>
					<view v-if="isMine(post)" class="cd-post__more" @tap.stop="openPostMenu(post)">
						<tn-icon name="more-horizontal" size="18px" color="tn-grey" />
					</view>
				</view>

				<text class="cd-post__content">{{ post.content }}</text>

				<view v-if="post.images.length" class="cd-post__images" :class="{ 'cd-post__images--multi': post.images.length > 1 }">
					<image
						v-for="(image, index) in post.images"
						:key="image"
						class="cd-post__image"
						:class="{ 'cd-post__image--multi': post.images.length > 1 }"
						:src="image"
						mode="aspectFill"
						@tap="previewImages(post, index)"
					/>
				</view>

				<view class="cd-post__actions">
					<view class="cd-action" :class="{ 'cd-action--liked': post.liked }" @tap="onLike(post)">
						<text class="cd-action__heart">{{ post.liked ? '♥' : '♡' }}</text>
						<text class="cd-action__count">{{ post.likes }}</text>
					</view>
					<view class="cd-action" @tap="openComments(post)">
						<tn-icon name="comment" size="17px" color="tn-grey-dark" />
						<text class="cd-action__count">{{ post.comments.length || '评论' }}</text>
					</view>
					<view class="cd-action cd-action--share" @tap="openShare(post)">
						<tn-icon name="share-triangle" size="16px" color="tn-grey-dark" />
						<text class="cd-action__count">分享</text>
					</view>
				</view>

				<view v-if="post.comments.length" class="cd-comments-preview" @tap="openComments(post)">
					<view v-for="comment in post.comments.slice(0, 2)" :key="comment.id" class="cd-comment-line">
						<text class="cd-comment-line__name">{{ comment.name || '频道成员' }}：</text>
						<text class="cd-comment-line__text">{{ comment.content }}</text>
					</view>
					<text v-if="post.comments.length > 2" class="cd-comments-preview__more">
						查看全部 {{ post.comments.length }} 条评论
					</text>
				</view>
			</view>

			<view v-if="!posts.length" class="cd-empty">
				<tn-empty mode="list" show-tips>
					<template #tips>频道刚创建，还没有动态</template>
				</tn-empty>
				<view class="cd-empty__action" @tap="openCompose">
					<text class="cd-empty__action-text">发布第一条动态</text>
				</view>
			</view>

			<view class="cd-footer">频道内容为本地演示数据</view>
		</view>

		<!-- 我的动态菜单 -->
		<view v-if="postMenuOpen" class="cd-mask" @tap="closePostMenu">
			<view class="cd-sheet cd-postmenu-sheet" @tap.stop>
				<view class="cd-sheet__handle" />
				<view class="cd-sheet__hd">
					<text class="cd-sheet__title">动态管理</text>
					<text class="cd-sheet__close" @tap="closePostMenu">关闭</text>
				</view>
				<text v-if="menuPost" class="cd-postmenu-preview">{{ menuPost.content }}</text>
				<view class="cd-postmenu-action" @tap="startEditMenu">
					<tn-icon name="edit" size="18px" color="#0a9ed8" />
					<text class="cd-postmenu-action__text">编辑动态</text>
					<tn-icon name="right" size="14px" color="tn-grey-light" />
				</view>
				<view class="cd-postmenu-action cd-postmenu-action--danger" @tap="confirmDeletePost">
					<tn-icon name="delete" size="18px" color="#f0526b" />
					<text class="cd-postmenu-action__text cd-postmenu-action__text--danger">删除动态</text>
					<tn-icon name="right" size="14px" color="tn-grey-light" />
				</view>
				<view class="cd-postmenu-cancel" @tap="closePostMenu">
					<text class="cd-postmenu-cancel__text">取消</text>
				</view>
			</view>
		</view>

		<!-- 删除动态确认：页面内面板，避免系统弹窗在删除后残留 -->
		<view v-if="deleteTarget" class="cd-confirm-mask" @tap="deleteTarget = null">
			<view class="cd-confirm" @tap.stop>
				<text class="cd-confirm__title">删除动态</text>
				<text class="cd-confirm__preview">{{ deleteTarget.content || '图片动态' }}</text>
				<text class="cd-confirm__sub">删除后，已经分享到聊天的卡片也无法再打开这条动态。</text>
				<view class="cd-confirm__btns">
					<view class="cd-confirm__btn" @tap="deleteTarget = null">
						<text class="cd-confirm__btn-text">取消</text>
					</view>
					<view class="cd-confirm__btn cd-confirm__btn--danger" @tap="doDeletePost">
						<text class="cd-confirm__btn-text cd-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 退出频道确认：页面内面板，避免系统弹窗在退出后残留 -->
		<view v-if="exitOpen" class="cd-confirm-mask" @tap="exitOpen = false">
			<view class="cd-confirm" @tap.stop>
				<text class="cd-confirm__title">退出频道</text>
				<text class="cd-confirm__sub">退出「{{ channel?.name }}」后仍可浏览公开内容。</text>
				<view class="cd-confirm__btns">
					<view class="cd-confirm__btn" @tap="exitOpen = false">
						<text class="cd-confirm__btn-text">取消</text>
					</view>
					<view class="cd-confirm__btn cd-confirm__btn--primary" @tap="doExitChannel">
						<text class="cd-confirm__btn-text cd-confirm__btn-text--primary">退出</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 发布动态面板 -->
		<view v-if="composeOpen" class="cd-mask" @tap="composeOpen = false">
			<view class="cd-sheet cd-compose-sheet" @tap.stop>
				<view class="cd-sheet__handle" />
				<view class="cd-sheet__hd">
					<text class="cd-sheet__title">{{ editingPostId ? '编辑动态' : '发布动态' }}</text>
					<text class="cd-sheet__close" @tap="composeOpen = false">取消</text>
				</view>
				<text class="cd-compose-tip">
					{{ editingPostId ? '修改后会标记「已编辑」，点赞和评论都会保留。' : `发布到「${channel?.name}」，图片最多选 3 张。` }}
				</text>
				<textarea
					v-model="composeText"
					class="cd-compose-textarea"
					placeholder="分享一个此刻、一条经验，或者一张照片…"
					:maxlength="200"
					auto-height
				/>
				<view class="cd-compose-picker">
					<view class="cd-compose-picker__hd">
						<text class="cd-compose-picker__label">配图</text>
						<text class="cd-compose-picker__count">{{ composeImages.length }}/3</text>
					</view>
					<view class="cd-compose-grid">
						<view
							v-for="image in demoImages"
							:key="image"
							class="cd-compose-thumb"
							:class="{ 'cd-compose-thumb--active': composeImages.includes(image) }"
							@tap="toggleComposeImage(image)"
						>
							<image class="cd-compose-thumb__img" :src="image" mode="aspectFill" />
							<view v-if="composeImages.includes(image)" class="cd-compose-thumb__check">
								<tn-icon name="check" size="12px" color="tn-white" />
							</view>
						</view>
					</view>
				</view>
				<view class="cd-compose-submit" @tap="submitCompose">
					<text class="cd-compose-submit__text">{{ editingPostId ? '保存修改' : '发布' }}</text>
				</view>
			</view>
		</view>

		<!-- 评论面板 -->
		<view v-if="commentOpen" class="cd-mask" @tap="closeComments">
			<view class="cd-sheet cd-comment-sheet" @tap.stop>
				<view class="cd-sheet__handle" />
				<view class="cd-sheet__hd">
					<text class="cd-sheet__title">评论 · {{ commentPost?.comments.length || 0 }}</text>
					<text class="cd-sheet__close" @tap="closeComments">关闭</text>
				</view>

				<scroll-view class="cd-comment-list" scroll-y :show-scrollbar="false">
					<view v-for="comment in commentPost?.comments || []" :key="comment.id" class="cd-comment">
						<qq-avatar
							:name="comment.name || '频道成员'"
							:from="avatarGradient(comment.name || '频道成员').from"
							:to="avatarGradient(comment.name || '频道成员').to"
							:size="32"
						/>
						<view class="cd-comment__body">
							<view class="cd-comment__hd">
								<text class="cd-comment__name">{{ comment.name || '频道成员' }}</text>
								<text class="cd-comment__time">{{ comment.time }}</text>
							</view>
							<text class="cd-comment__text">{{ comment.content }}</text>
						</view>
					</view>
					<view v-if="!commentPost?.comments.length" class="cd-comment-empty">
						<text class="cd-comment-empty__text">还没有评论，来说两句</text>
					</view>
				</scroll-view>

				<view class="cd-comment-input-row">
					<input
						v-model="commentText"
						class="cd-comment-input"
						placeholder="友好交流，说点具体的…"
						:maxlength="80"
						confirm-type="send"
						@confirm="submitComment"
					/>
					<view
						class="cd-comment-send"
						:class="{ 'cd-comment-send--active': commentText.trim() }"
						@tap="submitComment"
					>
						发送
					</view>
				</view>
			</view>
		</view>

		<!-- 分享面板 -->
		<view v-if="shareOpen" class="cd-mask" @tap="closeShare">
			<view class="cd-sheet cd-share-sheet" @tap.stop>
				<view class="cd-sheet__handle" />
				<view class="cd-sheet__hd">
					<text class="cd-sheet__title">分享到聊天</text>
					<text class="cd-sheet__close" @tap="closeShare">取消</text>
				</view>
				<text class="cd-share-tip">会以一张频道卡片发送，点开可回到这条动态。</text>

				<scroll-view class="cd-share-list" scroll-y :show-scrollbar="false">
					<view
						v-for="conv in shareConversations"
						:key="conv.id"
						class="cd-share-row"
						@tap="onShareTo(conv)"
					>
						<qq-avatar
							:name="conv.name"
							:from="conv.avatarFrom"
							:to="conv.avatarTo"
							:size="38"
						/>
						<view class="cd-share-row__body">
							<text class="cd-share-row__name">{{ conv.name }}</text>
							<text class="cd-share-row__meta">{{ conv.type === 'group' ? '群聊' : '单聊' }}</text>
						</view>
						<tn-icon name="right" size="16px" color="tn-grey-light" />
					</view>
				</scroll-view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.channel-detail-page {
		padding-bottom: 20px;
	}

	.cd-hero {
		padding-bottom: 16px;
		border-radius: 0 0 20px 20px;
		overflow: hidden;
	}

	.cd-hero__body {
		padding: 2px 16px 0;
	}

	.cd-hero__top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
	}

	.cd-hero__cover {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 58px;
		height: 58px;
		border-radius: 16px;
		background-color: rgba(255, 255, 255, 0.16);
		border: 1px solid rgba(255, 255, 255, 0.22);
		backdrop-filter: blur(6px);
	}

	.cd-hero__emoji {
		font-size: 28px;
	}

	.cd-join {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 30px;
		padding: 0 14px;
		border-radius: 15px;
		background-color: rgba(255, 255, 255, 0.92);
	}

	.cd-join--joined {
		background-color: rgba(255, 255, 255, 0.18);
		border: 1px solid rgba(255, 255, 255, 0.32);
	}

	.cd-join__text {
		font-size: 12px;
		font-weight: 600;
		color: #0a83c4;
	}

	.cd-join--joined .cd-join__text {
		color: #ffffff;
		font-weight: 500;
	}

	.cd-hero__name {
		display: block;
		margin-top: 10px;
		font-size: 21px;
		font-weight: 700;
		color: #ffffff;
	}

	.cd-hero__desc {
		display: block;
		margin-top: 5px;
		font-size: 12px;
		line-height: 1.6;
		color: rgba(255, 255, 255, 0.82);
	}

	.cd-hero__meta {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 10px;
	}

	.cd-meta {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.cd-meta__text {
		font-size: 11px;
		color: rgba(255, 255, 255, 0.82);
	}

	.cd-hero__joined-tip {
		margin-left: auto;
		font-size: 10px;
		color: rgba(255, 255, 255, 0.55);
	}

	.cd-tags {
		margin-top: 12px;
		white-space: nowrap;
	}

	.cd-tags__row {
		display: flex;
		gap: 8px;
	}

	.cd-tag {
		flex-shrink: 0;
		padding: 4px 10px;
		border-radius: 11px;
		background-color: rgba(255, 255, 255, 0.14);
		border: 1px solid rgba(255, 255, 255, 0.18);
	}

	.cd-tag__text {
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.9);
	}

	.cd-feed {
		padding: 14px 12px 0;
	}

	.cd-feed__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 4px 10px;
	}

	.cd-feed__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cd-feed__count {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.cd-feed__hd-right {
		display: flex;
		align-items: center;
		gap: 9px;
	}

	.cd-compose-entry {
		display: flex;
		align-items: center;
		gap: 2px;
		height: 26px;
		padding: 0 10px 0 7px;
		border-radius: 13px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
	}

	.cd-compose-entry__text {
		font-size: 10.5px;
		font-weight: 500;
		color: #ffffff;
	}

	.cd-post {
		margin-bottom: 10px;
		padding: 13px 13px 11px;
		border-radius: 14px;
		background-color: var(--qq-card);
		border: 1px solid transparent;
		transition: border-color 0.2s ease, box-shadow 0.2s ease;
	}

	.cd-post--focus {
		border-color: rgba(18, 183, 245, 0.42);
		box-shadow: 0 0 0 3px rgba(18, 183, 245, 0.1);
	}

	.cd-post__hd {
		display: flex;
		align-items: center;
	}

	.cd-post__author {
		flex: 1;
		min-width: 0;
		margin-left: 9px;
	}

	.cd-post__name-row {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.cd-post__name {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cd-post__pinned {
		padding: 1px 5px;
		border-radius: 4px;
		background-color: rgba(18, 183, 245, 0.1);
		font-size: 9px;
		color: #0a9ed8;
	}

	.cd-post__tag {
		padding: 1px 6px;
		border-radius: 8px;
		background-color: var(--qq-bg);
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.cd-post__edited {
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.cd-post__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin-left: 6px;
		border-radius: 50%;
		background-color: var(--qq-bg);
	}

	.cd-post__time {
		display: block;
		margin-top: 2px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.cd-post__content {
		display: block;
		margin-top: 9px;
		font-size: 13.5px;
		line-height: 1.65;
		color: var(--qq-text);
		white-space: pre-wrap;
	}

	.cd-post__images {
		margin-top: 10px;
	}

	.cd-post__images--multi {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 6px;
	}

	.cd-post__image {
		width: 100%;
		height: 190px;
		border-radius: 10px;
	}

	.cd-post__image--multi {
		height: 122px;
	}

	.cd-post__actions {
		display: flex;
		align-items: center;
		gap: 24px;
		margin-top: 11px;
		padding-top: 9px;
		border-top: 1px solid var(--qq-divider);
	}

	.cd-action {
		display: flex;
		align-items: center;
		gap: 5px;
		height: 24px;
	}

	.cd-action__heart {
		font-size: 18px;
		line-height: 1;
		color: var(--qq-text-3);
	}

	.cd-action--liked .cd-action__heart {
		color: #ff5a6a;
	}

	.cd-action__count {
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.cd-action--liked .cd-action__count {
		color: #ff5a6a;
	}

	.cd-action--share {
		margin-left: auto;
	}

	.cd-comments-preview {
		margin-top: 8px;
		padding: 8px 9px;
		border-radius: 9px;
		background-color: var(--qq-bg);
	}

	.cd-comment-line {
		font-size: 11.5px;
		line-height: 1.6;
	}

	.cd-comment-line__name {
		color: #0a9ed8;
	}

	.cd-comment-line__text {
		color: var(--qq-text-2);
	}

	.cd-comments-preview__more {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: #0a9ed8;
	}

	.cd-empty {
		padding: 42px 0;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.cd-empty__action {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 138px;
		height: 34px;
		margin: -16px auto 24px;
		border-radius: 17px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
	}

	.cd-empty__action-text {
		font-size: 12px;
		font-weight: 500;
		color: #ffffff;
	}

	.cd-footer {
		padding: 8px 0 4px;
		text-align: center;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.cd-confirm-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 98;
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

	.cd-confirm {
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

	.cd-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cd-confirm__preview {
		display: -webkit-box;
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.5;
		color: var(--qq-text-3);
		overflow: hidden;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.cd-confirm__sub {
		margin-top: 8px;
		font-size: 13px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.cd-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.cd-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.cd-confirm__btn--danger {
		background-color: #fa5151;
	}

	.cd-confirm__btn--primary {
		background-color: #12b7f5;
	}

	.cd-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.cd-confirm__btn-text--danger {
		color: #ffffff;
	}

	.cd-confirm__btn-text--primary {
		color: #ffffff;
	}

	.cd-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 96;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.38);
	}

	.cd-sheet {
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		animation: cd-sheet-up 0.24s ease-out both;
	}

	@keyframes cd-sheet-up {
		from {
			transform: translateY(30px);
		}
		to {
			transform: translateY(0);
		}
	}

	.cd-sheet__handle {
		width: 34px;
		height: 4px;
		margin: 8px auto 2px;
		border-radius: 2px;
		background-color: rgba(0, 0, 0, 0.12);
	}

	.cd-sheet__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 16px;
	}

	.cd-sheet__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cd-sheet__close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.cd-comment-sheet {
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		height: 62vh;
		padding-bottom: calc(10px + env(safe-area-inset-bottom));
	}

	.cd-compose-sheet {
		box-sizing: border-box;
		max-height: 88vh;
		overflow-y: auto;
		padding: 0 16px calc(16px + env(safe-area-inset-bottom));
	}

	.cd-compose-tip {
		display: block;
		margin-top: -2px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.cd-compose-textarea {
		box-sizing: border-box;
		width: 100%;
		height: 94px;
		margin-top: 10px;
		padding: 10px 12px;
		border-radius: 12px;
		background-color: var(--qq-bg);
		font-size: 13px;
		line-height: 1.6;
		color: var(--qq-text);
	}

	.cd-compose-picker {
		margin-top: 12px;
	}

	.cd-compose-picker__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.cd-compose-picker__label {
		font-size: 11.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cd-compose-picker__count {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.cd-compose-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
		margin-top: 8px;
	}

	.cd-compose-thumb {
		position: relative;
		height: 76px;
		border-radius: 9px;
		overflow: hidden;
		border: 2px solid transparent;
	}

	.cd-compose-thumb--active {
		border-color: #12b7f5;
	}

	.cd-compose-thumb__img {
		width: 100%;
		height: 100%;
	}

	.cd-compose-thumb__check {
		position: absolute;
		right: 5px;
		top: 5px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background-color: #12b7f5;
	}

	.cd-compose-submit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		margin-top: 16px;
		border-radius: 20px;
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
	}

	.cd-compose-submit__text {
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.cd-postmenu-sheet {
		padding: 0 16px calc(14px + env(safe-area-inset-bottom));
	}

	.cd-postmenu-preview {
		display: -webkit-box;
		padding: 0 0 10px;
		overflow: hidden;
		font-size: 11.5px;
		line-height: 1.6;
		color: var(--qq-text-3);
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.cd-postmenu-action {
		display: flex;
		align-items: center;
		gap: 9px;
		height: 46px;
		padding: 0 13px;
		border-radius: 11px;
		background-color: var(--qq-bg);
	}

	.cd-postmenu-action + .cd-postmenu-action {
		margin-top: 7px;
	}

	.cd-postmenu-action__text {
		flex: 1;
		font-size: 13px;
		color: var(--qq-text);
	}

	.cd-postmenu-action__text--danger {
		color: #f0526b;
	}

	.cd-postmenu-cancel {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		margin-top: 10px;
		border-radius: 11px;
		background-color: var(--qq-bg);
	}

	.cd-postmenu-cancel__text {
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.cd-comment-list {
		flex: 1;
		min-height: 0;
		height: 0;
		padding: 2px 16px;
	}

	.cd-comment {
		display: flex;
		align-items: flex-start;
		padding: 8px 0;
	}

	.cd-comment__body {
		flex: 1;
		min-width: 0;
		margin-left: 9px;
	}

	.cd-comment__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.cd-comment__name {
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cd-comment__time {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.cd-comment__text {
		display: block;
		margin-top: 3px;
		font-size: 12.5px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.cd-comment-empty {
		padding: 40px 0;
		text-align: center;
	}

	.cd-comment-empty__text {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.cd-comment-input-row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		padding: 8px 14px 0;
		border-top: 1px solid var(--qq-divider);
	}

	.cd-comment-input {
		flex: 1;
		height: 36px;
		padding: 0 12px;
		border-radius: 18px;
		background-color: var(--qq-bg);
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.cd-comment-send {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 32px;
		padding: 0 14px;
		border-radius: 16px;
		background-color: var(--qq-bg);
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.cd-comment-send--active {
		background: linear-gradient(135deg, #18c0ff, #0a9ed8);
		color: #ffffff;
		font-weight: 500;
	}

	.cd-share-sheet {
		padding-bottom: calc(14px + env(safe-area-inset-bottom));
	}

	.cd-share-tip {
		display: block;
		padding: 0 16px 6px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.cd-share-list {
		max-height: 52vh;
		padding: 0 16px;
	}

	.cd-share-row {
		display: flex;
		align-items: center;
		padding: 9px 0;
	}

	.cd-share-row__body {
		flex: 1;
		min-width: 0;
		margin-left: 10px;
	}

	.cd-share-row__name {
		display: block;
		font-size: 13px;
		font-weight: 500;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.cd-share-row__meta {
		display: block;
		margin-top: 2px;
		font-size: 10px;
		color: var(--qq-text-3);
	}
</style>
