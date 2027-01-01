const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.41.0 💬 톡방 앱 — 어댑터의 진짜 조각(끼우기 · 보내기 · 답장 호출)을 진짜 크롬에서 눌러 본다. 보조 모델만 가짜다.
// 그림으로 보려면: node 테스트/test-talk-ui.js <폴더>. 플레이라이트가 없으면 건너뛴다. 규칙은 test-talk.js가 본다.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), CORE = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')), ADAPTER = src.slice(src.indexOf('(async () => {'));
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const fnOf = (head) => { const i = ADAPTER.indexOf('\n  ' + head); if (i < 0) throw new Error('어댑터에 없음: ' + head); return ADAPTER.slice(i, ADAPTER.indexOf('\n  }\n', i) + 5); };
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) { const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe }); }
  return null;
}
const PAGE = `${CORE};
  const R = SimCore.require, engine = R('engine'), partyMod = R('party'), tabletMod = R('tablet'), talkMod = R('msgrapp'), castView = R('streamview'), streamMod = R('stream'), msgrMod = R('messenger'), ledMod = R('led'), scheduleMod = R('schedule'), timeMod = R('time'), mapMod = R('map'), profileMod = R('profile'), vnMod = R('vn'), calendarMod = R('calendar'), boardMod = R('board'), shopMod = R('shop'), questMod = R('quest'), { renderPanelTemplate, scopeCss } = R('render'), { SimSession } = R('session');
  const gazBody = () => {}, arcBody = () => {}, arcStop = () => {}, arcUi = { s: null }; const letterMod = R('letters'), gazMod = R('gazette'), gazView = R('gazetteview'), arcMod = R('arcade'), arcView = R('arcadeview'),  paperMod = R('papers'), bondMod = R('bond'), bondView = R('bondview'), bondBody = () => {}, paperView = R('paperview'), achMod = R('achieve'), achView = R('achview'), achEarn = () => null, achToast = () => {}, achKeep = async () => {}, achBody = () => {}, calView = R('calview'), calBody = () => null, achNext = () => {}; let achQueue = [], achRun = null, achUi = {};   // 업적은 test-achieve-ui.js가 본다
  let schema, session, lore = [], gameBuilt = false, gameKind = 'party', gameVisible = true, gameNotice = null, gameOpenSlot = null, gameOpenTab = null, scheduleView = { confirm: false }, turnBusy = false, shopView = null, msgrBusy = false, msgrBusyRoom = null, msgrView = { roomId: null, drafts: {} }, panelBuilt = false;
  const log = { saved: 0, commits: 0, prompts: [], synced: 0 }; let answer = null;
  const Risuai = { getCharacter: async () => ({ globalLore: lore }), getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0, getChatFromIndex: async () => ({ message: [{ data: '앞 이야기' }] }) };
  const TURN_BUSY_MSG = '바쁨', humanCond = (x) => x, escapeText = (x) => String(x), stripMarkers = (x) => x, closeGamePanel = () => { gameVisible = false; }, persistCurrent = async () => { log.saved++; }, syncUtilButtons = async () => { log.synced++; };
  const commitPanelChanges = async () => { log.commits++; renderGamePanel(); }, renderGamePanel = () => renderPartyPanel(document.getElementById('sc-game')), mapViewNow = () => null, scheduleBody = () => {}, scheduleWeekdays = () => [];
  const callAuxLLM = (prompt) => { log.prompts.push(prompt); return new Promise((ok) => { answer = ok; }); };
  ${['function utilButtonSpecs()', 'function safeAvailability(', 'function currentActionStates()', 'function buildGameSkeleton()', 'function applyGameCss()', 'async function boardSaveNow(', 'async function boardNarrative(', 'async function buildMsgrPersona(', 'async function callMsgrAux(', 'function talkBody(', 'async function talkSend(', 'function renderTablet(', 'function renderPartyPanel('].map(fnOf).join('\n')}
  window.T = {
    start(s, vars, l) { schema = s; lore = l; session = new SimSession(s, {}, { chatId: 'x' }); let t = engine.initState(s); t.meta.setupDone = true; Object.assign(t.vars, vars);
      t = engine.outputPhase(s, engine.sendPhase(s, t, { rng: () => 0.5 }).state, {}, {}, { rng: () => 0.5 }).state; session.current = t; buildGameSkeleton(); applyGameCss(); document.getElementById('sc-game').style.display = 'flex'; renderGamePanel(); },
    reply(key, list) { const r = session.current.msgr.rooms.find((x) => x.key === key), ok = answer; answer = null; ok(list == null ? null : JSON.stringify({ msgr: [{ id: r.id, msgs: list.map(([from, body]) => ({ from, body })) }] })); },
    specs: () => utilButtonSpecs(), peek: () => ({ rooms: session.current.msgr.rooms, vars: session.current.vars, view: msgrView, busy: msgrBusy, tab: gameOpenTab, notice: gameNotice, waiting: !!answer, ...log }),
    set(k, v) { if (k === 'turnBusy') turnBusy = v; else if (k === 'visible') gameVisible = v; else session.current.vars[k] = v; renderGamePanel(); }, id: (key) => session.current.msgr.rooms.find((x) => x.key === key).id,
  };`;

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const bio = JSON.parse(fs.readFileSync(__P('../바이오로이드/바이오로이드-스키마.json'), 'utf8')), lore = require(__P('../바이오로이드/lore.js')).map((l) => ({ comment: l.comment, key: l.key, content: l.content }));
  const vars = { b_in: true, order_good: '꿀', order_left: 12, order_weeks: 2, time_epoch: Math.floor(Date.UTC(2187, 3, 8, 9, 0) / 60000) }, errors = [];
  await Promise.all([['pc', 1400, 900], ['phone', 390, 780]].map(async ([name, w, h]) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }), low = w < 641;
    p.setDefaultTimeout(5000); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await p.setContent('<!doctype html><body style="margin:0;background:#222"></body>'); await p.addScriptTag({ content: PAGE });
    await p.evaluate(([s, v, l]) => window.T.start(s, v, l), [bio, vars, lore]);
    const peek = () => p.evaluate(() => window.T.peek()), idOf = (k) => p.evaluate((x) => window.T.id(x), k), rm = async (k) => (await peek()).rooms.find((r) => r.key === k);
    const wide = [], look = async (k) => { await p.waitForTimeout(80); if (out) await p.screenshot({ path: path.join(out, `톡방-${name}-${k}.png`) }); if (await p.evaluate(() => { const v = document.querySelector('.sct-view'), t = document.querySelector('.sct').getBoundingClientRect(), f = document.querySelector('.sctk-foot'); return v.scrollWidth > v.clientWidth + 1 || v.scrollHeight > v.clientHeight + 1 && !!document.querySelector('.sctk') || t.right > innerWidth + 1 || t.bottom > innerHeight + 1 || (f && f.offsetParent && f.getBoundingClientRect().bottom > innerHeight); })) wide.push(k); };
    const open = async (k) => p.click(`[data-sctk-room="${await idOf(k)}"]`), back = async () => { if (low) await p.click('[data-sctk-back]'); };
    const sp = await p.evaluate(() => window.T.specs()); ck(`${name} — 톡방 단추는 따로 없고, 📟 단추가 안 읽은 수를 안다`, sp.length === 1 && sp[0].key === 'party' && sp[0].news === (await peek()).rooms.reduce((n, r) => n + r.unread, 0), J(sp));
    const n0 = Number(await p.$eval('.sct-app[data-sct-go="talk"] u', (x) => x.textContent)); await look('홈');
    await p.click('.sct-app[data-sct-go="talk"]'); await look('목록');
    ck(`${name} — 앱에 안 읽은 수가 뜨고, 방 여섯이 있다`, n0 >= 3 && (await p.$$('.sctk-room')).length === 6, n0);
    // 알림방
    await open('coop'); await look('협동조합'); const coop = await rm('coop'), foot = await p.$eval('.sctk-foot', (x) => x.textContent);
    ck(`${name} — 알림방: 열면 읽은 것이 되고 저장된다. 글칸이 없다`, coop.unread === 0 && !(await p.$('.sctk textarea')) && foot.includes('알림만') && (await peek()).saved > 0, foot);
    ck(`${name} — 알림방: 주문이 숫자째 판으로 보인다`, await p.$$eval('.sctk-note', (l) => l.some((x) => x.textContent.includes('12병'))));
    await p.click('.sctk-note [data-sct-go="market"]'); ck(`${name} — 알림의 단추가 그 앱을 연다`, (await peek()).tab === 'market'); await p.click('.sct-back'); await p.click('.sct-app[data-sct-go="talk"]');
    // 말 걸기 — 한글 조합 중 Enter는 안 보낸다
    await open('b'); await p.fill('.sctk textarea', '점심 뭐 먹을래?');
    await p.evaluate(() => { const t = document.querySelector('.sctk textarea'); t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })); });
    const held = (await rm('b')).msgs.filter((m) => m.from === 'me').length; await p.focus('.sctk textarea'); await p.keyboard.press('Enter'); await p.waitForFunction(() => window.T.peek().waiting); await look('기다림');
    const q = await peek(), prompt = q.prompts[0];
    ck(`${name} — 조합 중 Enter는 안 보내고, Enter 한 번에 한 통. 기다리는 램프가 켜진다`, held === 0 && q.rooms.find((r) => r.key === 'b').msgs.filter((m) => m.from === 'me').length === 1 && !!(await p.$('.sctk-typing')) && q.busy, held);
    ck(`${name} — 답장 요청에 카나타의 말투와 지금 상태가 들어간다`, prompt.includes('Speech:') && prompt.includes('컨디션') && prompt.includes('점심 뭐 먹을래?') && !prompt.includes('undefined') && !/\{[a-z_]+\}/.test(prompt.replace(/출력 형식[^]*/, '')), prompt);
    // 기다리는 동안 다음 글을 쓰고 있어도 안 날아간다
    await p.focus('.sctk textarea'); await p.keyboard.type('그리고'); const care0 = q.vars.b_care; await p.evaluate(() => window.T.reply('b', [['카나타', '콩 스튜요!'], ['아즈키', '끼어들기']])); await p.waitForFunction(() => !window.T.peek().busy); await look('답장');
    const a = await peek(), rb = a.rooms.find((r) => r.key === 'b'), keep = await p.evaluate(() => { const t = document.querySelector('.sctk textarea'), l = document.querySelector('.sctk-log'); return [t.value, document.activeElement === t, t.selectionStart, l.scrollHeight - l.scrollTop - l.clientHeight]; });
    ck(`${name} — 답장이 오고(방에 없는 사람 말은 버리고), 보고 있으니 읽은 것. 그날 대화 효과가 상태창까지`, rb.msgs.at(-1).body === '콩 스튜요!' && rb.unread === 0 && a.vars.b_care === care0 + 1 && a.commits === 1, J([rb.unread, a.vars.b_care, a.commits]));
    ck(`${name} — 쓰던 글과 커서가 그대로, 맨 아래로 내려가 있다`, keep[0] === '그리고' && keep[1] && keep[2] === 3 && Math.abs(keep[3]) < 3, J(keep));
    // 딴 방으로 가 있을 때 온 답장은 안 읽음
    await p.fill('.sctk textarea', '저녁은?'); await p.click('[data-sctk-send]'); await p.waitForFunction(() => window.T.peek().waiting); await back(); await open('a'); await p.evaluate(() => window.T.reply('b', [['카나타', '고기!']])); await p.waitForFunction(() => !window.T.peek().busy);
    ck(`${name} — 딴 방에 있을 때 온 답장은 안 읽음으로 남고, 효과는 하루 한 번뿐`, (await rm('b')).unread === 1 && (await rm('a')).unread === 0 && (await peek()).vars.b_care === care0 + 1);
    // 실패 → 답장 받기 · 턴 중 → 쓰던 글이 남는다
    await p.fill('.sctk textarea', '일 어때?'); await p.click('[data-sctk-send]'); await p.waitForFunction(() => window.T.peek().waiting); await p.evaluate(() => window.T.reply('a', null)); await p.waitForFunction(() => !window.T.peek().busy); const again = !!(await p.$('[data-sctk-again]')); await look('실패');
    await p.click('[data-sctk-again]'); await p.waitForFunction(() => window.T.peek().waiting); await p.evaluate(() => window.T.reply('a', [['아즈키', '순조롭습니다.']])); await p.waitForFunction(() => !window.T.peek().busy);
    ck(`${name} — 답장이 안 오면 [답장 받기]가 남고, 누르면 다시 청한다`, again && (await rm('a')).msgs.at(-1).body === '순조롭습니다.' && !(await p.$('[data-sctk-again]')));
    await p.evaluate(() => window.T.set('turnBusy', true)); await p.fill('.sctk textarea', '바쁠 때'); await p.click('[data-sctk-send]'); const busy = [(await peek()).notice, await p.$eval('.sctk textarea', (x) => x.value), (await rm('a')).msgs.at(-1).body]; await p.evaluate(() => window.T.set('turnBusy', false));
    ck(`${name} — 턴 중에는 안 보내고 쓰던 글이 남는다`, busy[0] === '바쁨' && busy[1] === '바쁠 때' && busy[2] === '순조롭습니다.', J(busy));
    // 탱크에서 자는 사람
    await p.evaluate(() => { window.T.set('grow_who', '아즈키'); window.T.set('grow_left', 3); }); await look('자는중'); const calls = (await peek()).prompts.length, wait = await p.$eval('.sctk-wait', (x) => x.textContent); await p.click('[data-sctk-send]'); await p.waitForTimeout(60);
    ck(`${name} — 탱크에서 자는 사람에게는 남겨만 두고 답장을 안 부른다`, wait.includes('탱크') && (await rm('a')).msgs.at(-1).body === '바쁠 때' && (await peek()).prompts.length === calls, wait);
    await back(); await open('home'); await look('단체방'); await back(); await open('bram'); await look('브램'); await back(); await open('bank'); await look('신용청');
    ck(`${name} — 톡방 화면이 밖으로 안 넘치고 글칸이 늘 보인다`, !wide.length, wide.join());
    const dull = await p.evaluate(() => [...document.querySelectorAll('.sctk .sct-led')].filter((e) => e.offsetParent && e.textContent.trim() && !e.querySelector('canvas')).map((e) => e.textContent)); ck(`${name} — 이름과 제목의 도트가 켜진다`, !dull.length, dull.join());
    await p.close();
  }));
  ck('스크립트 오류 없음', !errors.length, errors.join(' / ')); await b.close();
})().catch((e) => ck('크롬 시험', false, e.stack)).then(() => { for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : '→ ' + x); const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); });
