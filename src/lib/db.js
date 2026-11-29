// D1 질의 모음

const parseArr = (v) => {
  try {
    const a = JSON.parse(v ?? '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};

export function hydrateWatchlist(row) {
  if (!row) return null;
  return { ...row, items: parseArr(row.items), categories: parseArr(row.categories), digest_enabled: !!row.digest_enabled };
}

const hydrateDisclosure = (row) => ({ ...row, amended: !!row.amended });

export async function batchChunks(DB, stmts, size = 50) {
  for (let i = 0; i < stmts.length; i += size) await DB.batch(stmts.slice(i, i + size));
}

// ── 사용자 ─────────────────────────────────────────────
export const getUser = (DB, id) => DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
export const getUserByEmail = (DB, email) => DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();

export const getUserByKakaoId = (DB, kakaoId) => DB.prepare('SELECT * FROM users WHERE kakao_id = ?').bind(kakaoId).first();
export const setUserKakaoId = (DB, id, kakaoId) => DB.prepare('UPDATE users SET kakao_id = ? WHERE id = ?').bind(kakaoId, id).run();

export async function createUser(DB, { email = null, kakaoId = null }, nowIso, trialEndsIso) {
  const u = await DB.prepare('INSERT INTO users (email, kakao_id, created_at) VALUES (?, ?, ?) RETURNING *').bind(email, kakaoId, nowIso).first();
  await DB.batch([
    DB.prepare("INSERT INTO subscriptions (user_id, status, trial_ends_at, updated_at) VALUES (?, 'trial', ?, ?)").bind(u.id, trialEndsIso, nowIso),
    DB.prepare('INSERT INTO watchlists (user_id, digest_enabled, updated_at) VALUES (?, ?, ?)').bind(u.id, email ? 1 : 0, nowIso),
  ]);
  return u;
}

// ── 카카오 연결 ────────────────────────────────────────
const hydrateLink = (r) => (r ? { ...r, can_send: !!r.can_send, enabled: !!r.enabled } : null);

export async function getKakaoLink(DB, userId) {
  return hydrateLink(await DB.prepare('SELECT * FROM kakao_links WHERE user_id = ?').bind(userId).first());
}

/** 새로 연결하거나 다시 연결한다. 받기 설정(enabled)은 다시 켠다. */
export const upsertKakaoLink = (DB, userId, k, nowIso) =>
  DB.prepare(
    `INSERT INTO kakao_links (user_id, access_enc, access_expires_at, refresh_enc, refresh_expires_at, can_send, enabled, last_error, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, NULL, ?)
     ON CONFLICT (user_id) DO UPDATE SET access_enc = excluded.access_enc, access_expires_at = excluded.access_expires_at,
       refresh_enc = excluded.refresh_enc, refresh_expires_at = excluded.refresh_expires_at, can_send = excluded.can_send,
       enabled = 1, last_error = NULL, updated_at = excluded.updated_at`,
  )
    .bind(userId, k.access_enc, k.access_expires_at, k.refresh_enc, k.refresh_expires_at, k.can_send ? 1 : 0, nowIso)
    .run();

/** 토큰 갱신 결과 저장. 새 리프레시 토큰이 없으면 기존 것을 그대로 둔다. */
export const updateKakaoTokens = (DB, userId, k, nowIso) =>
  DB.prepare(
    `UPDATE kakao_links SET access_enc = ?, access_expires_at = ?, refresh_enc = COALESCE(?, refresh_enc),
       refresh_expires_at = COALESCE(?, refresh_expires_at), updated_at = ? WHERE user_id = ?`,
  )
    .bind(k.access_enc, k.access_expires_at, k.refresh_enc ?? null, k.refresh_expires_at ?? null, nowIso, userId)
    .run();

export const setKakaoEnabled = (DB, userId, enabled) => DB.prepare('UPDATE kakao_links SET enabled = ? WHERE user_id = ?').bind(enabled ? 1 : 0, userId).run();

export const markKakaoResult = (DB, userId, { sentIso = null, error = null, canSend = true }, nowIso) =>
  DB.prepare('UPDATE kakao_links SET last_sent_at = COALESCE(?, last_sent_at), last_error = ?, can_send = ?, updated_at = ? WHERE user_id = ?')
    .bind(sentIso, error, canSend ? 1 : 0, nowIso, userId)
    .run();

export const deleteKakaoLink = (DB, userId) => DB.prepare('DELETE FROM kakao_links WHERE user_id = ?').bind(userId).run();

// ── 로그인 토큰 ────────────────────────────────────────
export async function countRecentTokens(DB, email, sinceIso) {
  const r = await DB.prepare('SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?').bind(email, sinceIso).first();
  return r?.n ?? 0;
}

export const insertLoginToken = (DB, hash, email, expiresIso, nowIso) =>
  DB.prepare('INSERT INTO login_tokens (token_hash, email, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(hash, email, expiresIso, nowIso).run();

/** 유효한 토큰이면 사용 처리하고 이메일을 돌려준다. 아니면 null */
export async function consumeLoginToken(DB, hash, nowIso) {
  const r = await DB.prepare('UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email')
    .bind(nowIso, hash, nowIso)
    .first();
  return r?.email ?? null;
}

// ── 관심 목록 ──────────────────────────────────────────
export async function getWatchlistByUser(DB, userId) {
  return hydrateWatchlist(await DB.prepare('SELECT * FROM watchlists WHERE user_id = ?').bind(userId).first());
}

export const saveWatchlist = (DB, userId, w, nowIso) =>
  DB.prepare('UPDATE watchlists SET items = ?, categories = ?, digest_enabled = ?, updated_at = ? WHERE user_id = ?')
    .bind(JSON.stringify(w.items), JSON.stringify(w.categories), w.digest_enabled ? 1 : 0, nowIso, userId)
    .run();

export const setDigest = (DB, watchlistId, enabled) =>
  DB.prepare('UPDATE watchlists SET digest_enabled = ? WHERE id = ?').bind(enabled ? 1 : 0, watchlistId).run();

export async function listWatchlists(DB) {
  const { results } = await DB.prepare("SELECT * FROM watchlists WHERE items != '[]'").all();
  return results.map(hydrateWatchlist);
}

// ── 구독·결제 신청 ─────────────────────────────────────
export const getSubscription = (DB, userId) => DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(userId).first();

export const createPaymentRequest = (DB, r, nowIso) =>
  DB.prepare('INSERT INTO payment_requests (user_id, months, amount, payer_name, tax_email, biz_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(r.user_id, r.months, r.amount, r.payer_name, r.tax_email ?? null, r.biz_no ?? null, nowIso)
    .run();

export async function listPaymentRequestsByUser(DB, userId) {
  const { results } = await DB.prepare('SELECT * FROM payment_requests WHERE user_id = ? ORDER BY id DESC LIMIT 10').bind(userId).all();
  return results;
}

export async function listPendingRequests(DB) {
  const { results } = await DB.prepare(
    "SELECT p.*, u.email AS user_email, COALESCE(u.email, '카카오 ' || u.kakao_id) AS email FROM payment_requests p JOIN users u ON u.id = p.user_id WHERE p.status = 'pending' ORDER BY p.id",
  ).all();
  return results;
}

export const getPaymentRequest = (DB, id) =>
  DB.prepare("SELECT p.*, u.email AS user_email, COALESCE(u.email, '카카오 ' || u.kakao_id) AS email FROM payment_requests p JOIN users u ON u.id = p.user_id WHERE p.id = ?").bind(id).first();

/** pending 상태일 때만 바꾼다. 바뀌었으면 true */
export async function decidePaymentRequest(DB, id, status, nowIso) {
  const r = await DB.prepare("UPDATE payment_requests SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'").bind(status, nowIso, id).run();
  return (r.meta?.changes ?? 0) > 0;
}

// ── 공시 ───────────────────────────────────────────────
const DISCLOSURE_INSERT = `INSERT OR IGNORE INTO disclosures
  (id, corp_code, corp_name, name_norm, stock_code, corp_cls, report_nm, title, category, amended, rm, filer, rcept_dt, url, fetched_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`;

/** 아직 없는 공시만 저장하고, 새로 저장한 공시 목록을 돌려준다 */
export async function insertDisclosures(DB, list, nowIso) {
  const byId = new Map();
  for (const d of list) byId.set(d.id, d);
  const all = [...byId.values()];
  const fresh = [];
  for (let i = 0; i < all.length; i += 100) {
    const chunk = all.slice(i, i + 100);
    const res = await DB.batch(
      chunk.map((d) =>
        DB.prepare(DISCLOSURE_INSERT).bind(
          d.id, d.corp_code, d.corp_name, d.name_norm, d.stock_code, d.corp_cls, d.report_nm, d.title, d.category,
          d.amended ? 1 : 0, d.rm, d.filer, d.rcept_dt, d.url, nowIso,
        ),
      ),
    );
    res.forEach((r, j) => {
      if (r.results?.length) fresh.push(chunk[j]);
    });
  }
  return fresh;
}

/** 종목코드나 회사명이 keys 중 하나와 같은 최근 공시 */
export async function findDisclosuresByKeys(DB, keys, sinceYmd, limit = 500) {
  if (!keys.length) return [];
  const ph = keys.map(() => '?').join(',');
  const { results } = await DB.prepare(
    `SELECT * FROM disclosures WHERE rcept_dt >= ? AND (stock_code IN (${ph}) OR name_norm IN (${ph})) ORDER BY rcept_dt DESC, id DESC LIMIT ?`,
  )
    .bind(sinceYmd, ...keys.map((k) => k.toUpperCase()), ...keys, limit)
    .all();
  return results.map(hydrateDisclosure);
}

// ── 매칭 ───────────────────────────────────────────────
/** 이미 있는 매칭은 건드리지 않는다. sentIso를 주면 메일로는 보내지 않을 매칭으로 저장한다. */
export const matchStmt = (DB, watchlistId, disclosureId, nowIso, sentIso = null) =>
  DB.prepare('INSERT OR IGNORE INTO matches (watchlist_id, disclosure_id, created_at, sent_at) VALUES (?, ?, ?, ?)').bind(watchlistId, disclosureId, nowIso, sentIso);

const MATCH_SELECT = 'SELECT d.*, m.sent_at FROM matches m JOIN disclosures d ON d.id = m.disclosure_id WHERE m.watchlist_id = ?';

export async function listMatches(DB, watchlistId, sinceYmd, limit = 60) {
  const { results } = await DB.prepare(`${MATCH_SELECT} AND d.rcept_dt >= ? ORDER BY d.rcept_dt DESC, d.id DESC LIMIT ?`).bind(watchlistId, sinceYmd, limit).all();
  return results.map(hydrateDisclosure);
}

export async function countMatches(DB, watchlistId, sinceYmd) {
  const r = await DB.prepare('SELECT COUNT(*) AS n FROM matches m JOIN disclosures d ON d.id = m.disclosure_id WHERE m.watchlist_id = ? AND d.rcept_dt >= ?')
    .bind(watchlistId, sinceYmd)
    .first();
  return r?.n ?? 0;
}

export async function listMatchedKeys(DB, watchlistId) {
  const { results } = await DB.prepare(
    'SELECT DISTINCT d.stock_code, d.name_norm FROM matches m JOIN disclosures d ON d.id = m.disclosure_id WHERE m.watchlist_id = ?',
  )
    .bind(watchlistId)
    .all();
  return results;
}

export async function unsentMatches(DB, watchlistId, limit = 60) {
  const { results } = await DB.prepare(`${MATCH_SELECT} AND m.sent_at IS NULL ORDER BY d.rcept_dt DESC, d.id DESC LIMIT ?`).bind(watchlistId, limit).all();
  return results.map(hydrateDisclosure);
}

export async function markSent(DB, watchlistId, disclosureIds, nowIso) {
  await batchChunks(
    DB,
    disclosureIds.map((id) => DB.prepare('UPDATE matches SET sent_at = ? WHERE watchlist_id = ? AND disclosure_id = ?').bind(nowIso, watchlistId, id)),
  );
}

export async function listMatchIds(DB, watchlistId) {
  const { results } = await DB.prepare('SELECT disclosure_id FROM matches WHERE watchlist_id = ?').bind(watchlistId).all();
  return results.map((r) => r.disclosure_id);
}

export async function deleteMatches(DB, watchlistId, disclosureIds) {
  await batchChunks(
    DB,
    disclosureIds.map((id) => DB.prepare('DELETE FROM matches WHERE watchlist_id = ? AND disclosure_id = ?').bind(watchlistId, id)),
  );
}

/** 메일이나 카카오톡 중 하나라도 받게 되어 있는 사용자 */
export async function listDigestTargets(DB) {
  const { results } = await DB.prepare(
    `SELECT w.*, u.email AS email, s.status AS sub_status, s.trial_ends_at, s.current_period_end,
            k.access_enc, k.access_expires_at, k.refresh_enc, k.can_send AS k_can_send, k.enabled AS k_enabled
     FROM watchlists w JOIN users u ON u.id = w.user_id JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN kakao_links k ON k.user_id = u.id
     WHERE w.items != '[]' AND ((w.digest_enabled = 1 AND u.email IS NOT NULL) OR (k.enabled = 1 AND k.can_send = 1))
     ORDER BY w.id`,
  ).all();
  return results.map((r) => ({
    watchlist: hydrateWatchlist(r),
    userId: r.user_id,
    email: r.email,
    sub: { status: r.sub_status, trial_ends_at: r.trial_ends_at, current_period_end: r.current_period_end },
    kakao: r.access_enc ? { access_enc: r.access_enc, access_expires_at: r.access_expires_at, refresh_enc: r.refresh_enc, can_send: !!r.k_can_send, enabled: !!r.k_enabled } : null,
  }));
}

// ── 작업 기록 ──────────────────────────────────────────
export async function startRun(DB, job, nowIso) {
  const r = await DB.prepare('INSERT INTO job_runs (job, started_at) VALUES (?, ?) RETURNING id').bind(job, nowIso).first();
  return r.id;
}

export const finishRun = (DB, id, ok, summary, nowIso) =>
  DB.prepare('UPDATE job_runs SET finished_at = ?, ok = ?, summary = ? WHERE id = ?').bind(nowIso, ok ? 1 : 0, summary, id).run();

export async function listRuns(DB, limit = 15) {
  const { results } = await DB.prepare('SELECT * FROM job_runs ORDER BY id DESC LIMIT ?').bind(limit).all();
  return results;
}

// ── 메일 보관함 ────────────────────────────────────────
export async function insertOutbox(DB, m, nowIso) {
  const r = await DB.prepare('INSERT INTO outbox (to_email, subject, html, body_text, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id')
    .bind(m.to, m.subject, m.html, m.text, nowIso)
    .first();
  return r.id;
}

export const markOutbox = (DB, id, sentIso, error) =>
  DB.prepare('UPDATE outbox SET sent_at = ?, error = ? WHERE id = ?').bind(sentIso ?? null, error ?? null, id).run();

export async function listOutbox(DB, limit = 20) {
  const { results } = await DB.prepare('SELECT id, to_email, subject, created_at, sent_at, error FROM outbox ORDER BY id DESC LIMIT ?').bind(limit).all();
  return results;
}

export const getOutbox = (DB, id) => DB.prepare('SELECT * FROM outbox WHERE id = ?').bind(id).first();

// ── 관리자 ─────────────────────────────────────────────
export async function adminStats(DB, nowIso) {
  const [users, active, trial, disc] = await DB.batch([
    DB.prepare('SELECT COUNT(*) AS n FROM users'),
    DB.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'active' AND current_period_end > ?").bind(nowIso),
    DB.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'trial' AND trial_ends_at > ?").bind(nowIso),
    DB.prepare('SELECT COUNT(*) AS n FROM disclosures'),
  ]);
  const n = (r) => r.results?.[0]?.n ?? 0;
  return { users: n(users), active: n(active), trial: n(trial), disclosures: n(disc) };
}

export async function listUsersAdmin(DB, limit = 50) {
  const { results } = await DB.prepare(
    `SELECT u.id, u.email, u.kakao_id, u.created_at, json_array_length(w.items) AS item_count, s.status, s.trial_ends_at, s.current_period_end,
            (k.can_send = 1 AND k.enabled = 1) AS kakao_linked
     FROM users u LEFT JOIN watchlists w ON w.user_id = u.id LEFT JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN kakao_links k ON k.user_id = u.id
     ORDER BY u.id DESC LIMIT ?`,
  )
    .bind(limit)
    .all();
  return results;
}

// ── 정리 ───────────────────────────────────────────────
/** beforeYmd(YYYYMMDD)보다 오래된 공시와 오래된 기록을 지운다 */
export async function prune(DB, now, beforeYmd) {
  const day = 86400000;
  await DB.batch([
    DB.prepare('DELETE FROM matches WHERE disclosure_id IN (SELECT id FROM disclosures WHERE rcept_dt < ?)').bind(beforeYmd),
    DB.prepare('DELETE FROM disclosures WHERE rcept_dt < ?').bind(beforeYmd),
    DB.prepare('DELETE FROM outbox WHERE created_at < ?').bind(new Date(now.getTime() - 14 * day).toISOString()),
    DB.prepare('DELETE FROM login_tokens WHERE created_at < ?').bind(new Date(now.getTime() - 2 * day).toISOString()),
    DB.prepare('DELETE FROM job_runs WHERE started_at < ?').bind(new Date(now.getTime() - 30 * day).toISOString()),
  ]);
}
