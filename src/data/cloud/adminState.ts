/**
 * 어드민 디버그 — 다른 사용자의 "현재 화면"(user_state) 읽기. docs/cloud-sync.md §9
 *
 * 제보를 재현하려고 쓴다. 저장 슬롯이 아니라 제보자가 지금 보고 있는 세팅(2초 디바운스로
 * 계정에 올라가는 user_state)을 그대로 받아온다.
 *
 * 테이블 RLS는 그대로(본인 행만) 두고, 어드민 판별을 안에 품은 `admin_user_state` RPC
 * (security definer) 하나로만 읽는다. 어드민이 아니면 빈 결과가 돌아온다 — 그 판정은 서버가 한다.
 *
 * 이 파일도 앱 도메인 타입을 모른다(cloud/ 폴더 규칙). payload는 `unknown`으로 넘긴다.
 */

import { APP_ID, supabase } from './supabase'

export interface AdminUserState {
  userId: string
  discordId: string | null
  displayName: string | null
  /** 아래 셋은 계정에 저장된 세팅이 없으면 null (로그인만 하고 아직 아무것도 안 올라감) */
  schemaVersion: number | null
  payload: unknown
  updatedAt: string | null
}

interface Row {
  user_id: string
  discord_id: string | null
  display_name: string | null
  schema_version: number | null
  payload: unknown
  updated_at: string | null
}

/** 디스코드 사용자 ID(숫자) 또는 계정 uuid로 찾는다. 없거나 어드민이 아니면 null */
export async function adminFetchUserState(
  key: { discordId: string } | { userId: string },
): Promise<AdminUserState | null> {
  const { data, error } = await supabase().rpc('admin_user_state', {
    p_app_id: APP_ID,
    p_discord_id: 'discordId' in key ? key.discordId : null,
    p_user_id: 'userId' in key ? key.userId : null,
  })
  if (error) throw new Error(error.message)
  const r = (data as Row[] | null)?.[0]
  if (!r) return null
  return {
    userId: r.user_id,
    discordId: r.discord_id,
    displayName: r.display_name,
    schemaVersion: r.schema_version,
    payload: r.payload,
    updatedAt: r.updated_at,
  }
}
