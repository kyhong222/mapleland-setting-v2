/**
 * 바이퍼 스턴 변형 스모크.
 *
 *   npx tsx scripts/viperStunSmoke.ts
 *
 * 기대값: OK만 출력. FAIL이 하나라도 있으면 변형 스킬/스턴 마스터리 배선이 깨진 것.
 *
 * 확인하는 것:
 *  §1 변형 id가 실제 스킬 id와 겹치지 않는다 (겹치면 아이콘·모션·공속이 엉뚱한 스킬로 조회된다)
 *  §2 바이퍼 공격 스킬마다 '(스턴)'이 한 벌씩 붙는다
 *  §3 스턴 비율 — 기본 0 / (스턴) 1 / 자체 스턴 확률을 가진 스킬(에너지 버스터)은 기본에 prop 반영
 *  §4 스턴 마스터리는 상시 합산에서 빠지고 조건부 합산에만 잡힌다
 *  §5 자체 스턴 확률 스킬이 쓰는 혼합 분포가 가중평균과 맞는다
 *  §6 데몰리션 막타 확정 크리(forcedCrit) — 마지막 라인만 크리로 고정되고 나머지는 그대로
 *     (보스 제외 판정은 NhitPanel의 stunImmune에서 한다)
 */

import { attackSkillsForJob, skillsForJob } from '../src/data/skills'
import { JOB_SKILLBOOKS } from '../src/data/skills'
import {
  baseSkillId, damageSkillsForJob, migrateSkillId, stunHitRatio, variantKindOf, variantSkillId,
} from '../src/data/skills/variants'
import { computeCast, mixCasts } from '../src/domain/skillCombat'
import { expectedValue } from '../src/domain/nhitProb'
import { activeBuffEffects, conditionalBuffEffects } from '../src/store/aggregate'
import type { BuffContext } from '../src/store/aggregate'
import type { JobId } from '../src/domain/jobs'

let fails = 0

function expect(label: string, actual: unknown, want: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} → ${JSON.stringify(actual)}${ok ? '' : ` (기대 ${JSON.stringify(want)})`}`)
}

const JOB_IDS = Object.keys(JOB_SKILLBOOKS) as JobId[]

// ── §1 id 충돌 ────────────────────────────────────────────────────
console.log('── 변형 id ──')
const realIds = [...new Set(JOB_IDS.flatMap((j) => skillsForJob(j).map((s) => s.id)))]
expect('변형으로 오인되는 실제 스킬 id', realIds.filter((id) => variantKindOf(id) !== null), [])
expect('변형 id 왕복 (피스트)', baseSkillId(variantSkillId(5121007, 'stun')), 5121007)
expect('변형 id 왕복 (에너지 버스터)', baseSkillId(variantSkillId(5111002, 'stun')), 5111002)
expect('변형 종류 판정', [
  variantKindOf(5121007),
  variantKindOf(variantSkillId(5121007, 'stun')),
], [null, 'stun'])
// 없앤 '(단독 운용)' 변형은 기본 항목으로 되돌린다 (저장된 선택 보정)
expect('없앤 변형 id 보정', [migrateSkillId(805111002), migrateSkillId(5121007)], [5111002, 5121007])

// ── §2 목록 구성 ──────────────────────────────────────────────────
console.log('\n── 스킬 목록 ──')
const viperBase = attackSkillsForJob('viper')
const viperAll = damageSkillsForJob('viper')
// 스크류 펀치는 (풀차징)/(반차징)/(최소 차징) 세 항목이라 2개 더 펼쳐진다 (chargeSkillSmoke.ts)
expect('바이퍼 항목 수 ((기본 + 반·최소 차징 + 에너지 오브 1·2전이) × 스턴)', viperAll.length, (viperBase.length + 2 + 2) * 2)
const nameOf = (id: number) => viperAll.find((s) => s.id === id)?.description?.name
expect('피스트 (스턴) 이름', nameOf(variantSkillId(5121007, 'stun')), '피스트 (스턴)')
expect('에너지 버스터 (스턴) 이름', nameOf(variantSkillId(5111002, 'stun')), '에너지 버스터 (스턴)')
// 스턴 마스터리가 없는 직업에는 (스턴) 항목이 없다 (베놈 중첩 변형은 scripts/venomSmoke.ts)
expect(
  '스턴 마스터리 없는 직업에 변형이 붙는지',
  JOB_IDS.filter((j) => j !== 'viper' && damageSkillsForJob(j).some((s) => variantKindOf(s.id) === 'stun')),
  [],
)

// ── §3 스턴 비율 ──────────────────────────────────────────────────
console.log('\n── 스턴 비율 ──')
expect('피스트 기본', stunHitRatio(5121007, 30), 0)
expect('피스트 (스턴)', stunHitRatio(variantSkillId(5121007, 'stun'), 30), 1)
// 에너지 버스터는 자체 스턴 확률이 있어 기본 항목에 반영된다 — lv1 11% → lv30 40%
// (인게임 값, 상류 스킬북에 없어 보강)
expect('에너지 버스터 기본 lv30', stunHitRatio(5111002, 30), 0.4)
expect('에너지 버스터 기본 lv1', stunHitRatio(5111002, 1), 0.11)
expect('에너지 버스터 (스턴)', stunHitRatio(variantSkillId(5111002, 'stun'), 30), 1)

// ── §4 조건부 버프 배선 ───────────────────────────────────────────
console.log('\n── 스턴 마스터리 합산 ──')
const ctx: BuffContext = {
  activeBuffs: { '5110000': 20 },
  appliedBuffs: {},
  masteryLevels: {},
  jobId: 'viper',
}
const always = activeBuffEffects(ctx)
const onStun = conditionalBuffEffects(ctx, 'stun')
expect('상시 합산에 크리 확률', always.criticalP ?? 0, 0)
expect('상시 합산에 크리 추뎀', always.criticalDamage ?? 0, 0)
// 스킬북 lv20: prop 60 → 크리 확률 60%, damage 160 → 추뎀 **+160%**.
// 크리티컬 샷/스로우/펀치와 달리 -100을 빼지 않는다 (실측, docs/plan.md §크리티컬)
expect('조건부 합산 크리 확률', onStun.criticalP, 60)
expect('조건부 합산 크리 추뎀', onStun.criticalDamage, 160)

// ── §5 단독 운용 혼합 분포 ────────────────────────────────────────
console.log('\n── 혼합 분포 ──')
/** 피스트 1회 시전 (스턴 크리 유무만 다르게) */
const fistCast = (critP: number, critD: number) =>
  computeCast({
    weaponType: 'knuckle', skillId: 5121007, attackCount: 6, kind: 'physical',
    primary: 1000, secondary: 200, watk: 300, mastery: 0.6,
    elementMult: 1, defense: { kind: 'physical', def: 300, levelPenalty: 0 },
    skillPercent: 126, damageMult: 1, critProb: critP, critMult: critD,
    hitMultipliers: [1, 1, 1, 1, 2, 4],
  })
const plain = fistCast(0, 1)
const stunned = fistCast(0.6, (126 + 160) / 126)
if (!plain || !stunned) {
  fails++
  console.log('FAIL 피스트 시전 분포를 만들지 못했다')
} else {
  const mixed = mixCasts([{ weight: 0.6, cast: plain }, { weight: 0.4, cast: stunned }])
  const want = 0.6 * expectedValue(plain.dist) + 0.4 * expectedValue(stunned.dist)
  const got = expectedValue(mixed.dist)
  const ok = Math.abs(got - want) / want < 0.002
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} 혼합 기대 데미지 ${Math.round(got)} (가중평균 ${Math.round(want)})`)
  expect('스턴 쪽이 더 세다', expectedValue(stunned.dist) > expectedValue(plain.dist), true)
  expect('혼합 범위는 양쪽을 덮는다', [
    mixed.totalRange.min <= Math.min(plain.totalRange.min, stunned.totalRange.min),
    mixed.totalRange.max >= Math.max(plain.totalRange.max, stunned.totalRange.max),
  ], [true, true])
}

// ── §6 데몰리션 막타 확정 크리 ────────────────────────────────────
console.log('\n── 데몰리션 막타 확정 크리 ──')
const STUN_CRIT = (435 + 160) / 435
/** 데몰리션 8타 1회 시전 */
const demoCast = (critP: number, forced: boolean) =>
  computeCast({
    weaponType: 'knuckle', skillId: 5121004, attackCount: 8, kind: 'physical',
    primary: 1000, secondary: 200, watk: 300, mastery: 0.6,
    elementMult: 1, defense: { kind: 'physical', def: 300, levelPenalty: 0 },
    skillPercent: 435, damageMult: 1, critProb: critP, critMult: STUN_CRIT,
    forcedCrit: forced ? { line: 7, critMult: STUN_CRIT } : undefined,
  })
const demoPlain = demoCast(0, false)
const demoForced = demoCast(0, true)
const demoAllCrit = demoCast(1, false)
if (!demoPlain || !demoForced || !demoAllCrit) {
  fails++
  console.log('FAIL 데몰리션 시전 분포를 만들지 못했다')
} else {
  // lineRanges는 논크리·크리를 모두 덮는다 → 확정 크리 라인은 최솟값부터 크리 범위다
  const critOnly = { min: Math.floor(demoPlain.lineRanges[7].min * STUN_CRIT), max: demoAllCrit.lineRanges[7].max }
  const last = demoForced.lineRanges[7]
  expect('막타(8타) 최솟값이 크리 최솟값(±1)', Math.abs(last.min - critOnly.min) <= 1, true)
  expect('막타(8타) 최댓값 = 크리 최댓값', last.max, critOnly.max)
  expect('1~7타 범위는 논크리 그대로', demoForced.lineRanges.slice(0, 7), demoPlain.lineRanges.slice(0, 7))
  // 8타 전부 크리(확률 1)일 때 늘어나는 기대값의 1/8이 막타 하나 몫
  const want = expectedValue(demoPlain.dist) + (expectedValue(demoAllCrit.dist) - expectedValue(demoPlain.dist)) / 8
  const got = expectedValue(demoForced.dist)
  const ok = Math.abs(got - want) / want < 0.002
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} 막타 확정 크리 기대 데미지 ${Math.round(got)} (논크리 + 막타 크리분 ${Math.round(want)})`)
  // (스턴) 항목: 1~7타는 크리 확률대로, 막타는 확정
  const demoStun = demoCast(0.6, true)
  expect('(스턴) 항목도 막타는 확정 크리', demoStun?.lineRanges[7], last)
}

console.log(fails ? `\n${fails}건 실패` : '\n전부 통과')
process.exit(fails ? 1 : 0)
