import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 端口由 gen:app 分配并写死，冲突时直接报错而不是静默顺延
    port: __PORT__,
    strictPort: true,
    open: false,
  },
});
