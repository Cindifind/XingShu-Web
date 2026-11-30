import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

/**
 * 前端源码就在 Spring 的 static/ 目录里，构建产物落到 static/app/：
 *   - index.html  → /app/index.html   网关页（PageController 把它发给 /）
 *   - play.html   → /app/play.html    对局页（PageController 把它发给 /play）
 * 资源路径用绝对的 /app/assets/...，所以同一份产物挂在哪个 URL 下都能跑。
 */
const root = fileURLToPath(new URL('.', import.meta.url))
const page = (name: string) => fileURLToPath(new URL(name, import.meta.url))

export default defineConfig(({ command }) => ({
  root,
  plugins: [vue()],
  // 开发态挂在站点根，生产态挂在 /app/（Spring 只用默认静态资源映射发文件）
  base: command === 'build' ? '/app/' : '/',
  build: {
    outDir: 'app',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        gate: page('index.html'),
        play: page('play.html'),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      // 开发时把 /api 转给本机 Java 网关（application.properties 里的 server.port）
      '/api': { target: 'http://127.0.0.1:32112', changeOrigin: true },
    },
  },
}))
