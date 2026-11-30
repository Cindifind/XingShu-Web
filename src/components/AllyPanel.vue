<script setup lang="ts">
import { computed } from 'vue'
import { toast } from '../api'
import { game, store, targetUnits, toggleTargetUnit } from '../store'
import type { TargetUnitLite } from '../store'
import { activeAbility } from '../domain/selection'
import { relationName, unitPickError } from '../domain/abilityRules'
import { heroArt } from '../domain/art'
import { playerColor } from '../domain/lands'

/**
 * 左上角「友方」：对局中把玩家角色从地图上抽出来排成一列。
 *
 * <p>点一行 = 选中那个角色（和在地图上点他所在的格子等价），
 * 再点一次取消；转账、选目标、出牌都能从这里选人。
 * 手里举着卡 / 技能时按释放条件（关系 + 距离）置灰并给出原因，
 * 和棋盘上的青色圈是一套判定（unitPickError）。
 */
const inMatch = computed(() => Number(game.value.state || 0) === 25)
const rows = computed(() => targetUnits(game.value).filter((u) => !u.monster))
const ab = activeAbility

/** 没选卡时随便选（转账 / 协议选目标）；选了卡 / 技能就按条件表判 */
function why(u: TargetUnitLite) {
  const a = ab.value
  if (!a) return u.dead ? '已经倒下' : ''
  return unitPickError(a, u)
}

function picked(u: TargetUnitLite) {
  return store.targets.includes(u.id)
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

function pick(u: TargetUnitLite) {
  const a = ab.value
  if (a) {
    const whyNot = unitPickError(a, u)
    if (whyNot) { toast(whyNot); return }
    const max = a.units?.max
    if (max != null && max > 0 && !picked(u) && store.targets.length >= max) {
      toast(a.name + '：最多选 ' + max + ' 个' + relationName(a.units?.relation))
      return
    }
  } else if (u.dead) {
    toast(u.name + ' 已经倒下')
    return
  }
  toggleTargetUnit(u.id)
}
</script>

<template>
  <div v-if="inMatch && rows.length" class="ally-panel">
    <div class="ap-head">
      友方 <span class="ap-n">{{ rows.length }}</span>
      <span v-if="ab" class="ap-cond">选{{ relationName(ab.units?.relation) }}</span>
    </div>
    <button
      v-for="u in rows" :key="u.id"
      type="button"
      class="ap-row"
      :class="{ on: picked(u), off: !picked(u) && !!why(u), self: u.isSelf, dead: u.dead }"
      :title="why(u) || (picked(u) ? '再点一下取消' : '点一下选中（和点地图上的角色一样）')"
      @click="pick(u)"
    >
      <span class="ap-face" :class="{ fallback: !heroArt(u.heroId) }" :style="faceStyle(u)">
        <template v-if="!heroArt(u.heroId)">{{ u.name.slice(0, 1) }}</template>
      </span>
      <span class="ap-info">
        <span class="ap-name">{{ u.name }}<span v-if="u.isSelf" class="ap-me">我</span></span>
        <span class="ap-meta">HP {{ u.hp ?? '?' }}<template v-if="u.maxHp">/{{ u.maxHp }}</template> · 格 {{ u.nodeId ?? '?' }}</span>
        <span class="ap-hp"><i :style="{ width: hpPct(u) + '%' }" /></span>
      </span>
    </button>
  </div>
</template>
