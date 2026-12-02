import type { ActionOption, GameSnapshot } from './api';
import { assetUrl } from './config';

export interface OfficialSceneNode {
  id: number;
  type: number;
  gx?: number;
  gy?: number;
  x?: number;
  y?: number;
  spawn?: number;
  neighbors?: number[];
  disabled?: number;
}

export interface OfficialScene {
  scene: string;
  nodeCount: number;
  gridWidth?: number;
  gridHeight?: number;
  minSpacing?: number;
  nodes: OfficialSceneNode[];
  edges: [number, number][];
}

export interface LandTypeMeta {
  type: number;
  name: string;
  description: string;
  icon: string;
}

export interface BoardsCatalog {
  schemaVersion: number;
  landTypes: Record<string, LandTypeMeta>;
  mapNames: Record<string, string>;
  mapToScenes: Record<string, string[]>;
  scenes: Record<string, OfficialScene>;
}

export interface AssetManifest {
  heroAvatars: Record<string, string>;
  heroNames: Record<string, { name: string; title: string; hp: number; attack: number; defense: number }>;
  cardNames: Record<string, { name: string; type: string; cost: number }>;
}

export interface ResolvedBoardNode {
  id: number;
  type: number;
  label: string;
  description: string;
  icon: string;
  gx?: number;
  gy?: number;
  x: number;
  y: number;
  spawn?: number;
  isShop: boolean;
  isHome: boolean;
  ownerId?: number;
}

export interface ResolvedBoard {
  layoutMode: 'official_grid' | 'auto_graph';
  sceneKey: string;
  mapTitle: string;
  minSpacing: number;
  nodes: ResolvedBoardNode[];
  edges: [number, number][];
}

export const LAND_ICON_BY_TYPE: Record<number, string> = {
  1: 'UT_Platform_108',
  2: 'UT_Platform_Start',
  3: 'UT_Platform_Teleport',
  4: 'UT_Platform_TeleportPoint',
  5: 'UT_Platform_Event',
  6: 'UT_Platform_Divine',
  7: 'UT_Platform_Shop',
  8: 'UT_Platform_Event',
  9: 'UT_Platform_Lottery',
  10: 'UT_Platform_Gamble',
  11: 'UT_Platform_Fire',
  12: 'UT_Platform_MoveAgain',
  13: 'UT_Platform_Hospital',
  14: 'UT_Platform_Card',
  15: 'UT_Platform_Gold',
  16: 'UT_Platform_Destiny',
  17: 'UT_Platform_Damage',
  18: 'UT_Platform_Jump',
  19: 'UT_Platform_Monster',
  20: 'UT_Platform_Heal',
  21: 'UT_Platform_TeleportPoint',
  22: 'UT_Platform_Shop',
  23: 'UT_Platform_Gift',
  24: 'UT_Platform_Relic',
  25: 'UT_Platform_Gimmick',
  26: 'UT_Platform_CandyGhost',
  27: 'UT_Platform_MindTraining',
  28: 'UT_Platform_Shop',
};

export const LAND_FALLBACK_COLORS: Record<number, string> = {
  0: '#94a3b8',
  1: '#ef4444',
  2: '#94a3b8',
  3: '#38bdf8',
  4: '#3b82f6',
  6: '#7c3aed',
  7: '#10b981',
  8: '#ec4899',
  9: '#eab308',
  10: '#f59e0b',
  11: '#ef4444',
  12: '#2563eb',
  13: '#ef4444',
  14: '#22c55e',
  15: '#f59e0b',
  16: '#a855f7',
  17: '#dc2626',
  18: '#06b6d4',
  19: '#7c3aed',
  20: '#10b981',
  21: '#0ea5e9',
  22: '#10b981',
  23: '#f43f5e',
  24: '#d97706',
  25: '#db2777',
  26: '#d946ef',
  27: '#22c55e',
  28: '#10b981',
};

export const SPAWN_STYLES: Record<number, { fill: string; text: string }> = {
  0: { fill: '#e53935', text: '#ffffff' },
  1: { fill: '#8bc34a', text: '#ffffff' },
  2: { fill: '#2563eb', text: '#ffffff' },
  3: { fill: '#f59e0b', text: '#ffffff' },
};

const PLAYER_COLORS = ['#e11d48', '#2563eb', '#7c3aed', '#059669'];

export function playerColor(slotNum: number): string {
  const idx = ((slotNum - 1) % PLAYER_COLORS.length + PLAYER_COLORS.length) % PLAYER_COLORS.length;
  return PLAYER_COLORS[idx];
}

let boardsPromise: Promise<BoardsCatalog | null> | null = null;
let manifestPromise: Promise<AssetManifest | null> | null = null;

export function loadBoardsCatalog(): Promise<BoardsCatalog | null> {
  if (!boardsPromise) {
    boardsPromise = fetch(assetUrl('boards/replay_boards.json'))
      .then((r) => (r.ok ? (r.json() as Promise<BoardsCatalog>) : null))
      .catch(() => null);
  }
  return boardsPromise;
}

export function loadAssetManifest(): Promise<AssetManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch(assetUrl('boards/asset-manifest.json'))
      .then((r) => (r.ok ? (r.json() as Promise<AssetManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export function heroAvatarUrl(manifest: AssetManifest | null, heroId?: number): string | null {
  if (!manifest || !heroId) return null;
  const img = manifest.heroAvatars[String(heroId)];
  return img ? assetUrl(`catalog/${img}.webp`) : null;
}

export function sceneDisplayName(catalog: BoardsCatalog | null, sceneKey: string): string {
  if (!catalog) return sceneKey;
  for (const [mapId, keys] of Object.entries(catalog.mapToScenes || {})) {
    if (keys.includes(sceneKey)) {
      const name = catalog.mapNames?.[mapId];
      if (name) return `${name} (${sceneKey})`;
    }
  }
  return sceneKey;
}

function landLabelAndDesc(catalog: BoardsCatalog | null, landType: number): { label: string; description: string; icon: string } {
  const entry = catalog?.landTypes?.[String(landType)];
  if (entry) {
    return {
      label: entry.name || `格子类型 ${landType}`,
      description: entry.description || '',
      icon: entry.icon || LAND_ICON_BY_TYPE[landType] || '',
    };
  }
  if (landType === 0) return { label: '普通格', description: '无特殊触发效果的常规格子', icon: '' };
  if (landType === 1) return { label: '起点/基地', description: '经过可停留恢复生命并换取星星', icon: 'UT_Platform_108' };
  if (landType === 22) return { label: '卡牌商店', description: '经过或停留时购买卡牌', icon: 'UT_Platform_Shop' };
  return { label: `功能格(${landType})`, description: '', icon: LAND_ICON_BY_TYPE[landType] || '' };
}

function matchOfficialScene(catalog: BoardsCatalog, game: GameSnapshot): OfficialScene | null {
  if (game.mapKey && catalog.scenes[game.mapKey]) {
    return catalog.scenes[game.mapKey];
  }
  const mapCandidates = catalog.mapToScenes?.[String(game.mapId)] || [];
  for (const k of mapCandidates) {
    if (catalog.scenes[k]) return catalog.scenes[k];
  }
  const landIds = new Set<number>();
  for (const l of game.lands || []) {
    const nid = Number(l.nodeId ?? l.node_id ?? l.id ?? 0);
    if (nid >= 0) landIds.add(nid);
  }
  if (landIds.size < 8) return null;

  let best: OfficialScene | null = null;
  let bestRatio = 0;
  for (const scene of Object.values(catalog.scenes)) {
    const sceneIds = new Set(scene.nodes.map((n) => n.id));
    let overlap = 0;
    for (const id of landIds) {
      if (sceneIds.has(id)) overlap++;
    }
    const ratio = overlap / Math.max(landIds.size, sceneIds.size);
    if (ratio >= 0.7 && ratio > bestRatio) {
      bestRatio = ratio;
      best = scene;
    }
  }
  return best;
}

export function resolveBoardFromLiveOrPreview(
  catalog: BoardsCatalog | null,
  game: GameSnapshot | null,
  previewSceneKey: string,
): ResolvedBoard | null {
  if (!catalog) return null;

  // 实时对局优先
  if (game && (game.lands?.length > 0 || Object.keys(game.mapNodes || {}).length > 0)) {
    const liveLandById = new Map<number, { type: number; ownerId?: number }>();
    for (const l of game.lands || []) {
      const nid = Number(l.nodeId ?? l.node_id ?? l.id ?? -1);
      if (nid >= 0) {
        liveLandById.set(nid, {
          type: Number(l.landType ?? l.type ?? 0),
          ownerId: l.ownerId ? Number(l.ownerId) : undefined,
        });
      }
    }

    const matchedScene = matchOfficialScene(catalog, game);
    if (matchedScene) {
      const nodes: ResolvedBoardNode[] = matchedScene.nodes
        .filter((sn) => liveLandById.size === 0 || liveLandById.has(sn.id) || !sn.disabled)
        .map((sn) => {
          const live = liveLandById.get(sn.id);
          const ltype = live ? live.type : sn.type;
          const meta = landLabelAndDesc(catalog, ltype);
          return {
            id: sn.id,
            type: ltype,
            label: meta.label,
            description: meta.description,
            icon: meta.icon,
            gx: sn.gx,
            gy: sn.gy,
            x: 0,
            y: 0,
            spawn: sn.spawn,
            isShop: ltype === 7 || ltype === 22 || ltype === 28,
            isHome: ltype === 1 || ltype === 2,
            ownerId: live?.ownerId,
          };
        });
      const present = new Set(nodes.map((n) => n.id));
      const edges: [number, number][] = (matchedScene.edges || []).filter(
        ([u, v]) => present.has(u) && present.has(v),
      );
      return {
        layoutMode: 'official_grid',
        sceneKey: matchedScene.scene,
        mapTitle: game.mapName || sceneDisplayName(catalog, matchedScene.scene),
        minSpacing: matchedScene.minSpacing ?? 1,
        nodes,
        edges,
      };
    }

    // 回退：使用网关提供的 mapNodes (x, z) + mapGraph
    const entries = Object.entries(game.mapNodes || {});
    if (entries.length > 0) {
      const xs = entries.map(([, v]) => Number(v.x ?? 0));
      const zs = entries.map(([, v]) => Number(v.z ?? 0));
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minZ = Math.min(...zs);
      const maxZ = Math.max(...zs);
      const spanX = Math.max(1, maxX - minX);
      const spanZ = Math.max(1, maxZ - minZ);
      const nodes: ResolvedBoardNode[] = entries.map(([idStr, raw]) => {
        const nid = Number(idStr);
        const live = liveLandById.get(nid);
        const ltype = live ? live.type : Number(raw.type ?? 0);
        const meta = landLabelAndDesc(catalog, ltype);
        const nx = 80 + ((Number(raw.x ?? 0) - minX) / spanX) * 840;
        const ny = 70 + ((Number(raw.z ?? 0) - minZ) / spanZ) * 620;
        return {
          id: nid,
          type: ltype,
          label: meta.label,
          description: meta.description,
          icon: meta.icon,
          x: Math.round(nx),
          y: Math.round(ny),
          spawn: raw.spawn,
          isShop: ltype === 7 || ltype === 22 || ltype === 28,
          isHome: ltype === 1 || ltype === 2,
          ownerId: live?.ownerId,
        };
      });
      const seenEdge = new Set<string>();
      const edges: [number, number][] = [];
      for (const [uStr, nbrs] of Object.entries(game.mapGraph || {})) {
        const u = Number(uStr);
        for (const v of nbrs || []) {
          const a = Math.min(u, Number(v));
          const b = Math.max(u, Number(v));
          const sig = `${a}-${b}`;
          if (a !== b && !seenEdge.has(sig)) {
            seenEdge.add(sig);
            edges.push([a, b]);
          }
        }
      }
      return {
        layoutMode: 'auto_graph',
        sceneKey: game.mapKey || 'live',
        mapTitle: game.mapName || '实时棋盘',
        minSpacing: 1,
        nodes,
        edges,
      };
    }
  }

  // 预览模式：加载选定官方场景（默认 Map_024 森秋幻境）
  const scene = catalog.scenes[previewSceneKey] || catalog.scenes['Map_024'] || Object.values(catalog.scenes)[0];
  if (!scene) return null;
  const nodes: ResolvedBoardNode[] = scene.nodes.map((sn) => {
    const meta = landLabelAndDesc(catalog, sn.type);
    return {
      id: sn.id,
      type: sn.type,
      label: meta.label,
      description: meta.description,
      icon: meta.icon,
      gx: sn.gx,
      gy: sn.gy,
      x: 0,
      y: 0,
      spawn: sn.spawn,
      isShop: sn.type === 7 || sn.type === 22 || sn.type === 28,
      isHome: sn.type === 1 || sn.type === 2,
    };
  });
  return {
    layoutMode: 'official_grid',
    sceneKey: scene.scene,
    mapTitle: sceneDisplayName(catalog, scene.scene),
    minSpacing: scene.minSpacing ?? 1,
    nodes,
    edges: scene.edges || [],
  };
}

/** 从 WS options[] 提取映射到棋盘格子编号的可点击动作 */
export function extractNodeActionMap(options: ActionOption[]): Map<number, ActionOption> {
  const map = new Map<number, ActionOption>();
  for (const opt of options) {
    const meta = opt.meta || {};
    const metaNode = Number(meta.nodeId ?? meta.landId ?? meta.toNode ?? meta.node ?? NaN);
    if (Number.isFinite(metaNode) && metaNode >= 0 && !map.has(metaNode)) {
      map.set(metaNode, opt);
      continue;
    }
    const m = /^(?:mv|dir|tp|target|move|land):(\d+)$/i.exec(opt.id.trim());
    if (m) {
      const nid = Number(m[1]);
      if (!map.has(nid)) map.set(nid, opt);
    }
  }
  return map;
}
