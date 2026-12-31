/**
 * 스킬 변형(variant) — 스킬북에 없는 '운용 상황'을 별도 스킬 항목으로 파생한다.
 *
 * 바이퍼 스턴 마스터리(5110000)는 **스턴 상태인 적을 때릴 때만** 크리티컬이 터진다.
 * 예전에는 특화 버프를 켜면 모든 스킬이 스턴 상황을 가정했는데, 실제 운용은
 * 더블 어퍼/백스핀 블로우로 기절을 건 뒤 피스트 등으로 때리는 연계라 스킬마다 상황이 다르다.
 * 그래서 공격 스킬마다 '스킬'과 '스킬 (스턴)' 두 항목을 만들고, 스턴 마스터리의 크리는
 * (스턴) 쪽에만 얹는다.
 *
 * 에너지 버스터처럼 **자체 스턴 확률(prop)**을 가진 스킬은 혼자 난사해도 일부 타격이 스턴
 * 상태로 들어간다. 그런 스킬은 기본 항목이 곧 단독 운용이라, 기본 쪽에 자체 스턴 확률을 반영한다
 * (별도 '(단독 운용)' 항목을 두었다가 기본과 뜻이 겹쳐 없앴다).
 *
 * 베놈은 중첩 수가 곧 운용 상황이다. 3중첩까지 쌓이고 1틱 데미지가 중첩 수만큼 늘어나므로
 * 기본 항목을 '베놈 (1중첩)'으로 두고 2·3중첩 항목을 파생한다.
 *
 * 소환수는 1회 공격 데미지라 기본 항목 이름을 '프리져 (1회 공격)'으로 바꾼다.
 * 아크메이지의 역속성 소환수(불독 엘퀴네스=얼음, 썬콜 이프리트=불)는 데몬(파이어 데몬/아이스 데몬)이
 * 몬스터의 속성 정보를 지우고 소환수 속성 약점을 부여한 뒤 소환수로 때리는 것이 주 운용이라,
 * 몬스터 원래 속성과 무관하게 약점(×1.5)을 적용하는 '(1회 공격, 약점 적용)' 항목을 파생한다.
 * 기본 항목은 몬스터 원래 속성 그대로 판정한다(원래 약점이면 약점).
 *
 * 차징 스킬(빅뱅·피어싱·스크류 펀치)은 키다운 시간에 따라 데미지가 ⌊90 × t / T⌋ + 10 %로 오른다
 * (최소 10% ~ 풀차징 100%, docs/nhit-dpm.md §4 "차징 스킬"). 기본 항목을 '(풀차징)'으로 두고
 * '(반차징)'(50%)·'(최소 차징)' 항목을 파생한다. 기본 항목은 예전부터 배율 없이(=100%) 계산해 왔으므로 저장된 선택은
 * 풀차징으로 이어진다.
 *
 * 전이 스킬(체인 라이트닝 · 에너지 오브)은 맞은 적 주위로 데미지가 옮겨 가며, 한 번 옮겨 갈 때마다 ×0.7이 된다
 * (100% → 70% → 49% …, 인게임 규칙). 기본 항목은 첫 대상(100%)이고 1전이 '(70%)'·2전이 '(49%)' 항목을 파생한다.
 *
 * 캡틴의 파이어 버너 · 쿨링 이펙트는 장전한 투사체에 따라 데미지가 달라진다. 맞는 캡슐(블레이즈 2331xxx /
 * 글레이즈 2332xxx)이면 그대로, 일반 불릿이면 기본 데미지가 ×0.5다 (mnwvs077 CalcDamage.cpp PDamage 건 분기).
 * 캡슐은 불릿 자리에 대신 들어가 1개씩 소모되고(불릿은 따로 소모되지 않는다), 공격력은 캡슐 것(16)이 붙는다.
 * N방컷을 볼 때마다 불릿과 캡슐을 갈아끼우지 않도록 기본 항목을 '(캡슐)'로 두고 '(불릿)' 항목을 파생한다.
 * '(캡슐)'은 그 캡슐을 장전했다고 가정한다 — 장착 불릿은 무시하고, 불릿이 비어 있어도 계산한다.
 * 기본 id가 캡슐인 이유: 실제 운용이 캡슐이라 저장된 선택이 그쪽으로 이어지는 편이 자연스럽다.
 *
 * 배틀메이지 피니쉬 어택은 블로우 계열 연타 뒤에만 쓸 수 있고, 앞선 블로우가 강할수록 기본 공격력(mad)이 커진다.
 * 그래서 '트리플 블로우 + 피니쉬 어택'처럼 블로우와 묶은 연계 항목 넷으로 바꾼다
 * (1회 시전 = 블로우 전 타수 + 피니쉬 어택 1타). 기본 id는 트리플 연계(스킬북 표기 70)이고
 * 쿼드·데스·피니쉬 블로우 연계를 파생한다. 계수는 메랜 실측(2026-12-14, docs/nhit-dpm.md §4 피니쉬 어택)이다.
 * 피니쉬 어택은 사거리가 길어 블로우가 닿지 않은 다음 대상에 먼저 맞기도 한다. 그 1타만 따로(주로 추가 스킬로) 넣도록
 * '피니쉬 어택(트리플 블로우)' 같은 단독 항목 넷도 파생한다. 괄호 안은 앞서 쓴 블로우이고 블로우 데미지는 들어가지 않는다.
 *
 * 기본 공격은 스킬북에 없어 합성 스킬(id 1, 물리 100% 1타)로 만들고 모든 직업 목록 맨 앞에 둔다.
 * 아란은 공격 키를 이어 누르면 기본 공격 → 더블 스윙 → 트리플 스윙 순서로 나가므로,
 * '기본 공격 + 더블 스윙'(id 2) · '기본 공격 + 더블 스윙 + 트리플 스윙'(id 3) 연계 항목도 둔다.
 * 스윙 단독 항목은 그대로 남긴다. 이 셋은 오프셋 변형이 아니라 독립된 합성 id다.
 *
 * 변형은 겹칠 수 있다 — 바이퍼 스크류 펀치는 '(최소 차징) (스턴)'처럼 차징 변형 위에 스턴 변형이 얹힌다.
 * 이때 id에는 두 오프셋이 모두 더해지고, baseSkillId()는 큰 오프셋부터 차례로 벗겨낸다.
 *
 * 변형 스킬 id = 기본 id + 오프셋. 아이콘(`/skill-icons/<id>.png`)·모션 규칙(SKILL_MOTION)·
 * 공속표(SKILL_APM)는 전부 **기본 id로** 조회해야 하므로 소비처에서 baseSkillId()로 되돌린다.
 * 오프셋은 실제 스킬 id(최대 8자리, 3천만대)와 겹치지 않도록 9자리를 쓴다.
 * variantKindOf가 "오프셋보다 크면 그 변형"으로 판정하므로 오프셋끼리 1억 이상 떨어뜨린다.
 * 8억대는 없앤 변형 id(RETIRED_SKILL_IDS)가 쓰던 자리라 새 오프셋으로 쓰지 않는다.
 * 오프셋은 1억의 배수로 둔다 — isSummonSkill 등이 `id % 1억`으로 기본 id를 되돌린다.
 */

import type { JobId } from '../../domain/jobs'
import type { MotionRule } from '../../domain/skillCombat'
import { aranBasicMaxTargets } from '../../domain/targetShare'
import type { IJobSkill } from './types'
import { HEAL_SKILL_ID, attackSkillsForJob, findSkillById, isSummonSkill, skillsForJob, skillNum, skillPropsAtLevel } from './index'

/** 스턴 마스터리 skill id — 이 스킬을 가진 직업만 (스턴) 변형을 만든다 */
export const STUN_MASTERY_ID = 5110000

/**
 * 변형 종류: 스턴 상태 가정 / 베놈 2·3중첩 / 소환수 약점 적용(데몬 연계) / 차징 스킬 반·최소 차징 / 전이 1·2회 /
 * 캡슐 대신 불릿 / 피니쉬 어택 앞 블로우(쿼드·데스·피니쉬) / 앞 블로우별 피니쉬 어택 단독(1타만)
 */
export type SkillVariantKind =
  | 'stun' | 'venom2' | 'venom3' | 'weak' | 'halfCharge' | 'minCharge' | 'transfer1' | 'transfer2' | 'bullet'
  | 'afterQuad' | 'afterDeath' | 'afterFinish'
  | 'soloTriple' | 'soloQuad' | 'soloDeath' | 'soloFinish'

/**
 * 변형별 id 오프셋 (실제 스킬 id와 겹치지 않는 9자리).
 * 겹치는 조합(halfCharge + stun = 13억대, minCharge + stun = 12억대)도 int32 안에 들고, 없앤 8억대와도 겹치지 않는다.
 *
 * bullet은 1~9억 자리가 다 차서 20억을 쓴다. 스턴 겹침 조합(실제 최대 13억대)보다 커야 variantKindOf가
 * 그 조합을 bullet으로 오판하지 않는다. 대신 다른 변형과 겹치면 int32를 넘으므로 겹치지 않는 스킬에만 쓴다
 * (캡틴은 스턴 마스터리가 없어 겹칠 일이 없다).
 * 피니쉬 어택 블로우 변형(17·18·19억)도 같은 이유로 스턴 겹침 조합보다 크고 bullet보다 작은 자리를 쓴다.
 * 피니쉬 어택 단독 변형은 남은 자리인 14·15·16·21억을 쓴다(21억 + 3천만대도 int32 안).
 * 배틀메이지에는 다른 변형이 없어 겹칠 일이 없다.
 * 14~16억은 stun + weak/venom2/venom3 자리이기도 하다 — 바이퍼에 소환수 약점·베놈이 없어 비어 있을 뿐이니
 * 그런 조합을 새로 만들면 안 된다.
 */
const VARIANT_OFFSET: Record<SkillVariantKind, number> = {
  soloFinish: 2_100_000_000,
  bullet: 2_000_000_000,
  afterFinish: 1_900_000_000,
  afterDeath: 1_800_000_000,
  afterQuad: 1_700_000_000,
  soloDeath: 1_600_000_000,
  soloQuad: 1_500_000_000,
  soloTriple: 1_400_000_000,
  stun: 900_000_000,
  venom2: 600_000_000,
  venom3: 700_000_000,
  weak: 500_000_000,
  halfCharge: 400_000_000,
  minCharge: 300_000_000,
  transfer2: 200_000_000,
  transfer1: 100_000_000,
}

/** 변형별 이름 접미사 */
const VARIANT_SUFFIX: Record<SkillVariantKind, string> = {
  stun: '(스턴)',
  venom2: '(2중첩)',
  venom3: '(3중첩, 최대)',
  weak: '(1회 공격, 약점 적용)',
  halfCharge: '(반차징)',
  minCharge: '(최소 차징)',
  transfer1: '(70%)',
  transfer2: '(49%)',
  bullet: '(불릿)',
  // 피니쉬 어택 연계는 접미사 대신 '블로우 + 피니쉬 어택' 이름을 따로 짓는다 (expandFinishAttack)
  afterQuad: '(쿼드 블로우 연계)',
  afterDeath: '(데스 블로우 연계)',
  afterFinish: '(피니쉬 블로우 연계)',
  // 단독 항목은 '피니쉬 어택(트리플 블로우)'처럼 블로우 이름을 스킬북에서 읽어 붙인다 (makeFinishAttackSolo)
  soloTriple: '(트리플 블로우)',
  soloQuad: '(쿼드 블로우)',
  soloDeath: '(데스 블로우)',
  soloFinish: '(피니쉬 블로우)',
}

/**
 * 자체 스턴 확률(levelProperties.prop)을 가진 공격 스킬 — 기본 항목에 그 확률이 반영된다.
 * 에너지 버스터의 prop은 상류 스킬북에 없어 인게임 값으로 보강했다
 * (scripts/skillbookUpstreamDiff.mjs의 EXPECTED_DIVERGENCE 참고).
 *
 * 주의: 100% 스턴이라 prop이 없는 스킬(더블 어퍼·백스핀 블로우)은 여기 넣지 않는다.
 * 그 스킬들은 (스턴) 항목으로 고르면 된다.
 */
const SELF_STUN_SKILLS: ReadonlySet<number> = new Set([5111002])

/**
 * 없앤 변형 id → 대신 고를 id. 저장된 선택이 조용히 사라지지 않게 읽을 때만 갈아끼운다.
 *  - 805111002 '에너지 버스터 (단독 운용)': 기본 항목과 뜻이 같아져 제거(2026-09-12).
 *    기본 항목이 자체 스턴 확률을 반영하므로 5111002로 되돌린다.
 */
const RETIRED_SKILL_IDS: ReadonlyMap<number, number> = new Map([[805111002, 5111002]])

/** 변형 스킬 id */
export function variantSkillId(baseId: number, kind: SkillVariantKind): number {
  return baseId + VARIANT_OFFSET[kind]
}

/** 오프셋 큰 것부터 — id 하나가 여러 오프셋보다 클 수 있어 큰 쪽이 먼저 걸려야 한다 */
const VARIANT_KINDS = (Object.keys(VARIANT_OFFSET) as SkillVariantKind[]).sort(
  (a, b) => VARIANT_OFFSET[b] - VARIANT_OFFSET[a],
)

/** 가장 바깥(오프셋이 가장 큰) 변형 종류 (기본 스킬이면 null) */
export function variantKindOf(skillId: number): SkillVariantKind | null {
  return VARIANT_KINDS.find((k) => skillId > VARIANT_OFFSET[k]) ?? null
}

/** 겹친 변형까지 전부 — 큰 오프셋부터 벗겨낸 순서 (기본 스킬이면 빈 배열) */
export function variantKindsOf(skillId: number): SkillVariantKind[] {
  const kinds: SkillVariantKind[] = []
  let id = skillId
  for (let kind = variantKindOf(id); kind; kind = variantKindOf(id)) {
    kinds.push(kind)
    id -= VARIANT_OFFSET[kind]
  }
  return kinds
}

/** 변형 id → 원래 스킬 id (기본 스킬이면 그대로, 겹친 변형도 끝까지 되돌린다) */
export function baseSkillId(skillId: number): number {
  return variantKindsOf(skillId).reduce((id, k) => id - VARIANT_OFFSET[k], skillId)
}

/** 저장된 스킬 선택을 현재 목록에 있는 id로 보정 (없앤 변형 대응) */
export function migrateSkillId(skillId: number): number {
  return RETIRED_SKILL_IDS.get(skillId) ?? skillId
}

/** 베놈(나로·섀도어·나워) — 데미지 계산에서는 중독 1틱으로 다룬다 (docs/nhit-dpm.md §4 베놈) */
export const VENOM_SKILLS: ReadonlySet<number> = new Set([4120005, 4220005, 14110004])

/** 베놈 기본 항목의 표시 이름. id는 그대로라 저장된 선택은 1중첩으로 이어진다 */
const VENOM_BASE_NAME = '베놈 (1중첩)'

/** 스킬의 베놈 중첩 수 — 베놈 기본 항목과 베놈이 아닌 스킬은 1 */
export function venomStacks(skillId: number): number {
  const kind = variantKindOf(skillId)
  return kind === 'venom3' ? 3 : kind === 'venom2' ? 2 : 1
}

/** 베놈이면 1~3중첩 항목으로 펼친다. 베놈이 아니면 그대로 */
function expandVenom(skill: IJobSkill): IJobSkill[] {
  if (!VENOM_SKILLS.has(skill.id)) return [skill]
  const base = { ...skill, description: { ...skill.description, id: skill.id, name: VENOM_BASE_NAME } }
  return [base, makeVariant(skill, 'venom2'), makeVariant(skill, 'venom3')]
}

/**
 * 데몬으로 약점을 부여할 수 있는 역속성 소환수 → 그 데몬 스킬 id.
 *  - 엘퀴네스(불독, 얼음) ← 파이어 데몬 2121003
 *  - 이프리트(썬콜, 불)   ← 아이스 데몬 2221003
 * 플레임위자드 이프리트는 데몬이 없어 기본 항목만 둔다.
 */
export const DEMON_WEAK_SUMMONS: ReadonlyMap<number, number> = new Map([
  [2121005, 2121003],
  [2221005, 2221003],
])

/** 소환수 1회 공격 이름 접미사 */
const SUMMON_BASE_SUFFIX = '(1회 공격)'

/** 소환수면 '(1회 공격)' 항목으로 바꾸고, 역속성 소환수는 약점 적용 항목을 덧붙인다 */
function expandSummon(skill: IJobSkill): IJobSkill[] {
  if (!isSummonSkill(skill)) return [skill]
  const name = skill.description?.name ?? String(skill.id)
  const base = { ...skill, description: { ...skill.description, id: skill.id, name: `${name} ${SUMMON_BASE_SUFFIX}` } }
  return DEMON_WEAK_SUMMONS.has(skill.id) ? [base, makeVariant(skill, 'weak')] : [base]
}

/** 몬스터 원래 속성과 무관하게 약점으로 판정하는 항목인지 (데몬 연계 소환수) */
export function forcesWeakness(skillId: number): boolean {
  return variantKindOf(skillId) === 'weak'
}

/**
 * 차징(키다운) 스킬 — 빅뱅(FP·IL·클레릭) · 피어싱 · 스크류 펀치(바이퍼 · 썬브레이커).
 * 풀차징 시간 T는 버전마다 다르지만(v77 빅뱅·피어싱 2000ms, v95 1000/900ms) 최소 10% · 풀차징 100%는 같다
 * (mnwvs077 CalcDamage.cpp · Rebirth95 · Edelstein 공통).
 */
export const CHARGE_SKILLS: ReadonlySet<number> = new Set([2121001, 2221001, 2321001, 3221001, 5101004, 15101003])

/** 최소 차징 데미지 배율 — ⌊90 × t / T⌋ + 10 %에서 t → 0 */
export const MIN_CHARGE_MULT = 0.1

/** 반차징 데미지 배율 — 최소(10%)와 풀차징(100%) 사이의 대표값 50% (⌊90 × t / T⌋ = 40, t ≈ 0.45T) */
export const HALF_CHARGE_MULT = 0.5

const FULL_CHARGE_SUFFIX = '(풀차징)'

/** 차징 스킬이면 '(풀차징)' 기본 항목 + '(반차징)' + '(최소 차징)' 항목으로 펼친다 */
function expandCharge(skill: IJobSkill): IJobSkill[] {
  if (!CHARGE_SKILLS.has(skill.id)) return [skill]
  const name = skill.description?.name ?? String(skill.id)
  const base = { ...skill, description: { ...skill.description, id: skill.id, name: `${name} ${FULL_CHARGE_SUFFIX}` } }
  return [base, makeVariant(skill, 'halfCharge'), makeVariant(skill, 'minCharge')]
}

/** 차징 배율 — 최소 차징 0.1 · 반차징 0.5 · 그 외(풀차징 포함) 1 */
export function chargeMultOf(skillId: number): number {
  const kinds = variantKindsOf(skillId)
  if (kinds.includes('minCharge')) return MIN_CHARGE_MULT
  if (kinds.includes('halfCharge')) return HALF_CHARGE_MULT
  return 1
}

/** 전이 스킬 — 체인 라이트닝(썬콜) · 에너지 오브(바이퍼) */
export const TRANSFER_SKILLS: ReadonlySet<number> = new Set([2221006, 5121002])

/** 전이 1회당 데미지 배율 (100% → 70% → 49%) */
export const TRANSFER_DECAY = 0.7

/** 전이 스킬이면 기본(첫 대상) + '(70%)'(1전이) + '(49%)'(2전이) 항목으로 펼친다 */
function expandTransfer(skill: IJobSkill): IJobSkill[] {
  if (!TRANSFER_SKILLS.has(skill.id)) return [skill]
  return [skill, makeVariant(skill, 'transfer1'), makeVariant(skill, 'transfer2')]
}

/** 전이 배율 — 1전이 0.7 · 2전이 0.49 · 그 외 1 */
export function transferMultOf(skillId: number): number {
  const kinds = variantKindsOf(skillId)
  if (kinds.includes('transfer2')) return TRANSFER_DECAY ** 2
  if (kinds.includes('transfer1')) return TRANSFER_DECAY
  return 1
}

/** 캡슐을 쓰는 스킬 → 맞는 캡슐 id. 파이어 버너 ← 블레이즈 캡슐 · 쿨링 이펙트 ← 글레이즈 캡슐 */
export const CAPSULE_SKILLS: ReadonlyMap<number, number> = new Map([
  [5211004, 2331000],
  [5211005, 2332000],
])

/** 캡슐 공격력 — 블레이즈 · 글레이즈 둘 다 incPAD 16 (maplestory.io GMS 62) */
export const CAPSULE_PAD = 16

/** 캡슐 없이 일반 불릿으로 쏠 때의 기본 데미지 배율 (mnwvs077 `calc *= 0.5`, 방어 차감 전) */
export const BULLET_ONLY_MULT = 0.5

/** 속성강화(캡틴 5220001) — 파이어 버너 · 쿨링 이펙트의 스킬 데미지%에 `damage`를 더한다 (mnwvs077 CalcDamage.cpp) */
export const ELEMENTAL_BOOST_ID = 5220001

const CAPSULE_SUFFIX = '(캡슐)'

/** 캡슐 스킬이면 '(불릿)' + '(캡슐)' 기본 항목으로 펼친다 */
function expandCapsule(skill: IJobSkill): IJobSkill[] {
  if (!CAPSULE_SKILLS.has(skill.id)) return [skill]
  const name = skill.description?.name ?? String(skill.id)
  const base = { ...skill, description: { ...skill.description, id: skill.id, name: `${name} ${CAPSULE_SUFFIX}` } }
  return [makeVariant(skill, 'bullet'), base]
}

/** 캡슐을 장전한 항목인지 — 캡슐 스킬의 기본 항목만 true ('(불릿)'·캡슐 스킬이 아니면 false) */
export function usesCapsule(skillId: number): boolean {
  return CAPSULE_SKILLS.has(skillId)
}

/** 캡슐 스킬을 일반 불릿으로 쏘는 항목의 배율 — '(불릿)'이면 0.5, 그 외 1 */
export function bulletOnlyMultOf(skillId: number): number {
  return variantKindsOf(skillId).includes('bullet') ? BULLET_ONLY_MULT : 1
}

/** 피니쉬 어택 (배틀메이지 1차) */
export const FINISH_ATTACK_ID = 32001001

/** 블로우 → 피니쉬 어택 연계 종류 (기본 id = 트리플 블로우 연계) */
export type FinishAttackCombo = 'afterTriple' | 'afterQuad' | 'afterDeath' | 'afterFinish'

/**
 * 연계별 앞 블로우와 피니쉬 어택 10레벨(마스터)의 기본 공격력 — 메랜 실측(docs/nhit-dpm.md §4 피니쉬 어택).
 * 트리플 블로우 뒤는 스킬북 표기(mad 70) 그대로다.
 */
export const FINISH_ATTACK_COMBOS: Readonly<Record<FinishAttackCombo, { blowId: number; mad: number }>> = {
  afterTriple: { blowId: 32001000, mad: 70 },
  afterQuad: { blowId: 32101000, mad: 120 },
  afterDeath: { blowId: 32111002, mad: 230 },
  afterFinish: { blowId: 32121002, mad: 490 },
}

/** 앞 블로우별 피니쉬 어택 단독 항목(1타만)의 변형 종류 */
const FINISH_ATTACK_SOLO: Readonly<Record<FinishAttackCombo, SkillVariantKind>> = {
  afterTriple: 'soloTriple',
  afterQuad: 'soloQuad',
  afterDeath: 'soloDeath',
  afterFinish: 'soloFinish',
}

/** 피니쉬 어택 단독 항목 — '피니쉬 어택(트리플 블로우)' 등. 블로우 데미지 없이 피니쉬 어택 1타만 계산한다 */
function makeFinishAttackSolo(skill: IJobSkill, combo: FinishAttackCombo): IJobSkill {
  const id = variantSkillId(skill.id, FINISH_ATTACK_SOLO[combo])
  const faName = skill.description?.name ?? String(skill.id)
  const blowName = findSkillById(FINISH_ATTACK_COMBOS[combo].blowId)?.description?.name ?? ''
  return { ...skill, id, description: { ...skill.description, id, name: `${faName}(${blowName})` } }
}

/**
 * 피니쉬 어택이면 블로우 연계 항목 넷으로 바꾼다 — '트리플 블로우 + 피니쉬 어택' 등.
 * 1회 시전 = 블로우 전 타수 + 피니쉬 어택 1타. 피니쉬 어택 1타만 넣는 단독 항목은 makeFinishAttackSolo가 만든다.
 * 기본 id(32001001)가 트리플 연계라 예전에 저장된 피니쉬 어택 선택은 여기로 이어진다.
 */
function expandFinishAttack(skill: IJobSkill): IJobSkill[] {
  if (skill.id !== FINISH_ATTACK_ID) return [skill]
  const faName = skill.description?.name ?? String(skill.id)
  return (Object.keys(FINISH_ATTACK_COMBOS) as FinishAttackCombo[]).map((combo) => {
    const id = combo === 'afterTriple' ? skill.id : variantSkillId(skill.id, combo)
    const blowName = findSkillById(FINISH_ATTACK_COMBOS[combo].blowId)?.description?.name ?? ''
    return { ...skill, id, description: { ...skill.description, id, name: `${blowName} + ${faName}` } }
  })
}

/**
 * 피니쉬 어택을 연계 항목으로 바꾸고 블로우와 한 덩어리로 모은다 —
 * 트리플 블로우, 트리플 블로우 + 피니쉬 어택, 피니쉬 어택(트리플 블로우), 쿼드 블로우, … 피니쉬 어택(피니쉬 블로우).
 * 스킬북 순서대로면 다크 체인·다크 라이트닝이 블로우 사이에 끼므로, 덩어리를 첫 블로우(또는 피니쉬 어택) 자리에 둔다.
 */
function placeFinishAttackCombos(skills: IJobSkill[]): IJobSkill[] {
  const fa = skills.find((s) => s.id === FINISH_ATTACK_ID)
  if (!fa) return skills
  const combos = expandFinishAttack(fa)
  const blowIds = new Set(Object.values(FINISH_ATTACK_COMBOS).map((c) => c.blowId))
  const block = combos.flatMap((combo) => {
    const kind = finishAttackComboOf(combo.id) ?? 'afterTriple'
    const blow = skills.find((s) => s.id === FINISH_ATTACK_COMBOS[kind].blowId)
    const solo = makeFinishAttackSolo(fa, kind)
    return blow ? [blow, combo, solo] : [combo, solo]
  })
  const isMoved = (s: IJobSkill) => s.id === FINISH_ATTACK_ID || blowIds.has(s.id)
  const at = skills.findIndex(isMoved)
  const rest = skills.filter((s) => !isMoved(s))
  const insertAt = skills.slice(0, at).filter((s) => !isMoved(s)).length
  return [...rest.slice(0, insertAt), ...block, ...rest.slice(insertAt)]
}

/** 피니쉬 어택 단독 항목이면 앞 블로우에 해당하는 연계 종류, 아니면 null */
export function finishAttackSoloOf(skillId: number): FinishAttackCombo | null {
  if (baseSkillId(skillId) !== FINISH_ATTACK_ID) return null
  const kind = variantKindOf(skillId)
  return (Object.keys(FINISH_ATTACK_SOLO) as FinishAttackCombo[]).find((c) => FINISH_ATTACK_SOLO[c] === kind) ?? null
}

/** 블로우 연계 항목이면 그 연계 종류, 아니면 null (블로우를 같이 치지 않는 단독 항목도 null) */
export function finishAttackComboOf(skillId: number): FinishAttackCombo | null {
  if (baseSkillId(skillId) !== FINISH_ATTACK_ID || finishAttackSoloOf(skillId)) return null
  const kind = variantKindOf(skillId)
  return kind === 'afterQuad' || kind === 'afterDeath' || kind === 'afterFinish' ? kind : 'afterTriple'
}

/**
 * 기본 공격력이 앞 블로우의 레벨을 따르는 연계 — 지금은 피니쉬 블로우 뒤만 실측됐다(docs/nhit-dpm.md §4 피니쉬 어택).
 * 블로우 mad 1당 피니쉬 어택 기본 공격력 10: 피니쉬 블로우 2/13/20/30레벨(mad 41/48/52/60) → 300/370/410/490.
 * 트리플·쿼드·데스 블로우 뒤는 블로우 레벨별 실측이 없어 마스터 기준값으로 고정해 둔다.
 */
const BLOW_LEVEL_SCALED: ReadonlySet<FinishAttackCombo> = new Set<FinishAttackCombo>(['afterFinish'])
const FA_PER_BLOW_MAD = 10

/**
 * 블로우 레벨이 피니쉬 어택 기본 공격력에 영향을 주는 항목이면 그 블로우 id, 아니면 null.
 * 연계 항목은 블로우 데미지 때문에 원래 블로우 레벨을 받으므로, 단독 항목의 레벨 입력칸을 띄울지 정하는 데 쓴다.
 */
export function finishAttackLevelBlowOf(skillId: number): number | null {
  const combo = finishAttackComboOf(skillId) ?? finishAttackSoloOf(skillId)
  return combo && BLOW_LEVEL_SCALED.has(combo) ? FINISH_ATTACK_COMBOS[combo].blowId : null
}

/**
 * 피니쉬 어택(연계·단독 항목)의 기본 공격력 — 스킬북 레벨값(levelMad)을 앞 블로우에 맞게 바꾼다. 다른 스킬이면 그대로.
 * blowLevel: 앞 블로우 레벨(null = 마스터). 피니쉬 블로우 뒤는 블로우 mad가 마스터보다 1 낮을 때마다 10씩 줄어든다.
 * 피니쉬 어택 자체 레벨은 실측이 10레벨(mad 70)뿐이라 하위 레벨은 같은 비율로 줄인다고 가정한다(미검증, 정수로 반올림).
 */
export function finishAttackSpellAtk(skillId: number, levelMad: number, blowLevel: number | null = null): number {
  const combo = finishAttackComboOf(skillId) ?? finishAttackSoloOf(skillId)
  if (!combo) return levelMad
  const { blowId, mad } = FINISH_ATTACK_COMBOS[combo]
  let base = mad
  const blow = blowLevel != null && BLOW_LEVEL_SCALED.has(combo) ? findSkillById(blowId) : undefined
  if (blow) {
    const lv = Math.max(1, Math.min(blow.masterLevel, blowLevel!))
    const blowMad = (level: number) => skillNum(skillPropsAtLevel(blow, level), 'mad')
    base -= FA_PER_BLOW_MAD * (blowMad(blow.masterLevel) - blowMad(lv))
  }
  return Math.round((levelMad * base) / FINISH_ATTACK_COMBOS.afterTriple.mad)
}

/**
 * 기본 공격의 합성 id. 실제 스킬 id(1000 이상)와 겹치지 않고, 스킬 선택에서 '없음'으로 읽히는 0은 피한다.
 * 스킬북 순서(id 오름차순)를 가정하는 곳(nhitSkillsForJob)이 있어 가장 작은 값을 쓴다.
 */
export const BASIC_ATTACK_ID = 1

/** 기본 공격 — 무기 일반 모션, 데미지 100%, 1타. 럭키세븐 예외식이 아니라 일반 스공·숙련도를 쓴다 */
export const BASIC_ATTACK_SKILL: IJobSkill = {
  id: BASIC_ATTACK_ID,
  masterLevel: 1,
  weapons: [],
  description: { id: BASIC_ATTACK_ID, name: '기본 공격' },
  levelProperties: [{ hs: 'h1', damage: '100' }],
}

/** 직업별 기본 공격 모션 — 아란은 찌르기 없이 베기만 나간다(메랜 확인). 그 외는 무기 일반 모션(undefined) */
export function basicAttackMotion(jobId: JobId): MotionRule | undefined {
  return jobId === 'aran' ? { kind: 'swing' } : undefined
}

/** 아란 스윙 연계 — 기본 공격 뒤에 이어지는 스킬. main이 마지막 타(항목 레벨), sub는 그 앞(선행 조건이라 마스터 고정) */
export interface SwingCombo {
  mainId: number
  subId: number | null
}

/** 연계 항목 id → 구성. 기본 공격 → (sub) → main 순서로 한 번씩 친다 */
export const SWING_COMBOS: ReadonlyMap<number, SwingCombo> = new Map([
  [2, { mainId: 21000002, subId: null }], // 기본 공격 + 더블 스윙
  [3, { mainId: 21100001, subId: 21000002 }], // 기본 공격 + 더블 스윙 + 트리플 스윙
])

/** 아란 스윙 연계 항목 목록 (구성 스킬이 없는 직업이면 빈 배열) */
function swingComboSkills(skills: IJobSkill[]): IJobSkill[] {
  return [...SWING_COMBOS].flatMap(([id, { mainId, subId }]) => {
    const main = skills.find((s) => s.id === mainId)
    const sub = subId != null ? skills.find((s) => s.id === subId) : undefined
    if (!main || (subId != null && !sub)) return []
    const name = [BASIC_ATTACK_SKILL, sub, main].flatMap((s) => (s ? [s.description?.name ?? String(s.id)] : [])).join(' + ')
    return [{ ...main, id, description: { ...main.description, id, name } }]
  })
}

/** 스윙 연계 항목이면 마지막 타 스킬 id, 아니면 baseSkillId — 아이콘·스윙 강화 조회용 */
export function mainSkillId(skillId: number): number {
  return SWING_COMBOS.get(skillId)?.mainId ?? baseSkillId(skillId)
}

/**
 * 맞은 대상 수만큼 데미지가 분산되는 아란 스킬 (docs/nhit-dpm.md §4 아란 다수 타겟 분산).
 * 기본 공격도 분산되지만 모든 직업이 같은 id를 쓰므로 aranShareMaxTargets에서 직업으로 가른다.
 * 콤보 스매쉬·콤보 펜릴·콤보 템페스트는 대상이 여럿이어도 분산되지 않는다.
 */
export const ARAN_SHARE_SKILLS: ReadonlySet<number> = new Set([
  21000002, 21100001, // 더블 스윙·트리플 스윙 (풀/오버 스윙으로 강화돼도 같은 id)
  21100002, 21110003, 21120005, // 파이널 차지·파이널 토스·파이널 블로우
  21110006, // 롤링 스핀
])

/**
 * 분산이 적용되는 공격의 최대 대상 수. 분산이 없는 공격이면 null.
 * 스윙 연계 id는 받지 않는다 — 구성 공격마다 따로 조회한다.
 */
export function aranShareMaxTargets(jobId: JobId, skillId: number, skillLevel: number, charLevel: number): number | null {
  if (jobId !== 'aran') return null
  const id = baseSkillId(skillId)
  if (id === BASIC_ATTACK_ID) return aranBasicMaxTargets(charLevel)
  const skill = ARAN_SHARE_SKILLS.has(id) ? findSkillById(id) : undefined
  return skill ? skillNum(skillPropsAtLevel(skill, skillLevel), 'mobCount') || 1 : null
}

/** 쌓인 콤보 카운트를 소모해 발동하는 아란 스킬 → 소모량 (스킬북 desc의 '콤보 카운트가 N 이상'). 안내 문구용 */
export const COMBO_COST_SKILLS: ReadonlyMap<number, number> = new Map([
  [21100004, 30], // 콤보 스매쉬
  [21110004, 100], // 콤보 펜릴
  [21120006, 200], // 콤보 템페스트
])

/** 다수 타겟 분산을 받는 항목인지 (스윙 연계 포함) — 대상 수 입력칸 표시용 */
export function hasTargetShare(jobId: JobId, skillId: number): boolean {
  return aranShareMaxTargets(jobId, mainSkillId(skillId), 1, 1) != null
}

/** 기본 스킬 → 변형 스킬 (id와 표시 이름만 바꾼 사본) */
function makeVariant(skill: IJobSkill, kind: SkillVariantKind): IJobSkill {
  const id = variantSkillId(skill.id, kind)
  const name = skill.description?.name ?? String(skill.id)
  return {
    ...skill,
    id,
    description: { ...skill.description, id, name: `${name} ${VARIANT_SUFFIX[kind]}` },
  }
}

/** 해당 직업이 스턴 마스터리를 갖는지 (= 스턴 변형을 만들 직업인지) */
export function hasStunMastery(jobId: JobId): boolean {
  return skillsForJob(jobId).some((s) => s.id === STUN_MASTERY_ID)
}

/** 데미지 계산용 스킬 목록 — 기본 공격 + (아란 스윙 연계) + 공격 스킬 + 변형 */
export function damageSkillsForJob(jobId: JobId): IJobSkill[] {
  let skills = attackSkillsForJob(jobId).flatMap(expandVenom).flatMap(expandSummon).flatMap(expandCharge).flatMap(expandTransfer).flatMap(expandCapsule)
  skills = placeFinishAttackCombos(skills)
  skills = [BASIC_ATTACK_SKILL, ...swingComboSkills(skills), ...skills]
  if (!hasStunMastery(jobId)) return skills
  return skills.flatMap((s) => [s, makeVariant(s, 'stun')])
}

/**
 * 데미지 계산 패널의 메인 스킬 목록 — 데미지 스킬 + 힐(회복량만 계산).
 * 힐은 데미지가 없어 추가스킬 후보(damageSkillsForJob)에는 넣지 않는다.
 */
export function nhitSkillsForJob(jobId: JobId): IJobSkill[] {
  const skills = damageSkillsForJob(jobId)
  const heal = skillsForJob(jobId).find((s) => s.id === HEAL_SKILL_ID)
  if (!heal) return skills
  // 스킬북 순서를 지키도록 힐보다 뒤 스킬 앞에 끼운다
  const at = skills.findIndex((s) => baseSkillId(s.id) > HEAL_SKILL_ID)
  return at < 0 ? [...skills, heal] : [...skills.slice(0, at), heal, ...skills.slice(at)]
}

/**
 * 스턴 마스터리가 걸리는 타격 비율 (0~1).
 *
 *  - (스턴) 변형          1 — 더블 어퍼/백스핀 블로우 등으로 기절을 걸어 둔 상태
 *  - 자체 스턴 확률 보유   prop/100 — 혼자 난사할 때 스턴 상태로 들어가는 몫
 *  - 그 외 기본 스킬      0 — 스턴 상태가 아니라고 본다
 *
 * 자체 스턴 확률의 근거: 한 타가 prop% 확률로 스턴을 걸면 **다음 타**가 스턴 상태에서 들어간다.
 * 스턴 지속시간이 스킬북에 없어 "한 타 동안 유지"로 두면 정상상태 스턴 비율이 그대로 prop이 된다.
 * (지속시간이 공격 간격보다 길면 실제 비율은 이보다 높아지므로 보수적인 값이다.)
 */
export function stunHitRatio(skillId: number, level: number): number {
  if (variantKindOf(skillId) === 'stun') return 1
  const base = baseSkillId(skillId)
  if (!SELF_STUN_SKILLS.has(base)) return 0
  const skill = findSkillById(base)
  if (!skill) return 0
  return Math.max(0, Math.min(1, skillNum(skillPropsAtLevel(skill, level), 'prop') / 100))
}
