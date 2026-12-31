/**
 * 무기 종류(16종)와 무기상수(min/max).
 *
 * MAX 데미지에는 constMax, MIN 데미지에는 constMin을 사용한다.
 * (정확한 공격력 공식은 attackPower.ts에서 사용자 제공 후 확정)
 */

export type WeaponType =
  | 'oneHandedSword'
  | 'oneHandedAxe'
  | 'oneHandedMace'
  | 'twoHandedSword'
  | 'twoHandedAxe'
  | 'twoHandedMace'
  | 'spear'
  | 'polearm'
  | 'dagger'
  | 'claw'
  | 'bow'
  | 'crossbow'
  | 'knuckle'
  | 'gun'
  | 'wand'
  | 'staff'

/** 보조무기 종류 */
export type SecondaryWeapon =
  | 'shield'
  | 'arrow'
  | 'bolt'
  | 'throwingStar'
  | 'bullet'
  | 'capsule'

export const SECONDARY_WEAPON_LABELS: Record<SecondaryWeapon, string> = {
  shield: '방패',
  arrow: '화살', // 활 전용
  // 슬롯 id는 bolt지만 인게임 아이템명은 '석궁 전용 화살'이다 → 유저에게는 '화살'로 보여준다
  bolt: '화살', // 석궁 전용
  throwingStar: '표창',
  bullet: '불릿',
  capsule: '캡슐',
}

export interface WeaponConst {
  type: WeaponType
  /** 한글 표기 */
  label: string
  /** 찌르기(stab) 모션 무기상수 (대부분 무기에서 낮은 값이나, 창은 5.0으로 더 높음) */
  constMin: number
  /** 베기(swing) 모션 무기상수 */
  constMax: number
  /** 함께 착용 가능한 보조무기(없으면 빈 배열, 건은 불릿+캡슐 둘 다) */
  secondary: SecondaryWeapon[]
  /**
   * 공격이 성립하려면 **반드시 있어야 하는** 보조무기 — 없으면 무기 미장착과 같이 취급해
   * 표기 데미지/방컷을 내지 않는다. 방패처럼 선택인 경우엔 붙이지 않는다.
   * `secondary`의 부분집합이다(건의 캡슐은 투사체가 아니라 여기서 빠진다).
   */
  secondaryRequired?: SecondaryWeapon[]
}

export const WEAPON_CONSTANTS: Record<WeaponType, WeaponConst> = {
  oneHandedSword: { type: 'oneHandedSword', label: '한손검', constMin: 4, constMax: 4, secondary: ['shield'] },
  oneHandedAxe: { type: 'oneHandedAxe', label: '한손도끼', constMin: 3.2, constMax: 4.4, secondary: ['shield'] },
  oneHandedMace: { type: 'oneHandedMace', label: '한손둔기', constMin: 3.2, constMax: 4.4, secondary: ['shield'] },
  twoHandedSword: { type: 'twoHandedSword', label: '두손검', constMin: 4.6, constMax: 4.6, secondary: [] },
  twoHandedAxe: { type: 'twoHandedAxe', label: '두손도끼', constMin: 3.4, constMax: 4.8, secondary: [] },
  twoHandedMace: { type: 'twoHandedMace', label: '두손둔기', constMin: 3.4, constMax: 4.8, secondary: [] },
  // 창: 찌르기(stab=constMin) 5.0 특화, 베기(swing=constMax) 3.0 / 폴암은 반대
  spear: { type: 'spear', label: '창', constMin: 5, constMax: 3, secondary: [] },
  polearm: { type: 'polearm', label: '폴암', constMin: 3, constMax: 5, secondary: [] },
  dagger: { type: 'dagger', label: '단검', constMin: 3.6, constMax: 3.6, secondary: ['shield'] },
  claw: { type: 'claw', label: '아대', constMin: 3.6, constMax: 3.6, secondary: ['throwingStar'], secondaryRequired: ['throwingStar'] },
  bow: { type: 'bow', label: '활', constMin: 3.4, constMax: 3.4, secondary: ['arrow'], secondaryRequired: ['arrow'] },
  crossbow: { type: 'crossbow', label: '석궁', constMin: 3.6, constMax: 3.6, secondary: ['bolt'], secondaryRequired: ['bolt'] },
  knuckle: { type: 'knuckle', label: '너클', constMin: 4.8, constMax: 4.8, secondary: [] },
  // 건: 캡슐은 투사체가 아니라 요구 목록에서 빠진다(불릿만 인정)
  gun: { type: 'gun', label: '건', constMin: 3.6, constMax: 3.6, secondary: ['bullet', 'capsule'], secondaryRequired: ['bullet'] },
  // 완드/스태프: 마법에는 쓰이지 않고 기본 공격(물리)에만 쓰인다. 한손도끼·둔기와 같은 계수다
  // (mnwvs077 CalcDamage.cpp PDamage — case 31/32/37/38: 베기 4.4 · 찌르기 3.2)
  wand: { type: 'wand', label: '완드', constMin: 3.2, constMax: 4.4, secondary: ['shield'] },
  staff: { type: 'staff', label: '스태프', constMin: 3.2, constMax: 4.4, secondary: ['shield'] },
}

export const ALL_WEAPONS: WeaponConst[] = Object.values(WEAPON_CONSTANTS)
