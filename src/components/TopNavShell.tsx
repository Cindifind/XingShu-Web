import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Gamepad2,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Server,
  Sun,
  Terminal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api, type SessionSummary } from '../shared/api';
import { AuthTokenPanel } from './AuthTokenPanel';
import { authToken, maskToken } from '../shared/auth';
import { apiBase, assetUrl, wsUrl, sessionBase } from '../shared/config';
import { gateHref, playHref } from '../shared/links';

export type NavTab = 'gate' | 'play' | 'preview';
export type ThemeKind = 'light' | 'twilight';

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
  light: '昼印白',
  twilight: '暮星夜',
};

function loadInitialTheme(): ThemeKind {
  try {
    const saved = localStorage.getItem('xs_atelier_theme');
    if (saved === 'light' || saved === 'twilight') return saved;
    const legacy = localStorage.getItem('xs_web_theme');
    if (legacy === 'obsidian') return 'twilight';
  } catch {
    // ignore
  }
  return 'light';
}

type AiWsState = 'idle' | 'connecting' | 'open' | 'closed';
type AiFrameDir = 'in' | 'out' | 'sys';

interface AiFrame {
  id: number;
  dir: AiFrameDir;
  time: string;
  kind: string;
  text: string;
}

const AI_WS_STATE_LABEL: Record<AiWsState, string> = {
  idle: '未连接',
  connecting: '连接中',
  open: '已连接',
  closed: '已断开',
};

/** WS 调试日志最多保留多少帧：turn 帧带全量 context，不截会越滚越卡 */
const MAX_AI_FRAMES = 200;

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
  const [theme, setTheme] = useState<ThemeKind>(loadInitialTheme);
  const scrollFillRef = useRef<HTMLDivElement | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  /** AI 调试是整页页签，不是弹窗 */
  const [aiTabOpen, setAiTabOpen] = useState(false);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [tokenPreview, setTokenPreview] = useState<string>(() => authToken());

  const [aiHelpText, setAiHelpText] = useState('');
  const [illegalJson, setIllegalJson] = useState('');
  const [rawCmd, setRawCmd] = useState('');
  const [aiWsState, setAiWsState] = useState<AiWsState>('idle');
  const [aiFrames, setAiFrames] = useState<AiFrame[]>([]);

  const aiWsRef = useRef<WebSocket | null>(null);
  const aiRetryRef = useRef<number | undefined>(undefined);
  const aiModalOpenRef = useRef(false);
  const aiFrameIdRef = useRef(0);
  const aiLogBoxRef = useRef<HTMLDivElement | null>(null);
  /** 日志区是否贴底：用户上翻查看历史时不强行拉回底部 */
  const aiStickBottomRef = useRef(true);
  /** 最新的连接函数：onclose 里的自动重连要拿到当前 sessionKey / token */
  const connectAiWsRef = useRef<() => void>(() => {});

  useEffect(() => {
    document.documentElement.setAttribute('data-atelier-theme', theme);
    document.documentElement.setAttribute('data-xs-theme', theme === 'twilight' ? 'obsidian' : 'rose');
    try {
      localStorage.setItem('xs_atelier_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const updateRail = () => {
      const fill = scrollFillRef.current;
      if (!fill) return;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.max(0, (window.scrollY / max) * 100));
      fill.style.width = `${pct.toFixed(1)}%`;
    };
    window.addEventListener('scroll', updateRail, { passive: true });
    updateRail();
    return () => window.removeEventListener('scroll', updateRail);
  }, []);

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
    setTheme((prev) => (prev === 'light' ? 'twilight' : 'light'));
  };

  const appendAiFrame = (dir: AiFrameDir, kind: string, text: string) => {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setAiFrames((prev) => {
      const next = [...prev, { id: ++aiFrameIdRef.current, dir, time, kind, text }];
      return next.length > MAX_AI_FRAMES ? next.slice(-MAX_AI_FRAMES) : next;
    });
  };

  /**
   * 打开调试弹窗即连 /api/ai/ws：token 挂 query（浏览器 WebSocket 设不了自定义头），
   * 会话 key 可省略，由服务端按 token 归属解析。
   */
  const connectAiWs = async () => {
    if (!aiModalOpenRef.current) return;
    const existing = aiWsRef.current;
    if (existing && (existing.readyState === WebSocket.CONNECTING || existing.readyState === WebSocket.OPEN)) {
      return;
    }
    window.clearTimeout(aiRetryRef.current);
    const token = authToken();
    if (!token) {
      setAiWsState('idle');
      appendAiFrame('sys', 'auth', '未绑定 AuthToken：先点右上角「登录」填写后再试');
      return;
    }
    const params = new URLSearchParams();
    if (sessionKey) params.set('key', sessionKey);
    params.set('authToken', token);
    let sock: WebSocket;
    try {
      const base = await sessionBase(token);
      if (!aiModalOpenRef.current || token !== authToken() || aiWsRef.current !== existing) return;
      sock = new WebSocket(wsUrl(`/api/ai/ws?${params.toString()}`, base));
    } catch (err) {
      setAiWsState('closed');
      appendAiFrame('sys', 'error', `无法建立连接：${(err as Error)?.message || err}`);
      return;
    }
    aiWsRef.current = sock;
    setAiWsState('connecting');
    appendAiFrame(
      'sys',
      'connect',
      `连接 /api/ai/ws${sessionKey ? `?key=${encodeURIComponent(sessionKey)}` : ''}`,
    );

    sock.onopen = () => {
      if (aiWsRef.current !== sock) return;
      setAiWsState('open');
      appendAiFrame('sys', 'open', 'WebSocket 已连接');
    };
    sock.onmessage = (ev) => {
      if (aiWsRef.current !== sock) return;
      const text = typeof ev.data === 'string' ? ev.data : '[binary frame]';
      let kind = 'raw';
      try {
        const frame = JSON.parse(text) as { t?: unknown; help?: unknown };
        kind = typeof frame.t === 'string' ? frame.t : 'json';
        // hello 帧自带完整指令说明，直接填到下方折叠区
        if (frame.t === 'hello' && typeof frame.help === 'string') setAiHelpText(frame.help);
      } catch {
        // 非 JSON 原样展示
      }
      appendAiFrame('in', kind, text);
    };
    sock.onerror = () => {
      if (aiWsRef.current !== sock) return;
      appendAiFrame('sys', 'error', 'WebSocket 传输错误');
    };
    sock.onclose = (ev) => {
      if (aiWsRef.current !== sock) return;
      aiWsRef.current = null;
      setAiWsState('closed');
      appendAiFrame('sys', 'close', `连接已断开（code=${ev.code}${ev.reason ? `，${ev.reason}` : ''}）`);
      // 4001/4003 = token 无效或账号不匹配，重连也没用；其余弹窗还开着就 3 秒后再试
      const authFailed = ev.code === 4001 || ev.code === 4003;
      if (aiModalOpenRef.current && !authFailed) {
        aiRetryRef.current = window.setTimeout(() => connectAiWsRef.current(), 3000);
      }
    };
  };
  connectAiWsRef.current = connectAiWs;

  // 打开 AI 页签即建连；切回其他页签 / 切会话时主动断开（onclose 置空，避免触发自动重连）
  useEffect(() => {
    if (!aiTabOpen) return;
    aiModalOpenRef.current = true;
    // StrictMode 下 effect 会 mount→cleanup→mount，延时一拍避免白连一次
    const timer = window.setTimeout(() => connectAiWsRef.current(), 0);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(aiRetryRef.current);
      aiModalOpenRef.current = false;
      const sock = aiWsRef.current;
      aiWsRef.current = null;
      if (sock) {
        sock.onopen = null;
        sock.onmessage = null;
        sock.onerror = null;
        sock.onclose = null;
        try {
          sock.close();
        } catch {
          // 已经断开
        }
      }
      setAiWsState('idle');
    };
  }, [aiTabOpen, sessionKey]);

  // 贴底跟随：只有用户已经滚到接近底部时新帧才自动滚动，上翻查历史不被打断
  const handleAiLogScroll = () => {
    const box = aiLogBoxRef.current;
    if (!box) return;
    aiStickBottomRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  };

  // 切到 AI 页签时重新贴底
  useEffect(() => {
    if (aiTabOpen) aiStickBottomRef.current = true;
  }, [aiTabOpen]);

  useEffect(() => {
    const box = aiLogBoxRef.current;
    if (box && aiStickBottomRef.current) box.scrollTop = box.scrollHeight;
  }, [aiFrames, aiTabOpen]);

  /** 手动重连：先舍掉旧连接（回调置空，不触发自动重连），再建新连接 */
  const reconnectAiWs = () => {
    const sock = aiWsRef.current;
    aiWsRef.current = null;
    if (sock) {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close();
      } catch {
        // 已经断开
      }
    }
    connectAiWsRef.current();
  };

  const sendAiCmd = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = rawCmd.trim();
    if (!cmd) return;
    const sock = aiWsRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) {
      appendAiFrame('sys', 'error', 'WS 未连接，指令未发送（可点「重连」）');
      return;
    }
    sock.send(cmd);
    appendAiFrame('out', 'cmd', cmd);
    setRawCmd('');
    // 刚发完指令，拉回底部看回执
    aiStickBottomRef.current = true;
  };

  const openAiTab = async () => {
    setAiTabOpen(true);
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

  const keyParam = sessionKey ? `key=${encodeURIComponent(sessionKey)}` : '';
  const aiWsAddr = `/api/ai/ws${keyParam ? `?${keyParam}` : ''}`;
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
    <div className={`xs-shell${aiTabOpen ? ' xs-shell-ai' : ''}`} data-atelier-theme={theme}>
      <div className="xs-scroll-rail" aria-hidden="true">
        <div className="xs-scroll-fill" ref={scrollFillRef} />
      </div>

      <div className="xs-topbar-wrap">
        <header className="xs-topbar">
          <div className="xs-nav-left">
            <a href={gateUrl} className="xs-brand" title="返回星枢工坊网页网关">
              <div className="xs-brand-mark" aria-hidden="true">
                <img src={assetUrl('brand/xingshu.svg')} alt="" />
              </div>
              <div className="xs-brand-text">
                <div className="xs-brand-row">
                  <span className="xs-brand-title">星枢工坊</span>
                  <span className="xs-brand-pill">ATELIER</span>
                </div>
                <span className="xs-brand-sub">
                  {aiTabOpen
                    ? 'AI PROTOCOL · WS STREAM'
                    : activeTab === 'gate'
                      ? 'WEB GATEWAY · CONSOLE'
                      : activeTab === 'play'
                        ? 'LIVE BOARD · TACTICAL'
                        : 'BOARD ATLAS · 28 MAPS'}
                </span>
              </div>
            </a>

            <nav className="xs-nav-pills" aria-label="主导航">
              <a href={gateUrl} className={`xs-nav-pill ${activeTab === 'gate' && !aiTabOpen ? 'active' : ''}`}>
                <Server size={14} />
                <span>网关开房</span>
              </a>
              <a href={playUrl} className={`xs-nav-pill ${activeTab === 'play' && !aiTabOpen ? 'active' : ''}`}>
                <Gamepad2 size={14} />
                <span>实时对局</span>
              </a>
              <a href={previewUrl} className={`xs-nav-pill ${activeTab === 'preview' && !aiTabOpen ? 'active' : ''}`}>
                <MapIcon size={14} />
                <span>地格预览</span>
              </a>
              <button
                type="button"
                className={`xs-nav-pill ${aiTabOpen ? 'active' : ''}`}
                onClick={openAiTab}
              >
                <Bot size={14} />
                <span>AI 协议调试</span>
              </button>
            </nav>
          </div>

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

            <div className="xs-utility-group">
              <button
                type="button"
                className="xs-utility-btn"
                onClick={cycleTheme}
                title={theme === 'light' ? '切换至暮星夜（暗色）' : '切换至昼印白（亮色）'}
                aria-label={theme === 'light' ? '切换至暮星夜' : '切换至昼印白'}
              >
                {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              </button>
            </div>
          </div>
        </header>
      </div>

      <main className="xs-main">
        {aiTabOpen ? (
          <section className="xs-card xs-ai-page">
            <div className="xs-card-header" style={{ marginBottom: 0 }}>
              <div className="xs-card-title">
                <Terminal size={16} />
                <span>AI 协议与网关调试</span>
                <span className="xs-ws-addr">{aiWsAddr}</span>
                <span
                  className={`xs-dot ${
                    aiWsState === 'open' ? 'ok' : aiWsState === 'connecting' ? 'warn' : 'off'
                  }`}
                />
                <span className="xs-badge">{AI_WS_STATE_LABEL[aiWsState]}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" className="xs-btn xs-btn-sm" onClick={reconnectAiWs}>
                  <RefreshCw size={12} />
                  重连
                </button>
                <button type="button" className="xs-btn xs-btn-sm" onClick={() => setAiFrames([])}>
                  <Trash2 size={12} />
                  清空
                </button>
              </div>
            </div>

            <div className="xs-ws-log" ref={aiLogBoxRef} onScroll={handleAiLogScroll}>
              {aiFrames.length === 0 && <div className="xs-ws-empty">等待 WS 推送…</div>}
              {aiFrames.map((frame) => (
                <div key={frame.id} className={`xs-ws-line ${frame.dir}`}>
                  <div className="xs-ws-meta">
                    <span className="xs-ws-dir">
                      {frame.dir === 'in' ? '←' : frame.dir === 'out' ? '→' : '·'}
                    </span>
                    <span>{frame.time}</span>
                    <span className={`xs-ws-kind ${frame.kind === 'error' ? 'bad' : ''}`}>
                      {frame.kind}
                    </span>
                    {frame.dir !== 'sys' && <span className="xs-ws-size">{frame.text.length}B</span>}
                  </div>
                  {frame.dir === 'sys' ? (
                    <div className={`xs-ws-sys ${frame.kind === 'error' ? 'bad' : ''}`}>{frame.text}</div>
                  ) : (
                    <pre className="xs-ws-body">{frame.text}</pre>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={sendAiCmd} className="xs-ws-form" style={{ marginTop: 0 }}>
              <input
                className="xs-input"
                placeholder="输入指令，例如 help / rooms:4 / mk:4:82017 / mv:15（回车发送）"
                value={rawCmd}
                onChange={(e) => setRawCmd(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              <button
                type="submit"
                className="xs-btn xs-btn-primary"
                disabled={aiWsState !== 'open' || !rawCmd.trim()}
              >
                发送
              </button>
            </form>

            <div className="xs-ai-more">
              <details className="xs-ws-more">
                <summary>AI 指令说明（/api/ai/help，hello 帧同步）</summary>
                <pre className="xs-code" style={{ maxHeight: 220 }}>{aiHelpText || '加载中...'}</pre>
              </details>

              <details className="xs-ws-more">
                <summary>最近非法/异常操作记录（/api/illegal）</summary>
                <pre className="xs-code" style={{ maxHeight: 160 }}>{illegalJson || '无'}</pre>
              </details>
            </div>
          </section>
        ) : (
          children
        )}
      </main>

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
              网页登录使用 AuthToken 确认账号归属。浏览器会保存 AuthToken，密码不会写入本地存储。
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

    </div>
  );
};
