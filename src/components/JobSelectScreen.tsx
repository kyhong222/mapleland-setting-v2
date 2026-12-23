import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import ButtonBase from '@mui/material/ButtonBase'
import { ALL_CLASSES, jobsOfClass, JOB_ORDER_LABELS } from '../domain/jobs'
import type { JobId, JobOrder } from '../domain/jobs'
import { useBuildStore } from '../store/buildStore'

/** 한 계열(모험가/시그너스/레지스탕스/레전드)의 클래스별 직업 그리드 */
function OrderSection({ order, onSelect }: { order: JobOrder; onSelect: (id: JobId) => void }) {
  return (
    <Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 2 }}>
        {JOB_ORDER_LABELS[order]}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, 1fr)',
            sm: 'repeat(3, 1fr)',
            md: 'repeat(5, 1fr)',
          },
          gap: 2,
        }}
      >
        {/* 직업이 없는 클래스는 뺀다 (레지스탕스는 아직 마법사뿐, 레전드는 전사뿐) */}
        {ALL_CLASSES.filter((cls) => jobsOfClass(cls.id, order).length > 0).map((cls) => (
          <Box key={cls.id}>
            <Typography
              variant="h6"
              align="center"
              sx={{ fontWeight: 800, mb: 1.5, color: 'primary.main' }}
            >
              {cls.label}
            </Typography>
            <Stack spacing={1.5}>
              {jobsOfClass(cls.id, order).map((job) => (
                <ButtonBase
                  key={job.id}
                  onClick={() => onSelect(job.id)}
                  sx={{ borderRadius: 2, display: 'block' }}
                >
                  <Paper
                    variant="outlined"
                    sx={{
                      py: 2,
                      px: 1,
                      textAlign: 'center',
                      transition: 'border-color .15s, transform .1s',
                      '&:hover': {
                        borderColor: 'primary.main',
                        transform: 'translateY(-2px)',
                      },
                    }}
                  >
                    <Typography sx={{ fontWeight: 700 }}>{job.label}</Typography>
                  </Paper>
                </ButtonBase>
              ))}
            </Stack>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

export default function JobSelectScreen() {
  const selectJob = useBuildStore((s) => s.selectJob)

  return (
    <Container maxWidth="lg" sx={{ py: 6 }}>
      <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
        직업 선택
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>
        직업은 선택 후 변경할 수 없습니다. 변경하려면 초기화 후 새로 작성하세요.
      </Typography>

      <Stack spacing={5}>
        <OrderSection order="explorer" onSelect={selectJob} />
        <OrderSection order="cygnus" onSelect={selectJob} />
        <OrderSection order="resistance" onSelect={selectJob} />
        <OrderSection order="legend" onSelect={selectJob} />
      </Stack>
    </Container>
  )
}
