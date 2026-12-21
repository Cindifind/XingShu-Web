import React, { useEffect, useState } from 'react'
import { startLinkLogin } from '../shared/linkLogin'
import { gateHref } from '../shared/links'

const pending = startLinkLogin()?.then(
  () => '',
  reason => reason instanceof Error && reason.message ? reason.message : '免密登录失败，请重新获取链接。',
)

export function LoginEntry({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!pending)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!pending) return
    let active = true
    pending.then(message => {
      if (!active) return
      if (message) setError(message)
      else setReady(true)
    })
    return () => { active = false }
  }, [])
  if (ready) return <>{children}</>
  return <main style={{ maxWidth: 440, margin: '15vh auto', padding: 20 }}>
    <section className="xs-card" role={error ? 'alert' : 'status'}>
      <h2>{error ? '免密登录未完成' : '正在登录星枢…'}</h2>
      <p>{error || '正在验证账号并连接游戏服务器，请稍候。'}</p>
      {error && <a className="xs-btn xs-btn-primary" href={gateHref()}>返回大厅，使用密码登录</a>}
    </section>
  </main>
}
