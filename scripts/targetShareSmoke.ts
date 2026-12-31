/**
 * 수동 스모크 테스트: 아란 다수 타겟 데미지 분산 (tsx)
 *  - 배율 식, 적용/제외 스킬, 최대 대상 수
 *  - 타당 데미지에 곱하고 버림 · 1마리면 기존과 동일
 *  - 대상 수의 저장/복원과 구버전 선택 복원
 */
const mem = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
}
const { aranBasicMaxTargets, clampShareTargets, targetShareMult } = await import('../src/domain/targetShare')
const { aranShareMaxTargets, COMBO_COST_SKILLS, damageSkillsForJob, hasTargetShare } = await import('../src/data/skills/variants')
const { findSkillById } = await import('../src/data/skills')
const { computeCast } = await import('../src/domain/skillCombat')
const { expectedValue } = await import('../src/domain/nhitProb')
const { useNhitStore } = await import('../src/store/nhitStore')

let fail = 0
const check = (ok: boolean, msg: string) => {
  if (!ok) fail++
  console.log(ok ? '  ✓' : '  ✗', msg)
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

console.log('배율')
check([1, 100, 200].every((lv) => targetShareMult(lv, 1) === 1), '1마리 = 100%')
check(near(targetShareMult(120, 2), 0.66) && near(targetShareMult(120, 4), 0.49), 'Lv.120 2마리 66% · 4마리 49%')
check(near(targetShareMult(200, 6), 0.5), 'Lv.200 6마리 50%')
check([0, -1, NaN].every((v) => clampShareTargets(v) === 1) && clampShareTargets(99) === 12, '대상 수 1~12 보정')
check(aranBasicMaxTargets(120) === 8 && aranBasicMaxTargets(200) === 12, '기본 공격 최대 대상 수 Lv.120 8 · Lv.200 12')

console.log('대상 스킬')
const shared = damageSkillsForJob('aran').filter((s) => hasTargetShare('aran', s.id)).map((s) => s.id).sort((a, b) => a - b)
check(shared.join() === [1, 2, 3, 21000002, 21100001, 21100002, 21110003, 21110006, 21120005].join(), `아란 ${shared.length}개 항목 (${shared.join()})`)
check([21100004, 21110004, 21120006].every((id) => !hasTargetShare('aran', id)), '콤보 스매쉬·펜릴·템페스트 제외')
check(!hasTargetShare('darkKnight', 1) && !hasTargetShare('hero', 1), '다른 직업의 기본 공격 제외')
check(aranShareMaxTargets('aran', 21110006, 1, 120) === 4 && aranShareMaxTargets('aran', 21110006, 20, 120) === 12, '롤링 스핀 최대 대상 1레벨 4 · 20레벨 12')

console.log('콤보 소모 안내')
check(
  COMBO_COST_SKILLS.size === 3 && [...COMBO_COST_SKILLS].every(([id, n]) =>
    findSkillById(id)?.description?.desc?.includes(`콤보 카운트가 ${n} 이상`) && damageSkillsForJob('aran').some((s) => s.id === id)),
  '콤보 스매쉬 30 · 펜릴 100 · 템페스트 200 (스킬북 설명과 일치, 목록에 있음)',
)

console.log('데미지')
const cast = (targetShare?: number) => computeCast({
  weaponType: 'polearm', skillId: 21000002, attackCount: 2, kind: 'physical', primary: 800, secondary: 150, watk: 100, mastery: 0.6,
  elementMult: 1, skillPercent: 170, damageMult: 1, critProb: 0.5, critMult: 1.4, targetShare,
})!
const full = cast()
const half = cast(0.49)
check(JSON.stringify(cast(1)) === JSON.stringify(full), '1마리면 기존과 동일')
check(half.lineRanges.every((r, i) => r.max === Math.floor(full.lineRanges[i].max * 0.49) && r.min === Math.floor(full.lineRanges[i].min * 0.49)), '타당 데미지 × 배율 후 버림')
check(Math.abs(expectedValue(half.dist) / expectedValue(full.dist) - 0.49) < 0.003, '기댓값도 같은 비율')

console.log('저장/복원')
const st = useNhitStore.getState()
check(st.shareTargets === 1, '기본 1마리')
st.setShareTargets(6)
const snap = useNhitStore.getState().capture()
st.reset()
check(useNhitStore.getState().shareTargets === 1, '초기화 시 1마리')
st.restore(snap)
check(useNhitStore.getState().shareTargets === 6, '복원 6마리')
st.restore({ skillId: 1, skillLevel: 1, preCast: [] })
check(useNhitStore.getState().shareTargets === 1, '구버전 선택은 1마리')

console.log(fail ? `\n실패 ${fail}건` : '\n전부 통과')
process.exit(fail ? 1 : 0)
