import React, { useEffect, useState } from 'react';
import {
  Bot,
  Gamepad2,
  Map as MapIcon,
  Palette,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api, type SessionSummary } from '../shared/api';
import { AuthTokenPanel } from './AuthTokenPanel';
import { authToken, maskToken } from '../shared/auth';
import { apiBase, assetUrl } from '../shared/config';
import { gateHref, playHref } from '../shared/links';

export type NavTab = 'gate' | 'play' | 'preview';
export type ThemeKind = 'rose' | 'azure' | 'obsidian';

export interface TopNavShellProps {
  activeTab: NavTab;
  sessionKey: string;
  onSessionChange: (nextKey: string) => void;
  wsState: 'connecting' | 'open' | 'closed';
  /** 页脚连接文案：对局页 / 开房页都走 SSE（/api/sse），不再连 AI 的 ws；默认 ws */
  linkKind?: 'ws' | 'sse';
  connectedNick?: string;
  connectedOnline?: boolean;
  children: React.ReactNode;
}

const THEME_LABELS: Record<ThemeKind, string> = {
  rose: '星樱粉',
  azure: '星海蓝',
  obsidian: '暗夜曜石',
};

export const TopNavShell: React.FC<TopNavShellProps> = ({
  activeTab,
  sessionKey,
  onSessionChange,
  wsState,
  linkKind = 'ws',
  connectedNick,
  connectedOnline,
  children,
}) => {
  const [theme, setTheme] = useState<ThemeKind>(() => {
    const saved = localStorage.getItem('xs_web_theme') as ThemeKind | null;
    return saved && saved in THEME_LABELS ? saved : 'rose';
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [tokenPreview, setTokenPreview] = useState<string>(() => authToken());

  const [aiHelpText, setAiHelpText] = useState('');
  const [illegalJson, setIllegalJson] = useState('');
  const [rawCmd, setRawCmd] = useState('');
  const [cmdResult, setCmdResult] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-xs-theme', theme);
    localStorage.setItem('xs_web_theme', theme);
  }, [theme]);

  const refreshSessions = async () => {
    // 没 token 时 /api/sessions 必然 401，干脆不请求（保存 / 换绑 token 会重载页面）
    if (!authToken()) {
      setSessions([]);
      return;
    }
    try {
      const res = await api.getSessions();
      if (res.ok) {
        setSessions(res.sessions || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshSessions();
  }, [sessionKey]);

  // 页面上的「填写 AuthToken」按钮不传 props，用一个轻量事件把对话框叫起来
  useEffect(() => {
    const open = () => {
      setTokenPreview(authToken());
      setShowAuthModal(true);
    };
    window.addEventListener('xingshu:open-login', open);
    return () => window.removeEventListener('xingshu:open-login', open);
  }, []);

  const cycleTheme = () => {
    const order: ThemeKind[] = ['rose', 'azure', 'obsidian'];
    setTheme((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  };

  const openAiDrawer = async () => {
    setShowAiModal(true);
    if (!authToken()) {
      setAiHelpText('未绑定 AuthToken：点右上角「登录」填写后再试。');
      setIllegalJson('');
      return;
    }
    try {
      const [help, ill] = await Promise.all([
        api.aiHelp(sessionKey),
        api.getIllegal(sessionKey, 12),
      ]);
      setAiHelpText(help.help || '');
      setIllegalJson(JSON.stringify(ill, null, 2));
    } catch {
      // ignore
    }
  };

  const runRawCmd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawCmd.trim()) return;
    const res = await api.aiCmd(sessionKey, rawCmd.trim());
    setCmdResult(JSON.stringify(res, null, 2));
  };

  const keyParam = sessionKey ? `key=${encodeURIComponent(sessionKey)}` : '';
  const gateUrl = gateHref(sessionKey);
  const playUrl = playHref(sessionKey);
  const previewUrl = playHref(sessionKey, { preview: true });

  // 页脚显示实际请求的网关：同源部署显示当前主机，跨源时显示 config 里配的公网地址
  const gatewayLabel = apiBase() ? apiBase().replace(/^https?:\/\//, '') : window.location.host;

  const wsLabel = !authToken()
    ? '未绑定 AuthToken'
    : wsState === 'open'
      ? (linkKind === 'sse' ? '网关 SSE 已连接' : '网关 WS 已连接')
      : wsState === 'connecting'
        ? '网关连接中...'
        : (linkKind === 'sse' ? '网关 SSE 已断开（轮询兜底中）' : '网关已断开（自动重连）');

  return (
    <div className="xs-shell">
      <header className="xs-topbar">
        <div className="xs-brand">
          <a href={gateUrl} className="xs-brand-mark" title="返回星枢网页网关">
            <img src={assetUrl('brand/xingshu-mark.svg')} alt="星枢" />
          </a>
          <span className="xs-brand-title">星枢</span>
          <span className="xs-brand-pill">
            {activeTab === 'gate' ? '网页开房' : activeTab === 'play' ? '实时棋盘' : '地格预览'}
          </span>
        </div>

        <nav className="xs-nav-pills" aria-label="主导航">
          <a href={gateUrl} className={`xs-nav-pill ${activeTab === 'gate' ? 'active' : ''}`}>
            <Server size={14} />
            <span>网关开房</span>
          </a>
          <a href={playUrl} className={`xs-nav-pill ${activeTab === 'play' ? 'active' : ''}`}>
            <Gamepad2 size={14} />
            <span>实时对局</span>
          </a>
          <a href={previewUrl} className={`xs-nav-pill ${activeTab === 'preview' ? 'active' : ''}`}>
            <MapIcon size={14} />
            <span>地格预览</span>
          </a>
          <button type="button" className="xs-nav-pill" onClick={openAiDrawer}>
            <Bot size={14} />
            <span>AI 协议调试</span>
          </button>
        </nav>

        <div className="xs-topbar-right">
          <button
            type="button"
            className="xs-top-chip"
            onClick={() => {
              setTokenPreview(authToken());
              refreshSessions();
              setShowAuthModal(true);
            }}
            title="切换或登录游戏账号会话"
          >
            <span className={`xs-dot ${connectedOnline ? 'ok' : wsState === 'open' ? 'warn' : 'off'}`} />
            <UserCheck size={13} />
            <span>
              {connectedNick
                ? `${connectedNick} (${sessionKey})`
                : sessionKey
                  ? `会话: ${sessionKey}`
                  : tokenPreview
                    ? `已绑定 ${maskToken(tokenPreview)}`
                    : '登录'}
            </span>
          </button>

          <button type="button" className="xs-top-chip" onClick={cycleTheme} title="切换主题配色">
            <Palette size={13} />
            <span>{THEME_LABELS[theme]}</span>
          </button>
        </div>
      </header>

      <main className="xs-main">{children}</main>

      <footer className="xs-statusbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className={`xs-dot ${wsState === 'open' ? 'ok' : 'warn'}`} />
            {wsLabel}
          </span>
          <span>·</span>
          <span>接口 {gatewayLabel}</span>
          {connectedNick ? (
            <>
              <span>·</span>
              <span>已登录：{connectedNick}</span>
            </>
          ) : null}
        </div>
        <div>{THEME_LABELS[theme]} · 星枢网页版</div>
      </footer>

      {showAuthModal && (
        <div className="xs-modal-backdrop" onClick={() => setShowAuthModal(false)}>
          <div className="xs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="xs-card-header">
              <div className="xs-card-title">
                <UserCheck size={16} />
                <span>登录 · AuthToken</span>
              </div>
              <button type="button" className="xs-btn xs-btn-sm" onClick={() => setShowAuthModal(false)}>
                <X size={14} />
                关闭
              </button>
            </div>

            <p className="xs-subtext" style={{ marginTop: 0 }}>
              所有接口都以 AuthToken 判定账号归属；下面填的会存在本机，之后以它为准。
              同一账号已在 PC / 手机客户端在线时再次登录会互相顶号，建议用测试小号。
            </p>

            <AuthTokenPanel
              sessionKey={sessionKey}
              onSessionChange={onSessionChange}
              onSessionsChanged={refreshSessions}
              onClose={() => setShowAuthModal(false)}
            />

            <div className="xs-section-label" style={{ marginTop: 16 }}>
              会话（{sessions.length}）
            </div>
            <div className="xs-stack" style={{ gap: 8 }}>
              {sessions.map((s) => (
                <div key={s.key} className="xs-room-item">
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>
                      {s.nick || s.key}{' '}
                      <span className={`xs-badge ${s.connected ? 'ok' : 'neutral'}`}>
                        {s.connected ? `${s.phase} · ${s.pingMs}ms` : s.phase}
                      </span>
                      {s.key === sessionKey && <span className="xs-badge" style={{ marginLeft: 6 }}>当前视图</span>}
                    </div>
                    <div className="xs-subtext">
                      key={s.key} · UID={s.accountId || '-'} · 房间={s.roomId || '未进房'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="xs-btn xs-btn-sm"
                      onClick={() => {
                        onSessionChange(s.key);
                        setShowAuthModal(false);
                      }}
                    >
                      切换
                    </button>
                    {s.connected ? (
                      <button
                        type="button"
                        className="xs-btn xs-btn-sm"
                        onClick={async () => {
                          await api.logout(s.key);
                          refreshSessions();
                        }}
                      >
                        登出
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="xs-btn xs-btn-sm"
                        onClick={async () => {
                          await api.reconnect(s.key);
                          refreshSessions();
                        }}
                      >
                        <RefreshCw size={12} />
                        重连
                      </button>
                    )}
                    <button
                      type="button"
                      className="xs-btn xs-btn-sm"
                      onClick={async () => {
                        await api.deleteSession(s.key);
                        if (sessionKey === s.key) onSessionChange('');
                        refreshSessions();
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showAiModal && (
        <div className="xs-modal-backdrop" onClick={() => setShowAiModal(false)}>
          <div className="xs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="xs-card-header">
              <div className="xs-card-title">
                <Terminal size={16} />
                <span>AI 协议与网关调试（ws://.../api/ai/ws{keyParam ? `?${keyParam}` : ''}）</span>
              </div>
              <button type="button" className="xs-btn xs-btn-sm" onClick={() => setShowAiModal(false)}>
                <X size={14} />
                关闭
              </button>
            </div>

            <form onSubmit={runRawCmd} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input
                className="xs-input"
                placeholder="输入指令，例如 help / rooms:4 / mk:4:82017 / mv:15"
                value={rawCmd}
                onChange={(e) => setRawCmd(e.target.value)}
              />
              <button type="submit" className="xs-btn xs-btn-primary">
                发送指令
              </button>
            </form>

            {cmdResult && (
              <div style={{ marginBottom: 12 }}>
                <div className="xs-section-label">执行结果</div>
                <pre className="xs-code">{cmdResult}</pre>
              </div>
            )}

            <div className="xs-section-label">AI 指令说明 (/api/ai/help)</div>
            <pre className="xs-code" style={{ maxHeight: 220 }}>{aiHelpText || '加载中...'}</pre>

            <div className="xs-section-label">最近非法/异常操作记录 (/api/illegal)</div>
            <pre className="xs-code" style={{ maxHeight: 160 }}>{illegalJson || '无'}</pre>
          </div>
        </div>
      )}
    </div>
  );
};
