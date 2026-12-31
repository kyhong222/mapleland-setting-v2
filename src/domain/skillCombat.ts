/**
 * 스킬 전투 계산 — 모션 혼합분포 → 시전 데미지 분포 → N방컷/DPM.
 * (docs/nhit-dpm.md §2~8)
 *
 * 순수 계산부: 이미 산출된 스탯/공격력/버프 배율을 입력받아 분포를 만든다.
 * (스킬 선택·버프 합산은 앱 레이어가 조립)
 */

import type { DamageRange } from './attackPower'
import { physRange, calcMagic } from './attackPower'
import { WEAPON_CONSTANTS } from './weapons'
import type { WeaponType } from './weapons'
import type { ElementReaction } from './damage'
import { ELEMENT_MULT, DAMAGE_CAP } from './damage'
import type { Dist } from './nhitProb'
import { uniformDist, mixtureDist, convolve, expectedValue, exactNProbabilities, stepFor } from './nhitProb'
import { lineSlots, critSlots } from './rngCycle'

// ── 모션 규칙 ────────────────────────────────────────────
export type MotionRule =
  | { kind: 'general' } // 2:3 혼합(폴암 5:5)
  | { kind: 'swing' } // 항상 constMax
  | { kind: 'stab' } // 항상 constMin
  | { kind: 'fixed'; mult: number } // 로어 4.0
  | { kind: 'brandish' } // 2타: 찌1 + 베1
  | { kind: 'unsupported' }

/** skill id → 모션 규칙 (그 외는 general). docs §2.3 */
export const SKILL_MOTION: Record<number, MotionRule> = {
  1121008: { kind: 'brandish' }, // 브랜디쉬(히어로)
  11111004: { kind: 'brandish' }, // 브랜디쉬(소울마스터)
  1311001: { kind: 'stab' }, // 스피어 버스터
  1311002: { kind: 'stab' }, // 폴암 버스터
  1311003: { kind: 'swing' }, // 드래곤 쓰레셔:창
  1311004: { kind: 'swing' }, // 드래곤 쓰레셔:폴암
  1311006: { kind: 'fixed', mult: 4.0 }, // 드래곤 로어
  // 아란 — 전용 액션(doubleAttack 등)이라 v77 에뮬레이터에도 베기/찌르기 판정 근거가 없다.
  // 메랜 실측 전까지 폴암 베기 계수 5.0으로 고정한다(혼합 분포로 두지 않음).
  ...Object.fromEntries([
    21000002, 21100001, // 더블 스윙·트리플 스윙
    21100002, 21110003, 21120005, // 파이널 차지·파이널 토스·파이널 블로우
    21100004, 21110004, 21120006, // 콤보 스매쉬·콤보 펜릴·콤보 템페스트
    21110006, // 롤링 스핀
  ].map((id) => [id, { kind: 'fixed', mult: 5.0 } as MotionRule])),
}

/** 모션차가 있는 무기(constMin≠constMax) 여부 */
function hasMotion(wt: WeaponType): boolean {
  const wc = WEAPON_CONSTANTS[wt]
  return wc.constMin !== wc.constMax
}

/** 일반 스킬의 찌르기:베기 확률 (창/도끼/둔기 2:3, 폴암 5:5) */
function generalMix(wt: WeaponType): { stab: number; swing: number } {
  if (wt === 'polearm') return { stab: 0.5, swing: 0.5 }
  return { stab: 0.4, swing: 0.6 }
}

/** 한 라인의 무기배수 성분들 [{weight, mult}] */
export interface MotionComponent {
  weight: number
  mult: number
}

/**
 * 스킬의 라인별 모션 성분. 반환 = 라인 배열, 각 라인 = 성분 배열.
 * null = 미지원(파이널어택 등). motion을 주면 스킬 id의 규칙 대신 쓴다.
 */
export function skillMotionLines(
  skillId: number,
  weaponType: WeaponType,
  attackCount: number,
  motion?: MotionRule,
): MotionComponent[][] | null {
  const wc = WEAPON_CONSTANTS[weaponType]
  const rule = motion ?? SKILL_MOTION[skillId] ?? { kind: 'general' as const }
  if (rule.kind === 'unsupported') return null

  const stabC = wc.constMin
  const swingC = wc.constMax
  const one = (mult: number): MotionComponent[] => [{ weight: 1, mult }]

  const lines = Math.max(1, attackCount || 1)

  switch (rule.kind) {
    case 'brandish':
      // 2타: 찌르기1 + 베기1 (결정론)
      return [one(stabC), one(swingC)]
    case 'swing':
      return Array.from({ length: lines }, () => one(swingC))
    case 'stab':
      return Array.from({ length: lines }, () => one(stabC))
    case 'fixed':
      return Array.from({ length: lines }, () => one(rule.mult))
    case 'general':
    default: {
      if (!hasMotion(weaponType)) return Array.from({ length: lines }, () => one(stabC))
      const { stab, swing } = generalMix(weaponType)
      const comp: MotionComponent[] = [
        { weight: stab, mult: stabC },
        { weight: swing, mult: swingC },
      ]
      return Array.from({ length: lines }, () => comp)
    }
  }
}

// ── 데미지 파이프라인 (endpoint-wise, 분포용) ─────────────
const clampFloor = (x: number): number => Math.floor(Math.min(DAMAGE_CAP, Math.max(1, x)))

export interface LineDamageInput {
  /** 기본 데미지 범위(모션/마법식 결과) */
  base: DamageRange
  /** 속성 최종배율 (차지/리셋 반영, 기본은 ELEMENT_MULT[reaction]) */
  elementMult: number
  /** 방어: 물리/마법, def, 렙차 D. 없으면 미적용 */
  defense?: { kind: 'physical' | 'magic'; def: number; levelPenalty: number; ignore?: boolean }
  /** 스킬 퍼뎀 % (5단계, 방어 뒤) */
  skillPercent: number
  /**
   * 데미지 증가 배수(2단계 Modifiers) — 콤보·버서크·차지 계수·위협·엘앰프 등.
   * 원소와 함께 방어 차감 전에 적용한다. (기본 1)
   * 쉐도우 파트너는 여기가 아니라 CastDamageParams.shadowRatio로 넘긴다(방어 차감 뒤).
   */
  damageMult: number
  /** 크리 기대배율 f = 1 + 크리확률×크리추뎀/100 (기본 1) */
  critFactor: number
  /**
   * 차징(키다운) 배율 — 빅뱅·피어싱·스크류 펀치. ⌊90 × t / T⌋ + 10 % (최소 0.1 ~ 풀차징 1).
   * 방어·스킬계수·크리를 모두 거친 뒤, 클램프 **전에** 곱한다 (mnwvs077 CalcDamage.cpp PDamage/MDamage
   * — `if (tKeyDown) damage *= ...` 가 크리 다음, 99999 clamp 앞). 방어 앞에 곱하면 방어가 10배로
   * 세게 먹어 최소 차징이 크게 과소평가된다. 기본 1.
   */
  keydownMult?: number
  /**
   * 7단계 애프터 모디파이어 — 타수별 배율. 클램프(199999) **이후** 곱하므로 상한 초과 가능.
   * 예: 피스트 5타 ×2, 6타 ×4. 기본 1.
   */
  postClampMult?: number
}

/** 한 라인의 최종 데미지 범위 (clamp 포함) */
export function lineFinalRange(p: LineDamageInput): DamageRange {
  const apply = (d: number, defCoef: number): number => {
    // 2단계 Modifiers(원소 반응 + 모든 데미지증가 배수)를 방어 차감 전에 적용
    let v = d * p.elementMult * p.damageMult
    if (p.defense && !p.defense.ignore) {
      if (p.defense.kind === 'physical') v = v * (1 - 0.01 * p.defense.levelPenalty) - p.defense.def * defCoef
      else v = v - p.defense.def * defCoef * (1 + 0.01 * p.defense.levelPenalty)
    }
    // 5·6단계: 스킬 계수 + 크리 (방어 뒤)
    v = (v * p.skillPercent) / 100
    v = v * p.critFactor
    v = v * (p.keydownMult ?? 1)
    // 7단계 애프터 모디파이어: 클램프 후 타수배율(상한 초과 가능) → 8단계 floor
    const clamped = clampFloor(v)
    const pm = p.postClampMult ?? 1
    return pm === 1 ? clamped : Math.floor(clamped * pm)
  }
  // max는 0.5, min은 0.6 계수 (기존 physicalVsMonster 규칙)
  return { min: apply(p.base.min, 0.6), max: apply(p.base.max, 0.5) }
}

// ── 시전 분포 조립 ──────────────────────────────────────
export interface CastDamageParams {
  weaponType: WeaponType
  skillId: number
  attackCount: number
  /** 모션 규칙 덮어쓰기 — 같은 스킬이라도 직업마다 모션이 다를 때 (아란 기본 공격 = 베기 고정) */
  motion?: MotionRule
  /** 물리: 주/부스탯·총공격력·숙련도 / 마법: 총마력·INT·spellAtk(mad) */
  kind: 'physical' | 'magic'
  primary?: number
  secondary?: number
  watk?: number
  mastery?: number
  magic?: number
  int?: number
  spellAtk?: number
  elementMult: number
  defense?: LineDamageInput['defense']
  skillPercent: number
  /** 데미지 증가 배수(콤보·버서크·차지 계수·위협·엘앰프 등). 방어 앞 적용 */
  damageMult: number
  /** 차징(키다운) 배율 — 크리 뒤·클램프 앞 (LineDamageInput.keydownMult). 기본 1 */
  keydownMult?: number
  /** 크리 확률 (0~1). 크리는 평균배율이 아니라 확률 혼합으로 분포에 반영 */
  critProb: number
  /** 크리 시 데미지 배율 (예: 1.4). critProb>0일 때만 사용 */
  critMult: number
  /**
   * 타당 고정 base(모션 무관) — 럭세/트스 등 예외식 스킬용.
   * 지정 시 무기 모션식(physRange) 대신 이 범위를 attackCount만큼의 라인으로 사용한다.
   */
  lineBase?: DamageRange
  /**
   * 7단계 타수별 배율(라인 인덱스별). 예: 피스트 [1,1,1,1,2,4].
   * 지정한 인덱스만 클램프 후 배율 적용, 없으면 1.
   */
  hitMultipliers?: number[]
  /**
   * 쉐도우 파트너 분신 비율(0~1, 마스터 0.5).
   *
   * 분신은 **본체 타격값을 그대로 비율만큼 복제**한다. 본체가 10000/20000/30000이면
   * 분신은 5000/10000/15000이 뜨고, 크리 여부도 본체와 같다(실측).
   * 따라서 난수를 따로 굴리지도, 방어를 한 번 더 차감하지도 않는다 —
   * 클램프 뒤 배율 ×(1 + ratio)와 정확히 같다.
   *
   * 예전에는 damageMult로 넘겨 방어 차감 **앞에** 곱했는데, 그러면 분신 몫에서
   * 방어 차감이 빠져 데미지가 과대평가됐다.
   */
  shadowRatio?: number
  /**
   * 다수 타겟 분산 배율 — 아란 기본 공격·스윙 등 (targetShare.ts). 기본 1.
   * 다 계산된 타당 데미지(클램프 뒤)에 곱하고 소수점을 버린다.
   */
  targetShare?: number
}

export interface CastResult {
  dist: Dist
  /** 시전 전체(모든 라인 합) 데미지 범위 */
  totalRange: DamageRange
  /** 라인별 데미지 범위 */
  lineRanges: DamageRange[]
}

// ── 라인 스펙 ──────────────────────────────────────────
/**
 * 라인 하나의 최종 스펙. 난수 순환에서는 크리 판정 난수가 다른 라인과 공유될 수 있어
 * 크리를 미리 섞어 버리면 안 된다. 모션 성분별로 논크리·크리 범위를 모두 보존한다.
 */
interface LineSpec {
  motions: { weight: number; normal: DamageRange; crit: DamageRange }[]
}

/** 시전 분포의 목표 bin 수. 모든 성분이 같은 격자를 쓰도록 한 번만 정한다. */
const TARGET_CAST_BINS = 600

/** 라인의 전체 범위 (모션·크리 전부 포함) */
function specRange(s: LineSpec): DamageRange {
  let min = Infinity
  let max = -Infinity
  for (const m of s.motions) {
    min = Math.min(min, m.normal.min, m.crit.min)
    max = Math.max(max, m.normal.max, m.crit.max)
  }
  return { min, max }
}

/**
 * 같은 데미지 슬롯을 읽는 라인들의 합 분포.
 * 같은 슬롯 = 같은 난수이므로 이 라인들의 데미지는 완전상관이고,
 * 합은 범위를 더한 단일 균등분포가 된다(모션 조합마다 하나씩).
 *
 * @param lowHalf 이 슬롯이 크리 판정에도 쓰이면 u가 [0,p) 또는 [p,1)로 잘린다. undefined면 제한 없음.
 */
function groupDist(
  lineIdx: number[],
  specs: LineSpec[],
  isCrit: (line: number) => boolean,
  lowHalf: boolean | undefined,
  critProb: number,
  step: number,
): Dist {
  let combos: { weight: number; min: number; max: number }[] = [{ weight: 1, min: 0, max: 0 }]
  for (const i of lineIdx) {
    const useCrit = isCrit(i)
    const next: typeof combos = []
    for (const c of combos) {
      for (const m of specs[i].motions) {
        const r = useCrit ? m.crit : m.normal
        next.push({ weight: c.weight * m.weight, min: c.min + r.min, max: c.max + r.max })
      }
    }
    combos = next
  }
  const parts = combos
    .filter((c) => c.weight > 0)
    .map(({ weight, min, max }) => {
      const cut = min + critProb * (max - min)
      const lo = lowHalf === false ? cut : min
      const hi = lowHalf === true ? cut : max
      return { weight, dist: uniformDist(lo, hi, step) }
    })
  return mixtureDist(parts)
}

/** groupDist와 같은 갈래(combo) 전개, 확률분포 대신 min/max 경계만 계산 */
function groupRange(
  lineIdx: number[],
  specs: LineSpec[],
  isCrit: (line: number) => boolean,
  lowHalf: boolean | undefined,
  critProb: number,
): DamageRange {
  let combos: { min: number; max: number }[] = [{ min: 0, max: 0 }]
  for (const i of lineIdx) {
    const useCrit = isCrit(i)
    const next: typeof combos = []
    for (const c of combos) {
      for (const m of specs[i].motions) {
        const r = useCrit ? m.crit : m.normal
        next.push({ min: c.min + r.min, max: c.max + r.max })
      }
    }
    combos = next
  }
  let lo = Infinity
  let hi = -Infinity
  for (const { min, max } of combos) {
    const cut = min + critProb * (max - min)
    lo = Math.min(lo, lowHalf === false ? cut : min)
    hi = Math.max(hi, lowHalf === true ? cut : max)
  }
  return { min: lo, max: hi }
}

/**
 * assembleCast와 같은 갈래(크리 슬롯 마스크) 전개로 시전 총합의 정확한 min/max만 계산.
 *
 * `assembleCast`가 만드는 `dist`는 확률 계산용으로 이산화(step 격자)돼 있어 경계값에
 * 반올림 오차(최대 step 하나 정도)가 생긴다. N방컷·DPM은 그 오차가 무시할 수준이지만
 * "총 데미지" 표시값은 라인별 range(`lineRanges`, 무이산 정확값)와 나란히 보여주므로
 * 같은 정밀도가 필요하다 — 그래서 범위만은 이산화 없이 별도로 정확히 구한다.
 */
function assembleCastRange(specs: LineSpec[], critProb: number): DamageRange {
  const slots = lineSlots(specs.length)
  const cs = critSlots(slots)
  const p = Math.max(0, Math.min(1, critProb))

  const groups = new Map<number, number[]>()
  slots.forEach((s, i) => {
    const g = groups.get(s.dmg)
    if (g) g.push(i)
    else groups.set(s.dmg, [i])
  })

  let totalMin = Infinity
  let totalMax = -Infinity
  for (let mask = 0; mask < 1 << cs.length; mask++) {
    let weight = 1
    const low = new Map<number, boolean>()
    cs.forEach((slot, k) => {
      const isLow = ((mask >> k) & 1) === 1
      low.set(slot, isLow)
      weight *= isLow ? p : 1 - p
    })
    if (weight <= 0) continue

    const isCrit = (line: number) => low.get(slots[line].crit) === true
    let branchMin = 0
    let branchMax = 0
    for (const [dmgSlot, idx] of groups) {
      const g = groupRange(idx, specs, isCrit, low.get(dmgSlot), p)
      branchMin += g.min
      branchMax += g.max
    }
    totalMin = Math.min(totalMin, branchMin)
    totalMax = Math.max(totalMax, branchMax)
  }
  return { min: totalMin, max: totalMax }
}

/**
 * 라인 스펙들을 난수 순환에 따라 합성해 시전 1회 분포를 만든다.
 *
 * 크리 판정에 쓰이는 슬롯마다 u < critProb(크리) / u ≥ critProb(논크리)로 갈래를 나눈다.
 * 갈래 하나를 고정하면 모든 라인의 크리 여부가 정해지고, 남은 자유도는 데미지 슬롯별로만
 * 묶이므로 그룹끼리는 다시 독립이다 → 기존 컨볼루션을 그대로 쓴다.
 * 전체 = 갈래별 분포의 가중합. 근사가 아니라 정확 계산이다.
 */
function assembleCast(specs: LineSpec[], critProb: number): Dist {
  const slots = lineSlots(specs.length)
  const cs = critSlots(slots)
  const p = Math.max(0, Math.min(1, critProb))

  let tmin = 0
  let tmax = 0
  for (const s of specs) {
    const r = specRange(s)
    tmin += r.min
    tmax += r.max
  }
  const step = Math.max(1, Math.ceil((tmax - tmin) / TARGET_CAST_BINS))

  // 데미지 슬롯 → 그 슬롯을 읽는 라인들 (같은 슬롯이면 데미지가 완전상관)
  const groups = new Map<number, number[]>()
  slots.forEach((s, i) => {
    const g = groups.get(s.dmg)
    if (g) g.push(i)
    else groups.set(s.dmg, [i])
  })

  const parts: { weight: number; dist: Dist }[] = []
  for (let mask = 0; mask < 1 << cs.length; mask++) {
    let weight = 1
    const low = new Map<number, boolean>()
    cs.forEach((slot, k) => {
      const isLow = ((mask >> k) & 1) === 1
      low.set(slot, isLow)
      weight *= isLow ? p : 1 - p
    })
    if (weight <= 0) continue

    const isCrit = (line: number) => low.get(slots[line].crit) === true
    let acc: Dist | null = null
    for (const [dmgSlot, idx] of groups) {
      const g = groupDist(idx, specs, isCrit, low.get(dmgSlot), p, step)
      acc = acc ? convolve(acc, g) : g
    }
    if (acc) parts.push({ weight, dist: acc })
  }
  return mixtureDist(parts)
}

/** 시전(1회) 데미지 분포 + 범위. 미지원 스킬이면 null */
export function computeCast(p: CastDamageParams): CastResult | null {
  const finalOf = (base: DamageRange, critFactor: number, postClampMult = 1) =>
    lineFinalRange({
      base, elementMult: p.elementMult, defense: p.defense, skillPercent: p.skillPercent,
      damageMult: p.damageMult, critFactor, keydownMult: p.keydownMult, postClampMult,
    })
  const critProb = Math.max(0, Math.min(1, p.critProb))
  // 크리 배율이 1이면 크리와 논크리가 같으므로 갈래를 나눌 필요가 없다
  const hasCrit = critProb > 0 && p.critMult > 1

  /** base 범위 하나를 모션 성분(논크리·크리 범위 쌍)으로 */
  const motionOf = (base: DamageRange, weight: number, postClampMult = 1) => {
    const normal = finalOf(base, 1, postClampMult)
    return { weight, normal, crit: hasCrit ? finalOf(base, p.critMult, postClampMult) : normal }
  }

  const specs: LineSpec[] = []
  const lineRanges: DamageRange[] = []
  const push = (motions: LineSpec['motions']) => {
    const spec: LineSpec = { motions }
    specs.push(spec)
    lineRanges.push(specRange(spec))
  }

  /**
   * 7단계 클램프 뒤 배율 = 타수배율(피스트 5타×2·6타×4) × (1 + 쉐도우 파트너 비율) × 다수 타겟 분산.
   * 분신은 본체 타격값의 복제라 방어 차감 뒤에 곱해야 한다(shadowRatio 주석 참고).
   */
  const postMultOf = (lineIdx: number) => (p.hitMultipliers?.[lineIdx] ?? 1) * (1 + (p.shadowRatio ?? 0)) * (p.targetShare ?? 1)

  if (p.kind === 'magic') {
    // 마법: 모션 무관. attackCount만큼 같은 범위의 라인 (매직 클로 2타, 배틀메이지 블로우 3~6타)
    const range = calcMagic(p.magic ?? 0, p.int ?? 0, p.spellAtk ?? 0, p.mastery ?? 1)
    const n = Math.max(1, p.attackCount || 1)
    for (let i = 0; i < n; i++) push([motionOf(range, 1, postMultOf(i))])
  } else if (p.lineBase) {
    // 예외식(럭세/트스): 모션 무관 고정 base를 attackCount 라인으로
    const n = Math.max(1, p.attackCount || 1)
    for (let i = 0; i < n; i++) push([motionOf(p.lineBase, 1, postMultOf(i))])
  } else {
    const lines = skillMotionLines(p.skillId, p.weaponType, p.attackCount, p.motion)
    if (!lines) return null
    lines.forEach((comps, lineIdx) => {
      push(comps.map(({ weight, mult }) => motionOf(
        physRange(p.primary ?? 0, p.secondary ?? 0, mult, p.watk ?? 0, p.mastery ?? 1),
        weight, postMultOf(lineIdx),
      )))
    })
  }

  const effCritProb = hasCrit ? critProb : 0
  const dist = assembleCast(specs, effCritProb)
  return {
    dist,
    totalRange: assembleCastRange(specs, effCritProb),
    lineRanges,
  }
}

/**
 * 도트 속성배율 (docs/nhit-dpm.md §4 베놈).
 * 독 약점이어도 추가피해가 없고(×1), 독 반감·무효에게는 데미지를 입히지 못한다(×0).
 */
export function dotElementMult(reaction: ElementReaction): number {
  return reaction === 'half' || reaction === 'immune' ? 0 : 1
}

/**
 * 도트 1틱의 시전 결과 (docs/nhit-dpm.md §4 베놈).
 * 방어·렙차만 적용하고 크리·버프 배율·쉐도우 파트너는 끼지 않는다.
 * N중첩은 방어·렙차까지 적용한 난수 하나에 N을 곱한 값이다 → 범위가 정확히 N배가 된다.
 * 난수는 소수까지 나오고 곱한 뒤에 버리므로 배수만 나오지 않는다. 그래서 N배 범위 전체의 균등분포로 둔다.
 * 파이프라인(lineFinalRange)은 최소 1로 클램프하므로, ×0이면 타지 않고 0으로 둔다.
 *
 * lineRanges는 한 줄이다. 중첩은 '타수'가 아니라 1틱의 크기라 "1회 타격 (3타)" 줄을 만들지 않는다.
 */
export function computeDotCast(
  tick: DamageRange,
  reaction: ElementReaction,
  defense: LineDamageInput['defense'],
  stacks = 1,
): CastResult {
  const one = dotElementMult(reaction) === 0
    ? { min: 0, max: 0 }
    : lineFinalRange({ base: tick, elementMult: 1, defense, skillPercent: 100, damageMult: 1, critFactor: 1 })
  const total: DamageRange = { min: one.min * stacks, max: one.max * stacks }
  return {
    dist: uniformDist(total.min, total.max, stepFor(total.min, total.max)),
    totalRange: total,
    lineRanges: [total],
  }
}

/**
 * 소환수 1회 공격의 결과 (calcSummon / calcMagicSummon).
 * 속성배율만 적용한다 — 몬스터 방어 무시, 크리·데미지 증가 버프·쉐도우 파트너 없음.
 * 한 번의 공격이 한 줄이라 lineRanges도 한 줄이다.
 */
export function computeSummonCast(base: DamageRange, elementMult: number): CastResult {
  const one = lineFinalRange({ base, elementMult, skillPercent: 100, damageMult: 1, critFactor: 1 })
  return {
    dist: uniformDist(one.min, one.max, stepFor(one.min, one.max)),
    totalRange: one,
    lineRanges: [one],
  }
}

/**
 * 시전 결과들의 가중 혼합 — 한 시전이 상황에 따라 다른 분포를 갖는 경우에 쓴다.
 * (예: 에너지 버스터 단독 운용 — 스턴 확률만큼 '스턴 상태' 분포가 섞인다)
 *
 * 분포는 가중 혼합, 데미지 범위는 섞인 모든 경우를 덮도록 합집합을 취한다.
 */
export function mixCasts(parts: { weight: number; cast: CastResult }[]): CastResult {
  const valid = parts.filter((p) => p.weight > 0)
  if (valid.length <= 1) return (valid[0] ?? parts[0]).cast
  const union = (a: DamageRange, b: DamageRange): DamageRange => ({
    min: Math.min(a.min, b.min),
    max: Math.max(a.max, b.max),
  })
  return {
    dist: mixtureDist(valid.map(({ weight, cast }) => ({ weight, dist: cast.dist }))),
    totalRange: valid.map((p) => p.cast.totalRange).reduce(union),
    lineRanges: valid.reduce<DamageRange[]>(
      (acc, { cast }) =>
        acc.length === 0 ? cast.lineRanges : acc.map((r, i) => (cast.lineRanges[i] ? union(r, cast.lineRanges[i]) : r)),
      [],
    ),
  }
}

/**
 * 연달아 나가는 시전들을 한 시전으로 묶는다 — 배틀메이지 '블로우 + 피니쉬 어택' 연계.
 * 서로 다른 공격이라 난수 순환을 공유하지 않으므로 분포는 독립 합(컨볼루션), 범위는 합, 라인은 이어 붙인다.
 */
export function chainCasts(casts: CastResult[]): CastResult {
  return casts.reduce((acc, c) => ({
    dist: convolve(acc.dist, c.dist),
    totalRange: { min: acc.totalRange.min + c.totalRange.min, max: acc.totalRange.max + c.totalRange.max },
    lineRanges: [...acc.lineRanges, ...c.lineRanges],
  }))
}

/** @deprecated computeCast 사용 */
export function computeCastDist(p: CastDamageParams): Dist | null {
  return computeCast(p)?.dist ?? null
}

// ── N방컷 / DPM ─────────────────────────────────────────
export interface NhitResult {
  /** exact[k-1] = 정확히 k방 확률 */
  exact: number[]
  cumulative: number[]
  over: number
  /** 기대 처치 타수(가중평균, over는 maxN+1로 근사) */
  meanHits: number
  /** 추가스킬(prior)만으로 처치될 확률 (0타). prior 없으면 0 */
  zero: number
}

/**
 * N방컷. prior가 주어지면 추가스킬 1회 시전 분포를 시작 누적으로 두고,
 * 그 위에 메인 시전을 N회 더한다(추가스킬 데미지도 분포째 반영).
 */
export function computeNhit(castDist: Dist, hp: number, maxN = 10, prior?: Dist): NhitResult {
  const { exact, cumulative, over, zero } = exactNProbabilities(castDist, hp, maxN, prior)
  const meanHits = exact.reduce((a, x, i) => a + x * (i + 1), 0) + over * (maxN + 1)
  return { exact, cumulative, over, meanHits, zero }
}

/** DPM = 기대 시전 데미지 × 분당 시전수 */
export function computeDpm(castDist: Dist, attacksPerMinute: number): number {
  return expectedValue(castDist) * attacksPerMinute
}

/** 원소 반응 → 기본 배율 (차지/리셋 미적용 시) */
export function baseElementMult(reaction: ElementReaction): number {
  return ELEMENT_MULT[reaction]
}
