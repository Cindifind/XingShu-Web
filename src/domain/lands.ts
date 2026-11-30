import type { GameSnapshot } from '../types'

/** 落点类型（LandType 枚举）。数值由客户端 Land_<Type>_<nodeId> 的 GameObject 名反推。 */
export const LAND_TYPES: Record<number, string> = {
  0: '空地', 1: '出生点', 2: '加油站', 3: '传送门', 4: '追逐', 5: '悬赏',
  6: '占卜', 7: '商店', 8: '事件', 9: '抽奖', 10: '赌博', 11: '电池',
  12: '再动', 13: '医院', 14: '抽卡', 15: '摇金', 16: '命运', 17: '失血',
  18: '跳跃', 19: '怪物', 20: '治疗', 21: '怪物追击', 22: 'PVE商店', 23: '礼物',
  24: '遗物', 25: '机关', 26: '商人', 27: '心灵训练', 28: '植物商店',
}

export interface LandGroup {
  key: string
  name: string
  color: string
  types: number[]
}

/** 配色分组：只影响颜色和图例，分错也不影响玩法（色板对齐客户端皮肤） */
export const LAND_GROUPS: LandGroup[] = [
  { key: 'start', name: '出生点', color: '#17b890', types: [1] },
  { key: 'move', name: '移动', color: '#35c0d6', types: [3, 12, 18] },
  { key: 'gain', name: '收益', color: '#4da3ff', types: [11, 14, 15, 23] },
  { key: 'shop', name: '商店', color: '#ffbf00', types: [7, 22, 24, 26, 28] },
  { key: 'event', name: '事件', color: '#a970ff', types: [5, 6, 8, 16, 27] },
  { key: 'risk', name: '风险', color: '#ef4b6b', types: [4, 9, 10, 17, 19, 21] },
  { key: 'heal', name: '补给', color: '#7bd88f', types: [2, 13, 20] },
  { key: 'misc', name: '其它', color: '#9a97a8', types: [0, 25] },
]

const LAND_GROUP_OF: Record<number, LandGroup> = {}
LAND_GROUPS.forEach((gr) => gr.types.forEach((t) => { LAND_GROUP_OF[t] = gr }))

export function landGroupOf(landType: number): LandGroup {
  return LAND_GROUP_OF[landType] || LAND_GROUP_OF[0]
}

export function landNameOf(landType: number): string {
  return LAND_TYPES[landType] || '类型' + landType
}

export function landFill(landType: number, isCloud?: boolean): string {
  if (isCloud) return '#d9d5c8'
  return landGroupOf(landType).color
}

/** 房间状态（party.model.Room/Types/State） */
export const STATE_TEXT: Record<number, string> = {
  0: '无', 1: '等待', 10: '选英雄', 15: '选皮肤', 20: '准备', 25: '游戏中', 30: '结束',
}

/** 连接阶段（/api/state 的 phase） */
export const PHASE_TEXT: Record<string, string> = {
  idle: '未登录', authorizing: '授权中', connecting: '连接中',
  connected: '已连接', error: '异常', loggedout: '已退出', paused: '已暂停',
}

export const DIFFICULTY_TEXT = ['普通', '困难', '噩梦', '疯狂']

export const PLAYER_COLORS = ['#ff2794', '#ffbf00', '#4da3ff', '#a970ff', '#17b890', '#ff8a3d']

export function playerColor(g: GameSnapshot, pid: number): string {
  const list = g.players || []
  const i = list.findIndex((p) => p.id === pid)
  return PLAYER_COLORS[(i < 0 ? 0 : i) % PLAYER_COLORS.length]
}
