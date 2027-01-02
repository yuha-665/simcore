const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.49.1 — 화면에 떠 있는 상태창을 제자리에서 고치기(refreshStatusDom) · 이미 그려진 인사말 밑에 끼우기(startBox)
// 리수바드 1.1.9의 요소 껍데기(SafeElement)를 그대로 흉내 낸다: 있는 메서드만 있고(getId는 없다) 전부 비동기, 쓰기는 DOMPurify + class 접두.
// 전엔 이 껍데기로 시험하지 않아서, 없는 getId를 부르다 한 번도 안 고쳐지고 있던 것을 몰랐다(실기 2026-12-24 — "채팅 속 상태창은 다음 메시지에서 갱신돼요").
// 플레이라이트가 없으면 건너뛴다. 그림으로 보려면: node 테스트/test-status-dom.js <폴더>
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), CORE = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')), ADAPTER = src.slice(src.indexOf('(async () => {'));
const fnOf = (head) => { const i = ADAPTER.indexOf('\n  ' + head); if (i < 0) throw new Error('어댑터에 없음: ' + head); return ADAPTER.slice(i, ADAPTER.indexOf('\n  }\n', i) + 5); };
const R = [], J = JSON.stringify, ck = (n, c, x = '') => R.push([!!c, n, x]);
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) { const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe }); }
  return null;
}
const PURIFY = [__P('../../RisuBard-v0.9.34-win-x64/node_modules/dompurify/dist/purify.min.js')].find((p) => fs.existsSync(p));

const HOST = `
  const clean = (h) => { if (!window.DOMPurify) return h; if (!window.__hook) { window.__hook = 1; DOMPurify.addHook('uponSanitizeAttribute', (_, t) => { if (t.attrName === 'class') t.attrValue = t.attrValue.split(' ').map((c) => (/^(hljs|x-risu-)/.test(c) ? c : 'x-risu-' + c)).join(' '); }); } return DOMPurify.sanitize(h); };
  const OF = new WeakMap(), arr = (l) => ({ at: async (i) => l[i] && wrap(l[i]), length: async () => l.length, release: async () => {} });
  const M = { appendChild: (e, c) => { e.appendChild(OF.get(c)); }, remove: (e) => { e.remove(); }, getParent: (e) => (e.parentElement ? wrap(e.parentElement) : null), addClass: (e, c) => { e.classList.add(c); }, removeClass: (e, c) => { e.classList.remove(c); }, getClassName: (e) => e.className, matches: (e, q) => e.matches(q),
    getInnerHTML: (e) => e.innerHTML, getOuterHTML: (e) => e.outerHTML, setInnerHTML: (e, h) => { e.innerHTML = clean(h); }, querySelector: (e, q) => { const x = e.querySelector(q); return x ? wrap(x) : null; }, querySelectorAll: (e, q) => arr([...e.querySelectorAll(q)]), getBoundingClientRect: (e) => e.getBoundingClientRect(), release: () => {} };
  /** RPC 프록시 — 무엇을 물어도 함수가 나오고, 없는 메서드는 부를 때 거절된다 */
  function wrap(el) { const p = new Proxy({}, { get: (_, k) => (k === 'then' || typeof k === 'symbol' ? undefined : async (...a) => { if (!M[k]) throw new Error('없는 메서드: ' + String(k)); return M[k](el, ...a); }) }); OF.set(p, el); return p; }
  window.hostDoc = () => { const d = wrap(document.documentElement); return new Proxy({}, { get: (_, k) => (k === 'createElement' ? async (t) => wrap(document.createElement(t)) : d[k]) }); };
  /** 리수가 글을 그리는 것 — 접두를 붙여 painter 칸에 */
  window.paint = (idx, html) => { let m = document.querySelector('[data-chat-index="' + idx + '"]'); if (!m) { m = document.createElement('div'); m.setAttribute('data-chat-index', idx); m.innerHTML = '<div class="chattext"><span data-painter-body="" style="display:contents"></span></div>'; document.body.appendChild(m); } m.querySelector('[data-painter-body]').innerHTML = chatPrefix(html); };`;

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('(플레이라이트가 없어 건너뜀)\n0/0 통과 · 0 passed, 0 failed'); process.exit(0); }
  const bio = JSON.parse(fs.readFileSync(__P('../바이오로이드/바이오로이드-스키마.json'), 'utf8'));
  const code = `${CORE};
    const R = SimCore.require, engine = R('engine'), { renderStatusHtml } = R('render');
    let schema, session, hitState = 'on', hitDoc, lastOutIndex = -1, histStates = new Map(), lastChangeLog = [], viewLen = 0, turn = false, startDrawn = 0, refreshNonce = 0, startBoxed = false, startBoxing = false; const startOpts = (more = {}) => ({ includeStyle: true, uid: 'start', opens: statusOpens(), ...more }), inlineRaw = async (h) => h;
    const histFetch = async () => {}, schemaForState = () => schema, liveFrom = () => lastOutIndex, asState = (s, draw) => draw();   // 번호를 준 제자리 갱신 (v1.59.0) — 지난 창은 그 스냅샷에서
    const turnLocked = () => turn, statusOpens = () => [{ key: 'party', label: '태블릿', icon: '📟' }], humanCond = (x) => x;
    ${['function safeAvailability(', 'function currentActionStates()', 'async function safeCall(', 'function vnFree(', 'async function vnList(', 'function chatPrefix(', 'async function refreshStatusDom(', 'async function startBox()'].map(fnOf).join('\n')}
    ${HOST}
    window.go = (s) => { schema = s; session = { current: engine.initState(s) }; session.current.meta.setupDone = true; hitDoc = hostDoc(); };
    window.html = (uid, old) => renderStatusHtml(schema, session.current, null, old ? null : currentActionStates(), { includeStyle: true, uid, opens: old ? null : statusOpens() });
    window.T = { hist: (i, vars) => { const s = JSON.parse(JSON.stringify(session.current)); Object.assign(s.vars, vars); histStates.set(i, s); }, set: (o) => { if ('last' in o) lastOutIndex = o.last; if ('len' in o) viewLen = o.len; if ('drawn' in o) startDrawn = o.drawn; if ('turn' in o) turn = o.turn; if (o.vars) Object.assign(session.current.vars, o.vars); if ('arm' in o) session.current = engine.toggleAction(schema, session.current, o.arm).state; }, refresh: refreshStatusDom, box: startBox };`;
  const errors = []; let p = null;
  const fresh = async () => { if (p) await p.close(); p = await b.newPage({ viewport: { width: 1000, height: 1100 } }); p.on('pageerror', (e) => errors.push(e.message)); await p.setContent('<!doctype html><html lang="ko"><meta charset="utf-8"><body style="margin:14px;background:#1b1f2a;color:#ddd;font:15px/1.6 sans-serif"></body></html>'); if (PURIFY) await p.addScriptTag({ path: PURIFY }); await p.addScriptTag({ content: code }); await p.evaluate((s) => window.go(s), bio); };
  const text = (q) => p.evaluate((x) => document.querySelector(x)?.textContent.replace(/\s+/g, ' ') ?? '', q);
  const shot = async (n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, n + '.png') }); } };

  // 전체화면은 탭을 겹쳐 높이를 맞춘다. 라디오만 바뀌고 열일곱째부터 본문이 계속 숨었던 경우.
  const checkTabs = (saved) => p.evaluate((saved) => {
    const vn = R('vn'), cfg = vn.vnConfig(schema);
    session.current = engine.reconcileState(schema, saved);
    paint(5, vn.renderVnMessage('점검', {
      cfg, n: 5, packs: [], picks: new Map(), assetSet: null, statusHtml: html('5'),
      fs: { center: true, pin: { left: 0, top: 0, width: innerWidth, height: innerHeight } },
    }).html);
    const tabs = [...document.querySelectorAll('#simst-5 .x-risu-sim-tab')];
    const panels = [...document.querySelectorAll('#simst-5 .x-risu-sim-panel')];
    const bad = [];
    for (const [i, tab] of tabs.entries()) {
      tab.click();
      const shown = panels.filter((el) => el.offsetHeight && getComputedStyle(el).visibility === 'visible');
      if (shown.length !== 1 || shown[0] !== panels[i] || !shown[0].innerText.trim()) bad.push(tab.textContent);
    }
    return { labels: tabs.map((t) => t.textContent), bad };
  }, saved);
  for (const [file, width, height] of [['67-스무-사람', 1920, 1080], ['75-소라와-스물한-사람', 1920, 1080], ['75-소라와-스물한-사람', 390, 844]]) {
    await fresh();
    await p.setViewportSize({ width, height });
    const saved = require('../바이오로이드/점검세이브/' + file + '.json').current;
    const { labels, bad } = await checkTabs(saved);
    const people = bio.schedule.crew.filter((c) => saved.vars[c.id + '_in']).map((c) => c.label);
    ck('전체화면에서 오늘 · 식구 · 창고부터 장부까지 고른 탭 본문 하나만 보인다 — ' + file + ' ' + width,
      labels.length === people.length + 5 && !bad.length && J(labels.slice(1, 1 + people.length)) === J(people) && labels.includes('소라') === (file === '75-소라와-스물한-사람'), J({ labels, bad }));
  }

  // ── 제자리에서 고치기 ──
  await fresh();
  await p.evaluate(() => { T.set({ last: 5 }); paint(3, '옛 글' + html('3', true)); paint(5, '지금 글' + html('5')); });
  await p.evaluate(() => { document.querySelector('#simst-5 input[type=radio]:nth-of-type(6)')?.click(); });
  const tab0 = await p.evaluate(() => [...document.querySelectorAll('#simst-5 input[type=radio]')].findIndex((x) => x.checked));
  const ok = await p.evaluate(async () => { T.set({ vars: { credits: 1955 }, arm: 'sleep' }); return T.refresh(); });
  const now = await text('#simst-5'), past = await text('#simst-3'), look = await p.evaluate(() => { const a = document.querySelector('#simst-5 .x-risu-sim-hitact-sleep'), o = document.querySelector('#simst-5 .x-risu-sim-open'); return { armed: a?.classList.contains('x-risu-sim-armed'), bg: a && getComputedStyle(a).backgroundColor, open: !!o, tab: [...document.querySelectorAll('#simst-5 input[type=radio]')].findIndex((x) => x.checked) }; });
  ck('★ 리수바드의 요소로도 상태창이 제자리에서 바뀐다', ok === true && now.includes('1,955cr') && !past.includes('1,955cr'), J([ok, now.slice(0, 200)]));
  ck('★ 메시지 안에서도 누른 [하루 마감]이 호박색으로 켜진다', look.armed && look.bg === 'rgb(43, 36, 19)' && look.open, J(look));
  ck('보던 탭이 그대로다', tab0 > 0 && look.tab === tab0, J([tab0, look.tab])); await shot('제자리');
  const shut = await p.evaluate(async () => { document.querySelector('#simst-5 details').open = false; T.set({ arm: 'sleep' }); const r = await T.refresh(); return [r, document.querySelector('#simst-5 details').open, document.querySelector('#simst-5 .x-risu-sim-hitact-sleep').classList.contains('x-risu-sim-armed')]; });
  ck('접어 둔 상태창은 접힌 채로 · 다시 누르면 꺼진다', J(shut) === J([true, false, false]), J(shut));
  // 번호를 주면 그 창들을 저마다 제 스냅샷으로 (v1.59.0) — 앞 채팅의 세션으로 그렸거나 비워 둔 창을 되돌리는 길
  await fresh();
  const each = await p.evaluate(async () => { T.set({ last: 5, vars: { credits: 1955 } }); T.hist(3, { credits: 321 }); paint(3, '옛 글 ' + html('3', true)); paint(5, '지금 글 <div class="sim-status" id="simst-5"></div>'); const r = await T.refresh(['3', '5', '9'], true); const q = (n) => document.querySelector('#simst-' + n), t = (n) => q(n).textContent.replace(/\s+/g, ' '); return { r, old: t(3), now: t(5), btn: [3, 5].map((n) => q(n).querySelectorAll('.x-risu-sim-hitact-sleep').length), css: getComputedStyle(q(5)).backgroundImage.slice(0, 15) }; });
  ck('★ 번호를 주면 창마다 제 값으로 — 지난 창은 그때 값에 단추 없이, 비워 둔 지금 창은 단추와 모양까지', each.r === true && each.old.includes('321cr') && !each.old.includes('1,955cr') && each.now.includes('1,955cr') && J(each.btn) === '[0,1]' && each.css === 'linear-gradient', J([each.r, each.old.slice(0, 80), each.now.slice(0, 80), each.btn, each.css]));
  ck('떠 있는 상태창이 없으면 못 고쳤다고 답한다', await p.evaluate(async () => { document.body.innerHTML = ''; return T.refresh(); }) === false, '');

  // ── 이미 그려진 인사말 ──
  await fresh();
  const count = () => p.evaluate(() => [document.querySelectorAll('#simst-start').length, document.querySelectorAll('[data-painter-body] #simst-start').length]);
  await p.evaluate(() => { paint(-1, '테스트 첫 퍼메'); }); await p.evaluate(() => T.box()); const c1 = await count(); await p.evaluate(() => T.box()); const c2 = await count();
  const skin = await p.evaluate(() => { const s = document.querySelector('#simst-start'), a = s.querySelector('.x-risu-sim-hitopen-party'), r = s.getBoundingClientRect(); return { bg: getComputedStyle(s).backgroundImage.slice(0, 15), btn: getComputedStyle(a).backgroundImage.slice(0, 15), w: r.width > 400, under: r.top > document.querySelector('[data-painter-body]').parentElement.getBoundingClientRect().top + 10 }; });
  ck('★ 이미 그려진 인사말 밑에 끼운다 — 한 번만, 리수가 그리는 칸 밖에', J([c1, c2]) === J([[1, 0], [1, 0]]), J([c1, c2]));
  ck('끼운 상태창도 제 모양이다', skin.bg === 'linear-gradient' && skin.btn === 'linear-gradient' && skin.w && skin.under, J(skin)); await shot('인사말');
  ck('끼운 것도 값을 바꾸면 바뀐다', await p.evaluate(async () => { T.set({ vars: { credits: 777 } }); return T.refresh(); }) && (await text('#simst-start')).includes('777'), '');
  await p.evaluate(() => paint(-1, '테스트 첫 퍼메' + html('start'))); await p.evaluate(() => T.box()); ck('리수가 다시 그려 제 것이 생기면 끼운 것은 뺀다', J(await count()) === J([1, 1]), J(await count()));
  await fresh(); await p.evaluate(() => { paint(-1, '테스트 첫 퍼메'); }); await p.evaluate(() => T.box()); await p.evaluate(() => { T.set({ len: 1 }); return T.box(); }); ck('첫 말을 보내면 뺀다', J(await count()) === J([0, 0]), J(await count()));
  await fresh(); await p.evaluate(() => { paint(-1, '테스트 첫 퍼메'); T.set({ drawn: Date.now() }); return T.box(); }); ck('훅이 막 그리는 중이면 끼우지 않는다', J(await count()) === J([0, 0]), J(await count()));
  await fresh(); await p.evaluate(async (s) => { const q = JSON.parse(JSON.stringify(s)); delete q.statusUI.start; window.go(q); paint(-1, '테스트 첫 퍼메'); await T.box(); }, bio); ck('안 켠 봇에는 안 끼운다', J(await count()) === J([0, 0]), J(await count()));
  ck('스크립트 오류 없음', !errors.length, errors.join(' / '));
  await b.close();
  for (const [good, n, x] of R) console.log(good ? 'PASS' : 'FAIL', n, good ? '' : '→ ' + x);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL 시험이 던졌다 →', e.message, '\n0 passed, 1 failed'); process.exit(1); });
