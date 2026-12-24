<script setup lang="ts">
import { computed, ref } from 'vue';
import { Button, Input, Select } from 'tdesign-vue-next';

// 视图条：选一个存过的视图、把眼前这屏存下来、改名或删掉。查询串怎么用、存到哪，组件都不管
// props 就地声明（不从 contract 引类型）：Vue 的 SFC 编译器解析不了跨文件的 readonly 数组
const props = withDefaults(
  defineProps<{
    views: readonly { id: string; name: string; pinned?: boolean }[];
    sharedViews?: readonly {
      id: string;
      name: string;
      ownerLabel?: string;
      ownerName?: string;
      mine?: boolean;
    }[];
    activeId?: string;
    activeSharedId?: string;
    placeholder?: string;
    defaultName?: string;
    saveLabel?: string;
    renameLabel?: string;
    pinLabel?: string;
    unpinLabel?: string;
    moveUpLabel?: string;
    moveDownLabel?: string;
    deleteLabel?: string;
    shareLabel?: string;
    unshareLabel?: string;
    sharedPrefix?: string;
    sharedHint?: string;
    hint?: string;
  }>(),
  {
    sharedViews: () => [],
    activeId: '',
    activeSharedId: '',
    placeholder: '选择视图',
    defaultName: '',
    saveLabel: '存为视图',
    renameLabel: '重命名',
    pinLabel: '置顶',
    unpinLabel: '取消置顶',
    moveUpLabel: '上移',
    moveDownLabel: '下移',
    deleteLabel: '删除视图',
    shareLabel: '共享给同事',
    unshareLabel: '取消共享',
    sharedPrefix: '共享 · ',
    sharedHint: '同事共享的视图，只能套用',
    hint: '',
  },
);

const emit = defineEmits<{
  apply: [id: string];
  save: [name: string];
  rename: [id: string, name: string];
  pin: [id: string, pinned: boolean];
  move: [id: string, offset: number];
  remove: [];
  publish: [id: string];
  unpublish: [id: string];
}>();

const activeIndex = computed(() => props.views.findIndex((view) => view.id === props.activeId));
// 当前视图是否已置顶：按钮文案与动作都跟着它翻，不用页面再传一份状态
const activePinned = computed(() => props.views[activeIndex.value]?.pinned === true);

/*
 * 下拉里两段：自己的（带「置顶 · 」前缀）和别人的（带「共享 · 」前缀）。
 * 共享条的 value 加 `shared:` 前缀，是因为 id 可能和自己那条同名——
 * 自己发布的共享视图，两条 id 是一模一样的。
 */
const options = computed(() => [
  ...props.views.map((view) => ({
    label: view.pinned ? `置顶 · ${view.name}` : view.name,
    value: view.id,
  })),
  ...props.sharedViews.map((view) => ({
    label: `${props.sharedPrefix}${view.name}`,
    value: `shared:${view.id}`,
  })),
]);
const selectValue = computed(() =>
  props.activeSharedId ? `shared:${props.activeSharedId}` : props.activeId,
);
const activeShared = computed(() =>
  props.sharedViews.find((view) => view.id === props.activeSharedId),
);
// 当前这条自己存过的视图，是不是已经发布出去了（发布后共享区里会有一条同 id 的 mine）
const activePublished = computed(
  () =>
    Boolean(props.activeId) &&
    props.sharedViews.some((view) => view.id === props.activeId && view.mine === true),
);

function applyOption(value?: string) {
  if (!value) return;
  emit('apply', value.startsWith('shared:') ? value.slice('shared:'.length) : value);
}

// 改名与存视图共用一行内联输入：默认名照筛选拼，回车或点「保存」提交
const editing = ref<'' | 'save' | 'rename'>('');
const draft = ref('');
const nameError = ref('');

function begin(mode: 'save' | 'rename') {
  if (mode === 'rename' && !props.activeId) return;
  editing.value = mode;
  draft.value =
    mode === 'save'
      ? props.defaultName
      : (props.views.find((view) => view.id === props.activeId)?.name ?? '');
  nameError.value = '';
}

function submit() {
  const name = draft.value.trim();
  if (name === '') {
    nameError.value = '名字不能为空';
    return;
  }
  if (name.length > 30) {
    nameError.value = '名字最多 30 字';
    return;
  }
  // 存视图允许和旧名相同（页面会覆盖同名那条）；改名不许撞上别人，否则两条视图分不清
  if (
    editing.value === 'rename' &&
    props.views.some((view) => view.name === name && view.id !== props.activeId)
  ) {
    nameError.value = '已有同名视图';
    return;
  }
  if (editing.value === 'save') emit('save', name);
  else emit('rename', props.activeId, name);
  editing.value = '';
  nameError.value = '';
}
</script>

<template>
  <div class="tds-views">
    <Select
      v-if="(props.views.length > 0 || props.sharedViews.length > 0) && !editing"
      :value="selectValue"
      :options="options"
      :placeholder="props.placeholder"
      size="small"
      clearable
      @change="applyOption"
    />
    <template v-if="editing">
      <Input
        v-model="draft"
        size="small"
        class="tds-views-input"
        placeholder="视图名字"
        autofocus
        @enter="submit"
      />
      <Button size="small" theme="primary" variant="base" @click="submit">保存</Button>
      <Button size="small" variant="outline" @click="editing = ''">取消</Button>
    </template>
    <template v-else>
      <Button size="small" variant="outline" @click="begin('save')">{{ props.saveLabel }}</Button>
      <!-- 选中共享条：只有一句说明（自己的那条还多一个「取消共享」），改名挪位删除都不该出现 -->
      <template v-if="activeShared">
        <span class="tds-hint">{{ props.sharedHint }}</span>
        <Button
          v-if="activeShared.mine"
          size="small"
          variant="outline"
          @click="emit('unpublish', activeShared.id)"
        >
          {{ props.unshareLabel }}
        </Button>
      </template>
      <!-- 没选中视图时，改名 / 置顶 / 上下移 / 删除 全是灰的死按钮：
           一排灰按钮只让标题栏显得吵，选中视图后再一起出现 -->
      <template v-else-if="props.activeId">
        <Button size="small" variant="outline" @click="begin('rename')">
          {{ props.renameLabel }}
        </Button>
        <Button size="small" variant="outline" @click="emit('pin', props.activeId, !activePinned)">
          {{ activePinned ? props.unpinLabel : props.pinLabel }}
        </Button>
        <Button
          size="small"
          variant="outline"
          :disabled="activeIndex <= 0"
          @click="emit('move', props.activeId, -1)"
        >
          {{ props.moveUpLabel }}
        </Button>
        <Button
          size="small"
          variant="outline"
          :disabled="activeIndex < 0 || activeIndex >= props.views.length - 1"
          @click="emit('move', props.activeId, 1)"
        >
          {{ props.moveDownLabel }}
        </Button>
        <!-- 共享 / 取消共享：同一条按钮按「有没有发布过」翻文案 -->
        <Button
          size="small"
          variant="outline"
          @click="
            activePublished ? emit('unpublish', props.activeId) : emit('publish', props.activeId)
          "
        >
          {{ activePublished ? props.unshareLabel : props.shareLabel }}
        </Button>
        <Button size="small" variant="outline" @click="emit('remove')">
          {{ props.deleteLabel }}
        </Button>
      </template>
    </template>
    <span v-if="nameError || props.hint" class="tds-hint" :class="{ 'tds-hint-error': nameError }">
      {{ nameError || props.hint }}
    </span>
  </div>
</template>
