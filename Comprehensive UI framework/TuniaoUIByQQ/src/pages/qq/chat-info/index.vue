<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad, onShow } from '@dcloudio/uni-app'
	import {
		clearConversationMessages,
		findConversation,
		findUser,
		getMessages,
		isBlocked,
		removeConversation,
		sharedGroupsOf,
		toggleBlockedUser,
	} from '@/qq/store'
	import {
		TAB_PATHS,
		goChatHistory,
		goGroupInfo,
		goMissingConversation,
		goUserDetail,
		isSingleConversation,
	} from '@/qq/router'
	import type { QQConversation, QQUser } from '@/qq/types'

	const convId = ref('')
	let missingRedirected = false
	const conv = computed<QQConversation | undefined>(() => findConversation(convId.value))
	const contact = computed<QQUser>(() => findUser(conv.value?.targetId || ''))

	const messageCount = computed(() => (conv.value ? getMessages(conv.value.id).length : 0))
	const blocked = computed(() => (conv.value ? isBlocked(conv.value.targetId) : false))

	const commonGroups = computed(() => sharedGroupsOf(conv.value?.targetId || ''))

	const confirmOpen = ref(false)
	const confirmTitle = ref('')
	const confirmContent = ref('')
	const confirmText = ref('')
	const pendingConfirm = ref<'clear' | 'delete' | 'block' | ''>('')
	const reportOpen = ref(false)

	function openConfirm(type: 'clear' | 'delete' | 'block', title: string, content: string, text: string) {
		pendingConfirm.value = type
		confirmTitle.value = title
		confirmContent.value = content
		confirmText.value = text
		confirmOpen.value = true
	}

	function closeConfirm() {
		confirmOpen.value = false
		pendingConfirm.value = ''
	}

	onLoad((options: any) => {
		convId.value = options?.id || ''
		if (!isSingleConversation(convId.value)) {
			missingRedirected = true
			goMissingConversation('聊天信息不存在')
			return
		}
	})

	onShow(() => {
		// 从本页进入资料页删除好友后返回，会话已删除，不能停留在空白聊天信息页
		if (findConversation(convId.value)) return
		if (missingRedirected) return
		missingRedirected = true
		goMissingConversation('会话已删除')
	})

	function onProfile() {
		if (!conv.value) return
		goUserDetail(conv.value.targetId)
	}

	function onHistory() {
		if (!conv.value) return
		goChatHistory(conv.value.id)
	}

	function onCommonGroup(group: QQConversation) {
		goGroupInfo(group.id)
	}

	function onClearHistory() {
		if (!conv.value) return
		if (!messageCount.value) {
			uni.showToast({ title: '没有聊天记录可清空', icon: 'none' })
			return
		}
		const name = conv.value.name
		const count = messageCount.value
		openConfirm(
			'clear',
			'清空聊天记录',
			`将删除与「${name}」的 ${count} 条聊天记录，且无法恢复。`,
			'清空',
		)
	}

	function onDeleteConversation() {
		if (!conv.value) return
		const name = conv.value.name
		openConfirm(
			'delete',
			'删除会话',
			`删除后「${name}」会从消息列表移除，聊天记录仍保留在本地演示数据中。`,
			'删除',
		)
	}

	function doConfirm() {
		const type = pendingConfirm.value
		if (!type || !conv.value) return
		closeConfirm()
		if (type === 'clear') {
			clearConversationMessages(convId.value)
			uni.showToast({ title: '聊天记录已清空', icon: 'none' })
			return
		}
		if (type === 'delete') {
			removeConversation(convId.value)
			uni.showToast({ title: '会话已删除', icon: 'none' })
			setTimeout(() => uni.reLaunch({ url: TAB_PATHS.message }), 600)
			return
		}
		toggleBlockedUser(conv.value.targetId)
		uni.showToast({ title: '已加入黑名单', icon: 'none' })
	}

	function onBlock() {
		if (!conv.value) return
		const name = conv.value.name
		if (blocked.value) {
			toggleBlockedUser(conv.value.targetId)
			uni.showToast({ title: '已移出黑名单', icon: 'none' })
			return
		}
		openConfirm(
			'block',
			'加入黑名单',
			`加入后你将不再收到「${name}」的消息，也不会看到对方的空间动态。`,
			'加入',
		)
	}

	function onReport() {
		reportOpen.value = true
	}

	function onReportSelect(key: string) {
		reportOpen.value = false
		const labels: Record<string, string> = {
			harass: '骚扰信息',
			fraud: '诈骗 / 广告',
			infringe: '侵权内容',
			other: '其他问题',
		}
		uni.showToast({ title: `已提交投诉：${labels[key] || '其他问题'}`, icon: 'none' })
	}
</script>

<template>
	<view v-if="conv" class="qq-page chat-info-page">
		<!-- 单聊资料头 -->
		<view
			class="ci-hero"
			:style="{ backgroundImage: `linear-gradient(150deg, ${conv.avatarFrom} 0%, ${conv.avatarTo} 58%, #0a83c4 100%)` }"
		>
			<view class="ci-hero__glow" />
			<qq-navbar title="聊天信息" bg="transparent" color="#FFFFFF" :border="false" />

			<view class="ci-hero__body">
				<view class="ci-hero__profile">
					<qq-avatar
						:name="conv.name"
						:from="conv.avatarFrom"
						:to="conv.avatarTo"
						:size="66"
					/>
					<view class="ci-hero__info">
						<view class="ci-hero__name-row">
							<text class="ci-hero__name">{{ conv.name }}</text>
							<text v-if="conv.online" class="ci-online">在线</text>
							<text v-if="conv.muted" class="ci-badge">免打扰</text>
							<text v-if="blocked" class="ci-badge ci-badge--danger">黑名单</text>
						</view>
						<text v-if="conv.name !== contact.name" class="ci-hero__alias">
							昵称 {{ contact.name }} · QQ {{ contact.qq }}
						</text>
						<text v-else class="ci-hero__alias">QQ {{ contact.qq }}</text>
						<text class="ci-hero__sign">{{ contact.signature || '这个人很懒，什么都没留下' }}</text>
					</view>
				</view>

				<view class="ci-hero__foot">
					<view class="ci-hero__stat">
						<text class="ci-hero__stat-value">{{ commonGroups.length }}</text>
						<text class="ci-hero__stat-label">共同群聊</text>
					</view>
					<view class="ci-hero__stat">
						<text class="ci-hero__stat-value">{{ messageCount }}</text>
						<text class="ci-hero__stat-label">聊天记录</text>
					</view>
					<view class="ci-hero__profile-btn" @tap="onProfile">
						<text class="ci-hero__profile-text">查看资料</text>
						<tn-icon name="right" size="12px" color="#FFFFFF" />
					</view>
				</view>
			</view>
		</view>

		<!-- 共同群聊 -->
		<view v-if="commonGroups.length" class="ci-card">
			<view class="ci-card__hd">
				<text class="ci-card__title">共同群聊</text>
				<text class="ci-card__count">{{ commonGroups.length }} 个</text>
			</view>
			<scroll-view class="ci-groups" scroll-x :show-scrollbar="false">
				<view class="ci-groups__row">
					<view
						v-for="group in commonGroups"
						:key="group.id"
						class="ci-group"
						@tap="onCommonGroup(group)"
					>
						<qq-avatar
							:name="group.name"
							:from="group.avatarFrom"
							:to="group.avatarTo"
							:text="group.name.slice(0, 1)"
							:size="42"
						/>
						<view class="ci-group__main">
							<text class="ci-group__name">{{ group.name }}</text>
							<text class="ci-group__meta">{{ group.members }} 人</text>
						</view>
						<tn-icon name="right" size="13px" color="tn-grey-light" />
					</view>
				</view>
			</scroll-view>
		</view>

		<!-- 聊天记录 -->
		<view class="ci-card">
			<view class="ci-card__hd">
				<text class="ci-card__title">聊天与记录</text>
			</view>
			<view class="ci-row" @tap="onHistory">
				<view class="ci-row__icon ci-row__icon--blue">
					<tn-icon name="search" size="17px" color="#12B7F5" />
				</view>
				<text class="ci-row__label">查找聊天记录</text>
				<text class="ci-row__value">{{ messageCount }} 条可搜索</text>
				<tn-icon name="right" size="13px" color="tn-grey-light" />
			</view>
			<view class="ci-row" @tap="onClearHistory">
				<view class="ci-row__icon ci-row__icon--orange">
					<tn-icon name="delete" size="17px" color="#FF9F1C" />
				</view>
				<text class="ci-row__label">清空聊天记录</text>
				<text class="ci-row__value ci-row__value--danger">不可恢复</text>
				<tn-icon name="right" size="13px" color="tn-grey-light" />
			</view>
		</view>

		<!-- 消息设置 -->
		<view class="ci-card">
			<view class="ci-card__hd">
				<text class="ci-card__title">消息设置</text>
			</view>
			<view class="ci-row">
				<view class="ci-row__icon ci-row__icon--purple">
					<tn-icon name="notice-fill" size="17px" color="#8E54E9" />
				</view>
				<text class="ci-row__label">消息免打扰</text>
				<view class="ci-row__switch">
					<tn-switch v-model="conv.muted" active-color="tn-blue" />
				</view>
			</view>
			<view class="ci-row">
				<view class="ci-row__icon ci-row__icon--green">
					<tn-icon name="star" size="17px" color="#32C48D" />
				</view>
				<text class="ci-row__label">置顶聊天</text>
				<view class="ci-row__switch">
					<tn-switch v-model="conv.pinned" active-color="tn-blue" />
				</view>
			</view>
		</view>

		<!-- 备注与隐私 -->
		<view class="ci-card">
			<view class="ci-card__hd">
				<text class="ci-card__title">备注与隐私</text>
			</view>
			<view class="ci-row" @tap="onProfile">
				<view class="ci-row__icon ci-row__icon--blue">
					<tn-icon name="edit" size="17px" color="#4776E6" />
				</view>
				<text class="ci-row__label">设置备注与标签</text>
				<text class="ci-row__value">{{ conv.name !== contact.name ? '已设置备注' : '未设置' }}</text>
				<tn-icon name="right" size="13px" color="tn-grey-light" />
			</view>
			<view class="ci-row" @tap="onBlock">
				<view class="ci-row__icon ci-row__icon--red">
					<tn-icon name="close-circle" size="17px" color="#F0526B" />
				</view>
				<text class="ci-row__label">{{ blocked ? '移出黑名单' : '加入黑名单' }}</text>
				<text class="ci-row__value">{{ blocked ? '已加入' : '不再接收消息' }}</text>
				<tn-icon name="right" size="13px" color="tn-grey-light" />
			</view>
			<view class="ci-row" @tap="onReport">
				<view class="ci-row__icon ci-row__icon--grey">
					<tn-icon name="warning" size="17px" color="#8F959E" />
				</view>
				<text class="ci-row__label">投诉与反馈</text>
				<tn-icon name="right" size="13px" color="tn-grey-light" />
			</view>
		</view>

		<view class="ci-delete" @tap="onDeleteConversation">删除会话</view>

		<view class="ci-footer">聊天信息只保存在当前浏览器的本地演示快照</view>

		<qq-action-menu
			:visible="reportOpen"
			title="投诉该聊天"
			description="选择最接近的问题类型，演示环境会直接提交"
			:items="[
				{ key: 'harass', label: '骚扰信息', sub: '频繁发送无关内容或恶意打扰' },
				{ key: 'fraud', label: '诈骗 / 广告', sub: '诱导转账、虚假活动或批量广告' },
				{ key: 'infringe', label: '侵权内容', sub: '冒用身份、搬运作品或泄露隐私' },
				{ key: 'other', label: '其他问题', sub: '以上类型都不完全匹配' },
			]"
			@close="reportOpen = false"
			@select="onReportSelect"
		/>

		<!-- 清空 / 删除 / 拉黑确认：页面内面板，避免系统弹窗在跳转后残留 -->
		<view v-if="confirmOpen" class="ci-confirm-mask" @tap="closeConfirm">
			<view class="ci-confirm" @tap.stop>
				<text class="ci-confirm__title">{{ confirmTitle }}</text>
				<text class="ci-confirm__sub">{{ confirmContent }}</text>
				<view class="ci-confirm__btns">
					<view class="ci-confirm__btn" @tap="closeConfirm">
						<text class="ci-confirm__btn-text">取消</text>
					</view>
					<view class="ci-confirm__btn ci-confirm__btn--danger" @tap="doConfirm">
						<text class="ci-confirm__btn-text ci-confirm__btn-text--danger">{{ confirmText }}</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.chat-info-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 28px;
		background-color: var(--qq-card-2);
	}

	.ci-hero {
		position: relative;
		overflow: hidden;
		padding-bottom: 16px;
		border-radius: 0 0 22px 22px;
	}

	.ci-hero__glow {
		position: absolute;
		right: -46px;
		top: -70px;
		width: 190px;
		height: 190px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.ci-hero__body {
		position: relative;
		z-index: 1;
		padding: 0 16px;
	}

	.ci-hero__profile {
		display: flex;
		align-items: flex-start;
	}

	.ci-hero__info {
		flex: 1;
		min-width: 0;
		margin-left: 12px;
	}

	.ci-hero__name-row {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}

	.ci-hero__name {
		font-size: 21px;
		font-weight: 700;
		color: #ffffff;
	}

	.ci-online {
		display: flex;
		align-items: center;
		gap: 3px;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.85);
	}

	.ci-online::before {
		content: '';
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background-color: #7df5b6;
	}

	.ci-badge {
		padding: 1px 6px;
		border-radius: 7px;
		background-color: rgba(255, 255, 255, 0.16);
		font-size: 9px;
		color: rgba(255, 255, 255, 0.9);
	}

	.ci-badge--danger {
		background-color: rgba(255, 82, 108, 0.22);
	}

	.ci-hero__alias {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.7);
	}

	.ci-hero__sign {
		display: block;
		margin-top: 5px;
		font-size: 11.5px;
		line-height: 1.5;
		color: rgba(255, 255, 255, 0.82);
		display: -webkit-box;
		overflow: hidden;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.ci-hero__foot {
		display: flex;
		align-items: center;
		gap: 18px;
		margin-top: 14px;
		padding-top: 12px;
		border-top: 1px solid rgba(255, 255, 255, 0.16);
	}

	.ci-hero__stat {
		display: flex;
		align-items: baseline;
		gap: 3px;
	}

	.ci-hero__stat-value {
		font-size: 15px;
		font-weight: 600;
		color: #ffffff;
	}

	.ci-hero__stat-label {
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.68);
	}

	.ci-hero__profile-btn {
		display: flex;
		align-items: center;
		gap: 1px;
		height: 27px;
		margin-left: auto;
		padding: 0 10px;
		border-radius: 14px;
		background-color: rgba(255, 255, 255, 0.16);
		border: 1px solid rgba(255, 255, 255, 0.22);
	}

	.ci-hero__profile-text {
		font-size: 10.5px;
		color: #ffffff;
	}

	.ci-card {
		margin: 12px 12px 0;
		padding: 13px 13px 4px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.ci-card__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 7px;
	}

	.ci-card__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.ci-card__count {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.ci-groups {
		white-space: nowrap;
	}

	.ci-groups__row {
		display: flex;
		gap: 8px;
		padding-bottom: 8px;
	}

	.ci-group {
		display: flex;
		align-items: center;
		width: 168px;
		flex-shrink: 0;
		padding: 8px 9px;
		border-radius: 10px;
		background-color: var(--qq-bg);
	}

	.ci-group__main {
		flex: 1;
		min-width: 0;
		margin-left: 8px;
	}

	.ci-group__name {
		display: block;
		font-size: 12px;
		font-weight: 500;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.ci-group__meta {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.ci-row {
		display: flex;
		align-items: center;
		min-height: 47px;
		border-top: 1px solid var(--qq-divider);
	}

	.ci-row:first-of-type {
		border-top: none;
	}

	.ci-row__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		margin-right: 9px;
		border-radius: 8px;
	}

	.ci-row__icon--blue {
		background-color: rgba(18, 183, 245, 0.1);
	}

	.ci-row__icon--orange {
		background-color: rgba(255, 159, 28, 0.1);
	}

	.ci-row__icon--purple {
		background-color: rgba(142, 84, 233, 0.1);
	}

	.ci-row__icon--green {
		background-color: rgba(50, 196, 141, 0.1);
	}

	.ci-row__icon--red {
		background-color: rgba(240, 82, 107, 0.1);
	}

	.ci-row__icon--grey {
		background-color: rgba(143, 149, 158, 0.1);
	}

	.ci-row__label {
		flex: 1;
		font-size: 13px;
		color: var(--qq-text);
	}

	.ci-row__value {
		margin-right: 4px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.ci-row__value--danger {
		color: #f0526b;
	}

	.ci-row__switch {
		margin-right: 2px;
	}

	.ci-delete {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 44px;
		margin: 14px 12px 0;
		border-radius: 12px;
		background-color: var(--qq-card);
		font-size: 13px;
		font-weight: 500;
		color: #fa5151;
	}

	.ci-footer {
		padding: 10px 0 0;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.ci-confirm-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 24px;
		background-color: rgba(0, 0, 0, 0.42);
	}

	.ci-confirm {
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

	.ci-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.ci-confirm__sub {
		margin-top: 10px;
		font-size: 13px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.ci-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.ci-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.ci-confirm__btn--danger {
		background-color: #fa5151;
	}

	.ci-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.ci-confirm__btn-text--danger {
		color: #ffffff;
	}
</style>
