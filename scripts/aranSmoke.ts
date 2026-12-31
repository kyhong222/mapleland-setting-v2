/**
 * 아란 스모크.
 *
 *   npx tsx scripts/aranSmoke.ts
 *
 * 기대값: OK만 출력. FAIL이 하나라도 있으면 아란 배선이 깨진 것.
 *
 * 스킬북 수치는 GMS v83 기준이다(v77로 시작했다가 메랜 실측과 달라 옮김 — docs/aran.md §2).
 * 버프 해석은 maplearchive.app의 GMS v77 레벨별 설명 문구와 대조했다(아래 각 기대값 주석).
 * 여기 나오는 버프 수치는 v77과 v83이 같다.
 *
 * 확인하는 것:
 *  §1 직업 규칙 — 영웅 계열, 전사 10레벨 전직, AP는 모험가와 같다
 *  §2 공격 스킬 목록 — 파이널 차지는 공격, 스노우 차지·콤보 크리티컬·바디 프레셔는 아님,
 *     풀/오버 스윙은 공격 항목이 아니다(패시브), 전부 DPM 미산출
 *  §2-2 스윙 강화 — 풀 스윙/오버 스윙을 켜면 더블/트리플 스윙의 계수·타수가 그 레벨 값으로 바뀐다
 *     (오버 스윙 우선), 오버 스윙을 켜면 풀 스윙이 20레벨로 켜지고 고정된다
 *  §3 무기 게이팅 — 폴암 마스터리·하이 마스터리·폴암 부스터는 폴암을 들었을 때만
 *  §2-1 모션 — 아란 공격은 폴암 베기 계수 5.0 고정
 *  §4 중첩형 패시브 — 콤보 어빌리티·콤보 크리티컬이 x(최대 중첩) × 중첩당 값으로 파생되고,
 *     사용자가 정한 콤보 중첩(buffStacks.aranCombo)에 비례한다(0~최대로 잘림, 미설정은 최대)
 *  §5 피격 감소 — 하이 디펜스(아킬레스 채널), 콤보 배리어(별도 곱연산)
 *  §6 기존 직업 회귀 — 차지 제외 규칙을 바꾼 뒤에도 차지 블로우는 공격, 속성 차지는 제외
 */

import { attackSkillsForJob, findSkillById, skillPropsAtLevel, skillNum, swingUpgradeFor } from '../src/data/skills'
import { getBuff, pinnedBy } from '../src/data/buff'
import { NO_SPEED_DATA } from '../src/data/attackSpeed'
import { activeBuffEffects } from '../src/store/aggregate'
import type { BuffContext } from '../src/store/aggregate'
import { masteryRatio } from '../src/domain/attackPower'
import { reductionMultiplier } from '../src/domain/incomingDamage'
import { JOBS, JOB_ORDER_LABELS } from '../src/domain/jobs'
import { skillMotionLines } from '../src/domain/skillCombat'
import { totalAP, minLevelForClass, maxLevelForOrder } from '../src/domain/stats'
import type { SkillBuff } from '../src/domain/buff'

let fails = 0

function expect(label: string, actual: unknown, want: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(want)
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} → ${JSON.stringify(actual)}${ok ? '' : ` (기대 ${JSON.stringify(want)})`}`)
}

/** 아란 버프 문맥 (기본 폴암 장착) */
function ctx(
  activeBuffs: Record<string, number>,
  appliedBuffs: Record<string, number> = {},
  weaponType: BuffContext['weaponType'] = 'polearm',
  buffStacks?: Record<string, number>,
): BuffContext {
  return { activeBuffs, appliedBuffs, masteryLevels: {}, jobId: 'aran', weaponType, buffStacks }
}

const POLEARM_BOOSTER = '21001003'
const COMBO_ABILITY = '21000000', COMBO_CRITICAL = '21110000'
const HIGH_DEFENSE = '21120004', COMBO_BARRIER = '21120007', FREEZE_STANDING = '21121003'

// ── §1 직업 규칙 ──────────────────────────────────────────────────
console.log('── 직업 규칙 ──')
const aran = JOBS.aran
expect('계열/클래스/주스탯/부스탯', [aran.order, aran.classId, aran.primaryStat, aran.secondaryStats], ['legend', 'warrior', 'STR', ['DEX']])
expect('AP 70/120 (모험가와 동일)', [totalAP(70, 'legend'), totalAP(120, 'legend')], [totalAP(70, 'explorer'), totalAP(120, 'explorer')])
expect('계열 표기', JOB_ORDER_LABELS[aran.order], '영웅')
expect('최소/최대 레벨', [minLevelForClass('warrior', 'legend'), maxLevelForOrder('legend')], [10, 200])

// ── §2 공격 스킬 ─────────────────────────────────────────────────
console.log('\n── 공격 스킬 ──')
const attacks = attackSkillsForJob('aran')
const ids = attacks.map((s) => s.id).sort((a, b) => a - b)
expect('공격 스킬 목록', ids, [
  21000002, // 더블 스윙
  21100001, 21100002, 21100004, // 트리플 스윙·파이널 차지·콤보 스매쉬
  21110003, 21110004, 21110006, // 파이널 토스·콤보 펜릴·롤링 스핀
  21120005, 21120006, // 파이널 블로우·콤보 템페스트
])
expect('숨김 스킬(21110007 등)은 상류에서 패시브로 합쳐져 없다', [21110007, 21110008, 21120009, 21120010].map((id) => !!findSkillById(id)), [false, false, false, false])
expect('전부 DPM 미산출 (시전 간격 실측 없음)', attacks.filter((s) => !NO_SPEED_DATA.has(s.id)).map((s) => s.id), [])

// ── §2-1 모션 ────────────────────────────────────────────────────
console.log('\n── 모션 ──')
expect('아란 공격 전부 폴암 계수 5.0 고정', attacks.every((s) => {
  const lines = skillMotionLines(s.id, 'polearm', 2)
  return !!lines && lines.every((l) => l.length === 1 && l[0].mult === 5)
}), true)
expect('그 외 폴암 일반 스킬은 그대로 3.0/5.0 혼합', skillMotionLines(1001004, 'polearm', 1)?.[0].map((c) => c.mult), [3, 5])

// ── §2-2 스윙 강화 ───────────────────────────────────────────────
console.log('\n── 스윙 강화 ──')
const FULL_SWING = '21110002', OVER_SWING = '21120002'
const DOUBLE = 21000002, TRIPLE = 21100001
const sw = (id: number, on: Record<string, number>) => {
  const u = swingUpgradeFor(id, on)
  return u ? [u.upgradeId, u.damage, u.attackCount] : null
}
// 메랜 실측: 트리플 스윙 3레벨 199%, 4레벨 202% — 이 값이 깨지면 스킬북이 v77로 되돌아간 것
expect('트리플 스윙 3·4·20레벨 데미지', [3, 4, 20].map((lv) => skillNum(skillPropsAtLevel(findSkillById(TRIPLE)!, lv), 'damage')), [199, 202, 250])
// GMS v83 숨김 스킬 값(풀 스윙 - 더블 1:72%×2 / M:110%×2, 트리플 M:350%×1 · 오버 스윙 M: 170%×2 / 240%×2)
expect('강화 없음 → 대체 없음', [sw(DOUBLE, {}), sw(TRIPLE, {})], [null, null])
expect('풀 스윙 1 → 더블 72%×2', sw(DOUBLE, { [FULL_SWING]: 1 }), [21110002, 72, 2])
expect('풀 스윙 20 → 더블 110%×2 · 트리플 350%×1', [sw(DOUBLE, { [FULL_SWING]: 20 }), sw(TRIPLE, { [FULL_SWING]: 20 })], [[21110002, 110, 2], [21110002, 350, 1]])
expect('오버 스윙 우선 → 더블 170%×2 · 트리플 240%×2',
  [sw(DOUBLE, { [FULL_SWING]: 20, [OVER_SWING]: 30 }), sw(TRIPLE, { [FULL_SWING]: 20, [OVER_SWING]: 30 })],
  [[21120002, 170, 2], [21120002, 240, 2]])
expect('다른 공격은 대체 안 함 (파이널 차지)', sw(21100002, { [OVER_SWING]: 30 }), null)
expect('풀/오버 스윙 토글은 효과표가 비어 있다 (계산은 n방컷에서)', [FULL_SWING, OVER_SWING].map((id) => (getBuff(id) as SkillBuff).effectsByLevel.length), [20, 30])
expect('오버 스윙 → 풀 스윙 20 고정', (getBuff(OVER_SWING) as SkillBuff).pins, { id: FULL_SWING, level: 20 })
expect('오버 스윙이 꺼져 있으면 고정 아님', pinnedBy(FULL_SWING, { [FULL_SWING]: 5 }), undefined)
expect('오버 스윙이 켜져 있으면 고정', pinnedBy(FULL_SWING, { [OVER_SWING]: 1 })?.level, 20)

// ── §3 무기 게이팅 ───────────────────────────────────────────────
console.log('\n── 무기 게이팅 ──')
// GMS v77 설명: 폴암 마스터리 M "숙련도 60%, 명중률 20", 하이 마스터리 M "숙련도 90%, 물리공격력 10"
const polearm = activeBuffEffects(ctx({}))
expect('폴암: 마스터리 20 + 하이 마스터리 30 → 숙련도 90%', masteryRatio(polearm), 0.9)
expect('폴암: 명중 20 / 공격력 10', [polearm.acc, polearm.pad], [20, 10])
const spear = activeBuffEffects(ctx({}, {}, 'spear'))
expect('창이면 마스터리 미적용', [spear.mastery, spear.pad], [undefined, undefined])
// 폴암 부스터: 스킬북 x = -1(1~7) / -2(8~14) / -3(15~20). 다크나이트 폴암 부스터(전 레벨 -2)와 다르다
expect('폴암 부스터 1/8/20', [1, 8, 20].map((lv) => activeBuffEffects(ctx({}, { [POLEARM_BOOSTER]: lv })).attackSpeedBoost), [1, 2, 3])
expect('창이면 폴암 부스터 미적용', activeBuffEffects(ctx({}, { [POLEARM_BOOSTER]: 20 }, 'spear')).attackSpeedBoost, undefined)

// ── §4 중첩형 패시브 ─────────────────────────────────────────────
console.log('\n── 중첩형 패시브 ──')
// GMS v77 설명: 콤보 어빌리티 "공격력 1, 물리방어력 5, 마법방어력 5 만큼 최대 x회 증가"
const ability = activeBuffEffects(ctx({ [COMBO_ABILITY]: 10 }, {}, 'spear'))
expect('콤보 어빌리티 10 → 공 10 / 물방 50 / 마방 50', [ability.pad, ability.pdef, ability.mdef], [10, 50, 50])
// 메랜 변경값(docs/aran.md §1): 콤보 크리티컬 M "크리티컬 데미지 7%, 확률 5%씩 최대 10회 증가"
const crit = activeBuffEffects(ctx({ [COMBO_CRITICAL]: 20 }, {}, 'spear'))
expect('콤보 크리티컬 20 → 확률 50% / 크리 데미지 +70%', [crit.criticalP, crit.criticalDamage], [50, 70])
expect('콤보 크리티컬 5 → 확률 1%×3 / 데미지 2%×3', (() => {
  const e = activeBuffEffects(ctx({ [COMBO_CRITICAL]: 5 }, {}, 'spear'))
  return [e.criticalP, e.criticalDamage]
})(), [3, 6])
// mulField 파생이 전 레벨에서 스킬북 곱과 같은지 (스킬북이 바뀌어도 따라가는지)
const mulOk = (buffId: string, effect: 'pad' | 'pdef' | 'criticalP' | 'criticalDamage', a: string, b: string) => {
  const buff = getBuff(buffId) as SkillBuff
  const skill = findSkillById(Number(buffId))!
  return buff.effectsByLevel.every((e, i) => {
    const p = skillPropsAtLevel(skill, i + 1)
    return (e[effect] ?? 0) === skillNum(p, a) * skillNum(p, b)
  })
}
expect('콤보 어빌리티 전 레벨 pad = x×y, pdef = x×z', [mulOk(COMBO_ABILITY, 'pad', 'x', 'y'), mulOk(COMBO_ABILITY, 'pdef', 'x', 'z')], [true, true])
expect('콤보 크리티컬 전 레벨 확률 = x×y, 데미지 = x×damage', [mulOk(COMBO_CRITICAL, 'criticalP', 'x', 'y'), mulOk(COMBO_CRITICAL, 'criticalDamage', 'x', 'damage')], [true, true])
// 콤보 중첩 조정 — 두 버프가 aranCombo 하나를 공유한다
const stacked = (n: number | undefined, abilityLv = 10, critLv = 20) => {
  const e = activeBuffEffects(ctx({ [COMBO_ABILITY]: abilityLv, [COMBO_CRITICAL]: critLv }, {}, 'spear', n === undefined ? {} : { aranCombo: n }))
  return [e.pad, e.pdef, e.criticalP, e.criticalDamage]
}
expect('중첩 미설정 = 최대 중첩', stacked(undefined), [10, 50, 50, 70])
expect('콤보 5중첩 → 공 5·물방 25·크리 25%·크뎀 +35%', stacked(5), [5, 25, 25, 35])
expect('콤보 0 → 효과 없음', stacked(0), [undefined, undefined, undefined, undefined])
expect('음수는 0으로 잘림', stacked(-1), stacked(0))
expect('최대보다 크게 정하면 최대로 잘림', stacked(15), [10, 50, 50, 70])
// 콤보 크리티컬 5레벨은 최대 3중첩(확률 1%·데미지 2%씩) — 5중첩을 정해도 3중첩
expect('레벨별 최대 중첩으로 잘림 (크리티컬 5 → 3중첩)', stacked(5, 10, 5).slice(2), [3, 6])
expect('프리즈 스탠딩 30 → 스탠스 90%', activeBuffEffects(ctx({}, { [FREEZE_STANDING]: 30 }, 'spear')).stanceP, 90)

// ── §5 피격 감소 ─────────────────────────────────────────────────
console.log('\n── 피격 감소 ──')
// 하이 디펜스: 메랜 변경값 5% + 0.5% × 레벨 (docs/aran.md §1). GMS v77 설명: 콤보 배리어 M "20%의 데미지를 흡수"
const hd = activeBuffEffects(ctx({ [HIGH_DEFENSE]: 30 }, {}, 'spear'))
expect('하이 디펜스 1/30', [activeBuffEffects(ctx({ [HIGH_DEFENSE]: 1 }, {}, 'spear')).damageReduce, hd.damageReduce], [5.5, 20])
expect('하이 디펜스 전 레벨 5 + 0.5 × 레벨', (getBuff(HIGH_DEFENSE) as SkillBuff).effectsByLevel.every((e, i) => e.damageReduce === 5 + 0.5 * (i + 1)), true)
const barrier = activeBuffEffects(ctx({}, { [COMBO_BARRIER]: 30 }, 'spear'))
expect('콤보 배리어 30 (파티 버프)', barrier.comboBarrierReduceP, 20)
expect('하이 디펜스 × 콤보 배리어 = 0.8 × 0.8', Math.round(reductionMultiplier('physical', { damageReduce: 20, comboBarrierReduceP: 20 }, 'warrior', false) * 1000) / 1000, 0.64)
// 파티원으로 받은 마법사: 매직가드 채널과 더해지지 않고 따로 곱해진다
expect('매직가드 80 + 콤보 배리어 20 = 0.2 × 0.8', Math.round(reductionMultiplier('magic', { incomingDamageReduceP: 80, comboBarrierReduceP: 20 }, 'magician', false) * 1000) / 1000, 0.16)

// ── §6 기존 직업 회귀 ────────────────────────────────────────────
console.log('\n── 기존 직업 회귀 ──')
const paladin = attackSkillsForJob('paladin').map((s) => s.description?.name)
expect('팔라딘: 차지 블로우는 공격', paladin.includes('차지 블로우'), true)
expect('팔라딘: 속성 차지는 공격 아님', paladin.some((n) => n?.endsWith(' 차지')), false)
expect('소울마스터: 소울 차지는 공격 아님', attackSkillsForJob('soulMaster').some((s) => s.description?.name === '소울 차지'), false)

// ── §7 스토어 — 오버 스윙이 풀 스윙을 켜고 잠근다 ─────────────────────
console.log('\n── 스토어 고정 ──')
// zustand persist가 window.localStorage를 보므로 스토어 import 전에 깔아 둔다 (cloudSmoke.ts 참고)
const mem = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() {
      return mem.size
    },
  } as Storage,
})
;(globalThis as unknown as { window: typeof globalThis }).window ??= globalThis
const { useBuildStore } = await import('../src/store/buildStore')
const st = useBuildStore.getState
st().selectJob('aran')
st().setBuffLevel(FULL_SWING, 7)
st().toggleBuff(FULL_SWING)
expect('풀 스윙 단독 7레벨', st().activeBuffs[FULL_SWING], 7)
st().toggleBuff(OVER_SWING)
expect('오버 스윙을 켜면 풀 스윙 20', [st().activeBuffs[OVER_SWING], st().activeBuffs[FULL_SWING]], [30, 20])
st().setBuffLevel(FULL_SWING, 3)
st().toggleBuff(FULL_SWING)
expect('고정 중엔 풀 스윙 레벨 변경·끄기 불가', st().activeBuffs[FULL_SWING], 20)
st().toggleBuff(OVER_SWING)
st().toggleBuff(FULL_SWING)
expect('오버 스윙을 끄면 풀 스윙을 끌 수 있다', FULL_SWING in st().activeBuffs, false)
st().toggleBuff(OVER_SWING)
expect('풀 스윙이 꺼진 채 오버 스윙을 켜도 풀 스윙 20으로 켜짐', st().activeBuffs[FULL_SWING], 20)

st().setBuffStacks('aranCombo', 5)
expect('콤보 카운트 50 → 5중첩 저장', st().buffStacks.aranCombo, 5)
st().setBuffStacks('aranCombo', 0)
const low = st().buffStacks.aranCombo
st().setBuffStacks('aranCombo', 99)
expect('콤보 카운트는 0~100 (0~10중첩)', [low, st().buffStacks.aranCombo], [0, 10])

console.log(fails ? `\n${fails}건 실패` : '\n전부 통과')
process.exit(fails ? 1 : 0)
