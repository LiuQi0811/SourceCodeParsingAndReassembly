<script lang="ts" setup>
	import { computed } from 'vue'
	import { nudgeCooldownLeft, type RemindKind } from '@/qq/store'
	import { useRemindTick } from '@/qq/use-remind-tick'
	/** 催办明细：谁被催过、几点催的，「我负责的事」和群信息页共用这一张面板 */
	interface NudgeEntry {
		id: string
		name: string
		at: string
		/** 还在 10 分钟冷却里时剩几分钟；不传或 0 就不显示 */
		cooling?: number
		/** 这个人累计被催过几次：大于 1 才在名字后面点一下 */
		times?: number
	}

	const props = defineProps<{
		/** 副标题，一般是「待办 · 事项名」 */
		sub: string
		entries: NudgeEntry[]
		/** 给了就出底部按钮：还没催完时报「还有 N 人没催」，催完置灰 */
		actText?: string
		actDone?: boolean
		/** 按钮跟行的压力档走：超时红、今天橙 */
		late?: boolean
		/**
		 * 这件事的活动类型：面板开着的时候按这张冷却表实时重算，
		 * 「10 分钟后可再催」会自己走到 0 并消失，不用关掉重开
		 */
		cool?: { convId: string; kind: RemindKind; itemId?: string }
	}>()

	/** 面板一般只开几百秒，15 秒一滴够用了 */
	const tick = useRemindTick(15 * 1000)

	/** 页面传进来的 cooling 只是开面板那一刻的快照，这里按 tick 重算成活的 */
	const rows = computed(() => {
		void tick.value
		const cool = props.cool
		return props.entries.map((entry) => ({
			...entry,
			cooling: cool ? nudgeCooldownLeft(cool.convId, cool.kind, cool.itemId, entry.id) : entry.cooling || 0,
		}))
	})

	/** 名单里最多被催过几轮：标题和行尾胶囊说同一个数 */
	const maxTimes = computed(() => rows.value.reduce((n, entry) => Math.max(n, entry.times || 1), 1))

	/** 标题跟行尾同一套说法：只有一个人时不写「1 人」，催过两轮以上就说「已催 2 次」 */
	const headTitle = computed(() => {
		if (rows.value.length === 1) {
			return maxTimes.value > 1 ? `已催 ${maxTimes.value} 次` : '已提醒 1 人'
		}
		return `已催 ${rows.value.length} 人${maxTimes.value > 1 ? ` · ${maxTimes.value} 轮` : ''}`
	})

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'act'): void
	}>()
</script>

<template>
	<view class="nudge-mask" @tap="emit('close')">
		<view class="nudge-sheet" @tap.stop>
			<view class="nudge-sheet__head">
				<text class="nudge-sheet__title">{{ headTitle }}</text>
				<text class="nudge-sheet__sub">{{ props.sub }}</text>
			</view>
			<scroll-view scroll-y class="nudge-sheet__body">
				<view v-for="entry in rows" :key="entry.id" class="nudge-sheet__row">
					<text class="nudge-sheet__name">{{ entry.name }}</text>
					<text v-if="entry.times && entry.times > 1" class="nudge-sheet__times">第 {{ entry.times }} 轮</text>
					<text v-if="entry.cooling" class="nudge-sheet__cool">· {{ entry.cooling }} 分钟后可再催</text>
					<text class="nudge-sheet__at">{{ entry.at }}</text>
				</view>
			</scroll-view>
			<view
				v-if="props.actText"
				class="nudge-sheet__act"
				:class="{ 'nudge-sheet__act--late': props.late, 'nudge-sheet__act--done': props.actDone }"
				@tap="emit('act')"
			>
				<text class="nudge-sheet__act-text">{{ props.actText }}</text>
			</view>
			<text class="nudge-sheet__tip">10 分钟内不会重复 @ 同一个人</text>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.nudge-mask {
		position: fixed;
		inset: 0;
		/* 名单面板（qq-roster-sheet）的 z-index 是 12110，台账得压在上面：
           签到 / 待办 / 公告三处都是从名单里点「已催 N 人」进来的，层级低了会被名单整个盖住 */
		z-index: 12120;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.4);
	}

	.nudge-sheet {
		width: 430px;
		max-width: 100%;
		max-height: 60vh;
		padding: 14px 14px 8px;
		border-radius: 16px 16px 0 0;
		background-color: var(--qq-card);
	}

	.nudge-sheet__head {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--qq-line);
	}

	.nudge-sheet__title {
		font-size: 14px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.nudge-sheet__sub {
		font-size: 10.5px;
		color: var(--qq-text-3);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.nudge-sheet__body {
		max-height: 38vh;
	}

	.nudge-sheet__row {
		display: flex;
		align-items: center;
		height: 38px;
		border-bottom: 1px solid var(--qq-line);
	}

	.nudge-sheet__name {
		font-size: 12.5px;
		color: var(--qq-text);
	}

	.nudge-sheet__times {
		margin-left: 6px;
		font-size: 9.5px;
		line-height: 14px;
		color: #ff8d1a;
	}

	.nudge-sheet__cool {
		margin-left: 6px;
		padding: 1px 5px;
		border-radius: 7px;
		background-color: rgba(18, 183, 245, 0.1);
		font-size: 9.5px;
		line-height: 14px;
		color: #12b7f5;
	}

	.nudge-sheet__at {
		margin-left: auto;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.nudge-sheet__act {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 36px;
		margin-top: 10px;
		border-radius: 18px;
		background-color: rgba(255, 141, 26, 0.14);
	}

	.nudge-sheet__act--late {
		background-color: rgba(250, 81, 81, 0.14);
	}

	.nudge-sheet__act-text {
		font-size: 12.5px;
		font-weight: 600;
		color: #ff8d1a;
	}

	.nudge-sheet__act--late .nudge-sheet__act-text {
		color: #fa5151;
	}

	.nudge-sheet__act--done {
		background-color: var(--qq-card-2);
	}

	.nudge-sheet__act--done .nudge-sheet__act-text {
		color: var(--qq-text-3);
	}

	.nudge-sheet__tip {
		display: block;
		padding: 8px 0 4px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}
</style>
