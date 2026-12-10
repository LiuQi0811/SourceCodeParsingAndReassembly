<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import {
		contactGroupCount,
		contactsInGroup,
		createContactGroup,
		deleteContactGroup,
		renameContactGroup,
		qqStore,
		totalContactGroups,
		totalContacts,
	} from '@/qq/store'
	import { goContactGroup } from '@/qq/router'
	import type { QQContactGroup } from '@/qq/types'

	const sheetOpen = ref(false)
	const sheetMode = ref<'create' | 'rename'>('create')
	const editingId = ref('')
	const nameInput = ref('')

	const sheetTitle = computed(() => (sheetMode.value === 'create' ? '新建分组' : '重命名分组'))
	const sheetTip = computed(() =>
		sheetMode.value === 'create'
			? '创建后可以继续勾选要放进这个分组的好友'
			: '分组名称最多 8 个字，不会影响好友关系'
	)

	function previewMembers(group: QQContactGroup) {
		return contactsInGroup(group.id).slice(0, 4)
	}

	function extraMembers(group: QQContactGroup) {
		return Math.max(0, contactGroupCount(group.id) - 4)
	}

	function closeSheet() {
		sheetOpen.value = false
		nameInput.value = ''
		editingId.value = ''
	}

	function openCreate() {
		sheetMode.value = 'create'
		editingId.value = ''
		nameInput.value = ''
		sheetOpen.value = true
	}

	function openRename(group: QQContactGroup) {
		sheetMode.value = 'rename'
		editingId.value = group.id
		nameInput.value = group.name
		sheetOpen.value = true
	}

	function submitSheet() {
		const name = nameInput.value.trim()
		if (!name) {
			uni.showToast({ title: '请输入分组名称', icon: 'none' })
			return
		}
		if (sheetMode.value === 'create') {
			const group = createContactGroup(name)
			if (!group) {
				uni.showToast({ title: '名称不能为空或重复', icon: 'none' })
				return
			}
			closeSheet()
			uni.showToast({ title: '分组已创建', icon: 'none' })
			// 创建后直接进入成员勾选，省一步
			setTimeout(() => goContactGroup(group.id), 350)
			return
		}
		if (!renameContactGroup(editingId.value, name)) {
			uni.showToast({ title: '名称不能为空或重复', icon: 'none' })
			return
		}
		closeSheet()
		uni.showToast({ title: '已重命名', icon: 'none' })
	}

	const actionOpen = ref(false)
	const actionGroup = ref<QQContactGroup | null>(null)

	function onMore(group: QQContactGroup) {
		actionGroup.value = group
		actionOpen.value = true
	}

	function onActionSelect(key: string) {
		const group = actionGroup.value
		actionOpen.value = false
		actionGroup.value = null
		if (!group) return
		if (key === 'rename') openRename(group)
		if (key === 'members') goContactGroup(group.id)
		if (key === 'delete') confirmDelete(group)
	}

	const deleteTarget = ref<QQContactGroup | null>(null)

	function confirmDelete(group: QQContactGroup) {
		deleteTarget.value = group
	}

	function closeDelete() {
		deleteTarget.value = null
	}

	function doDeleteGroup() {
		const group = deleteTarget.value
		if (!group) return
		deleteTarget.value = null
		if (deleteContactGroup(group.id)) {
			uni.showToast({ title: '分组已删除', icon: 'none' })
		}
	}
</script>

<template>
	<view class="qq-page groups-page">
		<qq-navbar title="分组管理" />

		<view class="groups-hero">
			<view class="groups-hero__title">把好友放进合适的位置</view>
			<text class="groups-hero__sub">分组只影响联系人筛选，不改变好友关系；一个好友可以同时在多个分组。</text>
			<view class="groups-hero__stats">
				<view class="groups-hero__stat">
					<text class="groups-hero__value">{{ totalContactGroups }}</text>
					<text class="groups-hero__label">个分组</text>
				</view>
				<view class="groups-hero__line" />
				<view class="groups-hero__stat">
					<text class="groups-hero__value">{{ totalContacts }}</text>
					<text class="groups-hero__label">位好友</text>
				</view>
			</view>
		</view>

		<view class="groups-list">
			<view
				v-for="group in qqStore.contactGroups"
				:key="group.id"
				class="group-card"
				@tap="goContactGroup(group.id)"
			>
				<view class="group-card__head">
					<view
						class="group-card__icon"
						:style="{ backgroundColor: `${group.color}18`, color: group.color }"
					>
						<tn-icon name="team" size="21px" :color="group.color" />
					</view>
					<view class="group-card__info">
						<view class="group-card__name-line">
							<text class="group-card__name">{{ group.name }}</text>
							<text class="group-card__count">{{ contactGroupCount(group.id) }} 位</text>
						</view>
						<text class="group-card__desc">
							{{ contactGroupCount(group.id) ? '点按管理这个分组的好友' : '还没有好友，点按添加' }}
						</text>
					</view>
					<view class="group-card__more" @tap.stop="onMore(group)">
						<tn-icon name="more-horizontal" size="18px" color="tn-grey" />
					</view>
					<tn-icon name="right" size="15px" color="tn-grey" />
				</view>

				<view class="group-card__members">
					<view
						v-for="member in previewMembers(group)"
						:key="member.id"
						class="group-card__avatar"
					>
						<qq-avatar
							:name="member.name"
							:from="member.avatarFrom"
							:to="member.avatarTo"
							:size="28"
						/>
					</view>
					<view v-if="extraMembers(group)" class="group-card__extra">
						+{{ extraMembers(group) }}
					</view>
					<text v-if="!contactGroupCount(group.id)" class="group-card__empty">暂无成员</text>
				</view>
			</view>

			<view v-if="!qqStore.contactGroups.length" class="groups-empty">
				<qq-empty
					icon="team"
					title="还没有好友分组"
					sub="新建一个分组，把常联系的人放在一起"
					action-text="新建分组"
					@action="openCreate"
				/>
			</view>
		</view>

		<view class="groups-create" @tap="openCreate">
			<tn-icon name="add" size="17px" color="tn-white" />
			<text>新建分组</text>
		</view>

		<view class="groups-footer">分组数据只保存在当前浏览器，清空演示数据后恢复 4 个默认分组</view>

		<!-- 新建 / 重命名面板 -->
		<view v-if="sheetOpen" class="group-mask" @tap="closeSheet">
			<view class="group-sheet" @tap.stop>
				<view class="group-sheet__grip" />
				<view class="group-sheet__head">
					<text class="group-sheet__title">{{ sheetTitle }}</text>
					<view class="group-sheet__close" @tap="closeSheet">
						<tn-icon name="close" size="15px" color="tn-grey" />
					</view>
				</view>
				<view class="group-sheet__input-box">
					<input
						v-model="nameInput"
						class="group-sheet__input"
						maxlength="8"
						placeholder="给分组起个名字"
						placeholder-class="group-sheet__placeholder"
						confirm-type="done"
						@confirm="submitSheet"
					/>
					<text class="group-sheet__length">{{ nameInput.length }}/8</text>
				</view>
				<view
					class="group-sheet__button"
					:class="{ 'group-sheet__button--active': nameInput.trim().length }"
					@tap="submitSheet"
				>
					{{ sheetMode === 'create' ? '创建分组' : '保存名称' }}
				</view>
				<text class="group-sheet__tip">{{ sheetTip }}</text>
			</view>
		</view>

		<qq-action-menu
			:visible="actionOpen"
			:title="actionGroup ? actionGroup.name : ''"
			description="分组只影响联系人筛选，不改变好友关系"
			:items="[
				{ key: 'rename', label: '重命名', sub: '修改分组名称，最多 8 个字' },
				{ key: 'members', label: '管理成员', sub: '勾选好友加入或移出这个分组' },
				{ key: 'delete', label: '删除分组', sub: '组内好友不会被删除', danger: true },
			]"
			@close="actionOpen = false"
			@select="onActionSelect"
		/>

		<view v-if="deleteTarget" class="groups-confirm-mask" @tap="closeDelete">
			<view class="groups-confirm" @tap.stop>
				<text class="groups-confirm__title">删除分组</text>
				<text class="groups-confirm__sub">
					确定删除「{{ deleteTarget.name }}」吗？组内好友不会被删除，之后仍可在其他分组中找到他们。
				</text>
				<view class="groups-confirm__btns">
					<view class="groups-confirm__btn" @tap="closeDelete">
						<text class="groups-confirm__btn-text">取消</text>
					</view>
					<view class="groups-confirm__btn groups-confirm__btn--danger" @tap="doDeleteGroup">
						<text class="groups-confirm__btn-text groups-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.groups-page {
		min-height: 100vh;
		padding-bottom: 30px;
		background-color: var(--qq-bg);
	}

	.groups-hero {
		margin: 12px 12px 0;
		padding: 16px;
		border-radius: 15px;
		background: linear-gradient(150deg, #5b8def 0%, #7c5cff 100%);
		box-shadow: 0 8px 20px rgba(91, 141, 239, 0.2);
	}

	.groups-hero__title {
		font-size: 17px;
		font-weight: 700;
		color: #ffffff;
	}

	.groups-hero__sub {
		display: block;
		margin-top: 6px;
		font-size: 10.5px;
		line-height: 1.6;
		color: rgba(255, 255, 255, 0.76);
	}

	.groups-hero__stats {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 15px;
	}

	.groups-hero__stat {
		display: flex;
		align-items: baseline;
		gap: 4px;
	}

	.groups-hero__value {
		font-size: 21px;
		font-weight: 700;
		color: #ffffff;
		line-height: 1;
	}

	.groups-hero__label {
		font-size: 10px;
		color: rgba(255, 255, 255, 0.7);
	}

	.groups-hero__line {
		width: 1px;
		height: 18px;
		background-color: rgba(255, 255, 255, 0.25);
	}

	.groups-list {
		margin: 12px;
		padding: 4px 14px;
		background-color: var(--qq-card);
		border-radius: 14px;
	}

	.group-card {
		padding: 11px 0 10px;
		border-top: 1px solid var(--qq-line);
	}

	.group-card:first-child {
		border-top: none;
	}

	.group-card__head {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.group-card__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 42px;
		height: 42px;
		border-radius: 12px;
		flex-shrink: 0;
	}

	.group-card__info {
		flex: 1;
		min-width: 0;
	}

	.group-card__name-line {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.group-card__name {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.group-card__count {
		padding: 1px 5px;
		border-radius: 6px;
		background-color: var(--qq-card-2);
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.group-card__desc {
		display: block;
		margin-top: 4px;
		font-size: 10.5px;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.group-card__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
	}

	.group-card__members {
		display: flex;
		align-items: center;
		margin: 9px 0 0 52px;
		min-height: 28px;
	}

	.group-card__avatar {
		margin-right: -6px;
	}

	.group-card__avatar:last-of-type {
		margin-right: 0;
	}

	.group-card__extra {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin-left: -6px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.group-card__empty {
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.groups-empty {
		padding: 20px 0;
	}

	.groups-create {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		height: 44px;
		margin: 0 12px;
		border-radius: 13px;
		background: linear-gradient(135deg, #12b7f5, #0a9ddb);
		box-shadow: 0 5px 14px rgba(18, 183, 245, 0.23);
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.groups-footer {
		padding: 12px 20px 6px;
		text-align: center;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.groups-confirm-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 3200;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		max-width: 430px;
		padding: 0 24px;
		box-sizing: border-box;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.44);
	}

	.groups-confirm {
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

	.groups-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.groups-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.65;
		color: var(--qq-text-2);
	}

	.groups-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.groups-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.groups-confirm__btn--danger {
		background-color: #fa5151;
	}

	.groups-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.groups-confirm__btn-text--danger {
		color: #ffffff;
	}

	.group-mask {
		position: fixed;
		inset: 0;
		z-index: 3000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(12, 18, 20, 0.46);
	}

	.group-sheet {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
	}

	.group-sheet__grip {
		width: 34px;
		height: 4px;
		margin: 0 auto 9px;
		border-radius: 2px;
		background-color: var(--qq-line-strong);
		opacity: 0.55;
	}

	.group-sheet__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.group-sheet__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.group-sheet__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.group-sheet__input-box {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 14px;
		padding: 11px 12px;
		border-radius: 10px;
		background-color: var(--qq-bg);
	}

	.group-sheet__input {
		flex: 1;
		height: 24px;
		font-size: 14px;
		color: var(--qq-text);
		background: transparent;
	}

	.group-sheet__placeholder {
		color: var(--qq-text-4);
	}

	.group-sheet__length {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.group-sheet__button {
		height: 42px;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-top: 14px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text-3);
	}

	.group-sheet__button--active {
		background: linear-gradient(135deg, #12b7f5, #0a9ddb);
		color: #ffffff;
	}

	.group-sheet__tip {
		display: block;
		margin-top: 9px;
		text-align: center;
		font-size: 10px;
		line-height: 1.5;
		color: var(--qq-text-4);
	}

	@media (max-width: 375px) {
		.groups-hero__title {
			font-size: 16px;
		}

		.group-card__members {
			margin-left: 48px;
		}
	}
</style>
