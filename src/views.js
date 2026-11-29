// 서버에서 그리는 화면들. 모든 사용자 입력은 esc()를 거친다.

import { esc, fmtKst, fmtYmd, daysLeft } from './lib/util.js';
import { CATEGORIES, categoryOf, flagsOf } from './lib/match.js';
import { MARKETS } from './lib/dart.js';

const CSS = `
:root{--paper:#f6f4ee;--card:#fffdf8;--ink:#1d1c1a;--muted:#6b665d;--line:#ddd8cc;--accent:#b3261e;--ok:#1f6f43;--focus:#2b5cab}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 "Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;-webkit-text-size-adjust:100%}
a{color:inherit}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line);background:var(--card)}
.brand{font-weight:800;font-size:20px;text-decoration:none;letter-spacing:-.02em}
nav{display:flex;flex-wrap:wrap;gap:14px;align-items:center;font-size:15px}
nav a{text-decoration:none}
main{max-width:760px;margin:0 auto;padding:28px 20px 64px}
h1{font-size:30px;line-height:1.3;letter-spacing:-.03em;margin:0 0 12px}
h2{font-size:20px;margin:36px 0 12px;letter-spacing:-.02em}
p{margin:0 0 12px}
.lead{font-size:18px;color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px;margin:12px 0}
.btn{display:inline-block;background:var(--ink);color:#fff;border:1px solid var(--ink);border-radius:8px;padding:11px 18px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}
.btn.kakao{background:#fee500;border-color:#fee500;color:#191919}
.btn.ghost{background:transparent;color:var(--ink)}
.btn.small{padding:5px 11px;font-size:14px}
button.link{background:none;border:0;padding:0;font:inherit;cursor:pointer;color:inherit}
form.inline{display:inline}
label{display:block;font-weight:700;margin:18px 0 6px}
.hint{display:block;font-weight:400;color:var(--muted);font-size:14px}
input[type=text],input[type=email],input[type=number],textarea,select{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff;color:var(--ink)}
input:focus-visible,textarea:focus-visible,select:focus-visible,.btn:focus-visible,a:focus-visible,button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
fieldset{border:0;padding:0;margin:18px 0 0}
legend{font-weight:700;padding:0;margin-bottom:6px}
.checks{display:flex;flex-wrap:wrap;gap:8px}
.checks label{font-weight:400;margin:0;border:1px solid var(--line);border-radius:999px;padding:5px 12px;background:#fff;cursor:pointer}
.checks input{margin-right:6px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.signup{display:flex;gap:8px;margin:18px 0 8px}
.signup input{flex:1}
.notice h3{font-size:17px;margin:2px 0 6px;line-height:1.4}
.meta{color:var(--muted);font-size:14px}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.tag{font-size:13px;border-radius:6px;padding:2px 8px;background:#e9f3ec;color:var(--ok)}
.chip{font-size:13px;border-radius:6px;padding:2px 8px;background:#ecebe6;color:#3d3a34}
.tag.flag{background:#fbeeda;color:#8a5a00}
.due{color:var(--accent);font-weight:700}
.banner{border-left:4px solid var(--ink);background:var(--card);padding:12px 14px;margin:0 0 18px;border-radius:0 8px 8px 0}
.banner.warn{border-color:var(--accent)}
.banner.ok{border-color:var(--ok)}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line);vertical-align:top}
.steps{display:grid;gap:12px;grid-template-columns:repeat(3,1fr)}
.steps .n{font-weight:800;font-size:13px;color:var(--muted)}
.steps .card{margin:0}
.price{font-size:34px;font-weight:800;letter-spacing:-.03em}
ul.plain{margin:0;padding-left:20px}
footer{max-width:760px;margin:0 auto;padding:20px;color:var(--muted);font-size:13px;border-top:1px solid var(--line)}
footer a{margin-right:12px}
@media(max-width:640px){h1{font-size:25px}.steps,.row{grid-template-columns:1fr}.signup{flex-direction:column}}
`;

export function layout({ title, body, c = {} }) {
  const user = c.user;
  const nav = user
    ? `<a href="/app">공시</a><a href="/app/watchlist">관심 종목</a>${c.billing ? '<a href="/app/billing">구독</a>' : ''}${c.isAdmin ? '<a href="/admin">관리</a>' : ''}
       <form method="post" action="/logout" class="inline"><input type="hidden" name="_csrf" value="${esc(c.csrf)}"><button class="link" type="submit">로그아웃</button></form>`
    : '<a href="/login">로그인</a>';
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
<header class="top"><a class="brand" href="${user ? '/app' : '/'}">공시인</a><nav>${nav}</nav></header>
<main>
${body}
</main>
<footer><a href="/terms">이용약관</a><a href="/privacy">개인정보처리방침</a>${isUrl(c.contactUrl) ? `<a href="${esc(c.contactUrl)}" target="_blank" rel="noopener noreferrer">문의</a>` : ''}<br>데이터 출처: 금융감독원 전자공시시스템(DART) 오픈API. 금융감독원과 제휴 관계가 없습니다. 투자 권유나 종목 추천이 아니며, 내용은 DART 원문으로 확인해야 합니다.</footer>
</body>
</html>`;
}

const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;

const KAKAO_NOTE = "카카오톡 '나와의 채팅'으로 도착합니다. 이 방식은 알림 소리가 울리지 않습니다.";

function startOptions(c, cta) {
  const kakao = c.kakao ? `<p style="margin:18px 0 8px"><a class="btn kakao" href="/auth/kakao">카카오 로그인</a></p>` : '';
  const mail = c.mailLogin
    ? `<form class="signup" method="post" action="/login">
  <input type="email" name="email" required placeholder="이메일 주소" aria-label="이메일 주소" autocomplete="email">
  <button class="btn${c.kakao ? ' ghost' : ''}" type="submit">${cta}</button>
</form>`
    : '';
  if (!kakao && !mail) return `<div class="banner warn">가입 방법이 아직 설정되지 않았습니다. KAKAO_REST_KEY 또는 RESEND_API_KEY를 설정해야 합니다.</div>`;
  return `${kakao}${kakao && mail ? '<p class="meta" style="margin:10px 0 0">또는 이메일로</p>' : ''}${mail}`;
}

export function landing({ c, plan, trialDays }) {
  const cta = c.billing ? `${trialDays}일 무료로 시작` : '무료로 시작';
  const how = c.kakao
    ? `<div class="card"><div class="n">1</div><b>카카오 로그인</b><p class="meta">가입과 카카오톡 수신 설정이 한 번에 끝납니다.</p></div>
  <div class="card"><div class="n">2</div><b>관심 종목 등록</b><p class="meta">종목코드나 종목명을 적고, 받고 싶은 공시 유형을 고릅니다.</p></div>
  <div class="card"><div class="n">3</div><b>매일 아침 7시 카카오톡</b><p class="meta">전날 올라온 공시를 종목별로 묶어, 어떤 종류의 공시인지와 함께 보냅니다.</p></div>`
    : `<div class="card"><div class="n">1</div><b>이메일로 가입</b><p class="meta">메일로 받은 링크를 누르면 끝입니다.</p></div>
  <div class="card"><div class="n">2</div><b>관심 종목 등록</b><p class="meta">종목코드나 종목명을 적고, 받고 싶은 공시 유형을 고릅니다.</p></div>
  <div class="card"><div class="n">3</div><b>매일 아침 7시 메일</b><p class="meta">전날 올라온 공시를 종목별로 묶어, 어떤 종류의 공시인지와 함께 보냅니다.</p></div>`;
  const price = c.billing
    ? `<div class="card">
  <div>${esc(plan.name)}</div>
  <div class="price">월 ${won(plan.price)}</div>
  <p class="meta">${trialDays}일 무료 체험 후 계속 쓰실 때만 결제합니다. 관심 종목 40개까지.</p>
</div>`
    : `<div class="card">
  <div class="price">무료</div>
  <p class="meta">지금은 요금을 받지 않습니다. 관심 종목 40개까지.</p>
</div>`;
  const body = `
<h1>내 종목에 공시가 뜨면,<br>다음 날 아침 ${c.kakao ? '카카오톡으로' : '메일 한 통으로'}.</h1>
<p class="lead">관심 종목을 등록해 두면 공시인이 DART를 매시간 확인하고, 새 공시를 종목별·유형별로 정리해 보내드립니다.</p>
${startOptions(c, cta)}
<p class="meta">${c.kakao ? KAKAO_NOTE : '카드 등록 없이 시작합니다. 비밀번호도 없습니다. 메일로 받은 링크로 로그인합니다.'}</p>

<h2>이렇게 동작합니다</h2>
<div class="steps">
  ${how}
</div>

<h2>어떤 공시인지 한 줄로</h2>
<article class="card notice">
  <div class="meta">코스닥 · 예시바이오 · 11/27(금) 접수</div>
  <h3>주요사항보고서(유상증자결정)</h3>
  <div class="tags"><span class="chip">증자·감자</span></div>
  <p class="meta" style="margin:8px 0 0">유상·무상증자, 감자, 주식분할처럼 발행 주식 수나 자본금이 바뀌는 결정입니다.</p>
</article>
<p class="meta">위 카드는 화면 예시이며 실제 회사나 공시가 아닙니다.</p>

<h2>하는 일과 하지 않는 일</h2>
<ul class="plain">
  <li>공시가 올라왔다는 사실과 그 유형을 알려 드립니다.</li>
  <li>종목을 추천하거나, 사고팔 시점을 말하지 않습니다. 투자 조언이 아닙니다.</li>
  <li>공시 내용은 요약하지 않고 DART 원문으로 바로 연결합니다.</li>
  <li>데이터는 금융감독원 전자공시시스템(DART) 오픈API만 씁니다.</li>
</ul>

<h2>요금</h2>
${price}`;
  return layout({ title: '공시인 — 관심 종목 공시 알림', body, c });
}

export function login({ c, error }) {
  const body = `
<h1>로그인 · 가입</h1>
<p class="lead">처음이면 자동으로 가입됩니다.</p>
${error ? `<div class="banner warn" role="alert">${esc(error)}</div>` : ''}
${startOptions(c, '로그인 링크 받기')}
<p class="meta" style="margin-top:16px">가입하면 <a href="/terms">이용약관</a>과 <a href="/privacy">개인정보처리방침</a>에 동의하는 것으로 봅니다.</p>`;
  return layout({ title: '로그인 — 공시인', body, c });
}


export function loginSent({ c, email, devLink }) {
  const body = `
<h1>메일을 확인해 주세요</h1>
<p class="lead"><b>${esc(email)}</b> 주소로 로그인 링크를 보냈습니다. 링크는 15분 동안, 한 번만 쓸 수 있습니다.</p>
<p class="meta">메일이 안 보이면 스팸함을 확인해 주세요. 짧은 시간에 여러 번 요청하면 잠시 발송이 제한됩니다.</p>
${devLink ? `<div class="banner"><b>개발 모드</b>: 메일 대신 여기서 바로 엽니다. <a href="${esc(devLink)}">로그인 링크</a></div>` : ''}`;
  return layout({ title: '메일 확인 — 공시인', body, c });
}

export function authConfirm({ c, token }) {
  const body = `
<h1>로그인</h1>
<p class="lead">아래 버튼을 누르면 로그인됩니다.</p>
<form method="post" action="/auth">
  <input type="hidden" name="token" value="${esc(token)}">
  <button class="btn" type="submit">계속하기</button>
</form>`;
  return layout({ title: '로그인 — 공시인', body, c });
}

export function errorPage(message, c = {}) {
  const body = `<h1>문제가 생겼습니다</h1><p class="lead">${esc(message)}</p><p><a class="btn ghost" href="${c.user ? '/app' : '/'}">돌아가기</a></p>`;
  return layout({ title: '오류 — 공시인', body, c });
}

function accessBanner(access, now) {
  if (access.kind === 'free') return '';
  if (access.kind === 'active') {
    return `<div class="banner ok">구독 중입니다. 이용 기간은 ${esc(fmtKst(access.until, { time: false }))}까지입니다.</div>`;
  }
  if (access.kind === 'trial') {
    const left = Math.max(daysLeft(access.until, now) ?? 0, 0);
    return `<div class="banner">무료 체험 <b>${left}일</b> 남았습니다. <a href="/app/billing">구독 신청</a></div>`;
  }
  return `<div class="banner warn">무료 체험이 끝났습니다. 알림을 계속 받으시려면 <a href="/app/billing">구독을 신청</a>해 주세요.</div>`;
}

function disclosureCard(d) {
  const cat = categoryOf(d.category);
  const head = [MARKETS[d.corp_cls], d.stock_code, `${fmtYmd(d.rcept_dt)} 접수`].filter(Boolean).join(' · ');
  const flags = flagsOf(d).map((f) => `<span class="tag flag">${esc(f)}</span>`).join('');
  return `<article class="card notice">
  <div class="meta">${esc(head)}</div>
  <h3>${esc(d.corp_name)} — <a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.title)}</a></h3>
  <div class="tags"><span class="chip">${esc(cat.label)}</span>${flags}</div>
  <p class="meta" style="margin:8px 0 0">${esc(cat.desc)}</p>
</article>`;
}

export function dashboard({ c, watchlist, access, matches, total, saved, quiet, viewDays }) {
  const empty = watchlist.items.length === 0;
  const shown = access.access ? matches : matches.slice(0, 3);
  const hidden = total - shown.length;
  const list = shown.map(disclosureCard).join('\n');
  const body = `
${accessBanner(access, c.now)}
${saved != null ? `<div class="banner ok" role="status">관심 종목을 저장했습니다. 최근 ${viewDays}일 공시 ${Number(saved)}건이 있습니다. 이 공시들은 화면에만 보이고, 알림은 앞으로 올라오는 공시부터 보냅니다.</div>` : ''}
${empty ? `<div class="banner warn">아직 관심 종목이 없습니다. <a href="/app/watchlist">관심 종목을 등록</a>하면 공시를 모아 드립니다.</div>` : ''}
${quiet.length ? `<div class="banner">최근 ${viewDays}일 동안 조건에 맞는 공시가 없는 항목: <b>${esc(quiet.join(', '))}</b>. 종목명은 DART에 나오는 이름과 정확히 같아야 합니다. 종목코드로 적으면 더 확실합니다.</div>` : ''}
<h1>관심 종목 공시</h1>
<p class="meta">최근 ${viewDays}일 · ${total}건 · 최신순</p>
${list || (empty ? '' : `<div class="card">최근 ${viewDays}일 동안 관심 종목에 올라온 공시가 없습니다. 새 공시는 매시간 확인하고, 생기면 다음 날 아침에 보내드립니다.</div>`)}
${!access.access && hidden > 0 ? `<div class="card"><b>외 ${hidden}건</b>은 구독 후 확인하실 수 있습니다. <a class="btn small" href="/app/billing">구독 신청</a></div>` : ''}
${access.access && total > shown.length ? `<p class="meta">최신 ${shown.length}건만 표시했습니다.</p>` : ''}`;
  return layout({ title: '관심 종목 공시 — 공시인', body, c });
}

const KAKAO_NOTICES = {
  ok: ['ok', '카카오톡이 연결되었습니다. 내일 아침부터 새 공시가 카카오톡으로 갑니다.'],
  noscope: ['warn', '카카오 로그인은 되었지만 카카오톡 메시지 전송에 동의하지 않아 보낼 수 없습니다. 아래에서 다시 연결해 주세요.'],
  denied: ['warn', '카카오 연결이 취소되었습니다.'],
  off: ['ok', '카카오톡 발송을 끊었습니다.'],
};

function kakaoSection(c, kakao) {
  if (!c.kakao) return '';
  const link = kakao.link;
  if (!link) {
    return `<h2>카카오톡으로 받기</h2>
<div class="card"><p>카카오 로그인으로 연결하면 매일 아침 공시가 카카오톡으로 갑니다.</p><p class="meta">${KAKAO_NOTE}</p><a class="btn kakao" href="/auth/kakao">카카오톡 연결</a></div>`;
  }
  if (!link.can_send) {
    return `<h2>카카오톡으로 받기</h2>
<div class="banner warn">카카오톡으로 보낼 수 없는 상태입니다. 메시지 전송에 동의하지 않았거나 연결이 만료되었습니다. <a class="btn small kakao" href="/auth/kakao">다시 연결</a></div>`;
  }
  return `<h2>카카오톡으로 받기</h2>
<div class="card">
  <p>연결됨${link.last_sent_at ? ` · 마지막 발송 ${esc(fmtKst(link.last_sent_at))}` : ''}</p>
  <p class="meta">${KAKAO_NOTE} 받을지 여부는 위 저장 버튼 옆 체크로 바꿉니다.</p>
  ${link.last_error ? `<p class="meta">최근 오류: ${esc(link.last_error)}</p>` : ''}
  <form method="post" action="/app/kakao/disconnect"><input type="hidden" name="_csrf" value="${esc(c.csrf)}"><button class="btn small ghost" type="submit">카카오톡 발송 끊기</button></form>
</div>`;
}

export function watchlist({ c, watchlist: w, maxItems, kakao }) {
  const cats = CATEGORIES.map(
    (k) => `<label title="${esc(k.desc)}"><input type="checkbox" name="categories" value="${esc(k.key)}"${w.categories.includes(k.key) ? ' checked' : ''}>${esc(k.label)}</label>`,
  ).join('');
  const notice = KAKAO_NOTICES[kakao.notice];
  const canKakao = c.kakao && kakao.link && kakao.link.can_send;
  const channels = [
    canKakao ? `<label><input type="checkbox" name="kakao_enabled" value="1"${kakao.link.enabled ? ' checked' : ''}>매일 아침 카카오톡으로 받기</label>` : '',
    c.user.email ? `<label><input type="checkbox" name="digest_enabled" value="1"${w.digest_enabled ? ' checked' : ''}>매일 아침 메일로 받기 (${esc(c.user.email)})</label>` : '',
  ].join('');
  const account = [c.user.email ? esc(c.user.email) : '', c.user.kakao_id ? `카카오 회원번호 ${esc(c.user.kakao_id)}` : ''].filter(Boolean).join(' · ');
  const body = `
${notice ? `<div class="banner ${notice[0]}" role="status">${notice[1]}</div>` : ''}
<h1>관심 종목</h1>
<p class="lead">여기 적은 종목의 공시만 모아 드립니다. 저장하면 최근 공시와 바로 다시 맞춥니다.</p>
<form method="post" action="/app/watchlist">
  <input type="hidden" name="_csrf" value="${esc(c.csrf)}">
  <label for="items">종목 <span class="hint">종목코드 6자리나 종목명을 쉼표 또는 줄바꿈으로 구분해 적어 주세요. 최대 ${maxItems}개. 종목명은 DART에 나오는 이름과 정확히 같아야 합니다.</span></label>
  <textarea id="items" name="items" rows="5" placeholder="005930, 000660">${esc(w.items.join(', '))}</textarea>

  <fieldset><legend>받을 공시 유형 <span class="hint">아무것도 고르지 않으면 전부 받습니다.</span></legend>
    <div class="checks">${cats}</div></fieldset>

  ${channels ? `<fieldset><legend>받는 방법</legend><div class="checks">${channels}</div></fieldset>` : ''}

  <p style="margin-top:22px"><button class="btn" type="submit">저장</button></p>
</form>
${kakaoSection(c, kakao)}
<p class="meta" style="margin-top:28px">계정: ${account}</p>`;
  return layout({ title: '관심 종목 — 공시인', body, c });
}

const REQ_STATUS = { pending: '입금 확인 중', paid: '확인 완료', rejected: '취소됨' };

export function billing({ c, access, plan, requests, bankInfo, requested, error, monthOptions }) {
  const pending = requests.some((r) => r.status === 'pending');
  const rows = requests
    .map((r) => `<tr><td>${esc(fmtKst(r.created_at, { time: false }))}</td><td>${r.months}개월</td><td>${won(r.amount)}</td><td>${esc(REQ_STATUS[r.status] ?? r.status)}</td></tr>`)
    .join('');
  const body = `
${accessBanner(access, c.now)}
${requested ? `<div class="banner ok" role="status">신청이 접수되었습니다. 입금이 확인되면 구독이 시작됩니다.</div>` : ''}
${error ? `<div class="banner warn" role="alert">${esc(error)}</div>` : ''}
<h1>구독</h1>
<div class="card">
  <div>${esc(plan.name)}</div>
  <div class="price">월 ${won(plan.price)}</div>
  <p class="meta">계좌이체로 결제합니다.</p>
  <p><b>입금 계좌</b>: ${bankInfo ? esc(bankInfo) : '신청하시면 메일로 안내드립니다.'}</p>
</div>
${
  pending
    ? `<div class="card">확인 중인 신청이 있습니다. 입금이 확인되면 메일로 알려드립니다.</div>`
    : `<h2>구독 신청</h2>
<form method="post" action="/app/billing">
  <input type="hidden" name="_csrf" value="${esc(c.csrf)}">
  <label for="months">기간</label>
  <select id="months" name="months">${monthOptions.map((m) => `<option value="${m}">${m}개월 — ${won(plan.price * m)}</option>`).join('')}</select>
  <label for="payer_name">입금자명</label>
  <input id="payer_name" type="text" name="payer_name" required maxlength="40">
  <p style="margin-top:18px"><button class="btn" type="submit">신청하기</button></p>
</form>`
}
${rows ? `<h2>신청 내역</h2><div class="scroll"><table><thead><tr><th>신청일</th><th>기간</th><th>금액</th><th>상태</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}`;
  return layout({ title: '구독 — 공시인', body, c });
}

export function unsubscribe({ c, companyId, sig, done }) {
  const body = done
    ? `<h1>공시 메일을 껐습니다</h1><p class="lead">다시 받으시려면 로그인 후 관심 종목 화면에서 켜실 수 있습니다.</p><p><a class="btn ghost" href="/login">로그인</a></p>`
    : `<h1>공시 메일 그만 받기</h1><p class="lead">아래 버튼을 누르면 매일 아침 공시 메일을 더 보내지 않습니다.</p>
<form method="post" action="/unsubscribe"><input type="hidden" name="c" value="${esc(companyId)}"><input type="hidden" name="sig" value="${esc(sig)}"><button class="btn" type="submit">그만 받기</button></form>`;
  return layout({ title: '수신 설정 — 공시인', body, c });
}

export function admin({ c, stats, pending, users, runs, outbox, msg }) {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(c.csrf)}">`;
  const pend = pending
    .map(
      (p) => `<tr><td>${esc(p.email)}</td><td>${p.months}개월</td><td>${won(p.amount)}</td><td>${esc(p.payer_name)}</td><td>${esc(p.tax_email ?? '')}<br>${esc(p.biz_no ?? '')}</td>
<td><form method="post" action="/admin/decide" class="inline">${csrf}<input type="hidden" name="id" value="${p.id}"><button class="btn small" name="action" value="approve">입금 확인</button> <button class="btn small ghost" name="action" value="reject">취소</button></form></td></tr>`,
    )
    .join('');
  const subLabel = (u) => {
    if (u.status === 'active' && u.current_period_end && Date.parse(u.current_period_end) > c.now.getTime()) return `구독 (~${fmtKst(u.current_period_end, { time: false })})`;
    if (u.trial_ends_at && Date.parse(u.trial_ends_at) > c.now.getTime()) return `체험 (~${fmtKst(u.trial_ends_at, { time: false })})`;
    return '만료';
  };
  const userRows = users.map((u) => `<tr><td>${esc(u.email ?? `카카오 ${u.kakao_id}`)}${u.kakao_linked ? ' · 카톡' : ''}</td><td>${Number(u.item_count ?? 0)}개</td><td>${esc(subLabel(u))}</td><td>${esc(fmtKst(u.created_at, { time: false }))}</td></tr>`).join('');
  const runRows = runs.map((r) => `<tr><td>${esc(r.job)}</td><td>${esc(fmtKst(r.started_at))}</td><td>${r.ok == null ? '진행 중' : r.ok ? '성공' : '실패'}</td><td>${esc(r.summary ?? '')}</td></tr>`).join('');
  const mailRows = outbox
    .map((m) => `<tr><td><a href="/admin/mail?id=${m.id}">${esc(m.subject)}</a></td><td>${esc(m.to_email)}</td><td>${esc(fmtKst(m.created_at))}</td><td>${m.error ? `실패: ${esc(m.error)}` : m.sent_at ? '발송됨' : '기록만'}</td></tr>`)
    .join('');
  const body = `
${msg ? `<div class="banner ok" role="status">${esc(msg)}</div>` : ''}
<h1>관리</h1>
<p class="meta">가입 ${stats.users}명 · 구독 ${stats.active}명 · 체험 ${stats.trial}명 · 보관 중인 공시 ${stats.disclosures}건</p>
<form method="post" action="/admin/run" class="inline">${csrf}<button class="btn small" name="job" value="ingest">지금 공시 수집</button> <button class="btn small ghost" name="job" value="digest">지금 알림 발송</button></form>
<h2>입금 확인 대기</h2>
${pend ? `<div class="scroll"><table><thead><tr><th>이메일</th><th>기간</th><th>금액</th><th>입금자명</th><th>비고</th><th></th></tr></thead><tbody>${pend}</tbody></table></div>` : '<p class="meta">대기 중인 신청이 없습니다.</p>'}
<h2>가입자</h2>
<div class="scroll"><table><thead><tr><th>이메일</th><th>관심 종목</th><th>상태</th><th>가입일</th></tr></thead><tbody>${userRows}</tbody></table></div>
<h2>작업 기록</h2>
<div class="scroll"><table><thead><tr><th>작업</th><th>시작</th><th>결과</th><th>요약</th></tr></thead><tbody>${runRows}</tbody></table></div>
<h2>최근 메일</h2>
<div class="scroll"><table><thead><tr><th>제목</th><th>받는 사람</th><th>시각</th><th>상태</th></tr></thead><tbody>${mailRows}</tbody></table></div>`;
  return layout({ title: '관리 — 공시인', body, c });
}

const isUrl = (v) => /^https?:\/\//i.test(String(v ?? ''));

function contactHtml(contact) {
  if (!isUrl(contact)) return esc(contact);
  const label = /^https:\/\/open\.kakao\.com\//i.test(contact) ? '카카오톡 오픈채팅' : contact;
  return `<a href="${esc(contact)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
}

function operatorBlock(op) {
  if (!op.name) return `<div class="banner warn">운영자 정보가 아직 등록되지 않았습니다. 서비스 공개 전에 OPERATOR_NAME, OPERATOR_CONTACT 값을 설정해야 합니다.</div>`;
  return `<p>운영자: ${esc(op.name)}${op.contact ? ` · 문의: ${contactHtml(op.contact)}` : ''}</p>`;
}

export function terms({ c, operator }) {
  const body = `
<h1>이용약관</h1>
${operatorBlock(operator)}
<h2>1. 서비스 내용</h2>
<p>공시인은 금융감독원 전자공시시스템(DART)에 공개된 공시 목록을 회원이 등록한 관심 종목과 비교해, 해당하는 공시의 제목과 유형, 원문 링크를 화면과 카카오톡, 메일로 알려 주는 서비스입니다.</p>
<h2>2. 투자 조언이 아님</h2>
<p>서비스는 특정 금융투자상품의 가치나 투자 판단에 관한 조언, 종목 추천, 매매 시점 안내를 제공하지 않습니다. 공시 유형 설명은 그 종류의 공시가 일반적으로 무엇인지에 대한 안내이며, 개별 공시의 내용이나 영향에 대한 평가가 아닙니다. 투자 판단과 그 결과에 대한 책임은 회원에게 있습니다.</p>
<h2>3. 정보의 정확성</h2>
<p>공시 수집은 지연되거나 일부 빠질 수 있고, 유형 분류는 제목을 기준으로 자동으로 이루어져 틀릴 수 있습니다. 중요한 내용은 반드시 DART 원문으로 확인해야 합니다. 서비스는 금융감독원과 제휴 관계가 없습니다.</p>
<h2>4. 요금과 환불</h2>
<p>현재는 무료로 제공합니다. 유료로 바꾸게 되면 미리 알리고, 그때 동의한 회원에게만 요금을 받습니다.</p>
<h2>5. 계정</h2>
<p>회원은 언제든지 문의처로 탈퇴와 정보 삭제를 요청할 수 있습니다.</p>
<p class="meta">이 문서는 초안입니다. 서비스 공개 전에 사업자 정보를 반영하고 법률 검토를 받아야 합니다.</p>`;
  return layout({ title: '이용약관 — 공시인', body, c });
}

export function privacy({ c, operator }) {
  const body = `
<h1>개인정보처리방침</h1>
${operatorBlock(operator)}
<h2>1. 수집하는 항목</h2>
<p>카카오 로그인을 쓰면 카카오 회원번호와 카카오톡 메시지 전송에 필요한 토큰(암호화해 보관). 이메일로 가입하면 이메일 주소. 그리고 관심 종목 목록과 받을 공시 유형.</p>
<h2>2. 이용 목적</h2>
<p>로그인, 관심 종목 공시 알림 발송.</p>
<h2>3. 보유 기간</h2>
<p>탈퇴를 요청하면 지체 없이 삭제합니다. 다만 결제 기록은 관련 법령이 정한 기간 동안 보관합니다.</p>
<h2>4. 처리 위탁과 국외 이전</h2>
<p>서비스 운영을 위해 Cloudflare(서버·데이터베이스), 카카오(로그인·카카오톡 메시지 발송), Resend(메일 발송)를 이용하며, 이 과정에서 정보가 국외 서버에 저장될 수 있습니다.</p>
<h2>5. 수집하지 않는 정보</h2>
<p>증권 계좌 정보, 보유 수량, 매매 내역, 비밀번호는 수집하지 않습니다.</p>
<h2>6. 권리 행사</h2>
<p>회원은 자신의 정보에 대한 열람, 정정, 삭제를 문의처로 요청할 수 있습니다.</p>
<p class="meta">이 문서는 초안입니다. 서비스 공개 전에 사업자 정보를 반영하고 법률 검토를 받아야 합니다.</p>`;
  return layout({ title: '개인정보처리방침 — 공시인', body, c });
}
