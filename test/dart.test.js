import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDisclosure, fetchPage, DART_ENDPOINT, EXPECTED_FIELDS } from '../src/lib/dart.js';
import { devDisclosures } from '../src/lib/devdata.js';
import { renderDigest, groupByCompany } from '../src/lib/report.js';
import { kstYmd, fmtYmd } from '../src/lib/util.js';

const NOW = new Date('2026-11-28T03:00:00Z'); // 11/28(토) 12:00 KST

const ok = (list, extra = {}) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ status: '000', message: '정상', page_no: 1, page_count: 100, total_count: list.length, total_page: 1, list, ...extra }),
});

test('KST 날짜 변환', () => {
  assert.equal(kstYmd(NOW), '20261128');
  assert.equal(kstYmd(new Date('2026-11-28T15:30:00Z')), '20261129');
  assert.equal(fmtYmd('20261127'), '11/27(금)');
  assert.equal(fmtYmd('bad'), '날짜 미상');
});

test('예시 원본 항목이 기대 필드를 모두 갖고 있고 정규화된다', () => {
  const raw = devDisclosures(NOW);
  for (const f of EXPECTED_FIELDS) assert.ok(f in raw[0], `필드 없음: ${f}`);
  const all = raw.map(normalizeDisclosure);
  assert.ok(all.every(Boolean));
  assert.equal(new Set(all.map((x) => x.id)).size, raw.length);
  const first = all[0];
  assert.equal(first.corp_name, '예시전자');
  assert.equal(first.stock_code, '9A0001');
  assert.equal(first.category, 'earnings');
  assert.equal(first.rcept_dt, '20261128');
  assert.equal(first.url, `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${first.id}`);
  const amended = all.find((x) => x.amended);
  assert.equal(amended.title, '주요사항보고서(전환사채권발행결정)');
  assert.equal(amended.category, 'bonds');
});

test('접수번호·회사명·보고서명이 없거나 형식이 틀리면 버린다', () => {
  assert.equal(normalizeDisclosure({ corp_name: 'A', report_nm: 'B' }), null);
  assert.equal(normalizeDisclosure({ rcept_no: '123', corp_name: 'A', report_nm: 'B' }), null);
  assert.equal(normalizeDisclosure({ rcept_no: '20261128000001', report_nm: 'B' }), null);
  const d = normalizeDisclosure({ rcept_no: '20261128000001', corp_name: 'A', report_nm: 'B', stock_code: ' ', rcept_dt: '' });
  assert.equal(d.stock_code, null);
  assert.equal(d.rcept_dt, '20261128'); // 접수일이 비면 접수번호 앞 8자리
});

test('조회 주소와 파라미터를 만든다', async () => {
  let called;
  const fetchImpl = async (u) => {
    called = new URL(u);
    return ok([]);
  };
  await fetchPage({ apiKey: 'KEY', bgn: '20261127', end: '20261128', corpCls: 'K', pageNo: 2, fetchImpl });
  assert.equal(called.origin + called.pathname, DART_ENDPOINT);
  const p = Object.fromEntries(called.searchParams);
  assert.deepEqual(p, { crtfc_key: 'KEY', bgn_de: '20261127', end_de: '20261128', last_reprt_at: 'N', sort: 'date', sort_mth: 'desc', page_no: '2', page_count: '100', corp_cls: 'K' });
});

test('데이터 없음(013)은 빈 목록, 그 밖의 상태는 오류', async () => {
  const st = (status, message) => ({ ok: true, status: 200, text: async () => JSON.stringify({ status, message }) });
  assert.deepEqual(await fetchPage({ apiKey: 'k', bgn: 'a', end: 'b', fetchImpl: async () => st('013', '조회된 데이타가 없습니다.') }), { items: [], totalPage: 0, totalCount: 0 });
  await assert.rejects(fetchPage({ apiKey: 'k', bgn: 'a', end: 'b', fetchImpl: async () => st('010', '등록되지 않은 키입니다.') }), /010: 등록되지 않은 인증키/);
  await assert.rejects(fetchPage({ apiKey: 'k', bgn: 'a', end: 'b', fetchImpl: async () => st('020', '요청 제한을 초과하였습니다.') }), /020: 요청 제한 초과/);
  await assert.rejects(fetchPage({ apiKey: 'k', bgn: 'a', end: 'b', fetchImpl: async () => ({ ok: false, status: 503, text: async () => '' }) }), /HTTP 503/);
  await assert.rejects(fetchPage({ apiKey: 'k', bgn: 'a', end: 'b', fetchImpl: async () => ({ ok: true, status: 200, text: async () => '<html>' }) }), /해석하지 못했습니다/);
});

test('총 페이지 수를 돌려준다', async () => {
  const r = await fetchPage({ apiKey: 'k', bgn: 'a', end: 'b', fetchImpl: async () => ok([{ rcept_no: '1' }], { total_page: 7, total_count: 650 }) });
  assert.equal(r.totalPage, 7);
  assert.equal(r.totalCount, 650);
  assert.equal(r.items.length, 1);
});

test('아침 메일: 회사별 묶음, 건수, 이스케이프, 수신 거부 링크', () => {
  const items = devDisclosures(NOW)
    .map(normalizeDisclosure)
    .filter((x) => ['예시전자', '예시바이오'].includes(x.corp_name));
  items.push({ ...items[0], id: '20261128999999', corp_name: '<script>alert(1)</script>', stock_code: 'X00001', title: '제목 <b>굵게</b>' });
  const groups = groupByCompany(items);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].items.length, 3);
  const mail = renderDigest({
    items, now: NOW, appUrl: 'https://gongsi.example', unsubscribeUrl: 'https://gongsi.example/unsubscribe?c=1&sig=x',
    access: { kind: 'trial', until: '2026-11-30T03:00:00.000Z' },
  });
  assert.equal(mail.subject, '[공시인] 11/28(토) 관심 종목 공시 7건');
  assert.ok(!mail.html.includes('<script>'));
  assert.ok(mail.html.includes('&lt;script&gt;'));
  assert.ok(mail.html.includes('제목 &lt;b&gt;굵게&lt;/b&gt;'));
  assert.ok(mail.html.includes('unsubscribe?c=1&amp;sig=x'));
  assert.ok(mail.html.includes('무료 체험이 <b>2일</b>'));
  assert.ok(mail.html.includes('정정공시'));
  assert.ok(mail.html.includes('투자 권유나 종목 추천이 아니며'));
  assert.ok(mail.text.includes('■ 예시전자 (9A0001)'));
  assert.ok(mail.text.includes('[실적] 연결재무제표기준영업(잠정)실적(공정공시) · 11/28(토)'));
  assert.ok(mail.text.includes('메일 그만 받기: https://gongsi.example/unsubscribe?c=1&sig=x'));
});
