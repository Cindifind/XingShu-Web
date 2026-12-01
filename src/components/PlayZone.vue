<script setup lang="ts">
import { computed } from 'vue'
import { toast } from '../api'
import { game, store, targetUnits, toggleTargetUnit } from '../store'
import type { TargetUnitLite } from '../store'
import {
  activeAbility, battlePointText, battleSide, battleView, pveBattle, selectedCard, selectedSkill,
} from '../domain/selection'
import { distanceFromMe, relationName, unitPickError } from '../domain/abilityRules'
import { cardNameOf } from '../domain/catalog'
import { heroArt } from '../domain/art'
import { playerColor } from '../domain/lands'

/**
 * 全屏地图上方的「出牌区」：大块投放面板，挡住地图也没关系。
 *
 * <p>两件事挤在同一块地方：
 *  · 拖卡时它是投放区 —— 落在这里松手 = 打出（拖回手牌 = 不打出）；
 *  · 手里举着需要**选单位**的卡 / 技能时，这里直接列出所有敌人 / 友方
 *    （按卡牌的 relation 决定摆哪一组），点一行 = 选中那个单位，
 *    并让棋盘把视角移到它身上；点第二下取消。
 *
 * <p>只吃**地块**目标的卡 / 技能不摆这个 UI（收起面板），
 * 让玩家直接点地图上高亮的格子；只拖动卡时面板才会重新露出来当投放区。
 */
const emit = defineEmits<{ (e: 'focus', nodeId: number): void }>()

const ab = activeAbility
const rel = computed(() => ab.value?.units?.relation)

/** 当前举着的东西（卡或技能） */
const held = computed(() => selectedCard.value || selectedSkill.value || null)
const heldName = computed(() => {
  const c = selectedCard.value
  if (c) return c.name || cardNameOf(c.cardId) || '未收录'
  return selectedSkill.value?.name || ''
})

const units = computed(() => targetUnits(game.value))
/** 所有敌人（怪物），倒下的也列出来但置灰 */
const enemies = computed(() => units.value.filter((u) => u.monster))
/** 所有友方（玩家），自己也在里面 */
const allies = computed(() => units.value.filter((u) => !u.monster))

const showEnemies = computed(() => {
  const r = rel.value
  return r === 'hostile' || r === 'monster' || r === 'any'
})
const showAllies = computed(() => {
  const r = rel.value
  return r === 'ally' || r === 'player' || r === 'self' || r === 'any'
})

/** 需要单位目标的卡 / 技能：这里列人 */
const wantUnits = computed(() => !!ab.value && !!ab.value.units && ab.value.units.max !== 0)
/** 只吃地块目标的卡 / 技能：不摆这个 UI，交给地图上的高亮格 */
const nodeOnly = computed(() => !!ab.value
  && (!ab.value.units || ab.value.units.max === 0) && !!ab.value.nodes)
const listOn = computed(() => wantUnits.value
  && ((showEnemies.value && enemies.value.length > 0) || (showAllies.value && allies.value.length > 0)))
/** 面板是否常驻（拖卡时由 body.card-dragging 另外强制显示） */
const shown = computed(() => listOn.value || (!!held.value && !nodeOnly.value))

const maxUnits = computed(() => {
  const max = ab.value?.units?.max
  return max == null ? 0 : Math.max(0, Number(max) || 0)
})

const unitHint = computed(() => {
  const u = ab.value?.units
  if (!u) return ''
  const need = u.max == null
    ? '至少 ' + u.min + ' 个'
    : u.min === u.max ? String(u.min) : u.min + '-' + u.max
  return '选 ' + need + relationName(u.relation)
})

const headSub = computed(() => {
  if (battleView.value) {
    const what = battleSide.value === 'attacker' ? '攻击牌' : '防御牌'
    const pts = pveBattle.value ? '（' + battlePointText.value + '）' : ''
    return '把' + what + '拖到这里松手 = 打出' + pts
  }
  if (!held.value) return '把卡拖到这里松手打出'
  if (listOn.value) return '《' + heldName.value + '》：' + unitHint.value + ' · 点名字选中，视角跟过去'
  if (nodeOnly.value) return '《' + heldName.value + '》：点地图上的高亮地块'
  return '《' + heldName.value + '》· 拖到这里松手打出'
})

/** 从我这格出发的 BFS 距离：列表里标「距几格」 */
const dist = computed(() => distanceFromMe(game.value))

function whereOf(u: TargetUnitLite) {
  const node = Number(u.nodeId ?? NaN)
  const at = Number.isFinite(node) ? '格 ' + node : '格 ?'
  const d = Number.isFinite(node) ? dist.value.get(node) : null
  return d == null ? at : at + ' · 距 ' + d
}

function picked(u: TargetUnitLite) {
  return store.targets.includes(u.id)
}

/** 点不动的具体原因（关系 / 距离 / 已倒下） */
function why(u: TargetUnitLite) {
  const a = ab.value
  if (!a) return ''
  if (u.dead) return a.name + '：' + u.name + ' 已经倒下'
  return unitPickError(a, u)
}

function faceStyle(u: TargetUnitLite) {
  const art = heroArt(u.heroId)
  return art ? { backgroundImage: 'url("' + art + '")' } : { background: playerColor(game.value, u.id) }
}

function hpPct(u: TargetUnitLite) {
  const hp = Number(u.hp ?? 0)
  const max = Number(u.maxHp ?? 0) || hp
  if (!max) return 0
  return Math.max(0, Math.min(100, (hp / max) * 100))
}

/**
 * 点列表里的一行：合法就选中（再点取消），并把视角移到它脚下那一格。
 * 单选卡（max=1）换目标时直接替换，不用先取消。
 */
function pick(u: TargetUnitLite) {
  const a = ab.value
  if (!a) return
  const bad = why(u)
  if (bad) { toast(bad); return }
  const on = picked(u)
  const max = maxUnits.value
  if (!on && max > 1 && store.targets.length >= max) {
    toast(a.name + '：最多选 ' + max + ' 个' + relationName(a.units?.relation))
    return
  }
  if (!on && max === 1) store.targets = [u.id]
  else toggleTargetUnit(u.id)
  if (on) return
  const node = Number(u.nodeId ?? NaN)
  if (Number.isFinite(node)) emit('focus', node)
}
</script>

<template>
  <div class="play-zone" :class="{ 'pz-on': shown }">
    <header class="pz-head">
      <span class="pz-ico">✦</span>
      <b>出牌区</b>
      <span class="pz-sub">{{ headSub }}</span>
      <span v-if="listOn" class="pz-picked">
        已选 {{ store.targets.length }}<template v-if="maxUnits">/{{ maxUnits }}</template>
      </span>
    </header>

    <!-- 需要选单位：列出所有敌人 / 友方，点一行 = 选中并把视角移过去 -->
    <div v-if="listOn" class="pz-lists">
      <section v-if="showEnemies && enemies.length" class="pz-group">
        <div class="pz-ghead">
          <i class="pz-dot foe" />敌人<span class="pz-n">{{ enemies.length }}</span>
          <span class="pz-gtip">点一下选中，地图视角移到它身上</span>
        </div>
        <div class="pz-grid">
          <button
            v-for="u in enemies" :key="'e' + u.id"
            type="button" class="pz-unit ap-row"
            :class="{ on: picked(u), off: !picked(u) && !!why(u), dead: u.dead }"
            :title="why(u) || (picked(u) ? '再点一下取消' : '点一下选中并把视角移过去')"
            @click="pick(u)"
          >
            <span class="ap-face" :class="{ fallback: !heroArt(u.heroId) }" :style="faceStyle(u)">
              <template v-if="!heroArt(u.heroId)">{{ u.name.slice(0, 1) }}</template>
            </span>
            <span class="ap-info">
              <span class="ap-name">{{ u.name }}<span v-if="u.isBot" class="pz-tag">BOT</span></span>
              <span class="ap-meta">HP {{ u.hp ?? '?' }}<template v-if="u.maxHp">/{{ u.maxHp }}</template> · {{ whereOf(u) }}</span>
              <span class="ap-hp"><i :style="{ width: hpPct(u) + '%' }" /></span>
            </span>
            <span v-if="picked(u)" class="pz-check">✓</span>
          </button>
        </div>
      </section>

      <section v-if="showAllies && allies.length" class="pz-group">
        <div class="pz-ghead">
          <i class="pz-dot" />友方<span class="pz-n">{{ allies.length }}</span>
          <span class="pz-gtip">点一下选中，地图视角移到它身上</span>
        </div>
        <div class="pz-grid">
          <button
            v-for="u in allies" :key="'a' + u.id"
            type="button" class="pz-unit ap-row"
            :class="{ on: picked(u), off: !picked(u) && !!why(u), dead: u.dead }"
            :title="why(u) || (picked(u) ? '再点一下取消' : '点一下选中并把视角移过去')"
            @click="pick(u)"
          >
            <span class="ap-face" :class="{ fallback: !heroArt(u.heroId) }" :style="faceStyle(u)">
              <template v-if="!heroArt(u.heroId)">{{ u.name.slice(0, 1) }}</template>
            </span>
            <span class="ap-info">
              <span class="ap-name">{{ u.name }}<span v-if="u.isSelf" class="ap-me">我</span></span>
              <span class="ap-meta">HP {{ u.hp ?? '?' }}<template v-if="u.maxHp">/{{ u.maxHp }}</template> · {{ whereOf(u) }}</span>
              <span class="ap-hp"><i :style="{ width: hpPct(u) + '%' }" /></span>
            </span>
            <span v-if="picked(u)" class="pz-check">✓</span>
          </button>
        </div>
      </section>
    </div>

    <!-- 不需要选人：一整块投放区 -->
    <div v-else class="pz-drop">
      <b>松手打出</b>
      <span>拖到这里或按右下角「打出」；拖回手牌 = 不打出</span>
    </div>
  </div>
</template>
