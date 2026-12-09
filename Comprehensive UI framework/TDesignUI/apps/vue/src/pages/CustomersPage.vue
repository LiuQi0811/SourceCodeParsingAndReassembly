<script setup lang="ts">
// 手写层：生成器只写 CustomersPage.gen.vue，这个文件永远不会被覆盖。
// 要加标题区、额外按钮、埋点，就在这里包一层；要彻底改版式，直接替换实现。
import CustomersPageGen from './CustomersPage.gen.vue';
</script>

<template>
  <CustomersPageGen />
</template>
