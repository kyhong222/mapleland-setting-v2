import { useEffect, useMemo, useState } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Stack from '@mui/material/Stack'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { equipCategoryLabel } from '../../lib/equipCategory'
import type { ItemData } from '../../domain/item'
import type { EffectId, EffectMap } from '../../domain/effects'
import { gemsForSlot } from '../../domain/maker'
import { listScrollsForItem } from '../../data/scrolls'
import { resolveBuiltItem } from '../../domain/builtItem'
import type { BuiltItem, AppliedScroll } from '../../domain/builtItem'
import type { GemSelection } from '../../domain/maker'
import ItemIcon from '../common/ItemIcon'
import ItemTooltip from '../common/ItemTooltip'
import CatalogSection from './CatalogSection'
import ScrollSection from './ScrollSection'
import GemSection from './GemSection'
import GrowthSection, { defaultGrowth } from './GrowthSection'

interface Props {
  open: boolean
  initial?: BuiltItem
  onClose: () => void
  onConfirm: (item: BuiltItem) => void
}

interface Draft {
  base: ItemData | null
  adjustments: EffectMap
  scrolls: AppliedScroll[]
  gems: GemSelection[]
  growth: EffectMap
}

const EMPTY: Draft = { base: null, adjustments: {}, scrolls: [], gems: [], growth: {} }

/** 미리보기 영역 고정 높이 (카탈로그 목록 360 + 필터 영역과 대략 맞춤) */
const PREVIEW_HEIGHT = 470

/**
 * 미리보기 높이 확보용 '가장 긴' 상태 — 바를 수 있는 주문서·보석이 만드는 능력치를 전부 1로 채우고
 * 업횟을 다 쓴 것으로 둔다(이름 뒤 `(+N)` 때문에 줄바꿈되는 경우까지 포함).
 * 원래 있던 능력치는 건드리지 않는다 — 더하다가 0이 되면 오히려 줄이 사라진다.
 */
function worstCasePreview(base: ItemData, growth: EffectMap): BuiltItem {
  const extra: EffectMap = {}
  for (const def of listScrollsForItem(base)) {
    for (const o of def.options) {
      for (const k of Object.keys(o.effects) as EffectId[]) extra[k] = 1
    }
  }
  if (!base.noGem) for (const g of gemsForSlot(base.slot)) extra[g.effectId] = 1
  for (const k of Object.keys(base.effects) as EffectId[]) delete extra[k]
  const dummy: AppliedScroll = { key: '', rate: 100, effects: {} }
  return { base, adjustments: extra, scrolls: Array.from({ length: base.tuc ?? 0 }, () => dummy), gems: [], growth }
}

export default function ItemMakerDialog({ open, initial, onClose, onConfirm }: Props) {
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [hover, setHover] = useState<ItemData | null>(null)
  const theme = useTheme()
  // 모바일: 호버 미리보기 제거 → 카탈로그가 전체 폭 사용
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'))

  useEffect(() => {
    if (!open) return
    setDraft(
      initial
        ? {
            base: initial.base,
            adjustments: { ...(initial.adjustments ?? {}) },
            scrolls: [...initial.scrolls],
            gems: [...initial.gems],
            growth: { ...(initial.growth ?? {}) },
          }
        : EMPTY,
    )
  }, [open, initial])

  const base = draft.base
  const built: BuiltItem | null = base
    ? { base, adjustments: draft.adjustments, scrolls: draft.scrolls, gems: draft.gems, growth: draft.growth }
    : null
  const result = built ? resolveBuiltItem(built) : null
  const ghost = useMemo(() => (base ? worstCasePreview(base, draft.growth) : null), [base, draft.growth])

  const confirm = () => {
    if (!base) return
    onConfirm({
      base,
      adjustments: Object.keys(draft.adjustments).length ? draft.adjustments : undefined,
      scrolls: draft.scrolls,
      gems: draft.gems,
      growth: Object.keys(draft.growth).length ? draft.growth : undefined,
    })
    onClose()
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth={!base || !result ? (isMobile ? 'sm' : 'md') : 'sm'}>
      <DialogTitle>아이템 제작</DialogTitle>
      <DialogContent dividers>
        {!base || !result ? (
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <CatalogSection
                base={null}
                adjustments={draft.adjustments}
                onPickBase={(item) => setDraft({ base: item, adjustments: {}, scrolls: [], gems: [], growth: defaultGrowth(item) ?? {} })}
                onChangeAdjust={(adjustments) => setDraft((d) => ({ ...d, adjustments }))}
                onHoverItem={isMobile ? undefined : setHover}
              />
            </Box>
            {/* 우측 미리보기 (정옵) — 높이 고정: 호버로 다이얼로그가 흔들리지 않게. 모바일에선 숨김 */}
            {!isMobile && (
              <Box sx={{ width: 264, flexShrink: 0, position: 'sticky', top: 0 }}>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                  미리보기 (정옵)
                </Typography>
                <Box sx={{ height: PREVIEW_HEIGHT, overflow: 'auto' }}>
                  {hover ? (
                    <ItemTooltip built={{ base: hover, adjustments: {}, scrolls: [], gems: [], growth: {} }} />
                  ) : (
                    <Box
                      sx={{
                        height: '100%',
                        border: '1px dashed',
                        borderColor: 'divider',
                        borderRadius: 2,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        p: 2,
                        textAlign: 'center',
                      }}
                    >
                      <Typography variant="body2" color="text.disabled">
                        아이템에 마우스를 올리면
                        <br />
                        정보가 표시됩니다
                      </Typography>
                    </Box>
                  )}
                </Box>
              </Box>
            )}
          </Box>
        ) : (
          <Stack spacing={2} divider={<Divider flexItem />}>
            {/* 아이콘 · 이름(등급색) · 변경 */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <ItemIcon src={base.iconUrl} alt={base.name} size={40} outlineColor={result.grade.info.color} />
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, color: result.grade.info.textColor }} noWrap>
                  {base.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {equipCategoryLabel(base)}
                  {base.reqLevel ? ` · Lv.${base.reqLevel}` : ''} · 업횟 {base.tuc ?? 0} ·{' '}
                  {result.grade.info.label} {result.grade.score}
                </Typography>
              </Box>
              <Button size="small" onClick={() => setDraft(EMPTY)}>
                변경
              </Button>
            </Box>

            {/* 미리보기 (아이템 툴팁 카드) */}
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                미리보기
              </Typography>
              {/* 주문서·보석으로 새 능력치 줄이 생기면 카드가 길어져 아래 버튼이 밀린다 →
                  나올 수 있는 줄을 전부 채운 유령 카드를 같은 칸에 겹쳐 두어 높이를 미리 확보한다 */}
              <Box sx={{ display: 'grid', justifyContent: 'center', alignItems: 'start' }}>
                {ghost && (
                  <Box aria-hidden sx={{ gridArea: '1 / 1', visibility: 'hidden', pointerEvents: 'none' }}>
                    <ItemTooltip built={ghost} />
                  </Box>
                )}
                {built && (
                  <Box sx={{ gridArea: '1 / 1' }}>
                    <ItemTooltip built={built} />
                  </Box>
                )}
              </Box>
            </Box>

            {/* 수치조정 */}
            <CatalogSection
              base={base}
              adjustments={draft.adjustments}
              onPickBase={(item) => setDraft({ base: item, adjustments: {}, scrolls: [], gems: [], growth: defaultGrowth(item) ?? {} })}
              onChangeAdjust={(adjustments) => setDraft((d) => ({ ...d, adjustments }))}
            />

            {/* 리버스/타임리스 레벨업 성장 (해당 아이템만 표시) */}
            <GrowthSection
              item={base}
              growth={draft.growth}
              onChange={(growth) => setDraft((d) => ({ ...d, growth }))}
            />

            <ScrollSection
              base={base}
              scrolls={draft.scrolls}
              onChange={(scrolls) => setDraft((d) => ({ ...d, scrolls }))}
            />
            <GemSection
              slot={base.slot}
              gems={draft.gems}
              onChange={(gems) => setDraft((d) => ({ ...d, gems }))}
              noGem={base.noGem}
              gemCap={base.gemCap}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>취소</Button>
        <Button variant="contained" onClick={confirm} disabled={!base}>
          제작
        </Button>
      </DialogActions>
    </Dialog>
  )
}
