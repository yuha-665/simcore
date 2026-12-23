// 🔴 라이브 방송 화면 (v1.42.0) — VN 틀에 끼울 조각과 CSS, 보내는 판의 HTML. 값은 stream.js가 준다. 설계: docs/design-바이오로이드-라이브.md
// 메시지 CSS 규칙은 vn.js와 같다: 한 줄 · 중첩 없음 · 메시지마다 같은 글자. 라이브인 메시지는 틀의 sim-vn-live 클래스로만 가른다.

const esc = (s) => String(s ?? '').replace(/[&<>"'{}`*_~\\[\]|$^]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || `&#${c.charCodeAt(0)};`));   // 마크다운 · CBS 글자까지 — 채팅 글이 메시지의 문법을 안 탄다
const COLORS = 6, REVEAL = 16;
const tone = (w) => { let h = 0; for (const c of String(w ?? '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return h % COLORS; };
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const SIDE = 19, TEXT = 25;   // 전체화면 — 채팅 · 본문 폭(%). 나머지가 방송 화면
const SHOW = 26;

/** 채팅 한 줄 */
function lineHtml(c, cls = '') {
  const paid = c.a > 0;
  return `<div class="sim-cast-ln sim-cast-${paid ? 'g' : c.k === 'me' ? 'me' : `c${tone(c.w)}`}${paid && c.k === 'me' ? ' sim-cast-mine' : ''}${cls}">${paid ? `<em>${esc(money(c.a))}${esc(c.u || '')}</em>` : ''}<b>${esc(c.w)}</b> <span>${esc(c.b)}</span></div>`;
}
/**
 * 채팅 목록. from = 이번 응답에서 새로 온 첫 줄. pages · at(눌러서 읽기의 묶음 수와 지금 자리)이 있으면 새 줄을 묶음마다 나눠 켠다 —
 * 그 묶음 번호를 sim-cast-r-N으로 달아 두고, 어댑터가 글을 넘길 때 켠다. all이면 전부 켜 둔 채로.
 */
function castList(chat, { from = 0, pages = 1, at = 0, all = false } = {}) {
  const list = (chat || []).slice(-SHOW), fresh = list.filter((c) => c.i >= from && !c.n).length;
  let k = 0;
  return list.map((c) => {
    if (c.i < from) return lineHtml(c, ' sim-cast-old');
    if (c.n) return lineHtml(c, ' sim-cast-new sim-cast-on');   // 방금 내가 보낸 말 — 어느 묶음을 보고 있든 바로
    const r = Math.min(pages - 1, Math.floor(k * pages / Math.max(1, fresh))), d = Math.min(REVEAL, ++k);
    return lineHtml(c, ` sim-cast-new sim-cast-r-${r} sim-cast-d-${d}${all || r <= at ? ' sim-cast-on sim-cast-was' : ''}`);
  }).join('');
}

/** VN 틀에 끼울 조각들. view = { live(찍어 둔 머리), chat }, tools = 단추를 달까(마지막 글만), post = 보내기를 받나 */
function castParts(view, { tools = false, post = true, pages = 1, at = 0, all = false } = {}) {
  const v = view.live;
  return {
    stage: `<div class="sim-cast-top"><span class="sim-cast-badge">LIVE</span><b>${esc(v.title)}</b>${v.viewers != null ? `<span class="sim-cast-eye">👁 ${esc(money(v.viewers))}</span>` : ''}</div>`
      + (v.host || v.topic ? `<div class="sim-cast-low">${v.host ? `<b>${esc(v.host)}</b>` : ''}${v.topic ? `<span>${esc(v.topic)}</span>` : ''}</div>` : ''),
    chat: `<div class="sim-cast-chat"><div class="sim-cast-hd"><b>채팅</b>${v.sub ? `<span>${esc(v.sub)}</span>` : ''}</div><div class="sim-cast-list">${castList(view.chat, { from: v.from, pages, at, all })}</div>`
      + (tools ? `<div class="sim-cast-note"></div><div class="sim-cast-ft"><span class="sim-cast-bt sim-hit sim-hitvn-chat">🔄 채팅 더 보기</span>${post ? '<span class="sim-cast-bt sim-cast-go sim-hit sim-hitvn-say">💬 보내기</span>' : ''}</div>` : '') + '</div>',
  };
}

/** 메시지 CSS — vn.vnCss가 라이브를 쓰는 봇에만 붙인다. stagePct · figPct는 VN 설정값 */
function castRules({ stagePct = 60, figPct = 100 } = {}) {
  const A = '.sim-vn-frame.sim-vn-live', F = `${A}.sim-vn-full`, P = `${F}.sim-vn-paged`, big = Math.min(100, figPct) / 100, pct = (x) => `${Math.round(x * big * 10) / 10}%`;
  const LINE = '1px solid rgba(140,170,235,.28)', DARK = 'color-scheme:only dark', BEZEL = 'linear-gradient(160deg,#121212,#242a32 30%,#303c4e 75%,#a9bbdb)';
  const seat = (root) => [
    `${root} .sim-vn-ch{height:${pct(98)};top:auto;bottom:0}`, `${root} .sim-vn-k2 .sim-vn-ch{height:${pct(90)}}`, `${root} .sim-vn-k3 .sim-vn-ch{height:${pct(78)}}`,
    `${root} .sim-vn-ch-c{left:50%}`, `${root} .sim-vn-ch-l{left:29%}`, `${root} .sim-vn-ch-r{left:71%}`, `${root} .sim-vn-k3 .sim-vn-ch-l{left:20%}`, `${root} .sim-vn-k3 .sim-vn-ch-r{left:80%}`,
  ];
  const hues = ['#8fdcd2', '#ffb8d9', '#b9d08a', '#c8b3ff', '#ffcf8f', '#9cc2ff'];
  // 좁은 화면 — 방송 위, 본문 아래. 채팅은 방송 화면 아래쪽에 겹친다
  const narrow = (root) => [
    `${root} .sim-cast-chat{border:0;background:linear-gradient(rgba(5,9,24,0),rgba(5,9,24,.72) 40%);padding-top:26px;text-shadow:0 1px 3px #000}`, `${root} .sim-cast-hd,${root} .sim-cast-low{display:none}`,
    `${root} .sim-cast-list{padding:4px 12px;font-size:13px;max-height:104px;flex:none}`, `${root} .sim-cast-ft{background:none;border:0;padding:6px 10px 10px}`,
  ];
  return [
    `${A} .sim-vn-screen{${DARK};background:#0b1020;color:#f3f6ff}`, `${A} .sim-vn-stage{background:${BEZEL}}`,
    `${A} .sim-vn-layers{top:7px;left:7px;right:7px;bottom:7px;border-radius:8px;overflow:hidden}`, `${A} .sim-vn-place,${A} .sim-vn-swap,${F} .sim-vn-swap,${F} .sim-vn-hide{display:none}`,
    `${A} .sim-vn-fs{left:18px;top:52px}`, `${F} .sim-vn-read{left:18px;top:82px}`, ...seat(A), ...seat(F),
    '.sim-cast-top{position:absolute;z-index:2;top:7px;left:7px;right:7px;display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:8px 8px 0 0;background:linear-gradient(rgba(5,10,24,.88),rgba(5,10,24,0));color:#fff;font-size:14px;line-height:1.4;white-space:nowrap}',
    '.sim-cast-top b{overflow:hidden;text-overflow:ellipsis}', '.sim-cast-badge{flex:none;padding:1px 9px;border-radius:5px;background:#ff4d5e;color:#fff;font-weight:800;letter-spacing:.04em}', '.sim-cast-eye{margin-left:auto;font-variant-numeric:tabular-nums}',
    '.sim-cast-low{position:absolute;z-index:2;left:7px;bottom:28px;display:flex;max-width:86%;color:#fff;font-size:15px;line-height:1.4;white-space:nowrap}', '.sim-cast-low b{flex:none;padding:6px 13px;background:#2458cc}', '.sim-cast-low span{padding:6px 15px;background:rgba(10,21,49,.92);overflow:hidden;text-overflow:ellipsis}',
    `.sim-cast-chat{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;box-sizing:border-box;${DARK};background:linear-gradient(#10234f,#0b1939);border-left:${LINE};color:#f3f6ff}`,
    `.sim-cast-hd{flex:none;display:flex;align-items:baseline;gap:10px;padding:9px 14px;background:#0a1531;border-bottom:${LINE};font-size:14px;line-height:1.5}`, '.sim-cast-hd span{margin-left:auto;color:#a3b6dd;font-size:12.5px;white-space:nowrap}',
    '.sim-cast-list{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;padding:10px 14px;font-size:14px;line-height:1.5;mask-image:linear-gradient(transparent,#000 26px)}', '.sim-cast-ln{flex:none;overflow-wrap:anywhere}', '.sim-cast-ln b{margin-right:3px}', '.sim-cast-old{opacity:.5}',
    ...hues.map((c, i) => `.sim-cast-c${i} b{color:${c}}`), '.sim-cast-me{padding:3px 9px;border-radius:7px;background:rgba(36,88,204,.36)}', '.sim-cast-me b{color:#fff}',
    '.sim-cast-g{padding:6px 11px;border:1px solid #d9ab4c;border-radius:9px;background:linear-gradient(100deg,#7a5310,#a8781f);color:#fff}', '.sim-cast-g b{color:#ffe9b8}', '.sim-cast-g em{float:right;margin-left:8px;font-style:normal;font-weight:800;color:#fff}', '.sim-cast-g span{display:block}',
    '.sim-cast-note{flex:none;padding:0 14px 6px;color:#ffdf9e;font-size:12.5px;line-height:1.45}', '.sim-cast-note:empty{display:none}',
    `.sim-cast-ft{flex:none;display:flex;gap:8px;padding:9px 11px;background:#0a1531;border-top:${LINE}}`, '.sim-cast-bt{flex:1;display:flex;align-items:center;justify-content:center;min-height:34px;padding:2px 6px;border:1px solid rgba(140,170,235,.35);border-radius:8px;background:rgba(255,255,255,.08);color:#f3f6ff;font-size:13px;line-height:1.3;text-align:center;cursor:pointer;user-select:none}', '.sim-cast-go{background:linear-gradient(#5c93ff,#2458cc);border-color:#7fa8ff;color:#fff}', '.sim-cast-busy .sim-hitvn-chat{opacity:.45}',
    // 막 온 글 — 채팅이 차례로 올라온다. 눌러서 읽을 때는 묶음을 넘길 때마다 켜진다
    `.sim-cast-fresh .sim-cast-new{animation:simcast-in .35s ease-out backwards}`, ...Array.from({ length: REVEAL }, (_, i) => `.sim-cast-fresh .sim-cast-d-${i + 1}{animation-delay:${Math.round((i + 1) * 45) / 100}s}`),
    `${P} .sim-cast-new:not(.sim-cast-on){display:none}`, `${P} .sim-cast-new{animation:simcast-in .35s ease-out backwards}`, `${P} .sim-cast-new.sim-cast-was{animation:none}`, '@keyframes simcast-in{from{opacity:0;max-height:0;margin-top:-6px;padding-top:0;padding-bottom:0;border-width:0;overflow:hidden;transform:translateY(10px)}to{opacity:1;max-height:150px}}'   /* 올라오기 전에는 자리도 안 차지한다 */,
    // 메시지 안 — 위에 방송 · 채팅, 아래에 본문
    `@supports (animation-timeline: --x) {${A}:not(.sim-vn-full) .sim-vn-screen{display:grid;grid-template-columns:minmax(0,62fr) minmax(0,38fr);grid-template-rows:${stagePct}% minmax(0,1fr)}${A}:not(.sim-vn-full) .sim-vn-stage{grid-area:1/1;margin:6px;border-radius:12px}${A}:not(.sim-vn-full) .sim-cast-chat{grid-area:1/2}${A}:not(.sim-vn-full) .sim-vn-box{grid-area:2/1/3/3}}`,
    // 전체화면 — 방송 · 본문 · 채팅 세 칸. 배치(오른쪽 · 가운데)와 무관하다: 어댑터가 라이브 틀에는 sim-vn-center를 안 단다
    `${F} .sim-status,${F} .sim-vn-stage::after{display:none}`, `${F} .sim-vn-stage{top:12px;left:12px;bottom:12px;right:calc(${SIDE + TEXT}% + 12px);border-radius:14px}`, `${P} .sim-vn-stage{background:${BEZEL}}`,
    `${F} .sim-cast-chat{position:absolute;z-index:1;top:0;right:0;bottom:0;width:${SIDE}%}`,
    `${F} .sim-vn-box,${P} .sim-vn-box{top:0;right:${SIDE}%;width:${TEXT}%;background:#0a0e1a;backdrop-filter:none}`, `${F} .sim-vn-btns{right:${SIDE}%;width:${TEXT}%}`, `${F} .sim-vn-stage{overflow:visible}`, `${P} .sim-vn-pgbar{left:calc(100% + 12px);right:auto;width:calc((100% + 24px) * ${TEXT} / ${100 - SIDE - TEXT});box-sizing:border-box;justify-content:flex-end}`,   // 쪽 번호는 무대에 딸린 칸이라, 옆 본문 기둥 밑으로 내보낸다
    // 눌러서 읽기 — 기둥이 기니 읽은 글을 흐리게 남기고, 지금 글은 맨 아래에
    `${P} .sim-vn-box{display:flex;flex-direction:column}`, `${P} .sim-vn-pg{flex:none}`, `${P} .sim-vn-pg:first-of-type,${P} .sim-vn-top+.sim-vn-pg{margin-top:auto}`, `${P} .sim-vn-pg:has(~.sim-vn-at){display:block;opacity:.45}`,
    '@media (max-width:760px){'
      + `${A}:not(.sim-vn-full) .sim-vn-screen{grid-template-columns:minmax(0,1fr)}${A}:not(.sim-vn-full) .sim-cast-chat{grid-area:1/1;align-self:end;z-index:2;margin:0 13px 13px}${A}:not(.sim-vn-full) .sim-vn-box{grid-area:2/1/3/2}`
      + `${F} .sim-vn-stage{right:12px;bottom:calc(45% + 6px)}${F} .sim-cast-chat{top:auto;right:19px;left:19px;bottom:calc(45% + 13px);width:auto}${F} .sim-vn-box,${P} .sim-vn-box{top:55%;right:0;width:100%}${F} .sim-vn-btns{right:0;width:100%}${P} .sim-vn-pgbar{top:calc(100% + 10px);bottom:auto;left:auto;right:-12px;width:auto}${P} .sim-vn-box{padding-top:46px;scroll-padding:46px 0 14px}`
      + narrow(A).join('') + '}',
    '@media (prefers-reduced-motion:reduce){.sim-cast-new{animation:none!important}}',
  ];
}

// ── 보내는 판 ────────────────────────────────────────────────
// 게임 패널 한 장(gameKind 'stream') 또는 태블릿 앱(panel: 'stream'). 색은 태블릿이면 --sct-*를, 아니면 제 값을 쓴다.

const PANEL_CSS = `
#sc-game .scair{--l:var(--sct-line,#2c4988);--ac:var(--sct-accent,#9cc2ff);--dm:var(--sct-dim,#a3b6dd);flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px;color:var(--sct-ink,#f3f6ff);font-size:15px;line-height:1.55}
#sc-game .sct-view:has(.scair){display:flex;flex-direction:column;overflow:auto}#sc-game .sct-view:has(.scair)>*{flex:none}#sc-game .sct-view>[data-sct-mount="stream"]{flex:1 0 auto;min-height:min(300px,55vh);display:flex}#sc-game .sct-view:has(.scair-idle)>[data-sct-mount="stream"]{flex:none;min-height:0}#sc-game .scair-idle :is(.scair-log,.scair-hd){display:none}#sc-game .sct-view>[data-sct-mount="stream"]:not(:last-child){margin-bottom:12px}#sc-game .scg-card .scair{height:min(620px,72vh)}
#sc-game .scair-hd{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}#sc-game .scair-hd i{flex:none;padding:0 9px;border-radius:5px;background:#ff4d5e;color:#fff;font-style:normal;font-weight:800;font-size:13px}#sc-game .scair-hd i.scair-off{background:#39455f;color:#c9d4ea}#sc-game .scair-hd b{color:var(--ac)}#sc-game .scair-hd span{color:var(--dm);font-size:13.5px}
#sc-game .scair-log{flex:1;min-height:120px;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:6px;padding:12px 14px;border:1px solid var(--l);border-radius:10px;background:var(--sct-board,#0a1531)}#sc-game .scair-log>:first-child{margin-top:auto}
#sc-game .scair .sim-cast-ln{flex:none;overflow-wrap:anywhere}#sc-game .scair .sim-cast-ln b{margin-right:3px;color:var(--ac)}#sc-game .scair .sim-cast-me{padding:3px 9px;border-radius:7px;background:rgba(36,88,204,.36)}#sc-game .scair .sim-cast-me b{color:#fff}
#sc-game .scair .sim-cast-g{padding:6px 11px;border:1px solid #d9ab4c;border-radius:9px;background:linear-gradient(100deg,#7a5310,#a8781f);color:#fff}#sc-game .scair .sim-cast-g b{color:#ffe9b8}#sc-game .scair .sim-cast-g em{float:right;margin-left:8px;font-style:normal;font-weight:800}#sc-game .scair .sim-cast-g span{display:block}
#sc-game .scair-hint{margin:auto;color:var(--dm);text-align:center}#sc-game .scair-amt{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--dm);font-size:13.5px}
#sc-game .scair button{font:inherit;font-size:14px;color:inherit;cursor:pointer;padding:7px 14px;border:1px solid var(--l);border-radius:9px;background:rgba(255,255,255,.07)}#sc-game .scair button[aria-pressed=true]{border-color:#d9ab4c;background:#a8781f;color:#fff;font-weight:700}#sc-game .scair button:disabled{opacity:.42;cursor:default}#sc-game .scair button:focus-visible,#sc-game .scair input:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
#sc-game .scair-ft{display:flex;gap:9px}#sc-game .scair input{min-width:0;box-sizing:border-box;padding:9px 13px;border:1px solid var(--l);border-radius:9px;background:#0a1531;color:inherit;font:inherit;font-size:16px}#sc-game .scair-ft input[data-scair=body]{flex:1}#sc-game .scair-ft input[data-scair=name]{width:132px;flex:none}#sc-game .scair button.scair-go{flex:none;border-color:#7fa8ff;background:linear-gradient(#5c93ff,#2458cc);color:#fff;font-weight:700}
@media (max-width:640px){#sc-game .scair-ft{flex-wrap:wrap}#sc-game .scair-ft input[data-scair=name]{width:100%}}
`.trim();

/** view = stream.panelView 결과, ui = { body, name, amount, busy, note } */
function renderPanelHtml(view, ui = {}) {
  const v = view, on = v.can.ok, g = v.give, dis = on && !ui.busy ? '' : ' disabled';
  const log = v.chat.map((c) => lineHtml(c)).join('') || `<p class="scair-hint">${v.live ? '방송을 막 켰다. 먼저 보낸 말도 다음 응답에서 읽는다' : '지금은 방송이 꺼져 있다'}</p>`;
  const amt = on && g ? `<div class="scair-amt"><span>후원</span>${v.talk ? `<button type="button" data-scair-amt="0" aria-pressed="${!ui.amount}">안 함</button>` : ''}${g.amounts.map((a) => `<button type="button" data-scair-amt="${esc(a.n)}" aria-pressed="${ui.amount === a.n}"${a.ok ? '' : ' disabled'}>${esc(money(a.n))}${esc(g.unit)}</button>`).join('')}<span>가진 돈 ${esc(money(g.have))}${esc(g.unit)}</span></div>` : '';
  return `<div class="scair${v.live || v.chat.length ? '' : ' scair-idle'}"><div class="scair-hd"><i${v.live ? '' : ' class="scair-off"'}>${v.live ? 'LIVE' : '꺼짐'}</i>${v.live ? `<b>${esc(v.title)}</b><span>${[v.host && `진행 ${esc(v.host)}`, v.viewers != null && `시청자 ${esc(money(v.viewers))}명`, v.sub && esc(v.sub)].filter(Boolean).join(' · ')}</span>` : ''}</div>`
    + `<div class="scair-log" role="log">${log}</div>${ui.note ? `<div class="scair-amt" role="status">${esc(ui.note)}</div>` : ''}${amt}`
    + (on ? `<div class="scair-ft">${v.as === 'viewer' ? `<input data-scair="name" type="text" maxlength="${v.whoMax}" aria-label="닉네임" placeholder="닉네임" value="${esc(ui.name ?? v.me)}">` : ''}<input data-scair="body" type="text" maxlength="${v.max}" aria-label="${v.as === 'viewer' ? '채팅' : `${esc(v.me)}의 채팅`}" placeholder="${v.as === 'viewer' ? '채팅 쓰기' : `${esc(v.me)} 이름으로 쓰기`}" enterkeyhint="send" value="${esc(ui.body || '')}">`
      + `<button type="button" class="scair-go" data-scair-send="1"${dis}>${ui.amount ? `${esc(money(ui.amount))}${esc(g?.unit || '')} 후원` : '보내기'}</button></div><div class="scair-amt">보낸 말은 채팅에 바로 뜨고, 다음 응답에서 읽는다${v.waiting ? ` (기다리는 말 ${esc(v.waiting)})` : ''}<button type="button" data-scair-more="1"${ui.busy || !v.from ? ' disabled' : ''}>${ui.busy ? '채팅 받는 중…' : '🔄 채팅 더 보기'}</button></div>`
      : `<div class="scair-amt">${esc(v.can.why)}</div>`) + '</div>';
}

module.exports = { castList, castParts, castRules, PANEL_CSS, renderPanelHtml };
