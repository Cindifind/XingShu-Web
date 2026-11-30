<script setup lang="ts">
import { computed, ref } from 'vue'
import { act, toast } from '../api'
import { game, mePlayer, store, targetUnits } from '../store'
import { moveCandidates } from '../domain/board'
import { actionMeta } from '../domain/actionMeta'
import { battlePointText, pveBattle } from '../domain/selection'
import { activeSkillOf, cardLabel, chipDesc, chipLabel, chipInfo, pveRoomNow } from '../domain/catalog'
import Btn from './Btn.vue'
import type { PendingAction } from '../types'

/**
 * 一条待处理协议 → 一块操作面板（原 play_ui.html 的 actionBlock / renderAction）。
 *
 * <p>每个分支的 payload 都直接对应 /api/act 的 action 名与参数，改动前请对照
 * ActionRouter 的 switch：网关那边认不出的 action 会原样报错并提示可用名单。
 *
 * <p>标题走 domain/actionMeta 的中文表，协议名只作旁边的小字，方便排障。
 */
const props = defineProps<{ a: PendingAction }>()

const g = game
const me = mePlayer
const name = computed(() => props.a.name || '')
const meta = computed(() => actionMeta(name.value))
const d = computed<Record<string, any>>(() => (props.a.data || {}) as Record<string, any>)

const shopPick = ref<number[]>([])
const pveShopPick = ref<number[]>([])
const abandonPick = ref<number[]>([])
const skillIdInput = ref<string | number>('')
const talentIdInput = ref<string | number>('')

function togglePick(list: number[], v: number) {
  const at = list.indexOf(v)
  if (at >= 0) list.splice(at, 1)
  else list.push(v)
}

// ---- 走一步
// 服务端 direction 权威：0 号出生点也是合法值，用 != null 判断「有没有给」
const srvDirection = computed<number | null>(() =>
  d.value.direction == null ? null : Number(d.value.direction))
const moveList = computed(() => {
  const srv = srvDirection.value
  // 服务端给了就只列它：别的格服务端不认（会回 11023）
  if (srv != null) return [srv]
  return moveCandidates(game.value, mePlayer.value)
})
// frontNodeIds 是「下一个岔路口的候选」，不是相邻格（见 XingShu.GameApi/README）：
// 只有确实在当前节点邻接表里、且不是来路时才当可走方向，否则发过去必回 11023
const frontNodeIds = computed<number[]>(() => {
  const m = mePlayer.value
  if (!m) return []
  const here = Number(m.nodeId ?? 0)
  const back = Number(m.backNodeId ?? 0)
  const raw = (m.frontNodeIds || []).map(Number)
  const nexts = ((game.value.mapGraph || {})[String(here)] || []).map(Number)
  if (!nexts.length) return raw
  return raw.filter((n) => nexts.includes(n) && n !== back && n !== here)
})
const moveHint = computed(() => {
  if (srvDirection.value != null) {
    return '服务端 direction=' + srvDirection.value + '（掷骰事件给的明确方向）'
  }
  if (!moveList.value.length) {
    return '本地邻接表没有可走方向：位置可能没同步，先点「同步位置」重拉房间再试'
  }
  if (frontNodeIds.value.length) {
    return '服务端可走方向 frontNodeIds=' + frontNodeIds.value.join('、') + '（已在邻接表校验）'
  }
  const back = mePlayer.value?.backNodeId
  return '服务端后续步不给方向（规则：不能走来路）：按邻接表除来路'
    + (back == null ? '' : ' ' + back) + ' 外的可走格发'
})

// ---- 落点选目标：canTargetIds 的 key 是玩家 / 怪物 id，统一到 targetUnits 里查名字
const landTargetOptions = computed(() => {
  const units = targetUnits(game.value)
  return Object.keys(d.value.canTargetIds || {}).map((id) => {
    const u = units.find((x) => x.id === Number(id))
    const label = u
      ? u.name + (u.monster ? '（怪）' : '') + (u.isSelf ? '（我）' : '') + ' · HP ' + u.hp + ' · 格 ' + u.nodeId
      : '目标 ' + id
    return { id: Number(id), label }
  })
})

// ---- 选卡：d.cardIds 是候选卡牌 ID；没有时退回自己的手牌
const selectCardOptions = computed(() => {
  const ids: any[] = d.value.cardIds || []
  const list = ids.length
    ? ids.map((id) => ({ id: Number(id), label: cardLabel(Number(id)) }))
    : (mePlayer.value?.cards || []).map((c) => ({
        id: c.cardId,
        label: cardLabel(c.cardId) + ' uid=' + c.uniqueId,
      }))
  return list.slice(0, 8)
})

// ---- 用牌窗口
const noSkill = computed(() => !!d.value.notUseSkill)
const usableCardIds = computed<number[]>(() => d.value.canUseCardIds || [])
const pickedNames = computed(() => {
  const units = targetUnits(game.value)
  return store.targets.map((id) => {
    const u = units.find((x) => x.id === id)
    return u ? u.name + (u.monster ? '（怪）' : '') : '#' + id
  })
})
const pickedNodeText = computed(() =>
  store.targetNodes.length ? '地块 ' + store.targetNodes.join('、') : '未选地块')
const autoSkillId = computed(() => activeSkillOf(mePlayer.value?.heroId, pveRoomNow()) || 0)

function releaseByManualId() {
  const v = Number(skillIdInput.value) || autoSkillId.value
  if (!v) { toast('先填 skillId'); return }
  act({
    action: 'useEffectCard', skillId: v, useSkill: true,
    targetIds: store.targets.slice(),
    targetNodeIds: store.targetNodes.slice(),
  })
}

// ---- 战斗出牌
const battle = computed(() => game.value.battle || ({} as any))
const battleDone = computed(() => {
  const used = battle.value.cardUseState || {}
  return !!used[String(game.value.myPlayerId || 0)]
})
const battleRoles = computed(() => {
  const bt = battle.value
  return [bt.attacker, bt.defender].filter((r: any) => r && typeof r === 'object')
})
const battleMineRole = computed(() =>
  battleRoles.value.find((r: any) => Number(r.playerId) === Number(game.value.myPlayerId || 0)) || null)
function nameOfUnit(pid: number) {
  const u = targetUnits(game.value).find((x) => x.id === Number(pid))
  return u ? u.name : '#' + pid
}

// ---- 弃牌：服务端不下发「要弃几张」，靠 cardInHandLimit 反推
const abandonCards = computed(() => mePlayer.value?.cards || [])
const handLimit = computed(() => Number(game.value.cardInHandLimit || 0))
const abandonNeed = computed(() =>
  handLimit.value > 0 ? Math.max(0, abandonCards.value.length - handLimit.value) : 0)

function abandonSelected() {
  if (!abandonPick.value.length) { toast('先勾选要弃的牌'); return }
  act({ action: 'abandonCard', cardUniqueIds: abandonPick.value.slice() })
}

// ---- PVE 商店 / 筹码 / 天赋
const pveCards = computed<any[]>(() => d.value.cards || [])
const pveAlreadys = computed<any[]>(() => d.value.alreadys || [])
const pveOthers = computed(() => (game.value.players || []).filter((p) => p.id !== game.value.myPlayerId))

const relics = computed<number[]>(() => (Array.isArray(d.value.relics) ? d.value.relics : []))
const relicExtra = computed<Record<string, number>>(() => {
  const extra: Record<string, number> = {}
  if (d.value.lv != null) extra.lv = Number(d.value.lv)
  if (d.value.supLv != null) extra.supLv = Number(d.value.supLv)
  return extra
})

const talentUpRoleId = computed(() => {
  const tu = game.value.talentUp || {}
  return Number(tu.roleId || d.value.roleId || mePlayer.value?.id || game.value.myPlayerId || 0)
})
const talentUpList = computed<number[]>(() => {
  const tu = game.value.talentUp || {}
  if (Array.isArray(tu.talents) && tu.talents.length) return tu.talents
  return Array.isArray(d.value.talents) ? d.value.talents : []
})

function talentUpByManualId() {
  const v = Number(talentIdInput.value) || 0
  if (!v) { toast('先填 talentId'); return }
  act({ action: 'pveTalentUp', roleId: talentUpRoleId.value, talentId: v })
}
</script>

<template>
  <div class="action" :class="'tone-' + meta.tone">
    <div class="head">
      <span class="ico" :class="meta.tone">{{ meta.icon }}</span>
      <span class="title">{{ meta.title }}</span>
      <span class="proto">{{ name }}</span>
    </div>

    <!-- ==================== 掷骰 ==================== -->
    <template v-if="name === 'ThrowDiceC2S'">
      <div class="row"><Btn :payload="{ action: 'throwDice' }" primary>掷骰</Btn></div>
    </template>
    <template v-else-if="name === 'BattleThrowDiceC2S'">
      <div class="row"><Btn :payload="{ action: 'battleDice' }" primary>战斗掷骰</Btn></div>
    </template>
    <template v-else-if="name === 'GambleThrowDicC2S'">
      <div class="row"><Btn :payload="{ action: 'gambleDice' }" primary>赌博掷骰</Btn></div>
    </template>

    <!-- ==================== 移动：直接在棋盘上点地块，不摆按钮 ==================== -->
    <template v-else-if="name === 'MoveC2S' || name === 'ChoiceDirectionC2S'">
      <p class="hint">
        点棋盘上<b>粉色虚线圈</b>的格子{{ name === 'ChoiceDirectionC2S' ? '选方向' : '走' }}，不用在这里点按钮。
        {{ moveHint }}。
      </p>
      <div v-if="!moveList.length" class="row">
        <Btn :payload="{ action: 'syncRoom' }" ghost>同步位置</Btn>
      </div>
    </template>

    <!-- ==================== 商店 ==================== -->
    <template v-else-if="name === 'ShopBuyC2S'">
      <div v-if="(d.cards || []).length">
        <label v-for="(c, i) in d.cards" :key="i" class="shop-item">
          <input type="checkbox" :value="Number(c)" :checked="shopPick.includes(Number(c))"
                 @change="togglePick(shopPick, Number(c))" />
          {{ cardLabel(Number(c)) }}
        </label>
      </div>
      <p v-else class="hint">商店没有可买的卡。</p>
      <div class="row">
        <Btn :payload="{ action: 'shopBuy', cards: shopPick.slice() }" primary>购买选中</Btn>
        <Btn :payload="{ action: 'shopBuy', cards: [] }">不买了</Btn>
      </div>
    </template>

    <!-- ==================== 占卜 / 落点选目标 / 追猎 / 停或继续 ==================== -->
    <template v-else-if="name === 'TriggerDivinationC2S'">
      <div class="row">
        <Btn v-for="id in (d.canChoiceIds || [])" :key="id"
             :payload="{ action: 'triggerDivination', id: Number(id) }" primary>占卜 {{ id }}</Btn>
        <Btn v-if="!(d.canChoiceIds || []).length"
             :payload="{ action: 'triggerDivination', id: 0 }">跳过</Btn>
      </div>
    </template>

    <template v-else-if="name === 'LandChoiceTargetC2S'">
      <p class="hint">这个格子要选一个目标：</p>
      <div class="row">
        <Btn v-for="t in landTargetOptions" :key="t.id"
             :payload="{ action: 'landChoiceTarget', targetIds: [t.id] }" primary>
          选 {{ t.label }}
        </Btn>
        <Btn :payload="{ action: 'landChoiceTarget', targetIds: [], exit: true }">退出选择</Btn>
      </div>
    </template>

    <template v-else-if="name === 'PursuitC2S'">
      <div class="row">
        <Btn v-for="p in (g.players || []).filter((x) => x.id !== g.myPlayerId)" :key="p.id"
             :payload="{ action: 'pursuit', selectPlayerId: p.id }" primary>追 {{ p.nick }}</Btn>
      </div>
    </template>

    <template v-else-if="name === 'StopOrContinueC2S'">
      <div class="row">
        <Btn :payload="{ action: 'stopOrContinue', stop: false }" primary>继续前进</Btn>
        <Btn :payload="{ action: 'stopOrContinue', stop: true }">停下</Btn>
      </div>
    </template>

    <!-- ==================== 用牌 / 放技能窗口 ==================== -->
    <template v-else-if="name === 'UseEffectCardC2S'">
      <!--
        官方语义：cardId != 0 → 服务端指定打某张效果牌（网关已自动回包，不会停在这里）；
        cardId == 0 → 开「用牌 / 放技能」窗口，结束窗口 = 回一条 cardId:0。
        出牌 / 放技能本身走「底部扇形手牌 + 右下角圆钮」的「选中 → 选目标 → 确认」，
        这里只管结束窗口。
      -->
      <p class="hint">
        {{ noSkill ? '服务端标记 notUseSkill=true：本回合不能放技能。' : '在底部扇形手牌里点一张卡、右下角点技能圆，棋盘上点单位 / 格子选目标，再按右下角圆钮「打出 / 释放」。' }}
        <template v-if="usableCardIds.length">
          服务端说 {{ usableCardIds.length }} 张手牌可用：{{ usableCardIds.map((c) => cardLabel(c)).join('、') }}。
        </template>
        <template v-if="d.notMove">这回合不能移动（notMove）。</template>
        已选：{{ pickedNames.length ? pickedNames.join('、') : '无单位目标' }}
        · {{ pickedNodeText }}（点棋盘上的地块也可以）。
      </p>
      <div class="row">
        <Btn :payload="{ action: 'useEffectCard', cardId: 0 }" primary>结束用牌 → 服务器掷骰</Btn>
      </div>
      <div class="row">
        <input v-model="skillIdInput" type="number" :placeholder="'兜底：skillId（自动 ' + autoSkillId + '）'" />
        <Btn :run="releaseByManualId" :disabled="noSkill" ghost>按 id 释放</Btn>
      </div>
      <p class="hint">选中不会立刻发送：再点一次卡面 / 技能圆（或按右下角主圆钮「打出 / 释放」）才发出，单位 / 地块两份目标随请求一起发。</p>
    </template>

    <!-- ==================== 战斗 ==================== -->
    <template v-else-if="name === 'AskBattleC2S'">
      <div class="row">
        <Btn :payload="{ action: 'askBattle', isBattle: true }" primary>应战</Btn>
        <Btn :payload="{ action: 'askBattle', isBattle: false }">不战</Btn>
      </div>
    </template>

    <template v-else-if="name === 'BattleChoiceC2S'">
      <div class="row">
        <Btn :payload="{ action: 'battleChoice', dodge: true }" primary>闪避</Btn>
        <Btn :payload="{ action: 'battleChoice', dodge: false }">不闪避</Btn>
      </div>
    </template>

    <template v-else-if="name === 'BattleUseCardC2S'">
      <!--
        战斗出牌不再有单独页面：出牌改到底部扇形手牌（拖到棋盘上松手 = 打出）。
        底部只展示能打的那一类牌（攻击方 → 攻击牌，防御方 → 防御牌）。
        这里只保留战斗双方信息 + 「出牌完毕」（CardUid=0）兵底入口。
      -->
      <p v-if="battleRoles.length === 2" class="hint">
        战斗 #{{ battle.battleId || 0 }}：{{ nameOfUnit(battleRoles[0].playerId) }}（攻 {{ battleRoles[0].atk ?? '?' }}）
        → {{ nameOfUnit(battleRoles[1].playerId) }}（防 {{ battleRoles[1].def ?? '?' }}）
        <template v-if="pveBattle && battleMineRole">；{{ battlePointText }}</template>
        <template v-if="battle.fightBack">；可反击</template>
        <template v-if="!pveBattle && battleDone">；你已出过牌</template>。
      </p>
      <p class="hint">
        出牌改在<b>底部手牌</b>：
        {{ Number(battle.attacker?.playerId) === Number(g.myPlayerId)
          ? '你是攻击方，只会看到可打出的攻击牌' : '你被攻击，手牌会换成可打出的防御牌' }}；
        把卡面拖到棋盘上松手即打出，也可以点选后按右下角「打出」。
        <template v-if="pveBattle">PVE 按资源点数扣点（{{ battlePointText }}），攻守双方都一样：点数没用完就能继续出战斗牌。</template>
        <template v-else>一场战斗只收一张牌。</template>
        出完（或决定不出）后必须点「出牌完毕」。
      </p>
      <div class="row">
        <Btn :payload="{ action: 'battleCard', cardUid: 0 }" primary>出牌完毕（CardUid=0）</Btn>
      </div>
    </template>

    <!-- ==================== 赌博 / 抽奖 / 选卡 ==================== -->
    <template v-else-if="name === 'StartGambleC2S'">
      <div class="row">
        <Btn :payload="{ action: 'startGamble', isExec: true, guessCode: 0 }" primary>参与</Btn>
        <Btn :payload="{ action: 'startGamble', isExec: false, guessCode: 0 }">不参与</Btn>
      </div>
    </template>

    <template v-else-if="name === 'LotteryChoiceC2S'">
      <div class="row">
        <Btn v-for="n in (d.num ? [Number(d.num)] : [1, 2, 3])" :key="n"
             :payload="{ action: 'lottery', num: n, vals: [] }" primary>抽 {{ n }} 次</Btn>
      </div>
    </template>

    <template v-else-if="name === 'SelectCardC2S'">
      <!-- d.cardIds 是候选卡牌 ID；没有时退回自己的手牌（me.cards 是对象，别直接当 ID 发） -->
      <div class="row">
        <Btn
          v-for="(c, i) in selectCardOptions"
          :key="i"
          :payload="{ action: 'selectCard', cardIds: [c.id], idx: i }"
        >选 {{ c.label }}</Btn>
        <Btn :payload="{ action: 'selectCard', cardIds: [] }">跳过</Btn>
      </div>
    </template>

    <template v-else-if="name === 'MoveAgainC2S'">
      <div class="row"><Btn :payload="{ action: 'moveAgain' }" primary>再走一次</Btn></div>
    </template>

    <template v-else-if="name === 'TriggerEventC2S' || name === 'TriggerDestinyC2S'">
      <div class="row">
        <Btn :payload="{ action: name === 'TriggerEventC2S' ? 'triggerEvent' : 'triggerDestiny' }" primary>触发</Btn>
      </div>
    </template>

    <template v-else-if="name === 'ThrowDiceResultC2S'">
      <div class="row">
        <Btn :payload="{ action: 'throwDiceResult', point: Number((g.lastDice && g.lastDice.point) || 0) }" primary>
          上报点数 {{ Number((g.lastDice && g.lastDice.point) || 0) }}
        </Btn>
      </div>
    </template>

    <!-- ==================== 弃牌 ==================== -->
    <template v-else-if="name === 'AbandonCardC2S'">
      <!--
        服务端不下发「要弃几张」：官方客户端从本地配置 GameModeInfoConfigure.CardInHandLimit()
        读，网页拿不到。网关用「弃牌成功后剩多少」反推出上限并按模式记住。
      -->
      <p class="hint">
        手里 {{ abandonCards.length }} 张<template v-if="handLimit > 0">，这种模式的手牌上限 {{ handLimit }} 张 → 弃 {{ abandonNeed }} 张即可。</template><template v-else>。服务端不告诉上限：按张数试，成功一次后网关会记住该模式的上限（掉线重连也不丢）。</template>
      </p>
      <div v-if="abandonNeed > 0" class="row">
        <Btn :payload="{ action: 'abandonCard', count: 'auto' }" primary>弃 {{ abandonNeed }} 张（弃到上限 {{ handLimit }}）</Btn>
      </div>
      <div v-if="abandonCards.length">
        <label v-for="c in abandonCards" :key="c.uniqueId" class="shop-item">
          <input type="checkbox" :value="c.uniqueId" :checked="abandonPick.includes(c.uniqueId)"
                 @change="togglePick(abandonPick, c.uniqueId)" />
          {{ cardLabel(c.cardId) }}（uid={{ c.uniqueId }}）
        </label>
      </div>
      <p v-else class="hint">没有可弃的手牌。</p>
      <div class="row">
        <Btn v-for="n in abandonCards.length" :key="n"
             :payload="{ action: 'abandonCard', count: n }"
             :primary="handLimit > 0 && n === abandonNeed">弃 {{ n }} 张</Btn>
      </div>
      <div class="row">
        <Btn :run="abandonSelected" :primary="!(handLimit > 0 && abandonNeed > 0)">弃置选中</Btn>
        <Btn :payload="{ action: 'abandonCard', cardUniqueIds: abandonCards.map((c) => c.uniqueId) }">弃置全部</Btn>
      </div>
      <p class="hint">若一直提示被拒（err=11063）：网关会自动重拉房间对齐手牌，再点一次即可；
        就算一直没成功也不会卡死 —— 服务端会在超时后自动弃到上限并继续回合。</p>
    </template>

    <template v-else-if="name === 'UseQuickCardC2S'">
      <div class="row"><Btn :payload="{ action: 'useQuickCard', cardId: 0 }">跳过</Btn></div>
    </template>

    <!-- ==================== PVE ==================== -->
    <template v-else-if="name === 'PVEShopBuyC2S'">
      <!-- 一条协议三件事：买卡（勾选）、转账（选队友）、关店。买卡传的是商店序号（0 起） -->
      <p class="hint">PVE 商店：你有 {{ me?.gold || 0 }} 金币。勾选要买的卡，或直接关店。</p>
      <div v-if="pveCards.length">
        <label v-for="(c, i) in pveCards" :key="i" class="shop-item">
          <input type="checkbox" :value="i" :disabled="!!pveAlreadys[i]"
                 :checked="pveShopPick.includes(i)" @change="togglePick(pveShopPick, i)" />
          [{{ i }}] {{ cardLabel(Number(c)) }}{{ pveAlreadys[i] ? '（已买）' : '' }}
        </label>
      </div>
      <p v-else class="hint">店里没有卡牌。</p>
      <div class="row">
        <Btn :payload="{ action: 'pveShopBuy', buyCards: pveShopPick.slice() }" primary>买下选中</Btn>
        <Btn :payload="{ action: 'pveShopClose' }">直接关店</Btn>
      </div>
      <div v-if="pveOthers.length" class="row">
        <Btn v-for="p in pveOthers" :key="p.id"
             :payload="{ action: 'pveShopTransfer', assistPlayer: p.id }">转账给 {{ p.nick }}</Btn>
      </div>
    </template>

    <template v-else-if="name === 'SelectRelicC2S'">
      <!-- 服务端推 SelectRelicC2S{relics}，回 pveChip{idx}（官方只发 Idx + IsReroll=false） -->
      <p class="hint">
        节点停留：选一件筹码（候选 {{ relics.length }} 件，点整块即选，idx 从 0 起）<template
          v-if="d.lv != null || d.supLv != null">，lv={{ d.lv || 0 }} supLv={{ d.supLv || 0 }}</template>。
      </p>
      <div class="opt-list">
        <Btn
          v-for="(r, i) in relics"
          :key="i"
          :payload="Object.assign({ action: 'pveChip', relics, idx: i }, relicExtra)"
          primary
          cls="opt-btn"
        >
          <span class="ot">{{ i + 1 }}. {{ chipLabel(Number(r)) }}</span>
          <span v-if="chipDesc(Number(r))" class="od">{{ chipDesc(Number(r)) }}</span>
        </Btn>
        <p v-if="!relics.length" class="hint">服务端没给候选（relics 为空）。</p>
      </div>
      <div class="row">
        <Btn :payload="Object.assign({ action: 'pveChip', relics: [], idx: 0 }, relicExtra)" ghost>不选</Btn>
        <Btn :payload="{ action: 'pveChipReroll' }" ghost>刷新候选</Btn>
      </div>
      <p v-if="!store.chipData" class="hint">筹码名字表加载中：先显示 id。</p>
    </template>

    <template v-else-if="name === 'PveHeroTalentUpC2S'">
      <!-- 候选天赋没有名字表（Hub catalog 里没有），能命中筹码表就复用，否则显示 id -->
      <p class="hint">
        PVE 升级点：角色 {{ talentUpRoleId }} 要选一个天赋。
        <template v-if="(g.talentUp || {}).t">候选来自 PveHeroTalentUpS2C（{{ (g.talentUp || {}).t }}）。</template>
      </p>
      <div class="opt-list">
        <Btn
          v-for="t in talentUpList"
          :key="t"
          :payload="{ action: 'pveTalentUp', roleId: talentUpRoleId, talentId: t }"
          primary
          cls="opt-btn"
        >
          <span class="ot">{{ chipInfo(t) ? chipLabel(t) : '天赋 #' + t }}</span>
          <span v-if="chipInfo(t) && chipDesc(t)" class="od">{{ chipDesc(t) }}</span>
        </Btn>
        <p v-if="!talentUpList.length" class="hint">
          服务端没推候选天赋（PveHeroTalentUpS2C 还没到）。下面可手填 id。
        </p>
      </div>
      <div class="row">
        <input v-model="talentIdInput" type="number" placeholder="兜底：talentId" />
        <Btn :run="talentUpByManualId" ghost>按 id 升级</Btn>
      </div>
    </template>

    <template v-else-if="name === 'SelectMechanismC2S'">
      <div class="row">
        <Btn :payload="{ action: 'selectMechanism', select: true }" primary>选择（select=true）</Btn>
        <Btn :payload="{ action: 'selectMechanism', select: false }" ghost>放弃（select=false）</Btn>
      </div>
    </template>

    <template v-else-if="name === 'SelectEventC2S'">
      <div class="row">
        <Btn v-for="(e, i) in (d.events || [])" :key="i"
             :payload="{ action: 'selectEvent', events: d.events, idx: i }" primary>事件 {{ e }}</Btn>
        <Btn v-if="!(d.events || []).length"
             :payload="{ action: 'selectEvent', events: [], idx: 0 }">发送空选择</Btn>
      </div>
    </template>

    <template v-else-if="name === 'MonsterPursuitC2S'">
      <!-- 官方 BattleSelectMonsterWindow：btn_Sure → 选中怪物 id，btn_Cancel → 0（序号由网关按 pending 自动取） -->
      <div class="row">
        <Btn v-for="m in (g.monsters || []).filter((x) => !(x.hp != null && Number(x.hp) <= 0))" :key="m.id"
             :payload="{ action: 'monsterPursuit', selectId: m.id }" primary>
          追击 {{ m.name || m.nick || m.heroName || ('#' + m.id) }}（节点 {{ m.nodeId || '?' }}）
        </Btn>
        <Btn :payload="{ action: 'monsterPursuit', selectId: 0 }"
             :ghost="!!(g.monsters || []).filter((x) => !(x.hp != null && Number(x.hp) <= 0)).length"
             :primary="!(g.monsters || []).filter((x) => !(x.hp != null && Number(x.hp) <= 0)).length">放弃追击</Btn>
      </div>
      <p class="hint">服务端不推候选怪物，按房间里的怪物选；selectId=0 = 不追。</p>
    </template>

    <template v-else-if="name === 'BuyRelicC2S'">
      <!-- 官方 LandRelicWindow：btn_Sure → select=2，btn_Cancel → 0（序号由网关按 pending 自动取） -->
      <p class="hint">
        遗物购买：你有 {{ me?.gold || 0 }} 金币。买下 {{ d.relicGold ? d.relicGold + ' 金币' : '（价格未知）' }}<template
          v-if="d.divinationGold">，占卜 {{ d.divinationGold }} 金币</template>。
      </p>
      <div class="row">
        <Btn :payload="{ action: 'buyRelic', select: 2 }"
             :primary="!d.relicGold || (me?.gold || 0) >= Number(d.relicGold)"
             :ghost="!!d.relicGold && (me?.gold || 0) < Number(d.relicGold)"
             :disabled="!!d.relicGold && (me?.gold || 0) < Number(d.relicGold)">
          买下{{ d.relicGold ? '（' + d.relicGold + ' 金）' : '' }}
        </Btn>
        <Btn :payload="{ action: 'buyRelic', select: 0 }" ghost>放弃</Btn>
      </div>
      <p class="hint">服务端只推价格、不推具体哪件遗物，买下后由服务端结算。</p>
    </template>

    <template v-else-if="name === 'BuyPlantC2S' || name === 'VendorBuyCardC2S'">
      <!-- 官方 RequestPurchaseBuildCardC2S / RequestVendorBuyCardC2S 都只填 IsBuy -->
      <p class="hint">
        {{ name === 'BuyPlantC2S' ? '建筑卡' : '商贩' }}购买：你有 {{ me?.gold || 0 }} 金币<template
          v-if="d.gold">，价格 {{ d.gold }}</template><template
          v-if="d.cardId">，卡牌 {{ cardLabel(Number(d.cardId)) }}</template>。
      </p>
      <div class="row">
        <Btn :payload="{ action: name === 'BuyPlantC2S' ? 'buyPlant' : 'vendorBuy', isBuy: true }" primary>买下</Btn>
        <Btn :payload="{ action: name === 'BuyPlantC2S' ? 'buyPlant' : 'vendorBuy', isBuy: false }" ghost>不买</Btn>
      </div>
    </template>

    <template v-else-if="name === 'SelectRewardCardC2S' || name === 'SelectPlantCardC2S'">
      <div class="row">
        <Btn v-for="(c, i) in (d.cardIds || [])" :key="i"
             :payload="{ action: name === 'SelectPlantCardC2S' ? 'pveBuildShopCard' : 'pveRoundCard', cardIds: d.cardIds, idx: i }"
             primary>选 {{ cardLabel(Number(c)) }}</Btn>
      </div>
    </template>

    <template v-else-if="name === 'NotifyStoryC2S'">
      <div class="row">
        <Btn :payload="{ action: 'pveStory', index: d.index || 0 }" primary>继续剧情</Btn>
      </div>
    </template>

    <template v-else>
      <div class="row">
        <Btn :payload="{ action: name.replace(/C2S2?$/, '').replace(/^(.)/, (m) => m.toLowerCase()) }">发送</Btn>
      </div>
      <p class="hint">这个事件没有专用按钮；需要额外参数时，直接用网关 /api/act 发一条同名动作。</p>
    </template>
  </div>
</template>
