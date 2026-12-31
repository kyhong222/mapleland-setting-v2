/**
 * 주문서(scroll) 도메인 모델.
 *
 * 확률 시뮬레이션은 하지 않는다. 100/60/10 표준 주문서의 등급별 부여 효과를
 * 옵션으로 제공해 아이템 제작(세팅 구성)을 돕는다.
 *
 * - 방어구/장신구 주문서: slot 단위 적용
 * - 무기 주문서: weaponType 단위 적용 (한손검/두손검/.../건)
 * - 특정 아이템 전용/커스텀 주문서: itemIds로 한정 (확장용)
 */

import type { EffectMap } from './effects'
import { sumEffects } from './effects'
import type { SlotId } from './equipSlots'
import type { WeaponType } from './weapons'

/** 표준 주문서 성공률 등급 (70 = 메이플 무기 전용, 30 = 발록 신발 전용 주문서) */
export type ScrollRate = 100 | 70 | 60 | 30 | 10

export interface ScrollOption {
  rate: ScrollRate
  /** 해당 등급에서 부여하는 효과(다중 가능) */
  effects: EffectMap
  /** 원본 게임 아이템 id (아이콘/식별용). 커스텀 주문서는 없을 수 있음 */
  itemId?: number
  /**
   * 아이콘 주소 — 로컬 경로(public/ 기준, 예: '/scroll-icons/x.png') 또는 전체 URL. itemId보다 우선한다.
   * itemId 아이콘은 GMS 62에서 받으므로, 62에 없는 주문서(발록 신발 등)는 있는 버전의 URL을 적는다.
   * 원작에 같은 그림이 없는 메이플랜드 오리지널 주문서용 — 인게임 캡처에서 잘라 둔다.
   */
  icon?: string
}

export interface ScrollDef {
  /** 식별 키 (예: 'hat:투구 방어력 주문서') */
  key: string
  /** 표시명 (예: '투구 방어력 주문서') */
  name: string
  /** 적용 부위(방어구/장신구 주문서) */
  slot?: SlotId
  /** 적용 무기 종류(무기 주문서) */
  weaponType?: WeaponType
  /**
   * 특정 아이템 전용. slot을 비우면 그 아이템은 전용 주문서만 쓰고(예: 드래곤의 돌 → 혼테일의 목걸이),
   * slot을 함께 적으면 그 부위 일반 주문서와 나란히 쓴다(예: 발록의 힘 주문서 → 발록 신발).
   */
  itemIds?: number[]
  /** 메이플 전용 주문서 — 해당 weaponType/slot 중 메이플 아이템에만 노출(기본 주문서와 병행) */
  maple?: boolean
  /** 등급별 옵션 (rate 내림차순: 100, 70, 60, 30, 10 중 존재하는 것) */
  options: ScrollOption[]
}

/** 선택한 주문서 옵션들의 효과 합 */
export function scrollEffects(options: ScrollOption[]): EffectMap {
  return sumEffects(...options.map((o) => o.effects))
}
