import { useState } from 'react'
import type { SyntheticEvent } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Divider from '@mui/material/Divider'
import Select from '@mui/material/Select'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Slider from '@mui/material/Slider'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import CollapsiblePanel from '../common/CollapsiblePanel'
import EditBadge from '../common/EditBadge'
import { useBuildStore, DEFAULT_CHARGE } from '../../store/buildStore'
import { useNhitStore } from '../../store/nhitStore'
import { useInventoryStore } from '../../store/inventoryStore'
import { useMonsterStore } from '../../store/monsterStore'
import { aggregateBuild, equippedWeaponType, missingRequiredSecondary } from '../../store/aggregate'
import { useActiveEquippedBuilts } from '../../store/activation'
import { useBuffEffects, useConditionalBuffEffects } from '../../store/useBuffEffects'
import {
  totalAttack, totalMagic, masteryRatio, magicAmpMultiplier, levelPenalty, calcLuckyBase, calcVenom,
  calcSummon, calcMagicSummon,
} from '../../domain/attackPower'
import type { DamageRange } from '../../domain/attackPower'
import { healRecovery, healTargetMult, HEAL_TARGETS_MIN, HEAL_TARGETS_MAX } from '../../domain/heal'
import { targetShareMult, SHARE_TARGETS_MIN, SHARE_TARGETS_MAX } from '../../domain/targetShare'
import { JOBS, basicAttackStats } from '../../domain/jobs'
import { getMonster } from '../../data/mobs'
import { effectivePDDamage, elementReaction, formatElements, PHYSICAL_ELEMENT } from '../../domain/monster'
import type { ElementReaction } from '../../domain/damage'
import {
  skillAttackAt, skillLineCount, comboFinalDamageP, COMBO_SKILLS, findSkillById, skillNumAt, chargeStats, skillElements, HEAL_SKILL_ID, swingUpgradeFor,
} from '../../data/skills'
import type { IJobSkill } from '../../data/skills'
import {
  damageSkillsForJob, nhitSkillsForJob, baseSkillId, stunHitRatio, VENOM_SKILLS, venomStacks, forcesWeakness, DEMON_WEAK_SUMMONS, chargeMultOf, transferMultOf,
  CAPSULE_SKILLS, CAPSULE_PAD, ELEMENTAL_BOOST_ID, usesCapsule, bulletOnlyMultOf,
  finishAttackSpellAtk, finishAttackComboOf, finishAttackLevelBlowOf, FINISH_ATTACK_COMBOS, FINISH_ATTACK_ID,
  BASIC_ATTACK_ID, BASIC_ATTACK_SKILL, SWING_COMBOS, mainSkillId, basicAttackMotion, aranShareMaxTargets, hasTargetShare, COMBO_COST_SKILLS,
} from '../../data/skills/variants'
import { resolveBuiltItem } from '../../domain/builtItem'
import type { ChargeState } from '../../domain/paladinCharge'
import { computeCast, computeDotCast, computeSummonCast, computeNhit, computeDpm, baseElementMult, dotElementMult, mixCasts, chainCasts } from '../../domain/skillCombat'
import type { CastResult } from '../../domain/skillCombat'
import { staffElementMult } from '../../domain/damage'
import { capDist, chargeFollowUp, convolve, scaleDist } from '../../domain/nhitProb'
import type { Dist } from '../../domain/nhitProb'
import { attacksPerMinute, effectiveCastStep, effectiveSpeedStep, type SpeedContext } from '../../data/attackSpeed'
import { chargeMultiplier, chargeFromUi, chargeElementCodes } from '../../domain/paladinCharge'
import type { ChargeElement } from '../../domain/paladinCharge'
import ChargeMultTip from '../common/ChargeMultTip'
import InfoTip, { InfoTitle } from '../common/InfoTip'
import { objectJosa } from '../../lib/josa'
import { secondaryPrompt } from '../../lib/weaponNotice'
import { speedLabel } from '../../lib/speedLabel'

/**
 * 시그너스 차지 — 직업당 하나이며, 특화 버프 토글 레벨이 그대로 차지 레벨이 된다.
 *
 * 데미지배수 = `damage`/100 (마스터 120 → ×1.20), 속성배수는 `z`(마스터 50 → 1.25/0.75).
 *
 * 속성 근거는 스킬 설명("검에 성속성 부여" / "너클에 번개 속성 부여").
 * 차지류는 무기 속성을 바꾸는 방식이라 스킬 자체에 elemAttr가 붙지 않고(팔라딘도 동일),
 * 게다가 이 데이터셋은 시그너스 98개 스킬 전부 속성값이 비어 있다(플레임위자드
 * 파이어 에로우조차 undefined). 즉 elemAttr 부재는 판단 근거가 못 된다.
 *
 * 아란 스노우 차지도 같은 구조라 여기 둔다 — "폴암에 얼음 속성 부여", 데미지 100→110%,
 * z 13→100(팔라딘 아이스 차지와 같은 곡선 → 마스터 약점 1.5 / 반감 0.5 / 무효 0).
 */
const SKILL_CHARGES: Record<string, { id: number; element: ChargeElement }> = {
  striker: { id: 15101006, element: 'lightning' }, // 라이트닝 차지
  soulMaster: { id: 11111007, element: 'holy' },   // 소울 차지
  aran: { id: 21111005, element: 'ice' },          // 스노우 차지
}

/** 변형 스킬(…(스턴) 등)·연계 항목은 아이콘이 따로 없으므로 원래 스킬(연계는 마지막 타) id로 받는다 */
const skillIconSrc = (id: number) => `/skill-icons/${mainSkillId(id)}.png`
/** 기본 공격 항목인지 ('기본 공격 (스턴)' 포함) — 레벨이 없어 레벨 표기·입력칸을 감춘다 */
const isBasicAttack = (id: number) => baseSkillId(id) === BASIC_ATTACK_ID
const hideOnError = (e: SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.visibility = 'hidden' }
/**
 * 확률 내림 표기 — 정말 확실할 때(부동소수 오차 범위)만 100%, 그 외에는 소수 둘째 자리 아래를 버린다.
 * 반올림하면 99.996%가 '100.0%'로 보여 확킬(최솟값끼리도 처치)과 구분이 안 된다
 * (N방 확률표 · 다음 차징 확킬 표 공용).
 */
const pctFloor = (n: number) => (n >= 1 - 1e-9 ? '100%' : `${(Math.floor(n * 10000 + 1e-6) / 100).toFixed(2)}%`)

/** 패닉/코마(검·도끼/둔기, 히어로·소마) — 콤보 카운터 전량 소모형 */
const COMA_PANIC = new Set([1111003, 1111004, 1111005, 1111006, 11111002, 11111003])
/** 돌진(히어로·팔라딘·다크나이트) — 후딜레이가 커 방컷/DPM이 무의미 */
const RUSH = new Set([1121006, 1221007, 1321003])
/** 방컷·DPM 미제공(데미지 범위만): 패닉/코마 + 돌진 + 베놈(HP를 1 아래로 못 내려 처치 불가) */
const NO_DPM = new Set([...COMA_PANIC, ...RUSH, ...VENOM_SKILLS])
/** 베놈의 속성 — 도트라 스킬북 속성값 대신 여기서 정한다 */
const VENOM_ELEMENT = 'S'
/** 럭키세븐/트리플스로우(나로·나워) — LUK 전용 예외식(부스탯·숙련 없음) */
const LUCKY_SKILLS = new Set([4001344, 14001004, 4121007, 14111005])
/** 피스트(바이퍼 5121007·스트라이커 15111004) — 6타 중 5타 ×2, 6타 ×4 (7단계 타수배율) */
const FIST_SKILLS = new Set([5121007, 15111004])
const FIST_HIT_MULT = [1, 1, 1, 1, 2, 4]
/** 최대 콤보 카운터(5~10) 소모 시 카운터 뎀증 배율 (docs §4) */
const MAX_COUNTER_MULT = 2.5
/** 소환수 데미지 옆 속성 반응 표기 (보통은 빈칸) */
/**
 * '다음 차징 확킬'을 보여줄 차징 스킬 — 빅뱅(불독·썬콜·비숍) · 피어싱.
 * 풀차징 한 번 뒤 두 번째를 덜 차징해 마무리하는 운용이 흔한 스킬들이다.
 * 스크류 펀치는 약하고 후딜이 있어 연속 시전이 사실상 안 되므로 뺀다.
 */
const FOLLOWUP_CHARGE_SKILLS = new Set([2121001, 2221001, 2321001, 3221001])
/** 다음 차징 표에 보여줄 차징 % */
const FOLLOWUP_TABLE_PCTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]

const REACTION_LABEL: Record<ElementReaction, string> = { weak: '약점', half: '반감', immune: '무효', none: '' }
const rng = (r: { min: number; max: number }) => `${Math.round(r.min).toLocaleString()} ~ ${Math.round(r.max).toLocaleString()}`

/**
 * "1회 타격" 범위 = 기준 배율(×1) 라인들의 min~max.
 * 피스트처럼 라인마다 타수배율이 달라(5타×2·6타×4) 라인별 lineRanges에 그 배율이 이미
 * 곱해져 있으면, 전체 라인의 min/max를 그대로 뽑을 경우 서로 다른 배율의 값이 섞인다
 * (예: 최솟값은 ×1 라인, 최댓값은 ×4 라인) → 배율이 없는(=1) 라인만으로 계산한다.
 */
/** 연계 항목(블로우 + 피니쉬 어택, 아란 스윙 연계)의 구성 스킬별 데미지 줄 */
interface ComboPart {
  label: string
  range: DamageRange
}

/**
 * 연계 항목에서 레벨·계수를 따로 받는 앞 스킬 — 블로우 + 피니쉬 어택의 블로우. 없으면 undefined.
 * 아란 스윙 연계의 더블 스윙은 마스터 고정이라 해당하지 않는다 (buildSwingCombo)
 */
function comboSubOf(skillId: number): IJobSkill | undefined {
  const combo = finishAttackComboOf(skillId)
  return combo ? findSkillById(FINISH_ATTACK_COMBOS[combo].blowId) : undefined
}

/**
 * 레벨을 따로 받는 블로우 — 연계 항목의 블로우, 또는 피니쉬 어택 기본 공격력이 블로우 레벨을 따르는
 * 단독 항목(피니쉬 어택(피니쉬 블로우))의 블로우. 단독 항목은 블로우를 치지 않고 기본 공격력만 바뀐다.
 */
function levelSubOf(skillId: number): IJobSkill | undefined {
  const comboBlow = comboSubOf(skillId)
  if (comboBlow) return comboBlow
  const blowId = finishAttackLevelBlowOf(skillId)
  return blowId != null ? findSkillById(blowId) : undefined
}

/** 연계 항목의 마지막 스킬 이름 (피니쉬 어택 · 더블 스윙 · 트리플 스윙) — 항목 레벨이 가리키는 스킬 */
const mainPartName = (skillId: number) => findSkillById(mainSkillId(skillId))?.description?.name ?? ''

/** 레벨을 1 ~ 마스터 레벨로 자른다 */
const clampLevel = (lv: number, master: number) => Math.max(1, Math.min(master, lv))

function unitLineRange(ranges: DamageRange[], hitMultipliers?: number[]): DamageRange {
  const idx = hitMultipliers
    ? hitMultipliers.reduce<number[]>((acc, m, i) => (m === 1 ? [...acc, i] : acc), [])
    : ranges.map((_, i) => i)
  const pick = idx.length > 0 ? idx : ranges.map((_, i) => i)
  return {
    min: Math.min(...pick.map((i) => ranges[i].min)),
    max: Math.max(...pick.map((i) => ranges[i].max)),
  }
}

/** 피스트(5타×2·6타×4) 구조 설명 — "1회 타격" 라벨 옆 안내 */
function FistStructureTip() {
  return (
    <InfoTip
      maxWidth={280}
      title={
        <>
          <InfoTitle>피스트 6타 구조</InfoTitle>
          <Box>1~4타는 기본 배율(×1), 5타는 ×2, 6타는 ×4가 적용됩니다.</Box>
          <Box sx={{ mt: 0.5 }}>이 범위는 1~4타(기본 배율) 기준입니다. 5·6타 몫은 총 데미지에만 반영됩니다.</Box>
        </>
      }
    />
  )
}

export default function NhitPanel() {
  const jobId = useBuildStore((s) => s.jobId)
  const level = useBuildStore((s) => s.level)
  const baseStats = useBuildStore((s) => s.baseStats)
  const equipped = useBuildStore((s) => s.equipped)
  const invItems = useInventoryStore((s) => s.items)
  const selectedMobId = useMonsterStore((s) => s.selectedId)
  const activeBuffs = useBuildStore((s) => s.activeBuffs)
  // 구버전 영속 상태엔 charge가 없을 수 있다 (없으면 chargeFromUi에서 터진다)
  const chargeState = useBuildStore((s) => s.charge) ?? DEFAULT_CHARGE
  const buffEffects = useBuffEffects()
  // 스턴 마스터리 — 상시 효과가 아니라 '(스턴)' 변형 스킬에만 얹는 조건부 버프
  const stunEffects = useConditionalBuffEffects('stun')
  const builts = useActiveEquippedBuilts()

  // 선택 상태는 저장슬롯을 따라다녀야 해서 스토어에 둔다 (nhitStore)
  const skillId = useNhitStore((s) => s.skillId)
  const skillLevel = useNhitStore((s) => s.skillLevel)
  const preCast = useNhitStore((s) => s.preCast)
  const setSkill = useNhitStore((s) => s.setSkill)
  const setSkillLevel = useNhitStore((s) => s.setSkillLevel)
  const coefOverride = useNhitStore((s) => s.coefOverride)
  const setCoefOverride = useNhitStore((s) => s.setCoefOverride)
  const healTargets = useNhitStore((s) => s.healTargets)
  const setHealTargets = useNhitStore((s) => s.setHealTargets)
  const shareTargets = useNhitStore((s) => s.shareTargets)
  const setShareTargets = useNhitStore((s) => s.setShareTargets)
  const [levelDlgOpen, setLevelDlgOpen] = useState(false)
  const addPreCast = useNhitStore((s) => s.addPreCast)
  const setPreCastLevel = useNhitStore((s) => s.setPreCastLevel)
  const setPreCastSubLevel = useNhitStore((s) => s.setPreCastSubLevel)
  // 연계 항목의 블로우 레벨 — skillLevel은 피니쉬 어택 레벨
  const skillSubLevel = useNhitStore((s) => s.skillSubLevel)
  const setSkillSubLevel = useNhitStore((s) => s.setSkillSubLevel)
  const subCoefOverride = useNhitStore((s) => s.subCoefOverride)
  const setSubCoefOverride = useNhitStore((s) => s.setSubCoefOverride)
  // 메인 스킬에 직접 입력한 계수가 있는지 (연계면 블로우 쪽 포함)
  const anyCoefOverride = coefOverride != null || (subCoefOverride != null && !!comboSubOf(Number(skillId)))
  const removePreCast = useNhitStore((s) => s.removePreCast)

  const { finalStats, effects } = aggregateBuild(baseStats, builts, buffEffects)
  const job = jobId ? JOBS[jobId] : null
  const monster = selectedMobId != null ? getMonster(selectedMobId) : undefined
  const weaponType = equippedWeaponType(equipped, invItems)
  // 아대의 표창처럼 필수 보조무기가 비어 있으면 인게임에서 공격이 성립하지 않는다 → 무기 미장착과 동일 취급
  const missingSecondary = missingRequiredSecondary(weaponType, equipped, invItems)
  const atkWeapon = missingSecondary ? undefined : weaponType
  /** 스킬별 공격 무기 — '(캡슐)' 항목은 캡슐을 장전했다고 가정하므로 불릿이 비어 있어도 공격이 성립한다 */
  const atkWeaponFor = (skillId: number) => (usesCapsule(skillId) ? weaponType : atkWeapon)
  // 공격 스킬 + 변형('(스턴)' 등, data/skills/variants.ts) + 힐(회복량만)
  const attackSkills = jobId ? nhitSkillsForJob(jobId) : []
  const selectedSkill = attackSkills.find((s) => s.id === skillId)
  // 추가스킬 후보: 공격 스킬(돌진·베놈 등 포함). 패시브(크리티컬 스로우)·콤보·소환수 등은 제외.
  const precastCandidates = jobId ? damageSkillsForJob(jobId) : []

  // 힐: 데미지가 아니라 회복량을 보여준다. 추가스킬을 섞으면 방컷용 조합이라 회복량을 내지 않는다
  const isHeal = selectedSkill?.id === HEAL_SKILL_ID
  const healRec = isHeal && preCast.length === 0
    ? healRecovery(
        finalStats.INT, finalStats.LUK, totalMagic(effects, finalStats.INT),
        coefOverride ?? skillNumAt(HEAL_SKILL_ID, skillLevel, 'hp'), healTargets,
      )
    : null

  // 속성 스태프 — 비활성 무기는 효과가 없으므로 활성 장비에서 찾는다
  const staffElement = builts.find((b) => b.base.slot === 'weapon')?.base.weaponElement

  // 장착(활성) 불릿의 공격력 — 캡슐 항목은 이 값을 캡슐 공격력으로 바꿔 계산한다
  const bulletBuilt = builts.find((b) => b.base.slot === 'bullet')
  const equippedBulletPad = bulletBuilt ? resolveBuiltItem(bulletBuilt).finalEffects.pad ?? 0 : 0

  const weaponSpeedStep = (() => {
    const id = equipped.weapon
    const w = id ? invItems.find((i) => i.id === id)?.built : undefined
    return w?.base.effects.attackSpeed ?? 6
  })()

  /**
   * 임의 스킬(sk, lv)의 1회 시전 데미지 분포 계산 — 메인/추가스킬 공용.
   * 캐릭터 스탯·버프·차지·크리·몬스터 방어를 모두 반영. 데미지 산출 불가 시 null.
   *
   * @param stunned 대상이 스턴 상태인지 — 스턴 마스터리 크리가 이때만 붙는다.
   * @param coef 계수 직접 입력값(물리 %, 마법 기본 공격력). null이면 스킬북 계수.
   *   레벨은 그대로 쓰인다 — 타수·숙련도·공속·스턴 확률 등 계수 외 수치는 레벨에서 온다.
   * @param keydown 차징 배율 덮어쓰기(0.1~1). null이면 항목(풀/반/최소 차징)대로 — '다음 차징 확킬' 계산용
   */
  const buildCastAt = (sk: IJobSkill, lv: number, stunned: boolean, coef: number | null = null, keydown: number | null = null, blowLevel: number | null = null) => {
    if (!job || !monster) return null
    const att = skillAttackAt(sk, lv)
    if (!att) return null
    const isMagic = att.kind === 'magic'

    // 소환수: 1회 공격 별도식. 무기·숙련도와 무관하고 방어를 무시하며 크리·버프 배율도 타지 않는다.
    // 속성 스태프도 직접 타격에만 붙으므로 여기선 몬스터 반응만 본다 (docs/plan.md §특수 스킬 공식)
    if (att.summon) {
      const coefAtk = coef ?? (isMagic ? att.spellAtk : att.skillPercent)
      const base = isMagic
        ? calcMagicSummon(totalMagic(effects, finalStats.INT), finalStats.INT, coefAtk, att.summon.mastery)
        : calcSummon(finalStats.DEX, finalStats.STR, coefAtk)
      // 약점 적용 항목(데몬 연계)은 몬스터 원래 속성을 지우고 소환수 속성 약점으로 본다
      const reaction: ElementReaction = forcesWeakness(sk.id)
        ? 'weak'
        : elementReaction(monster.elemAttr, att.element ?? (isMagic ? undefined : PHYSICAL_ELEMENT))
      const elementMult = baseElementMult(reaction)
      return {
        summonReaction: reaction,
        cast: computeSummonCast(base, elementMult),
        att,
        effSkillPercent: isMagic ? 100 : coefAtk,
        spellAtk: isMagic ? coefAtk : 0,
        isMagic,
        elements: skillElements(sk, lv),
        displayMult: elementMult,
        charge: null,
        hitMultipliers: undefined,
      }
    }

    const atkWeapon = atkWeaponFor(sk.id)
    if (!isMagic && !atkWeapon) return null
    // 변형 스킬은 id에 오프셋이 붙어 있다 — 모션 규칙/공속표/예외식은 전부 원래 id로 조회
    const baseId = baseSkillId(sk.id)

    // 베놈: 중독 1틱. 별도식에 방어·렙차만 적용하고 아래 버프·크리 처리는 타지 않는다 (docs/nhit-dpm.md §4 베놈)
    if (VENOM_SKILLS.has(baseId)) {
      if (!atkWeapon) return null
      const venomAtk = coef ?? att.spellAtk
      const reaction = elementReaction(monster.elemAttr, VENOM_ELEMENT)
      return {
        cast: computeDotCast(
          calcVenom(finalStats.STR, finalStats.LUK, finalStats.DEX, venomAtk),
          reaction,
          { kind: 'physical', def: effectivePDDamage(monster, effects), levelPenalty: levelPenalty(monster.level, level) },
          venomStacks(sk.id),
        ),
        att,
        effSkillPercent: att.skillPercent,
        spellAtk: venomAtk,
        isMagic,
        elements: [VENOM_ELEMENT],
        displayMult: dotElementMult(reaction),
        charge: null,
        hitMultipliers: undefined,
      }
    }

    // 차지 블로우(1211002): 어드밴스드 차지(1220010) 학습 시 계수를 어차 값(260~350%)으로 대체
    let effSkillPercent = att.skillPercent
    if (baseId === 1211002) {
      const advLv = activeBuffs['1220010'] ?? 0
      const adv = advLv > 0 ? findSkillById(1220010) : undefined
      const advAtt = adv ? skillAttackAt(adv, advLv) : null
      if (advAtt) effSkillPercent = advAtt.skillPercent
    }
    // 더블 스윙·트리플 스윙(아란): 풀 스윙/오버 스윙을 켰으면 계수·타수를 그 패시브 레벨 값으로 대체 (오버 스윙 우선)
    const swing = swingUpgradeFor(baseId, activeBuffs)
    if (swing) effSkillPercent = swing.damage
    // 파이어 버너 · 쿨링 이펙트: 속성강화(5220001)를 켰으면 그 damage를 스킬 데미지%에 더한다 (190% + 200 → 390%)
    if (CAPSULE_SKILLS.has(baseId)) {
      const ebLv = activeBuffs[String(ELEMENTAL_BOOST_ID)] ?? 0
      if (ebLv > 0) effSkillPercent += skillNumAt(ELEMENTAL_BOOST_ID, ebLv, 'damage')
    }
    // 계수 직접 입력 — 어드밴스드 차지 대체까지 끝난 최종 계수를 덮는다 (사용자가 본 인게임 값이 최종값)
    if (coef != null && !isMagic) effSkillPercent = coef
    // 피니쉬 어택은 앞 블로우(항목)와 그 레벨에 따라 기본 공격력이 바뀐다 (variants.ts finishAttackSpellAtk)
    const spellAtk = coef != null && isMagic ? coef : finishAttackSpellAtk(sk.id, att.spellAtk, blowLevel)
    // 크리: 확률 혼합으로 분포에 반영. 물리=합연산 / 마법=곱연산(샤프아이즈만)
    // 스턴 상태면 스턴 마스터리 크리(확률·추뎀)가 샤프아이즈 등과 합산돼 얹힌다.
    const critChance = (effects.criticalP ?? 0) + (stunned ? (stunEffects.criticalP ?? 0) : 0)
    const critDmgTotal = (effects.criticalDamage ?? 0) + (stunned ? (stunEffects.criticalDamage ?? 0) : 0)
    let critMult = 1
    if (isMagic) {
      critMult = critDmgTotal > 100 ? 1 + (critDmgTotal - 100) / 100 : 1
    } else {
      critMult = critDmgTotal > 0 && effSkillPercent > 0 ? (effSkillPercent + critDmgTotal) / effSkillPercent : 1
    }
    const critProb = critChance > 0 && critMult > 1 ? critChance / 100 : 0

    // 차지(속성 부여) — 팔라딘(메인/보조) / 스트라이커 라이트닝 차지 / 소울마스터 소울차지.
    // 셋 다 속성반응과 데미지 계수를 하나로 합친 통합 배율(chargeMultiplier)을 쓴다.
    let charge: ChargeState | null = null
    if (!isMagic) {
      if (jobId === 'paladin') {
        charge = chargeFromUi(chargeState, chargeStats)
      } else {
        // 시그너스 차지 — 켠 레벨의 damage%가 데미지배수, z가 속성반응 강도
        const sc = SKILL_CHARGES[jobId ?? '']
        const clv = sc ? activeBuffs[String(sc.id)] : undefined
        if (sc && clv) {
          charge = {
            main: sc.element,
            mainLevel: clv,
            thunderLevel: null,
            baseMult: skillNumAt(sc.id, clv, 'damage') / 100,
            attrZ: skillNumAt(sc.id, clv, 'z'),
          }
        }
      }
    }
    // 최종 속성 — 차지가 걸려 있으면 스킬 속성이 아니라 차지 속성이 된다
    const skillElems = skillElements(sk, lv)
    const elements = charge ? chargeElementCodes(charge) : skillElems
    // 몬스터 반응 + 속성 스태프 보정. 스킬 직접 타격에만 해당한다(소환수는 위에서 따로 계산했고,
    // 포이즌 미스트 등의 도트도 계산하지 않는다 — docs/nhit-dpm.md §4 속성 스태프)
    // 속성 없는 물리 공격은 물리 반응을 받는다. 차지가 걸리면 속성이 바뀌므로 이 경로를 타지 않는다
    const reactionMult = (elemAttr: string | undefined, element: string | undefined) =>
      staffElementMult(
        baseElementMult(elementReaction(elemAttr, element ?? (isMagic ? undefined : PHYSICAL_ELEMENT))),
        element,
        isMagic ? staffElement : undefined, // 속성 스태프는 마법에만 붙는다 — 마법사 기본 공격(물리)은 제외
      )
    // 속성배율 — 차지 우선, 복합속성(매직 컴포지션)은 데미지를 반씩 나눠 각각 판정
    let elementMult: number = charge
      ? chargeMultiplier(charge, monster.elemAttr)
      : skillElems.length > 1
        ? skillElems.reduce((acc, e) => acc + reactionMult(monster.elemAttr, e) / skillElems.length, 0)
        : reactionMult(monster.elemAttr, att.element)
    // 엘리멘탈 리셋(플위): 무속성화 blend. 무속성이 된 몫에는 속성 스태프 감산이 붙는다
    if (jobId === 'flameWizard' && isMagic) {
      const rLv = activeBuffs['12101005']
      if (rLv) {
        const r = Math.min(1, skillNumAt(12101005, rLv, 'x') / 100)
        elementMult = elementMult * (1 - r) + reactionMult(undefined, undefined) * r
      }
    }
    /**
     * 표기용 배율. 차지가 걸려 있으면 데미지 증가분까지 합친 **종합 차지배율**을 보여준다
     * (예: 무속성 몹에 홀리+썬더 = 1.625배). 차지가 없으면 속성반응 + 속성 스태프 배율.
     */
    const displayMult = elementMult

    // 방어
    const D = levelPenalty(monster.level, level)
    const defense = isMagic
      ? { kind: 'magic' as const, def: monster.MDDamage ?? 0, levelPenalty: D }
      : { kind: 'physical' as const, def: effectivePDDamage(monster, effects), levelPenalty: D }

    // 콤보 어택: 콤보+어드밴스드 레벨의 결합공식(별도 합산)
    const cs = jobId ? COMBO_SKILLS[jobId] : undefined
    const comboBonus = cs
      ? comboFinalDamageP(cs.combo, activeBuffs[String(cs.combo)] ?? 0, cs.adv, activeBuffs[String(cs.adv)] ?? 0)
      : 0
    const finalMult = 1 + ((effects.finalDamageP ?? 0) + comboBonus) / 100
    const threatenMult = 1 + (effects.monsterDamageTakenP ?? 0) / 100
    const counterMult = COMA_PANIC.has(baseId) && comboBonus > 0 ? MAX_COUNTER_MULT : 1
    // 캡슐 스킬을 일반 불릿으로 쏘면 기본 데미지 ×0.5 — 방어 차감 전이라 damageMult 자리에 곱한다 (variants.ts BULLET_ONLY_MULT)
    const damageMult = (isMagic ? magicAmpMultiplier(effects) : 1) * finalMult * threatenMult * counterMult * bulletOnlyMultOf(sk.id)
    // 쉐도우 파트너는 데미지 배수가 아니라 분신의 별도 타격이다 → computeCast가 라인을 늘린다
    const shadowRatio = (effects.shadowPartnerP ?? 0) / 100

    // 캡슐 항목: 캡슐을 장전했다고 가정한다 — 장착 불릿 공격력은 무시(빼고) 캡슐 공격력(16)을 넣는다. 불릿이 없으면 뺄 것도 없다
    const watk = usesCapsule(sk.id)
      ? totalAttack({ ...effects, pad: (effects.pad ?? 0) - equippedBulletPad + CAPSULE_PAD })
      : totalAttack(effects)
    // 럭세/트스: LUK 전용 예외식 base(모션·부스탯·숙련 무시). 스킬%는 그대로 적용
    const lineBase = !isMagic && LUCKY_SKILLS.has(baseId) ? calcLuckyBase(finalStats.LUK, watk) : undefined
    // 피스트: 타수별 배율(5타×2·6타×4)
    const hitMultipliers = FIST_SKILLS.has(baseId) ? FIST_HIT_MULT : undefined

    // 마법사의 기본 공격은 INT가 아니라 STR·DEX로 때린다
    const stats = baseId === BASIC_ATTACK_ID ? basicAttackStats(job) : job

    // 아란 기본 공격·스윙·파이널 계열·롤링 스핀: 맞은 대상 수만큼 데미지가 분산된다. 스킬의 최대 대상 수를 넘지 않게 자른다
    const shareMax = aranShareMaxTargets(job.id, sk.id, lv, level)
    const targetShare = shareMax != null ? targetShareMult(level, Math.min(shareTargets, shareMax)) : 1

    const cast = computeCast({
      weaponType: atkWeapon ?? 'oneHandedSword',
      skillId: baseId,
      attackCount: swing ? swing.attackCount : skillLineCount(sk, lv),
      motion: baseId === BASIC_ATTACK_ID ? basicAttackMotion(job.id) : undefined,
      kind: att.kind,
      primary: finalStats[stats.primaryStat],
      secondary: stats.secondaryStats.reduce((a, s) => a + finalStats[s], 0),
      watk,
      // 마법 숙련도는 스킬 자체에서(기본 10% + 스킬 mastery×5%), 물리는 무기 마스터리 버프에서 온다.
      // 마법이라도 무기 마스터리가 있으면(배틀메이지 스태프 마스터리) 높은 쪽 — 기본 60% → 최대 80%
      mastery: att.mastery != null
        ? Math.max(att.mastery, effects.mastery ? masteryRatio(effects) : 0)
        : masteryRatio(effects),
      magic: totalMagic(effects, finalStats.INT),
      int: finalStats.INT,
      spellAtk,
      elementMult,
      defense,
      skillPercent: effSkillPercent,
      damageMult,
      // 차징 스킬 반차징 ×0.5 · 최소 차징 ×0.1, 전이 스킬 1전이 ×0.7 · 2전이 ×0.49 — 크리 뒤·클램프 앞
      // (variants.ts CHARGE_SKILLS · TRANSFER_SKILLS). keydown은 '다음 차징 확킬'의 차징 배율 덮어쓰기
      keydownMult: (keydown ?? chargeMultOf(sk.id)) * transferMultOf(sk.id),
      critProb,
      critMult,
      lineBase,
      hitMultipliers,
      shadowRatio,
      targetShare,
    })
    return { cast, att, effSkillPercent, spellAtk, isMagic, elements, displayMult, charge, hitMultipliers }
  }

  /** 스턴 마스터리가 실제로 켜져 있는지 (꺼져 있으면 변형 스킬도 기본 스킬과 같다) */
  const hasStunBonus = (stunEffects.criticalP ?? 0) > 0 || (stunEffects.criticalDamage ?? 0) > 0
  /**
   * 보스는 스턴에 걸리지 않는다 → 스턴 마스터리 크리가 절대 터지지 않는다.
   * (스턴) 변형·자체 스턴 확률(에너지 버스터) 모두 스턴 판정이라 함께 꺼진다.
   */
  const stunImmune = !!monster?.isBoss

  /**
   * 스킬 1회 시전 결과 — 변형에 따라 스턴 상황을 반영한다.
   *  - 기본 스킬 / (스턴): 스턴 여부를 하나로 고정해 한 번만 계산
   *  - (단독 운용): 스턴 확률만큼 두 분포를 섞는다 (variants.ts stunHitRatio)
   *  - 대상이 보스면 스턴 비율은 항상 0 (stunImmune)
   */
  const buildSingleCast = (sk: IJobSkill, lv: number, coef: number | null = null, keydown: number | null = null, blowLevel: number | null = null) => {
    const ratio = hasStunBonus && !stunImmune ? stunHitRatio(sk.id, lv) : 0
    if (ratio <= 0 || ratio >= 1) return buildCastAt(sk, lv, ratio >= 1, coef, keydown, blowLevel)
    const off = buildCastAt(sk, lv, false, coef, keydown, blowLevel)
    const on = buildCastAt(sk, lv, true, coef, keydown, blowLevel)
    if (!off?.cast || !on?.cast) return off
    return { ...on, cast: mixCasts([{ weight: 1 - ratio, cast: off.cast }, { weight: ratio, cast: on.cast }]) }
  }

  /**
   * 아란 스윙 연계 — 기본 공격 → (더블 스윙) → 트리플 스윙(또는 더블 스윙)을 한 시전으로 묶는다.
   * lv·coef는 마지막 스킬. 그 앞의 더블 스윙은 트리플 스윙의 선행 조건이 마스터라 항상 마스터 레벨이다.
   * 서로 다른 공격이라 피니쉬 어택 연계처럼 분포는 독립 합이다 (docs/nhit-dpm.md §4 기본 공격)
   */
  const buildSwingCombo = (id: number, lv: number, coef: number | null) => {
    const main = findSkillById(mainSkillId(id))
    const subId = SWING_COMBOS.get(id)?.subId
    const sub = subId != null ? findSkillById(subId) : undefined
    const last = main ? buildSingleCast(main, lv, coef) : null
    if (!main || !last) return null
    const steps = [
      { sk: BASIC_ATTACK_SKILL, built: buildSingleCast(BASIC_ATTACK_SKILL, 1), custom: false },
      ...(sub ? [{ sk: sub, built: buildSingleCast(sub, sub.masterLevel), custom: false }] : []),
      { sk: main, built: last, custom: coef != null },
    ]
    const casts: CastResult[] = []
    const comboParts: ComboPart[] = []
    for (const { sk, built, custom } of steps) {
      if (!built?.cast) return { ...last, cast: null, comboParts: undefined }
      const hits = built.cast.lineRanges.length
      const pct = `${Math.round(built.effSkillPercent)}%${custom ? '*' : ''}`
      casts.push(built.cast)
      comboParts.push({
        label: `${sk.description?.name ?? ''} ${hits > 1 ? `1회 타격 (${hits}타, ${pct})` : `(${pct})`}`,
        range: unitLineRange(built.cast.lineRanges),
      })
    }
    return { ...last, cast: chainCasts(casts), comboParts }
  }

  /**
   * buildSingleCast + 블로우 연계. '블로우 + 피니쉬 어택' 항목이면 블로우 1회 시전 뒤
   * 피니쉬 어택 1타를 한 시전으로 묶는다. lv·coef는 피니쉬 어택, blowLevel·blowCoef는 블로우
   * (null이면 마스터 레벨 · 스킬북 계수). 서로 다른 공격이라 분포는 독립 합이다 (skillCombat.ts chainCasts, docs/nhit-dpm.md §4 피니쉬 어택)
   */
  const buildCast = (sk: IJobSkill, lv: number, coef: number | null = null, keydown: number | null = null, blowLevel: number | null = null, blowCoef: number | null = null) => {
    if (SWING_COMBOS.has(sk.id)) return buildSwingCombo(sk.id, lv, coef)
    // 피니쉬 어택 기본 공격력도 블로우 레벨을 따른다 (피니쉬 블로우 뒤 — 단독 항목 포함)
    const built = buildSingleCast(sk, lv, coef, keydown, blowLevel)
    const blow = comboSubOf(sk.id)
    if (!blow || !built?.cast) return built
    const blowBuilt = buildSingleCast(blow, clampLevel(blowLevel ?? blow.masterLevel, blow.masterLevel), blowCoef)
    if (!blowBuilt?.cast) return { ...built, cast: null }
    const faName = findSkillById(FINISH_ATTACK_ID)?.description?.name ?? ''
    const comboParts: ComboPart[] = [
      {
        label: `${blow.description?.name ?? ''} 1회 타격 (${blowBuilt.cast.lineRanges.length}타, 공격력 ${blowBuilt.spellAtk}${blowCoef != null ? '*' : ''})`,
        range: unitLineRange(blowBuilt.cast.lineRanges),
      },
      { label: `${faName} (공격력 ${built.spellAtk}${coef != null ? '*' : ''})`, range: built.cast.totalRange },
    ]
    return { ...built, cast: chainCasts([blowBuilt.cast, built.cast]), comboParts }
  }

  // 추가스킬 목록: 각 스킬 1회 시전 분포. 방컷 누적곱의 시작값(prior)으로 합성 → 데미지도 분포째 반영.
  const preCastInfos = preCast.map((pc) => {
    const sk = precastCandidates.find((s) => s.id === pc.id)
    const built = sk ? buildCast(sk, pc.level, null, null, pc.subLevel ?? null) : null
    const dist = built?.cast?.dist ?? null
    const blow = levelSubOf(pc.id)
    return {
      uid: pc.uid,
      id: pc.id,
      level: pc.level,
      // 연계 항목이면 블로우 레벨 입력칸을 하나 더 둔다 (없으면 마스터)
      blow: blow ? { level: pc.subLevel ?? blow.masterLevel, masterLevel: blow.masterLevel, name: blow.description?.name ?? '' } : null,
      name: sk?.description?.name ?? String(pc.id),
      masterLevel: sk?.masterLevel ?? 1,
      ok: !!dist,
      dist,
      isDot: VENOM_SKILLS.has(baseSkillId(pc.id)),
    }
  })
  const sumDists = (dists: (Dist | null)[]) => dists.reduce<Dist | undefined>(
    (acc, d) => (d ? (acc ? convolve(acc, d) : d) : acc),
    undefined,
  )
  // 추가스킬 분포들의 합(컨볼루션) = 방컷 prior.
  // 같은 베놈을 여러 번 넣으면 같은 값이 그 횟수만큼 들어간다 — 한번 묻은 데미지는 틱마다 그대로다.
  // 다른 중첩 항목끼리는 난수를 새로 정하므로 독립이다 (docs/nhit-dpm.md §4 베놈)
  const dotTicks = new Map<string, { dist: Dist; count: number }>()
  for (const p of preCastInfos) {
    if (!p.isDot || !p.dist) continue
    const key = `${p.id}:${p.level}`
    const seen = dotTicks.get(key)
    if (seen) seen.count++
    else dotTicks.set(key, { dist: p.dist, count: 1 })
  }
  // 베놈 틱은 HP를 1 아래로 못 내리므로 먼저 HP−1로 자른다 — 도트만으로는 처치되지 않는다
  const maxHP = monster?.maxHP ?? 0
  const dotPrior = sumDists([...dotTicks.values()].map((t) => scaleDist(t.dist, t.count)))
  const cappedDot = dotPrior && maxHP > 0 ? capDist(dotPrior, maxHP - 1) : dotPrior
  const preCastPrior = sumDists([cappedDot ?? null, ...preCastInfos.filter((p) => !p.isDot).map((p) => p.dist)])

  /** 대상 수 입력칸을 띄울지 — 메인·추가스킬 중 하나라도 분산되면 */
  const showShareTargets = !!jobId && [...(selectedSkill ? [selectedSkill.id] : []), ...preCast.map((p) => p.id)].some((id) => hasTargetShare(jobId, id))

  const result = (() => {
    if (!job || !monster || !selectedSkill) return null
    const built = buildCast(selectedSkill, skillLevel, coefOverride, null, skillSubLevel, subCoefOverride)
    if (!built) return null
    const { cast, att, effSkillPercent, spellAtk, isMagic, elements, displayMult, charge, hitMultipliers } = built
    const summonReaction = 'summonReaction' in built ? built.summonReaction : undefined
    if (!cast) return { unsupported: true as const, elements, displayMult, charge }

    const baseId = baseSkillId(selectedSkill.id)
    const isFist = FIST_SKILLS.has(baseId)
    const noDpm = NO_DPM.has(baseId)
    // 소환수는 방컷(몇 번 공격해야 잡는지)까지만 낸다 — 공속 미산출(NO_SPEED_DATA)이라 DPM 칸을 숨긴다
    const isSummon = !!att.summon
    const hp = monster.maxHP ?? 0
    const isBoss = !!monster.isBoss
    // 물리: 무기 부스터(attackSpeedBoost) + 윈드부스터(windBoostStep) 중첩 공속상승
    // 마법: 매직부스터(castSpeedBoost) + 윈드부스터가 시전속도 단계를 내린다 (docs/attack-speed.md)
    const speedCtx: SpeedContext = {
      weaponSpeedStep,
      boosterSteps: (effects.attackSpeedBoost ?? 0) + (effects.windBoostStep ?? 0),
      castBoostSteps: effects.castSpeedBoost ?? 0,
      windBoostSteps: effects.windBoostStep ?? 0,
      skillLevel,
      kind: att.kind,
      weaponType,
    }
    const effStep = att.kind === 'magic' ? effectiveCastStep(speedCtx) : effectiveSpeedStep(speedCtx)
    // 추가스킬을 섞으면 메인/추가 시전 비율이 정의되지 않아 분당횟수가 모호해진다 → DPM 미산출
    // 아란은 기본 공격을 이어 치면 더블·트리플 스윙으로 넘어가 '기본 공격만 반복'이 없다 → DPM 미산출
    const apm = preCastPrior || (jobId === 'aran' && isBasicAttack(selectedSkill.id)) ? null : attacksPerMinute(baseId, speedCtx)
    const dpm = apm != null ? computeDpm(cast.dist, apm) : null
    const killSec = dpm && dpm > 0 && hp > 0 ? hp / (dpm / 60) : null
    return {
      unsupported: false as const,
      elements,
      displayMult,
      charge,
      isVenom: VENOM_SKILLS.has(baseId),
      isSummon,
      summonReaction,
      // 데몬 연계 약점 적용 항목이면 그 데몬 이름 (안내 문구용)
      demonName: forcesWeakness(selectedSkill.id)
        ? findSkillById(DEMON_WEAK_SUMMONS.get(baseId) ?? 0)?.description?.name
        : undefined,
      isBoss,
      hp,
      hasPreCast: !!preCastPrior,
      lines: cast.lineRanges.length,
      lineRange: unitLineRange(cast.lineRanges, hitMultipliers),
      // 연계 항목(블로우 + 피니쉬 어택, 아란 스윙)이면 구성 스킬별 줄 ('1회 타격' 줄 대신)
      comboParts: ('comboParts' in built ? built.comboParts : undefined) as ComboPart[] | undefined,
      isFist,
      totalRange: cast.totalRange,
      // 마법은 스킬%가 아니라 기본 공격력이 계수다. 직접 입력값이면 '*'로 표시
      // 물리 소환수는 %가 아니라 공격력(AttackRate)이 계수다
      coef: `${isMagic || isSummon ? `공격력 ${isMagic ? spellAtk : effSkillPercent}` : `${Math.round(effSkillPercent)}%`}${coefOverride != null ? '*' : ''}`,
      // 패닉/코마/돌진은 방컷·DPM 미제공(데미지 범위만). 추가스킬은 prior 분포로 반영.
      nhit: isBoss || noDpm ? null : computeNhit(cast.dist, hp, 10, preCastPrior),
      apm, dpm, killSec, isMagic, effStep,
      noDpm: noDpm || isSummon,
    }
  })()

  /**
   * 다음 차징 확킬 — 풀차징 빅뱅/피어싱 1회(추가스킬이 있으면 그 뒤) 후,
   * 두 번째 시전을 몇 % 차징하면 2방 안에 반드시 잡는지. 비보스(방컷이 나올 때)만.
   */
  const followUp = (() => {
    if (!result || result.unsupported || !result.nhit || !selectedSkill) return null
    if (!FOLLOWUP_CHARGE_SKILLS.has(baseSkillId(selectedSkill.id))) return null
    if (chargeMultOf(selectedSkill.id) !== 1) return null // 풀차징 항목에서만
    const firstCast = buildCast(selectedSkill, skillLevel, coefOverride, null, skillSubLevel, subCoefOverride)?.cast
    if (!firstCast) return null
    const first = preCastPrior ? convolve(preCastPrior, firstCast.dist) : firstCast.dist
    return chargeFollowUp(
      first,
      (c) => buildCast(selectedSkill, skillLevel, coefOverride, c / 100, skillSubLevel, subCoefOverride)?.cast?.dist ?? null,
      result.hp,
      FOLLOWUP_TABLE_PCTS,
    )
  })()

  /**
   * 추가스킬을 넣었을 때의 안내 문구 — '기대 처치 타수'가 **메인 스킬** 타수라는 뜻임을 밝힌다.
   * 메인/추가를 뒤집어 넣으면(더블 어퍼를 메인, 피스트를 추가스킬로) 타수가 오히려 늘어
   * 계산이 틀린 것처럼 보이기 때문에 덧붙였다.
   */
  const preCastNote = (() => {
    if (!selectedSkill || !preCastPrior) return null
    // 미지원(분포를 못 만든) 추가스킬은 계산에 안 들어가므로 문구에서도 뺀다
    const counts = new Map<string, number>()
    for (const p of preCastInfos) if (p.ok) counts.set(p.name, (counts.get(p.name) ?? 0) + 1)
    if (counts.size === 0) return null
    const pre = [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(' · ')
    const main = selectedSkill.description?.name ?? String(selectedSkill.id)
    return `※ ${pre} 이후 ${main}${objectJosa(main)} 몇 방 시전해야 하는지에 대한 기대 타수입니다.`
  })()

  /** 스턴이 걸리는 스킬을 골랐을 때의 안내 문구 (스턴 마스터리가 어떻게 들어가는지) */
  const stunNote = (() => {
    if (!selectedSkill) return null
    const ratio = stunHitRatio(selectedSkill.id, skillLevel)
    if (ratio <= 0) return null
    if (!hasStunBonus) return '스턴 마스터리를 켜야 차이가 생깁니다'
    if (stunImmune) return '보스는 스턴에 걸리지 않아 스턴 마스터리 크리가 적용되지 않습니다'
    if (ratio >= 1) return '스턴 상태 가정 — 스턴 마스터리 크리 적용'
    return `자체 스턴 확률 ${Math.round(ratio * 100)}%만큼 스턴 마스터리 크리 적용`
  })()

  return (
    <CollapsiblePanel
      id="nhit"
      title={
        <>
          데미지 계산
          <Box component="span" sx={{ fontSize: 11, fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
            * 오류 발견 시 문의하기로 남겨주세요
          </Box>
        </>
      }
    >
      {!jobId ? (
        <Typography variant="body2" color="text.disabled">직업을 선택하세요.</Typography>
      ) : !monster ? (
        <Typography variant="body2" color="text.disabled">대상 몬스터를 선택하세요.</Typography>
      ) : attackSkills.length === 0 ? (
        <Typography variant="body2" color="text.disabled">공격 스킬이 없습니다.</Typography>
      ) : (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1 }}>
            <Select<number | ''>
              size="small" displayEmpty value={skillId}
              // 목록은 이름만, 선택된 값은 '[Lv. 20] 파워 스트라이크'처럼 레벨을 앞에 붙인다
              renderValue={(v) => {
                const sk = attackSkills.find((s) => s.id === v)
                if (!sk) return <em>스킬 선택</em>
                return (
                  <>
                    <SkillIcon id={sk.id} size={32} />
                    <Box component="span" sx={{ lineHeight: 1.2 }}>
                      {isBasicAttack(sk.id)
                        ? anyCoefOverride && '* '
                        : <>[Lv. {levelSubOf(sk.id) ? `${skillSubLevel ?? levelSubOf(sk.id)?.masterLevel} + ${skillLevel}` : skillLevel}{anyCoefOverride && '*'}] </>}
                      {sk.description?.name ?? sk.id}
                    </Box>
                  </>
                )
              }}
              onChange={(e) => {
                const id = e.target.value === '' ? '' : Number(e.target.value)
                const sk = attackSkills.find((s) => s.id === id)
                setSkill(id, sk ? sk.masterLevel : 1)
              }}
              sx={{ flexGrow: 1, fontSize: 13, '& .MuiSelect-select': { display: 'flex', alignItems: 'center', gap: 1.25, py: 0.5 } }}
            >
              <MenuItem value=""><em>스킬 선택</em></MenuItem>
              {attackSkills.map((s) => (
                <MenuItem key={s.id} value={s.id} sx={{ fontSize: 13, gap: 1.25, alignItems: 'center' }}>
                  <SkillIcon id={s.id} size={32} />
                  <Box component="span" sx={{ lineHeight: 1.2 }}>{s.description?.name ?? s.id}</Box>
                </MenuItem>
              ))}
            </Select>
            {selectedSkill && (
              <IconButton size="small" aria-label="스킬 레벨·계수 수정" onClick={() => setLevelDlgOpen(true)} sx={{ flexShrink: 0 }}>
                <EditBadge size={24} />
              </IconButton>
            )}
          </Box>
          {levelDlgOpen && selectedSkill && (
            <SkillLevelDialog
              skill={selectedSkill}
              level={skillLevel}
              blowLevel={skillSubLevel}
              coefOverride={coefOverride}
              blowCoefOverride={subCoefOverride}
              onApply={(lv, coef, blowLv, blowCoef) => {
                setSkillLevel(lv); setCoefOverride(coef); setSkillSubLevel(blowLv); setSubCoefOverride(blowCoef); setLevelDlgOpen(false)
              }}
              onClose={() => setLevelDlgOpen(false)}
            />
          )}
          {anyCoefOverride && (
            <Typography variant="caption" color="secondary.main" sx={{ display: 'block', mt: -0.5, mb: 1 }}>
              * 직접 입력한 계수로 계산 중입니다
            </Typography>
          )}
          {stunNote && (
            <Typography
              variant="caption"
              color={hasStunBonus && !stunImmune ? 'success.main' : 'text.disabled'}
              sx={{ display: 'block', mt: -0.5, mb: 1 }}
            >
              {stunNote}
            </Typography>
          )}
          {selectedSkill && COMBO_COST_SKILLS.has(selectedSkill.id) && (
            <Typography variant="caption" color="success.main" sx={{ display: 'block', mt: -0.5, mb: 1 }}>
              이 스킬은 {COMBO_COST_SKILLS.get(selectedSkill.id)} 콤보를 소모하여 발동하는 스킬입니다. 콤보 설정을 확인해주세요.
            </Typography>
          )}
          {healRec && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, mb: 1 }}>
              <TextField
                size="small" type="number" label="대상 수" value={healTargets}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setHealTargets(Number(e.target.value))}
                slotProps={{ htmlInput: { style: { width: 44, textAlign: 'center' }, min: HEAL_TARGETS_MIN, max: HEAL_TARGETS_MAX } }}
              />
              <Typography variant="caption" color="text.secondary">
                자신 포함 · 1인당 배율 ×{healTargetMult(healTargets).toFixed(3)}
              </Typography>
            </Box>
          )}
          {showShareTargets && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, mb: 1 }}>
              <TextField
                size="small" type="number" label="대상 수" value={shareTargets}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setShareTargets(Number(e.target.value))}
                slotProps={{ htmlInput: { style: { width: 44, textAlign: 'center' }, min: SHARE_TARGETS_MIN, max: SHARE_TARGETS_MAX } }}
              />
              <Typography variant="caption" color="text.secondary">
                1마리당 데미지 {(targetShareMult(level, shareTargets) * 100).toFixed(1)}%
              </Typography>
              <InfoTip
                title={
                  <>
                    <InfoTitle>다수 타겟 데미지 분산</InfoTitle>
                    <Box sx={{ mb: 0.5 }}>
                      기본 공격 · 스윙 · 파이널 차지/토스/블로우 · 롤링 스핀은 한 번에 맞은 몬스터가 많을수록 1마리당 데미지가 줄어듭니다.
                      추가 스킬에도 함께 적용됩니다.
                    </Box>
                    <Box sx={{ mb: 0.5 }}>1마리당 배율 = (1 + (대상 수 − 1) × (20 + 레벨 ÷ 10)%) ÷ 대상 수</Box>
                    <Box>스킬의 최대 대상 수를 넘으면 최대 대상 수로 계산합니다. (기본 공격: 레벨 ÷ 20 + 2마리)</Box>
                  </>
                }
              />
            </Box>
          )}
          {/* 추가스킬 (1회 시전 후 잔여 HP 기준으로 방컷 계산) */}
          <Box sx={{ mb: 1 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.25 }}>
              추가 스킬 <Box component="span" sx={{ fontWeight: 400, color: 'text.disabled' }}>· 1회 시전 후 잔여 HP 기준</Box>
            </Typography>
            {preCastInfos.map((p, idx) => (
              <Box key={p.uid} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.25 }}>
                <SkillIcon id={p.id} size={24} />
                <Box component="span" sx={{ fontSize: 12, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: p.ok ? 'text.primary' : 'warning.main' }}>
                  {p.name}{!p.ok && ' (미지원)'}
                </Box>
                {p.blow && (
                  <TextField
                    size="small" type="number" value={p.blow.level}
                    title={`${p.blow.name} 레벨`}
                    onChange={(e) => setPreCastSubLevel(p.uid, clampLevel(Number(e.target.value) || 1, p.blow!.masterLevel))}
                    slotProps={{ htmlInput: { style: { width: 38, textAlign: 'center' }, min: 1, max: p.blow.masterLevel, 'aria-label': `${p.blow.name} 레벨` } }}
                  />
                )}
                {!isBasicAttack(p.id) && (
                  <TextField
                    size="small" type="number" value={p.level}
                    title={p.blow || SWING_COMBOS.has(p.id) ? `${mainPartName(p.id)} 레벨` : undefined}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(p.masterLevel, Number(e.target.value) || 1))
                      setPreCastLevel(p.uid, v)
                    }}
                    slotProps={{ htmlInput: { style: { width: 38, textAlign: 'center' }, min: 1, max: p.masterLevel } }}
                  />
                )}
                <Button size="small" color="inherit" onClick={() => removePreCast(p.uid)} sx={{ minWidth: 24, px: 0.5, lineHeight: 1 }}>×</Button>
              </Box>
            ))}
            <Select<number | ''>
              size="small" displayEmpty value={''}
              onChange={(e) => {
                const id = e.target.value === '' ? '' : Number(e.target.value)
                if (!id) return
                const sk = precastCandidates.find((s) => s.id === id)
                addPreCast(id, sk?.masterLevel ?? 1)
              }}
              sx={{ width: '100%', fontSize: 12, '& .MuiSelect-select': { display: 'flex', alignItems: 'center', gap: 1, py: 0.4 } }}
            >
              <MenuItem value=""><em>＋ 스킬 추가</em></MenuItem>
              {precastCandidates.map((s) => (
                <MenuItem key={s.id} value={s.id} sx={{ fontSize: 12, gap: 1, alignItems: 'center' }}>
                  <SkillIcon id={s.id} size={24} />
                  <Box component="span">{s.description?.name ?? s.id}</Box>
                </MenuItem>
              ))}
            </Select>
          </Box>

          {healRec ? (
            <>
              <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>회복량</Typography>
              <Row label="1인당 HP 회복" value={rng(healRec)} strong />
            </>
          ) : isHeal ? (
            <Typography variant="body2" color="text.disabled">추가 스킬을 빼면 힐 회복량을 보여줍니다.</Typography>
          ) : missingSecondary && !(selectedSkill && usesCapsule(selectedSkill.id)) ? (
            <Typography variant="body2" color="text.disabled">{secondaryPrompt(missingSecondary)}</Typography>
          ) : result === null ? (
            <Typography variant="body2" color="text.disabled">스킬을 선택하세요.</Typography>
          ) : result.unsupported ? (
            <Typography variant="body2" color="warning.main">이 스킬은 아직 지원하지 않습니다.</Typography>
          ) : (
            <>
              {/* 데미지 범위 */}
              <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>데미지 범위</Typography>
              {result.comboParts ? result.comboParts.map((part) => (
                <Row key={part.label} label={part.label} value={rng(part.range)} />
              )) : result.lines > 1 && (
                <Row
                  label={`1회 타격 (${result.lines}타, ${result.coef})`}
                  value={rng(result.lineRange)}
                  note={result.isFist ? <FistStructureTip /> : undefined}
                />
              )}
              <Row
                label={result.lines > 1 ? '총 데미지' : `데미지 (${result.coef})`}
                value={rng(result.totalRange)}
                strong
                note={
                  // 소환수는 속성 반응(약점/반감/무효)까지 붙여 항상 보여준다 — '얼음 약점 (1.50배)'
                  result.summonReaction ? (
                    <Box component="span" sx={{ color: 'success.main', fontWeight: 700, fontSize: 12 }}>
                      {result.elements.length > 0 ? formatElements(result.elements) : result.isMagic ? '무속성' : '물리'}
                      {REACTION_LABEL[result.summonReaction] && ` ${REACTION_LABEL[result.summonReaction]}`}
                      {` (${result.displayMult.toFixed(2)}배)`}
                    </Box>
                  ) : // 무속성 스킬은 배율이 1이라 숨기지만, 속성 스태프 감산이 붙으면 보여준다
                  result.elements.length > 0 || result.displayMult !== 1 ? (
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', color: 'success.main', fontWeight: 700, fontSize: 12 }}>
                      {formatElements(result.elements)} ({result.displayMult.toFixed(2)}배)
                      {result.charge && (
                        <ChargeMultTip state={result.charge} elemAttr={monster.elemAttr} monsterName={monster.koreanName || monster.name} />
                      )}
                    </Box>
                  ) : undefined
                }
              />

              {result.isSummon && (
                <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25, lineHeight: 1.4 }}>
                  {result.demonName && (
                    <Box component="span" sx={{ display: 'block' }}>
                      {/* 파이어 데몬·아이스 데몬 둘 다 받침(ㄴ)으로 끝나 '으로' */}
                      ※ {result.demonName}으로 몬스터 속성을 지우고 {formatElements(result.elements)} 약점을 부여한 상태를 가정합니다.
                    </Box>
                  )}
                  {result.isMagic
                    ? '※ 소환수 1회 공격 데미지입니다. 방어 무시, 크리티컬·데미지 증가 버프·엠플리피케이션 미적용.'
                    : '※ 소환수 1회 공격 데미지입니다. 방어 무시, 크리티컬·데미지 증가 버프 미적용.'}
                </Typography>
              )}

              {selectedSkill && usesCapsule(selectedSkill.id) && (
                <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25, lineHeight: 1.4 }}>
                  ※ 불릿은 데미지에 포함되지 않습니다.
                </Typography>
              )}

              {result.isVenom && (
                <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25, lineHeight: 1.4 }}>
                  {result.displayMult === 0
                    ? '※ 독 반감·무효 몬스터에게는 베놈 데미지가 들어가지 않습니다.'
                    : '※ 중독 1틱 데미지입니다. 크리티컬·독 약점은 적용되지 않습니다.'}
                </Typography>
              )}

              {/* 방컷 확률 (비보스) */}
              {result.nhit && (
                <>
                  <Divider sx={{ my: 0.75 }} />
                  <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.25 }}>
                    방컷 확률 (HP {result.hp.toLocaleString()})
                  </Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.25 }}>
                    {result.hasPreCast && result.nhit.zero >= 0.0005 && <Row label="0방 (추가스킬만)" value={pctFloor(result.nhit.zero)} />}
                    {result.nhit.exact.map((p, i) => (p >= 0.0005 ? <Row key={i} label={`${i + 1}방`} value={pctFloor(p)} /> : null))}
                    {result.nhit.over >= 0.0005 && <Row label="11방+" value={pctFloor(result.nhit.over)} />}
                  </Box>
                  {/* 추가스킬을 넣었을 때 무엇을 세는 타수인지는 아래 preCastNote가 설명한다 */}
                  <Row label="기대 처치 타수" value={result.nhit.over >= 0.9995 ? '알 수 없음' : `${result.nhit.meanHits.toFixed(2)}방`} strong />
                  {preCastNote && (
                    <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25, lineHeight: 1.4 }}>
                      {preCastNote}
                    </Typography>
                  )}
                </>
              )}

              {/* 다음 차징 확킬 (풀차징 빅뱅·피어싱) */}
              {followUp && (
                <>
                  <Divider sx={{ my: 0.75 }} />
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Typography variant="caption" sx={{ fontWeight: 700 }}>다음 차징 확킬</Typography>
                    <InfoTip
                      title={
                        <>
                          <InfoTitle>다음 차징 확킬</InfoTitle>
                          <Box sx={{ mb: 0.5 }}>
                            풀차징으로 한 번 맞힌 뒤, 두 번째 시전을 몇 % 차징하면 2방 안에 처치되는지 보여줍니다.
                          </Box>
                          <Box sx={{ mb: 0.5 }}>
                            <b>확킬 최소 차징</b>은 두 시전 모두 최솟값이 나와도 처치되는 가장 낮은 차징입니다.
                            표의 확률은 그 차징으로 2방 안에 처치될 확률입니다.
                          </Box>
                          <Box>차징 % = ⌊90 × 누른 시간 ÷ 풀차징 시간⌋ + 10 (최소 10% ~ 풀차징 100%)</Box>
                        </>
                      }
                    />
                  </Box>
                  {followUp.oneShot ? (
                    <Typography variant="body2" color="success.main" sx={{ fontWeight: 700 }}>
                      풀차징 1방으로 확킬 — 두 번째 시전이 필요 없습니다.
                    </Typography>
                  ) : (
                    <>
                      <Row
                        label="확킬 최소 차징"
                        value={followUp.sureMin != null ? `${followUp.sureMin}%` : '풀차징으로도 불가'}
                        strong
                      />
                      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.25 }}>
                        {followUp.table.map((t) => (
                          <Row key={t.pct} label={`${t.pct}% 차징`} value={pctFloor(t.prob)} />
                        ))}
                      </Box>
                      {result.hasPreCast && (
                        <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25, lineHeight: 1.4 }}>
                          ※ 추가 스킬 이후 풀차징 1회를 맞힌 상태를 첫 시전으로 봅니다.
                        </Typography>
                      )}
                    </>
                  )}
                </>
              )}

              {/* DPM (패닉/코마/돌진은 미제공) */}
              {!result.noDpm && (
                <>
                  <Divider sx={{ my: 0.75 }} />
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="caption" sx={{ fontWeight: 700 }}>DPM</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {result.isMagic ? '시전속도' : '공격속도'} {result.effStep}단계 ({speedLabel(result.effStep)})
                    </Typography>
                  </Box>
                  {result.dpm != null ? (
                    <>
                      <Row label="DPM" value={Math.round(result.dpm).toLocaleString()} strong />
                      <Row label={SWING_COMBOS.has(selectedSkill?.id ?? 0) ? '분당 연계횟수' : '분당 공격횟수'} value={`${result.apm}회`} />
                      {result.isBoss && result.killSec != null && <Row label="처치 소요(참고)" value={`${result.killSec.toFixed(1)}초`} />}
                    </>
                  ) : (
                    <Typography variant="body2" color="text.disabled">
                      {result.hasPreCast
                        ? '추가스킬을 섞으면 시전 비율이 정해지지 않아 DPM을 산출하지 않습니다.'
                        : '공속 데이터가 없어 DPM을 산출하지 않습니다.'}
                    </Typography>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </CollapsiblePanel>
  )
}

/** 스킬 아이콘. 기본 공격(`/skill-icons/1.png`)은 원작에 아이콘이 없어 게임 단축키 창의 '공격' 버튼을 본떠 만들었다 */
function SkillIcon({ id, size }: { id: number; size: number }) {
  return (
    <Box
      component="img" src={skillIconSrc(id)} alt="" onError={hideOnError}
      sx={{ width: size, height: size, imageRendering: 'pixelated', display: 'block', flexShrink: 0 }}
    />
  )
}

/** 레벨 퀵버튼 — 1 + 10단위 + 마스터 레벨 (예: 마스터 30 → 1·10·20·30, 마스터 15 → 1·10·15) */
function quickLevels(master: number): number[] {
  const set = new Set([1, master])
  for (let v = 10; v < master; v += 10) set.add(v)
  return [...set].sort((a, b) => a - b)
}

/**
 * 메인 스킬 레벨/계수 수정 다이얼로그.
 * 메랜은 스킬 수치가 자주 바뀌는데 인게임에서만 확인돼 스킬북 반영이 늦다 →
 * 레벨을 고르면 스킬북 계수, '계수 직접 입력'을 켜면 입력한 계수로 계산한다.
 * 직접 입력이어도 레벨은 유지된다(타수·숙련도·공속 등 계수 외 수치의 출처).
 */
function SkillLevelDialog({ skill, level, blowLevel, coefOverride, blowCoefOverride, onApply, onClose }: {
  skill: IJobSkill
  level: number
  /** 연계 항목(블로우 + 피니쉬 어택)의 블로우 레벨 — null이면 마스터. 연계가 아니면 무시 */
  blowLevel: number | null
  coefOverride: number | null
  /** 연계 항목의 블로우 계수 직접 입력값 — null이면 스킬북. 연계가 아니면 무시 */
  blowCoefOverride: number | null
  /** blowLevel·blowCoef: 연계 항목이면 고른 블로우 레벨·계수, 아니면 null */
  onApply: (level: number, coef: number | null, blowLevel: number | null, blowCoef: number | null) => void
  onClose: () => void
}) {
  const master = skill.masterLevel
  const [draftLevel, setDraftLevel] = useState(level)
  // blow: 연계 항목의 블로우(레벨 + 계수 입력). levelBlow: 레벨만 받는 블로우 — 연계 항목, 또는 피니쉬 블로우 단독 항목
  const blow = comboSubOf(skill.id)
  const levelBlow = levelSubOf(skill.id)
  const [draftBlowLevel, setDraftBlowLevel] = useState(levelBlow ? clampLevel(blowLevel ?? levelBlow.masterLevel, levelBlow.masterLevel) : 1)
  const blowAtt = blow ? skillAttackAt(blow, draftBlowLevel) : null
  const faName = levelBlow ? mainPartName(skill.id) : ''
  // 아란 스윙 연계 — 레벨·계수가 어느 스킬 것인지 이름을 붙인다. 3연계의 더블 스윙은 마스터 고정이라 안내만 한다
  const swingCombo = SWING_COMBOS.get(skill.id)
  const swingMainName = swingCombo ? mainPartName(skill.id) : ''
  const swingFixed = swingCombo?.subId != null ? findSkillById(swingCombo.subId) : undefined
  // 더블/트리플 스윙(아란): 풀 스윙·오버 스윙이 켜져 있으면 계수는 그 패시브 레벨을 따른다 — 이 스킬의 레벨과 무관
  const activeBuffs = useBuildStore((s) => s.activeBuffs)
  // 블로우 계수 직접 입력 (블로우는 마법이라 기본 공격력)
  const [blowCustom, setBlowCustom] = useState(blowCoefOverride != null)
  const [blowCoefText, setBlowCoefText] = useState(String(blowCoefOverride ?? blowAtt?.spellAtk ?? ''))
  const blowCoefNum = Number(blowCoefText)
  const blowCoefValid = blowCoefText.trim() !== '' && Number.isFinite(blowCoefNum) && blowCoefNum > 0
  const [custom, setCustom] = useState(coefOverride != null)
  const att = skillAttackAt(skill, draftLevel)
  const isMagic = att?.kind === 'magic'
  // 힐은 데미지 계수가 없고 회복력%가 계수다
  const isHeal = skill.id === HEAL_SKILL_ID
  const swing = swingUpgradeFor(mainSkillId(skill.id), activeBuffs)
  const swingName = swing ? findSkillById(swing.upgradeId)?.description?.name ?? '' : ''
  const levelCoef = isHeal ? skillNumAt(HEAL_SKILL_ID, draftLevel, 'hp') : swing ? swing.damage : att ?(isMagic ? finishAttackSpellAtk(skill.id, att.spellAtk, levelBlow ? draftBlowLevel : null) : att.skillPercent) : 0
  // 입력 중 빈칸을 허용하려고 문자열로 들고 있는다. 처음 켤 때는 현재 레벨 계수로 채운다.
  const [coefText, setCoefText] = useState(String(coefOverride ?? levelCoef))
  const coefNum = Number(coefText)
  const coefValid = coefText.trim() !== '' && Number.isFinite(coefNum) && coefNum > 0
  const clampLv = (v: number) => Math.max(1, Math.min(master, v))
  const isSummon = !!att?.summon
  const fmt = (v: number) => (isMagic ? `기본 공격력 ${v}` : isSummon ? `공격력 ${v}` : `${v}%`)

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <SkillIcon id={skill.id} size={32} />
        {skill.description?.name ?? skill.id}
      </DialogTitle>
      <DialogContent>
        <Box sx={{ px: 1 }}>
          {levelBlow && !blow && (
            <>
              <LevelPicker
                label={`${levelBlow.description?.name ?? ''} 레벨`} level={draftBlowLevel} master={levelBlow.masterLevel} onChange={setDraftBlowLevel}
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                앞서 쓴 블로우 레벨에 따라 {faName} 기본 공격력이 달라집니다
              </Typography>
              <Divider sx={{ my: 1.5 }} />
            </>
          )}
          {blow && (
            <>
              <LevelPicker
                label={`${blow.description?.name ?? ''} 레벨`} level={draftBlowLevel} master={blow.masterLevel} onChange={setDraftBlowLevel}
              />
              <Typography variant="body2" color={blowCustom ? 'text.disabled' : 'success.main'} sx={{ mt: 0.5 }}>
                Lv.{draftBlowLevel} 계수: {blowAtt ? `기본 공격력 ${blowAtt.spellAtk}` : '—'}
              </Typography>
              <CoefOverrideInput
                checked={blowCustom} onToggle={setBlowCustom}
                text={blowCoefText} onText={setBlowCoefText} valid={blowCoefValid}
                fieldLabel="기본 공격력" unit="기본 공격력"
              />
              <Divider sx={{ my: 1.5 }} />
            </>
          )}
          {!isBasicAttack(skill.id) && (
            <LevelPicker
              label={levelBlow ? `${faName} 레벨` : swingCombo ? `${swingMainName} 레벨` : '스킬 레벨'} level={draftLevel} master={master} onChange={(v) => setDraftLevel(clampLv(v))}
            />
          )}
          <Typography variant="body2" color={custom ? 'text.disabled' : 'success.main'} sx={{ mt: 0.5 }}>
            {swing
              ? `${swingName} Lv.${swing.level} 계수: ${fmt(levelCoef)}${swing.attackCount > 1 ? ` · ${swing.attackCount}타` : ''}`
              : `${isBasicAttack(skill.id) ? '' : `Lv.${draftLevel} `}계수: ${att || isHeal ? fmt(levelCoef) : '—'}`}
          </Typography>

          {swingFixed && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {swingFixed.description?.name}은 {swingMainName}의 선행 스킬이라 마스터(Lv.{swingFixed.masterLevel})로 고정됩니다
            </Typography>
          )}

          {!levelBlow && <Divider sx={{ my: 1.5 }} />}
          <CoefOverrideInput
            checked={custom} onToggle={setCustom}
            skillName={swingMainName}
            text={coefText} onText={setCoefText} valid={coefValid}
            fieldLabel={isHeal ? '회복력 (%)' : isMagic ? '기본 공격력' : isSummon ? '공격력' : '데미지 (%)'}
            unit={isHeal ? '회복력 %' : isMagic ? '기본 공격력' : isSummon ? '공격력' : '데미지 %'}
            levelNote={!isHeal && !isBasicAttack(skill.id)}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">취소</Button>
        <Button
          variant="contained"
          disabled={(custom && !coefValid) || (!!blow && blowCustom && !blowCoefValid)}
          onClick={() => onApply(
            draftLevel, custom ? coefNum : null,
            levelBlow ? draftBlowLevel : null, blow && blowCustom ? blowCoefNum : null,
          )}
        >
          적용
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/** '계수 직접 입력' 스위치 + 입력칸 — 연계 항목은 블로우·피니쉬 어택이 하나씩 쓴다 */
function CoefOverrideInput({ checked, onToggle, text, onText, valid, fieldLabel, unit, levelNote = true, skillName = '' }: {
  checked: boolean
  /** 연계 항목에서 어느 스킬의 계수인지 스위치 라벨 앞에 붙이는 이름 */
  skillName?: string
  onToggle: (on: boolean) => void
  text: string
  onText: (text: string) => void
  valid: boolean
  /** 입력칸 라벨 (예: '기본 공격력', '데미지 (%)') */
  fieldLabel: string
  /** 안내 문구 속 계수 이름 (예: '데미지 %') */
  unit: string
  /** 계수 외 수치는 레벨 기준이라는 안내를 붙일지 (힐은 끈다) */
  levelNote?: boolean
}) {
  return (
    <>
      <FormControlLabel
        control={<Switch checked={checked} onChange={(e) => onToggle(e.target.checked)} />}
        label={skillName ? `${skillName} 계수 직접 입력` : '계수 직접 입력'}
      />
      {checked && (
        <>
          <TextField
            size="small" type="number" fullWidth autoFocus
            label={fieldLabel}
            value={text}
            onChange={(e) => onText(e.target.value)}
            error={!valid}
            helperText={valid ? undefined : '0보다 큰 값을 입력하세요'}
            slotProps={{ htmlInput: { min: 1 } }}
            sx={{ mt: 0.5 }}
          />
          <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.5, lineHeight: 1.4 }}>
            인게임 스킬 설명의 {unit}를 입력하세요.
            {levelNote && ' 타수·숙련도·공격속도 등 계수 외 수치는 위에서 선택한 레벨 기준으로 계산됩니다.'}
          </Typography>
        </>
      )}
    </>
  )
}

/** 레벨 고르기 — 빠른 레벨 버튼 + −/슬라이더/＋ (마스터 레벨이 1이면 레벨 표시만) */
function LevelPicker({ label, level, master, onChange }: {
  label: string
  level: number
  master: number
  onChange: (level: number) => void
}) {
  const set = (v: number) => onChange(clampLevel(v, master))
  return (
    <>
      <Typography variant="body2" gutterBottom>{label}: {level} / {master}</Typography>
      {master > 1 && (
        <>
          <Box sx={{ display: 'flex', gap: 0.5, mb: 1 }}>
            {quickLevels(master).map((v) => (
              <Button
                key={v} size="small"
                variant={level === v ? 'contained' : 'outlined'}
                onClick={() => set(v)}
                sx={{ minWidth: 0, flex: 1, py: 0.25 }}
              >
                {v}
              </Button>
            ))}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Button size="small" variant="outlined" onClick={() => set(level - 1)} disabled={level <= 1} sx={{ minWidth: 32, px: 0 }}>−</Button>
            <Slider min={1} max={master} value={level} onChange={(_, v) => set(v as number)} valueLabelDisplay="auto" />
            <Button size="small" variant="outlined" onClick={() => set(level + 1)} disabled={level >= master} sx={{ minWidth: 32, px: 0 }}>＋</Button>
          </Box>
        </>
      )}
    </>
  )
}

function Row({ label, value, strong = false, note }: {
  label: string
  value: string
  strong?: boolean
  /** 라벨 뒤에 붙는 부가 표기 (속성 등) */
  note?: React.ReactNode
}) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, px: 1, py: 0.1 }}>
      <Typography variant="body2" color="text.secondary" sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, minWidth: 0 }}>
        <Box component="span">{label}</Box>
        {note}
      </Typography>
      <Typography variant="body2" sx={{ whiteSpace: 'nowrap', fontWeight: strong ? 700 : 500, color: strong ? 'error.main' : 'text.primary' }}>{value}</Typography>
    </Box>
  )
}
