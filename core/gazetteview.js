// 📰 주간 신문 — 그림 (v1.74.0). 규칙은 gazette.js. 태블릿 앱(party.tabs의 panel: 'gazette') 안에 신문 한 장을 편다.
//
//   · 종이는 늘 밝은 종이다(color-scheme:only light) — 자동 다크 모드가 뒤집지 않게. 색은 먹 하나에 붉은 잉크와 푸른 잉크뿐이라 이모지도 흑백으로 찍는다.
//   · 새 호를 처음 펼 때만 빙글 돌며 날아든다. 다시 그려도 이어지게 지난 만큼을 --gz-t로 뺀다. 움직임 줄이기를 켠 사람에게는 안 돈다.
//   · 칸 나눔은 종이의 너비로 정한다(@container) — 태블릿 폭과 화면 폭이 다르다.
//   · 사진은 카드의 배경 그림을 흑백 망점으로. 어댑터가 주소를 찾아 data-gz-pic 자리에 끼운다. 못 찾으면 사진 칸째 접힌다.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SPIN = 1100;   // 날아드는 시간(ms)
const SERIF = '"Noto Serif KR","Nanum Myeongjo","나눔명조","KoPubWorldBatang_Pro","Batang","바탕",serif';

const PANEL_CSS = [
  '.gz{container-type:inline-size;max-width:1180px;margin:0 auto 18px}',
  '.gz-nav{display:flex;align-items:center;justify-content:center;gap:14px;margin:0 0 12px;color:var(--sct-dim,#9fb0d4)}', '.gz-nav b{min-width:9em;text-align:center;color:var(--sct-ink,#dfe8ff)}', '#sc-game .sct .gz-nav button{padding:6px 14px;border-radius:14px;background:var(--sct-chip,#24314f);color:var(--sct-ink,#eef2fa);font-size:14px}', '#sc-game .sct .gz-nav button[disabled]{opacity:.35;cursor:default}',
  '.gz-none{padding:46px 14px;text-align:center;color:var(--sct-dim,#9fb0d4);line-height:1.8}', '.gz-none b{display:block;font-size:30px}',
  // 종이
  `.gz-p{color-scheme:only light;position:relative;box-sizing:border-box;padding:26px 34px 22px;background:#e9e2d0 radial-gradient(120% 90% at 50% 40%,rgba(255,252,240,.65),rgba(255,252,240,0) 60%,rgba(120,96,50,.16));box-shadow:0 1px 0 #fff8e6 inset,0 14px 38px rgba(0,0,0,.5);color:#221e18;font:400 15.5px/1.72 ${SERIF};word-break:keep-all;overflow-wrap:anywhere;text-align:left}`,
  '.gz-p::after{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(80,62,30,.035) 0 1px,transparent 1px 3px),linear-gradient(90deg,transparent 49.8%,rgba(90,70,35,.13) 50%,transparent 50.3%)}',   // 종이 결과 가운데 접은 자리
  '.gz-p h2,.gz-p h3,.gz-p h4,.gz-p p{margin:0;color:inherit;font-family:inherit}', '.gz-p i.gz-e{font-style:normal;filter:grayscale(1) brightness(.72) contrast(1.35)}',
  // 제호
  '.gz-top{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:20px;padding-bottom:10px}', '.gz-ear{padding:7px 10px;border:1px solid #221e18;outline:1px solid #221e18;outline-offset:2px;font-size:12.5px;line-height:1.5;text-align:center;justify-self:start;max-width:190px}', '.gz-ear+h2+.gz-ear{justify-self:end}', '.gz-ear:empty{visibility:hidden}',
  '.gz-top h2{font-size:clamp(34px,7.2cqw,70px);font-weight:900;line-height:1.05;letter-spacing:.06em;text-align:center;text-indent:.06em;white-space:nowrap}',
  '.gz-line{display:flex;justify-content:space-between;gap:12px;padding:5px 2px;border-top:3px double #221e18;border-bottom:1px solid #221e18;font-size:13px;font-weight:700}', '.gz-line span:nth-child(2){flex:1;text-align:center}',
  // 1면
  '.gz-main{display:grid;grid-template-columns:minmax(0,2.35fr) minmax(0,1fr);gap:0 26px;padding-top:16px}', '.gz-side{display:flex;flex-direction:column;gap:16px;padding-left:25px;border-left:1px solid #8b8069}',
  '.gz-lead h3{font-size:clamp(25px,4.1cqw,42px);font-weight:900;line-height:1.22;letter-spacing:-.01em}', '.gz-sub{margin:9px 0 0!important;padding-left:11px;border-left:4px solid #a3271b;font-size:17px;font-weight:700;line-height:1.45}', '.gz-lead .gz-txt{margin-top:14px;column-count:2;column-gap:24px;column-rule:1px solid #b3a88f}',
  '.gz-txt p{text-align:justify}', '.gz-txt p+p{text-indent:1em}', '.gz-lead .gz-txt p:first-child::first-letter{float:left;padding:5px 7px 0 0;font-size:3.25em;font-weight:900;line-height:.78;color:#a3271b}',
  '.gz-pic{margin:14px 0 0}', '.gz-pic:not(.gz-on){display:none}', '.gz-pic div{position:relative;aspect-ratio:2.15;overflow:hidden;border:1px solid #221e18;background:#8f8878}', '.gz-pic img{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 58%;filter:grayscale(1) contrast(1.32) brightness(1.06)}',
  '.gz-pic div::after{content:"";position:absolute;inset:0;background:radial-gradient(circle,rgba(20,16,10,.5) .7px,transparent 1.15px) 0 0/3.4px 3.4px,linear-gradient(rgba(233,226,208,.2),rgba(233,226,208,.2));mix-blend-mode:multiply}', '.gz-pic figcaption{padding:5px 1px 0;font-size:13px;line-height:1.4;color:#4a4233}', '.gz-pic figcaption::before{content:"▲ ";font-size:.8em}',
  // 표
  '.gz-bd h4{padding:3px 0;background:#221e18;color:#efe8d6;font-size:14px;letter-spacing:.12em;text-align:center}', '.gz-r{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:baseline;gap:9px;padding:5px 2px;border-bottom:1px dotted #8b8069;font-size:14.5px;line-height:1.4}', '.gz-r b{font-weight:700;font-variant-numeric:tabular-nums}', '.gz-r small{min-width:2.6em;text-align:right;font-size:12.5px;font-weight:700;color:#5e5443}', '.gz-up{color:#a3271b!important}', '.gz-down{color:#23488c!important}',
  '.gz-r.gz-t{grid-template-columns:auto minmax(0,1fr)}', '.gz-r.gz-t b{text-align:right}', '.gz-r.gz-w{grid-template-columns:minmax(0,1fr);gap:0}', '.gz-r.gz-w b{font-weight:400}', '.gz-r.gz-w span{font-size:12.5px;font-weight:700;color:#5e5443}',   // 값이 긴 줄(이번 주 일정)은 두 줄로
  '.gz-st{display:flex;border-bottom:1px solid #8b8069}', '.gz-st div{flex:1;min-width:0;padding:6px 1px;text-align:center;line-height:1.3;border-left:1px dotted #8b8069}', '.gz-st div:first-child{border-left:0}', '.gz-st span,.gz-st small{display:block;font-size:12px}', '.gz-st b{display:block;font-size:19px}', '.gz-st small{font-weight:700;font-variant-numeric:tabular-nums}',
  // 아래 단
  '.gz-h{display:flex;align-items:center;gap:12px;margin:20px 0 10px;font-size:15px;font-weight:900;letter-spacing:.2em}', '.gz-h::before,.gz-h::after{content:"";flex:1;border-top:3px double #221e18}',
  '.gz-bf{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:0 22px}', '.gz-bf article+article{padding-left:21px;border-left:1px solid #b3a88f}', '.gz-bf h4,.gz-c h4{margin-bottom:5px;font-size:18px;font-weight:900;line-height:1.35}', '.gz-bf p,.gz-c p{font-size:14.8px;line-height:1.68;text-align:justify}',
  '.gz-low{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:18px 22px;margin-top:20px;padding-top:16px;border-top:1px solid #221e18}', '.gz-c em{display:inline-block;margin-bottom:6px;padding:1px 9px;border:1px solid #221e18;font-size:12.5px;font-style:normal;font-weight:700;letter-spacing:.08em}',
  '.gz-ads{display:flex;flex-direction:column;gap:9px}', '.gz-ad{padding:9px 12px;border:2px solid #221e18;outline:1px solid #221e18;outline-offset:-5px;font-size:14px;font-weight:700;line-height:1.5;text-align:center}', '.gz-ad:nth-child(even){border-style:dashed;outline:0}',
  '.gz-foot{margin-top:18px!important;padding-top:7px;border-top:1px solid #221e18;font-size:12.5px;text-align:center;color:#5e5443!important}',
  // 원고를 기다리는 자리
  '.gz-wait{display:grid;place-items:center;align-content:center;gap:12px;min-height:290px;padding:20px;border:1px dashed #8b8069;text-align:center;font-weight:700}', '.gz-wait small{font-weight:400;color:#5e5443}', '#sc-game .sct .gz-wait button{padding:9px 20px;border-radius:3px;background:#221e18;color:#efe8d6;font-size:15px;font-weight:700}', '#sc-game .sct .gz-wait button[disabled]{opacity:.55;cursor:default}', '.gz-busy::before{content:"";width:34px;height:34px;border:4px solid #b3a88f;border-top-color:#a3271b;border-radius:50%;animation:gz-roll 1s linear infinite}',
  `.gz-in .gz-p{animation:gz-spin ${SPIN}ms cubic-bezier(.2,.75,.3,1) var(--gz-t,0ms) both}`, '@keyframes gz-spin{from{opacity:0;transform:scale(.06) rotate(-900deg)}35%{opacity:1}to{transform:none}}', '@keyframes gz-roll{to{transform:rotate(360deg)}}',
  '@container (max-width:820px){.gz-p{padding:20px 18px 16px}.gz-main{grid-template-columns:minmax(0,1fr);gap:18px 0}.gz-side{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));padding:14px 0 0;border-left:0;border-top:1px solid #8b8069}}',
  '@container (max-width:560px){.gz-top{grid-template-columns:minmax(0,1fr)}.gz-ear{display:none}.gz-lead .gz-txt{column-count:1}.gz-bf{grid-template-columns:minmax(0,1fr);gap:14px}.gz-bf article+article{padding:14px 0 0;border-left:0;border-top:1px solid #b3a88f}.gz-line{font-size:12px}.gz-top h2{font-size:12cqw}.gz-pic div{aspect-ratio:1.6}.gz-nav{gap:8px}.gz-nav b{min-width:0;font-size:13px}}',
  '@media (prefers-reduced-motion:reduce){.gz-in .gz-p,.gz-busy::before{animation:none}}',
].map((r) => r.replace(/(^|[{}])([^{}@]*?)(?=\{)/g, (m, lead, sel) => (/^\s*(from|to|\d+%)/.test(sel) || !sel.includes('.gz') || sel.includes('#sc-game') ? m : lead + sel.split(',').map((x) => `#sc-game ${x.trim()}`).join(',')))).join('\n');   // 선택자에만 앞머리를 붙인다 — 값 속의 쉼표(rgba)는 안 건드린다

/** 글 속 이모지는 흑백으로 */
const ink = (s) => esc(s).replace(/(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)+/gu, (m) => (/^[▲▼↑↓©®™]+$/.test(m) ? m : `<i class="gz-e">${m}</i>`));
const paras = (b) => String(b || '').split('\n').filter((x) => x.trim()).map((x) => `<p>${ink(x)}</p>`).join('');
function boardHtml(b) {
  const head = b.t ? `<h4>${ink(b.t)}</h4>` : '';
  if (b.s) return `<div class="gz-bd">${head}<div class="gz-st">${b.r.map(([l, v, n]) => `<div><span>${ink(l)}</span><b>${ink(v)}</b>${n ? `<small>${ink(n)}</small>` : ''}</div>`).join('')}</div></div>`;
  return `<div class="gz-bd">${head}${b.r.map(([l, v, n, tone]) => { const wide = !n && (l.length + v.length > 24); return `<div class="gz-r${wide ? ' gz-w' : n ? '' : ' gz-t'}"><span>${ink(l)}</span>${v ? `<b>${ink(v)}</b>` : ''}${n ? `<small${tone ? ` class="gz-${tone}"` : ''}>${ink(n)}</small>` : ''}</div>`; }).join('')}</div>`;
}

/**
 * 신문 한 장. v = gazette.gazetteView, ui = { busy: 원고를 받는 중, note: 한 줄 알림, spin: 펼친 지 몇 ms(안 돌면 null), can: 원고를 부를 수 있나 }
 */
function paperHtml(v, ui = {}) {
  const it = v?.issue;
  if (!it) return `<div class="gz"><div class="gz-none"><b>📰</b>${v?.on ? `아직 나온 신문이 없어요.${v.day ? `<br>첫 호는 다음 ${esc(v.day.length === 1 ? `${v.day}요일` : v.day)} 아침에 와요.` : ''}` : '신문을 받아 보고 있지 않아요.'}</div></div>`;
  const nav = v.prev != null || v.next != null ? `<div class="gz-nav"><button type="button" data-gz-no="${v.prev ?? ''}"${v.prev == null ? ' disabled' : ''}>‹ 지난 호</button><b>${esc(it.no)}호</b><button type="button" data-gz-no="${v.next ?? ''}"${v.next == null ? ' disabled' : ''}>다음 호 ›</button></div>` : '';
  const pic = it.photo ? `<figure class="gz-pic" data-gz-pic="${esc(it.photo.i)}"><div><img alt="${esc(it.photo.c || it.photo.n)}"></div><figcaption>${ink(it.photo.c || it.photo.n)}</figcaption></figure>` : '';
  const lead = it.lead ? `<h3>${ink(it.lead.t)}</h3>${it.lead.s ? `<p class="gz-sub">${ink(it.lead.s)}</p>` : ''}${pic}<div class="gz-txt">${paras(it.lead.b)}</div>`
    : it.wait ? `<div class="gz-wait${ui.busy ? ' gz-busy' : ''}">${ui.busy ? '편집국이 원고를 넘기는 중이에요' : '아직 원고가 안 들어왔어요'}<small>${esc(ui.note || (ui.busy ? '십여 초쯤 걸려요' : '표는 먼저 찍혀 나왔어요'))}</small>${ui.can === false ? '' : `<button type="button" data-gz-get="1"${ui.busy ? ' disabled' : ''}>📰 지금 받아 보기</button>`}</div>` : '<div class="gz-wait">이번 호는 표만 찍혀 나왔어요</div>';
  const briefs = it.briefs?.length ? `<div class="gz-h">짧은 소식</div><div class="gz-bf" style="--n:${it.briefs.length}">${it.briefs.map((b) => `<article>${b.t ? `<h4>${ink(b.t)}</h4>` : ''}${paras(b.b)}</article>`).join('')}</div>` : '';
  const low = it.cols?.length || it.ads?.length ? `<div class="gz-low">${(it.cols || []).map((c) => `<article class="gz-c"><em>${ink(c.k)}</em>${c.t ? `<h4>${ink(c.t)}</h4>` : ''}${paras(c.b)}</article>`).join('')}${it.ads?.length ? `<div class="gz-ads">${it.ads.map((a) => `<div class="gz-ad">${ink(a)}</div>`).join('')}</div>` : ''}</div>` : '';
  const spin = ui.spin != null && ui.spin < SPIN;
  return `<div class="gz${spin ? ' gz-in' : ''}"${spin ? ` style="--gz-t:-${Math.max(0, Math.round(ui.spin))}ms"` : ''}>${nav}<div class="gz-p"><header class="gz-top"><div class="gz-ear">${ink(v.motto)}</div><h2>${esc(v.name)}</h2><div class="gz-ear">${v.day ? `주간 · ${esc(v.day.length === 1 ? `${v.day}요일` : v.day)} 발행` : '주간'}</div></header>`
    + `<div class="gz-line"><span>제 ${esc(it.no)} 호</span><span>${esc(it.date)}</span><span>${esc(v.by)}</span></div>`
    + `<div class="gz-main"><section class="gz-lead">${lead}</section>${it.boards?.length ? `<aside class="gz-side">${it.boards.map(boardHtml).join('')}</aside>` : ''}</div>${briefs}${low}</div></div>`;
}

module.exports = { PANEL_CSS, SPIN, paperHtml };
