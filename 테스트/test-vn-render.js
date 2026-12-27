const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.29.0 🎬 VN 무대 — 진짜 크롬에서 그림이 바뀌는지 (플러그인 JS 없이 renderVnMessage 출력만)
//
// 단언이 못 보는 것: 스크롤 구동 애니메이션이 정말 층을 바꾸는가 · 맨 위 예외 · 두 메시지 독립 · 전체화면 기둥 · 강등.
// 플레이라이트가 없으면 건너뛴다. 찾는 곳: SIMCORE_PLAYWRIGHT(폴더) → 이 리포 → 옆의 autoqa.
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const vn = globalThis.__SC.require('vn');

function findPlaywright() {
  for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright'), __P('../../autoqa/autoqa/node_modules/playwright')]) {
    if (!p) continue;
    try { return require(p); } catch (e) { /* 다음 자리 */ }
  }
  return null;
}
async function launch(pw, args = []) {
  try { return await pw.chromium.launch({ args }); } catch (e) { /* 받아 둔 다른 판을 찾는다 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const dirs = fs.existsSync(root) ? fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const d of dirs) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe, args });
  }
  return null;
}

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const NAMES = ['smile', 'sad', 'angry', 'shy', 'calm', 'cry', 'joy', 'cold', 'sleep'];
const PACK = { id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['azki'] }, { id: 'emo', values: NAMES }] };
const P = '그녀는 창밖을 오래 바라보았다. 탱크의 물이 낮게 울렸고 복도 끝에서 누군가 문을 닫는 소리가 났다. '.repeat(3).trim();
const LONG = NAMES.map((n) => `<img="azki.${n}">\n\n"${n}."\n\n${P}\n\n${P}`).join('\n\n');
const STATUS = `<div class="sim-status" id="simst-1">${'<div>항목 80</div>'.repeat(30)}</div><style>.sim-status{border:1px solid #888;padding:10px;margin-top:10px}</style>`;
const cfg = vn.vnConfig({ vn: { on: true } });
const make = (body, n, o = {}) => vn.renderVnMessage(body, {
  cfg, packs: [PACK], n, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: '숙소',
  moveAnchor: null, prevChars: [], statusHtml: STATUS, statusTop: false, buttons: Array.from({ length: 7 }, (_, i) => ({ label: `단추${i}`, icon: '📅' })), fsOk: true, fs: null, ...o,
}).html;

// 리수 흉내 — 에셋 자리 · 봇 정규식(태그 → <div> 상자 속 그림) · 마크다운(빈 줄로 블록을 가르고 <div>로 시작하면 HTML)
const svg = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#c88"/></svg>')}`;
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** 마크다운 흉내 — 코드 울타리 · HTML 블록(블록 태그로 시작해 빈 줄까지) · 표 줄 · 문단 */
function mdLike(text) {
  const out = []; const L = text.split('\n'); let i = 0;
  const html = /^\s{0,3}<\/?(div|style|table|section|details)\b/i, fence = /^ {0,3}(`{3,}|~{3,})/;
  while (i < L.length) {
    if (!L[i].trim()) { i++; continue; }
    const f = fence.exec(L[i]);
    if (f) { const b = []; i++; while (i < L.length && !(fence.test(L[i]) && L[i].trim() === f[1])) b.push(L[i++]); i++; out.push(`<pre><code>${esc(b.join('\n'))}</code></pre>`); continue; }
    const b = [];
    if (html.test(L[i])) { while (i < L.length && L[i].trim()) b.push(L[i++]); out.push(b.join('\n')); continue; }
    while (i < L.length && L[i].trim() && !(b.length && (html.test(L[i]) || fence.test(L[i])))) b.push(L[i++]);
    out.push(`<p>${b.join('<br>')}</p>`);
  }
  return out.join('\n');
}
const chat = (s) => mdLike(s.replace(/<img="([^"]+)">/g, `<div class="bot-img"><img alt="$1" src="${svg}" width="80"></div>`).replace(/\{\{raw::([^}]*)\}\}/g, svg));
const page = (msgs) => `<!doctype html><html><head><style>body{margin:0;background:#222;color:#ddd;font:16px/1.6 sans-serif}</style></head><body>${msgs.map((m) => `<div class="chattext">${chat(m)}</div>`).join('')}</body></html>`;

// 화면에 보이는 층 = 투명도가 반을 넘는 마지막 층. 판정선 = 대사창 위에서 42%. 떠오르는 시간(0.45초)은 꺼 두고 본다 — 시간은 '움직임' 절에서
const PROBE = `window.__probe = async (k, y) => {
  const f = document.querySelectorAll('.sim-vn-frame')[k], box = f.querySelector('.sim-vn-box');
  if (y != null) { box.scrollTop = y; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
  const op = [...f.querySelectorAll('.sim-vn-scene')].map((l) => Number(getComputedStyle(l).opacity));
  const b = box.getBoundingClientRect();
  let line = 0;
  f.querySelectorAll('.sim-vn-m').forEach((m) => { if (m.getBoundingClientRect().top <= b.top + b.height * 0.42) line = Number(/sim-vn-s-(\\d+)/.exec(m.className)[1]); });
  if (box.scrollTop < 20) line = 0;
  let shown = 0; op.forEach((v, i) => { if (v > 0.5) shown = i; });
  return { op, shown, line, y: box.scrollTop, max: box.scrollHeight - box.clientHeight };
};`;

async function sweep(pg, k, tag) {
  const { max } = await pg.evaluate((i) => window.__probe(i, 0), k);
  const seen = new Set(); let same = 0; const STEPS = 40; let last = null;
  for (let i = 0; i <= STEPS; i++) {
    last = await pg.evaluate(([a, y]) => window.__probe(a, y), [k, Math.round((max * i) / STEPS)]);
    seen.add(last.shown); if (last.shown === last.line) same++;
  }
  ck(`${tag}: 끝까지 내리는 동안 9컷이 다 보인다`, seen.size === 9, [...seen].join(','));
  ck(`${tag}: 판정선과 90% 이상 같다`, same / (STEPS + 1) >= 0.9, `${same}/${STEPS + 1}`);
  ck(`${tag}: 맨 끝 = 마지막 컷`, last.shown === 8, String(last.shown));
  const back = await pg.evaluate((i) => window.__probe(i, 0), k);
  ck(`${tag}: 맨 위로 되돌리면 첫 컷만`, back.op[0] === 1 && back.op.slice(1).every((v) => v === 0), JSON.stringify(back.op));
}

(async () => {
  const pw = findPlaywright();
  const br = pw && await launch(pw).catch(() => null);
  if (!br) { console.log('[test-vn-render] 0/0 통과 (건너뜀 — 플레이라이트 없음)'); return; }
  try {
    const NOWAIT = '.sim-vn-scene{transition:none!important}';
    const open = async (msgs, size = { width: 1280, height: 900 }, css = NOWAIT) => {
      const pg = await br.newPage({ viewport: size });
      await pg.setContent(page(msgs)); await pg.addScriptTag({ content: PROBE }); if (css) await pg.addStyleTag({ content: css });
      return pg;
    };
    const jobs = [];
    jobs.push((async () => {   // 메시지 안 · 두 메시지
      const pg = await open([make(LONG, 1), make(LONG, 3)]);
      await sweep(pg, 0, '메시지 안');
      await pg.evaluate(() => window.__probe(0, 1e6));
      const second = await pg.evaluate(() => window.__probe(1, null));
      ck('둘째 메시지는 첫째를 끝까지 내려도 첫 컷 그대로', second.shown === 0 && second.op.slice(1).every((v) => v === 0), JSON.stringify(second.op));
      const vis = await pg.evaluate(() => {
        const f = document.querySelector('.sim-vn-frame'), r = (q) => f.querySelector(q).getBoundingClientRect();
        return { inline: [...f.querySelectorAll('.bot-img')].some((x) => x.offsetHeight > 0), btns: f.querySelector('.sim-vn-btns').offsetHeight, below: r('.sim-status').top >= r('.sim-vn-screen').bottom, h: r('.sim-vn-screen').height };
      });
      ck('글 속 그림은 감춰지고(봇이 <div> 상자로 바꿔도) 단추 칸은 안 보인다', !vis.inline && vis.btns === 0, JSON.stringify(vis));
      ck('화면 높이 min(76vh,860px), 상태창은 화면 밑', Math.round(vis.h) === 684 && vis.below, JSON.stringify(vis));
      await pg.close();
    })());
    // 문단 간격 (v1.35.1) — 리수의 p:first-child, 테마의 p:last-child가 문단마다 걸려 간격이 사라졌다. 묶음 상자가 없을 때와 같아야 한다
    for (const [tag, fsOpt, want] of [['메시지 안', null, 20], ['전체화면 스크롤', { pin: { left: 0, top: 0, width: 1200, height: 800 }, hidden: false, center: false }, 20]]) jobs.push((async () => {
      const pg = await open([make('첫 문단.\n\n둘째 문단.\n\n<img="azki.smile">\n\n"대사."\n\n셋째 문단.\n\n넷째 문단.', 1, fsOpt ? { fs: fsOpt } : {})]);
      await pg.addStyleTag({ content: '.chattext p{margin:20px 0 13px}.chattext p:first-child{margin-top:5px}.chattext p:last-child{margin-bottom:0}' });
      const g = await pg.evaluate(() => { const r = [...document.querySelectorAll('.sim-vn-box p')].map((p) => p.getBoundingClientRect()); return r.slice(1).map((b, i) => Math.round(b.top - r[i].bottom)); });
      ck(`문단 간격 ${tag}: 테마가 첫 · 마지막 문단을 줄여도 그대로`, g.length === 4 && g.every((x, i) => (fsOpt && i === 1 ? x > want : x === want)), JSON.stringify(g));   // 전체화면은 그림이 바뀌는 자리(둘째 틈)만 더 넓다
      await pg.close();
    })());
    // 그림이 바뀌는 자리 앞의 틈 (v1.36.1) — 스크롤로 읽을 때 대사가 연달아 나와도 그림이 한꺼번에 지나가지 않게. 다음 그림은 앞 대사가 거의 올라간 뒤에 떠오른다
    jobs.push((async () => {
      const talk = '<img="azki.smile">\n\n"하나."\n\n<img="azki.sad">\n\n"둘."\n\n<img="azki.smile">\n\n"셋."\n\n서술 하나.\n\n서술 둘.', pin = { left: 0, top: 0, width: 1200, height: 800 };
      const look = async (opt) => { const pg = await open([make(talk, 1, opt)]); const g = await pg.evaluate(() => { const b = document.querySelector('.sim-vn-box'), t = b.getBoundingClientRect().top, H = b.clientHeight, m = [...b.querySelectorAll('.sim-vn-cut .sim-vn-m')].map((x) => x.getBoundingClientRect().top - t), p = [...b.querySelectorAll('p')].filter((x) => x.offsetHeight).map((x) => { const r = x.getBoundingClientRect(); return [r.top - t, r.bottom - t]; });
        return { H, first: Math.round(m[0]), step: m.slice(1).map((y, i) => Math.round(y - m[i])), left: m.slice(1).map((y) => Math.round(H * 0.45 - (y - p.filter((q) => q[1] <= y + 1).pop()?.[1]))), talk: p.length > 4 ? Math.round(p[4][0] - p[3][1]) : null, over: b.scrollHeight - b.clientHeight }; }); await pg.close(); return g; };
      const s = await look({ fs: { pin, hidden: false, center: false } }), c = await look({ fs: { pin, hidden: false, center: true } }), k = await look({ fs: { pin, hidden: false, center: false, paged: true } }), m = await look({});
      ck('틈: 스크롤로 읽을 때 그림 사이가 휠 한 칸(100px)보다 넓고, 다음 그림이 뜰 때 앞 대사는 위쪽 5분의 1 안', [s, c].every((g) => g.step.length === 2 && g.step.every((x) => x > 100) && g.left.every((x) => x <= g.H * 0.2)), JSON.stringify([s, c]));
      ck('틈: 첫 그림 앞과 서술 문단 사이는 안 벌어진다', s.first < 40 && s.talk < 40, JSON.stringify(s));
      ck('틈: 눌러서 읽기 · 메시지 안은 그대로', k.over === 0 && m.step.every((x) => x < 100), JSON.stringify([k, m]));
    })());
    // 움직임 (v1.37.0) — 스크롤은 스위치만 넣고 나머지는 시간으로 돈다
    const FX = vn.vnConfig({ vn: { on: true, fx: { breathe: true, enter: true, drift: true, sky: [{ fx: 'rain', when: '1' }, { fx: 'snow', when: '1' }, { fx: 'heat', when: '1' }, { fx: 'storm', when: '1' }, { fx: 'blizzard', when: '1' }] } } });
    const DUO = { ...PACK, slots: [{ id: 'who', values: ['azki', 'mina'] }, { id: 'emo', values: NAMES }] };
    const ACT = [['azki.smile', '하나'], ['azki.sad', '둘'], ['mina.joy', '셋'], ['mina.joy', '넷'], ['azki.cry', '다섯']].map(([n, t]) => `<img="${n}">\n\n"${t}."\n\n${P}`).join('\n\n');
    const LOOK = `window.__look = () => { const f = document.querySelector('.sim-vn-frame'); return [...f.querySelectorAll('.sim-vn-scene')].map((s) => { const c = getComputedStyle(s); return { op: Number(c.opacity), see: c.visibility === 'visible', ch: [...s.querySelectorAll('.sim-vn-ch')].map((x) => getComputedStyle(x).translate) }; }); };
      // 시간은 멈춰 세우고 본다 — 바쁜 기계에서는 초당 몇 장만 그려져, 기다렸다 재면 0.5초짜리 움직임을 놓친다
      const fades = () => document.getAnimations().filter((a) => a instanceof CSSTransition);
      window.__hold = async (ms) => { for (let i = 0; i < 90 && !fades().some((a) => a.transitionProperty === 'opacity'); i++) await new Promise((r) => requestAnimationFrame(r)); for (const a of fades()) { a.pause(); a.currentTime = ms; } };
      window.__free = async () => { for (const a of fades()) a.finish(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); };
      window.__go = (y) => { document.querySelector('.sim-vn-box').scrollTop = y; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); };`;
    const pinFs = { pin: { left: 0, top: 0, width: 1200, height: 800 }, hidden: false, center: false };
    const stageOf = async (o = {}) => { const pg = await open([make(ACT, 1, { cfg: FX, packs: [DUO], fs: pinFs, ...o })], undefined, ''); await pg.addScriptTag({ content: LOOK }); await pg.waitForTimeout(100); return pg; };
    /** 컷 i의 표식이 위에서 at(비율)에 오는 스크롤 자리 */
    const spot = (pg, i, at) => pg.evaluate(([k, r]) => { const b = document.querySelector('.sim-vn-box'), m = document.querySelector('.sim-vn-s-' + k); return b.scrollTop + m.getBoundingClientRect().top - b.getBoundingClientRect().top - b.clientHeight * r; }, [i, at]);
    jobs.push((async () => {
      const pg = await stageOf(), y = await spot(pg, 1, 0.35), y2 = await spot(pg, 2, 0.35), y0 = await spot(pg, 1, 0.46);
      await pg.evaluate((v) => window.__go(v), y0); await pg.waitForTimeout(600); const a = await pg.evaluate(() => window.__look());
      await pg.evaluate(async (v) => { document.querySelector('.sim-vn-box').scrollTop = v; await window.__hold(150); }, y); const b = await pg.evaluate(() => window.__look()); await pg.evaluate(() => window.__free()); const c = await pg.evaluate(() => window.__look());
      ck('움직임: 자리를 지나는 순간 켜져서, 멈춰 있어도 저 혼자 다 떠오른다', a[1].op === 0 && b[1].op > 0.02 && b[1].op < 0.98 && c[1].op === 1, JSON.stringify([a, b, c]));
      ck('움직임: 떠오르는 동안 앞 그림이 밑에 있고, 다 덮이면 앞 그림은 쉰다', b[0].see && b[0].op === 1 && !c[0].see && c[1].see, JSON.stringify([b, c]));
      const px = (t) => String(t).split(' ').map((v) => parseFloat(v) || 0);
      ck('움직임: 같은 사람의 표정이 바뀌면 살짝 올라온다', px(a[1].ch[0])[0] === 0 && px(a[1].ch[0])[1] > 0 && px(c[1].ch[0]).every((v) => v === 0), JSON.stringify([a[1], c[1]]));
      ck('움직임: 새 사람은 제 쪽에서 들어온다 (있던 사람은 가만히)', px(c[2].ch[0])[0] === 0 && px(c[2].ch[1])[0] > 0, JSON.stringify(c[2]));
      ck('움직임: 그림이 그대로면 아무도 안 움직인다', c[3].ch.every((t) => px(t).every((v) => v === 0)), JSON.stringify(c[3]));
      await pg.evaluate(async (v) => { document.querySelector('.sim-vn-box').scrollTop = v; await window.__hold(10); await window.__free(); }, y2);
      const d = await pg.evaluate(async (v) => { document.querySelector('.sim-vn-box').scrollTop = v; await window.__hold(20); return window.__look(); }, y);   // 막 사라지기 시작했을 때
      await pg.evaluate(() => window.__free()); const e = await pg.evaluate(() => window.__look());
      ck('움직임: 되올리면 밑의 그림이 바로 있고(까맣게 비지 않는다) 위 그림이 사라진다', d[1].see && d[1].op === 1 && d[2].op > 0 && e[2].op === 0 && !e[2].see && e[1].see, JSON.stringify([d, e]));
      const max = await pg.evaluate(() => { const b = document.querySelector('.sim-vn-box'); return b.scrollHeight - b.clientHeight; }), bad = [];
      await pg.addStyleTag({ content: '.sim-vn-scene{transition-duration:.03s,.03s!important}' });
      for (let i = 0; i <= 30; i++) { await pg.evaluate((v) => window.__go(v), Math.round((max * i) / 30)); await pg.waitForTimeout(60); const v = await pg.evaluate(() => window.__look()); if (v.some((l) => l.op > 0 && l.op < 1) || v.filter((l) => l.see).length !== 1) bad.push([i, v.map((l) => [l.op, l.see])]); }
      ck('움직임: 어디서 멈춰도 반쯤 겹친 그림이 없고, 도는 그림은 늘 하나', !bad.length, JSON.stringify(bad.slice(0, 3)));
      const t = await pg.evaluate(() => [...document.querySelectorAll('.sim-vn-ch-c,.sim-vn-ch-l')].map((x) => x.getAnimations().filter((k) => k.animationName === 'simvn-breathe').map((k) => Math.round(k.currentTime))[0]));
      ck('움직임: 숨은 모든 층이 같은 박자 (그림이 바뀌어도 자세가 안 튄다)', t.length > 3 && t[0] > 0 && t.every((x) => Math.abs(x - t[0]) < 2), JSON.stringify(t));
      await pg.close();
    })());
    jobs.push((async () => {   // 눌러서 읽기 — 스위치가 클래스일 뿐 나머지는 같다
      const pg = await stageOf({ fs: { ...pinFs, paged: true } }), sw = (a, b) => pg.evaluate(([x, y]) => { const l = document.querySelectorAll('.sim-vn-layer'); l[x].classList.remove('sim-vn-lon'); l[y].classList.add('sim-vn-lon'); }, [a, b]);
      const a = await pg.evaluate(() => window.__look()); await sw(0, 2); await pg.evaluate(() => window.__hold(150)); const b = await pg.evaluate(() => window.__look());
      const under = await pg.evaluate(() => { const z = document.elementsFromPoint(40, 400).map((e) => e.className); return [z.indexOf('sim-vn-bg'), z.lastIndexOf('sim-vn-bg'), z.indexOf('sim-vn-screen')]; });
      ck('움직임(클릭): 떠오르는 동안 앞 그림이 바탕색 위에 있다 (화면이 어두워지지 않는다)', under[0] >= 0 && under[1] > under[0] && under[1] < under[2], JSON.stringify(under)); await pg.evaluate(() => window.__free()); const c = await pg.evaluate(() => window.__look());
      ck('움직임(클릭): 새 그림이 앞 그림 위로 떠오르고, 앞 그림은 다 덮인 뒤에 사라진다', a[0].see && a[0].op === 1 && b[0].see && b[0].op === 1 && b[2].op > 0 && b[2].op < 1 && b[2].ch[1] !== '0px' && c[2].op === 1 && c.filter((l) => l.see).length === 1 && c[2].see, JSON.stringify([a, b, c]));
      await pg.close();
    })());
    // 표정 효과 (v1.39.0)
    const MOOD = vn.vnConfig({ vn: { on: true, figPct: 90, fx: { breathe: true, enter: true, mood: { pop: ['joy'], shake: ['angry'], close: ['shy'], sink: ['sad'] } } } });
    for (const paged of [false, true]) jobs.push((async () => {
      const tag = paged ? '표정(클릭)' : '표정(스크롤)';
      const body = [['azki.smile', '하나'], ['azki.joy', '둘'], ['azki.angry', '셋'], ['azki.shy', '넷'], ['mina.smile', '다섯'], ['azki.sad', '여섯']].map(([n, t]) => `<img="${n}">\n\n"${t}."\n\n${P}`).join('\n\n');
      const pg = await open([make(body, 1, { cfg: MOOD, packs: [DUO], fs: { ...pinFs, paged } })], undefined, ''); await pg.addScriptTag({ content: LOOK });
      await pg.evaluate(() => { window.__m = (k, w = 0) => { const s = document.querySelectorAll('.sim-vn-scene')[k], c = s.querySelectorAll('.sim-vn-ch')[w], m = new DOMMatrix(getComputedStyle(c).transform), d = s.querySelector('.sim-vn-dim'); return { x: +(m.e / c.offsetWidth * 100 + 50).toFixed(2), y: +(m.f / c.offsetHeight * 100).toFixed(2), s: +Math.hypot(m.a, m.b).toFixed(3), h: +m.d.toFixed(3), gap: +(document.querySelector('.sim-vn-stage').getBoundingClientRect().bottom - c.getBoundingClientRect().bottom).toFixed(1), r: +(Math.atan2(m.b, m.a) * 180 / Math.PI).toFixed(2), dim: d ? Number(getComputedStyle(d).opacity) : null }; };
        window.__act = async (k, name) => { const el = document.querySelectorAll('.sim-vn-scene')[k].querySelector('.sim-vn-ch'); let a; for (let i = 0; i < 90 && !a; i++) { await new Promise((r) => requestAnimationFrame(r)); a = el.getAnimations().find((x) => x.animationName === name); } if (!a) return null; for (const x of document.getAnimations()) if (x instanceof CSSTransition) x.finish(); a.pause(); const v = []; for (let t = 0; t <= 850; t += 25) { a.currentTime = t; v.push([t, window.__m(k)]); } a.finish(); return { v, times: a.effect.getTiming().iterations, wait: a.effect.getTiming().delay, end: window.__m(k) }; }; });
      let cur = 0; const to = async (k, act = null) => {   // act = 볼 애니메이션 이름
        const y = paged ? null : await spot(pg, k, 0.35), v = await pg.evaluate(async ([a, b, top, t]) => { if (top == null) { const l = document.querySelectorAll('.sim-vn-layer'); l[a].classList.remove('sim-vn-lon'); l[b].classList.add('sim-vn-lon'); } else document.querySelector('.sim-vn-box').scrollTop = top; return t ? window.__act(b, t) : null; }, [cur, k, y, act]);
        cur = k; return v; };
      const pop = await to(1, 'simvn-pop'), pv = pop?.v || [], early = pv.filter((v) => v[0] < 240), high = Math.max(...pv.map((v) => v[1].h)), lift = Math.max(...pv.map((v) => v[1].gap)), end = pop?.end || {};
      ck(`${tag}: 기쁨 — 멈춘 뒤에 한 번 튀고 제자리, 아랫단은 바닥에 붙어 있다`, pop && pop.times === 1 && pop.wait === 250 && early.every((v) => v[1].h === 1) && high > 1.03 && lift <= 0.6 && end.h === 1 && end.s === 1, JSON.stringify([early.length, high, lift, end]));
      const shook = await to(2, 'simvn-shake'), sh = (shook?.v || []).map((v) => v[1].x);
      ck(`${tag}: 화남 — 좌우로 흔들리고 제자리`, shook && shook.times === 1 && Math.min(...sh) < -1 && Math.max(...sh) > 1 && Math.abs(shook.end.x) < 0.05, JSON.stringify([Math.min(...sh), Math.max(...sh), shook?.end]));
      await to(3); await pg.waitForTimeout(1200); const near = await pg.evaluate(() => { const c = document.querySelectorAll('.sim-vn-scene')[3].querySelector('.sim-vn-ch').getBoundingClientRect(), t = document.querySelector('.sim-vn-stage').getBoundingClientRect(); return { ...window.__m(3), top: Math.round(c.top - t.top) }; }); await to(4); await pg.waitForTimeout(60); const keep = await pg.evaluate(() => window.__m(4)); await pg.waitForTimeout(600);
      ck(`${tag}: 부끄러움 — 화면에 꼭 찰 만큼 다가오고(머리 · 발이 안 잘린다), 남이 말하는 동안 그 자세로 있는다`, near.s > 1.1 && near.s < 1.12 && near.gap <= 0.6 && near.top >= -16 && near.top <= 4 && keep.s === near.s, JSON.stringify([near, keep]));
      await to(5); await pg.waitForTimeout(1200); const low = await pg.evaluate(() => window.__m(5));
      // 흰 종이 위에 어두운 층만 — [가운데 60%에서 가장 많이 어두워진 정도, 모서리가 어두워진 정도]
      const veil = await pg.context().browser().newPage(); await veil.setContent(`<style>body{margin:0;background:#fff}${vn.vnCss(MOOD, 1)}.sim-vn-dim{opacity:1!important}</style><div style="position:relative;width:600px;height:400px"><div class="sim-vn-dim"></div></div>`);
      const vs = (await veil.screenshot({ clip: { x: 0, y: 0, width: 600, height: 400 } })).toString('base64');
      const mid = await veil.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(600, 400).getContext('2d'); c.drawImage(i, 0, 0); const a = c.getImageData(0, 0, 600, 400).data, at = (x, y) => 255 - (a[(y * 600 + x) * 4] + a[(y * 600 + x) * 4 + 1] + a[(y * 600 + x) * 4 + 2]) / 3; let m = 0; for (let y = 80; y < 320; y += 4) for (let x = 120; x < 480; x += 4) m = Math.max(m, at(x, y)); return [m, at(2, 2)]; }, vs); await veil.close();
      ck(`${tag}: 슬픔 — 가라앉고 화면 가장자리만 어두워진다`, low.y > 1.5 && low.r < -0.5 && low.dim === 1 && low.gap <= 0 && mid[0] < 1 && mid[1] > 60, JSON.stringify([low, mid]));
      await pg.close();
    })());
    for (const sky of ['rain', 'snow', 'heat', 'storm', 'blizzard']) jobs.push((async () => {
      const pg = await stageOf({ endSky: sky });
      const g = await pg.evaluate((k) => { const e = document.querySelector('.sim-vn-l-0 .sim-vn-sky-' + k), r = e && e.getBoundingClientRect(), st = document.querySelector('.sim-vn-stage').getBoundingClientRect(), kf = e ? [e, ...e.children, '::before', '::after'].flatMap((x) => (typeof x === 'string' ? document.getAnimations().filter((a) => a.effect.target === e && a.effect.pseudoElement === x) : x.getAnimations())) : [];
        return { fit: !!r && r.width === st.width && r.height === st.height, kids: e ? e.children.length : -1, names: kf.map((a) => a.animationName), props: [...new Set(kf.flatMap((a) => a.effect.getKeyframes().flatMap((q) => Object.keys(q))))].filter((x) => !/offset|easing|composite/i.test(x)), over: document.querySelector('.sim-vn-stage').scrollWidth <= st.width }; }, sky);
      ck(`움직임: ${sky} — 무대에 꼭 맞고, 다시 칠하지 않는 값만 움직인다`, g.fit && g.names.length > 0 && g.kids === (['storm', 'blizzard'].includes(sky) ? 1 : 0) && (g.kids === 0 || g.names.length >= 3) && g.props.every((x) => ['transform', 'translate', 'opacity'].includes(x)), JSON.stringify(g));
      await pg.close();
    })());
    jobs.push((async () => {   // 브라우저의 자동 다크 모드 (2026-12-23 실기 — 눈송이가 검게 나왔다). 그릴 때 밝은 배경 무늬를 뒤집으니 색을 어떻게 적어도 소용없고, 그 층을 빼 달라고 해야 한다
      const dark = await launch(pw, ['--blink-settings=forceDarkModeEnabled=true']), pg = await dark.newPage({ viewport: { width: 420, height: 300 } });
      const px = async (sky) => {
        await pg.setContent(`<!doctype html><style>body{margin:0}${vn.vnCss(FX, 1)}.sim-vn-sky::before,.sim-vn-sky::after,.sim-vn-sky i{animation:none!important}</style><div style="position:relative;width:420px;height:300px"><img style="position:absolute;width:420px;height:300px" src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="300"><rect width="420" height="300" fill="#5a6f8a"/></svg>')}"><div class="sim-vn-sky sim-vn-sky-${sky}"></div></div>`);
        const shot = (await pg.screenshot()).toString('base64');
        return pg.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(420, 300).getContext('2d'); c.drawImage(i, 0, 0); const a = c.getImageData(0, 0, 420, 300).data; let hi = 0, lo = 999; for (let j = 0; j < a.length; j += 4) { const s = (a[j] + a[j + 1] + a[j + 2]) / 3; hi = Math.max(hi, s); lo = Math.min(lo, s); } return [Math.round(hi), Math.round(lo)]; }, shot);
      };
      const snow = await px('snow'), rain = await px('rain'), storm = await px('storm'), bliz = await px('blizzard');
      ck('움직임: 자동 다크 모드에서도 눈은 희고 비는 바탕보다 밝다', snow[0] > 200 && snow[1] > 90 && rain[0] > 125 && storm[0] > 135 && bliz[0] > 200 && bliz[1] > 90, JSON.stringify([snow, rain, storm, bliz])); await dark.close();
    })());
    jobs.push((async () => {
      const n = [];
      for (const endSky of ['rain', 'storm', 'blizzard']) { const pg = await stageOf({ endSky }); await pg.emulateMedia({ reducedMotion: 'reduce' }); await pg.waitForTimeout(50); n.push(await pg.evaluate(() => document.getAnimations().filter((a) => /^simvn-(breathe|drift|rain|snow|sway|heat|storm|flash|gale|haze)/.test(a.animationName || '')).length)); await pg.close(); }
      ck('움직임: 기기에서 움직임을 줄여 두면 멈춘다 (폭우의 번개도)', n.every((x) => x === 0), String(n));
    })());
    jobs.push((async () => {   // 맨 위 예외 — 둘째 컷이 처음부터 판정 구간에 있다
      const pg = await open([make(`<img="azki.smile">\n\n짧은 글.\n\n<img="azki.sad">\n\n${P}\n\n${P}\n\n${P}`, 1)], { width: 1280, height: 1100 });
      const v = [];
      for (const y of [0, 10, 30, 80, 10, 0]) v.push((await pg.evaluate((q) => window.__probe(0, q), y)).op[1]);
      ck('맨 위: 둘째 컷은 내리기 시작해야 나온다 (되돌리면 다시 첫 그림)', JSON.stringify(v) === '[0,0,1,1,0,0]', JSON.stringify(v));
      await pg.close();
    })());
    jobs.push((async () => {   // 짧은 글 — 스크롤할 거리가 없어도 둘째 컷까지 갈 수 있어야 한다
      const pg = await open([make('<img="azki.smile">\n\n하나.\n\n<img="azki.sad">\n\n둘.', 1), make('<img="azki.smile">\n\n하나.', 3)]);
      const a = await pg.evaluate(() => window.__probe(0, 0)), b = await pg.evaluate(() => window.__probe(0, 1e6)), c = await pg.evaluate(() => window.__probe(1, 0));
      ck('짧은 글: 맨 위 첫 컷 → 끝까지 내리면 둘째 컷', a.shown === 0 && a.op[1] === 0 && b.shown === 1, JSON.stringify([a, b]));
      ck('컷이 하나면 빈칸도 스크롤도 안 붙는다', c.max === 0 && c.shown === 0, JSON.stringify(c));
      await pg.close();
    })());
    jobs.push((async () => {   // 실제 RP 글이 틀을 깨는 꼴들 (최종 검토에서 나온 것)
      const fill = `\n\n${P}\n\n${P}\n\n${P}`;
      const move = { startWords: { place: 'a', time: '', weather: '' }, startPlace: '숙소', endWords: { place: 'b', time: '', weather: '' }, endPlace: '부두', moveAnchor: '부두 창고 | 22:00' };
      const bad = {
        '대사와 같은 줄의 그림': [`<img="azki.smile"> "안녕."${fill}\n\n"잘 가." <img="azki.sad">${fill}`, {}],
        '안 닫힌 상자': [`<img="azki.smile">\n\n글${fill}\n\n<img="azki.sad">\n\n<div class="phone">쓰다 만 상자${fill}`, {}],
        '남는 닫기': [`<img="azki.smile">\n\n글</div>${fill}\n\n<img="azki.sad">${fill}`, {}],
        '코드 울타리 머리말에서 이동': [`\`\`\`\n📍 부두 창고 | 22:00\n\`\`\`${fill}`, move],
        '안 닫힌 울타리': [`<img="azki.smile">\n\n글${fill}\n\n<img="azki.sad">${fill}\n\n\`\`\`\n쓰다 만 코드`, {}],
        '자르는 상자 안의 그림': [`<img="azki.smile">\n\n글${fill}\n\n<div style="overflow:hidden;border-radius:8px">\n<img="azki.sad">\n상자 글\n</div>${fill}`, {}],
      };
      const names = Object.keys(bad);
      const pg = await open(names.map((k, i) => make(bad[k][0], i * 2 + 1, bad[k][1])), { width: 900, height: 900 });
      for (let i = 0; i < names.length; i++) {
        const top = await pg.evaluate((k) => window.__probe(k, 0), i), end = await pg.evaluate((k) => window.__probe(k, 1e6), i);
        const g = await pg.evaluate((k) => {
          const f = document.querySelectorAll('.sim-vn-frame')[k], scr = f.querySelector('.sim-vn-screen'), st = f.querySelector('.sim-status'), box = f.querySelector('.sim-vn-box');
          return { status: !!st && st.parentElement === f, box: box.offsetHeight / scr.offsetHeight, inBox: [...scr.children].map((c) => c.className || c.tagName).join(), dup: [...f.querySelectorAll('.bot-img')].some((x) => x.offsetHeight > 0), btns: f.querySelector('.sim-vn-btns')?.parentElement === f };
        }, i);
        ck(`깨는 글 — ${names[i]}: 화면 · 상태창이 제자리`, g.status && g.btns && g.box > 0.35 && /^sim-vn-stage,(?:STYLE,)+sim-vn-box$/.test(g.inBox), JSON.stringify(g));
        ck(`깨는 글 — ${names[i]}: 그림이 한 번만, 끝에서 다음 컷으로`, !g.dup && top.shown === 0 && end.shown === 1 && end.op[1] > 0.9, JSON.stringify([g.dup, top.op, end.op]));
      }
      await pg.close();
    })());
    for (const center of [false, true]) jobs.push((async () => {   // 전체화면
      const tag = center ? '전체화면 UI 2' : '전체화면 UI 1';
      const pin = { left: 40, top: 0, width: 1200, height: 800 };
      const pg = await open([make(LONG, 1, { fs: { pin, hidden: false, center } })]);
      await sweep(pg, 0, tag);
      const g = await pg.evaluate(() => {
        const f = document.querySelector('.sim-vn-frame');
        const r = (q) => { const b = f.querySelector(q).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
        const st = f.querySelector('.sim-status'), bt = f.querySelector('.sim-vn-btns');
        const hit = (q) => { const e = f.querySelector(q), b = e.getBoundingClientRect(); const t = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return !!t && (e === t || e.contains(t)); };
        return { frame: r('.sim-vn-screen'), st: r('.sim-status'), box: r('.sim-vn-box'), bt: r('.sim-vn-btns'), ch: r('.sim-vn-ch'), scroll: st.scrollHeight > st.clientHeight, side: st.scrollWidth <= st.clientWidth && bt.scrollWidth <= bt.clientWidth,
          hits: ['.sim-vn-fs', '.sim-vn-hide', '.sim-vn-gear', '.sim-hitvn-btn-0'].map(hit) };
      });
      const L = center ? 472 : 904, T = center ? 28 : 0;   // 칸 40~1240: 기둥 폭 28% = 336
      ck(`${tag}: 기둥 = 상태창 34% · 대사창 · 단추 15%`, JSON.stringify([g.frame, g.st, g.box, g.bt]) === JSON.stringify([[40, 0, 1240, 800], [L, T, L + 336, 272 + T], [L, 272 + T, L + 336, 680], [L, 680, L + 336, 800]]), JSON.stringify(g));
      ck(`${tag}: 긴 상태창은 칸 안에서 세로로 스크롤, 가로로 안 넘친다`, g.scroll && g.side, JSON.stringify(g));
      ck(`${tag}: 인물이 기둥 왼쪽 칸 가운데에 선다`, Math.abs((g.ch[0] + g.ch[2]) / 2 - (40 + L) / 2) <= 2, JSON.stringify(g.ch));
      ck(`${tag}: [▭] · 손잡이 · [⇄] · 단추가 맨 위에서 눌린다`, g.hits.every(Boolean), JSON.stringify(g.hits));
      await pg.evaluate(() => document.querySelector('.sim-vn-frame').classList.add('sim-vn-hidebox'));
      await pg.waitForTimeout(500);
      const h = await pg.evaluate(() => {
        const f = document.querySelector('.sim-vn-frame'), scr = f.getBoundingClientRect(), H = f.querySelector('.sim-vn-hide').getBoundingClientRect();
        const out = (q) => { const b = f.querySelector(q).getBoundingClientRect(); return b.left >= scr.right || b.top >= scr.bottom; };
        return { gone: ['.sim-status', '.sim-vn-box', '.sim-vn-btns'].map(out), tab: H.right <= scr.right + 1 && H.bottom <= scr.bottom + 1 && H.width > 0 };
      });
      ck(`${tag}: 숨기면 기둥 셋이 같이 빠지고 손잡이는 칸 안에 남는다`, h.gone.every(Boolean) && h.tab, JSON.stringify(h));
      await pg.close();
    })());
    jobs.push((async () => {   // 상태창 · 단추가 없으면 대사창이 기둥을 다 쓴다
      const pg = await open([make(LONG, 1, { statusHtml: '', buttons: [], fs: { pin: { left: 0, top: 0, width: 1200, height: 800 }, hidden: false, center: false } })]);
      const b = await pg.evaluate(() => { const x = document.querySelector('.sim-vn-box').getBoundingClientRect(); return [x.top, x.bottom].map(Math.round); });
      ck('상태창 · 단추가 없으면 대사창이 위아래 꽉', b[0] === 0 && b[1] === 800, JSON.stringify(b));
      await pg.close();
    })());
    jobs.push((async () => {   // 강등 — 스크롤 애니메이션이 없는 브라우저 흉내
      const pg = await open([make(LONG, 1).replace(/animation-timeline: --x/g, 'no-such-prop: --x')]);
      const v = await pg.evaluate(() => { const f = document.querySelector('.sim-vn-frame'), b = f.querySelector('.sim-vn-box'); return { stage: f.querySelector('.sim-vn-stage').offsetHeight, imgs: [...f.querySelectorAll('.bot-img')].filter((x) => x.offsetHeight > 0).length, full: b.scrollHeight <= b.clientHeight + 1 }; });
      ck('강등: 무대는 감추고 글 속 그림 9장이 보이며 글이 다 펴진다', v.stage === 0 && v.imgs === 9 && v.full, JSON.stringify(v));
      await pg.close();
    })());
    jobs.push((async () => {   // 어댑터 — 리수바드처럼 생긴 화면에서 진짜로 누른다 (fixed를 가두는 조상 · 거꾸로 쌓는 채팅 · 입력창 · 조작줄)
      const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
      const code = cut('// ── VN 표시 ──', '// ── VN 표시 끝 ──') + cut('// ── VN 전체화면 ──', '// ── VN 전체화면 끝 ──') + cut('const HIT_SCAN_MS = ', '// 제안 칩 클릭 (v0.43)');
      const old = make(LONG, 1), last = make(LONG, 3).replace('<div>항목 80</div>', '<div class="sim-hit sim-hitact-sleep">잔다</div>');
      const pg = await br.newPage({ viewport: { width: 1400, height: 900 } });
      await pg.setContent(`<!doctype html><html><head><style>body{margin:0;background:#222;color:#ddd;font:16px/1.6 sans-serif}
        .side{position:absolute;left:0;top:0;width:200px;height:900px}main{position:absolute;left:200px;top:0;width:1200px;height:900px;contain:layout}
        .default-chat-screen{height:900px;overflow-y:auto;display:flex;flex-direction:column-reverse}.bar{position:sticky;bottom:0;height:70px;flex:none;background:#333;z-index:30}</style></head><body><div class="side">메뉴</div>
        <main><div class="default-chat-screen"><div class="bar"><textarea class="text-input-area"></textarea></div><div data-plugin-chat-panel style="height:40px;flex:none">조작줄</div>
        <div class="chattext">${chat(last)}</div><div class="chattext">${chat(old)}</div></div></main></body></html>`);
      await pg.addScriptTag({ content: src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + ';window.SC = SimCore;' });
      await pg.addScriptTag({ content: PROBE }); await pg.addStyleTag({ content: NOWAIT });
      await pg.evaluate((body) => {
        const wrap = (e) => e && { getClassName: async () => e.className, addClass: async (c) => e.classList.add(c), removeClass: async (c) => e.classList.remove(c), setStyleAttribute: async (v) => e.setAttribute('style', v),
          getBoundingClientRect: async () => e.getBoundingClientRect(), getParent: async () => wrap(e.parentElement), querySelector: async (q) => wrap(e.querySelector(q)), scrollIntoView: async (o) => e.scrollIntoView(o), setTextContent: async (x) => { e.textContent = x; },
          querySelectorAll: async (q) => { const xs = [...e.querySelectorAll(q)]; return { length: async () => xs.length, at: async (i) => wrap(xs[i]) }; } };
        window.acts = []; const kv = {};
        const env = { vnMod: SC.require('vn'), decodeHitClass: SC.require('render').decodeHitClass, schema: { vn: { on: true } }, session: {}, hitDoc: wrap(document.documentElement), hitState: 'on', panelVisible: false, hitLastClick: null, histStates: new Map(), currentChaId: 'c', turnBusy: false,
          safeCall: async (o, m, p) => (typeof o[m] === 'function' ? o[m]() : o[p]), onActionButton: async (id) => { acts.push(id); }, openGamePanel: async (k) => { acts.push('panel:' + k); }, syncUtilButtons: async () => {}, Risuai: { pluginStorage: { getItem: async (k) => kv[k] ?? null, setItem: async (k, v) => { kv[k] = v; } } } };
        window.api = new Function('env', `with (env) { let vnFs = null, vnCache = null; ${body}\nvnMem().btns.set(3, [{ kind: 'map', tab: null }]); return { onDocClick, vnFsOff, vnStateText, fs: () => vnFs }; }`)(env);
        document.addEventListener('click', (ev) => { window.busy = api.onDocClick(ev); }, true);
      }, code);
      const click = async (x, y) => { await pg.mouse.click(x, y); await pg.evaluate(() => window.busy); };
      const mid = (q) => pg.evaluate((s) => { const b = document.querySelector('.sim-vn-n-3').querySelector(s).getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; }, q);
      const box = () => pg.evaluate(() => { const b = document.querySelector('.sim-vn-n-3').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); });
      await pg.evaluate(() => document.querySelector('.sim-vn-n-3 .sim-vn-fs').scrollIntoView({ block: 'center' }));
      await click(...await mid('.sim-vn-fs'));
      await pg.waitForTimeout(350);   // 지난 메시지가 숨으며 조작줄이 도로 내려온다 — 순찰 한 바퀴
      const strip = await pg.evaluate(() => Math.round(document.querySelector('[data-plugin-chat-panel]').getBoundingClientRect().top));
      const on = await box();
      ck('어댑터: [⛶]를 누르면 왼쪽 메뉴 · 입력창 · 조작줄을 안 덮고 채팅 칸에 꽉 찬다', on[0] === 200 && on[1] === 0 && on[2] === 1400 && on[3] === 790 && strip === 790, JSON.stringify([on, strip]));
      ck('어댑터: 지난 VN 메시지는 숨는다', await pg.evaluate(() => document.querySelector('.sim-vn-n-1').offsetHeight === 0), '');
      await sweep(pg, 0, '어댑터 전체화면');
      await click(...await mid('.sim-hitact-sleep'));
      ck('어댑터: 상태창 칸의 액션이 눌린다', (await pg.evaluate(() => acts.splice(0))).join() === 'sleep', '');
      await pg.evaluate(() => { document.querySelector('.sim-vn-n-3 .sim-status').scrollTop = 0; });
      // 상태창을 칸 밖으로 밀면 그 액션이 좌표로는 다른 칸에 있다 — 대사창을 눌러도 안 켜져야 한다
      await pg.evaluate(() => { const s = document.querySelector('.sim-vn-n-3 .sim-status'); s.insertAdjacentHTML('afterbegin', '<div style="height:330px"></div>'); });
      await click(...await mid('.sim-hitact-sleep'));
      ck('어댑터: 칸에 가려진 액션은 안 눌린다', (await pg.evaluate(() => acts.splice(0))).length === 0, '');
      await click(...await mid('.sim-hitvn-btn-0'));
      ck('어댑터: 단추 칸 → 게임 패널', (await pg.evaluate(() => acts.splice(0))).join() === 'panel:map', '');
      // 왼쪽 위 단추 묶음 (v1.51.0) — 처음에는 접혀 있고, [⚙ 설정]을 누르면 같은 상자가 아래로 펼쳐진다
      const menu = () => pg.evaluate(() => { const f = document.querySelector('.sim-vn-n-3'), m = f.querySelector('.sim-vn-menu').getBoundingClientRect(), r = [...f.querySelectorAll('.sim-vn-menu .sim-hit')].filter((e) => e.offsetHeight).map((e) => { const b = e.getBoundingClientRect(); return { t: e.innerText.trim(), in: b.left >= m.left - 1 && b.right <= m.right + 1 && b.bottom <= m.bottom + 1, y: Math.round(b.top), h: b.height }; }); return { t: r.map((x) => x.t), ok: r.every((x) => x.in && x.h >= 28), y: r.map((x) => x.y) }; });
      const m0 = await menu(); await click(...await mid('.sim-vn-gear')); const m1 = await menu(); await click(...await mid('.sim-vn-gear')); const m2 = await menu(); await click(...await mid('.sim-vn-gear'));
      ck('★ 어댑터: 왼쪽 위는 [최소화]와 [설정] 한 줄만 — 누르면 펼쳐지고 또 누르면 접힌다', JSON.stringify([m0.t, m1.t, m2.t]) === JSON.stringify([['▭ 최소화', '⚙ 설정 ▾'], ['▭ 최소화', '⚙ 설정 ▴', '⇄ 배치', '👆 눌러서 읽기'], ['▭ 최소화', '⚙ 설정 ▾']]) && m0.ok && m1.ok && m1.y[0] === m1.y[1] && m1.y[2] > m1.y[1] && m1.y[3] > m1.y[2], JSON.stringify([m0, m1, m2]));
      await click(...await mid('.sim-vn-swap')); await pg.waitForTimeout(450);
      ck('어댑터: [⇄] → 기둥이 가운데로', await pg.evaluate(() => { const b = document.querySelector('.sim-vn-n-3 .sim-vn-box').getBoundingClientRect(); return Math.abs((b.left + b.right) / 2 - 800) < 2; }), '');
      await pg.setViewportSize({ width: 1400, height: 900 }); await pg.evaluate(() => { document.querySelector('main').style.width = '1000px'; }); await pg.waitForTimeout(700);
      ck('어댑터: 칸이 좁아지면 순찰이 따라간다', (await box())[2] === 1200, JSON.stringify(await box()));
      // 눌러서 읽기 (v1.35.0) — 스크롤로 읽을 때는 눌러도 가만히, 바꾸면 누를 때마다 한 묶음. 켜지는 중에 누르면 마저 켠다. 채팅은 안 움직인다
      const look = () => pg.evaluate(() => { const f = document.querySelector('.sim-vn-n-3'), up = [...f.querySelectorAll('.sim-vn-layer')].findIndex((l) => getComputedStyle(l).zIndex === '0'), vis = [...f.querySelectorAll('.sim-vn-pg')].filter((x) => x.offsetHeight > 0), marks = [...f.querySelectorAll('.sim-vn-pg')].map((x) => [...x.querySelectorAll('.sim-vn-m')].length), at = [...f.querySelectorAll('.sim-vn-pg')].indexOf(vis[0]);
        return { vis: vis.length, at, no: f.querySelector('.sim-vn-pgno').textContent, up, want: Math.max(0, marks.slice(0, at + 1).reduce((a, b) => a + b, 0) - 1), done: /sim-vn-done/.test(vis[0].className), last: /sim-vn-last/.test(f.className), top: f.querySelector('.sim-vn-box').scrollTop, chat: document.querySelector('.default-chat-screen').scrollTop }; });
      const s0 = await look(); await click(...await mid('.sim-vn-box')); await pg.waitForTimeout(200); const s1 = await look();
      ck('어댑터: 스크롤로 읽을 때는 눌러도 안 넘어간다', s1.vis > 1 && s1.top === s0.top, JSON.stringify([s0, s1]));
      await click(...await mid('.sim-vn-read')); const a0 = await look(); await pg.waitForTimeout(200); await click(...await mid('.sim-vn-box')); const a1 = await look(); await pg.waitForTimeout(170); await click(...await mid('.sim-vn-box')); const a2 = await look();
      const g0 = await look(); await pg.evaluate(() => { const m = document.querySelector('.sim-vn-n-3 .sim-vn-menu'); m.style.paddingBottom = '40px'; }); const gap = await pg.evaluate(() => { const b = document.querySelector('.sim-vn-n-3 .sim-vn-menu').getBoundingClientRect(); return [b.left + 30, b.bottom - 15]; }); await click(...gap); ck('어댑터: 묶음의 빈 곳을 눌러도 글이 안 넘어간다 · 골라도 펼친 채로 있다', (await look()).at === g0.at && (await menu()).t.length === 4, JSON.stringify([g0, await menu()])); await pg.evaluate(() => { document.querySelector('.sim-vn-n-3 .sim-vn-menu').style.paddingBottom = ''; });
      ck('어댑터: [눌러서 읽기] → 한 묶음만. 채팅을 다시 읽어 기억이 비었어도 화면에서 되읽어 넘어간다', a0.vis === 1 && a1.at === a0.at + 1 && a1.vis === 1, JSON.stringify([a0, a1]));
      ck('어댑터: 켜지는 중에 누르면 넘기지 않고 마저 켠다', !a1.done && a2.at === a1.at && a2.done, JSON.stringify([a1, a2]));
      const walk = { n: 0, bad: [] }; let w = a2;
      const stage = await pg.evaluate(() => { const b = document.querySelector('.sim-vn-n-3 .sim-vn-stage').getBoundingClientRect(); return [b.left + 200, b.top + b.height / 2]; });
      while (!w.last && walk.n++ < 40) {   // 켜지는 중이면 마저 켜고, 칸보다 길면 끝을 보이고, 그다음에 넘어간다 — 많아야 세 번
        const from = w.at; let k = 0;
        do { await pg.waitForTimeout(k ? 320 : 170); await click(...(k % 2 ? stage : await mid('.sim-vn-box'))); w = await look(); } while (w.at === from && ++k < 4);
        if (w.vis !== 1 || w.up !== w.want || w.at !== from + 1 || w.no !== `${w.at + 1} / ${a0.no.split(' / ')[1]}`) walk.bad.push(w);
      }
      ck('어댑터: 끝까지 한 묶음씩 — 건너뛰지 않고, 그림과 쪽수가 맞고, 채팅은 제자리', w.last && !walk.bad.length && w.chat === s0.chat, JSON.stringify([walk, w]).slice(0, 500));
      for (let k = 0; k < 3; k++) { await pg.waitForTimeout(320); await click(...await mid('.sim-vn-box')); } const e1 = await look(); await click(...await mid('.sim-vn-back')); const e2 = await look();
      ck('어댑터: 끝에서는 가만히 · [◀]는 앞 묶음을 다 켜진 채로', e1.at === w.at && e2.at === w.at - 1 && e2.done && !e2.last, JSON.stringify([e1, e2]));
      await click(...await mid('.sim-vn-read')); ck('어댑터: [스크롤로 읽기] → 전부 다시 보인다', (await look()).vis > 1, '');
      const fitted = await pg.evaluate(() => { const f = document.querySelector('.sim-vn-n-3'), s = f.querySelector('.sim-status'), h0 = s.offsetHeight; [...s.children].forEach((x, i) => { if (i < 1 || i > 4) x.remove(); }); return new Promise((ok) => setTimeout(() => { const a = s.getBoundingClientRect(), b = f.querySelector('.sim-vn-box').getBoundingClientRect(); ok([Math.round(a.height), Math.round(b.top - a.bottom), h0]); }, 900)); });
      ck('어댑터: 상태창이 짧아지면 대사창이 바로 밑까지 올라온다', fitted[0] < fitted[2] && Math.abs(fitted[1]) <= 2, JSON.stringify(fitted));
      await click(...await mid('.sim-vn-fs'));
      ck('어댑터: [▭] → 전부 제자리', await pg.evaluate(() => [...document.querySelectorAll('.sim-vn-frame')].every((f) => !f.getAttribute('style') && !/sim-vn-(full|center|hidebox|menuon)/.test(f.className) && f.offsetHeight > 0) && !api.fs()), '');
      await pg.close();
    })());
    await Promise.all(jobs);
    if (process.env.SIMCORE_SHOT) {   // 눈으로 볼 때: SIMCORE_SHOT=폴더
      for (const [n, o] of [['inline', {}], ['ui1', { fs: { pin: { left: 0, top: 0, width: 1280, height: 860 }, hidden: false, center: false } }], ['ui2', { fs: { pin: { left: 0, top: 0, width: 1280, height: 860 }, hidden: false, center: true } }]]) {
        const pg = await open([make(LONG, 1, o)]);
        await pg.evaluate(() => window.__probe(0, 700)); await pg.screenshot({ path: path.join(process.env.SIMCORE_SHOT, `vn-${n}.png`) }); await pg.close();
      }
    }
  } finally { await br.close(); }
  let ok = 0; for (const [c, n, x] of R) { if (c) ok++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : `→ ${x}`); }
  console.log(`[test-vn-render] ${ok}/${R.length} 통과`);
  if (ok < R.length) process.exitCode = 1;
})();
