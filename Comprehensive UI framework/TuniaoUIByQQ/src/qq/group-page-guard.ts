import { isGroupConversation } from './router'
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
