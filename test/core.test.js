import test from 'node:test';
import assert from 'node:assert/strict';
import { kstStamp, kstToIso, fmtKst, fmtWon, parseAmount, cleanList, normEmail, addMonths, daysLeft, ddayKst, esc } from '../src/lib/util.js';
import { makeSession, readSession, sign, verify, csrfToken, sha256Hex, randomToken } from '../src/lib/auth.js';
import { accessState, nextPeriodEnd, plan, amountFor } from '../src/lib/billing.js';
import { loginMail } from '../src/lib/report.js';

const NOW = new Date('2026-11-28T03:00:00Z');

test('KST 시각 변환', () => {
  assert.equal(kstStamp(new Date('2026-11-28T15:00:00Z')), '202611290000');
  assert.equal(kstToIso('2026-11-28', '10:30'), '2026-11-28T01:30:00.000Z');
  assert.equal(kstToIso('20261128', '1030'), '2026-11-28T01:30:00.000Z');
  assert.equal(kstToIso('2026-11-28 10:30:00'), '2026-11-28T01:30:00.000Z');
  assert.equal(kstToIso('2026-11-28', ''), '2026-11-27T15:00:00.000Z');
  assert.equal(kstToIso('', ''), null);
  assert.equal(fmtKst('2026-11-28T01:30:00.000Z'), '11/28(토) 10:30');
  assert.equal(fmtKst(null), '미정');
  assert.equal(daysLeft('2026-12-04T01:00:00.000Z', NOW), 6);
  // D-day는 KST 달력 날짜로 센다: 11/29 08:55 KST 기준 12/5 10:00 KST 마감은 D-6
  assert.equal(ddayKst('2026-12-05T01:00:00.000Z', new Date('2026-11-28T23:55:00Z')), 6);
  assert.equal(ddayKst('2026-11-29T14:00:00.000Z', new Date('2026-11-28T23:55:00Z')), 0); // 같은 날 23:00 KST
  assert.equal(ddayKst('2026-11-29T15:30:00.000Z', new Date('2026-11-28T23:55:00Z')), 1); // 다음 날 00:30 KST
  assert.equal(ddayKst(null), null);
});

test('금액 표시와 해석', () => {
  assert.equal(fmtWon(412350000), '4.12억 원');
  assert.equal(fmtWon(2284000000), '22.84억 원');
  assert.equal(fmtWon(88000000), '8,800만 원');
  assert.equal(fmtWon(9000), '9,000원');
  assert.equal(fmtWon(null), '미공개');
  assert.equal(parseAmount('412,350,000'), 412350000);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('0'), null);
});

test('목록·이메일 정리', () => {
  assert.deepEqual(cleanList(' 전기공사업, 정보통신공사업 ,,전기공사업\n소방 '), ['전기공사업', '정보통신공사업', '소방']);
  assert.equal(cleanList('a,b,c', { max: 2 }).length, 2);
  assert.equal(normEmail(' Kim@Example.CO.kr '), 'kim@example.co.kr');
  assert.equal(normEmail('not-an-email'), null);
  assert.equal(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
});

test('월 더하기는 말일을 보정한다', () => {
  assert.equal(addMonths(new Date('2026-01-31T00:00:00Z'), 1).toISOString(), '2026-02-28T00:00:00.000Z');
  assert.equal(addMonths(new Date('2026-11-28T03:00:00Z'), 3).toISOString(), '2027-02-28T03:00:00.000Z');
  assert.equal(addMonths(new Date('2026-11-15T00:00:00Z'), 12).toISOString(), '2027-11-15T00:00:00.000Z');
});

test('세션: 발급·검증·변조·만료', async () => {
  const secret = 'test-secret-0123456789';
  const sid = await makeSession(secret, 42, NOW);
  assert.equal(await readSession(secret, sid, NOW), 42);
  assert.equal(await readSession('other-secret', sid, NOW), null);
  assert.equal(await readSession(secret, sid.replace(/^42\./, '43.'), NOW), null);
  assert.equal(await readSession(secret, sid, new Date(NOW.getTime() + 31 * 86400000)), null);
  assert.equal(await readSession(secret, 'garbage', NOW), null);
  assert.equal(await readSession(secret, '', NOW), null);
});

test('서명: 용도가 다르면 통하지 않는다', async () => {
  const s = await sign('k', 'unsub', '7');
  assert.equal(await verify('k', 'unsub', '7', s), true);
  assert.equal(await verify('k', 'unsub', '8', s), false);
  assert.equal(await verify('k', 'csrf', '7', s), false);
  assert.notEqual(await csrfToken('k', 7), s);
  assert.equal((await sha256Hex('a')).length, 64);
  assert.notEqual(randomToken(), randomToken());
});

test('구독 상태 판정', () => {
  const trial = { status: 'trial', trial_ends_at: '2026-12-05T00:00:00.000Z', current_period_end: null };
  assert.deepEqual(accessState(trial, NOW), { access: true, kind: 'trial', until: '2026-12-05T00:00:00.000Z' });
  assert.equal(accessState({ ...trial, trial_ends_at: '2026-11-01T00:00:00.000Z' }, NOW).kind, 'expired');
  const active = { status: 'active', trial_ends_at: '2026-11-01T00:00:00.000Z', current_period_end: '2026-12-28T00:00:00.000Z' };
  assert.equal(accessState(active, NOW).kind, 'active');
  assert.equal(accessState({ ...active, current_period_end: '2026-11-20T00:00:00.000Z' }, NOW).access, false);
  assert.equal(accessState(null, NOW).access, false);
});

test('구독 연장은 남은 기간 뒤에 붙는다', () => {
  const active = { status: 'active', current_period_end: '2026-12-28T00:00:00.000Z' };
  assert.equal(nextPeriodEnd(active, 1, NOW).toISOString(), '2027-01-28T00:00:00.000Z');
  const expired = { status: 'active', current_period_end: '2026-11-01T00:00:00.000Z' };
  assert.equal(nextPeriodEnd(expired, 1, NOW).toISOString(), '2026-12-28T03:00:00.000Z');
  assert.equal(nextPeriodEnd({ status: 'trial', trial_ends_at: '2026-12-05T00:00:00.000Z' }, 3, NOW).toISOString(), '2027-02-28T03:00:00.000Z');
});

test('요금 설정', () => {
  assert.equal(plan({}).price, 4900);
  assert.equal(plan({ PLAN_PRICE_KRW: '79000' }).price, 79000);
  assert.equal(plan({ PLAN_PRICE_KRW: 'abc' }).price, 4900);
  assert.equal(amountFor({ PLAN_PRICE_KRW: '79000' }, 3), 237000);
});

test('로그인 메일에 링크가 들어 있다', () => {
  const m = loginMail('https://gongsi.example/auth?token=abc');
  assert.ok(m.html.includes('https://gongsi.example/auth?token=abc'));
  assert.ok(m.text.includes('https://gongsi.example/auth?token=abc'));
});
