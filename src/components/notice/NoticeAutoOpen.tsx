/**
 * 시작 시 공지 자동 노출 — App에 한 번 마운트한다.
 *
 * 대상은 자동 노출 공지 중 최신 1건뿐이고, 그걸 '다시 열지 않음' 했으면 과거 공지로 내려가지 않고
 * 아무것도 띄우지 않는다(`autoOpenNotice`). 판정은 마운트 때 한 번만 한다
 * (닫기만 누르면 다음 접속에 다시 뜬다). 계정 이관 다이얼로그가 떠 있으면 그게 끝난 뒤에 띄운다.
 *
 * 모바일에서는 자동으로 띄우지 않는다(공지 목록에서 직접 여는 건 그대로 된다). 애드센스 광고가 화면을
 * 밀어내면서 전체화면 다이얼로그의 하단 고정 버튼('다시 열지 않음'·닫기)과 상단 X가 화면 밖으로 잘려,
 * 공지를 닫을 수 없는 상태가 반복됐다. 좁은 화면(sm 미만)이거나 주 입력이 터치인 기기를 모바일로 본다
 * — 가로로 눕힌 폰은 폭이 sm을 넘지만 세로가 더 좁아 같은 문제가 난다.
 */

import { useState } from 'react'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import { autoOpenNotice } from '../../data/notices'
import { useCloudSyncStore } from '../../store/cloudSync'
import { useUiStore } from '../../store/uiStore'
import NoticeDialog from './NoticeDialog'

export default function NoticeAutoOpen() {
  const theme = useTheme()
  // noSsr: 첫 렌더부터 실제 값을 받아야 아래 마운트 시 1회 판정이 맞는다(기본값은 첫 렌더에 false)
  const isNarrow = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true })
  const isTouch = useMediaQuery('(pointer: coarse)', { noSsr: true })
  const [notice] = useState(() =>
    isNarrow || isTouch ? null : autoOpenNotice(useUiStore.getState().dismissedNotices),
  )
  const [closed, setClosed] = useState(false)
  const syncPrompt = useCloudSyncStore((s) => s.prompt)

  if (!notice) return null
  return <NoticeDialog open={!closed && syncPrompt === null} initialId={notice.id} onClose={() => setClosed(true)} />
}
