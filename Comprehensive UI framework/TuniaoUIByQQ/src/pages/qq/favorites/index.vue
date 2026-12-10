<script lang="ts" setup>
	import { computed, ref, watch } from 'vue'
	import { findUserOrNull, qqStore, sendFavoriteMessage } from '@/qq/store'

	type FavType = 'image' | 'file' | 'link' | 'text' | 'voice'

	interface Favorite {
		id: string
		type: FavType
		title: string
		desc?: string
		meta: string
		image?: string
		icon?: string
		color?: string
		domain?: string
		duration?: number
		/** 带真实文件地址的收藏条目，预览会真的打开文件 */
		url?: string
	}

	const filter = ref<'all' | FavType>('all')
	const playingId = ref('')
	const actionFav = ref<Favorite | null>(null)
	const removeTarget = ref<Favorite | null>(null)
	/** 管理态：卡片左侧出勾选框，底部出批量条 */
	const manage = ref(false)
	const selected = ref<string[]>([])
	const batchOpen = ref(false)

	const list = ref<Favorite[]>([
		{
			id: 'f1',
			type: 'image',
			title: '美术馆的新媒体装置',
			desc: '林嘉禾分享 · 周末一起去看展',
			meta: '昨天 18:20',
			image: '/static/qq/m2.jpg',
		},
		{
			id: 'f2',
			type: 'file',
			title: '需求评审-2024Q4.pdf',
			desc: '51 KB · 群文件',
			meta: '今天 11:02',
			icon: 'folder',
			color: '#4776E6',
			url: '/static/qq/files/review-2024q4.pdf',
		},
		{
			id: 'f3',
			type: 'link',
			title: 'iOS 26 全新设计语言解析：从毛玻璃到空间层级',
			desc: 'ifanr.com · 设计',
			meta: '昨天 09:12',
			icon: 'share-triangle',
			color: '#12B7F5',
			domain: 'ifanr.com',
		},
		{
			id: 'f4',
			type: 'voice',
			title: '林嘉禾的语音',
			desc: '记得把评审材料提前发群里',
			meta: '昨天 17:26',
			duration: 12,
		},
		{
			id: 'f5',
			type: 'image',
			title: '新成员报到',
			desc: '郑一诺分享 · 前端小分队',
			meta: '周二 10:10',
			image: '/static/qq/m5.jpg',
		},
		{
			id: 'f6',
			type: 'text',
			title: '周末去云龙湖露营，帐篷和灯串都带上了，谁来一起？',
			desc: '苏晚的说说',
			meta: '上周五 21:08',
			icon: 'moments',
			color: '#F6A623',
		},
		{
			id: 'f7',
			type: 'file',
			title: '接口联调说明.md',
			desc: '571 B · 群文件',
			meta: '周一 09:12',
			icon: 'folder',
			color: '#FF9F1C',
			url: '/static/qq/files/api-notes.md',
		},
		{
			id: 'f8',
			type: 'link',
			title: 'uni-app x 与 Vue3 的组合式 API 实践',
			desc: 'uniapp.dcloud.net.cn · 文档',
			meta: '上周日 15:40',
			icon: 'share-triangle',
			color: '#8E54E9',
			domain: 'uniapp.dcloud.net.cn',
		},
	])

	const filters = [
		{ key: 'all', label: '全部' },
		{ key: 'image', label: '图片' },
		{ key: 'file', label: '文件' },
		{ key: 'link', label: '链接' },
		{ key: 'text', label: '文字' },
		{ key: 'voice', label: '语音' },
	] as const

	const countOf = (key: string) => (key === 'all' ? list.value.length : list.value.filter((f) => f.type === key).length)

	const filtered = computed(() => (filter.value === 'all' ? list.value : list.value.filter((f) => f.type === filter.value)))

	const totalSize = '共 86.4 MB'

	function typeLabel(t: FavType) {
		return { image: '图片', file: '文件', link: '链接', text: '文字', voice: '语音' }[t]
	}

	function onOpen(fav: Favorite) {
		if (fav.type === 'image' && fav.image) {
			uni.previewImage({ urls: [fav.image], current: fav.image })
			return
			}
		if (fav.type === 'voice') {
			playingId.value = fav.id
			setTimeout(() => {
				if (playingId.value === fav.id) playingId.value = ''
			}, Math.max(1200, (fav.duration || 10) * 100))
			return
		}
		if (fav.type === 'file') {
			openFavSheet(fav)
			return
		}
		if (fav.type === 'link') {
			uni.showToast({ title: `演示：打开 ${fav.domain}`, icon: 'none' })
			return
		}
		uni.setClipboardData({
			data: fav.title,
			success: () => uni.showToast({ title: '文字已复制', icon: 'none' }),
		})
	}

	function remove(id: string) {
		list.value = list.value.filter((f) => f.id !== id)
		uni.showToast({ title: '已取消收藏', icon: 'none' })
	}

	function onFavAction(key: string) {
		const fav = actionFav.value
		actionFav.value = null
		if (!fav) return
		if (key === 'preview') {
			if (fav.url) {
				window.open(fav.url, '_blank')
				return
			}
			uni.showToast({ title: `「${fav.title}」只有收藏记录，没有真实附件`, icon: 'none' })
			return
		}
		if (key === 'forward') {
			openForward(fav)
			return
		}
		if (key === 'remove') askRemove(fav)
	}

	/** 面板文案按条目有没有真实文件分开说，不糊成「演示环境」 */
	const actionItems = ref<Array<{ key: string; label: string; sub: string; danger?: boolean }>>([])

	function openFavSheet(fav: Favorite) {
		actionFav.value = fav
		actionItems.value = [
			{
				key: 'preview',
				label: '预览文件',
				sub: fav.url ? '在新标签打开真实文件，浏览器直接渲染' : '这条只有收藏记录，没有真实附件',
			},
			{ key: 'forward', label: '转发到聊天', sub: '选一个会话，真的发一条消息过去' },
			{ key: 'remove', label: '取消收藏', sub: '仅移除收藏记录，不影响原聊天文件', danger: true },
		]
	}

	/** 转发：先选会话，再真的发一条消息出去 */
	const forwardTarget = ref<Favorite | null>(null)

	const forwardConvs = computed(() =>
		qqStore.conversations.slice(0, 6).map((conv) => {
			const peer = conv.type === 'single' ? findUserOrNull(conv.targetId) : null
			return {
				id: conv.id,
				name: conv.type === 'single' && peer ? peer.name : conv.name,
				sub:
					conv.type === 'group'
						? `群聊 · ${conv.members || 0} 人`
						: conv.type === 'service'
							? '公众号'
							: '单聊',
			}
		})
	)

	function openForward(fav: Favorite) {
		actionFav.value = null
		removeTarget.value = null
		// 只有收藏记录、没有真实附件的那几条，转发也没东西可发
		if (fav.type === 'file' && !fav.url) {
			uni.showToast({ title: '这条只有收藏记录，没有真实附件', icon: 'none' })
			return
		}
		forwardTarget.value = fav
	}

	function doForward(convId: string, convName: string) {
		const fav = forwardTarget.value
		if (!fav) return
		const sent = sendFavoriteMessage(convId, {
			type: fav.type,
			title: fav.title,
			desc: fav.desc,
			image: fav.image,
			url: fav.url,
			duration: fav.duration,
		})
		forwardTarget.value = null
		if (!sent) {
			uni.showToast({ title: '没找到这个会话', icon: 'none' })
			return
		}
		uni.showToast({ title: `已发送给${convName}`, icon: 'none' })
	}

	function askRemove(fav: Favorite) {
		removeTarget.value = fav
	}

	function closeRemove() {
		removeTarget.value = null
	}

	function doRemove() {
		const fav = removeTarget.value
		if (!fav) return
		closeRemove()
		remove(fav.id)
	}

	function onSwipe(option: any, fav: Favorite) {
		if (option?.text === '删除') askRemove(fav)
	}

	function onManage() {
		manage.value = !manage.value
		selected.value = []
		batchOpen.value = false
	}

	/** 管理态下点卡片是勾选，非管理态还是原来的打开行为 */
	function onTapCard(fav: Favorite) {
		if (!manage.value) {
			onOpen(fav)
			return
		}
		const index = selected.value.indexOf(fav.id)
		if (index >= 0) selected.value.splice(index, 1)
		else selected.value.push(fav.id)
	}

	const allShownSelected = computed(
		() => filtered.value.length > 0 && filtered.value.every((fav) => selected.value.includes(fav.id))
	)

	/** 全选只作用于当前筛选出来的这一屏，切到「文件」里全选不会顺手把图片也选上 */
	function toggleAllShown() {
		selected.value = allShownSelected.value ? [] : filtered.value.map((fav) => fav.id)
	}

	/** 切筛选时保留已勾选的，但只在当前屏里操作，避免「勾了 8 条删掉 3 条」的对不上 */
	watch(filter, () => {
		if (manage.value) batchOpen.value = false
	})

	function askBatchRemove() {
		if (!selected.value.length) {
			uni.showToast({ title: '先勾选要移除的收藏', icon: 'none' })
			return
		}
		batchOpen.value = true
	}

	function doBatchRemove() {
		const count = selected.value.length
		list.value = list.value.filter((fav) => !selected.value.includes(fav.id))
		selected.value = []
		batchOpen.value = false
		manage.value = false
		uni.showToast({ title: `已移除 ${count} 条收藏`, icon: 'none' })
	}
</script>

<template>
	<view class="qq-page fav-page" :class="{ 'fav-page--manage': manage }">
		<qq-navbar title="我的收藏" bg="#F7F8FA">
			<template #right>
				<view class="fav-hd" @tap="onManage">
					<text class="fav-hd__text">{{ manage ? '完成' : '管理' }}</text>
				</view>
			</template>
		</qq-navbar>

		<view class="fav-summary">
			<view class="fav-summary__main">
				<text class="fav-summary__title">收藏夹</text>
				<text class="fav-summary__sub">{{ countOf('all') }} 条收藏 · {{ totalSize }}</text>
			</view>
			<view class="fav-summary__icon">
				<tn-icon name="star" size="22px" color="#F5576C" />
			</view>
		</view>

		<view class="fav-filters">
			<view
				v-for="f in filters"
				:key="f.key"
				class="fav-filter"
				:class="{ 'fav-filter--on': filter === f.key }"
				@tap="filter = f.key"
			>
				<text class="fav-filter__label">{{ f.label }}</text>
				<text class="fav-filter__count">{{ countOf(f.key) }}</text>
			</view>
		</view>

		<view v-if="filtered.length" class="fav-list">
			<view v-for="fav in filtered" :key="fav.id" class="fav-item">
				<qq-swipe :options="manage ? [] : [{ text: '删除', bg: '#FA5151' }]" @select="onSwipe($event, fav)">
					<view class="fav-card" :class="{ 'fav-card--pick': manage }" @tap="onTapCard(fav)">
						<view v-if="manage" class="fav-check" :class="{ 'fav-check--on': selected.includes(fav.id) }">
							<text v-if="selected.includes(fav.id)" class="fav-check__tick">✓</text>
						</view>
						<image v-if="fav.type === 'image'" class="fav-card__thumb" :src="fav.image" mode="aspectFill" />
						<view
							v-else-if="fav.type === 'voice'"
							class="fav-card__icon fav-card__icon--voice"
							:class="{ 'fav-card__icon--playing': playingId === fav.id }"
						>
							<tn-icon name="microphone" size="18px" color="#12B7F5" />
							<view class="fav-wave">
								<view v-for="i in 5" :key="i" class="fav-wave__bar" :style="{ height: `${4 + ((i * 5) % 9)}px` }" />
							</view>
						</view>
						<view v-else class="fav-card__icon" :style="{ backgroundColor: `${fav.color}14` }">
							<tn-icon :name="fav.icon || 'star'" size="19px" :color="fav.color" />
						</view>

						<view class="fav-card__main">
							<text class="fav-card__title">{{ fav.title }}</text>
							<text v-if="fav.desc" class="fav-card__desc">{{ fav.desc }}</text>
							<view class="fav-card__meta">
								<text class="fav-card__type">{{ typeLabel(fav.type) }}</text>
								<text v-if="fav.type === 'file' && fav.url" class="fav-card__real">可预览</text>
								<text class="fav-card__time">{{ fav.meta }}</text>
							</view>
						</view>

						<text v-if="fav.type === 'voice'" class="fav-card__duration">{{ fav.duration }}″</text>
						<tn-icon v-else name="right" size="12px" color="#C2C6CC" />
					</view>
				</qq-swipe>
			</view>
		</view>

		<view v-else class="fav-empty">
			<tn-icon name="star" size="30px" color="#C2C6CC" />
			<text class="fav-empty__text">还没有这类收藏</text>
			<text class="fav-empty__desc">聊天里的图片、文件、链接都可以长按收藏</text>
		</view>

		<!-- 转发选会话：底部面板列出最近的几个会话，点了就真的发一条 -->
		<view v-if="forwardTarget" class="fav-fwd-mask" @tap="forwardTarget = null">
			<view class="fav-fwd" @tap.stop>
				<view class="fav-fwd__hd">
					<text class="fav-fwd__title">转发到</text>
					<text class="fav-fwd__close" @tap="forwardTarget = null">取消</text>
				</view>
				<text class="fav-fwd__desc">{{ forwardTarget.title }}</text>
				<view class="fav-fwd__list">
					<view
						v-for="conv in forwardConvs"
						:key="conv.id"
						class="fav-fwd__item"
						@tap="doForward(conv.id, conv.name)"
					>
						<view class="fav-fwd__avatar" :class="{ 'fav-fwd__avatar--group': conv.sub !== '单聊' && conv.sub !== '公众号' }">
							<text class="fav-fwd__avatar-text">{{ conv.name.slice(0, 1) }}</text>
						</view>
						<view class="fav-fwd__main">
							<text class="fav-fwd__name">{{ conv.name }}</text>
							<text class="fav-fwd__sub">{{ conv.sub }}</text>
						</view>
						<tn-icon name="right" size="12px" color="#C2C6CC" />
					</view>
				</view>
			</view>
		</view>

		<qq-action-menu
			:visible="!!actionFav"
			:title="actionFav ? actionFav.title : ''"
			:description="actionFav ? actionFav.meta : ''"
			:items="actionItems"
			@close="actionFav = null"
			@select="onFavAction"
		/>

		<view v-if="removeTarget" class="fav-confirm-mask" @tap="closeRemove">
			<view class="fav-confirm" @tap.stop>
				<text class="fav-confirm__title">取消收藏</text>
				<text class="fav-confirm__sub">《{{ removeTarget.title }}》将从收藏夹移除，原聊天中的内容不受影响。</text>
				<view class="fav-confirm__btns">
					<view class="fav-confirm__btn" @tap="closeRemove">
						<text class="fav-confirm__btn-text">取消</text>
					</view>
					<view class="fav-confirm__btn fav-confirm__btn--danger" @tap="doRemove">
						<text class="fav-confirm__btn-text fav-confirm__btn-text--danger">移除</text>
					</view>
				</view>
			</view>
		</view>

		<view v-if="batchOpen" class="fav-confirm-mask" @tap="batchOpen = false">
			<view class="fav-confirm" @tap.stop>
				<text class="fav-confirm__title">移除 {{ selected.length }} 条收藏</text>
				<text class="fav-confirm__sub">这 {{ selected.length }} 条会从收藏夹消失，原聊天里的消息和文件不受影响。</text>
				<view class="fav-confirm__btns">
					<view class="fav-confirm__btn" @tap="batchOpen = false">
						<text class="fav-confirm__btn-text">取消</text>
					</view>
					<view class="fav-confirm__btn fav-confirm__btn--danger" @tap="doBatchRemove">
						<text class="fav-confirm__btn-text fav-confirm__btn-text--danger">移除</text>
					</view>
				</view>
			</view>
		</view>

		<text class="fav-tip">左滑可取消收藏 · 收藏内容仅自己可见</text>

		<!-- 管理态底部条：只对当前筛选屏生效，勾了几条写几 条 -->
		<view v-if="manage" class="fav-batch">
			<view class="fav-batch__all" @tap="toggleAllShown">
				<view class="fav-check" :class="{ 'fav-check--on': allShownSelected }">
					<text v-if="allShownSelected" class="fav-check__tick">✓</text>
				</view>
				<text class="fav-batch__all-text">{{ allShownSelected ? '取消全选' : '全选' }}</text>
			</view>
			<text class="fav-batch__count">已选 {{ selected.length }} 条</text>
			<view
				class="fav-batch__btn"
				:class="{ 'fav-batch__btn--idle': !selected.length }"
				@tap="askBatchRemove"
			>
				<text class="fav-batch__btn-text">移除</text>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.fav-page {
		min-height: 100vh;
		padding-bottom: 30px;
	}

	/* 管理态给底部批量条让位 */
	.fav-page--manage {
		padding-bottom: 88px;
	}

	.fav-hd__text {
		font-size: 13px;
		color: var(--qq-text-3);
	}

	.fav-summary {
		display: flex;
		align-items: center;
		margin: 6px 12px 0;
		padding: 14px 16px;
		border-radius: 12px;
		background: linear-gradient(135deg, rgba(245, 87, 108, 0.1), rgba(255, 159, 28, 0.08));
	}

	.fav-summary__main {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.fav-summary__title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.fav-summary__sub {
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.fav-summary__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.fav-filters {
		display: flex;
		flex-wrap: nowrap;
		gap: 6px;
		padding: 12px 12px 4px;
		overflow-x: auto;
		overflow-y: hidden;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
	}

	.fav-filters::-webkit-scrollbar {
		display: none;
	}

	.fav-filter {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: 3px;
		padding: 5px 10px;
		border-radius: 12px;
		background-color: var(--qq-card);
		border: 1px solid transparent;
		white-space: nowrap;
	}

	.fav-filter--on {
		background-color: rgba(18, 183, 245, 0.1);
		border-color: rgba(18, 183, 245, 0.35);
	}

	.fav-filter__label {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.fav-filter__count {
		font-size: 9px;
		color: var(--qq-text-4);
	}

	.fav-filter--on .fav-filter__label,
	.fav-filter--on .fav-filter__count {
		color: #12b7f5;
	}

	.fav-list {
		padding: 8px 12px 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.fav-item {
		border-radius: 12px;
		overflow: hidden;
		background-color: var(--qq-card);
	}

	.fav-card {
		display: flex;
		align-items: center;
		width: 100%;
		padding: 12px;
		border-radius: 0;
		background-color: var(--qq-card);
	}

	.fav-card__thumb {
		width: 64px;
		height: 64px;
		border-radius: 8px;
		flex-shrink: 0;
	}

	.fav-card__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 64px;
		border-radius: 8px;
		flex-shrink: 0;
	}

	.fav-card__icon--voice {
		gap: 6px;
		flex-direction: column;
		background-color: rgba(18, 183, 245, 0.08);
	}

	.fav-card__icon--playing {
		animation: fav-pulse 1s ease-in-out infinite;
	}

	@keyframes fav-pulse {
		0%,
		100% {
			background-color: rgba(18, 183, 245, 0.08);
		}
		50% {
			background-color: rgba(18, 183, 245, 0.2);
		}
	}

	.fav-wave {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 12px;
	}

	.fav-wave__bar {
		width: 2px;
		border-radius: 1px;
		background-color: #12b7f5;
		opacity: 0.7;
	}

	.fav-card__main {
		flex: 1;
		min-width: 0;
		margin-left: 12px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.fav-card__title {
		font-size: 13.5px;
		font-weight: 500;
		color: var(--qq-text);
		line-height: 1.45;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.fav-card__desc {
		font-size: 10.5px;
		color: var(--qq-text-3);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.fav-card__meta {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.fav-card__type {
		padding: 1px 5px;
		border-radius: 4px;
		background-color: var(--qq-card-2);
		font-size: 9px;
		color: var(--qq-text-4);
	}

	.fav-card__real {
		padding: 1px 5px;
		border-radius: 4px;
		background-color: rgba(50, 196, 141, 0.14);
		font-size: 9px;
		color: #22a677;
	}

	.fav-card__time {
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.fav-card__duration {
		margin-left: 8px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.fav-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 70px 24px 0;
	}

	.fav-empty__text {
		font-size: 13px;
		color: var(--qq-text-3);
	}

	.fav-empty__desc {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.fav-tip {
		display: block;
		margin-top: 16px;
		text-align: center;
		font-size: 9px;
		color: var(--qq-text-4);
	}

	/* 勾选框：管理态才出现，放在卡片最左侧，不挤动右侧内容 */
	.fav-check {
		width: 20px;
		height: 20px;
		margin-right: 10px;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		border: 1px solid var(--qq-line);
		background-color: var(--qq-card);
	}

	.fav-check--on {
		border-color: #12b7f5;
		background-color: #12b7f5;
	}

	.fav-check__tick {
		font-size: 11px;
		line-height: 1;
		color: #fff;
	}

	/* 底部批量条：贴在视口底部，和页面内容同宽 */
	.fav-batch {
		position: fixed;
		left: 50%;
		transform: translateX(-50%);
		right: 0;
		bottom: 0;
		z-index: 12050;
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		max-width: 480px;
		padding: 10px 14px calc(10px + env(safe-area-inset-bottom));
		background-color: var(--qq-card);
		box-shadow: 0 -1px 0 var(--qq-line);
	}

	.fav-batch__all {
		display: flex;
		align-items: center;
		gap: 8px;
		.fav-check {
			margin-right: 0;
		}
	}

	.fav-batch__all-text {
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.fav-batch__count {
		flex: 1;
		text-align: right;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.fav-batch__btn {
		padding: 7px 16px;
		border-radius: 15px;
		background-color: #fa5151;
	}

	.fav-batch__btn--idle {
		background-color: var(--qq-card-2);
		border: 1px solid var(--qq-line);
	}

	.fav-batch__btn-text {
		font-size: 12px;
		font-weight: 600;
		color: #fff;
	}

	.fav-batch__btn--idle .fav-batch__btn-text {
		color: var(--qq-text-3);
	}

	html.qq-dark .fav-batch__btn--idle {
		background-color: rgba(255, 255, 255, 0.08);
		border-color: rgba(255, 255, 255, 0.14);
	}

	/* 转发选会话面板 */
	.fav-fwd-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 12100;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		max-width: 480px;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.45);
	}

	.fav-fwd {
		width: 100%;
		padding: 14px 14px calc(14px + env(safe-area-inset-bottom));
		border-radius: 14px 14px 0 0;
		background-color: var(--qq-card);
	}

	.fav-fwd__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.fav-fwd__title {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.fav-fwd__close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.fav-fwd__desc {
		display: block;
		margin-top: 4px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.fav-fwd__list {
		margin-top: 10px;
		border-radius: 10px;
		overflow: hidden;
		background-color: var(--qq-card-2);
	}

	.fav-fwd__item {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 12px;

		& + & {
			border-top: 1px solid var(--qq-line);
		}
	}

	.fav-fwd__avatar {
		width: 32px;
		height: 32px;
		border-radius: 8px;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(18, 183, 245, 0.14);
	}

	/* 群聊换个底色，和单聊一眼分得开 */
	.fav-fwd__avatar--group {
		background-color: rgba(142, 84, 233, 0.14);
	}

	.fav-fwd__avatar-text {
		font-size: 13px;
		font-weight: 600;
		color: #12b7f5;
	}

	.fav-fwd__avatar--group .fav-fwd__avatar-text {
		color: #8e54e9;
	}

	.fav-fwd__main {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.fav-fwd__name {
		font-size: 13px;
		color: var(--qq-text);
	}

	.fav-fwd__sub {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.fav-confirm-mask {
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

	.fav-confirm {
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

	.fav-confirm__title {
		font-size: 17px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.fav-confirm__sub {
		margin-top: 10px;
		font-size: 12px;
		line-height: 1.6;
		color: var(--qq-text-2);
	}

	.fav-confirm__btns {
		display: flex;
		gap: 10px;
		margin-top: 22px;
	}

	.fav-confirm__btn {
		flex: 1;
		height: 40px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.fav-confirm__btn--danger {
		background-color: #fa5151;
	}

	.fav-confirm__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.fav-confirm__btn-text--danger {
		color: #ffffff;
	}
</style>
