import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 演示数据从 demo-domain 的 fixtures 目录出，两端共用同一份，不在各自 public 里复制
  publicDir: fileURLToPath(new URL('../../packages/demo-domain/fixtures', import.meta.url)),
  plugins: [react()],
  server: {
    // 写死端口：与 Vue 端 5180 错开，冲突时直接报错而不是静默顺延
    port: 5190,
    strictPort: true,
    open: false,
  },
});
