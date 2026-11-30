import { createApp } from 'vue'
import '../style.css'
import GateView from '../views/GateView.vue'
import { connectPresence } from '../presence'

// 打开页面就挂上 SSE：关页面 / 断网 60 秒且没有 AI 连接时才允许服务器退房
connectPresence()
createApp(GateView).mount('#app')
