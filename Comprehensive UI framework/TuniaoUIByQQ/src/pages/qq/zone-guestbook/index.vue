<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		addGuestbookEntry,
		canViewUserSpace,
		deleteGuestbookEntry,
		findUser,
		findUserOrNull,
		guestbookOf,
		qqStore,
		todayGuestbookCount,
	} from '@/qq/store'
	import { goChatWithUser, goMissingUser, goUserDetail } from '@/qq/router'
	import type { QQGuestbookEntry, QQUser } from '@/qq/types'

	const userId = ref('me')
	const user = ref<QQUser>(qqStore.user)
	const draft = ref('')
	const confirmTarget = ref<QQGuestbookEntry | null>(null)
	const confirmName = ref('')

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
	const entries = computed(() => guestbookOf(userId.value))
	const totalCount = computed(() => entries.value.length)
	const todayCount = computed(() => todayGuestbookCount(userId.value))

	const entryGroups = computed(() => {
		const groups: { day: string; list: QQGuestbookEntry[] }[] = []
		entries.value.forEach((entry) => {
			const group = groups.find((item) => item.day === entry.day)
			if (group) group.list.push(entry)
			else groups.push({ day: entry.day, list: [entry] })
		})
		return groups
	})

	const ownerName = computed(() => (isSelf.value ? '我' : user.value.name))

	function canReply(entry: QQGuestbookEntry) {
		return entry.userId !== 'me' && qqStore.contacts.some((contact) => contact.id === entry.userId)
	}

	function canDelete(entry: QQGuestbookEntry) {
		return isSelf.value || entry.userId === 'me'
	}

	function onSend() {
		const text = draft.value.trim()
		if (!text) {
			uni.showToast({ title: '先写点什么吧', icon: 'none' })
			return
		}
		const entry = addGuestbookEntry(userId.value, text)
		if (!entry) {
			uni.showToast({ title: '留言失败', icon: 'none' })
			return
		}
		draft.value = ''
		uni.showToast({ title: '留言成功', icon: 'none' })
	}

	function onReply(entry: QQGuestbookEntry) {
		goChatWithUser(entry.userId)
	}

	function onDelete(entry: QQGuestbookEntry) {
		const name = entry.userId === 'me' ? '我' : findUser(entry.userId).name
		confirmTarget.value = entry
		confirmName.value = name
	}

	function closeConfirm() {
		confirmTarget.value = null
		confirmName.value = ''
	}

	function doDeleteEntry() {
		const entry = confirmTarget.value
		if (!entry) return
		closeConfirm()
		if (deleteGuestbookEntry(userId.value, entry.id)) {
			uni.showToast({ title: '已删除', icon: 'none' })
		}
	}

	function openAuthor(entry: QQGuestbookEntry) {
		if (entry.userId === 'me') return
		goUserDetail(entry.userId)
	}
</script>

<template>
	<view class="qq-page guestbook-page">
		<view
			class="guestbook-hero"
			:style="{ backgroundImage: `linear-gradient(160deg, ${user.avatarFrom} 0%, ${user.avatarTo} 55%, #0a83c4 100%)` }"
		>
			<qq-navbar bg="transparent" color="tn-white" :border="false" title="留言板" />

			<view class="guestbook-hero__profile">
				<qq-avatar
					:name="user.name"
					:from="user.avatarFrom"
					:to="user.avatarTo"
					:size="54"
				/>
				<view class="guestbook-hero__info">
					<view class="guestbook-hero__name-line">
						<text class="guestbook-hero__name">{{ isSelf ? '我的留言板' : `${user.name}的留言板` }}</text>
						<text v-if="user.vip" class="guestbook-hero__vip">SVIP</text>
					</view>
					<text class="guestbook-hero__desc">
						共 {{ totalCount }} 条留言 · 今天新增 {{ todayCount }} 条
					</text>
				</view>
			</view>

			<view class="guestbook-hero__tip">
				<tn-icon name="comment" size="13px" color="tn-white" />
				<text>友善留言，主人和访客都能看到</text>
			</view>
		</view>

		<!-- 写留言 -->
		<view class="guestbook-compose">
			<qq-avatar
				:name="qqStore.user.name"
				:from="qqStore.user.avatarFrom"
				:to="qqStore.user.avatarTo"
				:size="36"
			/>
			<view class="guestbook-compose__field">
				<textarea
					v-model="draft"
					class="guestbook-compose__input"
					maxlength="80"
					auto-height
					placeholder="写下想对 TA 说的话…"
					placeholder-class="guestbook-compose__placeholder"
				/>
				<view class="guestbook-compose__bottom">
					<text class="guestbook-compose__count">{{ draft.length }}/80</text>
					<view
						class="guestbook-compose__send"
						:class="{ 'guestbook-compose__send--active': draft.trim().length }"
						@tap="onSend"
					>
						留言
					</view>
				</view>
			</view>
		</view>

		<!-- 留言列表 -->
		<view class="guestbook-list">
			<view class="guestbook-list__title">
				<text>全部留言</text>
				<text class="guestbook-list__count">{{ totalCount }}</text>
			</view>

			<view v-for="group in entryGroups" :key="group.day" class="guestbook-group">
				<view class="guestbook-group__head">
					<text>{{ group.day }}</text>
					<text class="guestbook-group__count">{{ group.list.length }} 条</text>
				</view>

				<view v-for="entry in group.list" :key="entry.id" class="guestbook-item">
					<view class="guestbook-item__head" @tap="openAuthor(entry)">
						<qq-avatar
							:name="findUser(entry.userId).name"
							:from="findUser(entry.userId).avatarFrom"
							:to="findUser(entry.userId).avatarTo"
							:online="findUser(entry.userId).online"
							:size="36"
						/>
						<view class="guestbook-item__meta">
							<view class="guestbook-item__name-line">
								<text class="guestbook-item__name">{{ findUser(entry.userId).name }}</text>
								<text v-if="entry.userId === 'me'" class="guestbook-item__mine">我</text>
							</view>
							<text class="guestbook-item__time">{{ entry.day }} {{ entry.time }}</text>
						</view>
					</view>

					<text class="guestbook-item__content">{{ entry.content }}</text>

					<view class="guestbook-item__actions">
						<text
							v-if="canReply(entry)"
							class="guestbook-item__action"
							@tap="onReply(entry)"
						>
							回复
						</text>
						<text
							v-if="canDelete(entry)"
							class="guestbook-item__action guestbook-item__action--danger"
							@tap="onDelete(entry)"
						>
							删除
						</text>
					</view>
				</view>
			</view>

			<view v-if="!entries.length" class="guestbook-empty">
				<qq-empty
					icon="comment"
					:title="`${ownerName}的空间还没有留言`"
					sub="写第一条留言，踩踩这个空间"
				/>
			</view>
		</view>

		<view class="guestbook-footer">
			留言板为本地演示，留言会保存在当前浏览器；仅支持文字，最多 80 字
		</view>

		<!-- 删除留言确认：页面内面板，避免系统弹窗遮住留言列表 -->
		<view v-if="confirmTarget" class="gb-confirm-mask" @tap="closeConfirm">
			<view class="gb-confirm" @tap.stop>
				<text class="gb-confirm__title">删除留言</text>
				<text class="gb-confirm__sub">确定删除「{{ confirmName }}」的这条留言吗？</text>
				<view class="gb-confirm__btns">
					<view class="gb-confirm__btn" @tap="closeConfirm">
						<text class="gb-confirm__btn-text">取消</text>
					</view>
					<view class="gb-confirm__btn gb-confirm__btn--danger" @tap="doDeleteEntry">
						<text class="gb-confirm__btn-text gb-confirm__btn-text--danger">删除</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.guestbook-page {
		min-height: 100vh;
		padding-bottom: 26px;
		background-color: var(--qq-bg);
	}

	.guestbook-hero {
		position: relative;
		padding-bottom: 18px;
		overflow: hidden;
	}

	.guestbook-hero::after {
		content: '';
		position: absolute;
		right: -66px;
		top: -60px;
		width: 220px;
		height: 220px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.guestbook-hero :deep(.qq-navbar) {
		position: relative;
		z-index: 3;
	}

	.guestbook-hero__profile {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 16px 0;
	}

	.guestbook-hero__info {
		flex: 1;
		min-width: 0;
	}

	.guestbook-hero__name-line {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.guestbook-hero__name {
		font-size: 18px;
		font-weight: 700;
		color: #ffffff;
	}

	.guestbook-hero__vip {
		padding: 2px 5px;
		border-radius: 4px;
		background: linear-gradient(135deg, #ffe2a1, #f0bb4d);
		color: #4a3410;
		font-size: 9px;
		font-weight: 700;
	}

	.guestbook-hero__desc {
		display: block;
		margin-top: 5px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.78);
	}

	.guestbook-hero__tip {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 14px 16px 0;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.76);
	}

	.guestbook-compose {
		display: flex;
		gap: 10px;
		margin: 12px 12px 0;
		padding: 12px;
		background-color: var(--qq-card);
		border-radius: 14px;
		box-shadow: 0 4px 14px rgba(20, 30, 40, 0.04);
	}

	.guestbook-compose__field {
		flex: 1;
		min-width: 0;
	}

	.guestbook-compose__input {
		width: 100%;
		min-height: 40px;
		padding: 9px 10px;
		box-sizing: border-box;
		border-radius: 9px;
		background-color: var(--qq-bg);
		font-size: 13px;
		line-height: 1.5;
		color: var(--qq-text);
	}

	.guestbook-compose__placeholder {
		color: var(--qq-text-4);
	}

	.guestbook-compose__bottom {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 7px;
	}

	.guestbook-compose__count {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.guestbook-compose__send {
		padding: 5px 14px;
		border-radius: 12px;
		background-color: var(--qq-bg);
		font-size: 11.5px;
		color: var(--qq-text-3);
		transition: all 0.18s;
	}

	.guestbook-compose__send--active {
		background: linear-gradient(135deg, #12b7f5, #0a9ddb);
		color: #ffffff;
		box-shadow: 0 3px 9px rgba(18, 183, 245, 0.25);
	}

	.guestbook-list {
		margin: 12px;
		padding: 2px 14px 10px;
		background-color: var(--qq-card);
		border-radius: 14px;
	}

	.guestbook-list__title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 11px 2px 4px;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.guestbook-list__count {
		font-size: 10.5px;
		font-weight: 400;
		color: var(--qq-text-4);
	}

	.guestbook-group {
		padding-top: 7px;
	}

	.guestbook-group__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 3px 2px 5px;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.guestbook-group__count {
		font-size: 10px;
	}

	.guestbook-item {
		padding: 10px 0 9px;
		border-top: 1px solid var(--qq-line);
	}

	.guestbook-group__head + .guestbook-item {
		border-top: none;
	}

	.guestbook-item__head {
		display: flex;
		align-items: center;
		gap: 9px;
	}

	.guestbook-item__meta {
		flex: 1;
		min-width: 0;
	}

	.guestbook-item__name-line {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.guestbook-item__name {
		font-size: 13.5px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.guestbook-item__mine {
		padding: 1px 4px;
		border-radius: 3px;
		background-color: var(--qq-primary-soft, #e8f7ff);
		color: var(--qq-primary, #12b7f5);
		font-size: 8px;
		font-weight: 600;
	}

	.guestbook-item__time {
		display: block;
		margin-top: 2px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.guestbook-item__content {
		display: block;
		margin: 8px 0 0 45px;
		font-size: 13px;
		line-height: 1.55;
		color: var(--qq-text);
		word-break: break-word;
	}

	.guestbook-item__actions {
		display: flex;
		justify-content: flex-end;
		gap: 14px;
		margin-top: 6px;
		padding-right: 2px;
	}

	.guestbook-item__action {
		font-size: 10.5px;
		color: var(--qq-primary, #12b7f5);
	}

	.guestbook-item__action--danger {
		color: #fa5151;
	}

	.guestbook-empty {
		padding-bottom: 6px;
	}

	.guestbook-footer {
		padding: 4px 20px 12px;
		text-align: center;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.gb-confirm-mask {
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

	.gb-confirm {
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

	.gb-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.gb-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.gb-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.gb-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.gb-confirm__btn--danger {
		background-color: #fa5151;
	}

	.gb-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.gb-confirm__btn-text--danger {
		color: #ffffff;
	}
</style>
