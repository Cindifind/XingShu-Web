import React, { useMemo, useState } from 'react';
import { Hash, MapPin, Sparkles } from 'lucide-react';
import type { ActionOption, GameMonsterSnapshot, GamePlayerSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';
import {
  LAND_FALLBACK_COLORS,
  LAND_ICON_BY_TYPE,
  playerColor,
  SPAWN_STYLES,
  type AssetManifest,
  type ResolvedBoard,
  type ResolvedBoardNode,
} from '../shared/boardEngine';

export interface BoardCanvasProps {
  board: ResolvedBoard | null;
  players: GamePlayerSnapshot[];
  monsters: GameMonsterSnapshot[];
  curPlayerId?: number;
  myPlayerId?: number;
  lastMove?: { playerId?: number; from?: number; to?: number; nodeIds?: number[]; path?: number[] } | null;
  actionableByNode?: Map<number, ActionOption>;
  /** 是否正处于选目标 / 选移动方向瞄准状态（非候选格轻微压暗、候选格/单位脉冲高亮） */
  aiming?: boolean;
  selectedNodeIds?: Set<number>;
  selectedUnitIds?: Set<number>;
  manifest: AssetManifest | null;
  sceneOptions?: Array<{ key: string; label: string }>;
  selectedPreviewScene?: string;
  onSelectPreviewScene?: (sceneKey: string) => void;
  onTriggerNodeAction?: (opt: ActionOption) => void;
  /**
   * 点任意地块（含不可走 / 不可选目标的格子）：分发逻辑由页面决定。
   *
   * <p>传了它之后棋盘不再只认「粉色圈」里的格子 —— 出牌选目标需要点
   * 目标单位脚下的格子，而它可能不在高亮集合里。不传时退回
   * onTriggerNodeAction（只响应 actionableByNode 命中的格）。
   */
  onNodeClick?: (nodeId: number) => void;
  isPreviewMode?: boolean;
}

const GRID_CELL = 82;
const GRID_PAD = 56;

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  board,
  players,
  monsters,
  curPlayerId,
  myPlayerId,
  lastMove,
  actionableByNode,
  aiming,
  selectedNodeIds,
  selectedUnitIds,
  manifest,
  sceneOptions,
  selectedPreviewScene,
  onSelectPreviewScene,
  onTriggerNodeAction,
  onNodeClick,
  isPreviewMode,
}) => {
  const [showIds, setShowIds] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});

  const nodes = board?.nodes || [];
  const isOfficialGrid =
    board?.layoutMode === 'official_grid' &&
    nodes.length > 0 &&
    nodes.every((n) => typeof n.gx === 'number' && typeof n.gy === 'number');

  const geometry = useMemo(() => {
    if (!isOfficialGrid) {
      return {
        vbW: 1000,
        vbH: 760,
        tileSize: 38,
        gridLinesX: [] as number[],
        gridLinesY: [] as number[],
        coords: new Map<number, { cx: number; cy: number }>(
          nodes.map((n) => [n.id, { cx: n.x, cy: n.y }]),
        ),
      };
    }
    const maxGx = Math.max(...nodes.map((n) => n.gx ?? 0), 1);
    const maxGy = Math.max(...nodes.map((n) => n.gy ?? 0), 1);
    const vbW = Math.max(380, Math.round(maxGx * GRID_CELL + 2 * GRID_PAD));
    const vbH = Math.max(340, Math.round(maxGy * GRID_CELL + 2 * GRID_PAD));
    const minSpacing = Math.max(0.68, board?.minSpacing ?? 1);
    const tileSize = Math.min(GRID_CELL * 0.9, Math.max(GRID_CELL * 0.68, minSpacing * GRID_CELL * 0.88));
    const cols = Math.ceil(maxGx) + 2;
    const rows = Math.ceil(maxGy) + 2;
    const gridLinesX = Array.from({ length: cols }, (_, i) => GRID_PAD + i * GRID_CELL - GRID_CELL * 0.5);
    const gridLinesY = Array.from({ length: rows }, (_, i) => GRID_PAD + i * GRID_CELL - GRID_CELL * 0.5);
    const coords = new Map<number, { cx: number; cy: number }>(
      nodes.map((n) => [
        n.id,
        {
          cx: Math.round((GRID_PAD + (n.gx ?? 0) * GRID_CELL) * 10) / 10,
          cy: Math.round((GRID_PAD + (n.gy ?? 0) * GRID_CELL) * 10) / 10,
        },
      ]),
    );
    return { vbW, vbH, tileSize, gridLinesX, gridLinesY, coords };
  }, [isOfficialGrid, nodes, board?.minSpacing]);

  const nodeMap = useMemo(() => {
    const m = new Map<number, ResolvedBoardNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const playersByNode = useMemo(() => {
    const m = new Map<number, Array<{ player: GamePlayerSnapshot; slotNum: number }>>();
    players.forEach((p, idx) => {
      if (typeof p.nodeId !== 'number') return;
      const slotNum = typeof p.slot === 'number' ? p.slot + 1 : idx + 1;
      const list = m.get(p.nodeId) || [];
      list.push({ player: p, slotNum });
      m.set(p.nodeId, list);
    });
    return m;
  }, [players]);

  const monstersByNode = useMemo(() => {
    const m = new Map<number, GameMonsterSnapshot[]>();
    for (const mon of monsters) {
      if (typeof mon.nodeId !== 'number' || (mon.hp ?? 1) <= 0) continue;
      const list = m.get(mon.nodeId) || [];
      list.push(mon);
      m.set(mon.nodeId, list);
    }
    return m;
  }, [monsters]);

  const curActor = useMemo(() => {
    if (!curPlayerId) return players[0];
    return players.find((p) => p.id === curPlayerId) || players[0];
  }, [players, curPlayerId]);

  const movedArc = useMemo(() => {
    if (!lastMove || typeof lastMove.from !== 'number' || typeof lastMove.to !== 'number') return null;
    if (lastMove.from === lastMove.to) return null;
    const from = geometry.coords.get(lastMove.from);
    const to = geometry.coords.get(lastMove.to);
    if (!from || !to) return null;
    const dx = to.cx - from.cx;
    const dy = to.cy - from.cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return null;
    const midX = (from.cx + to.cx) / 2 - (dy / dist) * Math.min(48, dist * 0.22);
    const midY = (from.cy + to.cy) / 2 + (dx / dist) * Math.min(48, dist * 0.22);
    return { from, to, midX, midY };
  }, [lastMove, geometry.coords]);

  const activeNodeId =
    (selectedNodeId !== null && nodeMap.has(selectedNodeId) ? selectedNodeId : null) ??
    curActor?.nodeId ??
    nodes[0]?.id ??
    null;

  const activeNode = activeNodeId !== null ? nodeMap.get(activeNodeId) : undefined;
  const activeOccupants = activeNode ? playersByNode.get(activeNode.id) || [] : [];
  const activeMonsters = activeNode ? monstersByNode.get(activeNode.id) || [] : [];
  const activeNodeAction = activeNode ? actionableByNode?.get(activeNode.id) : undefined;

  const halfTile = geometry.tileSize / 2;
  const iconRadius = isOfficialGrid ? geometry.tileSize * 0.39 : 16;

  return (
    <div className="xs-card xs-board-card">
      <div className="xs-board-header">
        <div className="xs-board-title-group">
          <strong style={{ fontSize: 14 }}>
            {isOfficialGrid ? '标准棋盘拓扑' : '棋盘实时拓扑'} ({nodes.length} 格)
          </strong>
          <span className={`xs-badge ${isOfficialGrid ? 'ok' : 'neutral'}`}>
            {isOfficialGrid ? '官方地图布局' : '自动拓扑'}
          </span>
          {isPreviewMode && sceneOptions && sceneOptions.length > 0 && onSelectPreviewScene ? (
            <select
              className="xs-input"
              style={{ width: 'auto', padding: '4px 10px', fontSize: 12 }}
              value={selectedPreviewScene}
              onChange={(e) => onSelectPreviewScene(e.target.value)}
              aria-label="选择预览官方地图"
            >
              {sceneOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="xs-board-tools">
          <span className="xs-board-legend" title="角色棋子配色">
            {[1, 2, 3, 4].map((slotNum) => (
              <span key={slotNum}>
                <i className="xs-dot" style={{ background: playerColor(slotNum), width: 7, height: 7 }} />
                P{slotNum}
              </span>
            ))}
          </span>
          <button
            type="button"
            className={`xs-btn xs-btn-sm ${showIds ? 'xs-btn-primary' : ''}`}
            onClick={() => setShowIds((v) => !v)}
          >
            <Hash size={13} />
            <span>{showIds ? '隐藏格号' : '显示格号'}</span>
          </button>
        </div>
      </div>

      <div className="xs-svg-frame">
        <svg viewBox={`0 0 ${geometry.vbW} ${geometry.vbH}`} className="xs-board-svg" role="img" aria-label="星枢棋盘地图">
          <defs>
            <clipPath id="xs-tile-circle" clipPathUnits="objectBoundingBox">
              <circle cx="0.5" cy="0.5" r="0.49" />
            </clipPath>
            <marker id="xs-move-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,1 L7,4 L0,7 z" fill="#f97316" />
            </marker>
          </defs>

          {isOfficialGrid && (
            <g aria-hidden="true">
              {geometry.gridLinesX.map((gx, i) => (
                <line key={`gx-${i}`} x1={gx} y1={0} x2={gx} y2={geometry.vbH} stroke="var(--at-board-grid)" strokeWidth={1} />
              ))}
              {geometry.gridLinesY.map((gy, i) => (
                <line key={`gy-${i}`} x1={0} y1={gy} x2={geometry.vbW} y2={gy} stroke="var(--at-board-grid)" strokeWidth={1} />
              ))}
            </g>
          )}

          {/* 连线轨道 */}
          <g>
            {(board?.edges || []).map(([u, v]) => {
              const p1 = geometry.coords.get(u);
              const p2 = geometry.coords.get(v);
              if (!p1 || !p2) return null;
              if (isOfficialGrid) {
                return (
                  <g key={`e-${u}-${v}`}>
                    <line x1={p1.cx} y1={p1.cy} x2={p2.cx} y2={p2.cy} stroke="var(--at-track-outer)" strokeWidth={19} strokeLinecap="round" />
                    <line x1={p1.cx} y1={p1.cy} x2={p2.cx} y2={p2.cy} stroke="var(--at-track-inner)" strokeWidth={14} strokeLinecap="round" />
                  </g>
                );
              }
              return (
                <line
                  key={`e-${u}-${v}`}
                  x1={p1.cx}
                  y1={p1.cy}
                  x2={p2.cx}
                  y2={p2.cy}
                  stroke="var(--at-border-strong)"
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              );
            })}
          </g>

          {/* 棋盘地格 */}
          <g>
            {nodes.map((n) => {
              const pos = geometry.coords.get(n.id);
              if (!pos) return null;
              const { cx, cy } = pos;
              const iconKey = n.icon || LAND_ICON_BY_TYPE[n.type] || '';
              const isSelected = activeNodeId === n.id;
              const isPickedTarget = Boolean(selectedNodeIds?.has(n.id));
              const isActorTile = curActor?.nodeId === n.id;
              const nodeOpt = actionableByNode?.get(n.id);
              const dimmed = Boolean(aiming && !nodeOpt && !isPickedTarget);
              const spawnIdx = typeof n.spawn === 'number' ? n.spawn : 0;
              const spawnStyle = SPAWN_STYLES[spawnIdx] || SPAWN_STYLES[0];
              const fallbackFill = LAND_FALLBACK_COLORS[n.type] || '#94a3b8';

              const handleTileClick = () => {
                setSelectedNodeId(n.id);
                if (onNodeClick) {
                  onNodeClick(n.id);
                } else if (nodeOpt && onTriggerNodeAction) {
                  onTriggerNodeAction(nodeOpt);
                }
              };

              if (!isOfficialGrid) {
                return (
                  <g key={`n-${n.id}`} className="xs-tile-hit" onClick={handleTileClick}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={n.isShop || n.isHome ? 20 : 15}
                      fill={n.isShop ? '#fef3c7' : n.isHome ? '#dcfce7' : '#ffffff'}
                      stroke={nodeOpt ? '#d9467a' : isSelected ? '#6366f1' : n.isShop ? '#f59e0b' : n.isHome ? '#10b981' : '#94a3b8'}
                      strokeWidth={nodeOpt || isSelected ? 3 : 1.8}
                    />
                    <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize="10" fontWeight={700} fill="#1e293b">
                      {n.isShop ? `商${n.id}` : n.id}
                    </text>
                  </g>
                );
              }

              return (
                <g
                  key={`n-${n.id}`}
                  className="xs-tile-hit"
                  opacity={dimmed ? 0.52 : 1}
                  onClick={handleTileClick}
                >
                  <title>{`#${n.id} ${n.label}${nodeOpt ? ` · 点击执行: ${nodeOpt.desc}` : ''}`}</title>
                  {(nodeOpt || isPickedTarget) && (
                    <rect
                      x={cx - halfTile - 5}
                      y={cy - halfTile - 5}
                      width={geometry.tileSize + 10}
                      height={geometry.tileSize + 10}
                      rx={13}
                      fill={isPickedTarget ? 'rgba(21, 143, 104, 0.22)' : 'rgba(200, 45, 92, 0.2)'}
                      stroke={isPickedTarget ? '#10b981' : '#f43f5e'}
                      strokeWidth={3.2}
                      className={isPickedTarget ? undefined : 'xs-tile-actionable'}
                    />
                  )}
                  <rect
                    x={cx - halfTile}
                    y={cy - halfTile}
                    width={geometry.tileSize}
                    height={geometry.tileSize}
                    rx={9}
                    fill={isActorTile ? 'var(--at-tile-active)' : 'var(--at-tile-fill)'}
                    stroke={isPickedTarget ? '#10b981' : nodeOpt ? '#f43f5e' : isSelected ? 'var(--at-gold)' : isActorTile ? 'var(--at-cobalt)' : 'var(--at-tile-stroke)'}
                    strokeWidth={isPickedTarget || nodeOpt ? 4 : isSelected ? 3.4 : isActorTile ? 3 : 2.2}
                  />
                  <rect
                    x={cx - halfTile + 2}
                    y={cy - halfTile + 2}
                    width={geometry.tileSize - 4}
                    height={geometry.tileSize - 4}
                    rx={7}
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth={1}
                  />

                  {n.type === 1 ? (
                    <g>
                      <circle cx={cx} cy={cy} r={iconRadius} fill={spawnStyle.fill} stroke="#ffffff" strokeWidth={2.2} />
                      <text
                        x={cx}
                        y={cy + 7}
                        textAnchor="middle"
                        fontSize="20"
                        fontWeight={900}
                        letterSpacing="-0.5"
                        fill={spawnStyle.text}
                        stroke="#111827"
                        strokeWidth={0.7}
                        paintOrder="stroke"
                      >
                        P{spawnIdx + 1}
                      </text>
                    </g>
                  ) : iconKey && !failedIcons[iconKey] ? (
                    <g>
                      <circle cx={cx} cy={cy} r={iconRadius} fill={fallbackFill} />
                      <image
                        href={assetUrl(`platform-tiles/${iconKey}.webp`)}
                        x={cx - iconRadius}
                        y={cy - iconRadius}
                        width={iconRadius * 2}
                        height={iconRadius * 2}
                        clipPath="url(#xs-tile-circle)"
                        preserveAspectRatio="xMidYMid slice"
                        onError={() => setFailedIcons((prev) => (prev[iconKey] ? prev : { ...prev, [iconKey]: true }))}
                      />
                      <circle cx={cx} cy={cy} r={iconRadius} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={1.6} />
                    </g>
                  ) : (
                    <g>
                      <circle cx={cx} cy={cy} r={iconRadius * 0.85} fill={fallbackFill} stroke="#ffffff" strokeWidth={1.8} />
                      <text x={cx} y={cy + 5} textAnchor="middle" fontSize="14" fontWeight={800} fill="#ffffff">
                        {n.id}
                      </text>
                    </g>
                  )}

                  {(showIds || isSelected || Boolean(nodeOpt)) && (
                    <g pointerEvents="none">
                      <rect
                        x={cx - halfTile + 2}
                        y={cy - halfTile + 2}
                        width={n.id >= 100 ? 28 : 22}
                        height={15}
                        rx={4}
                        fill={nodeOpt ? 'rgba(217, 70, 122, 0.94)' : 'rgba(15, 23, 42, 0.86)'}
                      />
                      <text
                        x={cx - halfTile + 2 + (n.id >= 100 ? 14 : 11)}
                        y={cy - halfTile + 12.5}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={800}
                        fill="#ffffff"
                      >
                        {n.id}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* 最近移动弧线 */}
          {movedArc && (
            <path
              d={`M ${movedArc.from.cx} ${movedArc.from.cy} Q ${movedArc.midX} ${movedArc.midY} ${movedArc.to.cx} ${movedArc.to.cy}`}
              fill="none"
              stroke="#f97316"
              strokeWidth={3.4}
              strokeDasharray="6 4"
              markerEnd="url(#xs-move-arrow)"
              pointerEvents="none"
            />
          )}

          {/* 怪物棋子 */}
          <g pointerEvents="none">
            {Array.from(monstersByNode.entries()).map(([nid, mons]) => {
              const pos = geometry.coords.get(nid);
              if (!pos) return null;
              return mons.map((mon, idx) => {
                const mx = pos.cx + (isOfficialGrid ? 16 : 12) + idx * 8;
                const my = pos.cy - (isOfficialGrid ? 16 : 12);
                const label = (mon.name || '怪').slice(0, 1);
                const monPicked = Boolean(selectedUnitIds?.has(mon.id));
                const monTargetable = Boolean(aiming && actionableByNode?.has(nid));
                return (
                  <g key={`mon-${mon.id}`}>
                    {(monPicked || monTargetable) && (
                      <circle
                        cx={mx}
                        cy={my}
                        r={16.5}
                        fill="none"
                        stroke={monPicked ? '#10b981' : '#f43f5e'}
                        strokeWidth={3}
                        className={monPicked ? undefined : 'xs-tile-actionable'}
                      />
                    )}
                    <circle cx={mx} cy={my} r={12.5} fill="#1f2937" stroke={monPicked ? '#10b981' : '#f43f5e'} strokeWidth={2.2} />
                    <text x={mx} y={my + 4} textAnchor="middle" fontSize="10.5" fontWeight={900} fill="#fecdd3">
                      {label}
                    </text>
                  </g>
                );
              });
            })}
          </g>

          {/* 玩家棋子（与回放页面一致的 P1-P4 徽章，支持同格偏移） */}
          <g pointerEvents="none">
            {Array.from(playersByNode.entries()).map(([nid, occ]) => {
              const pos = geometry.coords.get(nid);
              if (!pos) return null;
              const spread = isOfficialGrid ? 13 : 10;
              const offsets =
                occ.length === 1
                  ? [{ dx: 0, dy: 0 }]
                  : occ.map((_, i) => {
                      const angle = (i * 2 * Math.PI) / occ.length - Math.PI / 4;
                      return { dx: Math.cos(angle) * spread, dy: Math.sin(angle) * spread };
                    });

              return occ.map(({ player, slotNum }, idx) => {
                const px = pos.cx + offsets[idx].dx;
                const py = pos.cy + offsets[idx].dy;
                const color = playerColor(slotNum);
                const isTurn = curPlayerId ? player.id === curPlayerId : false;
                const isMine = myPlayerId ? player.id === myPlayerId : false;
                const isPicked = Boolean(selectedUnitIds?.has(player.id));
                const isTargetable = Boolean(aiming && actionableByNode?.has(nid));
                const r = isOfficialGrid ? (occ.length > 1 ? 13.5 : 16.5) : 12;
                return (
                  <g key={`tok-${player.id}-${slotNum}`}>
                    {(isPicked || isTargetable) && (
                      <circle
                        cx={px}
                        cy={py}
                        r={r + 7}
                        fill={isPicked ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.22)'}
                        stroke={isPicked ? '#10b981' : '#f43f5e'}
                        strokeWidth={3.2}
                        className={isPicked ? undefined : 'xs-tile-actionable'}
                      />
                    )}
                    {(isTurn || isMine) && !isPicked && !isTargetable && (
                      <circle
                        cx={px}
                        cy={py}
                        r={r + 4.5}
                        fill="none"
                        stroke={isMine ? '#ec4899' : '#f59e0b'}
                        strokeWidth={2.5}
                        strokeDasharray={isMine ? undefined : '4 2'}
                      />
                    )}
                    <circle cx={px} cy={py} r={r} fill={color} stroke="#ffffff" strokeWidth={2.6} />
                    <text
                      x={px}
                      y={py + (isOfficialGrid ? 4.5 : 3.5)}
                      textAnchor="middle"
                      fontSize={isOfficialGrid ? (occ.length > 1 ? '10.5' : '12') : '9.5'}
                      fontWeight={900}
                      fill="#ffffff"
                    >
                      P{slotNum}
                    </text>
                  </g>
                );
              });
            })}
          </g>
        </svg>
      </div>

      {/* 地格详情条 */}
      {activeNode && (
        <div className="xs-tile-inspector">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <MapPin size={14} color="var(--xs-3)" />
            <strong>
              格 #{activeNode.id} · {activeNode.label}
            </strong>
            {activeNode.description ? <span className="xs-subtext">{activeNode.description}</span> : null}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {activeOccupants.map(({ player, slotNum }) => (
              <span key={player.id} className="xs-badge">
                P{slotNum} {heroTitle(manifest, player.heroId, player.heroName || player.nick)}
              </span>
            ))}
            {activeMonsters.map((m) => (
              <span key={m.id} className="xs-badge warn">
                {m.name || '怪物'} HP {m.hp ?? '?'}/{m.maxHp ?? '?'}
              </span>
            ))}
            {activeNodeAction && onTriggerNodeAction ? (
              <button
                type="button"
                className="xs-btn xs-btn-sm xs-btn-primary"
                onClick={() => onTriggerNodeAction(activeNodeAction)}
              >
                <Sparkles size={12} />
                {activeNodeAction.desc}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};

export function heroTitle(manifest: AssetManifest | null, heroId?: number, fallback?: string): string {
  if (fallback) return fallback;
  if (manifest && heroId && manifest.heroNames[String(heroId)]) {
    return manifest.heroNames[String(heroId)].name;
  }
  return heroId ? `英雄 #${heroId}` : '未选角色';
}
