// 예시 데이터로 아침 공시 메일을 만들어 파일로 저장한다. 실제 정규화·매칭·렌더링 코드를 그대로 쓴다.
// 사용: npm run sample  ->  sample-report.html

import { writeFileSync } from 'node:fs';
import { devDisclosures } from '../src/lib/devdata.js';
import { normalizeDisclosure } from '../src/lib/dart.js';
import { matchesWatch } from '../src/lib/match.js';
import { renderDigest } from '../src/lib/report.js';

const now = new Date();
const watchlist = { items: ['예시전자', '9A0002', '예시화학'], categories: [] };

const items = devDisclosures(now)
  .map(normalizeDisclosure)
  .filter(Boolean)
  .filter((d) => matchesWatch(watchlist, d))
  .sort((a, b) => b.rcept_dt.localeCompare(a.rcept_dt) || b.id.localeCompare(a.id));

const mail = renderDigest({
  items,
  now,
  appUrl: 'https://gongsiin.example',
  unsubscribeUrl: 'https://gongsiin.example/unsubscribe',
  access: { kind: 'trial', until: new Date(now.getTime() + 10 * 86400000).toISOString() },
});

const out = process.argv[2] ?? 'sample-report.html';
writeFileSync(out, mail.html);
console.log(`${mail.subject}\n-> ${out} (${items.length}건)`);
