import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import react from '@vitejs/plugin-react';

// 三个 project：领域包用 node（起得快、不装 DOM），ui-kit 的 Vue / React 两份展示件各用 jsdom。
// 分开的好处是改一个 Vue 组件不会顺手把 React 的测试也跑一遍，失败时也能一眼看出是哪一端。
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'domain',
          environment: 'node',
          include: ['packages/*/src/**/*.test.ts', '!packages/ui-kit/**'],
        },
      },
      {
        extends: true,
        plugins: [vue()],
        test: {
          name: 'ui-vue',
          environment: 'jsdom',
          include: ['packages/ui-kit/src/vue/**/*.test.ts'],
        },
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: 'ui-react',
          environment: 'jsdom',
          include: ['packages/ui-kit/src/react/**/*.test.tsx'],
        },
      },
    ],
  },
});
