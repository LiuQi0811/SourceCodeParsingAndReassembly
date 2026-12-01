<script lang="ts" setup>
	import { computed, onUnmounted, watch } from 'vue'

	const props = withDefaults(
		defineProps<{
			open: boolean
			images: string[]
			index: number
			authorName: string
			authorFrom?: string
			authorTo?: string
			authorText?: string
			time?: string
			content?: string
			edited?: boolean
		}>(),
		{
			authorFrom: '#12B7F5',
			authorTo: '#36C6FF',
			authorText: '',
			time: '',
			content: '',
			edited: false,
		}
	)

	const emit = defineEmits<{
		(e: 'close'): void
		(e: 'update:index', index: number): void
	}>()

	const safeIndex = computed(() => {
		const last = Math.max(props.images.length - 1, 0)
		return Math.min(Math.max(props.index, 0), last)
	})
	const viewerImage = computed(() => props.images[safeIndex.value] || '')
	const caption = computed(() => props.content.trim() || '分享了一张照片')
	const atStart = computed(() => safeIndex.value <= 0)
	const atEnd = computed(() => safeIndex.value >= props.images.length - 1)

	function close() {
		emit('close')
	}

	function go(step: number) {
		if (props.images.length < 2) return
		const target = safeIndex.value + step
		if (target < 0 || target > props.images.length - 1) return
		emit('update:index', target)
	}

	function jump(index: number) {
		emit('update:index', Math.min(Math.max(index, 0), props.images.length - 1))
	}

	function onChange(event: any) {
		const current = Number(event?.detail?.current)
		if (!Number.isNaN(current) && current !== props.index) {
			emit('update:index', current)
		}
	}

	function onKey(event: KeyboardEvent) {
		if (!props.open) return
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault()
			go(event.key === 'ArrowLeft' ? -1 : 1)
			return
		}
		if (event.key === 'Escape') {
			event.preventDefault()
			close()
		}
	}

	function attachKeys() {
		if (typeof window !== 'undefined') {
			window.addEventListener('keydown', onKey)
		}
	}

	function detachKeys() {
		if (typeof window !== 'undefined') {
			window.removeEventListener('keydown', onKey)
		}
	}

	watch(
		() => props.open,
		(open) => {
			if (open) attachKeys()
			else detachKeys()
		},
		{ immediate: true }
	)

	onUnmounted(detachKeys)

	async function saveImage() {
		const image = viewerImage.value
		if (!image) return
		if (typeof document === 'undefined' || typeof fetch === 'undefined') {
			uni.showToast({ title: '当前端暂不支持保存图片', icon: 'none' })
			return
		}
		try {
			const response = await fetch(image)
			if (!response.ok) throw new Error('download failed')
			const blob = await response.blob()
			const authorName = (props.authorName || '说说').replace(/[\\/:*?"<>|]/g, '-')
			const ext = image.toLowerCase().endsWith('.png') ? 'png' : 'jpg'
			const objectUrl = URL.createObjectURL(blob)
			const link = document.createElement('a')
			link.href = objectUrl
			link.download = `说说-${authorName}-${safeIndex.value + 1}.${ext}`
			document.body.appendChild(link)
			link.click()
			link.remove()
			setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
			uni.showToast({ title: '图片已开始下载', icon: 'none' })
		} catch {
			uni.showToast({ title: '保存失败，请稍后再试', icon: 'none' })
		}
	}
</script>

<template>
	<view v-if="open && images.length" class="moment-viewer">
		<view class="moment-viewer__top">
			<view class="moment-viewer__round" @tap="close">
				<tn-icon name="left" size="17px" color="#FFFFFF" />
			</view>
			<text class="moment-viewer__counter">
				{{ safeIndex + 1 }} / {{ images.length }}
			</text>
			<view class="moment-viewer__save" @tap="saveImage">
				<tn-icon name="download" size="13px" color="#FFFFFF" />
				<text>保存</text>
			</view>
		</view>

		<swiper
			class="moment-viewer__swiper"
			:current="safeIndex"
			:circular="false"
			:duration="240"
			@change="onChange"
		>
			<swiper-item
				v-for="(image, index) in images"
				:key="`${image}-${index}`"
				class="moment-viewer__slide"
			>
				<image class="moment-viewer__image" :src="image" mode="aspectFit" />
			</swiper-item>
		</swiper>

		<view
			v-if="images.length > 1"
			class="moment-viewer__arrow moment-viewer__arrow--prev"
			:class="{ 'moment-viewer__arrow--disabled': atStart }"
			@tap.stop="go(-1)"
		>
			<tn-icon name="left" size="16px" color="#FFFFFF" />
		</view>
		<view
			v-if="images.length > 1"
			class="moment-viewer__arrow moment-viewer__arrow--next"
			:class="{ 'moment-viewer__arrow--disabled': atEnd }"
			@tap.stop="go(1)"
		>
			<tn-icon name="right" size="16px" color="#FFFFFF" />
		</view>

		<view class="moment-viewer__bottom">
			<view class="moment-viewer__author">
				<qq-avatar
					:name="authorName"
					:from="authorFrom"
					:to="authorTo"
					:text="authorText"
					:size="24"
				/>
				<text class="moment-viewer__author-name">{{ authorName }}</text>
				<text class="moment-viewer__time">
					{{ time }}<text v-if="edited"> · 已编辑</text>
				</text>
			</view>
			<text class="moment-viewer__caption">{{ caption }}</text>
			<view v-if="images.length > 1" class="moment-viewer__thumbs">
				<view
					v-for="(image, index) in images"
					:key="`thumb-${image}-${index}`"
					class="moment-viewer__thumb"
					:class="{ 'moment-viewer__thumb--active': index === safeIndex }"
					@tap="jump(index)"
				>
					<image class="moment-viewer__thumb-img" :src="image" mode="aspectFill" />
				</view>
			</view>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.moment-viewer {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		z-index: 13000;
		width: 100%;
		max-width: 430px;
		overflow: hidden;
		transform: translateX(-50%);
		background-color: #05070a;
		color: #ffffff;
		box-shadow: 0 0 60px rgba(0, 0, 0, 0.46);
	}

	.moment-viewer__swiper {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.moment-viewer__slide {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.moment-viewer__image {
		display: block;
		width: 100%;
		height: 100%;
	}

	.moment-viewer__top {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		z-index: 4;
		display: flex;
		align-items: center;
		gap: 10px;
		box-sizing: border-box;
		padding: calc(env(safe-area-inset-top) + 10px) 14px 24px;
		background: linear-gradient(180deg, rgba(0, 0, 0, 0.66), rgba(0, 0, 0, 0));
	}

	.moment-viewer__round {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border: 1px solid rgba(255, 255, 255, 0.18);
		border-radius: 50%;
		background-color: rgba(255, 255, 255, 0.12);
		backdrop-filter: blur(8px);
	}

	.moment-viewer__counter {
		flex: 1;
		text-align: center;
		font-size: 12px;
		letter-spacing: 0.6px;
		color: rgba(255, 255, 255, 0.8);
	}

	.moment-viewer__save {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		gap: 4px;
		height: 34px;
		padding: 0 12px;
		border: 1px solid rgba(255, 255, 255, 0.18);
		border-radius: 17px;
		background-color: rgba(255, 255, 255, 0.13);
		font-size: 11px;
		color: #ffffff;
		backdrop-filter: blur(8px);
	}

	.moment-viewer__save:active {
		background-color: rgba(255, 255, 255, 0.22);
	}

	.moment-viewer__arrow {
		position: absolute;
		top: 50%;
		z-index: 4;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border: 1px solid rgba(255, 255, 255, 0.14);
		border-radius: 50%;
		background-color: rgba(0, 0, 0, 0.3);
		transform: translateY(-50%);
		backdrop-filter: blur(8px);
	}

	.moment-viewer__arrow--prev {
		left: 12px;
	}

	.moment-viewer__arrow--next {
		right: 12px;
	}

	.moment-viewer__arrow--disabled {
		opacity: 0.26;
	}

	.moment-viewer__bottom {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 4;
		box-sizing: border-box;
		padding: 66px 18px calc(18px + env(safe-area-inset-bottom));
		background: linear-gradient(180deg, rgba(5, 7, 10, 0), rgba(5, 7, 10, 0.72) 34%, #05070a);
	}

	.moment-viewer__author {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.moment-viewer__author-name {
		font-size: 11.5px;
		font-weight: 600;
		color: rgba(255, 255, 255, 0.92);
	}

	.moment-viewer__time {
		font-size: 10px;
		color: rgba(255, 255, 255, 0.5);
	}

	.moment-viewer__caption {
		display: -webkit-box;
		overflow: hidden;
		margin-top: 8px;
		font-size: 15px;
		font-weight: 600;
		line-height: 1.55;
		color: #ffffff;
		text-shadow: 0 2px 10px rgba(0, 0, 0, 0.34);
		word-break: break-all;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
	}

	.moment-viewer__thumbs {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 13px;
	}

	.moment-viewer__thumb {
		width: 44px;
		height: 44px;
		overflow: hidden;
		border: 2px solid transparent;
		border-radius: 8px;
		background-color: rgba(255, 255, 255, 0.08);
	}

	.moment-viewer__thumb--active {
		border-color: #36c6ff;
		box-shadow: 0 0 0 2px rgba(54, 198, 255, 0.18);
	}

	.moment-viewer__thumb-img {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
