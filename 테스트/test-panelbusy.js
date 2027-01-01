const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.58.1 — 답을 기다리는 동안 패널에서 한 일이 사라지던 것. 응답 처리는 보낼 때의 스냅샷(send)에서 다시 계산하므로 그사이 session.current에 한 일은 덮인다.
// 게다가 persistCurrent가 직전 out을 전송 단계 상태로 덮어, 그 뒤 리롤하면 [이벤트] 줄까지 빠졌다. v1.14.6의 턴 중 가드가 편성 · 가게 · 일정 · 달력 · 게시판 · 메신저 방에는 없었다.
//   ① 소스 — 상태를 넘겨 바꾸는 모듈 함수를 부르는 자리마다 그 앞에 turnBusy 확인이 있다. 새 패널이 잊으면 여기서 걸린다
//   ② 크롬 — 플러그인 전체를 모의 리수에 띄워 하나씩 눌러 본다. 턴 중에는 막고(쓰던 글은 남고) 턴이 끝나면 된다
const fs = require('fs'), path = require('path'), J = JSON.stringify;
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), ADAPTER = src.slice(src.indexOf('(async () => {'));
const R = []; const ck = (n, ok, x = '') => R.push([!!ok, n, x]);

// ── ① 소스 ──
// 읽기만 하는 것. 여기 없는 이름이 session.current를 받으면 바꾸는 것으로 본다 — 새 함수는 가드를 달거나, 정말 읽기만 하면 여기 적는다
const READ = new Set(`arcadeView arcadeTable tableSign gazetteView paperHtml askPrompt boxHtml bondView bondMarks papersOf popsOf achView interactionPrompt refreshPrompt ensureBoard ensureMsgr ensureQuestBoard monthView calView yearView mapView appView partyView panelView slotView panelModel canSend canPost isLive contacts unread nowOf listClockNow
  questOpen shopOpen shopStateOf placeBgName weekdayNow crewPanel weekPanel lockReason pendingChoiceEvent pickChoice actionAvailability isSetupPending reconcileState auxHasWork makeLookup
  markRead`.split(/\s+/));   // markRead — 읽음 표시. 저장은 턴이 쉴 때만 한다
const TURN = ['applyLate', 'pollLuaBridge', 'input', 'loadForCurrentCharInner', 'applyProfileInPlace',   // 입력 · 응답을 처리하는 쪽 — 패널이 아니다
  'commitPanelChanges'];   // 바꾼 것을 적는 한 곳 — 부르는 자리마다 아래에서 본다
{
  /** 그 자리를 감싼 처리기 — { name, own: 머리부터 그 자리까지 } */
  const inside = (i) => {
    const before = ADAPTER.slice(0, i), at = (...k) => Math.max(...k.map((x) => before.lastIndexOf(x))), top = at('\n  async function ', '\n  function ', '\n  await hook.addRisu');
    return { name: (/function (\w+)|addRisu\w+\('(\w+)'/.exec(before.slice(top)) || []).slice(1).find(Boolean), own: before.slice(Math.max(top, at('async () => {', 'async (name) => {'))) };
  };
  const bad = [], seen = [];
  for (const m of ADAPTER.matchAll(/\b(?:(\w+Mod|\w+View|engine)\.(\w+)\((?:[^()\n]*?, )?session\.current\b|(?<!function )(commitPanelChanges|boardSaveNow)\(|(session\.current\.vars)\[[^\]]+\] = |\b(session\.(?:applyPreset|resetAll|importData|restoreFromMirror))\()/g)) {   // 뒤의 둘은 현황 · 세이브의 직접 쓰기 (v1.59.0)
    const fn = m[2] || m[3] || m[4] || m[5], { name, own } = inside(m.index); if (READ.has(fn) || TURN.includes(name)) continue;
    seen.push(fn); if (!/turnBusy|await callShopAux\(/.test(own)) bad.push(`${name} → ${fn}`);   // callShopAux는 제 안에서 부르기 전과 받은 뒤에 본다
  }
  ck('★ 패널이 상태를 바꾸거나 저장하는 자리마다 턴 중인지 먼저 본다', !bad.length && seen.length > 60, `${bad.join(' · ')} (본 자리 ${seen.length})`);
}

// ── ② 크롬 ──
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe });
  }
  return null;
}
const int = (id, label, init, max) => ({ id, label, type: 'int', init, min: 0, max }), en = (id, label, list) => ({ id, label, type: 'enum', enum: list, init: list[0] }), list = (id, label, init = []) => ({ id, label, type: 'list', init, maxItems: 12 });
const BOT = (schedule) => ({ simcore: '0.1', meta: { name: '턴 중 시험' },
  vars: [int('gold', '골드', 100, 9999), int('bag', '침낭', 0, 3), en('front', '전위', ['없음', '아린', '바크']), en('fri', '금요일', ['우유', '꿀']), en('rest', '쉬는 날', ['1일', '2일']), list('plans', '약속'), list('ppl', '동료', ['아린', '바크']), int('skip_min', '흐른 분', 0, 1440), int('skip_day', '흐른 날', 0, 30)],
  derived: [], time: { start: '2026-04-01 07:30', advance: 'explicit', expose: ['date', 'clock', 'weekday', 'elapsed'] },
  rules: { onTurn: [{ list: 'plans', expire: 'elapsed' }], events: [{ id: 'letter', when: 'gold >= 100', once: true, effects: [], notify: '편지가 도착했다' }] }, directives: [],
  actions: [{ id: 'night', label: '🌙 하루 마감', dayClose: true, effects: [{ set: 'skip_day', expr: '1' }] }], updater: { allow: [{ id: 'skip_min' }] }, promptState: { template: '{date} {clock} · {gold}골드' },
  statusUI: { mode: 'auto', groups: [{ label: '지금', items: [{ var: 'gold' }, { var: 'bag' }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', empty: '없음', roster: 'ppl', tabs: [{ id: 'gear', label: '장비', icon: '🎒', points: 'gold', slots: [{ var: 'front', label: '전위' }], items: [{ var: 'bag', label: '침낭', cost: 30, max: 3 }] }, { id: 'week', label: '일정', icon: '🗓️', panel: 'schedule' }] },
  schedule, calendar: { list: 'plans' }, board: { label: '게시판', guide: '짧게' }, messenger: { label: '메신저', contactsVar: 'ppl', guide: '짧게' } });

/** 리수 흉내 — 채팅 하나, 저장소, 훅, 우상단 단추. 보조는 늘 "변화 없음"으로 답한다 */
function mockRisu(schema) {
  const st = new Map(), chat = { id: 'c1', message: [], scriptstate: {} };
  const W = window.M = { st, chat, rep: {}, han: {}, btn: new Map(), char: { chaId: 'x', name: '시험', firstMessage: '안녕', globalLore: [{ comment: '⚙simcore', content: JSON.stringify(schema) }], chats: [chat], chatPage: 0 } };
  const nil = async () => null;
  window.Risuai = { getCharacter: async () => W.char, setCharacter: async (c) => { W.char = c; }, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0, getChatFromIndex: async () => chat, setChatToIndex: async () => {},
    pluginStorage: { getItem: async (k) => st.get(k) ?? null, setItem: async (k, v) => { st.set(k, v); }, removeItem: async (k) => { st.delete(k); }, keys: async () => [...st.keys()] },
    addRisuReplacer: async (n, f) => { W.rep[n] = f; }, addRisuScriptHandler: async (n, f) => { W.han[n] = f; }, runLLMModel: async () => ({ type: 'success', result: '{"changes":{},"reasons":{}}' }), getArgument: async () => 'aux',
    registerButton: async (m, cb) => { W.btn.set(m.id, cb); }, unregisterUIPart: async (id) => { W.btn.delete(id); }, getRootDocument: nil, requestPluginPermission: nil, getDatabase: nil, registerSetting: nil, showContainer: nil, hideContainer: nil, alert: nil, onUnload: nil,
    setChatPanel: nil, registerBodyIntercepter: nil, readImage: nil, sendChat: nil, nativeFetch: async () => { throw new Error('없음'); } };
  W.send = async (text) => { if (chat.message.at(-1)?.role !== 'user') chat.message.push({ role: 'user', data: text }); return (await W.rep.beforeRequest([{ role: 'user', content: text }], 'model')).at(-1).content; };
  W.reply = async (text) => { chat.message.push({ role: 'char', data: await W.han.output(text) }); };
  W.now = () => window.__simcoreSheet.current();
}

async function browserPart() {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const errors = [];
  async function boot(schedule) {
    const page = await b.newPage({ viewport: { width: 900, height: 900 } });
    page.setDefaultTimeout(4000); page.on('pageerror', (e) => errors.push(e.message));
    await page.setContent('<!DOCTYPE html><html><body></body></html>'); await page.evaluate(mockRisu, BOT(schedule));
    await page.addScriptTag({ content: src }); await page.waitForFunction(() => !!M.han.output && !!window.__simcoreSheet);
    const T = { page, open: async (id) => { await page.evaluate((x) => M.btn.get('simcore:util:' + x)(), id); }, press: (t) => page.click(`#sc-game button:has-text("${t}")`), see: async () => (await page.textContent('#sc-game')) || '',
      now: () => page.evaluate(async () => { const s = await M.now(); return { ...s.vars, posts: s.board.posts.map((p) => `${p.del ? '지움' : p.title}/${p.re.filter((r) => !r.del).length}`).join(), rooms: s.msgr.rooms.map((r) => r.name).join(), active: s.msgr.active }; }),
      saved: () => page.evaluate(() => [...M.st].filter(([k]) => /:out:/.test(k)).map(([k, v]) => k + v).sort().join('\n')) };
    await page.evaluate(async () => { await M.send('안녕'); await M.reply('그가 웃었다.'); });
    return T;
  }
  const cell = (T) => T.page.click('#sc-game .scc-day:has(.scc-num:text-is("20"))');
  const write = async (T) => { await T.open('board'); await T.press('글쓰기'); await T.page.fill('#sc-game [placeholder="제목"]', '안녕하세요'); await T.page.fill('#sc-game [placeholder="내용"]', '처음 왔어요'); };
  const read = async (T) => { await T.open('board'); await T.page.click('#sc-game .scb-row'); };
  const room = async (T) => { await T.open('msgr'); await T.page.click('#sc-game .scb-row'); };
  // [이름, 연다, 누른다, 무엇이 바뀌나, 쓰던 글이 남아야 하는 칸]
  const OPS = [
    ['가게에서 산다', async (T) => { await T.open('party'); await T.page.click('[data-sct-go="gear"]'); }, (T) => T.page.click('[data-sct-buy="bag"]'), (s) => `${s.gold}/${s.bag}`],
    ['자리에 앉힌다', async (T) => { await T.open('party'); await T.page.click('[data-sct-go="gear"]'); }, (T) => T.page.click('[data-sct-pick="front|아린"]'), (s) => s.front],
    ['요일 칸을 고른다', async (T) => { await T.open('party'); await T.page.click('[data-sct-go="week"]'); }, (T) => T.page.click('.scs-chips button:has-text("꿀")'), (s) => s.fri],
    ['약속을 적는다', async (T) => { await T.open('calendar'); await cell(T); await T.page.fill('.scc-add input', '영화'); }, (T) => T.page.click('.scc-add button'), (s) => s.plans.join(), ['.scc-add input', '영화']],
    ['약속을 지운다', async (T) => { await T.open('calendar'); await cell(T); }, (T) => T.page.click('.scc-del'), (s) => s.plans.join()],
    ['글을 올린다', write, (T) => T.press('등록'), (s) => s.posts, ['#sc-game [placeholder="내용"]', '처음 왔어요']],
    ['댓글을 단다', async (T) => { await read(T); await T.page.fill('#sc-game [placeholder^="댓글"]', '반가워요'); }, (T) => T.press('댓글 달기'), (s) => s.posts, ['#sc-game [placeholder^="댓글"]', '반가워요']],
    ['댓글을 지운다', read, (T) => T.page.click('.scb-re-x'), (s) => s.posts],
    ['글을 지운다', read, [(T) => T.press('글 삭제'), (T) => T.press('한 번 더 누르면 삭제')], (s) => s.posts],
    ['게시판을 비운다', (T) => T.open('board'), [(T) => T.press('비우기'), (T) => T.press('한 번 더 누르면 비웁니다')], (s) => s.posts],
    ['방을 만든다', async (T) => { await T.open('msgr'); await T.press('새 방'); await T.page.click('.scm-pick:has-text("아린")'); }, (T) => T.press('만들기'), (s) => s.rooms],
    ['방을 켠다', room, (T) => T.press('비활성'), (s) => String(s.active)],
    ['방에서 나간다', room, [(T) => T.press('나가기'), (T) => T.press('나가기')], (s) => s.rooms],
  ];
  const BUSY = /턴이 진행 중/, rest = (T) => T.page.waitForTimeout(40);
  const run = async (T, ops) => {
    for (const [name, open, press, pick, draft] of ops) {
      const p0 = pick(await T.now()), steps = [].concat(press), kept = async () => !draft || (await T.page.inputValue(draft[0], { timeout: 500 }).catch(() => '')) === draft[1];
      try {
        await T.page.evaluate(() => M.send('다음')); const s0 = await T.saved(), v0 = pick(await T.now());
        await open(T); for (const f of steps) { await f(T); await rest(T); if (BUSY.test(await T.see())) break; }
        const now = pick(await T.now()), r1 = { blocked: now === v0 && await T.saved() === s0, told: BUSY.test(await T.see()), kept: await kept() };
        ck(`★ 턴 중 — ${name}: 막고, 까닭을 알리고, 저장본도 그대로${draft ? ', 쓰던 글은 남는다' : ''}`, r1.blocked && r1.told && r1.kept, J({ ...r1, v0, now }));
        await T.page.evaluate(() => M.reply('밤이 깊었다.')); await rest(T);
        const r2 = { quiet: !BUSY.test(await T.see()), kept: await kept() };
        if (!r2.kept || !draft) await open(T);   // 쓰던 글이 있으면 그 자리에서 다시 누르기만 한다
        for (const f of steps) { await f(T); await T.page.waitForTimeout(120); }
        const after = pick(await T.now()); ck(`턴이 끝나면 된다 — ${name}`, after !== p0 && r2.quiet && r2.kept, J({ ...r2, p0, after }));
      } catch (e) { ck(`${name} — 끝까지 돈다`, false, e.message.split('\n')[0]); await T.page.evaluate(() => { if (M.chat.message.at(-1).role === 'user') return M.reply('…'); }); }
    }
  };
  const A = await boot({ days: { 금: 'fri' }, settleDay: '일' });
  { // 유저가 겪는 순서 그대로 — 편지가 온 턴에 답을 기다리며 침낭을 사고, 리롤한다
    const first = await A.page.evaluate(() => M.send('다음'));
    await A.open('party'); await A.page.click('[data-sct-go="gear"]'); await A.page.click('[data-sct-buy="bag"]'); await A.page.waitForTimeout(40);
    const told = await A.see(); await A.page.evaluate(() => M.reply('아침이 왔다.')); const s = await A.now();
    ck('★ 기다리는 동안 산 것 — "샀어요"라고 해 놓고 사라지지 않는다', BUSY.test(told) && s.bag === 0 && s.gold === 100, J({ told: BUSY.test(told), bag: s.bag, gold: s.gold }));
    const again = await A.page.evaluate(async () => { M.chat.message.pop(); return M.send('다음'); });
    ck('★ 그 뒤 리롤해도 [이벤트] 소식이 그대로 실린다', /편지가 도착했다/.test(first) && /편지가 도착했다/.test(again), J([/편지/.test(first), /편지/.test(again)]));
    await A.page.evaluate(() => M.reply('아침이 왔다.'));
  }
  { // 글이 100초 만에 오고 보조가 40초째 — 합쳐 2분이 넘어도 아직 그 턴이다 (안 온 턴을 버리는 2분 셈에 걸려 가드가 풀렸다)
    await A.page.evaluate(() => { const real = Date.now.bind(Date), llm = Risuai.runLLMModel; window.skew = 0; Date.now = () => real() + skew; Risuai.runLLMModel = (x) => new Promise((ok) => { window.answer = () => { Risuai.runLLMModel = llm; ok(llm(x)); }; }); });
    await A.page.evaluate(async () => { await M.send('다음'); skew += 100000; window.slow = M.reply('긴 글이 왔다.'); }); await A.page.waitForFunction(() => !!window.answer);
    await A.page.evaluate(() => { skew += 40000; }); await A.page.waitForTimeout(1700);   // 전환 감지(1.5초)가 한 번 돈다
    await A.open('party'); await A.page.click('[data-sct-go="gear"]'); await A.page.click('[data-sct-buy="bag"]'); await A.page.waitForTimeout(40); const told = await A.see();
    await A.page.evaluate(async () => { answer(); await slow; }); const s = await A.now();
    ck('★ 답이 길어 2분을 넘겨도 끝날 때까지 막는다', BUSY.test(told) && s.bag === 0, J({ told: BUSY.test(told), bag: s.bag }));
  }
  await run(A, OPS);
  const B = await boot({ crew: [{ id: 'arin', label: '아린', job: 'fri', rest: 'rest' }], restDays: { '1일': ['토'], '2일': ['수', '토'] }, settleDay: '일' });
  const week = async (T) => { await T.open('party'); await T.page.click('[data-sct-go="week"]'); };
  await run(B, [['담당을 고른다', week, (T) => T.page.click('.scs-chips button:has-text("꿀")'), (s) => s.fri], ['쉬는 날을 고른다', week, (T) => T.page.click('.scs-chips button:has-text("2일")'), (s) => s.rest]]);
  ck('크롬 — 스크립트 오류 없음', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
}

browserPart().catch((e) => ck('크롬 시험이 끝까지 돈다', false, e.stack)).finally(() => {
  let bad = 0; for (const [ok, n, x] of R) { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); }
  console.log(`[test-panelbusy] ${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
});
