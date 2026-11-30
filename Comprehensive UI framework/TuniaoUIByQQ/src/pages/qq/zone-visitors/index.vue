<script lang="ts" setup>
	import { findUser, todayVisitorCount, zoneVisitorGroups, zoneVisitorTotal } from '@/qq/store'
	import { goZone } from '@/qq/router'
	import type { QQZoneVisitor } from '@/qq/types'

	function onVisit(visitor: QQZoneVisitor) {
		goZone(visitor.userId)
	}
</script>

<template>
	<view class="qq-page visitors-page">
		<view class="visitors-hero">
			<qq-navbar bg="transparent" color="tn-white" :border="false" title="空间访客" />

			<view class="visitors-hero__main">
				<view class="visitors-hero__today">
					<text class="visitors-hero__label">今日访客</text>
					<view class="visitors-hero__count">
						<text class="visitors-hero__value">{{ todayVisitorCount }}</text>
						<text class="visitors-hero__unit">人</text>
					</view>
				</view>
				<view class="visitors-hero__total">
					<text class="visitors-hero__total-label">总访客</text>
					<text class="visitors-hero__total-value">{{ zoneVisitorTotal }}</text>
				</view>
			</view>

			<view class="visitors-hero__tip">
				<tn-icon name="lock" size="12px" color="tn-white" />
				<text>仅自己可见 · 访客记录保留 7 天</text>
			</view>
		</view>

		<view class="visitors-card">
			<view v-for="group in zoneVisitorGroups" :key="group.day" class="visitor-group">
				<view class="visitor-group__head">
					<text class="visitor-group__day">{{ group.day }}</text>
					<text class="visitor-group__count">{{ group.list.length }} 位</text>
				</view>

				<view
					v-for="visitor in group.list"
					:key="visitor.id"
					class="visitor-row"
					@tap="onVisit(visitor)"
				>
					<qq-avatar
						:name="findUser(visitor.userId).name"
						:from="findUser(visitor.userId).avatarFrom"
						:to="findUser(visitor.userId).avatarTo"
						:online="findUser(visitor.userId).online"
						:size="42"
					/>
					<view class="visitor-row__info">
						<view class="visitor-row__name-line">
							<text class="visitor-row__name">{{ findUser(visitor.userId).name }}</text>
							<text v-if="findUser(visitor.userId).vip" class="visitor-row__vip">SVIP</text>
						</view>
						<view class="visitor-row__source">
							<tn-icon name="iphone" size="11px" color="tn-grey" />
							<text>{{ visitor.source }}</text>
						</view>
					</view>
					<text class="visitor-row__time">{{ visitor.time }}</text>
					<tn-icon name="right" size="15px" color="tn-grey" />
				</view>
			</view>
		</view>

		<view class="visitors-footer">
			访客数据为本地演示，点击任意访客可进入 TA 的 QQ 空间
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.visitors-page {
		min-height: 100vh;
		padding-bottom: 24px;
		background-color: var(--qq-bg);
	}

	.visitors-hero {
		position: relative;
		padding-bottom: 22px;
		overflow: hidden;
		background: linear-gradient(160deg, #3ea8ff 0%, #16b8ef 55%, #0a86c7 100%);
		border-bottom-left-radius: 18px;
		border-bottom-right-radius: 18px;
	}

	.visitors-hero::after {
		content: '';
		position: absolute;
		right: -62px;
		top: -64px;
		width: 210px;
		height: 210px;
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
	}

	.visitors-hero :deep(.qq-navbar) {
		position: relative;
		z-index: 3;
	}

	.visitors-hero__main {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		padding: 10px 20px 0;
	}

	.visitors-hero__today {
		display: flex;
		flex-direction: column;
	}

	.visitors-hero__label {
		font-size: 11.5px;
		color: rgba(255, 255, 255, 0.75);
		letter-spacing: 0.5px;
	}

	.visitors-hero__count {
		display: flex;
		align-items: baseline;
		margin-top: 2px;
	}

	.visitors-hero__value {
		font-size: 40px;
		font-weight: 700;
		color: #ffffff;
		line-height: 1;
		letter-spacing: -1px;
	}

	.visitors-hero__unit {
		margin-left: 3px;
		font-size: 12px;
		color: rgba(255, 255, 255, 0.8);
	}

	.visitors-hero__total {
		display: flex;
		align-items: baseline;
		gap: 4px;
		padding: 5px 10px;
		border-radius: 11px;
		background-color: rgba(255, 255, 255, 0.16);
		border: 1px solid rgba(255, 255, 255, 0.2);
	}

	.visitors-hero__total-label {
		font-size: 10px;
		color: rgba(255, 255, 255, 0.72);
	}

	.visitors-hero__total-value {
		font-size: 15px;
		font-weight: 700;
		color: #ffffff;
	}

	.visitors-hero__tip {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 14px 20px 0;
		font-size: 10.5px;
		color: rgba(255, 255, 255, 0.75);
	}

	.visitors-card {
		margin: 12px;
		padding: 2px 14px 6px;
		background-color: var(--qq-card);
		border-radius: 14px;
	}

	.visitor-group {
		padding-top: 10px;
	}

	.visitor-group__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 2px 2px 6px;
	}

	.visitor-group__day {
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text-2);
	}

	.visitor-group__count {
		font-size: 10px;
		color: var(--qq-text-4);
	}

	.visitor-row {
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 9px 0;
		border-top: 1px solid var(--qq-line);
	}

	.visitor-group__head + .visitor-row {
		border-top: none;
	}

	.visitor-row__info {
		flex: 1;
		min-width: 0;
	}

	.visitor-row__name-line {
		display: flex;
		align-items: center;
		gap: 5px;
	}

	.visitor-row__name {
		font-size: 14px;
		font-weight: 500;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.visitor-row__vip {
		padding: 1px 4px;
		border-radius: 3px;
		background: linear-gradient(135deg, #ffe2a1, #f0bb4d);
		color: #4a3410;
		font-size: 8px;
		font-weight: 700;
	}

	.visitor-row__source {
		display: flex;
		align-items: center;
		gap: 3px;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.visitor-row__time {
		flex-shrink: 0;
		font-size: 10.5px;
		color: var(--qq-text-4);
	}

	.visitors-footer {
		padding: 6px 20px 12px;
		text-align: center;
		font-size: 10px;
		line-height: 1.6;
		color: var(--qq-text-4);
	}
</style>
