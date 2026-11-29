# 공시인 (v0.2)

관심 종목을 등록해 두면 금융감독원 DART 공시를 매시간 확인해, 새 공시를 종목별·유형별로 정리해서 다음 날 아침 **카카오톡**(과 선택적으로 메일)으로 보내 주는 무료 서비스입니다. Cloudflare Workers + D1 위에서 돌아갑니다.

**투자 조언 서비스가 아닙니다.** 공시가 올라왔다는 사실, 제목, 유형, 원문 링크만 전달합니다. 종목 추천, 매매 시점, 호재·악재 판단은 코드 어디에도 없고, 넣으면 안 됩니다.

## v0.2에서 바뀐 것

- **무료 모드가 기본입니다.** 구독 결제 코드는 남아 있지만 꺼져 있습니다(`BILLING_ENABLED = "0"`). 켜면 14일 체험 뒤 유료로 바뀝니다.
- **카카오 로그인으로 가입합니다.** 로그인 한 번에 가입과 카카오톡 수신 설정이 같이 끝납니다. 메일 발송 키(Resend)가 없어도 서비스가 돌아갑니다.
- **매일 아침 카카오톡으로 보냅니다.** 07:00~07:50 KST 사이에 도착합니다.

## 카카오톡 발송 방식과 한계 (꼭 읽을 것)

쓴 방식은 카카오 로그인 + 카카오톡 메시지 API의 **"나에게 보내기"** 입니다. 사용자가 메시지 전송에 동의하면, 서비스가 그 사용자의 '나와의 채팅'에 메시지를 넣습니다.

- **무료이고 심사가 없습니다.** 사업자등록도 필요 없습니다.
- **알림 소리가 울리지 않습니다.** '나와의 채팅'은 메모용이라 푸시가 뜨지 않습니다. 사용자가 카카오톡을 열어야 보입니다. 화면에도 이 점을 적어 두었습니다.
- **카카오가 권하는 용도와 다릅니다.** 카카오는 서비스가 사용자에게 보내는 알림에는 알림톡을 쓰라고 안내합니다. 지금 방식이 막히거나 제한될 수 있으니, 공개 전에 카카오 운영정책을 확인하고 사용자가 늘면 알림톡으로 옮길 준비를 하세요.
- **"채널을 친구 추가하면 오는" 방식은 무료로 안 됩니다.** 그건 알림톡이나 브랜드 메시지이고, 비즈니스 채널(사업자), 템플릿 심사, 건당 요금이 필요합니다.
- **한 통에 200자까지입니다.** 공시가 많으면 최대 3통으로 나눠 보내고, 넘치는 건 "외 N건"과 '전체 보기' 버튼으로 넘깁니다.
- **연결은 2달 동안 발송이 없으면 끊깁니다.** 토큰은 보낼 때 갱신합니다. 끊기면 관심 종목 화면에 "다시 연결"이 뜹니다.
- **Workers 무료 플랜에서는 하루 60명 안팎까지입니다.** 한 번 실행에 외부 호출 40회(`SEND_BUDGET`)로 제한했고, 07:00부터 10분마다 6번 나눠 보냅니다. 더 늘면 유료 플랜으로 올리고 `SEND_BUDGET`을 키우면 됩니다.
- **실제 카카오 앱으로 호출해 본 적이 없습니다.** 흉내 서버로만 검증했습니다.

## 들어 있는 것

| 기능 | 설명 |
|---|---|
| 가입·로그인 | 카카오 로그인. Resend 키가 있으면 이메일 링크 로그인도 켜짐 |
| 관심 종목 | 종목코드 또는 종목명 최대 40개, 받을 공시 유형 선택 |
| 공시 수집 | 매시 5분, 코스피·코스닥 공시를 최신순으로 받다가 새 공시가 없으면 멈춤. 06:35 KST에 전날 치를 한 번 더 전부 확인 |
| 유형 분류 | 보고서명 기준 14개 유형과 중립적인 한 줄 설명 |
| 아침 알림 | 아직 알리지 않은 관심 종목 공시를 회사별로 묶어 카카오톡·메일로 발송 |
| 관리 화면 | `/admin`: 가입 현황, 작업 기록, 발송 메일 확인, 수동 실행 |

## 폴더 구조

```
src/index.js          Worker 진입점 (웹 요청, 예약 작업 3종)
src/app.js            라우팅과 요청 처리 (카카오 로그인 포함)
src/views.js          화면
src/lib/dart.js       DART 공시검색 API 호출과 정규화
src/lib/match.js      공시 유형 분류, 관심 종목 매칭
src/lib/kakao.js      카카오 로그인, 토큰 갱신·암호화, 나에게 보내기, 200자 메시지 나누기
src/lib/pipeline.js   수집 → 매칭 → 발송
src/lib/report.js     메일 본문
src/lib/billing.js    요금과 구독 상태 (기본 꺼짐)
src/lib/auth.js       로그인 토큰, 세션, 서명
src/lib/devdata.js    로컬 개발용 예시 공시 (실제 회사·공시 아님)
schema.sql            D1 스키마
test/                 단위 테스트 (node --test)
scripts/probe.mjs     실제 DART 인증키로 API 응답 확인
scripts/ci-*.{mjs,sh} 자동 배포용 (D1 준비, 비밀값 넣기)
```

## 이 서비스의 주소와 설정값

| 항목 | 값 |
|---|---|
| 서비스 주소 | `https://gongsiin.lobstermeeat.workers.dev` |
| 카카오 리다이렉트 URI | `https://gongsiin.lobstermeeat.workers.dev/auth/kakao/callback` |
| 카카오 웹 도메인 | `https://gongsiin.lobstermeeat.workers.dev` |
| 문의 | 카카오톡 오픈채팅 (`OPERATOR_CONTACT`) |

## 배포하기 (터미널 없이)

GitHub 저장소의 **Settings → Secrets and variables → Actions → New repository secret**에 아래 값을 넣으면, main 브랜치에 올라갈 때마다 자동으로 테스트하고 배포합니다. 값을 넣은 뒤 처음 한 번은 **Actions → deploy → Run workflow**로 직접 돌리면 됩니다.

| Secret 이름 | 어디서 받나 | 필수 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare 대시보드 → 프로필 → API Tokens → Create Token. "Edit Cloudflare Workers" 템플릿에 **Account · D1 · Edit** 권한을 추가 | 필수 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 대시보드 → Workers & Pages 화면의 Account ID | 필수 |
| `KAKAO_REST_KEY` | 카카오디벨로퍼스 앱의 REST API 키 | 카카오톡 발송에 필수 |
| `KAKAO_CLIENT_SECRET` | 같은 앱의 클라이언트 시크릿 | 켜져 있으면 필수 |
| `DART_API_KEY` | opendart.fss.or.kr 인증키 신청 | 공시 수집에 필수 |
| `ADMIN_KAKAO_ID` | 배포 후 카카오로 로그인하면 '관심 종목' 화면 맨 아래에 보이는 회원번호 | 관리 화면용 |
| `RESEND_API_KEY`, `ADMIN_EMAIL` | 메일로도 보낼 때만 | 선택 |

자동 배포가 하는 일: D1 데이터베이스가 없으면 만들기 → 테이블 만들기 → 배포 → 위 값을 Worker 비밀값으로 넣기. 세션용 비밀값(`SESSION_SECRET`)은 처음 한 번 자동으로 만들고 그 뒤로는 바꾸지 않습니다.

이 자동 배포 단계는 가짜 명령으로 흐름만 확인했고, 실제 Cloudflare 계정으로 돌려 본 적은 없습니다. 처음 실행에서 실패하면 Actions 로그의 오류를 보고 고쳐야 합니다.

### 카카오디벨로퍼스 앱 설정 (developers.kakao.com, 무료)
메뉴 이름은 콘솔 개편에 따라 다를 수 있습니다.

1. 앱을 만듭니다.
2. **REST API 키**와 **클라이언트 시크릿**을 확인해 위 표의 Secret으로 넣습니다.
3. **카카오 로그인**을 사용으로 켭니다.
4. **리다이렉트 URI**에 `https://gongsiin.lobstermeeat.workers.dev/auth/kakao/callback`을 등록합니다.
5. **동의항목**에서 "카카오톡 메시지 전송(talk_message)"을 설정합니다.
6. **웹 도메인**에 `https://gongsiin.lobstermeeat.workers.dev`를 등록합니다. 등록하지 않으면 메시지의 '전체 보기' 버튼이 동작하지 않습니다.
7. 로그인 버튼은 카카오 디자인 가이드의 공식 버튼 이미지로 바꾸는 것을 권합니다(지금은 글자만 있는 노란 버튼입니다).

### DART 인증키 (opendart.fss.or.kr, 무료)
오픈API 이용약관도 직접 읽어 보세요. 이 코드를 만들 때는 약관 페이지를 열어 보지 못했습니다.

## 로컬에서 실행

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev            # http://localhost:8787
```

- `DEV_MODE=1`이면 이메일 로그인 링크가 화면에 바로 표시되고, DART 인증키가 없을 때 예시 공시를 씁니다.
- 수집: `curl "http://localhost:8787/__scheduled?cron=5+*+*+*+*"`
- 발송: `curl "http://localhost:8787/__scheduled?cron=*/10+22+*+*+*"`
- 카카오 로그인까지 로컬에서 보려면 카카오 앱의 리다이렉트 URI에 `http://localhost:8787/auth/kakao/callback`을 추가하고 `.dev.vars`에 키를 넣습니다.
- `.dev.vars`의 `APP_URL=http://localhost:8787`이 `wrangler.toml`의 실제 주소를 덮어씁니다.

## 직접 배포하기 (터미널을 쓸 때)

```bash
npx wrangler d1 create gongsiin         # 출력된 database_id를 wrangler.toml에 넣는다
npm run db:remote
npx wrangler secret put SESSION_SECRET  # 32자 이상 임의 문자열. 나중에 바꾸면 카카오 연결이 모두 끊긴다
npx wrangler secret put KAKAO_REST_KEY
npx wrangler secret put KAKAO_CLIENT_SECRET
npx wrangler secret put DART_API_KEY
npm run deploy
```

운영 환경에는 `DEV_MODE`를 넣지 마세요.

## 배포 직후 확인할 것

1. `DART_API_KEY=키 npm run probe`로 DART 응답 필드와 정렬 순서를 확인합니다.
2. 카카오로 로그인해 동의 화면에 "카카오톡 메시지 전송"이 나오는지 확인합니다.
3. 관심 종목을 넣고 `/admin`에서 "지금 공시 수집" → "지금 알림 발송"을 눌러, 카카오톡 '나와의 채팅'에 메시지가 오는지 확인합니다.
4. 메시지의 '전체 보기' 버튼이 서비스로 열리는지 확인합니다.

## 법적으로 확인할 것 (공개 전)

- **유사투자자문업 해당 여부.** 무료이고 공시 사실만 전달하므로 대가를 받는 투자 조언과는 거리가 있지만, 나중에 유료로 바꾸려면 그 전에 금융감독원이나 변호사에게 확인하세요.
- **넣으면 안 되는 것.** 종목 추천, 목표가, "호재/악재" 표시, 수익률 언급, 회원과의 1:1 상담이나 채팅방. 유형 설명 문구에 판단 표현이 없는지는 테스트(`test/match.test.js`)가 검사합니다.
- **개인정보.** 카카오 회원번호와 메시지 전송용 토큰을 보관합니다. 토큰은 AES-GCM으로 암호화해 저장합니다. 개인정보처리방침(`/privacy`)은 초안입니다.
- **"금융감독원"·"DART"·"카카오" 표시.** 제휴처럼 보이면 안 됩니다.

## 알아 둘 그 밖의 한계

- 공시 내용은 요약하지 않습니다. 제목과 유형까지만 알려 줍니다.
- 유형 분류는 제목 기준이라 틀릴 수 있습니다.
- 실시간이 아닙니다. 수집은 한 시간에 한 번, 알림은 하루에 한 번입니다.
- 종목명은 DART 표기와 정확히 같아야 잡힙니다. 종목코드가 더 확실합니다.
- 공시가 몰리는 날에는 수집이 Workers 무료 한도를 넘을 수 있습니다. 작업 기록에 실패가 보이면 유료 플랜으로 올리세요.
- 탈퇴는 문의로 처리합니다. 카카오톡 발송만 끊는 것은 화면에서 됩니다.
