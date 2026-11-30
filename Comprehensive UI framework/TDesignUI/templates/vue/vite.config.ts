import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import AutoImport from 'unplugin-auto-import/vite';
import Components from 'unplugin-vue-components/vite';
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver';

export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    AutoImport({
      imports: ['vue'],
      resolvers: [TDesignResolver({ library: 'vue-next' })],
      dts: 'auto-imports.d.ts',
    }),
    Components({
      resolvers: [TDesignResolver({ library: 'vue-next' })],
      dts: 'components.d.ts',
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // 端口由 gen:app 分配并写死，冲突时直接报错而不是静默顺延
    port: __PORT__,
    strictPort: true,
    open: false,
  },
});
