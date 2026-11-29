import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, parseTitle, normName, watchKeys, matchesWatch, flagsOf, categoryOf, CATEGORY_KEYS } from '../src/lib/match.js';

test('보고서명 앞의 [정정] 표시를 떼어 낸다', () => {
  assert.deepEqual(parseTitle('[기재정정]사업보고서 (2025.12)'), { title: '사업보고서 (2025.12)', tags: ['기재정정'] });
  assert.deepEqual(parseTitle('[기재정정][첨부추가] 주요사항보고서(유상증자결정) '), { title: '주요사항보고서(유상증자결정)', tags: ['기재정정', '첨부추가'] });
  assert.deepEqual(parseTitle('분기보고서 (2026.09)'), { title: '분기보고서 (2026.09)', tags: [] });
});

test('보고서명으로 공시 유형을 분류한다', () => {
  const cases = {
    '연결재무제표기준영업(잠정)실적(공정공시)': 'earnings',
    '매출액또는손익구조30%(대규모법인은15%)이상변동': 'earnings',
    '[기재정정]사업보고서 (2025.12)': 'periodic',
    '분기보고서 (2026.09)': 'periodic',
    '감사보고서제출': 'periodic',
    '주요사항보고서(유상증자결정)': 'capital',
    '주요사항보고서(감자결정)': 'capital',
    '주식분할결정': 'capital',
    '주요사항보고서(전환사채권발행결정)': 'bonds',
    '전환가액의조정': 'bonds',
    '증권신고서(지분증권)': 'offering',
    '주요사항보고서(자기주식취득결정)': 'buyback',
    '주식소각결정': 'buyback',
    '현금ㆍ현물배당결정': 'dividend',
    '임원ㆍ주요주주특정증권등소유상황보고서': 'ownership',
    '주식등의대량보유상황보고서(일반)': 'ownership',
    '최대주주변경': 'ownership',
    '단일판매ㆍ공급계약체결': 'contract',
    '주요사항보고서(회사합병결정)': 'mna',
    '회사분할결정': 'mna',
    '타법인주식및출자증권취득결정': 'mna',
    '주주총회소집결의': 'meeting',
    '주권매매거래정지': 'trade',
    '조회공시요구(현저한시황변동)에대한답변(미확정)': 'trade',
    '소송등의제기ㆍ신청(일정금액이상의청구)': 'legal',
    '횡령ㆍ배임혐의발생': 'legal',
    '기업설명회(IR)개최(안내공시)': 'etc',
    '장래사업ㆍ경영계획(공정공시)': 'etc',
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(classify(name), want, name);
});

test('모든 유형에 이름과 설명이 있고, 설명에 투자 판단 표현이 없다', () => {
  for (const key of CATEGORY_KEYS) {
    const c = categoryOf(key);
    assert.ok(c.label && c.desc, key);
    assert.ok(!/호재|악재|매수|매도|추천|유망|급등|급락/.test(c.label + c.desc), key);
  }
  assert.equal(categoryOf('없는유형').key, 'etc');
});

test('회사명과 종목코드를 비교용으로 정리한다', () => {
  assert.equal(normName(' (주)예시 전자 '), '예시전자');
  assert.equal(normName('주식회사 예시바이오'), '예시바이오');
  assert.equal(normName('SK하이닉스'), 'sk하이닉스');
  assert.deepEqual(watchKeys(['005930', ' 예시 전자', '예시전자', '0001A0', '']), ['005930', '예시전자', '0001a0']);
});

const d = (over = {}) => ({ id: '20261127000001', corp_name: '예시전자', name_norm: '예시전자', stock_code: '005930', category: 'earnings', amended: false, rm: '', ...over });

test('종목코드나 회사명이 정확히 같을 때만 매칭한다', () => {
  assert.equal(matchesWatch({ items: ['005930'], categories: [] }, d()), true);
  assert.equal(matchesWatch({ items: ['예시전자'], categories: [] }, d()), true);
  assert.equal(matchesWatch({ items: ['예시'], categories: [] }, d()), false); // 부분 일치는 안 됨
  assert.equal(matchesWatch({ items: ['예시전자우'], categories: [] }, d()), false);
  assert.equal(matchesWatch({ items: ['0001a0'], categories: [] }, d({ stock_code: '0001A0' })), true);
  assert.equal(matchesWatch({ items: ['예시전자'], categories: [] }, d({ stock_code: null })), true); // 비상장도 이름으로
  assert.equal(matchesWatch({ items: [], categories: [] }, d()), false);
});

test('유형을 골랐으면 그 유형만 매칭한다', () => {
  assert.equal(matchesWatch({ items: ['005930'], categories: ['earnings', 'dividend'] }, d()), true);
  assert.equal(matchesWatch({ items: ['005930'], categories: ['dividend'] }, d()), false);
});

test('정정·철회 표시', () => {
  assert.deepEqual(flagsOf(d()), []);
  assert.deepEqual(flagsOf(d({ amended: true })), ['정정공시']);
  assert.deepEqual(flagsOf(d({ rm: '유정' })), ['이후 정정 있음']);
  assert.deepEqual(flagsOf(d({ rm: '철' })), ['철회됨']);
});
