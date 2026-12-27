// 🧾 결과 종이 — 그림 (v1.64.0). 규칙은 papers.js. 모양: 바이오로이드/시안/결과창-시안.html
//   · 글에 얹는 것은 후원 연출 · 업적과 같은 스위치(--simcast)와 같은 문지기(어댑터 castShow)를 쓴다. 그래서 겉껍데기 클래스가 cfx-w · cfx-cue다.
//   · 크기의 자는 --u 하나 — 무대 높이의 1%, 좁으면 폭의 1.5%. 메시지의 style 속성에는 --변수를 안 쓴다(리수가 거를 수 있다).
//   · 테마가 메시지 글에 입히는 색 · 여백을 이기려고 규칙마다 앞에 .ppr를 붙인다(rules).

const { esc, gateRules } = require('./castfx');
const { sw, lateOf, lateBox, switchRules, STEPS } = require('./streamview');
const { TINTS, tint } = require('./bondview');   // 💞 관계 카드의 단계 색 (v1.67.0)

const MS = { receipt: 8200, box: 5300, memo: 3400, cert: 12000, day: 5400, bond: 6800, photo: 6400 }, LONG = 6500;   // 글 위에서 다 끝나기까지. LONG = 띠가 달린 상자
const LOCK = { receipt: 7600, box: 4500, memo: 0, cert: 11400, day: 4900, bond: 6200, photo: 5900 };                 // 이 안에 누르면 걷힌다
const SOUND = (d) => (d.look === 'photo' ? 'snap' : d.look === 'bond' ? (d.badge ? 'bondtop' : 'bond') : d.look === 'box' ? (d.badge ? 'crateup' : 'crate') : d.look === 'memo' ? 'note' : d.look === 'cert' ? 'deed' : d.look === 'day' ? (d.lamps ? 'pagefest' : 'page') : d.stamp?.[1] || !d.stamp ? 'paperlow' : 'paper');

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
/** 사진 칸 { n 몇 명, html }. 그림 한 장이 칸 하나 — 두 눈 사이가 칸의 가운데 · 위에서 42%에 온다(그림의 가로세로비를 몰라도 되게 폭만 정한다) */
function shotOf(d, pic) {
  const who = (d.photo?.people || []).map(([img, x, y]) => [pic(img), x, y]).filter(([u]) => u), n = who.length, bg = d.photo?.bg ? pic(d.photo.bg) : '';
  return { n, html: `<div class="ppr-ph ppr-ph${n}">${bg ? `<img class="ppr-bg" alt="" src="${bg}">` : ''}${who.map(([u, x, y]) => `<div class="ppr-fc"><img alt="" src="${u}" style="left:50%;top:42%;transform:translate(-${Number(x).toFixed(1)}%,-${Number(y).toFixed(1)}%)"></div>`).join('')}</div>` };
}
/** 증명서. pic(그림 이름) → 주소('' 이면 사진에서 뺀다) */
function certBody(d, pic) {
  const shot = shotOf(d, pic), photo = shot.n ? `<div class="ppr-pho">${shot.html}${d.photo.note ? `<div class="ppr-by">${esc(d.photo.note)}</div>` : ''}</div>` : '';
  return `<div class="ppr-cert"><div class="ppr-fr"><div class="ppr-no">${esc(d.sub || '')}</div><div class="ppr-ct">${esc(d.title)}</div><div class="ppr-tx">${esc(d.text || '')}${d.amount ? `<div class="ppr-ca">${esc(d.amount)}</div>` : ''}${esc(d.more || '')}</div>${photo}`
    + `${d.sign ? `<div class="ppr-sg"><div class="ppr-ink">${'<i></i>'.repeat(8)}</div>${esc(d.sign)}</div>` : ''}${d.seal ? `<div class="ppr-wax">${esc(d.seal).replace(/\s+/, '<br>')}</div>` : ''}</div></div>`;
}

/** 관계 카드 (v1.67.0) — 얼굴 · 이름 · 앞 단계에서 새 단계로 · 단계 점 · 새로 열린 것. d.bond = [앞 단계, 새 단계, 새 단계의 번호, 단계 수] */
function bondBody(d, pic) {
  const [from, to, at, n] = d.bond, [img, x, y] = d.photo?.people?.[0] || [], u = img ? pic(img) : '';
  return `<div class="ppr-bf">${u ? `<img alt="" src="${u}" style="left:50%;top:44%;transform:translate(-${Number(x).toFixed(1)}%,-${Number(y).toFixed(1)}%)">` : `<span>${esc(d.icon || '💞')}</span>`}</div><div class="ppr-bn">${esc(d.title)}</div>`
    + `<div class="ppr-bw"><span>${esc(from)}</span><em>→</em><b>${esc(to)}</b></div><div class="ppr-bt">${Array.from({ length: n }, (_, i) => `<i class="${i < at ? 'ppr-b1' : i === at ? 'ppr-b1 ppr-b2' : 'ppr-b0'}"></i>`).join('')}</div>${d.note ? `<div class="ppr-bo">${esc(d.note)}</div>` : ''}`;
}

/** 일력 한 장. day = [년, 월, 일, 요일] */
const leafBody = (d, day, cls = '', words = '') => `<div class="ppr-leaf${cls}">${day ? `<div class="ppr-lm"><span>${esc(day[0])}년</span><span>${esc(day[1])}월</span></div><div class="ppr-ld">${esc(day[2])}</div><div class="ppr-lw">${esc(String(day[3]).length > 1 ? day[3] : `${day[3]}요일`)}</div>` : ''}${words}</div>`;
const dayWords = (d) => `<div class="ppr-ln">${d.icon ? `${esc(d.icon)} ` : ''}${esc(d.title)}</div>${d.sub ? `<div class="ppr-ls">${esc(d.sub)}</div>` : ''}`;
/** 화면에 뜨는 한 장. hold = 누를 때까지 남는다(태블릿) */
function showHtml(d, { hold = false, pic = () => '' } = {}) {
  const cls = `ppr ppr-l-${d.look}${hold && LOCK[d.look] && d.look !== 'box' ? '' : ' ppr-auto'}${d.badge ? ' ppr-long' : ''}${d.old ? ' ppr-torn' : ''}`, dark = '<div class="ppr-dk"></div>', tip = '<div class="ppr-tip">눌러서 닫기</div>';
  if (d.look === 'day') return `<div class="${cls} ppr-ink-${d.ink || 'red'}"><div class="ppr-dk ppr-dim"></div>${d.fall ? `<div class="ppr-fall ppr-fl-${d.fall}">${'<i></i>'.repeat(FALLN)}</div>` : ''}${d.lamps ? `<div class="ppr-lamps"><svg viewBox="0 0 100 30" preserveAspectRatio="none"><path d="M0 3Q25 19 50 6Q75 19 100 3"/></svg>${'<i></i>'.repeat(LAMPS.length)}</div>` : ''}<div class="ppr-pad"><div class="ppr-clip"></div>${leafBody(d, d.cal?.[1], '', dayWords(d))}${d.cal ? leafBody(d, d.cal[0], ' ppr-was') : ''}</div></div>`;
  if (d.look === 'memo') return `<div class="${cls}">${memoBody(d)}</div>`;
  if (d.look === 'bond') return `<div class="${cls} ppr-bc${tint(d.bond[2], d.bond[3])}${d.badge ? ' ppr-btop' : ''}"><div class="ppr-dk ppr-bdk"></div>${d.badge ? '<div class="ppr-bray"></div>' : ''}<div class="ppr-bhs">${'<i>♥</i>'.repeat(HEARTS)}</div><div class="ppr-bq">${bondBody(d, pic)}</div></div>`;
  if (d.look === 'photo') return `<div class="${cls}"><div class="ppr-dk ppr-pdk"></div><div class="ppr-pl">${shotOf(d, pic).html}<div class="ppr-pt">${esc(d.title)}</div>${d.sub ? `<div class="ppr-pd">${esc(d.sub)}</div>` : ''}${d.note ? `<div class="ppr-pn">${esc(d.note)}</div>` : ''}</div><div class="ppr-pf"></div></div>`;   // 사진 (v1.68.0) — 번쩍, 한 장이 떨어지고, 그림이 천천히 떠오른다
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
function popsHtml(pops, { pages = 1, at = 0, fresh = false, from = 0, before = [], done = null, playing = null, pic } = {}) {
  const all = framesOf(pops, { pic }), end = Math.max(0, pages - 1), shows = all.map((e, i) => ({ n: from + i, k: e.k, r: e.p ? end : 0, d: 0, ms: e.ms, lock: e.lock, snd: e.snd, own: e.own, quiet: !pops.cfg.sound }));
  const html = all.map((e, i) => ({ ...e, n: from + i, r: shows[i].r })).filter((e) => !done?.has(e.n))
    .map((e) => `<div class="cfx-w cfx-w-${e.n}${sw(e.r, e.p ? STEPS - 1 : 0, 0, at, fresh)}${playing === e.n ? ' sim-cast-play' : ''}"><i class="cfx-cue cfx-cue-${e.n}"></i><div class="cfx-in">${lateBox(e.html, lateOf([...before, ...shows], e, done))}</div></div>`).join('');
  return { shows, html: `<div class="ppr-fxs">${html}<span class="cfx-snd"></span></div>` };
}
/** VN이 아닌 봇 — 상태창 앞에 종이를 그대로 놓는다 */
function stripHtml(pops) {
  return `<div class="ppr ppr-strip">${pops.list.map((d) => (d.look === 'day' ? leafBody(d, d.cal?.[1], ` ppr-ink-${d.ink || 'red'}`, dayWords(d)) : d.look === 'bond' ? `<div class="ppr-bs ppr-bc${tint(d.bond[2], d.bond[3])}"><b>${esc(d.icon || '💞')} ${esc(d.title)}</b> ${esc(d.bond[0])} → <b>${esc(d.bond[1])}</b>${d.note ? `<div>${esc(d.note)}</div>` : ''}</div>` : d.look === 'memo' || d.look === 'photo' ? memoBody(d) : d.look === 'box' ? billBody(d) : d.look === 'receipt' ? receiptBody(d)
    : `<div class="ppr-rc">${headOf(d)}<div class="ppr-hl"></div><div class="ppr-c">${esc(d.text || '')}</div>${d.amount ? `<div class="ppr-am">${esc(d.amount)}</div>` : ''}<div class="ppr-c">${esc(d.more || '')}</div><div class="ppr-ft">${d.sign ? `<div class="ppr-by">${esc(d.sign)}</div>` : ''}</div>${stampOf(d)}</div>`)).join('')}</div>`;
}

// ── CSS ─────────────────────────────────────────────────────

const HEARTS = 16, BITS = 30, FALLN = 24, LAMPS = [6, 16, 27, 38, 49, 61, 72, 83, 94], FALL = { petal: ['#ffd3e4', '#ffffff', '#ffe9a8'], leaf: ['#ffb25e', '#e2703a', '#ffd98a'], snow: ['#ffffff', '#dfeaff'], drop: ['#bfe9ff', '#e9fbff'], spark: ['#ff9fdc', '#ffe9a8', '#9cc2ff'], star: ['#fff6cf', '#c9d4ff', '#ffe08a'] };
const u = (n) => `calc(var(--u)*${n})`, PAPER = 'linear-gradient(92deg,#e9e3d5,#fffdf6 12%,#fbf7ec 88%,#e4dccb)', SLIP = 'linear-gradient(92deg,#f3dd8f,#fff2bd 14% 88%,#eed27c)';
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
  // 일력
  `.ppr-leaf{position:relative;box-sizing:border-box;padding:${u(6)} ${u(3)} ${u(3)};background:linear-gradient(180deg,#e9e3d5,#fffdf6 9% 90%,#ece5d5);color:#2a2430;text-align:center}`, `.ppr-lm{display:flex;justify-content:space-between;padding-bottom:${u(0.6)};border-bottom:${u(0.3)} solid #cfc5b4;color:#6d6470;font-size:max(11px,${u(3)});font-weight:700}`, `.ppr-ld{font:italic 400 max(64px,${u(24)})/1.04 Impact,"Arial Black","Malgun Gothic",sans-serif;letter-spacing:-.02em}`, `.ppr-lw{color:#6d6470;font-size:max(12px,${u(3.2)});font-weight:700}`, `.ppr-ln{margin-top:${u(0.8)};font-size:max(17px,${u(4.8)});font-weight:900;line-height:1.25}`, `.ppr-ls{color:#5c5360;font-size:max(11px,${u(2.5)});line-height:1.4}`,
  `.ppr-am{margin:${u(1.6)} 0;padding:${u(1)} 0;border-top:${u(0.25)} solid currentColor;border-bottom:${u(0.25)} solid currentColor;font-size:1.65em;font-weight:700;text-align:center}`,
])];

/** 관계 카드의 움직임 (v1.67.0) — 얼굴이 뜨고(0.2초) 새 단계가 켜지며(1.5초) 하트가 떠오른다. 소리는 castsound의 bond와 맞춘다 */
const bondRules = () => [
  '.ppr-bdk{background:radial-gradient(70% 80% at 50% 46%,rgba(46,14,40,.72),rgba(6,5,20,.9))}', '.ppr-bray{position:absolute;left:50%;top:44%;width:190cqmax;height:190cqmax;margin:-95cqmax 0 0 -95cqmax;background:repeating-conic-gradient(rgba(255,214,150,.17) 0 5deg,transparent 5deg 15deg);mask-image:radial-gradient(closest-side,#000 6%,rgba(0,0,0,.5) 24%,transparent 50%);animation:ppr-show .9s 1.5s both}',
  `.ppr-bq{position:absolute;left:50%;top:50%;width:min(${u(96)},92cqw);translate:-50% -50%;color:#fff;font-size:max(13px,${u(3)});line-height:1.45;text-align:center;text-shadow:0 2px 10px rgba(0,0,0,.75)}`,
  `.ppr-bf{position:relative;width:${u(35)};height:${u(35)};margin:0 auto;overflow:hidden;border-radius:50%;background:#251a38;color:var(--bc);font-size:${u(15)};line-height:${u(35)};box-shadow:0 0 0 ${u(0.7)} var(--bc),0 0 ${u(7)} var(--bg);animation:ppr-bpop .55s cubic-bezier(.3,1.5,.5,1) .15s both}`, `.ppr-bf>img{position:absolute;width:${u(72)};height:auto}`,
  '.ppr-bn{margin-top:.75em;font-size:1.3em;font-weight:700;animation:ppr-show .4s .5s both}', '.ppr-bw{display:flex;align-items:baseline;justify-content:center;gap:.45em;font-size:1.5em;font-weight:700;line-height:1.35}', '.ppr-bw>span{color:rgba(255,255,255,.72);animation:ppr-show .4s .7s both}', '.ppr-bw>em{color:rgba(255,255,255,.55);animation:ppr-show .3s 1.2s both}', '.ppr-bw>b{color:var(--bc);font-size:2em;font-weight:800;line-height:1.2;text-shadow:0 0 .5em var(--bg),0 2px 10px rgba(0,0,0,.75);animation:ppr-seal .34s cubic-bezier(.4,0,.6,1) 1.42s both}',
  `.ppr-bt{display:flex;justify-content:center;gap:${u(2.4)};margin:.7em 0 .8em;animation:ppr-show .4s .9s both}`, `.ppr-bt i{width:${u(2)};height:${u(2)};border-radius:50%;background:rgba(255,255,255,.22)}`, '.ppr-bt i.ppr-b1{background:var(--bc)}', `.ppr-bt i.ppr-b2{box-shadow:0 0 0 ${u(0.7)} var(--bg);animation:ppr-bpop .4s cubic-bezier(.3,1.7,.5,1) 1.5s both}`, '.ppr-bo{animation:ppr-show .5s 2.2s both}',
  `.ppr-bhs i{position:absolute;bottom:${u(-7)};color:var(--bc);font-size:${u(4)};font-style:normal;line-height:1;opacity:0}`,
  ...Array.from({ length: HEARTS }, (_, i) => `.ppr-bhs i:nth-child(${i + 1}){left:${(i * 61 + 7) % 100}%;font-size:${u((2.2 + (i * 7 % 5) * 0.75).toFixed(2))};animation:ppr-bup${i % 2} ${(3.2 + (i % 4) * 0.45).toFixed(2)}s ease-out ${(1.5 + (i % 6) * 0.24).toFixed(2)}s both}`),
];
/** 단계의 색 — 글자와 테두리, 번지는 빛 */
/** 사진의 움직임 (v1.68.0) — 셔터(0.12초), 종이가 떨어지고(0.35초), 그림이 떠오르고(0.8초부터), 글이 적힌다(2.1초). 소리는 castsound의 snap과 맞춘다 */
const photoRules = () => [
  '.ppr-pdk{background:rgba(3,6,18,.62)}', '.ppr-pf{position:absolute;inset:0;background:#fff;opacity:0;animation:ppr-pf .55s ease-out .12s both}', '@keyframes ppr-pf{0%{opacity:0}12%{opacity:.95}100%{opacity:0}}',
  `.ppr-pl{position:absolute;left:50%;top:50%;box-sizing:border-box;width:min(${u(58)},84cqw);padding:${u(3)} ${u(3)} ${u(3.4)};translate:-50% -50%;rotate:-3deg;background:linear-gradient(160deg,#fffef9,#f1ece0);box-shadow:0 ${u(2)} ${u(5)} rgba(0,0,0,.55);color:#3a3140;font-size:max(13px,${u(2.9)});line-height:1.4;text-align:center;animation:ppr-pl .7s cubic-bezier(.25,1.25,.5,1) .35s both}`,
  '@keyframes ppr-pl{from{opacity:0;transform:translateY(-70cqh) rotate(16deg)}60%{opacity:1}}',
  `.ppr-pl .ppr-ph.ppr-ph{width:100%;height:auto;aspect-ratio:1/1;margin-bottom:${u(1.6)};background:#1d1a24;box-shadow:inset 0 0 ${u(1.4)} rgba(0,0,0,.5)}`, `.ppr-pl .ppr-ph .ppr-fc>img{top:54%!important;width:${u(64)}}`, `.ppr-pl .ppr-ph1 .ppr-fc>img{width:${u(82)}}`, `.ppr-pl .ppr-ph :is(.ppr-bg,.ppr-fc){animation:ppr-pv 1.7s ease-out .8s both}`, '@keyframes ppr-pv{from{opacity:0;filter:sepia(1) brightness(1.7)}to{opacity:1;filter:none}}',
  '.ppr-pt{font-size:1.45em;font-weight:700;letter-spacing:-.01em;animation:ppr-pen .6s ease-out 2.1s both}', '.ppr-pd{color:#7a6f80;animation:ppr-show .4s 2.5s both}', '.ppr-pn{margin-top:.25em;color:#a4476d;animation:ppr-show .4s 2.8s both}', '.ppr-auto.ppr-l-photo{animation:ppr-gone .4s ease-in 5.95s forwards}',
];
const bondTints = () => TINTS.map((c, i) => `.ppr-bc${i}{--bc:${c};--bg:${c}80}`);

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
      // 일력
      '.ppr-dim{background:radial-gradient(80% 90% at 50% 45%,rgba(3,6,18,.45),rgba(3,6,18,.8))}', `.ppr-pad{position:absolute;left:50%;top:calc(50% - ${u(27)});width:${u(47)};height:${u(60)};margin-left:${u(-23.5)};filter:drop-shadow(0 ${u(2.4)} ${u(3)} rgba(0,0,0,.55));animation:ppr-hang .5s cubic-bezier(.3,1.4,.5,1) both}`, '.ppr-pad .ppr-leaf{position:absolute;inset:0;transform-origin:50% 0}',
      `.ppr-clip{position:absolute;z-index:5;left:${u(-1)};right:${u(-1)};top:${u(-2.6)};height:${u(6.4)};border-radius:${u(1)};background:linear-gradient(#6d7b98,#39435c 45%,#1c2436);box-shadow:0 ${u(0.8)} ${u(1.4)} rgba(0,0,0,.45),inset 0 ${u(0.25)} 0 #a8b7d4}`, ...['::before{left', '::after{right'].map((x) => `.ppr-clip${x}:${u(3)};content:"";position:absolute;top:50%;width:${u(2)};height:${u(2)};margin-top:${u(-1)};border-radius:50%;background:radial-gradient(circle at 35% 30%,#f2f6fd,#7a869c 60%,#2a3242)}`),
      '.ppr-pad .ppr-was{z-index:3;animation:ppr-tear .62s cubic-bezier(.5,0,.8,.45) .75s forwards;clip-path:polygon(0 3%,6% 1%,12% 3.4%,19% 1.2%,27% 3%,35% .8%,44% 3.3%,52% 1.3%,61% 3.2%,70% 1%,78% 3.5%,87% 1.4%,94% 3%,100% 1%,100% 100%,0 100%)}', '.ppr-pad .ppr-ln{animation:ppr-seal .3s cubic-bezier(.3,1.5,.5,1) 1.4s both}', '.ppr-pad .ppr-ls{animation:ppr-show .4s 1.7s both}',
      '.ppr-lamps{position:absolute;inset:0;animation:ppr-show .5s 1.2s both}', `.ppr-lamps svg{position:absolute;left:0;top:0;width:100%;height:${u(30)}}`, '.ppr-lamps path{fill:none;stroke:#2b2540;stroke-width:3px;vector-effect:non-scaling-stroke}', `.ppr-lamps i{position:absolute;width:${u(4.4)};height:${u(5.6)};margin-left:${u(-2.2)};border-radius:46%;transform-origin:50% -20%}`,
      ...LAMPS.map((l, i) => { const t = (l % 50) / 50, [p, q] = l < 50 ? [3, 6] : [6, 3], y = (1 - t) ** 2 * p + 2 * (1 - t) * t * 19 + t ** 2 * q, c = ['#ffb03a', '#ff6a5e', '#ffd76a'][i % 3]; return `.ppr-lamps i:nth-of-type(${i + 1}){left:${l}%;top:${u((y + 0.4).toFixed(1))};background:radial-gradient(circle at 50% 45%,#fff6cf,${c} 55%,rgba(0,0,0,.25));box-shadow:0 0 ${u(3.4)} ${c};animation:ppr-show .3s ${(1.25 + i * 0.07).toFixed(2)}s both,ppr-sway 2.8s ease-in-out ${(i * 0.21).toFixed(2)}s infinite alternate}`; }),
      `.ppr-fall i{position:absolute;top:${u(-5)};border-radius:60% 0 60% 0}`, '.ppr-fl-snow i{border-radius:50%}', '.ppr-fl-drop i{border-radius:50% 50% 50% 50%/62% 62% 38% 38%}', '.ppr-fl-star i{border-radius:0;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)}',
      ...Object.entries(FALL).flatMap(([k, list]) => list.map((c, i) => `.ppr-fl-${k} i:nth-child(${list.length}n+${i + 1}){background:${c}}`)),
      ...Array.from({ length: FALLN }, (_, i) => `.ppr-fall i:nth-child(${i + 1}){left:${(i * 37 + 4) % 100}%;width:${u((1.1 + (i % 4) * 0.45).toFixed(2))};height:${u((1.1 + (i % 4) * 0.45).toFixed(2))};animation:ppr-f${i % 3} ${5 + i % 4}s linear ${(1.2 + (i % 8) * 0.35).toFixed(2)}s both}`),
      // 쪽지
      `.ppr-memo{position:absolute;right:${u(4)};top:${u(12)};width:min(${u(46)},92cqw);rotate:1.6deg;box-shadow:0 ${u(1.2)} ${u(2.4)} rgba(0,0,0,.5);animation:ppr-slip .36s cubic-bezier(.2,.9,.3,1.1) both,ppr-back .3s ease-in 2.9s forwards}`,
      ...bondRules(), ...photoRules(),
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
    '.ppr-l-cert .ppr-q.ppr-hit{animation-delay:1.58s}', ...bondTints(), '.ppr-auto.ppr-l-bond{animation:ppr-gone .4s ease-in 6.35s forwards}', '@keyframes ppr-bpop{from{opacity:0;transform:scale(.3)}}', ...[-5, 6].map((x, i) => `@keyframes ppr-bup${i}{0%{opacity:0;transform:none}18%{opacity:.85}100%{opacity:0;transform:translate(${x}cqw,-78cqh) rotate(${x * 3}deg)}}`),
    // 저절로 걷힌다 — 글 위에서
    '.ppr-ink-red .ppr-ln{color:#c5173f}', '.ppr-ink-blue .ppr-ln{color:#2b57b0}', '.ppr-ink-pink .ppr-ln{color:#c23a8d}', '.ppr-ink-red .ppr-leaf:not(.ppr-was) .ppr-ld{color:#c5173f}', '.ppr-ink-blue .ppr-leaf:not(.ppr-was) .ppr-ld{color:#2b57b0}', '.ppr-ink-pink .ppr-leaf:not(.ppr-was) .ppr-ld{color:#c23a8d}', '.ppr-auto.ppr-l-day{animation:ppr-gone .35s ease-in 5s forwards}',
    '.ppr-auto.ppr-l-receipt{animation:ppr-gone .35s ease-in 7.8s forwards}', '.ppr-auto.ppr-l-cert{animation:ppr-gone .4s ease-in 11.5s forwards}', '.ppr-auto.ppr-l-box{animation:ppr-gone .3s ease-in 5s forwards}', '.ppr-long.ppr-auto.ppr-l-box{animation-delay:6.1s}', '.ppr-long.ppr-l-box .ppr-box{animation-delay:0s,5.7s}',
    `@keyframes ppr-hang{from{transform:translateY(${u(-90)}) rotate(-3deg)}}`, `@keyframes ppr-tear{22%{transform:rotate(5deg) translate(${u(1)},${u(2)})}to{transform:rotate(38deg) translate(${u(64)},${u(96)})}}`, '@keyframes ppr-sway{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}',
    '@keyframes ppr-show{from{opacity:0}}', '@keyframes ppr-gone{to{opacity:0}}', '@keyframes ppr-slot{from{transform:translateY(-110%)}}', '@keyframes ppr-print{from{transform:translateY(-101%)}}', `@keyframes ppr-rip{to{transform:translateY(${u(1.4)}) rotate(-1.3deg)}}`, '@keyframes ppr-seal{from{opacity:0;transform:scale(2.8)}60%{opacity:1}}', '@keyframes ppr-quake{0%,100%{transform:none}20%{transform:translate(-6px,3px)}40%{transform:translate(5px,-3px)}60%{transform:translate(-4px,-2px)}80%{transform:translate(3px,2px)}}',
    `@keyframes ppr-belt{from{background-position-x:${u(-60)}}}`, '@keyframes ppr-come{from{transform:translateX(-105cqw)}}', '@keyframes ppr-go{to{transform:translateX(105cqw)}}', '@keyframes ppr-tape{from{transform:scaleY(0)}}', '@keyframes ppr-slap{from{transform:scale(1.9) rotate(9deg);opacity:0}}', '@keyframes ppr-fill{from{transform:scaleX(.45)}}', `@keyframes ppr-slip{from{transform:translateX(${u(70)}) rotate(12deg)}}`, `@keyframes ppr-back{to{transform:translateX(${u(70)})}}`,
    `@keyframes ppr-drop{from{transform:translateY(-100cqh) rotate(-9deg)}}`, `@keyframes ppr-ta{70%{opacity:1}to{transform:translate(-46cqw,${u(46)}) rotate(-24deg);opacity:0}}`, `@keyframes ppr-tz{70%{opacity:1}to{transform:translate(46cqw,${u(46)}) rotate(22deg);opacity:0}}`, '@keyframes ppr-cert{from{opacity:0;transform:scale(.86)}}', '@keyframes ppr-pen{from{clip-path:inset(-20% 100% -20% 0)}to{clip-path:inset(-20% -10% -20% 0)}}', '@keyframes ppr-toss{from{opacity:0;transform:translate(-20cqw,-40cqh) rotate(-34deg) scale(1.4)}}',
    ...[[-9, 420], [6, -380], [12, 640]].map(([x, d], i) => `@keyframes ppr-f${i}{to{transform:translate(${x}cqw,118cqh) rotate(${d}deg)}}`),
    // 좁은 화면 — 증명서의 사진과 서명을 줄인다
    `@container (max-aspect-ratio:1/1){.ppr .ppr-cert{height:${u(98)}}.ppr .ppr-ct{font-size:2em}.ppr .ppr-pho{left:50%;bottom:${u(19)};translate:-50% 0;rotate:-4deg}.ppr .ppr-sg{right:32%;width:${u(24)}}.ppr .ppr-ink{margin:0}.ppr .ppr-wax{width:${u(14)};height:${u(14)};font-size:${u(3)}}}`,
    '@media (prefers-reduced-motion:reduce){.ppr-fxs .ppr *{animation-duration:.01s!important;animation-delay:0s!important}.ppr-fxs .ppr-was,.ppr-fxs .ppr-fall,.ppr-fxs .ppr-half,.ppr-fxs .ppr-bits,.ppr-fxs .ppr-belt{display:none}.ppr-fxs .ppr .ppr-box,.ppr-fxs .ppr .ppr-memo,.ppr-fxs .ppr .ppr-rank{animation:none!important}}',
  ];
}
/** 일력에만 쓰는 규칙인가 — 글에는 뜰 때만 싣는다(10KB) */
const BOND_ONLY = /\.ppr-(?:b(?:c\d|dk|f|hs|n|o|q|s|t|w|ray|top|[012])|l-bond)\b|@keyframes ppr-(?:bpop|bup)/;   // 관계 카드가 뜰 때만 (v1.67.0)
const PHOTO_ONLY = /\.ppr-(?:p(?:l|f|t|d|n|dk)|l-photo)\b|@keyframes ppr-(?:pf|pl|pv)\b/;   // 사진이 뜰 때만 (v1.68.0)
const DAY_ONLY = /\.ppr-(?:leaf|l[mdwns]\b|dim|pad|clip|was|lamps|fall|fl-|ink-|l-day)|@keyframes ppr-(?:hang|tear|sway)/;
/** 글에 싣는 것 — 자리와 스위치까지. 업적의 자리(achview.messageRules)와 같다. day = 이번에 일력이 뜨나 */
function messageRules({ stagePct = 60, textPct = 25, day = true, bond = true, photo = true } = {}) {
  const A = '.sim-vn-frame', L = `${A}.sim-vn-live`, F = `${A}.sim-vn-full`;
  return [...switchRules(A), ...gateRules(), `${A}:not(.sim-vn-full) .sim-vn-screen{position:relative}`, ...showRules().filter((r) => { const head = r.split('{')[0]; return (day || !DAY_ONLY.test(head)) && (bond || !BOND_ONLY.test(head)) && (photo || !PHOTO_ONLY.test(head)); }),
    `.ppr-fxs{bottom:auto;height:${stagePct}%}`, `${A}:not(.sim-vn-full) .ppr-fxs .ppr-tip{display:none}`, `${L}:not(.sim-vn-full) .ppr-fxs{top:13px;left:13px;right:13px;height:calc(${stagePct}% - 14px)}`, `${F} .ppr-fxs{height:auto;bottom:0}`, `${L}.sim-vn-full .ppr-fxs{top:19px;left:19px;bottom:19px;right:calc(${textPct}% + 19px)}`];
}
const stripRules = () => [...paperRules(), ...bondTints(), '.ppr-strip>.ppr-bs{padding:10px 14px;border-left:4px solid var(--bc);background:#2a1c33;color:#f6eef8;font-size:14px;line-height:1.5}', '.ppr-strip .ppr-ink-red .ppr-ld,.ppr-strip .ppr-ink-red .ppr-ln{color:#c5173f}', '.ppr-strip .ppr-ink-blue .ppr-ld,.ppr-strip .ppr-ink-blue .ppr-ln{color:#2b57b0}', '.ppr-strip .ppr-ink-pink .ppr-ld,.ppr-strip .ppr-ink-pink .ppr-ln{color:#c23a8d}', '.ppr-strip{--u:5px;display:flex;flex-wrap:wrap;gap:14px;margin:10px 0}', '.ppr-strip>div{width:min(280px,100%);box-shadow:0 4px 14px rgba(0,0,0,.4)}'];

module.exports = { MS, LOCK, framesOf, popsHtml, stripHtml, showHtml, showRules, paperRules, messageRules, stripRules };
