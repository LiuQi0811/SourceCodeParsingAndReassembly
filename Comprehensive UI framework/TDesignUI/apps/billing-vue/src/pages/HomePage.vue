<script lang="ts" setup>
import { PageHero } from '@tdesignui/ui-kit/vue';

// ref / computed / onUnmounted 由 unplugin-auto-import 自动注入，无需手动 import

const steps = [
  '数据与状态机写在 packages/billing-domain（含单测）',
  '渲染在 src/pages/BillsPage.vue，只订阅快照',
  '新页面只需两处：pages 里加文件、router.ts 的 ROUTES 里登记',
];
</script>

<template>
  <div class="tds-page">
    <PageHero
      align="center"
      title="账单中心"
      subtitle="示例应用：账单数据、筛选与收款汇总在 @tdesignui/billing-domain，Vue 与 React 各写一份渲染"
    />

    <div class="tds-stack">
      <t-card :bordered="true" title="接下来做什么">
        <t-space direction="vertical" size="12px">
          <t-tag v-for="(step, index) in steps" :key="step" variant="light" theme="primary">
            {{ index + 1 }}. {{ step }}
          </t-tag>
        </t-space>
      </t-card>

      <t-alert
        theme="info"
        message="导航到「账单」查看列表示例：筛选、收款概览、标记已收，全部由领域包驱动"
      />
    </div>
  </div>
</template>
