<script setup lang="ts">
import { Button, Select } from 'tdesign-vue-next';

// 视图条：选一个存过的视图，或者把眼前这屏存下来。查询串怎么用、存到哪，组件都不管
// props 就地声明（不从 contract 引类型）：Vue 的 SFC 编译器解析不了跨文件的 readonly 数组
const props = withDefaults(
  defineProps<{
    views: readonly { id: string; name: string }[];
    activeId?: string;
    placeholder?: string;
    saveLabel?: string;
    deleteLabel?: string;
    hint?: string;
  }>(),
  {
    activeId: '',
    placeholder: '选择视图',
    saveLabel: '存为视图',
    deleteLabel: '删除视图',
    hint: '',
  },
);

const emit = defineEmits<{ apply: [id: string]; save: []; remove: [] }>();
</script>

<template>
  <div class="tds-views">
    <Select
      v-if="props.views.length > 0"
      :value="props.activeId"
      :options="props.views.map((view) => ({ label: view.name, value: view.id }))"
      :placeholder="props.placeholder"
      size="small"
      clearable
      @change="(value: string | undefined) => value && emit('apply', value)"
    />
    <Button size="small" variant="outline" @click="emit('save')">{{ props.saveLabel }}</Button>
    <Button size="small" variant="outline" :disabled="!props.activeId" @click="emit('remove')">
      {{ props.deleteLabel }}
    </Button>
    <span v-if="props.hint" class="tds-hint">{{ props.hint }}</span>
  </div>
</template>
