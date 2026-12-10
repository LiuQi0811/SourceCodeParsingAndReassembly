/* 催办冷却会自己过期：面板按钮上的人数需要跟着时间走，用一个低频 tick 触发重算 */
import { onUnmounted, ref } from 'vue'

/** 返回一个每 interval 毫秒自增的计数器，页面把它读进按钮文案即可被动刷新 */
export function useRemindTick(interval = 20 * 1000) {
	const tick = ref(0)
	const timer = setInterval(() => {
		tick.value += 1
	}, interval)
	onUnmounted(() => clearInterval(timer))
	return tick
}
