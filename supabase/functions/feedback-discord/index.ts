/**
 * 문의 ↔ 디스코드 봇. docs/feedback.md §6 · §8
 *
 * 한 함수가 세 요청을 받는다.
 *  1) DB 트리거(pg_net) — 새 문의를 운영자 DM으로 보낸다. `x-notify-secret` 헤더로 인증
 *  2) 디스코드 Interactions — 디스코드 서명(Ed25519)으로 인증
 *     - [답변하기] 버튼 → 모달 → 제출하면 feedback_replies에 넣는다
 *     - [Claude로 처리] → GitHub repository_dispatch(문의 id만). 정제·이슈 등록은 워크플로가 한다(§8)
 *     - [답하기](이슈) → 모달 → 이슈에 "@claude …" 댓글 → 워크플로가 Claude를 다시 돌린다(§8)
 *  3) GitHub 워크플로(§8) — 문의 id로 원문을 받아 간다. `x-intake-secret` 헤더로 인증.
 *     원문을 dispatch 페이로드에 싣지 않는 건 공개 레포의 Actions 로그에 남지 않게 하기 위해서다
 *
 * 평문 답장(DM에 그냥 타이핑)은 받을 수 없다 — 메시지 수신은 상시 Gateway 연결이 필요한데
 * Edge Function은 요청이 올 때만 뜬다. 버튼·모달은 HTTP로 오므로 서버 없이 된다.
 *
 * 배포: supabase functions deploy feedback-discord --no-verify-jwt --use-api
 * (디스코드도 트리거도 Supabase JWT를 보내지 않는다. 인증은 위 두 방식이 대신한다)
 */

import { createClient } from 'npm:@supabase/supabase-js@2'
import nacl from 'npm:tweetnacl@1.0.3'

const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error(`환경변수 ${k}가 없습니다`)
  return v
}

const BOT_TOKEN = env('DISCORD_BOT_TOKEN')
const PUBLIC_KEY = env('DISCORD_PUBLIC_KEY')
/** 알림을 받고 답변할 수 있는 운영자의 디스코드 사용자 ID */
const ADMIN_DISCORD_ID = env('DISCORD_ADMIN_ID')
/** 그 운영자의 auth.users id. 답변 행의 author_id가 된다 */
const ADMIN_USER_ID = env('ADMIN_USER_ID')
const NOTIFY_SECRET = env('FEEDBACK_NOTIFY_SECRET')

// Claude 처리 연동(§8). 셋 다 있어야 켜진다 — 없으면 버튼도 안 붙고 기존 동작 그대로다
/** 이 레포의 Contents·Issues 쓰기만 준 fine-grained PAT. 댓글 작성자가 운영자 본인이 된다 */
const GH_PAT = Deno.env.get('GH_PAT')
/** `owner/name` */
const GH_REPO = Deno.env.get('GH_REPO')
const INTAKE_SECRET = Deno.env.get('FEEDBACK_INTAKE_SECRET')
const CLAUDE_ON = !!(GH_PAT && GH_REPO && INTAKE_SECRET)

// service role — 답변 삽입이 RLS(is_admin)를 거치지 않는다. 운영자 확인은 아래에서 직접 한다
const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

const API = 'https://discord.com/api/v10'

const TYPE_LABEL: Record<string, string> = {
  bug: '🐛 버그 제보',
  idea: '💡 기능 건의',
  etc: '💬 기타',
}
const TYPE_COLOR: Record<string, number> = { bug: 0xed4245, idea: 0xfee75c, etc: 0x5865f2 }

/** 디스코드 모달 입력 한도 */
const REPLY_MAX = 4000

interface FeedbackRow {
  id: string
  app_id: string
  type: string
  title: string
  body: string
  author_name: string | null
  images: string[] | null
  created_at: string
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

async function discord(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bot ${BOT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`discord ${path} ${res.status}: ${await res.text()}`)
  return res.json()
}

/** GitHub REST — `/repos/<GH_REPO>` 아래 POST */
async function github(path: string, body: unknown) {
  const res = await fetch(`https://api.github.com/repos/${GH_REPO}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GH_PAT}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'feedback-discord',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`github ${path} ${res.status}: ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}

// ── 1) 새 문의 → 운영자 DM ───────────────────────────────────────

async function notify(row: FeedbackRow) {
  // DM 채널은 같은 상대면 매번 같은 id가 돌아온다. 봇과 운영자가 서버 하나를 공유해야 열린다
  const dm = await discord('/users/@me/channels', { recipient_id: ADMIN_DISCORD_ID })
  const body = row.body.length > 1000 ? `${row.body.slice(0, 1000)} …` : row.body

  await discord(`/channels/${dm.id}/messages`, {
    content: '📮 새 문의',
    // 사용자 본문에 멘션이 있어도 아무도 호출하지 않는다
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: row.title.slice(0, 256),
        description: body || undefined,
        color: TYPE_COLOR[row.type] ?? TYPE_COLOR.etc,
        fields: [
          { name: '유형', value: TYPE_LABEL[row.type] ?? row.type, inline: true },
          { name: '서비스', value: row.app_id, inline: true },
          { name: '작성자', value: row.author_name || '(이름 없음)', inline: true },
          { name: '첨부', value: `${row.images?.length ?? 0}장`, inline: true },
        ],
        footer: { text: row.id },
        timestamp: row.created_at,
      },
    ],
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 1, label: '답변하기', custom_id: `reply:${row.id}` },
          ...(CLAUDE_ON
            ? [{ type: 2, style: 2, label: '🤖 Claude로 처리', custom_id: `claude:${row.id}` }]
            : []),
        ],
      },
    ],
  })
}

// ── 2) 디스코드 Interactions ──────────────────────────────────────

const hexToBytes = (hex: string) => new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)))

function verified(req: Request, raw: string) {
  const sig = req.headers.get('x-signature-ed25519')
  const ts = req.headers.get('x-signature-timestamp')
  if (!sig || !ts) return false
  return nacl.sign.detached.verify(
    new TextEncoder().encode(ts + raw),
    hexToBytes(sig),
    hexToBytes(PUBLIC_KEY),
  )
}

/** 본인에게만 보이는 응답 */
const ephemeral = (content: string) => json({ type: 4, data: { content, flags: 64 } })

async function interact(i: any) {
  // PING — 디스코드가 엔드포인트를 등록할 때 확인한다
  if (i.type === 1) return json({ type: 1 })

  // DM에서는 user, 서버 채널에서는 member.user로 온다
  const who = i.user?.id ?? i.member?.user?.id
  if (who !== ADMIN_DISCORD_ID) return ephemeral('운영자만 답변할 수 있습니다.')

  // [답변하기] 버튼 → 모달
  if (i.type === 3 && i.data.custom_id.startsWith('reply:')) {
    const id = i.data.custom_id.slice('reply:'.length)
    return json({
      type: 9,
      data: {
        custom_id: `reply_modal:${id}`,
        title: '답변 작성',
        components: [
          {
            type: 1,
            components: [
              {
                type: 4,
                custom_id: 'body',
                label: '답변 (앱의 내 문의에 그대로 보입니다)',
                style: 2,
                required: true,
                max_length: REPLY_MAX,
              },
            ],
          },
        ],
      },
    })
  }

  // 모달 제출 → 답변 등록. 상태는 mark_answered 트리거가 answered로 바꾼다(§2)
  if (i.type === 5 && i.data.custom_id.startsWith('reply_modal:')) {
    const id = i.data.custom_id.slice('reply_modal:'.length)
    const body: string = i.data.components[0].components[0].value.trim()
    if (!body) return ephemeral('답변이 비어 있습니다.')

    const { error } = await supabase
      .from('feedback_replies')
      .insert({ feedback_id: id, author_id: ADMIN_USER_ID, body })
    if (error) return ephemeral(`답변 등록 실패: ${error.message}`)

    const quoted = body.length > 1500 ? `${body.slice(0, 1500)} …` : body
    return json({
      type: 4,
      data: {
        content: `✅ 답변을 등록했습니다 (\`${id}\`)\n>>> ${quoted}`,
        allowed_mentions: { parse: [] },
      },
    })
  }

  // [🤖 Claude로 처리] → 워크플로 기동(§8). 원문은 싣지 않는다 — 워크플로가 3)으로 받아 간다
  if (i.type === 3 && i.data.custom_id.startsWith('claude:')) {
    if (!CLAUDE_ON) return ephemeral('Claude 연동이 설정되지 않았습니다(§8 세팅).')
    const id = i.data.custom_id.slice('claude:'.length)
    try {
      await github('/dispatches', { event_type: 'feedback-intake', client_payload: { feedback_id: id } })
    } catch (e) {
      console.error(e)
      return ephemeral(`요청 실패: ${String(e).slice(0, 1500)}`)
    }
    return json({
      type: 4,
      data: { content: `🤖 Claude에 넘겼습니다 (\`${id}\`) — 요약·정제 후 이슈가 열리면 알려드립니다.` },
    })
  }

  // 워크플로 결과 DM의 [답하기] → 모달
  if (i.type === 3 && i.data.custom_id.startsWith('issue_reply:')) {
    const n = i.data.custom_id.slice('issue_reply:'.length)
    return json({
      type: 9,
      data: {
        custom_id: `issue_reply_modal:${n}`,
        title: `이슈 #${n}에 답하기`,
        components: [
          {
            type: 1,
            components: [
              {
                type: 4,
                custom_id: 'body',
                label: '답변·추가 지시 (공개 이슈에 댓글로 올라갑니다)',
                style: 2,
                required: true,
                max_length: REPLY_MAX,
              },
            ],
          },
        ],
      },
    })
  }

  // 모달 제출 → 이슈 댓글. "@claude"를 붙여 워크플로가 Claude를 다시 돌리게 한다
  if (i.type === 5 && i.data.custom_id.startsWith('issue_reply_modal:')) {
    if (!CLAUDE_ON) return ephemeral('Claude 연동이 설정되지 않았습니다(§8 세팅).')
    const n = i.data.custom_id.slice('issue_reply_modal:'.length)
    if (!/^\d+$/.test(n)) return ephemeral('잘못된 이슈 번호입니다.')
    const body: string = i.data.components[0].components[0].value.trim()
    if (!body) return ephemeral('내용이 비어 있습니다.')

    try {
      await github(`/issues/${n}/comments`, { body: `@claude\n\n${body}` })
    } catch (e) {
      console.error(e)
      return ephemeral(`댓글 등록 실패: ${String(e).slice(0, 1500)}`)
    }
    const quoted = body.length > 1500 ? `${body.slice(0, 1500)} …` : body
    return json({
      type: 4,
      data: {
        content: `💬 이슈 #${n}에 남겼습니다 — Claude가 이어서 작업합니다.\n>>> ${quoted}`,
        allowed_mentions: { parse: [] },
      },
    })
  }

  return ephemeral('알 수 없는 요청입니다.')
}

// ── 3) 워크플로 → 문의 원문(§8) ───────────────────────────────────

/** 작성자 이름·이미지 URL은 넘기지 않는다. 정제에 필요한 것만 */
async function intake(feedbackId: string) {
  const { data, error } = await supabase
    .from('feedbacks')
    .select('id, app_id, type, title, body, images, created_at')
    .eq('id', feedbackId)
    .maybeSingle()
  if (error) return json({ error: error.message }, 500)
  if (!data) return json({ error: 'not found' }, 404)
  return json({ ...data, images: data.images?.length ?? 0 })
}

// ── 진입점 ──────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })
  const raw = await req.text()

  if (req.headers.has('x-notify-secret')) {
    if (req.headers.get('x-notify-secret') !== NOTIFY_SECRET) return new Response('forbidden', { status: 403 })
    try {
      await notify(JSON.parse(raw).record)
      return json({ ok: true })
    } catch (e) {
      console.error(e)
      return json({ ok: false, error: String(e) }, 502)
    }
  }

  if (req.headers.has('x-intake-secret')) {
    if (!INTAKE_SECRET || req.headers.get('x-intake-secret') !== INTAKE_SECRET) {
      return new Response('forbidden', { status: 403 })
    }
    return intake(String(JSON.parse(raw).feedback_id ?? ''))
  }

  if (!verified(req, raw)) return new Response('invalid request signature', { status: 401 })
  return interact(JSON.parse(raw))
})
