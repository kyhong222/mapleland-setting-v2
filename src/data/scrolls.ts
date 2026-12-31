/**
 * 주문서 데이터 로더.
 *
 * 표준(100/60/10) 주문서 번들 데이터(src/data/scrolls.json, `node scripts/buildScrolls.mjs` 생성)를
 * 로드하고 부위/무기/아이템 단위 조회 헬퍼를 제공한다.
 */

import type { ScrollDef } from '../domain/scrolls'
import type { SlotId } from '../domain/equipSlots'
import type { WeaponType } from '../domain/weapons'
import type { ItemData } from '../domain/item'
import scrollsJson from './scrolls.json'

export const SCROLLS: ScrollDef[] = scrollsJson as unknown as ScrollDef[]

const BY_KEY: ReadonlyMap<string, ScrollDef> = new Map(
  SCROLLS.map((s) => [s.key, s]),
)

export function getScroll(key: string): ScrollDef | undefined {
  return BY_KEY.get(key)
}

/** 해당 부위(방어구/장신구)에 바를 수 있는 주문서 (특정 아이템 전용 제외) */
export function listScrollsForSlot(slot: SlotId): ScrollDef[] {
  return SCROLLS.filter((s) => s.slot === slot && !s.itemIds)
}

/** 해당 무기 종류에 바를 수 있는 주문서 */
export function listScrollsForWeaponType(weaponType: WeaponType): ScrollDef[] {
  return SCROLLS.filter((s) => s.weaponType === weaponType)
}

/**
 * 특정 아이템에 바를 수 있는 주문서.
 *  - 전용(itemIds, slot 없음) 주문서가 있는 아이템(혼테일 목걸이 등)은 전용 주문서만 사용
 *  - itemIds와 slot이 함께 있는 주문서(발록 신발)는 그 아이템에만, 부위 일반 주문서와 병행해 노출
 *  - 그 외: 무기는 weaponType 일치, 나머지는 slot 일치
 */
export function listScrollsForItem(item: ItemData): ScrollDef[] {
  const exclusive = SCROLLS.filter((s) => !s.slot && s.itemIds?.includes(item.id))
  if (exclusive.length > 0) return exclusive
  // 메이플 전용 주문서(무기·투구·장갑·이어링)는 메이플 아이템에만 노출(기본 주문서와 함께)
  const isMaple = (item.name ?? '').includes('메이플')
  if (item.slot === 'weapon') {
    return SCROLLS.filter((s) => item.weaponType != null && s.weaponType === item.weaponType && (!s.maple || isMaple))
  }
  return SCROLLS.filter((s) => s.slot === item.slot && (!s.maple || isMaple) && (!s.itemIds || s.itemIds.includes(item.id)))
}
