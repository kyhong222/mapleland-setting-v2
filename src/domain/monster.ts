/**
 * 몬스터 도메인.
 *
 * 데이터는 src/data/mobs/ JSON 두 소스를 합쳐 구성한다.
 *  - mobList.json   : 목록 메타(이름·레벨·보스여부·출현지)
 *  - mobWzData.json : 전투 수치(레벨·PA/MA/PDD/MDD·명중·회피·exp·HP·속성)
 *
 * 일부 몬스터는 전투 수치가 없을 수 있어(미믹·알리샤르 등) 해당 필드는 optional.
 */

/**
 * 원소 속성 코드 (WZ 표기 유지). "속성문자+단계" 쌍을 이어 붙인 문자열.
 *  - 속성문자: F(불) · I(얼음) · L(번개) · S(독) · H(성) · P(물리)
 *  - 단계 숫자: 1=무효 · 2=반감 · 3=약점
 *  - 예: "S1I2H3" = 독 무효 + 얼음 반감 + 성 약점. 무속성이면 undefined.
 */
export type ElementAttribute = string

const ELEM_NAME: Record<string, string> = { F: '불', I: '얼음', L: '번개', S: '독', H: '성', P: '물리' }

/**
 * 속성이 없는 물리 공격이 받는 반응 코드 (핑크빈 P2 = 물리 반감).
 * 일반 속성과 같은 자리에서 판정한다. 속성이 붙은 공격은 차지까지 포함해 그 속성으로만 판정하므로
 * 물리 반응을 겹쳐 받지 않는다. (docs/nhit-dpm.md §3)
 */
export const PHYSICAL_ELEMENT = 'P'

/** 속성코드(F/I/L/S/H) → 속성명. 모르는 코드는 그대로 반환 */
export const elementName = (code: string): string => ELEM_NAME[code.toUpperCase()] ?? code

/** 속성코드 목록 → "얼음 + 번개" (빈 목록은 '무속성') */
export const formatElements = (codes: string[]): string =>
  codes.length ? codes.map(elementName).join(' + ') : '무속성'
const ELEM_EFFECT: Record<string, '무효' | '반감' | '약점'> = { '1': '무효', '2': '반감', '3': '약점' }

/** 속성 한 항목: 속성명 + 효과(무효/반감/약점) */
export interface ElemEntry {
  /** 속성 문자 코드 (F/I/L/S/H) */
  code: string
  /** 속성명 (불/얼음/번개/독/성) */
  element: string
  /** 효과 */
  effect: '무효' | '반감' | '약점'
}

/** elemAttr 문자열을 속성 항목 배열로 파싱 ("S1I2" → [독 무효, 얼음 반감]) */
export function parseElemAttr(elemAttr?: string): ElemEntry[] {
  if (!elemAttr) return []
  const out: ElemEntry[] = []
  const re = /([A-Za-z])([0-9])/g
  let m: RegExpExecArray | null
  while ((m = re.exec(elemAttr))) {
    const code = m[1].toUpperCase()
    const element = ELEM_NAME[code]
    const effect = ELEM_EFFECT[m[2]]
    if (element && effect) out.push({ code, element, effect })
  }
  return out
}

/** 속성을 "독 무효, 얼음 반감" 형태 문자열로 (무속성이면 '무속성') */
export function formatElemAttr(elemAttr?: string): string {
  const e = parseElemAttr(elemAttr)
  return e.length ? e.map((x) => `${x.element} ${x.effect}`).join(', ') : '무속성'
}

/**
 * 몬스터 공격 스킬 (mobWzData.skills, attack1~4 등).
 * 스킬 키는 maplestory.io mob render 엔드포인트의 애니메이션 이름으로도 쓰인다.
 */
export interface MobSkill {
  /** 마법 스킬이면 1 */
  magic?: number
  /** 속성 코드 (F/I/L/S/H) */
  elemAttr?: string
  /** 물리 스킬 공격력 (물리 스킬만) */
  PADamage?: number
}

/** 단일 몬스터 (목록 메타 + 전투 수치 병합) */
export interface Monster {
  id: number
  /** 영문 원명 */
  name: string
  koreanName?: string
  level: number
  isBoss?: boolean
  /** 출현 지역 목록 */
  foundAt?: string[]

  // ── 전투 수치 (mobWzData 출처) ──
  maxHP?: number
  /** 물리 공격력 */
  PADamage?: number
  /** 마법 공격력 */
  MADamage?: number
  /** 물리 방어력 */
  PDDamage?: number
  /** 마법 방어력 */
  MDDamage?: number
  /** 명중치 */
  acc?: number
  /** 회피치 */
  eva?: number
  exp?: number
  elemAttr?: ElementAttribute
  /** 언데드 여부 (힐 피격·성속성 상호작용) */
  undead?: boolean
  /** 1/1 공격 보유 (deadlyAttack — HP·MP를 1로) */
  deadly?: boolean
  /** 공격이 거는 상태이상 스킬 id (attack/info.disease) */
  disease?: number[]
  /** 몹이 시전하는 스킬 id (info/skill — 암흑·봉인·면역·소환 등) */
  castSkills?: number[]
  /** 공격 스킬 (attack1~4 등) */
  skills?: Record<string, MobSkill>
}

/**
 * maplestory.io mob API 베이스.
 * gms/62에는 시간의 신전(8200xxx) 등 후기 몹 스프라이트가 없어 전부 gms/82를 사용한다.
 * (gms/82는 구몹·후기몹 모두 아이콘/렌더 제공)
 */
export const MOB_API = 'https://maplestory.io/api/gms/82'

/**
 * gms/82에 없는 후기 몹 — 카오스 자쿰과 소환몹(8800100~8800116)은 gms/88에 처음 나온다.
 * 수치도 88 기준이라 같은 버전을 쓴다. (176 이후는 3페이즈·팔이 리마스터판)
 */
const MOB_API_LATE = 'https://maplestory.io/api/gms/88'

/** GMS에 없는 네오 도쿄 몹 — 대격변 전 JMS는 maplestory.io에 없어 가장 오래된 368을 쓴다. */
const MOB_API_NEO_TOKYO = 'https://maplestory.io/api/jms/368'

/** 네오 도쿄 몹 id 구간 (전부 양끝 포함) */
const NEO_TOKYO_MOB_RANGES: ReadonlyArray<readonly [number, number]> = [
  [9400253, 9400297],
  [9400376, 9400376],
  [9400382, 9400382],
]

/**
 * 닌자성 몹(하급 닌자~두꺼비 영주, 9400400~9400410)은 gms/82에 없다(아이콘 404).
 * GMS 첫 수록이 90이고 리마스터(카에데) 전 스프라이트가 남은 95를 쓴다.
 */
const MOB_API_NINJA_CASTLE = 'https://maplestory.io/api/gms/95'

/**
 * 황금사원 몹(사나운 원숭이~돌 도깨비, 9500383~9500389)은 gms/82에 없다(아이콘 404).
 * GMS 첫 수록이 86이라 리마스터 전인 87을 쓴다.
 */
const MOB_API_GOLDEN_TEMPLE = 'https://maplestory.io/api/gms/87'

function mobApiFor(id: number): string {
  if (id >= 8800100 && id <= 8800116) return MOB_API_LATE
  if (id >= 9500383 && id <= 9500389) return MOB_API_GOLDEN_TEMPLE
  if (id >= 9400400 && id <= 9400410) return MOB_API_NINJA_CASTLE
  if (NEO_TOKYO_MOB_RANGES.some(([min, max]) => id >= min && id <= max)) return MOB_API_NEO_TOKYO
  return MOB_API
}

/**
 * 그림만 다른 몹에서 빌려오는 몹 — id → 그림을 가져올 원작 몹 id.
 * 행복한 마을 몹은 원작 코-크 타운 id를 쓰지만, 대응하는 코-크 타운 몹이 메랜 인게임 그래픽과
 * 너무 다른 것은 원본 몹 그림을 쓴다 (스파커·프리져·엄티·페페 계열).
 */
const MOB_SPRITE_OVERRIDE: Readonly<Record<number, number>> = {
  9500146: 4230123, // 아이스 스파커 → 스파커 (코-크 타운: 플레이 씰)
  9500145: 4230124, // 아이스 프리져 → 프리져 (코-크 씰)
  9500148: 4130101, // 아이스 엄티 → 엄티 (이글루 터틀)
  9500153: 6130102, // 아이스 페페 → 페페(분리) (코-크텀프)
  9500154: 6230200, // 아이스 다크페페 → 다크 페페 (코-크텀프 라이트)
  9500147: 7130102, // 아이스 예티와 페페 → 예티와 페페 (예티와 코-크텀프)
}

/** 아이콘·렌더에 쓸 몹 id (그림을 빌려오는 몹이면 원본 id) */
export function mobSpriteId(id: number): number {
  return MOB_SPRITE_OVERRIDE[id] ?? id
}

/** 몬스터 아이콘 URL (maplestory.io mob 아이콘) */
export function monsterIconUrl(id: number): string {
  const sprite = mobSpriteId(id)
  return `${mobApiFor(sprite)}/mob/${sprite}/icon`
}

/** 몬스터 스킬 모션 렌더 URL (animation = attack1/move 등) */
export function monsterRenderUrl(id: number, animation: string): string {
  const sprite = mobSpriteId(id)
  return `${mobApiFor(sprite)}/mob/${sprite}/render/${animation}`
}

/** 몬스터 표시명 (한글 우선, 없으면 영문) */
export function monsterLabel(m: Monster): string {
  return m.koreanName || m.name
}

/** 몹 특수 패턴 종류 (배지 색 구분용) */
export type MobPatternKind = 'oneone' | 'status' | 'immune' | 'reflect' | 'summon' | 'heal'

/**
 * 몹 스킬/상태이상 id → 표시 라벨.
 * Skill.wz의 MobSkill에서 한글명(info) 또는 속성으로 **확정 가능한 것만** 매핑.
 * (120~129 등은 WZ에 이름이 없어 클라이언트 하드코딩 → 임의 매핑하지 않음)
 */
// cure: 만병통치약으로 해제 가능(봉인·암흑·허약·저주·중독)
const MOB_SKILL_LABELS: Record<number, { label: string; kind: MobPatternKind; cure?: boolean }> = {
  // 상태이상 (예시몹 역추적으로 확정)
  120: { label: '봉인', kind: 'status', cure: true }, // 스킬 사용 불가 (주니어부기)
  121: { label: '암흑', kind: 'status', cure: true }, // 명중↓ (프랑켄로이드)
  122: { label: '허약', kind: 'status', cure: true }, // 점프 불가 (레쉬)
  123: { label: '스턴', kind: 'status' }, // (무릉도장 스노우맨)
  124: { label: '저주', kind: 'status', cure: true }, // 경험치↓ (삼미호)
  126: { label: '슬로우', kind: 'status' }, // 이속↓ (마노·콜드샤크)
  127: { label: '버프해제', kind: 'status' }, // (샤크)
  128: { label: '유혹', kind: 'status' }, // 자동 이동 (라이카)
  131: { label: '중독', kind: 'status', cure: true }, // elemAttr=S
  132: { label: '키반전', kind: 'status' }, // 상하좌우 반전 (눈돌아가는 해골, 레비아탄)
  133: { label: '언데드화', kind: 'status' }, // 힐 반전
  // 무효/반사 (예시몹 역추적: 폭렬망둥이집140·본피쉬140/141·무공143/144)
  140: { label: '물리무효', kind: 'immune' },
  141: { label: '마법무효', kind: 'immune' },
  143: { label: '물리반사', kind: 'reflect' },
  144: { label: '마법반사', kind: 'reflect' },
  // 소환
  150: { label: '소환', kind: 'summon' },
  151: { label: '소환', kind: 'summon' },
  152: { label: '소환', kind: 'summon' },
  153: { label: '소환', kind: 'summon' },
  154: { label: '소환', kind: 'summon' },
  156: { label: '소환', kind: 'summon' },
  157: { label: '소환', kind: 'summon' },
}

export interface MonsterPattern {
  label: string
  kind: MobPatternKind
  /** 만병통치약으로 해제 가능한 상태이상 여부 */
  cure?: boolean
}

/** 몬스터 특수 패턴 배지 목록 — 1/1·상태이상·면역·반사·소환·회복 (중복 제거) */
export function monsterPatterns(m: Monster): MonsterPattern[] {
  const out: MonsterPattern[] = []
  const seen = new Set<string>()
  const add = (p: MonsterPattern) => { if (!seen.has(p.label)) { seen.add(p.label); out.push(p) } }
  if (m.deadly) add({ label: '1/1', kind: 'oneone' })
  for (const id of [...(m.disease ?? []), ...(m.castSkills ?? [])]) {
    const info = MOB_SKILL_LABELS[id]
    if (info) add({ label: info.label, kind: info.kind, cure: info.cure })
  }
  return out
}

/** 스킬 속성(F/I/L/S/H) 대비 몬스터 반응 (약점/반감/무효/무관) */
export function elementReaction(
  elemAttr: string | undefined,
  skillElement: string | undefined,
): 'weak' | 'half' | 'immune' | 'none' {
  if (!skillElement) return 'none'
  const entry = parseElemAttr(elemAttr).find((e) => e.code === skillElement.toUpperCase())
  if (!entry) return 'none'
  return entry.effect === '약점' ? 'weak' : entry.effect === '반감' ? 'half' : 'immune'
}

/**
 * 버프가 반영된 몬스터 물리방어력.
 *
 * 쇼다운(나이트로드·섀도어 4121003/4221003)은 적을 도발해 방어력을 x% 올린다(마스터 40%).
 * 경험치·드롭률 상승이 본래 목적이라 데미지 쪽에서는 디메리트만 남는다.
 * 스킬 설명이 "적의 방어력"이라 물리방어(PDD)에만 적용하고 마법방어는 건드리지 않는다.
 * 몬스터 수치는 정수라 내림한다.
 */
export function effectivePDDamage(m: Monster, effects: { monsterPdefP?: number }): number {
  const base = m.PDDamage ?? 0
  const p = effects.monsterPdefP ?? 0
  return p > 0 ? Math.floor(base * (1 + p / 100)) : base
}

/**
 * 버프가 반영된 몬스터 경험치 — 쇼다운의 획득 경험치 x% 상승(마스터 40%).
 * 경험치는 정수라 내림한다. (드롭률 상승은 몬스터 정보에 표시할 항목이 없어 다루지 않는다)
 */
export function effectiveExp(m: Monster, effects: { monsterExpP?: number }): number | undefined {
  if (m.exp == null) return undefined
  const p = effects.monsterExpP ?? 0
  return p > 0 ? Math.floor(m.exp * (1 + p / 100)) : m.exp
}
