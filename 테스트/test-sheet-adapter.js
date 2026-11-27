const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.27.0 동적 시트 — 어댑터 배선 (가짜 리수 위에서 실제로 굴린다, test-auxbleed의 boot()와 같은 결)
//  ① 끼우기 — beforeRequest가 마커를 이 채팅의 칸으로 바꾸고(model), 남의 요청에선 떼기만 한다 (작업 6)
//  ② 원본·명령 — 원본 네 곳, db는 전송 때만, 페르소나 사본, /시트 깃발, 리수 데이터 쓰기 0 핀 (작업 6)
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const J = (x) => JSON.stringify(x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SCHEMA = {
  simcore: '0.1', meta: { name: '시트 시험' },
  vars: [{ id: 'x', label: 'x', type: 'int', init: 1, min: 0, max: 9 }],
  actions: [{ id: 'away', label: '🎬 막간', mode: 'hold', offstage: true }],
  sheets: {},
};
const PERSONA = '레온은 변경 영지의 새 영주다. 젊고 서툴지만 사람을 버리지 않는다.\n⟦시트:레온⟧';

async function boot({ schema = SCHEMA, desc = '세라는 견습 기사다.\n⟦시트:세라⟧', chatLore = [] } = {}) {
  const LORE = src.match(/const SCHEMA_LORE_COMMENT = '([^']+)'/)?.[1];
  const world = {
    chaIdx: 0, chatIdx: 0,
    chars: [{
      chaId: 'c-sheet', name: '변경 영지', desc, triggerscript: [],
      globalLore: [
        { comment: LORE, content: JSON.stringify(schema) },
        { comment: '리비아', key: '리비아', content: '리비아는 상인이다. {{#if {{getvar::hard}}}}첩자다.{{/if}}\n⟦시트:리비아⟧' },
        { comment: '세라 보충', key: '세라', content: '세라의 검은 낡았다.\n⟦시트:세라⟧' },
      ],
    }],
    chats: { 'c-sheet:0': { id: 'ch0', localLore: chatLore, message: [{ role: 'char', data: '시작 ⟦simcore:0⟧' }, { role: 'user', data: '안녕' }] } },
  };
  const store = new Map();
  const dbCalls = [];
  let inBefore = false;
  global.Risuai = {
    getCharacter: async () => world.chars[world.chaIdx],
    setCharacter: async (c) => { world.chars[world.chaIdx] = c; },
    getCurrentCharacterIndex: async () => world.chaIdx,
    getCurrentChatIndex: async () => world.chatIdx,
    getChatFromIndex: async () => world.chats['c-sheet:' + world.chatIdx],
    setChatToIndex: async (_a, _b, c) => { world.chats['c-sheet:' + world.chatIdx] = c; },
    getDatabase: async (keys) => { dbCalls.push({ keys, inBefore }); return { personas: [{ id: 'p1', name: '레온', personaPrompt: PERSONA }], selectedPersona: 0 }; },
    registerButton: async () => {}, unregisterUIPart: async () => {}, registerSetting: async () => {},
    addRisuReplacer: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    addRisuScriptHandler: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    showContainer: async () => {}, alert: async () => {},
    getArgument: async () => 'off',
    onUnload: async (fn) => { global.__unload = fn; },
    runLLMModel: async () => ({ type: 'fail', result: '' }),
    pluginStorage: {
      getItem: async (k) => (store.has(k) ? store.get(k) : null),
      setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); },
      keys: async () => [...store.keys()],
    },
  };
  const el = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    children: [], appendChild() {}, append() {}, remove() {}, setAttribute() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [] }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });
  global.document = { createElement: el, getElementById: () => null, body: el(),
    querySelector: () => null, querySelectorAll: () => [], head: el(), addEventListener() {} };
  global.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  global.__hooks = {};
  (0, eval)(src);
  await sleep(150);
  const hooks = global.__hooks;
  const before = async (msgs, type) => { inBefore = true; try { return await hooks.beforeRequest(msgs, type); } finally { inBefore = false; } };
  const snap = (phase, i) => { const k = [...store.keys()].find((x) => x.endsWith(`:${phase}:${i}`) && x.startsWith('sim:c-sheet:')); return k ? JSON.parse(store.get(k)) : null; };
  return { world, store, dbCalls, hooks, before, snap, drain: globalThis.__simcoreSheet };
}

const PROMPT = () => [
  { role: 'system', content: '세라는 견습 기사다.\n⟦시트:세라⟧' },
  { role: 'system', content: '리비아는 상인이다.\n⟦시트:리비아⟧' },
  { role: 'system', content: PERSONA },
  { role: 'user', content: '안녕' },
];

(async () => {
  try {
  // ═══════════════ ① 끼우기 ═══════════════
  {
    const b = await boot();
    ck('배수구 __simcoreSheet가 있다', !!b.drain && typeof b.drain.collectSheetSources === 'function', Object.keys(b.drain || {}).join(','));
    // 칸은 패널 손 고치기와 같은 길(배수구 setSlotNow = sheetSetSlot)로 미리 넣는다 — 첫 전송 전이라 boot 슬롯에 저장된다
    ck('배수구 setSlotNow가 있다', typeof b.drain.setSlotNow === 'function', '');
    await b.drain.setSlotNow('세라', '관계', '경계 → 빚을 졌다고 여김');
    const out = await b.before(PROMPT(), 'model');
    const sys = out.filter((m) => m.role === 'system').map((m) => m.content);
    ck('★ model 진짜 턴 — 칸이 든 시트는 머리말 + 줄로', sys[0] === '세라는 견습 기사다.\n[지금 달라진 점 — 원본과 다르면 이쪽이 맞다]\n- 관계: 경계 → 빚을 졌다고 여김', J(sys[0]));
    ck('★ 칸이 빈 시트는 마커 줄째 사라진다', sys[1] === '리비아는 상인이다.', J(sys[1]));
    ck('★ 어느 메시지에도 생 마커가 없다', !out.some((m) => /⟦시트:/.test(String(m.content))), '');
    const send = b.snap('send', 1);
    ck('★ 본 시트가 send:1에 (세라·리비아·레온)', send && send.sheets && ['세라', '리비아', '레온'].every((id) => send.sheets.seen[id] === send.meta.turn), J(send && send.sheets && send.sheets.seen));
    for (const type of ['translate', 'memory', 'submodel', 'otherAx']) {
      const o = await b.before(PROMPT(), type);
      ck(`★ '${type}' — 마커는 떼고 칸 글은 없다`, !o.some((m) => /⟦시트:|지금 달라진 점/.test(String(m.content))), J(o.map((m) => m.content)));
    }
    // 진짜 턴이 아닌 model (마지막 메시지가 char)
    b.world.chats['c-sheet:0'].message.push({ role: 'char', data: '응답 ⟦simcore:2⟧' });
    const nt = await b.before(PROMPT(), 'model');
    ck('★ 진짜 턴이 아닌 model 요청도 current의 칸으로 바뀐다', String(nt[0].content).includes('- 관계: 경계 → 빚을 졌다고 여김') && !nt.some((m) => /⟦시트:/.test(String(m.content))), J(nt[0].content));
    if (global.__unload) global.__unload();
  }
  {
    // 막간 — 페르소나가 통째로 빠지고 마커가 안 남는다
    const b = await boot();
    await b.drain.armNow('away');
    const out = await b.before(PROMPT(), 'model');
    ck('★ 막간 턴 — 페르소나 원문이 빠지고 그 마커도 안 남는다', !out.some((m) => String(m.content).includes('레온은 변경 영지의 새 영주다')) && !out.some((m) => /⟦시트:/.test(String(m.content))), J(out.map((m) => m.content)));
    if (global.__unload) global.__unload();
  }
  {
    // 시트 없는 봇 — 마커가 없으면 프롬프트가 종전과 같다
    const NS = { ...SCHEMA }; delete NS.sheets;
    const b = await boot({ schema: NS, desc: '세라는 견습 기사다.' });
    const msgs = [{ role: 'system', content: '세라는 견습 기사다.' }, { role: 'user', content: '안녕' }];
    const out = await b.before(JSON.parse(J(msgs)), 'model');
    ck('★ 시트 없는 봇 — 시스템 칸 글이 그대로', out[0].content === '세라는 견습 기사다.', J(out[0]));
    ck('시트 없는 봇 — db를 부르지 않는다', b.dbCalls.length === 0, J(b.dbCalls));
    if (global.__unload) global.__unload();
  }

  // ═══════════════ ② 원본·명령 ═══════════════
  {
    const b = await boot({ chatLore: [{ comment: '이 채팅 메모', content: '노엘은 떠돌이다.\n⟦시트:노엘⟧' }] });
    const char = await Risuai.getCharacter();
    const chat = await Risuai.getChatFromIndex(0, 0);
    const srcs = b.drain.collectSheetSources(char, chat, { id: 'p1', name: '레온', text: PERSONA });
    ck('★ 원본 네 곳 — 카드 설명·카드 로어북·채팅 로어북·페르소나', srcs['세라']?.some((x) => x.where === 'desc') && srcs['리비아']?.[0]?.where === 'lore'
      && srcs['노엘']?.[0]?.where === 'chatlore' && srcs['레온']?.[0]?.where === 'persona', J(Object.fromEntries(Object.entries(srcs).map(([k, v]) => [k, v.map((x) => x.where)]))));
    ck('★ 같은 이름 둘(설명 + 로어북 "세라 보충")은 부분 둘', srcs['세라']?.length === 2, J(srcs['세라']));
    ck('⚙simcore 항목은 원본이 아니다', !Object.values(srcs).flat().some((x) => /⚙simcore/.test(x.label)), '');
    ck('★ 원본 모으기만으로는 db를 안 부른다', b.dbCalls.length === 0, J(b.dbCalls));
    await b.before(PROMPT(), 'model');
    ck('★ getDatabase는 beforeRequest 안에서만', b.dbCalls.length >= 1 && b.dbCalls.every((c) => c.inBefore), J(b.dbCalls));
    const nBefore = b.dbCalls.length;
    const copy = await b.drain.sheetPersonaCopy();
    ck('★ 사본은 db 없이 — 전송 때 읽은 페르소나', copy && copy.name === '레온' && copy.text === PERSONA && b.dbCalls.length === nBefore, J(copy));
    b.drain.forgetPersonaMem();
    const copy2 = await b.drain.sheetPersonaCopy();
    ck('★ 사본이 저장소에 남아 메모리를 비워도 읽힌다', copy2 && copy2.text === PERSONA && b.dbCalls.length === nBefore, J(copy2));
    if (global.__unload) global.__unload();
  }
  {
    // /시트 → pre 스냅샷 큐 → (응답 단계가 due — 엔진 테스트가 본다)
    const b = await boot();
    const txt = await b.hooks.input('말을 건다\n/시트 세라\n/액션 막간');
    ck('/시트 줄이 시스템 안내로', String(txt).includes('(시스템: 시트 갱신 — 이번 응답 뒤)'), J(txt));
    b.world.chats['c-sheet:0'].message.push({ role: 'user', data: '말을 건다' });
    await b.before(PROMPT(), 'model');
    const pre = b.snap('pre', 2) || b.snap('pre', 1);
    const q = pre?.meta?.sheetQueue;
    ck('★ /시트가 pre 스냅샷 큐에 (/액션과 한 글에 써도)', Array.isArray(q) && q.some((x) => J(x.ids) === J(['세라']) && x.why === '명령'), J(pre && pre.meta));
    if (global.__unload) global.__unload();
  }
  {
    // 리수 데이터 쓰기 0 — 시트 구간 소스 핀
    const a = src.indexOf('// ── 동적 시트 (v1.27.0) 시작 ──'), z = src.indexOf('// ── 동적 시트 끝 ──');
    const seg = a > 0 && z > a ? src.slice(a, z) : '';
    ck('★ 시트 구간 추출', seg.length > 1500, String(seg.length));
    const bad = ['setCharacter', 'setDatabase', 'setChatToIndex', 'globalLore =', 'localLore =', '.desc =', 'personas ='].filter((w) => seg.includes(w));
    ck('★ 시트 구간에 리수 쓰기 API·대입이 없다', bad.length === 0, bad.join(', '));
    const dbUse = (seg.match(/getDatabase\(/g) || []).length;
    ck('★ 시트 구간의 getDatabase는 readSheetPersona 한 곳뿐', dbUse === 1, String(dbUse));
  }

  } catch (e) { ck('예외 없이 끝까지 돈다', false, e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)); }

  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
})();
