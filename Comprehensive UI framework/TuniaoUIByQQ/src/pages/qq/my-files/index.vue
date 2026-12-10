<script lang="ts" setup>
/* 我的文件：汇总所有聊天里的文件消息，点击可回到原会话定位 */
import { computed, ref } from 'vue'
import { collectChatFiles, fileVisualOf, formatBytes } from '@/qq/chat-files'
import type { QQChatFileEntry } from '@/qq/chat-files'
import { setChatFocus } from '@/qq/store'
import { goChatByConversation, goGroupFiles } from '@/qq/router'

type FileFilter = 'all' | 'sent' | 'received' | 'openable'

const keyword = ref('')
const filter = ref<FileFilter>('all')
const fileAction = ref<QQChatFileEntry | null>(null)
const fileActions = ref<Array<{ key: string; label: string; sub: string }>>([])

const allFiles = computed(() => collectChatFiles())

const counts = computed(() => ({
	all: allFiles.value.length,
	sent: allFiles.value.filter((file) => file.sentByMe).length,
	received: allFiles.value.filter((file) => !file.sentByMe).length,
	openable: allFiles.value.filter((file) => !!file.file.url).length,
}))

/** 页脚口径跟随当前筛选结果：筛完只剩真文件时不再提「只有聊天记录」 */
const filteredOpenable = computed(() => filtered.value.filter((file) => !!file.file.url).length)
const filteredOnlyRecord = computed(() => filtered.value.length - filteredOpenable.value)
const footerLabel = computed(() =>
	filteredOnlyRecord.value
		? `${filteredOpenable.value} 个能打开真实文件，${filteredOnlyRecord.value} 个只有聊天记录`
		: '这些文件都能打开真实原件',
)

const heroSub = computed(() => {
	const base = `共 ${totalSize.value} · 来自 ${conversationCount.value} 个会话`
	if (!counts.value.all) return base
	return `${base} · ${counts.value.openable} 个可打开`
})

const totalSize = computed(() => formatBytes(allFiles.value.reduce((sum, file) => sum + file.sizeBytes, 0)))
const conversationCount = computed(() => new Set(allFiles.value.map((file) => file.convId)).size)

const filtered = computed(() => {
	let list = allFiles.value
	if (filter.value === 'sent') list = list.filter((file) => file.sentByMe)
	if (filter.value === 'received') list = list.filter((file) => !file.sentByMe)
	if (filter.value === 'openable') list = list.filter((file) => !!file.file.url)
	const kw = keyword.value.trim().toLowerCase()
	if (!kw) return list
	return list.filter(
		(file) =>
			file.file.name.toLowerCase().includes(kw) ||
			file.file.kind.toLowerCase().includes(kw) ||
			file.convName.toLowerCase().includes(kw) ||
			file.senderName.toLowerCase().includes(kw)
	)
})

const filters = [
	{ key: 'all', label: '全部' },
	{ key: 'sent', label: '我发送' },
	{ key: 'received', label: '收到的' },
	{ key: 'openable', label: '可打开' },
] as const

const emptyTitle = computed(() => {
	if (keyword.value.trim()) return '没有匹配的文件'
	if (filter.value !== 'all') return '没有符合条件的文件'
	return '还没有聊天文件'
})

const emptySub = computed(() => {
	if (keyword.value.trim()) return '换个关键词试试'
	if (filter.value === 'openable') return '这批文件都只有聊天记录，没有原件可打开'
	if (filter.value !== 'all') return '切回「全部」看看其他文件'
	return '在单聊或群聊里发一个文件，就会出现在这里'
})

function onEmptyAction() {
	if (keyword.value.trim() || filter.value !== 'all') {
		keyword.value = ''
		filter.value = 'all'
		return
	}
	goGroupFiles('c3')
}

function visualOf(entry: QQChatFileEntry) {
	return fileVisualOf(entry.file.kind)
}

function metaOf(entry: QQChatFileEntry) {
	const day = entry.day && entry.day !== '今天' ? entry.day : '今天'
	return `${entry.convName} · ${day} ${entry.time}`
}

function openFile(entry: QQChatFileEntry) {
	setChatFocus(entry.convId, entry.id)
	goChatByConversation(entry.convId)
}

function showMore(entry: QQChatFileEntry) {
	fileAction.value = entry
	const real = !!entry.file.url
	// 浏览器能直接渲染的只有 PDF / 图片，表格和文档点开等于下载
	const renderable = real && ['PDF', 'JPG', 'PNG'].includes(entry.file.kind)
	const previewLabel = renderable ? '预览文件' : real ? '下载文件' : '预览文件'
	const previewSub = renderable
		? '在新标签打开真实文件，浏览器直接渲染'
		: real
			? '浏览器不渲染表格/文档，点开会直接下载原件'
			: '这条只有聊天记录，没有真实附件'
	fileActions.value = [
		{ key: 'chat', label: '打开原聊天', sub: '回到发送这条文件的会话并定位消息' },
		{ key: 'preview', label: previewLabel, sub: previewSub },
		{ key: 'copy', label: '复制文件名', sub: '复制到剪贴板，便于粘贴搜索' },
	]
}

function onFileAction(key: string) {
	const entry = fileAction.value
	fileAction.value = null
	if (!entry) return
	if (key === 'chat') {
		openFile(entry)
		return
	}
	if (key === 'preview') {
		if (entry.file.url) {
			window.open(entry.file.url, '_blank')
			return
		}
		uni.showToast({ title: `「${entry.file.name}」只有聊天记录，没有真实附件`, icon: 'none' })
		return
	}
	uni.setClipboardData({
		data: entry.file.name,
		success: () => uni.showToast({ title: '文件名已复制', icon: 'none' }),
	})
}
</script>

<template>
	<view class="qq-page my-files-page">
		<qq-navbar title="我的文件" bg="#F7F8FA" />

		<view class="my-files-hero">
			<view class="my-files-hero__glow" />
			<view class="my-files-hero__main">
				<text class="my-files-hero__count">{{ counts.all }}</text>
				<text class="my-files-hero__label">个聊天文件</text>
				<text class="my-files-hero__size">{{ heroSub }}</text>
			</view>
			<view class="my-files-hero__icon">
				<tn-icon name="folder" size="28px" color="tn-white" />
			</view>
		</view>

		<view class="my-files-filters">
			<view
				v-for="item in filters"
				:key="item.key"
				class="my-files-filter"
				:class="{ 'my-files-filter--on': filter === item.key }"
				@tap="filter = item.key"
			>
				<text class="my-files-filter__label">{{ item.label }}</text>
				<text class="my-files-filter__count">{{ counts[item.key] }}</text>
			</view>
		</view>

		<view class="my-files-search">
			<tn-icon name="search" size="16px" color="#A6ABB5" />
			<input
				v-model="keyword"
				class="my-files-search__input"
				placeholder="搜索文件名、类型或会话"
				confirm-type="search"
			/>
			<view v-if="keyword" class="my-files-search__clear" @tap="keyword = ''">
				<tn-icon name="close-circle" size="16px" color="#C9CDD4" />
			</view>
		</view>

		<view v-if="filtered.length" class="my-files-list">
			<view v-for="entry in filtered" :key="`${entry.convId}-${entry.id}`" class="my-file-row" @tap="openFile(entry)">
				<view class="my-file-row__icon" :style="{ backgroundColor: `${visualOf(entry).color}14` }">
					<tn-icon :name="visualOf(entry).icon" size="22px" :color="visualOf(entry).color" />
					<text class="my-file-row__ext" :style="{ color: visualOf(entry).color }">{{ entry.file.kind }}</text>
				</view>
				<view class="my-file-row__main">
					<text class="my-file-row__name">{{ entry.file.name }}</text>
					<view class="my-file-row__meta-line">
						<text class="my-file-row__dir" :class="{ 'my-file-row__dir--out': entry.sentByMe }">
							{{ entry.sentByMe ? '我发送' : '收到' }}
						</text>
						<text class="my-file-row__meta">{{ metaOf(entry) }}</text>
						<text v-if="entry.file.url" class="my-file-row__real">可打开</text>
							<text v-else class="my-file-row__fake">仅记录</text>
					</view>
				</view>
				<view class="my-file-row__side">
					<text class="my-file-row__size">{{ entry.file.size }}</text>
					<view class="my-file-row__more" @tap.stop="showMore(entry)">
						<tn-icon name="more-horizontal" size="16px" color="#A6ABB5" />
					</view>
				</view>
			</view>
		</view>

		<qq-empty
			v-else
			icon="folder"
			:title="emptyTitle"
			:sub="emptySub"
			:action-text="keyword.trim() || filter !== 'all' ? '查看全部文件' : '去群文件看看'"
			@action="onEmptyAction"
		/>

		<qq-action-menu
			:visible="!!fileAction"
			:title="fileAction ? fileAction.file.name : ''"
			:description="fileAction ? `${fileAction.convName} · ${fileAction.senderName}` : ''"
			:items="fileActions"
			@close="fileAction = null"
			@select="onFileAction"
		/>

		<view v-if="filtered.length" class="my-files-footer">
			{{ footerLabel }}
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.my-files-page {
		min-height: 100vh;
		padding-bottom: calc(18px + env(safe-area-inset-bottom));
		background-color: var(--qq-bg);
	}

	.my-files-hero {
		position: relative;
		display: flex;
		align-items: center;
		overflow: hidden;
		margin: 10px 12px 0;
		padding: 18px 16px;
		border-radius: 16px;
		background: linear-gradient(135deg, #3d7ef0 0%, #4f9ef7 55%, #74c4ff 100%);
		box-shadow: 0 10px 24px rgba(47, 116, 210, 0.2);
	}

	.my-files-hero__glow {
		position: absolute;
		right: -36px;
		top: -46px;
		width: 136px;
		height: 136px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.16);
	}

	.my-files-hero__main {
		position: relative;
		z-index: 1;
		flex: 1;
		min-width: 0;
	}

	.my-files-hero__count {
		font-size: 28px;
		font-weight: 800;
		color: #ffffff;
	}

	.my-files-hero__label {
		margin-left: 6px;
		font-size: 12px;
		color: rgba(255, 255, 255, 0.9);
	}

	.my-files-hero__size {
		display: block;
		margin-top: 6px;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.7);
	}

	.my-files-hero__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 52px;
		height: 52px;
		border-radius: 14px;
		background-color: rgba(255, 255, 255, 0.18);
		border: 1px solid rgba(255, 255, 255, 0.24);
	}

	.my-files-filters {
		display: flex;
		gap: 8px;
		margin: 12px 12px 0;
	}

	.my-files-filter {
		display: flex;
		align-items: center;
		gap: 4px;
		height: 30px;
		padding: 0 12px;
		border-radius: 15px;
		background-color: var(--qq-card);
	}

	.my-files-filter--on {
		background-color: rgba(18, 183, 245, 0.12);
	}

	.my-files-filter__label {
		font-size: 11.5px;
		color: var(--qq-text-2);
	}

	.my-files-filter--on .my-files-filter__label {
		color: #12b7f5;
		font-weight: 600;
	}

	.my-files-filter__count {
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.my-files-filter--on .my-files-filter__count {
		color: #12b7f5;
	}

	.my-files-search {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 38px;
		margin: 10px 12px 0;
		padding: 0 12px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.my-files-search__input {
		flex: 1;
		min-width: 0;
		font-size: 12px;
		color: var(--qq-text);
	}

	.my-files-search__clear {
		display: flex;
		align-items: center;
	}

	.my-files-list {
		margin: 10px 12px 0;
	}

	.my-file-row {
		display: flex;
		align-items: center;
		margin-bottom: 8px;
		padding: 12px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.my-file-row__icon {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 11px;
		flex-shrink: 0;
	}

	.my-file-row__ext {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 2px;
		text-align: center;
		font-size: 7.5px;
		font-weight: 700;
		transform: scale(0.82);
	}

	.my-file-row__main {
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.my-file-row__name {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.my-file-row__meta-line {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 5px;
		min-width: 0;
	}

	.my-file-row__dir {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		background-color: rgba(18, 183, 245, 0.09);
		font-size: 8.5px;
		color: #12b7f5;
	}

	.my-file-row__dir--out {
		background-color: rgba(50, 196, 141, 0.1);
		color: #32c48d;
	}

	.my-file-row__meta {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.my-file-row__real {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		background-color: rgba(50, 196, 141, 0.14);
		font-size: 9px;
		color: #22a677;
	}

	html.qq-dark .my-file-row__real {
		color: #32c48d;
		background-color: rgba(50, 196, 141, 0.2);
	}

	/* 只有聊天记录、没有原件：灰标，和绿色「可打开」形成对照 */
	.my-file-row__fake {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		background-color: rgba(124, 130, 140, 0.16);
		font-size: 9px;
		font-weight: 500;
		color: #6b727c;
	}

	html.qq-dark .my-file-row__fake {
		color: #cdd2d9;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.my-file-row__side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
		margin-left: 6px;
		flex-shrink: 0;
	}

	.my-file-row__size {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.my-file-row__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 18px;
	}

	.my-files-footer {
		padding: 12px 18px 0;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}
</style>
