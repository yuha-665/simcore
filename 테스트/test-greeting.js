const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.49.0 — 새 채팅의 인사말 밑 상태창(statusUI.start) · 상태창의 패널 단추(statusUI.panels) · 누른 단추 표시(meta.did)
// 리수바드 1.1.9 앱 코드로 확인한 것(risu-facts): 인사말도 display 훅을 탄다(CBS를 푼 뒤의 글로). 채팅을 옮기면(ReloadGUIPointer) 다시 그리고,
// 메시지가 다섯보다 적을 때는 메시지 수가 바뀌어도 다시 그린다 — 그래서 첫 말을 보내면 인사말 밑 상태창이 저절로 빠진다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
const CORE = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {'));
(0, eval)(CORE + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, render = SC.require('render'), engine = SC.require('engine'), vn = SC.require('vn'), { validateSchema } = SC.require('validate');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o)), ck = (n, c, x = '') => R.push([!!c, n, x]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SCHEMA = {
  simcore: '0.1', meta: { name: '인사말 시험' },
  vars: [{ id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 }, { id: 'front', label: '전위', type: 'enum', init: '없음', enum: ['없음', '아린'] }, { id: 'air', label: '방송', type: 'bool', init: true }],
  actions: [{ id: 'sleep', label: '🌙 하루 마감', mode: 'oneshot', effects: [{ set: 'hp', expr: 'min(100, hp + 10)' }] }, { id: 'off', label: '⏹ 방송 끝내기', mode: 'oneshot', instant: true, when: 'air', inject: '방송을 껐다.', effects: [{ set: 'air', expr: 'false' }] }],
  party: { label: '태블릿', icon: '📟', empty: '없음', slots: [{ var: 'front' }], actions: ['off'] },
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }] }], start: true, panels: true },
  promptState: { template: '체력 {hp}' },
};
const HELLO = '첫 아침이다. 정제소 앞마당에 안개가 낮게 깔려 있다. {{user}}, 오늘부터 잘 부탁해요.', SHOWN = HELLO.replace('{{user}}', '매니저');

// ── 코어 ──
{
  const st = engine.initState(SCHEMA), acts = [{ id: 'sleep', label: '🌙 하루 마감', armed: false, disabled: false }], opens = [{ key: 'party', label: '태블릿', icon: '📟' }];
  const a = render.renderStatusHtml(SCHEMA, st, null, acts, { uid: 'start', opens }), b = render.renderStatusHtml(SCHEMA, st, null, acts, { uid: 'start' }), only = render.renderStatusHtml(SCHEMA, st, null, null, { uid: '3', opens });
  ck('패널 단추가 액션보다 앞에 온다 · 안 주면 예전 그대로', a.includes('sim-open') && a.indexOf('sim-hitopen-party') < a.indexOf('sim-hitact-sleep') && !b.includes('sim-open') && a.replace(/<span class="sim-action sim-open[^>]*>.*?<\/span><\/span>|<span class="sim-action sim-open[^>]*>[^<]*<\/span>/, '') === b, a.slice(-400));
  ck('액션이 없어도 패널 단추만 나온다 · 사용법 글은 없다', only.includes('sim-hitopen-party') && !only.includes('sim-action-hint'), only.slice(-300));
  ck('누른 자리를 알아본다 (리수가 접두를 붙인 꼴도)', J(render.decodeHitClass('x-risu-sim-action x-risu-sim-open x-risu-sim-hit x-risu-sim-hitopen-partytab_a')) === J({ kind: 'open', key: 'partytab_a' }) && render.decodeHitClass('sim-hit sim-hitact-sleep').kind === 'action', '');
  const r = engine.runInstant(SCHEMA, st, 'off'), again = engine.runInstant(SCHEMA, r.state, 'off'), sent = engine.sendPhase(SCHEMA, clone(r.state), {}).state;
  ck('즉시 처리한 액션을 다음 전송까지 기억한다 (저장했다 읽어도)', J(r.state.meta.did) === '["off"]' && !again.done && J(engine.reconcileState(SCHEMA, clone(r.state)).meta.did) === '["off"]' && !sent.meta.did && !('did' in st.meta), J([r.state.meta.did, sent.meta.did]));
  const e = (mut) => { const s = clone(SCHEMA); mut(s); return validateSchema(s).errors.map((x) => x.path).join(); };
  ck('검증 — 켠 봇은 오류 0 · 틀린 값을 잡는다', !e(() => {}) && e((s) => { s.statusUI.start = 'on'; }).includes('statusUI.start') && e((s) => { s.statusUI.panels = 1; }).includes('statusUI.panels'), e(() => {}));
  const css = vn.renderVnMessage('글', { cfg: vn.vnConfig({ vn: { on: true, actions: ['sleep'] } }), packs: [], n: 1, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: '', moveAnchor: null, prevChars: [], statusHtml: a, statusTop: false, buttons: [{ key: 'act_sleep', kind: 'action', tab: 'sleep', label: '하루 마감', armed: true }], fsOk: true, fs: null }).html;
  ck('VN — 걸어 둔 단추는 바탕색까지 바뀐다 · 전체화면에서는 상태창의 패널 단추를 뺀다', /\.sim-vn-pb\.sim-vn-armed\{[^}]*background/.test(css) && /\.sim-status :is\([^)]*\.sim-open[^)]*\)\{display:none\}/.test(css), '');
}

// ── 가짜 리스에 붙여 실제로 굴린다 ──
async function boot() {
  const LORE = src.match(/const SCHEMA_LORE_COMMENT = '([^']+)'/)[1], lore = (s) => [{ comment: LORE, content: J(s) }];
  const off = clone(SCHEMA); delete off.statusUI.start; delete off.statusUI.panels;
  const world = { chaIdx: 1, chatIdx: 0, reads: 0,
    chars: [{ chaId: 'plain', name: '남의 봇', firstMessage: '남의 인사말이다. 여기는 아무 상관이 없다.', globalLore: [], triggerscript: [] }, { chaId: 'sim', name: '심코어 봇', firstMessage: HELLO, alternateGreetings: ['두 번째 인사말. 비가 오는 저녁, 창고의 불이 켜져 있다.'], globalLore: lore(SCHEMA), triggerscript: [] }, { chaId: 'old', name: '안 켠 봇', firstMessage: HELLO, globalLore: lore(off), triggerscript: [] }],
    chats: { plain: [{ id: 'p0', message: [] }], sim: [{ id: 's0', message: [] }], old: [{ id: 'o0', message: [] }] } };
  const store = new Map(), cur = () => world.chars[world.chaIdx], chats = () => world.chats[cur().chaId];
  global.Risuai = {
    getCharacter: async () => cur(), setCharacter: async (c) => { world.chars[world.chaIdx] = c; }, getCurrentCharacterIndex: async () => world.chaIdx, getCurrentChatIndex: async () => world.chatIdx,
    getChatFromIndex: async () => { world.reads++; return chats()[world.chatIdx]; }, setChatToIndex: async (_a, i, c) => { chats()[i] = c; },
    registerButton: async () => {}, unregisterUIPart: async () => {}, registerSetting: async () => {}, addRisuReplacer: async (k, fn) => { (global.__hooks ??= {})[k] = fn; }, addRisuScriptHandler: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    setChatPanel: async (h) => { world.strip = h; }, showContainer: async () => {}, alert: async () => {}, getArgument: async () => 'off', onUnload: async (fn) => { global.__unload = fn; }, runLLMModel: async () => ({ success: false }),
    pluginStorage: { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, keys: async () => [...store.keys()] },
  };
  const el = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [], appendChild() {}, append() {}, remove() {}, setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });
  global.document = { createElement: el, getElementById: () => null, body: el(), querySelector: () => null, querySelectorAll: () => [], head: el(), addEventListener() {} };
  global.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  (0, eval)(src);
  await sleep(150);
  return { world, store, show: (t) => global.__hooks.display(t) };
}
const HP = (h) => (/simst-start/.test(h) ? />\s*(\d+)\s*</.exec(h.slice(h.indexOf('simst-start')))?.[1] : null);

(async () => {
  const { world, store, show } = await boot();
  const a = await show(SHOWN);
  ck('★ 새 채팅의 인사말 밑에 상태창과 패널 단추가 뜬다', a.startsWith(SHOWN) && a.includes('id="simst-start"') && a.includes('sim-hitopen-party') && a.includes('sim-hitact-sleep') && a.includes('<style'), a.slice(0, 300));
  ck('다른 인사말로 넘겨도 뜬다 · 인사말이 아닌 글에는 안 붙는다', (await show(world.chars[1].alternateGreetings[0])).includes('simst-start') && !(await show('안녕하세요?')).includes('simst-start'), '');
  // 첫 말을 보냈다
  world.chats.sim[0].message.push({ role: 'user', data: '안녕' });
  ck('★ 첫 말을 보내면 빠진다 (인사말도 유저의 글도)', await show(SHOWN) === SHOWN && await show('안녕') === '안녕', '');
  // 0번 채팅을 한참 하다가 새 채팅 — 새 채팅도 0번이라 위치로는 안 보인다
  const played = { ...engine.initState(SCHEMA) }; played.vars.hp = 7; played.meta.turn = 4; played.meta.setupDone = true;
  world.chats.sim[0].message.push({ role: 'char', data: '답 ⟦simcore:1⟧' }); store.set('sim:sim:s0:out:1', J(played));
  world.chats.sim.unshift({ id: 's1', message: [] });
  const fresh = await show(SHOWN);
  ck('★ 새 채팅이 앞 채팅과 같은 번호여도 제 시작값으로 그린다', fresh.includes('simst-start') && fresh.includes('50') && HP(fresh) !== '7', String(HP(fresh)));
  // 다른 캐릭터에서 막 건너왔다 (폴링이 돌기 전)
  world.chaIdx = 0; await sleep(1700); ck('심코어가 아닌 봇의 인사말은 그대로', await show(world.chars[0].firstMessage) === world.chars[0].firstMessage, '');
  await sleep(1100); world.chaIdx = 1; ck('★ 다른 봇에서 막 옮겨 와도 뜬다', (await show(SHOWN)).includes('simst-start'), '');
  // 안 켠 봇
  world.chaIdx = 2; await sleep(1700); world.reads = 0;
  ck('안 켠 봇 — 글이 그대로고 채팅을 더 읽지 않는다', await show(SHOWN) === SHOWN && world.reads === 0, String(world.reads));
  // 긴 채팅의 유저 글 — 글마다 채팅을 읽으면 무겁다
  world.chaIdx = 1; world.chats.sim[0].message = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'char' : 'user', data: `글 ${i}` })); await sleep(1700); world.reads = 0;
  await Promise.all(Array.from({ length: 60 }, (_, i) => show(`글 ${i}`)));
  ck('긴 채팅의 글마다 채팅을 읽지 않는다', world.reads <= 1, String(world.reads));
  // 첫 메시지가 빈 카드 (v1.78.2) — 리수가 인사말을 안 그려 시작 화면이 설 자리가 없다. 배포한 라이트판이 그랬고, 플레이어에게는 아무 말도 없었다 (2027-01-01)
  const blank = (o) => ({ chaId: 'blank', name: '빈 봇', globalLore: world.chars[1].globalLore, triggerscript: [], ...o });
  world.chats.blank = [{ id: 'b0', message: [] }]; world.chars.push(blank({ firstMessage: '' })); world.chaIdx = world.chars.length - 1; await sleep(1900);
  ck('★ 첫 메시지가 비면 입력창 위에서 까닭과 푸는 법을 말한다', /첫 메시지/.test(world.strip || '') && /비어/.test(world.strip), String(world.strip));
  world.chars[world.chaIdx].firstMessage = '새로 적은 첫 글이다. 언덕 너머로 정제소가 보인다.';   // 캐릭터 설정에서 적었다 — 리수가 바로 그린다
  const typed = await show(world.chars[world.chaIdx].firstMessage); await sleep(60);
  ck('★ 첫 메시지를 적으면 새로고침 없이 시작 화면이 붙고 알림이 걷힌다', typed.includes('simst-start') && !/첫 메시지/.test(world.strip || ''), `${typed.slice(0, 60)} | ${world.strip}`);
  world.chats.blank[0].message.push({ role: 'user', data: '안녕' }, { role: 'char', data: '답' }); await show('안녕'); await sleep(600);
  world.chars[world.chaIdx].firstMessage = '또 고친 첫 글이다. 트럭이 흙길을 달린다.'; world.chats.blank.unshift({ id: 'b1', message: [] });
  ck('★ 하던 채팅에서 고치고 새 채팅을 열어도', (await show(world.chars[world.chaIdx].firstMessage)).includes('simst-start'), '');
  for (const g of ['{{none}}', '{{blank}}', '  ']) { world.chars[world.chaIdx] = blank({ chaId: 'blank' + J(g), firstMessage: g }); world.chats['blank' + J(g)] = [{ id: 'n' + J(g), message: [] }]; const at = world.chaIdx; world.chaIdx = 0; await sleep(1700); world.chaIdx = at; await sleep(1700); ck(`안 그려지는 첫 메시지도 빈 것이다: ${J(g)}`, /첫 메시지/.test(world.strip || ''), String(world.strip)); }
  world.chats[world.chars[world.chaIdx].chaId][0].message.push({ role: 'user', data: '시작' }); const at = world.chaIdx; world.chaIdx = 0; await sleep(1700); ck('심코어가 아닌 봇에는 알림이 없다', !/첫 메시지/.test(world.strip || ''), String(world.strip)); world.chaIdx = at; await sleep(1700);
  ck('이야기를 시작한 채팅에는 알림이 없다', !/첫 메시지/.test(world.strip || ''), String(world.strip));
  const quiet = clone(SCHEMA); delete quiet.statusUI.start; world.chars.push({ chaId: 'quiet', name: '안 켠 봇', firstMessage: '', triggerscript: [], globalLore: [{ comment: world.chars[1].globalLore[0].comment, content: J(quiet) }] }); world.chats.quiet = [{ id: 'q0', message: [] }]; world.chaIdx = world.chars.length - 1; await sleep(1700);
  ck('시작 화면을 안 쓰는 봇은 첫 메시지가 비어도 조용하다', !/첫 메시지/.test(world.strip || ''), String(world.strip));
  for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : '→ ' + x);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`);
  try { await global.__unload?.(); } catch { /* 정리만 */ }
  process.exit(bad ? 1 : 0);
})();
