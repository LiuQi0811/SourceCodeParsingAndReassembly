import { ref } from 'vue'
import { rejoinGroup } from './store'

/**
 * 「重新加入群聊」的二次确认：第一次点只把按钮改成「确认重新加入」并给 5 秒窗口，
 * 这段时间内再点一次才真正回群，避免误触把 100 多人的群又加回来。
 */
export function useRejoinConfirm(getConvId: () => string) {
	const armed = ref(false)
	let timer: ReturnType<typeof setTimeout> | null = null

	function disarm() {
		armed.value = false
		if (timer) {
			clearTimeout(timer)
			timer = null
		}
	}

	/** 返回 true 表示这一次点击已经真的重新加入了群 */
	function tap() {
		if (!armed.value) {
			armed.value = true
			if (timer) clearTimeout(timer)
			timer = setTimeout(() => {
				armed.value = false
				timer = null
			}, 5000)
			uni.showToast({ title: '再点一次确认重新加入', icon: 'none' })
			return false
		}
		disarm()
		return rejoinGroup(getConvId())
	}

	return { armed, tap, disarm }
}
