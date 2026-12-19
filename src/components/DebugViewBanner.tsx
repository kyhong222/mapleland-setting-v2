/**
 * 어드민 디버그 보기 중임을 알리는 상단 띠. docs/cloud-sync.md §9
 *
 * 다른 사람의 세팅이 떠 있는데 그걸 모르고 손대면 헷갈리기 쉽다 — 보는 내내 고정해 둔다.
 * 디버그 보기가 아니면 아무것도 그리지 않는다.
 */

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import { exitDebugView, useCloudSyncStore } from '../store/cloudSync'

export default function DebugViewBanner() {
  const view = useCloudSyncStore((s) => s.debugView)
  const busy = useCloudSyncStore((s) => s.busy)
  const status = useCloudSyncStore((s) => s.status)
  if (!view) return null

  return (
    <Alert
      severity="warning"
      variant="filled"
      square
      sx={{ position: 'sticky', top: 0, zIndex: (t) => t.zIndex.appBar + 1, alignItems: 'center' }}
      action={
        <Button color="inherit" size="small" variant="outlined" disabled={busy} onClick={() => void exitDebugView()}>
          {busy ? '되돌리는 중…' : '내 세팅으로 돌아가기'}
        </Button>
      }
    >
      디버그: <b>{view.name}</b>
      {view.discordId && ` (${view.discordId})`}님의 현재 세팅을 보는 중
      {view.updatedAt && ` · ${new Date(view.updatedAt).toLocaleString('ko-KR')} 저장분`} — 변경 사항은 내 계정에
      저장되지 않습니다.
      {/* 되돌리기(계정 것 다시 받기)가 실패하면 띠를 내리지 않는다. 새로고침해도 계정 것으로 돌아온다 */}
      {!busy && (status === 'error' || status === 'offline') && ' 되돌리기에 실패했습니다 — 다시 누르거나 새로고침하세요.'}
    </Alert>
  )
}
