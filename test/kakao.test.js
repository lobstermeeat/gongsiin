import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authorizeUrl, exchangeCode, refreshTokens, tokenInfo, sendMemo, buildMessages, encryptToken, decryptToken,
  KakaoError, kakaoOn, TEXT_LIMIT,
} from '../src/lib/kakao.js';
import { accessFor, billingOn } from '../src/lib/billing.js';
import { devDisclosures } from '../src/lib/devdata.js';
import { normalizeDisclosure } from '../src/lib/dart.js';

const NOW = new Date('2026-11-28T22:00:00Z'); // 11/29(일) 07:00 KST
const ENV = { KAKAO_REST_KEY: 'rest-key', KAKAO_CLIENT_SECRET: 'cs' };
const APP = 'https://gongsi.example';
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const chars = (s) => [...s].length;

test('결제는 기본으로 꺼져 있고, 꺼져 있으면 누구나 쓸 수 있다', () => {
  assert.equal(billingOn({}), false);
  assert.equal(billingOn({ BILLING_ENABLED: '1' }), true);
  const expired = { status: 'trial', trial_ends_at: '2026-01-01T00:00:00.000Z', current_period_end: null };
  assert.deepEqual(accessFor({}, expired, NOW), { access: true, kind: 'free', until: null });
  assert.equal(accessFor({ BILLING_ENABLED: '1' }, expired, NOW).access, false);
  assert.equal(kakaoOn({}), false);
  assert.equal(kakaoOn(ENV), true);
});

test('인가 주소: 메시지 전송 동의를 요청하고 state를 싣는다', () => {
  const u = new URL(authorizeUrl(ENV, APP, 'st-1'));
  assert.equal(u.origin + u.pathname, 'https://kauth.kakao.com/oauth/authorize');
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    client_id: 'rest-key', redirect_uri: 'https://gongsi.example/auth/kakao/callback', response_type: 'code', scope: 'talk_message', state: 'st-1',
  });
});

test('토큰 발급과 갱신: 요청 형식, 만료 시각 계산, 동의 범위', async () => {
  const seen = [];
  const fetchImpl = async (url, opt) => {
    seen.push({ url, body: Object.fromEntries(new URLSearchParams(opt.body)), method: opt.method });
    return json(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 21599, refresh_token_expires_in: 5183999, scope: 'talk_message' });
  };
  const tok = await exchangeCode(ENV, APP, 'code-1', NOW, fetchImpl);
  assert.equal(seen[0].url, 'https://kauth.kakao.com/oauth/token');
  assert.equal(seen[0].method, 'POST');
  assert.deepEqual(seen[0].body, { client_id: 'rest-key', grant_type: 'authorization_code', redirect_uri: 'https://gongsi.example/auth/kakao/callback', code: 'code-1', client_secret: 'cs' });
  assert.equal(tok.access_token, 'AT');
  assert.equal(tok.access_expires_at, new Date(NOW.getTime() + 21599000).toISOString());
  assert.deepEqual(tok.scopes, ['talk_message']);

  // 갱신 응답에 리프레시 토큰이 없으면 null (기존 것을 계속 쓴다)
  const r = await refreshTokens(ENV, 'RT', NOW, async (url, opt) => {
    seen.push({ body: Object.fromEntries(new URLSearchParams(opt.body)) });
    return json(200, { access_token: 'AT2', expires_in: 21599 });
  });
  assert.deepEqual(seen[1].body, { client_id: 'rest-key', grant_type: 'refresh_token', refresh_token: 'RT', client_secret: 'cs' });
  assert.equal(r.refresh_token, null);
  assert.equal(r.refresh_expires_at, null);
});

test('만료·철회된 연결은 재연결이 필요한 오류로 구분한다', async () => {
  await assert.rejects(
    refreshTokens(ENV, 'RT', NOW, async () => json(400, { error: 'invalid_grant', error_description: 'expired' })),
    (e) => e instanceof KakaoError && e.reauth === true && e.code === 'invalid_grant',
  );
  await assert.rejects(
    refreshTokens(ENV, 'RT', NOW, async () => json(500, {})),
    (e) => e instanceof KakaoError && e.reauth === false,
  );
  await assert.rejects(sendMemo(ENV, 'AT', { text: 'x', url: APP }, async () => json(401, { msg: 'this access token does not exist', code: -401 })), (e) => e.reauth === true);
  await assert.rejects(sendMemo(ENV, 'AT', { text: 'x', url: APP }, async () => json(403, { msg: 'insufficient scopes.', code: -402 })), (e) => e.reauth === true);
  await assert.rejects(sendMemo(ENV, 'AT', { text: 'x', url: APP }, async () => json(400, { msg: 'failed to parse parameter', code: -2 })), (e) => e.reauth === false);
});

test('나에게 보내기 요청 형식', async () => {
  let seen;
  await sendMemo(ENV, 'AT', { text: '본문', url: `${APP}/app` }, async (url, opt) => {
    seen = { url, auth: opt.headers.authorization, tpl: JSON.parse(new URLSearchParams(opt.body).get('template_object')) };
    return json(200, { result_code: 0 });
  });
  assert.equal(seen.url, 'https://kapi.kakao.com/v2/api/talk/memo/default/send');
  assert.equal(seen.auth, 'Bearer AT');
  assert.deepEqual(seen.tpl, { object_type: 'text', text: '본문', link: { web_url: `${APP}/app`, mobile_web_url: `${APP}/app` }, button_title: '전체 보기' });
});

test('토큰 주인 확인', async () => {
  const info = await tokenInfo(ENV, 'AT', async (url, opt) => {
    assert.equal(url, 'https://kapi.kakao.com/v1/user/access_token_info');
    assert.equal(opt.headers.authorization, 'Bearer AT');
    return json(200, { id: 4242424242, expires_in: 100, app_id: 1 });
  });
  assert.equal(info.id, '4242424242');
  await assert.rejects(tokenInfo(ENV, 'AT', async () => json(401, { msg: 'no', code: -401 })), KakaoError);
});

const sample = () => devDisclosures(NOW).map(normalizeDisclosure);

test('메시지: 모두 200자 이하이고, 건수·회사·안내 문구가 들어간다', () => {
  const items = sample().filter((d) => ['예시전자', '예시바이오', '예시화학'].includes(d.corp_name));
  const msgs = buildMessages({ items, now: NOW, appUrl: APP });
  assert.ok(msgs.length >= 1 && msgs.length <= 3);
  for (const m of msgs) {
    assert.ok(chars(m.text) <= TEXT_LIMIT, `${chars(m.text)}자`);
    assert.equal(m.url, `${APP}/app`);
  }
  const all = msgs.map((m) => m.text).join('\n');
  assert.ok(all.startsWith('[공시인] 11/29(일) 관심 종목 공시 8건'));
  assert.ok(all.includes('■ 예시전자 3건'));
  assert.ok(all.includes('· [실적] 연결재무제표기준영업(잠정)실적(공정공시)'));
  assert.ok(all.includes('(정정공시)'));
  assert.ok(all.endsWith('투자 권유가 아닙니다. 내용은 DART 원문으로 확인하세요.'));
});

test('메시지: 한 건이면 한 통', () => {
  const msgs = buildMessages({ items: sample().slice(0, 1), now: NOW, appUrl: APP });
  assert.equal(msgs.length, 1);
  assert.ok(!msgs[0].text.includes('…외'));
});

test('메시지: 많으면 3통에서 끊고 남은 건수를 알린다', () => {
  const base = sample();
  const items = [];
  for (let i = 0; i < 60; i++) items.push({ ...base[i % base.length], id: `2026112900${String(i).padStart(4, '0')}`, corp_name: `긴이름의예시회사${i % 12}`, stock_code: `Z${String(i % 12).padStart(5, '0')}` });
  const msgs = buildMessages({ items, now: NOW, appUrl: APP });
  assert.equal(msgs.length, 3);
  for (const m of msgs) assert.ok(chars(m.text) <= TEXT_LIMIT, `${chars(m.text)}자`);
  const all = msgs.map((m) => m.text).join('\n');
  const listed = (all.match(/^· /gm) ?? []).length;
  const rest = Number(/…외 (\d+)건/.exec(all)[1]);
  assert.equal(listed + rest, 60);
  assert.ok(listed >= 5);
  // 공시가 한 줄도 없는 회사 이름이 남지 않는다
  const lines = all.split('\n');
  lines.forEach((l, i) => {
    if (l.startsWith('■ ')) assert.ok(lines[i + 1]?.startsWith('· '), l);
  });
});

test('토큰 암호화: 되돌릴 수 있고, 매번 다른 값이며, 키가 다르면 풀리지 않는다', async () => {
  const a = await encryptToken('secret-1', 'refresh-token-value');
  const b = await encryptToken('secret-1', 'refresh-token-value');
  assert.notEqual(a, b);
  assert.ok(!a.includes('refresh-token-value'));
  assert.equal(await decryptToken('secret-1', a), 'refresh-token-value');
  await assert.rejects(decryptToken('secret-2', a), (e) => e.name === 'OperationError');
});
