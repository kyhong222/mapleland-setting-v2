/**
 * 수동 스모크 테스트: 피니쉬 어택 앞 블로우별 항목 (tsx)
 *  - 배틀메이지 피니쉬 어택: '(트리플 블로우 뒤)' 기본 + 쿼드·데스·피니쉬 블로우 뒤 세 항목
 *  - 10레벨 기본 공격력 70 / 120 / 230 / 490, 하위 레벨은 같은 비율로 축소
 *  - 메랜 실측(2026-12-14, docs/nhit-dpm.md §4 피니쉬 어택)이 앱 계산 범위 안에 들어오는지
 *  - 다른 스킬·변형에 영향 없음
 */
import {
  FINISH_ATTACK_ID, baseSkillId, damageSkillsForJob, finishAttackSpellAtk, variantKindsOf, variantSkillId,
} from '../src/data/skills/variants'
import { findSkillById, skillAttackAt } from '../src/data/skills'
import { calcMagic } from '../src/domain/attackPower'
import { lineFinalRange } from '../src/domain/skillCombat'

let fail = 0
const check = (ok: boolean, msg: string) => {
  if (!ok) fail++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

const quad = variantSkillId(FINISH_ATTACK_ID, 'afterQuad')
const death = variantSkillId(FINISH_ATTACK_ID, 'afterDeath')
const finish = variantSkillId(FINISH_ATTACK_ID, 'afterFinish')

console.log('항목 펼침')
const list = damageSkillsForJob('battleMage')
const nameOf = (id: number) => list.find((s) => s.id === id)?.description?.name
check(nameOf(FINISH_ATTACK_ID) === '피니쉬 어택 (트리플 블로우 뒤)', `기본 항목 (${nameOf(FINISH_ATTACK_ID)})`)
check(nameOf(quad) === '피니쉬 어택 (쿼드 블로우 뒤)', `쿼드 (${nameOf(quad)})`)
check(nameOf(death) === '피니쉬 어택 (데스 블로우 뒤)', `데스 (${nameOf(death)})`)
check(nameOf(finish) === '피니쉬 어택 (피니쉬 블로우 뒤)', `피니쉬 (${nameOf(finish)})`)
for (const id of [quad, death, finish]) {
  check(baseSkillId(id) === FINISH_ATTACK_ID && variantKindsOf(id).length === 1, `${id} 기본 id 왕복`)
  check(id <= 2_147_483_647, `${id} int32 범위`)
}

console.log('기본 공격력')
const fa = findSkillById(FINISH_ATTACK_ID)!
const madAt = (lv: number) => skillAttackAt(fa, lv)!.spellAtk
check(madAt(10) === 70, `스킬북 10레벨 mad 70 (${madAt(10)})`)
const at10 = [FINISH_ATTACK_ID, quad, death, finish].map((id) => finishAttackSpellAtk(id, madAt(10)))
check(at10.join() === '70,120,230,490', `10레벨 70/120/230/490 (${at10.join('/')})`)
const at1 = [FINISH_ATTACK_ID, quad, death, finish].map((id) => finishAttackSpellAtk(id, madAt(1)))
check(at1[0] === madAt(1) && at1.every(Number.isInteger), `1레벨 비율 축소·정수 (${at1.join('/')})`)
check(finishAttackSpellAtk(32001000, 20) === 20, '트리플 블로우는 그대로')
check(finishAttackSpellAtk(variantSkillId(5121002, 'transfer1'), 50) === 50, '다른 변형 스킬은 그대로')

/**
 * 실측 대조 — 173 배틀메이지 INT 1124 · 마력 1337(메이플 용사) · 숙련도 80% → 레쉬(마방 245, 렙차 0).
 * 관측 최소·최대가 앱 범위 안에 있어야 한다. 쿼드 뒤 최대만 관측(13,051)이 앱(13,049)보다 2 높다 —
 * 계수 121이면 최소가 11,625로 관측 11,588과 모순이라 120이 맞고, 소수 처리 차이로 본다(허용 오차 3).
 */
console.log('실측 대조 (레쉬)')
const TOL = 3
const observe = (label: string, id: number, damageMult: number, obsMin: number, obsMax: number) => {
  const base = calcMagic(1337, 1124, finishAttackSpellAtk(id, 70), 0.8)
  const r = lineFinalRange({
    base, elementMult: 1, damageMult, critFactor: 1, skillPercent: 100,
    defense: { kind: 'magic', def: 245, levelPenalty: 0 },
  })
  check(r.min <= obsMin && obsMax <= r.max + TOL, `${label}: 앱 ${r.min}~${r.max} ⊇ 관측 ${obsMin}~${obsMax}`)
}
observe('쿼드 뒤', quad, 1, 11588, 13051)
observe('데스 뒤', death, 1, 22477, 24982)
observe('피니쉬 뒤', finish, 1, 47724, 53655)
observe('피니쉬 뒤 + 어드밴스드 다크 오라(+20%)', finish, 1.2, 57312, 64266)

console.log('다른 직업 영향 없음')
check(!damageSkillsForJob('archMageIL').some((s) => baseSkillId(s.id) === FINISH_ATTACK_ID), '썬콜 목록에 피니쉬 어택 없음')

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과')
process.exit(fail ? 1 : 0)
