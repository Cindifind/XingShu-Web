<script setup lang="ts">
import { computed } from 'vue'
import { act } from '../api'
import { game, myActions, store } from '../store'
import { actionMeta } from '../domain/actionMeta'
import {
  activeAbility, battleCards, battleHint, battlePointText, battleSide, battleView, canBattlePlay, cards,
  clearSelection, finishBattleCards, noSkill, pickedUnitNames, pveBattle, releaseSelected, selectedCard, selectedSkill,
} from '../domain/selection'
import { abilitySummary } from '../domain/abilityRules'
import HandPanel from './HandPanel.vue'
import SkillPanel from './SkillPanel.vue'

/**
 * 底部操作栏（对齐官方客户端：扇形手牌居中，技能 + 主操作圆钮在右下角）。
 *
 * <p>出牌方式：点手牌只是**选中**（在扇形里抬起），棋盘上点单位 / 格子选目标，
 * 再点同一张卡或按右下角圆钮「打出」才发 UseEffectCardC2S；技能同理
 * （选技能圆 → 选目标 → 按「释放」或再点一次圆钮）。
 *
 * <p>右下角那个大圆钮是「这一步的主操作」：选中卡 → 打出；选中技能 → 释放；
 * 否则按 pending 自动变成掷骰 / 战斗掷骰 / 应战 / 闪避 / 出牌完毕，和客户端
 * 「移动！GO GO GO」一个位置一个作用。
 *
 * <p>战斗不再弹窗：底部手牌直接换成战斗牌（攻击方 → 攻击牌，被攻击 → 防御牌），
 * 把卡面拖到棋盘上松手就出牌；右下角主圆钮兼任「出牌完毕」（CardUid=0）。
 *
 * <p>快捷动作（应战 / 闪避 / 继续前进 …）只放点一下就能推进回合的，
 * 需要勾选或填参数的操作留在中间操作台的 pending 面板里，避免误触。
 */
interface QuickBtn {
  label: string
  sub?: string
  icon: string
  tone: 'main' | 'gold' | 'danger' | 'info' | 'ghost'
  payload: Record<string, any>
}

const list = computed(() => myActions.value)
const has = (n: string) => list.value.some((a) => a.name === n)

/** 主圆钮已经接管掷骰 / 结束用牌时，快捷区不再重复摆一个 */
const mainCovers = computed(() => !selectedCard.value && !selectedSkill.value)

function btn(
  label: string,
  payload: Record<string, any>,
  icon: string,
  tone: QuickBtn['tone'] = 'main',
  sub = '',
): QuickBtn {
  return { label, payload, icon, tone, sub }
}

const quick = computed<QuickBtn[]>(() => {
  const out: QuickBtn[] = []
  // 战斗类先出：不应战 / 不闪避会把整局卡住，优先级必须高于掷骰
  if (has('AskBattleC2S')) {
    out.push(btn('应战', { action: 'askBattle', isBattle: true }, '战', 'danger'))
    out.push(btn('不战', { action: 'askBattle', isBattle: false }, '避', 'ghost'))
  }
  if (has('BattleChoiceC2S')) {
    out.push(btn('闪避', { action: 'battleChoice', dodge: true }, '闪', 'danger'))
    out.push(btn('硬抗', { action: 'battleChoice', dodge: false }, '抗', 'ghost'))
  }
  if (has('BattleThrowDiceC2S')) out.push(btn('战斗掷骰', { action: 'battleDice' }, '战', 'danger'))
  if (has('BombThrowDiceC2S')) out.push(btn('炸弹骰', { action: 'bombDice' }, '炸', 'danger'))
  if (has('GambleThrowDicC2S')) out.push(btn('赌博掷骰', { action: 'gambleDice' }, '赌', 'gold'))

  if (has('StopOrContinueC2S')) {
    out.push(btn('继续前进', { action: 'stopOrContinue', stop: false }, '行', 'main'))
    out.push(btn('停下', { action: 'stopOrContinue', stop: true }, '停', 'ghost'))
  }

  if (has('ThrowDiceResultC2S')) {
    const p = Number((game.value.lastDice && game.value.lastDice.point) || 0)
    out.push(btn('上报点数 ' + p, { action: 'throwDiceResult', point: p }, '点', 'main'))
  }
  if (has('MoveAgainC2S')) out.push(btn('再走一次', { action: 'moveAgain' }, '行', 'main'))

  if (has('UseEffectCardC2S') && !mainCovers.value && !battleView.value) {
    // 选中了卡 / 技能时，主圆钮做的是「打出 / 释放」，结束用牌才需要单独摆出来
    out.push(btn('结束用牌', { action: 'useEffectCard', cardId: 0 }, '牌', 'ghost', '服务器掷骰'))
  }
  if (has('TriggerEventC2S')) out.push(btn('触发事件', { action: 'triggerEvent' }, '事', 'info'))
  if (has('TriggerDestinyC2S')) out.push(btn('触发命运', { action: 'triggerDestiny' }, '命', 'info'))
  if (has('NotifyStoryC2S')) {
    out.push(btn('继续剧情', { action: 'pveStory', index: 0 }, '剧', 'info'))
  }
  return out
})

/** 右下角主圆钮：这一步最该点的东西（和客户端「移动！GO GO GO」同位） */
const main = computed<{ label: string; sub: string; ready: boolean; run: () => void }>(() => {
  if (selectedCard.value) {
    return {
      label: '打出！',
      sub: battleView.value ? '战斗出牌' : '出牌',
      ready: true,
      run: releaseSelected,
    }
  }
  if (selectedSkill.value) {
    return { label: '释放！', sub: '发动技能', ready: !noSkill.value, run: releaseSelected }
  }
  // 战斗出牌窗口：主圆钮 = 出牌完毕（PVP 一场只收一张牌；PVE 按点数，点数没用完还能继续出）
  if (battleView.value) {
    return {
      label: '出牌完毕',
      sub: pveBattle.value
        ? (canBattlePlay.value ? battlePointText.value + ' · 还能继续出' : '点数已用完')
        : (canBattlePlay.value ? '也可拖牌出牌' : '本场已出过牌'),
      ready: true,
      run: finishBattleCards,
    }
  }
  // 战斗不弹窗：应战 / 闪避 / 战斗掷骰都改由主圆钮（常规选项）与右侧快捷区承担
  if (has('AskBattleC2S')) {
    return {
      label: '应战', sub: '「不战」在右边', ready: true,
      run: () => act({ action: 'askBattle', isBattle: true }),
    }
  }
  if (has('BattleChoiceC2S')) {
    return {
      label: '闪避', sub: '「硬抗」在右边', ready: true,
      run: () => act({ action: 'battleChoice', dodge: true }),
    }
  }
  if (has('BattleThrowDiceC2S')) {
    return {
      label: '战斗掷骰', sub: 'DANGER', ready: true,
      run: () => act({ action: 'battleDice' }),
    }
  }
  if (has('ThrowDiceC2S')) {
    return { label: '掷骰子', sub: 'GO GO GO', ready: true, run: () => act({ action: 'throwDice' }) }
  }
  if (has('UseEffectCardC2S')) {
    return {
      label: '结束用牌', sub: '服务器掷骰', ready: true,
      run: () => act({ action: 'useEffectCard', cardId: 0 }),
    }
  }
  if (has('ChoiceDirectionC2S')) {
    return { label: '点棋盘', sub: '粉圈格 = 选方向', ready: false, run: () => {} }
  }
  if (has('MoveC2S')) {
    return { label: '点棋盘', sub: '粉圈格 = 移动', ready: false, run: () => {} }
  }
  const a = list.value[0]
  if (a) {
    // 待处理不再摆右侧操作台：主圆钮就是打开地图上那个弹窗的入口
    return { label: '待处理', sub: actionMeta(a.name).title, ready: true, run: () => { store.actionOpen = true } }
  }
  // pending 空但轮到我：服务端要等用牌窗口 / 弃牌处理完才下发掷骰，这里直接补上
  const cur = Number(game.value.curPlayerId || 0)
  if (!cur || cur === Number(game.value.myPlayerId || 0)) {
    return { label: '掷骰子', sub: 'GO GO GO', ready: true, run: () => act({ action: 'throwDice' }) }
  }
  return { label: '等待', sub: '对手行动中', ready: false, run: () => {} }
})

/** 主圆钮上方的小字：出牌窗口里手牌几张一眼可见 */
const castSub = computed(() => {
  if (battleView.value) {
    const n = battleCards.value.length
    const pts = pveBattle.value ? ' · ' + battlePointText.value : ''
    if (selectedCard.value) return '战斗牌 1 / 可出 ' + n + pts
    return (battleSide.value === 'attacker' ? '攻击牌 ' : '防御牌 ') + n + ' 张' + pts
  }
  if (selectedCard.value) return '已选 1 / 手牌 ' + cards.value.length
  if (selectedSkill.value) return '发动技能 · 点圆钮释放'
  return '手牌 ' + cards.value.length
})

const units = computed(() => store.targets.length)
const nodes = computed(() => store.targetNodes.length)
/** 已选目标的真实名字：一眼看出拿到的是地块还是敌人 / 友方 */
const unitNames = computed(() => pickedUnitNames.value)
const nodeText = computed(() => store.targetNodes.map((n) => '#' + n).join('、'))
const heldName = computed(() => {
  const c = selectedCard.value
  if (c) return c.name || '手牌 #' + c.cardId
  return selectedSkill.value?.name || ''
})

/** 选中卡 / 技能时的释放条件（地块 + 距离 + 单位，来自 /api/abilities） */
const condHint = computed(() => {
  const ab = activeAbility.value
  return ab ? abilitySummary(ab) : ''
})

const note = computed(() => {
  if (battleView.value) return battleHint()
  const c = selectedCard.value
  if (c) {
    return (condHint.value ? '条件：' + condHint.value + ' · ' : '') +
      '拖到上方「出牌区」松手，或按右下角「打出」；Esc / 「取消」放下'
  }
  const s = selectedSkill.value
  if (s) {
    return (condHint.value ? '条件：' + condHint.value + ' · ' : '') +
      '选好目标后按右下角「释放」，再次点技能圆也可以；Esc / 「取消」放下'
  }
  if (store.directionBreak) return '方向卡生效：本次移动可以选来路（粉色圈包含身后那格）'
  if (quick.value.length) return ''
  if (!game.value.roomId) return '还没进房间：在中间的卡片里选模式建房或加入房间'
  const a = list.value[0]
  if (a && (a.name === 'MoveC2S' || a.name === 'ChoiceDirectionC2S')) {
    return a.name === 'ChoiceDirectionC2S'
      ? '点棋盘上粉色虚线圈的格子选方向'
      : '点棋盘上粉色虚线圈的格子移动'
  }
  if (a) return '本步需要先完成「' + actionMeta(a.name).title + '」：点地图上的「待处理」徽标或按右下角圆钮处理'
  const wait = String(store.view?.waiting || store.view?.note || '')
  if (wait) return wait
  const cur = Number(game.value.curPlayerId || 0)
  const other = (game.value.players || []).find((p) => p.id === cur && !p.isSelf)
  return other ? '等待 ' + (other.nick || other.id) + ' 行动…' : '等待服务器下发下一个动作…'
})

function clearTargets() {
  store.targets.splice(0, store.targets.length)
  store.targetNodes.splice(0, store.targetNodes.length)
}
</script>

<template>
  <footer class="dock">
    <!-- 左：举起的手牌 / 已选目标（名字一眼可见）+ 下一步说明 -->
    <div class="dock-side dock-side-l">
      <div v-if="selectedCard || selectedSkill" class="dock-targets">
        <span class="dt-label">已举起</span>
        <span class="dt-chip" :title="heldName">{{ heldName }}</span>
        <button
          type="button" class="dt-clear" title="取消选中（Esc / 把牌拖回手牌也可以）"
          @click="clearSelection"
        >取消</button>
      </div>
      <div v-if="units || nodes" class="dock-targets">
        <span class="dt-label">已选目标</span>
        <span v-if="units" class="dt-chip" :title="unitNames.join('、') || '单位'">单位 {{ units }}<template v-if="unitNames.length"> · {{ unitNames.join('、') }}</template></span>
        <span v-if="nodes" class="dt-chip" :title="'地块 ' + nodeText">地块 {{ nodes }} · {{ nodeText }}</span>
        <button type="button" class="dt-clear" @click="clearTargets">清空</button>
      </div>
      <p class="dock-note">{{ note }}</p>
    </div>

    <!-- 中：扇形手牌 -->
    <div class="dock-fan">
      <HandPanel />
    </div>

    <!-- 右：快捷动作 + 技能圆 + 主操作圆钮 -->
    <div class="dock-side dock-side-r">
      <div v-if="quick.length" class="quick-col">
        <button
          v-for="b in quick"
          :key="b.label"
          type="button"
          class="quick-pill"
          :class="b.tone"
          :title="b.sub || b.label"
          @click="act(b.payload)"
        >
          <span class="qp-ico">{{ b.icon }}</span>{{ b.label }}
        </button>
      </div>

      <div class="cast-zone">
        <SkillPanel v-if="!battleView" />
        <button
          type="button"
          class="big-act"
          :class="{ ready: main.ready }"
          :disabled="!main.ready"
          @click="main.run()"
        >
          <span class="ba-sub">{{ main.sub }}</span>
          <b class="ba-label">{{ main.label }}</b>
          <span class="ba-note">{{ castSub }}</span>
        </button>
      </div>
    </div>
  </footer>
</template>
