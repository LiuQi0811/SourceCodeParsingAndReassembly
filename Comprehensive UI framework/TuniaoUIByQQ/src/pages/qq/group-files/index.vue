<script lang="ts" setup>
	import { computed, onMounted, ref } from 'vue'
	import { onLoad, onUnload } from '@dcloudio/uni-app'
	import {
		addGroupFile,
		findConversation,
		findUserOrNull,
		groupFilesOf,
		groupMetaOf,
		qqStore,
		sendFavoriteMessage,
		shareGroupFile,
	} from '@/qq/store'
	import { useGroupPageGuard, useGroupReadOnly } from '@/qq/group-page-guard'
	import type { QQGroupFile } from '@/qq/types'
	import { canRenderFile, openRealFile } from '@/qq/file-open'

	const convId = ref('')
	const keyword = ref('')
	const uploadOpen = ref(false)
	const fileAction = ref<QQGroupFile | null>(null)
	/** 正在选会话要发出去的那个文件 */
	const fwdFile = ref<QQGroupFile | null>(null)
	const uploadingName = ref('')
	let uploadTimer: ReturnType<typeof setTimeout> | null = null
	const ensureGroup = useGroupPageGuard(() => convId.value)
	const { readOnly, blocked } = useGroupReadOnly(() => convId.value)

	onLoad((options: any) => {
		convId.value = options?.id || 'c3'
		if (!ensureGroup()) return
		/** 深链带 &kind=archive 这类参数进来时直接落到那一档；该档没货就停在「全部」 */
		const wanted = String(options?.kind || '').toLowerCase()
		if (wanted === 'doc' || wanted === 'image' || wanted === 'archive') {
			if (groupFilesOf(convId.value).some((f) => kindGroupOf(f.kind) === wanted)) {
				kindFilter.value = wanted
			} else {
				/** 链接写着压缩包但这个群没有，就把地址栏也收回来，免得显示与链接不一致 */
				syncKindParam('all')
			}
		}
	})

	const conv = computed(() => findConversation(convId.value))

	const files = computed(() => groupFilesOf(convId.value))

	/** 已离开本群的成员 id：文件仍保留，但上传者标记为「已退群」 */
	const removedIds = computed(() => groupMetaOf(convId.value).removed)

	function ownerLeft(file: QQGroupFile) {
		return !!file.ownerId && removedIds.value.includes(file.ownerId)
	}

	/** 类型分组：文档 / 图片 / 压缩包。sketch 算文档，它是设计稿源文件不是图片 */
	type FileKind = 'all' | 'doc' | 'image' | 'archive'
	const kindFilter = ref<FileKind>('all')

	function kindGroupOf(kind: string): 'doc' | 'image' | 'archive' {
		const value = String(kind || '').toUpperCase()
		if (['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP'].includes(value)) return 'image'
		if (['ZIP', 'RAR', '7Z'].includes(value)) return 'archive'
		return 'doc'
	}

	/** 胶囊只在有货时才出现，数字跟着当前群的文件走 */
	const kindTabs = computed(() => {
		const counts = { doc: 0, image: 0, archive: 0 }
		files.value.forEach((f) => (counts[kindGroupOf(f.kind)] += 1))
		const rows: { key: FileKind; label: string; count: number }[] = [
			{ key: 'all', label: '全部', count: files.value.length },
		]
		if (counts.doc) rows.push({ key: 'doc', label: '文档', count: counts.doc })
		if (counts.image) rows.push({ key: 'image', label: '图片', count: counts.image })
		if (counts.archive) rows.push({ key: 'archive', label: '压缩包', count: counts.archive })
		return rows
	})

	const filtered = computed(() => {
		const byKind =
			kindFilter.value === 'all'
				? files.value
				: files.value.filter((f) => kindGroupOf(f.kind) === kindFilter.value)
		const kw = keyword.value.trim()
		if (!kw) return byKind
		const lower = kw.toLowerCase()
		return byKind.filter(
			(f) =>
				f.name.toLowerCase().includes(lower) ||
				f.kind.toLowerCase().includes(lower) ||
				f.owner.includes(kw)
		)
	})

	/** 空态分两种：搜不到某个词，还是这一档本来就没有 */
	const emptyTitle = computed(() => {
		if (keyword.value.trim()) return `没有找到「${keyword.value.trim()}」`
		return '这一档没有文件'
	})

	const emptySub = computed(() =>
		keyword.value.trim() ? '换个文件名或发送人试试' : '点一下「全部」看看所有文件'
	)

	/** 地址栏跟着档位走，复制出去别人打开就落在同一档；replaceState 不派发 hashchange，uni 不会重建页面 */
	function syncKindParam(kind: FileKind) {
		if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return
		const base = `#/pages/qq/group-files/index?id=${convId.value}`
		const next = kind === 'all' ? base : `${base}&kind=${kind}`
		if (window.location.hash !== next) window.history.replaceState(null, '', next)
	}

	function selectKind(kind: FileKind) {
		kindFilter.value = kind
		syncKindParam(kind)
	}

	/** 点上传者看小档案：这个人一共传了多少个文件、占多大、最近一次是什么时候 */
	const memberCard = ref<{
		ownerId: string
		ownerName: string
		actionText: string
		count: number
		name: string
		avatarFrom: string
		avatarTo: string
		subtitle: string
		headline: string
		tone: 'ok' | 'off'
		lines: { label: string; value: string }[]
		note: string
	} | null>(null)

	function openOwner(file: QQGroupFile) {
		if (!file.ownerId) return
		const user = findUserOrNull(file.ownerId)
		const mine = file.ownerId === 'me'
		const own = files.value.filter((item) => item.ownerId === file.ownerId)
		const bytes = own.reduce((sum, item) => sum + sizeOf(item), 0)
		const left = ownerLeft(file)
		memberCard.value = {
			ownerId: file.ownerId,
			ownerName: file.owner,
			actionText: `只看${mine ? '我' : file.owner}的 ${own.length} 个文件`,
			count: own.length,
			name: mine ? '我' : file.owner,
			avatarFrom: mine ? '#12B7F5' : user?.avatarFrom || '#12B7F5',
			avatarTo: mine ? '#4776E6' : user?.avatarTo || '#0A83C4',
			subtitle: '群文件上传者',
			headline: left ? '已退群' : mine ? '我上传的文件' : '本群成员',
			tone: left ? 'off' : 'ok',
			lines: [
				{ label: '上传文件', value: `${own.length} 个` },
				{ label: '占用空间', value: formatSize(bytes) },
				{ label: '最近上传', value: own[0]?.time || file.time },
			],
			note: left
				? '该成员已离开本群，上传的文件仍保留在群文件里'
				: '文件列表为本地演示数据，上传记录跟当前群绑定',
		}
	}

	/** 档案里的按钮：把列表过滤成这个人上传的文件（复用搜索框，输入框里能看到筛选词） */
	function filterByOwner() {
		const card = memberCard.value
		if (!card) return
		memberCard.value = null
		keyword.value = card.ownerName
		uni.showToast({ title: `只看${card.ownerName}的 ${card.count} 个文件`, icon: 'none' })
	}

	function sizeOf(file: QQGroupFile) {
		if (file.bytes) return file.bytes
		return Math.round(parseFloat(file.size) * (file.size.includes('GB') ? 1024 ** 3 : file.size.includes('MB') ? 1024 ** 2 : file.size.includes('KB') ? 1024 : 1))
	}

	function formatSize(bytes: number) {
		if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
		if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
		if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
		return `${bytes} B`
	}

	const totalSize = computed(() =>
		formatSize(files.value.reduce((sum, file) => sum + (file.bytes || 0), 0))
	)

	function visualOf(kind: string) {
		const value = kind.toUpperCase()
		if (['ZIP', 'RAR', '7Z'].includes(value)) return { icon: 'folder', color: '#32C48D' }
		if (['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'SKETCH'].includes(value)) {
			return { icon: 'image', color: '#8E54E9' }
		}
		if (['MP4', 'MOV', 'AVI'].includes(value)) return { icon: 'video', color: '#12B7F5' }
		return { icon: 'folder', color: '#4776E6' }
	}

	/**
	 * url 是这条文件点开能拿到的真东西；local 表示这个地址只在本次会话有效（本机选的 blob）。
	 * 面板里的演示文件挂的是仓库静态文件，刷新后照样能打开，所以 local 传 false。
	 */
	function finishUpload(name: string, bytes: number, kind: string, url?: string, local?: boolean) {
		const visual = visualOf(kind)
		addGroupFile(convId.value, {
			name,
			size: formatSize(bytes),
			bytes,
			icon: visual.icon,
			color: visual.color,
			kind: kind || 'FILE',
			// 从本机选的文件：挂一条 blob 地址，本次会话里点开就是刚传的那份；
			// local 一起入库，刷新后 url 会从快照里剔掉，页面据此说「原件失效」而不是当成演示条目
			url,
			local: !!local,
		})
		uploadingName.value = ''
		uploadOpen.value = false
		uni.showToast({
			title: local
				? '已上传，这条是刚选的真文件'
				: url
				? '已上传，这条带着真附件，点开就能看'
				: '已上传并发到群聊',
			icon: 'none',
		})
	}

	function beginUpload(name: string, bytes: number, kind: string, url?: string, local?: boolean) {
		if (uploadingName.value) return
		uploadingName.value = name
		if (uploadTimer) clearTimeout(uploadTimer)
		uploadTimer = setTimeout(() => finishUpload(name, bytes, kind, url, local), 700)
	}

	/** 面板里的三条演示文件都挂了仓库里的真文件，体积是真实字节数，传上去点开就能看到内容 */
	const demoUploads = [
		{
			name: '产品验收清单-1128.pdf',
			size: 107893,
			kind: 'PDF',
			url: '/static/qq/files/acceptance-checklist-1128.pdf',
		},
		{
			name: '联系人流程截图.zip',
			size: 256925,
			kind: 'ZIP',
			url: '/static/qq/files/contact-flow-shots.zip',
		},
		{
			name: '周会纪要-1128.docx',
			size: 1587,
			kind: 'DOCX',
			url: '/static/qq/files/weekly-meeting-1128.docx',
		},
	]

	function onUpload() {
		if (blocked()) return
		uploadingName.value = ''
		uploadOpen.value = true
	}

	/**
	 * 常驻一个隐藏的 input[type=file]：不在点击时临时造，
	 * 一是用户取消后不会再出现第二个 input，二是外部能直接定位它。
	 */
	let fileInput: HTMLInputElement | null = null

	onMounted(() => {
		// #ifdef H5
		const input = document.createElement('input')
		input.type = 'file'
		input.id = 'qq-file-picker'
		input.accept = '.pdf,.doc,.docx,.txt,.md,.zip,.rar,.7z,.jpg,.jpeg,.png,.gif,.webp,.mp4,.mov'
		input.style.position = 'fixed'
		input.style.left = '-2000px'
		input.style.top = '0'
		input.style.opacity = '0'
		input.onchange = () => {
			const file = input.files?.[0]
			if (!file) return
			if (file.size > 100 * 1024 ** 2) {
				uni.showToast({ title: '演示环境仅支持 100MB 以内文件', icon: 'none' })
				return
			}
			const ext = file.name.split('.').pop() || 'FILE'
			// blob 地址只在这一页有效，刷新后归一成「仅记录」，但不会白屏
			beginUpload(file.name, file.size, ext.toUpperCase(), URL.createObjectURL(file), true)
			input.value = ''
		}
		document.body.appendChild(input)
		fileInput = input
		// #endif
	})

	onUnload(() => {
		// #ifdef H5
		if (fileInput) {
			fileInput.remove()
			fileInput = null
		}
		// #endif
	})

	function pickLocalFile() {
		if (blocked()) return
		if (!fileInput) {
			uni.showToast({ title: '当前环境不能选本地文件', icon: 'none' })
			return
		}
		fileInput.value = ''
		fileInput.click()
	}

	function uploadDemo(item: { name: string; size: number; kind: string; url?: string }) {
		if (blocked()) return
		beginUpload(item.name, item.size, item.kind, item.url, false)
	}

	function onFile(file: QQGroupFile) {
		fileAction.value = file
	}

	/** 面板里的三项：有真实文件的条目文案改成「真」，没有的条目老实说没有 */
	const actionItems = computed(() => {
		const f = fileAction.value
		if (!f) return []
		const real = !!f.url
		// 上次从本机选的那份原件只在当次会话有效，刷新后地址就没了
		const lost = !!f.local && !real
		// 浏览器只渲染 PDF / 图片 / 文本；表格、文档、压缩包点开只会跳一个空标签
		const renderable = real && canRenderFile(f.kind)
		return [
			{
				key: 'preview',
				label: lost ? '预览（原件已失效）' : real && !renderable ? '预览（不支持）' : '预览',
				sub: lost
					? '上次从本机选的文件只在那次会话有效，重新从本机选一次就能预览'
					: !real
						? '演示条目，没有真实文件'
						: renderable
							? f.kind === 'PDF'
								? '在新标签打开真实 PDF'
								: f.kind === 'JPG'
									? '在新标签打开真实图片'
									: '在新标签打开真实文件'
							: `浏览器不渲染 ${f.kind}，请用下面的「下载到本地」`,
				// 没有原件、或浏览器打不开的，都别让人点了没反应
				disabled: !real || !renderable,
			},
			{
				key: 'send',
				label: f.sharedAt ? `再发一次 · ${f.sharedAt}` : '发送到聊天',
				sub: '选一个会话，以群文件卡片发过去',
			},
			{
				key: 'download',
				label: lost ? '下载（原件已失效）' : '下载到本地',
				sub: lost
					? '刷新后原件没了，重新从本机选一次才能下载'
					: real
						? '下载真实文件，下载后可直接打开'
						: '演示条目，没有真实文件',
			},
		]
	})

	/** 预览：H5 直接新标签打开静态文件，浏览器自带 PDF / 文本 / 图片阅读器 */
	function openTarget(file: QQGroupFile) {
		if (!file.url) return
		// 和聊天 / 收藏 / 我的文件同一套口径：md、txt 也要按 UTF-8 打开，否则中文乱码
		openRealFile({ url: file.url, name: file.name, kind: file.kind })
	}

	/** 下载：拉成 blob 再触发浏览器下载，落下来的是能打开的真文件 */
	async function saveTarget(file: QQGroupFile) {
		if (!file.url) return
		try {
			const res = await fetch(file.url)
			const blob = await res.blob()
			const href = URL.createObjectURL(blob)
			const a = document.createElement('a')
			a.href = href
			a.download = file.name
			document.body.appendChild(a)
			a.click()
			document.body.removeChild(a)
			setTimeout(() => URL.revokeObjectURL(href), 2000)
			uni.showToast({ title: `已下载 ${file.name}（${formatSize(blob.size)}）`, icon: 'none' })
		} catch (err) {
			uni.showToast({ title: '下载失败，检查网络后重试', icon: 'none' })
		}
	}

	/** 选会话面板：本群放在最前，后面接最近几个会话 */
	const forwardConvs = computed(() => {
		const rows: Array<{ id: string; name: string; sub: string }> = []
		const cur = conv.value
		if (cur) rows.push({ id: cur.id, name: cur.name, sub: `本群 · ${cur.members} 人` })
		qqStore.conversations.forEach((c) => {
			if (c.id === convId.value) return
			const target = findUserOrNull(c.targetId)
			const name = c.type === 'group' ? c.name : target ? target.name : c.name
			const sub = c.type === 'group' ? `群聊 · ${c.members} 人` : c.type === 'official' ? '公众号' : '单聊'
			rows.push({ id: c.id, name, sub })
		})
		return rows.slice(0, 6)
	})

	function doForwardFile(convTargetId: string) {
		const file = fwdFile.value
		if (!file) return
		fwdFile.value = null
		const name = forwardConvs.value.find((c) => c.id === convTargetId)?.name || '对方'
		if (convTargetId === convId.value) {
			const again = !!file.sharedAt
			shareGroupFile(convId.value, file.id)
			uni.showToast({ title: again ? '已再发一次' : `已发送到${name}`, icon: 'none' })
			return
		}
		sendFavoriteMessage(convTargetId, {
			type: 'file',
			title: file.name,
			desc: `${file.size} · ${file.kind} · 群文件`,
			url: file.url,
		})
		uni.showToast({ title: `已发送给${name}`, icon: 'none' })
	}

	function onFileAction(key: string) {
		const file = fileAction.value
		fileAction.value = null
		if (!file) return
		if (key === 'send') {
			if (!file.url) {
				uni.showToast({ title: `「${file.name}」是演示条目，没有真实文件`, icon: 'none' })
				return
			}
			fwdFile.value = file
			return
		}
		if (!file.url) {
			uni.showToast({ title: `「${file.name}」是演示条目，没有真实文件`, icon: 'none' })
			return
		}
		if (key === 'preview') {
			openTarget(file)
			return
		}
		saveTarget(file)
	}
</script>

<template>
	<view class="qq-page files-page">
		<qq-navbar title="群文件" bg="#F7F8FA">
			<template #right>
				<view class="files-hd" @tap="onUpload" :class="{ 'is-ro': readOnly }">
					<tn-icon name="my-add" size="20px" color="tn-grey-dark" />
				</view>
			</template>
		</qq-navbar>

		<view v-if="readOnly" class="qq-ro-bar">你已退出该群聊，当前页面仅可查看</view>

		<view class="files-summary">
			<view class="files-summary__icon">
				<tn-icon name="folder" size="22px" color="#4776E6" />
			</view>
			<view class="files-summary__main">
				<text class="files-summary__title">{{ conv ? conv.name : '群文件' }}</text>
				<text class="files-summary__meta">{{ files.length }} 个文件 · 共 {{ totalSize }}</text>
			</view>
			<view class="files-summary__upload" @tap="onUpload">
				<tn-icon name="add" size="13px" color="#12B7F5" />
				<text class="files-summary__upload-text">上传</text>
			</view>
		</view>

		<view class="files-search">
			<tn-icon name="search" size="16px" color="#9AA0A8" />
			<input
				v-model="keyword"
				class="files-search__input"
				placeholder="搜索文件名 / 类型 / 发送人"
				confirm-type="search"
			/>
		</view>

		<view v-if="kindTabs.length > 1" class="files-filter">
			<text
				v-for="tab in kindTabs"
				:key="tab.key"
				class="files-filter__pill"
				:class="{ 'files-filter__pill--active': kindFilter === tab.key }"
				@tap="selectKind(tab.key)"
				>{{ tab.label }} {{ tab.count }}</text
			>
		</view>

		<view v-if="filtered.length" class="files-card">
			<view
				v-for="file in filtered"
				:key="file.id"
				class="file-row"
				@tap="onFile(file)"
			>
				<view class="file-row__icon" :style="{ backgroundColor: `${file.color}16` }">
					<tn-icon :name="file.icon" size="18px" :color="file.color" />
				</view>
				<view class="file-row__main">
					<text class="file-row__name">{{ file.name }}</text>
					<text class="file-row__meta">
						{{ file.size }} · {{ file.time }} ·
						<text
							:class="{ 'file-row__owner--left': ownerLeft(file), 'file-row__owner--link': !!file.ownerId }"
							@tap.stop="openOwner(file)"
							>{{ file.owner }}</text
						>
						<text v-if="ownerLeft(file)" class="file-row__left">已退群</text>
						<text v-if="file.sharedAt" class="file-row__shared">已发群聊</text>
						<text v-if="file.url" class="file-row__real" :class="{ 'file-row__real--download': !canRenderFile(file.kind) }">
							{{ canRenderFile(file.kind) ? '可预览' : '可下载' }}
						</text>
						<text v-else-if="file.local" class="file-row__real file-row__real--local">本次上传</text>
					</text>
				</view>
				<tn-icon name="more-horizontal" size="16px" color="#C9CDD4" />
			</view>
		</view>

		<qq-empty v-else icon="search" :title="emptyTitle" :sub="emptySub" compact />

		<!-- 上传面板 -->
		<view v-if="uploadOpen" class="upload-mask" @tap="uploadOpen = false">
			<view class="upload-sheet" @tap.stop>
				<view class="upload-head">
					<view>
						<text class="upload-head__title">上传到群文件</text>
						<text class="upload-head__sub">文件会出现在「{{ conv ? conv.name : '当前群' }}」的文件列表</text>
					</view>
					<text class="upload-head__cancel" @tap="uploadOpen = false">取消</text>
				</view>

				<view v-if="uploadingName" class="upload-progress">
					<view class="upload-progress__icon">
						<tn-icon name="folder" size="20px" color="#12B7F5" />
					</view>
					<text class="upload-progress__name">{{ uploadingName }}</text>
					<view class="upload-progress__bar">
						<view class="upload-progress__fill" />
					</view>
					<text class="upload-progress__hint">正在上传到演示群文件…</text>
				</view>

				<template v-else>
					<view class="upload-local" @tap="pickLocalFile">
						<view class="upload-local__icon">
							<tn-icon name="my-add" size="22px" color="#12B7F5" />
						</view>
						<view class="upload-local__main">
							<text class="upload-local__title">从本地选择文件</text>
							<text class="upload-local__sub">支持 PDF / Word / 图片 / 压缩包，最大 100MB</text>
						</view>
						<tn-icon name="right" size="13px" color="#C9CDD4" />
					</view>

					<view class="upload-divider">
						<view class="upload-divider__line" />
						<text>或选择一个演示文件</text>
						<view class="upload-divider__line" />
					</view>

					<view class="upload-demo-list">
						<view
							v-for="item in demoUploads"
							:key="item.name"
							class="upload-demo"
							@tap="uploadDemo(item)"
						>
							<view
								class="upload-demo__icon"
								:style="{ backgroundColor: `${visualOf(item.kind).color}14` }"
							>
								<tn-icon :name="visualOf(item.kind).icon" size="18px" :color="visualOf(item.kind).color" />
							</view>
							<view class="upload-demo__main">
								<text class="upload-demo__name">{{ item.name }}</text>
								<text class="upload-demo__meta">{{ formatSize(item.size) }} · {{ item.kind }}</text>
							</view>
							<tn-icon name="add" size="14px" color="#12B7F5" />
						</view>
					</view>
				</template>

				<text class="upload-tip">演示环境不会上传到真实服务器，本机文件只保存名称、大小和类型</text>
			</view>
		</view>

		<qq-action-menu
			:visible="!!fileAction"
			:title="fileAction ? fileAction.name : ''"
			:description="
				fileAction
					? `${fileAction.size} · ${fileAction.kind} · 上传者 ${fileAction.owner}${
							ownerLeft(fileAction) ? '（已退群）' : ''
					  }`
					: ''
			"
			:items="actionItems"
			@close="fileAction = null"
			@select="onFileAction"
		/>

		<!-- 选会话转发：本群排第一，其余是最近几个会话 -->
		<qq-forward-sheet
			:visible="!!fwdFile"
			title="发送到"
			:desc="fwdFile ? `${fwdFile.name} · ${fwdFile.size}` : ''"
			:rows="forwardConvs"
			@close="fwdFile = null"
			@select="doForwardFile"
		/>

		<qq-member-sheet
			v-if="memberCard"
			:visible="!!memberCard"
			:name="memberCard.name"
			:avatar-from="memberCard.avatarFrom"
			:avatar-to="memberCard.avatarTo"
			:subtitle="memberCard.subtitle"
			:headline="memberCard.headline"
			:tone="memberCard.tone"
			:lines="memberCard.lines"
			:note="memberCard.note"
			:action-text="memberCard.actionText"
			accent="#12B7F5"
			@action="filterByOwner"
			@close="memberCard = null"
		/>

		<view class="files-foot">
			<text class="files-footer">「可预览」直接打开，「可下载」下载后打开</text>
			<text class="files-footer">本次上传刷新后失效 · 无标＝演示数据</text>
		</view>
	</view>
</template>

<style lang="scss" scoped>
	.files-page {
		min-height: 100vh;
		box-sizing: border-box;
		padding-bottom: 26px;
		background-color: var(--qq-card-2);
	}

	.files-hd {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
	}

	.files-summary {
		display: flex;
		align-items: center;
		margin: 6px 12px 0;
		padding: 14px;
		border-radius: 14px;
		background-color: var(--qq-card);
	}

	.files-summary__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 42px;
		height: 42px;
		border-radius: 12px;
		background-color: rgba(71, 118, 230, 0.1);
	}

	.files-summary__main {
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.files-summary__title {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.files-summary__meta {
		display: block;
		margin-top: 4px;
		font-size: 11px;
		color: var(--qq-text-3);
	}

	.files-summary__upload {
		display: flex;
		align-items: center;
		gap: 2px;
		height: 28px;
		padding: 0 11px;
		border-radius: 14px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.files-summary__upload-text {
		font-size: 11.5px;
		color: #12b7f5;
	}

	.files-search {
		display: flex;
		align-items: center;
		height: 36px;
		margin: 10px 12px 0;
		padding: 0 12px;
		border-radius: 10px;
		background-color: var(--qq-card);
	}

	.files-search__input {
		flex: 1;
		height: 100%;
		margin-left: 8px;
		font-size: 13px;
		color: var(--qq-text);
	}

	.files-card {
		margin: 10px 12px 0;
		padding: 2px 14px;
		border-radius: 12px;
		background-color: var(--qq-card);
	}

	.file-row {
		display: flex;
		align-items: center;
		padding: 11px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.file-row:last-child {
		border-bottom: none;
	}

	.file-row__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 9px;
		flex-shrink: 0;
	}

	.file-row__main {
		flex: 1;
		min-width: 0;
		margin-left: 11px;
	}

	.file-row__name {
		display: block;
		font-size: 13.5px;
		font-weight: 500;
		color: var(--qq-text);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.file-row__meta {
		display: block;
		margin-top: 4px;
		font-size: 10.5px;
		color: var(--qq-text-3);
	}

	/* 上传者已不在群里：名字降权 + 「已退群」小标签，文件本身保留 */
	.file-row__owner--link {
		color: #12b7f5;
	}

	.file-row__owner--left {
		color: var(--qq-text-3);
		text-decoration: line-through;
	}

	.file-row__shared {
		margin-left: 5px;
		padding: 1px 4px;
		border-radius: 4px;
		font-size: 9px;
		color: #12b7f5;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.file-row__left {
		display: inline-block;
		margin-left: 4px;
		padding: 0 5px;
		border-radius: 4px;
		font-size: 9.5px;
		line-height: 14px;
		color: var(--qq-text-3);
		background-color: var(--qq-card-2);
	}

	.file-row__real {
		display: inline-block;
		margin-left: 4px;
		padding: 0 5px;
		border-radius: 4px;
		font-size: 9.5px;
		line-height: 14px;
		color: #32c48d;
		background-color: rgba(50, 196, 141, 0.12);
	}

	/* 只能下载、浏览器打不开的（zip / docx / xlsx）：换成蓝色，和「可预览」区分 */
	.file-row__real--download {
		color: #5e97d8;
		background-color: rgba(71, 118, 230, 0.12);
	}

	/* 刚从本机选的文件，刷新后原件失效：橙色提醒，既不是「可预览」也不是演示数据 */
	.file-row__real--local {
		color: #ff8d1a;
		background-color: rgba(255, 141, 26, 0.14);
	}

	.files-empty {
		padding: 50px 0;
		text-align: center;
	}

	.files-empty__text {
		font-size: 12.5px;
		color: var(--qq-text-3);
	}


	/* 类型胶囊：和成员页那排同一档尺寸，货多时横向滑动 */
	.files-filter {
		display: flex;
		gap: 8px;
		margin-top: 10px;
		padding: 0 12px;
		box-sizing: border-box;
		overflow-x: auto;
		white-space: nowrap;
		-webkit-overflow-scrolling: touch;
	}

	.files-filter::-webkit-scrollbar {
		display: none;
	}

	.files-filter__pill {
		flex: 0 0 auto;
		padding: 0 12px;
		height: 28px;
		line-height: 28px;
		border-radius: 14px;
		font-size: 12px;
		color: var(--qq-text-2);
		background-color: var(--qq-card-2);
	}

	.files-filter__pill--active {
		color: #12b7f5;
		background-color: rgba(18, 183, 245, 0.12);
		font-weight: 600;
	}

	/* 页脚分两行写死断点，免得窄屏把「演示数据」折成孤零零两个字 */
	.files-foot {
		margin-top: 18px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
	}

	.files-footer {
		display: block;
		text-align: center;
		font-size: 10.5px;
		line-height: 15px;
		color: var(--qq-text-4);
	}

	/* 上传面板 */
	.upload-mask {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 50%;
		transform: translateX(-50%);
		width: 100%;
		max-width: 430px;
		z-index: 88;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		background-color: rgba(0, 0, 0, 0.34);
	}

	.upload-sheet {
		padding: 16px 16px calc(14px + env(safe-area-inset-bottom));
		border-radius: 18px 18px 0 0;
		background-color: var(--qq-card);
		animation: upload-sheet-up 0.24s ease-out both;
	}

	@keyframes upload-sheet-up {
		from { transform: translateY(24px); }
		to { transform: translateY(0); }
	}

	.upload-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		margin-bottom: 14px;
	}

	.upload-head__title {
		display: block;
		font-size: 16px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.upload-head__sub {
		display: block;
		margin-top: 3px;
		font-size: 10px;
		color: var(--qq-text-3);
	}

	.upload-head__cancel {
		font-size: 12.5px;
		color: var(--qq-text-2);
	}

	.upload-local {
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 12px;
		border-radius: 12px;
		background-color: rgba(18, 183, 245, 0.08);
		border: 1px solid rgba(18, 183, 245, 0.16);
	}

	.upload-local:active {
		opacity: 0.8;
	}

	.upload-local__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 42px;
		height: 42px;
		border-radius: 12px;
		background-color: rgba(18, 183, 245, 0.14);
	}

	.upload-local__main {
		flex: 1;
		min-width: 0;
	}

	.upload-local__title {
		display: block;
		font-size: 13.5px;
		font-weight: 600;
		color: var(--qq-text);
	}

	.upload-local__sub {
		display: block;
		margin-top: 3px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.upload-divider {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 14px 0 8px;
		font-size: 9.5px;
		color: var(--qq-text-4);
	}

	.upload-divider__line {
		flex: 1;
		height: 1px;
		background-color: var(--qq-line);
	}

	.upload-demo-list {
		max-height: 32vh;
		overflow-y: auto;
		border-top: 1px solid var(--qq-line);
	}

	.upload-demo {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 0;
		border-bottom: 1px solid var(--qq-line);
	}

	.upload-demo:active {
		opacity: 0.72;
	}

	.upload-demo__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 34px;
		height: 34px;
		border-radius: 10px;
	}

	.upload-demo__main {
		flex: 1;
		min-width: 0;
	}

	.upload-demo__name {
		display: block;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.upload-demo__meta {
		display: block;
		margin-top: 2px;
		font-size: 9.5px;
		color: var(--qq-text-3);
	}

	.upload-tip {
		display: block;
		margin-top: 10px;
		text-align: center;
		font-size: 9px;
		color: var(--qq-text-4);
	}

	.upload-progress {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 18px 12px 12px;
		border-radius: 12px;
		background-color: var(--qq-card-2);
	}

	.upload-progress__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		background-color: rgba(18, 183, 245, 0.1);
	}

	.upload-progress__name {
		max-width: 100%;
		margin-top: 9px;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--qq-text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.upload-progress__bar {
		width: 78%;
		height: 5px;
		margin-top: 12px;
		border-radius: 3px;
		overflow: hidden;
		background-color: rgba(18, 183, 245, 0.14);
	}

	.upload-progress__fill {
		width: 42%;
		height: 100%;
		border-radius: 3px;
		background: linear-gradient(90deg, #18c0ff, #0a9ed8);
		animation: upload-run 0.8s ease-in-out infinite;
	}

	@keyframes upload-run {
		0% { transform: translateX(-110%); }
		100% { transform: translateX(260%); }
	}

	.upload-progress__hint {
		margin-top: 8px;
		font-size: 9px;
		color: var(--qq-text-4);
	}
</style>
