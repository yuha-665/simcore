const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.42.0 🔴 라이브 방송 — 어댑터의 진짜 조각(VN 표시 · 전체화면 · 방송 · 태블릿)을 진짜 크롬에서 눌러 본다. 리수의 요소 감싸개와 보조 모델만 가짜다.
// 그림으로 보려면: node 테스트/test-stream-ui.js <폴더>. 플레이라이트가 없으면 건너뛴다. 규칙은 test-stream.js가 본다.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), CORE = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')), ADAPTER = src.slice(src.indexOf('(async () => {'));
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const fnOf = (head) => { const i = ADAPTER.indexOf('\n  ' + head); if (i < 0) throw new Error('어댑터에 없음: ' + head); return ADAPTER.slice(i, ADAPTER.indexOf('\n  }\n', i) + 5); };
const cutSrc = (a, b) => { const i = ADAPTER.indexOf(a), j = ADAPTER.indexOf(b, i); if (i < 0 || j < 0) throw new Error('구간 없음: ' + a); return ADAPTER.slice(i, j); };
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) { const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe }); }
  return null;
}
const render = fs.readFileSync(__P('test-vn-render.js'), 'utf8'), MD = render.slice(render.indexOf('const esc = (t)'), render.indexOf('const chat = (s)'));

const BOT = {
  simcore: '0.1', meta: { name: '방송 시험' },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'coin', label: '코인', type: 'int', init: 1000, min: 0, max: 9999 }, { id: 'love', label: '호감', type: 'int', init: 0, min: 0, max: 100 }],
  actions: [{ id: 'end', label: '⏹ 방송 끝내기', instant: true, mode: 'oneshot', when: 'live_on', effects: [{ set: 'live_on', expr: 'false' }] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat', 'dan'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '{coin}' }, tabs: [{ id: 'cast', label: '방송', icon: '📡', panel: 'stream' }] },
  vn: { on: true, layout: 'center', read: 'click', names: { ann: '앤', bea: '비', cat: '캣', dan: '댄' } },
  stream: { on: true, when: 'live_on', title: '저녁 방송', host: '앤', topic: '질문 받아요', viewers: '128', guide: '반말', actions: ['end'], send: { as: 'viewer', name: '새벽반', give: { var: 'coin', amounts: [100, 500, 2000], unit: '코인', effects: [{ set: 'love', expr: 'love + 1' }] } } },
};
const PAGE = `${CORE};
  let gazUi = { s: null, no: null, note: '', opened: null }, gazBusy = false, arcUi = { s: null, view: null, host: null, pick: null, note: '', rival: '', fit: '', done: null, round: 0, timer: 0, sig: '' };
  const Q = SimCore.require, letterMod = Q('letters'), gazMod = Q('gazette'), gazView = Q('gazetteview'), arcMod = Q('arcade'), arcView = Q('arcadeview'), roomView = Q('playroomview'), watchView = Q('playwatchview'),  engine = Q('engine'), partyMod = Q('party'), tabletMod = Q('tablet'), talkMod = Q('msgrapp'), msgrMod = Q('messenger'), ledMod = Q('led'), scheduleMod = Q('schedule'), mapMod = Q('map'), vnMod = Q('vn'), assetsMod = Q('assets'), streamMod = Q('stream'), bgmMod = Q('bgm'), castView = Q('streamview'), achMod = Q('achieve'), achView = Q('achview'), calView = Q('calview'), calBody = () => null, paperMod = Q('papers'), bondMod = Q('bond'), bondView = Q('bondview'), paperView = Q('paperview'), resolvePortraitUrl = async (n) => (/^(no)/.test(n) ? null : 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect width="832" height="1216" fill="#8ac"/><circle cx="416" cy="267" r="40" fill="#d33"/></svg>')), boardMod = Q('board'), shopMod = Q('shop'), questMod = Q('quest'), calendarMod = Q('calendar'), { renderPanelTemplate, scopeCss, decodeHitClass } = Q('render'), { SimSession } = Q('session');
  let schema, session, vnFs = null, vnCache = null, histStates = new Map(), lastOutIndex = -1, hitState = 'on', hitDoc = null, currentChaId = 'c', gameBuilt = false, gameKind = 'party', gameVisible = false, panelVisible = false, gameNotice = null, gameOpenSlot = null, gameOpenTab = null, scheduleView = { confirm: false }, turnBusy = false, panelBuilt = false, msgrView = { roomId: null, drafts: {} }, shopView = null, boardView = null, questView = null, mapUi = {}, mapBgShown = {}, gameTabSearch = '', gameCalYm = null, gameCalSel = null, castUi = { body: '', name: null, amount: 0, note: null }, castBusy = false, castSending = false, castDrip = null, achBorn = null, achUi = { group: null, list: false, pick: null, fresh: [] }, achBook = { cha: null, map: {} }, achQueue = [], achRun = null;
  const log = { saved: 0, prompts: [], freed: 0, held: 0 }; let answer = null;
  const modulePackState = { moduleAssetNames: [] }, MARKER_RE = /⟦simcore:(\\d+)⟧/g, stripMarkers = (t) => String(t).replace(/⟦simcore:\\d+⟧/g, '').trimEnd(), schemaForState = () => schema, histFetch = async () => {}, getAssetSources = async () => ({ sources: [] });
  const Risuai = { pluginStorage: { getItem: async () => null, setItem: async () => {} }, showContainer: async () => {}, hideContainer: () => {}, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0, getChatFromIndex: async () => ({ message: [{ data: '앤이 병을 들었다.' }] }) };
  const safeCall = async (o, m, p) => (typeof o[m] === 'function' ? o[m]() : o[p]), TURN_BUSY_MSG = '바쁨', escapeText = (x) => String(x), loadForCurrentChar = async () => {}, initClickControls = async () => {}, persistCurrent = async () => { log.saved++; }, mirrorVars = async () => {}, refreshStatusDom = async () => true, updateControlStrip = async () => {}, renderPanel = () => {}, syncUtilButtons = async () => {}, talkBody = () => null, scheduleBody = () => {}, scheduleWeekdays = () => [], mapViewNow = () => null;
  const humanCond = (x) => x, callAuxLLM = (prompt) => { log.prompts.push(prompt); return new Promise((ok) => { answer = ok; }); };
  // 리수의 SafeElement 흉내 — 요소를 직접 안 주고 메서드로만
  const wrap = (e) => e && ({ querySelector: async (q) => wrap(e.querySelector(q)), querySelectorAll: async (q) => { const l = [...e.querySelectorAll(q)].map(wrap); return { length: async () => l.length, at: async (i) => l[i] }; }, getBoundingClientRect: async () => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; },
    getClassName: async () => e.className, addClass: async (c) => e.classList.add(c), removeClass: async (c) => e.classList.remove(c), setStyleAttribute: async (s) => e.setAttribute('style', s), setInnerHTML: async (h) => { e.innerHTML = h; }, getOuterHTML: async () => e.outerHTML, setTextContent: async (t) => { e.textContent = t; }, scrollIntoView: async (o) => e.scrollIntoView(o), getParent: async () => wrap(e.parentElement), createElement: async (t) => wrap(document.createElement(t)), appendChild: async (x) => { e.appendChild(x.raw()); }, remove: async () => e.remove(), setClassName: async (c) => { e.className = c; }, raw: () => e,
    addEventListener: async (t, f, o) => { if (window.NO_END && t === 'scrollend') throw new Error('막힘'); const id = 'ev' + (wrap.n = (wrap.n || 0) + 1), g = (ev) => f({ type: ev.type }); (wrap.ev ||= new Map()).set(id, g); document.addEventListener(t, g, o); return id; }, removeEventListener: async (t, id) => { document.removeEventListener(t, wrap.ev?.get(id), true); wrap.ev?.delete(id); } });
  ${cutSrc('// ── VN 표시 ──', '// ── VN 표시 끝 ──')}
  ${cutSrc('// ── VN 전체화면 ──', '// ── VN 전체화면 끝 ──')}
  ${cutSrc('// ── 🔴 라이브 방송 (v1.42.0)', '// ── 커뮤니티 보드 패널 (v0.95)')}
  ${['function utilButtonSpecs()', 'function safeAvailability(', 'function currentActionStates()', 'function buildGameSkeleton()', 'function applyGameCss()', 'async function boardSaveNow(', 'async function boardNarrative(', 'async function openGamePanel(', 'function closeGamePanel()', 'function renderTablet(', 'function renderPartyPanel(', 'async function commitPanelChanges(', 'async function onActionButton(', 'function gazBody(', 'async function gazGet(', 'function arcStop()', 'function arcBody(', 'function arcStart(', 'async function arcCommit('].map(fnOf).join('\n')}
  function renderGamePanel() { const root = document.getElementById('sc-game'); if (gameKind === 'party') renderPartyPanel(root); else if (gameKind === 'stream') renderStreamPanel(root); else if (gameKind === 'ach') renderAchPanel(root); }
  ${MD}
  const COLOR = { ann: '#c88', bea: '#8c8', cat: '#88c', dan: '#cc8' }, fig = (w) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect x="260" y="60" width="312" height="1156" rx="120" fill="' + (COLOR[w] || '#555') + '"/></svg>');
  // 리수의 메시지 처리 흉내 — 에셋 주소 · 마크다운 · 클래스와 CSS 선택자에 x-risu-
  const pre = (c) => (/^x-risu-/.test(c) ? c : 'x-risu-' + c);
  const risu = (h) => mdLike(h.replace(/<img="[^"]*">/g, '<div class="bot-img"></div>').replace(/\\{\\{raw::(\\w+)[^}]*\\}\\}/g, (_, w) => fig(w)))
    .replace(/<style>([\\s\\S]*?)<\\/style>/g, (_, css) => '<style>' + css.replace(/\\.(-?[a-zA-Z_][\\w-]*)(?=[^{}]*\\{)/g, (m, c) => (/^\\d/.test(c) ? m : '.' + pre(c))) + '</style>').replace(/class="([^"]*)"/g, (_, c) => 'class="' + c.split(/\\s+/).filter(Boolean).map(pre).join(' ') + '"');
  const texts = new Map();
  window.T = {
    async boot(s, vars) { schema = s; const kv = new Map(); session = new SimSession(s, { get: async (k) => kv.get(k) ?? null, set: async (k, v) => { kv.set(k, v); }, del: async (k) => { kv.delete(k); }, keys: async () => [...kv.keys()] }, { chatId: 'x' }); session.current = engine.initState(s); session.current.meta.setupDone = true; Object.assign(session.current.vars, vars); buildGameSkeleton(); hitDoc = wrap(document.body); },
    async turn(n, text, lines) { const send = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); log.block = JSON.stringify(send); session.current = engine.outputPhase(schema, send.state, {}, {}, { rng: () => 0.5, stream: lines }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; texts.set(n, text); await T.paint(); },
    put(n, t) { texts.set(n, t); },
    async paint() { const host = document.querySelector('.default-chat-screen .msgs'); const out = []; for (const [n, t] of texts) out.push('<div class="chattext">' + risu(await vnRender(t + '\\n\\n⟦simcore:' + n + '⟧', (i) => '<div class="sim-status" id="simst-' + i + '">상태 ' + i + '</div>')) + '</div>'); host.innerHTML = out.join(''); },
    async click(x, y) { const used = [], root = await vnHitRoot(x, y, used); if (!root) { await vnTurn(1); return '글'; } const l = await vnList(root, '[class*="sim-hit"]', used); for (const el of l) { const r = await el.getBoundingClientRect(); if (r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) { const h = decodeHitClass(await el.getClassName()); if (h && h.kind === 'vn') { await vnOnHit(h); return h.op; } } } return null; },
    sync: () => vnSync(), reply: (v) => { const f = answer; answer = null; f(v); }, peek: () => ({ vars: session.current.vars, stream: session.current.stream, waiting: !!answer, game: gameVisible, kind: gameKind, tab: gameOpenTab, ...log }), set(k, v) { if (k === 'turnBusy') turnBusy = v; }, fs: () => vnFs && { live: !!vnFs.live, center: vnFs.center }, more: () => castMore(),
  };`;
const HTML = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#222;color:#ddd;font:16px/1.6 "Malgun Gothic",sans-serif}.default-chat-screen{height:100%;overflow:auto}#sc-game{position:fixed;inset:0;z-index:99}</style></head><body><div class="default-chat-screen"><div class="msgs"></div><div><textarea class="text-input-area" style="width:100%;height:44px;box-sizing:border-box"></textarea></div></div></body></html>';
const tag = (w, t) => `<img="${w}.smile">\n\n"${t}"`, chatOf = (n) => Array.from({ length: n }, (_, i) => ({ who: ['ㅇㅇ', '조합원3', '언덕너머'][i % 3], text: `채팅 ${i + 1}` }));

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, vars = { live_on: true }) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text())) p.errs.push(m.text()); }); await p.setContent(HTML); await p.addScriptTag({ content: PAGE }); await p.evaluate(([s, v]) => T.boot(s, v), [BOT, vars]); return p; };
  const at = (p, c, n = -1) => p.evaluate(([q, k]) => { const l = [...document.querySelectorAll(`.x-risu-${q}`)].filter((e) => e.getBoundingClientRect().width > 0), e = l.at(k); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; }, [c, n]);
  const hit = async (p, c) => { const r = await at(p, c); if (!r) throw new Error('안 보임: ' + c); return p.evaluate(([x, y]) => T.click(x, y), [r.x + r.w / 2, r.y + r.h / 2]); };
  const on = (p) => p.evaluate(() => { const f = [...document.querySelectorAll('.x-risu-sim-vn-frame')].filter((e) => e.offsetWidth).at(-1), l = [...f.querySelectorAll('.x-risu-sim-vn-scene')].filter((e) => Number(getComputedStyle(e).opacity) > 0.5).at(-1); return [...l.querySelectorAll('.x-risu-sim-vn-ch')].map((e) => { const r = e.getBoundingClientRect(); return { who: /fill%3D%22%23(\w+)/.exec(e.src)?.[1], x: r.left + r.width / 2, h: r.height, b: r.bottom }; }).sort((a, c) => a.x - c.x); });
  const seen = (p) => p.evaluate(() => { const f = [...document.querySelectorAll('.x-risu-sim-vn-live')].filter((e) => e.offsetWidth).at(-1), l = f.querySelector('.x-risu-sim-cast-list').getBoundingClientRect(); return [...f.querySelectorAll('.x-risu-sim-cast-in')].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 8 && Number(getComputedStyle(e).opacity) > 0.9 && r.top >= l.top - 2 && r.bottom <= l.bottom + 1; }).map((e) => e.textContent.trim()); });
  const lit = (p) => p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-frame')].filter((e) => e.offsetWidth).at(-1).querySelectorAll('.x-risu-sim-cast-in').values().toArray().filter((e) => e.offsetHeight > 8).length);
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const near = (a, c, d = 3) => Math.abs(a - c) <= d;
  const jobs = [];

  jobs.push((async () => {   // 전체화면 PC — 가운데 배치 봇
    const p = await open(1500, 844, { live_on: false });
    await p.evaluate(([t]) => T.turn(1, t, null), [tag('ann', '안녕')]);
    await p.evaluate(() => vnFsOn()); await p.waitForTimeout(500);
    const c0 = await at(p, 'sim-vn-box');
    ck('방송 전 — 가운데 배치 그대로, 채팅이 없다', near(c0.x + c0.w / 2, 750, 20) && !(await at(p, 'sim-cast-chat')), J(c0));   // 자막도 없다
    await p.evaluate(() => { session.current.vars.live_on = true; });
    await p.evaluate(([t, l]) => T.turn(3, t, l), [[tag('ann', '하나'), tag('bea', '둘'), tag('cat', '셋'), tag('dan', '넷')].join('\n\n'), chatOf(8)]);
    await p.evaluate(() => T.sync()); await p.waitForTimeout(1700);
    const [tv, tx, ch, bt] = [await at(p, 'sim-vn-stage'), await at(p, 'sim-vn-box'), await at(p, 'sim-cast-chat'), await at(p, 'sim-vn-btns')];
    ck('라이브 — 방송 75 · 본문 25, 채팅은 방송 왼쪽 위에 자막으로', near(tv.r, 1500 * 0.75 - 12, 4) && near(tx.x, 1500 * 0.75, 4) && near(tx.r, 1500, 2) && ch.x > tv.x && ch.r < tv.x + tv.w * 0.5 && ch.y > tv.y + 30 && ch.b < tv.y + tv.h * 0.25, J([tv, tx, ch]));
    ck('본문은 위에서 단추 칸까지, 단추는 본문 밑에', tx.y <= 1 && near(tx.b, bt.y, 3) && near(bt.x, tx.x, 2), J([tx, bt]));
    ck('상태창 · 배치 단추 · 손잡이는 감춘다', !(await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-live')].at(-1).querySelectorAll('.x-risu-sim-status,.x-risu-sim-vn-swap,.x-risu-sim-vn-hide').values().toArray().some((e) => e.offsetHeight))), '');
    const h1 = await on(p), n1 = await lit(p);
    ck('첫 묶음 — 한 명이 가운데 크게, 채팅은 두 줄만', h1.length === 1 && near(h1[0].x, tv.x + tv.w * 0.51, 8) && h1[0].h > tv.h * 0.93 && n1 === 2, J([h1, n1]));
    await p.waitForTimeout(500);
    const step = async () => { for (let i = 0; i < 3; i++) { const was = await p.evaluate(() => vnMem().at.get(3).i); await p.waitForTimeout(170); await hit(p, 'sim-vn-box'); if (await p.evaluate(() => vnMem().at.get(3).i) !== was) break; } await p.waitForTimeout(1700); };
    await step(); const h2 = await on(p), n2 = await lit(p);
    await step(); const h3 = await on(p), n3 = await lit(p); await shot(p, '1-전체화면-세명');
    ck('넘길 때마다 채팅이 더 올라온다', n2 === 4 && n3 === 6, J([n1, n2, n3]));
    ck('둘 → 셋 — 셋째가 가운데, 저마다 떨어져 선다', h2.length === 2 && h3.length === 3 && J(h3.map((x) => x.who)) === J(['c88', '88c', '8c8']) && h3[1].x - h3[0].x > tv.w * 0.26 && h3[2].x - h3[1].x > tv.w * 0.26, J(h3));
    ck('사람이 늘수록 작아진다 — 셋이면 지금 전체화면의 7할 넘게', h1[0].h > h2[0].h && h2[0].h > h3[0].h && h3[0].h > 844 * 0.7 && h3.every((x) => x.b <= tv.b + 1), J([h1[0].h, h2[0].h, h3[0].h]));
    const cap = await at(p, 'sim-cast-list'); ck('자막이 세 사람의 얼굴을 안 가린다 — 그림 머리보다 위에서 끝난다', cap.b <= h3[0].b - h3[0].h + 30, J([cap, h3[0]]));
    await step(); const h4 = await on(p);
    ck('넷째 — 진행자는 남고 세 명 그대로', h4.length === 3 && J(h4.map((x) => x.who)) === J(['c88', '88c', 'cc8']), J(h4));
    const back = await at(p, 'sim-vn-pgno'), read = await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-live')].at(-1).querySelectorAll('.x-risu-sim-vn-pg').values().toArray().map((e) => [e.offsetHeight > 0, getComputedStyle(e).opacity]));
    ck('쪽 번호는 본문 기둥 안에, 읽은 글은 위에 흐리게 남는다', back.x > tx.x && back.r < tx.r + 1 && J(read) === J([[true, '0.45'], [true, '0.45'], [true, '0.45'], [true, '1']]), J([back, read]));
    ck('◀로 되짚는다', await hit(p, 'sim-vn-back') === 'back' && await p.evaluate(() => vnMem().at.get(3).i) === 2, '');
    await p.waitForTimeout(800); const b1 = await lit(p);
    ck('뒤로 가면 그 묶음의 채팅도 되돌아간다', b1 === 6, J(b1));
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(400);
    ck('다시 그려져도 읽던 자리와 채팅 수가 그대로다', await p.evaluate(() => vnMem().at.get(3).i) === 2 && await lit(p) === 6 && J(await p.evaluate(() => T.fs())) === J({ live: true, center: true }), J([await lit(p), await p.evaluate(() => T.fs())]));

    // 채팅 갱신 — 전체화면에서. 단추는 아래 단추 칸에, 방송 화면 위의 것은 숨는다
    const low = await p.evaluate(() => { const f = [...document.querySelectorAll('.x-risu-sim-vn-live')].at(-1), b = f.querySelector('.x-risu-sim-vn-btns').getBoundingClientRect(); return { ft: f.querySelector('.x-risu-sim-cast-ft').offsetHeight, in: ['say', 'chat'].map((k) => [...f.querySelectorAll(`.x-risu-sim-hitvn-${k}`)].filter((e) => e.offsetHeight).map((e) => { const r = e.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom + 1; })) }; });
    ck('[보내기] [채팅 갱신]은 아래 단추 칸에 하나씩', low.ft === 0 && J(low.in) === J([[true], [true]]), J(low));
    const go = hit(p, 'sim-hitvn-chat'); await p.waitForTimeout(350);
    ck('갱신 — 보조를 한 번 부르고 받는 중이라고 알린다', (await p.evaluate(() => T.peek())).prompts.length === 1 && (await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-cast-note')].at(-1).textContent)) === '채팅을 받는 중…', '');
    ck('받는 중에 또 눌러도 한 번뿐', await p.evaluate(async () => { await T.more(); return T.peek().prompts.length; }) === 1, '');
    await p.evaluate(() => T.reply('{"stream":[{"who":"새손님","text":"지금 왔는데 무슨 얘기?"},{"who":"둘째","text":"안녕"},{"who":"셋째","text":"ㅋㅋ"}]}')); await go; const t0 = Date.now(); await p.waitForTimeout(1000);
    const got = await p.evaluate(() => ({ last: [...document.querySelectorAll('.x-risu-sim-cast-list')].at(-1).children[8].textContent, at: vnMem().at.get(3).i, note: [...document.querySelectorAll('.x-risu-sim-cast-note')].at(-1).textContent, saved: T.peek().saved }));
    const d1 = await lit(p);
    ck('받은 채팅이 하나 먼저 뜨고 읽던 자리는 그대로, 저장도 된다', /지금 왔는데/.test(got.last) && got.at === 2 && !got.note && got.saved === 1 && d1 === 7, J([got, d1]));
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync());   // 푸는 도중에 메시지가 다시 그려진다
    await p.waitForTimeout(Math.max(0, 3200 - (Date.now() - t0))); const d2 = await lit(p); await p.waitForTimeout(Math.max(0, 5400 - (Date.now() - t0))); const d3 = await lit(p);
    ck('나머지는 2초에 하나씩 — 도중에 다시 그려도 처음부터 되풀이하지 않는다', d2 === 8 && d3 === 9, J([d1, d2, d3]));
    await hit(p, 'sim-vn-back'); await p.waitForTimeout(800); const r1 = [await lit(p), (await seen(p)).slice(-3)]; await step(); const r2 = await lit(p);
    ck('갱신으로 받은 채팅은 뒤로 가도 남고, 다시 넘기면 되돌린 채팅이 도로 올라온다', r1[0] === 7 && J(r1[1].map((x) => x.split(' ')[0])) === J(['새손님', '둘째', '셋째']) && r2 === 9, J([r1, r2]));
    const no = hit(p, 'sim-hitvn-chat'); await p.waitForTimeout(250); await p.evaluate(() => T.reply({ blocked: true })); await no;
    ck('보조가 막힌 환경 — 까닭을 채팅 밑에 적는다', /막혀 있어/.test(await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-cast-note')].at(-1).textContent)), '');

    // 끝내기 — 이미 나온 글은 그대로, 다음 글부터 원래 배치
    const btn = await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-live .x-risu-sim-vn-pb')].map((e) => e.textContent.trim()));
    ck('단추 칸에 [방송 끝내기]가 있다', btn.some((x) => /방송 끝내기/.test(x)), J(btn));
    await p.evaluate(() => { session.current = engine.runInstant(schema, session.current, 'end').state; return T.paint(); }); await p.evaluate(() => T.sync());
    ck('꺼도 마지막 글은 라이브 모양 그대로', !!(await at(p, 'sim-cast-chat')), '');
    await p.evaluate(([t]) => T.turn(5, t, null), [[tag('ann', '끝'), tag('bea', '수고'), tag('cat', '응')].join('\n\n')]); await p.evaluate(() => T.sync()); await p.waitForTimeout(500);
    const c1 = await at(p, 'sim-vn-box'), old = await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-live')].map((e) => /sim-vn-n-3/.test(e.className)));
    ck('다음 글부터 쓰던 가운데 배치로 — 지난 방송은 라이브로 남는다', near(c1.x + c1.w / 2, 750, 20) && !(await at(p, 'sim-cast-chat')) && J(old) === '[true]', J([c1, old]));
    ck('PC 전체화면 — 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  for (const [name, w, h, phone] of [['메시지 안 PC', 1000, 900, false], ['메시지 안 폰', 390, 780, true]]) jobs.push((async () => {
    const p = await open(w, h); await p.evaluate(([t, l]) => T.turn(1, t, l), [[tag('ann', '하나'), tag('bea', '둘'), tag('cat', '셋')].join('\n\n'), chatOf(9)]); await p.waitForTimeout(1250);
    const early = await seen(p);
    const [tv, tx, ch, top] = [await at(p, 'sim-vn-stage'), await at(p, 'sim-vn-box'), await at(p, 'sim-cast-chat'), await at(p, 'sim-cast-top')];
    ck(`${name} — 방송 위 · 본문 아래, 옆으로 안 넘친다`, tv.b <= tx.y + 8 && tx.r <= w && ch.r <= w && await p.evaluate(() => document.documentElement.scrollWidth) <= w, J([tv, tx, ch]));
    ck(`${name} — 방송이 가로를 다 쓰고, 채팅은 왼쪽 위에 자막으로`, tv.w > w * 0.94 && ch.x > tv.x && ch.y > tv.y + 30 && ch.b < tv.y + tv.h * 0.45 && ch.r < tv.x + tv.w * 0.72, J([tv, ch]));
    const ft = await at(p, 'sim-cast-ft'), pill = await at(p, 'sim-vn-fs'); ck(`${name} — 단추 둘은 방송 오른쪽 아래, [전체화면]은 오른쪽 위. 자막과 안 겹친다`, ft.r <= tv.r && ft.b <= tv.b && ft.y > tv.y + tv.h * 0.7 && pill.x >= ch.r && pill.r <= tv.r, J([ft, pill, ch]));
    await p.evaluate(() => { const x = document.querySelector('.x-risu-sim-vn-box'); x.scrollTop = x.scrollHeight; }); await p.waitForTimeout(700);
    const f = await on(p), end = await seen(p); await shot(p, name.replace(/ /g, '-'));
    ck(`${name} — 끝까지 내리면 세 명이 다 화면 안에`, f.length === 3 && f.every((x) => x.x > tv.x && x.x < tv.r) && f.every((x) => x.b - x.h + 20 > ch.b || x.x > ch.r - 40), J([f, ch, tv]));   // 자막은 얼굴 위에서 끝나거나 옆에 있다
    ck(`${name} — 막 온 글은 첫 채팅 하나. 기다리는 줄이 빈자리를 안 만든다`, early.length === 1 && /채팅 1$/.test(early[0]), J(early));
    ck(`${name} — 끝까지 내리면 마지막 채팅까지 올라와 있다`, /채팅 9$/.test(end.at(-1)) && end.length >= (phone ? 2 : 3), J(end));
    await p.evaluate(() => { const x = document.querySelector('.x-risu-sim-vn-box'); x.scrollTop = (x.scrollHeight - x.clientHeight) * 0.45; }); await p.waitForTimeout(700);
    const half = await seen(p); ck(`${name} — 되올리면 채팅도 그 자리로 되돌아간다`, /채팅 [45]$/.test(half.at(-1)), J(half));
    ck(`${name} — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  for (const [w, h] of [[1200, 800], [390, 780]]) jobs.push((async () => {   // 보내기 — 태블릿 앱
    const p = await open(w, h), S = `${w}`; await p.evaluate(([t, l]) => T.turn(1, t, l), [tag('ann', '하나'), chatOf(4)]);
    ck(`보내기 ${S} — [보내기]가 태블릿의 방송 앱을 연다`, await hit(p, 'sim-hitvn-say') === 'say' && J(await p.evaluate(() => { const x = T.peek(); return [x.game, x.kind, x.tab]; })) === J([true, 'party', 'cast']), '');
    const amt = await p.evaluate(() => [...document.querySelectorAll('[data-scair-amt]')].map((x) => [x.textContent, x.disabled]));
    ck(`보내기 ${S} — 모자란 금액은 안 눌린다`, J(amt) === J([['안 함', false], ['100코인', false], ['500코인', false], ['2,000코인', true]]), J(amt));
    await p.click('[data-scair-send]');
    ck(`보내기 ${S} — 빈 말은 안 나간다`, /적어 주세요/.test(await p.textContent('.scair')) && (await p.evaluate(() => T.peek())).stream.chat.length === 4, '');
    await p.fill('[data-scair="name"]', '밤손님'); await p.fill('[data-scair="body"]', '신곡 불러 주세요'); await p.click('[data-scair-amt="500"]');
    ck(`보내기 ${S} — 금액을 골라도 쓰던 글이 남고, 단추가 금액을 말한다`, await p.inputValue('[data-scair="body"]') === '신곡 불러 주세요' && await p.textContent('[data-scair-send]') === '500코인 후원', await p.textContent('[data-scair-send]'));
    await shot(p, `보내기-${S}`);
    await p.evaluate(() => { const b = document.querySelector('[data-scair-send]'); b.click(); b.click(); }); await p.waitForTimeout(250);
    const a = await p.evaluate(() => T.peek());
    ck(`보내기 ${S} — 두 번 눌러도 돈은 한 번만 빠진다`, a.vars.coin === 500 && a.vars.love === 1 && a.stream.chat.length === 5 && a.stream.out.length === 1, J([a.vars, a.stream.out]));
    ck(`보내기 ${S} — 뒤의 메시지 채팅에도 바로 뜬다`, await p.evaluate(() => /밤손님 신곡 불러 주세요/.test(document.querySelector('.x-risu-sim-cast-list').lastElementChild.textContent) && !!document.querySelector('.x-risu-sim-cast-list .x-risu-sim-cast-g')), '');
    ck(`보내기 ${S} — 다 보내면 칸이 비고 고른 금액도 풀린다`, await p.inputValue('[data-scair="body"]') === '' && await p.textContent('[data-scair-send]') === '보내기' && await p.inputValue('[data-scair="name"]') === '밤손님', '');
    await p.evaluate(() => T.set('turnBusy', true)); await p.fill('[data-scair="body"]', '기다리는 말'); await p.press('[data-scair="body"]', 'Enter');
    ck(`보내기 ${S} — 턴이 도는 중엔 안 나가고 글은 남는다`, (await p.evaluate(() => T.peek())).stream.chat.length === 5 && await p.inputValue('[data-scair="body"]') === '기다리는 말', '');
    await p.evaluate(() => T.set('turnBusy', false)); await p.press('[data-scair="body"]', 'Enter'); await p.waitForTimeout(150);
    const box = await p.evaluate(() => { const r = document.querySelector('.scair').getBoundingClientRect(), g = document.querySelector('.scair-go').getBoundingClientRect(); return { w: document.documentElement.scrollWidth, r: r.right, b: g.bottom, h: innerHeight }; });
    ck(`보내기 ${S} — Enter로 나가고, 판이 화면 안에 든다`, (await p.evaluate(() => T.peek())).stream.out.length === 2 && box.w <= w && box.r <= w && box.b <= box.h, J(box));
    await p.click('[data-sct-close]'); await p.evaluate(([t, l]) => T.turn(3, t, l), [tag('ann', '고마워요!'), chatOf(3)]);
    const z = await p.evaluate(() => T.peek());
    ck(`보내기 ${S} — 다음 전송에 둘 다 실리고 한 번뿐이다`, /\[후원 500코인\] 신곡/.test(z.block) && /기다리는 말/.test(z.block) && !z.stream.out.length, '');
    ck(`보내기 ${S} — 지난 글에는 단추가 없다`, await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-live')].map((e) => !!e.querySelector('.x-risu-sim-cast-ft'))).then((x) => J(x) === J([false, true])), '');
    ck(`보내기 ${S} — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  await Promise.all(jobs.map((j) => j.catch((e) => ck('크롬 시험', false, e.stack || String(e)))));
  await b.close();
})().catch((e) => ck('크롬 시험', false, e.stack || String(e))).finally(() => {
  const n = R.filter((r) => r[0]).length;
  for (const [ok, name, x] of R) console.log(`${ok ? '✓' : '✗'} ${name}${!ok && x !== '' ? ` → ${String(x).slice(0, 600)}` : ''}`);
  console.log(`\ntest-stream-ui: ${n} passed, ${R.length - n} failed`);
  process.exit(n === R.length ? 0 : 1);
});
