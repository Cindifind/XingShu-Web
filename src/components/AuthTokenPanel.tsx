import React, { useState } from 'react';
import { LogOut, Save } from 'lucide-react';
import { api } from '../shared/api';
import {
  authToken,
  clearAuthToken,
  maskToken,
  setAuthToken,
  stripAuthTokenFromUrl,
} from '../shared/auth';

export interface AuthTokenPanelProps {
  sessionKey: string;
  onSessionChange: (key: string) => void;
  onSessionsChanged?: () => void;
  onClose?: () => void;
}

/** 换绑 / 退出时把地址栏里的凭据和旧 key 一起摘掉，刷新后才不会又落回上一个账号。 */
function stripCredentialQuery(): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('authToken');
    url.searchParams.delete('key');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    /* ignore */
  }
}

/**
 * 登录对话框的主体：先填 AuthToken，再登官方服账号。
 *
 * <p>所有接口都以 AuthToken 判定账号归属，所以 token 是前提而不是可选装饰：
 * 用户填进来就存 localStorage（以此为准，覆盖 URL 带来的旧值），
 * 登录请求头立刻用它；换了一把就让页面重载，WS / 快照全部按新账号重来。
 */
export const AuthTokenPanel: React.FC<AuthTokenPanelProps> = ({
  sessionKey,
  onSessionChange,
  onSessionsChanged,
  onClose,
}) => {
  const [tokenInput, setTokenInput] = useState(() => authToken());
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const current = authToken();

  const saveToken = () => {
    const value = tokenInput.trim();
    if (!value) {
      setMsg('请先粘贴 AuthToken');
      return;
    }
    const changed = value !== current;
    setAuthToken(value);
    if (changed) {
      // 换 token 等于换账号归属：旧会话、旧 WS、地址栏里的旧 key 都该丢掉
      stripCredentialQuery();
      window.location.reload();
      return;
    }
    setMsg('AuthToken 已保存（与当前一致）');
  };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = tokenInput.trim();
    if (!token) {
      setMsg('请先填 AuthToken：账号归属以它为准');
      return;
    }
    if (!phone.trim()) {
      setMsg('请输入游戏账号手机号');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const res = await api.login('', {
        phone: phone.trim(),
        password: password || undefined,
      }, token);
      if (res.ok) {
        setAuthToken(String(res.authToken || token));
        stripAuthTokenFromUrl();
        const actualKey = String(res.key || phone.trim());
        setPassword('');
        setMsg(`已登录 ${actualKey}`);
        onSessionChange(actualKey);
        onSessionsChanged?.();
        onClose?.();
      } else {
        const reason = String(res.error || res.message || '登录失败');
        if (res.code === 403) {
          setPassword('');
          if (token === current) {
            clearAuthToken();
            stripCredentialQuery();
            window.alert(reason);
            window.location.reload();
            return;
          }
        }
        setMsg(reason);
      }
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    setMsg('');
    try {
      const key = sessionKey || phone.trim();
      if (key) await api.logout(key);
    } catch {
      // 服务端已经掉了也照样清本地
    } finally {
      clearAuthToken();
      stripCredentialQuery();
      onSessionChange('');
      setBusy(false);
      // 页面上还留着上个账号的数据，重载一次最干净（页面本身依然可见）
      window.location.reload();
    }
  };

  return (
    <div className="xs-stack" style={{ gap: 12 }}>
      <div>
        <div className="xs-section-label">AuthToken（账号归属以它为准）</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="xs-input"
            placeholder="粘贴 AuthToken"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <button type="button" className="xs-btn" onClick={saveToken} disabled={busy}>
            <Save size={13} />
            保存
          </button>
        </div>
        <div className="xs-subtext" style={{ marginTop: 6 }}>
          {current
            ? `已绑定 ${maskToken(current)}（存在本机 localStorage，刷新不丢）`
            : '未绑定：先填 AuthToken，否则登录和所有接口都会 401'}
        </div>
      </div>

      <div>
        <div className="xs-section-label">官方服账号</div>
        <form
          onSubmit={login}
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}
        >
          <input
            className="xs-input"
            placeholder="手机号（作为会话 key）"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="username"
          />
          <input
            className="xs-input"
            type="password"
            placeholder="密码（已有游戏凭证可留空）"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <button type="submit" className="xs-btn xs-btn-primary" disabled={busy}>
            {busy ? '登录中...' : '登录'}
          </button>
        </form>
      </div>

      {msg && (
        <div className="xs-badge" style={{ alignSelf: 'flex-start' }}>
          {msg}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="xs-btn" onClick={logout} disabled={busy}>
          <LogOut size={13} />
          退出登录
        </button>
      </div>
    </div>
  );
};
