import { api } from './api'
import { setAuthToken, takeLinkLogin } from './auth'

// 两个页面都在 React 挂载前启动一次，避免 StrictMode 重复换票或先订阅旧账号。
export function startLinkLogin(): Promise<void> | undefined {
  const link = takeLinkLogin()
  if (!link) return
  const { token, xswtoken } = link
  if (!token || !xswtoken) return Promise.reject(new Error('免密链接不完整，请重新获取链接。'))
  return api.loginLink(token, xswtoken).then(result => {
    if (!result.ok) {
      throw new Error(String(result.error || result.message || result.msg || '免密登录失败，请重新获取链接。'))
    }
    setAuthToken(token)
  })
}
