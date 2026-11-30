<script setup lang="ts">
import { computed } from 'vue'
import { noSkill, pickSkill, selectedSkill, skills, type SkillEntry } from '../domain/selection'
import { abilityOfSkill } from '../domain/catalog'
import { abilitySummary } from '../domain/abilityRules'

/**
 * 技能球（右下角主操作圆钮旁的竖列）。
 *
 * <p>位置对齐官方客户端：出牌区在底部中央（扇形手牌），技能是主圆钮旁边的圆形按钮，
 * 统一叫「发动技能」。和手牌同一套「选中」语义：点一下选中、棋盘点目标、
 * 再点一次（或按主圆钮「释放」）才发。能不能放只看服务端窗口
 * （UseEffectCardC2S + notUseSkill）；本地 skillCds 只做展示，
 * proto3 空 map 会省字段导致它永远停在旧值，拿它当开关会让技能永远灰着。
 */
const hint = computed(() => {
  if (!skills.value.length) return '无技能'
  if (noSkill.value) return '本回合禁用'
  if (!skills.value.some((s) => s.max)) return '只有被动'
  return ''
})

function isOn(s: SkillEntry) {
  return Number(selectedSkill.value?.sid || 0) === Number(s.sid)
}

/** 技能球的悬浮提示：释放条件（距离 / 单位 / 地块）+ 服务端窗口说明 */
function tipOf(s: SkillEntry) {
  const ab = abilityOfSkill(s.sid)
  const cond = ab ? abilitySummary(ab) : ''
  return s.name + ' #' + s.sid + (cond ? ' · ' + cond : '') + ' · ' + s.why
}
</script>

<template>
  <section class="skill-col">
    <div v-if="skills.length" class="skill-stack">
      <button
        v-for="s in skills"
        :key="s.sid"
        type="button"
        class="skill-orb"
        :class="{ ready: s.usable, passive: !s.max, active: s.active, on: isOn(s) }"
        :title="tipOf(s)"
        @click="pickSkill(s)"
      >
        <span class="orb-ico">{{ s.name.slice(0, 1) }}</span>
        <span v-if="s.max" class="orb-cd" :class="{ zero: s.left <= 0 }">{{ s.left }}</span>
        <span class="orb-name">{{ s.name }}</span>
      </button>
    </div>
    <span v-else class="skill-cap">{{ hint }}</span>
    <span v-if="skills.length && hint" class="skill-cap warn">{{ hint }}</span>
    <span v-else-if="skills.length" class="skill-cap">发动技能</span>
  </section>
</template>
