// 예약 작업: 공시 수집(ingest) → 관심 종목 매칭 → 아침 메일 발송(sendDigests)

import * as db from './db.js';
import { fetchPage, normalizeDisclosure } from './dart.js';
import { matchesWatch, watchKeys } from './match.js';
import { accessFor } from './billing.js';
import { kakaoOn, buildMessages, sendMemo, refreshTokens, encryptToken, decryptToken, KakaoError } from './kakao.js';
import { renderDigest } from './report.js';
import { sendMail } from './mail.js';
import { sign } from './auth.js';
import { devDisclosures } from './devdata.js';
import { kstYmd } from './util.js';

export const DIGEST_CRON = '*/10 22 * * *'; // 22:00~22:50 UTC = 07:00~07:50 KST, 10분마다. 한 번에 다 못 보낸 사람은 다음 회차에 보낸다.
export const SWEEP_CRON = '35 21 * * *'; // 21:35 UTC = 06:35 KST, 전날 공시 전체 재확인

const DAY = 86400000;
export const KEEP_DAYS = 45;
export const VIEW_DAYS = 30;
const MARKET_CLASSES = ['Y', 'K']; // 코스피, 코스닥

/**
 * 평소(매시간): 어제~오늘 공시를 최신순으로 받다가, 새 공시가 하나도 없는 페이지를 만나면 멈춘다.
 * full(아침 발송 전 1회): 어제 하루치를 끝까지 다시 훑어 빠진 것이 없게 한다.
 */
export async function ingest(env, now = new Date(), { fetchImpl, full = false } = {}) {
  const nowIso = now.toISOString();
  const runId = await db.startRun(env.DB, full ? 'sweep' : 'ingest', nowIso);
  try {
    const fresh = [];
    let fetched = 0;
    let info;
    if (env.DART_API_KEY) {
      const today = kstYmd(now);
      const yday = kstYmd(new Date(now.getTime() - DAY));
      const [bgn, end] = full ? [yday, yday] : [yday, today];
      const budget = Number(env.DART_PAGE_BUDGET) || 40;
      let pages = 0;
      let truncated = false;
      for (const cls of MARKET_CLASSES) {
        let pageNo = 1;
        for (;;) {
          if (pages >= budget) {
            truncated = true;
            break;
          }
          const r = await fetchPage({ apiKey: env.DART_API_KEY, bgn, end, corpCls: cls, pageNo, fetchImpl, endpoint: env.DART_ENDPOINT || undefined });
          pages += 1;
          const list = r.items.map(normalizeDisclosure).filter(Boolean);
          fetched += list.length;
          const added = await db.insertDisclosures(env.DB, list, nowIso);
          fresh.push(...added);
          if (r.items.length === 0 || pageNo >= r.totalPage) break;
          if (!full && added.length === 0) break;
          pageNo += 1;
        }
      }
      info = `API 호출 ${pages}회${truncated ? ', 호출 한도에 닿아 일부는 다음 실행에서 받음' : ''}`;
    } else if (env.DEV_MODE === '1') {
      const list = devDisclosures(now).map(normalizeDisclosure).filter(Boolean);
      fetched = list.length;
      fresh.push(...(await db.insertDisclosures(env.DB, list, nowIso)));
      info = '예시 데이터 (DEV_MODE)';
    } else {
      throw new Error('DART_API_KEY가 설정되지 않았습니다.');
    }

    let matched = 0;
    if (fresh.length) {
      const watchlists = (await db.listWatchlists(env.DB)).map((w) => ({ w, keys: watchKeys(w.items) }));
      const stmts = [];
      for (const d of fresh) {
        for (const { w, keys } of watchlists) {
          if (matchesWatch(w, d, keys)) stmts.push(db.matchStmt(env.DB, w.id, d.id, nowIso));
        }
      }
      await db.batchChunks(env.DB, stmts);
      matched = stmts.length;
    }
    if (full) await db.prune(env.DB, now, kstYmd(new Date(now.getTime() - KEEP_DAYS * DAY)));

    const summary = `수집 ${fetched}건, 신규 ${fresh.length}건, 매칭 ${matched}건 (${info})`;
    await db.finishRun(env.DB, runId, true, summary, new Date().toISOString());
    return { fetched, fresh: fresh.length, matched, summary };
  } catch (e) {
    await db.finishRun(env.DB, runId, false, String(e?.message ?? e).slice(0, 500), new Date().toISOString());
    throw e;
  }
}

const KAKAO_COST = 4; // 토큰 갱신 1회 + 메시지 최대 3건

/** 카카오톡 '나와의 채팅'으로 보낸다. 액세스 토큰이 곧 만료되면 먼저 갱신한다. */
async function deliverKakao(env, t, items, now, appUrl, fetchImpl) {
  const nowIso = now.toISOString();
  const secret = env.SESSION_SECRET;
  let calls = 0;
  let sentCount = 0;
  try {
    let access;
    if (Date.parse(t.kakao.access_expires_at) - now.getTime() > 5 * 60000) {
      access = await decryptToken(secret, t.kakao.access_enc);
    } else {
      if (!t.kakao.refresh_enc) throw new KakaoError('카카오 연결이 만료되었습니다.', { reauth: true });
      calls += 1;
      const tok = await refreshTokens(env, await decryptToken(secret, t.kakao.refresh_enc), now, fetchImpl);
      access = tok.access_token;
      await db.updateKakaoTokens(
        env.DB,
        t.userId,
        {
          access_enc: await encryptToken(secret, tok.access_token),
          access_expires_at: tok.access_expires_at,
          refresh_enc: tok.refresh_token ? await encryptToken(secret, tok.refresh_token) : null,
          refresh_expires_at: tok.refresh_expires_at,
        },
        nowIso,
      );
    }
    for (const m of buildMessages({ items, now, appUrl })) {
      calls += 1;
      await sendMemo(env, access, m, fetchImpl);
      sentCount += 1;
    }
    await db.markKakaoResult(env.DB, t.userId, { sentIso: nowIso }, nowIso);
    return { ok: true, calls };
  } catch (e) {
    // 다시 연결해야 하는 오류(동의 철회, 토큰 만료, 암호화 키 변경)면 발송 대상에서 빼고 화면에서 재연결을 안내한다
    const reauth = (e instanceof KakaoError && e.reauth) || e?.name === 'OperationError';
    console.error(`[kakao:실패] user=${t.userId}`, e?.message ?? e);
    await db.markKakaoResult(env.DB, t.userId, { sentIso: sentCount ? nowIso : null, error: String(e?.message ?? e).slice(0, 200), canSend: !reauth }, nowIso);
    return { ok: sentCount > 0, calls };
  }
}

/**
 * 아직 알리지 않은 관심 종목 공시를 메일과 카카오톡으로 보낸다.
 * 한 번 실행에 쓸 수 있는 외부 호출 수(SEND_BUDGET)를 넘으면 나머지는 다음 회차로 미룬다.
 */
export async function sendDigests(env, now = new Date(), { fetchImpl } = {}) {
  const nowIso = now.toISOString();
  const runId = await db.startRun(env.DB, 'digest', nowIso);
  const appUrl = String(env.APP_URL ?? '').replace(/\/+$/, '');
  const budget = Number(env.SEND_BUDGET) || 40;
  let used = 0;
  let sent = 0;
  let mails = 0;
  let kakaos = 0;
  let failed = 0;
  let skipped = 0;
  let deferred = 0;
  try {
    const targets = await db.listDigestTargets(env.DB);
    for (const t of targets) {
      const access = accessFor(env, t.sub, now);
      const wantMail = t.watchlist.digest_enabled && !!t.email;
      const wantKakao = kakaoOn(env) && !!t.kakao && t.kakao.enabled && t.kakao.can_send;
      if (!access.access || (!wantMail && !wantKakao)) {
        skipped += 1;
        continue;
      }
      const items = await db.unsentMatches(env.DB, t.watchlist.id, 60);
      if (!items.length) {
        skipped += 1;
        continue;
      }
      if (used + (wantMail ? 1 : 0) + (wantKakao ? KAKAO_COST : 0) > budget) {
        deferred += 1;
        continue;
      }
      let ok = false;
      if (wantKakao) {
        const r = await deliverKakao(env, t, items, now, appUrl, fetchImpl);
        used += r.calls;
        if (r.ok) kakaos += 1;
        ok = ok || r.ok;
      }
      if (wantMail) {
        const sig = await sign(env.SESSION_SECRET, 'unsub', String(t.watchlist.id));
        const unsubscribeUrl = `${appUrl}/unsubscribe?c=${t.watchlist.id}&sig=${sig}`;
        const r = await sendMail(env, { to: t.email, ...renderDigest({ items, now, appUrl, unsubscribeUrl, access }) });
        used += 1;
        if (r.ok) mails += 1;
        ok = ok || r.ok;
      }
      if (ok) {
        await db.markSent(env.DB, t.watchlist.id, items.map((i) => i.id), nowIso);
        sent += 1;
      } else {
        failed += 1;
      }
    }
    const summary = `발송 ${sent}명 (카카오톡 ${kakaos}, 메일 ${mails}), 실패 ${failed}명, 보낼 것 없음 ${skipped}명${deferred ? `, 다음 회차로 미룸 ${deferred}명` : ''}`;
    await db.finishRun(env.DB, runId, failed === 0, summary, new Date().toISOString());
    return { sent, mails, kakaos, failed, skipped, deferred, summary };
  } catch (e) {
    await db.finishRun(env.DB, runId, false, String(e?.message ?? e).slice(0, 500), new Date().toISOString());
    throw e;
  }
}

/**
 * 관심 목록이 바뀌면 최근 공시와 다시 맞춘다. 새로 잡힌 과거 공시는 화면에만 보이고 메일로는 보내지 않는다.
 * @returns 최근 VIEW_DAYS일 동안 해당하는 공시 수
 */
export async function rematchWatchlist(env, watchlist, now = new Date()) {
  const nowIso = now.toISOString();
  const keys = watchKeys(watchlist.items);
  const since = kstYmd(new Date(now.getTime() - VIEW_DAYS * DAY));
  const found = await db.findDisclosuresByKeys(env.DB, keys, since, 500);
  const keep = found.filter((d) => matchesWatch(watchlist, d, keys));
  const keepIds = new Set(keep.map((d) => d.id));
  const existing = await db.listMatchIds(env.DB, watchlist.id);
  await db.deleteMatches(env.DB, watchlist.id, existing.filter((id) => !keepIds.has(id)));
  await db.batchChunks(env.DB, keep.map((d) => db.matchStmt(env.DB, watchlist.id, d.id, nowIso, nowIso)));
  return keep.length;
}
