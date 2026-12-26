const __P = (...p) => require('path').resolve(__dirname, ...p);
// 캐릭터/채팅 전환 감지 — 가짜 Risuai를 물려 어댑터 전체를 실제로 부팅시킨다.
// "설치는 끝났는데 패널을 한 번 열어야 붙는" 문제가 실제로 사라졌는지 확인하는 게 목적.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 소스 정적 확인 (배선이 실제로 들어갔는가) ──
{
  ck('전환 감지 타이머가 존재', /setInterval\(switchTick, \d+\)/.test(src), '');
  // v1.59.0 — 턴 중에도 보이는 채팅의 세션으로 갈아 끼운다. 응답 처리는 보낼 때 잡은 묶음(turn)만 쓴다 (흐름은 test-review12-flow가 돌려 본다)
  ck('★ 응답은 보고 있는 채팅이 아니라 보낸 채팅의 세션 · 스키마로 처리한다', src.includes('const t = turn && !(turn.loose && turn.done) ? turn : turnFromView();') && src.includes('const session = t.sess; let schema = session.schema;'), '');
  ck('★ 취소된 턴은 스스로 풀린다 (플래그 영구 잠김 방지)', src.includes('const dead = turnBusy && Date.now() - turnBusyAt >= 120000;\n    if (dead) turnBusy = false;\n    const sig'), '');
  // v1.0.1: 인라인 턴은 핸들러 finally가, 스트리밍 확정 턴은 finalize의 finally가 푼다
  ck('★ output이 실패해도 플래그를 푼다 (인라인 경로)', /if \(!deferred\) \{\n        turnBusy = false;/.test(src), '');
  // v1.14.10 — 재무장으로 끝난 확정은 플래그를 유지한다 (그 밖엔 여전히 finally에서 푼다)
  ck('★ 스트리밍 확정도 실패 시 플래그를 푼다', /finally \{\n        working--;\n        if \(!rearmed\) \{\n          turnBusy = false;\s*\/\/ 이 턴의 busy는 여기서 푼다/.test(src), '');
  ck('★ 언로드 시 타이머 정리', src.includes('clearInterval(switchTimer)'), '');
  ck('부팅 직후 중복 로드를 하지 않는다', !src.includes('await switchTick();'), '');
  ck("'스키마 없음'은 재시도하지 않는다 (폴링 낭비 방지)",
    src.includes("panelStatus.state !== 'no-char'"), '');
  // v1.27.1 — display 훅의 화면 따라잡기
  ck('★ 화면 따라잡기는 턴 중에도 보이는 채팅을 세운다 (v1.59.0 — 전엔 앞 채팅의 값이 그려졌다)',
    src.includes('const turnLocked = () => turnBusy && Date.now() - turnBusyAt < 120000;')
    && /async function syncToViewOnce\(force = false\) \{\n\s*const sig = await readSwitchSig\(\);/.test(src), '');
  ck('★ display 훅은 마커가 있을 때만, 상한을 두고 따라잡는다', src.includes("addRisuScriptHandler('display', async (content) => {")
    && /addRisuScriptHandler\('display', async \(content\) => \{\n\s*if \(hasCssSlot\(content\)\) return cssServe\(content\);[^\n]*\n[^\n]*\n\s*if \(hasMarker\(content\)\) await capWait\(syncToView\(\), VIEW_SYNC_CAP_MS\);/.test(src), '');
  ck('★ 따라잡기는 폴링이 본 자리가 아니라 세운 자리와 댄다 (본문 적재 전 사본)', src.includes('if (sig === viewSig && !placeholderRetry && !force) return;')
    && src.includes('viewSig = placeholderRetry ? null : loadSig;'), '');
  ck('★ 지난 창 적재는 읽는 사이 채팅이 바뀌면 버린다', src.includes('if (st && cache === histStates) histPut(idx, st);'), '');
}

// ── 가짜 리스에 붙여 실제로 굴린다 ──
async function boot() {
  const log = [];
  const world = {
    chaIdx: 0, chatIdx: 0,
    chars: [
      { chaId: 'c-plain', name: '스키마 없는 봇', globalLore: [], triggerscript: [] },
      { chaId: 'c-sim', name: '심코어 봇', globalLore: [], triggerscript: [] },
    ],
    chats: { 'c-plain:0': { id: 'ch0', message: [] }, 'c-sim:0': { id: 'ch1', message: [] }, 'c-sim:1': { id: 'ch2', message: [] } },
  };
  const buttons = new Map();
  const store = new Map();
  const cur = () => world.chars[world.chaIdx];
  const curChat = () => world.chats[`${cur().chaId}:${world.chatIdx}`] ?? { id: 'x', message: [] };

  global.Risuai = {
    getCharacter: async () => (world.ready ? cur() : null),
    setCharacter: async (c) => { world.chars[world.chaIdx] = c; },
    getCurrentCharacterIndex: async () => world.chaIdx,
    getCurrentChatIndex: async () => world.chatIdx,
    getChatFromIndex: async () => curChat(),
    setChatToIndex: async (_a, _b, c) => { world.chats[`${cur().chaId}:${world.chatIdx}`] = c; },
    registerButton: async (o) => { buttons.set(o.id ?? o.name, o); log.push('btn+' + (o.id ?? o.name)); },
    unregisterUIPart: async (id) => { buttons.delete(id); log.push('btn-' + id); },
    registerSetting: async () => {},
    addRisuReplacer: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    addRisuScriptHandler: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    showContainer: async () => {},
    alert: async () => {},
    getArgument: async () => 'off',
    onUnload: async (fn) => { global.__unload = fn; },
    runLLMModel: async () => ({ success: false }),
    pluginStorage: {
      getItem: async (k) => (store.has(k) ? store.get(k) : null),
      setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); },
      keys: async () => [...store.keys()],
    },
  };
  // 어댑터는 DOM을 만지지만 우리는 훅/버튼만 본다 — 최소 스텁
  const el = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    children: [], appendChild() {}, append() {}, remove() {}, setAttribute() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [] }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });
  global.document = { createElement: el, getElementById: () => null, body: el(),
    querySelector: () => null, querySelectorAll: () => [], head: el(), addEventListener() {} };
  global.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };

  world.ready = true;
  (0, eval)(src);                    // 플러그인 전체를 실제로 부팅
  await sleep(120);                  // 부팅 await 체인 소화
  return { world, buttons, log, store };
}

// v0.55: 우상단에 붙는 건 이제 액션 버튼이 아니라 게임 패널 유틸 버튼(편성표)이다.
// "전환만으로 UI가 붙는가"라는 검증 목적은 같고, 관측 대상만 바뀌었다.
const SCHEMA = {
  simcore: '0.1', meta: { name: '전환 테스트' },
  vars: [
    { id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 },
    { id: 'front', label: '전위', type: 'enum', init: '없음', enum: ['없음', '아린'] },
  ],
  actions: [{ id: 'heal', label: '💊 회복', mode: 'oneshot', effects: [{ set: 'hp', expr: 'min(100, hp + 10)' }] }],
  party: { label: '편성', icon: '⚔️', empty: '없음', slots: [{ var: 'front' }] },
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }] }] },
  setup: { presets: [{ id: 'hardmode', label: '어려움', set: { hp: 5 } }] },
};

(async () => {
  const { world, buttons, store } = await boot();

  // ⚙️ 진입 버튼은 항상 있다 — 유틸(게임 패널) 버튼만 센다 (v1.7.13: 사이드 메뉴 런처 simcore-hamburger도 진입 버튼)
  const utilBtns = () => [...buttons.keys()].filter((k) => k !== 'SimCore' && k !== 'simcore-hamburger');
  ck('스키마 없는 캐릭터에서는 유틸 버튼이 없다', utilBtns().length === 0, utilBtns().join(','));
  ck('진입 버튼(⚙️)은 스키마와 무관하게 항상 있다', buttons.has('SimCore'), [...buttons.keys()].join(','));

  // 심코어 봇에 스키마를 심고 그쪽으로 "전환"만 한다 (메시지 전송도, 패널 열기도 하지 않는다)
  const LORE = src.match(/const SCHEMA_LORE_COMMENT = '([^']+)'/)?.[1]
    ?? src.match(/SCHEMA_LORE_COMMENT\s*=\s*"([^"]+)"/)?.[1];
  ck('스키마 로어북 주석 상수를 찾았다', !!LORE, String(LORE));
  world.chars[1].globalLore = [{ comment: LORE, content: JSON.stringify(SCHEMA) }];
  world.chaIdx = 1;

  await sleep(2200);                 // 폴링 한 주기 이상
  ck('★ 전환만 했는데 편성표 버튼이 붙는다 (메시지 전송·패널 열기 없이)',
    buttons.has('simcore:util:party'), [...buttons.keys()].join(','));
  ck('액션별 플로팅 버튼은 더 이상 안 붙는다 (v0.55 제거 확인)',
    ![...buttons.keys()].some((k) => /heal/.test(k)), [...buttons.keys()].join(','));

  // 같은 캐릭터의 다른 채팅으로 이동 → 세션이 새로 잡혀야 한다
  const before = [...buttons.keys()].join(',');
  world.chatIdx = 1;
  await sleep(2200);
  ck('★ 채팅을 바꿔도 버튼이 유지된다 (세션 재로드 성공)',
    buttons.has('simcore:util:party'), [...buttons.keys()].join(',') + ' (이전: ' + before + ')');

  // ── 새 시작 프리셋의 캐릭터 저장 (v0.85.2) ──
  // 실사고: 패널에서 리얼리티를 골랐는데 **새 채팅**을 만들자 초기값으로 시작했다.
  // 선택은 캐릭터에 저장되고, 턴 0인 새 세션이 잡힐 때마다 자동 적용되어야 한다.
  store.set('sim:start-preset:c-sim', 'hardmode');
  world.chats['c-sim:2'] = { id: 'ch3', message: [{ role: 'char', data: '첫인사 ⟦simcore:0⟧' }] };
  world.chatIdx = 2;
  await sleep(2200);
  const html = (await global.__hooks?.display?.('⟦simcore:0⟧')) ?? '';
  ck('★ 저장된 프리셋이 새 채팅 턴 0에 자동 적용된다 (hp 50→5)',
    /5</.test(String(html)) && !/50</.test(String(html)), String(html).slice(0, 200));
  // 없는 프리셋 id가 저장돼 있으면 조용히 무시한다 (스키마 교체 대비)
  store.set('sim:start-preset:c-sim', 'ghost-preset');
  world.chats['c-sim:3'] = { id: 'ch4', message: [{ role: 'char', data: '첫인사 ⟦simcore:0⟧' }] };
  world.chatIdx = 3;
  await sleep(2200);
  const html2 = (await global.__hooks?.display?.('⟦simcore:0⟧')) ?? '';
  ck('스키마에 없는 저장 프리셋은 무시된다 (초기값 유지)', /50</.test(String(html2)), String(html2).slice(0, 200));

  // ── 채팅을 옮긴 직후 — 폴링(1.5초)이 알아채기 전에 리수가 먼저 그린다 (v1.27.1 실기) ──
  // 실기 2026-11-29: 1번 채팅에 갔다가 2번으로 돌아오자 2번 본문 아래에 1번 채팅의 상태창(기본 · 체력 100)이 그려졌다.
  // 리수는 메시지를 다시 그릴 때까지 그 화면을 둔다. 리수는 display 훅을 기다려 주므로, 그리기 전에 화면의 채팅을 보고 그 채팅부터 읽는다.
  {
    const msgs = () => [{ role: 'char', data: '옛 장면 ⟦simcore:0⟧' }, { role: 'user', data: '진행' }, { role: 'char', data: '지금 장면 ⟦simcore:2⟧' }];
    const snap = (hp) => JSON.stringify({ vars: { hp, front: '없음' },
      meta: { turn: 1, setupDone: true, armed: {}, actionLastUsed: {}, eventLastFired: {}, firedOnce: {}, pendingNotifies: [] } });
    world.chats['c-sim:4'] = { id: 'chA', message: msgs() };
    world.chats['c-sim:5'] = { id: 'chB', message: msgs() };
    store.set('sim:c-sim:chA:out:0', snap(91)); store.set('sim:c-sim:chA:out:2', snap(92));
    store.set('sim:c-sim:chB:out:0', snap(33)); store.set('sim:c-sim:chB:out:2', snap(44));
    world.chatIdx = 4;
    await sleep(2200);                         // A 채팅에 자리 잡기 — 폴링이 읽고 지난 창 캐시도 채운다
    const disp = global.__hooks.display;
    const body = (h) => String(h).replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    const a = String(await disp('지금 장면 ⟦simcore:2⟧'));
    ck('A 채팅의 최신 창 = A 값 (92)', /92</.test(a), body(a));
    // 마커 없는 글 — 위치는 0.5초에 한 번까지만 (메시지마다 왕복을 붙이지 않게. v1.49.0부터 새 채팅의 인사말 때문에 한 번은 본다)
    let asks = 0;
    const origIdx = global.Risuai.getCurrentChatIndex;
    global.Risuai.getCurrentChatIndex = async () => { asks++; return origIdx(); };
    const plain = (await Promise.all(Array.from({ length: 30 }, () => disp('그냥 지문')))).map(String);
    ck('마커 없는 글 — 그대로, 위치 확인은 서른 개를 그려도 한 번뿐', plain.every((x) => x === '그냥 지문') && asks <= 1, `${plain[0]} / ${asks}`);
    global.Risuai.getCurrentChatIndex = origIdx;
    world.chatIdx = 5;                         // B로 옮기고 — 폴링을 기다리지 않고 바로 그린다 (같이 그려지는 두 창)
    const [bNow, bOld] = (await Promise.all([disp('지금 장면 ⟦simcore:2⟧'), disp('옛 장면 ⟦simcore:0⟧')])).map(String);
    ck('★ 옮긴 직후의 최신 창 = 옮긴 채팅 값 (44) — 앞 채팅 값(92)이 아니라', /44</.test(bNow) && !/9[12]</.test(bNow), body(bNow));
    ck('★ 옮긴 직후의 지난 창 = 그 채팅의 그 시점 (33) — 앞 채팅의 같은 번호(91)도, 지금 값(44)도 아니라', /33</.test(bOld) && !/(91|44)</.test(bOld), body(bOld));
    await sleep(2200);                         // 폴링이 뒤늦게 와도 다시 읽지 않는다 (같은 자리)
    const bAgain = String(await disp('지금 장면 ⟦simcore:2⟧'));
    ck('폴링 뒤에도 B 그대로 (44)', /44</.test(bAgain), body(bAgain));

    // ── 새 눈 검토(v1.27.1)가 짚은 세 길 — '폴링이 본 자리'와 대면 앞 세션으로 그린다 / 로드 꼬리를 기다리면 확인창에 묶인다 ──
    const dispT = (t, ms = 6000) => Promise.race([disp(t).then(String), sleep(ms).then(() => 'TIMEOUT')]);   // 멈추면 실패로 (테스트가 같이 멈추지 않게)
    const until = async (f, ms = 3000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await sleep(10); return f(); };
    // (a) 포켓리스 지연 로딩 — 폴링이 본문 적재 전 사본(placeholder)을 읽어 자리만 적고 앞 세션(B)이 남은 채, 본문이 차서 리수가 그린다
    {
      world.chats['c-sim:6'] = { id: 'chC', _placeholder: true, message: [] };
      store.set('sim:c-sim:chC:out:0', snap(55)); store.set('sim:c-sim:chC:out:2', snap(66));
      let sawPh = false;
      const origGet = global.Risuai.getChatFromIndex;
      global.Risuai.getChatFromIndex = async (...a) => { const c = await origGet(...a); if (c && c._placeholder) sawPh = true; return c; };
      world.chatIdx = 6;
      await until(() => sawPh);                  // 폴링이 placeholder를 읽었다
      await sleep(30);
      global.Risuai.getChatFromIndex = origGet;
      world.chats['c-sim:6'] = { id: 'chC', message: msgs() };   // 본문이 찼다 — 다음 폴링 전에 리수가 그린다
      const cNow = await dispT('지금 장면 ⟦simcore:2⟧');
      ck('★ (a) 폴링이 본문 적재 전 사본을 먼저 읽었어도 — 그 채팅 값 (66), 앞 채팅 값(44)이 아니라', sawPh && /66</.test(cNow) && !/44</.test(cNow), `${sawPh} / ${body(cNow)}`);
    }
    // (b) 폴링이 자리를 적고 막 읽기 시작한 순간에 그리기가 위치를 받으면 — 그 로드를 기다려 그린다
    {
      world.chats['c-sim:7'] = { id: 'chD', message: msgs() };
      store.set('sim:c-sim:chD:out:0', snap(17)); store.set('sim:c-sim:chD:out:2', snap(18));
      await sleep(300);                          // 앞 로드의 꼬리가 끝나게
      const idxCalls = []; const charCalls = [];
      const oIdx = global.Risuai.getCurrentChatIndex, oChar = global.Risuai.getCharacter;
      global.Risuai.getCurrentChatIndex = () => new Promise((r) => idxCalls.push(() => r(oIdx())));
      global.Risuai.getCharacter = () => new Promise((r) => charCalls.push(() => r(oChar())));
      world.chatIdx = 7;
      await until(() => idxCalls.length >= 1);   // 폴링이 위치를 묻는 중
      const pD = dispT('지금 장면 ⟦simcore:2⟧');     // 그리기가 끼어든다 — 이쪽도 위치를 묻는다
      await until(() => idxCalls.length >= 2);
      global.Risuai.getCurrentChatIndex = oIdx;
      idxCalls[0]();                            // 폴링이 먼저 답을 받아 자리를 적고 로드를 시작한다 (getCharacter에서 멈춤)
      await until(() => charCalls.length >= 1);
      idxCalls[1]();                            // 그다음 그리기가 같은 자리를 받는다
      await sleep(30);
      global.Risuai.getCharacter = oChar;
      for (const f of charCalls) f();           // 로드가 마저 돈다
      const dNow = await pD;
      ck('★ (b) 폴링이 막 읽기 시작한 자리 — 그 로드를 기다려 그린다 (18)', idxCalls.length >= 2 && /18</.test(dNow) && !/66</.test(dNow), `${idxCalls.length}/${charCalls.length} / ${body(dNow)}`);
    }
    // (c) 로드 꼬리(클릭 조작 권한 확인창)가 안 돌아와도 — 그리기는 세션이 설 때까지만 기다린다
    {
      world.chats['c-sim:8'] = { id: 'chE', message: msgs() };
      store.set('sim:c-sim:chE:out:0', snap(27)); store.set('sim:c-sim:chE:out:2', snap(28));
      await sleep(300);
      const oRoot = global.Risuai.getRootDocument;
      global.Risuai.getRootDocument = () => new Promise(() => {});   // 권한 확인창이 떠 있다
      world.chatIdx = 8;
      const eNow = await Promise.race([disp('지금 장면 ⟦simcore:2⟧').then(String), sleep(2000).then(() => 'TIMEOUT')]);
      ck('★ (c) 권한 확인창이 떠 있어도 상태창은 바로 (28)', /28</.test(eNow), eNow === 'TIMEOUT' ? 'TIMEOUT' : body(eNow));
      global.Risuai.getRootDocument = oRoot;
    }
    // (d) 읽기 자체가 안 돌아와도(모듈 db 권한 확인창 등) — 상한 뒤엔 그린다 (본문과 남의 display 훅까지 막지 않게)
    {
      world.chats['c-sim:9'] = { id: 'chF', message: msgs() };
      store.set('sim:c-sim:chF:out:2', snap(38));
      await sleep(300);
      const held = []; const oChar = global.Risuai.getCharacter;
      global.Risuai.getCharacter = () => new Promise((r) => held.push(() => r(oChar())));
      world.chatIdx = 9;
      const t0 = Date.now();
      const fNow = await Promise.race([disp('지금 장면 ⟦simcore:2⟧').then(String), sleep(6000).then(() => 'TIMEOUT')]);
      const took = Date.now() - t0;
      ck('★ (d) 읽기가 멈춰도 그리기는 상한 뒤 돌아온다', fNow !== 'TIMEOUT' && took < 5000, `${took}ms / ${fNow === 'TIMEOUT' ? 'TIMEOUT' : body(fNow)}`);
      global.Risuai.getCharacter = oChar;
      for (const f of held) f();
      await sleep(200);
      const fAfter = await dispT('지금 장면 ⟦simcore:2⟧');
      ck('(d) 읽기가 풀리면 그 채팅으로 (38)', /38</.test(fAfter), body(fAfter));
    }
  }

  // 스키마 없는 캐릭터로 돌아가면 버튼이 걷힌다
  world.chaIdx = 0; world.chatIdx = 0;
  await sleep(2200);
  ck('★ 스키마 없는 캐릭터로 돌아가면 버튼이 걷힌다',
    !buttons.has('simcore:util:party'), [...buttons.keys()].join(','));

  // 폴링이 실제로 멈추는가
  if (global.__unload) global.__unload();
  const n1 = buttons.size;
  world.chaIdx = 1;
  await sleep(2200);
  ck('언로드 후에는 폴링이 멈춘다', buttons.size === n1, `${n1} → ${buttons.size}`);

  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
})();
