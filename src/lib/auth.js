// 인증: 이메일 로그인 링크(1회용 토큰) + 서명된 세션 쿠키. 비밀번호를 저장하지 않는다.

const enc = new TextEncoder();

function b64u(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64u(a);
}

export async function sign(secret, purpose, value) {
  return hmac(secret, `${purpose}:${value}`);
}

export async function verify(secret, purpose, value, sig) {
  return safeEqual(await sign(secret, purpose, value), String(sig ?? ''));
}

export const SESSION_TTL_SEC = 30 * 24 * 3600;

export async function makeSession(secret, userId, now = new Date()) {
  const exp = Math.floor(now.getTime() / 1000) + SESSION_TTL_SEC;
  const payload = `${userId}.${exp}`;
  return `${payload}.${await sign(secret, 'session', payload)}`;
}

/** 유효하면 userId(number), 아니면 null */
export async function readSession(secret, cookie, now = new Date()) {
  const parts = String(cookie ?? '').split('.');
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  if (!/^\d+$/.test(uid) || !/^\d+$/.test(exp)) return null;
  if (!(await verify(secret, 'session', `${uid}.${exp}`, sig))) return null;
  if (Number(exp) * 1000 <= now.getTime()) return null;
  return Number(uid);
}

export const csrfToken = (secret, userId) => sign(secret, 'csrf', String(userId));
