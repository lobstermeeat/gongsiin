// 공시 유형 분류와 관심 종목 매칭.
// 분류는 보고서명만 보고 "무슨 종류의 공시인지"를 알려 준다. 좋다/나쁘다는 판단은 하지 않는다.

export const CATEGORIES = [
  { key: 'trade', label: '거래·시장조치', desc: '거래소가 매매거래 정지, 관리종목 지정, 조회공시 요구 같은 조치를 했거나 회사가 그에 답한 공시입니다.', re: /매매거래정지|거래정지|관리종목|상장폐지|불성실공시|투자주의|투자경고|투자위험|조회공시|상장적격성|단기과열/ },
  { key: 'legal', label: '소송·법적절차', desc: '소송, 횡령·배임 혐의, 회생·파산 절차처럼 법적 분쟁이나 절차와 관련된 공시입니다.', re: /소송|횡령|배임|회생절차|파산|부도발생|과징금/ },
  { key: 'earnings', label: '실적', desc: '확정 전 잠정 실적이나, 전년 대비 매출·손익이 크게 달라졌음을 알리는 공시입니다.', re: /\(잠정\)실적|영업실적|손익구조|실적등에대한전망/ },
  { key: 'periodic', label: '정기보고서', desc: '사업·반기·분기보고서와 감사보고서처럼 정해진 시기에 내는 보고서입니다.', re: /사업보고서|반기보고서|분기보고서|감사보고서/ },
  { key: 'capital', label: '증자·감자', desc: '유상·무상증자, 감자, 주식분할처럼 발행 주식 수나 자본금이 바뀌는 결정입니다.', re: /유상증자|무상증자|유무상증자|감자|주식분할|주식병합/ },
  { key: 'bonds', label: '사채', desc: '전환사채·신주인수권부사채·교환사채 발행이나 전환가액 조정, 권리 행사에 관한 공시입니다.', re: /전환사채|신주인수권부사채|교환사채|사채권발행|전환가액|행사가액|전환청구권|신주인수권행사/ },
  { key: 'offering', label: '증권 발행', desc: '증권을 새로 모집·매출할 때 내는 신고서와 투자설명서, 발행 결과 보고입니다.', re: /증권신고서|투자설명서|증권발행실적|일괄신고/ },
  { key: 'buyback', label: '자기주식', desc: '회사가 자기 주식을 사거나, 팔거나, 소각하기로 한 결정과 그 결과입니다.', re: /자기주식|주식소각|자사주/ },
  { key: 'dividend', label: '배당', desc: '배당 여부와 금액, 배당 기준일에 관한 결정입니다.', re: /배당/ },
  { key: 'ownership', label: '지분 변동', desc: '대주주·임원·5% 이상 보유자의 지분이 바뀌었거나 최대주주가 바뀐 내용입니다.', re: /대량보유|소유상황|최대주주|주요주주|공개매수/ },
  { key: 'contract', label: '공급계약', desc: '일정 규모 이상의 판매·공급 계약을 맺었거나 해지한 내용입니다.', re: /공급계약|수주/ },
  { key: 'mna', label: '합병·분할·양수도', desc: '합병, 분할, 영업 양수도, 다른 회사 지분 취득·처분에 관한 결정입니다.', re: /합병|분할|주식교환|주식이전|영업양수|영업양도|양수결정|양도결정|타법인주식|출자증권/ },
  { key: 'meeting', label: '주주총회', desc: '주주총회 소집과 안건, 결과에 관한 공시입니다.', re: /주주총회/ },
  { key: 'etc', label: '기타', desc: '위 유형에 들지 않는 공시입니다.', re: null },
];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));
export const categoryOf = (key) => BY_KEY.get(key) ?? BY_KEY.get('etc');

/** '[기재정정]사업보고서 (2025.12)' -> { title: '사업보고서 (2025.12)', tags: ['기재정정'] } */
export function parseTitle(reportNm) {
  let rest = String(reportNm ?? '').trim();
  const tags = [];
  for (;;) {
    const m = /^\[([^\]]{1,12})\]\s*/.exec(rest);
    if (!m) break;
    tags.push(m[1]);
    rest = rest.slice(m[0].length);
  }
  return { title: rest.replace(/\s+/g, ' ').trim(), tags };
}

export function classify(reportNm) {
  const s = parseTitle(reportNm).title.replace(/\s+/g, '');
  for (const c of CATEGORIES) if (c.re && c.re.test(s)) return c.key;
  return 'etc';
}

/** 회사명·종목코드 비교용 표준형: 소문자, 공백과 '(주)' 등 제거 */
export function normName(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/\(주\)|㈜|주식회사|\(유\)/g, '')
    .replace(/\s+/g, '');
}

/** 관심 종목 입력값 -> 비교용 키 목록 (중복 제거) */
export function watchKeys(items) {
  const out = [];
  for (const it of items ?? []) {
    const k = normName(it);
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/** 공시가 이 관심 목록에 해당하는지: 종목코드 또는 회사명이 정확히 같고, 고른 유형에 들어야 한다 */
export function matchesWatch(watchlist, d, keys = watchKeys(watchlist.items)) {
  const code = d.stock_code ? String(d.stock_code).toLowerCase() : null;
  if (!(code && keys.includes(code)) && !keys.includes(d.name_norm)) return false;
  const cats = watchlist.categories ?? [];
  return !cats.length || cats.includes(d.category);
}

/** 확인이 필요한 표시. rm은 DART가 붙이는 비고 문자 */
export function flagsOf(d) {
  const flags = [];
  const rm = String(d.rm ?? '');
  if (d.amended) flags.push('정정공시');
  if (rm.includes('정')) flags.push('이후 정정 있음');
  if (rm.includes('철')) flags.push('철회됨');
  return flags;
}
