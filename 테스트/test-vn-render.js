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
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch (e) { /* 받아 둔 다른 판을 찾는다 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const dirs = fs.existsSync(root) ? fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const d of dirs) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe });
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
const chat = (s) => s.replace(/<img="([^"]+)">/g, `<div class="bot-img"><img alt="$1" src="${svg}" width="80"></div>`).replace(/\{\{raw::([^}]*)\}\}/g, svg)
  .split(/\n\n+/).map((b) => (/^<\/?(div|style)/.test(b.trim()) ? b : `<p>${b.replace(/\n/g, '<br>')}</p>`)).join('\n');
const page = (msgs) => `<!doctype html><html><head><style>body{margin:0;background:#222;color:#ddd;font:16px/1.6 sans-serif}</style></head><body>${msgs.map((m) => `<div class="chattext">${chat(m)}</div>`).join('')}</body></html>`;

// 화면에 보이는 층 = 투명도(opacity × filter)가 반을 넘는 마지막 층. 판정선 = 대사창 위쪽 40%(판정 구간 30~45%의 안쪽)
const PROBE = `window.__probe = async (k, y) => {
  const f = document.querySelectorAll('.sim-vn-frame')[k], box = f.querySelector('.sim-vn-box');
  if (y != null) { box.scrollTop = y; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
  const op = [...f.querySelectorAll('.sim-vn-layer')].map((l) => { const c = getComputedStyle(l); const m = /opacity\\(([^)]*)\\)/.exec(c.filter); return Number(c.opacity) * (m ? Number(m[1]) : 1); });
  const b = box.getBoundingClientRect();
  let line = 0;
  f.querySelectorAll('.sim-vn-m').forEach((m) => { if (m.getBoundingClientRect().top <= b.top + b.height * 0.375) line = Number(/sim-vn-s-(\\d+)/.exec(m.className)[1]); });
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
    const open = async (msgs, size = { width: 1280, height: 900 }) => {
      const pg = await br.newPage({ viewport: size });
      await pg.setContent(page(msgs)); await pg.addScriptTag({ content: PROBE });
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
    jobs.push((async () => {   // 맨 위 예외 — 둘째 컷이 처음부터 판정 구간에 있다
      const pg = await open([make(`<img="azki.smile">\n\n짧은 글.\n\n<img="azki.sad">\n\n${P}\n\n${P}\n\n${P}`, 1)], { width: 1280, height: 1100 });
      const v = [];
      for (const y of [0, 10, 20, 40, 80]) v.push((await pg.evaluate((q) => window.__probe(0, q), y)).op[1]);
      ck('맨 위: 둘째 컷이 0에서 시작해 내릴수록 나타난다', v[0] === 0 && v.every((x, i) => i === 0 || x >= v[i - 1]) && v[1] > 0 && v[1] < v[3] && v[4] > 0.9, JSON.stringify(v));
      await pg.close();
    })());
    jobs.push((async () => {   // 짧은 글 — 스크롤할 거리가 없어도 둘째 컷까지 갈 수 있어야 한다
      const pg = await open([make('<img="azki.smile">\n\n하나.\n\n<img="azki.sad">\n\n둘.', 1), make('<img="azki.smile">\n\n하나.', 3)]);
      const a = await pg.evaluate(() => window.__probe(0, 0)), b = await pg.evaluate(() => window.__probe(0, 1e6)), c = await pg.evaluate(() => window.__probe(1, 0));
      ck('짧은 글: 맨 위 첫 컷 → 끝까지 내리면 둘째 컷', a.shown === 0 && a.op[1] === 0 && b.shown === 1, JSON.stringify([a, b]));
      ck('컷이 하나면 빈칸도 스크롤도 안 붙는다', c.max === 0 && c.shown === 0, JSON.stringify(c));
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
          hits: ['.sim-vn-fs', '.sim-vn-hide', '.sim-vn-swap', '.sim-hitvn-btn-0'].map(hit) };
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
