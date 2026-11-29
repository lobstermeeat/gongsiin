#!/usr/bin/env bash
# 배포 자동화용: GitHub 저장소 Secrets에 넣어 둔 값을 Cloudflare Worker의 비밀값으로 옮긴다.
# 값이 비어 있는 항목은 건너뛴다. 값 자체는 어디에도 출력하지 않는다.
set -euo pipefail

# SESSION_SECRET은 한 번만 만든다. 이미 있으면 절대 바꾸지 않는다 (바꾸면 카카오 연결이 모두 끊긴다).
LIST="$(npx wrangler secret list)"
if grep -q 'SESSION_SECRET' <<<"$LIST"; then
  echo "SESSION_SECRET: 이미 있음"
else
  openssl rand -base64 48 | tr -d '\n' | npx wrangler secret put SESSION_SECRET >/dev/null
  echo "SESSION_SECRET: 새로 만들어 넣음"
fi

for name in KAKAO_REST_KEY KAKAO_CLIENT_SECRET DART_API_KEY ADMIN_KAKAO_ID RESEND_API_KEY ADMIN_EMAIL; do
  value="${!name:-}"
  if [ -n "$value" ]; then
    printf '%s' "$value" | npx wrangler secret put "$name" >/dev/null
    echo "$name: 넣음"
  else
    echo "$name: 값이 없어 건너뜀"
  fi
done
