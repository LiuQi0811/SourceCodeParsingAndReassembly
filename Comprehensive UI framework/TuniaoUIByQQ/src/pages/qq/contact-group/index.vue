<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		contactsInGroup,
		findContactGroup,
		qqStore,
		toggleContactGroupMember,
	} from '@/qq/store'
	import { goBack } from '@/qq/router'
	import type { QQUser } from '@/qq/types'

	const groupId = ref('')
	const keyword = ref('')
	const clearOpen = ref(false)

	onLoad((options: any) => {
		groupId.value = options?.id || ''
	})

	const group = computed(() => findContactGroup(groupId.value))
	const selectedCount = computed(() => (group.value ? contactsInGroup(group.value.id).length : 0))

	const filteredContacts = computed<QQUser[]>(() => {
		const text = keyword.value.trim().toLowerCase()
		if (!text) return qqStore.contacts
		return qqStore.contacts.filter((contact) =>
			[contact.name, contact.remark || '', contact.qq, contact.signature || '']
				.join(' ')
				.toLowerCase()
				.includes(text)
		)
	})

	/** 搜索时选中的好友总数仍按整个分组计算 */
	function isSelected(userId: string) {
		return !!group.value?.memberIds.includes(userId)
	}

	function onToggle(userId: string) {
		if (!group.value) return
		toggleContactGroupMember(group.value.id, userId)
	}

	function onClear() {
		if (!group.value || !selectedCount.value) return
		clearOpen.value = true
	}

	function closeClear() {
		clearOpen.value = false
	}

	function doClear() {
		if (!group.value) return
		group.value.memberIds.splice(0, group.value.memberIds.length)
		clearOpen.value = false
		uni.showToast({ title: '已清空分组', icon: 'none' })
	}
</script>

<template>
	<view class="qq-page group-detail-page">
		<template v-if="group">
			<view
				class="group-detail-hero"
				:style="{ backgroundImage: `linear-gradient(160deg, ${group.color} 0%, #4a3f9f 100%)` }"
			>
				<qq-navbar
					bg="transparent"
					color="#ffffff"
					:border="false"
					:title="group.name"
				>
					<template #right>
						<view class="group-detail-done" @tap="goBack()">完成</view>
					</template>
				</qq-navbar>

				<view class="group-detail-hero__body">
					<view class="group-detail-hero__icon">
						<tn-icon name="team" size="27px" color="tn-white" />
					</view>
					<view class="group-detail-hero__info">
						<text class="group-detail-hero__name">{{ group.name }}</text>
						<text class="group-detail-hero__desc">
							{{ selectedCount }} 位好友 · 点按好友即可加入或移出
						</text>
					</view>
				</view>

				<view class="group-detail-hero__tip">
					<tn-icon name="safe" size="12px" color="tn-white" />
					<text>分组只影响联系人筛选，不会改变好友关系</text>
				</view>
			</view>

			<view class="group-detail-search">
				<tn-icon name="search" size="14px" color="tn-grey" />
				<input
					v-model="keyword"
					class="group-detail-search__input"
					placeholder="搜索好友昵称或 QQ 号"
					placeholder-class="group-detail-search__placeholder"
				/>
				<view v-if="keyword" class="group-detail-search__clear" @tap="keyword = ''">
					<tn-icon name="close" size="12px" color="tn-grey" />
				</view>
			</view>

			<view class="group-detail-list">
				<view class="group-detail-list__head">
					<text class="group-detail-list__title">全部好友</text>
					<text class="group-detail-list__count">
						{{ filteredContacts.length }} 位
					</text>
					<text
						v-if="selectedCount"
						class="group-detail-list__clear"
						@tap="onClear"
					>
						清空分组
					</text>
				</view>

				<view
					v-for="contact in filteredContacts"
					:key="contact.id"
					class="group-member"
					@tap="onToggle(contact.id)"
				>
					<qq-avatar
						:name="contact.name"
						:from="contact.avatarFrom"
						:to="contact.avatarTo"
						:online="!!contact.online"
						:size="40"
					/>
					<view class="group-member__info">
						<view class="group-member__name-line">
							<text class="group-member__name">{{ contact.remark || contact.name }}</text>
							<text v-if="contact.vip" class="qq-vip">SVIP</text>
						</view>
						<text class="group-member__desc">{{ contact.signature }}</text>
					</view>
					<view
						class="group-member__check"
						:class="{ 'group-member__check--active': isSelected(contact.id) }"
					>
						<tn-icon
							v-if="isSelected(contact.id)"
							name="check"
							size="15px"
							color="tn-white"
						/>
					</view>
				</view>

				<view v-if="!filteredContacts.length" class="group-detail-empty">
					<qq-empty
						icon="search"
						title="没有找到这位好友"
						sub="换个昵称或 QQ 号试试"
						compact
					/>
				</view>
			</view>

			<view class="group-detail-footer">
				点选会即时保存，返回联系人页后分组筛选立即生效
			</view>
		</template>

		<view v-else class="group-detail-missing">
			<qq-empty
				icon="warning"
				title="这个分组不存在"
				sub="可能已被删除，请返回分组管理"
				action-text="返回"
				@action="goBack()"
			/>
		</view>

		<!-- 清空分组确认：页面内面板，避免系统弹窗遮住好友列表 -->
		<view v-if="clearOpen && group" class="cg-confirm-mask" @tap="closeClear">
			<view class="cg-confirm" @tap.stop>
				<text class="cg-confirm__title">清空分组</text>
				<text class="cg-confirm__sub">
					确定把「{{ group.name }}」的 {{ selectedCount }} 位好友全部移出吗？好友不会被删除。
				</text>
				<view class="cg-confirm__btns">
					<view class="cg-confirm__btn" @tap="closeClear">
						<text class="cg-confirm__btn-text">取消</text>
					</view>
					<view class="cg-confirm__btn cg-confirm__btn--danger" @tap="doClear">
						<text class="cg-confirm__btn-text cg-confirm__btn-text--danger">清空</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.group-detail-page {
		min-height: 100vh;
		padding-bottom: 26px;
		background-color: var(--qq-bg);
	}

	.group-detail-hero {
		position: relative;
		padding-bottom: 18px;
		overflow: hidden;
		border-bottom-left-radius: 18px;
		border-bottom-right-radius: 18px;
	}

	.group-detail-hero::after {
		content: '';
		position: absolute;
		right: -70px;
		top: -66px;
		width: 230px;
		height: 230px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.group-detail-hero :deep(.qq-navbar) {
		position: relative;
		z-index: 3;
	}

	.group-detail-done {
		padding: 5px 12px;
		border-radius: 12px;
		background-color: rgba(255, 255, 255, 0.2);
		border: 1px solid rgba(255, 255, 255, 0.26);
		font-size: 11.5px;
		color: #ffffff;
	}

	.group-detail-hero__body {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 16px 0;
	}

	.group-detail-hero__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 56px;
		height: 56px;
		border-radius: 16px;
		background-color: rgba(255, 255, 255, 0.18);
		border: 1px solid rgba(255, 255, 255, 0.2);
	}

	.group-detail-hero__info {
		flex: 1;
		min-width: 0;
	}

	.group-detail-hero__name {
		font-size: 20px;
		font-weight: 700;
		color: #ffffff;
	}

	.group-detail-hero__desc {
		display: block;
		margin-top: 5px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.78);
	}

	.group-detail-hero__tip {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 13px 16px 0;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.74);
	}

	.group-detail-search {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 36px;
		margin: 12px 12px 0;
		padding: 0 12px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.group-detail-search__input {
		flex: 1;
		height: 22px;
		font-size: 12.5px;
		color: var(--qq-text);
		background: transparent;
	}

	.group-detail-search__placeholder {
		color: var(--qq-text-4);
	}

	.group-detail-search__clear {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.group-detail-list {
		margin: 10px 12px 0;
		padding: 2px 14px 6px;
		background-color: var(--qq-card);
		border-radius: 13px;
	}

	.group-detail-list__head {
		display: flex;
		align-items: center;
		padding: 10px 2px 4px;
	}

	.group-detail-list__title {
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.group-detail-list__count {
		margin-left: 5px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.group-detail-list__clear {
		margin-left: auto;
		font-size: 10.5px;
		color: #fa5151;
	}

	.group-member {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 0;
		border-top: 1px solid var(--qq-line);
	}

	.group-detail-list__head + .group-member {
		border-top: none;
	}

	.group-member__info {
		flex: 1;
		min-width: 0;
	}

	.group-member__name-line {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.group-member__name {
		font-size: 13.5px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.group-member__desc {
		display: block;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.group-member__check {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		border: 1.5px solid var(--qq-line-strong);
		box-sizing: border-box;
		transition: all 0.18s;
	}

	.group-member__check--active {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.group-detail-empty {
		padding-bottom: 8px;
	}

	.group-detail-footer {
		padding: 10px 20px 6px;
		text-align: center;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.group-detail-missing {
		padding-top: 70px;
	}

	.cg-confirm-mask {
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

	.cg-confirm {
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

	.cg-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.cg-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.cg-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.cg-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.cg-confirm__btn--danger {
		background-color: #fa5151;
	}

	.cg-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.cg-confirm__btn-text--danger {
		color: #ffffff;
	}
</style>
