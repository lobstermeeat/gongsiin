// 실제 인증키로 DART 공시검색 API를 한 번 호출해, 코드가 기대하는 필드와 실제 응답이 일치하는지 확인한다.
// 사용: DART_API_KEY=발급받은키 npm run probe

import { fetchPage, normalizeDisclosure, EXPECTED_FIELDS } from '../src/lib/dart.js';
import { kstYmd } from '../src/lib/util.js';

const key = process.env.DART_API_KEY;
if (!key) {
  console.error('DART_API_KEY 환경변수를 넣어 주세요.');
  process.exit(1);
}

const now = new Date();
const end = kstYmd(now);
const bgn = kstYmd(new Date(now.getTime() - 4 * 86400000)); // 주말에도 결과가 나오도록 5일치

try {
  for (const cls of ['Y', 'K']) {
    const { items, totalCount, totalPage } = await fetchPage({ apiKey: key, bgn, end, corpCls: cls, pageCount: 20 });
    console.log(`\n[${cls}] ${bgn}~${end}: 전체 ${totalCount}건 (${totalPage}쪽) 중 ${items.length}건 받음`);
    if (!items.length) continue;
    const actual = Object.keys(items[0]);
    const missing = EXPECTED_FIELDS.filter((f) => !actual.includes(f));
    console.log(`응답 필드: ${actual.join(', ')}`);
    console.log(missing.length ? `⚠ 코드가 기대하지만 응답에 없는 필드: ${missing.join(', ')} → src/lib/dart.js의 normalizeDisclosure를 고쳐야 합니다.` : '기대한 필드가 모두 있습니다.');
    const dates = items.map((i) => i.rcept_dt);
    const sorted = dates.every((d, i) => i === 0 || dates[i - 1] >= d);
    console.log(sorted ? '접수일 최신순으로 정렬되어 있습니다.' : '⚠ 최신순이 아닙니다. 매시간 수집의 조기 종료 규칙을 다시 봐야 합니다.');
    console.log('첫 항목을 내부 형식으로 바꾼 결과:');
    console.log(normalizeDisclosure(items[0]));
  }
} catch (e) {
  console.error(`호출 실패: ${e.message}`);
  process.exit(1);
}
