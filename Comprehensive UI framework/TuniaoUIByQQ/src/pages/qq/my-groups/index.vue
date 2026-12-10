<script lang="ts" setup>
	/* 我的群聊：列出我加入的全部群，包含被「移除会话」隐藏但仍在群里的会话 */
	import { computed, ref } from 'vue'
	import { groupConversations, hideConversation, toggleMute, togglePin } from '@/qq/store'
	import { goChatByConversation, goNewGroup } from '@/qq/router'
	import type { QQConversation } from '@/qq/types'

	// 与消息列表一致：置顶的群排前面，其余保持入群顺序
	const groups = computed(() =>
		[...groupConversations.value].sort((a, b) => {
			const pin = Number(!!b.pinned) - Number(!!a.pinned)
			if (pin) return pin
			// 已退出的群沉到列表末尾，和在群里的分开
			return Number(!!a.left) - Number(!!b.left)
		})
	)
	const totalMembers = computed(() => groups.value.reduce((sum, conv) => sum + (conv.members || 0), 0))
	const hiddenCount = computed(() => groups.value.filter((conv) => conv.hidden).length)
	const leftCount = computed(() => groups.value.filter((conv) => conv.left).length)

	function openGroup(conv: QQConversation) {
		goChatByConversation(conv.id)
	}

	function goCreate() {
		goNewGroup()
	}

	const actionOpen = ref(false)
	const actionConv = ref<QQConversation | null>(null)

	function openAction(conv: QQConversation) {
		actionConv.value = conv
		actionOpen.value = true
	}

	function onActionSelect(key: string) {
		const conv = actionConv.value
		actionOpen.value = false
		actionConv.value = null
		if (!conv) return
		if (key === 'pin') {
			togglePin(conv.id)
			uni.showToast({ title: conv.pinned ? '已取消置顶' : '已置顶', icon: 'none' })
			return
		}
		if (key === 'mute') {
			toggleMute(conv.id)
			uni.showToast({ title: conv.muted ? '已开启免打扰' : '已关闭免打扰', icon: 'none' })
			return
		}
		if (key === 'remove') askRemove(conv)
	}

	const removeTarget = ref<QQConversation | null>(null)

	function askRemove(conv: QQConversation) {
		removeTarget.value = conv
	}

	function closeRemove() {
		removeTarget.value = null
	}

	function doRemove() {
		const conv = removeTarget.value
		if (!conv) return
		removeTarget.value = null
		if (conv.hidden) {
			uni.showToast({ title: '已在消息列表外', icon: 'none' })
			return
		}
		hideConversation(conv.id)
		uni.showToast({ title: '已从消息列表移除', icon: 'none' })
	}
</script>

<template>
	<view class="qq-page groups-page">
		<qq-navbar title="我的群聊" />

		<view class="mg-hero">
			<view class="mg-hero__main">
				<text class="mg-hero__title">{{ groups.length }} 个群聊</text>
				<text class="mg-hero__sub">
					共 {{ totalMembers }} 位群成员<text v-if="leftCount"> · {{ leftCount }} 个已退出</text> · 点按任意群进入聊天
				</text>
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
			<view
				v-for="conv in groups"
				:key="conv.id"
				class="mg-row"
				:class="{ 'mg-row--left': conv.left }"
				@tap="openGroup(conv)"
			>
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
						<text v-if="conv.pinned" class="mg-row__flag">置顶</text>
						<text v-if="conv.hidden" class="mg-row__hidden">已移除会话</text>
						<text v-if="conv.left" class="mg-row__left">已退出</text>
					</view>
					<text class="mg-row__sub">
						{{ conv.left ? '只可查看历史消息' : `${conv.members || 0} 人` }} · 群号
						{{ conv.groupNo || '884213906' }}
					</text>
				</view>
				<tn-icon v-if="conv.muted" name="notice-no" size="14px" color="tn-grey" />
				<view v-if="conv.unread" class="qq-badge">
					<text class="qq-badge__text">{{ conv.unread > 99 ? '99+' : conv.unread }}</text>
				</view>
				<view class="mg-row__more" @tap.stop="openAction(conv)">
					<tn-icon name="more-horizontal" size="17px" color="tn-grey" />
				</view>
			</view>
		</view>

		<qq-empty v-else icon="team" title="还没有群聊" sub="发起一个群聊，把好友拉进来" />

		<text class="mg-footer">群聊数据为本地演示 · 点「…」可置顶 / 免打扰 / 移除会话</text>

		<qq-action-menu
			:visible="actionOpen"
			:title="actionConv ? actionConv.name : ''"
			:description="actionConv ? `${actionConv.members || 0} 人 · 群号 ${actionConv.groupNo || '884213906'}` : ''"
			:items="[
				{
					key: 'pin',
					label: actionConv && actionConv.pinned ? '取消置顶' : '置顶',
					sub: '在消息列表与我的群聊里排到最前',
				},
				{
					key: 'mute',
					label: actionConv && actionConv.muted ? '取消免打扰' : '免打扰',
					sub: '新消息不再计入 Tab 未读提醒',
				},
				{
					key: 'remove',
					label: '移除会话',
					sub: '只从消息列表移除，群数据与记录保留',
					danger: true,
				},
			]"
			@close="actionOpen = false"
			@select="onActionSelect"
		/>

		<view v-if="removeTarget" class="mg-mask" @tap="closeRemove">
			<view class="mg-confirm" @tap.stop>
				<text class="mg-confirm__title">移除会话</text>
				<text class="mg-confirm__sub">
					确定把「{{ removeTarget.name }}」从消息列表移除吗？群聊记录会保留，可在「我的群聊」和联系人 · 群聊中找回。
				</text>
				<view class="mg-confirm__btns">
					<view class="mg-confirm__btn" @tap="closeRemove">
						<text class="mg-confirm__btn-text">取消</text>
					</view>
					<view class="mg-confirm__btn mg-confirm__btn--danger" @tap="doRemove">
						<text class="mg-confirm__btn-text mg-confirm__btn-text--danger">移除</text>
					</view>
				</view>
			</view>
		</view>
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

	.mg-row--left .mg-row__name {
		color: var(--qq-text-3);
	}

	.mg-row__left {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		font-size: 9.5px;
		line-height: 14px;
		color: #e8706c;
		background-color: rgba(250, 81, 81, 0.1);
	}

	.mg-row__sub {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.mg-row__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 28px;
		flex-shrink: 0;
	}

	.mg-row__flag {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		font-size: 9.5px;
		line-height: 14px;
		color: #12b7f5;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.mg-mask {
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

	.mg-confirm {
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

	.mg-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.mg-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.mg-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.mg-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.mg-confirm__btn--danger {
		background-color: #fa5151;
	}

	.mg-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.mg-confirm__btn-text--danger {
		color: #ffffff;
	}

	.mg-footer {
		display: block;
		margin-top: 16px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}
</style>
