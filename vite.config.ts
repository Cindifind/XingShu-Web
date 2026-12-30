import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Java 网关把构建产物挂在 /app/ 下；部署到站点根目录（EdgeOne 等）时用
  // `npm run build:root`（= vite build --base=/），资源/图标会改成 /assets、/brand。
  base: '/app/',
  plugins: [react()],
  build: {
    outDir: 'app',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        play: resolve(__dirname, 'play.html'),
        library: resolve(__dirname, 'library.html'),
      },
    },
  },
  server: {
    port: 5173,
    // 页面已直连公网网关（src/shared/config.ts），代理只当兜底：
    // 万一还有相对 /api 请求，也别再落到不存在的 127.0.0.1:32112 上。
    proxy: {
      '/api': {
        target: 'https://astral.muqingxi.com:33221',
        changeOrigin: true,
        ws: true,
      },
      '/xingshu': {
        target: 'https://astral.muqingxi.com:33221',
        changeOrigin: true,
      },
    },
  },
});
