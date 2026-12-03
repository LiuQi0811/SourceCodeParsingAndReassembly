<script lang="ts" setup>
	import { computed, reactive, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import {
		acceptFriendRequest,
		addFriend,
		deleteFriend,
		findUserOrNull,
		isContact,
		pendingRequestOf,
		qqStore,
		sharedGroupsOf,
		updateContactRemark,
		updateContactTags,
		updateProfile,
	} from '@/qq/store'
	import { goChatWithUser, goMissingConversation, goMissingUser, goZone, TAB_PATHS } from '@/qq/router'
	import type { QQUser } from '@/qq/types'

	const userId = ref('me')
	const user = ref<QQUser>(qqStore.user)
	const isSelf = computed(() => userId.value === 'me')
	const isFriend = computed(() => isContact(userId.value))
	const pendingRequest = computed(() => pendingRequestOf(userId.value))
	const friendConfirm = ref<'accept' | 'add' | ''>('')
	const friendConfirmText = computed(() =>
		friendConfirm.value === 'accept'
			? `同意「${user.value.name}」的好友申请？`
			: `向「${user.value.name}」发送好友申请？演示环境会自动通过。`
	)

	const remarkOpen = ref(false)
	const remarkDraft = ref('')
	const tagOpen = ref(false)
	const tagDraft = ref<string[]>([])
	const customTag = ref('')
	const editOpen = ref(false)
	const cardOpen = ref(false)
	const deleteOpen = ref(false)
	const moreActionOpen = ref(false)
	const moreActionItems = computed(() => {
		if (isSelf.value) {
			return [
				{ key: 'editProfile', label: '编辑资料', sub: '修改昵称、签名和所在地' },
				{ key: 'myCard', label: '我的名片', sub: '查看可分享的名片样式' },
			]
		}
		if (isFriend.value) {
			return [
				{ key: 'remark', label: '设置备注', sub: '只改变本机的显示名称' },
				{ key: 'tags', label: '管理标签', sub: '给好友添加自定义标签' },
				{ key: 'report', label: '举报该用户', sub: '演示环境会直接提交' },
				{ key: 'delete', label: '删除好友', sub: '同时清理聊天记录和空间互动', danger: true },
			]
		}
		return [{ key: 'report', label: '举报该用户', sub: '演示环境会直接提交' }]
	})
	const profileDraft = ref({
		name: '',
		signature: '',
		region: '',
		gender: 'male' as 'male' | 'female',
		avatarFrom: '',
		avatarTo: '',
	})

	const avatarPresets = [
		{ from: '#4facfe', to: '#00c6fb', label: '海盐蓝' },
		{ from: '#ff9a8b', to: '#ff6a88', label: '珊瑚粉' },
		{ from: '#43e97b', to: '#38f9d7', label: '薄荷绿' },
		{ from: '#a18cd1', to: '#fbc2eb', label: '暮光紫' },
		{ from: '#f6d365', to: '#fda085', label: '落日橙' },
		{ from: '#667eea', to: '#764ba2', label: '夜航蓝' },
	]

	const regionPresets = ['江苏 徐州', '上海', '北京', '浙江 杭州', '广东 深圳']

	/** 用 QQ 号和昵称生成稳定的演示二维码矩阵；不是真实可扫码的二维码 */
	const qrSvg = computed(() => {
		const n = 25
		const quiet = 2
		let seed = 2166136261
		const text = `${qqStore.user.qq}-${qqStore.user.name}`
		for (let i = 0; i < text.length; i++) {
			seed ^= text.charCodeAt(i)
			seed = Math.imul(seed, 16777619)
		}
		const rand = () => {
			seed = Math.imul(seed + 0x6d2b79f5, 1)
			let t = seed
			t = Math.imul(t ^ (t >>> 15), t | 1)
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296
		}
		const cells: boolean[][] = Array.from({ length: n }, () =>
			Array.from({ length: n }, () => rand() > 0.48)
		)
		const setFinder = (ox: number, oy: number) => {
			for (let y = -1; y <= 7; y++) {
				for (let x = -1; x <= 7; x++) {
					const px = ox + x
					const py = oy + y
					if (px < 0 || py < 0 || px >= n || py >= n) continue
					if (x < 0 || y < 0 || x > 6 || y > 6) {
						cells[py][px] = false
					} else {
						const edge = x === 0 || y === 0 || x === 6 || y === 6
						const core = x >= 2 && x <= 4 && y >= 2 && y <= 4
						cells[py][px] = edge || core
					}
				}
			}
		}
		setFinder(0, 0)
		setFinder(n - 7, 0)
		setFinder(0, n - 7)
		for (let i = 8; i < n - 8; i++) {
			cells[6][i] = i % 2 === 0
			cells[i][6] = i % 2 === 0
		}

		let rects = ''
		cells.forEach((row, y) => {
			row.forEach((on, x) => {
				if (on) rects += `<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1"/>`
			})
		})
		const total = n + quiet * 2
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#16212b">${rects}</g></svg>`
		return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
	})

	const tagSuggestions = computed(() =>
		Array.from(
			new Set([
				...qqStore.contacts.flatMap((contact) => contact.tags || []),
				'同事',
				'同学',
				'客户',
				'家人',
			])
		)
	)

	onLoad((options: any) => {
		userId.value = options?.id || 'me'
		const found = findUserOrNull(userId.value)
		if (!found) {
			goMissingUser()
			return
		}
		user.value = found
	})

	const groups = computed(() => sharedGroupsOf(userId.value))

	function copyQQ() {
		uni.setClipboardData({
			data: user.value.qq,
			success: () => uni.showToast({ title: 'QQ 号已复制', icon: 'none' }),
		})
	}

	function onChat() {
		if (isSelf.value) {
			goZone('me')
			return
		}
		goChatWithUser(user.value.id)
	}

	function onCall(label: string) {
		uni.showToast({ title: `演示：发起${label}`, icon: 'none' })
	}

	function openProfileEdit() {
		const me = qqStore.user
		profileDraft.value = {
			name: me.name,
			signature: me.signature || '',
			region: me.region || '',
			gender: me.gender === 'female' ? 'female' : 'male',
			avatarFrom: me.avatarFrom,
			avatarTo: me.avatarTo,
		}
		editOpen.value = true
	}

	function pickAvatar(item: { from: string; to: string }) {
		profileDraft.value.avatarFrom = item.from
		profileDraft.value.avatarTo = item.to
	}

	function saveProfile() {
		const draft = profileDraft.value
		if (!draft.name.trim()) {
			uni.showToast({ title: '昵称不能为空', icon: 'none' })
			return
		}
		updateProfile({
			name: draft.name,
			signature: draft.signature,
			region: draft.region,
			gender: draft.gender,
			avatarFrom: draft.avatarFrom,
			avatarTo: draft.avatarTo,
		})
		editOpen.value = false
		uni.showToast({ title: '资料已保存', icon: 'none' })
	}

	function openMyCard() {
		cardOpen.value = true
	}

	function onMore() {
		moreActionOpen.value = true
	}

	function onMoreAction(key: string) {
		moreActionOpen.value = false
		if (isSelf.value) {
			if (key === 'editProfile') openProfileEdit()
			if (key === 'myCard') openMyCard()
			return
		}
		if (!isFriend.value) {
			if (key === 'report') uni.showToast({ title: '已提交举报', icon: 'none' })
			return
		}
		if (key === 'remark') openRemark()
		if (key === 'tags') openTags()
		if (key === 'report') uni.showToast({ title: '已提交举报', icon: 'none' })
		if (key === 'delete') confirmDelete()
	}

	function openRemark() {
		if (!isFriend.value) return
		remarkDraft.value = user.value.remark || ''
		remarkOpen.value = true
	}

	function saveRemark() {
		updateContactRemark(userId.value, remarkDraft.value)
		remarkOpen.value = false
		uni.showToast({ title: remarkDraft.value.trim() ? '备注已保存' : '已恢复昵称', icon: 'none' })
	}

	function openTags() {
		if (!isFriend.value) return
		tagDraft.value = [...(user.value.tags || [])]
		customTag.value = ''
		tagOpen.value = true
	}

	function toggleTag(tag: string) {
		if (tagDraft.value.includes(tag)) {
			tagDraft.value = tagDraft.value.filter((item) => item !== tag)
		} else if (tagDraft.value.length < 8) {
			tagDraft.value = [...tagDraft.value, tag]
		} else {
			uni.showToast({ title: '最多选择 8 个标签', icon: 'none' })
		}
	}

	function addCustomTag() {
		const value = customTag.value.trim().slice(0, 10)
		if (!value) return
		if (tagDraft.value.includes(value)) {
			customTag.value = ''
			return
		}
		if (tagDraft.value.length >= 8) {
			uni.showToast({ title: '最多选择 8 个标签', icon: 'none' })
			return
		}
		tagDraft.value = [...tagDraft.value, value]
		customTag.value = ''
	}

	function saveTags() {
		updateContactTags(userId.value, tagDraft.value)
		tagOpen.value = false
		uni.showToast({ title: '标签已更新', icon: 'none' })
	}

	function confirmDelete() {
		deleteOpen.value = true
	}

	function doDelete() {
		const name = user.value.remark || user.value.name
		const stack = getCurrentPages()
		const previousRoute = stack.length > 1 ? String((stack[stack.length - 2] as any)?.route || '').replace(/^\/+/, '') : ''
		const fromChatPage = /^pages\/qq\/chat(-info)?\/index$/.test(previousRoute)
		deleteOpen.value = false
		deleteFriend(userId.value)
		uni.showToast({ title: `已删除「${name}」`, icon: 'none' })
		setTimeout(() => {
			// 从聊天页 / 聊天信息页删除时直接关闭聊天栈，回到消息列表
			if (fromChatPage) {
				goMissingConversation('会话已删除')
				return
			}
			const pages = getCurrentPages()
			if (pages.length > 1) uni.navigateBack()
			else uni.reLaunch({ url: TAB_PATHS.contact })
		}, 360)
	}

	function onAddFriend() {
		if (pendingRequest.value) {
			friendConfirm.value = 'accept'
			return
		}
		friendConfirm.value = 'add'
	}

	function closeFriendConfirm() {
		friendConfirm.value = ''
	}

	function doAddFriend() {
		if (friendConfirm.value === 'accept') {
			const request = pendingRequest.value
			if (!request) return
			friendConfirm.value = ''
			acceptFriendRequest(request.id)
			uni.showToast({ title: '已添加为好友', icon: 'none' })
			return
		}
		if (friendConfirm.value === 'add') {
			friendConfirm.value = ''
			addFriend(userId.value)
			uni.showToast({ title: '好友申请已通过', icon: 'none' })
		}
	}

	function openZone() {
		goZone(user.value.id)
	}
</script>

<template>
	<view class="qq-page detail-page">
		<!-- 渐变资料头部 -->
		<view
			class="detail-hero"
			:style="{ backgroundImage: `linear-gradient(150deg, ${user.avatarFrom} 0%, ${user.avatarTo} 60%, #0a83c4 100%)` }"
		>
			<qq-navbar bg="transparent" color="tn-white" :border="false" title="">
				<template #right>
					<view class="detail-hero__more" @tap="onMore">
						<tn-icon name="more-horizontal" size="20px" color="tn-white" />
					</view>
				</template>
			</qq-navbar>

			<view class="detail-hero__profile">
				<view class="detail-hero__avatar">
					<qq-avatar
						:name="user.name"
						:from="user.avatarFrom"
						:to="user.avatarTo"
						:size="82"
					/>
				</view>
				<view class="detail-hero__name-row">
					<text class="detail-hero__name">{{ user.remark || user.name }}</text>
					<text v-if="user.vip" class="detail-hero__vip">SVIP</text>
				</view>
				<text class="detail-hero__qq">QQ {{ user.qq }}</text>
				<view class="detail-hero__status">
					<view class="detail-hero__dot" :class="{ 'detail-hero__dot--on': user.online }" />
					<text class="detail-hero__status-text">{{ user.online ? '在线' : '离线' }} · {{ user.region }}</text>
				</view>
			</view>
		</view>

		<!-- 操作按钮 -->
		<view v-if="isSelf" class="detail-actions">
			<view class="detail-action" @tap="onChat">
				<tn-icon name="moments" size="20px" color="#12B7F5" />
				<text class="detail-action__label">我的空间</text>
			</view>
			<view class="detail-action" @tap="openProfileEdit">
				<tn-icon name="edit" size="20px" color="#32C48D" />
				<text class="detail-action__label">编辑资料</text>
			</view>
			<view class="detail-action" @tap="openMyCard">
				<tn-icon name="qr-code-circle" size="20px" color="#8E54E9" />
				<text class="detail-action__label">我的名片</text>
			</view>
		</view>
		<view v-else-if="isFriend" class="detail-actions">
			<view class="detail-action" @tap="onChat">
				<tn-icon name="message" size="20px" color="#12B7F5" />
				<text class="detail-action__label">发消息</text>
			</view>
			<view class="detail-action" @tap="onCall('语音通话')">
				<tn-icon name="phone" size="20px" color="#32C48D" />
				<text class="detail-action__label">语音</text>
			</view>
			<view class="detail-action" @tap="onCall('视频通话')">
				<tn-icon name="video" size="20px" color="#8E54E9" />
				<text class="detail-action__label">视频</text>
			</view>
		</view>
		<view v-else class="detail-actions detail-actions--single">
			<view class="detail-action" @tap="onAddFriend">
				<tn-icon name="my-add" size="20px" color="#12B7F5" />
				<text class="detail-action__label">{{ pendingRequest ? '同意好友' : '加好友' }}</text>
			</view>
			<view class="detail-action" @tap="onMore">
				<tn-icon name="more-horizontal" size="20px" color="#8A8F99" />
				<text class="detail-action__label">更多</text>
			</view>
		</view>

		<!-- 个性签名 -->
		<view class="detail-card">
			<view class="detail-card__head">
				<text class="detail-card__title">个性签名</text>
				<view v-if="isSelf" class="detail-edit" @tap="openProfileEdit">
					<tn-icon name="edit" size="13px" color="#12B7F5" />
					<text>编辑资料</text>
				</view>
				<view v-else-if="isFriend" class="detail-edit" @tap="openTags">
					<tn-icon name="edit" size="13px" color="#12B7F5" />
					<text>编辑标签</text>
				</view>
			</view>
			<text class="detail-sign">{{ user.signature || '这个人很懒，什么都没有留下。' }}</text>
			<view v-if="user.tags?.length || (isFriend && !isSelf)" class="detail-tags">
				<text v-for="tag in user.tags" :key="tag" class="detail-tag"># {{ tag }}</text>
				<text v-if="isFriend && !isSelf" class="detail-tag detail-tag--add" @tap="openTags">+ 标签</text>
			</view>
		</view>

		<!-- 资料信息 -->
		<view class="detail-card">
			<view class="detail-row" @tap="copyQQ">
				<text class="detail-row__label">QQ 号</text>
				<text class="detail-row__value">{{ user.qq }}</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
			<view v-if="user.remark" class="detail-row">
				<text class="detail-row__label">备注</text>
				<text class="detail-row__value">{{ user.remark }}</text>
			</view>
			<view class="detail-row">
				<text class="detail-row__label">昵称</text>
				<text class="detail-row__value">{{ user.name }}</text>
			</view>
			<view class="detail-row">
				<text class="detail-row__label">性别</text>
				<text class="detail-row__value">{{ user.gender === 'female' ? '女' : '男' }}</text>
			</view>
			<view class="detail-row">
				<text class="detail-row__label">生日</text>
				<text class="detail-row__value">{{ user.birthday }}</text>
			</view>
			<view class="detail-row">
				<text class="detail-row__label">所在地</text>
				<text class="detail-row__value">{{ user.region }}</text>
			</view>
			<view class="detail-row detail-row--last">
				<text class="detail-row__label">QQ 等级</text>
				<view class="detail-row__level">
					<tn-icon name="level" size="14px" color="#FF9F1C" />
					<text class="detail-row__value">Lv.{{ user.level }}</text>
				</view>
			</view>
		</view>

		<!-- 共同群聊 -->
		<view class="detail-card">
			<view class="detail-card__head">
				<text class="detail-card__title">共同群聊</text>
				<text class="detail-card__count">{{ groups.length }} 个</text>
			</view>
			<view class="detail-groups">
				<view v-for="group in groups" :key="group.id" class="detail-group">
					<qq-avatar
						:name="group.name"
						:from="group.avatarFrom"
						:to="group.avatarTo"
						:group="true"
						:size="40"
					/>
					<text class="detail-group__name">{{ group.name }}</text>
				</view>
			</view>
			<view v-if="isSelf || isFriend" class="detail-zone" @tap="openZone">
				<tn-icon name="moments" size="16px" color="#12B7F5" />
				<text class="detail-zone__text">{{ isSelf ? '进入我的 QQ 空间' : `进入 ${user.name} 的空间` }}</text>
				<tn-icon name="right" size="13px" color="#C9CDD4" />
			</view>
		</view>

		<view class="detail-footer">资料仅用于界面演示</view>

		<!-- 设置备注 -->
		<view v-if="remarkOpen" class="detail-mask" @tap="remarkOpen = false">
			<view class="detail-sheet" @tap.stop>
				<view class="detail-sheet__head">
					<text class="detail-sheet__title">设置备注</text>
					<text class="detail-sheet__sub">留空会恢复对方的昵称</text>
				</view>
				<input
					v-model="remarkDraft"
					class="detail-sheet__input"
					placeholder="填写备注，最多 20 个字"
					:maxlength="20"
					confirm-type="done"
					@confirm="saveRemark"
				/>
				<view class="detail-sheet__actions">
					<view class="detail-sheet__btn" @tap="remarkOpen = false">取消</view>
					<view class="detail-sheet__btn detail-sheet__btn--primary" @tap="saveRemark">保存</view>
				</view>
			</view>
		</view>

		<!-- 管理标签 -->
		<view v-if="tagOpen" class="detail-mask" @tap="tagOpen = false">
			<view class="detail-sheet" @tap.stop>
				<view class="detail-sheet__head">
					<text class="detail-sheet__title">管理标签</text>
					<text class="detail-sheet__sub">最多 8 个，可用于联系人页筛选</text>
				</view>
				<scroll-view class="detail-tag-scroll" scroll-y>
					<view class="detail-tag-options">
						<view
							v-for="tag in tagSuggestions"
							:key="tag"
							class="detail-tag-option"
							:class="{ 'detail-tag-option--active': tagDraft.includes(tag) }"
							@tap="toggleTag(tag)"
						>
							<text>{{ tag }}</text>
						</view>
					</view>
				</scroll-view>
				<view class="detail-custom-row">
					<input
						v-model="customTag"
						class="detail-custom-input"
						placeholder="自定义标签"
						:maxlength="10"
						confirm-type="done"
						@confirm="addCustomTag"
					/>
					<view class="detail-custom-btn" @tap="addCustomTag">添加</view>
				</view>
				<view class="detail-sheet__actions">
					<view class="detail-sheet__btn" @tap="tagOpen = false">取消</view>
					<view class="detail-sheet__btn detail-sheet__btn--primary" @tap="saveTags">保存</view>
				</view>
			</view>
		</view>
		<!-- 删除好友确认 -->
		<view v-if="deleteOpen" class="detail-mask" @tap="deleteOpen = false">
			<view class="detail-sheet" @tap.stop>
				<view class="detail-sheet__head">
					<text class="detail-sheet__title">删除好友</text>
					<text class="detail-sheet__sub">同时移除联系人和聊天记录</text>
				</view>
				<view class="delete-note">
					确定删除「{{ user.remark || user.name }}」吗？历史消息不会继续展示。
				</view>
				<view class="detail-sheet__actions">
					<view class="detail-sheet__btn" @tap="deleteOpen = false">取消</view>
					<view class="detail-sheet__btn detail-sheet__btn--danger" @tap="doDelete">删除</view>
				</view>
			</view>
		</view>
		<!-- 编辑本人资料 -->
		<view v-if="editOpen" class="detail-mask" @tap="editOpen = false">
			<view class="detail-sheet profile-sheet" @tap.stop>
				<view class="detail-sheet__head">
					<text class="detail-sheet__title">编辑资料</text>
					<text class="detail-sheet__sub">保存后全站同步</text>
				</view>
				<scroll-view class="profile-scroll" scroll-y>
					<view class="profile-preview">
						<qq-avatar
							:name="profileDraft.name || qqStore.user.name"
							:from="profileDraft.avatarFrom"
							:to="profileDraft.avatarTo"
							:size="58"
						/>
						<view class="profile-preview__info">
							<text class="profile-preview__name">{{ profileDraft.name || '未命名' }}</text>
							<text class="profile-preview__hint">头像文字会跟随昵称自动变化</text>
						</view>
					</view>

					<text class="profile-label">头像配色</text>
					<view class="avatar-presets">
						<view
							v-for="item in avatarPresets"
							:key="item.from"
							class="avatar-preset"
							:class="{
								'avatar-preset--active':
									profileDraft.avatarFrom === item.from && profileDraft.avatarTo === item.to,
							}"
							:style="{ backgroundImage: `linear-gradient(140deg, ${item.from}, ${item.to})` }"
							@tap="pickAvatar(item)"
						>
							<tn-icon
								v-if="profileDraft.avatarFrom === item.from && profileDraft.avatarTo === item.to"
								name="check"
								size="14px"
								color="tn-white"
							/>
						</view>
					</view>

					<text class="profile-label">昵称</text>
					<input
						v-model="profileDraft.name"
						class="profile-input"
						placeholder="输入 1~12 个字"
						:maxlength="12"
					/>

					<text class="profile-label">个性签名</text>
					<input
						v-model="profileDraft.signature"
						class="profile-input"
						placeholder="写一句想说的话"
						:maxlength="40"
					/>

					<text class="profile-label">所在地</text>
					<input
						v-model="profileDraft.region"
						class="profile-input"
						placeholder="例如：江苏 徐州"
						:maxlength="20"
					/>
					<view class="profile-chips">
						<text
							v-for="region in regionPresets"
							:key="region"
							class="profile-chip"
							:class="{ 'profile-chip--active': profileDraft.region === region }"
							@tap="profileDraft.region = region"
						>
							{{ region }}
						</text>
					</view>

					<text class="profile-label">性别</text>
					<view class="profile-gender">
						<view
							class="profile-gender__item"
							:class="{ 'profile-gender__item--active': profileDraft.gender === 'male' }"
							@tap="profileDraft.gender = 'male'"
						>
							男
						</view>
						<view
							class="profile-gender__item"
							:class="{ 'profile-gender__item--active': profileDraft.gender === 'female' }"
							@tap="profileDraft.gender = 'female'"
						>
							女
						</view>
					</view>
				</scroll-view>
				<view class="detail-sheet__actions">
					<view class="detail-sheet__btn" @tap="editOpen = false">取消</view>
					<view class="detail-sheet__btn detail-sheet__btn--primary" @tap="saveProfile">保存资料</view>
				</view>
			</view>
		</view>

		<!-- 我的名片 -->
		<view v-if="cardOpen" class="detail-mask" @tap="cardOpen = false">
			<view class="detail-sheet mycard-sheet" @tap.stop>
				<view class="detail-sheet__head">
					<text class="detail-sheet__title">我的名片</text>
					<text class="detail-sheet__sub">演示名片码</text>
				</view>
				<view
					class="mycard"
					:style="{
						backgroundImage: `linear-gradient(155deg, ${qqStore.user.avatarFrom} 0%, ${qqStore.user.avatarTo} 100%)`,
					}"
				>
					<view class="mycard__top">
						<qq-avatar
							:name="qqStore.user.name"
							:from="qqStore.user.avatarFrom"
							:to="qqStore.user.avatarTo"
							:size="56"
						/>
						<view class="mycard__info">
							<view class="mycard__name-row">
								<text class="mycard__name">{{ qqStore.user.name }}</text>
								<text v-if="qqStore.user.vip" class="mycard__vip">SVIP</text>
							</view>
							<text class="mycard__qq">QQ {{ qqStore.user.qq }}</text>
							<text class="mycard__region">{{ qqStore.user.region }}</text>
						</view>
					</view>
					<text class="mycard__sign">{{ qqStore.user.signature || '这个人很懒，什么都没有留下。' }}</text>
					<view class="mycard__qr">
						<image class="mycard__qr-img" :src="qrSvg" mode="aspectFit" />
						<view class="mycard__qr-logo">
							<qq-avatar
								:name="qqStore.user.name"
								:from="qqStore.user.avatarFrom"
								:to="qqStore.user.avatarTo"
								:size="34"
							/>
						</view>
					</view>
					<text class="mycard__tip">扫一扫，加我为好友</text>
					<text class="mycard__note">仅用于交互演示，不支持真实扫描</text>
				</view>
				<view class="detail-sheet__actions">
					<view class="detail-sheet__btn" @tap="copyQQ">复制 QQ 号</view>
					<view class="detail-sheet__btn detail-sheet__btn--primary" @tap="cardOpen = false">收好名片</view>
				</view>
			</view>
		</view>

		<qq-action-menu
			:visible="moreActionOpen"
			:title="isSelf ? '我的资料' : user.name"
			:description="isSelf ? '管理自己的资料与名片' : '资料和操作仅保存在本机演示数据'"
			:items="moreActionItems"
			@close="moreActionOpen = false"
			@select="onMoreAction"
		/>

		<!-- 加好友 / 同意申请确认：页面内面板，避免系统弹窗遮住资料页 -->
		<view v-if="friendConfirm" class="cd-confirm-mask" @tap="closeFriendConfirm">
			<view class="cd-confirm" @tap.stop>
				<text class="cd-confirm__title">
					{{ friendConfirm === 'accept' ? '好友申请' : '加好友' }}
				</text>
				<text class="cd-confirm__sub">{{ friendConfirmText }}</text>
				<view class="cd-confirm__btns">
					<view class="cd-confirm__btn" @tap="closeFriendConfirm">
						<text class="cd-confirm__btn-text">取消</text>
					</view>
					<view class="cd-confirm__btn cd-confirm__btn--primary" @tap="doAddFriend">
						<text class="cd-confirm__btn-text cd-confirm__btn-text--primary">
							{{ friendConfirm === 'accept' ? '同意' : '发送' }}
						</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.detail-page {
		padding-bottom: 30px;
	}

	.detail-hero {
		position: relative;
		padding-bottom: 40px;
		overflow: hidden;
	}

	.detail-hero :deep(.qq-navbar) {
		position: relative;
		z-index: 3;
	}

	.detail-hero::after {
		content: '';
		position: absolute;
		right: -60px;
		top: -60px;
		width: 220px;
		height: 220px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
		pointer-events: none;
	}

	.detail-hero__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.16);
	}

	.detail-hero__profile {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 4px 16px 0;
	}

	.detail-hero__avatar {
		padding: 3px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.28);
	}

	.detail-hero__name-row {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 12px;
	}

	.detail-hero__name {
		font-size: 20px;
		font-weight: 700;
		color: #ffffff;
	}

	.detail-hero__vip {
		padding: 2px 5px;
		border-radius: 4px;
		background: linear-gradient(135deg, #ffe2a1, #f0bb4d);
		color: #4a3410;
		font-size: 9px;
		font-weight: 700;
	}

	.detail-hero__qq {
		margin-top: 6px;
		font-size: 12px;
		color: rgba(255, 255, 255, 0.8);
	}

	.detail-hero__status {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 6px;
	}

	.detail-hero__dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background-color: var(--qq-text-4);
	}

	.detail-hero__dot--on {
		background-color: #9ef0c9;
	}

	.detail-hero__status-text {
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.72);
	}

	/* 三个操作按钮 */
	.detail-actions {
		display: flex;
		margin: -26px 12px 0;
		padding: 14px 0;
		background-color: var(--qq-card);
		border-radius: 14px;
		box-shadow: 0 10px 24px rgba(20, 60, 90, 0.1);
		position: relative;
		z-index: 2;
	}

	.detail-action {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		border-right: 1px solid var(--qq-line);
	}

	.detail-action:last-child {
		border-right: none;
	}

	.detail-action__label {
		font-size: 12px;
		color: var(--qq-text);
	}

	.detail-card {
		margin: 10px 12px 0;
		padding: 14px;
		background-color: var(--qq-card);
		border-radius: 12px;
	}

	.detail-card__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.detail-card__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.detail-card__count {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.detail-sign {
		display: block;
		margin-top: 8px;
		font-size: 12.5px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.detail-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 10px;
	}

	.detail-tag {
		padding: 3px 8px;
		border-radius: 5px;
		background-color: var(--qq-card-2);
		color: #4f93bd;
		font-size: 10.5px;
	}

	.detail-row {
		display: flex;
		align-items: center;
		height: 40px;
		border-bottom: 1px solid var(--qq-line);
	}

	.detail-row--last {
		border-bottom: none;
	}

	.detail-row__label {
		width: 74px;
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.detail-row__value {
		flex: 1;
		text-align: right;
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.detail-row__level {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 3px;
	}

	.detail-groups {
		display: flex;
		gap: 18px;
		margin-top: 12px;
	}

	.detail-group {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}

	.detail-group__name {
		font-size: 10.5px;
		color: var(--qq-text-2);
	}

	.detail-zone {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 14px;
		padding-top: 12px;
		border-top: 1px solid var(--qq-line);
	}

	.detail-zone__text {
		flex: 1;
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.detail-footer {
		padding: 16px 0;
		text-align: center;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.detail-actions--single .detail-action {
		border-right: none;
	}

	.detail-edit {
		display: flex;
		align-items: center;
		gap: 2px;
		font-size: 11px;
		color: #12b7f5;
	}

	.detail-tag--add {
		color: #12b7f5;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.detail-mask {
		position: fixed;
		left: 0;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 90;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.42);
	}

	.detail-sheet {
		width: 100%;
		max-width: 430px;
		box-sizing: border-box;
		padding: 18px 16px calc(16px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card-2);
		animation: detail-sheet-up 0.22s ease;
	}

	@keyframes detail-sheet-up {
		from {
			transform: translateY(100%);
		}
		to {
			transform: translateY(0);
		}
	}

	.detail-sheet__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: 12px;
	}

	.detail-sheet__title {
		font-size: 16px;
		font-weight: 700;
		color: var(--qq-text);
	}

	.detail-sheet__sub {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.detail-sheet__input {
		height: 44px;
		padding: 0 12px;
		border-radius: 10px;
		background-color: var(--qq-card);
		font-size: 13px;
		color: var(--qq-text);
		box-sizing: border-box;
	}

	.detail-tag-scroll {
		height: 176px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.detail-tag-options {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 12px;
	}

	.detail-tag-option {
		padding: 5px 11px;
		border-radius: 14px;
		background-color: var(--qq-card-2);
	}

	.detail-tag-option text {
		font-size: 11.5px;
		color: var(--qq-text-2);
	}

	.detail-tag-option--active {
		background-color: rgba(18, 183, 245, 0.14);
	}

	.detail-tag-option--active text {
		color: #12b7f5;
		font-weight: 600;
	}

	.detail-custom-row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 10px;
	}

	.detail-custom-input {
		flex: 1;
		height: 38px;
		padding: 0 11px;
		border-radius: 9px;
		background-color: var(--qq-card);
		font-size: 12.5px;
		color: var(--qq-text);
		box-sizing: border-box;
	}

	.detail-custom-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 54px;
		height: 38px;
		border-radius: 9px;
		background-color: rgba(18, 183, 245, 0.12);
		font-size: 12px;
		color: #12b7f5;
	}

	.detail-sheet__actions {
		display: flex;
		gap: 10px;
		margin-top: 14px;
	}

	.detail-sheet__btn {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 42px;
		border-radius: 10px;
		background-color: var(--qq-card);
		font-size: 14px;
		color: var(--qq-text-2);
	}

	.detail-sheet__btn--primary {
		background-color: #12b7f5;
		color: #ffffff;
		font-weight: 600;
	}

	.detail-sheet__btn--danger {
		background-color: rgba(229, 72, 77, 0.1);
		color: #e5484d;
		font-weight: 600;
	}

	.delete-note {
		margin-top: 12px;
		padding: 11px 12px;
		border-radius: 10px;
		background-color: rgba(229, 72, 77, 0.07);
		font-size: 12.5px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	/* 本人资料编辑 */
	.profile-sheet {
		max-height: 88vh;
		display: flex;
		flex-direction: column;
	}

	.profile-scroll {
		height: 340px;
		margin: 0 -2px;
	}

	.profile-preview {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.profile-preview__info {
		flex: 1;
		min-width: 0;
	}

	.profile-preview__name {
		display: block;
		font-size: 18px;
		font-weight: 700;
		color: var(--qq-text);
	}

	.profile-preview__hint {
		display: block;
		margin-top: 4px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.profile-label {
		display: block;
		margin: 14px 2px 7px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.avatar-presets {
		display: flex;
		justify-content: space-between;
		padding: 0 4px;
	}

	.avatar-preset {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		box-shadow: 0 4px 10px rgba(20, 50, 80, 0.16);
		border: 2px solid transparent;
		box-sizing: border-box;
	}

	.avatar-preset--active {
		border-color: #ffffff;
		box-shadow:
			0 0 0 2px #12b7f5,
			0 4px 10px rgba(20, 50, 80, 0.16);
	}

	.profile-input {
		height: 42px;
		padding: 0 12px;
		border-radius: 10px;
		background-color: var(--qq-card);
		font-size: 13px;
		color: var(--qq-text);
		box-sizing: border-box;
	}

	.profile-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 7px;
		margin-top: 8px;
	}

	.profile-chip {
		padding: 5px 10px;
		border-radius: 12px;
		background-color: var(--qq-card);
		font-size: 10.5px;
		color: var(--qq-text-2);
	}

	.profile-chip--active {
		background-color: rgba(18, 183, 245, 0.12);
		color: #12b7f5;
	}

	.profile-gender {
		display: flex;
		overflow: hidden;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.profile-gender__item {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 38px;
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.profile-gender__item--active {
		background-color: rgba(18, 183, 245, 0.12);
		color: #12b7f5;
		font-weight: 600;
	}

	/* 我的名片 */
	.mycard-sheet {
		background-color: var(--qq-bg);
	}

	.mycard {
		position: relative;
		padding: 18px;
		border-radius: 16px;
		overflow: hidden;
	}

	.mycard::after {
		content: '';
		position: absolute;
		right: -46px;
		top: -52px;
		width: 150px;
		height: 150px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
		pointer-events: none;
	}

	.mycard__top {
		display: flex;
		align-items: center;
		position: relative;
		z-index: 1;
	}

	.mycard__info {
		flex: 1;
		min-width: 0;
		margin-left: 12px;
	}

	.mycard__name-row {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.mycard__name {
		font-size: 19px;
		font-weight: 700;
		color: #ffffff;
	}

	.mycard__vip {
		padding: 2px 5px;
		border-radius: 4px;
		background: linear-gradient(135deg, #ffe2a1, #f0bb4d);
		font-size: 8px;
		font-weight: 700;
		color: #4a3410;
	}

	.mycard__qq {
		display: block;
		margin-top: 4px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.82);
	}

	.mycard__region {
		display: block;
		margin-top: 2px;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.7);
	}

	.mycard__sign {
		position: relative;
		z-index: 1;
		display: block;
		margin-top: 12px;
		font-size: 11.5px;
		line-height: 1.5;
		color: rgba(255, 255, 255, 0.88);
	}

	.mycard__qr {
		position: relative;
		width: 156px;
		height: 156px;
		margin: 16px auto 0;
		padding: 9px;
		border-radius: 14px;
		background-color: #ffffff;
		box-sizing: content-box;
		box-shadow: 0 10px 24px rgba(15, 50, 80, 0.2);
	}

	.mycard__qr-img {
		display: block;
		width: 100%;
		height: 100%;
	}

	.mycard__qr-logo {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		padding: 3px;
		border-radius: 8px;
		background-color: #ffffff;
	}

	.mycard__tip {
		display: block;
		width: fit-content;
		margin: 12px auto 0;
		padding: 5px 12px;
		border-radius: 12px;
		background-color: rgba(18, 30, 48, 0.32);
		text-align: center;
		font-size: 11.5px;
		font-weight: 600;
		color: #ffffff;
	}

	.mycard__note {
		display: block;
		margin-top: 5px;
		text-align: center;
		font-size: 9.5px;
		color: rgba(255, 255, 255, 0.78);
		text-shadow: 0 1px 3px rgba(20, 30, 50, 0.35);
	}

	.cd-confirm-mask {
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

	.cd-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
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

	.cd-confirm__btn--primary {
		background-color: #12b7f5;
	}

	.cd-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.cd-confirm__btn-text--primary {
		color: #ffffff;
	}
</style>
