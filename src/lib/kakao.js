// 카카오 로그인(OAuth)과 카카오톡 "나에게 보내기" 발송.
// 문서: https://developers.kakao.com/docs/latest/ko/kakaologin/rest-api , .../kakaotalk-message/rest-api
// 주의: 실제 카카오 앱 키로 호출해 본 적이 없다. 흉내 서버로만 검증했다.
//
// 알아 둘 점
//  - "나에게 보내기"는 사용자의 '나와의 채팅'에 메시지를 넣는다. 무료이고 심사가 없지만 알림(푸시)이 울리지 않는다.
//  - 텍스트 메시지는 200자까지이고, 링크는 카카오 앱에 등록한 웹 도메인만 동작한다.

import { fmtKst } from './util.js';
import { categoryOf, flagsOf } from './match.js';
import { groupByCompany, BRAND } from './report.js';

export class KakaoError extends Error {
  constructor(message, { status = 0, code = '', reauth = false } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.reauth = reauth; // true면 사용자가 다시 연결해야 한다
  }
}

export const kakaoOn = (env) => !!env?.KAKAO_REST_KEY;
export const redirectUri = (appUrl) => `${appUrl}/auth/kakao/callback`;

const authBase = (env) => String(env.KAKAO_AUTH_BASE || 'https://kauth.kakao.com').replace(/\/+$/, '');
const apiBase = (env) => String(env.KAKAO_API_BASE || 'https://kapi.kakao.com').replace(/\/+$/, '');
const pick = (fetchImpl) => fetchImpl ?? ((u, o) => fetch(u, o));

export function authorizeUrl(env, appUrl, state) {
  const qs = new URLSearchParams({
    client_id: env.KAKAO_REST_KEY,
    redirect_uri: redirectUri(appUrl),
    response_type: 'code',
    scope: 'talk_message',
    state,
  });
  return `${authBase(env)}/oauth/authorize?${qs}`;
}

async function tokenRequest(env, params, now, fetchImpl) {
  const body = new URLSearchParams({ client_id: env.KAKAO_REST_KEY, ...params });
  if (env.KAKAO_CLIENT_SECRET) body.set('client_secret', env.KAKAO_CLIENT_SECRET);
  const res = await pick(fetchImpl)(`${authBase(env)}/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new KakaoError(`카카오 토큰 요청 실패: ${data.error ?? `HTTP ${res.status}`}`, {
      status: res.status,
      code: String(data.error ?? ''),
      reauth: data.error === 'invalid_grant',
    });
  }
  const at = (sec) => new Date(now.getTime() + Number(sec) * 1000).toISOString();
  return {
    access_token: data.access_token,
    access_expires_at: at(data.expires_in ?? 0),
    refresh_token: data.refresh_token ?? null, // 갱신 응답에는 없을 수도 있다
    refresh_expires_at: data.refresh_token_expires_in != null ? at(data.refresh_token_expires_in) : null,
    scopes: String(data.scope ?? '').split(/\s+/).filter(Boolean),
  };
}

export const exchangeCode = (env, appUrl, code, now = new Date(), fetchImpl) =>
  tokenRequest(env, { grant_type: 'authorization_code', redirect_uri: redirectUri(appUrl), code }, now, fetchImpl);

export const refreshTokens = (env, refreshToken, now = new Date(), fetchImpl) =>
  tokenRequest(env, { grant_type: 'refresh_token', refresh_token: refreshToken }, now, fetchImpl);

/** 액세스 토큰의 주인(카카오 회원번호)을 확인한다 */
export async function tokenInfo(env, accessToken, fetchImpl) {
  const res = await pick(fetchImpl)(`${apiBase(env)}/v1/user/access_token_info`, { headers: { authorization: `Bearer ${accessToken}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.id == null) throw new KakaoError(`카카오 토큰 확인 실패: ${data.msg ?? `HTTP ${res.status}`}`, { status: res.status, code: String(data.code ?? '') });
  return { id: String(data.id) };
}

/** '나와의 채팅'으로 텍스트 메시지 한 건을 보낸다 */
export async function sendMemo(env, accessToken, { text, url, buttonTitle = '전체 보기' }, fetchImpl) {
  const template = { object_type: 'text', text, link: { web_url: url, mobile_web_url: url }, button_title: buttonTitle };
  const res = await pick(fetchImpl)(`${apiBase(env)}/v2/api/talk/memo/default/send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams({ template_object: JSON.stringify(template) }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.result_code !== 0) {
    throw new KakaoError(`카카오톡 발송 실패: ${data.msg ?? `HTTP ${res.status}`}`, {
      status: res.status,
      code: String(data.code ?? ''),
      reauth: res.status === 401 || data.code === -401 || data.code === -402, // 토큰 무효 또는 메시지 전송 동의 없음
    });
  }
}

// ── 메시지 만들기 ──────────────────────────────────────
export const TEXT_LIMIT = 200;
const FOOTER = '투자 권유가 아닙니다. 내용은 DART 원문으로 확인하세요.';
const len = (s) => [...s].length;
const short = (s, max) => ([...s].length > max ? `${[...s].slice(0, max - 1).join('')}…` : s);

/**
 * 공시 목록을 200자 이하 메시지 여러 건으로 나눈다. maxMessages를 넘는 분량은 "외 N건"으로 줄인다.
 * @returns {{text:string, url:string}[]}
 */
export function buildMessages({ items, now, appUrl, maxMessages = 3 }) {
  const url = `${appUrl}/app`;
  const tail = (rest) => (rest > 0 ? `…외 ${rest}건은 '전체 보기'에서 확인하세요.\n` : '') + FOOTER;
  const reserve = len(tail(items.length)) + 1;
  const msgs = [[]];
  const size = (lines) => len(lines.join('\n'));
  const add = (line) => {
    const cur = msgs[msgs.length - 1];
    const cap = msgs.length >= maxMessages ? TEXT_LIMIT - reserve : TEXT_LIMIT;
    if (size([...cur, line]) <= cap) {
      cur.push(line);
      return true;
    }
    if (msgs.length >= maxMessages) return false;
    msgs.push([line]);
    return true;
  };

  add(`[${BRAND}] ${fmtKst(now.toISOString(), { time: false })} 관심 종목 공시 ${items.length}건`);
  let included = 0;
  outer: for (const g of groupByCompany(items)) {
    if (!add(`■ ${short(g.corp_name, 20)} ${g.items.length}건`)) break;
    let inGroup = 0;
    for (const d of g.items) {
      const flags = flagsOf(d);
      const line = `· [${categoryOf(d.category).label}] ${short(d.title, 34)}${flags.length ? ` (${flags.join(', ')})` : ''}`;
      if (!add(line)) {
        if (inGroup === 0) {
          // 회사 이름만 남고 공시가 하나도 못 들어갔으면 그 줄을 뺀다
          const last = msgs[msgs.length - 1];
          last.pop();
          if (!last.length && msgs.length > 1) msgs.pop();
        }
        break outer;
      }
      inGroup += 1;
      included += 1;
    }
  }

  const t = tail(items.length - included);
  const last = msgs[msgs.length - 1];
  if (size([...last, t]) <= TEXT_LIMIT) last.push(t);
  else msgs.push([t]);
  return msgs.map((lines) => ({ text: lines.join('\n'), url }));
}

// ── 토큰 암호화 (D1에 평문으로 두지 않는다) ─────────────
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));

async function aesKey(secret) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`kakao-token:${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptToken(secret, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(plain)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64u(out);
}

export async function decryptToken(secret, packed) {
  const bytes = unb64u(packed);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await aesKey(secret), bytes.slice(12));
  return dec.decode(plain);
}
