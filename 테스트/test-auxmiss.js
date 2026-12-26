const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.58.0 ⚠ 보조가 답하지 못한 응답 — 알리고, 본문은 둔 채 상태만 다시 받는다 (가짜 리수 위에서 실제로 굴린다)
// 실사고 2026-12-25: 베리디아 채팅에 묶인 프리셋의 보조 모델이 제공처에서 없어져 매 턴 거절당했는데, 본문은 멀쩡히 와서
// 유저는 몰랐다. 이야기는 이튿날 점심인데 상태창은 전날 밤. 화면에는 아무 말이 없고 패널을 열어야 상태줄에 한 줄 있었다.
//  ① 까닭 가르기  ② 알림과 저장  ③ [🔄 다시 반영] = 처음부터 답이 온 것과 같은 결과  ④ 그사이 손댄 것  ⑤ 한 번 더 · 못 읽는 답
//  ⑥ 새로고침 · 다음 전송 · 최초설정 · 그림만 쓰는 봇 · 끈 봇  ⑦ 추론 모델의 생각은 보조에게 안 간다
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
const E = require('../core/engine'), { decodeHitClass } = require('../core/render');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const J = (x) => JSON.stringify(x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(20); } return false; };

// 유저 기록에 남은 글 그대로 (제공자 플러그인이 감싼 것)
const GONE = 'GitHub Copilot 요청 실패 (OpenAI 호환, HTTP 400): {"error":{"message":"The requested model \\"gemini-3.8-flash\\" has been deprecated and is no longer available.","code":"model_deprecated","param":"model","type":"invalid_request_error"}}\n';

const SCHEMA = {
  simcore: '0.1', meta: { name: '알림 시험' },
  vars: [
    { id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 },
    { id: 'gold', label: '금화', type: 'int', init: 100, min: 0, max: 9999 },
    { id: 'ticks', label: '지난 턴', type: 'int', init: 0, min: 0, max: 999 },
  ],
  rules: { onTurn: [{ set: 'ticks', expr: 'ticks + 1' }], events: [{ id: 'hurt', when: 'hp < 48', once: true, notify: '다쳤다', effects: [{ set: 'gold', expr: 'gold + 1' }] }] },
  actions: [
    { id: 'buy', label: '사기', mode: 'oneshot', instant: true, effects: [{ set: 'gold', expr: 'gold - 10' }] },
    { id: 'rest', label: '쉬기', mode: 'oneshot', effects: [{ set: 'hp', expr: 'min(100, hp + 20)' }] },
  ],
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }, { var: 'gold' }] }] },
  updater: { allow: [{ id: 'hp', maxDelta: 10 }, { id: 'gold', maxDelta: 50 }] },
};

let live = null;
async function boot({ schema = SCHEMA, llm, arg = 'aux', store = new Map(), chat = null, click = true } = {}) {
  if (live && live.unload) { try { await live.unload(); } catch { /* 앞 판 정리 */ } }
  const LORE = src.match(/const SCHEMA_LORE_COMMENT = '([^']+)'/)?.[1];
  const w = {
    char: { chaId: 'c-miss', name: '시험 봇', triggerscript: [], globalLore: [{ comment: LORE, content: J(schema) }] },
    chat: chat || { id: 'ch0', message: [{ role: 'user', data: '문을 연다' }] },
    strip: null, alerts: [], calls: [], store, onClick: null, llm: llm || (() => ({ type: 'success', result: '{"changes":{},"reasons":{}}' })),
  };
  live = w;
  const elOf = (cls, i) => ({ getClassName: async () => cls, getBoundingClientRect: async () => ({ left: 0, right: 100, top: i * 10, bottom: i * 10 + 10, width: 100, height: 10 }) });
  const hits = () => [...String(w.strip ?? '').matchAll(/class="(sim-hit [^"]+)"/g)].map((m) => m[1]);
  const doc = {
    addEventListener: async (_t, fn) => { w.onClick = fn; },
    querySelector: async () => null,
    querySelectorAll: async (sel) => { const xs = /sim-hit"/.test(sel) ? hits().map(elOf) : []; return { length: async () => xs.length, at: async (i) => xs[i] }; },
  };
  global.__hooks = {};
  global.Risuai = {
    getCharacter: async () => w.char, setCharacter: async (c) => { w.char = c; },
    getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0,
    getChatFromIndex: async () => JSON.parse(J(w.chat)), setChatToIndex: async (_a, _b, c) => { w.chat = JSON.parse(J(c)); },
    getDatabase: async () => ({ personas: [], selectedPersona: 0 }),
    registerButton: async () => 'b', unregisterUIPart: async () => {}, registerSetting: async () => {},
    addRisuReplacer: async (k, fn) => { global.__hooks[k] = fn; }, addRisuScriptHandler: async (k, fn) => { global.__hooks[k] = fn; },
    showContainer: async () => {}, hideContainer: async () => {}, alert: async (t) => { w.alerts.push(String(t)); },
    getArgument: async (k) => (k === 'aux_model_mode' ? arg : 'off'), onUnload: async (fn) => { w.unload = fn; },
    getRootDocument: async () => (click ? doc : null), setChatPanel: async (h) => { w.strip = h; },
    runLLMModel: async ({ messages }) => { w.calls.push(messages.map((m) => m.content).join('\n')); return w.llm(w.calls.length, messages); },
    pluginStorage: {
      getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); }, keys: async () => [...store.keys()],
    },
  };
  const el = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    children: [], appendChild() {}, append() {}, remove() {}, setAttribute() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [] }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });
  global.document = { createElement: el, getElementById: () => null, body: el(), querySelector: () => null, querySelectorAll: () => [], head: el(), addEventListener() {} };
  global.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  (0, eval)(src);
  await sleep(120);
  w.hooks = global.__hooks;
  w.snap = (phase, i) => { const raw = store.get(`sim:c-miss:ch0:${phase}:${i}`); return raw ? JSON.parse(raw) : null; };
  /** 한 턴 — 리수처럼 전송 훅을 지나 응답을 받고, 돌려받은 글을 채팅에 넣는다(비스트리밍) */
  w.turn = async (reply, say = null) => {
    if (say != null) w.chat.message.push({ role: 'user', data: say });
    await w.hooks.beforeRequest([{ role: 'user', content: w.chat.message.at(-1).data }], 'model');
    const out = await w.hooks.output(reply);
    w.chat.message.push({ role: 'char', data: out });
    return out;
  };
  w.press = async (name) => { const i = hits().findIndex((c) => c.includes(name)); if (i < 0) return false; w.onClick({ button: 0, clientX: 5, clientY: i * 10 + 5 }); await sleep(30); return true; };
  return w;
}
const ok = (changes, extra = {}) => ({ type: 'success', result: J({ changes, reasons: {}, ...extra }) });
const fail = (t) => ({ type: 'fail', result: t });

(async () => {
  const log = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('[simcore]')) log(...a); };
  try {
    // ═══════════════ ① 까닭 가르기 ═══════════════
    {
      const T = [
        [GONE, 'gone', 'gemini-3.8-flash'],
        ['models/gemini-2.0-flash is not found for API version v1beta, or is not supported for generateContent.', 'gone', 'gemini-2.0-flash'],
        ['{"error":{"message":"The model `gpt-5` does not exist or you do not have access to it.","code":"model_not_found"}}', 'gone', 'gpt-5'],
        ['{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}', 'down'],
        ['{"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}', 'down'],
        ['TypeError: Failed to fetch', 'down'], ['fetch failed', 'down'], ['The operation was aborted due to timeout', 'down'],
        ['<html><head><title>502 Bad Gateway</title></head></html>', 'down'],
        ['{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}', 'quota'],
        ['HTTP 402: insufficient credits', 'quota'],
        ['{"error":{"message":"Incorrect API key provided: sk-abcdefghijklmnopqrstuvwx","code":"invalid_api_key"}}', 'key'],
        ['HTTP 401 Unauthorized', 'key'],
        ['Response blocked: PROHIBITED_CONTENT', 'refuse'], ['finishReason: SAFETY', 'refuse'],
        ['Unknown Plugin', 'plugin'], ['', 'empty'], [null, 'empty'], ['뭔가 이상한 일이 있었다', 'other'],
      ];
      for (const [raw, kind, name] of T) { const f = E.auxFailure(raw); ck(`까닭 ${kind} — ${String(raw).slice(0, 46)}`, f.kind === kind && (name ? f.name === name : true), J(f)); }
      ck('답은 왔는데 못 읽는 글 — 거절', E.auxFailure("I'm sorry, but I can't help with that request.", true).kind === 'refuse' && E.auxFailure('죄송하지만 이 요청은 도와드릴 수 없습니다.', true).kind === 'refuse', '');
      ck('답은 왔는데 못 읽는 글 — 그 밖은 garbled', E.auxFailure('서술자: 그는 문을 열었다. 500골드', true).kind === 'garbled', J(E.auxFailure('서술자: 그는 문을 열었다. 500골드', true)));
      const o = E.auxFailure('이상한 오류 token=sk-abcdefghijklmnopqrstuvwxyz0123456789 끝');
      ck('모르는 오류는 앞머리를 싣되 긴 열쇠 글자는 가린다', o.kind === 'other' && /이상한 오류/.test(o.raw) && !/abcdefghijklmnop/.test(o.raw), J(o));
      ck('아는 까닭에는 원문을 안 싣는다(세이브에 남는다)', !('raw' in E.auxFailure(GONE)), J(E.auxFailure(GONE)));
      for (const kind of ['gone', 'key', 'quota', 'refuse', 'plugin', 'down', 'garbled', 'empty', 'bridge', 'blocked', 'switch', 'other']) {
        const t = E.auxMissText({ kind, name: 'm-1', raw: 'x' });
        ck(`글 ${kind} — 제목 · 까닭이 있고 영어 오류가 없다`, t.title && t.why && /요\.$/.test(t.title) && /(요|요\.)$/.test(t.why.trim()) && !/undefined|null|\[object/.test(t.title + t.why), J(t));
      }
      ck('없어진 모델은 이름을 말해 준다', E.auxMissText({ kind: 'gone', name: 'gemini-3.8-flash' }).why.includes('gemini-3.8-flash'), '');
      ck('이름을 모르면 괄호도 없다', !/\(\)|\(undefined\)/.test(E.auxMissText({ kind: 'gone' }).why), E.auxMissText({ kind: 'gone' }).why);
      ck('변수 없는 봇은 상태창 말을 안 한다', !/상태창/.test(E.auxMissText({ kind: 'down' }, { vars: false }).title), E.auxMissText({ kind: 'down' }, { vars: false }).title);
      ck('단추 클래스 해독', J(decodeHitClass('sim-hit sim-hitaux-again')) === J({ kind: 'aux', op: 'again' }) && J(decodeHitClass('x-risu-sim-hit x-risu-sim-hitaux-again')) === J({ kind: 'aux', op: 'again' }), J(decodeHitClass('sim-hit sim-hitaux-again')));
    }

    // ═══════════════ ② 알림과 저장 · ③ 다시 반영 ═══════════════
    // 견줄 것 — 처음부터 답이 온 판
    const good = await boot({ llm: () => ok({ hp: -5, gold: 7 }) });
    await good.turn('문이 열리며 화살이 스쳤다.');
    const want = good.snap('out', 1);
    ck('견줄 판 — 델타 · 정기 틱 · 이벤트가 한 번씩', want.vars.hp === 45 && want.vars.gold === 108 && want.vars.ticks === 1, J(want.vars));
    ck('멀쩡한 응답에는 알림도 표식도 없다', !want.meta.auxMiss && !/반영되지/.test(String(good.strip)), J(good.strip));

    const a = await boot({ llm: () => fail(GONE) });
    const out = await a.turn('문이 열리며 화살이 스쳤다.');
    ck('본문은 그대로 나간다', out === '문이 열리며 화살이 스쳤다.\n\n⟦simcore:1⟧', J(out));
    ck('★ 입력창 위에 알림이 뜬다', /이 응답은 아직 상태창에 반영되지 않았어요/.test(String(a.strip)), J(a.strip));
    ck('★ 까닭을 사람 말로 — 모델 이름과 고칠 곳', /gemini-3\.8-flash/.test(a.strip) && /\[보조 모델\]/.test(a.strip) && !/deprecated|HTTP 400|error/.test(a.strip), J(a.strip));
    ck('★ [다시 반영] 단추가 있다', /sim-hitaux-again/.test(a.strip) && /다시 반영/.test(a.strip), '');
    ck('없어진 모델에는 다시 안 건다 — 한 번만', a.calls.length === 1, a.calls.length);
    const missed = a.snap('out', 1);
    ck('표식이 스냅샷에 남는다', missed.meta.auxMiss?.kind === 'gone' && missed.meta.auxMiss.name === 'gemini-3.8-flash' && !!missed.meta.auxMiss.mark, J(missed.meta.auxMiss));
    ck('정기 틱은 돌고 보조 몫만 비었다', missed.vars.ticks === 1 && missed.vars.hp === 50 && missed.vars.gold === 100, J(missed.vars));

    let hold; a.llm = () => new Promise((res) => { hold = () => res(ok({ hp: -5, gold: 7 })); });
    ck('단추를 누른다', await a.press('sim-hitaux-again'), a.strip);
    await until(() => !!hold);
    ck('도는 동안 그렇다고 적는다 — 단추는 없다', /반영하는 중/.test(String(a.strip)) && !/sim-hitaux-again/.test(String(a.strip)), J(a.strip));
    hold(); await until(() => !a.snap('out', 1).meta.auxMiss);
    await sleep(60);
    ck('★ 처음부터 답이 온 것과 글자까지 같은 상태다(틱 · 이벤트가 두 번 안 돈다)', J(a.snap('out', 1)) === J(want), J(a.snap('out', 1).vars) + ' / ' + J(want.vars));
    ck('★ 알림이 걷히고 결과를 한 줄로 말한다', !/반영되지 않았어요/.test(String(a.strip)) && /✓/.test(String(a.strip)) && /2/.test(String(a.strip)), J(a.strip));
    ck('메시지 글은 안 바뀐다', a.chat.message[1].data.trim() === out, J(a.chat.message[1].data));
    ck('미러에도 들어간다', a.chat.scriptstate?.['$hp'] === '45', J(a.chat.scriptstate));

    // 다시 눌러도 실패하면 알림이 남고 까닭이 바뀐다
    const a2 = await boot({ llm: () => fail(GONE) });
    await a2.turn('문이 열렸다.');
    const before = J(a2.snap('out', 1).vars); a2.llm = () => fail('{"error":{"code":429,"message":"quota"}}');
    await a2.press('sim-hitaux-again'); await until(() => a2.snap('out', 1).meta.auxMiss?.kind === 'quota'); await sleep(40);
    ck('또 실패하면 알림이 남고 까닭만 바뀐다', /한도/.test(String(a2.strip)) && /sim-hitaux-again/.test(String(a2.strip)) && J(a2.snap('out', 1).vars) === before, J(a2.strip));
    a2.llm = () => ok({ hp: -5, gold: 7 });
    await a2.press('sim-hitaux-again'); await until(() => !a2.snap('out', 1).meta.auxMiss);
    ck('★ 두 번 실패한 뒤에 받아도 같은 상태', J(a2.snap('out', 1)) === J(want), J(a2.snap('out', 1).vars));

    // ═══════════════ ④ 그사이 손댄 것 ═══════════════
    {
      const b = await boot({ llm: () => fail(GONE) });
      await b.turn('문이 열리며 화살이 스쳤다.');
      // 걸어 둔 액션은 그대로 이어진다 — 결과는 처음부터 온 것과 같고 무장만 남는다
      b.strip += '<span class="sim-hit sim-hitact-rest"></span>'; await b.press('sim-hitact-rest'); await until(() => b.snap('out', 1).meta.armed.rest);
      b.llm = () => ok({ hp: -5, gold: 7 });
      ck('무장한 뒤에도 알림이 남아 있다', /sim-hitaux-again/.test(String(b.strip)), J(b.strip));
      await b.press('sim-hitaux-again'); await until(() => !b.snap('out', 1).meta.auxMiss); await sleep(40);
      const s = b.snap('out', 1), t = JSON.parse(J(want)); t.meta.armed = { rest: true };
      ck('★ 걸어 둔 액션은 남고 나머지는 처음부터 온 것과 같다', J(s) === J(t), J(s.meta.armed) + J(s.vars));
    }
    {
      const b = await boot({ llm: () => fail(GONE) });
      await b.turn('문이 열리며 화살이 스쳤다.');
      b.strip += '<span class="sim-hit sim-hitact-buy"></span>'; await b.press('sim-hitact-buy'); await until(() => b.snap('out', 1).vars.gold === 90);
      b.llm = () => ok({ hp: -5, gold: 7 });
      await b.press('sim-hitaux-again'); await until(() => !b.snap('out', 1).meta.auxMiss); await sleep(40);
      const s = b.snap('out', 1);
      ck('★ 그사이 산 것은 안 사라진다 — 지금 값 위에 얹는다', s.vars.gold === 97 && s.vars.hp === 45 && s.vars.ticks === 1, J(s.vars));
      ck('늦게 얹을 때 물어보는 값도 지금 값이다', /금화[^\n]*현재 90/.test(b.calls.at(-1)), b.calls.at(-1).split('\n').find((l) => /금화/.test(l)));
    }

    {   // 늦게 얹는 입고도 제때 온 답과 같은 곳으로 (v1.58.1) — 상점이 여럿이고 답에 id가 없으면, 부탁한 곳(열린 곳)이 아니라 먼저 적힌 닫힌 곳에 들어갔다
      const S = JSON.parse(J(SCHEMA)); S.vars.push({ id: 'bag', label: '소지품', type: 'list', init: [], maxItems: 9 });
      S.shops = [['night', 'ticks > 90'], ['day', 'ticks <= 90']].map(([id, when]) => ({ id, label: id, currency: 'gold', buyTo: 'bag', when, categories: ['잡화'], guide: '짧게' }));
      const b = await boot({ schema: S, llm: () => fail(GONE) });
      await b.turn('문이 열렸다.');
      b.strip += '<span class="sim-hit sim-hitact-buy"></span>'; await b.press('sim-hitact-buy'); await until(() => b.snap('out', 1).vars.gold === 90);
      b.llm = () => ok({ hp: -5 }, { shop: { stock: [{ name: '등불', cat: '잡화', price: 10, grade: '일반' }] } });
      await b.press('sim-hitaux-again'); await until(() => !b.snap('out', 1).meta.auxMiss); await sleep(40);
      const s = b.snap('out', 1), n = (id) => s.shops?.[id]?.stock?.length || 0;
      ck('★ 늦게 온 입고도 열린 상점으로 간다', s.vars.gold === 90 && s.vars.hp === 45 && n('day') === 1 && n('night') === 0, J([s.vars, s.shops]));
    }

    // ═══════════════ ⑤ 한 번 더 · 못 읽는 답 ═══════════════
    {
      const c = await boot({ llm: (n) => (n === 1 ? fail('{"error":{"code":503,"message":"The model is overloaded."}}') : ok({ hp: -5, gold: 7 })) });
      await c.turn('문이 열리며 화살이 스쳤다.');
      ck('★ 잠깐 끊긴 것은 알아서 한 번 더 — 알림 없이 들어간다', c.calls.length === 2 && J(c.snap('out', 1)) === J(want) && !/반영되지/.test(String(c.strip)), c.calls.length + J(c.snap('out', 1).vars));
      const d = await boot({ llm: () => fail('fetch failed') });
      await d.turn('문이 열렸다.');
      ck('두 번 다 끊기면 알린다 — 두 번까지만', d.calls.length === 2 && /끊겼어요/.test(String(d.strip)), d.calls.length + J(d.strip));
      const g = await boot({ llm: () => ({ type: 'success', result: '그는 문을 열었다. 참 좋은 장면이네.' }) });
      await g.turn('문이 열렸다.');
      ck('★ JSON이 아닌 답이면 다시 청해 보고, 그래도면 알린다', g.calls.length === 2 && g.snap('out', 1).meta.auxMiss?.kind === 'garbled' && /읽을 수 없/.test(String(g.strip)), g.calls.length + J(g.strip));
      const h = await boot({ llm: () => ({ type: 'success', result: "I'm sorry, but I can't assist with that." }) });
      await h.turn('문이 열렸다.');
      ck('거절한 답은 거절이라고', h.snap('out', 1).meta.auxMiss?.kind === 'refuse' && /거절/.test(String(h.strip)), J(h.strip));
      const z = await boot({ llm: () => ok({}) });
      await z.turn('아무 일도 없었다.');
      ck('바뀐 것이 없다는 답은 실패가 아니다', !z.snap('out', 1).meta.auxMiss && !/반영되지/.test(String(z.strip)), J(z.strip));
      const y = await boot({ llm: () => { throw new Error('socket hang up'); } });
      await y.turn('문이 열렸다.');
      ck('호출이 던져도 알린다', y.snap('out', 1).meta.auxMiss?.kind === 'down', J(y.snap('out', 1).meta.auxMiss));
    }

    // ═══════════════ ⑥ 새로고침 · 다음 전송 · 최초설정 · 그림만 쓰는 봇 · 끈 봇 ═══════════════
    {
      const s1 = new Map(), e1 = await boot({ llm: () => fail(GONE), store: s1 });
      await e1.turn('문이 열리며 화살이 스쳤다.');
      const e2 = await boot({ llm: () => ok({ hp: -5, gold: 7 }), store: s1, chat: e1.chat });
      ck('★ 새로고침해도 알림이 남는다', /반영되지 않았어요/.test(String(e2.strip)) && /sim-hitaux-again/.test(String(e2.strip)), J(e2.strip));
      await e2.press('sim-hitaux-again'); await until(() => !e2.snap('out', 1).meta.auxMiss);
      ck('★ 새로고침한 뒤에 받아도 같은 상태', J(e2.snap('out', 1)) === J(want), J(e2.snap('out', 1).vars));
    }
    {
      const f = await boot({ llm: () => fail(GONE) });
      await f.turn('문이 열렸다.');
      f.llm = () => ok({ hp: -5 });
      await f.turn('안으로 들어갔다.', '들어간다');
      ck('다음 말을 보내면 표식이 안 넘어간다', !f.snap('send', 2).meta.auxMiss && !f.snap('out', 3).meta.auxMiss && !/반영되지/.test(String(f.strip)), J(f.strip));
      // 도는 사이 다음 말을 보냈으면 늦게 온 답은 버린다
      const g = await boot({ llm: () => fail(GONE) });
      await g.turn('문이 열렸다.');
      let late; g.llm = () => new Promise((res) => { late = () => res(ok({ hp: -9 })); });
      await g.press('sim-hitaux-again'); await until(() => !!late);
      g.chat.message.push({ role: 'user', data: '들어간다' });
      await g.hooks.beforeRequest([{ role: 'user', content: '들어간다' }], 'model');
      late(); await sleep(80);
      ck('★ 도는 사이 다음 말을 보냈으면 늦은 답은 버린다', g.snap('out', 1).vars.hp === 50 && g.snap('send', 2).vars.hp === 50, J(g.snap('out', 1).vars));
    }
    {
      const S = { ...SCHEMA, setup: { presets: [], ai: { enabled: true, vars: ['hp', 'gold'] } } };
      const val = { type: 'success', result: J({ values: { hp: 80, gold: 500 }, reasons: {} }) };
      const g0 = await boot({ schema: S, llm: () => val }); await g0.turn('부자로 시작한다.');
      const g1 = await boot({ schema: S, llm: () => fail(GONE) }); await g1.turn('부자로 시작한다.');
      ck('★ 최초설정이 실패해도 알린다', g1.snap('out', 1).meta.auxMiss?.kind === 'gone' && /sim-hitaux-again/.test(String(g1.strip)), J(g1.strip));
      g1.llm = () => val; await g1.press('sim-hitaux-again'); await until(() => !g1.snap('out', 1).meta.auxMiss);
      ck('★ 최초설정도 다시 받는다', g1.snap('out', 1).vars.gold === 500 && J(g1.snap('out', 1)) === J(g0.snap('out', 1)), J(g1.snap('out', 1).vars));
    }
    {
      const S = { simcore: '0.1', meta: { name: '제안만' }, vars: [], suggest: { count: 2 } };
      const g = await boot({ schema: S, llm: () => fail(GONE) }); await g.turn('문이 열렸다.');
      ck('변수 없는 봇 — 상태창 말 대신 빠진 것을 말한다', /빠졌을 수 있어요/.test(String(g.strip)) && !/상태창/.test(String(g.strip)), J(g.strip));
      const off = await boot({ arg: 'off', llm: () => fail(GONE) }); await off.turn('문이 열렸다.');
      ck('보조를 꺼 둔 봇은 조용하다', off.calls.length === 0 && !off.snap('out', 1).meta.auxMiss && !/반영되지/.test(String(off.strip)), J(off.strip));
      const nc = await boot({ click: false, llm: () => fail(GONE) }); await nc.turn('문이 열렸다.');
      ck('클릭 권한이 없으면 안 눌리는 단추 대신 패널 자리를 말한다', !/sim-hitaux-again/.test(String(nc.strip)) && /SimCore/.test(String(nc.strip)) && /마지막 응답 다시 반영/.test(String(nc.strip)), J(nc.strip));
    }

    {
      // 멀쩡한 응답도 다시 물을 수 있다(패널의 [마지막 응답 다시 반영]) — 앞의 답 위에 또 얹지 않는다. 단추 대신 같은 클래스를 눌러 본다
      const p = await boot({ llm: () => ok({ hp: -5, gold: 7 }) }); await p.turn('문이 열리며 화살이 스쳤다.');
      p.llm = () => ok({ hp: -2 }); p.strip = '<span class="sim-hit sim-hitaux-again"></span>';
      await p.press('sim-hitaux-again'); await until(() => p.snap('out', 1).vars.hp !== 45); await sleep(40);
      ck('★ 멀쩡한 응답을 다시 물으면 앞의 답을 갈아 끼운다 — 두 번 세지 않는다', p.snap('out', 1).vars.hp === 48 && p.snap('out', 1).vars.gold === 100 && p.snap('out', 1).vars.ticks === 1, J(p.snap('out', 1).vars));
      p.llm = () => fail(GONE); p.strip = '<span class="sim-hit sim-hitaux-again"></span>'; p.alerts.length = 0;
      await p.press('sim-hitaux-again'); await until(() => p.alerts.length);
      ck('그러다 실패하면 값은 그대로 두고 까닭만 말한다', p.snap('out', 1).vars.hp === 48 && !p.snap('out', 1).meta.auxMiss && /없는 모델/.test(p.alerts[0]), J(p.alerts));
      const q = await boot({ chat: { id: 'ch0', message: [{ role: 'user', data: '안녕' }] } }); q.strip = '<span class="sim-hit sim-hitaux-again"></span>';
      await q.press('sim-hitaux-again'); await until(() => q.alerts.length);
      ck('응답이 없으면 없다고', /다시 반영할 응답이 없어요/.test(q.alerts[0]) && q.calls.length === 0, J(q.alerts));
    }
    {
      // VN — 장소가 바뀌면 배경이 다시 그려져야 한다. 리수는 글이 바뀌어야 그 메시지를 다시 그린다
      const S = { simcore: '0.1', meta: { name: '무대' }, vars: [{ id: 'place', label: '장소', type: 'enum', init: '산장', enum: ['산장', '숲길'] }, { id: 'n', label: '수', type: 'int', init: 0, min: 0, max: 9 }], updater: { allow: [{ id: 'place' }, { id: 'n' }] },
        assets: { by: 'main', packs: [{ id: 'p', format: '{who}.{mood}', slots: [{ id: 'who', values: ['rose'] }, { id: 'mood', values: ['default', 'smile'], fallback: 'default' }] }] },
        vn: { on: true, names: { rose: '로제' }, bg: { pattern: 'bg.{place}', places: { 산장: 'home', 숲길: 'forest' }, placeVar: 'place' } } };
      const v = await boot({ schema: S, llm: () => fail(GONE) }); const o = await v.turn('<img="rose.smile">\n"숲길로 왔어요."');
      v.llm = () => ok({ place: '숲길' }); await v.press('sim-hitaux-again'); await until(() => v.snap('out', 1) && !v.snap('out', 1).meta.auxMiss); await sleep(60);
      ck('★ VN — 장소가 바뀌면 그 메시지를 다시 그리게 한다(글자는 그대로)', v.snap('out', 1).vars.place === '숲길' && v.chat.message[1].data !== o && v.chat.message[1].data.trim() === o, J(v.chat.message[1].data));
      const v2 = await boot({ schema: S, llm: () => fail(GONE) }); const o2 = await v2.turn('<img="rose.smile">\n"안녕하세요."');
      v2.llm = () => ok({ n: 1 }); await v2.press('sim-hitaux-again'); await until(() => !v2.snap('out', 1).meta.auxMiss); await sleep(60);
      ck('VN — 무대가 그대로면 글을 안 건드린다', v2.snap('out', 1).vars.n === 1 && v2.chat.message[1].data === o2, J(v2.chat.message[1].data));
    }

    // ═══════════════ ⑦ 추론 모델의 생각 ═══════════════
    {
      ck('생각 떼기 — 맨 앞의 것만, 본문은 글자 그대로', E.dropThoughts('<Thoughts>\n3월 7일이다.\n</Thoughts>\n문이 열렸다.') === '문이 열렸다.' && E.dropThoughts('문이 <Thoughts>x</Thoughts> 열렸다.') === '문이 <Thoughts>x</Thoughts> 열렸다.', J(E.dropThoughts('<Thoughts>\n3월 7일이다.\n</Thoughts>\n문이 열렸다.')));
      ck('닫히지 않은 생각은 그대로 둔다', E.dropThoughts('<Thoughts>\n끊겼') === '<Thoughts>\n끊겼', '');
      ck('빈 글 · 없는 글', E.dropThoughts('') === '' && E.dropThoughts(null) === '', '');
      const t = await boot({ llm: () => ok({ hp: -5, gold: 7 }) });
      const T = '<Thoughts>\n**Planning**\n\n지금은 3월 7일이고 금화를 900 준다.\n</Thoughts>\n';
      const o = await t.turn(T + '문이 열리며 화살이 스쳤다.');
      ck('★ 보조에게는 벌어진 일만 간다', !/3월 7일|Planning/.test(t.calls[0]) && /화살이 스쳤다/.test(t.calls[0]), t.calls[0].slice(-600));
      ck('★ 저장되는 글에는 생각이 그대로 남는다', o === T + '문이 열리며 화살이 스쳤다.\n\n⟦simcore:1⟧', J(o));
      const S2 = { ...SCHEMA, updater: { ...SCHEMA.updater, contextTurns: 3 } };
      const u = await boot({ schema: S2, llm: () => ok({}), chat: { id: 'ch0', message: [{ role: 'user', data: '하나' }, { role: 'char', data: T + '첫 장면.\n\n⟦simcore:1⟧' }, { role: 'user', data: '둘' }] } });
      await u.turn('둘째 장면.');
      ck('앞선 대화에서도 뗀다', /첫 장면/.test(u.calls[0]) && !/3월 7일/.test(u.calls[0]), u.calls[0].slice(0, 900));
    }
  } catch (e) { R.push([false, '예외', e.stack]); }
  console.log = log;
  const bad = R.filter((r) => !r[0]);
  for (const [okk, n, x] of R) if (!okk) console.log('✗', n, x ? '— ' + String(x).slice(0, 700) : '');
  console.log(`[test-auxmiss] ${R.length - bad.length}/${R.length} 통과`);
  process.exit(bad.length ? 1 : 0);
})();
