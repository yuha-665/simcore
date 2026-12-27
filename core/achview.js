// 🏅 업적 — 그림 (v1.63.0). 글 위에 뜨는 명판 · 화면을 덮는 프레스와 벽 · 업적 앱. 규칙은 achieve.js. 설계: docs/design-업적.md §5, 모양: 바이오로이드/시안/업적-시안.html
//   · 글에 얹는 것은 라이브 연출과 같은 스위치(--simcast)와 같은 문지기(어댑터 castShow: 소리 → 그림, 한 번, 누르면 건너뛰기)를 쓴다. 그래서 겉껍데기 클래스가 cfx-w · cfx-cue다.
//   · 메시지의 style 속성에는 --변수를 안 쓴다(리수가 거를 수 있다). 등급의 색은 acv-t0~3 클래스가 정한다.

const { esc, gateRules } = require('./castfx');
const { sw, lateOf, lateBox, switchRules, STEPS } = require('./streamview');

const MS = { plate: 4900, led: 4900, slip: 4900, press: 6100, wall: 5800 };   // 다 끝나기까지
const LOCK = { press: 5300, wall: 5400 };   // 이 안에 누르면 건너뛰기
const STACK = 3, BIGS_AT_ONCE = 2;

const seeded = (s) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const medal = (icon) => `<div class="acv-md"><span>${esc(icon)}</span></div>`;
const screws = '<i class="acv-sc acv-s1"></i><i class="acv-sc acv-s2"></i><i class="acv-sc acv-s3"></i><i class="acv-sc acv-s4"></i>';
const words = (it, cfg) => `<div class="acv-tx"><div class="acv-k">${esc(`${cfg.names[it.tier]} ${cfg.label}`)}</div><div class="acv-n">${esc(it.name)}</div>${it.desc ? `<div class="acv-d">${esc(it.desc)}</div>` : ''}</div>`;
const plate = (it, cfg) => `<div class="acv-pl acv-t${it.tier}"><div class="acv-bd">${medal(it.icon)}${words(it, cfg)}</div>${screws}<div class="acv-sheen"></div></div>`;

/** 작은 알림 — items는 이미 STACK까지 자른 것, more = 더 있는 수 */
function smallHtml(items, cfg, more = 0) {
  const tail = more > 0 ? `<div class="acv-more">그리고 ${more}개 더</div>` : '';
  if (cfg.small === 'led') { const it = items[0]; return `<div class="acv-led acv-t${it.tier}"><div class="acv-dot">★ ${esc(`${cfg.names[it.tier]} ${cfg.label}`)}</div><div class="acv-dot acv-w">${esc(it.name)}${items.length + more > 1 ? ` 외 ${items.length + more - 1}개` : ''}</div></div>`; }
  if (cfg.small === 'slip') return `<div class="acv-slips">${items.map((it) => `<div class="acv-slip acv-t${it.tier}">${cfg.maker ? `<div class="acv-mk">${esc(cfg.maker)}</div>` : ''}<div class="acv-n">${esc(it.icon)} ${esc(it.name)}</div>${it.desc ? `<div class="acv-row">${esc(it.desc)}</div>` : ''}${it.at ? `<div class="acv-row"><span>날짜</span><span>${esc(it.at)}</span></div>` : ''}<div class="acv-row acv-last">확인</div><div class="acv-se">${esc(cfg.names[it.tier])}<br>${esc(cfg.label)}</div></div>`).join('')}${tail}</div>`;
  return `<div class="acv-sm">${items.map((it) => plate(it, cfg)).join('')}${tail}</div>`;
}
/** 하던 채팅에 나중에 켰을 때의 한 장 */
const lateHtml = (n, cfg) => `<div class="acv-sm">${plate({ tier: 1, icon: cfg.icon, name: `${n}개를 벌써 이뤘어요`, desc: '지금까지 쌓은 것을 벽에 걸어 뒀어요' }, { ...cfg, names: ['', '그동안의', '', ''] })}</div>`;

/** 큰 알림. wall = 벽에 이미 걸린 것들 [{ icon, name, tier, got }] */
function bigHtml(it, cfg, wall = []) {
  const alt = `<div class="acv-alt">${smallHtml([it], { ...cfg, small: 'plate' })}</div>`;   // 움직임을 줄인 기기
  if (cfg.big === 'wall') {
    const list = wall.slice(0, 19); while (list.length < 19) list.push(null);
    list.splice(7, 0, it);
    return `<div class="acv-big acv-B acv-t${it.tier}"><div class="acv-wall">${list.map((y) => (y === it ? `<div class="acv-wp acv-me acv-t${it.tier}"><span>${esc(it.icon)}</span><div>${esc(it.name)}</div>${screws}</div>` : y?.got ? `<div class="acv-wp acv-t${y.tier}"><span>${esc(y.icon)}</span><div>${esc(y.name)}</div></div>` : '<div class="acv-wp acv-no"></div>')).join('')}</div><div class="acv-spot"></div><div class="acv-cap"><div>${esc(`${cfg.names[it.tier]} ${cfg.label}`)}</div><div class="acv-n">${esc(it.desc || it.name)}</div></div></div>${alt}`;
  }
  return `<div class="acv-big acv-A acv-t${it.tier}"><div class="acv-dk"></div><div class="acv-rays"></div><div class="acv-belt"></div><div class="acv-hold"><div class="acv-pl acv-t${it.tier}"><div class="acv-bd"><div class="acv-heat"></div>${medal(it.icon)}${words(it, cfg)}</div>${screws}${it.tier === 3 ? '<div class="acv-gem"></div>' : ''}<div class="acv-sheen"></div></div></div><div class="acv-press"><div>${esc(cfg.maker)}</div></div><div class="acv-fl"></div><div class="acv-sp">${'<i></i>'.repeat(64)}</div><div class="acv-fog"><i></i><i></i><i></i><i></i><i></i></div>${it.at ? `<div class="acv-got">${esc(it.at)}</div>` : ''}</div>${alt}`;
}

/** 뜰 차례 — 첫 쪽(p 0)의 것부터, 작은 것 먼저 큰 것은 하나씩 [{ p, k, html, ms, lock, snd, own }]. 글과 패널이 같이 쓴다. wall = 벽에 걸린 것들 */
function framesOf(pops, wall = []) {
  const { cfg } = pops, all = [];
  for (const p of [0, 1]) {
    const mine = pops.list.filter((x) => x.p === p), top = new Set(mine.filter((x) => x.tier >= cfg.bigFrom).sort((a, b) => b.tier - a.tier).slice(0, BIGS_AT_ONCE)), bigs = mine.filter((x) => top.has(x)), smalls = mine.filter((x) => !bigs.includes(x));
    if (!p && pops.late) all.push({ p, k: 'ach', html: lateHtml(pops.late, cfg), ms: MS.plate, lock: 0, snd: 'plate', own: 'achs' });
    if (smalls.length) all.push({ p, k: 'ach', html: smallHtml(smalls.slice(0, STACK), cfg, smalls.length - Math.min(STACK, smalls.length)), ms: MS[cfg.small], lock: 0, snd: cfg.small, own: 'achs' });
    for (const it of bigs) all.push({ p, k: 'achb', html: bigHtml(it, cfg, wall), ms: MS[cfg.big], lock: LOCK[cfg.big], snd: cfg.big, own: 'achb' });
  }
  return all;
}

/**
 * 글에 얹을 조각 → { html, shows }. pops = achieve.popsOf, from = 앞에 놓인 연출(라이브)의 수 — 번호를 이어 매긴다.
 * done = 이미 보여 준 번호들, playing = 지금 나오는 중인 번호, sounds = 카드의 소리로 갈아 끼울 것 [[열쇠, 주소]], wall = 벽에 걸린 것들
 */
function popsHtml(pops, { pages = 1, at = 0, fresh = false, from = 0, before = [], done = null, playing = null, sounds = [], wall = [] } = {}) {
  const { cfg } = pops, all = framesOf(pops, wall), end = Math.max(0, pages - 1), shows = all.map((e, i) => ({ n: from + i, k: e.k, r: e.p ? end : 0, d: 0, ms: e.ms, lock: e.lock, snd: e.snd, own: e.own, quiet: !cfg.sound }));
  const html = all.map((e, i) => ({ ...e, n: from + i, r: shows[i].r })).filter((e) => !done?.has(e.n))
    .map((e) => `<div class="cfx-w cfx-w-${e.n}${sw(e.r, e.p ? STEPS - 1 : 0, 0, at, fresh)}${playing === e.n ? ' sim-cast-play' : ''}"><i class="cfx-cue cfx-cue-${e.n}"></i><div class="cfx-in">${lateBox(e.html, lateOf([...before, ...shows], e, done))}</div></div>`).join('');
  return { shows, html: `<div class="acv-fxs">${html}${sounds.map(([k, src]) => `<audio class="cfx-se-${k}" preload="none" src="${src}"></audio>`).join('')}<span class="cfx-snd"></span></div>` };
}

/** VN이 아닌 봇 — 상태창 앞의 한 줄. moving = 방금 온 글(움직이며 나온다) */
function stripHtml(pops, moving = false) {
  const { cfg } = pops, list = [...pops.list].sort((a, b) => b.tier - a.tier), show = list.slice(0, 6);
  return `<div class="acv-strip${moving ? ' acv-mv' : ''}">${pops.late ? `<div class="acv-more">${esc(cfg.icon)} 그동안 이룬 ${esc(cfg.label)} ${pops.late}개</div>` : ''}${show.map((it) => plate(it, cfg)).join('')}${list.length > show.length ? `<div class="acv-more">그리고 ${list.length - show.length}개 더</div>` : ''}</div>`;
}

// ── CSS ─────────────────────────────────────────────────────

const HOT = 'repeating-linear-gradient(91deg,rgba(120,20,0,.1) 0 .3cqh,transparent .3cqh 1.1cqh,rgba(255,240,190,.1) 1.1cqh 1.3cqh,transparent 1.3cqh 2.3cqh),radial-gradient(26% 40% at 24% 34%,rgba(255,250,214,.9),transparent),radial-gradient(30% 46% at 66% 62%,rgba(255,244,190,.85),transparent),radial-gradient(18% 30% at 86% 26%,rgba(255,214,120,.8),transparent),linear-gradient(#ffb03a,#ff8a1f 55%,#ee5b12)';
const SCREW = (deg) => `linear-gradient(${deg}deg,transparent 41%,#0b0e14 41% 59%,transparent 59%),radial-gradient(circle at 34% 28%,#f2f6fd,#939fb4 52%,#3a4352)`;

/** 명판과 앱이 같이 쓰는 것 — 등급의 색, 명판, 메달 */
function plateRules() {
  return [
    '.acv-t0{--m:#c47f4e;--m2:#6b3b1f;--m3:#ffc79a;--mg:rgba(196,127,78,.26)}', '.acv-t1{--m:#aab8cf;--m2:#54617a;--m3:#f2f7ff;--mg:rgba(170,184,207,.24)}', '.acv-t2{--m:#e8b23e;--m2:#7d5210;--m3:#fff0b0;--mg:rgba(232,178,62,.26)}', '.acv-t3{--m:#4f86ff;--m2:#173a93;--m3:#d3e2ff;--mg:rgba(79,134,255,.3)}',
    '.acv-pl{position:relative;box-sizing:border-box;padding:.17em;border-radius:.75em;background:linear-gradient(135deg,var(--m3),var(--m) 26%,var(--m2) 52%,var(--m3) 72%,var(--m));box-shadow:0 .6em 1.5em rgba(0,0,0,.62);color:#f3f6ff;line-height:1.45;text-align:left;color-scheme:only dark}',
    '.acv-bd{position:relative;display:flex;align-items:center;gap:.95em;padding:.8em 1.9em .85em 1.5em;border-radius:.6em;overflow:hidden;background:radial-gradient(120% 90% at 18% -10%,rgba(255,255,255,.13),transparent 55%),linear-gradient(170deg,#1d2532,#0c1018 62%,#161d29);box-shadow:inset 0 0 0 .1em #04060a,inset 0 .2em .5em rgba(0,0,0,.6)}',
    '.acv-sc{position:absolute;z-index:2;width:.72em;height:.72em;border-radius:50%;box-shadow:0 .05em .12em rgba(0,0,0,.8)}', `.acv-s1{left:.48em;top:.48em;background:${SCREW(28)}}`, `.acv-s2{right:.48em;top:.48em;background:${SCREW(74)}}`, `.acv-s3{left:.48em;bottom:.48em;background:${SCREW(110)}}`, `.acv-s4{right:.48em;bottom:.48em;background:${SCREW(6)}}`,
    '.acv-md{flex:none;display:grid;place-items:center;width:3.4em;height:3.4em;border-radius:50%;background:radial-gradient(circle at 36% 28%,#2c3749,#0a0d14 72%);box-shadow:0 0 0 .14em var(--m),0 0 0 .24em #05070b,inset 0 .16em .34em rgba(0,0,0,.8)}', '.acv-md span{font-size:1.72em;line-height:1}',
    '.acv-tx{min-width:0}', '.acv-k{color:var(--m3);font-size:.76em;font-weight:700}', '.acv-pl .acv-n{color:#f3f6ff;font-size:1.36em;line-height:1.3;font-weight:800;text-shadow:0 -.05em 0 rgba(0,0,0,.9)}', '.acv-d{color:#b9c6e2;font-size:.86em}',
    '.acv-sheen{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}', '.acv-more{width:fit-content;box-sizing:border-box;padding:.3em 1em;border-radius:.5em;background:#0c1018;box-shadow:inset 0 0 0 1px #55637e;color:#a3b6dd;font-size:.86em;color-scheme:only dark}',
  ];
}

/** 뜨는 것들 — 글(마지막 것에만)과 패널이 같이 쓴다. 바깥 칸(.acv-fxs)이 크기 기준이다 */
function popRules() {
  const r = seeded(11), f = (a, b, d = 0) => (a + r() * (b - a)).toFixed(d), nth = (sel, n, css) => Array.from({ length: n }, (_, i) => `${sel}:nth-child(${n}n+${i + 1}){${css(i)}}`).join('');
  return [
    '.acv-fxs{position:absolute;z-index:7;overflow:hidden;pointer-events:none;container-type:size;color-scheme:only dark;color:#fff;border-radius:8px}', '.acv-alt{display:none}',
    '.acv-sheen::after{content:"";position:absolute;top:-20%;bottom:-20%;left:-45%;width:26%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:acv-sheen .8s ease-in-out 1s both}', '@keyframes acv-sheen{to{left:130%}}', '@keyframes acv-show{from{opacity:0}}', '@keyframes acv-hide{to{opacity:0}}',
    // ① 명판
    '.acv-sm{position:absolute;top:12px;right:14px;max-width:calc(100% - 28px);word-break:keep-all;display:grid;gap:9px;justify-items:end;font-size:clamp(12px,2.5cqh,19px)}', '.acv-sm .acv-pl{animation:acv-drop .42s cubic-bezier(.3,1.35,.5,1) both,acv-lift .34s ease-in 4.3s forwards}', '.acv-sm .acv-pl:nth-child(2){animation-delay:.28s,4.42s}', '.acv-sm .acv-pl:nth-child(3){animation-delay:.56s,4.54s}',
    '.acv-sm .acv-sc{animation:acv-screw .34s cubic-bezier(.3,.7,.4,1) .42s both}', '.acv-sm :is(.acv-s3,.acv-s4){animation-delay:.58s}', '.acv-sm .acv-pl:nth-child(2) .acv-sc{animation-delay:.72s}', '.acv-sm .acv-pl:nth-child(3) .acv-sc{animation-delay:1s}', '.acv-sm .acv-pl:nth-child(2) .acv-sheen::after{animation-delay:1.3s}', '.acv-sm .acv-pl:nth-child(3) .acv-sheen::after{animation-delay:1.6s}', '.acv-sm .acv-more{animation:acv-show .3s 1.1s both,acv-lift .34s ease-in 4.6s forwards}',
    '@keyframes acv-drop{from{transform:translateY(-24cqh) rotate(-5deg)}}', '@keyframes acv-lift{to{transform:translateY(-34cqh);opacity:0}}', '@keyframes acv-screw{from{transform:rotate(-540deg) scale(2.1);opacity:0}30%{opacity:1}}',
    // ② 전광판
    '.acv-led{position:absolute;left:0;right:0;top:3%;height:clamp(44px,9cqh,84px);display:flex;align-items:center;justify-content:center;gap:1.4em;overflow:hidden;background:radial-gradient(circle,#16203f 1.2px,transparent 1.5px) 0 0/3px 3px,#04070f;border-top:2px solid #3a4c7a;border-bottom:2px solid #3a4c7a;box-shadow:0 8px 26px rgba(0,0,0,.6),inset 0 0 30px rgba(80,130,255,.18);color:var(--m3);font-size:clamp(20px,4.6cqh,42px);font-weight:900;line-height:1;white-space:nowrap;animation:acv-gate .28s ease-out both,acv-gate2 .28s ease-in 4.4s forwards}',
    '.acv-dot{mask-image:radial-gradient(circle,#000 1.35px,transparent 1.6px);mask-size:3px 3px;animation:acv-run .8s steps(26) .25s both,acv-blink .22s steps(1) 1.15s 3}', '.acv-dot.acv-w{color:#fff;animation-delay:.4s,1.15s}', '@keyframes acv-gate{from{clip-path:inset(50% 0)}to{clip-path:inset(0)}}', '@keyframes acv-gate2{to{clip-path:inset(50% 0)}}', '@keyframes acv-run{from{transform:translateX(80cqw)}}', '@keyframes acv-blink{50%{opacity:.15}}',
    // ③ 작업표
    '.acv-slips{position:absolute;top:16px;right:18px;display:grid;gap:10px;justify-items:end;font-size:clamp(12px,2.3cqh,18px)}', '.acv-slip{position:relative;box-sizing:border-box;width:17em;padding:1.05em 1.15em;background:linear-gradient(90deg,#efe6d0,#fbf6e8 12% 90%,#eee4cc);color:#2c2530;line-height:1.5;text-align:left;box-shadow:0 .7em 1.3em rgba(0,0,0,.55);clip-path:polygon(0 0,86% 0,100% 1.1em,100% 100%,0 100%);animation:acv-slip .42s cubic-bezier(.2,.9,.3,1.1) both,acv-slipout .32s ease-in 4.4s forwards}',
    '.acv-slip:nth-child(2){animation-delay:.3s,4.5s}', '.acv-slip:nth-child(3){animation-delay:.6s,4.6s}', '.acv-mk{color:#7a6f72;font-size:.86em;font-weight:600}', '.acv-slip .acv-n{margin:.2em 0;color:#2c2530;font-size:1.42em;font-weight:800;line-height:1.3}', '.acv-row{display:flex;justify-content:space-between;padding:.35em 0;border-top:1px solid #cdbf9f;color:#2c2530;font-size:.9em}', '.acv-last{padding-bottom:4.2em}',
    '.acv-se{position:absolute;right:7%;bottom:.7em;width:5.3em;height:5.3em;display:grid;place-items:center;transform:rotate(-14deg);border:.24em double var(--m2);border-radius:50%;color:var(--m2);font-weight:900;font-size:1.05em;line-height:1.15;text-align:center;animation:acv-stamp .26s cubic-bezier(.5,0,.9,.5) .72s both}', '.acv-slips .acv-more{animation:acv-show .3s 1.2s both,acv-hide .3s 4.4s forwards}', '@keyframes acv-slip{from{transform:translateX(24em) rotate(14deg)}}', '@keyframes acv-slipout{to{transform:translateX(24em) rotate(10deg)}}', '@keyframes acv-stamp{from{transform:rotate(-14deg) scale(3);opacity:0}}',
    // Ⓐ 달군 쇠에 찍기
    '.acv-big{position:absolute;inset:0;overflow:hidden}', '.acv-A{animation:acv-quake .36s linear .9s,acv-hide .3s 5.75s forwards}', '.acv-dk{position:absolute;inset:0;background:radial-gradient(90% 80% at 50% 56%,rgba(46,16,4,.86),rgba(4,5,10,.95));animation:acv-show .3s both}', '@keyframes acv-quake{0%,100%{transform:none}20%{transform:translate(-.7cqw,.5cqh)}40%{transform:translate(.6cqw,-.6cqh)}60%{transform:translate(-.4cqw,-.3cqh)}80%{transform:translate(.3cqw,.3cqh)}}',
    '.acv-belt{position:absolute;left:-5%;right:-5%;top:calc(50% + min(20.5cqh,26cqw) + 3.5cqh);height:7cqh;background:repeating-linear-gradient(90deg,#1b2029 0 3cqh,#0b0e14 3cqh 3.6cqh);box-shadow:inset 0 .5cqh 0 #3c4554,0 1.6cqh 3cqh #000;animation:acv-belt .62s linear both,acv-show .3s both,acv-hide .5s 1.7s forwards}', '@keyframes acv-belt{from{background-position-x:-60cqh}}',
    '.acv-hold{position:absolute;left:50%;top:50%;width:min(76cqw,112cqh);transform:translate(-50%,-50%);animation:acv-come .55s cubic-bezier(.2,.8,.3,1) .1s both}', '@keyframes acv-come{from{transform:translate(-145cqw,-50%)}}',
    '.acv-A .acv-pl{border-radius:.5em;font-size:max(min(3.4cqh,4.3cqw),10px);word-break:keep-all;animation:acv-fly .5s cubic-bezier(.6,0,.9,.5) 5.25s forwards}', '@keyframes acv-fly{to{transform:translate(38cqw,40cqh) scale(.07);opacity:.4}}',
    '.acv-A .acv-bd{flex-direction:column;justify-content:center;gap:.55em;min-height:min(41cqh,52cqw);box-sizing:border-box;padding:1.35em 2.2em 1.2em;border-radius:.4em;text-align:center;background:repeating-linear-gradient(90deg,rgba(255,255,255,.022) 0 .2cqh,transparent .2cqh .7cqh),radial-gradient(80% 90% at 50% 0,var(--mg),transparent 70%),linear-gradient(170deg,#1d2532,#0b0f17 62%,#171e2a)}', '.acv-A .acv-bd::after{content:"";position:absolute;inset:.62em;border:.08em solid var(--m);border-radius:.3em;opacity:.55;pointer-events:none}',
    '.acv-A .acv-md{width:3.9em;height:3.9em;font-size:1.15em}', '.acv-A .acv-k{font-size:.86em}', '.acv-A .acv-pl .acv-n{font-size:2.35em;line-height:1.2;background:linear-gradient(180deg,#fff 8%,var(--m3) 38%,var(--m) 62%,var(--m3) 96%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;text-shadow:none;filter:drop-shadow(0 .1em 0 rgba(0,0,0,.75))}', '.acv-A .acv-d{font-size:.98em}',
    `.acv-heat{position:absolute;inset:-.17em;z-index:0;border-radius:.5em;background:${HOT};box-shadow:inset 0 0 0 .5cqh #7c1c06,inset 0 0 4.5cqh 1cqh #b32a07;animation:acv-cool 2s cubic-bezier(.4,0,.5,1) 1.5s both}`, '.acv-hold::before{content:"";position:absolute;inset:0;border-radius:1.2cqh;box-shadow:0 0 10cqh 2.4cqh rgba(255,116,20,.8),0 0 26cqh 6cqh rgba(255,96,10,.35);animation:acv-hide 1.7s ease-in 1.5s forwards}',
    '@keyframes acv-cool{0%{opacity:1;filter:none}35%{opacity:1;filter:brightness(.72) saturate(1.3)}65%{opacity:.75;filter:brightness(.42) saturate(1.5)}100%{opacity:0;filter:brightness(.1)}}',
    '.acv-A :is(.acv-md,.acv-tx){position:relative;z-index:1;animation:acv-bare .01s .9s both,acv-etch 2.1s ease-in 1.4s both}', '@keyframes acv-bare{from{visibility:hidden}}', '@keyframes acv-etch{0%{filter:brightness(3) sepia(1) saturate(4) hue-rotate(-12deg) drop-shadow(0 0 1.4cqh #ff8a1e)}55%{filter:brightness(1.7) sepia(1) saturate(3.2) hue-rotate(-14deg) drop-shadow(0 0 1cqh #ff6a10)}100%{filter:none}}',
    '.acv-press{position:absolute;left:50%;top:0;width:min(84cqw,124cqh);height:calc(50% + min(20.5cqh,26cqw) + 4cqh);margin-left:calc(min(84cqw,124cqh)/-2);background:linear-gradient(90deg,#1a1f28,#5c6779 9%,#39424f 24%,#7a8699 50%,#39424f 76%,#5c6779 91%,#1a1f28);border-radius:0 0 1.2cqh 1.2cqh;box-shadow:0 3cqh 6cqh #000;animation:acv-press 1.05s .52s both}', '.acv-press::after{content:"";position:absolute;left:0;right:0;bottom:0;height:5.4cqh;border-radius:0 0 1.2cqh 1.2cqh;background:repeating-linear-gradient(-45deg,#f0b429 0 3cqh,#15181f 3cqh 6cqh);box-shadow:inset 0 .4cqh 0 rgba(255,255,255,.25),inset 0 -.7cqh 0 rgba(0,0,0,.45)}',
    '.acv-press>div{position:absolute;left:0;right:0;bottom:11cqh;color:#2b323e;font-size:4.6cqh;font-weight:900;text-align:center;text-shadow:0 .2cqh 0 rgba(255,255,255,.35)}', '@keyframes acv-press{0%{transform:translateY(-112%);animation-timing-function:cubic-bezier(.7,0,1,.5)}36%{transform:none}66%{transform:none;animation-timing-function:cubic-bezier(.5,0,.6,1)}100%{transform:translateY(-112%)}}',
    '.acv-fl{position:absolute;inset:0;background:radial-gradient(75% 60% at 50% 70%,#fff,rgba(255,206,110,.7) 26%,rgba(255,140,40,.25) 55%,transparent 82%);opacity:0;animation:acv-flash .34s ease-out .9s}', '@keyframes acv-flash{0%{opacity:1}100%{opacity:0}}',
    '.acv-sp i{position:absolute;top:calc(50% + min(18cqh,24cqw));width:.55cqh;height:3.4cqh;border-radius:9px;background:linear-gradient(#fff,#ffc14d 40%,#ff6a10);box-shadow:0 0 1.2cqh rgba(255,140,30,.8);opacity:0;animation:acv-spark .7s cubic-bezier(.1,.7,.5,1) .88s}',
    nth('.acv-sp i', 16, (i) => { const s = i % 2 ? 1 : -1, a = r() * 1.2 - 0.1, d = 14 + r() * 64; return `left:${i % 2 ? 80 : 20}%;--dx:${(s * Math.cos(a) * d).toFixed(0)}cqh;--dy:${(-Math.sin(a) * d * 0.8 + r() * 22).toFixed(0)}cqh;--r:${(s * (90 - a * 50)).toFixed(0)}deg`; }), nth('.acv-sp i', 7, () => `animation-duration:${f(0.45, 0.95, 2)}s;margin-top:${f(-3, 3, 1)}cqh`), nth('.acv-sp i', 5, () => `margin-left:${f(-4, 4, 1)}cqh;scale:${f(0.6, 1.3, 2)}`),
    '@keyframes acv-spark{0%{opacity:1;transform:rotate(var(--r))}70%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--r)) scaleY(.3)}}',
    '.acv-fog i{position:absolute;bottom:26%;width:22cqh;height:22cqh;margin-left:-11cqh;border-radius:50%;background:radial-gradient(closest-side,rgba(226,232,245,.42),transparent);opacity:0;animation:acv-fog 1.9s ease-out both}', nth('.acv-fog i', 5, (i) => `left:${18 + i * 16}%;animation-delay:${(1.5 + i * 0.12).toFixed(2)}s`), '@keyframes acv-fog{0%{opacity:0;transform:scale(.4)}25%{opacity:1}100%{opacity:0;transform:translateY(-34cqh) scale(1.9)}}',
    '.acv-A .acv-sc{animation:acv-screw .34s cubic-bezier(.3,.7,.4,1) 3.35s both}', '.acv-A :is(.acv-s3,.acv-s4){animation-delay:3.5s}', '.acv-A .acv-sheen{z-index:2}', '.acv-A .acv-sheen::after{animation-delay:3.8s}', '.acv-got{position:absolute;left:0;right:0;bottom:7%;color:#d5deef;text-align:center;font-size:max(12px,2.7cqh);animation:acv-show .4s 3.9s both,acv-hide .25s 5.1s forwards}',
    '.acv-rays{display:none}', '.acv-t3 .acv-rays{display:block;position:absolute;left:50%;top:50%;width:200cqmax;height:200cqmax;margin:-100cqmax 0 0 -100cqmax;background:repeating-conic-gradient(rgba(110,160,255,.3) 0 4deg,transparent 4deg 14deg);mask-image:radial-gradient(closest-side,#000 8%,rgba(0,0,0,.5) 26%,transparent 52%);animation:acv-turn 50s linear infinite,acv-show .7s 3.3s both,acv-hide .3s 5.1s forwards}', '@keyframes acv-turn{to{transform:rotate(360deg)}}',
    '.acv-gem{position:absolute;left:50%;top:-.62em;z-index:3;width:1.25em;height:1.25em;margin-left:-.62em;transform:rotate(45deg);background:linear-gradient(135deg,#cfe1ff,#3e79f0 45%,#0f2f86);box-shadow:0 0 0 .14em #10151f,0 0 0 .22em var(--m3),0 0 1.6em .3em rgba(90,140,255,.9);animation:acv-gem .5s cubic-bezier(.3,1.6,.5,1) 3.3s both}', '@keyframes acv-gem{from{transform:rotate(-135deg) scale(0)}}',
    // Ⓑ 벽에 걸기
    '.acv-B{animation:acv-quake .36s linear 2.22s,acv-hide .3s 5.45s forwards}', '.acv-wall{position:absolute;inset:-12%;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));grid-template-rows:repeat(4,minmax(0,1fr));gap:3.4cqh;padding:4cqh;background:radial-gradient(circle,rgba(255,255,255,.05) .3cqh,transparent .34cqh) 0 0/4cqh 4cqh,linear-gradient(#1a212d,#10151e);transform-origin:50% 37.5%;animation:acv-zoom 1.5s cubic-bezier(.6,0,.2,1) .35s both,acv-show .3s both}', '@keyframes acv-zoom{to{transform:translateY(5.5cqh) scale(1.95)}}',
    '.acv-wp{position:relative;display:grid;place-items:center;align-content:center;gap:1cqh;border-radius:1cqh;background:linear-gradient(170deg,#1d2532,#0c1018);box-shadow:inset 0 0 0 .5cqh var(--m),0 1cqh 2cqh rgba(0,0,0,.5);font-size:7cqh;line-height:1}', '.acv-wp>div{color:#dbe5f7;font-size:2.3cqh;font-weight:700;line-height:1.2}', '.acv-wp.acv-no{background:rgba(0,0,0,.28);box-shadow:inset 0 0 0 .25cqh rgba(255,255,255,.12)}', '.acv-wp .acv-sc{width:1.5cqh;height:1.5cqh;font-size:2.4cqh;animation:acv-screw .34s 2.45s both}',
    '.acv-me{z-index:3;animation:acv-hang .5s cubic-bezier(.6,0,.8,.4) 1.75s both}', '@keyframes acv-hang{from{transform:scale(3.4) rotate(-9deg);opacity:0}30%{opacity:1}}', '.acv-spot{position:absolute;inset:0;background:radial-gradient(82cqh 62cqh at 50% 40%,transparent 46%,rgba(3,5,10,.9));animation:acv-show .6s 1.1s both}', '.acv-cap{position:absolute;left:0;right:0;bottom:6%;color:#ccd7ee;text-align:center;font-size:max(13px,3cqh);animation:acv-show .4s 2.9s both}', '.acv-cap .acv-n{color:var(--m3);font-size:1.5em;font-weight:800;line-height:1.3;text-shadow:0 .3cqh 1.4cqh #000}',
    '@media (prefers-reduced-motion:reduce){.acv-big{display:none}.acv-alt{display:block}.acv-sm .acv-pl,.acv-slip,.acv-led{animation:acv-show .3s both,acv-hide .3s 4.4s forwards!important}.acv-sm .acv-sc,.acv-sheen::after,.acv-dot,.acv-se{animation:none!important}}',
  ];
}

/** 글에 싣는 것 — 자리와 스위치까지. 라이브 방송 글이면 방송 화면에, 아니면 무대에 맞춘다. 좁은 화면에서는 단추 줄 아래로 */
function messageRules({ stagePct = 60, sideW = 28, textPct = 25 } = {}) {
  const A = '.sim-vn-frame', L = `${A}.sim-vn-live`, F = `${A}.sim-vn-full`;
  return [
    ...switchRules(A), ...gateRules(), `${A}:not(.sim-vn-full) .sim-vn-screen{position:relative}`,
    `.acv-fxs{top:0;left:0;right:0;height:${stagePct}%}`, `${L}:not(.sim-vn-full) .acv-fxs{top:13px;left:13px;right:13px;height:calc(${stagePct}% - 14px)}`, `${F} .acv-fxs{height:auto;bottom:0;border-radius:0}`, `${L}.sim-vn-full .acv-fxs{top:19px;left:19px;bottom:19px;right:calc(${textPct}% + 19px)}`,
    `${F}:not(.sim-vn-center):not(.sim-vn-hidebox):not(.sim-vn-live) :is(.acv-sm,.acv-slips){right:calc(${sideW}% + 22px)}`, `${L} :is(.acv-sm,.acv-slips){top:92px}`, `@media (max-width:640px){${F} :is(.acv-sm,.acv-slips){top:80px;right:10px!important}}`,
    ...plateRules(), ...popRules(),
  ];
}
/** VN이 아닌 봇의 한 줄 */
const stripRules = () => [
  ...plateRules(), '.acv-strip{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;font-size:13px}', '.acv-strip .acv-pl{max-width:100%}', '.acv-mv .acv-pl{animation:acv-in .5s cubic-bezier(.3,1.35,.5,1) both}', '.acv-mv .acv-pl:nth-child(2){animation-delay:.15s}', '.acv-mv .acv-pl:nth-child(n+3){animation-delay:.3s}', '@keyframes acv-in{from{opacity:0;transform:translateY(-14px) rotate(-2deg)}}',
  '@media (prefers-reduced-motion:reduce){.acv-mv .acv-pl{animation:none}}',
];

// ── 업적 앱 (게임 패널 · 태블릿) ─────────────────────────────

const AT = ':is(#sc-game,#sc-ach)';   // sc-ach = 패널 위에 뜨는 알림 칸. 패널을 다시 그려도 안 끊기게 밖에 둔다
const APP_CSS = `
${[...plateRules(), ...popRules()].map((x) => (x.startsWith('@media') ? x.replace(/([{}])\./g, `$1${AT} .`) : x.startsWith('@') ? x : `${AT} ${x.replace(/\}\./g, `}${AT} .`)}`)).join('\n')}
#sc-ach{position:fixed;inset:0;z-index:2147483200;pointer-events:none;font:14px/1.5 system-ui,'Apple SD Gothic Neo',sans-serif}#sc-ach *{box-sizing:border-box}#sc-ach.acv-lock{pointer-events:auto;cursor:pointer}#sc-ach .acv-fxs{inset:0;border-radius:0}#sc-ach :is(.acv-sm,.acv-slips){top:58px;right:34px}
#sc-game .acv{--al:var(--sct-line,#2f3e60);--ad:var(--sct-dim,#a0aec8);--ac:var(--sct-accent,#8fb4ff);--aw:var(--sct-warn,#ffd98a);--ab:var(--sct-board,#0b1326);color-scheme:only dark;color:var(--sct-ink,#eef2fa);font-size:13px;word-break:keep-all}
#sc-game .acv-sum{display:flex;flex-wrap:wrap;align-items:center;gap:10px 26px;margin-bottom:14px;padding:13px 18px;border:1px solid var(--al);border-radius:10px;background:var(--ab)}
#sc-game .acv-all{color:var(--aw);font-size:26px;font-weight:800;line-height:1.2}#sc-game .acv-sum span.acv-tn{color:var(--ad);font-size:14px}#sc-game .acv-tn b{margin-left:5px;color:var(--sct-ink,#eef2fa);font-size:17px}#sc-game .acv-tn::before{content:"";display:inline-block;width:11px;height:11px;margin-right:7px;border-radius:3px;background:linear-gradient(135deg,var(--m3),var(--m));vertical-align:-.05em}
#sc-game .acv-soon{flex-basis:100%;color:var(--aw);font-size:14px}
#sc-game .acv-chips{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:6px}#sc-game .acv button.acv-chip{padding:6px 13px;border:1px solid var(--al);border-radius:8px;background:var(--sct-chip,#24314f);color:inherit;font:inherit;font-size:14px;font-weight:600;cursor:pointer}#sc-game .acv button.acv-chip.acv-on{border-color:var(--aw);background:#2b2413;color:var(--aw)}#sc-game .acv-gap{flex:1}
#sc-game .acv-gh{display:flex;align-items:baseline;gap:10px;margin:18px 0 9px;color:var(--ac);font-size:15.5px;font-weight:700}#sc-game .acv-gh span{color:var(--ad);font-size:13px;font-weight:400}
#sc-game .acv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
#sc-game .acv button.acv-it{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;min-height:166px;padding:16px 9px 11px;border:0;border-radius:11px;background:linear-gradient(170deg,#1d2532,#0b0f17 65%,#161d29);box-shadow:inset 0 0 0 2px var(--m),inset 0 0 0 3px #04060a,0 4px 12px rgba(0,0,0,.4);color:#eef2fa;font:inherit;line-height:1.4;text-align:center;cursor:pointer}
#sc-game .acv button.acv-it.acv-on{outline:2px solid var(--aw);outline-offset:2px}#sc-game .acv-it .acv-md{font-size:16px}#sc-game .acv-it b{font-size:14.5px;line-height:1.35}#sc-game .acv-it .acv-dd{color:#a9b8d8;font-size:13px}#sc-game .acv-it .acv-ft{margin-top:auto;color:var(--m3);font-size:13px}
#sc-game .acv-it::before,#sc-game .acv-it::after{content:"";position:absolute;top:8px;width:9px;height:9px;border-radius:50%;background:${SCREW(38)}}#sc-game .acv-it::before{left:8px}#sc-game .acv-it::after{right:8px;transform:rotate(50deg)}
#sc-game .acv button.acv-t3.acv-got1{box-shadow:inset 0 0 0 2px var(--m),inset 0 0 0 3px #04060a,0 0 22px rgba(79,134,255,.45)}#sc-game .acv button.acv-t2.acv-got1{box-shadow:inset 0 0 0 2px var(--m),inset 0 0 0 3px #04060a,0 0 16px rgba(232,178,62,.22)}
#sc-game .acv button.acv-no1,#sc-game .acv button.acv-away1{background:rgba(3,7,18,.55);box-shadow:inset 0 0 0 1px var(--al)}#sc-game .acv button.acv-away1{box-shadow:inset 0 0 0 1px var(--m2)}#sc-game .acv-no1::before,#sc-game .acv-no1::after{background:#0a1228;box-shadow:inset 0 0 0 1px var(--al)}#sc-game .acv-no1 .acv-md{background:#081024;box-shadow:0 0 0 2px var(--al)}#sc-game .acv-no1 .acv-md span{filter:grayscale(1) brightness(.62)}#sc-game .acv-no1 b{color:var(--ad)}#sc-game .acv-away1 .acv-md{box-shadow:0 0 0 2px var(--m2)}#sc-game .acv-away1 .acv-md span{filter:grayscale(.55) brightness(.85)}
#sc-game .acv-bar{position:relative;width:82%;height:8px;margin-top:auto;background:radial-gradient(circle,#1a2850 2.6px,transparent 3.1px) 0 0/8px 8px}#sc-game .acv-bar i{position:absolute;inset:0 auto 0 0;background:radial-gradient(circle,var(--aw) 2.6px,transparent 3.2px) 0 0/8px 8px}
#sc-game .acv-tag{padding:0 8px;border-radius:7px;background:#33204a;color:#ffb3bd;font-size:12px;line-height:20px}#sc-game .acv-new{position:absolute;top:-6px;right:-5px;z-index:2;padding:0 8px;border-radius:9px;background:var(--sct-bad,#ff9d9d);color:#3d0a14;font-size:11.5px;font-weight:700;line-height:20px}
#sc-game .acv-det{position:sticky;bottom:-16px;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:14px -4px 0;padding:12px 16px;border-top:1px solid var(--al);background:var(--sct-bar,#0b1120);box-shadow:0 -10px 24px rgba(0,0,0,.4)}#sc-game .acv-det .acv-md{font-size:14px}#sc-game .acv-det>.acv-dt{flex:1 1 180px;min-width:0}#sc-game .acv-dt b{display:block;font-size:16px}#sc-game .acv-dt b span{margin-left:7px;color:var(--m3);font-size:13px}#sc-game .acv-dt span.acv-dd{color:var(--ad);font-size:14px}#sc-game .acv-det .acv-when{color:var(--aw);font-size:14px;text-align:right}#sc-game .acv-when small{display:block;color:var(--ad);font-size:12.5px}
#sc-game .acv-list .acv-grid{grid-template-columns:1fr;gap:6px}#sc-game .acv-list button.acv-it{flex-direction:row;gap:14px;min-height:0;padding:9px 32px;text-align:left}#sc-game .acv-list .acv-it .acv-md{font-size:11px}#sc-game .acv-list .acv-it b{flex:0 0 190px}#sc-game .acv-list .acv-it .acv-dd{flex:1}#sc-game .acv-list .acv-it .acv-ft{margin:0}#sc-game .acv-list .acv-bar{flex:0 0 140px;margin:0}
@media (max-width:640px){#sc-game .acv-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#sc-game .acv-list button.acv-it{flex-wrap:wrap;gap:4px 12px;padding:9px 26px}#sc-game .acv-list .acv-it b{flex:1 1 55%}#sc-game .acv-det{bottom:-11px}}
`.trim();

const money = (n) => (Number.isInteger(n) ? String(n) : (Math.round(n * 10) / 10).toFixed(1)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** 업적 앱. view = achieve.achView, ui = { group, list, pick, fresh: [방금 이룬 id], led } */
function appHtml(view, ui = {}) {
  const { cfg } = view, H = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), group = view.groups.includes(ui.group) ? ui.group : null, fresh = new Set(ui.fresh || []);
  const foot = (x) => (x.state === 'got' ? x.at || '이뤘어요' : x.state === 'away' ? '다른 채팅에서' : x.veil ? '숨은 업적' : '');
  const item = (x) => `<button type="button" class="acv-it acv-t${x.tier} ${{ got: 'acv-got1', away: 'acv-away1', none: 'acv-no1' }[x.state]}${x.id === ui.pick ? ' acv-on' : ''}" data-acv-pick="${H(x.id)}">${fresh.has(x.id) ? '<span class="acv-new">새로</span>' : ''}<span class="acv-md"><span>${H(x.icon)}</span></span><b>${H(x.name)}</b><span class="acv-dd">${H(x.desc)}</span>${x.modes.length && !x.veil ? `<span class="acv-tag">${H(x.modes.join(' · '))} 난이도</span>` : ''}${x.bar ? `<span class="acv-bar"><i style="width:${Math.max(0, Math.min(100, x.bar.need > 0 ? x.bar.have / x.bar.need * 100 : 0)).toFixed(1)}%"></i></span>` : foot(x) ? `<span class="acv-ft">${H(foot(x))}</span>` : ''}</button>`;
  const x = view.items.find((q) => q.id === ui.pick), past = x ? x.past.filter((m) => m !== x.mode) : [];
  const when = x && (x.state === 'got' ? `${x.at ? `${x.at}에 이뤘어요` : '이뤘어요'}` : x.state === 'away' ? '이 채팅에서는 아직이에요' : x.shut ? '이 난이도에서는 못 이뤄요' : x.bar ? `${money(x.bar.have)} / ${money(x.bar.need)}` : x.veil ? '이루면 이름이 나와요' : view.soon ? '다음 답부터 채워져요' : '아직이에요');
  const sub = x && [x.mode ? `${x.mode} 난이도` : '', past.length ? `다른 채팅: ${past.join(' · ')} 난이도` : ''].filter(Boolean).join(' · ');
  return `<div class="acv${ui.list ? ' acv-list' : ''}"><div class="acv-sum"><b class="acv-all${ui.led ? ' sct-led sct-led-l' : ''}">${view.got} / ${view.total}</b>${view.tiers.map((t, i) => (t.all ? `<span class="acv-tn acv-t${i}">${H(t.name)}<b>${t.n}</b></span>` : '')).join('')}${view.soon ? '<span class="acv-soon">지금까지 이룬 것은 다음 답부터 채워져요</span>' : ''}</div>`
    + `<div class="acv-chips">${view.groups.length > 1 ? [null, ...view.groups].map((g) => `<button type="button" class="acv-chip${g === group ? ' acv-on' : ''}" data-acv-group="${H(g ?? '')}">${H(g ?? '전체')}</button>`).join('') : ''}<span class="acv-gap"></span><button type="button" class="acv-chip${ui.list ? ' acv-on' : ''}" data-acv-list>줄로 보기</button></div>`
    + view.groups.filter((g) => !group || g === group).map((g) => { const all = view.items.filter((q) => q.group === g), off = all.filter((q) => q.shut), m = [...all.filter((q) => !q.shut), ...off]; return `<div class="acv-gh">${H(g)}<span>${m.filter((q) => q.state === 'got').length} / ${m.length - off.length}${off.length ? ` · 다른 난이도 ${off.length}` : ''}</span></div><div class="acv-grid">${m.map(item).join('')}</div>`; }).join('')
    + (x ? `<div class="acv-det acv-t${x.tier}"><span class="acv-md"><span>${H(x.icon)}</span></span><div class="acv-dt"><b>${H(x.name)}<span>${H(cfg.names[x.tier])}</span></b><span class="acv-dd">${H(x.desc)}</span></div><div class="acv-when">${H(when)}${sub ? `<small>${H(sub)}</small>` : ''}</div></div>` : '') + '</div>';
}

module.exports = { MS, LOCK, framesOf, popsHtml, stripHtml, messageRules, stripRules, APP_CSS, appHtml, smallHtml, bigHtml, plateRules, popRules };
