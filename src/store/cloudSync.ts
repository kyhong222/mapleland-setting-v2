/**
 * 동기화 기동/중단 + 화면용 상태. docs/cloud-sync.md §4·§5·§6
 *
 * 스토어를 직접 건드리지 않는다 — 캡처/적용은 전부 `snapshot.ts`를 거친다(스토어 조립은
 * 거기서만 한다는 규칙). 로그인 상태와의 연결은 `CloudSyncGate` 컴포넌트가 한다.
 *
 * 구독 시점이 중요하다: 이관 분기가 끝나기 **전에** 스토어를 구독하면, 계정 데이터를 적용하는
 * 동안이나 사용자가 고르기도 전에 로컬 상태가 서버로 올라가 계정 데이터를 덮는다.
 * 그래서 `beginPushing()`은 항상 분기가 끝난 뒤에 부른다.
 */

import { create } from 'zustand'
import { createCloudSync, type CloudSync, type SyncStatus } from '../data/cloud/sync'
import { APP_ID } from '../data/cloud/supabase'
import {
  applyAll,
  clearAppState,
  applySlotRows,
  captureAll,
  captureSlotRows,
  hasLocalData,
  restoreGuest,
  saveGuestBundle,
  subscribeAll,
} from './snapshot'
import { CLOUD_SCHEMA_VERSION, migrateCloudState } from './cloudSchema'

/** 사용자에게 물어야 하는 상황 */
export type CloudPrompt =
  | null
  /** 계정이 비어 있다 — 이 기기 세팅을 계정으로 올릴지 묻는다(§5) */
  | 'upload'
  /** 저장 중: 다른 기기가 먼저 썼다(§4) */
  | 'conflict'

/** 어드민 디버그로 다른 사용자의 현재 세팅을 띄워 둔 상태. docs/cloud-sync.md §9 */
export interface DebugView {
  name: string
  discordId: string | null
  /** 그 세팅이 계정에 마지막으로 저장된 시각 */
  updatedAt: string | null
}

interface CloudSyncState {
  status: SyncStatus
  message: string | null
  prompt: CloudPrompt
  /** 선택 처리 중 — 다이얼로그 버튼을 잠근다 */
  busy: boolean
  /** 디버그 보기 중이면 그 대상. 이 동안은 계정에 아무것도 올리지 않는다 */
  debugView: DebugView | null
  /** 계정 것을 받는다 (화면이 계정 기준으로 바뀐다) */
  takeRemote: () => Promise<void>
  /** 이 기기 것으로 계정을 덮는다 */
  keepLocal: () => Promise<void>
}

let engine: CloudSync | null = null
let unsubStores: (() => void) | null = null
let onVisibility: (() => void) | null = null
let onPageHide: (() => void) | null = null

const setState = (patch: Partial<CloudSyncState>) => useCloudSyncStore.setState(patch)

/** 분기가 끝난 뒤에만 부른다 (파일 상단 주석 참고) */
function beginPushing(): void {
  if (!engine || unsubStores) return
  unsubStores = subscribeAll(() => engine?.schedulePush())

  onVisibility = () => {
    if (document.visibilityState === 'visible') void engine?.checkRemoteAhead()
    else void engine?.flush()
  }
  document.addEventListener('visibilitychange', onVisibility)

  // 탭을 닫을 때 디바운스 대기 중인 변경을 흘려보낸다
  onPageHide = () => void engine?.flush()
  window.addEventListener('pagehide', onPageHide)
}

/** 올리기만 멈춘다 — 엔진(rev·기준선)은 그대로 둔다. beginPushing으로 다시 켠다 */
function pausePushing(): void {
  unsubStores?.()
  unsubStores = null
  if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
  onVisibility = null
  if (onPageHide) window.removeEventListener('pagehide', onPageHide)
  onPageHide = null
}

async function resolve(action: (e: CloudSync) => Promise<void>): Promise<void> {
  if (!engine) return
  setState({ busy: true })
  try {
    await action(engine)
  } finally {
    setState({ busy: false, prompt: null })
    beginPushing()
  }
}

export const useCloudSyncStore = create<CloudSyncState>()(() => ({
  status: 'idle',
  message: null,
  prompt: null,
  busy: false,
  debugView: null,

  // '나중에'도 이걸 쓴다 — 계정이 빈 채로 시작한다는 뜻이고, 로컬은 저장 슬롯의
  // '로컬' 탭에 그대로 남는다. 동기화를 멈춰 두면 mlsv2:slots에 로컬이 남아
  // '계정' 탭이 로컬을 계정인 것처럼 보여주게 된다.
  takeRemote: () => resolve((e) => e.takeRemote()),
  keepLocal: () => resolve((e) => e.keepLocal()),
}))

/**
 * 로그인 직후 기동. docs/cloud-sync.md §5의 네 갈래를 여기서 가른다.
 * 이미 돌고 있으면 아무것도 하지 않는다.
 */
export async function startCloudSync(userId: string): Promise<void> {
  if (engine) return

  const mine = createCloudSync({
    userId,
    appId: APP_ID,
    schemaVersion: CLOUD_SCHEMA_VERSION,
    captureState: () => captureAll(),
    captureSlots: () => captureSlotRows(),
    applyState: (payload, version) => {
      const state = migrateCloudState(payload, version)
      if (!state) return false
      applyAll(state)
      return true
    },
    applySlots: (rows) => applySlotRows(rows),
    resetState: clearAppState,
    onStatus: (status, message) => setState({ status, message: message ?? null }),
    onConflict: () => setState({ prompt: 'conflict' }),
  })
  engine = mine

  /**
   * 아래는 await를 끼고 있어, 그 사이에 로그아웃/재마운트로 stopCloudSync가 돌 수 있다
   * (개발 모드 StrictMode의 effect 2회 실행 포함). 그때 이어서 진행하면 이미 버려진
   * 엔진으로 네트워크를 때리거나 null을 참조한다.
   */
  const stale = () => engine !== mine

  const hadLocal = hasLocalData()
  // 계정 화면으로 넘어가기 전에 이 기기(게스트) 벌을 옮겨 둔다. 로그아웃하면 여기서 되돌린다.
  // 이미 있으면 덮지 않으므로, 로그인 상태로 새로고침해도 게스트 벌은 그대로다.
  saveGuestBundle()

  let hasRemote = false
  try {
    hasRemote = await mine.hasRemote()
  } catch (e) {
    if (stale()) return
    setState({ status: 'error', message: e instanceof Error ? e.message : '계정 데이터를 읽지 못했습니다.' })
    return // 서버 상태를 모르면 올리지 않는다 — 덮어쓸 위험이 있다
  }
  if (stale()) return

  if (hasRemote) {
    await mine.takeRemote()
  } else if (hadLocal) {
    // 계정이 비어 있다 = 아직 한 번도 올린 적 없다. 올릴지 물어본다.
    setState({ prompt: 'upload' }) // 고를 때까지 구독하지 않는다
    return
  }
  if (stale()) return
  beginPushing()
}

/**
 * 로그아웃 — 동기화를 멈추고, 이 기기에 남은 계정 데이터를 지운 뒤 게스트 벌로 되돌린다.
 *
 * **언마운트(탭 닫기)에서는 부르면 안 된다.** 되돌리기까지 하므로 `stopCloudSync`와 구분한다.
 * 멈추는 게 먼저다 — 순서가 바뀌면 게스트 데이터가 계정으로 올라간다.
 */
export function signOutCleanup(): void {
  stopCloudSync()
  restoreGuest()
}

/** 동기화만 멈춘다 (언마운트 등). 화면의 데이터는 건드리지 않는다 */
export function stopCloudSync(): void {
  pausePushing()
  engine?.dispose()
  engine = null
  setState({ status: 'idle', message: null, prompt: null, busy: false, debugView: null })
}

/**
 * 어드민 디버그 — 다른 사용자의 현재 세팅(user_state payload)을 이 화면에 띄운다. docs/cloud-sync.md §9
 *
 * 어드민도 로그인 중이라 화면이 곧 어드민 계정의 user_state다. 그대로 적용하면 2초 뒤
 * 제보자 세팅이 어드민 계정을 덮는다. 그래서 **먼저 어드민의 미저장 변경을 올리고(flush)
 * 올리기를 멈춘 뒤** 적용한다. 보는 동안 무엇을 바꿔도 계정에 저장되지 않는다.
 * 돌아갈 때는 계정 것을 다시 받으면 된다(exitDebugView) — 새로고침해도 같은 결과다.
 *
 * 실패하면 이유를, 성공하면 null을 돌려준다.
 */
export async function enterDebugView(payload: unknown, schemaVersion: number, info: DebugView): Promise<string | null> {
  const e = engine
  if (!e) return '계정 동기화가 시작되지 않았습니다. 잠시 뒤 다시 시도해 주세요.'
  if (useCloudSyncStore.getState().prompt !== null) return '동기화 선택을 먼저 마쳐 주세요.'
  if (schemaVersion > CLOUD_SCHEMA_VERSION) return '이 페이지보다 새 버전으로 저장된 세팅입니다. 새로고침 후 다시 시도해 주세요.'
  const state = migrateCloudState(payload, schemaVersion)
  if (!state) return '세팅 데이터 형태가 올바르지 않습니다.'

  // 이미 디버그 보기 중이면 어드민 것은 이미 올라가 있고 멈춰 있다
  if (!useCloudSyncStore.getState().debugView) {
    await e.flush()
    if (engine !== e) return '계정 동기화가 중단됐습니다.'
    pausePushing()
    // 구독만 끊으면 엔진 안의 온라인 복귀 재시도가 여전히 화면(제보자 세팅)을 올린다
    e.setHold(true)
  }
  applyAll(state)
  setState({ debugView: info })
  return null
}

/** 디버그 보기를 끝내고 어드민 자신의 계정 세팅으로 돌아간다 */
export async function exitDebugView(): Promise<void> {
  const e = engine
  if (!e || !useCloudSyncStore.getState().debugView) return
  // takeRemote는 실패해도 던지지 않고 상태만 바꾼다(성공하면 'saved'). 실패했는데 올리기를
  // 다시 켜면 화면의 제보자 세팅이 어드민 계정으로 올라간다 — 성공했을 때만 켠다.
  setState({ busy: true, status: 'syncing' })
  try {
    await e.takeRemote()
  } finally {
    if (engine === e) {
      const ok = useCloudSyncStore.getState().status === 'saved'
      setState(ok ? { busy: false, debugView: null } : { busy: false })
      if (ok) {
        e.setHold(false)
        beginPushing()
      }
    }
  }
}
