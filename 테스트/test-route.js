// v1.34.0 🚉 노선도 · 💡 전광판 — 재료 · 그림 · 검증 · 배경 이름 · 편집기 칸. 플레이라이트가 있으면 진짜 크롬으로도 본다.
const path = require('path'), fs = require('fs');
const __P = (...p) => path.resolve(__dirname, ...p);
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), core = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {'));
(0, eval)(core + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, M = SC.require('map'), RT = SC.require('route'), L = SC.require('led'), E = SC.require('engine'), T = SC.require('tablet'), V = SC.require('vn');
const { validateSchema } = SC.require('validate');
let pass = 0, fail = 0;
const ck = (n, c, x = '') => { if (c) pass++; else fail++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : `→ ${x}`); };
const eq = (n, a, b) => ck(n, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a));

const BOT = {
  meta: { name: '노선' },
  vars: [{ id: 'loc', label: '위치', type: 'enum', enum: ['집', '역', '숲', '항구'], init: '집' }, { id: 'lv', label: '단계', type: 'int', init: 0, min: 0, max: 5 }, { id: 'sky', label: '날씨', type: 'enum', enum: ['맑음', '비'], init: '비' }],
  map: {
    label: '마을', ratio: 0.5, locVar: 'loc', placeBg: true,
    places: [{ name: '집', x: 10, y: 50, desc: '작은 집' }, { name: '역', x: 40, y: 50, desc: '낡은 역' }, { name: '숲', x: 60, y: 20, known: 'lv >= 1' }],
    exits: [{ label: '바깥', dir: 'w', at: 50, to: 'far' }],
    routes: [{ label: '큰길', color: '#f00', path: ['집', '역'] }, { label: '숲길', path: ['역', '숲'] }, { path: ['바깥', '집'] }],
    sheets: [{ id: 'far', label: '바다', places: [{ name: '항구', x: 50, y: 50 }] }],
  },
  vn: { on: true, bg: { pattern: 'bg.{place}.{weather}', places: { 집: 'home', 역: 'station' }, weatherVar: 'sky', weather: { 맑음: 'clear', 비: 'rain' }, fallback: { weather: ['clear'] } } },
};
const J = (x) => JSON.parse(JSON.stringify(x)), bot = (f) => { const s = J(BOT); if (f) f(s); return s; };
const st = (s, v = {}) => { const x = E.initState(s); Object.assign(x.vars, v); return x; };
const view = (s, v, o) => M.mapView(s, st(s, v), E.makeLookup, o);
const issues = (s) => validateSchema(s), errs = (s) => (issues(s).errors || issues(s)).filter?.((x) => (x.level ?? 'error') === 'error') ?? [];
const text = (s) => JSON.stringify(issues(s));

// ① 재료
{
  const v = view(BOT, {});
  eq('① 노선 — 이름 · 색 · 지나는 자리', v.routes.map((r) => [r.label, r.color, r.stops.map((x) => [x.x, x.y, x.lit])]), [['큰길', '#f00', [[10, 50, true], [40, 50, true]]], ['숲길', RT.LINE_COLORS[1], [[40, 50, true], [60, 20, false]]], ['', RT.LINE_COLORS[2], [[4, 50, true], [10, 50, true]]]]);
  ck('① 단계가 오르면 불이 켜진다', view(BOT, { lv: 1 }).routes[1].stops[1].lit === true, '');
  ck('① 노선이 없는 장 · 옛 지도에는 키도 없다', !('routes' in view(BOT, {}, { sheet: 'far' })) && !('routes' in view(bot((s) => { delete s.map.routes; delete s.map.placeBg; }), {})) && !('placeBg' in view(bot((s) => { delete s.map.placeBg; }), {})), '');
  eq('① 꺾은 길 — 곧게 가다 비스듬히, 세로로 서면 가로세로를 바꾼다', [RT.bendPath({ x: 0, y: 0 }, { x: 50, y: 20 }, 200, 100, false), RT.bendPath({ x: 0, y: 0 }, { x: 50, y: 20 }, 200, 100, true), RT.bendPath({ x: 10, y: 80 }, { x: 10, y: 20 }, 200, 100, false)], ['M0 0L80 0L100 20', 'M0 0L0 80L20 100', 'M20 80L20 20L20 20']);
}
// ② 그림
{
  const h = M.renderMapHtml(view(BOT, {}), {}, { led: true });
  ck('② 노선도 틀 · 넓은 화면과 좁은 화면 두 벌', h.includes('class="scm scm-route"') && h.includes('scm-rwide') && h.includes('scm-rtall') && h.includes('--scm-tall:200%'), h.slice(0, 300));
  ck('② 안 열린 장소는 단추도 이름도 없이 꺼진 점', !h.includes('숲<') && /<span class="scm-rn scm-off"/.test(h) && /<path class="scm-off"/.test(h), '');
  ck('② 고른 것이 없으면 지금 여기의 사정 · 줄 이름', h.includes('작은 집') && h.includes('<div class="scm-dt-where">큰길</div>') && /scm-here scm-sel/.test(h), '');
  ck('② 이정표는 문 단추로', /<button type="button" class="scm-rgate scm-ge-left" data-scm-go="far"/.test(h), '');
  ck('② 카드 제목은 전광판(led일 때만)', h.includes('scm-dt-title sct-led') && !M.renderMapHtml(view(BOT, {}), {}).includes('sct-led'), '');
  ck('② 구역 칸 · 보통 핀은 안 그린다', !h.includes('scm-zone') && !h.includes('class="scm-pin'), '');
  ck('② 열린 태그와 닫힌 태그 수가 같다', ['div', 'span', 'button', 'svg'].every((t) => (h.match(new RegExp(`<${t}[ >]`, 'g')) || []).length === (h.match(new RegExp(`</${t}>`, 'g')) || []).length), '');
  const x = bot((s) => { s.map.places[1].name = '<b>역'; s.map.routes[0] = { label: '<i>', color: 'red;}</style>', path: ['집', '<b>역'] }; }), y = M.renderMapHtml(view(x, {}), {});
  ck('② 이름 · 색은 거른다', !y.includes('<b>역') && !y.includes('</style>') && y.includes('&lt;i&gt;'), '');
}
// ③ 장소 배경
{
  const s = st(BOT), at = (sel) => M.bgPlaceOf(view(BOT, {}), sel), set = new Set(['bg.home.rain', 'bg.station.clear']), name = (p, state = s) => V.placeBgName(BOT, state, p, { set, picks: new Map() }, E.makeLookup);
  eq('③ 고른 곳 · 없으면 지금 여기 · 구경만 하는 노선도는 첫 장소', [at('p1'), at(null), at('p2'), M.bgPlaceOf(view(bot((b) => { b.map.locVar = undefined; }), {}), null)], ['역', '집', '집', '집']);
  eq('③ 지금 날씨 그림, 없으면 대신할 그림, 그것도 없으면 null', [name('집'), name('역'), name('항구')], ['bg.home.rain', 'bg.station.clear', null]);
  ck('③ placeBg를 안 켜면 · VN이 꺼지면 안 쓴다', M.bgPlaceOf(view(bot((b) => { delete b.map.placeBg; }), {}), 'p1') === null && V.placeBgName(bot((b) => { b.vn.on = false; }), s, '집', { set }, E.makeLookup) === null, '');
}
// ④ 검증
{
  ck('④ 성한 노선은 조용하다', !/routes|placeBg/.test(text(BOT)), text(BOT).slice(0, 300));
  for (const [n, f, w] of [['배열이 아님', (s) => { s.map.routes = {}; }, '$.map.routes'], ['path가 글', (s) => { s.map.routes[0].path = '집'; }, '$.map.routes[0].path'], ['없는 장소', (s) => { s.map.routes[0].path = ['집', '달']; }, '달'], ['더한 장', (s) => { s.map.sheets[0].routes = [{ path: ['집', '항구'] }]; }, '$.map.sheets[0].routes[0].path'], ['placeBg 글', (s) => { s.map.placeBg = 'y'; }, '$.map.placeBg'], ['VN 없이 placeBg', (s) => { delete s.vn; }, '$.map.placeBg'], ['led 글', (s) => { s.party = { nav: 'apps', led: 1, tabs: [{ id: 'a', label: 'A', template: '<div>x</div>' }] }; }, '$.party.led']]) ck(`④ ${n}`, text(bot(f)).includes(w), text(bot(f)).slice(0, 200));
}
// ⑤ 전광판
{
  eq('⑤ 글자 나누기 — 이모지는 한 덩이', L.ledCells(' 🥛  꿀 1 ').map((c) => [c.ch, c.emoji]), [['🥛', true], [' ', false], ['꿀', false], [' ', false], ['1', false]]);
  eq('⑤ 크기 — 클래스 · 좁은 화면', [L.ledPitch('sct-led', false), L.ledPitch('x sct-led-l', false), L.ledPitch('sct-led sct-led-s', true)], [3, 4, 1.5]);
  const v = { label: 'P', tabs: [{ id: 'a', name: '창고', slots: [], items: [], actions: [] }], home: { bar: ['x'], right: '5cr', todo: [] } }, on = T.renderTabletHtml({ ...v, led: true }, { tab: 'a' }), off = T.renderTabletHtml(v, { tab: 'a' });
  ck('⑤ party.led — 제목과 오른쪽 위 글자만, 안 켜면 그대로', on.includes('<h2 class="sct-led sct-led-s">창고</h2>') && on.includes('class="sct-right sct-led sct-led-s"') && !off.includes('sct-led') && off.includes('<h2>창고</h2>'), on);
  const font = fs.readFileSync(__P('../core/led-font.js'), 'utf8');
  ck('⑤ 글꼴에 저작권 표시와 허락 전문이 붙어 있다', /Copyright .*Lee Minseo/.test(font) && font.includes('SIL OPEN FONT LICENSE Version 1.1') && src.includes('SIL OPEN FONT LICENSE Version 1.1'), '');
  ck('⑤ 어댑터 — 태블릿을 그린 뒤 켜고, 고른 장소의 배경을 읽는다', src.includes('ledMod.lightLeds(box, window)') && src.includes('mapMod.bgPlaceOf(view, mapUi.sel)'), '');
}
// ⑥ 어댑터 · 진짜 크롬
(async () => {
  {   // 고른 장소의 배경 — mapBody를 소스에서 떼어 가짜 DOM으로. 늦게 온 앞 그림이 새 그림을 덮지 않는다
    const a = src.indexOf('  function mapBody(card, view'), fn = src.slice(a, src.indexOf('\n  }\n', a) + 4), waits = {}, log = [];
    const mk = () => { const el = { kids: [], isConnected: true, addEventListener() {}, setAttribute() {}, set innerHTML(v) { this.html = v; }, appendChild(c) { this.kids.push(c); }, insertBefore(c) { this.img = c; log.push(c.src || '빈'); }, remove() { surf.img = null; }, querySelector(q) { return q === '.scm-surface' ? surf : q === '.scm-bg' ? this.img || null : null; } }; return el; };
    const surf = mk(); let ui = { sel: null };
    const go = new Function('document', 'mapMod', 'vnMod', 'engine', 'schema', 'session', 'currentChaId', 'portraitCache', 'resolvePortraitUrl', 'vnAssetIndex', 'getUi', `let mapBgShown = { sheet: null, url: null, ask: null }; ${fn.replace(/mapUi/g, 'getUi()')}; return mapBody;`)(
      { createElement: mk }, M, V, E, BOT, { current: st(BOT) }, 'c', new Map(), (n) => new Promise((ok) => { waits[n] = () => ok('blob:' + n); }), async () => ({ set: new Set(['bg.home.rain', 'bg.station.clear']), picks: new Map() }), () => ui);
    const tick = () => new Promise((r) => setTimeout(r, 5));
    go(mk(), view(BOT, {})); await tick(); ui = { sel: 'p1' }; go(mk(), view(BOT, {})); await tick();
    waits['bg.station.clear'](); await tick(); waits['bg.home.rain'](); await tick();
    ck('⑥ 고른 장소의 배경을 읽고, 늦게 온 앞 그림은 버린다', surf.img?.src === 'blob:bg.station.clear', JSON.stringify([surf.img?.src, Object.keys(waits)]));
  }
  let pw = null;
  for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!pw && p) try { pw = require(p); } catch (e) { /* 다음 자리 */ } }
  let br = null;
  if (pw) {
    try { br = await pw.chromium.launch(); } catch (e) {
      const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'), d = fs.existsSync(root) ? fs.readdirSync(root).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse() : [];
      const exe = d.map((x) => path.join(root, x, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')).find((x) => fs.existsSync(x));
      if (exe) br = await pw.chromium.launch({ executablePath: exe });
    }
  }
  if (!br) console.log('건너뜀 — 플레이라이트 없음');
  else {
    try {
      for (const [w, tall] of [[1500, false], [390, true]]) {
        const pg = await br.newPage({ viewport: { width: w, height: 900 } });
        await pg.setContent('<style>*{box-sizing:border-box}</style><div id="sc-game"></div>');
        await pg.addScriptTag({ content: core + ';window.SC = SimCore;' });
        const r = await pg.evaluate(async (S) => {
          const M = SC.require('map'), L = SC.require('led'), E = SC.require('engine'), g = document.getElementById('sc-game');
          document.head.appendChild(Object.assign(document.createElement('style'), { textContent: M.MAP_CSS + L.LED_CSS }));
          g.innerHTML = '<b class="sct-led sct-led-run" style="color:rgb(255,0,0)">꿀 25</b>' + M.renderMapHtml(M.mapView(S, E.initState(S), E.makeLookup), {}, { led: true });
          const n = await L.lightLeds(g, window), c = g.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60 && d[i + 3] > 200) red++;
          const box = (q) => g.querySelector(q).getBoundingClientRect(), f = box('.scm-surface'), a = box('[data-scm="p1"]'), at = [(a.left + a.width / 2 - f.left) / f.width, (a.top + a.height / 2 - f.top) / f.height].map((x) => Math.round(x * 100));
          return { n, red, label: c.getAttribute('aria-label'), again: await L.lightLeds(g, window), at, hit: Math.min(a.width, a.height), wide: getComputedStyle(g.querySelector('.scm-rwide')).display, over: getComputedStyle(g.querySelector('.scm-detail')).position };
        }, BOT);
        ck(`⑥ ${w}px: 도트가 글자 색으로 켜지고 두 번 켜지지 않는다`, r.n === 2 && r.red > 100 && r.label === '꿀 25' && r.again === 0, JSON.stringify(r));
        eq(`⑥ ${w}px: ${tall ? '세로로 선다' : '가로로 눕는다'} · 누르는 칸 크기 · 카드 자리`, [r.at, r.hit, r.wide === 'none', r.over], tall ? [[50, 40], 46, true, 'sticky'] : [[40, 50], 60, false, 'absolute']);
        await pg.close();
      }
    } finally { await br.close(); }
  }
  console.log(`${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
})();
