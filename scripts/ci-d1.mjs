// 배포 자동화용: Cloudflare D1 데이터베이스가 없으면 만들고, 그 ID를 wrangler.toml에 채운다.
// GitHub Actions에서만 쓴다. 저장소의 wrangler.toml은 바꾸지 않고, 실행 중인 작업 폴더의 파일만 고친다.
// 필요한 환경변수: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const DB_NAME = 'gongsiin';
const PLACEHOLDER = '00000000-0000-0000-0000-000000000000';

const wrangler = (...args) => execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

/** wrangler가 JSON 앞뒤에 다른 글자를 찍어도 배열 부분만 읽는다 */
export function parseList(out) {
  const i = out.indexOf('[');
  const j = out.lastIndexOf(']');
  if (i < 0 || j < i) throw new Error('D1 목록을 읽지 못했습니다.');
  return JSON.parse(out.slice(i, j + 1));
}

const findId = () => {
  const db = parseList(wrangler('d1', 'list', '--json')).find((d) => d.name === DB_NAME);
  return db ? db.uuid ?? db.database_id ?? db.id : null;
};

let id = findId();
if (!id) {
  console.log(`D1 데이터베이스 '${DB_NAME}'를 새로 만듭니다.`);
  wrangler('d1', 'create', DB_NAME);
  id = findId();
}
if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error(`D1 데이터베이스 ID를 확인하지 못했습니다: ${id}`);

const toml = readFileSync('wrangler.toml', 'utf8');
if (toml.includes(PLACEHOLDER)) {
  writeFileSync('wrangler.toml', toml.replace(PLACEHOLDER, id));
  console.log(`wrangler.toml에 데이터베이스 ID를 넣었습니다 (${id.slice(0, 8)}…).`);
} else if (!toml.includes(id)) {
  throw new Error('wrangler.toml에 다른 데이터베이스 ID가 이미 들어 있습니다. 확인이 필요합니다.');
} else {
  console.log('wrangler.toml에 이미 데이터베이스 ID가 들어 있습니다.');
}
