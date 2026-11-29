// 로컬 개발용 예시 공시. 실제 회사나 공시가 아니며, DEV_MODE=1이고 DART_API_KEY가 없을 때만 쓰인다.
// DART API 원본 항목과 같은 필드 구성으로 만들어 normalizeDisclosure를 그대로 거친다.

import { kstYmd } from './util.js';

const SAMPLES = [
  { corp: '예시전자', code: '9A0001', cls: 'Y', nm: '연결재무제표기준영업(잠정)실적(공정공시)', rm: '유', day: 0 },
  { corp: '예시전자', code: '9A0001', cls: 'Y', nm: '현금ㆍ현물배당결정', rm: '유', day: 0 },
  { corp: '예시전자', code: '9A0001', cls: 'Y', nm: '임원ㆍ주요주주특정증권등소유상황보고서', rm: '', day: 1 },
  { corp: '예시바이오', code: '9A0002', cls: 'K', nm: '주요사항보고서(유상증자결정)', rm: '', day: 0 },
  { corp: '예시바이오', code: '9A0002', cls: 'K', nm: '[기재정정]주요사항보고서(전환사채권발행결정)', rm: '', day: 0 },
  { corp: '예시바이오', code: '9A0002', cls: 'K', nm: '조회공시요구(현저한시황변동)에대한답변(미확정)', rm: '코', day: 1 },
  { corp: '예시건설', code: '9A0003', cls: 'Y', nm: '단일판매ㆍ공급계약체결', rm: '유', day: 0 },
  { corp: '예시건설', code: '9A0003', cls: 'Y', nm: '소송등의제기ㆍ신청(일정금액이상의청구)', rm: '유', day: 1 },
  { corp: '예시화학', code: '9A0004', cls: 'Y', nm: '분기보고서 (2026.09)', rm: '정', day: 1 },
  { corp: '예시화학', code: '9A0004', cls: 'Y', nm: '주요사항보고서(자기주식취득결정)', rm: '', day: 0 },
  { corp: '예시게임즈', code: '9A0005', cls: 'K', nm: '주주총회소집결의', rm: '코', day: 0 },
  { corp: '예시게임즈', code: '9A0005', cls: 'K', nm: '타법인주식및출자증권취득결정', rm: '코', day: 1 },
  { corp: '예시게임즈', code: '9A0005', cls: 'K', nm: '기업설명회(IR)개최(안내공시)', rm: '코', day: 0 },
  { corp: '예시물산', code: '9A0006', cls: 'Y', nm: '주식등의대량보유상황보고서(일반)', rm: '', day: 0 },
];

export function devDisclosures(now = new Date()) {
  return SAMPLES.map((s, i) => {
    const ymd = kstYmd(new Date(now.getTime() - s.day * 86400000));
    return {
      corp_cls: s.cls,
      corp_name: s.corp,
      corp_code: `9900${String(s.code).slice(-4)}`,
      stock_code: s.code,
      report_nm: s.nm,
      rcept_no: `${ymd}${String(900000 - i).padStart(6, '0')}`,
      flr_nm: s.corp,
      rcept_dt: ymd,
      rm: s.rm,
    };
  });
}
