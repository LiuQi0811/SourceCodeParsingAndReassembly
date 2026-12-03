<script lang="ts" setup>
	defineProps<{
		visible: boolean
		title?: string
		content?: string
		confirmText?: string
		cancelText?: string
	}>()

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'go'): void
	}>()
</script>

<template>
	<view v-if="visible" class="share-tip-mask" @tap="emit('close')">
		<view class="share-tip" @tap.stop>
			<view class="share-tip__icon">
				<tn-icon name="check" size="24px" color="#FFFFFF" />
			</view>
			<text class="share-tip__title">{{ title || '已发送到群聊' }}</text>
			<text class="share-tip__content">{{ content || '现在去群聊看看这张卡片吗？' }}</text>
			<view class="share-tip__actions">
				<view class="share-tip__btn" @tap="emit('close')">
					<text class="share-tip__btn-text">{{ cancelText || '留在本页' }}</text>
				</view>
				<view class="share-tip__btn share-tip__btn--primary" @tap="emit('go')">
					<text class="share-tip__btn-text share-tip__btn-text--primary">
						{{ confirmText || '去看看' }}
					</text>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.share-tip-mask {
		position: fixed;
		inset: 0;
		z-index: 1500;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.38);
	}

	.share-tip {
		width: 296px;
		max-width: calc(100vw - 56px);
		box-sizing: border-box;
		padding: 24px 20px 16px;
		border-radius: 18px;
		background-color: var(--qq-card);
		box-shadow: 0 16px 48px rgba(15, 23, 42, 0.18);
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.share-tip__icon {
		width: 48px;
		height: 48px;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(135deg, #12b7f5 0%, #4776e6 100%);
		box-shadow: 0 8px 20px rgba(18, 183, 245, 0.28);
	}

	.share-tip__title {
		margin-top: 14px;
		font-size: 17px;
		line-height: 24px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.share-tip__content {
		margin-top: 6px;
		font-size: 13px;
		line-height: 20px;
		text-align: center;
		color: var(--qq-text-2);
	}

	.share-tip__actions {
		width: 100%;
		margin-top: 20px;
		display: flex;
		gap: 10px;
	}

	.share-tip__btn {
		flex: 1;
		height: 42px;
		border-radius: 12px;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: var(--qq-card-2);
	}

	.share-tip__btn--primary {
		background: linear-gradient(135deg, #12b7f5 0%, #4776e6 100%);
	}

	.share-tip__btn-text {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text-2);
	}

	.share-tip__btn-text--primary {
		color: #ffffff;
	}
</style>
