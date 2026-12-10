<script lang="ts" setup>
	/** 选会话面板：收藏页转发、群文件发送共用这一套，行数据由页面自己给 */
	interface ForwardRow {
		id: string
		name: string
		sub: string
	}

	const props = defineProps<{
		visible: boolean
		title?: string
		desc?: string
		rows: ForwardRow[]
	}>()

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'select', id: string): void
	}>()

	/** 群聊 / 本群用紫色块，单聊和公众号用蓝色块 */
	function isGroup(row: ForwardRow) {
		return row.sub.indexOf('群聊') === 0 || row.sub.indexOf('本群') === 0
	}
</script>

<template>
	<view v-if="visible" class="fwd-mask" @tap="emit('close')">
		<view class="fwd-sheet" @tap.stop>
			<view class="fwd-sheet__hd">
				<text class="fwd-sheet__title">{{ props.title || '发送到' }}</text>
				<text class="fwd-sheet__close" @tap="emit('close')">取消</text>
			</view>
			<text v-if="props.desc" class="fwd-sheet__desc">{{ props.desc }}</text>
			<view class="fwd-sheet__list">
				<view
					v-for="row in props.rows"
					:key="row.id"
					class="fwd-sheet__item"
					@tap="emit('select', row.id)"
				>
					<view class="fwd-sheet__avatar" :class="{ 'fwd-sheet__avatar--group': isGroup(row) }">
						<text class="fwd-sheet__avatar-text">{{ row.name.slice(0, 1) }}</text>
					</view>
					<view class="fwd-sheet__main">
						<text class="fwd-sheet__name">{{ row.name }}</text>
						<text class="fwd-sheet__sub">{{ row.sub }}</text>
					</view>
					<tn-icon name="right" size="12px" color="#C2C6CC" />
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.fwd-mask {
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

	.fwd-sheet {
		width: 100%;
		padding: 14px 14px calc(14px + env(safe-area-inset-bottom));
		border-radius: 14px 14px 0 0;
		background-color: var(--qq-card);
	}

	.fwd-sheet__hd {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.fwd-sheet__title {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.fwd-sheet__close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.fwd-sheet__desc {
		display: block;
		margin-top: 4px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.fwd-sheet__list {
		margin-top: 10px;
		border-radius: 10px;
		overflow: hidden;
		background-color: var(--qq-card-2);
	}

	.fwd-sheet__item {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 12px;

		& + & {
			border-top: 1px solid var(--qq-line);
		}
	}

	.fwd-sheet__avatar {
		width: 32px;
		height: 32px;
		border-radius: 8px;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(18, 183, 245, 0.14);
	}

	.fwd-sheet__avatar--group {
		background-color: rgba(142, 84, 233, 0.14);
	}

	.fwd-sheet__avatar-text {
		font-size: 13px;
		font-weight: 600;
		color: #12b7f5;
	}

	.fwd-sheet__avatar--group .fwd-sheet__avatar-text {
		color: #8e54e9;
	}

	.fwd-sheet__main {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.fwd-sheet__name {
		font-size: 13px;
		color: var(--qq-text);
	}

	.fwd-sheet__sub {
		font-size: 10px;
		color: var(--qq-text-3);
	}
</style>
