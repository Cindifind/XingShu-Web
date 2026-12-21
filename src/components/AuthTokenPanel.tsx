import React, { useEffect, useState } from 'react';
import { LogOut, Save } from 'lucide-react';
import { api, type StateResponse } from '../shared/api';
import { apiBase } from '../shared/config';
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

const CHANNEL_LABELS: Record<string, string> = {
  STEAM_CN: 'Steam 国服',
  TAPTAP: 'TapTap',
  BILIBILI: '哔哩哔哩',
  WEGAME: 'WeGame',
  PHONE_CN: 'Feimo 通行证',
  XIAOMI: '小米渠道',
  OPPO: 'OPPO 渠道',
  VIVO: 'vivo 渠道',
  M4399: '4399 渠道',
};

function formatChannel(platform?: string): string {
  const key = (platform || '').trim().toUpperCase();
  return CHANNEL_LABELS[key] || key;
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

/** 网页登录保留原有手机号密码与已保存的游戏凭据续登。 */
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
  const [authState, setAuthState] = useState<StateResponse | null>(null);

  const current = authToken();

  useEffect(() => {
    if (!current) {
      setAuthState(null);
      return;
    }
    let alive = true;
    api.getState(sessionKey).then((res) => {
      if (alive && res && !res.error) setAuthState(res);
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, [current, sessionKey]);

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
      if (current) await api.logout(sessionKey);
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

  const authSummary = authState?.authUid
    ? `${authState.authNick || '已授权玩家'} · UID ${authState.authUid}${
        authState.authPlatform ? ` · ${formatChannel(authState.authPlatform)}` : ''
      }`
    : '';

  return (
    <div className="xs-stack" style={{ gap: 12 }}>
      <div>
        <div className="xs-section-label">1. 星枢 AuthToken（在 QQ 私聊发送「趴网页」获取）</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="xs-input"
            placeholder="粘贴星枢 QQ 机器人私聊下发的 AuthToken"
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
            ? `已绑定 ${maskToken(current)}${authSummary ? `（${authSummary}）` : '（存在本机 localStorage，刷新不丢）'}`
            : '未绑定：先在 QQ 发送「趴登录」授权，再发「趴网页」私聊领取专属入口或令牌'}
          {apiBase() ? ` · 网关 ${apiBase().replace(/^https?:\/\//, '')}` : ''}
        </div>
      </div>

      <div className="xs-subtext">已收到免密链接？直接打开链接即可登录，无需填写手机号和密码。</div>
      <div>
        <div className="xs-section-label">2. Feimo 手机号密码登录</div>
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
          <button type="submit" className="xs-btn" disabled={busy}>
            {busy ? '登录中...' : '密码登录'}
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
