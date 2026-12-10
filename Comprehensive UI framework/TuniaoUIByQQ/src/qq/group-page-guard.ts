import { computed } from 'vue'
import { isGroupConversation } from './router'
import { groupIsReadOnly } from './store'
import { useConversationGuard } from './conversation-guard'

/**
 * 群页面会话守卫：onLoad 首次进入校验，onShow 每次回到页面时再校验。
 * 退出群聊 / 被移出群聊会同时移除会话和群缓存，旧群资料 / 相册 / 文件页不能继续渲染。
 */
export function useGroupPageGuard(getConvId: () => string) {
	return useConversationGuard(getConvId, {
		isValid: (convId) => isGroupConversation(convId),
		loadTitle: '群聊不存在',
		showTitle: '群聊不存在',
	})
}

/**
 * 已退出（只读）群的操作闸门：写操作入口先问一句 blocked()，
 * 返回 true 表示已被拦下（已弹提示），调用方直接 return 即可。
 */
export function useGroupReadOnly(getConvId: () => string) {
	const readOnly = computed(() => groupIsReadOnly(getConvId()))
	function blocked() {
		if (!readOnly.value) return false
		uni.showToast({ title: '你已退出该群聊，仅可查看', icon: 'none' })
		return true
	}
	return { readOnly, blocked }
}
