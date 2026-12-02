<script setup lang="ts">
// 手写层：生成器只写 TicketsPage.gen.vue，这个文件永远不会被覆盖。
// 要加标题区、额外按钮、埋点，就在这里包一层；要彻底改版式，直接替换实现。
import TicketsPageGen from './TicketsPage.gen.vue';
import type { ListColumn } from '@tdesignui/ui-kit/contract';
import type { TicketItem } from '@tdesignui/demo-domain';

// 示例：不改生成物，给列表补一列「备注」（导出 CSV 会一起带上）
const extraColumns: ListColumn<TicketItem>[] = [{ key: 'note', label: '备注' }];
</script>

<template>
  <TicketsPageGen :extra-columns="extraColumns" />
</template>
