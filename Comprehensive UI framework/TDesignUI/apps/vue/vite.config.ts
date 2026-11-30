import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import AutoImport from 'unplugin-auto-import/vite';
import Components from 'unplugin-vue-components/vite';
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver';

export default defineConfig({
  // 演示数据从 demo-domain 的 fixtures 目录出，两端共用同一份，不在各自 public 里复制
  publicDir: fileURLToPath(new URL('../../packages/demo-domain/fixtures', import.meta.url)),
  plugins: [
    vue(),
    vueJsx(),
    AutoImport({
      imports: ['vue'],
      resolvers: [
        TDesignResolver({
          library: 'vue-next',
        }),
      ],
      dts: 'auto-imports.d.ts',
    }),
    Components({
      resolvers: [
        TDesignResolver({
          library: 'vue-next',
        }),
      ],
      dts: 'components.d.ts',
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // 写死端口：5173~5175 常驻被其他项目占用，这里固定 5180 并禁止顺延
    port: 5180,
    strictPort: true,
    open: false,
  },
});
