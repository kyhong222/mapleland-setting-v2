/**
 * 버프/도핑/스킬 효과 도메인.
 *
 * 크게 두 타입:
 *  - item  : 아이템(도핑 등). 전 직업 공용, 항상 고정 효과.
 *  - skill : 스킬. (파티/개인) × (액티브/패시브)로 분류하며, 레벨별 효과를
 *            마스터레벨까지 정의한다.
 *
 * 스킬 적용 범위(scope):
 *  - party    : 파티스킬. 타 직업에게 받을 수 있으므로 본 서비스에선 전 직업 사용 가능.
 *  - personal : 개인스킬. 사용 가능한 직업(jobs)을 명시. 스킬 UI는 선택된 직업에
 *               해당하는 개인스킬만 구성한다.
 *
 * 모든 효과는 EffectMap(effects.ts)으로 표현되어 장비와 동일하게 합산된다.
 */

import type { EffectMap } from './effects'
import type { JobId } from './jobs'
import { JOBS } from './jobs'
import type { WeaponType } from './weapons'

export type BuffType = 'item' | 'skill'

/**
 * 조건부 버프의 조건. 이런 버프는 상시 효과가 아니라서 전체 합산(activeBuffEffects)에서 빠지고,
 * 그 상황을 가정하는 계산에서만 따로 더해진다.
 *  - stun : 스턴 상태인 적을 때릴 때만 (스턴 마스터리). 데미지 계산의 '(스턴)' 변형 스킬에만 적용.
 */
export type BuffCondition = 'stun'

/** 스킬 적용 범위: 파티(전 직업) / 개인(특정 직업) */
export type SkillScope = 'party' | 'personal'

/** 스킬 형태: 액티브(켜고 끔) / 패시브(상시) */
export type SkillMode = 'active' | 'passive'

interface BuffBase {
  id: string
  /** 한글 표기 */
  name: string
  /** 아이콘 (스킬=base64 data URI, 아이템=미지정 시 id로 URL 유도) */
  icon?: string
  /**
   * 캡션 보조 안내문. 효과가 있으면 효과 뒤에 덧붙고(예: 스턴 마스터리의 적용 범위 안내),
   * 효과가 비어 있으면 효과 대신 단독 표시된다(예: 미구현 스킬 표기).
   */
  note?: string
}

/** 아이템 타입: 전 직업 공용, 고정 효과 */
export interface ItemBuff extends BuffBase {
  type: 'item'
  effects: EffectMap
}

/** 스킬 타입: 레벨별 효과(1 ~ masterLevel) */
export interface SkillBuff extends BuffBase {
  type: 'skill'
  scope: SkillScope
  mode: SkillMode
  /** 마스터(최대) 레벨 — UI 기본 선택 레벨 */
  masterLevel: number
  /** 레벨별 효과. effectsByLevel[lv - 1] = 레벨 lv의 효과 (길이 = masterLevel) */
  effectsByLevel: EffectMap[]
  /** 개인스킬: 사용 가능한 직업 목록. 파티스킬은 생략(전 직업) */
  jobs?: JobId[]
  /**
   * 파티스킬의 소유 직업. 이 직업으로 플레이 중이면 남에게 받는 게 아니라
   * 자기 스킬이므로 버프 목록에서 '개인'으로 분류한다.
   */
  owners?: JobId[]
  /**
   * 직업별 아이콘 경로. 같은 이름·같은 효과라도 스킬 id가 달라 아이콘이 다른 경우
   * (시그너스 분노/메디테이션/헤이스트/윈드 부스터 등)에 쓴다. 없으면 icon을 쓴다.
   */
  iconByJob?: Partial<Record<JobId, string>>
  /** 무기 숙련도/엑스퍼트: 적용되는 무기 타입. 장착 주무기가 일치할 때만 자동 적용 */
  weaponTypes?: WeaponType[]
  /**
   * 변형 선택(레벨 슬라이더 대신 라디오). 있으면 레벨 = 변형 인덱스+1,
   * effectsByLevel[i]가 각 변형(예: 영웅의 메아리 모험가/시그너스)의 효과.
   */
  variants?: string[]
  /** 선행 버프 id — 이 버프가 off면 본 버프도 off로 취급(표시/효과). 예: 어드밴스드콤보 → 콤보어택 */
  requires?: string
  /**
   * 대체하는 하위 버프 id — 이 버프가 적용되면 그 버프의 효과는 빠진다.
   * 상위 스킬의 값이 하위 스킬 값을 이어받는 "누적값"일 때 쓴다.
   * 예: 어드밴스드 옐로우 오라(이속 21~40) → 옐로우 오라(이속 1~20)
   */
  supersedes?: string
  /**
   * 다른 토글 버프가 함께 켜져 있으면 이 버프의 효과에 더해지는 강화분.
   * effectsByLevel의 레벨은 강화하는 쪽(id) 버프의 레벨이다.
   * 강화분은 이 버프와 같은 항목으로 합쳐지므로 풀(sum/max)도 이 버프를 따른다.
   * 예: 슈퍼바디 → 켜진 오라(옐로우 오라 이속·공속 추가)
   */
  boostedBy?: { id: string; effectsByLevel: EffectMap[] }
  /** 방패 착용 필요 — 보조무기 슬롯에 방패가 없으면 off로 취급(표시/효과). 예: 블로킹 */
  requiresShield?: boolean
  /**
   * 배타 그룹 — 같은 그룹의 버프는 동시에 하나만 켤 수 있다(라디오처럼).
   * 예: 해적 트랜스폼/슈퍼트랜스폼. (에너지 차지는 변신과 독립이라 그룹에 없다)
   */
  exclusiveGroup?: string
  /**
   * 고정하는 하위 토글 — 이 버프를 켜면 그 토글도 지정 레벨로 켜지고, 켜져 있는 동안 끄거나 레벨을 바꿀 수 없다.
   * 상위 스킬의 선행 조건이 하위 스킬 마스터일 때 쓴다. 예: 오버 스윙 → 풀 스윙 20레벨
   */
  pins?: { id: string; level: number }
  /**
   * 도핑/개인/파티 버프와 중첩되지 않는 효과. 특화 섹션의 토글이지만 합산 대신
   * 그쪽과 같은 "능력치별 최댓값" 풀에 들어간다.
   * 예: 에너지 차지(바이퍼/스트라이커)의 명중/회피 — 타코야끼 등과 함께 켜도 높은 쪽만 적용.
   * 공격력은 2026-09-07 패치로 무조건 중첩되도록 바뀌어 pad_energyCharge 독립 채널로
   * 빠졌다. 따라서 이 버프의 최댓값 경쟁은 acc/eva에만 걸린다.
   */
  nonStacking?: boolean
  /**
   * 조건부 효과 — 특정 상황에서만 들어간다. 전체 합산에서는 빠지고, 그 상황을 가정한
   * 계산에서만 conditionalBuffEffects()로 따로 더해진다.
   * 예: 스턴 마스터리 — 스턴 상태인 적을 때리는 '(스턴)' 변형 스킬에만 크리가 붙는다.
   */
  conditional?: BuffCondition
  /**
   * 중첩형 효과 — effectsByLevel은 "최대 중첩"일 때의 값이고, 실제 효과는 사용자가 정한
   * 중첩 수에 비례한다(중첩당 값 × 중첩 수). 같은 key의 버프는 중첩 수 하나를 공유한다.
   * 예: 아란 콤보 어빌리티·콤보 크리티컬 — 콤보 카운트 10마다 1중첩, 최대 x중첩(레벨별).
   */
  stacks?: BuffStacks
}

/** 사용자가 정하는 중첩 수의 범위 — 아란 콤보 카운트 0~100(10마다 1중첩, 0이면 효과 없음) */
export const STACKS_MIN = 0
export const STACKS_MAX = 10

/** 중첩형 버프의 중첩 정의 */
export interface BuffStacks {
  /** 중첩 수를 공유하는 키 (빌드 상태 buffStacks의 키) */
  key: string
  /** 레벨별 최대 중첩 수. maxByLevel[lv - 1] */
  maxByLevel: number[]
  /** 1중첩에 필요한 카운터 수와 그 이름 (표기용) — 예: 콤보 10 */
  per: number
  counter: string
}

export type Buff = ItemBuff | SkillBuff

/** 해당 버프를 선택 직업이 사용할 수 있는지 */
export function canUseBuff(buff: Buff, jobId: JobId): boolean {
  if (buff.type === 'item') return true
  if (buff.scope === 'party') return true
  return buff.jobs?.includes(jobId) ?? false
}

/**
 * 직업 조건부 마스터레벨.
 *  - 정령의 축복(blessingOfFairy): 모험가 12 / 시그너스 20
 *  - 그 외: 스킬=masterLevel, 아이템=1
 */
export function effectiveMasterLevel(buff: Buff, jobId: JobId | null): number {
  if (buff.id === 'blessingOfFairy') return jobId && JOBS[jobId].order === 'cygnus' ? 20 : 12
  return buff.type === 'skill' ? buff.masterLevel : 1
}

/** UI 기본 선택 레벨 (변형 버프=첫 변형, 스킬=마스터레벨, 아이템=1 의미 없음) */
export function defaultBuffLevel(buff: Buff, jobId: JobId | null = null): number {
  if (buff.type !== 'skill') return 1
  if (buff.variants) return 1
  return effectiveMasterLevel(buff, jobId)
}

/**
 * 지정 레벨에서의 효과를 반환한다.
 *  - item  : 항상 고정 효과(level 무시)
 *  - skill : 레벨 1 ~ masterLevel로 클램프, 0 이하면 효과 없음
 */
export function buffEffectsAtLevel(buff: Buff, level: number): EffectMap {
  if (buff.type === 'item') return buff.effects
  if (level <= 0) return {}
  const lv = Math.min(Math.floor(level), buff.masterLevel)
  return buff.effectsByLevel[lv - 1] ?? {}
}

/** 중첩형 버프의 해당 레벨 최대 중첩 수 (중첩형이 아니면 null) */
export function maxStacksAtLevel(buff: Buff, level: number): number | null {
  if (buff.type !== 'skill' || !buff.stacks || level <= 0) return null
  const lv = Math.min(Math.floor(level), buff.masterLevel)
  return buff.stacks.maxByLevel[lv - 1] ?? 0
}

/**
 * 실제 적용 중첩 수 — 정한 값(없으면 최대)을 0~레벨별 최대로 자른다. 중첩형이 아니면 null.
 * 레벨을 낮춰 최대가 줄면 저장값보다 작게 잘린다(저장값은 그대로 둔다).
 */
export function effectiveStacks(buff: Buff, level: number, stacks: Record<string, number> | undefined): number | null {
  const max = maxStacksAtLevel(buff, level)
  if (max === null || buff.type !== 'skill' || !buff.stacks) return null
  const want = stacks?.[buff.stacks.key]
  return want === undefined ? max : Math.min(max, Math.max(STACKS_MIN, Math.floor(want)))
}

/**
 * 중첩을 반영한 효과. effectsByLevel이 최대 중첩 기준이라 (중첩 수 / 최대)를 곱한다.
 * 파생값이 전부 "중첩당 값 × 최대 중첩"이라 이 비례가 정확하다(scripts/aranSmoke.ts가 확인).
 */
export function buffEffectsWithStacks(buff: Buff, level: number, stacks: Record<string, number> | undefined): EffectMap {
  const eff = buffEffectsAtLevel(buff, level)
  const max = maxStacksAtLevel(buff, level)
  if (max === null) return eff
  const k = effectiveStacks(buff, level, stacks) ?? max
  if (k === max) return eff
  if (k === 0 || max === 0) return {}
  const out: EffectMap = {}
  for (const [id, v] of Object.entries(eff) as [keyof EffectMap, number][]) {
    out[id] = Math.round((v * k / max) * 1000) / 1000
  }
  return out
}
