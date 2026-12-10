<script lang="ts" setup>
	import { computed } from 'vue'

	/**
	 * 群活动名单底部面板：公告已读、待办、投票、签到、相册五处共用。
	 * 只负责「标题 / 两切页 / 成员行 / 脚注 / 底部催办按钮」，名单口径仍由调用方算好传进来。
	 */
	interface RosterMember {
		id: string
		name: string
		avatarFrom: string
		avatarTo: string
	}

	const props = withDefaults(
		defineProps<{
			visible: boolean
			title: string
			subtitle?: string
			/** 副标题下的一行小字，例如「已催 2 人 · 最近 10:57 @林嘉禾」 */
			metaText?: string
			/** 切页：key 用来回传，label 直接显示 */
			tabs: { key: string; label: string }[]
			activeTab: string
			members: RosterMember[]
			/** 每行右侧的状态文案，例如「已签到」「未上传」 */
			stateText: string
			/** 每行名字下方的说明，例如「已确认已读」；不传则本人显示「我」 */
			subOf?: (member: RosterMember) => string
			/** 每行右侧可点操作文案，例如「提醒」「撤回」；空串则退回 stateText */
			actionOf?: (member: RosterMember) => string
			/** 操作文案是否置灰（已提醒过等） */
			actionDoneOf?: (member: RosterMember) => boolean
			note?: string
			emptyText?: string
			footerText?: string
			/** 页脚按钮没有可做的事（都催过了 / 全员已完成）时置灰并拦截点击 */
			footerIdle?: boolean
			altText?: string
			accent?: string
			zIndex?: number
		}>(),
		{
			subtitle: '',
			metaText: '',
			note: '',
			emptyText: '暂无成员',
			footerText: '',
			footerIdle: false,
			altText: '',
			subOf: undefined,
			actionOf: undefined,
			actionDoneOf: undefined,
			accent: '#12B7F5',
			zIndex: 12110,
		}
	)

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'tab-change', key: string): void
		(e: 'footer'): void
		(e: 'alt'): void
		(e: 'member-action', member: RosterMember): void
		(e: 'row-tap', member: RosterMember): void
	}>()

	/** 主色转成 12% 透明底，避免依赖 color-mix */
	const tint = computed(() => {
		const hex = props.accent.replace('#', '')
		const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
		const r = parseInt(full.slice(0, 2), 16) || 0
		const g = parseInt(full.slice(2, 4), 16) || 0
		const b = parseInt(full.slice(4, 6), 16) || 0
		return `rgba(${r}, ${g}, ${b}, 0.12)`
	})
	const accentStyle = computed(() => ({ '--roster-accent': props.accent, '--roster-tint': tint.value }))
</script>

<template>
	<view v-if="visible" class="roster-mask" :style="{ zIndex }" @tap="emit('close')">
		<view class="roster-sheet" :style="accentStyle" @tap.stop>
			<view class="roster-head">
				<text class="roster-title">{{ title }}</text>
				<text class="roster-close" @tap="emit('close')">关闭</text>
			</view>
			<text v-if="subtitle" class="roster-sub">{{ subtitle }}</text>
			<text v-if="metaText" class="roster-meta">{{ metaText }}</text>
			<slot name="header" />

			<view v-if="tabs.length" class="roster-tabs">
				<view
					v-for="tab in tabs"
					:key="tab.key"
					class="roster-tab"
					:class="{ 'roster-tab--on': activeTab === tab.key }"
					@tap="emit('tab-change', tab.key)"
				>
					<text class="roster-tab__text">{{ tab.label }}</text>
				</view>
			</view>

			<!-- 说明文字贴在筛选区下面：长名单（签到 37 行）里它落在滚动区尾部就永远看不见 -->
			<text v-if="note" class="roster-note">{{ note }}</text>

			<scroll-view scroll-y class="roster-list">
				<view v-for="member in members" :key="member.id" class="roster-row" @tap="emit('row-tap', member)">
					<qq-avatar :name="member.name" :from="member.avatarFrom" :to="member.avatarTo" :size="30" />
					<view class="roster-info">
						<text class="roster-user">{{ member.name }}</text>
						<text v-if="subOf ? subOf(member) : member.id === 'me'" class="roster-hint">{{
							subOf ? subOf(member) : '我'
						}}</text>
					</view>
					<text
						v-if="actionOf && actionOf(member)"
						class="roster-act"
						:class="{ 'roster-act--done': actionDoneOf ? actionDoneOf(member) : false }"
						@tap.stop="emit('member-action', member)"
						>{{ actionOf(member) }}</text
					>
					<text v-else class="roster-state">{{ stateText }}</text>
				</view>
				<view v-if="!members.length" class="roster-empty">
					<text class="roster-empty__text">{{ emptyText }}</text>
				</view>
			</scroll-view>

			<view v-if="footerText" class="roster-foot">
				<view v-if="altText" class="roster-alt" @tap="emit('alt')">
					<text class="roster-alt__text">{{ altText }}</text>
				</view>
				<view
					class="roster-btn"
					:class="{ 'roster-btn--idle': footerIdle }"
					@tap="footerIdle ? null : emit('footer')"
				>
					<text class="roster-btn__text">{{ footerText }}</text>
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.roster-mask {
		position: fixed;
		left: 50%;
		top: 0;
		bottom: 0;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		max-width: 430px;
		transform: translateX(-50%);
		background-color: rgba(0, 0, 0, 0.42);
	}

	.roster-sheet {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-height: 74vh;
		overflow: hidden;
		box-sizing: border-box;
		padding: 16px 16px calc(14px + env(safe-area-inset-bottom));
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.roster-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.roster-title {
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.roster-close {
		font-size: 12px;
		color: var(--qq-text-3);
	}

	.roster-sub {
		margin-top: 4px;
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.roster-meta {
		margin-top: 2px;
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.roster-tabs {
		display: flex;
		gap: 8px;
		margin-top: 12px;
	}

	.roster-tab {
		padding: 5px 12px;
		border-radius: 13px;
		background-color: var(--qq-card-2);
	}

	.roster-tab--on {
		background-color: var(--roster-tint);
	}

	.roster-tab__text {
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.roster-tab--on .roster-tab__text {
		font-weight: 600;
		color: var(--roster-accent);
	}

	.roster-list {
		flex: 1;
		height: 0;
		min-height: 80px;
		margin-top: 8px;
		overflow: hidden;
	}

	.roster-row {
		display: flex;
		align-items: center;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.roster-row:last-child {
		border-bottom: none;
	}

	.roster-info {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		margin-left: 10px;
		min-width: 0;
	}

	.roster-user {
		font-size: 13px;
		color: var(--qq-text);
	}

	.roster-hint {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.roster-act {
		flex-shrink: 0;
		padding: 3px 9px;
		border-radius: 10px;
		background-color: var(--roster-tint);
		font-size: 10px;
		font-weight: 600;
		color: var(--roster-accent);
	}

	.roster-act--done {
		background-color: var(--qq-card-2);
		font-weight: 400;
		color: var(--qq-text-4);
	}

	.roster-state {
		flex-shrink: 0;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.roster-empty {
		padding: 26px 0;
		text-align: center;
	}

	.roster-empty__text {
		font-size: 11px;
		color: var(--qq-text-4);
	}

	.roster-note {
		display: block;
		margin-top: 8px;
		padding: 0;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}

	.roster-foot {
		flex: none;
		margin-top: 10px;
	}

	.roster-alt {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 26px;
		margin-bottom: 6px;
	}

	.roster-alt__text {
		font-size: 12px;
		color: var(--roster-accent);
	}

	.roster-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 40px;
		border-radius: 20px;
		background-color: var(--roster-tint);
	}

	.roster-btn__text {
		font-size: 13px;
		font-weight: 600;
		color: var(--roster-accent);
	}

	/* 没有可做的事：灰底灰字，点了也不发事件，免得弹一句“都催过了”像是报错 */
	.roster-btn--idle {
		background-color: var(--qq-card-2);
		border: 1px solid var(--qq-line);

		.roster-btn__text {
			color: var(--qq-text-3);
		}
	}

	/* 深色里面板底和卡片底几乎同色，靠一层更亮的底把按钮轮廓留住 */
	html.qq-dark .roster-btn--idle {
		background-color: rgba(255, 255, 255, 0.08);
		border-color: rgba(255, 255, 255, 0.14);
	}
</style>
