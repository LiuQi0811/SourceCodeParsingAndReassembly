import { onShow } from '@dcloudio/uni-app'
import { goMissingConversation, isGroupConversation } from './router'

/**
 * 群页面会话守卫：onLoad 首次进入校验，onShow 每次回到页面时再校验。
 * 退出群聊会同时移除会话和群缓存，旧群资料 / 相册 / 文件页不能继续渲染。
 */
export function useGroupPageGuard(getConvId: () => string) {
	let missingRedirected = false

	const ensureGroup = () => {
		if (missingRedirected) return false
		if (isGroupConversation(getConvId())) return true
		missingRedirected = true
		goMissingConversation('群聊不存在')
		return false
	}

	onShow(() => {
		ensureGroup()
	})

	return ensureGroup
}
