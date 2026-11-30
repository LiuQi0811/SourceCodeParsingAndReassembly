<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		markOfficialArticleRead,
		officialAccountOf,
		officialArticleOf,
		qqStore,
		shareOfficialArticleToChat,
	} from '@/qq/store'
	import { goBack, goOfficial } from '@/qq/router'
	import type { QQConversation } from '@/qq/types'

	const articleId = ref('')
	const article = computed(() => officialArticleOf(articleId.value))
	const account = computed(() => (article.value ? officialAccountOf(article.value.accountId) : undefined))
	const shareOpen = ref(false)

	const shareTargets = computed<QQConversation[]>(() => [...qqStore.conversations])

	onLoad((options: any) => {
		articleId.value = options?.id || ''
		if (!article.value) {
			uni.showToast({ title: '这篇文章不存在', icon: 'none' })
			setTimeout(() => goBack(), 500)
			return
		}
		markOfficialArticleRead(article.value.id)
	})

	function openShare() {
		shareOpen.value = true
	}

	function closeShare() {
		shareOpen.value = false
	}

	function shareTo(conv: QQConversation) {
		if (!article.value) return
		shareOfficialArticleToChat(article.value, conv.id)
		shareOpen.value = false
		uni.showToast({ title: `已分享到 ${conv.name}`, icon: 'none' })
	}

	function enterOfficial() {
		goOfficial()
	}
</script>

<template>
	<view v-if="article && account" class="qq-page official-article-page">
		<!-- 文章封面 -->
		<view class="oa-art-cover">
			<image class="oa-art-cover__image" :src="article.cover" mode="aspectFill" />
			<view class="oa-art-cover__shade" />
			<qq-navbar title="公众号文章" bg="transparent" color="#FFFFFF" :border="false" />
			<view class="oa-art-cover__source">
				<qq-avatar
					:name="account.name"
					:from="account.avatarFrom"
					:to="account.avatarTo"
					:text="account.avatarText"
					:size="28"
				/>
				<view class="oa-art-cover__source-main">
					<view class="oa-art-cover__source-name">
						<text>{{ account.name }}</text>
						<text v-if="account.verified" class="oa-art-cover__verify">✓</text>
					</view>
					<text class="oa-art-cover__time">{{ article.time }} · {{ account.category }}</text>
				</view>
			</view>
		</view>

		<!-- 正文 -->
		<view class="oa-art-sheet">
			<text class="oa-art-title">{{ article.title }}</text>
			<text class="oa-art-summary">{{ article.summary }}</text>

			<view class="oa-art-meta">
				<text class="oa-art-meta__account">{{ account.name }}</text>
				<text class="oa-art-meta__dot">·</text>
				<text class="oa-art-meta__read">{{ article.content.length }} 段 · {{ article.read ? '已读' : '未读' }}</text>
				<text class="oa-art-meta__tag">{{ account.category }}</text>
			</view>

			<view class="oa-art-divider" />

			<text v-for="(paragraph, index) in article.content" :key="index" class="oa-art-paragraph">
				{{ paragraph }}
			</text>

			<view class="oa-art-end">
				<view class="oa-art-end__line" />
				<text class="oa-art-end__text">完</text>
				<view class="oa-art-end__line" />
			</view>

			<view class="oa-art-actions">
				<view class="oa-art-action oa-art-action--primary" @tap="openShare">
					<tn-icon name="share-triangle" size="16px" color="#FFFFFF" />
					<text>分享到聊天</text>
				</view>
				<view class="oa-art-action oa-art-action--ghost" @tap="enterOfficial">
					<tn-icon name="message" size="16px" color="#FF8A1E" />
					<text>进入公众号</text>
				</view>
			</view>

			<view class="oa-art-footer">本文为原型演示内容，不连接真实公众号</view>
		</view>

		<!-- 分享面板 -->
		<view v-if="shareOpen" class="oa-share-mask" @tap="closeShare">
			<view class="oa-share-sheet" @tap.stop>
				<view class="oa-share-head">
					<view>
						<text class="oa-share-title">分享到聊天</text>
						<text class="oa-share-sub">选择一位好友或群聊发送文章卡片</text>
					</view>
					<view class="oa-share-close" @tap="closeShare">
						<tn-icon name="close" size="15px" color="tn-grey" />
					</view>
				</view>
				<scroll-view class="oa-share-list" scroll-y :show-scrollbar="false">
					<view
						v-for="conv in shareTargets"
						:key="conv.id"
						class="oa-share-target"
						@tap="shareTo(conv)"
					>
						<qq-avatar
							:name="conv.name"
							:from="conv.avatarFrom"
							:to="conv.avatarTo"
							:text="conv.name.slice(0, 1)"
							:size="39"
						/>
						<view class="oa-share-target__main">
							<text class="oa-share-target__name">{{ conv.name }}</text>
							<text class="oa-share-target__meta">
								{{ conv.type === 'group' ? '群聊' : conv.type === 'service' ? '服务号' : '单聊' }}
								<text v-if="conv.members"> · {{ conv.members }} 人</text>
							</text>
						</view>
						<view class="oa-share-target__send">
							<tn-icon name="share-triangle" size="13px" color="#FF8A1E" />
						</view>
					</view>
				</scroll-view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.official-article-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 28px;
		background-color: var(--qq-card-2);
	}

	.oa-art-cover {
		position: relative;
		height: 210px;
		overflow: hidden;
		border-radius: 0 0 22px 22px;
		background-color: #2c2f36;
	}

	.oa-art-cover__image {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		height: 100%;
	}

	.oa-art-cover__shade {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		height: 100%;
		background: linear-gradient(
			180deg,
			rgba(16, 21, 30, 0.32) 0%,
			rgba(16, 21, 30, 0.08) 42%,
			rgba(16, 21, 30, 0.76) 100%
		);
	}

	.oa-art-cover__source {
		position: absolute;
		left: 16px;
		right: 16px;
		bottom: 14px;
		z-index: 2;
		display: flex;
		align-items: center;
	}

	.oa-art-cover__source-main {
		flex: 1;
		min-width: 0;
		margin-left: 8px;
	}

	.oa-art-cover__source-name {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		font-weight: 600;
		color: #ffffff;
	}

	.oa-art-cover__verify {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background-color: #ff9f1c;
		font-size: 8px;
		color: #ffffff;
	}

	.oa-art-cover__time {
		display: block;
		margin-top: 2px;
		font-size: 9px;
		color: rgba(255, 255, 255, 0.72);
	}

	.oa-art-sheet {
		margin: -16px 8px 0;
		padding: 17px 15px 4px;
		border-radius: 18px;
		background-color: var(--qq-card);
	}

	.oa-art-title {
		display: block;
		font-size: 21px;
		font-weight: 700;
		line-height: 1.4;
		letter-spacing: -0.2px;
		color: var(--qq-text);
	}

	.oa-art-summary {
		display: block;
		margin-top: 7px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-3);
	}

	.oa-art-meta {
		display: flex;
		align-items: center;
		margin-top: 10px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.oa-art-meta__account {
		color: #ff8a1e;
	}

	.oa-art-meta__dot {
		margin: 0 4px;
	}

	.oa-art-meta__tag {
		margin-left: auto;
		padding: 1px 6px;
		border-radius: 5px;
		background-color: rgba(255, 159, 28, 0.1);
		font-size: 8.5px;
		color: #ff9f1c;
	}

	.oa-art-divider {
		height: 1px;
		margin: 14px 0 14px;
		background-color: var(--qq-divider);
	}

	.oa-art-paragraph {
		display: block;
		margin-bottom: 13px;
		font-size: 14px;
		line-height: 1.85;
		letter-spacing: 0.2px;
		color: var(--qq-text);
		text-align: justify;
	}

	.oa-art-end {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 20px 24px 18px;
	}

	.oa-art-end__line {
		flex: 1;
		height: 1px;
		background-color: var(--qq-divider);
	}

	.oa-art-end__text {
		font-size: 9px;
		letter-spacing: 2px;
		color: var(--qq-text-3);
	}

	.oa-art-actions {
		display: flex;
		gap: 8px;
		margin-top: 4px;
	}

	.oa-art-action {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		height: 40px;
		border-radius: 12px;
		font-size: 12px;
		font-weight: 500;
	}

	.oa-art-action--primary {
		flex: 1;
		background: linear-gradient(135deg, #ff9a44, #fc6076);
		color: #ffffff;
	}

	.oa-art-action--ghost {
		width: 118px;
		background-color: rgba(255, 159, 28, 0.1);
		color: #ff8a1e;
	}

	.oa-art-footer {
		padding: 10px 0 4px;
		text-align: center;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.oa-share-mask {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 3000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(15, 20, 28, 0.42);
	}

	.oa-share-sheet {
		width: 100%;
		max-height: 68vh;
		padding: 15px 13px 10px;
		box-sizing: border-box;
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
	}

	.oa-share-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		padding: 0 2px 10px;
	}

	.oa-share-title {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.oa-share-sub {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.oa-share-close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background-color: var(--qq-bg);
	}

	.oa-share-list {
		max-height: 48vh;
	}

	.oa-share-target {
		display: flex;
		align-items: center;
		padding: 7px 2px;
		border-top: 1px solid var(--qq-divider);
	}

	.oa-share-target:first-child {
		border-top: none;
	}

	.oa-share-target__main {
		flex: 1;
		min-width: 0;
		margin-left: 9px;
	}

	.oa-share-target__name {
		display: block;
		overflow: hidden;
		font-size: 12.5px;
		font-weight: 500;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--qq-text);
	}

	.oa-share-target__meta {
		display: block;
		margin-top: 1px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.oa-share-target__send {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 9px;
		background-color: rgba(255, 159, 28, 0.1);
	}
</style>
