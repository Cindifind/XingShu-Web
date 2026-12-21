import React, { useEffect, useState } from 'react';
import { LogOut, Save, Sparkles } from 'lucide-react';
import { api, type StateResponse } from '../shared/api';
import { apiBase, resetRoutes } from '../shared/config';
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

/**
 * 登录对话框的主体：
 * 1. 先绑定 AuthToken（在星枢 QQ 机器人私聊发送「趴网页」即可获取直连链接/令牌）；
 * 2. 若后端接入了星枢授权中心（xingshu-auth），可直接「一键免密全渠道上线」；
 * 3. 同时完整保留原版 Feimo 手机号 + 密码备用登录入口。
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

  const loginWithAuth = async () => {
    const token = tokenInput.trim();
    if (!token) {
      setMsg('请先在星枢 QQ 机器人发送「趴网页」获取并粘贴 AuthToken');
      return;
    }
    const switchedToken = token !== current;
    if (switchedToken) {
      resetRoutes();
      setAuthToken(token);
      stripAuthTokenFromUrl();
    }
    setBusy(true);
    setMsg('');
    try {
      const res = await api.loginAuth('');
      if (res.ok) {
        const actualKey = String(res.key || (res.uid ? `uid${res.uid}` : sessionKey));
        setMsg(`已通过星枢授权上线 ${actualKey}`);
        onSessionChange(actualKey);
        onSessionsChanged?.();
        if (switchedToken) {
          stripCredentialQuery();
          window.location.reload();
          return;
        }
        onClose?.();
      } else {
        setMsg(String(res.error || res.message || res.msg || '星枢免密上线失败'));
      }
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusy(false);
    }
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

      <div
        style={{
          padding: '10px 12px',
          borderRadius: 12,
          border: '1px solid rgba(var(--xs-3-rgb), 0.28)',
          background: 'rgba(var(--xs-3-rgb), 0.06)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div className="xs-section-label" style={{ margin: 0 }}>
          2. 星枢 QQ 授权一键上线（推荐 · 全渠道免密）
        </div>
        <div className="xs-subtext">
          直接复用 QQ「趴登录」已授权的 Steam / TapTap / B站 / WeGame / 手机渠道凭证连接官服，无需输入手机号与密码。
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="xs-btn xs-btn-primary"
            onClick={loginWithAuth}
            disabled={busy || !tokenInput.trim()}
          >
            <Sparkles size={14} />
            {busy ? '正在换票连接...' : '星枢授权一键上线'}
          </button>
          {authState?.canExternalLogin && (
            <span className="xs-badge ok">当前网关支持全渠道免密</span>
          )}
        </div>
      </div>

      <div>
        <div className="xs-section-label">备用：Feimo 手机号密码登录</div>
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
