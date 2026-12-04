<script lang="ts" setup>
	/** 群活动名单里点某个人弹出的小档案：标题 + 结论 + 若干条明细，样式跟签到页那份保持一致 */
	interface MemberLine {
		label: string
		value: string
	}

	const props = withDefaults(
		defineProps<{
			visible: boolean
			name: string
			avatarFrom: string
			avatarTo: string
			subtitle?: string
			/** 这个人的结论，比如「已上传」「未投票」 */
			headline?: string
			/** 结论是好结果还是没做成 */
			tone?: 'ok' | 'off'
			lines?: MemberLine[]
			note?: string
			/** 有值时在明细下方给一个主色按钮，比如「在群里提醒他」 */
			actionText?: string
			/** 按钮底色，跟各页面的名单面板主色对齐 */
			accent?: string
		}>(),
		{
			subtitle: '',
			headline: '',
			tone: 'off',
			lines: () => [],
			note: '',
			actionText: '',
			accent: '#12B7F5',
		}
	)

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'action'): void
	}>()

	void props
</script>

<template>
	<view v-if="visible" class="member-mask" @tap="emit('close')">
		<view class="member-sheet" @tap.stop>
			<view class="member-head">
				<qq-avatar :name="name" :from="avatarFrom" :to="avatarTo" :size="44" />
				<view class="member-main">
					<text class="member-name">{{ name }}</text>
					<text v-if="subtitle" class="member-sub">{{ subtitle }}</text>
				</view>
				<text class="member-close" @tap="emit('close')">关闭</text>
			</view>
			<text v-if="headline" class="member-headline" :class="{ 'member-headline--ok': tone === 'ok' }">{{ headline }}</text>
			<view v-for="line in lines" :key="line.label" class="member-line">
				<text class="member-line__label">{{ line.label }}</text>
				<text class="member-line__value">{{ line.value }}</text>
			</view>
			<slot name="body" />
			<view
				v-if="actionText"
				class="member-action"
				:style="{ backgroundColor: accent }"
				@tap="emit('action')"
			>
				<text class="member-action__text">{{ actionText }}</text>
			</view>
			<text v-if="note" class="member-note">{{ note }}</text>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.member-mask {
		position: fixed;
		inset: 0;
		/* 要压在名单面板之上（面板 z-index 12110） */
		z-index: 13000;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.45);
	}

	.member-sheet {
		width: 100%;
		max-width: 430px;
		padding: 18px 16px 20px;
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.member-head {
		display: flex;
		align-items: center;
	}

	.member-main {
		flex: 1;
		min-width: 0;
		margin-left: 10px;
	}

	.member-name {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.member-sub {
		display: block;
		margin-top: 3px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.member-close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.member-headline {
		display: block;
		margin: 14px 0 6px;
		font-size: 22px;
		font-weight: 700;
		line-height: 1.2;
		color: var(--qq-text-2);
	}

	.member-headline--ok {
		color: var(--roster-accent, #12b7f5);
	}

	.member-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 7px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.member-line:last-of-type {
		border-bottom: none;
	}

	.member-line__label {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.member-line__value {
		font-size: 12px;
		color: var(--qq-text);
	}

	.member-action {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 38px;
		margin-top: 12px;
		border-radius: 19px;
	}

	.member-action__text {
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
	}

	.member-note {
		display: block;
		margin-top: 12px;
		font-size: 10px;
		line-height: 1.4;
		color: var(--qq-text-3);
	}
</style>
