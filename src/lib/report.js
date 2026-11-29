// 메일 본문 생성: 아침 공시 메일, 로그인 링크, 결제 관련 안내

import { esc, fmtKst, fmtYmd, daysLeft } from './util.js';
import { categoryOf, flagsOf } from './match.js';
import { MARKETS } from './dart.js';

export const BRAND = '공시인';

const WRAP = 'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1d1c1a;line-height:1.6;max-width:640px;margin:0 auto;padding:20px';
const MUTED = 'color:#6b665d;font-size:13px';
const BTN = 'display:inline-block;background:#1d1c1a;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:8px';
const CHIP = 'display:inline-block;font-size:12px;background:#ecebe6;color:#3d3a34;border-radius:6px;padding:1px 7px;margin:0 4px 0 0';
const FLAG = 'display:inline-block;font-size:12px;background:#fbeeda;color:#8a5a00;border-radius:6px;padding:1px 7px;margin:0 4px 0 0';

function shell(inner) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f4ee"><div style='${WRAP}'>${inner}</div></body></html>`;
}

/** 공시 목록을 회사별로 묶는다. 순서는 들어온 순서(최신순)를 따른다. */
export function groupByCompany(items) {
  const groups = new Map();
  for (const d of items) {
    const key = d.stock_code || d.corp_name;
    if (!groups.has(key)) groups.set(key, { corp_name: d.corp_name, stock_code: d.stock_code, corp_cls: d.corp_cls, items: [] });
    groups.get(key).items.push(d);
  }
  return [...groups.values()];
}

export function renderDigest({ items, now, appUrl, unsubscribeUrl, access }) {
  const dateLabel = fmtKst(now.toISOString(), { time: false });
  const groups = groupByCompany(items);
  const subject = `[${BRAND}] ${dateLabel} 관심 종목 공시 ${items.length}건`;

  let banner = '';
  let bannerText = '';
  if (access?.kind === 'trial') {
    const left = daysLeft(access.until, now);
    if (left != null && left <= 3) {
      bannerText = `무료 체험이 ${Math.max(left, 0)}일 남았습니다. 계속 받으시려면 구독을 신청해 주세요: ${appUrl}/app/billing`;
      banner = `<p style="border-left:4px solid #b3261e;background:#fffdf8;padding:10px 12px;margin:0 0 16px">무료 체험이 <b>${Math.max(left, 0)}일</b> 남았습니다. <a href="${esc(appUrl)}/app/billing" style="color:#1d1c1a">구독 신청하기</a></p>`;
    }
  }

  const cards = groups
    .map((g) => {
      const head = [MARKETS[g.corp_cls], g.stock_code].filter(Boolean).join(' · ');
      const rows = g.items
        .map((d) => {
          const cat = categoryOf(d.category);
          const flags = flagsOf(d).map((f) => `<span style='${FLAG}'>${esc(f)}</span>`).join('');
          return `<div style="border-top:1px solid #ece8dd;padding:10px 0 2px">
  <div style="font-size:15px;font-weight:700"><a href="${esc(d.url)}" style="color:#1d1c1a">${esc(d.title)}</a></div>
  <div style="margin:4px 0"><span style='${CHIP}'>${esc(cat.label)}</span>${flags}<span style='${MUTED}'>${esc(fmtYmd(d.rcept_dt))} 접수</span></div>
  <div style='${MUTED}'>${esc(cat.desc)}</div>
</div>`;
        })
        .join('\n');
      return `<div style="background:#fffdf8;border:1px solid #ddd8cc;border-radius:10px;padding:14px 16px 10px;margin:0 0 10px">
  <div style="font-size:17px;font-weight:800">${esc(g.corp_name)} <span style="font-weight:400;${MUTED}">${esc(head)} · ${g.items.length}건</span></div>
${rows}
</div>`;
    })
    .join('\n');

  const html = shell(`
<p style="font-size:20px;font-weight:800;margin:0 0 4px">${BRAND}</p>
<p style="margin:0 0 16px">관심 종목 ${groups.length}곳에 새 공시 <b>${items.length}건</b>이 올라왔습니다.</p>
${banner}
${cards}
<p style="margin:18px 0"><a href="${esc(appUrl)}/app" style='${BTN}'>전체 공시 보기</a></p>
<p style='${MUTED}'>${BRAND}은 공시가 올라왔다는 사실과 그 유형을 알려 드립니다. 투자 권유나 종목 추천이 아니며, 내용은 제목을 눌러 DART 원문으로 확인해 주세요.</p>
<p style='${MUTED}'>데이터 출처: 금융감독원 전자공시시스템(DART) 오픈API. 금융감독원과 제휴 관계가 없습니다. · <a href="${esc(appUrl)}/app/watchlist" style="color:#6b665d">관심 종목 바꾸기</a> · <a href="${esc(unsubscribeUrl)}" style="color:#6b665d">메일 그만 받기</a></p>`);

  const lines = [`관심 종목 ${groups.length}곳에 새 공시 ${items.length}건이 올라왔습니다.`, ''];
  if (bannerText) lines.push(bannerText, '');
  for (const g of groups) {
    lines.push(`■ ${g.corp_name}${g.stock_code ? ` (${g.stock_code})` : ''}`);
    for (const d of g.items) {
      const flags = flagsOf(d);
      lines.push(`  - [${categoryOf(d.category).label}] ${d.title} · ${fmtYmd(d.rcept_dt)}${flags.length ? ` · ${flags.join(', ')}` : ''}`);
      lines.push(`    ${d.url}`);
    }
    lines.push('');
  }
  lines.push(`전체 보기: ${appUrl}/app`, '', '투자 권유나 종목 추천이 아닙니다. 내용은 DART 원문으로 확인해 주세요.', `메일 그만 받기: ${unsubscribeUrl}`);

  return { subject, html, text: lines.join('\n') };
}

export function loginMail(link) {
  return {
    subject: `[${BRAND}] 로그인 링크`,
    html: shell(`
<p style="font-size:20px;font-weight:800;margin:0 0 12px">${BRAND}</p>
<p>아래 버튼을 누르면 로그인됩니다. 링크는 15분 동안, 한 번만 쓸 수 있습니다.</p>
<p style="margin:18px 0"><a href="${esc(link)}" style='${BTN}'>로그인하기</a></p>
<p style='${MUTED}'>요청하신 적이 없다면 이 메일은 무시하셔도 됩니다.</p>`),
    text: `${BRAND} 로그인 링크입니다. 15분 동안, 한 번만 쓸 수 있습니다.\n\n${link}\n\n요청하신 적이 없다면 이 메일은 무시하셔도 됩니다.`,
  };
}

export function paymentApprovedMail({ until, appUrl }) {
  const label = fmtKst(until, { time: false });
  return {
    subject: `[${BRAND}] 구독이 시작되었습니다`,
    html: shell(`
<p style="font-size:20px;font-weight:800;margin:0 0 12px">${BRAND}</p>
<p>입금이 확인되어 구독이 활성화되었습니다. 이용 기간은 <b>${esc(label)}</b>까지입니다.</p>
<p style="margin:18px 0"><a href="${esc(appUrl)}/app" style='${BTN}'>공시 보러 가기</a></p>`),
    text: `입금이 확인되어 구독이 활성화되었습니다. 이용 기간은 ${label}까지입니다.\n\n${appUrl}/app`,
  };
}

export function paymentRequestedMail({ months, amount, bankInfo, appUrl }) {
  const won = `${amount.toLocaleString('ko-KR')}원`;
  const bank = bankInfo ? `입금 계좌: ${bankInfo}` : '입금 계좌는 별도 메일로 안내드리겠습니다.';
  return {
    subject: `[${BRAND}] 구독 신청이 접수되었습니다`,
    html: shell(`
<p style="font-size:20px;font-weight:800;margin:0 0 12px">${BRAND}</p>
<p>${months}개월 구독 신청이 접수되었습니다. 결제 금액은 <b>${esc(won)}</b>입니다.</p>
<p>${esc(bank)}</p>
<p style='${MUTED}'>입금이 확인되면 구독이 시작되고 안내 메일을 보내드립니다. <a href="${esc(appUrl)}/app/billing" style="color:#6b665d">신청 내역 보기</a></p>`),
    text: `${months}개월 구독 신청이 접수되었습니다. 결제 금액은 ${won}입니다.\n${bank}\n입금이 확인되면 구독이 시작됩니다.\n\n${appUrl}/app/billing`,
  };
}

export function adminRequestMail({ email, months, amount, payerName, appUrl }) {
  const won = `${amount.toLocaleString('ko-KR')}원`;
  return {
    subject: `[${BRAND} 관리] 구독 신청: ${email} (${months}개월, ${won})`,
    html: shell(`<p>새 구독 신청이 들어왔습니다.</p><p>${esc(email)} · ${months}개월 · ${esc(won)} · 입금자명 ${esc(payerName)}</p><p><a href="${esc(appUrl)}/admin" style='${BTN}'>관리 화면 열기</a></p>`),
    text: `새 구독 신청: ${email} · ${months}개월 · ${won} · 입금자명 ${payerName}\n${appUrl}/admin`,
  };
}
