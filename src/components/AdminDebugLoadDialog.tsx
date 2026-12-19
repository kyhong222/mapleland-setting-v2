/**
 * '제보자 세팅 불러오기' — 어드민 디버그. docs/cloud-sync.md §9
 *
 * 디스코드 사용자 ID(또는 문의 관리에서 넘어온 계정 uuid)로 그 사람이 **지금 보고 있는 세팅**
 * (저장 슬롯이 아니라 계정에 자동 저장되는 현재 화면)을 받아 이 화면에 띄운다.
 * 보는 동안은 어드민 계정에 아무것도 저장되지 않고, 상단 띠의 '내 세팅으로 돌아가기'로 되돌린다.
 *
 * 메뉴가 어드민에게만 보이는 건 화면을 감추는 것일 뿐이다. 실제 차단은 RPC 안의 is_admin()이 한다.
 */

import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { adminFetchUserState, type AdminUserState } from '../data/cloud/adminState'
import { enterDebugView } from '../store/cloudSync'
import { JOBS, type JobId } from '../domain/jobs'

/** 문의 관리에서 넘어올 때 — 디스코드 ID를 몰라도 계정으로 바로 찾는다 */
export interface DebugTarget {
  userId: string
  name: string | null
}

/** payload에서 화면에 보여줄 요약만 꺼낸다. 형태 검증은 불러올 때 migrateCloudState가 한다 */
function summarize(payload: unknown): string {
  const build = (payload as { build?: { jobId?: string | null; level?: number } } | null)?.build
  const job = build?.jobId ? JOBS[build.jobId as JobId]?.label ?? build.jobId : null
  return job ? `Lv. ${build?.level ?? '?'} ${job}` : '직업 미선택'
}

const fmtTime = (iso: string) => new Date(iso).toLocaleString('ko-KR')

export default function AdminDebugLoadDialog({
  open,
  onClose,
  target,
  onLoaded,
}: {
  open: boolean
  onClose: () => void
  target?: DebugTarget | null
  /** 불러오기 성공 후 (문의 관리 창도 함께 닫으려고) */
  onLoaded?: () => void
}) {
  const [discordId, setDiscordId] = useState('')
  const [found, setFound] = useState<AdminUserState | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lookup = useCallback(async (key: { discordId: string } | { userId: string }) => {
    setLoading(true)
    setError(null)
    setFound(null)
    try {
      const r = await adminFetchUserState(key)
      if (!r) setError('해당 사용자를 찾을 수 없습니다. (어드민 권한이 없어도 이렇게 보입니다)')
      else setFound(r)
    } catch (e) {
      setError(e instanceof Error ? e.message : '조회에 실패했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])

  // 열릴 때마다 초기화. 문의 관리에서 왔으면 바로 조회한다
  useEffect(() => {
    if (!open) return
    setDiscordId('')
    setFound(null)
    setError(null)
    if (target) void lookup({ userId: target.userId })
  }, [open, target, lookup])

  const trimmed = discordId.trim()
  const validId = /^\d{5,25}$/.test(trimmed)

  const load = async () => {
    if (!found || found.schemaVersion === null) return
    setLoading(true)
    setError(null)
    const err = await enterDebugView(found.payload, found.schemaVersion, {
      name: found.displayName ?? target?.name ?? '(이름 없음)',
      discordId: found.discordId,
      updatedAt: found.updatedAt,
    })
    setLoading(false)
    if (err) {
      setError(err)
      return
    }
    onClose()
    onLoaded?.()
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 800, pb: 1 }}>제보자 세팅 불러오기</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          그 사용자가 <b>지금 보고 있는 세팅</b>(저장 슬롯이 아닌 현재 화면)을 이 화면에 띄웁니다. 보는 동안의
          변경은 내 계정에 저장되지 않습니다.
        </Typography>

        {!target && (
          <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
            <TextField
              size="small"
              fullWidth
              autoFocus
              label="디스코드 사용자 ID"
              placeholder="예: 123456789012345678"
              helperText="디스코드 개발자 모드 → 프로필 우클릭 → 사용자 ID 복사"
              value={discordId}
              onChange={(e) => setDiscordId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && validId && !loading) void lookup({ discordId: trimmed })
              }}
              disabled={loading}
            />
            <Button
              variant="outlined"
              disabled={!validId || loading}
              onClick={() => void lookup({ discordId: trimmed })}
              sx={{ alignSelf: 'flex-start', height: 40, flexShrink: 0 }}
            >
              조회
            </Button>
          </Stack>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {error}
          </Alert>
        )}

        {loading && !found && (
          <Stack alignItems="center" sx={{ py: 2 }}>
            <CircularProgress size={24} />
          </Stack>
        )}

        {found && (
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {found.displayName ?? target?.name ?? '(이름 없음)'}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              디스코드 ID {found.discordId ?? '-'}
            </Typography>
            {found.schemaVersion === null ? (
              <Typography variant="body2" color="warning.main" sx={{ mt: 1 }}>
                계정에 저장된 세팅이 없습니다. (로그인 후 아무것도 올라가지 않음)
              </Typography>
            ) : (
              <>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {summarize(found.payload)}
                </Typography>
                {found.updatedAt && (
                  <Typography variant="caption" color="text.secondary">
                    마지막 저장 {fmtTime(found.updatedAt)}
                  </Typography>
                )}
              </>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>닫기</Button>
        <Button
          variant="contained"
          disabled={!found || found.schemaVersion === null || loading}
          onClick={() => void load()}
        >
          현재 세팅으로 불러오기
        </Button>
      </DialogActions>
    </Dialog>
  )
}
