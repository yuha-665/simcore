const __P = (...p) => require('path').resolve(__dirname, ...p);
// 2026-12 점검 — 메시지 화면(VN 무대 · 소리 · 누르는 단추)에서 나온 것들. 플러그인을 통째로 진짜 크롬에 띄우고 유저가 겪는 순서 그대로 놀려 본다.
// 리수는 흉내지만 여기서 탈이 났던 네 가지는 진짜처럼 군다:
//   · 앞에 그린 HTML과 새 HTML의 **달라진 것만** 화면에 옮긴다 — 플러그인이 화면에서 바꾼 클래스는 양쪽이 같으면 그대로 남는다
//   · 요소는 껍데기로만 준다 — 부르기 하나가 왕복 하나고, 놓아 줄 때까지 붙들고 있고, 놓은 것을 부르면 거절한다
//   · sendChat은 생성이 끝나야 돌아온다 · 입력창은 채팅 위에 고정돼 글을 덮는다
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
    getInnerHTML: (e) => e.innerHTML, getOuterHTML: (e) => e.outerHTML, setInnerHTML: (e, h) => { e.innerHTML = clean(h); }, setTextContent: (e, t) => { e.textContent = t; }, setStyleAttribute: (e, v) => { e.setAttribute('style', v); }, scrollIntoView: (e, o) => { e.scrollIntoView(o); }, getBoundingClientRect: (e) => e.getBoundingClientRect(),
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
  class Msg { constructor(i) { this.el = document.createElement('div'); this.el.setAttribute('data-chat-index', i); this.el.innerHTML = '<div class="chattext"><span data-painter-body="" style="display:contents"></span></div>'; this.body = this.el.querySelector('span'); this.was = document.createElement('div'); this.no = 0; }
    show(t, key) { const sig = key + '|' + t; if (sig === this.sig) return; this.sig = sig; const no = ++this.no; toHtml(t).then((h) => (W.paintMs ? new Promise((ok) => setTimeout(ok, W.paintMs, h)) : h)).then((h) => { if (no < (this.shown || 0)) return; this.shown = no; const now = document.implementation.createHTMLDocument('').createElement('div'); now.innerHTML = h; const y = [...this.body.querySelectorAll('*')].filter((e) => e.scrollTop); const at = y.map((e) => [e, e.scrollTop]); kids(this.body, this.was, now); this.was = now; for (const [e, v] of at) if (e.isConnected && e.scrollTop !== v) e.scrollTop = v; }); } }
  const W = window.W = { chats: [], at: 0, names: [], hook: {}, rep: {}, alerts: [], sent: [], replies: [], panel: false, store: new Map(), buttons: new Map(), busy: false, again: 0 }, live = new Map();
  W.chat = () => W.chats[W.at];
  W.draw = () => { const host = document.querySelector('.msgs'), c = W.chat(), l = c.message, seen = new Set(); let prev = null; const put = (k, i, t, key) => { seen.add(k); let m = live.get(k); if (!m) { live.set(k, m = new Msg(i)); if (prev) prev.after(m.el); else host.prepend(m.el); } prev = m.el; m.show(t, key); };
    put(c.id + ':-1', -1, W.char.firstMessage, l.length < 5 ? l.length : 0); l.forEach((m, i) => { m.id ??= 'm' + Math.random(); put(c.id + ':' + m.id, i, m.data, (i > l.length - 6 ? l.length : 0) + '/' + W.again); }); for (const [k, m] of [...live]) if (!seen.has(k)) { m.el.remove(); m.shown = Infinity; live.delete(k); } };
  // 생성 — 스트리밍이면 빈 글을 먼저 넣고 조각마다 출력 훅을 다시 돌린다
  W.generate = async () => { W.busy = true; const c = W.chat(); try { let f = [{ role: 'system', content: '봇' }, ...c.message.map((m) => ({ role: m.role === 'char' ? 'assistant' : 'user', content: m.data }))]; if (W.rep.beforeRequest) f = await W.rep.beforeRequest(f, 'model'); const r = W.replies.shift() || { text: '(답 없음)' }; if (r.wait) await new Promise((ok) => setTimeout(ok, r.wait)); if (r.fail) return;
      if (r.parts) { const m = { role: 'char', data: '' }; c.message.push(m); c.isStreaming = true; W.draw(); for (const x of r.parts) { await new Promise((ok) => setTimeout(ok, r.gap ?? 125)); m.data = await W.hook.output(x); W.draw(); } if (r.hold) await r.hold; if (r.end) m.data = m.data.replace(...r.end); c.isStreaming = false; W.draw(); } else { c.message.push({ role: 'char', data: await W.hook.output(r.text) }); W.draw(); } } finally { W.busy = false; } };
  W.send = async (t) => { W.chat().message.push({ role: 'user', data: t }); W.draw(); await W.generate(); };
  W.reroll = async () => { W.chat().message.pop(); W.draw(); await W.generate(); };
  const strip = (h, id) => { const p = document.querySelector('.panels'); p.innerHTML = h ? '<div class="pp" ' + (W.plainStrip ? '' : 'data-plugin-chat-panel="' + id + '"') + '>' + h + '</div>' : ''; };
  window.boot = async (schema, code, o = {}) => {
    Object.assign(W, o); W.char = { chaId: 'c', name: '시험', firstMessage: o.first || '눈이 내리는 아침이다. 이야기를 시작한다.', alternateGreetings: [], globalLore: [{ comment: /const SCHEMA_LORE_COMMENT = '([^']+)'/.exec(code)[1], content: JSON.stringify(schema) }], additionalAssets: W.names.map((n) => [n, 'path/' + n, 'webp']) };
    const ps = W.store, copy = (x) => JSON.parse(JSON.stringify(x));
    const api = { getCharacter: async () => copy(W.char), setCharacter: async () => {}, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => W.at, getChatFromIndex: async (_, i) => (W.chats[i] ? copy(W.chats[i]) : null), setChatToIndex: async (_, i, c) => { const m = W.chats[i]?.message || []; c.message.forEach((x, k) => { x.id = m[k]?.id; }); W.chats[i].scriptstate = c.scriptstate; m.forEach((x, k) => { if (c.message[k]) x.data = c.message[k].data; }); W.draw(); },
      registerButton: async (b, f) => { W.buttons.set(b.id || b.name, f); }, unregisterUIPart: async (id) => { W.buttons.delete(id); }, registerSetting: async () => {}, addRisuReplacer: async (k, f) => { W.rep[k] = f; }, addRisuScriptHandler: async (k, f) => { W.hook[k] = f; }, setChatPanel: async (h, x) => { strip(h, x.id); }, getArgument: async (k) => (W.aux && k === 'aux_model_mode' ? 'aux' : 'off'), onUnload: async (f) => { W.bye = f; }, registerBodyIntercepter: async () => {},
      showContainer: async () => { W.panel = true; }, hideContainer: async () => { W.panel = false; }, alert: async (t) => { W.alerts.push(t); }, runLLMModel: async () => (W.aux ? { type: 'success', result: '{"changes":{},"reasons":{},"suggest":["문을 연다","창밖을 본다"]}' } : { type: 'fail' }), getRootDocument: async () => rootDoc(), readImage: async (p) => { const u = url(p.slice(5)); return u.startsWith('data:image/svg') ? new TextEncoder().encode('<svg/>') : Uint8Array.from(atob(u.split(',')[1]), (c) => c.charCodeAt(0)); },
      sendChat: async (t) => { if (W.busy) throw new Error('A chat is already in progress'); W.sent.push(t); await W.send(t); return true; } };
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

    // ── 패널 단추 ──
    const SHOPS = ['대장간', 'black market', 'store'], MARKET = BOT({ top: { vars: [...BOT().vars, { id: 'gold', label: '돈', type: 'int', init: 100, min: 0, max: 9999 }, { id: 'bag', label: '가방', type: 'list', init: [], maxItems: 20 }], shops: SHOPS.map((id) => ({ id, label: id, icon: '🛒', currency: 'gold', buyTo: 'bag', categories: ['물건'] })), statusUI: { mode: 'auto', panels: true, groups: [{ label: '상태', items: [{ var: 'hp' }] }] } } });
    it('한글 상점', async () => {
      const o = await Promise.all(SHOPS.map(async (_, k) => { const p = await open({ bot: MARKET }), c = await at(p, `[data-chat-index="1"] ${DOT}sim-open`, k); await p.mouse.move(...c); await p.mouse.click(...c); await p.waitForTimeout(700); const r = await p.evaluate(() => W.panel); await p.close(); return r; }));
      eq('★ 상태창의 상점 단추가 id와 상관없이 열린다', o, [true, true, true]);
    });

    await Promise.all(Array.from({ length: 8 }, async () => { for (let f; (f = jobs.pop());) await f(); }));   // 한꺼번에 여덟 장 — 뒤에 적은 오래 걸리는 것부터
  } finally { await b.close(); }
})().catch((e) => ck('크롬 시험이 멈췄다', false, e.stack)).finally(() => {
  let f = 0; for (const [ok, n, x] of R) { if (!ok) f++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); } console.log(`\n${R.length - f} passed, ${f} failed`); process.exitCode = f ? 1 : 0;
});
