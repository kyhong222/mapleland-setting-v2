# 문의하기 (계정 기반)

문의를 Supabase에 쌓고, 사용자는 답변을 앱에서 확인한다. 어드민은 앱 안에서 모아 답변한다.
계정·DB 구성은 [docs/cloud-sync.md](cloud-sync.md)와 **같은 Supabase 프로젝트**를 쓴다.

---

## §1 무엇이 바뀌었나

예전에는 비로그인으로 폼을 채우면 서버리스 프록시(`api/feedback.js`)가 GitHub 이슈를 만들었다.
연락처를 손으로 적게 했고, 답변은 GitHub에서만 볼 수 있었다.

지금은 이렇다.

| | 전 | 후 |
|---|---|---|
| 로그인 | 불필요 | **필수** |
| 신원 | 사용자가 적은 연락처 문자열 | 디스코드 계정 |
| 저장소 | GitHub 이슈 | Supabase `feedbacks` |
| 답변 확인 | GitHub | 앱 안 `내 문의` |
| 서버 코드 | `api/feedback.js` | **없음** (RLS로 브라우저 직결) · 디스코드 봇만 Edge Function(§6) |

폼 자체(유형·제목·내용)는 그대로 두었다. 연락처 칸과 스팸 허니팟만 빠졌다 —
로그인이 신원을 대신하고, 로그인 자체가 봇을 막는다.

---

## §2 스키마

### 설계 결정

- **문의와 답변을 나눈다.** 답변이 1:N이어야 상태를 바꾸지 않고 설명을 덧붙일 수 있다.
- **작성자 이름을 행에 스냅샷한다**(`author_name`/`author_avatar`). `profiles`를 조인하지 않아도
  되고, `profiles`를 공개하지 않고도 대문에서 공개 문의를 렌더할 수 있다. 닉네임이 바뀌어도
  당시 기록이 남는다.
- **`is_public`은 기본 false다.** 대문 노출은 어드민이 답변하면서 고르는 것이지, 사용자가 쓴
  순간 공개되는 게 아니다. 공개하면 **작성자 디스코드 닉네임도 함께 공개된다**.
- **`app_id`로 서비스를 가른다.** 스킬 시뮬에서 온 문의도 같은 표에 쌓이고, 대문에서는 전부
  모아 보여줄 수 있다(cloud-sync.md §3과 같은 이유).
- **어드민은 `admins` 테이블로 정한다.** JWT 클레임을 건드리는 것보다 콘솔에서 행 하나 넣는
  쪽이 싸고, RLS에서 바로 참조된다.

### DDL

Supabase Dashboard → SQL Editor에 그대로 붙여 넣는다.

```sql
-- ── 어드민 명단 ───────────────────────────────────────────────
create table public.admins (
  user_id uuid primary key references auth.users on delete cascade,
  note    text
);

-- RLS 안에서 쓰는 판별 함수. security definer라 admins의 RLS를 우회해 읽는다
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
$fn$;

-- ── 문의 ─────────────────────────────────────────────────────
create table public.feedbacks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users on delete cascade,
  app_id        text not null,
  type          text not null default 'etc' check (type in ('bug', 'idea', 'etc')),
  title         text not null,
  body          text not null,
  status        text not null default 'open'
                check (status in ('open', 'answered', 'resolved', 'wontfix')),
  -- 대문 노출 여부. 어드민이 켠다 (§2 설계 결정)
  is_public     boolean not null default false,
  -- 작성 시점 디스코드 프로필 스냅샷
  author_name   text,
  author_avatar text,
  -- 첨부 이미지의 스토리지 경로 (`<user_id>/<feedback_id>/<uuid>.<ext>`). §3 참고
  images        text[] not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index feedbacks_user_idx   on public.feedbacks (user_id, created_at desc);
create index feedbacks_public_idx on public.feedbacks (is_public, created_at desc);

-- ── 답변 (어드민만 작성) ──────────────────────────────────────
create table public.feedback_replies (
  id          uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedbacks(id) on delete cascade,
  author_id   uuid not null references auth.users,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index feedback_replies_idx on public.feedback_replies (feedback_id, created_at);

-- ── 답변이 달리면 상태를 answered로 (이미 처리한 건은 건드리지 않는다) ──
create or replace function public.mark_answered()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  update public.feedbacks
     set status = 'answered', updated_at = now()
   where id = new.feedback_id and status = 'open';
  return new;
end;
$fn$;

create trigger feedback_replies_mark_answered
  after insert on public.feedback_replies
  for each row execute function public.mark_answered();

-- ── RLS ──────────────────────────────────────────────────────
alter table public.admins           enable row level security;
alter table public.feedbacks        enable row level security;
alter table public.feedback_replies enable row level security;

-- 자기 행만 본다. 어드민 여부를 화면에서 알기 위한 것뿐이고,
-- 실제 권한은 아래 정책들이 is_admin()으로 건다
create policy own_admin_row on public.admins
  for select using (user_id = auth.uid());

-- 공개 문의는 로그인하지 않아도 읽힌다 (대문 크롤링, §3)
create policy read_feedbacks on public.feedbacks
  for select using (is_public or user_id = auth.uid() or public.is_admin());

-- 로그인해야 쓴다. anon은 auth.uid()가 null이라 자동으로 막힌다
create policy write_feedbacks on public.feedbacks
  for insert with check (user_id = auth.uid());

-- 상태·공개 여부는 어드민만 바꾼다
create policy admin_update_feedbacks on public.feedbacks
  for update using (public.is_admin()) with check (public.is_admin());
create policy admin_delete_feedbacks on public.feedbacks
  for delete using (public.is_admin());

-- 답변은 그 문의를 볼 수 있으면 읽힌다
create policy read_replies on public.feedback_replies
  for select using (
    exists (
      select 1 from public.feedbacks f
       where f.id = feedback_id
         and (f.is_public or f.user_id = auth.uid() or public.is_admin())
    )
  );

-- 답변 작성은 어드민만
create policy admin_write_replies on public.feedback_replies
  for all using (public.is_admin()) with check (public.is_admin());
```

어드민 등록은 콘솔에서 한 줄이다.

```sql
insert into public.admins (user_id, note)
select id, '운영자' from auth.users where email = '<내 디스코드 이메일>';
```

> 위 DDL을 이미 한 번 돌린 뒤라면 첨부 이미지 컬럼만 따로 추가한다:
> `alter table public.feedbacks add column if not exists images text[] not null default '{}';`

---

## §3 첨부 이미지

버그 제보는 스크린샷 한 장이 설명 열 줄보다 낫다. Supabase Storage에 올리고 경로만
`feedbacks.images`에 담는다.

**버킷은 비공개다.** 문의 자체가 기본 비공개인데 이미지만 공개 URL로 열리면 앞뒤가 안 맞는다.
읽을 때마다 서명 URL(1시간)을 만들어 쓴다. 정책이 세 부류를 통과시킨다 — 본인, 어드민,
그리고 **공개 처리된 문의의 이미지**(대문이 anon key로 서명 URL을 만들 수 있어야 한다).

경로를 `<user_id>/<feedback_id>/<uuid>.<ext>`로 잡은 건 정책에서 폴더 이름만으로 판정하기
위해서다 — 1번째 조각이 소유자, 2번째가 문의 id다.

```sql
-- 비공개 버킷 (이미 있으면 건너뛴다)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback', 'feedback', false, 5242880,
        array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

-- 자기 폴더에만 올린다
create policy feedback_images_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'feedback'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 본인 · 어드민 · 공개된 문의의 이미지
create policy feedback_images_read on storage.objects
  for select
  using (
    bucket_id = 'feedback'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
      or exists (
        select 1 from public.feedbacks f
         where f.is_public
           and f.id::text = (storage.foldername(name))[2]
      )
    )
  );

-- 정리는 어드민만
create policy feedback_images_delete on storage.objects
  for delete using (bucket_id = 'feedback' and public.is_admin());
```

앱은 한 건당 **3장 · 장당 5MB · 이미지 타입만** 받는다(버킷 설정과 클라이언트 양쪽에서 건다).

문의 행을 넣기 전에 id를 클라이언트에서 만들어(`crypto.randomUUID()`) 그 id로 업로드한다.
행 삽입이 실패하면 이미지가 고아로 남지만, 비공개 버킷이라 누구에게도 보이지 않는다.

---

## §4 대문 크롤링

`mapleland.st` 대문은 **같은 Supabase 프로젝트의 anon key**로 `feedbacks`를 읽으면 된다.
서버 코드도, 별도 API도 필요 없다. RLS가 `is_public = true`인 행만 내보낸다.

```js
// 대문 프로젝트에서
const { data } = await supabase
  .from('feedbacks')
  .select('id, app_id, type, title, body, status, author_name, author_avatar, images, created_at')
  .eq('is_public', true)
  .order('created_at', { ascending: false })
  .limit(50)
```

답변까지 함께 보이려면 `feedback_replies`를 같이 읽는다 — 공개 문의의 답변은 같은 정책으로 열린다.

첨부 이미지는 경로만 담겨 있으니 서명 URL을 만들어 쓴다. 공개 문의의 이미지는 anon key로도
서명이 되도록 정책이 열려 있다(§3).

```js
const { data: signed } = await supabase.storage
  .from('feedback')
  .createSignedUrls(row.images, 3600)
```

> **대문에서 이미지를 목록에 깔지 말 것.** 무료 한도의 병목은 저장 용량(1GB)이 아니라
> 전송량(월 5GB)이다. 방문자 1,000명이 목록에서 이미지 10장을 보면 700KB짜리 기준
> 하루 7GB로 월 한도를 하루 만에 넘긴다. 게다가 서명 URL은 매번 토큰이 달라 CDN 캐시가
> 먹지 않는다 — 같은 이미지를 100명이 봐도 100번 전송된다.
>
> 제목만 띄우고 상세를 펼칠 때 로드하거나, 같은 TTL 안에서는 서명 URL을 재사용할 것.
> 문의량이 늘어 저장 용량이 빠듯해지면 업로드 전 클라이언트 축소(긴 변 1600px + WEBP)를
> 넣는다. Supabase의 서버측 리사이즈는 유료 플랜 전용이다.

**공개되면 작성자 디스코드 닉네임도 같이 나간다.** 어드민이 `is_public`을 켜기 전에 본문을
한 번 읽게 되는 구조라(답변하면서 켠다) 실수로 개인정보가 나가는 경로는 막혀 있다.

---

## §5 화면

| 화면 | 위치 | 누가 |
|---|---|---|
| 문의 작성 | 상단 `문의하기` | 로그인한 사용자. 비로그인이면 로그인 안내만 |
| 내 문의 | 계정 메뉴 → `내 문의` | 본인 문의 + 답변 열람 |
| 문의 관리 | 계정 메뉴 → `문의 관리` | **어드민에게만 보인다** |

`문의 관리`는 상태로 거른 목록에서 답변을 쓰고, 상태와 공개 여부를 바꾼다.

**새 답변 알림** — 확인하지 않은 답변이 있으면 계정 버튼(아바타)과 메뉴의 `내 문의`에 빨간 점이
뜨고, `내 문의` 안에서는 해당 문의에 `새 답변` 칩이 붙는다.

- 로그인할 때와 탭으로 돌아올 때(`focus`) 내 문의의 가장 최근 답변 시각 한 줄만 읽는다
  (`latestReplyAt`). 실시간 구독은 두지 않았다.
- 마지막으로 확인한 답변 시각은 `profiles.feedback_seen_at`에 **계정 단위**로 둔다 — 한 기기에서
  보면 다른 기기에서도 점이 꺼진다. `내 문의`가 서비스를 가리지 않으니 전 서비스 공용 테이블에 둔다.
  기존 `own_profile` 정책(본인 행만 읽고 쓰기)이 그대로 적용돼 RLS를 새로 짤 필요가 없다.
  ```sql
  alter table public.profiles add column if not exists feedback_seen_at timestamptz;
  ```
- 저장은 **더 최근 값일 때만 덮는다**(`.or(feedback_seen_at.is.null, lt.<at>)`) — 두 기기에서 열어도
  시각이 뒤로 가지 않는다.
- `uiStore`(`mlsv2:ui`)의 `feedbackSeenAt`은 그 캐시다. 로그인·탭 복귀 때 서버 값을 합쳐 넣고,
  서버 읽기가 실패하면(컬럼 없음·오프라인) 이 값만으로 판정한다.
- 확인 시각은 클라이언트 시계가 아니라 `내 문의`에 실제로 보여준 답변의 `created_at` 최댓값이다.

데이터 접근은 `src/data/cloud/feedback.ts`에 모았다. 앱 도메인 타입을 쓰지 않으므로 나중에
어드민 화면을 별도 서비스(`admin.mapleland.st`)로 옮길 때 이 파일만 가져가면 된다.

---

## §6 디스코드 봇 (접수 알림 · 답변)

문의가 들어오면 봇이 운영자에게 **DM**을 보낸다. DM의 **[답변하기]** 버튼을 누르면 입력창(모달)이
뜨고, 제출하면 그대로 `feedback_replies`에 답변이 등록된다 — 앱의 `문의 관리`에서 쓴 답변과 똑같다.

```
feedbacks insert ─▶ 트리거(pg_net) ─▶ Edge Function ─▶ 운영자 DM [답변하기]
                                         ▲                    │ 버튼 → 모달 → 제출
                                         └── Interactions ◀───┘ ─▶ feedback_replies insert
```

코드는 `supabase/functions/feedback-discord/index.ts` 하나다. **이 레포의 유일한 서버 코드**이고,
앱 빌드와는 무관하게 Supabase CLI로 따로 배포한다.

- **DM에 그냥 타이핑한 답장은 받지 못한다.** 메시지를 받으려면 디스코드 Gateway에 상시 접속한
  프로세스가 필요한데, Edge Function은 요청이 올 때만 뜬다. 버튼·모달(Interactions)은 디스코드가
  HTTP로 보내주므로 서버 없이 된다.
- **인증은 두 갈래다.** 트리거는 `x-notify-secret` 공유 비밀로, 디스코드는 Ed25519 서명으로
  들어온다. 둘 다 Supabase JWT를 보내지 않으므로 `--no-verify-jwt`로 배포한다.
- **답변은 운영자 디스코드 ID만 등록할 수 있다.** 함수가 service role로 넣기 때문에 RLS의
  `is_admin()`을 거치지 않는다 — 대신 함수가 `DISCORD_ADMIN_ID`와 누른 사람을 직접 대조한다.
  `author_id`는 `ADMIN_USER_ID`(운영자의 `auth.users` id)로 고정한다.
- **답변이 등록되면 상태는 기존 `mark_answered` 트리거가 `answered`로 바꾼다**(§2). 상태 변경·
  공개 처리는 여전히 앱의 `문의 관리`에서 한다.
- **알림이 실패해도 문의 접수는 막지 않는다.** `pg_net`은 요청을 큐에 넣고 바로 돌아오고,
  그조차 실패하면 경고만 남긴다. Vault에 값이 없으면 조용히 건너뛴다.
- **사용자 본문에 멘션이 있어도 아무도 호출되지 않는다**(`allowed_mentions: { parse: [] }`).
- **같은 Supabase 프로젝트의 모든 서비스 문의가 온다**(§2 `app_id`). 메시지에 서비스를 표시한다.

### 세팅

**1. 디스코드 봇 만들기** — [Developer Portal](https://discord.com/developers/applications) →
New Application

- General Information → **Application ID**, **Public Key** 복사
- Bot → Reset Token → **봇 토큰** 복사 (다시 볼 수 없다)
- OAuth2 → URL Generator → scope `bot` 체크 → 나온 URL로 **운영자 서버에 봇 초대**.
  권한은 필요 없다. 봇과 운영자가 서버 하나를 공유해야 DM이 열린다.
- 디스코드 설정 → 고급 → 개발자 모드 → 내 프로필 우클릭 → **사용자 ID 복사**

**2. 운영자의 `auth.users` id 확인** — SQL Editor

```sql
select user_id from public.admins;
```

**3. 함수 배포** — Supabase CLI. `<project-ref>`는 `VITE_SUPABASE_URL`의 서브도메인이다.

```bash
supabase login
supabase link --project-ref <project-ref>
supabase secrets set \
  DISCORD_BOT_TOKEN=<봇 토큰> \
  DISCORD_PUBLIC_KEY=<Public Key> \
  DISCORD_ADMIN_ID=<내 디스코드 사용자 ID> \
  ADMIN_USER_ID=<2에서 확인한 uuid> \
  FEEDBACK_NOTIFY_SECRET=<임의의 긴 문자열>
supabase functions deploy feedback-discord --no-verify-jwt --use-api
```

`SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY`는 Edge Function에 자동으로 주어진다.
`--use-api`는 Docker 없이 Supabase 서버에서 번들하게 한다(로컬에 Docker가 없어도 된다).

**4. Interactions 엔드포인트 등록** — Developer Portal → General Information →
Interactions Endpoint URL에 `https://<project-ref>.supabase.co/functions/v1/feedback-discord`를
넣고 저장. 디스코드가 PING으로 서명 검증을 확인한 뒤에야 저장된다(실패하면 3의 Public Key를 볼 것).

**5. 트리거 연결** — SQL Editor. 함수 URL과 3에서 정한 공유 비밀을 Vault에 넣는다(한 번만).

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/feedback-discord',
                           'feedback_notify_url');
select vault.create_secret('<FEEDBACK_NOTIFY_SECRET과 같은 값>', 'feedback_notify_secret');
```

> 값을 바꿀 때는 `create_secret`를 다시 부르지 말고(이름 중복으로 실패한다)
> `select vault.update_secret(id, '<새 값>') from vault.secrets where name = '<이름>';`

```sql
create extension if not exists pg_net with schema extensions;

create or replace function public.notify_feedback_discord()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare
  url    text;
  secret text;
begin
  select decrypted_secret into url
    from vault.decrypted_secrets where name = 'feedback_notify_url';
  select decrypted_secret into secret
    from vault.decrypted_secrets where name = 'feedback_notify_secret';
  if url is null or secret is null then
    return new;
  end if;

  perform net.http_post(
    url     := url,
    body    := jsonb_build_object('record', to_jsonb(new)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', secret)
  );
  return new;
exception when others then
  -- 알림 실패가 문의 접수를 막으면 안 된다
  raise warning 'notify_feedback_discord: %', sqlerrm;
  return new;
end;
$fn$;

drop trigger if exists feedbacks_notify_discord on public.feedbacks;
create trigger feedbacks_notify_discord
  after insert on public.feedbacks
  for each row execute function public.notify_feedback_discord();
```

**6. 확인** — 앱에서 문의를 하나 남겨 DM이 오는지, [답변하기]로 등록한 답변이 앱의 `내 문의`에
보이는지 본다. DM이 안 오면 함수 응답을 확인한다(함수 로그는 Dashboard → Edge Functions → Logs).

```sql
select created, status_code, content
  from net._http_response order by created desc limit 5;
```

알림을 끄려면 `drop trigger feedbacks_notify_discord on public.feedbacks;` 한 줄이면 된다.

---

## §7 결정 이력

- **GitHub 이슈 프록시 폐기** — 계정이 생겨 신원과 답변 경로가 앱 안에서 해결됐다.
  `api/feedback.js`가 사라지면서 이 레포의 서버 코드는 0이 됐다(이후 디스코드 봇 때문에 Edge Function 하나가 생겼다 — 아래, Claude 처리는 §8).
- **허니팟 제거** — 로그인 필수가 봇을 막는다. 숨긴 입력칸을 유지할 이유가 없다.
- **답변은 어드민만** — 사용자 재질문까지는 넓히지 않았다. 필요해지면
  `admin_write_replies`를 `is_admin() or 본인 문의`로 넓히면 되고, 표 구조는 그대로 쓴다.
- **어드민 화면을 앱 안에 둔 이유** — 이 앱엔 라우터가 없어 다이얼로그가 가장 싸다.
  서비스가 늘어 문의를 한곳에서 볼 필요가 생기면 §4의 데이터 접근 파일만 들고 나가면 된다.
- **디스코드 알림: 채널 웹후크 → 봇 DM** — 처음엔 웹후크 + 멘션으로 서버 코드 없이 가려 했으나,
  알림을 개인 DM으로 받고 디스코드에서 바로 답변까지 등록하려면 봇이 필요해 Edge Function
  하나(`supabase/functions/feedback-discord`)를 들였다. 앱 자체는 여전히 서버 없이 Supabase와
  직결한다. 평문 답장 대신 버튼·모달을 쓰는 건 상시 Gateway 접속 없이 HTTP로 받기 위해서다(§6).

---

## §8 Claude 처리 (문의 → 이슈 → PR)

DM의 **[🤖 Claude로 처리]**를 누르면, GitHub Actions에서 Claude Code가 문의를 정제해 이슈로 올리고
그 이슈를 처리해 PR까지 연다. 확인이 필요하면 이슈에 질문을 남기고, 운영자는 디스코드나 GitHub에서
답한다 — **이슈 스레드가 Claude와 운영자의 문답 기록**이다.

```
[🤖 Claude로 처리] ─▶ Edge Function ─▶ repository_dispatch(문의 id만)
                                            ▼
  intake: 원문 받기(x-intake-secret) → Claude 요약·정제 → 이슈 등록 → DM "이슈 #N 등록"
                                            ▼
  work:   이슈 스레드 읽기 → ask(질문) / done(커밋) / skip(보류)
          → 워크플로가 push · PR(Closes #N) · 이슈 댓글 → DM [답하기] [이슈] [PR]
                                            ▲
  DM [답하기] → 모달 → 이슈에 "@claude …" 댓글 ─┘   (GitHub에서 직접 "@claude" 댓글을 달아도 같다)
```

코드는 `.github/workflows/feedback-claude.yml`, `.github/feedback-claude/dm.sh`, 그리고 §6의
Edge Function(버튼 2개 · 원문 제공 엔드포인트)이다.

### 공개 레포라서 지키는 것

이 레포는 공개다. 이슈·PR·**Actions 로그까지** 누구나 본다. 문의는 §4대로 운영자가 공개하기 전까지 비공개다.

- **이슈에는 Claude가 정제한 작업 설명만 올라간다.** 개인정보·욕설은 빼고 기술 정보만 남긴다.
  작성자 이름·첨부 이미지는 아예 워크플로로 넘기지 않는다. 원문 추적은 이슈 하단의 `문의 ID`로 한다.
- **원문은 dispatch 페이로드에 싣지 않는다.** 워크플로가 문의 id로 Edge Function에서 받아 파일로만 다룬다.
  step 입력(`with:`·`env:`)과 스크립트는 로그에 펼쳐져 찍히기 때문이다.
- **정제 단계가 1차 필터다.** 단순 질문·스팸은 `actionable: false`로 이슈를 만들지 않고 DM으로 사유만 온다.

### 프롬프트 인젝션 · 권한

- 원문·스레드는 "자료이지 지시가 아니다"라고 프롬프트에 못 박고, 지시는 이슈 본문 + 레포 소유자 댓글만 따른다.
- **Claude는 GitHub 토큰을 쓰지 않는다.** checkout은 `persist-credentials: false`이고, 허용 도구는
  파일 읽기/편집 · `yarn typecheck/build/tsx` · git 조회·커밋뿐이다. push · PR · 댓글은 Claude가 끝난 뒤
  워크플로 step이 한다.
- 그 step이 **커밋 안 된 변경을 버리고**, `.github/`·`supabase/`·`.env*`를 건드린 회차는 **통째로 폐기**한다.
- 재실행(`@claude` 댓글)은 저장소 쓰기 권한자(OWNER/MEMBER/COLLABORATOR)만, 그리고 `claude-feedback`
  라벨 이슈나 `claude/feedback-*` 브랜치 PR에서만 걸린다. 워크플로가 다는 댓글은 `GITHUB_TOKEN`이라
  다시 트리거되지 않는다.
- PR은 열기만 한다. 머지는 운영자가 한다.

### 브랜치 · 회차

- 이슈 #N의 작업 브랜치는 `claude/feedback-N`. 회차마다 새 러너에서 그 브랜치를 이어받는다 —
  Claude는 이전 회차를 기억하지 못하고 **스레드와 커밋 이력을 다시 읽어** 이어간다.
- 한 회차는 수 분이 걸리고 구독 사용량을 쓴다. 논의가 길어질 건은 로컬에서
  `git fetch && git checkout claude/feedback-N` 후 Claude Code로 "이슈 #N 이어서" 하는 편이 낫다.
- 같은 문의로 버튼을 다시 누르면 기존 이슈를 찾아 알려준다(`문의 ID` 검색).

### 세팅

**1. Claude 구독 토큰** — 로컬에서 `claude setup-token` → 나온 토큰을 아래 3에 넣는다.

**2. GitHub PAT** — Settings → Developer settings → Fine-grained tokens. 이 레포만, 권한은
**Contents: Read and write**(repository_dispatch에 필요) · **Issues: Read and write**.
이 토큰으로 단 댓글은 운영자 본인 이름으로 올라가므로 재실행 권한 검사를 통과한다.

**3. GitHub 레포 시크릿** — Settings → Secrets and variables → Actions

| 이름 | 값 |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | 1의 토큰 |
| `DISCORD_BOT_TOKEN` | §6의 봇 토큰 |
| `DISCORD_ADMIN_ID` | §6의 운영자 디스코드 ID |
| `FEEDBACK_INTAKE_URL` | `https://<project-ref>.supabase.co/functions/v1/feedback-discord` |
| `FEEDBACK_INTAKE_SECRET` | 임의의 긴 문자열 (4와 같은 값) |

그리고 Settings → Actions → General → Workflow permissions의
**"Allow GitHub Actions to create and approve pull requests"를 켠다** (PR 생성에 필요).

**4. Supabase 시크릿 + 재배포**

```bash
supabase secrets set \
  GH_PAT=<2의 PAT> \
  GH_REPO=kyhong222/mapleland-setting-v2 \
  FEEDBACK_INTAKE_SECRET=<3과 같은 값>
supabase functions deploy feedback-discord --no-verify-jwt --use-api
```

셋 중 하나라도 없으면 [Claude로 처리] 버튼이 붙지 않고 §6 동작 그대로다.
**워크플로는 기본 브랜치에 머지된 뒤에야** `repository_dispatch`·`issue_comment`로 돈다.

**5. 확인** — 새 문의 DM에서 버튼 → "이슈 #N 등록" DM → 결과 DM 순으로 오는지 본다.
안 오면 레포 Actions 탭의 `feedback-claude` 실행 로그를 본다(원문은 로그에 없다).

끄려면 Supabase 시크릿 `GH_PAT`를 지우면 버튼이 사라진다(`supabase secrets unset GH_PAT` 후 재배포).
