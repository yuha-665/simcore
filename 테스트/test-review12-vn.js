const __P = (...p) => require('path').resolve(__dirname, ...p);
// 2026-12 점검 — 메시지 화면(VN 무대 · 소리 · 누르는 단추)에서 나온 것들. 플러그인을 통째로 진짜 크롬에 띄우고 유저가 겪는 순서 그대로 놀려 본다.
// 리수는 흉내지만 여기서 탈이 났던 네 가지는 진짜처럼 군다:
//   · 앞에 그린 HTML과 새 HTML의 **달라진 것만** 화면에 옮긴다 — 플러그인이 화면에서 바꾼 클래스는 양쪽이 같으면 그대로 남는다
//   · 요소는 껍데기로만 준다 — 부르기 하나가 왕복 하나고, 놓아 줄 때까지 붙들고 있고, 놓은 것을 부르면 거절한다
//   · sendChat은 생성이 끝나야 돌아온다 · 입력창은 채팅 위에 고정돼 글을 덮는다
// 원래 리수(웹 · 포켓리스)처럼 글이 바뀔 때마다 통째로 새로 그리는 화면도 있다(whole).
// 플레이라이트가 없으면 크롬 시험은 건너뛴다.
const fs = require('fs'), J = JSON.stringify, R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), eq = (n, a, b) => ck(n, J(a) === J(b), `${J(a)} ≠ ${J(b)}`);
const kit = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), { MD, CORE, findPlaywright, launch } = new Function('require', '__dirname', `${kit.slice(0, kit.indexOf('const tag = (w, t)'))}\nreturn { MD, CORE, findPlaywright, launch };`)(require, __dirname);
(0, eval)(`${CORE}\n;globalThis.__SC = SimCore;`);
const vn = __SC.require('vn'), { validateSchema } = __SC.require('validate'), { decodeHitClass, renderStatusHtml } = __SC.require('render'), engine = __SC.require('engine');

// ── 시험 봇 ──
const WHO = ['ann', 'bea'], EMO = ['calm', 'smile', 'wow', 'sad'], NAMES = [...WHO.flatMap((w) => EMO.map((e) => `${w}.${e}`)), 'bg.home.day', 'se_pop.mp3'];
const BOT = (o = {}) => ({
  simcore: '0.1', meta: { name: '화면 점검' }, vars: [{ id: 'hp', label: '체력', type: 'int', init: 5, min: 0, max: 99 }, { id: 'loc', label: '장소', type: 'enum', enum: ['집', '숲'], init: '집' }],
  actions: [{ id: 'rest', label: '쉬기', mode: 'oneshot', effects: [{ set: 'hp', expr: 'hp + 1' }] }, { id: 'nap', label: '낮잠', mode: 'oneshot', instant: true, effects: [{ set: 'hp', expr: 'hp + 1' }] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: WHO }, { id: 'emo', values: EMO }] }] },
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }] }] }, promptState: { template: '체력 {hp}' }, updater: { allow: [] },
  vn: { on: true, layout: 'center', read: 'click', actions: ['rest'], names: { ann: '앤', bea: '비' }, bg: { placeVar: 'loc', places: { 집: 'home' }, times: [{ word: 'day', when: 'true' }] }, ...(o.vn || {}) }, ...(o.top || {}),
});
const say = (...l) => l.map(([w, e, t]) => `<img="${w}.${e}">\n\n"${t}"`).join('\n\n');
const CFG = vn.vnConfig(BOT()), PACKS = BOT().assets.packs, SET = __SC.require('assets').assetNameSet(NAMES);
const draw = (text, o = {}) => vn.renderVnMessage(text, { cfg: CFG, n: 1, assetSet: SET, picks: new Map(), packs: PACKS, startWords: null, endWords: { place: 'home', time: 'day', weather: '' }, endPlace: '집', prevChars: [], statusHtml: '<div class="sim-status">상태</div>', buttons: [{ label: '단추' }], fsOk: true, ...o });
/** 묶음마다 [보일 층, 읽을 글] — 우리가 넣은 상자는 뺀다 */
const pagesOf = (text) => { const h = draw(text), t = h.html.split(/<div class="sim-vn-pg sim-vn-pg-\d+[^"]*">/).slice(1).map((x) => x.split('<div class="sim-status">')[0].replace(/<div class="sim-vn-(?:gap|cut|who|inline)">.*?<\/div>/g, '').replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim()); return h.pages.map((p, i) => [p.layer, t[i]]); };

// ── 묶음 ── 말줄임표뿐인 대사가 구분선처럼 다음 글에 붙어, 두 사람의 말이 한 쪽에 뭉쳤다
{
  const n = (x) => pagesOf(`가.\n\n${x}\n\n나.`).length;
  eq('★ 말줄임표 · 물음표뿐인 대사도 제 그림과 제 쪽이 있다', pagesOf(say(['ann', 'calm', '……'], ['bea', 'calm', '왜 그래?'], ['ann', 'sad', '?!'], ['bea', 'smile', '앉아.'])), [[0, '"……"'], [1, '"왜 그래?"'], [2, '"?!"'], [3, '"앉아."']]);
  eq('★ 따옴표 없는 것도', ['……', '...', '…', '?', '?!', '!!', '“ ”', '~', '～', '♥', '♡♡', '"—"'].filter((x) => n(x) !== 3), []);
  eq('구분선은 다음 글에 붙는다', ['---', '***', '___', '* * *', '- - -', '◇', '◆ ◆ ◆', '✦', '⁂', '─────', '═══', '※', '☆★☆', '•', '<br>', '<hr>', '&nbsp;', '\u200b', '\ufeff', '✦\ufe0f'].filter((x) => n(x) !== 2), []);
  eq('★ 카드에 없는 그림뿐인 덩이는 빈 쪽이 되지 않는다', pagesOf('가.\n\n<img="ann.angry">\n\n나.\n\n<img="cat.calm">').map((x) => x[1]), ['가.', '나.']);
  eq('진짜 그림은 제 쪽 그대로 · 카드를 못 읽었으면 가리지 않는다', [n('<img src="data:,x">'), draw('가.\n\n<img="cat.calm">\n\n나.', { assetSet: null }).pages.length], [3, 3]);
}
// ── 한 줄로 여닫은 코드 ──
eq('★ 한 줄 ```글```은 울타리가 아니다 — 닫는 줄을 안 붙인다', vn.balanceHtml('가\n\n```[경고] 산소```\n\n나'), '가\n\n```[경고] 산소```\n\n나');
eq('여는 줄뿐인 울타리는 예전처럼 닫는다', ['```\n글', '```js\n글', '~~~\n글', '````\n```\n글'].map((t) => vn.balanceHtml(t)), ['```\n글\n```', '```js\n글\n```', '~~~\n글\n~~~', '````\n```\n글\n````']);
// ── 패널 단추 ── id가 한글이거나 빈칸이 있는 상점은 상태창의 단추를 눌러도 아무 일이 없었다
{
  const S = BOT(), cls = (key) => /class="([^"]*sim-hitopen[^"]*)"/.exec(renderStatusHtml(S, engine.initState(S), null, null, { opens: [{ key, label: 'x' }] }))[1], hit = (key) => decodeHitClass(cls(key).split(' ').map((c) => 'x-risu-' + c).join(' '));
  const odd = ['shop_대장간', 'shop_잡화점', 'shop_black market', 'shop_black bird', 'partytab_일정'].map(hit);
  ck('★ 한글 · 빈칸이 든 id도 단추마다 다른 이름을 갖는다', new Set(odd.map((h) => h?.key)).size === 5 && odd.every((h) => h?.kind === 'open' && h.key !== 'shop_' && h.key !== 'shop_black'), J(odd));
  eq('영문 id는 예전 이름 그대로 — 벌써 그려진 글의 단추도 열린다', ['party', 'shop_store', 'shop_a-b', 'partytab_x'].map(cls).map((c) => /sim-hitopen-(\S+)/.exec(c)[1]), ['party', 'shop_store', 'shop_a-b', 'partytab_x']);
}

const jobs = [];
// ── 크롬 ── 가짜 리수
const PAGE = `
  ${MD.replace('fence = /^ {0,3}(`{3,}|~{3,})/', 'fence = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/')}
  const pre = (c) => (/^(x-risu-|hljs)/.test(c) ? c : 'x-risu-' + c);
  // 부르기 — 답은 늘 다음 차례에 온다
  const mc = new MessageChannel(), queue = []; mc.port1.onmessage = () => queue.shift()(); const hop = () => new Promise((ok) => { if (W.hopMs) { setTimeout(ok, W.hopMs); return; } queue.push(ok); mc.port2.postMessage(0); });
  const N = window.N = { calls: 0, held: 0, by: {}, zero() { this.calls = 0; this.by = {}; } }, count = (k) => { N.calls++; N.by[k] = (N.by[k] || 0) + 1; return hop(); };
  const OF = new WeakMap(), lend = (el, table) => { let open = true; N.held++; const p = new Proxy({}, { get: (_, k) => (k === 'then' || typeof k === 'symbol' ? undefined : k === 'release' ? () => { if (open) { open = false; N.held--; } } : async (...a) => { await count(k); if (!open) { W.dead = (W.dead || 0) + 1; throw new Error('놓은 요소를 불렀다: ' + k); } if (!table[k]) throw new Error('없는 메서드: ' + k); return table[k](el, ...a); }) }); OF.set(p, el); return p; };
  const LIST = { at: (l, i) => (l[i] ? wrap(l[i]) : null), length: (l) => l.length }, clean = (h) => h.replace(/class="([^"]*)"/g, (_, c) => 'class="' + c.split(/\\s+/).filter(Boolean).map(pre).join(' ') + '"');
  const noAsk = (q) => { if (W.noMatches && /:hover/.test(q)) throw new Error('모르는 선택자'); }, asked = (q) => (W.lag > 0 && /:hover/.test(q) ? (W.lag--, q === ':hover' ? '#lag' : 'nothing') : q);   // lag = 아직 앞 자리를 말하는 부르기 몇 번
  const EL = { appendChild: (e, c) => { e.appendChild(OF.get(c)); }, remove: (e) => { e.remove(); }, getParent: (e) => (e.parentElement ? wrap(e.parentElement) : null), addClass: (e, c) => { e.classList.add(c); }, removeClass: (e, c) => { e.classList.remove(c); }, getClassName: (e) => e.className, setClassName: (e, c) => { e.className = c; }, matches: (e, q) => { if (W.noMatches) throw new Error('없는 메서드'); return e.matches(q); },
    getInnerHTML: (e) => e.innerHTML, getOuterHTML: (e) => e.outerHTML, setInnerHTML: (e, h) => { e.innerHTML = clean(h); }, setTextContent: (e, t) => { e.textContent = t; }, setStyleAttribute: (e, v) => { e.setAttribute('style', v); }, getStyleAttribute: (e) => e.getAttribute('style') || '', scrollIntoView: (e, o) => { e.scrollIntoView(o); }, getBoundingClientRect: (e) => e.getBoundingClientRect(),
    querySelector: (e, q) => { noAsk(q); const x = e.querySelector(asked(q)); return x ? wrap(x) : null; }, querySelectorAll: (e, q) => { noAsk(q); return lend([...e.querySelectorAll(asked(q))], LIST); } };
  const wrap = (e) => lend(e, EL), ears = new Map();
  const rootDoc = () => { const d = wrap(document.documentElement); return new Proxy({}, { get: (_, k) => (k === 'createElement' ? async (t) => wrap(document.createElement(t)) : k === 'addEventListener' ? async (t, f, o) => { const g = (e) => f({ type: e.type, clientX: e.clientX, clientY: e.clientY, button: e.button }), id = 'ev' + ears.size; ears.set(id, [t, g, o]); document.addEventListener(t, g, o); return id; } : k === 'removeEventListener' ? async (t, id) => { const x = ears.get(id); if (x) document.removeEventListener(x[0], x[1], x[2]); } : d[k]) }); };
  // 카드 그림 — 이름을 품은 작은 그림. 없는 이름은 빈 글이 된다
  const pic = (n) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="120"><title>' + n + '</title><rect width="80" height="120" fill="#89a"/></svg>');
  const find = (n) => W.names.find((x) => x === n || x.replace(/\\.(mp3|webp)$/, '') === n), url = (n) => { const f = find(n); return !f ? '' : /\\.mp3$/.test(f) ? W.wav : pic(f); };
  // 글 그리기 — 훅 → 카드 정규식 → 마크다운 → 접두. 그다음 앞에 그린 것과 견줘 달라진 것만 옮긴다
  const toHtml = async (t) => mdLike((await W.hook.display(t)).replace(/<img="([^"]*)">/g, (_, n) => (find(n) ? '<img alt="' + n + '" src="' + pic(n) + '" width="60">' : '')).replace(/\\{\\{raw::([^{}]+)\\}\\}/g, (_, n) => url(n)))
    .replace(/<style>([\\s\\S]*?)<\\/style>/g, (_, css) => '<style>' + css.replace(/\\.(-?[a-zA-Z_][\\w-]*)(?=[^{}]*\\{)/g, (m, c) => '.' + pre(c)) + '</style>').replace(/class="([^"]*)"/g, (_, c) => 'class="' + c.split(/\\s+/).filter(Boolean).map(pre).join(' ') + '"');
  const kids = (live, was, now) => { const a = [...was.childNodes], b = [...now.childNodes], l = [...live.childNodes]; if (a.length !== l.length) { live.replaceChildren(...b.map((x) => x.cloneNode(true))); return; }
    b.forEach((x, i) => { if (!a[i]) live.append(x.cloneNode(true)); else if (!a[i].isEqualNode(x)) patch(l[i], a[i], x); }); l.slice(b.length).forEach((x) => x.remove()); };
  const patch = (live, was, now) => { if (was.nodeName !== now.nodeName || live.nodeName !== now.nodeName || (now.nodeType === 1 && was.getAttribute('src') !== now.getAttribute('src'))) { live.replaceWith(now.cloneNode(true)); return; } if (now.nodeType !== 1) { live.nodeValue = now.nodeValue; return; }
    for (const x of [...was.attributes]) if (!now.hasAttribute(x.name)) live.removeAttribute(x.name); for (const x of now.attributes) if (was.getAttribute(x.name) !== x.value) live.setAttribute(x.name, x.value); kids(live, was, now); };
  class Msg { constructor(i) { this.el = document.createElement('div'); this.el.setAttribute('data-chat-index', i); this.el.innerHTML = '<div class="chattext"><span' + (W.whole ? '' : ' data-painter-body=""') + ' style="display:contents"></span></div>'; this.body = this.el.querySelector('span'); this.was = document.createElement('div'); this.no = 0; }
    show(t, key) { const sig = key + '|' + t; if (sig === this.sig) return; this.sig = sig; const no = ++this.no; toHtml(t).then((h) => (W.paintMs ? new Promise((ok) => setTimeout(ok, W.paintMs, h)) : h)).then((h) => { if (no < (this.shown || 0)) return; this.shown = no; const now = document.implementation.createHTMLDocument('').createElement('div'); now.innerHTML = h; if (W.whole) { this.body.innerHTML = h; return; } const y = [...this.body.querySelectorAll('*')].filter((e) => e.scrollTop); const at = y.map((e) => [e, e.scrollTop]); kids(this.body, this.was, now); this.was = now; for (const [e, v] of at) if (e.isConnected && e.scrollTop !== v) e.scrollTop = v; }); } }
  const W = window.W = { chats: [], at: 0, names: [], hook: {}, rep: {}, alerts: [], sent: [], replies: [], panel: false, store: new Map(), buttons: new Map(), busy: false, again: 0 }, live = new Map();
  W.chat = () => W.chats[W.at];
  W.draw = () => { const host = document.querySelector('.msgs'), c = W.chat(), l = c.message, seen = new Set(); let prev = null; const put = (k, i, t, key) => { seen.add(k); let m = live.get(k); if (!m) { live.set(k, m = new Msg(i)); if (prev) prev.after(m.el); else host.prepend(m.el); } prev = m.el; m.show(t, key); };
    put(c.id + ':-1', -1, W.char.firstMessage, l.length < 5 ? l.length : 0); l.forEach((m, i) => { m.id ??= 'm' + Math.random(); put(c.id + ':' + m.id, i, m.data, (i > l.length - 6 ? l.length : 0) + '/' + W.again); }); for (const [k, m] of [...live]) if (!seen.has(k)) { m.el.remove(); m.shown = Infinity; live.delete(k); } W.bar?.(); };
  // 생성 — 스트리밍이면 빈 글을 먼저 넣고 조각마다 출력 훅을 다시 돌린다
  W.generate = async () => { W.busy = true; const c = W.chat(); try { let f = [{ role: 'system', content: '봇' }, ...c.message.map((m) => ({ role: m.role === 'char' ? 'assistant' : 'user', content: m.data }))]; if (W.rep.beforeRequest) f = await W.rep.beforeRequest(f, 'model'); const r = W.replies.shift() || { text: '(답 없음)' }; if (r.wait) await new Promise((ok) => setTimeout(ok, r.wait)); if (r.fail) return;
      if (r.parts) { const m = { role: 'char', data: '' }; c.message.push(m); c.isStreaming = true; W.draw(); for (const x of r.parts) { await new Promise((ok) => setTimeout(ok, r.gap ?? 125)); m.data = await W.hook.output(x); W.draw(); } if (r.hold) await r.hold; if (r.end) m.data = m.data.replace(...r.end); c.isStreaming = false; W.draw(); } else { c.message.push({ role: 'char', data: await W.hook.output(r.text) }); W.draw(); } } finally { W.busy = false; } };
  W.send = async (t) => { W.chat().message.push({ role: 'user', data: t }); W.draw(); await W.generate(); };
  W.reroll = async () => { W.chat().message.pop(); W.draw(); await W.generate(); };
  W.rerolls = 0; W.redo = () => { if (W.busy) return; const go = () => { W.rerolls++; W.job = W.reroll(); }; if (!W.ask) { go(); return; } const d = document.createElement('div'); d.id = 'ask'; d.style.cssText = 'position:fixed;inset:0;z-index:50;background:#000a'; d.innerHTML = '<button style="position:absolute;left:45%;top:40%">확인</button><button style="position:absolute;left:55%;top:40%">취소</button>'; const [y, n] = d.children; y.onclick = () => { d.remove(); go(); }; n.onclick = () => d.remove(); document.body.append(d); };
  W.bar = () => { document.querySelectorAll('.tools').forEach((e) => { if (!W.tools || e.dataset.of !== String(W.chat().message.length - 1) || W.chat().message.at(-1)?.role !== 'char') e.remove(); }); const n = W.chat().message.length - 1, box = W.tools && W.chat().message[n]?.role === 'char' && document.querySelector('[data-chat-index="' + n + '"]'); if (!box || box.querySelector('.tools')) return;
    const t = document.createElement('div'); t.className = 'tools'; t.dataset.of = n; t.innerHTML = '<button class="shrink-0 button-icon-unreroll">‹</button><button class="shrink-0 button-icon-reroll">›</button><button class="shrink-0 button-icon-reroll" data-hotkey-action="reroll">↻</button>'; t.children[1].onclick = () => { W.nexts = (W.nexts || 0) + 1; }; t.children[2].onclick = W.redo; box.append(t); };
  const strip = (h, id) => { const p = document.querySelector('.panels'); p.innerHTML = h ? '<div class="pp" ' + (W.plainStrip ? '' : 'data-plugin-chat-panel="' + id + '"') + '>' + h + '</div>' : ''; };
  window.boot = async (schema, code, o = {}) => {
    Object.assign(W, o); W.char = { chaId: 'c', name: '시험', firstMessage: o.first || '눈이 내리는 아침이다. 이야기를 시작한다.', alternateGreetings: [], globalLore: [{ comment: /const SCHEMA_LORE_COMMENT = '([^']+)'/.exec(code)[1], content: JSON.stringify(schema) }], additionalAssets: W.names.map((n) => [n, 'path/' + n, 'webp']) };
    const ps = W.store, copy = (x) => JSON.parse(JSON.stringify(x));
    const api = { getCharacter: async () => copy(W.char), setCharacter: async () => {}, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => W.at, getChatFromIndex: async (_, i) => (W.chats[i] ? copy(W.chats[i]) : null), setChatToIndex: async (_, i, c) => { const m = W.chats[i]?.message || []; c.message.forEach((x, k) => { x.id = m[k]?.id; }); W.chats[i].scriptstate = c.scriptstate; m.forEach((x, k) => { if (c.message[k]) x.data = c.message[k].data; }); W.draw(); },
      registerButton: async (b, f) => { W.buttons.set(b.id || b.name, f); }, unregisterUIPart: async (id) => { W.buttons.delete(id); }, registerSetting: async () => {}, addRisuReplacer: async (k, f) => { W.rep[k] = f; }, addRisuScriptHandler: async (k, f) => { W.hook[k] = f; }, setChatPanel: async (h, x) => { strip(h, x.id); }, getArgument: async (k) => (W.aux && k === 'aux_model_mode' ? 'aux' : 'off'), onUnload: async (f) => { W.bye = f; }, registerBodyIntercepter: async () => {},
      showContainer: async () => { W.panel = true; document.documentElement.classList.remove('plugin-off'); }, hideContainer: async () => { W.panel = false; document.documentElement.classList.add('plugin-off'); }, alert: async (t) => { W.alerts.push(t); }, runLLMModel: async () => (W.aux ? { type: 'success', result: '{"changes":{},"reasons":{},"suggest":["문을 연다","창밖을 본다"]}' } : { type: 'fail' }), getRootDocument: async () => rootDoc(), readImage: async (p) => { const u = url(p.slice(5)); return u.startsWith('data:image/svg') ? new TextEncoder().encode('<svg/>') : Uint8Array.from(atob(u.split(',')[1]), (c) => c.charCodeAt(0)); },
      sendChat: async (t) => { if (W.busy) throw new Error('A chat is already in progress'); W.sent.push(t); await W.send(t); return true; } };
    document.documentElement.classList.add('plugin-off'); document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.plugin-off :is(#sc-root,#sc-game){display:none!important}' }));   // 플러그인 칸은 진짜 리수에서는 딴 iframe이라 닫히면 통째로 숨는다 — 남아 있으면 채팅의 단추를 덮는다
    window.Risuai = { pluginStorage: { getItem: async (k) => ps.get(k) ?? null, setItem: async (k, v) => { ps.set(k, v); }, removeItem: async (k) => { ps.delete(k); }, keys: async () => [...ps.keys()] } };
    for (const k in api) window.Risuai[k] = async (...a) => { await count('R.' + k); return api[k](...a); };
    window.navigator.clipboard && (navigator.clipboard.writeText = async () => {}); W.t0 = performance.now();
    (0, eval)(code); };
  // 화면에서 읽기
  const X = '.x-risu-', vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  window.top_ = () => [...document.querySelectorAll(X + 'sim-vn-frame')].filter((f) => getComputedStyle(f).position === 'fixed' && vis(f)).at(-1);
  window.see = () => { const f = top_(); if (!f) return null; const pg = [...f.querySelectorAll('[class*="sim-vn-pg-"]')], open = pg.filter(vis), lon = f.querySelector(X + 'sim-vn-lon'), box = f.querySelector(X + 'sim-vn-box').getBoundingClientRect();
    return { n: +/sim-vn-n-(\\d+)/.exec(f.className)[1], no: f.querySelector(X + 'sim-vn-pgno').textContent.trim(), open: open.map((e) => pg.indexOf(e)), text: open.filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > box.top + 6 && r.top < box.bottom - 6; }).map((e) => e.innerText.replace(/\\s+/g, ' ').trim()), more: vis(f.querySelector(X + 'sim-vn-more')), pics: lon ? [...lon.querySelectorAll('img')].map((i) => /title%3E(.*?)%3C/.exec(i.src)?.[1]) : [] }; };
  window.mid = (q, k = -1) => { const e = [...document.querySelectorAll(q)].filter(vis).at(k); if (!e) return null; if (!e.closest(X + 'sim-vn-full')) e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
`;
const FRAME = (bar = '') => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#1c1e22;color:#ddd;font:16px/1.6 "Malgun Gothic",sans-serif}main{position:relative;height:100%;contain:layout}
  .default-chat-screen{height:100%;overflow-y:auto;display:flex;flex-direction:column-reverse}.bar{position:sticky;bottom:0;flex:none;padding:8px;background:#222;z-index:29}.text-input-area{width:100%;height:40px;box-sizing:border-box}.pp{padding:8px;margin:4px 8px;border:1px solid #555}.msgs{padding:12px}</style></head>
  <body><main data-chat-pane><div class="default-chat-screen"><div class="bar">${bar}<div><textarea class="text-input-area"></textarea></div></div>${bar ? '' : '<div class="panels"></div>'}<div><div class="msgs"></div></div></div></main></body></html>`;
const wav = (() => { const n = 1600, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return `data:audio/wav;base64,${b.toString('base64')}`; })();
const SRC = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), DOT = '.x-risu-';
/** 지난 대화 n쌍 — 마커가 있으니 틀이 선다 */
const past = (n, mk = (i) => say(['ann', 'calm', `${i}번째 말`], ['bea', 'smile', '그래'])) => Array.from({ length: n }, (_, i) => [{ role: 'user', data: '다음' }, { role: 'char', data: `${mk(i)}\n\n⟦simcore:${i * 2 + 1}⟧` }]).flat();
const FIVE = say(['ann', 'smile', '첫 대사'], ['bea', 'calm', '둘째 대사'], ['ann', 'calm', '셋째 대사'], ['bea', 'smile', '넷째 대사'], ['ann', 'calm', '다섯째 대사']);

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  setTimeout(() => { console.log('FAIL 너무 오래 걸려 크롬을 닫는다'); b.close().finally(() => process.exit(1)); }, 120000).unref();   // 어디서 멈춰도 크롬은 남기지 않는다
  try {
    const open = async ({ bot = BOT(), chats = [{ id: 'a', message: past(1) }], w = 1280, h = 860, bar = '', names = NAMES, ...o } = {}) => {
      const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text()) && !/before initialization|직접 호출|보조/.test(m.text())) p.errs.push(m.text()); });
      await p.setContent(FRAME(bar)); await p.addScriptTag({ content: PAGE });
      await p.evaluate(([s, code, x]) => boot(s, code, x), [bot, SRC, { chats, names, wav, ...o }]);
      await p.waitForFunction(() => W.hook.display && ears.size, null, { timeout: 9000 }); await p.evaluate(() => W.draw()); await p.waitForTimeout(300); return p;
    };
    const see = (p) => p.evaluate(() => see()), at = (p, q, k) => p.evaluate(([x, i]) => mid(x, i), [q, k]);
    const tap = async (p, q, wait = 300, k = -1) => { const c = await at(p, q, k); if (!c) throw new Error('안 보임: ' + q); await p.mouse.move(...c); await p.mouse.click(...c); if (wait) await p.waitForTimeout(wait); return c; };
    const full = async (p) => { await tap(p, `${DOT}sim-vn-fs`, 0); await p.waitForFunction(() => see(), null, { timeout: 4000 }); await p.waitForTimeout(250); };
    /** 글이 다 켜지기를 기다렸다가 대사창을 한 번 누른다 */
    const next = async (p, wait = 200) => { await p.waitForTimeout(480); await tap(p, `${DOT}sim-vn-full ${DOT}sim-vn-box`, wait); return see(p); };
    const put = (p, r) => p.evaluate((x) => { W.replies.push(x); }, r), send = (p, r, wait = 500) => put(p, r).then(() => p.evaluate(() => { W.job = W.send('다음'); })).then(() => p.waitForTimeout(wait));
    /** 흘러나오는 조각들 — size자씩, 그리고 그림 태그가 막 끝난 자리마다(그 그림의 말은 아직 없는 순간) */
    const parts = (t, size) => [...new Set([...Array.from({ length: Math.ceil(t.length / size) }, (_, i) => Math.min(t.length, (i + 1) * size)), ...[...t.matchAll(/>\n\n/g)].map((m) => m.index + 1)])].sort((a, c) => a - c).map((k) => t.slice(0, k));
    const job = (name, fn) => jobs.push(() => fn().catch((e) => ck(name, false, e.stack.split('\n').slice(0, 3).join(' | '))));
    const PART = process.argv[2];   // 하나만 볼 때: node 테스트/test-review12-vn.js <이름 일부>
    const it = (name, fn) => { if (!PART || name.includes(PART)) job(name, fn); };

    // ── 한 줄로 여닫은 코드 ── 그 줄 하나가 상태창과 단추를 코드로 만들어 버렸다
    it('한 줄 코드', async () => {
      const p = await open({ chats: [{ id: 'a', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: '문이 열렸다.\n\n```[경고] 산소 부족```\n\n"들어가자."\n\n⟦simcore:1⟧' }] }] });
      eq('★ 한 줄 ```글```이 있어도 상태창과 단추 칸이 제자리', await p.evaluate((d) => { const m = document.querySelector('[data-chat-index="1"]'); return [m.querySelectorAll(`${d}sim-status`).length, m.querySelectorAll(`${d}sim-vn-btns`).length, m.querySelectorAll('pre').length]; }, DOT), [1, 1, 0]); await p.close();
    });

    // ── 생성을 부르는 단추 ── 리수의 sendChat은 생성이 끝나야 돌아온다. 그동안 모든 클릭이 최대 30초 먹통이었다
    const START = BOT({ top: { statusUI: { mode: 'auto', start: true, groups: [{ label: '상태', items: [{ var: 'hp' }] }], startText: '시작하자', startTemplate: '<div class="x"><span class="sim-hit sim-hitstart-go">시작</span> <span class="sim-hit sim-hitstart-guide">방법</span></div>' } }, vn: { guide: [{ img: 'ann.smile', text: '“처음이구나.”' }, { img: 'ann.calm', text: '“둘째 장이야.”' }, { img: 'bea.smile', text: '“셋째 장이야.”' }] } });
    it('시작 단추', async () => {
      const p = await open({ bot: START, chats: [{ id: 'a', message: [] }] });
      await p.evaluate((t) => { W.replies.push({ wait: 700, parts: [t], gap: 50, hold: new Promise((ok) => { W.end = ok; }) }); }, FIVE);
      const c = await at(p, `${DOT}sim-hitstart-go`); await p.mouse.move(...c); for (let i = 0; i < 3; i++) { await p.mouse.click(...c); await p.waitForTimeout(150); } await p.waitForFunction((d) => document.querySelector(`${d}sim-vn-frame`), DOT, { timeout: 5000 }); await p.waitForTimeout(400);
      await tap(p, `${DOT}sim-vn-fs`, 700); const on = await see(p); if (on) await next(p);
      eq('★ [시작]을 누른 뒤 생성이 끝나기 전에도 전체화면이 켜지고 쪽이 넘어간다', [await p.evaluate(() => W.busy), !!on, (await see(p))?.no], [true, true, '2 / 5']);
      eq('잇달아 눌러도 한 번만 보낸다 · 알림도 없다', await p.evaluate(() => [W.sent, W.alerts]), [['시작하자'], []]); await p.evaluate(() => W.end()); ck('시작 단추 — 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
    });
    it('이대로 시작', async () => {
      const p = await open({ bot: START, chats: [{ id: 'a', message: [] }] }); const cards = () => p.evaluate(() => N.by['R.getCharacter'] || 0); await p.evaluate(() => N.zero()); await tap(p, `${DOT}sim-hitstart-guide`, 0); await p.waitForFunction(() => see(), null, { timeout: 6000 }); await p.waitForTimeout(300);
      const read = await cards(); ck('[게임 방법] — 그림마다 카드를 통째로 다시 읽지 않는다', read <= 3, `${read}번`);
      await p.evaluate(() => { W.replies.push({ wait: 1500, fail: true }); }); await tap(p, `${DOT}sim-hitvn-btn-0`, 150); await tap(p, `${DOT}sim-hitvn-btn-0`, 100); const a = (await see(p)).no; await next(p); const b1 = (await see(p)).no;
      ck('★ [이대로 시작]을 누르고 첫 글을 기다리는 동안에도 마저 읽을 수 있다', a === '1 / 3' && b1 === '2 / 3', J([a, b1]));
      await p.waitForFunction(() => !W.busy, null, { timeout: 4000 }); await p.waitForTimeout(1500); await tap(p, `${DOT}sim-hitvn-btn-0`, 400); const t = await p.evaluate(() => [W.sent.length, W.alerts]);
      ck('★ 첫 말이 답을 못 받고 끝난 뒤 다시 누르면 까닭과 할 일을 알려 준다', t[0] === 1 && t[1].length === 1 && /벌써 보냈어요/.test(t[1][0]), J(t));
      await tap(p, `${DOT}sim-hitvn-btn-1`, 700); eq('[그만 보기]로 닫힌다', await p.evaluate((d) => document.querySelectorAll(`${d}sim-guidebox`).length, DOT), 0); ck('이대로 시작 — 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
    });
    it('제안 칩', async () => {
      const bot = BOT({ top: { suggest: { count: 2 } } }); const p = await open({ bot, chats: [{ id: 'a', message: past(1) }], aux: true }); await send(p, { text: say(['ann', 'calm', '답이에요']) }, 900);
      await p.evaluate((t) => { W.replies.push({ parts: [t], gap: 50, hold: new Promise((ok) => { W.end = ok; }) }); }, FIVE); await full(p); await tap(p, '.sim-hitsug-0', 700); await p.waitForFunction(() => see()?.n === 5, null, { timeout: 4000 }).catch(() => {}); await next(p);
      eq('★ 제안 칩을 누른 뒤 생성이 끝나기 전에도 쪽이 넘어간다', [await p.evaluate(() => W.sent), await p.evaluate(() => W.busy), (await see(p))?.no], [['문을 연다'], true, '2 / 5']); await p.evaluate(() => W.end()); await p.close();
    });

    // ── ▼ ── 깜빡이며 "다음"이라고 하는데 눌러도 가만히 있었다
    it('다음 표시', async () => {
      const p = await open({ chats: [{ id: 'a', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: `${FIVE}\n\n⟦simcore:1⟧` }] }] }); await full(p); const o = [];
      for (const q of ['sim-vn-more', 'sim-vn-pgno', 'sim-vn-back']) { await p.waitForTimeout(480); await tap(p, `${DOT}${q}`, 250); o.push((await see(p)).no); }
      eq('★ ▼와 쪽 번호를 누르면 다음 쪽, ◀는 앞 쪽', o, ['2 / 5', '3 / 5', '2 / 5']); const c = await at(p, `${DOT}sim-vn-back`), w = await p.evaluate((d) => document.querySelector(`${d}sim-vn-full ${d}sim-vn-back`).getBoundingClientRect().width, DOT);
      await p.waitForTimeout(480); await p.mouse.click(c[0] - w / 2 - 8, c[1]); await p.waitForTimeout(250); eq('◀ 바로 왼쪽을 스쳐 눌러도 안 넘어간다', (await see(p)).no, '2 / 5'); await p.close();
    });

    // ── 덮인 단추 ── 입력창이나 리수 창을 눌렀는데 그 밑에 깔린 [낮잠]이 실행됐다
    const hp = (p) => p.evaluate((d) => +/체력\s*(\d+)/.exec([...document.querySelectorAll(`${d}sim-status`)].at(-1).textContent)[1], DOT);
    /** 단추를 입력창 밑으로 밀어 넣고 그 자리를 돌려준다 */
    const under = (p, q) => p.evaluate((s) => { const sc = document.querySelector('.default-chat-screen'), e = [...document.querySelectorAll(s)].at(-1), t = document.querySelector('.text-input-area').getBoundingClientRect(), r = e.getBoundingClientRect(); sc.scrollTop += r.top + r.height / 2 - t.top - t.height / 2; const k = e.getBoundingClientRect(); return [k.x + k.width / 2, k.y + k.height / 2, document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2).className]; }, q);
    const NAP = `${DOT}sim-hitact-nap`;
    it('덮인 단추', async () => {
      const p = await open({ chats: [{ id: 'a', message: past(8) }] }); await p.waitForFunction(() => performance.now() - W.t0 > 3300);   // 켜진 직후의 훑기(0 · 1 · 3초)가 세는 데 섞이지 않게
      const h0 = await hp(p), c = await under(p, NAP); await p.waitForTimeout(100); await p.mouse.move(c[0], c[1]); await p.evaluate(() => N.zero()); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(600);
      const bar = await p.evaluate(() => N.calls); eq('★ 입력창을 눌렀을 때 그 밑에 깔린 즉시 액션이 실행되지 않는다', [c[2], await hp(p)], ['text-input-area', h0]);
      await p.evaluate(() => { const d = document.createElement('div'); d.id = 'dlg'; d.style.cssText = 'position:fixed;inset:0;z-index:50;background:#000a'; document.body.append(d); document.querySelector('.default-chat-screen').scrollTop = 0; }); const m = await p.evaluate((q) => { const e = [...document.querySelectorAll(q)].at(-1).getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }, NAP); await p.mouse.move(...m); await p.mouse.click(...m); await p.waitForTimeout(500);
      eq('★ 리수가 띄운 창을 눌렀을 때도', await hp(p), h0); await p.evaluate(() => document.querySelector('#dlg').remove());
      await tap(p, NAP, 700); eq('드러난 단추는 눌린다', await hp(p), h0 + 1);
      const s = await at(p, NAP), t = await at(p, '.text-input-area'); await p.evaluate(() => { W.hopMs = 12; });   // 답이 오는 사이 마우스가 벌써 딴 데 있다
      await p.mouse.move(...s); await p.mouse.click(...s); await p.mouse.move(...t); await p.waitForTimeout(700); eq('★ 누르고 바로 입력창으로 마우스를 옮겨도 눌린다', await hp(p), h0 + 2);
      await p.mouse.move(5, 5); await p.waitForTimeout(60); await p.mouse.click(...(await at(p, NAP))); await p.waitForTimeout(700); eq('마우스를 옮기자마자 눌러도 눌린다', await hp(p), h0 + 3);
      await p.evaluate(() => { const d = document.createElement('div'); d.id = 'lag'; d.style.cssText = 'position:fixed;inset:0;pointer-events:none'; document.body.append(d); W.lag = 3; }); await tap(p, NAP, 700); eq('마우스 자리를 한 박자 늦게 아는 때에도 눌린다', [await hp(p), await p.evaluate(() => W.lag)], [h0 + 4, 0]);
      const s2 = await at(p, NAP); await p.mouse.move(...s2); await p.mouse.click(...s2); await p.mouse.move(3, s2[1]); await p.waitForTimeout(700); eq('★ 누르고 바로 글 밖의 빈 데로 옮겨도 눌린다', await hp(p), h0 + 5); await p.evaluate(() => { W.hopMs = 0; });
      await p.evaluate(() => { W.noMatches = true; }); await tap(p, NAP, 700); eq('물을 길이 없는 리수에서도 눌린다', await hp(p), h0 + 6); await p.evaluate(() => { W.noMatches = false; });
      const blank = await p.evaluate((d) => { const e = [...document.querySelectorAll(`${d}sim-vn-box`)].at(-1); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width - 60, r.y + r.height - 20]; }, DOT); await p.mouse.move(...blank); await p.evaluate(() => N.zero()); await p.mouse.click(...blank); await p.waitForTimeout(400); const mine = await p.evaluate(() => N.calls);
      ck('아무 데나 누를 때마다 화면의 단추를 전부 재지 않는다 (답 여덟 개)', mine <= 45 && bar <= 45, `글 ${mine} · 입력창 ${bar}`); ck('덮인 단추 — 오류 없음', !p.errs.length && !(await p.evaluate(() => W.dead)), p.errs.join(' / ')); await p.close();
    });
    for (const [name, o] of [['글과 입력창 사이', {}], ['입력창 칸 안', { bar: '<div class="panels"></div>' }], ['표식 없는 칸', { plainStrip: true }]]) it(`조작줄 ${name}`, async () => {
      const p = await open({ ...o, chats: [{ id: 'a', message: past(4) }] }), chip = '.pp .sim-hitact-rest', armed = () => p.evaluate((q) => !!document.querySelector(q), chip), arm = async () => { await tap(p, `${DOT}sim-hitact-rest`, 600); return armed(); };
      if (!(await p.evaluate((d) => [...document.querySelectorAll(`${d}sim-hitact-rest`)].length, DOT))) throw new Error('쉬기 단추가 없다');
      const a = await arm(); await tap(p, chip, 600); const b1 = await armed(); await arm(); const s = await at(p, chip), t = await at(p, '.text-input-area'); await p.evaluate(() => { W.hopMs = 12; }); await p.mouse.move(...s); await p.mouse.click(...s); await p.mouse.move(...t); await p.waitForTimeout(700); await p.evaluate(() => { W.hopMs = 0; });
      eq(`★ 조작줄(${name})의 단추가 눌린다 · 누르고 바로 입력창으로 옮겨도`, [a, b1, await armed()], [true, false, false]);
      if (!o.bar) { await arm(); const c = await under(p, chip); await p.waitForTimeout(100); await p.mouse.move(c[0], c[1]); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(600); if (!o.plainStrip) eq(`★ 입력창 밑에 깔린 조작줄(${name})은 안 눌린다`, [c[2], await armed()], ['text-input-area', true]); }
      ck(`조작줄(${name}) — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
    });

    // ── 읽던 자리 ── 리롤한 글이 앞 글을 읽던 쪽(끝일 때가 많다)에서 열렸다 — 글머리 24자만 견줬는데 그림 태그가 그보다 길다
    const LONG = BOT({ top: { assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: WHO }, { id: 'wear', values: ['winter_coat'] }, { id: 'emo', values: EMO }] }] } } }), wear = (t) => t.replace(/<img="(\w+)\./g, '<img="$1.winter_coat.'), LNAMES = NAMES.map((n) => n.replace(/^(ann|bea)\./, '$1.winter_coat.'));
    it('리롤', async () => {
      const p = await open({ bot: LONG, names: LNAMES, chats: [{ id: 'a', message: past(1, () => wear(say(['ann', 'calm', '앞 글']))) }] }); await send(p, { text: wear(FIVE) }); await full(p); for (let i = 0; i < 3; i++) await next(p); const was = (await see(p)).no;
      await put(p, { text: wear(FIVE).replace('다섯째', '마지막') }); await p.evaluate(() => W.reroll()); await p.waitForTimeout(700); const now = await see(p);
      eq('★ 리롤한 글은 첫 쪽부터 — 읽던 데까지 앞 답과 똑같아도', [was, now.no, now.text], ['4 / 5', '1 / 5', ['앤 "첫 대사"']]);
      await next(p); await put(p, { gap: 60, parts: parts(wear(FIVE).replace(/대사/g, '다시 만든 대사'), 90) }); await p.evaluate(() => W.reroll()); await p.waitForTimeout(400); const same = await see(p); eq('★ 흘러나오는 리롤도 첫 쪽부터', [same.no, same.open], ['1 / 5', [0]]);
      // 앞 답으로 넘기기(스와이프) — 생성이 없으니 글로 가린다
      for (let i = 0; i < 2; i++) await next(p); await p.evaluate((t) => { W.chat().message.at(-1).data = t; W.draw(); }, `${wear(FIVE)}\n\n⟦simcore:3⟧`); await p.waitForTimeout(500); const sw = await see(p); eq('★ 다른 답으로 바꿔도 첫 쪽부터 (쪽 번호와 글이 같이)', [sw.no, sw.open], ['1 / 5', [0]]);
      for (let i = 0; i < 2; i++) await next(p); const edit = async (f) => { await p.evaluate((x) => { const m = W.chat().message.at(-1); m.data = new Function('t', `return ${x}`)(m.data); W.draw(); }, f); await p.waitForTimeout(400); return (await see(p)).no; };
      eq('읽던 자리 뒤의 오타를 고치거나 꼬리가 바뀌면 자리를 지킨다', [await edit("t.replace('다섯째 대사', '마지막 대사')"), await edit("t.replace(/\\n\\n⟦/, '   \\n\\n\\n⟦')"), await edit("t.replace(/<img[^\\n]*\\n\\n\"마지막 대사\"/, '')")], ['3 / 5', '3 / 5', '3 / 4']); await p.close();
    });
    // ── ↻ 리롤 (v1.60.0) ── 전체화면이 리수의 리롤 단추를 덮는다. 플러그인은 그 단추를 대신 누를 수 없어서, 메뉴를 펼친 동안 우리 칸 위에 얹어 둔다
    const REDO = `${DOT}sim-vn-full ${DOT}sim-vn-redo`, GEAR = `${DOT}sim-vn-full ${DOT}sim-hitvn-menu`;
    /** [우리 칸이 보이나, 그 가운데 맨 위에 있는 것, 어긋난 거리, 리수 단추의 style] */
    const redo = (p) => p.evaluate((q) => { const e = [...document.querySelectorAll(q)].filter(vis).at(-1), b = [...document.querySelectorAll('[data-hotkey-action="reroll"]')].at(-1), st = b ? b.getAttribute('style') || '' : null; if (!e) return [false, null, null, st]; const r = e.getBoundingClientRect(), x = b?.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [true, t.dataset.hotkeyAction || 'ours', x ? Math.round(Math.max(Math.abs(x.x - r.x), Math.abs(x.y - r.y), Math.abs(x.width - r.width), Math.abs(x.height - r.height))) : null, st ? 'on' : '']; }, REDO);
    it('리롤 단추', async () => {
      const p = await open({ tools: true, chats: [{ id: 'a', message: past(1) }] }); await send(p, { text: FIVE }); await full(p); const shut = await redo(p); await tap(p, GEAR, 350); const on = await redo(p); await tap(p, GEAR, 350); const off = await redo(p);
      eq('★ [⚙ 설정]을 펼치면 ↻ 리롤이 있고, 리수의 단추가 꼭 그 위에 있다 · 접으면 제자리로', [shut, on, off], [[false, null, null, ''], [true, 'reroll', 0, 'on'], [false, null, null, '']]);
      for (let i = 0; i < 2; i++) await next(p); const was = (await see(p)).no; await put(p, { wait: 900, text: FIVE.replace(/대사/g, '새 대사') }); await tap(p, GEAR, 350); await tap(p, REDO, 450);
      const mid = await p.evaluate((d) => [W.rerolls, W.nexts || 0, W.busy, see()?.n, document.querySelectorAll(d + 'sim-vn-full' + d + 'sim-vn-menuon').length], DOT); eq('★ 누르면 리수가 한 번 리롤하고 메뉴가 접힌다 — 그동안은 앞 답이 보인다', mid, [1, 0, true, 1, 0]);
      await tap(p, GEAR, 350); eq('답을 만드는 동안에는 ↻가 없다', (await redo(p))[0], false); await tap(p, GEAR, 100); await p.waitForFunction(() => see()?.n === 3, null, { timeout: 4000 }); await p.waitForTimeout(300); const now = await see(p); eq('★ 새 답은 첫 쪽부터 · 리수의 단추는 제자리', [was, now.no, now.text, (await redo(p))[3]], ['3 / 5', '1 / 5', ['앤 "첫 새 대사"'], '']);
      await tap(p, GEAR, 350); await p.setViewportSize({ width: 1000, height: 700 }); await p.waitForTimeout(700); eq('펼친 채 창 크기를 바꿔도 따라간다', (await redo(p)).slice(0, 3), [true, 'reroll', 0]); await p.evaluate(() => { document.querySelector('.tools').remove(); W.bar(); }); await p.waitForTimeout(500); eq('리수가 단추를 새로 그려도', (await redo(p)).slice(0, 3), [true, 'reroll', 0]);
      await tap(p, `${DOT}sim-vn-full ${DOT}sim-vn-fs`, 600); eq('★ 펼친 채 [▭ 최소화]해도 리수의 단추가 제자리', [await see(p), await p.evaluate(() => document.querySelector('[data-hotkey-action="reroll"]').getAttribute('style') || '')], [null, '']); ck('리롤 단추 — 오류 없음', !p.errs.length && !(await p.evaluate(() => W.dead)), p.errs.join(' / ')); await p.close();
    });
    it('리롤 되묻기', async () => {
      const p = await open({ tools: true, ask: true, chats: [{ id: 'a', message: past(1) }] }); await send(p, { text: FIVE }); await full(p); await next(p); const was = (await see(p)).no; await tap(p, GEAR, 350); await tap(p, REDO, 400); const c = await at(p, '#ask button:last-child'); await p.mouse.move(...c); await p.mouse.click(...c, { delay: 60 }); await p.waitForTimeout(500);   // 사람은 0.05초 넘게 누르고 있다. 창은 떼는 순간 닫힌다
      eq('★ 리수가 되묻는 창에서 [취소] — 리롤도 안 하고, 뒤의 대사도 안 넘어간다', [was, (await see(p)).no, await p.evaluate(() => W.rerolls)], ['2 / 5', '2 / 5', 0]); await next(p); eq('창이 닫히면 다시 넘어간다', (await see(p)).no, '3 / 5');
      await put(p, { text: FIVE }); await tap(p, GEAR, 350); await tap(p, REDO, 400); await tap(p, '#ask button:first-child', 900); eq('[확인] — 한 번 리롤하고 첫 쪽부터', [await p.evaluate(() => W.rerolls), (await see(p)).no], [1, '1 / 5']); await p.close();
    });
    it('리롤 단추가 없을 때', async () => {
      const p = await open({ chats: [{ id: 'a', message: past(1) }] }); await full(p); await tap(p, GEAR, 400); eq('리수의 단추를 못 찾으면 ↻를 안 보인다 · 나머지 메뉴는 그대로', [(await redo(p))[0], !!(await at(p, `${DOT}sim-vn-full ${DOT}sim-vn-read`))], [false, true]); await p.close();
      const q = await open({ tools: true, bot: BOT({ vn: { read: 'scroll' } }), chats: [{ id: 'a', message: past(1) }] }); await full(q); await put(q, { text: FIVE }); await tap(q, GEAR, 350); eq('스크롤로 읽을 때도 있다', (await redo(q)).slice(0, 3), [true, 'reroll', 0]); await tap(q, REDO, 900); eq('눌린다', await q.evaluate(() => [W.rerolls, see()?.n]), [1, 1]); await q.close();
    });
    it('자라는 글', async () => {
      const p = await open({ bot: LONG, names: LNAMES, chats: [{ id: 'a', message: past(1, () => wear(say(['ann', 'calm', '앞 글']))) }] }); await full(p); const T = wear(FIVE);
      await p.evaluate((t) => { W.step = 1; const cut = [...t.matchAll(/"\n\n|"$/g)].map((m) => m.index + 1); W.replies.push({ gap: 60, parts: (function* () { for (;;) { if (W.step > cut.length + 1) return; yield W.step > cut.length ? t + '\n\n끝 문장.' : t.slice(0, cut[W.step - 1]); } })(), end: ['첫 대사', '첫 번째 대사'] }); W.job = W.send('다음'); }, T); const grow = async (n) => { await p.evaluate((x) => { W.step = x; }, n); await p.waitForTimeout(350); };
      await p.waitForFunction(() => see()?.n === 3, null, { timeout: 4000 }); await grow(2); await next(p); const a = await see(p); await grow(4); const c = await see(p); await next(p); await grow(5); await grow(6); const d = await see(p); await p.evaluate(() => { W.step = 99; }); await p.waitForTimeout(500); const e = await see(p);
      eq('★ 뒤가 자라는 동안 읽던 자리 그대로 — 끝에 출력 정규식이 앞쪽을 다듬어도', [a.no, c.no, d.no, e.no, await p.evaluate(() => W.chat().message.at(-1).data.includes('첫 번째 대사'))], ['2 / 2', '2 / 4', '3 / 6', '3 / 6', true]); eq('★ 끝까지 읽은 뒤에 뒤가 더 오면 ▼가 돌아온다', [a.more, c.more, e.more], [false, true, true]); await p.close();
    });

    // ── 긴 덩이 ── 한 번에 끝으로 뛰어 가운데를 한 번도 못 봤다
    it('긴 덩이', async () => {
      const list = Array.from({ length: 40 }, (_, i) => `물건 ${i + 1}번`).join('\n'), p = await open({ chats: [{ id: 'a', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: `앞 글이에요.\n\n${list}\n\n"다음 대사"\n\n⟦simcore:1⟧` }] }] }); await full(p); await next(p); await p.waitForTimeout(300);
      const lines = () => p.evaluate((d) => { const f = top_(), b = f.querySelector(`${d}sim-vn-box`).getBoundingClientRect(), e = f.querySelector(`${d}sim-vn-pg-1`); if (!e.getBoundingClientRect().height) return null; const r = document.createRange(), o = []; [...e.querySelector('p').childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()).forEach((n) => { r.selectNode(n); const k = r.getBoundingClientRect(); if (k.top >= b.top - 1 && k.bottom <= b.bottom - 36) o.push(+/\d+/.exec(n.nodeValue)[0]); }); return o; }, DOT);
      const seen = new Set(); let l = await lines(), k = 0; await p.waitForTimeout(2300); while (l && k < 16) { l.forEach((x) => seen.add(x)); await tap(p, `${DOT}sim-vn-full ${DOT}sim-vn-box`, 750); k++; l = await lines(); }
      ck('★ 누르기만 해도 긴 목록의 모든 줄이 한 번은 보인다', seen.size === 40, `${seen.size}/40 · ${k}번 누름`); eq('다 본 뒤에 다음 쪽', (await see(p)).no, '3 / 3');
      await tap(p, `${DOT}sim-vn-back`, 500); const back = await lines(); eq('◀로 돌아오면 그 덩이의 처음부터', [(await see(p)).no, back?.[0]], ['2 / 3', 1]); await p.close();
    });

    // ── 읽는 법 ── 바꾸면 읽던 자리를 잃었다
    it('읽는 법', async () => {
      const many = Array.from({ length: 9 }, (_, i) => say([i % 2 ? 'bea' : 'ann', 'calm', `${i + 1}번째 대사. ${'창밖을 보며 천천히 말을 이어 갔다. '.repeat(3)}`])).join('\n\n'), p = await open({ chats: [{ id: 'a', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: `${many}\n\n⟦simcore:1⟧` }] }] }); await full(p);
      for (let i = 0; i < 5; i++) { await p.waitForTimeout(1250); await tap(p, `${DOT}sim-vn-full ${DOT}sim-vn-box`, 200); } const a = await see(p); await tap(p, `${DOT}sim-vn-gear`, 200); await tap(p, `${DOT}sim-vn-read`, 500); const s = await see(p);
      ck('★ 눌러 읽기 → 스크롤: 읽던 대사가 맨 위에', a.no === '6 / 9' && /^비 "6번째/.test(s.text[0]), J([a.no, s.text.map((x) => x.slice(0, 9))]));
      await p.evaluate((d) => { const x = top_().querySelector(`${d}sim-vn-box`), e = x.querySelector(`${d}sim-vn-pg-7`); x.scrollTop += e.getBoundingClientRect().top - x.getBoundingClientRect().top - 10; }, DOT); await p.waitForTimeout(400); await tap(p, `${DOT}sim-vn-read`, 500); const c = await see(p);
      eq('★ 스크롤 → 눌러 읽기: 보이던 쪽에서', [c.no, c.open, c.pics.includes('bea.calm')], ['8 / 9', [7], true]); await p.waitForTimeout(1300); await next(p); eq('거기서 이어 넘어간다', (await see(p)).no, '9 / 9'); await p.close();
    });
    it('빈 쪽', async () => {   // 추론 모델이 생각을 흘리는 동안 빈 대사창이 앞 글을 밀어냈다
      const p = await open({ chats: [{ id: 'a', message: past(1) }] }); await full(p); await p.evaluate((t) => { W.step = 1; W.replies.push({ gap: 60, parts: (function* () { for (;;) { if (W.step > 2) { yield `<Thoughts>\n생각 중이다\n</Thoughts>\n${t}`; return; } yield '<Thoughts>\n생각 중이다' + '.'.repeat(W.step); W.step = W.step === 1 ? 2 : W.step; } })() }); W.job = W.send('다음'); }, say(['ann', 'calm', '답이에요'])); await p.waitForTimeout(900); const a = await see(p); await next(p); const c = await see(p); await p.evaluate(() => { W.step = 3; }); await p.waitForTimeout(700); const d = await see(p);
      eq('★ 새 글이 생각뿐인 동안에는 앞 글이 그대로 · 넘겨 읽을 수도 있다 · 본문이 오면 새 글', [a.n, a.no, c.no, d.n, d.text], [1, '1 / 2', '2 / 2', 3, ['앤 "답이에요"']]); await p.close();
    });

    // ── 첫 그림 ── 흘러나오는 글에서는 표정의 동작이 첫 조각에 끊기고 소리가 빠졌다
    const LOUD = BOT({ vn: { fx: { mood: { pop: ['wow'] }, sound: { se_pop: ['wow'] } } } }), TAIL = '\n\n' + '창밖에서는 눈이 계속 내리고 있었다. '.repeat(5) + '\n\n' + say(['ann', 'calm', '앉으세요.']);
    const watch = (p) => p.evaluate(() => { window.C = [0, 0, 0]; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeName === 'AUDIO' && n.autoplay && n.src === W.wav) C[0]++; }))).observe(document.body, { childList: true, subtree: true }); ['animationstart', 'animationend'].forEach((k, i) => document.addEventListener(k, (e) => { if (/simvn-pop/.test(e.animationName)) C[i + 1]++; }, true)); });
    const got = (p) => p.evaluate(() => C.splice(0, 3, 0, 0, 0)), redraw = (p) => p.evaluate(() => { W.again++; W.draw(); });
    for (const [name, size, how] of [['한 번에', 0, 'full'], ['흘러나오는 글', 16, 'full'], ['잘게 흘러나오는 글', 7, 'full'], ['화면에 늦게 들어오는 글', 7, 'full'], ['스크롤로 읽기', 16, 'scroll'], ['메시지 안', 16, ''], ['통째로 다시 그리는 리수', 16, 'full'], ['통째로 다시 그리는 리수 · 한 번에', 0, 'full']]) it(`첫 그림 ${name}`, async () => {
      const p = await open({ bot: LOUD, paintMs: /늦게/.test(name) ? 180 : 0, whole: /통째로/.test(name) }), o = []; await watch(p); if (how) await full(p); if (how === 'scroll') { await tap(p, `${DOT}sim-vn-gear`, 200); await tap(p, `${DOT}sim-vn-read`, 500); }
      await p.evaluate(() => { W.lit = new Set(); const f = () => { const s = window.see(); if (s?.n > 1 && s.open[0] === 0) W.lit.add(s.pics.join()); requestAnimationFrame(f); }; f(); });
      for (let i = 0; i < (/통째로/.test(name) ? 1 : 2); i++) { await got(p); const t = say(['ann', 'wow', `깜짝이야 ${i}`], ['bea', 'calm', '미안, 노크를 했는데.']) + TAIL; await send(p, size ? { gap: 125, parts: parts(t, size) } : { text: t }, 0); await p.evaluate(() => W.job); await p.waitForTimeout(size ? 700 : 1700); await redraw(p); await p.waitForTimeout(1200); o.push(await got(p)); }
      const want = [how ? 1 : 0, 1, 1]; if (/통째로/.test(name) && size) ck(`첫 그림(${name}): 다시 그릴 때마다 되풀이하지 않는다`, o.every((x) => x[0] <= 1 && x[1] <= 1), J(o)); else eq(`★ 첫 그림(${name}): 소리 한 번 · 동작 한 번 · 끝까지 · 다시 그려도 되풀이 없음`, o, o.map(() => want)); if (how === 'full') eq(`★ 첫 그림(${name}): 다음 사람의 그림이 미리 번쩍이지 않는다`, await p.evaluate(() => [...W.lit]), ['ann.wow']); ck(`첫 그림(${name}) — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
    });
    for (const [gap, size] of [[125, 16], [450, 40]]) it(`넘긴 그림 (${gap}ms마다)`, async () => {
      const p = await open({ bot: LOUD }); await watch(p); await full(p); const t = say(['ann', 'calm', '하나'], ['bea', 'wow', '둘']) + TAIL + TAIL; await got(p); await send(p, { gap, parts: parts(t, size) }, 0); await p.waitForFunction(() => { const s = see(); return s?.n === 3 && s.more; }, null, { timeout: 6000 }); await next(p, 0); const busy = await p.evaluate(() => W.busy); await p.waitForTimeout(1700); const a = await got(p);
      eq(`★ 글이 흘러나오는 동안(${gap}ms마다) 넘긴 쪽의 그림도 소리 한 번 · 동작이 끝까지`, [busy, a], [true, [1, 1, 1]]); await p.evaluate(() => W.job); await redraw(p); await p.waitForTimeout(1300); eq('다 온 뒤 다시 그려도 되풀이하지 않는다', await got(p), [0, 0, 0]);
      await tap(p, `${DOT}sim-vn-back`, 700); await p.waitForTimeout(400); await got(p); await next(p, 1700); eq('되짚었다 다시 넘기면 또 한 번', await got(p), [1, 1, 1]); await p.close();
    });

    it('그림으로 끝난 글', async () => {
      const p = await open({ bot: LOUD }); await watch(p); await full(p); await got(p); await send(p, { gap: 125, parts: parts(`${say(['ann', 'calm', '이만 갈게요.'])}\n\n<img="bea.wow">`, 9) }, 0); await p.evaluate(() => W.job); const a = (await see(p)).pics; await p.waitForTimeout(1500); await redraw(p); await p.waitForTimeout(1900); const c = (await see(p)).pics;   // 정산하는 동안 한 번 다시 그려진다
      eq('★ 글이 그림으로 끝나면 조금 뒤 그 그림이 켜진다 (소리 · 동작도 한 번)', [a, c, await got(p)], [['ann.calm'], ['ann.calm', 'bea.wow'], [1, 1, 1]]); await redraw(p); await p.waitForTimeout(1300); eq('다시 그려도 그 그림 그대로', [(await see(p)).pics, await got(p)], [['ann.calm', 'bea.wow'], [0, 0, 0]]); await p.close();
    });

    // ── 패널 단추 ──
    const SHOPS = ['대장간', 'black market', 'store'], MARKET = BOT({ top: { vars: [...BOT().vars, { id: 'gold', label: '돈', type: 'int', init: 100, min: 0, max: 9999 }, { id: 'bag', label: '가방', type: 'list', init: [], maxItems: 20 }], shops: SHOPS.map((id) => ({ id, label: id, icon: '🛒', currency: 'gold', buyTo: 'bag', categories: ['물건'] })), statusUI: { mode: 'auto', panels: true, groups: [{ label: '상태', items: [{ var: 'hp' }] }] } } });
    it('한글 상점', async () => {
      const o = await Promise.all(SHOPS.map(async (_, k) => { const p = await open({ bot: MARKET }), c = await at(p, `[data-chat-index="1"] ${DOT}sim-open`, k); await p.mouse.move(...c); await p.mouse.click(...c); await p.waitForTimeout(700); const r = await p.evaluate(() => W.panel); await p.close(); return r; }));
      eq('★ 상태창의 상점 단추가 id와 상관없이 열린다', o, [true, true, true]);
    });

    // ── 놓기 ── 리수는 건네준 화면 조각을 놓아 달라고 할 때까지 붙든다. 누를 때마다 몇 개씩 남아, 지워진 글까지 쌓였다
    for (const [name, f] of Object.entries({
      '메시지 안': async (p, more, hit) => {
        const text = await p.evaluate((d) => { const e = [...document.querySelectorAll(`${d}sim-vn-box`)].at(-1); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width - 60, r.y + r.height - 20]; }, DOT), bar = await at(p, '.text-input-area');
        return { 글: await more(() => hit(text)), 입력창: await more(() => hit(bar)), 전체화면: await more(async () => { await tap(p, `${DOT}sim-vn-fs`, 600); }) };
      },
      전체화면: async (p, more) => { await full(p); const o = { 설정: await more(() => tap(p, `${DOT}sim-vn-gear`, 250)) }; await tap(p, `${DOT}sim-vn-gear`, 250); for (const [k, q] of [['배치', 'swap'], ['소리', 'snd'], ['숨기기', 'hide']]) o[k] = await more(() => tap(p, `${DOT}sim-vn-${q}`, 250)); o.쪽 = await more(() => next(p)); return o; },
    })) it(`놓기 ${name}`, async () => {
      const p = await open({ bot: LOUD, chats: [{ id: 'a', message: past(6) }] }), held = async () => { const l = []; for (let i = 0; i < 9; i++) { l.push(await p.evaluate(() => N.held)); await p.waitForTimeout(37); } return Math.min(...l); };
      const more = async (go) => { const h = await held(); for (let i = 0; i < 4; i++) await go(); await p.waitForTimeout(700); return await held() - h; }, o = await f(p, more, async (c) => { await p.mouse.move(...c); await p.mouse.click(...c); await p.waitForTimeout(220); });
      ck(`★ 아무리 눌러도 붙들린 화면 조각이 늘지 않는다 (${name})`, Object.values(o).every((v) => v <= 0), J(o)); eq(`놓은 것을 다시 부르지 않는다 (${name})`, [await p.evaluate(() => W.dead || 0), p.errs], [0, []]); await p.close();
    });

    // ── 순찰 ── 전체화면에서 0.2초마다 화면의 답을 전부 쟀다
    it('순찰', async () => {
      const p = await open({ chats: [{ id: 'a', message: past(15) }, { id: 'b', message: past(2) }] }); await full(p); await p.waitForTimeout(700); await p.evaluate(() => N.zero()); await p.waitForTimeout(3000); const sec = Math.round(await p.evaluate(() => N.calls) / 3);
      ck('★ 가만히 볼 때 리수에 묻는 횟수 — 답이 열다섯 개여도 초당 90번 아래', sec < 90, `초당 ${sec}번`);
      /** 시키고 나서 화면이 n번 글 하나만 고정한 모습이 될 때까지(ms) */
      const until = (f, n) => p.evaluate(async ([g, k]) => { new Function('return ' + g)()(); const t = performance.now(), one = () => [...document.querySelectorAll('.x-risu-sim-vn-frame')].filter((e) => e.getBoundingClientRect().height > 0).length; while (performance.now() - t < 5000) { const s = see(); if (k ? s?.n === k && one() === 1 : !s && !document.querySelector('.x-risu-sim-vn-full')) return Math.round(performance.now() - t); await new Promise((ok) => setTimeout(ok, 15)); } return 9999; }, [String(f), n]);
      await put(p, { text: FIVE }); const o = { 새글: await until(() => { W.job = W.send('다음'); }, 31), 다시그림: await until(() => { W.again++; W.draw(); }, 31), 지움: await until(() => { W.chat().message.splice(-2); W.draw(); }, 29), 또지움: await until(() => { W.chat().message.splice(-2); W.draw(); }, 27) }; await next(p); o.쪽 = (await see(p)).no; o.옮김 = await until(() => { W.at = 1; W.draw(); }, 0);
      ck('새 글 · 다시 그리기 · 지우기를 0.7초 안에 따라간다', [o.새글, o.다시그림, o.지움, o.또지움].every((v) => v < 700) && o.쪽 === '2 / 2', J(o)); ck('채팅을 옮기면 걷힌다', o.옮김 < 3000, J(o)); ck('순찰 — 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
    });
    await Promise.all(Array.from({ length: 8 }, async () => { for (let f; (f = jobs.pop());) await f(); }));   // 한꺼번에 여덟 장 — 뒤에 적은 오래 걸리는 것부터
  } finally { await b.close(); }
})().catch((e) => ck('크롬 시험이 멈췄다', false, e.stack)).finally(() => {
  let f = 0; for (const [ok, n, x] of R) { if (!ok) f++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); } console.log(`\n${R.length - f} passed, ${f} failed`); process.exitCode = f ? 1 : 0;
});
