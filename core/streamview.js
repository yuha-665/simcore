// 🔴 라이브 방송 화면 (v1.42.0) — VN 틀에 끼울 조각과 CSS, 보내는 판의 HTML. 값은 stream.js가 준다. 설계: docs/design-바이오로이드-라이브.md
// 메시지 CSS 규칙은 vn.js와 같다: 한 줄 · 중첩 없음 · 메시지마다 같은 글자. 라이브인 메시지는 틀의 sim-vn-live 클래스로만 가른다.

const esc = (s) => String(s ?? '').replace(/[&<>"'{}`*_~\\[\]|$^]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || `&#${c.charCodeAt(0)};`));   // 마크다운 · CBS 글자까지 — 채팅 글이 메시지의 문법을 안 탄다
const fxMod = require('./castfx');   // 후원 연출 (v1.62.0, stream.fx)
const COLORS = 6;
const tone = (w) => { let h = 0; for (const c of String(w ?? '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return h % COLORS; };
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const TEXT = 25;      // 전체화면 — 본문 폭(%). 나머지가 방송 화면이고, 채팅은 그 위에 자막으로 뜬다 (v1.45.0)
const SHOW = 26, STEPS = 24, STACK = 6;   // 싣는 줄 · 스크롤 자리의 눈금 수 · 한 번에 올라오는 줄의 순번 상한
const DRIP = 2000, WAITS = 32;            // [채팅 갱신]으로 받은 줄 사이(ms) · 기다림 눈금(초)

/** 채팅 한 줄. cap = 화면에 뜨는 자막 꼴(접히는 껍데기 둘). fx = 연출 설정 — 이름 앞 구슬과 후원 단계의 색 (v1.62.0) */
function lineHtml(c, cls = '', cap = false, fx = null) {
  if (fx && c.a > 0) cls = ` cfx-g${fxMod.kindOf(fx, c.a)}${cls}`;
  const paid = c.a > 0, body = `${fx && cap && fx.chat !== 'plain' ? `<i class="cfx-av">${esc([...String(c.w ?? '')][0] || '?')}</i>` : ''}${paid ? `<em>${esc(money(c.a))}${esc(c.u || '')}</em>` : ''}<b>${esc(c.w)}</b> <span>${esc(c.b)}</span>`;
  return `<div class="sim-cast-ln sim-cast-${paid ? 'g' : c.k === 'me' ? 'me' : `c${tone(c.w)}`}${paid && c.k === 'me' ? ' sim-cast-mine' : ''}${cls}">${cap ? `<div class="sim-cast-in"><div class="sim-cast-tx">${body}</div></div>` : body}</div>`;
}
/**
 * 화면에 뜨는 채팅 (v1.45.0 — 자막). 줄마다 켜는 스위치(--simcast)가 하나씩 있고, 켜지면 아래에서 밀고 올라온다. 무엇이 켜는지는 줄마다 다르다:
 *   지난 줄(from 앞) · 방금 내가 보낸 말(n)  늘 켜져 있다
 *   이번 응답의 줄   눌러서 읽기면 묶음(sim-cast-r-N, 어댑터가 넘길 때 켠다), 스크롤로 읽기면 스크롤 자리(sim-cast-p-N, CSS가 켠다)
 *   갱신으로 받은 줄(more 뒤)  시간 — drip = { from, t } 이면 그때부터 2초에 하나씩(sim-cast-q-N = 앞으로 N초), 없으면 다 켜 둔 채로
 * fresh = 막 온 글(첫 줄도 올라오며 뜬다). just = 방금 보낸 줄의 번호.
 * placed는 줄마다 [줄, 스위치 클래스, 이번 응답의 자리 { r, d }] — 후원 연출이 그 줄과 같은 클래스를 단다 (v1.62.0). castList는 그것을 HTML로.
 */
function placed(chat, { from = 0, more = null, pages = 1, at = 0, fresh = false, drip = null, just = null, now = Date.now() } = {}) {
  const list = (chat || []).slice(-SHOW), extra = (c) => more != null && c.i >= more;
  const mine = list.filter((c) => c.i >= from && !c.n && !extra(c)).length, wait = (ms) => ` sim-cast-q-${Math.min(WAITS - 1, Math.floor(ms / 1000))}`;
  let k = 0, page = -1, nth = 0;
  return list.map((c) => {
    if (c.i < from) return [c, ' sim-cast-old'];
    if (c.n) return [c, c.i === just ? wait(0) : ''];
    if (extra(c)) { const due = drip && c.i >= drip.from ? (c.i - drip.from) * DRIP + 150 - (now - drip.t) : 0; return [c, due > 0 ? wait(due) : '']; }
    const r = Math.min(pages - 1, Math.floor(k * pages / mine)), p = Math.round(k * STEPS / mine);
    if (r !== page) { page = r; nth = 0; }
    k++;
    return [c, sw(r, p, Math.min(STACK - 1, nth++), at, fresh), { r, d: Math.min(STACK - 1, nth - 1) }];
  });
}
/** 스위치 클래스 — 묶음 r · 스크롤 눈금 p · 그 묶음의 몇째 d */
const sw = (r, p, d, at, fresh) => ` sim-cast-new sim-cast-r-${r} sim-cast-p-${p} sim-cast-d-${d}${r <= at ? ' sim-cast-on' : ''}${fresh ? ' sim-cast-hi' : ''}`;
/**
 * 줄 서기 (v1.65.0) — 채팅 안에서는 문지기(어댑터)가 없어 같은 쪽에 걸린 것이 한꺼번에 떴다: 명절 아침의 일력 위에 업적이, 월요일이면 영수증 위에 일력이.
 * 앞의 것이 끝날 때까지 안쪽을 안 세운다 — 세워지는 순간부터 제 움직임이 시작된다. 전체화면은 어댑터가 하나씩 켜 주니 안 기다린다.
 */
const lateOf = (shows, e, done) => shows.filter((x) => x.r === e.r && x.n < e.n && !done?.has(x.n)).reduce((a, x) => a + x.ms, 0);
const lateBox = (html, ms) => (ms ? `<div class="cfx-late" style="animation-duration:${ms}ms"><div class="cfx-turn">${html}</div></div>` : html);
const lateRules = () => ['.cfx-late{--simlate:1;animation:simcast-late 5s step-end backwards}', '@keyframes simcast-late{from{--simlate:0}}', '.cfx-turn{display:none}', '@container style(--simlate:1){.cfx-late>.cfx-turn{display:block}}', '.sim-vn-full .cfx-late{animation:none}'];
function castList(chat, o = {}) {
  const html = placed(chat, o).map(([c, cls]) => lineHtml(c, cls, true, o.fx)).join('');
  return o.fx && o.fx.chat !== 'plain' ? `<div class="sim-cast-roll">${html}</div>` : html;   // 한 겹 더 — 위로 넘친 줄이 통째로 옅어지게 상자를 뒤집는다(castfx)
}

/**
 * 후원 연출의 조각 (v1.62.0) → { pins, goal, html, shows }. shows = 어댑터가 전체화면에서 차례로 재생할 것 [{ n, k, ms, lock, snd, own, d, big }].
 * play = 마지막 라이브 글인가(연출은 거기에만), done = 이미 보여 준 번호들, playing = 지금 나오는 중인 번호, scene(r) = r번 묶음의 무대 { people, html, bg }.
 */
function castShows(view, fx, { pages, at, fresh, scene, sounds = [] }) {
  const v = view.live, list = placed(view.chat, { from: v.from, more: moreOf(v), pages, at, fresh, drip: view.drip }), gift = new Map((view.show?.gifts || []).map((g) => [g.i, g]));
  const mine = list.filter(([c, , pos]) => pos && c.a > 0), endAt = Math.max(0, pages - 1), last = sw(endAt, STEPS - 1, 0, at, false);
  const kind = (c) => gift.get(c.i)?.k || fxMod.kindOf(fx, c.a), PIN = { m: 1, l: 1, x: 1 };
  const pins = [...mine.filter(([c]) => PIN[kind(c)]).reverse().map(([c, cls]) => fxMod.pinHtml({ i: c.i, w: c.w, a: c.a, u: c.u, k: kind(c), left: 1 }, cls)), ...(v.pins || []).map((p) => fxMod.pinHtml(p))].slice(0, 4).join('');
  const goal = v.goal ? fxMod.goalHtml({ was: v.goal.have, ...v.goal }, mine.length ? mine[mine.length - 1][1] : '') : '';
  if (!view.play) return { pins, goal, html: '', shows: null };
  const donors = [...(view.show?.gifts || []).reduce((m, g) => m.set(g.w, (m.get(g.w) || 0) + g.a), new Map())].sort((a, b) => b[1] - a[1]);
  const all = [
    ...(v.no === 1 && fx.open ? [{ k: 'open', title: v.title, r: 0, d: 0, cls: sw(0, 0, 0, at, false) }] : []),
    ...mine.map(([c, cls, pos]) => ({ i: c.i, k: kind(c), w: c.w, a: c.a, u: c.u, b: c.b, big: fx.big === 'both' ? gift.get(c.i)?.b || 'tear' : fx.big, cls, ...pos })),
    ...(v.goal?.hit ? [{ k: fx.goal?.end || 'film', label: v.goal.label, title: v.title, host: v.host, with: v.with, viewers: v.viewers, donors, u: v.goal.unit, r: endAt, d: 0, cls: last }] : []),
  ].map((e, n) => {
    const s = scene(e.r);
    if (e.k === 'x' && !s.people.some((p) => p.eye)) e.k = 'l';   // 눈 자리를 모른다 — 띠로
    return { ...e, n, s };
  });
  const shows = all.map((e) => ({ n: e.n, k: e.k, r: e.r, d: e.d, ms: fxMod.MS[e.k], lock: fxMod.LOCK[e.k] || 0, snd: e.k === 'x' ? e.big : e.k === 'ribbon' ? 'goal' : e.k, own: { x: 'x', ribbon: 'goal', film: 'goal' }[e.k] || e.k }));
  const html = all.filter((e) => !view.done?.has(e.n)).map((e) => `<div class="cfx-w cfx-k-${e.k} cfx-w-${e.n}${e.cls}${view.playing === e.n ? ' sim-cast-play' : ''}"><i class="cfx-cue cfx-cue-${e.n}"></i>${fxMod.showHtml(e, e.s, fx)}</div>`).join('');
  return { pins, goal, shows, html: `<div class="cfx-fxs">${html}${sounds.map(([k, src]) => `<audio class="cfx-se-${k}" preload="none" src="${src}"></audio>`).join('')}<div class="cfx-bill"></div><span class="cfx-snd"></span></div>` };
}

/** VN 틀에 끼울 조각들. view = { live(찍어 둔 머리), chat, drip?, show?, play?, done? }, tools = 단추를 달까(마지막 글만), post = 보내기를 받나, fx = 연출 설정, scene = 묶음의 무대 */
function castParts(view, { tools = false, post = true, pages = 1, at = 0, fresh = false, fx = null, scene = null, sounds = [] } = {}) {
  const v = view.live;
  const say = post ? ['💬', '보내기'] : ['💬', '채팅 보기'];   // 지난 채팅 전체는 이 판에서 본다
  const bt = (op, [icon, label], cls) => `<span class="${cls} sim-hit sim-hitvn-${op}">${icon}<span class="sim-cast-lb">&nbsp;${label}</span></span>`;
  const show = fx ? castShows(view, fx, { pages, at, fresh, scene, sounds }) : null;
  const both = (cls, go = '') => bt('say', say, cls + go) + bt('chat', ['🔄', '채팅 갱신'], cls);
  return {
    stage: `<div class="sim-cast-top"><span class="sim-cast-badge">LIVE</span><b>${esc(v.title)}</b>${v.sub ? `<span class="sim-cast-sub">${esc(v.sub)}</span>` : ''}${v.viewers != null ? `<span class="sim-cast-eye">👁 ${esc(money(v.viewers))}</span>` : ''}</div>`
      + (v.host || v.topic ? `<div class="sim-cast-low">${v.host ? `<b>${esc(v.host)}</b>` : ''}${v.with ? `<b class="sim-cast-co">${esc(v.with)}</b>` : ''}${v.topic ? `<span>${esc(v.topic)}</span>` : ''}</div>` : '') + (show ? show.goal : ''),
    ...(show ? { fx: show.html, shows: show.shows } : {}),
    chat: `<div class="sim-cast-chat${fx ? ` cfx-chat cfx-t-${fx.chat}` : ''}">${show ? `<div class="cfx-pins">${show.pins}</div>` : ''}<div class="sim-cast-list">${castList(view.chat, { from: v.from, more: moreOf(v), pages, at, fresh, drip: view.drip, fx })}</div>${tools ? '<div class="sim-cast-note"></div>' : ''}</div>`
      + (tools ? `<div class="sim-cast-ft">${both('sim-cast-bt', ' sim-cast-go')}</div>` : ''),
    buttons: tools ? both('sim-vn-pb') : '',   // 전체화면의 아래 단추 칸에 함께
  };
}
/** 갱신으로 받은 첫 줄 — v1.44까지의 상태(all: 1)는 from부터가 그 줄이다 */
const moreOf = (live) => live.more ?? (live.all === 1 ? live.from : null);

/** 무엇이 스위치를 켜나 — 스크롤 자리(p)와 묶음(r). 라이브 채팅과 업적(achview.js, v1.63.0)이 같이 쓴다. root = 메시지 틀 */
function switchRules(root) {
  const P = `${root}.sim-vn-full.sim-vn-paged`;
  return [
    ...Array.from({ length: STEPS - 1 }, (_, i) => `.sim-cast-p-${i + 1}{animation:simcast-off linear backwards;animation-timeline:--simvng;animation-range:0% ${(i + 1) * 4}%}`),
    '@keyframes simcast-off{from,to{--simcast:0}}', `${P} .sim-cast-new{animation:none;--simcast:0}`, `${P} .sim-cast-new.sim-cast-on{--simcast:1}`,
    `.sim-cast-p-0.sim-cast-hi,${P} .sim-cast-r-0.sim-cast-hi{animation:simcast-hi .4s linear}`, '@keyframes simcast-hi{from,to{--simcast:0}}',   // 이름이 스크롤 쪽과 같으면, 메시지에서 보다 전체화면으로 넘어갈 때 크롬이 그 애니메이션을 이어 쓰다 멈춰 첫 쪽의 채팅이 안 뜬다 (v1.62.0)
  ];
}

/** 메시지 CSS — vn.vnCss가 라이브를 쓰는 봇에만 붙인다. stagePct · figPct · buttonsPct는 VN 설정값 */
function castRules({ stagePct = 60, figPct = 100, buttonsPct = 0, castFx = null } = {}) {
  const A = '.sim-vn-frame.sim-vn-live', M = `${A}:not(.sim-vn-full)`, F = `${A}.sim-vn-full`, P = `${F}.sim-vn-paged`, big = Math.min(100, figPct) / 100, pct = (x) => `${Math.round(x * big * 10) / 10}%`;
  const DARK = 'color-scheme:only dark', BEZEL = 'linear-gradient(160deg,#121212,#242a32 30%,#303c4e 75%,#a9bbdb)', ON = 'var(--simcast)';
  const tall = (root, two, three) => [`${root} .sim-vn-k2 .sim-vn-ch{height:${pct(two)}}`, `${root} .sim-vn-k3 .sim-vn-ch{height:${pct(three)}}`];
  // 자리(%) — 혼자 · 둘 · 셋. 왼쪽 위에 자막이 떠서 가운데보다 조금 오른쪽으로 선다
  const seat = (root, one, [l2, r2], [l3, c3, r3]) => [`${root} .sim-vn-ch-c{left:${one}%}`, `${root} .sim-vn-ch-l{left:${l2}%}`, `${root} .sim-vn-ch-r{left:${r2}%}`, `${root} .sim-vn-k3 .sim-vn-ch-l{left:${l3}%}`, `${root} .sim-vn-k3 .sim-vn-ch-c{left:${c3}%}`, `${root} .sim-vn-k3 .sim-vn-ch-r{left:${r3}%}`];
  const stand = (root) => [`${root} .sim-vn-ch{height:${pct(98)};top:auto;bottom:0}`, ...tall(root, 92, 82)];
  const hues = ['#8fdcd2', '#ffb8d9', '#b9d08a', '#c8b3ff', '#ffcf8f', '#9cc2ff'];
  return [
    `${A} .sim-vn-screen{${DARK};background:#0b1020;color:#f3f6ff}`, `${M} .sim-vn-screen{position:relative}`, `${A} .sim-vn-stage{background:${BEZEL}}`, `${M} .sim-vn-stage{margin:6px;border-radius:12px}`,
    `${A} .sim-vn-layers{top:7px;left:7px;right:7px;bottom:7px;border-radius:8px;overflow:hidden}`, `${A} .sim-vn-place,${A} .sim-vn-swap,${F} .sim-vn-swap,${F} .sim-vn-hide{display:none}`,
    `${A} .sim-vn-menu{left:auto;right:18px;top:52px}`, ...stand(A), ...stand(F), ...seat(M, 56, [43, 76], [40, 63, 86]), ...seat(F, 51, [33, 73], [25, 53, 81]),
    '.sim-cast-top{position:absolute;z-index:2;top:7px;left:7px;right:7px;display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:8px 8px 0 0;background:linear-gradient(rgba(5,10,24,.88),rgba(5,10,24,0));color:#fff;font-size:14px;line-height:1.4;white-space:nowrap}',
    '.sim-cast-top b{overflow:hidden;text-overflow:ellipsis}', '.sim-cast-badge{flex:none;padding:1px 9px;border-radius:5px;background:#ff4d5e;color:#fff;font-weight:800;letter-spacing:.04em}', '.sim-cast-sub{color:#c3d1f0;font-size:12.5px}', '.sim-cast-eye{margin-left:auto;font-variant-numeric:tabular-nums}',
    '.sim-cast-low{position:absolute;z-index:2;left:7px;bottom:28px;display:flex;max-width:86%;color:#fff;font-size:15px;line-height:1.4;white-space:nowrap}', '.sim-cast-low b{flex:none;padding:6px 13px;background:#2458cc}', '.sim-cast-low .sim-cast-co{background:#1b3f92;font-weight:600}', '.sim-cast-low span{padding:6px 15px;background:rgba(10,21,49,.92);overflow:hidden;text-overflow:ellipsis}', `${M} .sim-cast-low{bottom:20px;max-width:calc(100% - 250px)}`,
    // 채팅 자막 — 방송 왼쪽 위, 네 줄쯤. 새 줄이 아래에서 밀고 올라오고 위로 나간다
    `.sim-cast-chat{position:absolute;z-index:2;top:55px;left:22px;width:min(40%,430px);${DARK};color:#fff;font-size:14px;line-height:1.45;pointer-events:none;text-align:left}`,
    `${F} .sim-cast-chat{top:62px;left:28px;width:min(33%,560px);font-size:clamp(14px,.85vw,18px)}`,
    '.sim-cast-list{height:8.6em;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;mask-image:linear-gradient(transparent,#000 1.1em)}',
    '.sim-cast-ln{flex:none;--simcast:1}', `.sim-cast-in{max-height:calc(${ON} * 4.4em);margin-top:calc(${ON} * 5px);opacity:${ON};transform:translateY(calc((1 - ${ON}) * 12px));overflow:hidden;transition:max-height .5s ease,margin-top .5s ease,opacity .45s ease,transform .5s ease}`,
    '.sim-cast-tx{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;width:fit-content;max-width:100%;box-sizing:border-box;padding:3px 12px;border-radius:9px;background:rgba(8,14,34,.66);overflow-wrap:anywhere;text-shadow:0 1px 2px rgba(0,0,0,.9)}', '.sim-cast-tx b{margin-right:3px}', '.sim-cast-old .sim-cast-tx{opacity:.62}',
    ...hues.map((c, i) => `.sim-cast-c${i} b{color:${c}}`), '.sim-cast-me .sim-cast-tx{background:rgba(36,88,204,.82)}', '.sim-cast-me b{color:#fff}',
    '.sim-cast-g .sim-cast-tx{padding:4px 13px;border:1px solid #ffd98a;background:linear-gradient(100deg,rgba(122,83,16,.95),rgba(190,137,38,.95));color:#fff;font-weight:600}', '.sim-cast-g b{color:#ffe9b8}', '.sim-cast-g em{margin-right:8px;font-style:normal;font-weight:800;color:#fff}',
    '.sim-cast-note{width:fit-content;margin-top:6px;padding:2px 11px;border-radius:8px;background:rgba(8,14,34,.8);color:#ffdf9e;font-size:12.5px;line-height:1.5}', '.sim-cast-note:empty{display:none}',
    // 무엇이 켜나 — 스크롤 자리(그 자리 앞에서는 꺼 둔다. 글이 짧아 스크롤이 없으면 다 켜진다) · 묶음(어댑터) · 시간
    ...switchRules(A).slice(0, STEPS + 2),
    ...Array.from({ length: STACK - 1 }, (_, i) => `${P} .sim-cast-on.sim-cast-d-${i + 1} .sim-cast-in{transition-delay:${Math.round((i + 1) * 7) / 10}s}`),
    ...switchRules(A).slice(STEPS + 2),
    ...Array.from({ length: WAITS }, (_, i) => `.sim-cast-q-${i}{animation:simcast-off ${i}.15s linear}`),
    // 단추 — 전체화면은 아래 단추 칸에 섞이고(vn.js), 메시지 안과 단추 칸이 없는 봇은 방송 화면 오른쪽 아래에
    `.sim-cast-ft{position:absolute;z-index:3;right:20px;top:calc(${stagePct}% - 48px);display:flex;gap:7px;${DARK}}`, '.sim-cast-bt{display:flex;align-items:center;justify-content:center;min-height:32px;padding:1px 12px;border:1px solid rgba(140,170,235,.5);border-radius:9px;background:rgba(8,18,46,.82);color:#f3f6ff;font-size:13px;line-height:1.3;white-space:nowrap;cursor:pointer;user-select:none}', '.sim-cast-go{background:linear-gradient(#5c93ff,#2458cc);border-color:#7fa8ff;color:#fff}', '.sim-cast-busy .sim-hitvn-chat{opacity:.45}',
    `${F}:not(.sim-vn-nobt) .sim-cast-ft{display:none}`, `${F} .sim-cast-ft{top:auto;bottom:30px;right:calc(${TEXT}% + 30px)}`, ...(buttonsPct ? [`${F}:not(.sim-vn-nobt){--simvn-bot:max(${buttonsPct}%,106px)}`] : []),
    // 전체화면 — 방송 · 본문 두 칸. 배치(오른쪽 · 가운데)와 무관하다: 어댑터가 라이브 틀에는 sim-vn-center를 안 단다
    `${F} .sim-status,${F} .sim-vn-stage::after{display:none}`, `${F} .sim-vn-stage{top:12px;left:12px;bottom:12px;right:calc(${TEXT}% + 12px);border-radius:14px}`, `${P} .sim-vn-stage{background:${BEZEL}}`,
    `${F} .sim-vn-box,${P} .sim-vn-box{top:0;right:0;width:${TEXT}%;background:#0a0e1a;backdrop-filter:none}`, `${F} .sim-vn-btns{right:0;width:${TEXT}%;grid-template-columns:repeat(3,1fr)}`, `${F} .sim-vn-stage{overflow:visible}`, `${P} .sim-vn-pgbar{left:calc(100% + 12px);right:auto;width:calc((100% + 24px) * ${TEXT} / ${100 - TEXT});box-sizing:border-box;justify-content:flex-end}`,   // 쪽 번호는 무대에 딸린 칸이라, 옆 본문 기둥 밑으로 내보낸다
    // 눌러서 읽기 — 기둥이 기니 읽은 글을 흐리게 남기고, 지금 글은 맨 아래에
    `${P} .sim-vn-box{display:flex;flex-direction:column}`, `${P} .sim-vn-pg{flex:none}`, `${P} .sim-vn-pg:first-of-type,${P} .sim-vn-top+.sim-vn-pg{margin-top:auto}`, `${P} .sim-vn-pg:has(~.sim-vn-at){display:block;opacity:.45}`,
    // 스크롤 애니메이션이 없는 브라우저 — 무대가 없으니 채팅을 글 위에 펼쳐 둔다
    `@supports not (animation-timeline: --x) {${A} .sim-cast-chat{position:static;width:auto;padding:10px 14px}${A} .sim-cast-list{height:auto;mask-image:none}${A} .sim-cast-ft{position:static;padding:0 14px 10px}}`,
    '@media (max-width:760px){'
      + `${F} .sim-vn-stage{right:12px;bottom:calc(45% + 6px)}${F} .sim-vn-box,${P} .sim-vn-box{top:55%;right:0;width:100%}${F} .sim-vn-btns{right:0;width:100%}${P} .sim-vn-pgbar{top:calc(100% + 10px);bottom:auto;left:auto;right:-12px;width:auto}${P} .sim-vn-box{padding-top:46px;scroll-padding:46px 0 14px}`
      + `${M} .sim-cast-chat{width:64%;font-size:12.5px;left:18px}${F} .sim-cast-chat{width:calc(100% - 175px);font-size:12.5px;left:25px}${A} .sim-cast-list{height:7em}${M} .sim-cast-list{height:5em}.sim-cast-ft .sim-cast-lb,${M} .sim-cast-low span{display:none}${A} .sim-cast-low{font-size:13px}${M} .sim-cast-low{max-width:calc(100% - 130px)}${F} .sim-cast-ft{right:30px;bottom:calc(45% + 24px)}`
      + tall(M, 84, 72).join('') + tall(F, 88, 76).join('') + [M, F].flatMap((x) => seat(x, 50, [29, 71], [20, 50, 80])).join('') + '}',
    '@media (prefers-reduced-motion:reduce){.sim-cast-in{transition:none!important}}',
    ...(castFx ? fxMod.baseRules({ stagePct, textPct: TEXT }) : []),   // 후원 연출 (v1.62.0) — 쓰는 봇만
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
#sc-game .scair-rc{position:relative;flex:none;height:min(430px,48vh);border-radius:12px;overflow:hidden;container-type:size;color-scheme:only dark}#sc-game .scair-goal{display:flex;align-items:center;gap:10px;font-size:13.5px;color:var(--dm)}#sc-game .scair-goal s{flex:1;height:7px;border-radius:5px;overflow:hidden;background:rgba(255,255,255,.12);text-decoration:none}#sc-game .scair-goal u{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#4f86f7,#8fdcd2)}
@media (max-width:640px){#sc-game .scair-ft{flex-wrap:wrap}#sc-game .scair-ft input[data-scair=name]{width:100%}}
`.trim();

/** view = stream.panelView 결과, ui = { body, name, amount, busy, note } */
function renderPanelHtml(view, ui = {}) {
  const v = view, on = v.can.ok, g = v.give, dis = on && !ui.busy ? '' : ' disabled';
  if (v.report) return `<div class="scair scair-bill"><div class="scair-hd"><i class="scair-off">꺼짐</i><span>지난 방송</span></div><div class="scair-rc">${fxMod.receiptHtml(v.report, { still: !ui.fresh })}</div></div>`;   // 지난 방송의 영수증 (v1.62.0) — 다음 방송을 켤 때까지
  const log = v.chat.map((c) => lineHtml(c)).join('') || `<p class="scair-hint">${v.live ? '방송을 막 켰다. 먼저 보낸 말도 다음 응답에서 읽는다' : '지금은 방송이 꺼져 있다'}</p>`;
  const amt = on && g ? `<div class="scair-amt"><span>후원</span>${v.talk ? `<button type="button" data-scair-amt="0" aria-pressed="${!ui.amount}">안 함</button>` : ''}${g.amounts.map((a) => `<button type="button" data-scair-amt="${esc(a.n)}" aria-pressed="${ui.amount === a.n}"${a.ok ? '' : ' disabled'}>${esc(money(a.n))}${esc(g.unit)}</button>`).join('')}<span>가진 돈 ${esc(money(g.have))}${esc(g.unit)}</span></div>` : '';
  return `<div class="scair${v.live || v.chat.length ? '' : ' scair-idle'}"><div class="scair-hd"><i${v.live ? '' : ' class="scair-off"'}>${v.live ? 'LIVE' : '꺼짐'}</i>${v.live ? `<b>${esc(v.title)}</b><span>${[v.host && `진행 ${esc(v.host)}`, v.with && `함께 ${esc(v.with)}`, v.viewers != null && `시청자 ${esc(money(v.viewers))}명`, v.sub && esc(v.sub)].filter(Boolean).join(' · ')}</span>` : ''}</div>`
    + `${on && v.goal ? `<div class="scair-goal"><span>오늘의 목표 · ${esc(v.goal.label)}</span><s><u style="width:${Math.round(Math.min(1, v.goal.have / v.goal.need) * 100)}%"></u></s><span>${esc(money(v.goal.have))} / ${esc(money(v.goal.need))}${esc(v.goal.unit)}</span></div>` : ''}<div class="scair-log" role="log">${log}</div>${ui.note ? `<div class="scair-amt" role="status">${esc(ui.note)}</div>` : ''}${amt}`
    + (on ? `<div class="scair-ft">${v.as === 'viewer' ? `<input data-scair="name" type="text" maxlength="${v.whoMax}" aria-label="닉네임" placeholder="닉네임" value="${esc(ui.name ?? v.me)}">` : ''}<input data-scair="body" type="text" maxlength="${v.max}" aria-label="${v.as === 'viewer' ? '채팅' : `${esc(v.me)}의 채팅`}" placeholder="${v.as === 'viewer' ? '채팅 쓰기' : `${esc(v.me)} 이름으로 쓰기`}" enterkeyhint="send" value="${esc(ui.body || '')}">`
      + `<button type="button" class="scair-go" data-scair-send="1"${dis}>${ui.amount ? `${esc(money(ui.amount))}${esc(g?.unit || '')} 후원` : '보내기'}</button></div><div class="scair-amt">보낸 말은 채팅에 바로 뜨고, 다음 응답에서 읽는다${v.waiting ? ` (기다리는 말 ${esc(v.waiting)})` : ''}<button type="button" data-scair-more="1"${ui.busy || !v.from ? ' disabled' : ''}>${ui.busy ? '채팅 받는 중…' : '🔄 채팅 갱신'}</button></div>`
      : `<div class="scair-amt">${esc(v.can.why)}</div>`) + '</div>';
}

module.exports = { sw, lateOf, lateBox, lateRules, STEPS, switchRules, DRIP, moreOf, castList, castParts, castRules, PANEL_CSS: `${PANEL_CSS}\n${fxMod.endRules().join('')}`, renderPanelHtml };
