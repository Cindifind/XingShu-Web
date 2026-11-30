/**
 * 协议名 → 游戏内动作标题（中文）、单字图标、按钮色调。
 *
 * <p>界面只认人话：协议名退成标题旁边的小字，方便排障时对照 ActionBlock 的分支。
 * 没收录的协议按去掉 C2S 后缀的原名显示 —— 宁可难看，也不能把未知动作藏起来。
 */
export interface ActionMeta {
  /** 中文动作名，直接当面板 / 按钮标题 */
  title: string
  /** 单字图标（汉字，不用 emoji） */
  icon: string
  /** 色调：main=蓝色主行动 / gold=金币相关 / danger=战斗 / info=中性 / muted=辅助 */
  tone: 'main' | 'gold' | 'danger' | 'info' | 'muted'
  /** 一键类主行动：会额外出现在底部操作栏 */
  quick?: boolean
}

const TABLE: Record<string, ActionMeta> = {
  // ---- 掷骰 / 回合
  ThrowDiceC2S: { title: '掷骰子', icon: '骰', tone: 'main', quick: true },
  BattleThrowDiceC2S: { title: '战斗掷骰', icon: '战', tone: 'danger', quick: true },
  BombThrowDiceC2S: { title: '投掷炸弹骰', icon: '炸', tone: 'danger', quick: true },
  GambleThrowDicC2S: { title: '赌博掷骰', icon: '赌', tone: 'gold', quick: true },
  ThrowDiceResultC2S: { title: '上报骰子点数', icon: '点', tone: 'main', quick: true },
  RollGoldC2S: { title: '摇金币', icon: '金', tone: 'gold', quick: true },

  // ---- 移动
  MoveC2S: { title: '移动', icon: '行', tone: 'main' },
  ChoiceDirectionC2S: { title: '选择方向', icon: '向', tone: 'main' },
  MoveAgainC2S: { title: '再走一次', icon: '行', tone: 'main', quick: true },
  StopOrContinueC2S: { title: '前进还是停下', icon: '停', tone: 'main', quick: true },

  // ---- 出牌 / 技能
  UseEffectCardC2S: { title: '出牌 / 放技能', icon: '牌', tone: 'main', quick: true },
  UseQuickCardC2S: { title: '快速牌', icon: '速', tone: 'muted' },
  AbandonCardC2S: { title: '弃牌到上限', icon: '弃', tone: 'muted' },
  SelectCardC2S: { title: '选一张卡', icon: '选', tone: 'info', quick: true },

  // ---- 战斗
  AskBattleC2S: { title: '是否应战', icon: '战', tone: 'danger', quick: true },
  BattleChoiceC2S: { title: '闪避还是硬抗', icon: '闪', tone: 'danger', quick: true },
  BattleUseCardC2S: { title: '战斗出牌', icon: '刃', tone: 'danger' },
  MonsterPursuitC2S: { title: '追击怪物', icon: '追', tone: 'danger' },
  PursuitC2S: { title: '追猎目标', icon: '猎', tone: 'danger' },

  // ---- 地块 / 事件 / 赌博
  LandChoiceTargetC2S: { title: '落点选目标', icon: '落', tone: 'main' },
  TriggerDivinationC2S: { title: '占卜', icon: '卜', tone: 'info' },
  TriggerEventC2S: { title: '触发事件', icon: '事', tone: 'info', quick: true },
  TriggerDestinyC2S: { title: '触发命运', icon: '命', tone: 'info', quick: true },
  SelectEventC2S: { title: '事件选择', icon: '事', tone: 'info' },
  StartGambleC2S: { title: '赌博', icon: '赌', tone: 'gold' },
  LotteryChoiceC2S: { title: '抽奖', icon: '抽', tone: 'gold' },
  StartGamble: { title: '赌博', icon: '赌', tone: 'gold' },

  // ---- 商店 / PVE
  ShopBuyC2S: { title: '商店买卡', icon: '店', tone: 'gold' },
  PVEShopBuyC2S: { title: 'PVE 商店', icon: '店', tone: 'gold' },
  SelectRelicC2S: { title: '选择筹码', icon: '筹', tone: 'gold' },
  PveHeroTalentUpC2S: { title: '天赋升级', icon: '赋', tone: 'gold' },
  BuyRelicC2S: { title: '购买遗物', icon: '遗', tone: 'gold' },
  BuyPlantC2S: { title: '购买建筑卡', icon: '建', tone: 'gold' },
  VendorBuyCardC2S: { title: '商贩买卡', icon: '商', tone: 'gold' },
  SelectRewardCardC2S: { title: '选奖励卡', icon: '奖', tone: 'gold' },
  SelectPlantCardC2S: { title: '选建筑卡', icon: '建', tone: 'gold' },
  SelectMechanismC2S: { title: '机关选择', icon: '关', tone: 'info' },
  NotifyStoryC2S: { title: '剧情继续', icon: '剧', tone: 'info', quick: true },
}

/** 查表；未收录时返回去后缀的协议名（tone=info），保证不会「什么都没有」 */
export function actionMeta(name?: string): ActionMeta {
  const raw = String(name || '')
  const hit = TABLE[raw]
  if (hit) return hit
  const short = raw.replace(/C2S2?$/, '')
  const fallback = TABLE[short]
  if (fallback) return fallback
  return { title: short || '操作', icon: short ? short.charAt(0).toUpperCase() : '?', tone: 'info' }
}

/** 是否属于底部操作栏的一键动作 */
export function isQuick(name?: string): boolean {
  return !!actionMeta(name).quick
}
