import Box from '@mui/material/Box'
import { Analytics } from '@vercel/analytics/react'
import { useBuildStore } from './store/buildStore'
import TopBar from './components/TopBar'
import JobSelectScreen from './components/JobSelectScreen'
import Dashboard from './components/Dashboard'
import CloudSyncGate from './components/CloudSyncGate'
import DebugViewBanner from './components/DebugViewBanner'
import NoticeAutoOpen from './components/notice/NoticeAutoOpen'
import Footer from './components/Footer'

export default function App() {
  const jobId = useBuildStore((s) => s.jobId)
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', display: 'flex', flexDirection: 'column' }}>
      <DebugViewBanner />
      <TopBar />
      {jobId ? <Dashboard /> : <JobSelectScreen />}
      <Footer />
      <CloudSyncGate />
      <NoticeAutoOpen />
      <Analytics />
    </Box>
  )
}
