import { useEffect, useMemo, useState } from 'react';
import { Play, SlidersHorizontal } from 'lucide-react';
import type { GameLive, RoomOptionsResponse } from '../shared/api';

const DIFFICULTIES = [
  { id: 0, label: '普通' },
  { id: 1, label: '困难' },
  { id: 2, label: '噩梦' },
  { id: 3, label: '疯狂' },
];

const THINK_TIMES = [
  { id: 1, label: '短' },
  { id: 2, label: '中' },
  { id: 3, label: '长' },
];

const GAME_SPEEDS = [
  { id: 1, label: '普通' },
  { id: 2, label: '快速' },
];

const UPGRADES = [
  { id: 1, label: '简单 (15/30/50)' },
  { id: 2, label: '普通 (20/40/60)' },
  { id: 3, label: '困难 (20/40/70)' },
];

export function useRoomCreation(live:GameLive, optionsData:RoomOptionsResponse|null) {
  const {game,busy}=live;
  const connected=!!live.snapshot?.connected;
  const inRoom=!!game?.roomId || !!game?.matchTeam;
  const [creating,setCreating]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [mode, setMode] = useState<number>(4);
  const [mapId, setMapId] = useState<number>(82017);
  const [difficulty, setDifficulty] = useState<number>(0);
  const [timePlan, setTimePlan] = useState<number>(2);
  const [speedType, setSpeedType] = useState<number>(2);
  const [upgradePlan, setUpgradePlan] = useState<number>(1);
  const [roomLabel, setRoomLabel] = useState<number>(0);
  const [password, setPassword] = useState<string>('');
  const [roomName, setRoomName] = useState<string>('');
  const [skipStory, setSkipStory] = useState<boolean>(true);

  const modes = optionsData?.modes || [];
  const currentModeSpec = useMemo(() => modes.find((m) => m.id === mode) || null, [modes, mode]);
  const modeMaps = useMemo(
    () => (optionsData?.maps || []).filter((m) => m.mode === mode),
    [optionsData, mode],
  );
  const selectedMapSpec = useMemo(
    () => modeMaps.find((m) => m.id === mapId) || modeMaps[0] || null,
    [modeMaps, mapId],
  );

  const handleSelectMode = (nextModeId: number) => {
    setMode(nextModeId);
    setRoomLabel(0);
    const def = optionsData?.defaultMap?.[String(nextModeId)];
    const candidates = (optionsData?.maps || []).filter((m) => m.mode === nextModeId);
    if (def && candidates.some((m) => m.id === def)) {
      setMapId(def);
    } else if (candidates.length > 0) {
      setMapId(candidates[0].id);
    }
    const spec = modes.find((m) => m.id === nextModeId);
    if (spec?.kind === 'pve') {
      setDifficulty(0);
    } else if (spec) {
      setUpgradePlan(spec.defaultUpgrade || 1);
    }
  };

  useEffect(()=>{
    if(inRoom)setFeedback('');
    if(!feedback)return;
    const timer=setTimeout(()=>setFeedback(''),5000);
    return ()=>clearTimeout(timer);
  },[inRoom,feedback]);

  const handleCreateRoom = async () => {
    if (creating || busy || inRoom) return;
    setCreating(true);
    setFeedback('');
    try {
      const err = await live.act({
        action: 'createRoom',
        mode,
        mapId,
        difficulty,
        timePlan,
        speedType,
        upgradePlan,
        roomLabel,
        password,
        name: roomName.trim() || undefined,
        skipStory: Boolean(selectedMapSpec?.hasStory && skipStory),
      });
      if (err) {
        setFeedback(err);
        return;
      }
      setFeedback('正在等待建房确认…');

    } catch (err) {
      setFeedback(String(err));
    } finally {
      setCreating(false);
    }
  };

  const createForm = (<section className="xs-card rl-create">
          <div className="xs-card-header">
            <div className="xs-card-title">
              <SlidersHorizontal size={16} />
              <span>房间设置</span>
            </div>
            <span className="xs-subtext">
              {modes.length} 种官方现役玩法 · {optionsData?.maps.length || 0} 张地图
            </span>
          </div>

          <div className="xs-section-label">1. 对局模式</div>
          <div className="xs-mode-grid">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`xs-mode-tile ${mode === m.id ? 'active' : ''}`}
                onClick={() => handleSelectMode(m.id)}
              >
                <div className="xs-mode-name">
                  <span>{m.name}</span>
                  {m.seasonal ? <span className="xs-badge warn" style={{ padding: '1px 6px', fontSize: 10 }}>限时</span> : null}
                </div>
                <div className="xs-mode-sub">{m.kind === 'pve' ? 'PVE 合作' : 'PVP 对战'}</div>
              </button>
            ))}
          </div>

          <div className="xs-section-label">2. 游玩地图（{modeMaps.length} 张可用）</div>
          <div className="xs-pill-wrap">
            {modeMaps.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`xs-choice-pill ${mapId === m.id ? 'active' : ''}`}
                onClick={() => setMapId(m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>

          {currentModeSpec?.hasDifficulty && (
            <>
              <div className="xs-section-label">3. 合作难度</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                {DIFFICULTIES.map((d) => (
                  <button
                    disabled={currentModeSpec.kind==='pve' && d.id!==0}
                    key={d.id}
                    type="button"
                    className={`xs-seg-btn ${difficulty === d.id ? 'active' : ''}`}
                    onClick={() => setDifficulty(d.id)}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <div className="xs-subtext" style={{ marginTop: 6 }}>
                合作模式创建房间时使用普通难度。
              </div>
            </>
          )}

          {currentModeSpec?.hasUpgrade && (
            <>
              <div className="xs-section-label">3. 星币升星线</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                {UPGRADES.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className={`xs-seg-btn ${upgradePlan === u.id ? 'active' : ''}`}
                    onClick={() => setUpgradePlan(u.id)}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 4 }}>
            <div>
              <div className="xs-section-label">思考时间</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                {THINK_TIMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`xs-seg-btn ${timePlan === t.id ? 'active' : ''}`}
                    onClick={() => setTimePlan(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="xs-section-label">对局速度</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
                {GAME_SPEEDS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`xs-seg-btn ${speedType === s.id ? 'active' : ''}`}
                    onClick={() => setSpeedType(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="xs-section-label">房间标签</div>
          <div className="xs-pill-wrap">
            {(currentModeSpec?.labels || ['无标签']).map((lbl, idx) => (
              <button
                key={lbl}
                type="button"
                className={`xs-choice-pill ${roomLabel === idx ? 'active' : ''}`}
                onClick={() => setRoomLabel(idx)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="rl-fields">
            <input
              className="xs-input"
              maxLength={36} placeholder="房间名称（可选）"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
            />
            <input
              className="xs-input"
              type="password" maxLength={12} placeholder="房间密码（可选）"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {selectedMapSpec?.hasStory && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12 }}>
              <input type="checkbox" checked={skipStory} onChange={(e) => setSkipStory(e.target.checked)} />
              跳过剧情动画（仅剧情图可用）
            </label>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="xs-btn xs-btn-primary"
              style={{ flex: 1 }}
              disabled={!connected || inRoom || creating || busy || !selectedMapSpec}
              onClick={handleCreateRoom}
            >
              <Play size={14} />
              {creating ? '正在创建...' : connected ? '创建房间' : '请先登录官方服后建房'}
            </button>
          </div>
          {feedback && <p role="status">{feedback}</p>}
        </section>);
  return {createForm,handleSelectMode,creating};
}
