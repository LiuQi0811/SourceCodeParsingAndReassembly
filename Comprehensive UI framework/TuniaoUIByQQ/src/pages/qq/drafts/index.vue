<script lang="ts" setup>
/* 草稿箱：跨会话汇总尚未发送的聊天草稿 */
import { computed } from 'vue'
import { qqStore, setConversationDraft } from '@/qq/store'
import { goChatByConversation, goChatWithUser } from '@/qq/router'
import type { QQConversation } from '@/qq/types'

const drafts = computed(() =>
	qqStore.conversations
		.filter((conv) => conv.draft && conv.draft.trim())
		.map((conv) => {
			const preview = (conv.draft || '').trim()
			return {
				conv,
				preview: preview.length > 60 ? `${preview.slice(0, 60)}…` : preview,
				timeText: conv.draftTime ? `保存于 ${conv.draftTime}` : '最近编辑',
			}
		})
		.sort((a, b) => (b.conv.draftTime || '').localeCompare(a.conv.draftTime || ''))
)

const latestTime = computed(() => drafts.value.find((item) => item.conv.draftTime)?.conv.draftTime || '')

function openDraft(conv: QQConversation) {
	goChatByConversation(conv.id)
}

function continueDraft(conv: QQConversation, event?: any) {
	event?.stopPropagation?.()
	goChatByConversation(conv.id)
}

function clearDraft(conv: QQConversation) {
	uni.showModal({
		title: '删除草稿',
		content: `确定删除「${conv.name}」里的草稿吗？`,
		confirmText: '删除',
		confirmColor: '#E5484D',
		success: (res) => {
			if (!res.confirm) return
			setConversationDraft(conv.id, '')
			uni.showToast({ title: '草稿已删除', icon: 'none' })
		},
	})
}

function onSwipe(option: any, conv: QQConversation) {
	if (option?.text === '删除') clearDraft(conv)
}

function goChat() {
	const first = qqStore.conversations[0]
	if (first) goChatByConversation(first.id)
	else goChatWithUser('u_linjiahe')
}
</script>

<template>
	<view class="qq-page drafts-page">
		<qq-navbar title="草稿箱" bg="#F7F8FA" />

		<view class="drafts-hero">
			<view class="drafts-hero__main">
				<view class="drafts-hero__count-line">
					<text class="drafts-hero__count">{{ drafts.length }}</text>
					<text class="drafts-hero__label">条未发送草稿</text>
				</view>
				<text class="drafts-hero__sub">
					{{ latestTime ? `最近一次保存于 ${latestTime}` : '所有草稿都只保存在当前浏览器' }}
				</text>
			</view>
			<view class="drafts-hero__icon">
				<tn-icon name="edit-write" size="24px" color="#7C828C" />
			</view>
		</view>

		<view v-if="drafts.length" class="drafts-list">
			<view class="drafts-group-title">继续上次没写完的话</view>
			<qq-swipe
				v-for="item in drafts"
				:key="item.conv.id"
				:options="[{ text: '删除', bg: '#FA5151' }]"
				@select="onSwipe($event, item.conv)"
			>
				<view class="draft-row" @tap="openDraft(item.conv)">
					<qq-avatar
						:name="item.conv.name"
						:from="item.conv.avatarFrom"
						:to="item.conv.avatarTo"
						:group="item.conv.type === 'group'"
						:size="46"
					/>
					<view class="draft-row__main">
						<view class="draft-row__head">
							<text class="draft-row__name">{{ item.conv.name }}</text>
							<text class="draft-row__type">{{ item.conv.type === 'group' ? '群聊' : '单聊' }}</text>
							<text class="draft-row__time">{{ item.timeText }}</text>
						</view>
						<text class="draft-row__text">{{ item.preview }}</text>
						<view class="draft-row__actions">
							<view class="draft-row__continue" @tap.stop="continueDraft(item.conv, $event)">
								<text>继续编辑</text>
								<tn-icon name="right" size="11px" color="#12B7F5" />
							</view>
						</view>
					</view>
				</view>
			</qq-swipe>
			<view class="drafts-tip">左滑可以删除草稿；进入聊天发送后草稿会自动清空</view>
		</view>

		<qq-empty
			v-else
			icon="edit-write"
			title="没有未发送的草稿"
			sub="在聊天输入框里写点内容但不发送，退出后就会出现在这里"
			action-text="去聊天写一条"
			@action="goChat"
		/>
	</view>
</template>

<style lang="scss" scoped>
	.drafts-page {
		min-height: 100vh;
		padding-bottom: calc(18px + env(safe-area-inset-bottom));
		background-color: var(--qq-bg);
	}

	.drafts-hero {
		display: flex;
		align-items: center;
		margin: 10px 12px 0;
		padding: 16px;
		border-radius: 14px;
		background-color: var(--qq-card);
		box-shadow: 0 6px 18px rgba(20, 40, 60, 0.06);
	}

	.drafts-hero__main {
		flex: 1;
		min-width: 0;
	}

	.drafts-hero__count-line {
		display: flex;
		align-items: baseline;
		gap: 5px;
	}

	.drafts-hero__count {
		font-size: 24px;
		font-weight: 800;
		color: var(--qq-text);
	}

	.drafts-hero__label {
		font-size: 12px;
		color: var(--qq-text-2);
	}

	.drafts-hero__sub {
		display: block;
		margin-top: 5px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.drafts-hero__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 46px;
		height: 46px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.drafts-list {
		margin: 14px 12px 0;
	}

	.drafts-group-title {
		margin: 0 2px 8px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	.draft-row {
		display: flex;
		align-items: flex-start;
		margin-bottom: 9px;
		padding: 13px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.draft-row__main {
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.draft-row__head {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.draft-row__name {
		max-width: 45%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.draft-row__type {
		flex-shrink: 0;
		padding: 1px 5px;
		border-radius: 4px;
		background-color: var(--qq-card-2);
		font-size: 8.5px;
		color: var(--qq-text-3);
	}

	.draft-row__time {
		margin-left: auto;
		flex-shrink: 0;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.draft-row__text {
		display: -webkit-box;
		margin-top: 7px;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		font-size: 11.5px;
		line-height: 1.55;
		color: var(--qq-text-2);
		word-break: break-all;
	}

	.draft-row__actions {
		display: flex;
		justify-content: flex-end;
		margin-top: 9px;
	}

	.draft-row__continue {
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 4px 9px;
		border-radius: 12px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.draft-row__continue text {
		font-size: 10.5px;
		font-weight: 600;
		color: #12b7f5;
	}

	.drafts-tip {
		margin-top: 12px;
		padding: 0 6px;
		text-align: center;
		font-size: 10px;
		color: var(--qq-text-4);
	}
</style>
