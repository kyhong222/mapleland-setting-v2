import { useState } from 'react'
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Divider from '@mui/material/Divider'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Tooltip from '@mui/material/Tooltip'
import { inkOnDark } from '../../theme'
import CollapsiblePanel from '../common/CollapsiblePanel'
import InfoTip, { InfoTitle, Formula, InfoWarn } from '../common/InfoTip'
import MonsterIcon from '../monster/MonsterIcon'
import MonsterSelectDialog from '../monster/MonsterSelectDialog'
import { useMonsterStore } from '../../store/monsterStore'
import { useBuildStore } from '../../store/buildStore'
import { aggregateBuild, activeBuffEntries } from '../../store/aggregate'
import { useActiveEquippedBuilts } from '../../store/activation'
import { useBuffContext, useBuffEffects } from '../../store/useBuffEffects'
import { getMonster } from '../../data/mobs'
import { effectiveExp, effectivePDDamage, monsterLabel, parseElemAttr, monsterPatterns } from '../../domain/monster'
import type { Monster } from '../../domain/monster'
import { computeVsMonster } from '../../domain/combat'
import type { VsMonsterResult } from '../../domain/combat'
import { buffIconUrl } from '../../lib/buffIcon'

/** 몬스터 수치 행에 영향을 주는 스킬 배지 (회피확률: 페이크·블로킹·위협 / 물리방어: 쇼다운) */
interface EvadeBadge { id: string; name: string; icon?: string }

/** 속성 효과별 칩 색상 (공격자 관점: 약점=이득, 무효=불리) */
const ELEM_COLOR: Record<'무효' | '반감' | '약점', 'error' | 'warning' | 'success'> = {
  무효: 'error',
  반감: 'warning',
  약점: 'success',
}

/** 특수 패턴 종류별 배지 색 */
const PATTERN_COLOR: Record<string, string> = {
  oneone: '#d32f2f', status: '#7b1fa2', immune: '#455a64', reflect: '#c2185b', summon: '#1565c0', heal: '#2e7d32',
}

/** 회피확률 행에 영향을 주는 스킬 아이콘들 */
function EvadeIcons({ badges }: { badges?: EvadeBadge[] }) {
  if (!badges?.length) return null
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, ml: 0.5 }}>
      {badges.map((b) => (
        <Tooltip key={b.id} title={b.name} placement="top" arrow disableInteractive>
          <Box component="img" src={b.icon} alt={b.name} sx={{ width: 14, height: 14, imageRendering: 'pixelated', display: 'block' }} />
        </Tooltip>
      ))}
    </Box>
  )
}

function StatLine({
  label,
  value,
  help,
  badges,
}: {
  label: string
  value: number | string | undefined
  help?: ReactNode
  badges?: EvadeBadge[]
}) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center' }}>
        {label}
        {help && <InfoTip title={help} />}
        <EvadeIcons badges={badges} />
      </Typography>
      <Typography variant="caption" sx={{ fontWeight: 600 }}>{value ?? '—'}</Typography>
    </Box>
  )
}

/** 필요 마법명중률 설명 (공식 + 25레벨 차 불가 사유) */
const REQ_MACC_HELP = (
  <>
    <InfoTitle>필요 마법명중률 (100% 명중 기준)</InfoTitle>
    <Formula>⌈(몬스터 회피 + 1) ÷ (1 + 0.0415 × (캐릭터레벨 − 몬스터레벨))⌉</Formula>
    <Box>
      마법 명중확률을 100%로 만드는 데 필요한 마법명중치입니다.
    </Box>
    <InfoWarn>
      몬스터가 캐릭터보다 <b>25레벨 이상 높으면</b> 레벨 보정값(1 + 0.0415 × 레벨차)이 0 이하가 되어,
      마법명중을 아무리 올려도 100% 명중이 불가능합니다 → <b>불가</b>
    </InfoWarn>
  </>
)

/** 필요 명중률(물리) 설명 */
const REQ_ACC_HELP = (
  <>
    <InfoTitle>필요 명중률 (100% 명중 기준)</InfoTitle>
    <Formula>2 × (11/6 + 0.07 × D) × 몬스터 회피</Formula>
    <Box>D = max(0, 몬스터레벨 − 캐릭터레벨). 몬스터가 높을수록 필요 명중치가 커집니다.</Box>
  </>
)

const HIT_MAGIC_HELP = (
  <>
    <InfoTitle>마법 명중확률</InfoTitle>
    <Formula>마법명중 ÷ (몬스터 회피 + 1) × (1 + 0.0415 × (캐릭터레벨 − 몬스터레벨))</Formula>
    <Box>0~100%로 제한됩니다.</Box>
  </>
)

const HIT_PHYS_HELP = (
  <>
    <InfoTitle>명중확률</InfoTitle>
    <Formula>명중치 ÷ ((11/6 + 0.07 × D) × 몬스터 회피) − 1</Formula>
    <Box>D = max(0, 몬스터레벨 − 캐릭터레벨). 0~100%로 제한됩니다.</Box>
  </>
)

const PHYS_EVADE_HELP = (
  <>
    <InfoTitle>물리 회피확률</InfoTitle>
    <Box sx={{ mb: 0.5 }}>
      <b>접촉 데미지</b>와 몬스터의 <b>물리 스킬 공격</b>에 대한 회피 확률입니다.
      속성이 붙은 물리 공격(예: 불속성 물리)도 여기에 해당합니다.
    </Box>
    <Formula>회피율 ÷ (4.5 × 몬스터 명중)</Formula>
    <Box>도적 5~95%, 그 외 2~80%로 제한됩니다. 페이크·블로킹 등 추가회피는 독립 판정으로 합성됩니다.</Box>
  </>
)

const MAGIC_EVADE_HELP = (
  <>
    <InfoTitle>마법 회피확률</InfoTitle>
    <Box sx={{ mb: 0.5 }}>
      몬스터의 <b>마법 스킬 공격</b>에 대한 회피 확률입니다.
    </Box>
    <Formula>10/9 − 몬스터 명중 ÷ (0.9 × 회피율)</Formula>
    <Box>도적 5~95%, 그 외 2~80%로 제한됩니다. 페이크·블로킹 등 추가회피는 독립 판정으로 합성됩니다.</Box>
  </>
)

/** 몬스터 기본 정보 카드 */
/**
 * mods: 몬스터 수치를 바꾸는 버프 효과(쇼다운의 물리방어 · 경험치 증가%).
 * 적용된 값을 보여주고, 영향을 준 스킬은 아이콘(pdefBadges · expBadges)으로 표시한다
 * (회피확률 행의 위협·페이크 아이콘과 같은 방식)
 */
function MonsterInfo({ m, mods = {}, pdefBadges, expBadges }: {
  m: Monster
  mods?: { monsterPdefP?: number; monsterExpP?: number }
  pdefBadges?: EvadeBadge[]
  expBadges?: EvadeBadge[]
}) {
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75 }}>
        <MonsterIcon id={m.id} size={48} />
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{monsterLabel(m)}</Typography>
            {m.isBoss && <Chip label="보스" size="small" color="error" sx={{ height: 16, fontSize: 10 }} />}
            {m.undead && <Chip label="언데드" size="small" sx={{ height: 16, fontSize: 10, bgcolor: '#757575', color: '#fff' }} />}
          </Box>
          <Typography variant="caption" color="text.secondary">Lv.{m.level}</Typography>
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 0.75 }}>
        {parseElemAttr(m.elemAttr).length === 0 ? (
          <Chip label="무속성" size="small" variant="outlined" sx={{ height: 18, fontSize: 10 }} />
        ) : (
          parseElemAttr(m.elemAttr).map((e) => (
            <Chip key={e.code} label={`${e.element} ${e.effect}`} size="small" color={ELEM_COLOR[e.effect]} variant="outlined" sx={{ height: 18, fontSize: 10 }} />
          ))
        )}
      </Box>
      {monsterPatterns(m).length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 0.75 }}>
          {monsterPatterns(m).map((p) => {
            const c = PATTERN_COLOR[p.kind]
            const outlined = p.kind === 'status' && !p.cure // 만병통치약 불가 = outlined
            return (
              <Chip key={p.label} label={p.label} size="small" variant={outlined ? 'outlined' : 'filled'}
                sx={[{ height: 18, fontSize: 10, borderColor: c, bgcolor: outlined ? 'transparent' : c, color: outlined ? c : '#fff' }, outlined && inkOnDark(c)]} />
            )
          })}
        </Box>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.25 }}>
        <StatLine label="HP" value={m.maxHP?.toLocaleString()} />
        <StatLine label="EXP" value={effectiveExp(m, mods)?.toLocaleString()} badges={expBadges} />
        <StatLine label="물리방어" value={m.PDDamage != null ? effectivePDDamage(m, mods) : undefined} badges={pdefBadges} />
        <StatLine label="마법방어" value={m.MDDamage} />
        <StatLine label="몬스터 명중" value={m.acc} />
        <StatLine label="몬스터 회피" value={m.eva} />
        <StatLine label="물리공격" value={m.PADamage} />
        <StatLine label="마법공격" value={m.MADamage} />
      </Box>
    </Box>
  )
}

const pct = (n: number): string => `${n.toFixed(1)}%`

/** vs 몬스터 성능 — 필요 명중률 · 명중확률 · 물리/마법 회피확률 */
function VsPerformance({ result, evadeBadges }: { result: VsMonsterResult | null; evadeBadges: EvadeBadge[] }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.5 }}>vs 몬스터 성능</Typography>
      {result ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', rowGap: 0.25 }}>
          <StatLine
            label={result.isMagician ? '필요 마법명중률' : '필요 명중률'}
            value={result.requiredAcc === Infinity ? '불가' : result.requiredAcc}
            help={result.isMagician ? REQ_MACC_HELP : REQ_ACC_HELP}
          />
          <StatLine
            label={result.isMagician ? '마법 명중확률' : '명중확률'}
            value={pct(result.hitRate)}
            help={result.isMagician ? HIT_MAGIC_HELP : HIT_PHYS_HELP}
          />
          <StatLine label="물리회피확률" value={pct(result.physEvade)} help={PHYS_EVADE_HELP} badges={evadeBadges} />
          <StatLine label="마법회피확률" value={pct(result.magicEvade)} help={MAGIC_EVADE_HELP} badges={evadeBadges} />
        </Box>
      ) : (
        <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.5 }}>
          직업을 선택하면 표시됩니다.
        </Typography>
      )}
    </Box>
  )
}

export default function MonsterPanel() {
  const selectedId = useMonsterStore((s) => s.selectedId)
  const jobId = useBuildStore((s) => s.jobId)
  const level = useBuildStore((s) => s.level)
  const baseStats = useBuildStore((s) => s.baseStats)
  const buffEffects = useBuffEffects()
  const builts = useActiveEquippedBuilts()
  const [open, setOpen] = useState(false)

  const selected = selectedId != null ? getMonster(selectedId) : undefined

  // 회피확률에 기여하는 스킬(페이크 addEvadeP / 옐로우 오라+슈퍼바디 evadeRateP / 블로킹 blockRate) 배지.
  // 합산과 같은 전개 목록을 써서 방패·선행·대체·강화(슈퍼바디가 오라에 얹는 회피) 규칙을 그대로 따른다.
  const buffEntries = activeBuffEntries(useBuffContext())
  const evadeBadges: EvadeBadge[] = buffEntries
    .filter(({ effects: eff }) =>
      (eff.addEvadeP ?? 0) > 0 || (eff.evadeRateP ?? 0) > 0 || (eff.blockRate ?? 0) > 0 || (eff.monsterAccReduceP ?? 0) > 0)
    .map(({ buff: b }) => ({ id: b.id, name: b.name, icon: b.icon }))

  // 몬스터 물리방어 · 경험치를 올리는 스킬(쇼다운) 배지 — 나이트로드/섀도어는 아이콘이 달라 직업별 아이콘을 쓴다
  const badgesFor = (key: 'monsterPdefP' | 'monsterExpP'): EvadeBadge[] => buffEntries
    .filter(({ effects: eff }) => (eff[key] ?? 0) > 0)
    .map(({ buff: b }) => ({ id: b.id, name: b.name, icon: buffIconUrl(b, jobId) }))
  const pdefBadges = badgesFor('monsterPdefP')
  const expBadges = badgesFor('monsterExpP')

  let vsResult: VsMonsterResult | null = null
  if (jobId && selected) {
    const { finalStats, effects } = aggregateBuild(baseStats, builts, buffEffects)
    vsResult = computeVsMonster(jobId, level, finalStats, effects, selected)
  }

  return (
    <CollapsiblePanel
      id="monster"
      title="몬스터"
      headerAction={
        <Button size="small" variant="outlined" onClick={() => setOpen(true)} sx={{ py: 0, minWidth: 0, px: 1 }}>
          {selected ? '변경' : '선택'}
        </Button>
      }
    >
      {selected ? (
        <>
          <MonsterInfo m={selected} mods={buffEffects} pdefBadges={pdefBadges} expBadges={expBadges} />
          <Divider sx={{ my: 1 }} />
          <VsPerformance result={vsResult} evadeBadges={evadeBadges} />
        </>
      ) : (
        <Box sx={{ py: 3, textAlign: 'center' }}>
          <Typography variant="body2" color="text.disabled" sx={{ mb: 1 }}>대상 몬스터를 선택하세요</Typography>
          <Button variant="contained" size="small" onClick={() => setOpen(true)}>몬스터 선택</Button>
        </Box>
      )}

      <MonsterSelectDialog open={open} onClose={() => setOpen(false)} />
    </CollapsiblePanel>
  )
}
