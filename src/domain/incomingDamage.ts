/**
 * 피격 데미지(캐릭터가 몬스터에게 받는 데미지) 계산.
 *
 * 출처: v1 mapleland-setting/src/components/DamageReceivedTable.tsx (해외 검증식).
 * Phase A: 물리 접촉 + 마법 피격 데미지 + 파워업/매직업 배율.
 * (메소가드·속성저항·파워가드 등 특수스킬 감소는 스킬 데이터 확정 후 Phase B.)
 */

import type { BaseStats } from './stats'
import type { MobSkill } from './monster'
import type { EffectId, EffectMap } from './effects'
import type { ClassId } from './jobs'

export interface IncomingRange {
  min: number
  max: number
}

/** 파워업/매직업 배율 (일반 1.15 / 보스 1.3) */
export const POWER_UP_NORMAL = 1.15
export const POWER_UP_BOSS = 1.3

/**
 * 물리 접촉/물리스킬 피격 데미지.
 *   C(전사) = STR/2800 + DEX/3200 + INT/7200 + LUK/3200
 *   C(그외) = STR/2000 + DEX/2800 + INT/7200 + LUK/3200
 *   A = C + 0.28
 *   t = 몬스터ATT² × rand(0.008 ~ 0.0085)
 *   D(캐릭Lv≥몬Lv) = 13/(13+캐릭Lv−몬Lv), D(캐릭Lv<몬Lv) = 1.3
 *   B(PDD≥stdPDD) = C×28/45 + 캐릭Lv×7/13000 + 0.196
 *   B(PDD<stdPDD) = D×(C + 캐릭Lv/550 + 0.28)
 *   damage = max(1, floor(t − PDD×A − (PDD−stdPDD)×B))
 */
export function physicalIncoming(p: {
  monsterAtt: number
  charLevel: number
  monLevel: number
  /** 캐릭터 물리방어력 */
  pdd: number
  /** 직업·레벨 기준방어력 */
  stdPdd: number
  isWarrior: boolean
  /** 최종 능력치 */
  stats: BaseStats
  /** 몬스터 공격력 배율 (위협 등, 기본 1) */
  attackMult?: number
}): IncomingRange {
  const { charLevel, monLevel, pdd, stdPdd, isWarrior, stats } = p
  const monsterAtt = p.monsterAtt * (p.attackMult ?? 1)
  const C = isWarrior
    ? stats.STR / 2800 + stats.DEX / 3200 + stats.INT / 7200 + stats.LUK / 3200
    : stats.STR / 2000 + stats.DEX / 2800 + stats.INT / 7200 + stats.LUK / 3200
  const A = C + 0.28

  let B: number
  if (pdd >= stdPdd) {
    B = (C * 28) / 45 + (charLevel * 7) / 13000 + 0.196
  } else {
    const D = charLevel >= monLevel ? 13 / (13 + charLevel - monLevel) : 1.3
    B = D * (C + charLevel / 550 + 0.28)
  }

  const tMin = monsterAtt * monsterAtt * 0.008
  const tMax = monsterAtt * monsterAtt * 0.0085
  const reduction = pdd * A + (pdd - stdPdd) * B
  return {
    min: Math.max(1, Math.floor(tMin - reduction)),
    max: Math.max(1, Math.floor(tMax - reduction)),
  }
}

/**
 * 마법 피격 데미지.
 *   t = 몬스터MATT² × rand(0.0075 ~ 0.008)
 *   defense = (MDD/4 + STR/28 + DEX/24 + LUK/20) × K,  K = 1.2(마법사) / 1.0(그외)
 *   damage = max(1, floor(t − defense))
 */
export function magicIncoming(p: {
  monsterMatt: number
  /** 캐릭터 마법방어력 */
  mdd: number
  isMagician: boolean
  stats: BaseStats
  /** 몬스터 공격력 배율 (위협 등, 기본 1) */
  attackMult?: number
}): IncomingRange {
  const { mdd, isMagician, stats } = p
  const monsterMatt = p.monsterMatt * (p.attackMult ?? 1)
  const K = isMagician ? 1.2 : 1.0
  const defense = (mdd / 4 + stats.STR / 28 + stats.DEX / 24 + stats.LUK / 20) * K
  const tMin = monsterMatt * monsterMatt * 0.0075
  const tMax = monsterMatt * monsterMatt * 0.008
  return {
    min: Math.max(1, Math.floor(tMin - defense)),
    max: Math.max(1, Math.floor(tMax - defense)),
  }
}

/** 피격 데미지 타입 */
export type IncomingType = 'touch' | 'physical' | 'magic' | 'fire' | 'ice' | 'lightning' | 'poison'

const ELEM_TO_TYPE: Record<string, IncomingType> = { F: 'fire', I: 'ice', L: 'lightning', S: 'poison' }
const ELEM_TYPES: readonly IncomingType[] = ['fire', 'ice', 'lightning', 'poison']
/** 속성 → 개별 저항 효과 id */
const SPECIFIC_RES: Partial<Record<IncomingType, EffectId>> = {
  fire: 'fireRes', ice: 'coldRes', lightning: 'lightningRes', poison: 'poisonRes',
}

/**
 * 몬스터 스킬의 데미지 타입 분류. **`magic` 플래그가 먼저**고, 속성은 마법 공격에서만 의미가 있다.
 *
 * mnwvs077(v77, 클라 피격 공식을 서버에서 재계산해 대조하는 구현)이 근거다:
 *  - `MobTemplate.cpp` — 공격의 `elemAttr`는 `magic == 1`일 때만 읽어 `nMagicElemAttr`에 둔다
 *  - `User.cpp` 피격 검증 — 속성 내성(파셜/엘리멘탈 레지스턴스)은 `MDamage` 뒤에만 적용되고,
 *    물리(`PDamage`)에는 속성 인자 자체가 없다. 배율도 물리=파워업, 마법=매직업으로 갈린다.
 * 그래서 망각의 수호대장 attack3(`elemAttr: F`, magic 없음)은 계산상 무속성 물리와 같다.
 * 표기("불속성 물리")는 데이터를 존중해 `skillLabel`에서 그대로 보여준다.
 */
export function skillDamageType(skill: MobSkill): IncomingType {
  if (skill.magic !== 1) return 'physical'
  if (skill.elemAttr && ELEM_TO_TYPE[skill.elemAttr]) return ELEM_TO_TYPE[skill.elemAttr]
  return 'magic'
}

/**
 * 데미지 타입별 스킬 감소 배율 (v1 getReductionMultiplier 대응, 곱연산).
 *  - 파워가드(damageReflectP): touch만, 보스는 절반
 *  - 아킬레스(damageReduce, 전사): 전 타입. 아란 하이 디펜스도 같은 스킬 계열이라 같은 채널
 *  - 콤보 배리어(comboBarrierReduceP, 아란 파티 버프): 전 타입. 아킬레스를 뺀 나머지에 다시 곱한다
 *    (kinoko HitHandler.getComboBarrierReduce — `(damage − achillesReduce) × (1000 − x) / 1000`)
 *  - 엘리먼트/파셜 레지스턴스(allRes / *Res): 속성 타입
 *  - physicalRes: 물리/접촉
 *  - 매직가드(incomingDamageReduceP): 전 타입 (데미지를 MP로 대신 받아 HP 관점 n% 감경)
 *    배틀메이지 블루 오라도 같은 채널 — x만큼 감경 (어드밴스드는 방어력만 더하고 감경은 기본 x 유지)
 * (메소가드는 별도 흡수 — mesoAbsorbRate 참고)
 */
export function reductionMultiplier(type: IncomingType, effects: EffectMap, jobClass: ClassId, isBoss: boolean): number {
  const v = (id: EffectId): number => effects[id] ?? 0
  let m = 1
  if (type === 'touch') {
    const pg = isBoss ? v('damageReflectP') / 2 : v('damageReflectP')
    m *= 1 - pg / 100
  }
  m *= 1 - v('incomingDamageReduceP') / 100 // 매직가드·블루 오라 (전 타입 감경)
  if (jobClass === 'warrior') m *= 1 - v('damageReduce') / 100 // 아킬레스·하이 디펜스
  m *= 1 - v('comboBarrierReduceP') / 100 // 콤보 배리어 (파티 버프라 직업 무관)
  if (ELEM_TYPES.includes(type)) {
    m *= 1 - v('allRes') / 100
    const specific = SPECIFIC_RES[type]
    if (specific) m *= 1 - v(specific) / 100
  }
  if (type === 'touch' || type === 'physical') m *= 1 - v('physicalRes') / 100
  return m
}

/** 메소가드 흡수율 (도적의 damageReduce = 50% 고정 흡수, powerUp 적용 전 기준) */
export function mesoAbsorbRate(effects: EffectMap, jobClass: ClassId): number {
  return jobClass === 'thief' ? (effects.damageReduce ?? 0) / 100 : 0
}

/**
 * 방어 적용 (v1 applyModifiers): 스킬감소 → 파워업 → 메소흡수 차감.
 *   reduced   = max(1, floor(base × 감소배율))
 *   mesoAbs   = floor(reduced × 메소흡수율)   (파워업 적용 전 기준)
 *   afterPUp  = floor(reduced × 파워업배율)
 *   final     = max(1, afterPUp − mesoAbs)
 * 파워업배율: 물리/접촉=파워업 토글, 그 외=매직업 토글 (일반 1.15 / 보스 1.3)
 */
export function applyDefenses(base: IncomingRange, o: {
  type: IncomingType
  effects: EffectMap
  jobClass: ClassId
  isBoss: boolean
  powerUp: boolean
  magicUp: boolean
}): IncomingRange {
  const red = reductionMultiplier(o.type, o.effects, o.jobClass, o.isBoss)
  const reducedMin = Math.max(1, Math.floor(base.min * red))
  const reducedMax = Math.max(1, Math.floor(base.max * red))
  const meso = mesoAbsorbRate(o.effects, o.jobClass)
  const mesoMin = Math.floor(reducedMin * meso)
  const mesoMax = Math.floor(reducedMax * meso)
  const pUpOn = o.type === 'touch' || o.type === 'physical' ? o.powerUp : o.magicUp
  const pMult = pUpOn ? (o.isBoss ? POWER_UP_BOSS : POWER_UP_NORMAL) : 1
  return {
    min: Math.max(1, Math.floor(reducedMin * pMult) - mesoMin),
    max: Math.max(1, Math.floor(reducedMax * pMult) - mesoMax),
  }
}

/** 매직가드 스킬 id (모법사 2001002 · 플레임위자드 12001001) */
export const MAGIC_GUARD_IDS: ReadonlySet<string> = new Set(['2001002', '12001001'])

/**
 * 매직가드가 HP 대신 받아내는 MP 소모량.
 *   mpDamage = floor(damage × x / 100), hpDamage = damage − mpDamage (kinoko HitHandler.getMagicGuardReduce)
 * 같은 채널(incomingDamageReduceP)을 쓰는 블루 오라는 MP를 쓰지 않으므로, 매직가드 몫만 뺀
 * "매직가드가 없었다면 받았을 피격"과 실제 HP 피격의 차이를 MP 소모로 본다 → HP + MP = 원래 피격.
 * 현재 MP가 모자라면 남는 만큼 HP로 넘어가는 처리는 하지 않는다(MP 충분 가정).
 *
 * @param hp  applyDefenses 결과(실제 HP 피격)
 * @param magicGuardP  매직가드 전환율 x (%) — 0이면 null
 */
export function magicGuardMpCost(base: IncomingRange, o: Parameters<typeof applyDefenses>[1], hp: IncomingRange, magicGuardP: number): IncomingRange | null {
  const reduceP = o.effects.incomingDamageReduceP ?? 0
  if (magicGuardP <= 0 || reduceP <= 0) return null // 토글만 켜지고 합산에서 빠진 경우(직업 불일치 등)
  const withoutMg = applyDefenses(base, {
    ...o,
    effects: { ...o.effects, incomingDamageReduceP: reduceP - Math.min(magicGuardP, reduceP) },
  })
  return {
    min: Math.max(0, withoutMg.min - hp.min),
    max: Math.max(0, withoutMg.max - hp.max),
  }
}

const ELEM_LABEL: Record<string, string> = { F: '불', I: '얼음', L: '번개', S: '독', H: '성' }

/** 스킬 표시 라벨 ("번개속성 마법", "불속성 물리", "물리" 등) */
function skillLabel(skill: MobSkill): string {
  if (skill.magic === 1) {
    const e = skill.elemAttr ? ELEM_LABEL[skill.elemAttr] ?? skill.elemAttr : '무'
    return `${e}속성 마법`
  }
  const e = skill.elemAttr ? `${ELEM_LABEL[skill.elemAttr] ?? skill.elemAttr}속성 ` : ''
  return `${e}물리`
}

/** 몬스터 스킬 한 개의 피격 데미지 */
export interface SkillIncoming {
  /** 스킬 키(attack1 등) — render 애니메이션 이름 */
  key: string
  label: string
  isMagic: boolean
  /** 데미지 타입(방어 감소·파워업 적용 기준) */
  type: IncomingType
  /** 방어 적용 전 base 데미지 */
  range: IncomingRange
}

/**
 * 몬스터 스킬별 피격 데미지 목록.
 *  - 마법 스킬(magic===1): 몬스터 MADamage로 마법 피격 계산
 *  - 물리 스킬(PADamage 보유): 스킬 자체 PADamage로 물리 피격 계산
 *  - 그 외(비데미지 스킬): 제외
 */
export function monsterSkillIncoming(p: {
  skills: Record<string, MobSkill>
  monsterMatt: number
  charLevel: number
  monLevel: number
  pdd: number
  stdPdd: number
  mdd: number
  isWarrior: boolean
  isMagician: boolean
  stats: BaseStats
  /** 몬스터 공격력 배율 (위협 등, 기본 1) */
  attackMult?: number
}): SkillIncoming[] {
  const out: SkillIncoming[] = []
  for (const [key, sk] of Object.entries(p.skills)) {
    if (sk.magic === 1) {
      out.push({
        key,
        label: skillLabel(sk),
        isMagic: true,
        type: skillDamageType(sk),
        range: magicIncoming({ monsterMatt: p.monsterMatt, mdd: p.mdd, isMagician: p.isMagician, stats: p.stats, attackMult: p.attackMult }),
      })
    } else if (sk.PADamage) {
      out.push({
        key,
        label: skillLabel(sk),
        isMagic: false,
        type: skillDamageType(sk),
        range: physicalIncoming({
          monsterAtt: sk.PADamage,
          charLevel: p.charLevel,
          monLevel: p.monLevel,
          pdd: p.pdd,
          stdPdd: p.stdPdd,
          isWarrior: p.isWarrior,
          stats: p.stats,
          attackMult: p.attackMult,
        }),
      })
    }
  }
  return out
}
