// 가짜 리수 (v1.59.0) — 플러그인을 통째로 띄우고 리수가 하는 순서대로 훅을 부른다. 포켓리스 1.8.1 소스 · 리스바드 1.1.11 번들에서 옮긴 것:
//   보내기 — 글 배열을 먼저 붙잡고 → input 훅 → 유저 글을 넣고 → 그 배열을 채팅에 도로 단다(그사이 플러그인이 글을 고쳤어도 옛 글이 이긴다)
//   생성 — beforeRequest → 비스트리밍: output 훅 → 글을 넣는다 / 스트리밍: 빈 글을 넣고 isStreaming → 조각마다 output 훅 → 내린다. 답은 채팅 id로 찾아간 자리에 쓴다
//   리롤 — 원본을 떠 두고 응답을 뗀 뒤 다시 보낸다. 실패하거나 멈추면 원본(옛 id째)을 되돌린다. 되면 swipes에 쌓는다
//   분기 — 앞 글을 베끼고 숨김 주석(role char)을 단 새 채팅을 맨 앞(0번)에 넣고 그리로 옮긴다
//   그리기(screen) — 글이 달라졌거나 글 수가 바뀌면 끝의 다섯을 다시 그린다. 그린 것은 화면에 남고, 플러그인이 제자리에서 고쳐 쓸 수 있다
//   배경(카드의 bg = 배경 임베딩) — 글과 같은 display 훅을 탄다. 채팅을 옮기거나 화면을 새로 그리면(w.redraw) 비웠다가 다시 채운다. w.bg = 지금 배경의 HTML
// 시계는 둘 중 하나: 진짜 시계(플러그인의 타이머만 speed배 빠르게) / clock: true = 가상 시계 — w.pass(ms) · w.run(약속)이 시계를 밀고, 진짜로는 기다리지 않는다
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(process.env.SIMCORE_BUNDLE || path.resolve(__dirname, '../../simcore.plugin.js'), 'utf8');
const LORE = SRC.match(/const SCHEMA_LORE_COMMENT = '([^']+)'/)[1];
const J = JSON.stringify, C = (x) => (x === undefined ? undefined : JSON.parse(J(x)));
const rawTimeout = setTimeout, rawInterval = setInterval, rawClear = clearTimeout, rawImmediate = setImmediate, rawNow = Date.now.bind(Date), say = console.log.bind(console);
let speed = 1, skew = 0, clock = null, live = null, script = null, ids = 0;
const later = (f, ms, every) => { const h = { mine: true, at: clock.now + Math.max(0, ms || 0), n: ++clock.n, f, every: every ? Math.max(1, ms || 0) : 0 }; clock.q.add(h); return h; };
global.setTimeout = (f, ms, ...a) => (clock ? later(() => f(...a), ms) : rawTimeout(f, (ms || 0) / speed, ...a));
global.setInterval = (f, ms, ...a) => (clock ? later(() => f(...a), ms, true) : rawInterval(f, Math.max(10, (ms || 0) / speed), ...a));
global.clearTimeout = global.clearInterval = (h) => { if (h?.mine) clock?.q.delete(h); else rawClear(h); };
Date.now = () => (clock ? clock.now : rawNow() + skew);
console.log = (...a) => { const s = a.map(String).join(' '); if (!s.startsWith('[simcore]')) return say(...a); if (live) live.log.push(s); if (process.env.V) say('   ' + s); };
const breathe = () => new Promise((r) => rawImmediate(r));   // 밀린 약속이 다 풀릴 때까지
/** 가상 시계의 다음 타이머 하나를 돌린다 — until보다 뒤면 안 돌리고 false */
const step = (until) => { let h = null; for (const x of clock.q) if (!h || x.at < h.at || (x.at === h.at && x.n < h.n)) h = x; if (!h || h.at > until) return false; clock.now = Math.max(clock.now, h.at); if (h.every) { h.at += h.every; h.n = ++clock.n; } else clock.q.delete(h); h.f(); return true; };
const sleep = (ms) => new Promise((r) => (clock ? later(r, ms) : rawTimeout(r, ms)));
const until = async (f, ms = 4000) => { const t = rawNow(); while (rawNow() - t < ms) { if (await f()) return true; await new Promise((r) => rawTimeout(r, 2)); } return false; };
const ok = (changes, more = {}) => ({ type: 'success', result: J({ changes, reasons: {}, ...more }) });
const fail = (t) => ({ type: 'fail', result: t });
const text = (h) => String(h).replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const el = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [], appendChild() {}, append() {}, remove() {}, setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });

/** opts: schema · chars [{ schema, chats, lore, … }] · store · llm(횟수, 글들) · arg(보조 경로) · click(화면 조작 허락) · screen(화면까지) · without(이 리수에 없는 API 이름들) · back(false = 배경을 안 그리는 리수, 숫자 = 그만큼 늦게) · speed | clock · crash(앞 판을 정리 없이 죽인다) */
async function boot({ schema, chars = [{}], store = new Map(), llm = () => ok({}), arg = 'aux', click = true, screen = false, without = [], back = true, speed: sp = 10, clock: virtual = false, crash = false } = {}) {
  if (live?.unload && !crash) { try { await live.unload(); } catch { /* 앞 판 정리 */ } }
  speed = sp; skew = 0; clock = virtual ? { now: clock?.now ?? 1.8e12, n: 0, q: new Set() } : null;
  const w = { store, llm, arg, log: [], alerts: [], calls: [], strip: null, buttons: new Map(), sel: 0, busy: false, sent: null, reads: 0, lag: 0, db: { personas: [], selectedPersona: 0, modules: [], enabledModules: [] },
    chars: chars.map((c, i) => ({ chaId: c.chaId || 'c' + i, name: c.name || '봇' + i, triggerscript: c.triggerscript || [], globalLore: c.schema === null ? [] : [{ comment: LORE, content: J(c.schema || schema) }, ...(c.lore || [])],
      chats: C(c.chats || [{ id: 'A', message: [] }]), chatPage: c.chatPage || 0, additionalAssets: c.assets || [], backgroundHTML: c.bg, firstMessage: c.firstMessage, desc: c.desc })) };
  live = w;
  w.cur = () => w.chars[w.sel]; w.chat = () => w.cur().chats[w.cur().chatPage];
  const hooks = w.hooks = {}, id = () => 'm' + (++ids);
  // ── 시계 ──
  /** 이만큼 흐른다 (가상 시계) */
  w.pass = async (ms) => { const to = clock.now + ms; await breathe(); while (step(to)) await breathe(); clock.now = to; };
  /** 약속이 끝날 때까지 시계를 민다 — 오래도록(max) 안 끝나면 던진다 */
  w.run = async (p, max = 900000) => { let out = null; p.then((v) => { out = { v }; }, (e) => { out = { e }; }); const to = clock.now + max; await breathe(); while (!out) { if (!step(to)) throw new Error('끝나지 않는다: ' + String(p.what ?? '')); await breathe(); } if (out.e) throw out.e; return out.v; };
  // ── 화면 ── 글 열쇠 → { sig, html }
  const dom = w.dom = new Map(), painting = new Set();
  let backSig = null; w.gui = 0; w.bg = ''; w.backs = 0;
  const paintBack = () => {
    const me = w.cur(), sig = back === false || !me.backgroundHTML ? '' : [me.chaId, w.gui, me.backgroundHTML].join('|');
    if (sig === backSig) return;
    backSig = sig; w.bg = ''; if (!sig) return;
    w.backs++;
    const p = (async () => { if (typeof back === 'number') await sleep(back); const h = await hooks.display(me.backgroundHTML); if (backSig === sig) w.bg = h; })(); painting.add(p); p.finally(() => painting.delete(p));
  };
  /** 화면을 통째로 새로 그린다 (ReloadGUIPointer) */
  w.redraw = () => { w.gui++; w.paint(); };
  w.paint = () => {
    if (!screen || !hooks.display || live !== w) return;
    paintBack();
    const me = w.cur(), ch = w.chat(), total = ch.message.length, seen = new Set();
    const put = (key, sig, data) => {
      seen.add(key); const old = dom.get(key); if (old?.sig === sig) return;
      const cell = { sig, html: old?.html ?? '' }; dom.set(key, cell);
      const p = hooks.display(data).then((h) => { if (dom.get(key) === cell) cell.html = h; }); painting.add(p); p.finally(() => painting.delete(p));
    };
    if (me.firstMessage && total < 30) put(`greet|${me.chaId}|${ch.id}`, `${total < 5 ? total : 0}|${w.gui}`, me.firstMessage);
    ch.message.forEach((m, i) => { m.chatId ??= id(); if (i >= total - 30 && !m.isComment) put([me.chaId, ch.id, m.chatId, i, m.swipeId ?? 0, m.swipes?.length ?? 0].join('|'), `${i > total - 6 ? total : 0}|${w.gui}|${m.data}`, m.data); });
    for (const k of [...dom.keys()]) if (!seen.has(k)) dom.delete(k);
  };
  w.painted = async () => { while (painting.size) await Promise.all([...painting]); };
  let due = false; const repaint = () => { if (due) return; due = true; Promise.resolve().then(() => { due = false; w.paint(); }); };
  const windowOf = (cell, uid) => { const head = `<div class="sim-status" id="simst-${uid}">`, a = cell.html.indexOf(head), b = cell.html.lastIndexOf('</div>'); return a < 0 ? null : { matches: async (q) => q === `#simst-${uid}` && cell.html.includes(head), getClassName: async () => 'sim-status', querySelector: async () => null, getInnerHTML: async () => cell.html.slice(a + head.length, b), setInnerHTML: async (h) => { cell.html = cell.html.slice(0, a + head.length) + h + '</div>'; } }; };
  /** 화면에 보이는 글들 — [{ i, text, html }] (i = 글 번호, 인사말은 -1) */
  w.screen = () => [...dom].map(([k, c]) => ({ i: k.startsWith('greet|') ? -1 : Number(k.split('|')[3]), text: text(c.html), html: c.html }));
  // 누를 수 있는 것 — 조작줄과 화면의 상태창에 있는 sim-hit. 좌표로 찾는다
  const hits = () => [w.strip ?? '', ...[...dom.values()].map((c) => c.html)].flatMap((h) => [...String(h).matchAll(/class="([^"]*\bsim-hit [^"]+)"/g)].map((m) => m[1]));
  const named = (cls, name) => cls.split(' ').some((c) => c.replace(/^x-risu-/, '') === name);   // 제자리에서 고쳐 쓴 창에는 리수의 접두가 붙어 있다
  const box = (cls, i) => ({ getClassName: async () => cls, getBoundingClientRect: async () => ({ left: 0, right: 100, top: i * 10, bottom: i * 10 + 9, width: 100, height: 9 }) });
  const list = (xs) => ({ length: async () => xs.length, at: async (i) => xs[i] });
  const doc = { addEventListener: async (_, f) => { w.onClick = f; }, querySelector: async () => null, querySelectorAll: async (q) => { const uid = /^#simst-(\w+)$/.exec(q)?.[1]; return list(uid ? [...dom.values()].map((c) => windowOf(c, uid)).filter(Boolean) : /sim-hit"/.test(q) ? hits().map(box) : []); } };
  global.Risuai = {
    getCharacter: async () => { const c = C({ ...w.cur(), chats: undefined }); if (w.lag) await sleep(w.lag); return c; }, getCharacterFromIndex: async (i) => (w.chars[i] ? C({ ...w.chars[i], chats: undefined }) : null),
    setCharacter: async (c) => { const o = w.cur(); w.chars[w.sel] = { ...C(c), chats: o.chats, chatPage: o.chatPage }; repaint(); },
    getCurrentCharacterIndex: async () => w.sel, getCurrentChatIndex: async () => w.cur().chatPage,
    getChatFromIndex: async (a, b) => { w.reads++; return C(w.chars[a]?.chats[b]) ?? null; }, setChatToIndex: async (a, b, c) => { if (w.chars[a]?.chats[b]) { w.chars[a].chats[b] = C(c); repaint(); } },
    getDatabase: async () => C(w.db), registerButton: async (o, f) => { w.buttons.set(o.id ?? o.location, f); }, unregisterUIPart: async (k) => { w.buttons.delete(k); }, registerSetting: async () => {},
    addRisuReplacer: async (k, f) => { hooks[k] = f; }, addRisuScriptHandler: async (k, f) => { hooks[k] = f; }, onUnload: async (f) => { w.unload = f; },
    showContainer: async () => {}, hideContainer: async () => {}, alert: async (t) => { w.alerts.push(String(t)); }, getArgument: async (k) => (k === 'aux_model_mode' ? w.arg : 'off'),
    getRootDocument: async () => (click ? doc : null), setChatPanel: async (h) => { w.strip = h; }, runLLMModel: async ({ messages }) => { w.calls.push(messages.map((m) => m.content).join('\n')); return w.llm(w.calls.length, messages); },
    pluginStorage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, keys: async () => [...store.keys()] },
  };
  for (const k of without) delete global.Risuai[k];
  global.document = { createElement: el, getElementById: () => null, body: el(), head: el(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  global.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  (script ??= new vm.Script('((Risuai) => {' + SRC + '\n})')).runInThisContext()(global.Risuai);   // 한 번만 해석해 두고 다시 띄운다. 리수는 판마다 제 것 — 앞 판의 남은 타이머가 새 판을 읽지 않게
  const up = () => w.log.some((l) => l.includes('플러그인 초기화 완료'));
  if (clock) { for (let k = 0; k < 50 && !up(); k++) await breathe(); } else await until(up);
  if (!up()) throw new Error('플러그인이 안 떴다: ' + w.log.slice(-3).join(' | '));
  w.paint();

  // ── 리수가 하는 일 ──
  /** 생성 — how: { stream, fail(오류로 끝남), stopAt(몇째 조각 전에 정지), build(프롬프트를 짜는 동안 기다릴 약속), hold(첫 글자 전에 기다릴 약속), at(조각 번호) → 약속, chunks, gap } */
  w.generate = async (reply, how = {}) => {
    const me = w.cur(), chat = w.chat(), at = () => me.chats.find((c) => c === chat || (c.id != null && c.id === chat.id)) ?? chat;
    w.busy = true;
    try {
      for (const m of at().message) m.chatId ??= id();
      const prompt = [{ role: 'system', content: w.sys ?? '메인 프롬프트' }, ...at().message.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.data }))];
      if (how.build) await how.build;
      w.sent = hooks.beforeRequest ? await hooks.beforeRequest(prompt, 'model') : prompt;
      if (how.hold) await how.hold;
      if (how.fail) return false;
      const put = (data) => { const m = { role: 'char', data, chatId: id(), time: Date.now() }; at().message.push(m); w.paint(); return at().message.length - 1; };
      if (!how.stream) { put(await hooks.output(reply)); return true; }
      const n = how.chunks || 4; at().isStreaming = true; const i = put('');
      for (let k = 1; k <= n; k++) {
        if (how.stopAt === k) { at().isStreaming = false; return false; }
        const out = await hooks.output(reply.slice(0, Math.ceil(reply.length * k / n))); at().message[i].data = out; w.paint();
        if (how.at) await how.at(k); if (how.gap !== 0) await sleep(how.gap ?? 2);
      }
      at().isStreaming = false; return true;
    } finally { w.busy = false; w.paint(); }
  };
  w.send = async (say, reply, how = {}) => {
    if (w.busy) throw new Error('생성 중에는 못 보낸다');
    const me = w.cur(), page = me.chatPage, cha = me.chats[page].message, data = await hooks.input(say);
    cha.push({ role: 'user', data, chatId: id(), time: Date.now() }); me.chats[page].message = cha; w.paint();
    return w.generate(reply, how);
  };
  w.reroll = async (reply, how = {}) => {
    const me = w.cur(), cid = w.chat().id, chat = () => me.chats.find((c) => c.id === cid), orig = C(chat().message), cha = C(chat().message), tail = [];
    while (cha.length && (cha.at(-1).isComment || cha.at(-1).disabled)) tail.unshift(cha.pop());
    const old = cha.at(-1), swipes = old.swipes ? [...old.swipes] : [old.data];
    while (cha.length && cha.at(-1).role !== 'user') cha.pop();
    chat().message = cha; w.paint();
    if (!await w.generate(reply, how)) { chat().message = orig; w.paint(); return false; }
    const now = chat().message.at(-1); now.swipes = [...swipes, now.data]; now.swipeId = now.swipes.length - 1;
    chat().message.push(...tail); w.paint(); return true;
  };
  w.swipe = (k) => { const m = w.chat().message.findLast((x) => x.role === 'char' && !x.isComment); m.swipeId = k; m.data = m.swipes[k]; w.paint(); };
  w.branch = (i) => { w.gui++; const c = C(w.chat()), from = c.id; c.id = 'br' + (++ids); delete c.isStreaming; c.message = c.message.slice(0, i + 1).map((m) => ({ ...m, chatId: id() })); c.message.push({ role: 'char', isComment: true, disabled: true, chatId: id(), data: `{{specialcomment::branchedfrom::${from}::채팅::x::}}` }); w.cur().chats.unshift(c); w.cur().chatPage = 0; w.paint(); return c; };
  w.newChat = (cid) => { w.gui++; w.cur().chats.unshift({ id: cid, message: [] }); w.cur().chatPage = 0; w.paint(); };
  w.go = (ca, ci = 0) => { w.gui++; w.sel = ca; w.chars[ca].chatPage = ci; w.paint(); };
  /** 글을 지우거나 고친다 */
  w.edit = (f) => { f(w.chat().message); w.paint(); };
  // ── 들여다보기 ──
  w.settle = async (ms = 15) => { await globalThis.__simcoreDrainTurn(); await sleep(ms); };
  w.show = async (i) => text(await hooks.display(w.chat().message[i].data));
  w.key = (cid = w.chat().id, ca = w.sel) => `sim:${w.chars[ca].chaId}:${cid}`;
  w.snap = (phase, i, key = w.key()) => { const raw = store.get(`${key}:${phase}:${i}`); return raw ? JSON.parse(raw) : null; };
  w.session = () => globalThis.__simcoreProfile.state().session;
  w.vars = () => w.session()?.current.vars;
  w.has = (name) => hits().some((c) => named(c, name));
  /** 보이는 단추를 누른다. 없으면 false */
  w.tap = (name) => { const i = hits().findIndex((c) => named(c, name)); if (i >= 0) w.onClick({ button: 0, clientX: 5, clientY: i * 10 + 4 }); return i >= 0; };
  w.press = async (name, ms = 30) => { if (!w.tap(name)) return false; await sleep(ms); return true; };
  /** 상태창의 액션 단추 — 조작줄에 그 단추를 걸고 누른다 */
  w.act = async (a) => { w.alerts.length = 0; w.strip = `<span class="sim-hit sim-hitact-${a}"></span>`; await w.press('sim-hitact-' + a); await sleep(10); return w.alerts.slice(); };
  w.wait = (ms) => { skew += ms; };
  w.speed = (n) => { speed = n; };
  return w;
}

module.exports = { boot, ok, fail, text, sleep, until, J, C, LORE, SRC };
