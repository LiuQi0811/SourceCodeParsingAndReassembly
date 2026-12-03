import { onShow } from '@dcloudio/uni-app'
import { findConversation } from './store'
import { goMissingConversation } from './router'

export interface ConversationGuardOptions {
	/** 额外校验：返回 false 时同样视为失效（聊天信息页只接受单聊） */
	isValid?: (convId: string) => boolean
	/** onLoad 阶段失效时的提示，不传用默认文案 */
	loadTitle?: string
	/** onShow 阶段失效时的提示 */
	showTitle?: string
	/** onShow 阶段发现失效时，先清掉页面上的旧数据再回跳 */
	onGone?: () => void
}

/**
 * 会话页面守卫：onLoad 首次进入校验，onShow 每次回到页面时再校验。
 * 删除好友、删除会话后，栈里的旧聊天页 / 聊天信息页 / 聊天记录页不能继续渲染。
 * 回跳只做一次，避免 onLoad 与 onShow 连着重定向、或 toast 叠两次。
 */
export function useConversationGuard(getConvId: () => string, options: ConversationGuardOptions = {}) {
	let redirected = false

	const isValid = () => {
		const convId = getConvId()
		if (!findConversation(convId)) return false
		return options.isValid ? options.isValid(convId) : true
	}

	const ensureConversation = () => {
		if (redirected) return false
		if (isValid()) return true
		redirected = true
		goMissingConversation(options.loadTitle)
		return false
	}

	onShow(() => {
		if (redirected) return
		if (isValid()) return
		redirected = true
		options.onGone?.()
		goMissingConversation(options.showTitle ?? '会话已删除')
	})

	return ensureConversation
}
