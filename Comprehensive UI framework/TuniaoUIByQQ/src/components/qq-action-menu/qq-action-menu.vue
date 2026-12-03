<script lang="ts" setup>
	interface ActionMenuItem {
		key: string
		label: string
		sub?: string
		danger?: boolean
		disabled?: boolean
	}

	const props = defineProps<{
		visible: boolean
		title?: string
		description?: string
		items: ActionMenuItem[]
		cancelText?: string
	}>()

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'select', key: string): void
	}>()

	function choose(item: ActionMenuItem) {
		if (item.disabled) return
		emit('select', item.key)
	}
</script>

<template>
	<view v-if="props.visible" class="qq-action-menu" @tap="emit('close')">
		<view class="qq-action-menu__sheet" @tap.stop>
			<view v-if="props.title || props.description" class="qq-action-menu__head">
				<text v-if="props.title" class="qq-action-menu__title">{{ props.title }}</text>
				<text v-if="props.description" class="qq-action-menu__desc">{{ props.description }}</text>
			</view>
			<view class="qq-action-menu__list">
				<view
					v-for="item in props.items"
					:key="item.key"
					class="qq-action-menu__item"
					:class="{
						'qq-action-menu__item--danger': item.danger,
						'qq-action-menu__item--disabled': item.disabled,
					}"
					@tap="choose(item)"
				>
					<view class="qq-action-menu__main">
						<text
							class="qq-action-menu__label"
							:class="{ 'qq-action-menu__label--danger': item.danger }"
						>
							{{ item.label }}
						</text>
						<text v-if="item.sub" class="qq-action-menu__sub">{{ item.sub }}</text>
					</view>
					<tn-icon name="right" size="13px" :color="item.danger ? '#FA5151' : '#C2C6CC'" />
				</view>
			</view>
			<view class="qq-action-menu__cancel" @tap="emit('close')">
				<text class="qq-action-menu__cancel-text">{{ props.cancelText || '取消' }}</text>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.qq-action-menu {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		z-index: 11000;
		display: flex;
		align-items: flex-end;
		width: 100%;
		max-width: 430px;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.qq-action-menu__sheet {
		width: 100%;
		box-sizing: border-box;
		padding: 0 10px calc(10px + env(safe-area-inset-bottom));
		background-color: var(--qq-bg);
		border-radius: 18px 18px 0 0;
	}

	.qq-action-menu__head {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 16px 16px 12px;
	}

	.qq-action-menu__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
		text-align: center;
	}

	.qq-action-menu__desc {
		font-size: 10.5px;
		line-height: 1.5;
		color: var(--qq-text-3);
		text-align: center;
	}

	.qq-action-menu__list {
		overflow: hidden;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.qq-action-menu__item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 52px;
		padding: 0 16px;
		border-bottom: 1px solid var(--qq-line);
	}

	.qq-action-menu__item:last-child {
		border-bottom: none;
	}

	.qq-action-menu__item:active {
		background-color: var(--qq-card-2);
	}

	.qq-action-menu__item--disabled {
		opacity: 0.45;
	}

	.qq-action-menu__main {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.qq-action-menu__label {
		font-size: 15px;
		font-weight: 500;
		color: var(--qq-text);
	}

	.qq-action-menu__label--danger {
		color: #fa5151;
	}

	.qq-action-menu__sub {
		font-size: 10px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}

	.qq-action-menu__cancel {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 50px;
		margin-top: 8px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.qq-action-menu__cancel-text {
		font-size: 15px;
		font-weight: 500;
		color: var(--qq-text-2);
	}
</style>
