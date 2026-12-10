<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import {
		applyTheme,
		blockedCount,
		isBlocked,
		logout,
		otherDeviceCount,
		qqStore,
		removeOtherDevices,
		toggleBlockedUser,
	} from '@/qq/store'
	import { clearPersistedState } from '@/qq/persist'
	import { goBack } from '@/qq/router'
	import type { QQChatBackground, QQDynamicScope, QQFontScale } from '@/qq/types'

	const FONT_ORDER: QQFontScale[] = ['small', 'standard', 'large']
	const FONT_LABELS: Record<QQFontScale, string> = {
		small: '小',
		standard: '标准',
		large: '大',
	}

	const SCOPE_OPTIONS: Array<{ id: QQDynamicScope; label: string; sub: string }> = [
		{ id: 'all', label: '所有人可见', sub: '好友与非好友都能看到我的动态' },
		{ id: 'friend', label: '好友可见', sub: '只有好友能看到我的动态' },
		{ id: 'self', label: '仅自己可见', sub: '动态只保存在自己的空间' },
	]

	const CHAT_BACKGROUNDS: Array<{
		id: QQChatBackground
		label: string
		desc: string
		previewClass: string
	}> = [
		{ id: 'default', label: '默认', desc: '跟随深浅色主题', previewClass: 'bg-preview--default' },
		{ id: 'cloud', label: '云层', desc: '清晨天空的淡蓝色', previewClass: 'bg-preview--cloud' },
		{ id: 'mint', label: '薄荷', desc: '青绿与浅蓝过渡', previewClass: 'bg-preview--mint' },
		{ id: 'peach', label: '蜜桃', desc: '暖粉色的柔和渐变', previewClass: 'bg-preview--peach' },
	]

	type SheetName = '' | 'bg' | 'blacklist' | 'dynamic' | 'devices' | 'storage' | 'help'

	const sheet = ref<SheetName>('')
	const storage = ref({ total: '0 KB', snapshot: '0 KB', other: '0 KB', messages: 0, files: 0 })

	const confirmOpen = ref(false)
	const confirmTitle = ref('')
	const confirmContent = ref('')
	const confirmText = ref('')
	const pendingConfirm = ref<'logout' | 'devices' | 'reset' | ''>('')

	function openConfirm(type: 'logout' | 'devices' | 'reset', title: string, content: string, text: string) {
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

	const fontLabel = computed(() => FONT_LABELS[qqStore.setting.fontScale])
	const currentBackground = computed(
		() => CHAT_BACKGROUNDS.find((item) => item.id === qqStore.setting.chatBackground) || CHAT_BACKGROUNDS[0]
	)
	const scopeLabel = computed(
		() => SCOPE_OPTIONS.find((item) => item.id === qqStore.setting.dynamicScope)?.label || '好友可见'
	)
	const SHEET_TITLES: Record<string, string> = {
		bg: '聊天背景',
		blacklist: '黑名单',
		dynamic: '动态权限',
		devices: '登录设备管理',
		storage: '存储空间',
		help: '帮助与反馈',
	}
	const sheetTitle = computed(() => SHEET_TITLES[sheet.value] || '')

	function onExit() {
		openConfirm('logout', '退出登录', '退出后需要重新登录才能继续使用', '退出')
	}

	function doConfirm() {
		const action = pendingConfirm.value
		if (!action) return
		closeConfirm()
		if (action === 'logout') {
			logout()
			uni.reLaunch({ url: '/pages/qq/login/index' })
			return
		}
		if (action === 'devices') {
			removeOtherDevices()
			toast('已退出其他设备')
			return
		}
		clearPersistedState()
		qqStore.setting.dark = false
		uni.removeStorageSync('qq-demo-dark')
		applyTheme()
		uni.showToast({ title: '已重置，即将刷新', icon: 'none' })
		setTimeout(() => {
			// #ifdef H5
			window.location.hash = '#/pages/qq/message/index'
			window.location.reload()
			// #endif
			// #ifndef H5
			uni.reLaunch({ url: '/pages/qq/message/index' })
			// #endif
		}, 500)
	}

	function toast(title: string) {
		uni.showToast({ title, icon: 'none' })
	}

	function formatBytes(bytes: number) {
		if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
		if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
		return `${bytes} B`
	}

	function measureStorage() {
		try {
			const info = uni.getStorageInfoSync()
			const snapshotValue = uni.getStorageSync('qq-demo-state')
			const snapshotText =
				typeof snapshotValue === 'string' ? snapshotValue : JSON.stringify(snapshotValue || '')
			const snapshotBytes = new Blob([snapshotText]).size
			// 只统计 QQ 演示自己的 key，避免把同源其它演示项目的 localStorage 算进来
			const qqBytes = (info.keys || [])
				.filter((key) => key.startsWith('qq-'))
				.reduce((sum, key) => {
					const value = uni.getStorageSync(key)
					const text = typeof value === 'string' ? value : JSON.stringify(value || '')
					return sum + new Blob([`${key}${text}`]).size
				}, 0)
			const totalBytes = Math.max(snapshotBytes, qqBytes)
			const messages = Object.values(qqStore.messages).reduce((sum, list) => sum + (list?.length || 0), 0)
			const files = Object.values(qqStore.groupFiles).reduce((sum, list) => sum + (list?.length || 0), 0)
			storage.value = {
				total: formatBytes(totalBytes),
				snapshot: formatBytes(snapshotBytes),
				other: formatBytes(Math.max(0, totalBytes - snapshotBytes)),
				messages,
				files,
			}
		} catch (e) {
			storage.value = { total: '0 KB', snapshot: '0 KB', other: '0 KB', messages: 0, files: 0 }
		}
	}

	measureStorage()

	function openSheet(name: SheetName) {
		sheet.value = name
		if (name === 'storage') measureStorage()
	}

	function onFont() {
		const index = FONT_ORDER.indexOf(qqStore.setting.fontScale)
		qqStore.setting.fontScale = FONT_ORDER[(index + 1) % FONT_ORDER.length]
		toast(`字体大小：${FONT_LABELS[qqStore.setting.fontScale]}`)
	}

	function setChatBackground(id: QQChatBackground) {
		qqStore.setting.chatBackground = id
		sheet.value = ''
		toast(`聊天背景已切换为${CHAT_BACKGROUNDS.find((item) => item.id === id)?.label || '默认'}`)
	}

	function setScope(id: QQDynamicScope) {
		qqStore.setting.dynamicScope = id
		toast(`动态权限：${SCOPE_OPTIONS.find((item) => item.id === id)?.label}`)
	}

	function toggleBlock(userId: string) {
		const blocked = toggleBlockedUser(userId)
		toast(blocked ? '已移入黑名单' : '已移出黑名单')
	}

	function exitOtherDevices() {
		openConfirm(
			'devices',
			'退出其他设备',
			'其他设备上的登录会失效，当前设备保持在线。',
			'退出',
		)
	}

	function onDark() {
		applyTheme()
	}

	function onResetDemo() {
		sheet.value = ''
		openConfirm(
			'reset',
			'重置演示数据',
			'将清空本地保存的聊天、群互动、动态等进度，恢复到初始演示状态；登录状态会保留。',
			'重置',
		)
	}
</script>

<template>
	<view class="qq-page settings-page">
		<qq-navbar title="设置" bg="#F7F8FA" />

		<!-- 账号与安全 -->
		<view class="settings-group">
			<view class="settings-group__title">账号</view>
			<view class="settings-cell" @tap="toast('演示：账号与安全')">
				<view class="settings-cell__icon settings-cell__icon--blue">
					<tn-icon name="safe" size="17px" color="#12B7F5" />
				</view>
				<text class="settings-cell__label">账号与安全</text>
				<text class="settings-cell__value">已保护</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="settings-cell" @tap="toast('演示：手机号管理')">
				<view class="settings-cell__icon settings-cell__icon--green">
					<tn-icon name="iphone" size="17px" color="#32C48D" />
				</view>
				<text class="settings-cell__label">手机号</text>
				<text class="settings-cell__value">138****8888</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="settings-cell settings-cell--last" @tap="openSheet('devices')">
				<view class="settings-cell__icon settings-cell__icon--purple">
					<tn-icon name="lock" size="17px" color="#8E54E9" />
				</view>
				<text class="settings-cell__label">登录设备管理</text>
				<text class="settings-cell__value">{{ qqStore.devices.length }} 台设备</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<!-- 消息通知 -->
		<view class="settings-group">
			<view class="settings-group__title">消息通知</view>
			<view class="settings-cell">
				<text class="settings-cell__label settings-cell__label--plain">新消息通知</text>
				<view class="settings-cell__switch">
					<tn-switch v-model="qqStore.setting.notify" active-color="tn-blue" />
				</view>
			</view>
			<view class="settings-cell">
				<text class="settings-cell__label settings-cell__label--plain">声音提醒</text>
				<view class="settings-cell__switch">
					<tn-switch v-model="qqStore.setting.sound" active-color="tn-blue" />
				</view>
			</view>
			<view class="settings-cell">
				<text class="settings-cell__label settings-cell__label--plain">震动提醒</text>
				<view class="settings-cell__switch">
					<tn-switch v-model="qqStore.setting.vibrate" active-color="tn-blue" />
				</view>
			</view>
			<view class="settings-cell settings-cell--last">
				<text class="settings-cell__label settings-cell__label--plain">回车发送消息</text>
				<view class="settings-cell__switch">
					<tn-switch v-model="qqStore.setting.enterSend" active-color="tn-blue" />
				</view>
			</view>
		</view>

		<!-- 隐私 -->
		<view class="settings-group">
			<view class="settings-group__title">隐私</view>
			<view class="settings-cell">
				<text class="settings-cell__label settings-cell__label--plain">加我为好友时需要验证</text>
				<view class="settings-cell__switch">
					<tn-switch v-model="qqStore.setting.friendVerify" active-color="tn-blue" />
				</view>
			</view>
			<view class="settings-cell" @tap="openSheet('dynamic')">
				<text class="settings-cell__label settings-cell__label--plain">动态权限</text>
				<text class="settings-cell__value">{{ scopeLabel }}</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="settings-cell settings-cell--last" @tap="openSheet('blacklist')">
				<text class="settings-cell__label settings-cell__label--plain">黑名单</text>
				<text class="settings-cell__value">{{ blockedCount }} 人</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<!-- 通用 -->
		<view class="settings-group">
			<view class="settings-group__title">通用</view>
			<view class="settings-cell">
				<text class="settings-cell__label settings-cell__label--plain">深色模式</text>
				<view class="settings-cell__switch">
					<tn-switch v-model="qqStore.setting.dark" active-color="tn-blue" @change="onDark" />
				</view>
			</view>
			<view class="settings-cell" @tap="onFont">
				<text class="settings-cell__label settings-cell__label--plain">字体大小</text>
				<text class="settings-cell__value">{{ fontLabel }}</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="settings-cell" @tap="openSheet('bg')">
				<text class="settings-cell__label settings-cell__label--plain">聊天背景</text>
				<view class="settings-cell__bg">
					<view class="bg-swatch" :class="currentBackground.previewClass" />
					<text class="settings-cell__value">{{ currentBackground.label }}</text>
				</view>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="settings-cell settings-cell--last" @tap="openSheet('storage')">
				<text class="settings-cell__label settings-cell__label--plain">存储空间</text>
				<text class="settings-cell__value">{{ storage.total }}</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<!-- 演示数据 -->
		<view class="settings-group">
			<view class="settings-group__title">演示数据</view>
			<view class="settings-cell">
				<text class="settings-cell__label settings-cell__label--plain">演示进度</text>
				<text class="settings-cell__value">自动保存到本地</text>
			</view>
			<view class="settings-cell settings-cell--last" @tap="onResetDemo">
				<text class="settings-cell__label settings-cell__label--danger">重置演示数据</text>
				<text class="settings-cell__value">恢复初始状态</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<!-- 关于 -->
		<view class="settings-group">
			<view class="settings-group__title">关于</view>
			<view class="settings-cell" @tap="toast('TuniaoUI · QQ 交互原型 v1.0.0')">
				<text class="settings-cell__label settings-cell__label--plain">关于 QQ</text>
				<text class="settings-cell__value">9.0.0</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view class="settings-cell settings-cell--last" @tap="openSheet('help')">
				<text class="settings-cell__label settings-cell__label--plain">帮助与反馈</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<view class="settings-exit" @tap="onExit">
			<text class="settings-exit__text">退出登录</text>
		</view>

		<!-- 设置底部面板 -->
		<view v-if="sheet" class="set-mask" @tap="sheet = ''">
			<view class="set-sheet" @tap.stop>
				<view class="set-sheet__hd">
					<text class="set-sheet__title">{{ sheetTitle }}</text>
					<text class="set-sheet__close" @tap="sheet = ''">关闭</text>
				</view>

				<!-- 聊天背景 -->
				<view v-if="sheet === 'bg'" class="set-sheet__body">
					<text class="set-sheet__desc">背景会应用到所有聊天，深浅色模式各有独立配色。</text>
					<view class="bg-grid">
						<view
							v-for="item in CHAT_BACKGROUNDS"
							:key="item.id"
							class="bg-option"
							:class="{ 'bg-option--active': qqStore.setting.chatBackground === item.id }"
							@tap="setChatBackground(item.id)"
						>
							<view
								class="bg-option__preview"
								:class="item.id === 'default' ? 'bg-preview--default' : `chat-bg--${item.id}`"
							>
								<view v-if="qqStore.setting.chatBackground === item.id" class="bg-option__check">
									<tn-icon name="check" size="12px" color="#FFFFFF" />
								</view>
							</view>
							<text class="bg-option__label">{{ item.label }}</text>
							<text class="bg-option__desc">{{ item.desc }}</text>
						</view>
					</view>
				</view>

				<!-- 黑名单 -->
				<scroll-view v-else-if="sheet === 'blacklist'" class="set-sheet__scroll" scroll-y>
					<text class="set-sheet__desc">
						已屏蔽 {{ blockedCount }} 人。被屏蔽的联系人不会出现在消息通知里，点联系人可移入或移出。
					</text>
					<view
						v-for="user in qqStore.contacts"
						:key="user.id"
						class="black-row"
						@tap="toggleBlock(user.id)"
					>
						<qq-avatar :name="user.remark || user.name" :from="user.avatarFrom" :to="user.avatarTo" :size="36" />
						<view class="black-row__main">
							<text class="black-row__name">{{ user.remark || user.name }}</text>
							<text class="black-row__qq">QQ {{ user.qq }}</text>
						</view>
						<view class="black-row__state" :class="{ 'black-row__state--on': isBlocked(user.id) }">
							<tn-icon v-if="isBlocked(user.id)" name="check" size="12px" color="#FFFFFF" />
							<text>{{ isBlocked(user.id) ? '已屏蔽' : '屏蔽' }}</text>
						</view>
					</view>
					<view v-if="!qqStore.contacts.length" class="set-sheet__empty">还没有联系人</view>
				</scroll-view>

				<!-- 动态权限 -->
				<view v-else-if="sheet === 'dynamic'" class="set-sheet__body">
					<text class="set-sheet__desc">控制谁能看到我发布的动态，演示数据只保存在本地。</text>
					<view
						v-for="item in SCOPE_OPTIONS"
						:key="item.id"
						class="scope-row"
						:class="{ 'scope-row--active': qqStore.setting.dynamicScope === item.id }"
						@tap="setScope(item.id)"
					>
						<view class="scope-row__main">
							<text class="scope-row__label">{{ item.label }}</text>
							<text class="scope-row__sub">{{ item.sub }}</text>
						</view>
						<view class="scope-row__radio" :class="{ 'scope-row__radio--on': qqStore.setting.dynamicScope === item.id }">
							<tn-icon
								v-if="qqStore.setting.dynamicScope === item.id"
								name="check"
								size="12px"
								color="#FFFFFF"
							/>
						</view>
					</view>
				</view>

				<!-- 登录设备 -->
				<view v-else-if="sheet === 'devices'" class="set-sheet__body">
					<text class="set-sheet__desc">当前共 {{ qqStore.devices.length }} 台设备，退出其他设备后只保留当前浏览器。</text>
					<view v-for="device in qqStore.devices" :key="device.id" class="device-row">
						<view class="device-row__icon" :class="{ 'device-row__icon--current': device.current }">
							<text>{{ device.name.slice(0, 1) }}</text>
						</view>
						<view class="device-row__main">
							<view class="device-row__title">
								<text class="device-row__name">{{ device.name }}</text>
								<text v-if="device.current" class="device-row__badge">当前设备</text>
							</view>
							<text class="device-row__meta">{{ device.platform }} · {{ device.time }}</text>
						</view>
					</view>
					<view v-if="otherDeviceCount" class="set-danger-btn" @tap="exitOtherDevices">
						<text>退出其他设备</text>
					</view>
					<view v-else class="set-sheet__empty">没有其他在线设备</view>
				</view>

				<!-- 存储空间 -->
				<view v-else-if="sheet === 'storage'" class="set-sheet__body">
					<view class="storage-hero">
						<text class="storage-hero__label">本地演示数据</text>
						<text class="storage-hero__value">{{ storage.total }}</text>
						<text class="storage-hero__sub">仅保存在当前浏览器的 localStorage</text>
					</view>
					<view class="storage-row">
						<text>聊天与群互动快照</text>
						<text>{{ storage.snapshot }} · {{ storage.messages }} 条消息</text>
					</view>
					<view class="storage-row">
						<text>群文件记录</text>
						<text>{{ storage.files }} 个文件</text>
					</view>
					<view class="storage-row">
						<text>主题与登录状态</text>
						<text>{{ storage.other }}</text>
					</view>
					<view class="storage-note">演示环境不缓存图片和音视频原文件，因此占用远小于真实 QQ。</view>
					<view class="set-danger-btn" @tap="onResetDemo">
						<text>清空演示数据并恢复初始状态</text>
					</view>
				</view>

				<!-- 帮助 -->
				<view v-else-if="sheet === 'help'" class="set-sheet__body">
					<view class="help-row">
						<text class="help-row__title">数据保存在哪里？</text>
						<text class="help-row__text">聊天、群互动、群文件、主题和个性化设置都保存在当前浏览器的 localStorage。</text>
					</view>
					<view class="help-row">
						<text class="help-row__title">为什么有些操作会提示「演示」？</text>
						<text class="help-row__text">这是 TuniaoUI 的 QQ 风格交互原型，没有后端、支付和真实地图，相关操作只做界面反馈。</text>
					</view>
					<view class="help-row">
						<text class="help-row__title">页面空白或数据异常怎么办？</text>
						<text class="help-row__text">回到设置页重置演示数据，会清空本地进度并恢复到初始 14 位联系人和演示会话。</text>
					</view>
					<view class="set-danger-btn" @tap="onResetDemo">
						<text>重置演示数据</text>
					</view>
				</view>
			</view>
		</view>

		<view class="settings-footer">TuniaoUI · QQ UI Demo</view>

		<!-- 退出登录 / 退出设备 / 重置数据确认：页面内面板，避免系统弹窗在跳转或刷新后残留 -->
		<view v-if="confirmOpen" class="set-confirm-mask" @tap="closeConfirm">
			<view class="set-confirm" @tap.stop>
				<text class="set-confirm__title">{{ confirmTitle }}</text>
				<text class="set-confirm__sub">{{ confirmContent }}</text>
				<view class="set-confirm__btns">
					<view class="set-confirm__btn" @tap="closeConfirm">
						<text class="set-confirm__btn-text">取消</text>
					</view>
					<view class="set-confirm__btn set-confirm__btn--danger" @tap="doConfirm">
						<text class="set-confirm__btn-text set-confirm__btn-text--danger">{{ confirmText }}</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.settings-page {
		padding-bottom: 24px;
	}

	.settings-group {
		margin: 10px 12px 0;
		background-color: var(--qq-card);
		border-radius: 12px;
		overflow: hidden;
	}

	.settings-group__title {
		padding: 8px 14px 7px;
		background-color: var(--qq-card-2);
		font-size: 11px;
		color: var(--qq-text-3);
		letter-spacing: 0.2px;
	}

	.settings-cell {
		display: flex;
		align-items: center;
		min-height: 46px;
		padding: 0 14px;
		position: relative;
	}

	.settings-cell::after {
		content: '';
		position: absolute;
		left: 14px;
		right: 0;
		bottom: 0;
		height: 1px;
		background-color: var(--qq-bg);
		transform: scaleY(0.7);
	}

	.settings-cell--last::after {
		display: none;
	}

	.settings-cell__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 7px;
		margin-right: 10px;
	}

	.settings-cell__icon--blue {
		background-color: rgba(18, 183, 245, 0.1);
	}

	.settings-cell__icon--green {
		background-color: rgba(50, 196, 141, 0.1);
	}

	.settings-cell__icon--purple {
		background-color: rgba(142, 84, 233, 0.1);
	}

	.settings-cell__label {
		flex: 1;
		min-width: 0;
		font-size: 13.5px;
		color: var(--qq-text);
	}

	.settings-cell__label--plain {
		flex: 1;
	}

	.settings-cell__label--danger {
		color: #fa5151;
		font-weight: 500;
	}

	.settings-cell__value {
		margin-right: 4px;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.settings-cell__switch {
		margin-left: auto;
	}

	.settings-exit {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 48px;
		margin: 12px 12px 0;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.settings-exit__text {
		font-size: 13.5px;
		color: #fa5151;
	}

	.set-confirm-mask {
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

	.set-confirm {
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

	.set-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.set-confirm__sub {
		margin-top: 10px;
		font-size: 13px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.set-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.set-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.set-confirm__btn--danger {
		background-color: #fa5151;
	}

	.set-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.set-confirm__btn-text--danger {
		color: #ffffff;
	}

	.settings-footer {
		padding: 20px 0;
		text-align: center;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.settings-cell__bg {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-right: 4px;
	}

	.bg-swatch {
		width: 22px;
		height: 15px;
		border-radius: 4px;
		border: 1px solid var(--qq-line);
		box-sizing: border-box;
	}

	.bg-preview--default {
		background-color: var(--qq-bg);
	}

	.bg-preview--cloud {
		background: linear-gradient(150deg, #edf6ff, #f5fbff 55%, #edf8f4);
	}

	.bg-preview--mint {
		background: linear-gradient(150deg, #effcf6, #f9fffb 55%, #edf8ff);
	}

	.bg-preview--peach {
		background: linear-gradient(150deg, #fff8f2, #fffaf8 55%, #fdf1f4);
	}

	/* 设置底部面板 */
	.set-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 95;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.36);
	}

	.set-sheet {
		max-height: 82vh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		padding: 15px 16px calc(14px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		animation: set-sheet-up 0.24s ease-out both;
	}

	@keyframes set-sheet-up {
		from {
			transform: translateY(26px);
		}
		to {
			transform: translateY(0);
		}
	}

	.set-sheet__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10px;
		flex-shrink: 0;
	}

	.set-sheet__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.set-sheet__close {
		padding: 3px 2px;
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.set-sheet__body {
		min-height: 0;
	}

	.set-sheet__scroll {
		max-height: 58vh;
	}

	.set-sheet__desc {
		display: block;
		margin-bottom: 12px;
		font-size: 10.5px;
		line-height: 1.55;
		color: var(--qq-text-3);
	}

	.set-sheet__empty {
		padding: 26px 0;
		text-align: center;
		font-size: 11.5px;
		color: var(--qq-text-3);
	}

	.bg-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}

	.bg-option {
		padding: 6px;
		border: 1px solid var(--qq-line);
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.bg-option--active {
		border-color: rgba(18, 183, 245, 0.5);
		background-color: var(--qq-blue-light);
	}

	.bg-option__preview {
		position: relative;
		height: 68px;
		border-radius: 8px;
		overflow: hidden;
	}

	.bg-option__check {
		position: absolute;
		right: 6px;
		bottom: 6px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background-color: #12b7f5;
	}

	.bg-option__label {
		display: block;
		margin-top: 6px;
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.bg-option__desc {
		display: block;
		margin-top: 2px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.black-row,
	.device-row,
	.scope-row,
	.storage-row,
	.help-row {
		display: flex;
		align-items: center;
	}

	.black-row {
		gap: 10px;
		padding: 9px 2px;
		border-bottom: 1px solid var(--qq-line);
	}

	.black-row__main {
		flex: 1;
		min-width: 0;
	}

	.black-row__name {
		display: block;
		font-size: 13px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.black-row__qq {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.black-row__state {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 4px 9px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.black-row__state--on {
		background-color: #fa5151;
		color: #fff;
	}

	.scope-row {
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 8px;
		padding: 11px 12px;
		border: 1px solid var(--qq-line);
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.scope-row--active {
		border-color: rgba(18, 183, 245, 0.45);
		background-color: var(--qq-blue-light);
	}

	.scope-row__main {
		flex: 1;
		min-width: 0;
	}

	.scope-row__label {
		display: block;
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.scope-row__sub {
		display: block;
		margin-top: 3px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.scope-row__radio {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border: 1px solid var(--qq-line-strong);
		border-radius: 50%;
		flex-shrink: 0;
	}

	.scope-row__radio--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.device-row {
		gap: 10px;
		padding: 10px 2px;
		border-bottom: 1px solid var(--qq-line);
	}

	.device-row__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 11px;
		background-color: var(--qq-card-2);
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text-2);
		flex-shrink: 0;
	}

	.device-row__icon--current {
		background-color: rgba(18, 183, 245, 0.12);
		color: #0a9ed8;
	}

	.device-row__main {
		flex: 1;
		min-width: 0;
	}

	.device-row__title {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.device-row__name {
		font-size: 13px;
		font-weight: 500;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.device-row__badge {
		padding: 2px 6px;
		border-radius: 8px;
		background-color: rgba(50, 196, 141, 0.12);
		font-size: 8.5px;
		color: #1c9a6d;
		flex-shrink: 0;
	}

	.device-row__meta {
		display: block;
		margin-top: 3px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.storage-hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 14px 12px 16px;
		border-radius: 14px;
		background: linear-gradient(145deg, rgba(18, 183, 245, 0.11), rgba(142, 84, 233, 0.07));
	}

	.storage-hero__label {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.storage-hero__value {
		margin-top: 4px;
		font-size: 27px;
		font-weight: 700;
		color: var(--qq-text);
	}

	.storage-hero__sub {
		margin-top: 3px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.storage-row {
		justify-content: space-between;
		padding: 11px 2px;
		border-bottom: 1px solid var(--qq-line);
		font-size: 12px;
		color: var(--qq-text);
	}

	.storage-row text:last-child {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.storage-note {
		margin: 10px 0 2px;
		font-size: 9px;
		line-height: 1.5;
		color: var(--qq-text-4);
	}

	.help-row {
		display: block;
		padding: 10px 2px;
		border-bottom: 1px solid var(--qq-line);
	}

	.help-row__title {
		display: block;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.help-row__text {
		display: block;
		margin-top: 4px;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-3);
	}

	.set-danger-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		margin-top: 14px;
		border: 1px solid rgba(250, 81, 81, 0.24);
		border-radius: 11px;
		background-color: rgba(250, 81, 81, 0.07);
		font-size: 12.5px;
		color: #fa5151;
	}
</style>
