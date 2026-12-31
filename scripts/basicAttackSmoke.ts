/**
 * 수동 스모크 테스트: 기본 공격 + 아란 스윙 연계 (tsx)
 *  - 기본 공격(합성 id 1, 물리 100% 1타)이 모든 직업 목록 맨 앞에 하나씩 있다
 *  - 아대 기본 공격은 럭키세븐 예외식이 아니라 일반 스공(LUK×3.6 + DEX + STR)과 숙련도를 쓴다
 *  - 마법사 기본 공격은 STR·DEX, 완드/스태프 계수 3.2/4.4 (mnwvs077 CalcDamage.cpp PDamage)
 *  - 공속: 석궁·건만 자기 곡선, 나머지는 평타 곡선
 *  - 아란만 '기본 공격 + 더블 스윙', '기본 공격 + 더블 스윙 + 트리플 스윙' 연계가 있고, 1회 시전은 구성 공격의 독립 합
 *  - 합성 id가 실제 스킬·변형 id와 겹치지 않는다
 */
import { existsSync } from 'fs'
import {
  BASIC_ATTACK_ID, BASIC_ATTACK_SKILL, SWING_COMBOS, basicAttackMotion, baseSkillId, damageSkillsForJob, mainSkillId, nhitSkillsForJob, stunHitRatio, variantSkillId,
} from '../src/data/skills/variants'
import { HEAL_SKILL_ID, findSkillById, skillAttackAt, skillLineCount } from '../src/data/skills'
import { attackIntervalMs, BASIC_MS } from '../src/data/attackSpeed'
import type { SpeedContext } from '../src/data/attackSpeed'
import { calcLuckyBase } from '../src/domain/attackPower'
import { JOBS, basicAttackStats } from '../src/domain/jobs'
import type { JobId } from '../src/domain/jobs'
import { chainCasts, computeCast } from '../src/domain/skillCombat'
import type { CastDamageParams } from '../src/domain/skillCombat'
import { expectedValue } from '../src/domain/nhitProb'
import type { WeaponType } from '../src/domain/weapons'

let fail = 0
const check = (ok: boolean, msg: string) => {
  if (!ok) fail++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

console.log('항목')
for (const job of Object.keys(JOBS) as JobId[]) {
  const list = damageSkillsForJob(job)
  const ids = list.map((s) => s.id)
  check(ids[0] === BASIC_ATTACK_ID && ids.filter((i) => i === BASIC_ATTACK_ID).length === 1, `${JOBS[job].label}: 맨 앞에 기본 공격 1개`)
  check(new Set(ids).size === ids.length, `${JOBS[job].label}: 항목 id 중복 없음`)
  const combos = list.filter((s) => SWING_COMBOS.has(s.id)).map((s) => s.description?.name)
  check(
    JSON.stringify(combos) === JSON.stringify(job === 'aran' ? ['기본 공격 + 더블 스윙', '기본 공격 + 더블 스윙 + 트리플 스윙'] : []),
    `${JOBS[job].label}: 스윙 연계 ${combos.length}개`,
  )
}
const att = skillAttackAt(BASIC_ATTACK_SKILL, 1)
check(att?.kind === 'physical' && att.skillPercent === 100 && !att.element && skillLineCount(BASIC_ATTACK_SKILL, 1) === 1, '물리 100% · 무속성 · 1타')
check([BASIC_ATTACK_ID, ...SWING_COMBOS.keys()].every((id) => !findSkillById(id) && baseSkillId(id) === id), '합성 id가 스킬북·변형과 겹치지 않음')
const stunId = variantSkillId(BASIC_ATTACK_ID, 'stun')
check(damageSkillsForJob('viper').some((s) => s.id === stunId) && baseSkillId(stunId) === BASIC_ATTACK_ID && stunHitRatio(stunId, 1) === 1, '바이퍼 기본 공격 (스턴) 변형')
const bishop = nhitSkillsForJob('bishop').map((s) => s.id)
check(bishop[0] === BASIC_ATTACK_ID && bishop.indexOf(HEAL_SKILL_ID) > 1, '비숍: 힐이 기본 공격 앞으로 끼어들지 않음')

check([BASIC_ATTACK_ID, ...SWING_COMBOS.keys()].every((id) => existsSync(`public/skill-icons/${mainSkillId(id)}.png`)), '기본 공격·연계 아이콘 파일 있음')

console.log('데미지')
const base: CastDamageParams = {
  weaponType: 'claw', skillId: BASIC_ATTACK_ID, attackCount: 1, kind: 'physical', primary: 800, secondary: 150, watk: 100, mastery: 0.6,
  elementMult: 1, skillPercent: 100, damageMult: 1, critProb: 0, critMult: 1,
}
const claw = computeCast(base)!.totalRange
check(claw.max === 800 * 3.6 + 150 && claw.min === Math.floor(800 * 3.6 * 0.9 * 0.6 + 150), `아대: LUK×3.6 + 부스탯, 숙련도 60% (${claw.min}~${claw.max})`)
check(claw.max !== calcLuckyBase(800, 100).max, '아대: 럭키세븐 예외식이 아님')
const s = basicAttackStats(JOBS.bishop)
check(s.primaryStat === 'STR' && s.secondaryStats.join() === 'DEX', '마법사: STR 주스탯 · DEX 부스탯')
check((['nightLord', 'hero', 'captain'] as const).every((j) => basicAttackStats(JOBS[j]).primaryStat === JOBS[j].primaryStat), '물리 직업: 직업 스탯 그대로')
for (const weaponType of ['wand', 'staff'] as const) {
  const r = computeCast({ ...base, weaponType, primary: 100, secondary: 20, mastery: 0.1 })!.totalRange
  check(r.max === 460 && r.min === Math.floor(100 * 3.2 * 0.9 * 0.1 + 20), `${weaponType}: 베기 4.4 · 찌르기 3.2 (${r.min}~${r.max})`)
}

console.log('공속 (6단계)')
const ms = (weaponType: WeaponType, step = 6) => {
  const ctx: SpeedContext = { weaponSpeedStep: step, boosterSteps: 0, castBoostSteps: 0, windBoostSteps: 0, skillLevel: 1, kind: 'physical', weaponType }
  return attackIntervalMs(BASIC_ATTACK_ID, ctx)
}
check(ms('crossbow') === 870, `석궁 ${ms('crossbow')}ms`)
check(ms('gun', 5) === 780, `건 5단계 ${ms('gun', 5)}ms`)
check((['oneHandedSword', 'spear', 'bow', 'claw', 'dagger', 'knuckle', 'wand'] as const).every((w) => ms(w) === BASIC_MS[6]), '그 외 무기 = 평타 곡선')

console.log('아란 연계')
const ctxAran: SpeedContext = { weaponSpeedStep: 6, boosterSteps: 0, castBoostSteps: 0, windBoostSteps: 0, skillLevel: 1, kind: 'physical', weaponType: 'polearm' }
check(attackIntervalMs(2, ctxAran) === null, '2연계는 DPM 미산출')
const setMs = [2, 3, 4, 5, 6, 7, 8, 9].map((weaponSpeedStep) => attackIntervalMs(3, { ...ctxAran, weaponSpeedStep }))
check(JSON.stringify(setMs) === JSON.stringify([1230, 1320, 1440, 1530, 1590, 1740, 1830, null]), `3연계 1세트 2~9속 = ${setMs.join('·')} (9속은 미측정 → 평타 폴백 금지)`)
check(attackIntervalMs(3, { ...ctxAran, weaponSpeedStep: 8, boosterSteps: 2 }) === 1590, '3연계: 부스터 2단계 적용 (8 → 6속)')
check(mainSkillId(2) === 21000002 && mainSkillId(3) === 21100001 && SWING_COMBOS.get(3)?.subId === 21000002, '아이콘·레벨은 마지막 타 기준')
const double = findSkillById(21000002)!
check(findSkillById(21100001)?.requiredSkillLevels?.['21000002'] === double.masterLevel, `트리플 스윙 선행 = 더블 스윙 마스터(${double.masterLevel}) → 연계의 더블 스윙은 마스터 고정`)
const cast = (skillId: number, attackCount: number, skillPercent: number) =>
  computeCast({ ...base, weaponType: 'polearm', skillId, attackCount, skillPercent })!
const swingBasic = computeCast({ ...base, weaponType: 'polearm', motion: basicAttackMotion('aran') })!
check(swingBasic.totalRange.min === Math.floor(800 * 5 * 0.9 * 0.6 + 150) && swingBasic.totalRange.max === 800 * 5 + 150, `기본 공격 베기 고정 5.0 (${swingBasic.totalRange.min}~${swingBasic.totalRange.max})`)
const dkBasic = computeCast({ ...base, weaponType: 'polearm', motion: basicAttackMotion('darkKnight') })!
check(dkBasic.totalRange.min === Math.floor(800 * 3 * 0.9 * 0.6 + 150), '다크나이트 폴암 기본 공격은 찌르기 포함 그대로')
const parts = [swingBasic, cast(21000002, 2, 170), cast(21100001, 2, 240)]
const chained = chainCasts(parts)
const sum = parts.reduce((a, c) => a + expectedValue(c.dist), 0)
check(chained.lineRanges.length === 5, '오버 스윙: 1 + 2 + 2 = 5타')
check(chained.totalRange.max === parts.reduce((a, c) => a + c.totalRange.max, 0) && chained.totalRange.min === parts.reduce((a, c) => a + c.totalRange.min, 0), '범위 = 구성 공격의 합')
check(Math.abs(expectedValue(chained.dist) - sum) / sum < 0.005, '기댓값 = 구성 공격의 합')

console.log(fail === 0 ? '모두 통과' : `${fail}개 실패`)
process.exit(fail === 0 ? 0 : 1)
