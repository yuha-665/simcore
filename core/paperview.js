// 🧾 결과 종이 — 그림 (v1.64.0). 규칙은 papers.js. 모양: 바이오로이드/시안/결과창-시안.html
//   · 글에 얹는 것은 후원 연출 · 업적과 같은 스위치(--simcast)와 같은 문지기(어댑터 castShow)를 쓴다. 그래서 겉껍데기 클래스가 cfx-w · cfx-cue다.
//   · 크기의 자는 --u 하나 — 무대 높이의 1%, 좁으면 폭의 1.5%. 메시지의 style 속성에는 --변수를 안 쓴다(리수가 거를 수 있다).
//   · 테마가 메시지 글에 입히는 색 · 여백을 이기려고 규칙마다 앞에 .ppr를 붙인다(rules).

const { esc, gateRules } = require('./castfx');
const { sw, switchRules, STEPS } = require('./streamview');

const MS = { receipt: 8200, box: 5300, memo: 3400, cert: 12000 }, LONG = 6500;   // 글 위에서 다 끝나기까지. LONG = 띠가 달린 상자
const LOCK = { receipt: 7600, box: 4500, memo: 0, cert: 11400 };                 // 이 안에 누르면 걷힌다
const SOUND = (d) => (d.look === 'box' ? (d.badge ? 'crateup' : 'crate') : d.look === 'memo' ? 'note' : d.look === 'cert' ? 'deed' : d.stamp?.[1] || !d.stamp ? 'paperlow' : 'paper');

const seeded = (s) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const row = ([a, b]) => `<div class="ppr-li"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
const rowsOf = (d) => (d.rows || []).map((r) => (r === 0 ? '<div class="ppr-hl"></div>' : row(r))).join('');
const stampOf = (d) => (d.stamp ? `<div class="ppr-seal${d.stamp[1] ? ' ppr-blue' : ''}">${esc(d.stamp[0])}</div>` : '');
const pct = (a, b) => Math.max(0, Math.min(100, b > 0 ? a / b * 100 : 0)).toFixed(1);
const gaugeOf = (d) => (d.gauge ? `<div class="ppr-fill"><i style="width:${pct(...d.gauge)}%"></i></div>` : '');
/** 막대 — 가장 긴 것을 끝까지. 0 아래는 빗금 */
function barsOf(d) {
  if (!d.bars) return '';
  const top = Math.max(1, ...d.bars.map((b) => Math.abs(b[1])));
  return `<div class="ppr-bars">${d.bars.map(([name, v, show], i) => `<div class="ppr-br${i === d.bars.length - 1 ? ' ppr-now' : ''}${v < 0 ? ' ppr-neg' : ''}"><span>${esc(name)}</span><div><i style="width:${pct(Math.abs(v), top)}%"></i></div><b>${esc(show)}</b></div>`).join('')}</div>`;
}
const headOf = (d) => `<div class="ppr-hd">${esc(d.title)}</div>${d.sub ? `<div class="ppr-c">${esc(d.sub)}</div>` : ''}`;

const receiptBody = (d) => `<div class="ppr-rc${d.stamp?.[1] ? ' ppr-cold' : ''}">${headOf(d)}${d.badge ? `<div class="ppr-gold">★ ${esc(d.badge)}</div>` : ''}${d.rows ? `<div class="ppr-hl"></div>${rowsOf(d)}` : ''}`
  + (d.total ? `<div class="ppr-hl"></div><div class="ppr-to"><span>${esc(d.total[0])}</span><em>${esc(d.total[1])}</em></div>` : '') + barsOf(d)
  + `<div class="ppr-ft"><div class="ppr-code"></div>${d.note ? `<div class="ppr-by">${esc(d.note)}</div>` : ''}</div>${stampOf(d)}</div>`;
const billBody = (d) => `<div class="ppr-bill"><div class="ppr-bh"><b>${esc(d.title)}</b><span>${esc(d.sub || '')}</span></div>${d.total ? `<div class="ppr-big">${esc(`${d.total[0]} ${d.total[1]}`.trim())}</div>` : ''}${gaugeOf(d)}${rowsOf(d)}${d.note ? `<div class="ppr-by">${esc(d.note)}</div>` : ''}${stampOf(d)}</div>`;
const memoBody = (d) => `<div class="ppr-memo"><b>${esc(d.title)}</b>${d.sub ? `<div>${esc(d.sub)}</div>` : ''}${rowsOf(d)}${gaugeOf(d)}</div>`;
const oldBody = (d) => `<div class="ppr-iou"><div class="ppr-it">${esc(d.old.title || '')}</div><div>${esc(d.old.text || '')}</div>${d.old.amount ? `<div class="ppr-am">${esc(d.old.amount)}</div>` : ''}${d.old.more ? `<div>${esc(d.old.more)}</div>` : ''}<div class="ppr-if"><span>${esc(d.old.sign || '')}</span><span>(인)</span></div>${stampOf(d)}</div>`;
/** 증명서. pic(그림 이름) → 주소('' 이면 사진에서 뺀다) */
function certBody(d, pic) {
  const who = (d.photo?.people || []).map(([img, x, y]) => [pic(img), x, y]).filter(([u]) => u), n = who.length, bg = n && d.photo.bg ? pic(d.photo.bg) : '';
  // 얼굴 자리 맞추기 — 그림 한 장이 칸 하나. 두 눈 사이가 칸의 가운데 · 위에서 42%에 온다(그림의 가로세로비를 몰라도 되게 폭만 정한다)
  const photo = n ? `<div class="ppr-pho"><div class="ppr-ph ppr-ph${n}">${bg ? `<img class="ppr-bg" alt="" src="${bg}">` : ''}${who.map(([u, x, y]) => `<div class="ppr-fc"><img alt="" src="${u}" style="left:50%;top:42%;transform:translate(-${Number(x).toFixed(1)}%,-${Number(y).toFixed(1)}%)"></div>`).join('')}</div>${d.photo.note ? `<div class="ppr-by">${esc(d.photo.note)}</div>` : ''}</div>` : '';
  return `<div class="ppr-cert"><div class="ppr-fr"><div class="ppr-no">${esc(d.sub || '')}</div><div class="ppr-ct">${esc(d.title)}</div><div class="ppr-tx">${esc(d.text || '')}${d.amount ? `<div class="ppr-ca">${esc(d.amount)}</div>` : ''}${esc(d.more || '')}</div>${photo}`
    + `${d.sign ? `<div class="ppr-sg"><div class="ppr-ink">${'<i></i>'.repeat(8)}</div>${esc(d.sign)}</div>` : ''}${d.seal ? `<div class="ppr-wax">${esc(d.seal).replace(/\s+/, '<br>')}</div>` : ''}</div></div>`;
}

/** 화면에 뜨는 한 장. hold = 누를 때까지 남는다(태블릿) */
function showHtml(d, { hold = false, pic = () => '' } = {}) {
  const cls = `ppr ppr-l-${d.look}${hold && LOCK[d.look] && d.look !== 'box' ? '' : ' ppr-auto'}${d.badge ? ' ppr-long' : ''}${d.old ? ' ppr-torn' : ''}`, dark = '<div class="ppr-dk"></div>', tip = '<div class="ppr-tip">눌러서 닫기</div>';
  if (d.look === 'memo') return `<div class="${cls}">${memoBody(d)}</div>`;
  if (d.look === 'box') return `<div class="${cls}">${dark}<div class="ppr-q${d.stamp ? ' ppr-hit' : ''}"><div class="ppr-belt"></div><div class="ppr-box"><div class="ppr-kb"></div><div class="ppr-tape"></div>${d.icon ? `<div class="ppr-mark"><div>${esc(d.icon)}</div>위쪽 ↑<br>취급 주의</div>` : ''}${billBody(d)}</div></div>${d.badge ? `<div class="ppr-rank">${esc(d.badge)}</div>` : ''}</div>`;
  if (d.look === 'cert') {
    const old = d.old ? oldBody(d) : '';
    return `<div class="${cls}">${dark}<div class="ppr-glow"></div><div class="ppr-q${d.old && d.stamp ? ' ppr-hit' : ''}">${certBody(d, pic)}${old ? `<div class="ppr-half ppr-ha"><div>${old}</div></div><div class="ppr-half ppr-hz"><div>${old}</div></div>` : ''}</div><div class="ppr-bits">${'<i></i>'.repeat(BITS)}</div>${tip}</div>`;
  }
  return `<div class="${cls}">${dark}<div class="ppr-slot"></div><div class="ppr-q${d.stamp && !d.stamp[1] ? ' ppr-hit' : ''}"><div class="ppr-rw"><div class="ppr-rr">${receiptBody(d)}</div></div></div>${tip}</div>`;
}

/** 뜰 차례 [{ p, k, html, ms, lock, snd, own }] — 업적의 framesOf와 같은 꼴. hold면 영수증 · 증명서는 ms 0(누를 때까지) */
function framesOf(pops, { hold = false, pic } = {}) {
  const list = [...pops.list].sort((a, b) => a.p - b.p);
  return list.map((d) => { const stay = hold && (d.look === 'receipt' || d.look === 'cert'), ms = stay ? 0 : d.look === 'box' && d.badge ? LONG : MS[d.look]; return { p: d.p, k: 'ppr', html: showHtml(d, { hold, pic }), ms, lock: stay ? Infinity : d.look === 'box' && d.badge ? LONG - 800 : LOCK[d.look], snd: SOUND(d), own: 'ppr' }; });
}
/** 글에 얹을 조각 → { html, shows }. 옵션은 achview.popsHtml과 같다 */
function popsHtml(pops, { pages = 1, at = 0, fresh = false, from = 0, done = null, playing = null, pic } = {}) {
  const all = framesOf(pops, { pic }), end = Math.max(0, pages - 1), shows = all.map((e, i) => ({ n: from + i, k: e.k, r: e.p ? end : 0, d: 0, ms: e.ms, lock: e.lock, snd: e.snd, own: e.own, quiet: !pops.cfg.sound }));
  const html = all.map((e, i) => ({ ...e, n: from + i, r: shows[i].r })).filter((e) => !done?.has(e.n))
    .map((e) => `<div class="cfx-w cfx-w-${e.n}${sw(e.r, e.p ? STEPS - 1 : 0, 0, at, fresh)}${playing === e.n ? ' sim-cast-play' : ''}"><i class="cfx-cue cfx-cue-${e.n}"></i><div class="cfx-in">${e.html}</div></div>`).join('');
  return { shows, html: `<div class="ppr-fxs">${html}<span class="cfx-snd"></span></div>` };
}
/** VN이 아닌 봇 — 상태창 앞에 종이를 그대로 놓는다 */
function stripHtml(pops) {
  return `<div class="ppr ppr-strip">${pops.list.map((d) => (d.look === 'memo' ? memoBody(d) : d.look === 'box' ? billBody(d) : d.look === 'receipt' ? receiptBody(d)
    : `<div class="ppr-rc">${headOf(d)}<div class="ppr-hl"></div><div class="ppr-c">${esc(d.text || '')}</div>${d.amount ? `<div class="ppr-am">${esc(d.amount)}</div>` : ''}<div class="ppr-c">${esc(d.more || '')}</div><div class="ppr-ft">${d.sign ? `<div class="ppr-by">${esc(d.sign)}</div>` : ''}</div>${stampOf(d)}</div>`)).join('')}</div>`;
}

// ── CSS ─────────────────────────────────────────────────────

const BITS = 30, u = (n) => `calc(var(--u)*${n})`, PAPER = 'linear-gradient(92deg,#e9e3d5,#fffdf6 12%,#fbf7ec 88%,#e4dccb)', SLIP = 'linear-gradient(92deg,#f3dd8f,#fff2bd 14% 88%,#eed27c)';
const BAR = `repeating-linear-gradient(90deg,#2a2430 0 ${u(0.32)},transparent ${u(0.32)} ${u(0.6)},#2a2430 ${u(0.6)} ${u(0.72)},transparent ${u(0.72)} ${u(1.3)},#2a2430 ${u(1.3)} ${u(1.8)},transparent ${u(1.8)} ${u(2.1)})`;
const TEAR = ['46% 0', '53% 12%', '45% 25%', '54% 39%', '46% 53%', '55% 67%', '47% 82%', '52% 100%'];
/** 규칙마다 앞에 .ppr를 — 쉼표로 이은 고르개는 안 쓴다 */
const own = (list) => list.map((x) => (x.startsWith('@') ? x : `.ppr ${x}`));

/** 종이 그 자체 — 글 · 패널 · 한 줄이 같이 쓴다 */
const paperRules = () => ['.ppr{--red:#c5173f;--blue:#2b57b0;text-align:left;text-indent:0;word-break:keep-all;color:#2a2430}', ...own([
  ':is(b,i,em,span){margin:0;padding:0;background:none;color:inherit;font-style:normal;text-indent:0}', 'img{margin:0;padding:0;border:0;border-radius:0;box-shadow:none;max-width:none}',
  `.ppr-rc{position:relative;box-sizing:border-box;padding:${u(2.6)} ${u(3.4)} ${u(3.4)};background:${PAPER};color:#2a2430;font-size:max(10px,${u(2.5)});line-height:1.45;font-variant-numeric:tabular-nums}`,
  '.ppr-hd{font-size:1.5em;font-weight:600;line-height:1.3;text-align:center}', '.ppr-c{text-align:center;color:#6d6470}', `.ppr-hl{height:0;margin:${u(1)} 0;border-top:${u(0.3)} dashed #a79f96}`,
  '.ppr-li{display:flex;align-items:baseline;gap:.5em}', `.ppr-li::before{content:"";order:1;flex:1;border-bottom:${u(0.25)} dotted #b6ada2}`, '.ppr-li b{order:2;font-weight:700;white-space:nowrap}',
  '.ppr-to{display:flex;align-items:baseline;justify-content:space-between;font-size:1.15em;font-weight:700}', '.ppr-to em{font:italic 400 1.75em/1.1 Impact,"Arial Black","Malgun Gothic",sans-serif}',
  '.ppr-bars{margin-top:.4em;color:#6d6470;font-size:.86em}', '.ppr-br{display:flex;align-items:center;gap:.7em}', '.ppr-br span{flex:0 0 4.2em}', '.ppr-br div{flex:1}', '.ppr-br b{flex:0 0 4.4em;font-weight:600;text-align:right}', `.ppr-br i{display:block;height:${u(1.5)};border-radius:${u(0.3)};background:#b8aea6}`,
  '.ppr-now i{background:var(--red)}', '.ppr-cold .ppr-now i{background:var(--blue)}', `.ppr-neg.ppr-br i{background:repeating-linear-gradient(115deg,var(--blue) 0 ${u(0.5)},transparent ${u(0.5)} ${u(1)});box-shadow:inset 0 0 0 ${u(0.2)} var(--blue)}`,
  `.ppr-ft{margin-top:${u(1.6)};padding-top:${u(2.2)};min-height:${u(9.6)};border-top:${u(0.3)} dashed #a79f96}`, `.ppr-code{width:42%;height:${u(3.6)};background:${BAR}}`, '.ppr-by{font-size:.84em;color:#6d6470}',
  `.ppr-gold{display:table;margin:${u(0.5)} auto 0;padding:.1em .9em;border-radius:99px;background:linear-gradient(120deg,#8a5a10,#ffe9a8 40%,#d79a2c 60%,#fff2c4);color:#4a2f06;font-size:.95em;font-weight:800;box-shadow:0 ${u(0.3)} ${u(0.7)} rgba(0,0,0,.3)}`,
  `.ppr-seal{position:absolute;right:4%;bottom:${u(1.2)};display:grid;place-items:center;padding:.3em .5em;border:.13em solid var(--red);border-radius:.34em;outline:.05em solid var(--red);outline-offset:-.24em;color:var(--red);font:900 max(20px,${u(5.4)})/1.2 "Malgun Gothic",sans-serif;letter-spacing:.04em;white-space:nowrap;rotate:-12deg;mix-blend-mode:multiply}`, '.ppr-seal.ppr-blue{border-color:var(--blue);outline-color:var(--blue);color:var(--blue);rotate:-6deg}',
  `.ppr-bill{position:relative;box-sizing:border-box;padding:${u(2.2)} ${u(2.6)} ${u(2.6)};background:${SLIP};color:#33260c;font-size:max(10px,${u(2.6)});line-height:1.5}`, `.ppr-bh{display:flex;justify-content:space-between;margin-bottom:.4em;padding-bottom:.35em;border-bottom:${u(0.3)} solid #33260c;font-size:1.05em}`, '.ppr-big{font-size:1.75em;font-weight:700;line-height:1.3}',
  `.ppr-fill{height:${u(1.9)};margin:.3em 0 .5em;border:${u(0.25)} solid #33260c;padding:${u(0.25)}}`, '.ppr-fill i{display:block;height:100%;background:#33260c}', '.ppr-bill .ppr-by{margin-top:.5em;color:#5c4a1e}', `.ppr-memo{box-sizing:border-box;padding:${u(1.8)} ${u(2.2)};background:${SLIP};color:#33260c;font-size:max(11px,${u(2.5)});line-height:1.45}`, '.ppr-memo>b{display:block;font-size:1.25em}', `.ppr-memo .ppr-fill{height:${u(1.5)};margin:.5em 0 0}`,
  `.ppr-am{margin:${u(1.6)} 0;padding:${u(1)} 0;border-top:${u(0.25)} solid currentColor;border-bottom:${u(0.25)} solid currentColor;font-size:1.65em;font-weight:700;text-align:center}`,
])];

/** 화면에 뜨는 움직임 */
function showRules() {
  const r = seeded(21), K = ['#ffd76a', '#ff8fa8', '#8fc7ff', '#ffffff', '#b7f0c8'];
  return [
    '.ppr-fxs{position:absolute;inset:0;z-index:6;overflow:hidden;container-type:size;pointer-events:none}', '.ppr-fxs .ppr{position:absolute;inset:0;--u:min(1cqh,1.5cqw);--T:2.55s}', '.ppr-fxs .ppr:not(.ppr-torn){--T:0s}',
    ...paperRules(),
    ...own([
      '.ppr-dk{position:absolute;inset:0;background:rgba(3,6,18,.7);animation:ppr-show .3s both}', '.ppr-q{position:absolute;inset:0}', '.ppr-q.ppr-hit{animation:ppr-quake .32s linear 2.84s}', `.ppr-tip{position:absolute;right:${u(2.4)};bottom:${u(1.8)};color:#cdd8f3;font-size:max(12px,${u(2)});text-shadow:0 1px 4px #000;animation:ppr-show .4s 3.4s both}`,
      // 영수증
      `.ppr-slot{position:absolute;z-index:3;left:50%;top:0;translate:-50% 0;width:${u(62)};height:${u(4.4)};border-radius:0 0 ${u(1.4)} ${u(1.4)};background:linear-gradient(#39435c,#171d30 70%,#0a0e1c);box-shadow:0 ${u(1)} ${u(2)} rgba(0,0,0,.6),inset 0 ${u(-0.5)} 0 #04060e;animation:ppr-slot .28s ease-out both}`, `.ppr-slot::after{content:"";position:absolute;right:${u(2)};top:${u(1.3)};width:${u(1.3)};height:${u(1.3)};border-radius:50%;background:#7dffb0;box-shadow:0 0 ${u(1.2)} #7dffb0}`,
      `.ppr-rw{position:absolute;left:50%;top:${u(3.8)};bottom:0;box-sizing:border-box;width:${u(62)};translate:-50% 0;padding:0 ${u(4)};overflow:hidden}`, `.ppr-rr{transform-origin:50% 0;filter:drop-shadow(0 ${u(1.2)} ${u(1.6)} rgba(0,0,0,.5));animation:ppr-print 1.9s steps(14) .35s both,ppr-rip .4s cubic-bezier(.3,1.5,.5,1) 2.3s forwards}`,
      '.ppr-seal{animation:ppr-seal .26s cubic-bezier(.5,0,.8,.4) 2.6s both}', '.ppr-gold{animation:ppr-seal .3s 3s both}',
      // 상자
      `.ppr-belt{position:absolute;left:-5%;right:-5%;top:calc(50% + ${u(29)});height:${u(6.4)};background:repeating-linear-gradient(90deg,#1b2029 0 ${u(3)},#0b0e14 ${u(3)} ${u(3.6)});box-shadow:inset 0 ${u(0.5)} 0 #3c4554,0 ${u(1.6)} ${u(3)} #000;animation:ppr-belt .6s linear both}`,
      `.ppr-box{position:absolute;left:50%;top:calc(50% - ${u(35)});width:${u(66)};height:${u(64)};margin-left:${u(-33)};animation:ppr-come .6s cubic-bezier(.2,.8,.3,1) both,ppr-go .55s cubic-bezier(.6,0,.9,.5) 4.6s forwards}`,
      `.ppr-kb{position:absolute;inset:0;border-radius:${u(0.8)};background:linear-gradient(90deg,rgba(0,0,0,.18),transparent 12% 88%,rgba(0,0,0,.24)),repeating-linear-gradient(90deg,rgba(90,55,20,.1) 0 ${u(0.4)},transparent ${u(0.4)} ${u(1.1)}),linear-gradient(#c99a62,#ad7c45);box-shadow:inset 0 0 0 ${u(0.3)} rgba(80,48,16,.5),0 ${u(2)} ${u(3)} rgba(0,0,0,.45)}`, `.ppr-kb::before{content:"";position:absolute;left:0;right:0;top:0;height:${u(13)};background:linear-gradient(rgba(255,255,255,.12),transparent);border-bottom:${u(0.35)} solid rgba(80,48,16,.55)}`,
      `.ppr-mark{position:absolute;right:${u(2.6)};top:${u(17)};color:rgba(70,40,12,.78);font-size:max(10px,${u(2.7)});font-weight:800;line-height:1.35;text-align:center}`, '.ppr-mark div{font-size:2.6em;line-height:1.15;filter:sepia(1) saturate(.6) brightness(.7)}',
      '.ppr-tape{position:absolute;left:42%;top:0;width:16%;height:100%;background:linear-gradient(90deg,rgba(255,240,205,.36),rgba(255,248,226,.6) 45%,rgba(255,240,205,.34));transform-origin:50% 0;animation:ppr-tape .3s ease-in .7s both}',
      `.ppr-box .ppr-bill{position:absolute;left:${u(3)};top:${u(8)};width:${u(44)};rotate:-2deg;box-shadow:0 ${u(1)} ${u(1.6)} rgba(0,0,0,.4);animation:ppr-slap .24s cubic-bezier(.5,0,.8,.4) 1.15s both}`, `.ppr-box .ppr-seal{right:${u(-16)};bottom:${u(-11)};font-size:max(20px,${u(6.6)});animation-delay:2.62s}`, '.ppr-box .ppr-fill i{transform-origin:0 50%;animation:ppr-fill .55s ease-out 1.5s both}',
      `.ppr-rank{position:absolute;left:50%;top:calc(50% - ${u(46)});translate:-50% 0;padding:.5em 1.6em;color:#4a2f06;font-size:max(13px,${u(3.6)});font-weight:800;white-space:nowrap;background:linear-gradient(120deg,#8a5a10,#ffe9a8 30%,#d79a2c 55%,#fff2c4 78%,#b47a1c);clip-path:polygon(0 0,100% 0,97% 50%,100% 100%,0 100%,3% 50%);animation:ppr-seal .32s 3.2s both,ppr-gone .3s 5.6s forwards}`,
      // 쪽지
      `.ppr-memo{position:absolute;right:${u(4)};top:${u(12)};width:min(${u(46)},92cqw);rotate:1.6deg;box-shadow:0 ${u(1.2)} ${u(2.4)} rgba(0,0,0,.5);animation:ppr-slip .36s cubic-bezier(.2,.9,.3,1.1) both,ppr-back .3s ease-in 2.9s forwards}`,
      // 증명서
      '.ppr-glow{position:absolute;inset:0;background:radial-gradient(60% 70% at 50% 50%,rgba(255,214,130,.55),transparent 70%);animation:ppr-show 1s var(--T) both}',
      `.ppr-half{position:absolute;left:50%;top:50%;width:${u(60)};height:${u(82)};margin:${u(-41)} 0 0 ${u(-30)}}`, `.ppr-ha{clip-path:polygon(0 0,${TEAR.join(',')},0 100%);animation:ppr-ta .75s cubic-bezier(.5,0,.9,.6) 2.45s forwards}`, `.ppr-hz{clip-path:polygon(100% 0,${TEAR.join(',')},100% 100%);animation:ppr-tz .75s cubic-bezier(.5,0,.9,.6) 2.45s forwards}`, '.ppr-half>div{height:100%;animation:ppr-drop .5s cubic-bezier(.3,1.2,.5,1) both}',
      `.ppr-iou{position:relative;box-sizing:border-box;height:100%;padding:${u(5)};background:radial-gradient(${u(12)} ${u(9)} at 82% 16%,rgba(120,80,30,.26),transparent 70%),radial-gradient(${u(20)} ${u(14)} at 12% 88%,rgba(120,80,30,.22),transparent 70%),linear-gradient(100deg,#d9c49b,#eadbb8 40%,#d6bf92);color:#3a2a17;font:max(11px,${u(2.8)})/1.75 Batang,"Nanum Myeongjo",serif;box-shadow:0 ${u(2.4)} ${u(4)} rgba(0,0,0,.6),inset 0 0 ${u(6)} rgba(110,70,20,.35)}`,
      `.ppr-it{margin-bottom:${u(2.4)};font-size:2em;font-weight:700;line-height:1.3;letter-spacing:.4em;text-indent:.4em;text-align:center}`, `.ppr-if{position:absolute;left:${u(5)};right:${u(5)};bottom:${u(5)};display:flex;justify-content:space-between}`, `.ppr-iou .ppr-seal{right:auto;bottom:auto;left:50%;top:54%;translate:-50% -50%;font-size:${u(14)};rotate:-16deg;animation-delay:1.35s}`,
      `.ppr-cert{position:absolute;left:50%;top:50%;box-sizing:border-box;width:min(${u(128)},94cqw);height:${u(84)};translate:-50% -50%;padding:${u(2)};background:linear-gradient(120deg,#fbf6e6,#fffef8 45%,#f4ecd4);color:#2b2a3a;box-shadow:0 0 ${u(9)} rgba(255,206,110,.55),0 ${u(2.4)} ${u(5)} rgba(0,0,0,.6);animation:ppr-cert .7s cubic-bezier(.2,1,.3,1) var(--T) both}`,
      `.ppr-fr{position:relative;box-sizing:border-box;height:100%;padding:${u(3.4)} ${u(4)};border:${u(0.5)} solid #b98a2e;outline:${u(0.18)} solid #b98a2e;outline-offset:${u(-1.5)};font:max(11px,${u(2.8)})/1.7 Batang,"Nanum Myeongjo",serif;text-align:center}`, `.ppr-fr::before{content:"";position:absolute;inset:0;background:repeating-radial-gradient(circle at 50% 46%,transparent 0 ${u(1.5)},rgba(185,138,46,.1) ${u(1.5)} ${u(1.7)});mask-image:radial-gradient(circle at 50% 46%,#000,transparent 62%)}`,
      '.ppr-no{color:#7d6a3e;font-size:.78em}', `.ppr-ct{margin:${u(0.6)} 0 ${u(2)};color:#7a5410;font-size:2.6em;font-weight:700;line-height:1.25;letter-spacing:.2em;text-indent:.2em}`, '.ppr-tx{position:relative;font-size:1.1em}', '.ppr-ca{color:#8c1b32;font-size:1.5em;font-weight:700}',
      `.ppr-sg{position:absolute;right:23%;bottom:${u(3)};width:${u(30)};color:#5c5442;font-size:.84em}`, `.ppr-ink{display:flex;height:${u(7)};margin:0 ${u(3)};transform:skewX(-24deg);animation:ppr-pen 1s ease-in-out calc(var(--T) + .95s) both}`, '.ppr-ink i{flex:1;height:100%;border:2px solid #1d2c66;border-bottom:0;border-radius:50% 50% 0 0/90% 90% 0 0;margin-left:-2px}', '.ppr-ink i:nth-child(2n){border-top:0;border-bottom:2px solid #1d2c66;border-radius:0 0 50% 50%/0 0 90% 90%;height:70%}', '.ppr-ink i:nth-child(3n){height:60%;margin-top:4%}', '.ppr-ink i:last-child{flex:2.4;height:36%}',
      `.ppr-wax{position:absolute;right:4%;bottom:${u(3)};display:grid;place-items:center;width:${u(17)};height:${u(17)};border-radius:47% 53% 51% 49%/52% 48% 53% 47%;background:radial-gradient(circle at 36% 30%,#ff7d86,#c5173f 42%,#7c0a25);box-shadow:0 ${u(0.8)} ${u(1.6)} rgba(0,0,0,.4),inset 0 0 0 ${u(1.5)} rgba(90,5,25,.35);color:#ffd9d2;font:900 ${u(3.6)}/1.15 "Malgun Gothic",sans-serif;text-shadow:0 ${u(-0.2)} 0 rgba(80,0,20,.7);animation:ppr-seal .28s cubic-bezier(.5,0,.8,.4) calc(var(--T) + 2.05s) both}`,
      `.ppr-pho{position:absolute;left:3%;bottom:${u(2)};padding:${u(1.2)} ${u(1.2)} ${u(0.8)};background:#fffdf6;rotate:-7deg;box-shadow:0 ${u(1)} ${u(2.4)} rgba(0,0,0,.42);font-family:"Malgun Gothic",sans-serif;animation:ppr-toss .45s cubic-bezier(.3,1.3,.5,1) calc(var(--T) + 2.5s) both}`, `.ppr-ph{position:relative;display:flex;width:${u(34)};height:${u(25)};margin-bottom:${u(0.6)};overflow:hidden;background:#8a94ad}`, `.ppr-ph1.ppr-ph{width:${u(26)}}`, `.ppr-ph4.ppr-ph{flex-wrap:wrap}`,
      '.ppr-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}', '.ppr-fc{position:relative;flex:1 1 0;overflow:hidden}', `.ppr-fc>img{position:absolute;width:${u(48)};height:auto}`, `.ppr-ph1 .ppr-fc>img{width:${u(62)}}`, `.ppr-ph3 .ppr-fc>img{width:${u(40)}}`, '.ppr-ph4 .ppr-fc{flex:0 0 50%;height:50%}', `.ppr-ph4 .ppr-fc>img{width:${u(36)};top:46%!important}`,
      ...Array.from({ length: BITS }, (_, i) => `.ppr-bits i:nth-child(${i + 1}){left:${(r() * 100).toFixed(1)}%;background:${K[i % 5]};animation:ppr-f${i % 3} ${(2.8 + r() * 1.4).toFixed(2)}s linear calc(var(--T) + ${(2.1 + r() * 1.6).toFixed(2)}s) both}`), `.ppr-bits i{position:absolute;top:${u(-4)};width:${u(1.1)};height:${u(2)}}`,
    ]),
    '.ppr-l-cert .ppr-q.ppr-hit{animation-delay:1.58s}',
    // 저절로 걷힌다 — 글 위에서
    '.ppr-auto.ppr-l-receipt{animation:ppr-gone .35s ease-in 7.8s forwards}', '.ppr-auto.ppr-l-cert{animation:ppr-gone .4s ease-in 11.5s forwards}', '.ppr-auto.ppr-l-box{animation:ppr-gone .3s ease-in 5s forwards}', '.ppr-long.ppr-auto.ppr-l-box{animation-delay:6.1s}', '.ppr-long.ppr-l-box .ppr-box{animation-delay:0s,5.7s}',
    '@keyframes ppr-show{from{opacity:0}}', '@keyframes ppr-gone{to{opacity:0}}', '@keyframes ppr-slot{from{transform:translateY(-110%)}}', '@keyframes ppr-print{from{transform:translateY(-101%)}}', `@keyframes ppr-rip{to{transform:translateY(${u(1.4)}) rotate(-1.3deg)}}`, '@keyframes ppr-seal{from{opacity:0;transform:scale(2.8)}60%{opacity:1}}', '@keyframes ppr-quake{0%,100%{transform:none}20%{transform:translate(-6px,3px)}40%{transform:translate(5px,-3px)}60%{transform:translate(-4px,-2px)}80%{transform:translate(3px,2px)}}',
    `@keyframes ppr-belt{from{background-position-x:${u(-60)}}}`, '@keyframes ppr-come{from{transform:translateX(-105cqw)}}', '@keyframes ppr-go{to{transform:translateX(105cqw)}}', '@keyframes ppr-tape{from{transform:scaleY(0)}}', '@keyframes ppr-slap{from{transform:scale(1.9) rotate(9deg);opacity:0}}', '@keyframes ppr-fill{from{transform:scaleX(.45)}}', `@keyframes ppr-slip{from{transform:translateX(${u(70)}) rotate(12deg)}}`, `@keyframes ppr-back{to{transform:translateX(${u(70)})}}`,
    `@keyframes ppr-drop{from{transform:translateY(-100cqh) rotate(-9deg)}}`, `@keyframes ppr-ta{70%{opacity:1}to{transform:translate(-46cqw,${u(46)}) rotate(-24deg);opacity:0}}`, `@keyframes ppr-tz{70%{opacity:1}to{transform:translate(46cqw,${u(46)}) rotate(22deg);opacity:0}}`, '@keyframes ppr-cert{from{opacity:0;transform:scale(.86)}}', '@keyframes ppr-pen{from{clip-path:inset(-20% 100% -20% 0)}to{clip-path:inset(-20% -10% -20% 0)}}', '@keyframes ppr-toss{from{opacity:0;transform:translate(-20cqw,-40cqh) rotate(-34deg) scale(1.4)}}',
    ...[[-9, 420], [6, -380], [12, 640]].map(([x, d], i) => `@keyframes ppr-f${i}{to{transform:translate(${x}cqw,118cqh) rotate(${d}deg)}}`),
    // 좁은 화면 — 증명서의 사진과 서명을 줄인다
    `@container (max-aspect-ratio:1/1){.ppr .ppr-cert{height:${u(98)}}.ppr .ppr-ct{font-size:2em}.ppr .ppr-pho{left:50%;bottom:${u(19)};translate:-50% 0;rotate:-4deg}.ppr .ppr-sg{right:32%;width:${u(24)}}.ppr .ppr-ink{margin:0}.ppr .ppr-wax{width:${u(14)};height:${u(14)};font-size:${u(3)}}}`,
    '@media (prefers-reduced-motion:reduce){.ppr-fxs .ppr *{animation-duration:.01s!important;animation-delay:0s!important}.ppr-fxs .ppr-half,.ppr-fxs .ppr-bits,.ppr-fxs .ppr-belt{display:none}.ppr-fxs .ppr .ppr-box,.ppr-fxs .ppr .ppr-memo,.ppr-fxs .ppr .ppr-rank{animation:none!important}}',
  ];
}
/** 글에 싣는 것 — 자리와 스위치까지. 업적의 자리(achview.messageRules)와 같다 */
function messageRules({ stagePct = 60, textPct = 25 } = {}) {
  const A = '.sim-vn-frame', L = `${A}.sim-vn-live`, F = `${A}.sim-vn-full`;
  return [...switchRules(A), ...gateRules(), `${A}:not(.sim-vn-full) .sim-vn-screen{position:relative}`, ...showRules(),
    `.ppr-fxs{bottom:auto;height:${stagePct}%}`, `${A}:not(.sim-vn-full) .ppr-fxs .ppr-tip{display:none}`, `${L}:not(.sim-vn-full) .ppr-fxs{top:13px;left:13px;right:13px;height:calc(${stagePct}% - 14px)}`, `${F} .ppr-fxs{height:auto;bottom:0}`, `${L}.sim-vn-full .ppr-fxs{top:19px;left:19px;bottom:19px;right:calc(${textPct}% + 19px)}`];
}
const stripRules = () => [...paperRules(), '.ppr-strip{--u:5px;display:flex;flex-wrap:wrap;gap:14px;margin:10px 0}', '.ppr-strip>div{width:min(280px,100%);box-shadow:0 4px 14px rgba(0,0,0,.4)}'];

module.exports = { MS, LOCK, framesOf, popsHtml, stripHtml, showHtml, showRules, paperRules, messageRules, stripRules };
