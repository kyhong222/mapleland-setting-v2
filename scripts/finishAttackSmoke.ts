/**
 * 수동 스모크 테스트: 블로우 + 피니쉬 어택 연계 항목 (tsx)
 *  - 배틀메이지 피니쉬 어택을 '트리플/쿼드/데스/피니쉬 블로우 + 피니쉬 어택' 네 연계 항목과
 *    '피니쉬 어택(트리플/쿼드/데스/피니쉬 블로우)' 네 단독 항목(피니쉬 어택 1타만)으로 펼친다
 *  - 연계 1회 시전 = 블로우 시전 + 피니쉬 어택 1타의 독립 합 (chainCasts)
 *  - 10레벨 기본 공격력 70 / 120 / 230 / 490, 하위 레벨은 같은 비율로 축소
 *  - 피니쉬 블로우 뒤는 블로우 레벨을 따른다 — mad 1당 10 (2/13/20/30레벨 → 300/370/410/490)
 *  - 메랜 실측(2026-12-14, docs/nhit-dpm.md §4 피니쉬 어택)이 앱 계산 범위 안에 들어오는지
 *  - 다른 스킬·변형에 영향 없음
 */
import {
  FINISH_ATTACK_ID, baseSkillId, damageSkillsForJob, finishAttackComboOf, finishAttackLevelBlowOf, finishAttackSoloOf, finishAttackSpellAtk, variantKindsOf, variantSkillId,
} from '../src/data/skills/variants'
import { findSkillById, skillAttackAt } from '../src/data/skills'
import { calcMagic } from '../src/domain/attackPower'
import { chainCasts, lineFinalRange } from '../src/domain/skillCombat'
import { expectedValue, uniformDist } from '../src/domain/nhitProb'
import { useNhitStore } from '../src/store/nhitStore'

let fail = 0
const check = (ok: boolean, msg: string) => {
  if (!ok) fail++
  console.log(ok ? '  ✓' : '  ✗', msg)
}

const quad = variantSkillId(FINISH_ATTACK_ID, 'afterQuad')
const death = variantSkillId(FINISH_ATTACK_ID, 'afterDeath')
const finish = variantSkillId(FINISH_ATTACK_ID, 'afterFinish')
const solos = (['soloTriple', 'soloQuad', 'soloDeath', 'soloFinish'] as const).map((k) => variantSkillId(FINISH_ATTACK_ID, k))

console.log('연계 항목')
const list = damageSkillsForJob('battleMage')
const nameOf = (id: number) => list.find((s) => s.id === id)?.description?.name
check(nameOf(FINISH_ATTACK_ID) === '트리플 블로우 + 피니쉬 어택', `기본 항목 (${nameOf(FINISH_ATTACK_ID)})`)
check(nameOf(quad) === '쿼드 블로우 + 피니쉬 어택', `쿼드 (${nameOf(quad)})`)
check(nameOf(death) === '데스 블로우 + 피니쉬 어택', `데스 (${nameOf(death)})`)
check(nameOf(finish) === '피니쉬 블로우 + 피니쉬 어택', `피니쉬 (${nameOf(finish)})`)
check(list.filter((s) => baseSkillId(s.id) === FINISH_ATTACK_ID).length === 8, '피니쉬 어택 항목은 연계 4개 + 단독 4개')
check(list.some((s) => s.id === 32001000) && list.some((s) => s.id === 32121002), '블로우 단독 항목은 그대로')
const order = list.slice(1, 13).map((s) => s.description?.name).join(' / ')
check(
  order === ['트리플 블로우', '쿼드 블로우', '데스 블로우', '피니쉬 블로우']
    .map((b) => `${b} / ${b} + 피니쉬 어택 / 피니쉬 어택(${b})`).join(' / '),
  `블로우·연계·단독 12개가 기본 공격 바로 뒤 (${list.map((s) => s.description?.name).join(' / ')})`,
)
for (const [blowId, comboId] of [[32001000, FINISH_ATTACK_ID], [32101000, quad], [32111002, death], [32121002, finish]]) {
  check(list.findIndex((s) => s.id === comboId) === list.findIndex((s) => s.id === blowId) + 1, `${nameOf(comboId)} 는 블로우 바로 아래`)
}
const combos = [FINISH_ATTACK_ID, quad, death, finish].map(finishAttackComboOf)
check(combos.join() === 'afterTriple,afterQuad,afterDeath,afterFinish', `연계 종류 (${combos.join()})`)
check(finishAttackComboOf(32001000) === null, '트리플 블로우 단독은 연계 아님')
check(solos.every((id) => finishAttackComboOf(id) === null), '단독 항목은 연계 아님 (블로우 데미지 안 더함)')
check(solos.map(finishAttackSoloOf).join() === combos.join(), `단독 항목의 앞 블로우 (${solos.map(finishAttackSoloOf).join()})`)
check([FINISH_ATTACK_ID, quad, death, finish, 32001000].every((id) => finishAttackSoloOf(id) === null), '연계·블로우는 단독 항목 아님')
for (const id of [quad, death, finish, ...solos]) {
  check(baseSkillId(id) === FINISH_ATTACK_ID && variantKindsOf(id).length === 1, `${id} 기본 id 왕복`)
  check(id <= 2_147_483_647, `${id} int32 범위`)
}

console.log('연계 시전 합치기 (chainCasts)')
const castOf = (min: number, max: number, lines: number) => ({
  dist: uniformDist(min, max, 1),
  totalRange: { min, max },
  lineRanges: Array.from({ length: lines }, () => ({ min: min / lines, max: max / lines })),
})
const chained = chainCasts([castOf(300, 600, 3), castOf(1000, 1500, 1)])
check(chained.totalRange.min === 1300 && chained.totalRange.max === 2100, `범위 합 (${chained.totalRange.min}~${chained.totalRange.max})`)
check(chained.lineRanges.length === 4, `라인 이어 붙임 (${chained.lineRanges.length})`)
check(Math.abs(expectedValue(chained.dist) - 1700) < 2, `평균 = 450 + 1250 (${expectedValue(chained.dist).toFixed(1)})`)

console.log('기본 공격력')
const fa = findSkillById(FINISH_ATTACK_ID)!
const madAt = (lv: number) => skillAttackAt(fa, lv)!.spellAtk
check(madAt(10) === 70, `스킬북 10레벨 mad 70 (${madAt(10)})`)
const at10 = [FINISH_ATTACK_ID, quad, death, finish].map((id) => finishAttackSpellAtk(id, madAt(10)))
check(at10.join() === '70,120,230,490', `10레벨 70/120/230/490 (${at10.join('/')})`)
const solo10 = solos.map((id) => finishAttackSpellAtk(id, madAt(10)))
check(solo10.join() === at10.join(), `단독 항목도 같은 기본 공격력 (${solo10.join('/')})`)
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

/**
 * 피니쉬 블로우 레벨 — 블로우 mad 1당 기본 공격력 10 (docs/nhit-dpm.md §4 피니쉬 어택, 2026-12-18).
 * 각 실측은 숙련도 80%·렙차 0이고 크리·데미지 배율이 없다. 관측이 앱 범위 안이어야 한다.
 */
console.log('피니쉬 블로우 레벨')
const fbAt = [1, 2, 10, 11, 13, 20, 21, 30].map((lv) => finishAttackSpellAtk(finish, 70, lv))
check(fbAt.join() === '290,300,340,360,370,410,440,490', `피니쉬 블로우 1/2/10/11/13/20/21/30 → ${fbAt.join('/')}`)
check(finishAttackSpellAtk(finish, 70, null) === 490, '블로우 레벨 없음(null) = 마스터 490')
check(finishAttackSpellAtk(solos[3], 70, 20) === 410, '단독 항목도 블로우 레벨을 따른다')
check(finishAttackSpellAtk(finish, 35, 20) === 205, '피니쉬 어택 레벨 비율 축소와 함께 (35/70 × 410)')
check([FINISH_ATTACK_ID, quad, death, solos[0], solos[1], solos[2]].every((id, i) => finishAttackSpellAtk(id, 70, 1) === [70, 120, 230, 70, 120, 230][i]), '트리플·쿼드·데스 뒤는 블로우 레벨 무관(미실측)')
check(finishAttackLevelBlowOf(finish) === 32121002 && finishAttackLevelBlowOf(solos[3]) === 32121002, '레벨 입력 블로우 = 피니쉬 블로우')
check([FINISH_ATTACK_ID, quad, death, ...solos.slice(0, 3)].every((id) => finishAttackLevelBlowOf(id) === null), '다른 연계·단독은 레벨 입력 블로우 없음')
const observeFb = (label: string, blowLv: number, mad: number, int: number, mdef: number, obsMin: number | null, obsMax: number) => {
  const r = lineFinalRange({
    base: calcMagic(mad, int, finishAttackSpellAtk(finish, 70, blowLv), 0.8), elementMult: 1, damageMult: 1, critFactor: 1, skillPercent: 100,
    defense: { kind: 'magic', def: mdef, levelPenalty: 0 },
  })
  check((obsMin == null || r.min <= obsMin) && obsMax <= r.max, `${label}: 앱 ${r.min}~${r.max} ⊇ 관측 ${obsMin ?? '?'}~${obsMax}`)
}
observeFb('피블 20 · 레쉬 (INT 691 · 마력 779)', 20, 779, 691, 245, 17295, 20222)
observeFb('피블 2 · 추억의 수호대장 (INT 651 · 마력 776, 약 14,000)', 2, 776, 651, 540, 14000, 14000)
// 판정 근거: 409면 최대가 20,222 미만, 412면 최소가 17,295 초과
const fbRange = (c: number) => lineFinalRange({ base: calcMagic(779, 691, c, 0.8), elementMult: 1, damageMult: 1, critFactor: 1, skillPercent: 100, defense: { kind: 'magic', def: 245, levelPenalty: 0 } })
check(fbRange(409).max < 20222 && fbRange(412).min > 17295, `피블 20 실측은 409·412를 배제 (${fbRange(409).max} < 20222, ${fbRange(412).min} > 17295)`)

console.log('블로우 레벨 저장/복원 (nhitStore)')
const store = useNhitStore.getState()
store.setSkill(quad, 10)
check(useNhitStore.getState().skillSubLevel === null, '스킬을 고르면 블로우 레벨은 마스터(null)')
store.setSkillSubLevel(12)
store.setSubCoefOverride(30)
store.addPreCast(death, 7)
const uid = useNhitStore.getState().preCast[0].uid
store.setPreCastSubLevel(uid, 15)
const snap = useNhitStore.getState().capture()
check(snap.skillSubLevel === 12 && snap.subCoefOverride === 30 && snap.preCast[0].subLevel === 15 && snap.preCast[0].level === 7, `캡처 (${JSON.stringify(snap)})`)
store.reset()
check(useNhitStore.getState().skillSubLevel === null && useNhitStore.getState().subCoefOverride === null, '초기화하면 null')
store.restore(snap)
const back = useNhitStore.getState()
check(back.skillSubLevel === 12 && back.subCoefOverride === 30 && back.preCast[0].subLevel === 15, '복원')
store.setSkill(death, 10)
check(useNhitStore.getState().subCoefOverride === null, '스킬을 바꾸면 블로우 계수 입력 해제')
store.restore({ skillId: quad, skillLevel: 10, preCast: [{ id: death, level: 10 }] })
const old = useNhitStore.getState()
check(old.skillSubLevel === null && old.subCoefOverride === null && old.preCast[0].subLevel === undefined, '구버전 슬롯(필드 없음)은 마스터 · 스킬북 계수')

console.log('다른 직업 영향 없음')
check(!damageSkillsForJob('archMageIL').some((s) => baseSkillId(s.id) === FINISH_ATTACK_ID), '썬콜 목록에 피니쉬 어택 없음')

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과')
process.exit(fail ? 1 : 0)
