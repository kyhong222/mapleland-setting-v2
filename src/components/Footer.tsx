/**
 * 저작권 푸터. 모든 화면 맨 아래에 붙는다(App).
 *
 * 애드센스 자동 광고의 하단 앵커 배너가 화면 아래를 덮을 수 있어 아래 여백을 넉넉히 둔다.
 * 문의는 상단바와 같은 문의하기 창을 연다(로그인 안내는 창 안에서 한다).
 */

import { useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Link from '@mui/material/Link'
import FeedbackDialog from './FeedbackDialog'

/** 최초 공개 연도 — 현재 연도와 같으면 한 해만 적는다 */
const FIRST_YEAR = 2026
const OWNER = '메이플랜드 세팅'

export default function Footer() {
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const year = new Date().getFullYear()
  const years = year > FIRST_YEAR ? `${FIRST_YEAR}–${year}` : `${FIRST_YEAR}`

  return (
    <Box
      component="footer"
      sx={{
        mt: 'auto',
        borderTop: 1,
        borderColor: 'divider',
        px: 2,
        pt: 2,
        pb: { xs: 14, md: 10 },
        textAlign: 'center',
        color: 'text.secondary',
        fontSize: '0.75rem',
        lineHeight: 1.7,
        wordBreak: 'keep-all',
        overflowWrap: 'anywhere',
      }}
    >
      <Typography variant="inherit" component="p">
        © {years} {OWNER}. All rights reserved.
      </Typography>
      <Typography variant="inherit" component="p">
        본 사이트의 UI 구성, 가공 데이터, 소스코드의 무단 복제 및 재배포를 금지합니다.
      </Typography>
      <Typography variant="inherit" component="p">
        문의:{' '}
        <Link
          component="button"
          type="button"
          onClick={() => setFeedbackOpen(true)}
          color="inherit"
          underline="always"
          sx={{ fontSize: 'inherit', verticalAlign: 'baseline' }}
        >
          문의하기
        </Link>
      </Typography>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </Box>
  )
}
