const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.27.0 동적 시트 — 어댑터 배선 (가짜 리수 위에서 실제로 굴린다, test-auxbleed의 boot()와 같은 결)
//  ① 끼우기 — beforeRequest가 마커를 이 채팅의 칸으로 바꾸고(model), 남의 요청에선 떼기만 한다 (작업 6)
//  ② 원본·명령 — 원본 네 곳, db는 전송 때만, 페르소나 사본, /시트 깃발, 리수 데이터 쓰기 0 핀 (작업 6)
//  ④ 패널 시트 카드 — 칸·갱신·버튼·상태줄·이스케이프·사본 없는 페르소나 시트·버튼 CSS (작업 8)
//  ③ 뒤에서 갱신 — 응답을 안 붙잡음, 다음 전송이 기다림, 늦음·리롤·전환 버림, 실패·차단·aux off·원본 없음·정제·비밀 (작업 7)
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

async function boot({ schema = SCHEMA, desc = '세라는 견습 기사다.\n⟦시트:세라⟧', chatLore = [], llm = null, argMode = 'off' } = {}) {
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
    persona: { id: 'p1', name: '레온', personaPrompt: PERSONA },   // 고른 페르소나 (테스트가 바꾼다)
  };
  const store = new Map();
  const dbCalls = [];
  world.llm = llm || { result: '', delay: 0 };
  world.llmCalls = [];
  let inBefore = false;
  global.Risuai = {
    getCharacter: async () => world.chars[world.chaIdx],
    setCharacter: async (c) => { world.chars[world.chaIdx] = c; },
    getCurrentCharacterIndex: async () => world.chaIdx,
    getCurrentChatIndex: async () => world.chatIdx,
    getChatFromIndex: async () => world.chats['c-sheet:' + world.chatIdx],
    setChatToIndex: async (_a, _b, c) => { world.chats['c-sheet:' + world.chatIdx] = c; },
    getDatabase: async (keys) => { dbCalls.push({ keys, inBefore }); return world.db || { personas: [world.persona], selectedPersona: 0 }; },   // world.db — 페르소나 여럿·전역 선택을 테스트가 정할 때
    registerButton: async () => {}, unregisterUIPart: async () => {}, registerSetting: async () => {},
    addRisuReplacer: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    addRisuScriptHandler: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    showContainer: async () => {}, alert: async () => {},
    getArgument: async (k) => (k === 'aux_model_mode' ? argMode : 'off'),
    onUnload: async (fn) => { global.__unload = fn; },
    runLLMModel: async ({ messages }) => {
      world.llmCalls.push(messages);
      await sleep((typeof world.llm.delay === 'function' ? world.llm.delay(messages) : world.llm.delay) || 0);   // 호출마다 다른 지연 (함수면)
      return { type: world.llm.type || 'success', result: world.llm.result };
    },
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
  const snap = (phase, i, chatId = 'ch0') => { const raw = store.get(`sim:c-sheet:${chatId}:${phase}:${i}`); return raw ? JSON.parse(raw) : null; };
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
    // 최종 검토 중요 5 — 물려받은 이름(toString)인 시트도 원본 모으기가 안 죽는다 (beforeRequest 안에서 던지면 그 턴 정산이 통째로 빠진다)
    let tsOk = false;
    try {
      const s2 = b.drain.collectSheetSources({ desc: '이름이 이상한 시트\n⟦시트:toString⟧', globalLore: [] }, { localLore: [] }, null);
      tsOk = Array.isArray(s2.toString) && s2.toString.length === 1 && s2.toString[0].where === 'desc';
    } catch { tsOk = false; }
    ck('★ 이름이 toString인 시트도 원본 모으기가 안 죽는다', tsOk, '');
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

  // ═══════════════ ③ 뒤에서 갱신 (작업 7) ═══════════════
  // 한 턴: 입력 훅 → 유저 글 → beforeRequest → output 훅(비스트리밍 인라인) → char 글. 처음 채팅은 [char 0, user 1]이라 첫 턴의 응답이 out:3
  const turn = async (b, userText, replyText, prompt = PROMPT()) => {
    const inText = await b.hooks.input(userText);
    b.world.chats['c-sheet:' + b.world.chatIdx].message.push({ role: 'user', data: typeof inText === 'string' ? inText : userText });
    await b.before(prompt, 'model');
    const out = await b.hooks.output(replyText);
    b.world.chats['c-sheet:' + b.world.chatIdx].message.push({ role: 'char', data: out });
    return out;
  };
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"경계 → 빚을 졌다고 여김"}}}', delay: 80 } });
    const out = await turn(b, '말을 건다\n/시트 세라', '세라가 고개를 끄덕였다.');
    ck('★ 응답이 먼저 확정된다 — 갱신은 뒤에서 도는 중', /⟦simcore:3⟧/.test(out) && b.drain.status().state === 'running', J(b.drain.status()));
    await b.drain.armNow('away');   // 그사이 패널 조작(무장) — out:3에 저장된다
    const ok = await b.drain.waitSheetRun(2000);
    const o3 = b.snap('out', 3);
    ck('★ 갱신 뒤 칸이 out:3에, due는 지워진다', ok && o3?.sheets?.slots?.세라?.관계 === '경계 → 빚을 졌다고 여김' && !o3.meta.sheetDue, J(o3 && { s: o3.sheets.slots, d: o3.meta.sheetDue }));
    ck('★ 그사이 바뀐 무장은 그대로 남는다', o3?.meta?.armed?.away === true, J(o3 && o3.meta.armed));
    const cur = await b.drain.current();
    ck('current에도 칸', cur?.sheets?.slots?.세라?.관계 === '경계 → 빚을 졌다고 여김', J(cur && cur.sheets));
    const sent = J(b.world.llmCalls);
    ck('보조 호출 1번 — 원본 두 부분(설명 + 로어북 "세라 보충")과 대화가 실린다', b.world.llmCalls.length === 1 && sent.includes('세라는 견습 기사다') && sent.includes('세라의 검은 낡았다')
      && sent.includes('세라가 고개를 끄덕였다'), String(b.world.llmCalls.length));
    ck('★ 갱신은 db를 안 부른다 (getDatabase는 전송 때만)', b.dbCalls.every((c) => c.inBefore), J(b.dbCalls));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"새 칸"}}}', delay: 150 } });
    await turn(b, '/시트 세라', '응답 하나');
    b.world.chats['c-sheet:0'].message.push({ role: 'user', data: '다음' });
    const t0 = Date.now();
    const out = await b.before(PROMPT(), 'model');
    ck('★ 다음 전송이 진행 중인 갱신을 기다려 새 칸으로 나간다', String(out[0].content).includes('- 관계: 새 칸') && Date.now() - t0 >= 50, J(out[0].content));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"늦은 칸"}}}', delay: 300 } });
    b.drain.setWaitMs(40);
    await turn(b, '/시트 세라', '응답 하나');
    b.world.chats['c-sheet:0'].message.push({ role: 'user', data: '다음' });
    const out = await b.before(PROMPT(), 'model');
    ck('★ 상한을 넘기면 옛 칸으로 나간다', !String(out[0].content).includes('늦은 칸'), J(out[0].content));
    await sleep(400);
    const cur = await b.drain.current();
    ck('★ 늦은 결과는 버린다 — out:3·current에 안 들어가고 상태는 late', !J(b.snap('out', 3)?.sheets).includes('늦은 칸') && !J(cur && cur.sheets).includes('늦은 칸') && b.drain.status().state === 'late', J(b.drain.status()));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"첫 응답 기준"}}}', delay: 120 } });
    await turn(b, '/시트 세라', '첫 응답');
    b.world.chats['c-sheet:0'].message.pop();               // 리롤 — 리수가 마지막 char 글을 지우고 같은 자리에서 다시 만든다
    b.world.llm.result = '{"sheets":{"세라":{"관계":"다시 쓴 응답 기준"}}}';
    await b.before(PROMPT(), 'model');
    const out = await b.hooks.output('다시 쓴 응답');
    b.world.chats['c-sheet:0'].message.push({ role: 'char', data: out });
    await b.drain.waitSheetRun(2000);
    const o3 = b.snap('out', 3);
    ck('★ 리롤 — 칸은 새 응답의 갱신 결과 (첫 응답 기준이 안 남는다, 검토 초점 1)', o3?.sheets?.slots?.세라?.관계 === '다시 쓴 응답 기준', J(o3 && o3.sheets.slots));
    ck('리롤 — 보조 호출은 응답마다 한 번 (2번)', b.world.llmCalls.length === 2, String(b.world.llmCalls.length));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"다른 채팅에 갈 뻔한 칸"}}}', delay: 150 } });
    await turn(b, '/시트 세라', '응답');
    b.world.chats['c-sheet:1'] = { id: 'ch1', localLore: [], message: [{ role: 'char', data: '다른 채팅' }] };
    b.world.chatIdx = 1;
    await b.drain.current();   // 새 채팅의 세션으로
    await sleep(300);
    ck('★ 채팅 전환 뒤 도착한 결과는 버린다', b.drain.status().state === 'late' && !J(b.snap('out', 3, 'ch0')?.sheets).includes('갈 뻔한'), J(b.drain.status()));
    if (global.__unload) global.__unload();
  }
  // ── 최종 검토 중요 2 — 기다림은 그 갱신이 실릴 전송만 (리롤·턴 아닌 요청·다른 채팅·삭제 뒤 입력은 안 기다린다) ──
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"첫 응답 기준"}}}', delay: 300 } });
    await turn(b, '/시트 세라', '첫 응답');
    b.world.chats['c-sheet:0'].message.pop();               // 리롤
    const t0 = Date.now();
    await b.before(PROMPT(), 'model');
    const dt = Date.now() - t0;
    ck('★ 리롤 — 덮일 옛 갱신을 안 기다리고 바로 나간다', dt < 200, `${dt}ms`);
    await sleep(400);                                         // 옛 갱신이 새 응답보다 먼저 끝난다
    const cur = await b.drain.current();
    ck('★ 리롤 중에 끝난 옛 결과는 안 얹는다 — out:3·current 그대로, 상태 late', !J(b.snap('out', 3)?.sheets).includes('첫 응답 기준') && !J(cur && cur.sheets).includes('첫 응답 기준')
      && b.drain.status().state === 'late', J({ st: b.drain.status(), o3: b.snap('out', 3)?.sheets }));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"제때 온 칸"}}}', delay: 300 } });
    b.drain.setWaitMs(100);
    await turn(b, '/시트 세라', '응답 하나');                // 마지막 메시지가 char
    const t0 = Date.now();
    await b.before(PROMPT(), 'model');                       // 이어쓰기·루아 LLM()·요청 미리보기 — 턴이 아니다
    const dt = Date.now() - t0;
    ck('★ 턴이 아닌 model 요청은 갱신을 안 기다린다', dt < 80, `${dt}ms`);
    await b.drain.waitSheetRun(2000);
    ck('★ 그 요청이 갱신을 늦음으로 찍지 않는다 — 결과가 out:3에', b.snap('out', 3)?.sheets?.slots?.세라?.관계 === '제때 온 칸' && b.drain.status().state === 'done', J(b.drain.status()));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"이 채팅 칸"}}}', delay: 300 } });
    await turn(b, '/시트 세라', '응답');
    b.world.chats['c-sheet:1'] = { id: 'ch1', localLore: [], message: [{ role: 'char', data: '다른 채팅' }, { role: 'user', data: '안녕' }] };
    b.world.chatIdx = 1;
    const t0 = Date.now();
    await b.before(PROMPT(), 'model');
    const dt = Date.now() - t0;
    ck('★ 다른 채팅의 전송은 이 채팅의 갱신을 안 기다린다', dt < 200, `${dt}ms`);
    if (global.__unload) global.__unload();
  }
  {
    // 계획 작업 7 "메시지 삭제 뒤 도착한 결과는 버린다" — 응답을 지우고 새 글을 쓰면 그 자리는 새 응답이 덮는다
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"지운 응답 기준"}}}', delay: 300 } });
    await turn(b, '/시트 세라', '지울 응답');
    b.world.chats['c-sheet:0'].message.pop();              // 유저가 응답을 지운다
    const t0 = Date.now();
    await b.hooks.input('다시 말한다\n/시트 세라');
    const dt = Date.now() - t0;
    ck('★ 응답을 지우고 쓴 입력은 지운 응답의 갱신을 안 기다린다', dt < 200, `${dt}ms`);
    await sleep(400);
    const cur = await b.drain.current();
    ck('★ 삭제 뒤 도착한 결과는 버린다 — current·out:3에 안 들어간다', !J(cur && cur.sheets).includes('지운 응답 기준') && !J(b.snap('out', 3)?.sheets).includes('지운 응답 기준')
      && b.drain.status().state === 'late', J(b.drain.status()));
    if (global.__unload) global.__unload();
  }
  {
    // 기다릴 자리는 그대로 기다린다 — 같은 채팅, 응답 뒤 새 입력
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"입력 전에 온 칸"}}}', delay: 150 } });
    await turn(b, '/시트 세라', '응답');
    const t0 = Date.now();
    await b.hooks.input('다음 말\n/시트 세라');
    ck('같은 채팅의 새 입력은 진행 중인 갱신을 기다린다', Date.now() - t0 >= 100 && b.snap('out', 3)?.sheets?.slots?.세라?.관계 === '입력 전에 온 칸', String(Date.now() - t0));
    if (global.__unload) global.__unload();
  }
  {
    // 최종 검토 사소 6 → 발견 — 적용 직전 out을 읽는 사이 채팅이 바뀌면 다른 채팅 저장소에 쓰지 않는다
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"A 채팅 칸"}}}', delay: 50 } });
    await turn(b, '/시트 세라', '응답');
    b.world.chats['c-sheet:1'] = { id: 'ch1', localLore: [], message: [{ role: 'char', data: '다른' }, { role: 'user', data: '채팅' }, { role: 'user', data: '이다' }, { role: 'char', data: '응' }] };
    const get0 = Risuai.pluginStorage.getItem;
    let switched = false;
    Risuai.pluginStorage.getItem = async (k) => {
      const v = await get0(k);
      if (!switched && b.world.llmCalls.length === 1 && k === 'sim:c-sheet:ch0:out:3') {
        switched = true;
        b.world.chatIdx = 1;
        await b.drain.current();                            // 세션이 새 채팅으로 (그 채팅의 마지막 char 자리도 3)
      }
      return v;
    };
    await sleep(300);
    Risuai.pluginStorage.getItem = get0;
    ck('★ 적용 직전 읽기 사이에 채팅이 바뀌면 — 새 채팅 저장소에 옛 채팅 상태를 안 쓴다', switched && b.snap('out', 3, 'ch1') === null, J({ switched, o: b.snap('out', 3, 'ch1') && b.snap('out', 3, 'ch1').sheets }));
    ck('그 결과는 버린다 (상태 late)', b.drain.status().state === 'late', J(b.drain.status()));
    if (global.__unload) global.__unload();
  }
  {
    // 계획 작업 8 "⚠ 마커 못 봄" — 원본은 있는데 이 채팅의 프롬프트에 한 번도 안 실린 시트를 갱신하면 알려 준다
    const b = await boot({ chatLore: [{ comment: '노엘', key: '노엘', content: '노엘은 사냥꾼이다.\n⟦시트:노엘⟧' }], llm: { result: '{"sheets":{"노엘":{"관계":"동행"}}}', delay: 0 } });
    await turn(b, '/시트 노엘', '응답');
    await b.drain.waitSheetRun(1000);
    const st = b.drain.status();
    ck('★ 프롬프트에 안 실린 시트 갱신 — 상태에 unseen', st.state === 'done' && J(st.unseen) === J(['노엘']), J(st));
    const h = b.drain.sheetPanelHtml({ state: await b.drain.current(), sources: {}, status: st });
    ck('★ 패널 상태줄 — 마커를 못 본 시트 안내', h.includes('마커를 못 본 시트: 노엘'), h.slice(0, 400));
    if (global.__unload) global.__unload();
  }

  // ── 사소함 수정 (유저 지시 2026-11-28) — 묶음마다 따로 막는다(없는 함수를 부르다 던져도 나머지는 돈다) ──
  const safe = async (label, fn) => {
    try { await fn(); } catch (e) { ck(`${label} — 예외 없이 돈다`, false, e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : String(e)); }
    finally { if (global.__unload) global.__unload(); }
  };
  await safe('사소 1 재시도', async () => {
    const b = await boot();
    const once = await b.before(PROMPT(), 'model');
    await b.before(once, 'model');                           // 리수 재시도 — 이미 바꾼 그 배열로 replacer가 다시 돈다
    const send = b.snap('send', 1);
    ck('★ 리수 재시도 — 그 턴의 본 시트(세라·리비아·레온)가 send:1에 그대로', send && ['세라', '리비아', '레온'].every((id) => send.sheets.seen[id] === send.meta.turn), J(send && send.sheets && send.sheets.seen));
  });
  await safe('사소 2 빈 메시지', async () => {
    const b = await boot();
    const out = await b.before([{ role: 'system', content: '' }, { role: 'system', content: '⟦시트:리비아⟧' }, { role: 'user', content: '안녕' }], 'model');
    ck('★ 원래 빈 메시지는 남기고, 마커만 있다 비워진 메시지만 뺀다', out.filter((m) => m && m.content === '').length === 1 && !out.some((m) => /⟦시트:/.test(String(m && m.content))), J(out.map((m) => String(m.content).slice(0, 16))));
    const out2 = await b.before([{ role: 'system', content: '' }, { role: 'system', content: '⟦시트:리비아⟧' }], 'emotion');
    ck('남의 요청도 — 원래 빈 메시지는 남는다', out2.length === 1 && out2[0].content === '', J(out2));
  });
  await safe('사소 3 원본 상한', async () => {
    const b = await boot({ desc: '세계관 앞글. '.repeat(1200) + '\n세라는 견습 기사다.\n⟦시트:세라⟧', llm: { result: '{"sheets":{}}', delay: 0 } });
    await turn(b, '/시트 세라', '응답');
    await b.drain.waitSheetRun(1000);
    const sent = J(b.world.llmCalls);
    const n = (sent.match(/세계관 앞글/g) || []).length;
    ck('★ 긴 카드 설명 — 갱신 프롬프트엔 마커 쪽 6000자까지만 (먼 앞글은 안 간다)', b.world.llmCalls.length === 1 && sent.includes('세라는 견습 기사다') && n > 0 && n < 1000, `앞글 ${n}번`);
  });
  await safe('사소 5 상태줄·출력 상한', async () => {
    const slow = (msgs) => (J(msgs).includes('캐릭터 시트 관리자') ? 200 : (J(msgs).includes('느린 A') ? 150 : 0));
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"x"}}}', delay: slow } });
    ck('배수구 callAux·auxStatus·auxCapNow', typeof b.drain.callAux === 'function' && typeof b.drain.auxStatus === 'function' && typeof b.drain.auxCapNow === 'function', Object.keys(b.drain).join(','));
    await turn(b, '/시트 세라', '응답');                       // 시트 갱신이 뒤에서 돈다 (200ms)
    for (let i = 0; i < 60 && !J(b.world.llmCalls).includes('캐릭터 시트 관리자'); i++) await sleep(5);
    await b.drain.callAux('매 턴 보조', 100);                   // 그사이 매 턴 보조 호출이 끝난다
    const mid = b.drain.auxStatus().status;
    await b.drain.waitSheetRun(2000);
    ck('★ 시트 갱신은 [보조 모델] 상태줄을 안 건드린다 — 그사이 끝난 매 턴 호출의 줄이 남는다', /성공/.test(mid) && b.drain.auxStatus().status === mid, J({ mid, now: b.drain.auxStatus().status }));
    const pA = b.drain.callAux('느린 A', 100);
    await sleep(20);
    await b.drain.callAux('빠른 B', 100);
    const capAfterB = b.drain.auxCapNow();
    await pA;
    ck('★ 겹친 보조 호출 — 먼저 끝난 쪽이 남은 호출의 출력 상한을 안 지운다', capAfterB != null && b.drain.auxCapNow() == null, String(capAfterB));
  });
  await safe('사소 7 응답 없는 보조', async () => {
    const b = await boot({ llm: { result: '{"sheets":{}}', delay: 400 } });
    ck('배수구 setCallMs·running', typeof b.drain.setCallMs === 'function' && typeof b.drain.running === 'function', '');
    b.drain.setCallMs(100);
    await turn(b, '/시트 세라', '응답');
    await sleep(250);
    const st = b.drain.status();
    ck('★ 보조가 상한 안에 답하지 않으면 실패로 풀린다 — 칸 그대로, 다시 누를 수 있다', st.state === 'fail' && /응답하지 않/.test(st.msg) && b.drain.running() === false, J(st));
    const r = await b.drain.sheetRunNow('세라');
    ck('풀린 뒤 [지금 갱신]이 다시 받는다', r && r.why !== 'busy', J(r));
    const hs = b.drain.sheetPanelHtml({ state: await b.drain.current(), sources: { 세라: [{ where: 'desc', label: '카드 설명' }] }, status: { state: 'running', msg: '갱신 중…' }, busy: 'sheet' });
    ck('★ 시트 갱신 중의 잠금 안내는 "턴이 진행 중"이 아니다', !hs.includes('턴이 진행 중') && hs.includes('시트 갱신이 끝나면'), hs.slice(0, 200));
  });
  await safe('사소 8 채팅별 상태줄', async () => {
    const b = await boot({ llm: { result: '{"sheets":{"세라":{"관계":"ch0의 칸"}}}', delay: 0 } });
    await turn(b, '/시트 세라', '응답');
    await b.drain.waitSheetRun(1000);
    const SRC = { 세라: [{ where: 'desc', label: '카드 설명' }] };
    const h0 = b.drain.sheetPanelHtml({ state: await b.drain.current(), sources: SRC });
    ck('같은 채팅 — 갱신 상태줄과 이전 → 이후가 뜬다', h0.includes('갱신했어요') && h0.includes('ch0의 칸'), h0.slice(0, 200));
    b.world.chats['c-sheet:1'] = { id: 'ch1', localLore: [], message: [{ role: 'char', data: '다른 채팅' }] };
    b.world.chatIdx = 1;
    const h1 = b.drain.sheetPanelHtml({ state: await b.drain.current(), sources: SRC });
    ck('★ 다른 채팅의 패널엔 그 갱신의 상태줄·이전 → 이후가 안 뜬다', !h1.includes('ch0의 칸') && !h1.includes('갱신했어요'), h1.slice(0, 300));
  });
  await safe('사소 9 주인공 이름', async () => {
    const b = await boot({ llm: { result: '{"sheets":{}}', delay: 0 } });
    await turn(b, '/시트 세라', '응답', [{ role: 'system', content: '세라는 견습 기사다.\n⟦시트:세라⟧' }, { role: 'user', content: '안녕' }]);
    await b.drain.waitSheetRun(1000);
    const sent = J(b.world.llmCalls);
    ck('★ 페르소나 시트가 없는 봇 — "주인공(유저) = 주인공"이 아니라 대화에서 찾으라고', b.world.llmCalls.length === 1 && !sent.includes('주인공(유저) = 주인공') && sent.includes('이름은 대화에서'), sent.slice(0, 200));
  });
  await safe('사소 10·13 원본 없는 마커', async () => {
    const b = await boot();
    const P = () => [{ role: 'system', content: '모듈 시트\n⟦시트:모듈인물⟧' }, { role: 'user', content: '안녕' }];
    await b.before(P(), 'model');
    b.world.chats['c-sheet:0'].message.push({ role: 'char', data: '응답 ⟦simcore:2⟧' }, { role: 'user', data: '다음' });
    await b.before(P(), 'model');
    ck('★ 어디서도 원본을 못 찾는 마커(모듈 로어북) — db는 처음 한 번만', b.dbCalls.length === 1, String(b.dbCalls.length));
    const h = b.drain.sheetPanelHtml({ state: await b.drain.current(), sources: {} });
    ck('★ 그 시트의 패널 안내 — 어디에도 없다 + 모듈 로어북 안내', h.includes('모듈 로어북') && h.includes('어디에도'), h.slice(0, 300));
    const hg = b.drain.sheetPanelHtml({ state: { sheets: { slots: {}, seen: { 유령2: 0 } } }, sources: {} });
    ck('★ 아직 안 찾아본 시트 — 페르소나("한 번 보낸 뒤에")와 모듈 로어북 둘 다 안내', hg.includes('한 번 보낸 뒤에') && hg.includes('모듈 로어북'), hg.slice(0, 300));
  });
  await safe('사소 11 페르소나 바꾸기', async () => {
    const b = await boot();
    await b.before(PROMPT(), 'model');                         // 레온(페르소나 시트) 사본이 생긴다
    ck('사본이 생긴다', !!(await b.drain.sheetPersonaCopy()) && [...b.store.keys()].some((k) => k.startsWith('sim:sheetsrc:')), '');
    b.world.persona = { id: 'p2', name: '미나', personaPrompt: '미나는 여행자다.' };   // 마커 없는 페르소나로 바꿈
    b.world.chats['c-sheet:0'].message.push({ role: 'char', data: '응답 ⟦simcore:2⟧' }, { role: 'user', data: '다음' });
    await b.before(PROMPT().filter((m) => m.content !== PERSONA), 'model');
    const copy = await b.drain.sheetPersonaCopy();
    const srcs = b.drain.collectSheetSources(await Risuai.getCharacter(), b.world.chats['c-sheet:0'], copy);
    ck('★ 페르소나를 바꾼 뒤 — 옛 페르소나의 시트(레온)가 원본 목록에 안 남는다', !srcs['레온'] && copy && copy.name === '미나', J({ ids: Object.keys(srcs), copy: copy && copy.name }));
    ck('★ 마커 없는 페르소나는 사본 열쇠를 지운다', ![...b.store.keys()].some((k) => k.startsWith('sim:sheetsrc:')), J([...b.store.keys()].filter((k) => k.includes('sheetsrc'))));
    const n = b.dbCalls.length;
    b.world.chats['c-sheet:0'].message.push({ role: 'char', data: '응답 ⟦simcore:4⟧' }, { role: 'user', data: '또' });
    await b.before(PROMPT().filter((m) => m.content !== PERSONA), 'model');
    ck('그 뒤엔 db를 다시 안 읽는다 (바뀐 페르소나엔 시트가 없다)', b.dbCalls.length === n, `${n} → ${b.dbCalls.length}`);
  });
  await safe('채팅에 묶은 페르소나 (나루토봇 실기 2026-11-28)', async () => {
    // 리수는 채팅에 묶인 페르소나(bindedPersona)를 프롬프트에 쓴다 — 캐릭터 전용 목록 먼저, 다음 전역 목록, 없으면 전역 선택 (personaScopes.getEffectivePersona)
    const GIGA = '기가차드는 센쥬 일족의 젊은 닌자다. 몸으로 부딪쳐 배운다.\n⟦시트:기가차드⟧';
    const TEACHER = { id: 'g0', name: '선생', personaPrompt: '선생은 학원의 교사다.' };
    const P = () => [{ role: 'system', content: GIGA }, { role: 'user', content: '안녕' }];
    const b = await boot({ llm: { result: '{"sheets":{"기가차드":{"몸":"통나무 훈련으로 팔이 뻐근하다"}}}', delay: 0 } });
    b.world.db = { personas: [TEACHER, { id: 'g1', name: '센쥬 기가차드', personaPrompt: GIGA }], selectedPersona: 0 };
    b.world.chats['c-sheet:0'].bindedPersona = 'g1';
    await turn(b, '/시트 기가차드', '기가차드가 통나무를 들어 올렸다.', P());
    const copy = await b.drain.sheetPersonaCopy();
    ck('★ 채팅에 묶은 페르소나를 읽는다 — 전역 선택(선생)이 아니라', !!copy && copy.name === '센쥬 기가차드' && copy.text.includes('⟦시트:기가차드⟧'), J(copy));
    const srcs = b.drain.collectSheetSources(await Risuai.getCharacter(), b.world.chats['c-sheet:0'], copy);
    ck('★ 그 시트의 원본 = 페르소나', srcs['기가차드']?.[0]?.where === 'persona', J(Object.keys(srcs)));
    await b.drain.waitSheetRun(1000);
    const sent = J(b.world.llmCalls);
    ck('★ 갱신이 돈다 — 원본(묶인 페르소나 글)과 주인공 이름이 실리고 칸이 찬다', b.world.llmCalls.length === 1 && sent.includes('센쥬 일족') && sent.includes('센쥬 기가차드') && b.drain.status().state === 'done'
      && (await b.drain.current())?.sheets?.slots?.기가차드?.몸 === '통나무 훈련으로 팔이 뻐근하다', J({ st: b.drain.status(), n: b.world.llmCalls.length }));
    if (global.__unload) global.__unload();
    // 캐릭터 전용 페르소나에 묶인 채팅
    const b2 = await boot();
    b2.world.db = { personas: [TEACHER], selectedPersona: 0 };
    b2.world.chars[0].personas = [{ id: 'c1', name: '센쥬 기가차드', personaPrompt: GIGA }];
    b2.world.chats['c-sheet:0'].bindedPersona = 'c1';
    await b2.before(P(), 'model');
    const c2 = await b2.drain.sheetPersonaCopy();
    ck('★ 캐릭터 전용 페르소나에 묶여 있어도 그것을 읽는다', !!c2 && c2.name === '센쥬 기가차드', J(c2));
    if (global.__unload) global.__unload();
    // 묶인 id가 어디에도 없으면 전역 선택 (리수와 같다)
    const T2 = '선생은 학원의 교사다.\n⟦시트:선생⟧';
    const b3 = await boot();
    b3.world.db = { personas: [{ id: 'g0', name: '선생', personaPrompt: T2 }], selectedPersona: 0 };
    b3.world.chats['c-sheet:0'].bindedPersona = 'gone';
    await b3.before([{ role: 'system', content: T2 }, { role: 'user', content: '안녕' }], 'model');
    const c3 = await b3.drain.sheetPersonaCopy();
    ck('묶인 페르소나가 지워졌으면 전역 선택', !!c3 && c3.name === '선생', J(c3));
    if (global.__unload) global.__unload();
    // 막간 — 시트 기능이 없는 봇도 묶인 페르소나의 원문을 걷어낸다 (같은 뿌리, v1.5.0부터)
    const NS = { ...SCHEMA }; delete NS.sheets;
    const PLAIN = '기가차드는 센쥬 일족의 젊은 닌자다. 몸으로 부딪쳐 배운다.';
    const b4 = await boot({ schema: NS });
    b4.world.db = { personas: [{ id: 'g0', name: '선생', personaPrompt: '선생은 키가 크고 늘 안경을 쓴 학원 교사다. 말수가 적다.' }, { id: 'g1', name: '센쥬 기가차드', personaPrompt: PLAIN }], selectedPersona: 0 };
    b4.world.chats['c-sheet:0'].bindedPersona = 'g1';
    await b4.drain.armNow('away');
    const out = await b4.before([{ role: 'system', content: PLAIN }, { role: 'user', content: '안녕' }], 'model');
    ck('★ 막간 — 채팅에 묶은 페르소나의 원문이 빠진다', !out.some((m) => String(m.content).includes('센쥬 일족')), J(out.map((m) => String(m.content).slice(0, 40))));
    if (global.__unload) global.__unload();
    // 그 봇 그대로 — 변수 0·AI 허용 0에 시트만 (매 턴 보조가 안 도는 봇). /시트는 그래도 돈다
    const NARUTO = { simcore: '0.1', meta: { name: '새 시뮬레이션' }, vars: [], updater: { model: 'aux', allow: [] }, sheets: {} };
    const b5 = await boot({ schema: NARUTO, desc: '나뭇잎 마을 시뮬레이터.', llm: { result: '{"sheets":{"기가차드":{"몸":"통나무 훈련으로 팔이 뻐근하다"}}}', delay: 0 } });
    b5.world.db = { personas: [TEACHER, { id: 'g1', name: '센쥬 기가차드', personaPrompt: GIGA }], selectedPersona: 0 };
    b5.world.chats['c-sheet:0'].bindedPersona = 'g1';
    await turn(b5, '훈련을 한다', '기가차드가 통나무를 들었다.', P());
    ck('변수 없는 봇 — 평범한 턴엔 보조를 안 부른다 (메모는 매 턴 보조에 얹혀 간다)', b5.world.llmCalls.length === 0, String(b5.world.llmCalls.length));
    await turn(b5, '/시트 기가차드', '기가차드가 숨을 골랐다.', P());
    await b5.drain.waitSheetRun(1000);
    ck('★ 변수 없는 봇 + 채팅에 묶은 페르소나 — /시트가 칸을 채운다', b5.world.llmCalls.length === 1 && b5.drain.status().state === 'done'
      && (await b5.drain.current())?.sheets?.slots?.기가차드?.몸 === '통나무 훈련으로 팔이 뻐근하다', J({ st: b5.drain.status(), n: b5.world.llmCalls.length }));
    // 실기 2026-11-29 — 편집기 [시트] 탭이 이 채팅의 지금 칸을 보여 준다 (어댑터 훅 sheetNow = 이것)
    const nowV = typeof b5.drain.slotNow === 'function' ? await b5.drain.slotNow() : null;
    ck('★ 편집기 훅 — 이 채팅의 지금 칸 (틀 순서·턴·이유)', !!nowV && J(nowV.기가차드?.slots) === J([{ id: '몸', text: '통나무 훈련으로 팔이 뻐근하다' }])
      && Number.isInteger(nowV.기가차드?.turn) && nowV.기가차드?.why === '명령', J(nowV));
    ck('★ 편집기 훅이 sheetNow로 걸려 있다', /sheetNow: \(\) => sheetSlotNow\(\)/.test(src), '');
  });
  {
    const b = await boot({ llm: { result: '이건 JSON이 아니다', delay: 0 } });
    await turn(b, '/시트 세라', '응답');
    await b.drain.waitSheetRun(1000);
    const o3 = b.snap('out', 3);
    ck('★ 못 읽는 응답 — 칸 그대로·fail·due 지움·호출 1번(재시도 없음)', b.drain.status().state === 'fail' && b.world.llmCalls.length === 1 && J(o3.sheets.slots) === '{}' && !o3.meta.sheetDue, J(b.drain.status()));
    if (global.__unload) global.__unload();
    const b2 = await boot({ llm: { type: 'fail', result: 'Plugin calls are blocked by the caller.', delay: 0 } });
    await turn(b2, '/시트 세라', '응답');
    await b2.drain.waitSheetRun(1000);
    ck('★ 차단 — fail + 안내, 호출 1번', b2.drain.status().state === 'fail' && /직접 호출이 막혀/.test(b2.drain.status().msg) && b2.world.llmCalls.length === 1, J(b2.drain.status()));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ schema: { ...SCHEMA, sheets: { every: 1, minGap: 0 } }, llm: { result: '{"sheets":{}}', delay: 0 } });
    await turn(b, '그냥 말', '응답 하나');
    await turn(b, '또 말', '응답 둘');
    ck('★ aux off + 자동 시점(N턴) — 보조 호출 0번, 상태 skip', b.world.llmCalls.length === 0 && b.drain.status().state === 'skip', J(b.drain.status()));
    await turn(b, '/시트 세라', '응답 셋');
    await b.drain.waitSheetRun(1000);
    ck('★ aux off여도 명령은 돈다 — 호출 1번', b.world.llmCalls.length === 1, String(b.world.llmCalls.length));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: '{"sheets":{}}', delay: 0 } });
    await turn(b, '/시트 유령', '응답');
    await b.drain.waitSheetRun(1000);
    ck('★ 원본 없는 시트는 빠지고 ⚠ — 호출 0번', b.world.llmCalls.length === 0 && b.drain.status().state === 'skip' && J(b.drain.status().missing) === J(['유령']), J(b.drain.status()));
    if (global.__unload) global.__unload();
  }
  {
    const b = await boot({ llm: { result: J({ sheets: { 세라: { 관계: '가'.repeat(230), 기타: 'x' }, 남: { 몸: 'y' } } }), delay: 0 } });
    await turn(b, '/시트 세라', '응답');
    await b.drain.waitSheetRun(1000);
    const st = b.drain.status();
    ck('★ 정제의 버림·자름이 상태에 남는다', st.state === 'done' && st.trimmed.includes('세라.관계') && st.dropped.includes('세라.기타') && st.dropped.includes('남'), J(st));
    ck('잘린 칸은 상한(200자)', b.snap('out', 3)?.sheets?.slots?.세라?.관계?.length === 200, '');
    if (global.__unload) global.__unload();
  }
  {
    const SS = { ...SCHEMA, secrets: [{ id: 'origin', kind: 'person', about: '세라', label: '세라의 과거', tell: 'exists', tiers: [{ when: 'x >= 5', text: '세라는 몰락한 백작가의 막내다' }] }] };
    const b = await boot({ schema: SS, llm: { result: '{"sheets":{}}', delay: 0 } });
    await turn(b, '/시트 세라', '응답');
    await b.drain.waitSheetRun(1000);
    const sent = J(b.world.llmCalls);
    ck('★ 비밀이 켜진 봇 — 갱신 프롬프트에 안 열린 단계 글이 없다', b.world.llmCalls.length === 1 && !sent.includes('몰락한 백작가의 막내'), String(b.world.llmCalls.length));
    ck('갱신 프롬프트에 심코어 마커가 없다', !/⟦simcore|⟦시트:/.test(sent), '');
    if (global.__unload) global.__unload();
  }

  // ═══════════════ ④ 패널 시트 카드 (작업 8) ═══════════════
  {
    const b = await boot();
    ck('배수구 sheetPanelHtml·sheetUndo가 있다', typeof b.drain.sheetPanelHtml === 'function' && typeof b.drain.sheetUndo === 'function', Object.keys(b.drain || {}).join(','));
    await b.drain.current();
    const state = { sheets: { slots: { 세라: { 관계: '경계 → 빚을 졌다고 여김' } }, prev: { 세라: { 관계: null } }, last: { 세라: { turn: 3, outIndex: 7, why: '명령' } }, seen: { 세라: 3, 유령: 2 }, notes: [], lastTurn: 3, cut: -1 } };
    const sources = { 세라: [{ where: 'desc', label: '카드 설명', raw: 'x' }, { where: 'lore', label: '세라 보충', raw: 'y' }] };
    const h1 = b.drain.sheetPanelHtml({ state, sources, status: { state: 'idle' }, busy: false });
    ck('★ 카드 — 시트 이름·어디서·마지막 갱신·칸', h1.includes('🪪 세라') && h1.includes('카드 설명') && /로어북 (&#39;|&#x27;|')세라 보충(&#39;|&#x27;|')/.test(h1) && h1.includes('3턴 · 명령') && h1.includes('경계 → 빚을 졌다고 여김'), h1);
    const runOn = /data-act="sheet-run" data-sheet="세라">/.test(h1), undoOn = /data-act="sheet-undo" data-sheet="세라">/.test(h1);
    ck('★ 원본이 있으면 [지금 갱신]·prev가 있으면 [↩] 눌린다', runOn && undoOn, '');
    ck('★ 원본 없는 시트(유령)는 ⚠ + [지금 갱신] 잠김', h1.includes('🪪 유령') && h1.includes('원본을 못 찾음') && /data-act="sheet-run" data-sheet="유령" disabled/.test(h1), '');
    const h2 = b.drain.sheetPanelHtml({ state, sources, status: { state: 'idle' }, busy: true });
    ck('★ 턴·갱신 진행 중엔 버튼·칸이 잠기고 안내가 뜬다', /data-act="sheet-run" data-sheet="세라" disabled/.test(h2) && /<textarea[^>]* disabled>/.test(h2) && h2.includes('턴이 진행 중이에요'), '');
    const h3 = b.drain.sheetPanelHtml({ state, sources, status: { state: 'done', ids: ['세라'], changed: [{ id: '세라', slot: '관계', from: '', to: '경계 → 빚을 졌다고 여김' }], dropped: ['세라.기타'], trimmed: ['세라.몸'], missing: [] } });
    ck('★ 갱신 직후 바뀐 칸은 이전 → 이후, 손질·버림 건수', h3.includes('관계: (없음) → 경계 → 빚을 졌다고 여김') && h3.includes('✂ 손질 1건') && h3.includes('⛔ 버림 1건'), h3);
    const kinds = ['fail', 'late', 'skip'].map((st) => b.drain.sheetPanelHtml({ state, sources, status: { state: st, msg: `상태 ${st}` } }));
    ck('★ 실패·늦음·건너뜀 상태줄', kinds.every((h, i) => h.includes(`상태 ${['fail', 'late', 'skip'][i]}`) && h.includes(`sc-sheet-status ${['fail', 'late', 'skip'][i]}`)), '');
    const evil = { sheets: { ...state.sheets, slots: { 세라: { 관계: '<script>alert(1)</script>' } } } };
    const h4 = b.drain.sheetPanelHtml({ state: evil, sources, status: { state: 'idle' } });
    ck('★ 칸 글은 이스케이프된다', !h4.includes('<script>') && h4.includes('&lt;script&gt;'), '');
    ck('찾은 시트가 없으면 마커 안내', b.drain.sheetPanelHtml({ state: { sheets: { slots: {}, seen: {} } }, sources: {}, status: { state: 'idle' } }).includes('⟦시트:이름⟧'), '');
    if (global.__unload) global.__unload();
  }
  {
    // 검토 초점 5 — 사본 없는 페르소나 시트의 [지금 갱신]: db를 안 부르고 그 시트만 건너뛴다
    const b = await boot({ llm: { result: '{"sheets":{}}', delay: 0 } });
    await b.drain.setSlotNow('레온', '관계', '서툰 영주');
    await b.drain.sheetRunNow('레온');
    const st = b.drain.status();
    ck('★ 사본 없는 페르소나 시트 — getDatabase 0번, 건너뜀 + "한 번 보낸 뒤에"', b.dbCalls.length === 0 && st.state === 'skip' && /한 번 보낸 뒤에/.test(st.msg) && b.world.llmCalls.length === 0, J({ st, db: b.dbCalls.length }));
    // 사본이 생긴 뒤(한 번 보냄 — 응답까지 끝나 턴이 닫힘)에는 버튼 갱신이 돈다 — 여전히 db는 전송 때만
    await turn(b, '안녕', '응답');
    const nDb = b.dbCalls.length;
    b.world.llm.result = '{"sheets":{"레온":{"마음":"버티기로 했다"}}}';
    await b.drain.sheetRunNow('레온');
    const cur = await b.drain.current();
    ck('★ 사본이 생긴 뒤 버튼 갱신 — 칸 반영, 이 길에서 db 0번', cur?.sheets?.slots?.레온?.마음 === '버티기로 했다' && b.dbCalls.length === nDb, J({ s: cur && cur.sheets && cur.sheets.slots, st: b.drain.status() }));
    ck('버튼 갱신의 이유는 "손으로"', cur?.sheets?.last?.레온?.why === '손으로', J(cur && cur.sheets && cur.sheets.last));
    const undo = await b.drain.sheetUndo('레온');
    const cur2 = await b.drain.current();
    ck('★ ↩ 되돌리기 — 마지막 갱신 전 칸으로', undo === true && cur2.sheets.slots.레온.마음 === undefined && cur2.sheets.slots.레온.관계 === '서툰 영주', J(cur2.sheets.slots));
    if (global.__unload) global.__unload();
  }
  {
    // 금지 #16 — 시트 카드 버튼은 줄지 않는다 (글자만 접는다)
    ck('★ 시트 카드 버튼은 flex:0 0 auto', src.includes('#sc-root .sc-sheet-btn { flex:0 0 auto; }'), '');
    ck('시트 카드 글은 접힌다 (overflow-wrap)', /#sc-root \.sc-sheet-name \{[^}]*overflow-wrap:anywhere/.test(src), '');
    ck('★ 현황 페이지에 카드 자리(#sc-sheets-card, 기본 숨김)', src.includes('<section class="sc-card" id="sc-sheets-card" style="display:none">') && src.includes('id="sc-sheets"'), '');
    ck('renderPanel이 시트 카드를 그린다', /renderSheetsCard\(\)\.catch/.test(src), '');
  }

  } catch (e) { ck('예외 없이 끝까지 돈다', false, e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)); }

  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
})();
