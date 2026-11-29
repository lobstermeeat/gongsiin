// 메일 발송. 모든 메일은 outbox 테이블에 먼저 기록한다.
// RESEND_API_KEY가 없으면 실제 발송 없이 기록만 남긴다 (로컬 개발용).

import * as db from './db.js';

export async function sendMail(env, { to, subject, html, text }) {
  const nowIso = new Date().toISOString();
  const id = await db.insertOutbox(env.DB, { to, subject, html, text }, nowIso);
  if (!env.RESEND_API_KEY) {
    console.log(`[mail:기록만] to=${to} subject=${subject} outbox=${id}`);
    return { ok: true, delivered: false, id };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, text }),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      await db.markOutbox(env.DB, id, null, `HTTP ${res.status}: ${detail}`);
      console.error(`[mail:실패] outbox=${id} status=${res.status}`);
      return { ok: false, delivered: false, id };
    }
    await db.markOutbox(env.DB, id, new Date().toISOString(), null);
    return { ok: true, delivered: true, id };
  } catch (e) {
    await db.markOutbox(env.DB, id, null, String(e?.message ?? e).slice(0, 300));
    console.error(`[mail:실패] outbox=${id}`, e);
    return { ok: false, delivered: false, id };
  }
}
