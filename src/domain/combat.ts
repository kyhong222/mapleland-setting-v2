/**
 * vs 몬스터 전투 성능 계산 — 명중확률 · 필요명중률 · 물리/마법 회피확률.
 *
 * 출처: 명중은 TWMS 077 서버 에뮬레이터 mnwvs077의 CalcDamage.cpp(docs/plan.md §2),
 *       회피는 v1 mapleland-setting/src/components/DamageReceivedTable.tsx.
 *
 * 입력 명중/회피는 세부스탯(detailStats.ts)과 동일 규칙으로 산출한다.
 *  - 회피치: 모든 직업 computeDetailStats().eva
 *  - 명중치: 마법사=마법명중(floor(INT/10)+floor(LUK/10)), 그 외=물리명중(detail.acc)
 *
 * 페이크 등 추가 회피확률(effects.addEvadeP)·블로킹(effects.blockRate)은
 * 각각 독립 판정으로 회피확률에 합성한다.
 * 회피확률 증가(effects.evadeRateP, 슈퍼바디 옐로우)는 그 앞에서 기본 회피확률에 그대로 더한다(직업 상한 적용).
 */

import type { EffectMap } from './effects'
import type { JobId } from './jobs'
import { JOBS } from './jobs'
import type { BaseStats } from './stats'
import { computeDetailStats } from './detailStats'

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))

/** 마법 명중치 (마법사): floor(총INT/10) + floor(총LUK/10). v2는 장비 마법명중 미모델. */
export function magicAccuracy(finalStats: BaseStats): number {
  return Math.floor(finalStats.INT / 10) + Math.floor(finalStats.LUK / 10)
}

/**
 * 명중 판정 계수. 명중 굴림값 s에 lo~hi 균등 난수를 곱한 값이 몬스터 회피 이상이면 명중한다.
 *   s = 명중치 × scale ÷ (255 + 10 × D),  D = max(0, 몬레벨 − 캐릭레벨)
 * 마법의 scale 500은 5 × 마법명중 × 100이다.
 */
const HIT_ROLL = {
  physical: { scale: 100, lo: 0.7, hi: 1.3 },
  magical: { scale: 500, lo: 0.5, hi: 1.2 },
} as const

/** 레벨차 항 (255 + 10 × D). 캐릭터가 더 높으면 레벨차는 0으로 본다. */
const levelTerm = (playerLevel: number, monLevel: number): number => 255 + 10 * Math.max(0, monLevel - playerLevel)

/** 100% 명중에 필요한 명중치 — 난수 최솟값(lo)으로도 몬스터 회피 이상이 되는 최소 정수. */
export function requiredAcc(playerLevel: number, monLevel: number, monEva: number, isMagician: boolean): number {
  if (monEva <= 0) return 0
  const { scale, lo } = isMagician ? HIT_ROLL.magical : HIT_ROLL.physical
  return Math.ceil((monEva * levelTerm(playerLevel, monLevel)) / (scale * lo))
}

/** 명중확률(%) = (hi × s − 몬스터회피) ÷ ((hi − lo) × s), 0~100 clamp. 명중치는 인게임처럼 정수로 버린다. */
export function hitRate(playerAcc: number, playerLevel: number, monLevel: number, monEva: number, isMagician: boolean): number {
  if (monEva <= 0) return 100
  const acc = Math.floor(playerAcc + 1e-9)
  if (acc <= 0) return 0
  if (acc >= requiredAcc(playerLevel, monLevel, monEva, isMagician)) return 100
  const { scale, lo, hi } = isMagician ? HIT_ROLL.magical : HIT_ROLL.physical
  const s = (acc * scale) / levelTerm(playerLevel, monLevel)
  return clamp(((hi * s - monEva) / ((hi - lo) * s)) * 100, 0, 100)
}

/** 페이크 등 추가회피(addEvadeP%)를 base 회피확률에 독립 판정으로 합성. */
function combineExtraEvade(basePercent: number, addEvadeP: number): number {
  if (addEvadeP <= 0) return basePercent
  return (1 - (1 - basePercent / 100) * (1 - addEvadeP / 100)) * 100
}

/**
 * 물리 회피확률(%) = totalEva / (4.5 × 몬스터명중) — 도적 5~95 / 그 외 2~80 clamp.
 * 회피확률 증가(evadeRateP%, 슈퍼바디 옐로우 "회피율 40% 증가")는 clamp 전에 그대로 더한다 → 직업 상한에 걸린다.
 */
export function physEvadeRate(totalEva: number, monAcc: number, isThief: boolean, addEvadeP: number, evadeRateP = 0): number {
  const min = isThief ? 5 : 2
  const max = isThief ? 95 : 80
  const base = monAcc <= 0 ? max : clamp((totalEva / (4.5 * monAcc)) * 100 + evadeRateP, min, max)
  return combineExtraEvade(base, addEvadeP)
}

/** 마법 회피확률(%) = 10/9 − 몬스터명중 / (0.9 × totalEva) — 물리와 동일 clamp·evadeRateP 덧셈. */
export function magicEvadeRate(totalEva: number, monAcc: number, isThief: boolean, addEvadeP: number, evadeRateP = 0): number {
  const min = isThief ? 5 : 2
  const max = isThief ? 95 : 80
  const base = monAcc <= 0 || totalEva <= 0 ? max : clamp((10 / 9 - monAcc / (0.9 * totalEva)) * 100 + evadeRateP, min, max)
  return combineExtraEvade(base, addEvadeP)
}

/** 대상 몬스터 (전투 수치만 사용) */
export interface CombatMonster {
  level: number
  acc?: number
  eva?: number
}

export interface VsMonsterResult {
  /** 명중확률 % */
  hitRate: number
  /** 100% 명중에 필요한 명중치 */
  requiredAcc: number
  /** 물리 회피확률 % */
  physEvade: number
  /** 마법 회피확률 % */
  magicEvade: number
  /** 마법사 여부 (표기 라벨용) */
  isMagician: boolean
}

/** 선택 직업/스탯 vs 몬스터 성능 일괄 계산. */
export function computeVsMonster(
  jobId: JobId,
  playerLevel: number,
  finalStats: BaseStats,
  effects: EffectMap,
  monster: CombatMonster,
): VsMonsterResult {
  const job = JOBS[jobId]
  const isMagician = job.attackType === 'magical'
  const isThief = job.classId === 'thief'
  const detail = computeDetailStats(jobId, finalStats, effects)
  const acc = isMagician ? magicAccuracy(finalStats) : detail.acc
  const eva = detail.eva
  // 페이크(addEvadeP)·블로킹(blockRate)을 독립 회피확률로 합성
  const addEvadeP = (1 - (1 - (effects.addEvadeP ?? 0) / 100) * (1 - (effects.blockRate ?? 0) / 100)) * 100
  const monEva = monster.eva ?? 0
  // 위협 등: 몬스터 명중 감소 → 회피확률 상승
  const monAcc = (monster.acc ?? 0) * (1 - (effects.monsterAccReduceP ?? 0) / 100)
  return {
    hitRate: hitRate(acc, playerLevel, monster.level, monEva, isMagician),
    requiredAcc: requiredAcc(playerLevel, monster.level, monEva, isMagician),
    physEvade: physEvadeRate(eva, monAcc, isThief, addEvadeP, effects.evadeRateP ?? 0),
    magicEvade: magicEvadeRate(eva, monAcc, isThief, addEvadeP, effects.evadeRateP ?? 0),
    isMagician,
  }
}
