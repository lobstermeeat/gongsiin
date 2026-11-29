// 공통 유틸: HTML 이스케이프, KST 시간 처리, 금액 표시, 목록 정리

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const KST_MS = 9 * 60 * 60 * 1000;
const p2 = (n) => String(n).padStart(2, '0');

/** Date -> 'YYYYMMDDHHMM' (KST) */
export function kstStamp(date) {
  const d = new Date(date.getTime() + KST_MS);
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}`;
}

/** KST 날짜·시각 문자열('2026-11-28', '10:30' 등) -> UTC ISO 문자열. 해석 불가면 null */
export function kstToIso(dateStr, timeStr) {
  const d = String(dateStr ?? '').replace(/\D/g, '');
  if (d.length < 8) return null;
  let t = String(timeStr ?? '').replace(/\D/g, '');
  if (!t && d.length >= 12) t = d.slice(8, 12);
  t = t.padEnd(4, '0').slice(0, 4);
  const iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:00+09:00`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

/** UTC ISO -> '11/28(토) 10:30' (KST) */
export function fmtKst(iso, { time = true } = {}) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return '미정';
  const d = new Date(ms + KST_MS);
  const base = `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${DOW[d.getUTCDay()]})`;
  return time ? `${base} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : base;
}

/** 지금부터 iso 시각까지 남은 일수(올림). 지났으면 0 이하 */
export function daysLeft(iso, now = new Date()) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - now.getTime()) / 86400000);
}

/** 마감까지 남은 날 수를 KST 달력 날짜 기준으로 센다 (오늘 마감이면 0). 'D-n' 표시에 쓴다 */
export function ddayKst(iso, now = new Date()) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return null;
  const day = (t) => Math.floor((t + KST_MS) / 86400000);
  return day(ms) - day(now.getTime());
}

export function fmtWon(n) {
  if (n == null) return '미공개';
  if (n >= 1e8) return `${(Math.round(n / 1e6) / 100).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}억 원`;
  if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString('ko-KR')}만 원`;
  return `${n.toLocaleString('ko-KR')}원`;
}

/** '123,456,000' / 123456000 / '' -> 정수 또는 null */
export function parseAmount(v) {
  const s = String(v ?? '').replace(/[^\d.]/g, '');
  if (!s) return null;
  const n = Math.round(Number(s));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 쉼표·줄바꿈으로 구분된 입력 -> 정리된 배열 (중복 제거, 개수·길이 제한) */
export function cleanList(v, { max = 30, maxLen = 40 } = {}) {
  const parts = Array.isArray(v) ? v : String(v ?? '').split(/[,\n;|]+/);
  const out = [];
  for (const raw of parts) {
    const s = String(raw ?? '').trim().slice(0, maxLen);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function normEmail(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (s.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return null;
  return s;
}

/** 월 단위 더하기 (말일 보정) */
export function addMonths(date, months) {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** Date -> 'YYYYMMDD' (KST). DART API 조회 파라미터 형식 */
export function kstYmd(date) {
  const d = new Date(date.getTime() + KST_MS);
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
}

/** 'YYYYMMDD' -> '11/28(토)' */
export function fmtYmd(ymd) {
  const s = String(ymd ?? '');
  if (!/^\d{8}$/.test(s)) return '날짜 미상';
  const d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8))));
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${DOW[d.getUTCDay()]})`;
}
