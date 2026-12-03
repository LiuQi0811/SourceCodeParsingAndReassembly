<script lang="ts" setup>
	/* 我的群聊：列出我加入的全部群，包含被「移除会话」隐藏但仍在群里的会话 */
	import { computed } from 'vue'
	import { groupConversations, qqStore } from '@/qq/store'
	import { goChatByConversation, goNewGroup } from '@/qq/router'
	import type { QQConversation } from '@/qq/types'

	const groups = computed(() => groupConversations.value)
	const totalMembers = computed(() => groups.value.reduce((sum, conv) => sum + (conv.members || 0), 0))
	const hiddenCount = computed(() => groups.value.filter((conv) => conv.hidden).length)

	function openGroup(conv: QQConversation) {
		goChatByConversation(conv.id)
	}

	function goCreate() {
		goNewGroup()
	}
</script>

<template>
	<view class="qq-page groups-page">
		<qq-navbar title="我的群聊" />

		<view class="mg-hero">
			<view class="mg-hero__main">
				<text class="mg-hero__title">{{ groups.length }} 个群聊</text>
				<text class="mg-hero__sub">共 {{ totalMembers }} 位群成员 · 点按任意群进入聊天</text>
			</view>
			<view class="mg-hero__create" @tap="goCreate">
				<tn-icon name="my-add" size="15px" color="#12B7F5" />
				<text class="mg-hero__create-text">发起群聊</text>
			</view>
		</view>

		<view v-if="hiddenCount" class="mg-tip">
			<tn-icon name="info" size="14px" color="#12B7F5" />
			<text class="mg-tip__text">
				{{ hiddenCount }} 个群已从消息列表移除，进入后会自动回到消息列表
			</text>
		</view>

		<view v-if="groups.length" class="mg-list">
			<view v-for="conv in groups" :key="conv.id" class="mg-row" @tap="openGroup(conv)">
				<view class="mg-row__avatar">
					<qq-avatar
						:name="conv.name"
						:from="conv.avatarFrom"
						:to="conv.avatarTo"
						:size="42"
					/>
				</view>
				<view class="mg-row__main">
					<view class="mg-row__name-line">
						<text class="mg-row__name">{{ conv.name }}</text>
						<text v-if="conv.hidden" class="mg-row__hidden">已移除会话</text>
					</view>
					<text class="mg-row__sub">
						{{ conv.members || 0 }} 人 · 群号 {{ conv.groupNo || '884213906' }}
					</text>
				</view>
				<view v-if="conv.unread" class="qq-badge">
					<text class="qq-badge__text">{{ conv.unread > 99 ? '99+' : conv.unread }}</text>
				</view>
				<tn-icon name="right" size="15px" color="tn-grey" />
			</view>
		</view>

		<qq-empty v-else icon="team" title="还没有群聊" sub="发起一个群聊，把好友拉进来" />

		<text class="mg-footer">群聊数据为本地演示 · 移除会话不会退出群</text>
	</view>
</template>

<style lang="scss" scoped>
	.groups-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 24px;
		background-color: var(--qq-card-2);
	}

	.mg-hero {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 8px 12px 12px;
		padding: 16px;
		border-radius: 14px;
		background: linear-gradient(135deg, #12b7f5, #4776e6);
	}

	.mg-hero__main {
		flex: 1;
		min-width: 0;
	}

	.mg-hero__title {
		display: block;
		font-size: 17px;
		font-weight: 600;
		color: #fff;
	}

	.mg-hero__sub {
		display: block;
		margin-top: 5px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.86);
	}

	.mg-hero__create {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 7px 11px;
		border-radius: 16px;
		background-color: #fff;
	}

	.mg-hero__create-text {
		font-size: 11.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.mg-tip {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0 12px 10px;
		padding: 8px 11px;
		border-radius: 9px;
		background-color: rgba(18, 183, 245, 0.09);
	}

	.mg-tip__text {
		flex: 1;
		min-width: 0;
		font-size: 10.5px;
		line-height: 15px;
		color: var(--qq-text-2);
	}

	.mg-list {
		margin: 0 12px;
		border-radius: 14px;
		overflow: hidden;
		background-color: var(--qq-card);
	}

	.mg-row {
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 12px 14px;
		border-bottom: 1px solid var(--qq-line);
	}

	.mg-row:last-child {
		border-bottom: none;
	}

	.mg-row__avatar {
		flex-shrink: 0;
	}

	.mg-row__main {
		flex: 1;
		min-width: 0;
	}

	.mg-row__name-line {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.mg-row__name {
		max-width: 60%;
		overflow: hidden;
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.mg-row__hidden {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		font-size: 9.5px;
		line-height: 14px;
		color: var(--qq-text-3);
		background-color: var(--qq-card-2);
	}

	.mg-row__sub {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.mg-footer {
		display: block;
		margin-top: 16px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}
</style>
