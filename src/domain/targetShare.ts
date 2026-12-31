/**
 * 아란 다수 타겟 데미지 분산 — docs/nhit-dpm.md §4 "아란 다수 타겟 분산"
 *
 * 1회 공격에 맞은 몬스터 수 n에 따라 모든 대상의 데미지에 같은 배율을 곱한다.
 *   배율 = (1 + (n − 1) × (20 + 캐릭터레벨 / 10)%) / n
 *
 * 출처: Edelstein(v95) `DamageCalculator.cs` `CalculateAdjustedDamage`,
 *       LoneMS(v162) `attack_post_step.cc` `GetSharedDamageRate`. 메랜 수치 실측은 아직 없다.
 */

/** 대상 수 입력 범위 — 아란 공격 스킬의 최대 대상 수(mobCount)가 12 */
export const SHARE_TARGETS_MIN = 1
export const SHARE_TARGETS_MAX = 12

/** 대상 수를 1~12 정수로 맞춘다 (빈 입력·이상값은 1) */
export function clampShareTargets(n: number): number {
  return Math.max(SHARE_TARGETS_MIN, Math.min(SHARE_TARGETS_MAX, Math.floor(n) || SHARE_TARGETS_MIN))
}

/** 대상 1마리당 데미지 배율 (대상 1마리면 1) */
export function targetShareMult(level: number, targets: number): number {
  return (1 + ((targets - 1) * (20 + level / 10)) / 100) / targets
}

/** 아란 기본 공격의 최대 대상 수 = ⌊레벨 / 20⌋ + 2 (LoneMS v162 — 메랜 미검증) */
export function aranBasicMaxTargets(level: number): number {
  return Math.min(SHARE_TARGETS_MAX, Math.floor(level / 20) + 2)
}
