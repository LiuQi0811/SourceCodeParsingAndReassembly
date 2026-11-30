import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import vue from 'eslint-plugin-vue';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

/** Vue 端这些 API 由 unplugin-auto-import 自动注入，不需要手写 import */
const autoImports = {
  ref: 'readonly',
  computed: 'readonly',
  watch: 'readonly',
  reactive: 'readonly',
  toRefs: 'readonly',
  onMounted: 'readonly',
  onUnmounted: 'readonly',
  nextTick: 'readonly',
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/auto-imports.d.ts',
      '**/components.d.ts',
      // 模板带 __TOKEN__ 占位符，静态检查会误报；生成后的应用会被正常检查
      'templates/**',
    ],
  },

  // 通用规则
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Vue 应用（通配 apps/*，新脚手架生成的应用自动纳入检查）
  ...vue.configs['flat/recommended'],
  {
    files: ['apps/*/src/**/*.{ts,vue}'],
    languageOptions: {
      globals: { ...globals.browser, ...autoImports },
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
        sourceType: 'module',
      },
    },
    rules: {
      // App.vue / HomePage.vue 这类单词组件名在本项目是常态
      'vue/multi-word-component-names': 'off',
    },
  },

  // ui-kit 里的 Vue 展示件：同样是 .vue + <script setup lang="ts">，需要 TS 解析器
  {
    files: ['packages/ui-kit/src/vue/**/*.vue'],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
        sourceType: 'module',
      },
    },
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },

  // React 应用（同样通配 apps/*）
  {
    files: ['apps/*/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },

  // packages / 脚手架脚本 / 配置文件：纯 TS 或 Node 脚本，跑在 Node 里
  {
    files: ['packages/**/*.ts', 'scripts/**/*.mjs', 'vitest.config.ts', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },

  // 放在最后：关掉所有和 Prettier 冲突的格式规则
  prettier,
);
