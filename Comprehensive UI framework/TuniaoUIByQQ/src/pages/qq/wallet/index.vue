<script lang="ts" setup>
	import { computed, ref } from 'vue'
	import { onLoad } from '@dcloudio/uni-app'
	import { qqStore, rechargeWallet, withdrawWallet } from '@/qq/store'
	import type { QQWalletBill, QQWalletBillType } from '@/qq/types'

	const statusBarHeight = ref(0)
	onLoad(() => {
		try {
			statusBarHeight.value = uni.getSystemInfoSync().statusBarHeight || 0
		} catch (e) {
			statusBarHeight.value = 0
		}
	})
	const topPad = computed(() => (statusBarHeight.value ? `${statusBarHeight.value}px` : '8px'))

	const hideAmount = ref(false)
	const filter = ref<'all' | 'income' | 'expense'>('all')
	const filterOptions = [
		{ key: 'all', label: '全部' },
		{ key: 'income', label: '收入' },
		{ key: 'expense', label: '支出' },
	] as const

	const balanceText = computed(() =>
		hideAmount.value
			? '••••••'
			: qqStore.wallet.balance.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	)
	const monthIncome = computed(() =>
		qqStore.wallet.bills
			.filter((bill) => bill.direction === 'income')
			.reduce((sum, bill) => sum + bill.amount, 0)
	)
	const monthExpense = computed(() =>
		qqStore.wallet.bills
			.filter((bill) => bill.direction === 'expense')
			.reduce((sum, bill) => sum + bill.amount, 0)
	)
	const filteredBills = computed(() =>
		qqStore.wallet.bills.filter((bill) => (filter.value === 'all' ? true : bill.direction === filter.value))
	)
	const billGroups = computed(() => {
		const groups: { day: string; bills: QQWalletBill[] }[] = []
		filteredBills.value.forEach((bill) => {
			let group = groups.find((item) => item.day === bill.day)
			if (!group) {
				group = { day: bill.day, bills: [] }
				groups.push(group)
			}
			group.bills.push(bill)
		})
		return groups
	})

	interface BillMeta {
		icon: string
		color: string
		background: string
		label: string
	}
	const typeMeta: Record<QQWalletBillType, BillMeta> = {
		redpacket: { icon: 'lucky-money', color: '#F5576C', background: '#FFF0F3', label: '红包' },
		transfer: { icon: 'transfer-circle', color: '#FF9F1C', background: '#FFF7E8', label: '转账' },
		payment: { icon: 'cardbag', color: '#4776E6', background: '#EEF4FF', label: '消费' },
		recharge: { icon: 'add-circle', color: '#32C48D', background: '#EAFBF3', label: '充值' },
		withdraw: { icon: 'cardbag', color: '#8E54E9', background: '#F4EFFF', label: '提现' },
		bonus: { icon: 'star', color: '#F6A623', background: '#FFF9EA', label: '奖励' },
		refund: { icon: 'notice', color: '#12B7F5', background: '#EAF9FF', label: '退款' },
	}
	function metaOf(type: QQWalletBillType) {
		return typeMeta[type] || typeMeta.payment
	}
	function amountText(bill: QQWalletBill) {
		return `${bill.direction === 'income' ? '+' : '-'}¥${bill.amount.toFixed(2)}`
	}

	/* 充值 */
	const rechargeOpen = ref(false)
	const rechargeAmount = ref('100')
	const rechargePresets = [50, 100, 200, 500]
	function openRecharge() {
		rechargeAmount.value = '100'
		rechargeOpen.value = true
	}
	function selectRecharge(value: number) {
		rechargeAmount.value = String(value)
	}
	function confirmRecharge() {
		const amount = Number(rechargeAmount.value)
		if (!Number.isFinite(amount) || amount <= 0) {
			uni.showToast({ title: '请输入正确的充值金额', icon: 'none' })
			return
		}
		if (!rechargeWallet(amount)) {
			uni.showToast({ title: '充值失败，请稍后再试', icon: 'none' })
			return
		}
		rechargeOpen.value = false
		uni.showToast({ title: `充值成功 +¥${amount.toFixed(2)}`, icon: 'none' })
	}

	/* 提现 */
	const withdrawOpen = ref(false)
	const withdrawAmount = ref('50')
	function openWithdraw() {
		withdrawAmount.value = qqStore.wallet.balance > 0 ? qqStore.wallet.balance.toFixed(2) : '0.00'
		withdrawOpen.value = true
	}
	function withdrawAll() {
		withdrawAmount.value = qqStore.wallet.balance.toFixed(2)
	}
	function confirmWithdraw() {
		const amount = Number(withdrawAmount.value)
		if (!Number.isFinite(amount) || amount <= 0) {
			uni.showToast({ title: '请输入正确的提现金额', icon: 'none' })
			return
		}
		if (amount > qqStore.wallet.balance) {
			uni.showToast({ title: '提现金额超过零钱余额', icon: 'none' })
			return
		}
		if (!withdrawWallet(amount)) {
			uni.showToast({ title: '提现失败，请稍后再试', icon: 'none' })
			return
		}
		withdrawOpen.value = false
		uni.showToast({ title: `已提现 ¥${amount.toFixed(2)}`, icon: 'none' })
	}

	/* 收付款码 */
	const payCodeOpen = ref(false)
	const payCodeTab = ref<'pay' | 'receive'>('pay')
	const qrCells = computed(() => {
		const cells: { active: boolean }[] = []
		const isFinder = (row: number, col: number) => {
			const origins = [
				[0, 0],
				[0, 10],
				[10, 0],
			]
			return origins.some(([or, oc]) => {
				if (row < or || row >= or + 5 || col < oc || col >= oc + 5) return false
				const rr = row - or
				const cc = col - oc
				return rr === 0 || rr === 4 || cc === 0 || cc === 4 || (rr === 2 && cc === 2)
			})
		}
		for (let row = 0; row < 15; row += 1) {
			for (let col = 0; col < 15; col += 1) {
				const hash = (row * 37 + col * 17 + row * col * 3) % 11
				cells.push({ active: isFinder(row, col) || hash < 5 })
			}
		}
		return cells
	})
	function openPayCode() {
		payCodeTab.value = 'pay'
		payCodeOpen.value = true
	}
	function savePayCode() {
		uni.showToast({ title: '演示：已保存收款码', icon: 'none' })
	}

	/* 账单详情 */
	const selectedBill = ref<QQWalletBill | null>(null)
	function openBill(bill: QQWalletBill) {
		selectedBill.value = bill
	}
	function closeBill() {
		selectedBill.value = null
	}
	function copySerial() {
		if (!selectedBill.value) return
		uni.setClipboardData({ data: selectedBill.value.serial })
	}

	function onHelp() {
		uni.showToast({ title: 'QQ 钱包为本地演示，不产生真实资金', icon: 'none' })
	}
	function onAsset(name: string) {
		uni.showToast({ title: `演示：查看${name}`, icon: 'none' })
	}
</script>

<template>
	<view class="qq-page wallet-page">
		<!-- 余额头图 -->
		<view class="wallet-hero">
			<view class="wallet-hero__orb wallet-hero__orb--one" />
			<view class="wallet-hero__orb wallet-hero__orb--two" />
			<view class="wallet-hero__rings" />

			<qq-navbar title="QQ钱包" bg="transparent" color="#FFFFFF" :border="false">
				<template #right>
					<view class="wallet-hero__more" @tap="onHelp">
						<tn-icon name="more-horizontal" size="19px" color="#FFFFFF" />
					</view>
				</template>
			</qq-navbar>

			<view class="wallet-hero__balance">
				<view class="wallet-hero__label">
					<text>零钱余额（元）</text>
					<view class="wallet-hero__eye" @tap="hideAmount = !hideAmount">
						<tn-icon :name="hideAmount ? 'eye' : 'eye-fill'" size="16px" color="rgba(255,255,255,0.78)" />
					</view>
				</view>
				<view class="wallet-hero__amount">
					<text class="wallet-hero__currency">¥</text>
					<text class="wallet-hero__number">{{ balanceText }}</text>
				</view>
				<view class="wallet-hero__hint">
					<text>零钱通昨日收益 +¥0.32</text>
					<text class="wallet-hero__safe">安全保障</text>
				</view>
			</view>

			<view class="wallet-actions">
				<view class="wallet-action" @tap="openRecharge">
					<view class="wallet-action__icon"><tn-icon name="add" size="20px" color="#0E9D6C" /></view>
					<text>充值</text>
				</view>
				<view class="wallet-action" @tap="openWithdraw">
					<view class="wallet-action__icon"><tn-icon name="transfer-circle" size="20px" color="#0E9D6C" /></view>
					<text>提现</text>
				</view>
				<view class="wallet-action" @tap="openPayCode">
					<view class="wallet-action__icon"><tn-icon name="qr-code" size="20px" color="#0E9D6C" /></view>
					<text>收付款</text>
				</view>
				<view class="wallet-action" @tap="filter = 'all'">
					<view class="wallet-action__icon"><tn-icon name="cardbag" size="20px" color="#0E9D6C" /></view>
					<text>账单</text>
				</view>
			</view>
		</view>

		<!-- 资产卡 -->
		<view class="wallet-assets">
			<view class="wallet-asset" @tap="onAsset('银行卡')">
				<view class="wallet-asset__icon wallet-asset__icon--bank">
					<tn-icon name="cardbag" size="20px" color="#4776E6" />
				</view>
				<view class="wallet-asset__text">
					<text class="wallet-asset__title">银行卡</text>
					<text class="wallet-asset__desc">招商银行（8888）</text>
				</view>
				<tn-icon name="right" size="13px" color="var(--qq-text-4)" />
			</view>
			<view class="wallet-asset" @tap="onAsset('零钱通')">
				<view class="wallet-asset__icon wallet-asset__icon--fund">
					<tn-icon name="light-fill" size="20px" color="#F6A623" />
				</view>
				<view class="wallet-asset__text">
					<text class="wallet-asset__title">零钱通</text>
					<text class="wallet-asset__desc">¥1,208.36 · 随取随用</text>
				</view>
				<tn-icon name="right" size="13px" color="var(--qq-text-4)" />
			</view>
		</view>

		<!-- 本月收支 -->
		<view class="wallet-summary">
			<view class="wallet-summary__top">
				<text class="wallet-summary__title">本月收支</text>
				<text class="wallet-summary__tag">2026 年 11 月</text>
			</view>
			<view class="wallet-summary__row">
				<view class="wallet-summary__item">
					<text class="wallet-summary__value wallet-summary__value--in">+¥{{ monthIncome.toFixed(2) }}</text>
					<text class="wallet-summary__label">收入</text>
				</view>
				<view class="wallet-summary__item">
					<text class="wallet-summary__value">-¥{{ monthExpense.toFixed(2) }}</text>
					<text class="wallet-summary__label">支出</text>
				</view>
				<view class="wallet-summary__item">
					<text class="wallet-summary__value">{{ qqStore.wallet.bills.length }}</text>
					<text class="wallet-summary__label">笔账单</text>
				</view>
			</view>
		</view>

		<!-- 账单列表 -->
		<view class="wallet-bills">
			<view class="wallet-bills__head">
				<text class="wallet-bills__title">账单明细</text>
				<view class="wallet-filters">
					<view
						v-for="item in filterOptions"
						:key="item.key"
						class="wallet-filter"
						:class="{ 'wallet-filter--active': filter === item.key }"
						@tap="filter = item.key"
					>
						{{ item.label }}
					</view>
				</view>
			</view>

			<view v-for="group in billGroups" :key="group.day" class="wallet-day">
				<text class="wallet-day__label">{{ group.day }}</text>
				<view class="wallet-day__list">
					<view v-for="bill in group.bills" :key="bill.id" class="wallet-bill" @tap="openBill(bill)">
						<view
							class="wallet-bill__icon"
							:style="{ backgroundColor: metaOf(bill.type).background }"
						>
							<tn-icon :name="metaOf(bill.type).icon" size="19px" :color="metaOf(bill.type).color" />
						</view>
						<view class="wallet-bill__info">
							<text class="wallet-bill__title">{{ bill.title }}</text>
							<text class="wallet-bill__meta">{{ bill.time }} · {{ metaOf(bill.type).label }}</text>
						</view>
						<text
							class="wallet-bill__amount"
							:class="{ 'wallet-bill__amount--in': bill.direction === 'income' }"
						>
							{{ amountText(bill) }}
						</text>
					</view>
				</view>
			</view>

			<view v-if="!filteredBills.length" class="wallet-empty">
				<tn-icon name="cardbag" size="34px" color="var(--qq-text-4)" />
				<text>暂时没有{{ filter === 'all' ? '' : filter === 'income' ? '收入' : '支出' }}账单</text>
			</view>

			<view class="wallet-footer">
				<tn-icon name="safe" size="12px" color="var(--qq-text-3)" />
				<text>账单为本地演示数据，不产生真实资金</text>
			</view>
		</view>

		<!-- 充值面板 -->
		<view v-if="rechargeOpen" class="wallet-mask" @tap="rechargeOpen = false">
			<view class="wallet-sheet" @tap.stop>
				<view class="wallet-sheet__grip" />
				<view class="wallet-sheet__head">
					<text class="wallet-sheet__title">充值到零钱</text>
					<view class="wallet-sheet__close" @tap="rechargeOpen = false">
						<tn-icon name="close" size="16px" color="var(--qq-text-2)" />
					</view>
				</view>
				<view class="wallet-sheet__balance">当前余额 ¥{{ qqStore.wallet.balance.toFixed(2) }}</view>

				<view class="wallet-amount-box">
					<text class="wallet-amount-box__currency">¥</text>
					<input
						v-model="rechargeAmount"
						class="wallet-amount-box__input"
						type="digit"
						placeholder="请输入充值金额"
						placeholder-class="wallet-amount-box__placeholder"
					/>
				</view>

				<view class="wallet-presets">
					<view
						v-for="value in rechargePresets"
						:key="value"
						class="wallet-preset"
						:class="{ 'wallet-preset--active': rechargeAmount === String(value) }"
						@tap="selectRecharge(value)"
					>
						¥{{ value }}
					</view>
				</view>

				<view class="wallet-method">
					<view class="wallet-method__left">
						<view class="wallet-method__icon"><tn-icon name="cardbag" size="18px" color="#32C48D" /></view>
						<view>
							<text class="wallet-method__title">微信支付</text>
							<text class="wallet-method__desc">演示支付通道，不会真实扣款</text>
						</view>
					</view>
					<tn-icon name="success-circle-fill" size="18px" color="#32C48D" />
				</view>

				<view class="wallet-sheet__button" @tap="confirmRecharge">确认充值</view>
				<text class="wallet-sheet__tip">充值金额实时进入零钱并写入账单</text>
			</view>
		</view>

		<!-- 提现面板 -->
		<view v-if="withdrawOpen" class="wallet-mask" @tap="withdrawOpen = false">
			<view class="wallet-sheet" @tap.stop>
				<view class="wallet-sheet__grip" />
				<view class="wallet-sheet__head">
					<text class="wallet-sheet__title">提现到银行卡</text>
					<view class="wallet-sheet__close" @tap="withdrawOpen = false">
						<tn-icon name="close" size="16px" color="var(--qq-text-2)" />
					</view>
				</view>
				<view class="wallet-sheet__balance">可提现余额 ¥{{ qqStore.wallet.balance.toFixed(2) }}</view>

				<view class="wallet-amount-box">
					<text class="wallet-amount-box__currency">¥</text>
					<input
						v-model="withdrawAmount"
						class="wallet-amount-box__input"
						type="digit"
						placeholder="请输入提现金额"
						placeholder-class="wallet-amount-box__placeholder"
					/>
					<text class="wallet-amount-box__all" @tap="withdrawAll">全部</text>
				</view>

				<view class="wallet-method">
					<view class="wallet-method__left">
						<view class="wallet-method__icon wallet-method__icon--bank">
							<tn-icon name="cardbag" size="18px" color="#4776E6" />
						</view>
						<view>
							<text class="wallet-method__title">招商银行储蓄卡</text>
							<text class="wallet-method__desc">尾号 8888 · 预计 2 小时内到账</text>
						</view>
					</view>
					<tn-icon name="success-circle-fill" size="18px" color="#32C48D" />
				</view>

				<view class="wallet-sheet__button" @tap="confirmWithdraw">确认提现</view>
				<text class="wallet-sheet__tip">提现会从零钱扣除并生成一条支出账单</text>
			</view>
		</view>

		<!-- 收付款面板 -->
		<view v-if="payCodeOpen" class="wallet-mask" @tap="payCodeOpen = false">
			<view class="paycode-sheet" @tap.stop>
				<view class="wallet-sheet__grip" />
				<view class="paycode-tabs">
					<view
						class="paycode-tab"
						:class="{ 'paycode-tab--active': payCodeTab === 'pay' }"
						@tap="payCodeTab = 'pay'"
					>
						向商家付款
					</view>
					<view
						class="paycode-tab"
						:class="{ 'paycode-tab--active': payCodeTab === 'receive' }"
						@tap="payCodeTab = 'receive'"
					>
						收款
					</view>
				</view>

				<text class="paycode-title">{{ payCodeTab === 'pay' ? '向商家展示付款码' : '我的收款码' }}</text>
				<text class="paycode-desc">
					{{ payCodeTab === 'pay' ? '演示二维码，不会发起真实扣款' : '扫一扫即可向我付款（演示）' }}
				</text>

				<view class="paycode-box">
					<view class="paycode-grid">
						<view
							v-for="(cell, index) in qrCells"
							:key="index"
							class="paycode-cell"
							:class="{ 'paycode-cell--on': cell.active }"
						/>
					</view>
					<view class="paycode-logo">Q</view>
				</view>

				<view class="paycode-balance">
					<text>零钱余额</text>
					<text class="paycode-balance__value">¥{{ qqStore.wallet.balance.toFixed(2) }}</text>
				</view>
				<view class="paycode-save" @tap="savePayCode">保存收款码</view>
			</view>
		</view>

		<!-- 账单详情 -->
		<view v-if="selectedBill" class="wallet-mask" @tap="closeBill">
			<view class="bill-detail" @tap.stop>
				<view class="bill-detail__grip" />
				<view class="bill-detail__icon" :style="{ backgroundColor: metaOf(selectedBill.type).background }">
					<tn-icon :name="metaOf(selectedBill.type).icon" size="25px" :color="metaOf(selectedBill.type).color" />
				</view>
				<text class="bill-detail__label">{{ selectedBill.direction === 'income' ? '收入' : '支出' }}</text>
				<text class="bill-detail__amount" :class="{ 'bill-detail__amount--in': selectedBill.direction === 'income' }">
					{{ amountText(selectedBill) }}
				</text>
				<text class="bill-detail__title">{{ selectedBill.title }}</text>
				<text v-if="selectedBill.subtitle" class="bill-detail__subtitle">{{ selectedBill.subtitle }}</text>

				<view class="bill-detail__rows">
					<view class="bill-detail__row">
						<text>交易类型</text>
						<text class="bill-detail__value">{{ metaOf(selectedBill.type).label }}</text>
					</view>
					<view class="bill-detail__row">
						<text>交易时间</text>
						<text class="bill-detail__value">{{ selectedBill.day }} {{ selectedBill.time }}</text>
					</view>
					<view class="bill-detail__row bill-detail__row--serial" @tap="copySerial">
						<text>交易单号</text>
						<text class="bill-detail__value bill-detail__value--serial">{{ selectedBill.serial }}</text>
					</view>
					<view class="bill-detail__row">
						<text>支付方式</text>
						<text class="bill-detail__value">QQ 零钱（演示）</text>
					</view>
				</view>

				<view class="bill-detail__status">
					<tn-icon name="success-circle" size="15px" color="#32C48D" />
					<text>交易成功 · 已记入本月收支</text>
				</view>
				<view class="bill-detail__button" @tap="closeBill">完成</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.wallet-page {
		background-color: var(--qq-bg);
	}

	.wallet-hero {
		position: relative;
		overflow: hidden;
		padding-bottom: 14px;
		background: linear-gradient(150deg, #12c47c 0%, #0e9d6c 45%, #08775a 100%);
		border-radius: 0 0 22px 22px;
	}

	.wallet-hero__orb {
		position: absolute;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.1);
	}

	.wallet-hero__orb--one {
		width: 170px;
		height: 170px;
		right: -60px;
		top: 22px;
	}

	.wallet-hero__orb--two {
		width: 90px;
		height: 90px;
		right: 34px;
		top: 112px;
		background: rgba(255, 215, 120, 0.18);
	}

	.wallet-hero__rings {
		position: absolute;
		right: -30px;
		top: -30px;
		width: 150px;
		height: 150px;
		border: 1px solid rgba(255, 255, 255, 0.18);
		border-radius: 50%;
	}

	.wallet-hero :deep(.qq-navbar) {
		position: relative;
		z-index: 2;
		background-color: transparent !important;
	}

	.wallet-hero__more {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.14);
	}

	.wallet-hero__balance {
		position: relative;
		z-index: 2;
		padding: 6px 20px 0;
	}

	.wallet-hero__label {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		color: rgba(255, 255, 255, 0.78);
	}

	.wallet-hero__eye {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 18px;
	}

	.wallet-hero__amount {
		display: flex;
		align-items: baseline;
		margin-top: 3px;
		color: #ffffff;
	}

	.wallet-hero__currency {
		font-size: 20px;
		font-weight: 500;
		margin-right: 3px;
	}

	.wallet-hero__number {
		font-size: 38px;
		font-weight: 600;
		letter-spacing: 0.5px;
		line-height: 1.2;
	}

	.wallet-hero__hint {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 5px;
		font-size: 11px;
		color: rgba(255, 255, 255, 0.7);
	}

	.wallet-hero__safe {
		padding: 3px 8px;
		border-radius: 8px;
		background: rgba(255, 255, 255, 0.12);
	}

	.wallet-actions {
		position: relative;
		z-index: 2;
		display: flex;
		margin: 16px 16px 0;
		padding: 10px 4px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.13);
		backdrop-filter: blur(8px);
	}

	.wallet-action {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		color: #ffffff;
	}

	.wallet-action__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 11px;
		background: #ffffff;
	}

	.wallet-assets {
		display: flex;
		gap: 10px;
		margin: 12px;
	}

	.wallet-asset {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 11px 12px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.wallet-asset__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background: #eef4ff;
	}

	.wallet-asset__icon--fund {
		background: #fff8e8;
	}

	.wallet-asset__text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.wallet-asset__title {
		font-size: 12px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.wallet-asset__desc {
		font-size: 9px;
		color: var(--qq-text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.wallet-summary {
		margin: 0 12px;
		padding: 13px 14px 12px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.wallet-summary__top {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.wallet-summary__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.wallet-summary__tag {
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.wallet-summary__row {
		display: flex;
		margin-top: 12px;
	}

	.wallet-summary__item {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.wallet-summary__value {
		font-size: 16px;
		font-weight: 600;
		color: #ff7a45;
	}

	.wallet-summary__value--in {
		color: #18a46b;
	}

	.wallet-summary__label {
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.wallet-bills {
		margin: 12px 12px 0;
		padding: 13px 14px 10px;
		border-radius: 13px;
		background-color: var(--qq-card);
	}

	.wallet-bills__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.wallet-bills__title {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.wallet-filters {
		display: flex;
		gap: 4px;
		padding: 2px;
		border-radius: 9px;
		background-color: var(--qq-card-2);
	}

	.wallet-filter {
		padding: 3px 8px;
		border-radius: 7px;
		font-size: 10px;
		color: var(--qq-text-2);
	}

	.wallet-filter--active {
		background-color: var(--qq-card);
		color: var(--qq-text);
		font-weight: 600;
		box-shadow: 0 1px 4px rgba(16, 24, 40, 0.08);
	}

	.wallet-day {
		margin-top: 12px;
	}

	.wallet-day__label {
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.wallet-day__list {
		margin-top: 2px;
	}

	.wallet-bill {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.wallet-bill__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 35px;
		height: 35px;
		border-radius: 11px;
	}

	.wallet-bill__info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.wallet-bill__title {
		font-size: 12px;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.wallet-bill__meta {
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.wallet-bill__amount {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.wallet-bill__amount--in {
		color: #18a46b;
	}

	.wallet-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 30px 0;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.wallet-footer {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		padding: 12px 0 2px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.wallet-mask {
		position: fixed;
		inset: 0;
		z-index: 3000;
		display: flex;
		align-items: flex-end;
		background-color: rgba(12, 18, 20, 0.46);
	}

	.wallet-sheet {
		width: 100%;
		padding: 8px 16px calc(14px + env(safe-area-inset-bottom));
		box-sizing: border-box;
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
	}

	.wallet-sheet__grip,
	.bill-detail__grip {
		width: 34px;
		height: 4px;
		margin: 0 auto 8px;
		border-radius: 2px;
		background-color: var(--qq-line-strong);
		opacity: 0.55;
	}

	.wallet-sheet__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.wallet-sheet__title {
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.wallet-sheet__close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background-color: var(--qq-card-2);
	}

	.wallet-sheet__balance {
		margin-top: 5px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.wallet-amount-box {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 16px;
		padding: 6px 0 8px;
		border-bottom: 2px solid var(--qq-text);
	}

	.wallet-amount-box__currency {
		font-size: 22px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.wallet-amount-box__input {
		flex: 1;
		height: 38px;
		font-size: 32px;
		font-weight: 600;
		color: var(--qq-text);
		background: transparent;
	}

	.wallet-amount-box__placeholder {
		font-size: 20px;
		font-weight: 400;
		color: var(--qq-text-4);
	}

	.wallet-amount-box__all {
		padding: 4px 9px;
		border-radius: 7px;
		font-size: 11px;
		color: #0e9d6c;
		background-color: rgba(14, 157, 108, 0.1);
	}

	.wallet-presets {
		display: flex;
		gap: 8px;
		margin-top: 13px;
	}

	.wallet-preset {
		flex: 1;
		height: 32px;
		line-height: 32px;
		text-align: center;
		border-radius: 9px;
		font-size: 12px;
		color: var(--qq-text-2);
		background-color: var(--qq-card-2);
	}

	.wallet-preset--active {
		color: #0e9d6c;
		font-weight: 600;
		background-color: rgba(14, 157, 108, 0.1);
		box-shadow: inset 0 0 0 1px rgba(14, 157, 108, 0.32);
	}

	.wallet-method {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 15px;
		padding: 10px 11px;
		border-radius: 11px;
		background-color: var(--qq-card-2);
	}

	.wallet-method__left {
		display: flex;
		align-items: center;
		gap: 9px;
	}

	.wallet-method__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 9px;
		background-color: #ffffff;
	}

	.wallet-method__icon--bank {
		background-color: #eef4ff;
	}

	.wallet-method__title {
		display: block;
		font-size: 12px;
		color: var(--qq-text);
	}

	.wallet-method__desc {
		display: block;
		margin-top: 2px;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.wallet-sheet__button {
		height: 43px;
		line-height: 43px;
		margin-top: 18px;
		border-radius: 12px;
		text-align: center;
		font-size: 14px;
		font-weight: 600;
		color: #ffffff;
		background: linear-gradient(135deg, #12c47c, #08775a);
		box-shadow: 0 6px 16px rgba(8, 119, 90, 0.22);
	}

	.wallet-sheet__tip {
		display: block;
		margin-top: 8px;
		text-align: center;
		font-size: 9px;
		color: var(--qq-text-3);
	}

	.paycode-sheet {
		width: 100%;
		padding: 8px 18px calc(16px + env(safe-area-inset-bottom));
		box-sizing: border-box;
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
		text-align: center;
	}

	.paycode-tabs {
		display: flex;
		padding: 3px;
		margin: 0 auto;
		width: 176px;
		border-radius: 10px;
		background-color: var(--qq-card-2);
	}

	.paycode-tab {
		flex: 1;
		padding: 6px 0;
		border-radius: 8px;
		font-size: 11px;
		color: var(--qq-text-2);
	}

	.paycode-tab--active {
		background-color: var(--qq-card);
		color: var(--qq-text);
		font-weight: 600;
		box-shadow: 0 1px 5px rgba(16, 24, 40, 0.08);
	}

	.paycode-title {
		display: block;
		margin-top: 14px;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.paycode-desc {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.paycode-box {
		position: relative;
		width: 190px;
		height: 190px;
		margin: 13px auto 0;
		padding: 12px;
		box-sizing: border-box;
		border-radius: 14px;
		background: #ffffff;
		box-shadow: 0 6px 22px rgba(14, 157, 108, 0.16);
	}

	.paycode-grid {
		width: 100%;
		height: 100%;
		display: grid;
		grid-template-columns: repeat(15, 1fr);
	}

	.paycode-cell {
		background: #ffffff;
	}

	.paycode-cell--on {
		background: #111820;
		border-radius: 0.5px;
	}

	.paycode-logo {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 34px;
		height: 34px;
		margin: -17px 0 0 -17px;
		border-radius: 9px;
		background: linear-gradient(135deg, #12c47c, #08775a);
		box-shadow: 0 0 0 4px #ffffff;
		color: #ffffff;
		font-size: 18px;
		font-weight: 700;
		line-height: 34px;
		text-align: center;
	}

	.paycode-balance {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		margin-top: 13px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.paycode-balance__value {
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.paycode-save {
		height: 41px;
		line-height: 41px;
		margin-top: 15px;
		border-radius: 11px;
		font-size: 13px;
		color: #0e9d6c;
		background-color: rgba(14, 157, 108, 0.1);
	}

	.bill-detail {
		width: 100%;
		padding: 8px 18px calc(16px + env(safe-area-inset-bottom));
		box-sizing: border-box;
		border-radius: 20px 20px 0 0;
		background-color: var(--qq-card);
	}

	.bill-detail__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		margin: 8px auto 0;
		border-radius: 14px;
	}

	.bill-detail__label {
		display: block;
		margin-top: 8px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.bill-detail__amount {
		display: block;
		margin-top: 2px;
		text-align: center;
		font-size: 27px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.bill-detail__amount--in {
		color: #18a46b;
	}

	.bill-detail__title {
		display: block;
		margin-top: 6px;
		text-align: center;
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.bill-detail__subtitle {
		display: block;
		margin-top: 3px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.bill-detail__rows {
		margin-top: 15px;
		padding: 2px 12px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.bill-detail__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.bill-detail__value {
		color: var(--qq-text) !important;
	}

	.bill-detail__value--serial {
		font-size: 10px !important;
		color: var(--qq-text-2) !important;
	}

	.bill-detail__rows .bill-detail__row:last-child {
		border-bottom: none;
	}

	.bill-detail__status {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		margin-top: 11px;
		font-size: 10px;
		color: #18a46b;
	}

	.bill-detail__button {
		height: 41px;
		line-height: 41px;
		margin-top: 14px;
		border-radius: 11px;
		text-align: center;
		font-size: 13px;
		font-weight: 600;
		color: #ffffff;
		background: linear-gradient(135deg, #12c47c, #08775a);
	}

	@media (max-width: 375px) {
		.wallet-hero__number {
			font-size: 32px;
		}

		.wallet-assets {
			gap: 8px;
			margin: 10px 10px 0;
		}

		.wallet-asset {
			padding: 9px 9px;
			gap: 6px;
		}

		.wallet-asset__desc {
			font-size: 8px;
		}

		.wallet-bills {
			margin: 10px 10px 0;
			padding: 11px 11px 8px;
		}
	}
</style>
