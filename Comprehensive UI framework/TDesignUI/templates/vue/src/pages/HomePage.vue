<script lang="ts" setup>
// ref / computed / onUnmounted 由 unplugin-auto-import 自动注入，无需手动 import

const steps = [
  '在 src/pages 下新建页面',
  '在 src/router.ts 的 ROUTES 里登记路径',
  '业务规则写进 packages/shared 或你自己的领域包，页面只负责渲染',
];
</script>

<template>
  <div class="tds-page">
    <header class="tds-hero">
      <h1>__APP_TITLE__</h1>
      <p>这是一个由 gen:app 生成的空白应用，只带壳、主题和一条路由</p>
    </header>

    <div class="tds-stack">
      <t-card :bordered="true" title="接下来做什么">
        <t-space direction="vertical" size="12px">
          <t-tag v-for="(step, index) in steps" :key="step" variant="light" theme="primary">
            {{ index + 1 }}. {{ step }}
          </t-tag>
        </t-space>
      </t-card>

      <t-alert theme="info" message="领域逻辑请放 packages/shared（任何应用都用得上）或新建自己的领域包，不要写进页面" />
    </div>
  </div>
</template>
