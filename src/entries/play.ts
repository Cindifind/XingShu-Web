import { createApp } from 'vue'
import '../style.css'
import PlayView from '../views/PlayView.vue'
import { connectPresence } from '../presence'

// 对局页同样保活：与 AI 的 WebSocket 共用同一个会话和观察者计数
connectPresence()
createApp(PlayView).mount('#app')
