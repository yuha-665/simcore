const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.50.0 🎮 첫 화면(statusUI.startTemplate · startText)과 게임 방법(vn.guide) — 플러그인을 통째로 진짜 크롬에 띄우고, 리수 노릇(인사말 그리기 · 요소 껍데기 · 카드 그림)은 흉내 낸다.
// 봇은 바이오로이드. 그림은 이름을 적은 색판이다. 플레이라이트가 없으면 크롬 시험은 건너뛴다. 그림으로 보려면: node 테스트/test-start.js <폴더>
const fs = require('fs'), path = require('path'), R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const kit = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), { MD, CORE, findPlaywright, launch } = new Function('require', '__dirname', `${kit.slice(0, kit.indexOf('const tag = (w, t)'))}\nreturn { MD, CORE, findPlaywright, launch };`)(require, __dirname);
const dom = fs.readFileSync(__P('test-status-dom.js'), 'utf8'), HOST = new Function(`${dom.slice(dom.indexOf('const HOST = `'), dom.indexOf('\n(async () => {'))}\nreturn HOST;`)();
const PURIFY = [__P('../../RisuBard-v0.9.34-win-x64/node_modules/dompurify/dist/purify.min.js')].find((p) => fs.existsSync(p));
const SRC = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), bio = JSON.parse(fs.readFileSync(__P('../바이오로이드/바이오로이드-스키마.json'), 'utf8')), names = JSON.parse(fs.readFileSync(__P('../바이오로이드/에셋-이름.json'), 'utf8'));
const FACES = bio.schedule.crew.length;   // 첫 화면에서 고를 수 있는 사람 — 봇에 사람을 더하면 같이 는다
(0, eval)(`${CORE}\n;globalThis.__SC = SimCore;`);
const { validateSchema } = __SC.require('validate'), { decodeHitClass, renderStatusHtml } = __SC.require('render'), engine = __SC.require('engine'), startMod = __SC.require('start');
const clone = (o) => JSON.parse(J(o));

// ── 규칙 ──
{
  const base = { simcore: '0.1', meta: { name: '시작 시험' }, vars: [{ id: 'hard', label: '난이도', type: 'enum', enum: ['쉬움', '어려움'], init: '쉬움' }, { id: 'hp', label: '체력', type: 'int', init: 5, min: 0, max: 9 }],
    actions: [{ id: 'h2', label: '어려움', mode: 'oneshot', instant: true, effects: [{ set: 'hard', expr: '"어려움"' }] }, { id: 'nap', label: '낮잠', mode: 'oneshot', effects: [] }],
    statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }] }], start: true, panels: true, startText: '{hard}으로 시작', startTemplate: '<style>.go{color:red}</style><div class="x"><span class="sim-hit sim-hitact-h2 {hard == "어려움" ? "on" : ""}">어려움</span>{opens}<span class="sim-hit sim-hitstart-go">시작</span></div>' },
    assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann'] }] }] }, vn: { on: true, names: { ann: '앤' }, guide: [{ img: 'ann', text: '“체력은 {hp}야.”' }, { when: 'hp > 8', text: '안 나온다' }, { cue: '뜰', text: '둘째\n셋째' }] }, promptState: { template: '{hp}' } };
  const at = (mut) => { const s = clone(base); mut(s); const v = validateSchema(s); return [v.errors.map((e) => e.path), v.warnings.map((e) => e.path).filter((x) => /start|guide/.test(x))]; };
  ck('검증 — 맞게 적으면 조용하다', J(at(() => {})) === '[[],[]]', J(at(() => {})));
  ck('검증 — 없는 액션 · 없는 변수 · 틀린 꼴은 오류', at((s) => { s.statusUI.startTemplate += '<i class="sim-hitact-zz"></i>'; })[0].includes('$.statusUI.startTemplate') && at((s) => { s.statusUI.startTemplate += '{nope}'; })[0].includes('$.statusUI.startTemplate') && at((s) => { s.statusUI.startText = 3; })[0].includes('$.statusUI.startText') && at((s) => { s.vn.guide = {}; })[0].includes('$.vn.guide') && at((s) => { s.vn.guide[0].text = ''; })[0].includes('$.vn.guide[0]') && at((s) => { s.vn.guide[1].when = 'hp >'; })[0].includes('$.vn.guide[1].when'), '');
  ck('검증 — 즉시 액션이 아닌 단추 · 꺼진 start · 장면 없는 [게임 방법]은 경고', [(s) => { s.statusUI.startTemplate += '<i class="sim-hitact-nap"></i>'; }, (s) => { delete s.statusUI.start; }, (s) => { s.statusUI.startTemplate += '<i class="sim-hitstart-guide"></i>'; delete s.vn.guide; }].every((f) => J(at(f)) === '[[],["$.statusUI.startTemplate"]]'), '');
  const st = engine.initState(base), opt = { uid: 'start', start: true, includeStyle: true, opens: [{ key: 'party', label: '판', icon: '📟' }] }, a = renderStatusHtml(base, st, null, [{ id: 'nap', label: '낮잠' }], opt), b = renderStatusHtml(base, st, null, [{ id: 'nap', label: '낮잠' }], { ...opt, start: undefined });
  ck('첫 화면은 상태창 대신 — 액션 줄 · 접는 제목이 없고 패널 단추는 {opens} 자리에. 그 밖의 자리는 예전 그대로', a.includes('sim-hitstart-go') && a.includes('sim-hitopen-party') && !a.includes('sim-hitact-nap') && !a.includes('<summary') && /\.sim-status \.go\{/.test(a) && !b.includes('sim-hitstart-go') && b.includes('sim-hitact-nap') && !b.includes('.sim-status .go{'), a.slice(-400));
  ck('허락 안 한 환경에서만 안내가 붙는다', renderStatusHtml(base, st, null, null, { ...opt, clickable: false }).includes('방패') && !renderStatusHtml(base, st, null, null, { ...opt, clickable: null }).includes('방패') && !a.includes('방패'), '');
  ck('클릭 자리', J([decodeHitClass('x-risu-sim-hit x-risu-sim-hitstart-go'), decodeHitClass('sim-hitstart-guide sim-wait'), decodeHitClass('sim-hitstart-goo')]) === J([{ kind: 'start', op: 'go' }, { kind: 'start', op: 'guide' }, null]), '');
  const lk = engine.makeLookup(base, st.vars), t = startMod.guideText(base, lk, (x) => engine.renderTemplate(x, lk));
  ck('장면 글 — 조건이 거짓인 것은 빠지고, 값이 채워지고, 한 장면은 한 묶음', t === '<img="ann">\n\n<p>“체력은 5야.”</p>\n\n⟦무대: 뜰⟧\n\n<p>둘째</p>\n<p>셋째</p>', J(t));
  ck('VN을 끈 봇에는 장면이 없다', startMod.guidePages({ ...base, vn: { ...base.vn, on: false } }, lk).length === 0, '');
}

const ADAPTER = SRC.slice(SRC.indexOf('(async () => {')), at0 = ADAPTER.indexOf('\n  function chatPrefix('), CHAT = ADAPTER.slice(at0, ADAPTER.indexOf('\n  }\n', at0) + 5);   // 리수가 붙이는 접두와 같은 규칙
const HELLO = '정제소 인수 서류의 마지막 장이다. 아래에서 시작할 모습을 고르세요.';
const PAGE = `
  ${MD}
  ${CHAT}
  ${HOST}
  Object.assign(M, { setStyleAttribute: (e, v) => { e.setAttribute('style', v); }, setTextContent: (e, v) => { e.textContent = v; }, setClassName: (e, v) => { e.className = v; }, scrollIntoView: (e, o) => { e.scrollIntoView(o); }, release: () => {} });
  // 문서 껍데기에는 클릭을 듣는 길이 있다 — 좌표만 넘어온다(target 없음)
  const doc0 = window.hostDoc; window.hostDoc = () => { const d = doc0(), ids = new Map(); return new Proxy({}, { get: (_, k) => (k === 'addEventListener' ? async (t, f, o) => { const g = (e) => f({ type: e.type, clientX: e.clientX, clientY: e.clientY, button: e.button }), id = 'ev' + ids.size; ids.set(id, [t, g, o]); document.addEventListener(t, g, o); return id; } : k === 'removeEventListener' ? async (t, id, o) => { document.removeEventListener(t, ids.get(id)?.[1], o); } : d[k]) }); };
  const pre = (c) => (/^(x-risu-|hljs)/.test(c) ? c : 'x-risu-' + c);
  const COLOR = { azki: '#c77', kanata: '#7ac', aqua: '#57d', bg: '#364' };
  // 카드 그림 — 이름을 적은 색판 (얼굴 자리에 동그라미)
  const png = (name) => { const bg = name.startsWith('bg.'), c = document.createElement('canvas'); c.width = bg ? 480 : 416; c.height = bg ? 270 : 608; const g = c.getContext('2d'); if (bg) { let h = 0; for (const x of name) h = (h * 31 + x.charCodeAt(0)) % 360; g.fillStyle = 'hsl(' + h + ',35%,32%)'; g.fillRect(0, 0, 480, 270); } else { g.fillStyle = COLOR[name.split('.')[0]] || '#999'; g.beginPath(); g.arc(217, 120, 95, 0, 7); g.fill(); g.fillRect(110, 230, 215, 378); }
    g.fillStyle = '#fff'; g.font = '18px sans-serif'; g.fillText(name.split('.').slice(0, 3).join('.'), bg ? 20 : 120, bg ? 30 : 130); return c.toDataURL('image/png'); };
  const bytes = (u) => Uint8Array.from(atob(u.split(',')[1]), (x) => x.charCodeAt(0));
  // 리수의 메시지 처리 — 에셋 주소 · 마크다운 · 접두
  const risu = (h) => mdLike(h.replace(/\\{\\{raw::([^{}]+)\\}\\}/g, (_, n) => { const a = window.W.char.additionalAssets.find((x) => x[0] === n || x[0].startsWith(n + '.')); return a ? png(a[0]) : ''; }).replace(/<img="[^"]*">/g, ''));
  window.W = { alerts: [], sent: [], mode: 'ok', root: true, reads: 0, store: new Map(), chats: [{ id: 's0', message: [] }], at: 0, char: null };
  window.boot = async (schema, assetNames, code, opt = {}) => {
    Object.assign(W, opt);
    const LORE = /const SCHEMA_LORE_COMMENT = '([^']+)'/.exec(code)[1];
    W.char = { chaId: 'bio', name: '정제소', firstMessage: ${J(HELLO)}, alternateGreetings: [], globalLore: [{ comment: LORE, content: JSON.stringify(schema) }], triggerscript: [], additionalAssets: assetNames.map((n) => [n, 'path/' + n, 'webp']) };
    document.documentElement.classList.add('plugin-off'); document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.plugin-off :is(#sc-root,#sc-game){display:none!important}' }));   // 플러그인 칸은 진짜 리수에서는 딴 iframe이라 닫히면 통째로 숨는다 — 남아 있으면 채팅의 단추를 덮는다
    for (const [k, v] of Object.entries(opt.kept || {})) W.store.set(k, v);   // 이 채팅에 벌써 적혀 있는 것 (v1.70.1)
    window.Risuai = { getCharacter: async () => { await new Promise((r) => setTimeout(r, 40)); return W.char; }, setCharacter: async () => {}, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => W.at, getChatFromIndex: async (_a, i) => W.chats[i], setChatToIndex: async (_a, i, c) => { W.chats[i] = c; },
      registerButton: async () => {}, unregisterUIPart: async () => {}, registerSetting: async () => {}, addRisuReplacer: async () => {}, addRisuScriptHandler: async (k, f) => { (W.hook ??= {})[k] = f; }, setChatPanel: async (h) => { W.strip = h; }, getArgument: async () => 'off', onUnload: async (f) => { W.bye = f; },
      showContainer: async () => { W.panel = true; document.documentElement.classList.remove('plugin-off'); }, hideContainer: async () => { W.panel = false; document.documentElement.classList.add('plugin-off'); }, alert: async (t) => { W.alerts.push(t); }, runLLMModel: async () => ({ success: false }), getRootDocument: async () => (W.root ? hostDoc() : null),
      readImage: async (p) => { W.reads++; const n = p.slice(5); return W.se?.[n] ? bytes('x,' + W.se[n]) : bytes(png(n)); },
      sendChat: async (t) => { if (W.mode === 'blocked') throw new Error('Sending chat with plugin-based model is currently blocked'); if (W.mode === 'no') return false; W.sent.push(t); W.chats[W.at].message.push({ role: 'user', data: t }); return true; },
      pluginStorage: { getItem: async (k) => W.store.get(k) ?? null, setItem: async (k, v) => { W.store.set(k, v); }, removeItem: async (k) => { W.store.delete(k); }, keys: async () => [...W.store.keys()] } };
    (0, eval)(code);
  };
  window.greet = async () => { paint(-1, risu(await W.hook.display(W.char.firstMessage))); };
`;
const FRAME = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#1c1e22;color:#ddd;font:16px/1.6 "Malgun Gothic",sans-serif}.default-chat-screen{height:100%;overflow:auto;display:flex;flex-direction:column}.msgs{flex:1;padding:14px}</style></head><body><div class="default-chat-screen"><div class="msgs"></div><div><textarea class="text-input-area" style="width:100%;height:44px;box-sizing:border-box"></textarea></div></div></body></html>';

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const list = [...Object.values(names.people).flatMap((p) => p.face), ...['road', 'tanks', 'office', 'quarters', 'dock', 'refinery'].map((x) => `bg.${x}.day.clear`), 'bg.production', 'bg.kitchen', 'bg.boiler', 'bg.lounge'];
  const open = async (opt = {}, { w = 1280, h = 900, painted = false, schema = bio } = {}) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text()) && !/before initialization/.test(m.text())) p.errs.push(m.text()); });   // 부팅 로드의 '아직 안 섰다' 줄은 뺀다 — 끝에서 다시 한다
    await p.setContent(FRAME); if (PURIFY) await p.addScriptTag({ path: PURIFY });
    await p.addScriptTag({ content: PAGE.replace("document.body.appendChild(m)", "document.querySelector('.msgs').appendChild(m)") });
    if (painted) await p.evaluate((t) => paint(-1, t), HELLO);
    await p.evaluate(([s, n, code, o]) => boot(s, n, code, o), [schema, [...list, ...Object.keys(opt.se || {})], SRC, opt]);
    await p.waitForFunction(() => W.hook?.display, null, { timeout: 8000 }); await p.waitForTimeout(500);
    if (!painted) await p.evaluate(() => greet());
    return p;
  };
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, n + '.png') }); } };
  const tap = async (p, q, wait = 350) => { const r = await p.evaluate((c) => { const e = [...document.querySelectorAll('.x-risu-' + c)].filter((x) => x.getBoundingClientRect().width > 0).at(-1); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const k = e.getBoundingClientRect(); return [k.x + k.width / 2, k.y + k.height / 2]; }, q); if (!r) throw new Error('단추 없음: ' + q); await p.mouse.click(...r); await p.waitForTimeout(wait); };
  const on = (p) => p.evaluate(() => [...document.querySelectorAll('.x-risu-st-on')].map((e) => /sim-hitact-(\w+)/.exec(e.className)[1]));
  const guide = (p) => p.evaluate(() => { const f = document.querySelector('.x-risu-sim-guidebox .x-risu-sim-vn-frame'); if (!f) return null; const see = (q) => [...f.querySelectorAll(q)].find((e) => getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0), r = f.getBoundingClientRect(), lon = f.querySelector('.x-risu-sim-vn-lon'), pg = see('.x-risu-sim-vn-pg'); return { full: f.classList.contains('x-risu-sim-vn-full'), w: Math.round(r.width), h: Math.round(r.height), no: f.querySelector('.x-risu-sim-vn-pgno').textContent, who: pg?.querySelector('.x-risu-sim-vn-who')?.textContent ?? '', text: pg?.textContent.replace(/\s+/g, ' ').trim() ?? '', figs: lon ? [...lon.querySelectorAll('img')].map((i) => i.src.slice(0, 15) + (i.naturalWidth > 0)) : [], bg: (lon?.querySelector('.x-risu-sim-vn-bg')?.style.backgroundImage || '').slice(0, 20), place: lon?.querySelector('.x-risu-sim-vn-place')?.textContent ?? '', btns: [...f.querySelectorAll('.x-risu-sim-vn-pb')].map((e) => e.textContent.trim()) }; });
  const jobs = [], SE = Object.fromEntries(['se_bounce', 'se_happy', 'se_idea', 'se_sigh'].map((n) => [`${n}.mp3`, fs.readFileSync(__P(`../바이오로이드/소리/${n}.mp3`)).toString('base64')]));   // 진짜 표정 소리

  jobs.push(async () => {   // 고르기 → 게임 방법 → 시작
    const p = await open();
    const look = await p.evaluate(() => { const s = document.querySelector('#simst-start'), f = [...s.querySelectorAll('.x-risu-st-face')].map((e) => [Math.round(e.getBoundingClientRect().width), e.style.backgroundImage.slice(0, 15)]); return { faces: f, tabs: s.querySelectorAll('input').length, wide: document.documentElement.scrollWidth <= innerWidth, bar: getComputedStyle(s.querySelector('.x-risu-st-pick')).borderTopWidth }; });
    ck('★ 인사말 밑에 첫 화면이 뜬다 — 얼굴은 사람 수만큼, 상태창 탭은 없다', look.faces.length === FACES && look.faces.every((f) => f[0] > 60 && f[1].startsWith('url("data:')) && look.tabs === 0 && look.wide && look.bar === '2px' && J(await on(p)) === J(['pick_who_a', 'pick_hard_2', 'pick_mix_1', 'pick_from_1', 'pick_look_1']), J([look, await on(p)])); await shot(p, '1-첫화면');
    await tap(p, 'sim-hitact-pick_who_b'); await tap(p, 'sim-hitact-pick_hard_3'); await tap(p, 'sim-hitact-pick_mix_3'); await tap(p, 'sim-hitact-pick_look_2');
    const s1 = await p.evaluate(() => ({ text: document.querySelector('#simst-start').textContent, faces: [...document.querySelectorAll('#simst-start .x-risu-st-face')].filter((e) => /^url\("data:image\/png/.test(e.style.backgroundImage)).length, ss: W.chats[0].scriptstate, n: document.querySelectorAll('#simst-start').length }));
    ck('★ 패널을 안 열고 눌러도 그 자리에서 바뀌고 저장된다', J(await on(p)) === J(['pick_who_b', 'pick_hard_3', 'pick_mix_3', 'pick_from_1', 'pick_look_2']) && s1.text.includes('공과금 161cr') && s1.text.includes('이자 200cr') && s1.text.includes('생산이 10%') && s1.faces === FACES && s1.n === 1 && s1.ss?.$start_who === '카나타' && s1.ss?.$b_in === 'true' && s1.ss?.$difficulty === '하드코어' && s1.ss?.$scat_on === 'false', J([await on(p), s1.faces, s1.ss?.$start_who])); await shot(p, '2-고른-뒤');
    await tap(p, 'sim-hitstart-guide', 1500); const g1 = await guide(p);
    ck('★ [게임 방법] — 전체화면으로 커지고 고른 카나타가 말한다', g1?.full && g1.w === 1280 && g1.h > 820 && g1.no === '1 / 18' && g1.who === '카나타' && g1.text.includes('카나타예요') && g1.figs.length === 1 && g1.figs[0] === 'data:image/png;true' && g1.bg.startsWith('url("data:image') && g1.place === '배양조 구역' && J(g1.btns.slice(0, 2)) === J(['▶ 이대로 시작', '✕ 그만 보기']) && g1.btns.some((x) => x.includes('태블릿')), J(g1)); await shot(p, '3-게임방법');
    const box = await p.evaluate(() => { const r = document.querySelector('.x-risu-sim-guidebox .x-risu-sim-vn-box').getBoundingClientRect(); return [r.x + 60, r.y + 40]; });
    for (let i = 0; i < 2; i++) { await p.mouse.click(...box); await p.waitForTimeout(330); }
    const g2 = await guide(p); for (let i = 0; i < 2; i++) { await p.mouse.click(...box); await p.waitForTimeout(330); } const g3 = await guide(p); await p.waitForTimeout(500); await shot(p, '4-둘째-장면'); await tap(p, 'sim-hitvn-back', 500); const g4 = await guide(p);
    ck('눌러서 넘기고 되돌아간다 — 장소와 숫자도 따라온다', g2.no === '2 / 18' && g2.place === '관리 사무실' && g2.text.includes('100,000cr') && g2.text.includes('200cr') && g3.no === '3 / 18' && g4.no === '2 / 18', J([g2, g3.no, g4.no]));
    const st = await p.evaluate(() => { const s = document.querySelector('#simst-guide'); return s && s.textContent.replace(/\s+/g, ' ').slice(0, 400); });
    ck('무대 위에는 진짜 상태창이 있다', !!st && st.includes('카나타') && !st.includes('아즈키'), String(st));
    const other = g4.btns.findIndex((x) => x.includes('태블릿')); await tap(p, `sim-hitvn-btn-${other}`, 500); const panel = await p.evaluate(() => W.panel); ck('무대에서 태블릿을 열 수 있다', panel === true, String(panel));
    await p.evaluate(() => { document.querySelector('#sc-game [data-sct-close]')?.click(); }); await p.waitForTimeout(400);
    await tap(p, 'sim-hitvn-btn-1', 900); const left = await p.evaluate(() => [document.querySelectorAll('.x-risu-sim-guidebox').length, document.querySelectorAll('.x-risu-sim-vn-full').length, W.sent.length]); ck('[그만 보기] — 깨끗이 걷힌다', J(left) === J([0, 0, 0]), J(left));
    await tap(p, 'sim-hitstart-guide', 1300); await tap(p, 'sim-hitvn-btn-0', 400); const sent = await p.evaluate(() => W.sent);
    ck('★ [이대로 시작] — 고른 사람의 이름이 든 첫 말이 나간다', J(sent) === J(['카나타, 정제소에 도착했어. 이야기를 시작하자.']), J(sent));
    ck('첫 글이 올 때까지 무대가 그대로 있다', (await guide(p))?.full === true, '');
    await p.evaluate(() => { const m = document.createElement('div'); m.setAttribute('data-chat-index', '1'); m.innerHTML = '<div class="x-risu-sim-vn-frame x-risu-sim-vn-n-1" style="height:200px"><div class="x-risu-sim-vn-box">첫 글</div></div>'; document.querySelector('.msgs').appendChild(m); });
    await p.waitForTimeout(1500); const after = await p.evaluate(() => [document.querySelectorAll('.x-risu-sim-guidebox').length, document.querySelector('.x-risu-sim-vn-n-1').classList.contains('x-risu-sim-vn-full')]); ck('첫 글이 서면 무대가 자리를 넘긴다', J(after) === J([0, true]), J(after));
    ck('스크립트 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
  });
  jobs.push(async () => {   // 게임 방법의 표정 소리 (v1.50.1)
    const p = await open({ se: SE }); await p.evaluate(() => { window.HEARD = []; document.addEventListener('playing', (e) => { const l = e.target.currentSrc.length; if (l > 3000) HEARD.push(e.target.currentSrc.slice(0, 15)); }, true); });
    await tap(p, 'sim-hitact-pick_who_b'); await tap(p, 'sim-hitstart-guide', 0); await p.waitForFunction(() => HEARD.length, null, { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(700);
    const g = await p.evaluate(() => [HEARD, !!document.querySelector('.x-risu-sim-guidebox .x-risu-sim-vn-go .x-risu-sim-vn-do-pop'), getComputedStyle(document.querySelector('.x-risu-sim-guidebox .x-risu-sim-vn-snd')).display]);
    ck('★ 게임 방법에서도 표정 소리가 나고 그림이 움직인다 (카나타 — 놀람)', J(g[0]) === '["data:audio/mpeg"]' && g[1] && g[2] === 'block', J(g)); await p.close();
  });
  jobs.push(async () => {   // 못 보내는 연결 · 이미 그려진 인사말
    const p = await open({ mode: 'blocked' }, { painted: true }); await p.waitForTimeout(4200);
    const c = await p.evaluate(() => [document.querySelectorAll('#simst-start').length, document.querySelectorAll('.x-risu-sim-startbox .x-risu-st-face').length, [...document.querySelectorAll('.x-risu-st-face')].every((e) => /^url\("data:image\/png/.test(e.style.backgroundImage))]);
    ck('★ 막 넣은 채팅(이미 그려진 인사말)에도 첫 화면이 뜨고 얼굴이 보인다', J(c) === J([1, FACES, true]), J(c));
    await tap(p, 'sim-hitact-pick_who_c'); ck('거기서도 눌린다', (await on(p)).includes('pick_who_c'), J(await on(p)));
    await tap(p, 'sim-hitstart-go', 500); const a = await p.evaluate(() => [W.alerts, W.sent.length]);
    ck('★ 대신 못 보내는 연결이면 직접 보내라고 알려 준다', a[1] === 0 && a[0].length === 1 && a[0][0].includes('입력창에 아무 말이나') && a[0][0].includes('아쿠아'), J(a)); await p.close();
  });
  jobs.push(async () => {   // 허락 안 함
    const p = await open({ root: false }); const t = await p.evaluate(() => document.querySelector('#simst-start')?.textContent ?? ''); ck('★ 화면 조작을 허락하지 않았으면 허락하는 법을 적어 준다', t.includes('방패') && t.includes('첫 바이오로이드'), t.slice(0, 200)); await shot(p, '5-허락-전'); await p.close();
  });
  jobs.push(async () => {   // 좁은 화면 · 채팅을 옮긴다 · 첫 말을 직접 보낸다
    const p = await open({}, { w: 420, h: 860 }); const m = await p.evaluate(() => { const s = document.querySelector('#simst-start'); return [document.documentElement.scrollWidth <= innerWidth, [...s.querySelectorAll('.x-risu-st-pick')].every((e) => e.scrollWidth <= e.clientWidth + 1), s.getBoundingClientRect().height]; }); ck('좁은 화면에서도 넘치지 않는다', m[0] && m[1] && m[2] < 1000 + 140 * (Math.ceil(FACES / 3) - 1), J(m)); await shot(p, '6-좁은-화면');
    await tap(p, 'sim-hitstart-guide', 1500); const g = await guide(p); ck('좁은 화면에서도 게임 방법이 열린다', g?.full && g.who === '아즈키', J(g)); await shot(p, '7-좁은-게임방법');
    await p.evaluate(() => { W.chats.push({ id: 's1', message: [{ role: 'user', data: '안녕' }, { role: 'char', data: '응' }] }); W.at = 1; }); await p.waitForTimeout(2600); ck('다른 채팅으로 옮기면 걷힌다', await p.evaluate(() => document.querySelectorAll('.x-risu-sim-guidebox').length) === 0, '');
    ck('스크립트 오류 없음 (좁은 화면)', !p.errs.length, p.errs.join(' / ')); await p.close();
  });
  jobs.push(async () => {   // 놀던 판을 새 채팅에 넣는다 · 선택지를 누른다 (v1.70.1)
    const save = JSON.parse(fs.readFileSync(__P('../바이오로이드/점검세이브/23-질투.json'), 'utf8')), be = new (__SC.require('store').MapBackend)(), ses = new (__SC.require('session').SimSession)(bio, be, { charId: 'bio', chatId: 's0' });
    await ses.importData(save, -1); const kept = Object.fromEntries((await be.keys()).map((k) => [`sim:bio:s0:${k.split(':').slice(-2).join(':')}`, be.m.get(k)])), p = await open({ kept });
    const see = () => p.evaluate(() => { const s = document.querySelector('#simst-start'), q = [...s.querySelectorAll('.x-risu-sim-choice')]; return { first: !!s.querySelector('.x-risu-st-face'), items: q.map((e) => e.textContent.slice(0, 4)), on: q.findIndex((e) => /sim-picked/.test(e.className)), glow: q.map((e) => getComputedStyle(e).boxShadow.includes('255, 184, 77')), hint: s.querySelector('.x-risu-sim-choices-hint')?.textContent ?? '', strip: W.strip ?? '' }; });
    const a = await see(); ck('★ 놀던 판을 넣은 새 채팅에는 시작 화면이 아니라 그 판의 상태창 — 걸려 있는 선택지도 보인다', !a.first && a.items.length === 3 && a.on === -1 && a.hint.includes('눌러서 고르거나'), J(a)); await shot(p, '8-선택지');
    await tap(p, 'sim-hitchoice-0'); const c = await see(); ck('★ 선택지를 누르면 누른 자리에 고른 표시가 뜬다', c.on === 0 && J(c.glow) === '[true,false,false]' && c.items[0].startsWith('✅') && c.hint.startsWith('1번을 골랐어요') && c.strip.includes('✅ 1.'), J(c)); await shot(p, '9-고른-선택지');
    await tap(p, 'sim-hitchoice-2'); const d = await see(); ck('다른 것을 누르면 그리로 옮겨 간다', d.on === 2 && J(d.glow) === '[false,false,true]' && d.hint.startsWith('3번을 골랐어요'), J(d));
    ck('스크립트 오류 없음 (선택지)', !p.errs.length, p.errs.join(' / ')); await p.close();
  });
  jobs.push(async () => {   // 첫 화면을 안 쓰는 봇
    const s = clone(bio); delete s.statusUI.startTemplate; delete s.statusUI.startText; const p = await open({}, { schema: s }); const t = await p.evaluate(() => { const e = document.querySelector('#simst-start'); return [!!e, e?.querySelectorAll('input[type=radio]').length > 3, !!e?.querySelector('.x-risu-sim-hitopen-party')]; }); ck('첫 화면을 안 적은 봇은 예전처럼 상태창', J(t) === J([true, true, true]), J(t)); await p.close();
  });
  await Promise.all(jobs.map((f) => f().catch((e) => ck('시험이 던졌다', false, e.message.slice(0, 300))))); await b.close();
})().catch((e) => ck('시험이 던졌다', false, e.message)).finally(() => {
  for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : '→ ' + x);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
});
