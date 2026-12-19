/**
 * TopBar의 디스코드 로그인 버튼. docs/cloud-sync.md §1
 *
 * Supabase 키가 없는 환경에서는 아무것도 그리지 않는다 — 로컬 전용으로 쓰던 그대로 보인다.
 */

import { useEffect, useState } from 'react'
import Avatar from '@mui/material/Avatar'
import Badge from '@mui/material/Badge'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Snackbar from '@mui/material/Snackbar'
import Typography from '@mui/material/Typography'
import Divider from '@mui/material/Divider'
import { useAuthStore } from '../store/authStore'
import { useCloudSyncStore } from '../store/cloudSync'
import { isAfter, useUiStore } from '../store/uiStore'
import { fetchFeedbackSeenAt, latestReplyAt } from '../data/cloud/feedback'
import MyFeedbackDialog from './MyFeedbackDialog'
import AdminFeedbackDialog from './AdminFeedbackDialog'
import AdminDebugLoadDialog from './AdminDebugLoadDialog'

/** 동기화 상태 한 줄. idle은 보여줄 게 없어 비운다 */
const SYNC_LABEL: Record<string, string> = {
  syncing: '계정에 저장 중…',
  saved: '계정에 저장됨',
  offline: '오프라인 — 연결되면 자동 저장',
  conflict: '다른 기기와 충돌 — 선택이 필요합니다',
  error: '동기화 오류',
}

export default function AuthButton() {
  const status = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)
  const error = useAuthStore((s) => s.error)
  const signIn = useAuthStore((s) => s.signIn)
  const signOut = useAuthStore((s) => s.signOut)
  const syncStatus = useCloudSyncStore((s) => s.status)
  const isAdmin = useAuthStore((s) => s.isAdmin)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [myFeedbackOpen, setMyFeedbackOpen] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [debugOpen, setDebugOpen] = useState(false)
  const userId = user?.id
  const [lastReplyAt, setLastReplyAt] = useState<string | null>(null)
  const seenAt = useUiStore((s) => (userId ? s.feedbackSeenAt[userId] : undefined))
  // 확인 안 한 답변이 있으면 계정 버튼과 '내 문의'에 점을 띄운다.
  // 판정은 uiStore 값으로 하고, 계정에 저장된 확인 시각(다른 기기)을 거기에 합쳐 넣는다
  const hasNewReply = lastReplyAt !== null && isAfter(lastReplyAt, seenAt)

  // 로그인했을 때 + 탭으로 돌아왔을 때 다시 본다. 실시간 구독까지는 두지 않는다
  useEffect(() => {
    if (!userId) {
      setLastReplyAt(null)
      return
    }
    let alive = true
    const check = () => {
      void Promise.all([latestReplyAt(userId), fetchFeedbackSeenAt(userId)]).then(([at, remoteSeen]) => {
        if (!alive) return
        // 다른 기기에서 본 기록을 먼저 넣어야 점이 한 번 깜빡이지 않는다
        if (remoteSeen) useUiStore.getState().markFeedbackSeen(userId, remoteSeen)
        setLastReplyAt(at)
      })
    }
    check()
    window.addEventListener('focus', check)
    return () => {
      alive = false
      window.removeEventListener('focus', check)
    }
  }, [userId])

  if (status === 'disabled') return null

  const closeMenu = () => setAnchor(null)

  return (
    <>
      {status === 'signedIn' && user ? (
        <>
          <Button
            size="small"
            variant="text"
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{ minWidth: 0, gap: 0.75, px: 1 }}
          >
            <Badge color="error" variant="dot" invisible={!hasNewReply} overlap="circular">
              <Avatar src={user.avatarUrl} sx={{ width: 24, height: 24 }}>
                {user.name.slice(0, 1)}
              </Avatar>
            </Badge>
            {/* 좁은 화면에서는 아바타만 — TopBar 버튼이 이미 많다 */}
            <Box
              component="span"
              sx={{ display: { xs: 'none', sm: 'inline' }, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {user.name}
            </Box>
          </Button>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={closeMenu}>
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="caption" color="text.secondary">
                디스코드로 로그인됨
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {user.name}
              </Typography>
              {SYNC_LABEL[syncStatus] && (
                <Typography
                  variant="caption"
                  color={syncStatus === 'error' || syncStatus === 'conflict' ? 'error' : 'text.secondary'}
                  sx={{ display: 'block', mt: 0.5 }}
                >
                  {SYNC_LABEL[syncStatus]}
                </Typography>
              )}
            </Box>
            <Divider />
            <MenuItem
              onClick={() => {
                closeMenu()
                setMyFeedbackOpen(true)
              }}
            >
              <Badge color="error" variant="dot" invisible={!hasNewReply} sx={{ '& .MuiBadge-dot': { right: -6 } }}>
                내 문의
              </Badge>
            </MenuItem>
            {/* 어드민에게만 보인다. 감추는 것일 뿐이고 실제 권한은 RLS가 건다 */}
            {isAdmin && (
              <MenuItem
                onClick={() => {
                  closeMenu()
                  setAdminOpen(true)
                }}
              >
                문의 관리
              </MenuItem>
            )}
            {isAdmin && (
              <MenuItem
                onClick={() => {
                  closeMenu()
                  setDebugOpen(true)
                }}
              >
                제보자 세팅 불러오기
              </MenuItem>
            )}
            <Divider />
            <MenuItem
              onClick={() => {
                closeMenu()
                void signOut()
              }}
            >
              로그아웃
            </MenuItem>
          </Menu>
        </>
      ) : (
        <Button
          size="small"
          variant="outlined"
          disabled={status === 'loading'}
          onClick={() => void signIn()}
        >
          {status === 'loading' ? '확인 중…' : '디스코드 로그인'}
        </Button>
      )}

      <Snackbar
        open={Boolean(error)}
        message={error ?? ''}
        autoHideDuration={6000}
        onClose={() => useAuthStore.setState({ error: null })}
      />

      <MyFeedbackDialog open={myFeedbackOpen} onClose={() => setMyFeedbackOpen(false)} />
      {isAdmin && <AdminFeedbackDialog open={adminOpen} onClose={() => setAdminOpen(false)} />}
      {isAdmin && <AdminDebugLoadDialog open={debugOpen} onClose={() => setDebugOpen(false)} />}
    </>
  )
}
