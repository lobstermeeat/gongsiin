// 라우팅과 요청 처리

import * as db from './lib/db.js';
import * as views from './views.js';
import { makeSession, readSession, csrfToken, randomToken, sha256Hex, verify, SESSION_TTL_SEC } from './lib/auth.js';
import { accessState, accessFor, billingOn, plan, amountFor, activate, MONTH_OPTIONS, TRIAL_DAYS } from './lib/billing.js';
import { kakaoOn, authorizeUrl, exchangeCode, tokenInfo, encryptToken } from './lib/kakao.js';
import { sendMail } from './lib/mail.js';
import { loginMail, paymentApprovedMail, paymentRequestedMail, adminRequestMail } from './lib/report.js';
import { ingest, sendDigests, rematchWatchlist, VIEW_DAYS } from './lib/pipeline.js';
import { cleanList, normEmail, kstYmd } from './lib/util.js';
import { CATEGORY_KEYS, normName } from './lib/match.js';

const MAX_ITEMS = 40;

const COOKIE = 'bw_sid';
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS, ...headers } });

const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...headers } });

function readCookie(request, name) {
  const raw = request.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function sessionCookie(env, value, maxAge) {
  const secure = String(env.APP_URL ?? '').startsWith('https://') ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

async function readForm(c, { csrf = true } = {}) {
  const ct = c.request.headers.get('content-type') ?? '';
  if (!/application\/x-www-form-urlencoded|multipart\/form-data/.test(ct)) throw new HttpError(400, '잘못된 요청입니다.');
  const form = await c.request.formData();
  if (csrf && (!c.user || form.get('_csrf') !== c.csrf)) {
    throw new HttpError(403, '세션이 만료되었습니다. 페이지를 새로 고친 뒤 다시 시도해 주세요.');
  }
  return form;
}

const text = (form, key, max = 200) => String(form.get(key) ?? '').trim().slice(0, max);

const needUser = (fn) => (c) => (c.user ? fn(c) : redirect('/login'));
const needBilling = (fn) =>
  needUser((c) => {
    if (!c.billing) throw new HttpError(404, '페이지를 찾을 수 없습니다.');
    return fn(c);
  });
const needAdmin = (fn) => (c) => {
  if (!c.user) return redirect('/login');
  if (!c.isAdmin) throw new HttpError(404, '페이지를 찾을 수 없습니다.');
  return fn(c);
};

// ── 공개 화면 ──────────────────────────────────────────
const landing = (c) => html(views.landing({ c, plan: plan(c.env), trialDays: TRIAL_DAYS }));
const loginForm = (c) =>
  c.user ? redirect('/app') : html(views.login({ c, error: c.url.searchParams.get('kakao') === 'denied' ? '카카오 로그인이 취소되었습니다.' : '' }));

async function loginSubmit(c) {
  if (!c.mailLogin) throw new HttpError(404, '이메일 로그인은 꺼져 있습니다.');
  const form = await readForm(c, { csrf: false });
  const email = normEmail(form.get('email'));
  if (!email) return html(views.login({ c, error: '이메일 주소를 다시 확인해 주세요.' }), 400);
  const nowIso = c.now.toISOString();
  const recent = await db.countRecentTokens(c.env.DB, email, new Date(c.now.getTime() - 15 * 60000).toISOString());
  let devLink = null;
  if (recent < 5) {
    const token = randomToken();
    await db.insertLoginToken(c.env.DB, await sha256Hex(token), email, new Date(c.now.getTime() + 15 * 60000).toISOString(), nowIso);
    const link = `${c.appUrl}/auth?token=${token}`;
    await sendMail(c.env, { to: email, ...loginMail(link) });
    if (c.dev) devLink = link;
  }
  // 가입 여부와 상관없이 같은 화면을 보여 준다
  return html(views.loginSent({ c, email, devLink }));
}

function authConfirm(c) {
  const token = c.url.searchParams.get('token') ?? '';
  if (!/^[\w-]{20,100}$/.test(token)) throw new HttpError(400, '로그인 링크가 올바르지 않습니다.');
  // 메일 보안 검사기가 링크를 미리 열어 토큰을 써 버리지 않도록, 버튼을 눌러야 로그인된다
  return html(views.authConfirm({ c, token }));
}

async function authSubmit(c) {
  const form = await readForm(c, { csrf: false });
  const token = text(form, 'token', 100);
  const nowIso = c.now.toISOString();
  const email = token ? await db.consumeLoginToken(c.env.DB, await sha256Hex(token), nowIso) : null;
  if (!email) throw new HttpError(400, '로그인 링크가 만료되었거나 이미 사용되었습니다. 다시 요청해 주세요.');
  let user = await db.getUserByEmail(c.env.DB, email);
  let isNew = false;
  if (!user) {
    user = await db.createUser(c.env.DB, { email }, nowIso, new Date(c.now.getTime() + TRIAL_DAYS * 86400000).toISOString());
    isNew = true;
  }
  const sid = await makeSession(c.env.SESSION_SECRET, user.id, c.now);
  return redirect(isNew ? '/app/watchlist' : '/app', { 'set-cookie': sessionCookie(c.env, sid, SESSION_TTL_SEC) });
}

// ── 카카오 로그인·연결 ─────────────────────────────────
const STATE_COOKIE = 'bw_kst';

function stateCookie(env, value, maxAge) {
  const secure = String(env.APP_URL ?? '').startsWith('https://') ? '; Secure' : '';
  return `${STATE_COOKIE}=${value}; Path=/auth/kakao; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function redirectWithCookies(to, cookies) {
  const h = new Headers({ location: to, 'cache-control': 'no-store' });
  for (const ck of cookies) h.append('set-cookie', ck);
  return new Response(null, { status: 303, headers: h });
}

function kakaoStart(c) {
  if (!c.kakao) throw new HttpError(404, '페이지를 찾을 수 없습니다.');
  const state = randomToken(24);
  return redirectWithCookies(authorizeUrl(c.env, c.appUrl, state), [stateCookie(c.env, state, 600)]);
}

async function kakaoCallback(c) {
  if (!c.kakao) throw new HttpError(404, '페이지를 찾을 수 없습니다.');
  const q = c.url.searchParams;
  const state = q.get('state') ?? '';
  const saved = readCookie(c.request, STATE_COOKIE);
  if (!saved || !state || saved !== state) throw new HttpError(400, '카카오 로그인 요청이 만료되었습니다. 처음부터 다시 시도해 주세요.');
  const clear = stateCookie(c.env, '', 0);
  if (q.get('error')) return redirectWithCookies(c.user ? '/app/watchlist?kakao=denied' : '/login?kakao=denied', [clear]);
  const code = q.get('code');
  if (!code) throw new HttpError(400, '카카오 로그인 응답이 올바르지 않습니다.');

  let tok;
  let kakaoId;
  try {
    tok = await exchangeCode(c.env, c.appUrl, code, c.now);
    kakaoId = (await tokenInfo(c.env, tok.access_token)).id;
  } catch (e) {
    console.error('kakao callback', e);
    throw new HttpError(502, '카카오와 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  const nowIso = c.now.toISOString();
  const owner = await db.getUserByKakaoId(c.env.DB, kakaoId);
  let user = c.user;
  let isNew = false;
  if (user) {
    if (owner && owner.id !== user.id) throw new HttpError(409, '이 카카오계정은 이미 다른 계정에 연결되어 있습니다.');
    if (user.kakao_id && user.kakao_id !== kakaoId) throw new HttpError(409, '이 계정에는 다른 카카오계정이 연결되어 있습니다.');
    if (!user.kakao_id) await db.setUserKakaoId(c.env.DB, user.id, kakaoId);
  } else if (owner) {
    user = owner;
  } else {
    user = await db.createUser(c.env.DB, { kakaoId }, nowIso, new Date(c.now.getTime() + TRIAL_DAYS * 86400000).toISOString());
    isNew = true;
  }

  const canSend = tok.scopes.includes('talk_message');
  await db.upsertKakaoLink(
    c.env.DB,
    user.id,
    {
      access_enc: await encryptToken(c.env.SESSION_SECRET, tok.access_token),
      access_expires_at: tok.access_expires_at,
      refresh_enc: tok.refresh_token ? await encryptToken(c.env.SESSION_SECRET, tok.refresh_token) : null,
      refresh_expires_at: tok.refresh_expires_at,
      can_send: canSend,
    },
    nowIso,
  );
  const sid = await makeSession(c.env.SESSION_SECRET, user.id, c.now);
  const to = isNew || !canSend || c.user ? `/app/watchlist?kakao=${canSend ? 'ok' : 'noscope'}` : '/app';
  return redirectWithCookies(to, [sessionCookie(c.env, sid, SESSION_TTL_SEC), clear]);
}

async function kakaoDisconnect(c) {
  await readForm(c);
  await db.deleteKakaoLink(c.env.DB, c.user.id);
  return redirect('/app/watchlist?kakao=off');
}

async function logout(c) {
  if (c.user) await readForm(c);
  return redirect('/', { 'set-cookie': sessionCookie(c.env, '', 0) });
}

async function unsubscribeForm(c) {
  const id = c.url.searchParams.get('c') ?? '';
  const sig = c.url.searchParams.get('sig') ?? '';
  if (!/^\d+$/.test(id) || !(await verify(c.env.SESSION_SECRET, 'unsub', id, sig))) throw new HttpError(400, '링크가 올바르지 않습니다.');
  return html(views.unsubscribe({ c, companyId: id, sig }));
}

async function unsubscribeSubmit(c) {
  const form = await readForm(c, { csrf: false });
  const id = text(form, 'c', 20);
  const sig = text(form, 'sig', 100);
  if (!/^\d+$/.test(id) || !(await verify(c.env.SESSION_SECRET, 'unsub', id, sig))) throw new HttpError(400, '링크가 올바르지 않습니다.');
  await db.setDigest(c.env.DB, Number(id), false);
  return html(views.unsubscribe({ c, done: true }));
}

const operator = (env) => ({ name: env.OPERATOR_NAME ?? '', contact: env.OPERATOR_CONTACT ?? '' });

// ── 회원 화면 ──────────────────────────────────────────
async function dashboard(c) {
  const [watchlist, sub] = await Promise.all([db.getWatchlistByUser(c.env.DB, c.user.id), db.getSubscription(c.env.DB, c.user.id)]);
  const access = accessFor(c.env, sub, c.now);
  const since = kstYmd(new Date(c.now.getTime() - VIEW_DAYS * 86400000));
  const [matches, total, seen] = await Promise.all([
    db.listMatches(c.env.DB, watchlist.id, since, 60),
    db.countMatches(c.env.DB, watchlist.id, since),
    db.listMatchedKeys(c.env.DB, watchlist.id),
  ]);
  const seenKeys = new Set();
  for (const r of seen) {
    if (r.stock_code) seenKeys.add(String(r.stock_code).toLowerCase());
    seenKeys.add(r.name_norm);
  }
  const quiet = watchlist.items.filter((it) => !seenKeys.has(normName(it)));
  const savedRaw = c.url.searchParams.get('saved');
  const saved = savedRaw != null && /^\d+$/.test(savedRaw) ? Number(savedRaw) : null;
  return html(views.dashboard({ c, watchlist, access, matches, total, saved, quiet, viewDays: VIEW_DAYS }));
}

async function watchlistForm(c) {
  const [watchlist, link] = await Promise.all([db.getWatchlistByUser(c.env.DB, c.user.id), db.getKakaoLink(c.env.DB, c.user.id)]);
  return html(views.watchlist({ c, watchlist, maxItems: MAX_ITEMS, kakao: { link, notice: c.url.searchParams.get('kakao') ?? '' } }));
}

async function watchlistSubmit(c) {
  const form = await readForm(c);
  const watchlist = {
    items: cleanList(form.get('items'), { max: MAX_ITEMS, maxLen: 40 }),
    categories: form.getAll('categories').map(String).filter((v) => CATEGORY_KEYS.includes(v)),
    digest_enabled: !!c.user.email && form.get('digest_enabled') === '1',
  };
  await db.saveWatchlist(c.env.DB, c.user.id, watchlist, c.now.toISOString());
  await db.setKakaoEnabled(c.env.DB, c.user.id, form.get('kakao_enabled') === '1');
  const saved = await db.getWatchlistByUser(c.env.DB, c.user.id);
  const n = await rematchWatchlist(c.env, saved, c.now);
  return redirect(`/app?saved=${n}`);
}

async function billingPage(c, extra = {}, status = 200) {
  const [sub, requests] = await Promise.all([db.getSubscription(c.env.DB, c.user.id), db.listPaymentRequestsByUser(c.env.DB, c.user.id)]);
  return html(
    views.billing({
      c,
      access: accessState(sub, c.now),
      plan: plan(c.env),
      requests,
      bankInfo: c.env.BANK_INFO ?? '',
      requested: c.url.searchParams.get('requested') === '1',
      monthOptions: MONTH_OPTIONS,
      ...extra,
    }),
    status,
  );
}

async function billingSubmit(c) {
  const form = await readForm(c);
  const months = Number(form.get('months'));
  const payerName = text(form, 'payer_name', 40);
  const taxRaw = text(form, 'tax_email', 254);
  const taxEmail = taxRaw ? normEmail(taxRaw) : null;
  const bizNo = text(form, 'biz_no', 12).replace(/\D/g, '');
  if (!MONTH_OPTIONS.includes(months)) return billingPage(c, { error: '기간을 다시 선택해 주세요.' }, 400);
  if (!payerName) return billingPage(c, { error: '입금자명을 입력해 주세요.' }, 400);
  if (taxRaw && !taxEmail) return billingPage(c, { error: '세금계산서 이메일 주소를 확인해 주세요.' }, 400);
  if (bizNo && bizNo.length !== 10) return billingPage(c, { error: '사업자등록번호는 숫자 10자리입니다.' }, 400);
  const existing = await db.listPaymentRequestsByUser(c.env.DB, c.user.id);
  if (existing.some((r) => r.status === 'pending')) return redirect('/app/billing');
  const amount = amountFor(c.env, months);
  await db.createPaymentRequest(
    c.env.DB,
    { user_id: c.user.id, months, amount, payer_name: payerName, tax_email: taxEmail, biz_no: bizNo || null },
    c.now.toISOString(),
  );
  if (c.user.email) await sendMail(c.env, { to: c.user.email, ...paymentRequestedMail({ months, amount, bankInfo: c.env.BANK_INFO ?? '', appUrl: c.appUrl }) });
  if (c.env.ADMIN_EMAIL) {
    await sendMail(c.env, { to: String(c.env.ADMIN_EMAIL).trim(), ...adminRequestMail({ email: c.user.email ?? `카카오 ${c.user.kakao_id}`, months, amount, payerName, appUrl: c.appUrl }) });
  }
  return redirect('/app/billing?requested=1');
}

// ── 관리자 ─────────────────────────────────────────────
async function adminPage(c) {
  const nowIso = c.now.toISOString();
  const [stats, pending, users, runs, outbox] = await Promise.all([
    db.adminStats(c.env.DB, nowIso),
    db.listPendingRequests(c.env.DB),
    db.listUsersAdmin(c.env.DB),
    db.listRuns(c.env.DB),
    db.listOutbox(c.env.DB),
  ]);
  return html(views.admin({ c, stats, pending, users, runs, outbox, msg: c.url.searchParams.get('msg') ?? '' }));
}

async function adminDecide(c) {
  const form = await readForm(c);
  const id = Number(form.get('id'));
  const action = text(form, 'action', 10);
  const req = Number.isInteger(id) ? await db.getPaymentRequest(c.env.DB, id) : null;
  if (!req || !['approve', 'reject'].includes(action)) throw new HttpError(400, '잘못된 요청입니다.');
  const nowIso = c.now.toISOString();
  let msg;
  if (action === 'approve') {
    const changed = await db.decidePaymentRequest(c.env.DB, id, 'paid', nowIso);
    if (changed) {
      const until = await activate(c.env.DB, req.user_id, req.months, c.now);
      if (req.user_email) await sendMail(c.env, { to: req.user_email, ...paymentApprovedMail({ until, appUrl: c.appUrl }) });
      msg = `${req.email} 구독을 활성화했습니다.`;
    } else {
      msg = '이미 처리된 신청입니다.';
    }
  } else {
    const changed = await db.decidePaymentRequest(c.env.DB, id, 'rejected', nowIso);
    msg = changed ? `${req.email} 신청을 취소했습니다.` : '이미 처리된 신청입니다.';
  }
  return redirect(`/admin?msg=${encodeURIComponent(msg)}`);
}

async function adminRun(c) {
  const form = await readForm(c);
  const job = text(form, 'job', 10);
  let msg;
  try {
    if (job === 'ingest') msg = (await ingest(c.env, c.now)).summary;
    else if (job === 'digest') msg = (await sendDigests(c.env, c.now)).summary;
    else throw new HttpError(400, '잘못된 요청입니다.');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    msg = `실패: ${String(e?.message ?? e).slice(0, 200)}`;
  }
  return redirect(`/admin?msg=${encodeURIComponent(msg)}`);
}

async function adminMail(c) {
  const id = Number(c.url.searchParams.get('id'));
  const m = Number.isInteger(id) ? await db.getOutbox(c.env.DB, id) : null;
  if (!m) throw new HttpError(404, '메일을 찾을 수 없습니다.');
  // 저장된 메일 본문을 그대로 보여 준다. 스크립트는 CSP로 막혀 있다.
  return html(m.html);
}

const ROUTES = {
  'GET /': landing,
  'GET /login': loginForm,
  'POST /login': loginSubmit,
  'GET /auth': authConfirm,
  'POST /auth': authSubmit,
  'GET /auth/kakao': kakaoStart,
  'GET /auth/kakao/callback': kakaoCallback,
  'POST /logout': logout,
  'GET /unsubscribe': unsubscribeForm,
  'POST /unsubscribe': unsubscribeSubmit,
  'GET /terms': (c) => html(views.terms({ c, operator: operator(c.env) })),
  'GET /privacy': (c) => html(views.privacy({ c, operator: operator(c.env) })),
  'GET /app': needUser(dashboard),
  'GET /app/watchlist': needUser(watchlistForm),
  'POST /app/watchlist': needUser(watchlistSubmit),
  'POST /app/kakao/disconnect': needUser(kakaoDisconnect),
  'GET /app/billing': needBilling((c) => billingPage(c)),
  'POST /app/billing': needBilling(billingSubmit),
  'GET /admin': needAdmin(adminPage),
  'POST /admin/decide': needAdmin(adminDecide),
  'POST /admin/run': needAdmin(adminRun),
  'GET /admin/mail': needAdmin(adminMail),
};

export async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/';
  if (path === '/healthz') return new Response('ok');
  if (!env.SESSION_SECRET || !env.DB) {
    return html(views.errorPage('서버 설정이 끝나지 않았습니다. SESSION_SECRET과 DB 연결을 확인해 주세요.'), 500);
  }
  const now = new Date();
  const sid = readCookie(request, COOKIE);
  const uid = sid ? await readSession(env.SESSION_SECRET, sid, now) : null;
  const user = uid ? await db.getUser(env.DB, uid) : null;
  const c = {
    request,
    env,
    url,
    now,
    user,
    appUrl: String(env.APP_URL || url.origin).replace(/\/+$/, ''),
    csrf: user ? await csrfToken(env.SESSION_SECRET, user.id) : '',
    isAdmin:
      !!user &&
      ((!!env.ADMIN_EMAIL && !!user.email && user.email === String(env.ADMIN_EMAIL).trim().toLowerCase()) ||
        (!!env.ADMIN_KAKAO_ID && !!user.kakao_id && user.kakao_id === String(env.ADMIN_KAKAO_ID).trim())),
    dev: env.DEV_MODE === '1',
    contactUrl: env.OPERATOR_CONTACT ?? '',
    billing: billingOn(env),
    kakao: kakaoOn(env),
    mailLogin: !!env.RESEND_API_KEY || env.DEV_MODE === '1',
  };
  const handler = ROUTES[`${request.method} ${path}`];
  try {
    if (!handler) throw new HttpError(404, '페이지를 찾을 수 없습니다.');
    return await handler(c);
  } catch (e) {
    if (e instanceof HttpError) return html(views.errorPage(e.message, c), e.status);
    throw e;
  }
}
