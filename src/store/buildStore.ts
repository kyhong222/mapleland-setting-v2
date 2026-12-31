/**
 * 현재 작업 중인 빌드 (Zustand + localStorage 영속화).
 *
 * 직업 게이트 + 레벨 + 기본스탯(AP) + 장착(인벤토리 아이템 id 참조).
 *
 * 모험가 AP 정책:
 *  - 레벨: 최소 1(입력 편의), 최대 200
 *  - AP = 4 + 레벨*5 + (≥70:+5) + (≥120:+5)
 *  - 스탯 기본값 4, 주스탯만 편집금지(나머지 자유 편집), 주스탯은 남은 AP 자동 배정
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { JOBS } from '../domain/jobs'
import type { JobId } from '../domain/jobs'
import type { BaseStats, StatId } from '../domain/stats'
import { STAT_BASE, STAT_IDS, totalAP, minLevelForClass, maxLevelForOrder, statDefaults, statMinimums } from '../domain/stats'
import { defaultBuffLevel, effectiveMasterLevel, STACKS_MAX, STACKS_MIN } from '../domain/buff'
import { baseLevelOf } from '../domain/resource'
import { getBuff, pinnedBy } from '../data/buff'
import type { EquipInstance } from './equipInstance'
import type { ChargeElement } from '../domain/paladinCharge'
import type { NhitSelection } from './nhitStore'
import type { InventoryItem } from './inventoryStore'

/** 팔라딘 차지 UI 상태: 메인차지(원소+레벨) + 보조차지(썬더, 레벨) */
export interface ChargeUiState {
  mainOn: boolean
  mainElement: ChargeElement
  mainLevel: number
  subOn: boolean
  subLevel: number
}

export const DEFAULT_CHARGE: ChargeUiState = { mainOn: false, mainElement: 'fire', mainLevel: 30, subOn: false, subLevel: 30 }

export interface BuildSnapshot {
  jobId: JobId
  level: number
  baseStats: BaseStats
  equipped: Partial<Record<EquipInstance, string>>
  /** 활성 버프(토글): 영메·메용 + 직업특화 패시브. buffId → 레벨 */
  activeBuffs: Record<string, number>
  /** 적용된 버프(도핑/개인/파티): buffId → 레벨. 능력치별 최댓값으로 합산 */
  appliedBuffs: Record<string, number>
  /** 도핑 목록(꺼진 항목 포함): buffId → 레벨. 구버전 스냅샷엔 없음 → appliedBuffs로 채운다 */
  dopingList?: Record<string, number>
  /** 무기 마스터리/엑스퍼트 레벨: buffId → 레벨(없으면 마스터). 장착 주무기 일치 시 자동 적용 */
  masteryLevels: Record<string, number>
  /** 기본(맨몸) HP/MP — 미입력(null)이면 최종 HP/MP를 표기하지 않는다. 구버전 스냅샷엔 없음 */
  baseHp?: number | null
  baseMp?: number | null
  /** 위 값을 입력한 시점의 레벨. 레벨 기록 이전 스냅샷엔 없다 → 읽을 때 snap.level로 본다 */
  baseHpLevel?: number | null
  baseMpLevel?: number | null
  /** 팔라딘 차지 (구버전 스냅샷엔 없음) */
  charge?: ChargeUiState
  /** 중첩형 버프의 중첩 수 — 아란 콤보 (구버전 스냅샷엔 없음 → 최대 중첩) */
  buffStacks?: Record<string, number>
  /** 선택 대상 몬스터 (null = 미선택). 구버전 스냅샷엔 없음 */
  selectedMobId?: number | null
  /** n방컷 스킬 선택 (구버전 스냅샷엔 없음) */
  nhit?: NhitSelection
  /** 개인 인벤토리 — 슬롯을 따라다닌다. 공용 인벤토리는 저장하지 않는다 */
  personalItems?: InventoryItem[]
  /** @deprecated v0 스냅샷 하위호환용 (읽기 전용). appliedBuffs로 마이그레이션됨 */
  commonSlots?: Record<string, string>
  /** @deprecated v0 스냅샷 하위호환용 (읽기 전용). appliedBuffs로 마이그레이션됨 */
  commonLevels?: Record<string, number>
}

/**
 * 클라우드 동기화용 빌드 상태 전체. docs/cloud-sync.md §4
 *
 * `BuildSnapshot`(저장슬롯)과 달리 `masteryOff`·`buffLevels`·`statsTouched`까지 담는다.
 * 저장슬롯은 "빌드를 보관했다가 꺼내는" 것이라 loadSnapshot이 이 셋을 초기화해도 되지만,
 * 클라우드는 "다른 기기에서 보던 화면을 이어서 보는" 것이라 화면 상태가 그대로 옮겨져야 한다.
 * 특히 masteryOff(무기 마스터리 개별 해제)가 빠지면 다른 기기에서 공격력이 조용히 달라진다.
 */
export interface BuildPersisted {
  jobId: JobId | null
  level: number
  baseStats: BaseStats
  equipped: Partial<Record<EquipInstance, string>>
  activeBuffs: Record<string, number>
  appliedBuffs: Record<string, number>
  /** 구버전 payload엔 없다 → appliedBuffs로 채운다 */
  dopingList?: Record<string, number>
  masteryLevels: Record<string, number>
  baseHp: number | null
  baseMp: number | null
  baseHpLevel: number | null
  baseMpLevel: number | null
  buffLevels: Record<string, number>
  masteryOff: Record<string, boolean>
  statsTouched: boolean
  charge: ChargeUiState
  /** 구버전 payload엔 없다 → {} (최대 중첩) */
  buffStacks?: Record<string, number>
}

export interface BuildState {
  jobId: JobId | null
  level: number
  baseStats: BaseStats
  equipped: Partial<Record<EquipInstance, string>>
  activeBuffs: Record<string, number>
  /**
   * 켜진 도핑/개인/파티 버프: buffId → 레벨. 능력치별 최댓값으로 합산한다.
   * 계산은 전부 이것만 본다 — 꺼진 항목은 dopingList에만 남는다.
   */
  appliedBuffs: Record<string, number>
  /**
   * 도핑 목록(편집으로 고른 버프, 꺼진 것 포함): buffId → 레벨 기억.
   * 항상 appliedBuffs ⊆ dopingList이고, 켜진 항목의 레벨은 둘이 같다.
   */
  dopingList: Record<string, number>
  masteryLevels: Record<string, number>
  /**
   * 기본(맨몸) HP/MP. 레벨업 랜덤 증가·AP·HP증가 패시브로 정해져 유도가 불가능해서,
   * 사용자가 인게임 표시값을 넣으면 역산(domain/resource.baseFromShown)해 여기에 보관한다.
   * null = 미입력.
   */
  baseHp: number | null
  baseMp: number | null
  /**
   * 위 값을 입력한 시점의 레벨. 맨몸 HP/MP는 레벨을 올리면 같이 오르는데 그 증가량이
   * 랜덤이라 유도할 수 없어서, 레벨이 달라지면 보관값을 최종치로 쓸 수 없다
   * (domain/resource.ts 참고). 값과 항상 짝으로 움직인다 — setBaseResources가 함께 찍는다.
   */
  baseHpLevel: number | null
  baseMpLevel: number | null
  /** 토글 버프의 레벨 기억 (on/off와 무관하게 유지 — 껐다 켜도 레벨 보존) */
  buffLevels: Record<string, number>
  /** 비활성화한 무기 마스터리 (기본은 무기 장착 시 자동 적용, 여기 있으면 제외) */
  masteryOff: Record<string, boolean>
  /**
   * 사용자가 스탯을 직접 만졌는지. false면 재배분 시 직업 기본값(도적 DEX 25 /
   * 해적 DEX 20)을 하한으로 다시 확보한다. 레벨 1에서는 AP가 모자라 기본값을
   * 못 채우는데, 이 플래그가 없으면 잘린 값이 레벨을 올려도 그대로 남는다.
   */
  statsTouched: boolean
  /** 팔라딘 차지 (메인/보조) */
  charge: ChargeUiState
  /**
   * 중첩형 버프의 중첩 수: 키 → 수 (domain/buff.ts BuffStacks).
   * 없는 키는 최대 중첩으로 본다. 아란 콤보 어빌리티·콤보 크리티컬이 'aranCombo' 하나를 공유한다.
   */
  buffStacks: Record<string, number>

  selectJob: (id: JobId) => void
  reset: () => void
  setLevel: (n: number) => void
  /** 능력치 값 설정 (주스탯은 편집금지 — 남은 AP로 자동 재계산) */
  setStat: (stat: StatId, value: number) => void
  equip: (inst: EquipInstance, invId: string) => void
  unequip: (inst: EquipInstance) => void
  unequipByInvId: (invId: string) => void
  /** 인벤토리에 없는 id를 가리키는 장착 칸을 비운다 (스냅샷·클라우드 복원 직후 — snapshot.ts) */
  pruneEquipped: (validIds: ReadonlySet<string>) => void
  /** 버프 on/off 토글 (켤 때 스킬은 마스터레벨, 아이템은 1) */
  toggleBuff: (id: string) => void
  /** 활성 버프의 레벨 조정 (비활성이면 무시) */
  setBuffLevel: (id: string, level: number) => void
  /** 도핑 목록에 추가하고 켠다 (이미 있으면 무시 — 같은 버프 중복 불가) */
  addBuff: (id: string) => void
  /** 도핑 목록에서 제거 (켜져 있으면 함께 끈다) */
  removeBuff: (id: string) => void
  /** 도핑 목록 항목의 레벨 조정 (목록에 없으면 무시). 켜져 있으면 적용 레벨도 바뀐다 */
  setAppliedLevel: (id: string, level: number) => void
  /** 도핑 목록 항목 on/off (목록에 없으면 무시) */
  toggleDoping: (id: string) => void
  /**
   * 도핑 목록 편집 결과를 통째로 반영 — buffId → 레벨.
   * 빠진 항목은 목록·적용에서 지우고, 새로 들어온 항목은 켜서 넣는다. 남은 항목은 on/off를 유지한다.
   */
  setDopingList: (next: Record<string, number>) => void
  /** 무기 마스터리/엑스퍼트 레벨 조정 */
  setMasteryLevel: (id: string, level: number) => void
  /** 무기 마스터리 on/off 토글 (off면 자동 적용에서 제외) */
  toggleMastery: (id: string) => void
  /** 팔라딘 차지 상태 부분 갱신 */
  setCharge: (patch: Partial<ChargeUiState>) => void
  /** 중첩 수 설정 (같은 키를 쓰는 버프가 함께 바뀐다) */
  setBuffStacks: (key: string, n: number) => void
  /** 기본(맨몸) HP/MP 설정 (null = 미입력으로 되돌림). 현재 레벨도 함께 기록한다 */
  setBaseResources: (patch: { hp?: number | null; mp?: number | null }) => void
  snapshot: () => BuildSnapshot | null
  loadSnapshot: (snap: BuildSnapshot) => void
  /** 클라우드 동기화용 — 화면 상태 전체 (BuildPersisted 주석 참고) */
  captureFull: () => BuildPersisted
  /** 클라우드 동기화용 — captureFull 결과를 그대로 되돌린다 */
  restoreFull: (p: BuildPersisted) => void
}

const baseFour = (): BaseStats => ({ STR: STAT_BASE, DEX: STAT_BASE, INT: STAT_BASE, LUK: STAT_BASE })

/**
 * current 값 기준으로 AP 한도 내 재배분 — 비주스탯=입력값, 주스탯=남은 AP.
 * 직업군 하한(도적 DEX 25) 아래로는 내려가지 않는다. 해적 DEX는 4까지 허용이라
 * current를 그대로 존중한다. 하한 몫도 AP에서 나가므로 순수 스탯합은 동일하다.
 */
function recomputeStats(jobId: JobId, level: number, current: BaseStats, touched: boolean): BaseStats {
  const job = JOBS[jobId]
  const ap = totalAP(level, job.order)
  // 손대지 않았으면 직업 기본값까지 다시 끌어올린다
  const mins = touched ? statMinimums(job.classId) : statDefaults(job.classId)
  const next = baseFour()
  let used = 0
  for (const stat of STAT_IDS) {
    if (stat === job.primaryStat) continue
    const desired = Math.max(mins[stat], Math.floor(current[stat] ?? mins[stat]))
    const alloc = Math.min(desired - STAT_BASE, Math.max(0, ap - used))
    next[stat] = STAT_BASE + Math.max(0, alloc)
    used += Math.max(0, alloc)
  }
  next[job.primaryStat] = STAT_BASE + Math.max(0, ap - used)
  return next
}

/**
 * v0(공통버프 8슬롯) → v1(적용 버프 목록) 마이그레이션.
 * commonSlots에 선택된 buffId들을 commonLevels 레벨과 함께 appliedBuffs로 옮긴다.
 */
function migrateApplied(src: {
  appliedBuffs?: Record<string, number>
  commonSlots?: Record<string, string>
  commonLevels?: Record<string, number>
}): Record<string, number> {
  if (src.appliedBuffs) return { ...src.appliedBuffs }
  const out: Record<string, number> = {}
  const slots = src.commonSlots ?? {}
  const levels = src.commonLevels ?? {}
  for (const id of new Set(Object.values(slots))) {
    if (!id) continue
    const b = getBuff(id)
    out[id] = levels[id] ?? (b ? defaultBuffLevel(b) : 1)
  }
  return out
}

/** 도핑 목록 복원 — 구버전 데이터엔 목록이 없으니 켜진 것(appliedBuffs)으로 채우고, 켜진 항목 레벨이 우선한다 */
function mergeDopingList(list: Record<string, number> | undefined, applied: Record<string, number>): Record<string, number> {
  return { ...(list ?? {}), ...applied }
}

/** 버프 레벨을 1~직업 상한으로 자른다 */
function clampBuffLevel(id: string, level: number, jobId: JobId | null): number {
  const b = getBuff(id)
  const max = b ? effectiveMasterLevel(b, jobId) : 1
  return Math.max(1, Math.min(max, Math.floor(level) || 1))
}

export const useBuildStore = create<BuildState>()(
  persist(
    (set, get) => ({
      jobId: null,
      level: 1,
      baseStats: baseFour(),
      equipped: {},
      activeBuffs: {},
      appliedBuffs: {},
      dopingList: {},
      masteryLevels: {},
      buffLevels: {},
      masteryOff: {},
      statsTouched: false,
      charge: DEFAULT_CHARGE,
      buffStacks: {},
      baseHp: null,
      baseMp: null,
      baseHpLevel: null,
      baseMpLevel: null,

      selectJob: (id) =>
        set((s) => {
          if (s.jobId !== null) return s
          const level = minLevelForClass(JOBS[id].classId, JOBS[id].order)
          return { jobId: id, level, baseStats: recomputeStats(id, level, statDefaults(JOBS[id].classId), false), statsTouched: false }
        }),
      reset: () => set({ jobId: null, level: 1, baseStats: baseFour(), equipped: {}, activeBuffs: {}, appliedBuffs: {}, dopingList: {}, masteryLevels: {}, buffLevels: {}, masteryOff: {}, statsTouched: false, charge: DEFAULT_CHARGE, buffStacks: {}, baseHp: null, baseMp: null, baseHpLevel: null, baseMpLevel: null }),
      setLevel: (n) =>
        set((s) => {
          const min = s.jobId ? minLevelForClass(JOBS[s.jobId].classId, JOBS[s.jobId].order) : 1
          const max = s.jobId ? maxLevelForOrder(JOBS[s.jobId].order) : maxLevelForOrder()
          const level = Math.max(min, Math.min(max, Math.floor(n) || min))
          const baseStats = s.jobId ? recomputeStats(s.jobId, level, s.baseStats, s.statsTouched) : s.baseStats
          return { level, baseStats }
        }),
      setStat: (stat, value) =>
        set((s) => {
          if (!s.jobId) return s
          if (stat === JOBS[s.jobId].primaryStat) return s
          const min = statMinimums(JOBS[s.jobId].classId)[stat]
          const draft = { ...s.baseStats, [stat]: Math.max(min, Math.floor(value) || min) }
          return { baseStats: recomputeStats(s.jobId, s.level, draft, true), statsTouched: true }
        }),
      equip: (inst, invId) =>
        set((s) => {
          const equipped: Partial<Record<EquipInstance, string>> = {}
          for (const [k, v] of Object.entries(s.equipped) as [EquipInstance, string][]) {
            if (v !== invId) equipped[k] = v
          }
          equipped[inst] = invId
          return { equipped }
        }),
      unequip: (inst) =>
        set((s) => {
          const equipped = { ...s.equipped }
          delete equipped[inst]
          return { equipped }
        }),
      unequipByInvId: (invId) =>
        set((s) => {
          const equipped: Partial<Record<EquipInstance, string>> = {}
          for (const [k, v] of Object.entries(s.equipped) as [EquipInstance, string][]) {
            if (v !== invId) equipped[k] = v
          }
          return { equipped }
        }),
      pruneEquipped: (validIds) =>
        set((s) => {
          const entries = Object.entries(s.equipped) as [EquipInstance, string][]
          if (entries.every(([, v]) => validIds.has(v))) return s
          const equipped: Partial<Record<EquipInstance, string>> = {}
          for (const [k, v] of entries) if (validIds.has(v)) equipped[k] = v
          return { equipped }
        }),
      toggleBuff: (id) =>
        set((s) => {
          const active = { ...s.activeBuffs }
          const levels = { ...s.buffLevels }
          if (id in active) {
            // 상위 토글이 고정 중이면 끌 수 없다 (오버 스윙 → 풀 스윙)
            if (pinnedBy(id, active)) return s
            levels[id] = active[id] // 끄기 전 레벨 기억
            delete active[id]
          } else {
            const b = getBuff(id)
            // 배타 그룹(트랜스폼/슈퍼트랜스폼): 같은 그룹의 다른 활성 버프를 끈다
            const group = b && b.type === 'skill' ? b.exclusiveGroup : undefined
            if (group) {
              for (const other of Object.keys(active)) {
                const ob = getBuff(other)
                if (ob && ob.type === 'skill' && ob.exclusiveGroup === group) {
                  levels[other] = active[other]
                  delete active[other]
                }
              }
            }
            const eff = b ? effectiveMasterLevel(b, s.jobId) : 1
            active[id] = Math.min(levels[id] ?? (b ? defaultBuffLevel(b, s.jobId) : 1), eff) // 기억된 레벨 복원(직업 상한 클램프)
            // 하위 토글 고정: 선행 조건(하위 마스터)대로 하위도 그 레벨로 켠다. 기억 레벨은 건드리지 않는다
            const pin = b && b.type === 'skill' ? b.pins : undefined
            if (pin) active[pin.id] = pin.level
          }
          return { activeBuffs: active, buffLevels: levels }
        }),
      setBuffLevel: (id, level) =>
        set((s) => {
          const b = getBuff(id)
          const max = b ? effectiveMasterLevel(b, s.jobId) : 1
          const n = Math.floor(level)
          // 상위 토글이 고정 중이면 레벨을 바꿀 수 없다
          if (pinnedBy(id, s.activeBuffs)) return s
          const lv = Math.max(0, Math.min(max, Number.isFinite(n) ? n : 0))
          const levels = { ...s.buffLevels, [id]: lv }
          const active = id in s.activeBuffs ? { ...s.activeBuffs, [id]: lv } : s.activeBuffs
          return { buffLevels: levels, activeBuffs: active }
        }),
      addBuff: (id) =>
        set((s) => {
          const list = s.dopingList ?? {}
          if (id in list || id in s.appliedBuffs) return s
          const b = getBuff(id)
          if (!b) return s
          const lv = defaultBuffLevel(b, s.jobId)
          return { appliedBuffs: { ...s.appliedBuffs, [id]: lv }, dopingList: { ...list, [id]: lv } }
        }),
      removeBuff: (id) =>
        set((s) => {
          const list = s.dopingList ?? {}
          if (!(id in s.appliedBuffs) && !(id in list)) return s
          const applied = { ...s.appliedBuffs }
          const nextList = { ...list }
          delete applied[id]
          delete nextList[id]
          return { appliedBuffs: applied, dopingList: nextList }
        }),
      setAppliedLevel: (id, level) =>
        set((s) => {
          const list = s.dopingList ?? {}
          if (!(id in s.appliedBuffs) && !(id in list)) return s
          const lv = clampBuffLevel(id, level, s.jobId)
          return {
            dopingList: { ...list, [id]: lv },
            appliedBuffs: id in s.appliedBuffs ? { ...s.appliedBuffs, [id]: lv } : s.appliedBuffs,
          }
        }),
      toggleDoping: (id) =>
        set((s) => {
          const list = s.dopingList ?? {}
          if (id in s.appliedBuffs) {
            // 끌 때 레벨은 목록에 남겨 둔다
            const applied = { ...s.appliedBuffs }
            const lv = applied[id]
            delete applied[id]
            return { appliedBuffs: applied, dopingList: { ...list, [id]: lv } }
          }
          if (!(id in list)) return s
          return { appliedBuffs: { ...s.appliedBuffs, [id]: list[id] } }
        }),
      setDopingList: (next) =>
        set((s) => {
          const prev = mergeDopingList(s.dopingList, s.appliedBuffs)
          const list: Record<string, number> = {}
          const applied: Record<string, number> = {}
          for (const [id, level] of Object.entries(next)) {
            if (!getBuff(id)) continue
            const lv = clampBuffLevel(id, level, s.jobId)
            list[id] = lv
            // 새 항목은 켜서 넣고, 원래 있던 항목은 on/off를 유지한다
            if (!(id in prev) || id in s.appliedBuffs) applied[id] = lv
          }
          return { dopingList: list, appliedBuffs: applied }
        }),
      setMasteryLevel: (id, level) =>
        set((s) => {
          const b = getBuff(id)
          const max = b ? effectiveMasterLevel(b, s.jobId) : 1
          const lv = Math.max(1, Math.min(max, Math.floor(level) || 1))
          return { masteryLevels: { ...s.masteryLevels, [id]: lv } }
        }),
      toggleMastery: (id) =>
        set((s) => {
          const next = { ...s.masteryOff }
          if (next[id]) delete next[id]
          else next[id] = true
          return { masteryOff: next }
        }),
      setCharge: (patch) => set((s) => ({ charge: { ...(s.charge ?? DEFAULT_CHARGE), ...patch } })),
      setBuffStacks: (key, n) => set((s) => ({ buffStacks: { ...(s.buffStacks ?? {}), [key]: Math.max(STACKS_MIN, Math.min(STACKS_MAX, Math.floor(n) || STACKS_MIN)) } })),
      setBaseResources: (patch) =>
        set((s) => ({
          baseHp: patch.hp === undefined ? s.baseHp : patch.hp,
          baseMp: patch.mp === undefined ? s.baseMp : patch.mp,
          // 값을 건드릴 때만 레벨도 같이 찍는다 — 지우면 레벨도 지워 짝을 유지한다
          baseHpLevel: patch.hp === undefined ? s.baseHpLevel : patch.hp === null ? null : s.level,
          baseMpLevel: patch.mp === undefined ? s.baseMpLevel : patch.mp === null ? null : s.level,
        })),
      snapshot: () => {
        const { jobId, level, baseStats, equipped, activeBuffs, appliedBuffs, dopingList, masteryLevels, charge, buffStacks, baseHp, baseMp, baseHpLevel, baseMpLevel } = get()
        return jobId === null
          ? null
          : {
              jobId,
              level,
              baseStats,
              equipped,
              activeBuffs,
              appliedBuffs,
              dopingList: mergeDopingList(dopingList, appliedBuffs),
              masteryLevels,
              charge: charge ?? DEFAULT_CHARGE,
              buffStacks: { ...(buffStacks ?? {}) },
              baseHp,
              baseMp,
              baseHpLevel,
              baseMpLevel,
            }
      },
      captureFull: () => {
        const s = get()
        return {
          jobId: s.jobId,
          level: s.level,
          baseStats: { ...s.baseStats },
          equipped: { ...s.equipped },
          activeBuffs: { ...s.activeBuffs },
          appliedBuffs: { ...s.appliedBuffs },
          dopingList: mergeDopingList(s.dopingList, s.appliedBuffs),
          masteryLevels: { ...s.masteryLevels },
          baseHp: s.baseHp,
          baseMp: s.baseMp,
          baseHpLevel: s.baseHpLevel,
          baseMpLevel: s.baseMpLevel,
          buffLevels: { ...s.buffLevels },
          masteryOff: { ...s.masteryOff },
          statsTouched: s.statsTouched,
          charge: { ...(s.charge ?? DEFAULT_CHARGE) },
          buffStacks: { ...(s.buffStacks ?? {}) },
        }
      },
      restoreFull: (p) => {
        const level = p.level ?? 1
        set({
          // 서버에서 온 값이라 필드가 빠져 있을 수 있다 — 전부 기본값을 깔고 받는다
          jobId: p.jobId ?? null,
          level,
          baseStats: { ...baseFour(), ...(p.baseStats ?? {}) },
          equipped: { ...(p.equipped ?? {}) },
          activeBuffs: { ...(p.activeBuffs ?? {}) },
          appliedBuffs: { ...(p.appliedBuffs ?? {}) },
          dopingList: mergeDopingList(p.dopingList, p.appliedBuffs ?? {}),
          masteryLevels: { ...(p.masteryLevels ?? {}) },
          baseHp: p.baseHp ?? null,
          baseMp: p.baseMp ?? null,
          baseHpLevel: baseLevelOf(p.baseHp, p.baseHpLevel, level),
          baseMpLevel: baseLevelOf(p.baseMp, p.baseMpLevel, level),
          buffLevels: { ...(p.buffLevels ?? p.activeBuffs ?? {}) },
          masteryOff: { ...(p.masteryOff ?? {}) },
          statsTouched: p.statsTouched ?? true,
          charge: { ...DEFAULT_CHARGE, ...(p.charge ?? {}) },
          buffStacks: { ...(p.buffStacks ?? {}) },
        })
      },
      loadSnapshot: (snap) => {
        const appliedBuffs = migrateApplied(snap)
        set({
          jobId: snap.jobId,
          level: snap.level,
          baseStats: { ...snap.baseStats },
          equipped: { ...snap.equipped },
          activeBuffs: { ...(snap.activeBuffs ?? {}) },
          appliedBuffs,
          dopingList: mergeDopingList(snap.dopingList, appliedBuffs),
          masteryLevels: { ...(snap.masteryLevels ?? {}) },
          buffLevels: { ...(snap.activeBuffs ?? {}) },
          masteryOff: {},
          statsTouched: true,
          charge: { ...(snap.charge ?? DEFAULT_CHARGE) },
          buffStacks: { ...(snap.buffStacks ?? {}) },
          baseHp: snap.baseHp ?? null,
          baseMp: snap.baseMp ?? null,
          baseHpLevel: baseLevelOf(snap.baseHp, snap.baseHpLevel, snap.level),
          baseMpLevel: baseLevelOf(snap.baseMp, snap.baseMpLevel, snap.level),
        })
      },
    }),
    {
      name: 'mlsv2:build',
      version: 4,
      migrate: (persisted, version) => {
        const state = persisted as Partial<BuildState> & {
          commonSlots?: Record<string, string>
          commonLevels?: Record<string, number>
        }
        // v0(공통버프 8슬롯) → v1(적용 버프 목록)
        if (version < 1 && state) {
          state.appliedBuffs = migrateApplied(state)
          delete state.commonSlots
          delete state.commonLevels
        }
        // v1 → v2: 기본 HP/MP를 입력 당시 레벨과 짝으로 보관하게 됐다
        // (레벨이 없는 옛 데이터를 어떻게 보는지는 domain/resource.baseLevelOf 주석 참고)
        if (version < 2 && state) {
          state.baseHpLevel = baseLevelOf(state.baseHp, state.baseHpLevel, state.level ?? 1)
          state.baseMpLevel = baseLevelOf(state.baseMp, state.baseMpLevel, state.level ?? 1)
        }
        // v2 → v3: 도핑 목록(꺼진 항목 포함)이 생겼다 — 지금 켜져 있던 것으로 채운다
        if (version < 3 && state) {
          state.dopingList = mergeDopingList(state.dopingList, state.appliedBuffs ?? {})
        }
        // v3 → v4: 중첩형 버프(아란 콤보)의 중첩 수가 생겼다 — 비어 있으면 최대 중첩
        if (version < 4 && state) {
          state.buffStacks = { ...(state.buffStacks ?? {}) }
        }
        return state as BuildState
      },
    },
  ),
)
