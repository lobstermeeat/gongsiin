// 금융감독원 전자공시시스템(DART) 오픈API 공시검색 클라이언트
// 개발가이드: https://opendart.fss.or.kr (공시정보 > 공시검색, list.json)
// 주의: 실제 인증키로 호출해 본 적이 없다. 키를 받으면 `npm run probe`로 응답 필드를 먼저 확인할 것.

import { classify, normName, parseTitle } from './match.js';

export const DART_ENDPOINT = 'https://opendart.fss.or.kr/api/list.json';
export const EXPECTED_FIELDS = ['corp_cls', 'corp_name', 'corp_code', 'stock_code', 'report_nm', 'rcept_no', 'flr_nm', 'rcept_dt', 'rm'];
export const MARKETS = { Y: '코스피', K: '코스닥', N: '코넥스', E: '기타' };

const STATUS_HINTS = {
  '010': '등록되지 않은 인증키',
  '011': '사용할 수 없는 인증키',
  '012': '접근할 수 없는 IP',
  '020': '요청 제한 초과',
  '100': '요청 값이 올바르지 않음',
  '800': '시스템 점검 중',
};

const str = (v) => {
  const t = String(v ?? '').trim();
  return t || null;
};

/** API 원본 항목 -> 내부 공시 형식. 접수번호나 회사명, 보고서명이 없으면 null */
export function normalizeDisclosure(item) {
  const id = str(item?.rcept_no);
  const corpName = str(item?.corp_name);
  const reportNm = str(item?.report_nm);
  if (!id || !/^\d{14}$/.test(id) || !corpName || !reportNm) return null;
  const { title, tags } = parseTitle(reportNm);
  const code = str(item.stock_code);
  const dt = str(item.rcept_dt);
  return {
    id,
    corp_code: str(item.corp_code),
    corp_name: corpName,
    name_norm: normName(corpName),
    stock_code: code ? code.toUpperCase() : null,
    corp_cls: str(item.corp_cls),
    report_nm: reportNm,
    title: title || reportNm,
    category: classify(reportNm),
    amended: tags.some((t) => t.includes('정정')),
    rm: str(item.rm),
    filer: str(item.flr_nm),
    rcept_dt: dt && /^\d{8}$/.test(dt) ? dt : id.slice(0, 8),
    url: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${id}`,
  };
}

/** 접수일 bgn~end(YYYYMMDD)의 공시 한 페이지. 최신순으로 온다. */
export async function fetchPage({ apiKey, bgn, end, corpCls, pageNo = 1, pageCount = 100, fetchImpl, endpoint = DART_ENDPOINT }) {
  const qs = new URLSearchParams({
    crtfc_key: apiKey,
    bgn_de: bgn,
    end_de: end,
    last_reprt_at: 'N',
    sort: 'date',
    sort_mth: 'desc',
    page_no: String(pageNo),
    page_count: String(pageCount),
  });
  if (corpCls) qs.set('corp_cls', corpCls);
  const doFetch = fetchImpl ?? ((u, o) => fetch(u, o));
  const res = await doFetch(`${endpoint}?${qs}`, { headers: { accept: 'application/json' } });
  const text = await res.text();
  if (!res.ok) throw new Error(`DART API HTTP ${res.status}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('DART API 응답을 해석하지 못했습니다.');
  }
  const status = String(data?.status ?? '');
  if (status === '013') return { items: [], totalPage: 0, totalCount: 0 }; // 조회된 데이터 없음
  if (status !== '000') {
    throw new Error(`DART API 오류 ${status || '?'}: ${STATUS_HINTS[status] ?? data?.message ?? '알 수 없는 오류'}`);
  }
  const items = Array.isArray(data.list) ? data.list : [];
  return { items, totalPage: Number(data.total_page) || 1, totalCount: Number(data.total_count) || items.length };
}
