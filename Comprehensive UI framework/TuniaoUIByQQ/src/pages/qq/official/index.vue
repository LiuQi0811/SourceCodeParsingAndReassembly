<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { qqStore, officialUnreadOf, officialUnreadTotal } from '@/qq/store'
	import { goOfficialArticle } from '@/qq/router'
	import type { QQOfficialAccount, QQOfficialArticle } from '@/qq/types'

	const activeAccount = ref('')

	const accounts = computed(() => qqStore.officialAccounts)

	const feed = computed(() => {
		const list = qqStore.officialAccounts.flatMap((account) =>
			account.articles.map((article) => ({ account, article }))
		)
		const filtered = activeAccount.value
			? list.filter((item) => item.account.id === activeAccount.value)
			: list
		return filtered.sort((a, b) => b.article.order - a.article.order)
	})

	const activeName = computed(() => {
		const account = qqStore.officialAccounts.find((item) => item.id === activeAccount.value)
		return account?.name || ''
	})

	function selectAccount(account: QQOfficialAccount) {
		activeAccount.value = activeAccount.value === account.id ? '' : account.id
	}

	function resetFilter() {
		activeAccount.value = ''
	}

	function openArticle(article: QQOfficialArticle) {
		goOfficialArticle(article.id)
	}
</script>

<template>
	<view class="qq-page official-page">
		<!-- 公众号头部 -->
		<view class="oa-hero">
			<view class="oa-hero__circle oa-hero__circle--one" />
			<view class="oa-hero__circle oa-hero__circle--two" />
			<qq-navbar title="公众号" bg="transparent" color="#FFFFFF" :border="false" />
			<view class="oa-hero__body">
				<text class="oa-hero__kicker">订阅号</text>
				<text class="oa-hero__title">今天，读点不一样的</text>
				<text class="oa-hero__meta">{{ accounts.length }} 个公众号 · {{ officialUnreadTotal }} 条未读</text>
			</view>
		</view>

		<!-- 公众号卡片 -->
		<view class="oa-accounts">
			<view
				v-for="account in accounts"
				:key="account.id"
				class="oa-account"
				:class="{ 'oa-account--active': activeAccount === account.id }"
				@tap="selectAccount(account)"
			>
				<view class="oa-account__top">
					<qq-avatar
						:name="account.name"
						:from="account.avatarFrom"
						:to="account.avatarTo"
						:text="account.avatarText"
						:size="40"
					/>
					<view v-if="officialUnreadOf(account.id)" class="oa-account__unread">
						{{ officialUnreadOf(account.id) }}
					</view>
					<text class="oa-account__category">{{ account.category }}</text>
				</view>
				<view class="oa-account__name-row">
					<text class="oa-account__name">{{ account.name }}</text>
					<text v-if="account.verified" class="oa-account__verify">✓</text>
				</view>
				<text class="oa-account__desc">{{ account.desc }}</text>
			</view>
		</view>

		<!-- 推送列表 -->
		<view class="oa-feed__head">
			<view class="oa-feed__title-row">
				<text class="oa-feed__title">最新推送</text>
				<text class="oa-feed__count">{{ feed.length }} 篇</text>
			</view>
			<view class="oa-filter">
				<text class="oa-filter__text">{{ activeName || '全部公众号' }}</text>
				<view v-if="activeAccount" class="oa-filter__reset" @tap="resetFilter">
					<tn-icon name="close" size="10px" color="#FF9F1C" />
					全部
				</view>
			</view>
		</view>

		<view class="oa-feed">
			<view
				v-for="item in feed"
				:key="item.article.id"
				class="oa-article"
				@tap="openArticle(item.article)"
			>
				<view class="oa-article__cover-wrap">
					<image class="oa-article__cover" :src="item.article.cover" mode="aspectFill" />
					<view v-if="!item.article.read" class="oa-article__new">新</view>
				</view>
				<view class="oa-article__main">
					<view class="oa-article__source">
						<qq-avatar
							:name="item.account.name"
							:from="item.account.avatarFrom"
							:to="item.account.avatarTo"
							:text="item.account.avatarText"
							:size="16"
						/>
						<text class="oa-article__account">{{ item.account.name }}</text>
						<text v-if="item.account.verified" class="oa-article__verify">✓</text>
						<text class="oa-article__time">{{ item.article.time }}</text>
					</view>
					<text class="oa-article__title" :class="{ 'oa-article__title--new': !item.article.read }">
						{{ item.article.title }}
					</text>
					<text class="oa-article__summary">{{ item.article.summary }}</text>
					<view class="oa-article__foot">
						<text class="oa-article__tag">{{ item.account.category }}</text>
						<text class="oa-article__read">{{ item.article.read ? '已读' : '未读' }}</text>
					</view>
				</view>
			</view>
		</view>

		<view class="oa-footer">公众号内容与阅读状态只保存在当前浏览器的演示快照</view>
	</view>
</template>

<style lang="scss" scoped>
	.official-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 28px;
		background-color: var(--qq-card-2);
	}

	.oa-hero {
		position: relative;
		overflow: hidden;
		padding-bottom: 26px;
		border-radius: 0 0 22px 22px;
		background: linear-gradient(135deg, #ff9a44 0%, #fc6076 62%, #e94e77 100%);
	}

	.oa-hero__circle {
		position: absolute;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.13);
	}

	.oa-hero__circle--one {
		top: -54px;
		right: -30px;
		width: 150px;
		height: 150px;
	}

	.oa-hero__circle--two {
		bottom: -46px;
		left: -38px;
		width: 118px;
		height: 118px;
		background-color: rgba(255, 255, 255, 0.08);
	}

	.oa-hero__body {
		position: relative;
		z-index: 1;
		padding: 0 16px;
	}

	.oa-hero__kicker {
		display: block;
		font-size: 10px;
		letter-spacing: 1px;
		color: rgba(255, 255, 255, 0.78);
	}

	.oa-hero__title {
		display: block;
		margin-top: 2px;
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.3px;
		color: #ffffff;
	}

	.oa-hero__meta {
		display: block;
		margin-top: 5px;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.76);
	}

	.oa-accounts {
		display: flex;
		gap: 8px;
		margin: -14px 12px 0;
	}

	.oa-account {
		flex: 1;
		min-width: 0;
		padding: 11px;
		border: 1px solid transparent;
		border-radius: 14px;
		background-color: var(--qq-card);
		box-shadow: 0 5px 14px rgba(24, 30, 42, 0.06);
	}

	.oa-account--active {
		border-color: rgba(255, 159, 28, 0.55);
		background-color: var(--qq-card);
	}

	.oa-account__top {
		position: relative;
		display: flex;
		align-items: center;
	}

	.oa-account__unread {
		display: flex;
		align-items: center;
		justify-content: center;
		position: absolute;
		left: 30px;
		top: -3px;
		z-index: 2;
		min-width: 15px;
		height: 15px;
		padding: 0 3px;
		box-sizing: border-box;
		border-radius: 8px;
		background-color: #ff4d6a;
		font-size: 8.5px;
		font-weight: 600;
		color: #ffffff;
	}

	.oa-account__category {
		margin-left: auto;
		padding: 1px 6px;
		border-radius: 5px;
		background-color: rgba(255, 159, 28, 0.1);
		font-size: 9px;
		color: #ff9f1c;
	}

	.oa-account__name-row {
		display: flex;
		align-items: center;
		gap: 3px;
		margin-top: 7px;
	}

	.oa-account__name {
		max-width: 90px;
		overflow: hidden;
		font-size: 13.5px;
		font-weight: 600;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--qq-text);
	}

	.oa-account__verify {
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

	.oa-account__desc {
		display: -webkit-box;
		margin-top: 3px;
		overflow: hidden;
		font-size: 9.5px;
		line-height: 1.4;
		color: var(--qq-text-3);
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.oa-feed__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 16px 15px 7px;
	}

	.oa-feed__title-row {
		display: flex;
		align-items: baseline;
		gap: 4px;
	}

	.oa-feed__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.oa-feed__count {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.oa-filter {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.oa-filter__text {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.oa-filter__reset {
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 3px 7px;
		border-radius: 9px;
		background-color: rgba(255, 159, 28, 0.11);
		font-size: 9.5px;
		color: #ff8a1e;
	}

	.oa-feed {
		padding: 0 12px;
	}

	.oa-article {
		display: flex;
		gap: 10px;
		margin-bottom: 8px;
		padding: 10px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.oa-article__cover-wrap {
		position: relative;
		flex-shrink: 0;
	}

	.oa-article__cover {
		display: block;
		width: 92px;
		height: 78px;
		border-radius: 10px;
	}

	.oa-article__new {
		position: absolute;
		left: 0;
		top: 0;
		padding: 1px 5px;
		border-radius: 10px 0 8px 0;
		background: linear-gradient(135deg, #ff9a44, #fc6076);
		font-size: 8px;
		font-weight: 600;
		color: #ffffff;
	}

	.oa-article__main {
		flex: 1;
		min-width: 0;
	}

	.oa-article__source {
		display: flex;
		align-items: center;
		gap: 3px;
	}

	.oa-article__account {
		max-width: 92px;
		overflow: hidden;
		font-size: 9.5px;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--qq-text-3);
	}

	.oa-article__verify {
		font-size: 8.5px;
		color: #ff9f1c;
	}

	.oa-article__time {
		margin-left: auto;
		font-size: 8.5px;
		color: var(--qq-text-3);
	}

	.oa-article__title {
		display: -webkit-box;
		margin-top: 3px;
		overflow: hidden;
		font-size: 13.5px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--qq-text);
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.oa-article__title--new {
		color: var(--qq-text);
	}

	.oa-article__summary {
		display: -webkit-box;
		margin-top: 2px;
		overflow: hidden;
		font-size: 9.5px;
		line-height: 1.4;
		color: var(--qq-text-3);
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.oa-article__foot {
		display: flex;
		align-items: center;
		gap: 5px;
		margin-top: 5px;
	}

	.oa-article__tag {
		padding: 1px 5px;
		border-radius: 4px;
		background-color: var(--qq-bg);
		font-size: 8.5px;
		color: var(--qq-text-3);
	}

	.oa-article__read {
		margin-left: auto;
		font-size: 8.5px;
		color: var(--qq-text-3);
	}

	.oa-footer {
		padding: 8px 0 0;
		text-align: center;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}
</style>
