#!/usr/bin/env bash
# 운영자에게 디스코드 DM을 보낸다. docs/feedback.md §8
#
# 사용: dm.sh <본문 파일> [이슈 번호] [PR URL]
#  - 이슈 번호가 있으면 [답하기](→ Edge Function이 모달로 받아 이슈에 "@claude" 댓글) + [이슈 #N] 링크
#  - PR URL이 있으면 [PR 보기] 링크
# 필요한 환경변수: DISCORD_BOT_TOKEN, DISCORD_ADMIN_ID (+ Actions 기본 GITHUB_SERVER_URL·GITHUB_REPOSITORY)
set -euo pipefail

file="$1"
issue="${2:-}"
pr="${3:-}"

# 디스코드 content 한도 2000자. 바이트로 자르면 글자 수는 그보다 작다
content=$(head -c 1900 "$file")

api=https://discord.com/api/v10
auth="Authorization: Bot ${DISCORD_BOT_TOKEN}"

dm=$(curl -fsS -X POST "$api/users/@me/channels" \
  -H "$auth" -H 'Content-Type: application/json' \
  -d "{\"recipient_id\":\"${DISCORD_ADMIN_ID}\"}" | jq -r .id)

buttons='[]'
if [ -n "$issue" ]; then
  buttons=$(jq -n --arg n "$issue" \
    --arg url "${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/issues/${issue}" \
    '[{type:2, style:1, label:"답하기", custom_id:("issue_reply:" + $n)},
      {type:2, style:5, label:("이슈 #" + $n), url:$url}]')
fi
if [ -n "$pr" ]; then
  buttons=$(jq --arg url "$pr" '. + [{type:2, style:5, label:"PR 보기", url:$url}]' <<<"$buttons")
fi

payload=$(jq -n --arg c "$content" --argjson b "$buttons" \
  '{content:$c, allowed_mentions:{parse:[]}}
   + (if ($b | length) > 0 then {components:[{type:1, components:$b}]} else {} end)')

curl -fsS -X POST "$api/channels/$dm/messages" \
  -H "$auth" -H 'Content-Type: application/json' -d "$payload" >/dev/null
