/**
 * 수동 스모크 테스트: 물리/마법 명중확률 · 필요 명중률 (tsx)
 *  - 메랜 제보 2건(아이언 뮤테 · 아이스 골렘)과 대조
 *  - 필요치와 명중확률 100% 경계의 일치, 0% 하한, 레벨차 처리
 * 근거: docs/plan.md §2 명중 판정
 */
import { hitRate, magicAccuracy, requiredAcc } from '../src/domain/combat'
import { MONSTERS } from '../src/data/mobs'

let fail = 0
const check = (ok: boolean, msg: string) => {
  if (!ok) fail++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.05
const mob = (id: number) => {
  const m = MONSTERS.find((x) => x.id === id)
  if (!m) throw new Error(`몬스터 ${id} 없음`)
  return { level: m.level, eva: m.eva ?? 0 }
}

console.log('메랜 제보')
const mutae = mob(4110300)
const macc = magicAccuracy({ STR: 4, DEX: 4, INT: 185, LUK: 26 })
check(macc === 20, 'INT 185 · LUK 26 → 마법명중 20')
check(requiredAcc(30, mutae.level, mutae.eva, true) === 18, 'Lv.30 vs 아이언 뮤테 필요 마법명중 18')
check(hitRate(macc, 30, mutae.level, mutae.eva, true) === 100, '마법명중 20이면 미스 없음')
const golem = mob(9500150)
check(requiredAcc(63, golem.level, golem.eva, false) === 185, 'Lv.63 vs 아이스 골렘 필요 명중률 185')

console.log('중간 확률')
check(near(hitRate(17, 30, 42, 12, true), 95.8), '마법명중 17 vs 아이언 뮤테 95.8%')
check(near(hitRate(80, 50, 50, 30, false), 57.3), '물리 명중 80 vs 동레벨 회피 30 57.3%')
check(hitRate(12, 50, 50, 30, true) === 0 && hitRate(0, 50, 50, 30, false) === 0, '크게 부족하면 0%')

console.log('경계 · 레벨차')
let boundary = true
for (const magic of [true, false])
  for (let eva = 1; eva <= 80; eva++)
    for (let d = -30; d <= 60; d++) {
      const need = requiredAcc(100, 100 + d, eva, magic)
      if (hitRate(need, 100, 100 + d, eva, magic) !== 100 || hitRate(need - 1, 100, 100 + d, eva, magic) >= 100) boundary = false
    }
check(boundary, '필요치에서 100%, 1 부족하면 100% 미만')
check([true, false].every((m) => requiredAcc(120, 50, 30, m) === requiredAcc(50, 50, 30, m)), '캐릭터가 높으면 레벨차 0')
check(requiredAcc(50, 75, 30, true) === 61, '25레벨 차도 필요 마법명중이 유한(61)')
check(hitRate(0, 50, 50, 0, true) === 100 && requiredAcc(50, 50, 0, false) === 0, '회피 0이면 항상 명중')

console.log(fail ? `\n실패 ${fail}건` : '\n모두 통과')
process.exit(fail ? 1 : 0)
