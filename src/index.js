// Cloudflare Worker 진입점: 웹 요청과 예약 작업

import { route } from './app.js';
import { ingest, sendDigests, DIGEST_CRON, SWEEP_CRON } from './lib/pipeline.js';

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      console.error('unhandled', e);
      return new Response('서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', {
        status: 500,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
  },

  async scheduled(event, env, ctx) {
    let job;
    if (event.cron === DIGEST_CRON) job = sendDigests(env);
    else if (event.cron === SWEEP_CRON) job = ingest(env, new Date(), { full: true });
    else job = ingest(env);
    ctx.waitUntil(job.catch((e) => console.error('scheduled', event.cron, e)));
  },
};
