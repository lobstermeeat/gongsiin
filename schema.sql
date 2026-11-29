-- 공시인 D1 스키마. 여러 번 실행해도 안전하다.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  kakao_id TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_tokens_email ON login_tokens (email, created_at);

-- items: 관심 종목(종목코드 또는 회사명) JSON 배열 / categories: 받을 공시 유형 JSON 배열(비어 있으면 전체)
CREATE TABLE IF NOT EXISTS watchlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users (id),
  items TEXT NOT NULL DEFAULT '[]',
  categories TEXT NOT NULL DEFAULT '[]',
  digest_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- 카카오톡 발송용 토큰. 토큰은 AES-GCM으로 암호화해 저장한다.
-- can_send: 메시지 전송 동의가 있고 토큰이 살아 있음 / enabled: 사용자가 카카오톡 수신을 켜 둠
CREATE TABLE IF NOT EXISTS kakao_links (
  user_id INTEGER PRIMARY KEY REFERENCES users (id),
  access_enc TEXT NOT NULL,
  access_expires_at TEXT NOT NULL,
  refresh_enc TEXT,
  refresh_expires_at TEXT,
  can_send INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_sent_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL
);

-- status: trial | active
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id INTEGER PRIMARY KEY REFERENCES users (id),
  status TEXT NOT NULL,
  trial_ends_at TEXT NOT NULL,
  current_period_end TEXT,
  updated_at TEXT NOT NULL
);

-- status: pending | paid | rejected
CREATE TABLE IF NOT EXISTS payment_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id),
  months INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  payer_name TEXT NOT NULL,
  tax_email TEXT,
  biz_no TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status ON payment_requests (status, created_at);

-- id: DART 접수번호(14자리)
CREATE TABLE IF NOT EXISTS disclosures (
  id TEXT PRIMARY KEY,
  corp_code TEXT,
  corp_name TEXT NOT NULL,
  name_norm TEXT NOT NULL,
  stock_code TEXT,
  corp_cls TEXT,
  report_nm TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amended INTEGER NOT NULL DEFAULT 0,
  rm TEXT,
  filer TEXT,
  rcept_dt TEXT NOT NULL,
  url TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_disclosures_code ON disclosures (stock_code, rcept_dt);
CREATE INDEX IF NOT EXISTS idx_disclosures_name ON disclosures (name_norm, rcept_dt);
CREATE INDEX IF NOT EXISTS idx_disclosures_date ON disclosures (rcept_dt);

CREATE TABLE IF NOT EXISTS matches (
  watchlist_id INTEGER NOT NULL REFERENCES watchlists (id),
  disclosure_id TEXT NOT NULL REFERENCES disclosures (id),
  created_at TEXT NOT NULL,
  sent_at TEXT,
  PRIMARY KEY (watchlist_id, disclosure_id)
);
CREATE INDEX IF NOT EXISTS idx_matches_disclosure ON matches (disclosure_id);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  html TEXT NOT NULL,
  body_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS job_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  ok INTEGER,
  summary TEXT
);
