// 요금제와 구독 상태.
// 지금은 계좌이체 + 관리자 승인 방식이다. PG(카드 자동결제)를 붙일 때는
// 결제 완료 웹훅에서 activate()만 호출하면 된다.

import { addMonths } from './util.js';

export const TRIAL_DAYS = 14;
export const MONTH_OPTIONS = [1, 3, 12];
const DEFAULT_PRICE_KRW = 4900; // 임시값. wrangler.toml의 PLAN_PRICE_KRW로 바꾼다.

export function plan(env = {}) {
  const price = Number(env.PLAN_PRICE_KRW);
  return { name: '스탠다드', price: Number.isFinite(price) && price > 0 ? Math.round(price) : DEFAULT_PRICE_KRW };
}

export function amountFor(env, months) {
  return plan(env).price * months;
}

/** 구독 행 -> 지금 접근 가능한지 */
export function accessState(sub, now = new Date()) {
  if (!sub) return { access: false, kind: 'none', until: null };
  const t = now.getTime();
  if (sub.status === 'active' && sub.current_period_end && Date.parse(sub.current_period_end) > t) {
    return { access: true, kind: 'active', until: sub.current_period_end };
  }
  if (sub.trial_ends_at && Date.parse(sub.trial_ends_at) > t) {
    return { access: true, kind: 'trial', until: sub.trial_ends_at };
  }
  return { access: false, kind: 'expired', until: sub.current_period_end ?? sub.trial_ends_at ?? null };
}

/** 구독 결제를 쓰는지. 기본은 꺼짐(무료 서비스)이고 BILLING_ENABLED=1이면 켜진다. */
export const billingOn = (env) => env?.BILLING_ENABLED === '1';

/** 결제가 꺼져 있으면 누구나 쓸 수 있다 */
export function accessFor(env, sub, now = new Date()) {
  return billingOn(env) ? accessState(sub, now) : { access: true, kind: 'free', until: null };
}

/** months개월 연장했을 때의 새 만료 시각. 아직 기간이 남아 있으면 그 뒤에 붙인다. */
export function nextPeriodEnd(sub, months, now = new Date()) {
  const cur = sub?.status === 'active' && sub.current_period_end ? Date.parse(sub.current_period_end) : NaN;
  const base = !Number.isNaN(cur) && cur > now.getTime() ? new Date(cur) : now;
  return addMonths(base, months);
}

export async function activate(DB, userId, months, now = new Date()) {
  const sub = await DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(userId).first();
  const end = nextPeriodEnd(sub, months, now).toISOString();
  await DB.prepare("UPDATE subscriptions SET status = 'active', current_period_end = ?, updated_at = ? WHERE user_id = ?")
    .bind(end, now.toISOString(), userId)
    .run();
  return end;
}
