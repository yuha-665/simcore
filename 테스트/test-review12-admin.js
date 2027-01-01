// 2026-12 점검 — 관리 패널 · 번들 · 세이브 · 프로필에서 나온 것들. 하나마다 유저가 누르는 순서 그대로 눌러 보고, 화면이 아니라 저장된 것을 본다.
//   ① 코어 — node로 바로   ② 크롬 — 플러그인 전체를 가짜 리수(캐릭터 여럿 · 채팅 여럿)에 띄운다
// setCharacter는 리수처럼 "지금 고른 자리"에 통째로 덮는다
const fs = require('fs'), path = require('path'), R = (...p) => path.resolve(__dirname, '..', ...p);
const { validateSchema } = require(R('core/validate.js')), patchMod = require(R('core/patch.js'));
const J = JSON.stringify, cp = (x) => JSON.parse(J(x));
let pass = 0, fail = 0;
const ck = (name, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`FAIL ${name}${x === '' ? '' : ` → ${x}`}`); } };

const V = (id, init = 0, x = {}) => ({ id, label: id, type: 'int', init, min: 0, max: 9999, ...x });
const S = (name, vars, x = {}) => ({ simcore: '0.1', meta: { name }, vars, derived: [], directives: [], rules: { onTurn: [], events: [] }, actions: [], updater: { allow: vars.map((v) => ({ id: v.id })) },
  promptState: { template: vars.map((v) => `${v.id} {${v.id}}`).join(' ') }, statusUI: { mode: 'auto', groups: [{ label: '상태', items: vars.map((v) => ({ var: v.id })) }] }, ...x });
const lore = (comment, content, x = {}) => ({ comment, key: comment, secondkey: '', insertorder: 100, content, mode: 'normal', alwaysActive: false, selective: false, ...x });
const sim = (s, comment = '⚙simcore') => lore(comment, J(s), { key: ' __simcore_never__' });
const chat = (id, x = {}) => ({ id, name: id, message: [], localLore: [], scriptstate: {}, note: '', ...x });
const char = (id, name, x = {}) => ({ chaId: id, name, type: 'character', desc: '', firstMessage: '안녕', globalLore: [], customscript: [], triggerscript: [], additionalAssets: [], chats: [chat(id + '-1')], chatPage: 0, ...x });

// ══ ① 코어 ══
// ── 모양이 틀린 스키마 ── 검증기가 오류를 돌려주지 않고 던져서, 대화가 멈추고 · [반영]이 안 눌리고 · 그런 봇은 패널이 안 열렸다
{
  const seen = (s) => { try { const r = validateSchema(s); return r.ok ? '통과' : r.errors[0].path; } catch (e) { return '던짐: ' + e.message; } };
  const EFF = { set: 'hp', expr: 'hp + 1' }, one = S('t', [V('hp', 3)], { actions: [{ id: 'go', label: '가기', effects: EFF }] });
  ck('★ 효과를 배열 없이 하나만 — 어느 자리인지 짚는다', seen(one) === '$.actions[0].effects', seen(one));
  ck('고치면 통과한다', seen({ ...one, actions: [{ id: 'go', label: '가기', effects: [EFF] }] }) === '통과', '');
  const nul = S('t', [V('hp', 3)]); nul.vars.push(null);
  ck('★ 목록에 낀 null', seen(nul) === '$.vars[1]', seen(nul));
  const odd = S('t', [V('hp', 3)]); Object.defineProperty(odd, 'time', { enumerable: true, get() { throw new Error('이상한 값'); } });
  ck('짚을 수 없는 모양도 던지지 않는다', seen(odd) === '$', seen(odd));
  // 봇이 쓰는 목록 자리 전부 — 내장 템플릿과 전부 쓴 봇에서 하나씩 객체 · null로 바꿔 넣는다
  const T = require(R('core/templates.js')).TEMPLATES, bots = Object.entries(T).map(([k, t]) => [k, t.schema]); let full = null;
  try { const F = require('./fixtures/fields-full.js'); full = F.vars ? F : Object.values(F).find((x) => x && x.vars); } catch { /* 없으면 템플릿만 */ }
  if (full) bots.push(['전부 쓴 봇', full]);
  const bad = [], hit = new Set();
  for (const [name, s0] of bots) {
    const spots = []; const walk = (o, p) => { for (const k of Array.isArray(o) ? [...o.keys()].slice(0, 2) : Object.keys(o)) { const v = o[k]; if (!v || typeof v !== 'object') continue; if (Array.isArray(v)) spots.push([...p, k]); if (p.length < 7) walk(v, [...p, k]); } }; walk(s0, []);
    for (const p of spots) for (const x of [{}, [null]]) {
      const kind = p.map((k) => (typeof k === 'number' ? '[]' : k)).join('.') + J(x); if (hit.has(kind)) continue; hit.add(kind);
      const s = cp(s0); p.slice(0, -1).reduce((o, k) => o[k], s)[p[p.length - 1]] = cp(x);
      const at = '$' + p.map((k) => (typeof k === 'number' ? `[${k}]` : `.${k}`)).join(''); let r;
      try { r = validateSchema(s); } catch (e) { bad.push(`${name} ${at} 던짐`); continue; }
      if (!r.ok && r.errors.some((e) => e.path === '$')) bad.push(`${name} ${at} = ${J(x)} → 자리를 못 짚음`);
    }
  }
  ck(`★ 목록 자리 ${hit.size}가지를 망가뜨려도 던지지 않고 자리를 짚는다`, !bad.length && hit.size > 80, bad.slice(0, 6).join(' · '));
  const act = (effects, x = {}) => [{ id: 'go', label: '가기', effects, ...x }], read = (o) => patchMod.parsePatch(o), put = (o, res, opts) => { try { return patchMod.applyPatch(S('t', [V('hp', 3)]), { add: {}, update: {}, remove: {}, ...o }, res, opts); } catch (e) { return { threw: e.message }; } };
  const p1 = read({ add: { actions: act(EFF) } }), p2 = read({ update: { events: [{ id: 'e', choices: [{ label: '예', effects: EFF }] }] } }), p3 = read({ update: { events: [{ id: 'e', effects: null }] } });
  ck('★ AI 패치의 효과가 배열이 아니면 — 읽을 때 어느 항목인지 말한다', !p1.ok && /actions 'go'.*effects/.test(p1.errors[0]) && !p2.ok && /events 'e'.*effects/.test(p2.errors[0]), J([p1.errors, p2.errors])); ck('null로 칸을 지우는 것은 그대로 된다', p3.ok, J(p3.errors));
  const a = put({ add: { actions: act(EFF) } }), c = put({ add: { vars: [V('hp', 5)], actions: act(EFF) } }, { 'vars:hp': { rename: 'hp2' } }), d = put({ add: { actions: act(EFF) }, remove: { vars: ['hp'] } }, {}, { purge: () => { throw new Error('정리하다 멈춤'); } });
  ck('★ 합치다 멈춰도 던지지 않고 거절한다 — 그냥 · 개명 · 참조 정리', [a, c, d].every((r) => r.ok === false && r.errors.length > 0), J([a, c, d]));
}

// ── 설정집의 긴 글 ── 상한에서 잘리는데 "반영했어요"라고만 해서, 뒷부분이 사라진 것을 몰랐다
{
  const B = require(R('core/bible.js')), up = (body, desc) => B.applyBibleUpdate({ sections: [{ id: 'w', name: '세계', body: '짧은 글' }] }, { bible: { sections: [{ id: 'w', body: '가'.repeat(body) }], sheet: { desc: '나'.repeat(desc) } } });
  const r = up(7000, 9500), k = up(6000, 8000);
  ck('★ AI가 쓴 긴 글 — 담을 만큼 담고, 어느 글에서 몇 자가 빠졌는지 말한다', r.ok && r.bible.sections[0].body.length === 6000 && r.bible.sheet.desc.length === 8000 && /'세계' 본문[^·]*1,000자/.test(r.summary) && /캐릭터 설명[^·]*1,500자/.test(r.summary), r.summary);
  ck('안 잘렸으면 말이 없다', k.ok && !/빠졌/.test(k.summary), k.summary);
}

// ── 세이브 가져오기의 순서 ── 다른 채팅의 세이브는 옛 기록을 다 지운 뒤에 썼다 — 못 읽는 파일이거나 저장이 실패하면 이 채팅이 빈 채로 남았다
const sessionPart = async () => {
  const { SimSession } = require(R('core/session.js')), s = S('봇', [V('gold', 100)]), m = new Map(), b = { failAt: null, get: async (k) => m.get(k) ?? null, set: async (k, v) => { if (b.failAt && b.failAt(k)) throw new Error('저장 실패'); m.set(k, v); }, remove: async (k) => { m.delete(k); }, keys: async () => [...m.keys()] };
  const ses = new SimSession(s, b, { chatId: 'c1' }); await ses.init(-1); for (const i of [0, 2]) { await ses.onSend(i, ''); await ses.onOutput(i + 1, null); } const before = J([...m].sort()), data = { ...cp(await ses.exportData(3)), chatId: '다른 채팅' };
  const tryIt = async (d) => { try { return (await ses.importData(d, 3)).ok; } catch { return '던짐'; } };
  b.failAt = (k) => /:out:/.test(k); const r1 = await tryIt(data); b.failAt = null; ck('★ 저장이 실패하면 이 채팅의 기록이 그대로 남는다', r1 === '던짐' && J([...m].sort()) === before, J([r1, m.size]));
  const r2 = await tryIt({ ...data, current: { ...data.current, vars: '글자' } }); ck('★ 못 읽는 세이브면 이 채팅의 기록이 그대로 남는다', r2 === '던짐' && J([...m].sort()) === before, J([r2, m.size]));
  data.current.vars.gold = 777; const r3 = await tryIt(data); ck('넣으면 이 채팅의 앞 기록은 지워지고 그 상태에서 이어진다', r3 === true && [...m.keys()].join() === 'sim:c1:out:3' && ses.current.vars.gold === 777, J([r3, [...m.keys()]]));
};

// ── 이 PC의 Claude Code 다리 ── 창을 닫거나 새로 고쳐 부른 쪽이 끊겨도 CLI가 끝까지 돌아 구독 사용량을 썼다
const bridgePart = async () => {
  const { spawn } = require('child_process'), http = require('http'), nap = (ms) => new Promise((r) => setTimeout(r, ms)), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'simcore-cut-')), beat = path.join(dir, 'beat'), fake = path.join(dir, 'fake.js');
  // 가짜 CLI — 살아 있는 동안 계속 적는다. '빨리'면 바로, 아니면 6초 뒤에 답한다
  fs.writeFileSync(fake, `const fs = require('fs'); if (process.argv.includes('--version')) { console.log('9.9.9'); process.exit(0); } let t = ''; process.stdin.setEncoding('utf8').on('data', (c) => { t += c; }).on('end', () => { setInterval(() => fs.appendFileSync(${J(beat)}, '.'), 40); setTimeout(() => { console.log(JSON.stringify({ type: 'result', subtype: 'success', result: '왔어요', usage: {} })); process.exit(0); }, /빨리/.test(t) ? 50 : 6000); });`);
  const c = spawn(process.execPath, [R('tools/cli-bridge/simcore-cli-bridge.js')], { env: { ...process.env, SIMCORE_CLI_PORT: '0', SIMCORE_CLI_CLAUDE_BIN: fake, SIMCORE_CLI_CODEX_BIN: path.join(dir, 'none') }, windowsHide: true }); let out = ''; for (const s of [c.stdout, c.stderr]) s.setEncoding('utf8').on('data', (d) => { out += d; });
  try {
    for (let i = 0; i < 200 && !/LISTENING/.test(out); i++) await nap(50); const port = Number(/LISTENING http:\/\/[^:]+:(\d+)/.exec(out)[1]), n = () => { try { return fs.statSync(beat).size; } catch { return 0; } };
    const ask = (stream, text) => { const r = http.request({ host: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json' } }); r.on('error', () => {}); r.end(J({ model: 'claude-code', stream, messages: [{ role: 'user', content: text }] })); return r; };
    for (const stream of [false, true]) { fs.rmSync(beat, { force: true }); const r = ask(stream, '기다려'); for (let i = 0; i < 80 && !n(); i++) await nap(50); const a = n(); r.destroy(); await nap(900); const b = n(); await nap(300); ck(`★ 다리 — 부른 쪽이 끊기면 CLI를 멈춘다 (${stream ? '흘려 받기' : '한 번에 받기'})`, a > 0 && n() === b, J([a, b, n()])); }
    const got = await new Promise((done) => { ask(false, '빨리').on('response', (m) => { let s = ''; m.on('data', (d) => { s += d; }).on('end', () => done([m.statusCode, s])); }); }); ck('다리 — 안 끊은 것은 그대로 답이 온다', got[0] === 200 && /왔어요/.test(got[1]) && c.exitCode === null, J(got));
  } finally { c.kill(); await nap(100); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 안 멈춘 가짜가 쥐고 있다 */ } }
};

// ══ ② 크롬 ══
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', R('../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe });
  }
  return null;
}
/** 리수 흉내 — W.sel = 고른 캐릭터, 채팅은 그 캐릭터의 chatPage. alert은 패널이 떠 있으면 그 뒤에 가려진다 */
function mockRisu([chars, kv, args]) {
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x))), store = new Map(Object.entries(kv)), nil = async () => null;
  const W = window.W = { store, chars, sel: 0, alerts: [], rep: {}, han: {}, btn: [], shown: false, calls: 0, llm: null, failSet: null }, cur = () => W.chars[W.sel];
  const every = window.setInterval; window.setInterval = (f, ms, ...a) => every(f, ms >= 1000 ? ms / 10 : ms, ...a);   // 채팅 전환 감지(1.5초마다)를 기다리느라 시험이 길어지지 않게
  window.addEventListener('unhandledrejection', (e) => { (W.rejected ||= []).push(String(e.reason && e.reason.message)); });
  // 리스바드 1.2.0의 쓰기 권한 (v1.72.1) — W.perm이 있으면 새 리스바드: 처음 쓸 때 묻고, 거부면 오류 없이 아무것도 안 쓴다
  W.perm = args.perm || null; W.asked = [];
  const ask = async (k) => { if (!W.perm) return false; if (!(k in W.perm)) { W.asked.push(k); W.perm[k] = args.answer !== false; } return W.perm[k]; }, may = async () => !W.dropSet && (!W.perm || await ask('dbWrite'));
  window.Risuai = { getCharacter: async () => clone(cur()), setCharacter: async (c) => { if (await may()) W.chars[W.sel] = clone(c); }, getCurrentCharacterIndex: async () => W.sel, getCurrentChatIndex: async () => cur()?.chatPage || 0,
    getChatFromIndex: async (a, b) => clone(W.chars[a]?.chats?.[b]) ?? null, setChatToIndex: async (a, b, c) => { if (await may() && W.chars[a]?.chats[b]) W.chars[a].chats[b] = clone(c); },
    pluginStorage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { if (W.failSet && W.failSet(k)) throw new Error('저장 실패(시험)'); store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, keys: async () => [...store.keys()] },
    addRisuReplacer: async (k, f) => { W.rep[k] = f; }, addRisuScriptHandler: async (k, f) => { W.han[k] = f; }, registerButton: async (o, f) => { W.btn.push([o, f]); }, registerSetting: async (n, f) => { W.open = f; }, unregisterUIPart: nil,
    showContainer: async () => { W.shown = true; }, hideContainer: async () => { W.shown = false; }, alert: async (t) => { W.alerts.push([t, W.shown]); }, getArgument: async (k) => args[k] ?? (k === 'aux_model_mode' ? 'aux' : ''),
    runLLMModel: async (r) => { W.calls++; try { return { type: 'success', result: await (W.llm ? W.llm(r) : '{"changes":{},"reasons":{}}') }; } catch (e) { return { type: 'fail', result: e.message }; } },
    getRootDocument: nil, requestPluginPermission: ask, patchDatabase: async () => { if (!W.perm) throw new Error('API method patchDatabase not found'); return ask('dbWrite'); }, getDatabase: nil, onUnload: nil, setChatPanel: nil, registerBodyIntercepter: nil, readImage: nil, sendChat: nil, nativeFetch: async () => { throw new Error('없음'); } };
  W.chat = () => cur().chats[cur().chatPage || 0];
  W.send = async (t) => { const c = W.chat(); if (c.message.at(-1)?.role !== 'user') c.message.push({ role: 'user', data: t }); return (await W.rep.beforeRequest([{ role: 'user', content: t }], 'model')).at(-1).content; };
  W.reply = async (t) => { const o = await W.han.output(t); W.chat().message.push({ role: 'char', data: o }); return o; };
  W.turn = async (t, ch) => { const was = W.llm; W.llm = () => JSON.stringify({ changes: ch || {}, reasons: {} }); await W.send(t); await W.reply(t + ' — 답'); W.llm = was; };
  W.schema = (n = W.sel, c = '⚙simcore') => { const l = (W.chars[n].globalLore || []).find((x) => x && x.comment === c); return l ? JSON.parse(l.content) : null; };
  W.lore = (n = W.sel) => (W.chars[n].globalLore || []).map((l) => l && l.comment);
  W.keys = (pre) => [...store.keys()].filter((k) => k.startsWith(pre)).sort();
  W.st = () => window.__simcoreProfile.state().session?.current;
}
const SRC = fs.readFileSync(R('simcore.plugin.js'), 'utf8');

async function browserPart() {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const errors = [], jobs = [];
  async function open(chars, { store = {}, args = {}, show = true } = {}) {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', (e) => { p.errs.push(e.message); errors.push(e.message); });
    await p.setContent('<!DOCTYPE html><html><body></body></html>'); await p.evaluate(mockRisu, [chars, store, args]);
    await p.addScriptTag({ content: SRC }); await p.waitForFunction(() => window.W && !!W.open && !!W.han.output);
    if (show) await p.evaluate(() => W.open());
    return Object.assign(p, { nap: (ms = 60) => p.waitForTimeout(ms), go: (x) => p.click(`#sc-root .sc-maintab[data-page="${x}"]`), floor: (x) => p.click(`#sc-root .sc-maintab[data-floor="${x}"]`),
      see: async (sel) => ((await p.textContent(sel)) || '').replace(/\s+/g, ' ').trim(), file: (sel, o) => p.setInputFiles(sel, { name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : J(o)) }),
      ed: (t) => p.locator('#sc-editor button:visible', { hasText: t }), until: (f, a) => p.waitForFunction(f, a) });
  }
  const part = (name, fn) => jobs.push(async () => { try { await fn(); } catch (e) { ck(`${name} — 끝까지 돈다`, false, e.message.split('\n')[0]); } });   // 묶음끼리는 남남이라 아래에서 넷씩 같이 돌린다
  const openChat = async (p) => { await p.floor('top'); const x = p.locator('.sce-first-install-close:visible'); if (await x.count()) await x.click(); await p.ed('대화').first().click(); await p.nap(); };
  const say = async (p, text, btn = /^보내기$/) => { await p.locator('#sc-editor textarea.sce-chat-input:visible').first().fill(text); await p.ed(btn).last().click(); };

  part('모양이 틀린 스키마', async () => {
    const EFF = { set: 'hp', expr: 'hp + 1' }, base = S('봇', [V('hp', 10)]), bad = { ...S('남의 봇', [V('gold', 1)]), actions: [{ id: 'w', label: '일', effects: { set: 'gold', expr: '1' } }] };
    { // 빈 봇의 대화 — 스키마를 통째로 보내면서 효과를 배열 없이
      const p = await open([char('A', '가')]); await openChat(p);
      await p.evaluate((a) => { W.llm = () => a; }, '이렇게요.\n```json\n' + J({ ...base, actions: [{ id: 'go', label: '가기', effects: EFF }] }) + '\n```');
      await say(p, '쉬는 단추를 넣어 줘'); await p.until(() => W.calls >= 1); await p.nap(400); const t = await p.see('#sc-editor');
      ck('★ 빈 봇의 대화 — 답을 끝없이 기다리지 않는다', !/기다리고 있어요/.test(t) && await p.ed(/^보내기$/).count() > 0, t.slice(-200));
      ck('★ 틀린 자리를 붙여 한 번 더 시킨다', await p.evaluate(() => W.calls) === 2 && /effects/.test(t), J([await p.evaluate(() => W.calls), await p.evaluate(() => W.rejected)])); await p.close();
    }
    { // 있는 봇 — 정리한 패치의 효과가 배열이 아니다. 다시 시켜 고친 것을 받는다
      const p = await open([char('A', '가', { globalLore: [sim(base)] })]); await openChat(p);
      await p.evaluate(([x, y]) => { W.llm = () => (W.calls === 1 ? x : y); }, [{ add: { actions: [{ id: 'go', label: '가기', effects: EFF }] } }, { add: { actions: [{ id: 'go', label: '가기', effects: [EFF] }] } }].map(J));
      await say(p, '쉬는 단추', /정리해서 반영/); await p.until(() => W.calls >= 2).catch(() => {}); await p.nap(200);
      const put = p.ed('선택한'); if (await put.count()) await put.first().click(); await p.nap(150); await p.go('work');
      ck('★ 정리해서 반영 — 틀린 모양은 다시 시키고, 고친 것은 [반영]이 눌린다', await p.evaluate(() => W.calls) === 2 && /아직 반영하지 않은 변경/.test(await p.see('#sc-work-warn')) && !p.errs.length, J([await p.evaluate(() => W.calls), p.errs])); await p.close();
    }
    { // 그런 스키마가 깔린 봇 — 패널이 열리고 되돌릴 수 있다
      const p = await open([char('A', '가', { globalLore: [sim(base), lore('마을', '내 글')] }), char('B', '나', { globalLore: [sim(bad)] })]);
      await p.go('save'); await p.file('#sc-bundle-file', { simcoreBundle: 1, name: '남의 봇', lorebook: [sim(bad)] }); await p.nap(150); await p.click('#sc-bundle-apply'); await p.nap(200); await p.click('#sc-close');
      const r = await p.evaluate(async () => { try { await W.open(); return W.shown; } catch (e) { return e.message; } });
      ck('★ 깨진 스키마가 깔린 봇에서도 패널이 열리고 어디가 틀렸는지 보인다', r === true && /actions\[0\]\.effects/.test(await p.see('#sc-status')), J([r, await p.evaluate(() => document.getElementById('sc-status')?.textContent.slice(0, 120))]));
      // 앞에서 보던 봇의 스키마가 이 봇의 편집기에 들어오지 않는다 — 들어오면 [적용] 한 번에 남의 봇이 깔린다
      const q = await open([char('A', '가', { globalLore: [sim(base)] }), char('B', '나', { globalLore: [sim(bad)] })]); await q.floor('deep'); await q.click('#sc-close'); await q.evaluate(() => { W.sel = 1; return W.open().catch(() => {}); }); await q.nap(); await q.go('work').catch(() => {});
      const w = await q.evaluate(() => document.getElementById('sc-work-warn')?.textContent || ''); await q.click('#sc-install').catch(() => {}); await q.nap(150);
      ck('★ 깨진 봇으로 옮기면 앞 봇의 작업본이 따라오지 않는다', !/'봇'/.test(w) && await q.evaluate(() => W.schema(1).meta.name) === '남의 봇', J([w.slice(0, 160), await q.evaluate(() => W.schema(1).meta.name)])); await p.close(); await q.close();
    }
  });

  // AI가 답하는 몇십 초 동안 다른 봇을 보러 가는 것 — 답이 그 봇의 저장 칸을 덮어 대화와 설정집이 영영 사라졌다
  part('답을 기다리다 다른 봇으로', async () => {
    const chatsB = { current: { id: 'cB', title: '나 상담', msgs: [{ role: 'user', text: '나 봇의 대화', ts: 1 }] }, shelf: [{ id: 'old', title: '지난 것', msgs: [{ role: 'user', text: '지난 대화', ts: 1 }], at: 1 }] };
    const bibleB = { v: 1, title: '나 설정집', premise: '석 달 동안 정리한 것', sections: [{ id: 'hero', kind: 'character', name: '주인공', keys: [], always: true, body: '전문' }] };
    const two = () => [char('A', '가', { globalLore: [sim(S('가 봇', [V('hp', 1)]))] }), char('B', '나', { globalLore: [sim(S('나 봇', [V('mp', 1)]))] })], store = { 'sim:chats:B': J(chatsB), 'sim:bible:B': J(bibleB) };
    const got = (p, k) => p.evaluate((x) => JSON.parse(W.store.get(x) || 'null'), k), hold = (p) => p.evaluate(() => { W.llm = () => new Promise((r) => { W.answer = r; }); });
    for (const back of [false, true]) {   // 닫고 옮기기만 / 옮긴 봇에서 패널까지 열기 (편집기가 새로 선다)
      const how = back ? '옮긴 봇에서 패널을 열어도' : '옮기기만 해도';
      const p = await open(two(), { store }); await openChat(p); await hold(p); await say(p, '가 봇에 마을을 넣자'); await p.until(() => !!W.answer); await p.nap(450);
      await p.click('#sc-close'); await p.evaluate(() => { W.sel = 1; }); await p.nap(260); if (back) { await p.evaluate(() => W.open()); await p.nap(); }
      await p.evaluate(() => W.answer('좋아요. 마을은 이렇게 나눠 볼게요.')); await p.nap(550); const a = await got(p, 'sim:chats:A'), b0 = await got(p, 'sim:chats:B');
      ck(`★ 대화 — ${how} 그 봇의 대화는 그대로다`, b0.current.msgs[0].text === '나 봇의 대화' && b0.shelf.length === 1, J(b0)); ck(`★ 대화 — ${how} 답은 원래 봇에 남는다`, a?.current.msgs.length === 2 && /마을은 이렇게/.test(a.current.msgs[1].text), J(a));
      if (back) { await openChat(p); const t = await p.see('#sc-editor'); ck('옮긴 봇의 화면에 남의 대화가 안 뜬다', /나 봇의 대화/.test(t) && !/마을을 넣자/.test(t), ''); } await p.close();
      const q = await open(two(), { store }); await q.floor('bible'); await hold(q); await say(q, '정리해 줘'); await q.until(() => !!W.answer); await q.click('#sc-close'); await q.evaluate(() => { W.sel = 1; }); await q.nap(260); if (back) { await q.evaluate(() => W.open()); await q.nap(); }
      await q.evaluate((x) => W.answer(x), '정리했어요.\n```json\n' + J({ bible: { title: '가 설정집', sections: [{ id: 'town', kind: 'place', name: '마을', body: '작은 마을' }] } }) + '\n```'); await q.nap(450);
      ck(`★ 설정집 — ${how} 그 봇 것은 그대로, 답은 원래 봇에`, (await got(q, 'sim:bible:B')).title === '나 설정집' && (await got(q, 'sim:bible:A'))?.title === '가 설정집', J([await got(q, 'sim:bible:B'), await got(q, 'sim:bible:A')])); await q.close();
    }
    const p = await open([null, ...two()], { store: {} }); await p.floor('bible'); await p.click('#sc-close'); await p.evaluate(() => { W.sel = 1; return W.open(); }); await p.floor('bible'); await p.locator('.sce-bible-title').fill('가 제목'); await p.locator('.sce-bible-title').blur(); await p.nap(350);
    ck('캐릭터를 안 고른 채 연 편집기도, 고른 뒤에는 그 봇의 칸에 적는다', (await got(p, 'sim:bible:A'))?.title === '가 제목' && !(await p.evaluate(() => W.store.has('sim:bible:null'))), J(await p.evaluate(() => W.keys('sim:bible')))); await p.close();
  });

  // [새 시작] 카드 — 다음 채팅에 쓸 프리셋을 고르려다 지금 채팅의 값과 시계가 한 번에 시작값으로 돌아갔다
  part('새 시작 카드', async () => {
    const BAG = { id: 'bag', label: '가방', type: 'list', init: [], maxItems: 9 }, s = S('봇', [V('hp', 10), V('gold', 100), V('skip_min', 0, { max: 1440 }), BAG], { time: { start: '2026-04-01 07:30', advance: 'explicit', expose: ['date', 'clock'] },
      setup: { presets: [{ id: 'easy', label: '쉬움', set: { gold: 500, hp: 20 } }, { id: 'hard', label: '어려움', set: { gold: 0, hp: 5, bag: [] }, startAt: '2026-04-01 07:30' }], ai: { enabled: false, vars: [] } } });
    const two = () => [char('A', '가', { globalLore: [sim(s)], chats: [chat('c1'), chat('c2'), chat('c3')] })], vars = (p) => p.evaluate(() => { const c = W.st(); return JSON.stringify([c.vars.hp, c.vars.gold, c.vars.bag.join(), c.vars.time_epoch, c.meta.turn]); });
    const press = (p, t) => p.locator('#sc-presets button', { hasText: t }).first().click(), move = async (p, n) => { await p.evaluate((x) => { W.chars[0].chatPage = x; }, n); await p.nap(260); };
    { const p = await open(two()); await p.evaluate(async () => { await W.turn('하나', { gold: 200 }); await W.turn('둘', { bag: { add: ['할머니의 편지'] }, skip_min: 600 }); await W.open(); }); await p.nap(); const v0 = await vars(p);
      await press(p, '어려움'); await p.nap(); const t = await p.see('#sc-presets');
      ck('★ 진행 중인 채팅 — 프리셋을 눌러도 바로 덮지 않고 어디에 쓸지 묻는다', await vars(p) === v0 && /새 채팅부터 쓰기/.test(t) && /지금 값이 지워져요/.test(t), J([v0, await vars(p), t]));
      await press(p, '새 채팅부터 쓰기'); await p.nap(); ck('★ [새 채팅부터 쓰기] — 지금 값은 그대로, 고른 표시만 바뀐다', await vars(p) === v0 && /✓ 어려움/.test(await p.see('#sc-presets')) && !/새 채팅부터 쓰기/.test(await p.see('#sc-presets')), await vars(p));
      await move(p, 1); ck('새 채팅은 고른 프리셋으로 시작한다', J(JSON.parse(await vars(p)).slice(0, 2)) === '[5,0]', await vars(p)); await move(p, 0); await p.evaluate(() => W.open()); await p.nap();
      await press(p, '어려움'); await press(p, '지금 채팅도'); await p.nap(); ck('★ [지금 채팅도 처음 값으로]는 한 번 더 물어본다', await vars(p) === v0, await vars(p));
      await press(p, '한 번 더'); await p.nap(); const v1 = JSON.parse(await vars(p)), saved = await p.evaluate(() => JSON.parse(W.store.get('sim:A:c1:out:3')).vars.gold); ck('두 번째에 바뀌고 저장된다', J(v1.slice(0, 3)) === '[5,0,""]' && saved === 0, J([v1, saved])); await p.close(); }
    { const p = await open(two()); await press(p, '쉬움'); await p.nap(); ck('시작 전인 채팅에는 바로 들어간다', J(JSON.parse(await vars(p)).slice(0, 2)) === '[20,500]', await vars(p));
      // 첫 말 전에 산 것 — 나갔다 오면 프리셋이 다시 얹혀 돈만 돌아오고 물건은 남았다
      const row = (id) => p.locator('#sc-vars tr', { hasText: `(${id})` }); await row('gold').locator('input').fill('30'); await row('gold').locator('button').click(); await p.nap(); await move(p, 1); await move(p, 0);
      ck('★ 첫 말 전에 고친 값이 채팅을 나갔다 와도 남는다', JSON.parse(await vars(p))[1] === 30, await vars(p));
      await p.evaluate(async () => { await W.turn('시작', {}); }); ck('첫 턴 뒤에도 그 값이다', JSON.parse(await vars(p))[1] === 30, await vars(p));
      // 되돌릴 수 없는 단추
      await p.evaluate(() => W.open()); await p.click('#sc-resetall'); await p.nap(); ck('★ [상태 완전 초기화]는 한 번으로는 안 지운다', JSON.parse(await vars(p))[1] === 30 && /한 번 더/.test(await p.see('#sc-resetall')), await vars(p));
      await p.click('#sc-resetall'); await p.nap(150); ck('두 번째에 지우고, 고른 프리셋의 시작값으로 선다', J(JSON.parse(await vars(p)).slice(0, 2)) === '[20,500]' && !/한 번 더/.test(await p.see('#sc-resetall')), await vars(p));
      await p.evaluate(async () => { await W.send('답을 기다리는 중'); }); await press(p, '어려움'); await p.nap(); const v2 = await vars(p); await p.click('#sc-resetall'); await p.click('#sc-resetall'); await p.nap();
      ck('★ 턴 중 — 막고, 까닭이 패널 안에 보인다 (리수 알림은 패널 뒤에 가려진다)', await vars(p) === v2 && /턴이 진행 중/.test(await p.see('#sc-page-play')) && !(await p.evaluate(() => W.alerts.length)), J([await vars(p), await p.evaluate(() => W.alerts)]));
      // 값을 고친 직후(적용됨 표시가 떠 있는 1.4초)에 턴이 시작돼도 까닭이 안 지워진다
      await p.evaluate(async () => { await W.reply('답'); }); await p.nap(1200); await row('gold').locator('input').fill('77'); await row('gold').locator('button').click(); await p.nap(); await p.evaluate(async () => { await W.send('또 기다리는 중'); }); await p.click('#sc-resetall'); await p.nap(1700);
      ck('★ 고친 직후에 턴이 시작돼도 까닭이 남아 있다', /턴이 진행 중/.test(await p.see('#sc-page-play')) && JSON.parse(await vars(p))[1] === 77, await p.see('#sc-start-say')); await p.close(); }
    { // 표식이 없던 때의 시작 전 저장본 — 한 번 얹히고, 그 뒤에 고친 것은 남는다
      const boot = { vars: { hp: 10, gold: 100, skip_min: 0, bag: [] }, meta: { turn: 0, setupDone: false, armed: {}, actionLastUsed: {}, eventLastFired: {}, firedOnce: {}, pendingNotifies: [] } };
      const p = await open(two(), { store: { 'sim:start-preset:A': 'easy', 'sim:A:c1:boot:0': J(boot) } }); const a = JSON.parse(await vars(p))[1]; await p.locator('#sc-vars tr', { hasText: '(gold)' }).locator('input').fill('44'); await p.locator('#sc-vars tr', { hasText: '(gold)' }).locator('button').click(); await p.nap(); await move(p, 1); await move(p, 0);
      ck('옛 저장본도 한 번만 얹힌다', a === 500 && JSON.parse(await vars(p))[1] === 44, J([a, await vars(p)])); await p.close(); }
  });

  // 현황 표 — 답을 기다리는 동안 고치면 "적용됨"이라 해 놓고 사라졌고, 답이 와도 옛 표가 남아 거기서 누르면 방금 얻은 것까지 지워졌다
  part('현황 표와 턴', async () => {
    const s = S('봇', [V('hp', 10), V('gold', 100), V('skip_min', 0, { max: 1440 }), { id: 'bag', label: '가방', type: 'list', init: ['빵', '물통'], maxItems: 9 }], { time: { start: '2026-04-01 07:30', advance: 'explicit', expose: ['date', 'clock'] }, actions: [{ id: 'rest', label: '쉬기', effects: [{ set: 'hp', expr: 'hp + 1' }] }] });
    const p = await open([char('A', '가', { globalLore: [sim(s)] })]), row = (id) => p.locator('#sc-vars tr', { hasText: `(${id})` }), BUSY = /턴이 진행 중/, now = () => p.evaluate(() => { const v = W.st().vars; return JSON.stringify([v.hp, v.gold, v.bag, v.time_epoch % 1440]); });
    await p.evaluate(async () => { await W.turn('하나', {}); await W.send('용을 잡았다'); await W.open(); }); await p.nap(); const v0 = await now();
    await row('hp').locator('input').fill('77'); await row('hp').locator('button').click(); await p.nap(); const t1 = await row('hp').innerText(), v1 = await now();
    ck('★ 턴 중 값 고치기 — 안 바꾸고, 그 자리에 까닭을 적고, 쓰던 글은 남긴다', v1 === v0 && BUSY.test(t1) && !/적용됨/.test(t1) && await row('hp').locator('input').inputValue() === '77', J([v1, t1]));
    await row('bag').locator('.chip', { hasText: '빵' }).locator('button').click(); await row('bag').locator('.sc-var-add input').fill('물약 1'); await row('bag').locator('.sc-var-add button').click(); await p.nap(); const t2 = await row('bag').innerText();
    ck('★ 턴 중 목록 — 빼기 · 더하기도', await now() === v0 && BUSY.test(t2) && await row('bag').locator('.sc-var-add input').inputValue() === '물약 1', J([await now(), t2]));
    await p.locator('.sc-clock-quick button', { hasText: '+1일' }).click(); await p.nap(); ck('★ 턴 중 시계', await now() === v0 && BUSY.test(await p.see('#sc-clock')), await now());
    await p.locator('#sc-actions button', { hasText: '쉬기' }).click(); await p.nap(); ck('★ 턴 중 행동 — 아무 반응이 없던 것', BUSY.test(await p.see('#sc-actions')) && !(await p.evaluate(() => W.st().meta.armed.rest)), await p.see('#sc-actions'));
    await p.evaluate(async () => { W.llm = () => JSON.stringify({ changes: { gold: 350, bag: { add: ['용의 비늘'] }, skip_min: 480 }, reasons: {} }); await W.reply('용이 쓰러졌다.'); }); await p.nap(280);   // 패널은 그대로 열려 있다
    ck('★ 답이 오면 열린 표가 새 값으로 — 쓰던 글은 그대로', /450/.test(await row('gold').innerText()) && /용의 비늘/.test(await row('bag').innerText()) && /15:30/.test(await p.see('#sc-clock')) && !BUSY.test(await p.see('#sc-page-play')) && await row('hp').locator('input').inputValue() === '77' && await row('hp').locator('button').isEnabled(), J([await row('gold').innerText(), await row('hp').locator('input').inputValue()]));
    // 새로 그리기 직전에 누른 셈 — 옛 표의 단추라도 지금 상태에서 그 항목만 뺀다
    await p.evaluate(() => { const c = W.st(); c.vars.bag = ['열쇠', ...c.vars.bag]; c.vars.time_epoch += 60; }); await row('bag').locator('.chip', { hasText: '빵' }).locator('button').click(); await p.nap(); ck('★ 목록의 ✕는 그 항목만 뺀다', J(JSON.parse(await now())[2]) === J(['열쇠', '물통', '용의 비늘']), await now());
    await p.evaluate(() => { W.st().vars.time_epoch += 60; }); await p.locator('.sc-clock-quick button', { hasText: '+1시간' }).click(); await p.nap(); ck('★ [+1시간]은 지금 시각에서 더한다', JSON.parse(await now())[3] === 18 * 60 + 30, await now());
    await row('hp').locator('button').click(); await p.nap(); ck('턴이 끝나면 고친 값이 들어가고 저장된다', JSON.parse(await now())[0] === 77 && await p.evaluate(() => JSON.parse(W.store.get('sim:A:A-1:out:3')).vars.hp) === 77, await now()); await p.close();
  });

  part('쓰는 중인 칸', async () => {   // 답이 온 뒤에도 뒤에서 상태가 갈린다(게시판 · 시트 갱신) — 그때마다 다시 그리면 쓰다가 커서를 잃는다
    const p = await open([char('A', '가', { globalLore: [sim(S('봇', [V('hp', 10)], { sheets: {} }))] })]); await p.evaluate(async () => { await W.turn('안녕', {}); W.st().sheets.slots['아린'] = { 관계: '' }; await W.open(); }); await p.nap(120);
    const swap = () => p.evaluate(() => { const s = __simcoreProfile.state().session; s.current = JSON.parse(JSON.stringify(s.current)); s.current.vars.hp++; }), typed = async (el) => { await el.click(); await p.keyboard.type('쓰던 글'); await swap(); await p.nap(280); await p.keyboard.type(' 이어서'); return el.inputValue(); };
    const a = await typed(p.locator('#sc-sheets textarea').first()), hp0 = await p.locator('#sc-vars').innerText(); await p.locator('#sc-sheets textarea').first().blur(); await p.nap(280); const hp1 = await p.locator('#sc-vars').innerText(), kept = await p.evaluate(() => W.st().sheets.slots['아린'].관계); await p.go('work'); const b = await typed(p.locator('#sc-profile-manage input').first());
    ck('★ 시트 칸 · 프로필 이름을 쓰는 중에는 다시 그리지 않는다', a === '쓰던 글 이어서' && b === '쓰던 글 이어서', J([a, b])); ck('칸을 벗어나면 저장되고 새 값으로 그린다', kept === '쓰던 글 이어서' && hp0 !== hp1 && /11/.test(hp1), J([kept, hp0, hp1])); await p.close();
  });

  // 세이브 가져오기 — 파일을 고르는 순간 봇 설정과 이 채팅의 기록이 바뀌었다. 남의 봇 것이어도, 못 넣은 것이 있어도 "완료"였다
  part('세이브 가져오기', async () => {
    const own = S('영지 봇', [V('gold', 100), V('pop', 20)]), idol = S('아이돌 봇', [V('fans', 5)]), save = (s, x = {}) => ({ simcoreSave: 1, schemaName: s.meta.name, schema: s, chatId: '남의 채팅', lastOutIndex: 5, current: { vars: Object.fromEntries(s.vars.map((v) => [v.id, 42])), meta: { turn: 12 } }, snapshots: {}, ...x });
    const mk = async (x) => { const p = await open([char('A', '영지', { globalLore: [sim(own)] }), char('B', '빈 카드')], x); await p.evaluate(async () => { await W.turn('하나', { gold: 50 }); await W.open(); }); await p.go('save'); return p; };
    const now = (p) => p.evaluate(() => JSON.stringify([W.schema()?.meta.name, W.st()?.vars.gold ?? null, W.st()?.meta.turn ?? null, W.keys('sim:A:A-1:').length])), say = (p) => p.see('#sc-save-report'), pick = async (p, d) => { await p.file('#sc-import-file', d); await p.nap(150); }, again = async (p) => { await p.click('#sc-import'); await p.nap(350); };
    { const p = await mk(), v0 = await now(p); await pick(p, save(idol)); const t = await say(p);
      ck('★ 파일을 골라도 바로 안 바뀐다 — 어느 봇의 몇 턴 것인지, 다른 봇 · 다른 채팅의 것인지 보인다', await now(p) === v0 && /'아이돌 봇'/.test(t) && /12턴/.test(t) && /지금 봇은 '영지 봇'/.test(t) && /다른 채팅/.test(t) && /한 번 더/.test(t), J([await now(p), t]));
      await p.uncheck('#sc-import-schema'); await p.nap(80); ck('봇 설정을 바꿀지는 칸을 따라 다시 적는다', /지금 것을 그대로/.test(await say(p)) && /fans/.test(await say(p)), await say(p)); await p.check('#sc-import-schema'); await p.nap(80);
      await p.evaluate(() => { W.sel = 1; }); await again(p); ck('★ 요약을 본 뒤 캐릭터가 바뀌면 넣지 않는다', /바뀌었어요/.test(await say(p)) && await p.evaluate(() => W.lore(1).length) === 0, await say(p)); await p.evaluate(() => { W.sel = 0; return W.open(); });
      await pick(p, save(own, { current: { vars: { gold: 777, pop: 9 }, meta: { turn: 30 } } })); const t2 = await say(p); await again(p); ck('한 번 더 누르면 넣는다', !/지금 봇은/.test(t2) && J(JSON.parse(await now(p)).slice(0, 3)) === '["영지 봇",777,30]' && /가져오기 완료/.test(await say(p)), J([t2, await now(p), await say(p)]));
      await p.evaluate(async () => { await W.send('기다리는 중'); }); const v2 = await now(p); await pick(p, save(own)); ck('턴 중에는 막고 알린다', /턴이 진행 중/.test(await say(p)) && await now(p) === v2, await say(p)); await p.close(); }
    { const p = await mk(), v0 = await now(p); await pick(p, save(own, { schemaName: { toString: 1 } })); const t = await say(p); await again(p); ck('요약을 못 그린 파일은 한 번 더 눌러도 안 들어간다', /가져오기 실패/.test(t) && await now(p) === v0, J([t, await now(p)])); await p.close(); }
    { const p = await mk(), broken = { ...own, vars: [...own.vars, V('ore', 3)], derived: [{ id: 'rich', label: '부', expr: 'gold > ' }] }; await pick(p, save(broken)); const t = await say(p); await again(p);
      ck('★ 동봉 스키마를 못 넣으면 그렇다고, 까닭과 함께', /검증을 못 넘/.test(t) && /derived/.test(t) && /검증을 못 넘/.test(await say(p)) && JSON.parse(await now(p))[1] === 42, J([t, await say(p)]));
      await p.evaluate(() => { W.sel = 1; return W.open(); }); await pick(p, save(broken)); const t2 = await say(p); await pick(p, save(own, { schema: undefined })); const t3 = await say(p); ck('★ 스키마가 없는 카드 — 못 넘은 것과 안 든 것을 가려 말한다', /검증을 못 넘/.test(t2) && !/들어 있지 않/.test(t2) && /들어 있지 않/.test(t3), J([t2, t3]));
      // 안내대로 스키마를 넣고 같은 파일을 다시 — 브라우저는 칸이 안 비어 있으면 아무 일도 안 한다
      const f = path.join(require('os').tmpdir(), `simcore-세이브-${process.pid}.json`); fs.writeFileSync(f, J(save(own, { schema: undefined }))); const cdp = await p.context().newCDPSession(p), real = async () => { const { root } = await cdp.send('DOM.getDocument'), { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#sc-import-file' }); await cdp.send('DOM.setFileInputFiles', { files: [f], nodeId }); await p.nap(150); };
      await real(); await put(p, own); await p.evaluate(() => { document.getElementById('sc-save-report').textContent = ''; }); await real(); ck('★ 안내대로 고친 뒤 같은 파일을 다시 고르면 읽는다', /12턴/.test(await say(p)), await say(p)); fs.unlinkSync(f); await p.close(); }
    { const p = await mk(); await p.floor('deep'); await p.ed('+ 변수 추가').first().click(); await p.nap(260); await p.go('save'); await pick(p, save(idol)); ck('★ 적용 안 한 작업본도 바뀐다고 알린다', /작업본/.test(await say(p)), await say(p)); await p.close(); }
  });

  part('설정집에 붙여 넣은 긴 글', async () => {
    const p = await open([char('A', '가', { globalLore: [sim(S('봇', [V('hp', 1)]))] })], { store: { 'sim:bible:A': J({ v: 1, title: '설정', sections: [{ id: 'w', kind: 'world', name: '세계', keys: [], body: '짧은 글' }], sheet: { name: '아린', desc: '경비대장', first: '' } }) } }); await p.floor('bible'); await p.nap(120);
    const area = (n) => p.locator(`#sc-editor textarea[aria-label="${n}"]`), told = (t) => p.locator('#sc-editor .sce-warn:visible', { hasText: t }).count(), paste = async (n, len) => { await area(n).fill('가'.repeat(len)); await area(n).blur(); await p.nap(80); };
    await p.locator('#sc-editor .sce-bible-card summary').click(); await paste('본문', 8000); const a = await told(/'세계' 본문.*2,000자/); await p.nap(280);
    ck('★ 항목 본문 — 접힌 카드 밖에 몇 자가 빠졌는지 보인다', a === 1 && await p.evaluate(() => JSON.parse(W.store.get('sim:bible:A')).sections[0].body.length) === 6000, String(a));
    const got = []; for (const [n, len, t] of [['캐릭 설정집 원문', 41000, /원문.*1,000자/], ['캐릭터 시트 형식', 6500, /형식.*500자/], ['캐릭터 설명', 8300, /설명.*300자/], ['첫 메시지', 8001, /첫 메시지.* 1자/], ['전제', 610, /전제.*10자/]]) { await paste(n, len); got.push([n, await told(t), await told('빠졌어요')]); }
    ck('★ 원문 · 형식 · 설명 · 첫 메시지 · 전제도, 방금 고친 칸 하나에만', got.every((x) => x[1] === 1 && x[2] === 1), J(got)); await paste('전제', 20); ck('줄여 쓰면 사라진다', await told('빠졌어요') === 0, ''); await p.close();
  });

  part('세션 시계의 경과일', async () => {   // 프리셋이 다른 날에서 시작하면 첫날부터 "244일째"였다
    const s = S('봇', [V('hp', 10)], { time: { start: '2026-04-01 07:30', advance: 'explicit', expose: ['date', 'clock'] }, setup: { presets: [{ id: 'winter', label: '겨울', set: {}, startAt: '2026-12-01 07:30' }] } });
    const p = await open([char('A', '가', { globalLore: [sim(s)] })], { store: { 'sim:start-preset:A': 'winter' } }), t = await p.see('#sc-clock'); ck('★ 다른 날에서 시작한 판도 시작한 날부터 센다', /시작 2026-12-01부터 0일째/.test(t), t); await p.close();
  });

  // [미러에서 복원] — 변수 말고 게시글 · 톡방 · 시트 칸까지 비웠고, 복원한 값은 나갔다 오면 시작 프리셋으로 되돌아갔다
  part('미러에서 복원', async () => {
    const s = S('봇', [V('hp', 10), V('gold', 100), { id: 'ppl', label: '동료', type: 'list', init: ['아린'], maxItems: 9 }], { board: { label: '게시판', guide: '짧게' }, messenger: { label: '메신저', contactsVar: 'ppl', guide: '짧게' }, sheets: {}, setup: { presets: [{ id: 'easy', label: '쉬움', set: { gold: 500 } }], ai: { enabled: false, vars: [] } } });
    const p = await open([char('A', '가', { globalLore: [sim(s)] })]); await p.evaluate(async () => { await W.turn('안녕', {}); const c = W.st(); c.board.posts.push({ id: 'p1', title: '첫 글', body: 'x', author: '아린', re: [], turn: 1 }); c.msgr.rooms.push({ id: 'r1', name: '아린', kind: 'dm', members: ['아린'], log: [{ who: '아린', text: '톡', turn: 1 }] }); c.sheets.slots['아린'] = { 관계: '연인' }; W.chat().scriptstate.$gold = '4321'; await W.open(); });
    await p.go('save'); await p.click('#sc-mirror'); await p.nap(120); const r = await p.evaluate(() => { const c = W.st(); return [c.vars.gold, c.board.posts.length, c.msgr.rooms.length, c.sheets.slots, c.meta.turn]; });
    ck('★ 변수만 되살리고 게시글 · 톡방 · 시트 칸은 남긴다', J(r) === J([4321, 1, 1, { 아린: { 관계: '연인' } }, 1]), J(r)); await p.close();
    const msgs = [0, 1, 2].flatMap((i) => [{ role: 'user', data: 'u' + i }, { role: 'char', data: `c${i}\n\n⟦simcore:${i * 2 + 1}⟧` }]);   // 다른 기기에서 옮겨 온 채팅 — 스냅샷은 없고 미러만 있다
    const q = await open([char('A', '가', { globalLore: [sim(s)], chats: [chat('moved', { message: msgs, scriptstate: { $hp: '3', $gold: '4321' } }), chat('other')] })], { store: { 'sim:start-preset:A': 'easy' } }), gold = () => q.evaluate(() => W.st().vars.gold);
    await q.go('save'); await q.click('#sc-mirror'); await q.nap(120); const g1 = await gold(); for (const n of [1, 0]) { await q.evaluate((x) => { W.chars[0].chatPage = x; }, n); await q.nap(260); }
    ck('★ 되살린 값이 채팅을 나갔다 와도 남는다', g1 === 4321 && await gold() === 4321, J([g1, await gold()])); await q.close();
  });

  // 백업 — 다섯 개를 쌓아 두고 맨 위 하나만 꺼내 주었고, 봇 통째를 날것으로 적어 설정 파일의 4할이 백업이었다
  const N = (n) => S('봇 v' + n, Array.from({ length: n }, (_, i) => V('v' + i, i, { desc: '백업이 줄어드는지 보려고 적는 긴 설명 '.repeat(8) })));
  const put = (p, s, prof = '') => p.evaluate(([x, n]) => __simcoreProfile.install(x, n).then((r) => r.ok), [s, prof]), rows = (p, sel) => p.locator(`${sel} button`, { hasText: /열기|되돌리기|이때로/ });
  part('스키마 백업', async () => {
    const p = await open([char('A', '가', { globalLore: [sim(N(1))] })], { store: { 'sim:schema-backup:A:1600000000000': J(N(9)) } });   // 앞의 것은 옛 판이 적은 날것
    for (const n of [2, 3, 4]) await put(p, N(n)); await p.evaluate(() => W.open()); await p.go('work'); await p.click('#sc-schema-restore'); await p.nap(150); const t = await p.see('#sc-schema-report');
    ck('★ [백업 복원] — 날짜가 붙은 목록이 새것부터 뜨고, 옛 날것도 섞여 읽힌다', /봇 v3.*봇 v2.*봇 v1.*봇 v9/.test(t) && await rows(p, '#sc-schema-report').count() === 4 && /2020/.test(t), t);
    const raw = await p.evaluate(() => W.keys('sim:schema-backup:A:').map((k) => W.store.get(k))); ck('★ 새로 적는 백업은 줄어 있다', raw.slice(1).every((x) => x.startsWith('gz1:')) && raw[3].length < J(N(3)).length / 2, J(raw.map((x) => [x.slice(0, 6), x.length])));
    await rows(p, '#sc-schema-report').nth(2).click(); await p.nap(280); const w = await p.see('#sc-work-warn'); ck('★ 맨 위가 아닌 것도 꺼낸다', /작업본 '봇 v1'/.test(w), w);
    await p.click('#sc-install'); await p.nap(150); ck('꺼낸 것을 적용할 수 있다', (await p.evaluate(() => W.schema().meta.name)) === '봇 v1', ''); await p.close();
    // 같은 것을 또 쌓지 않는다 — 제거 → 다시 설치 → 제거
    const q = await open([char('A', '가', { globalLore: [sim(N(2))] })]); for (let i = 0; i < 2; i++) { await q.go('work'); await q.click('#sc-uninstall'); await q.nap(80); await put(q, N(2)); }
    ck('★ 바로 앞 백업과 똑같으면 새로 쌓지 않는다', await q.evaluate(() => W.keys('sim:schema-backup:A:').length) === 1, String(await q.evaluate(() => W.keys('sim:schema-backup:A:').length))); await q.close();
    const o = await open([char('A', '가', { globalLore: [sim(N(1))] })]); await o.evaluate(() => { delete window.CompressionStream; }); await put(o, N(2)); await o.evaluate(() => W.open()); await o.go('work'); await o.click('#sc-schema-restore'); await o.nap(120);
    ck('줄이지 못하는 환경이면 날것으로 적고, 똑같이 꺼낸다', await o.evaluate(() => W.store.get(W.keys('sim:schema-backup:A:')[0]).startsWith('{')) && /봇 v1/.test(await o.see('#sc-schema-report')), await o.see('#sc-schema-report')); await o.close();
  });

  // 새로 적는 것만 줄이면 옛 판이 쌓아 둔 날것이 다 밀려날 때까지 설정 파일이 그대로다 — 다음 백업이 뜰 때 남아 있는 것도 같이 줄인다
  part('쌓여 있던 날것 백업', async () => {
    const T0 = 1600000000000, raw = {}; for (const i of [0, 1, 2]) { raw[`sim:schema-backup:A:${T0 + i}`] = J(N(6 + i)); raw[`sim:bundle-backup:A:${T0 + i}`] = J({ lorebook: [sim(N(6 + i))], regex: [], bases: {} }); raw[`sim:profile-backup:A:${T0 + i}`] = J({ comment: '⚙simcore:마법사', content: J(N(6 + i)), why: '수정' }); }
    const p = await open([char('A', '가', { globalLore: [sim(N(1)), sim(N(5), '⚙simcore:마법사')] })], { store: raw }), all = () => p.evaluate(async () => Object.fromEntries(await Promise.all(W.keys('sim:').filter((k) => /-backup:A:/.test(k)).map(async (k) => [k, [W.store.get(k).startsWith('gz1:'), await __simcoreBundle.unpack(W.store.get(k))]]))));
    await p.evaluate((t) => { W.failSet = (k) => k.endsWith(':' + (t + 1)); const k = `sim:profile-backup:A:${t + 2}`; W.store.set(k, W.store.get(k).slice(0, -1) + `,"x":"${String.fromCharCode(0xd83d)}"}`); W.odd = W.store.get(k); }, T0);   // 하나는 다시 적기가 실패하고, 하나는 줄였다 펴면 원문과 달라진다(짝 잃은 글자)
    await put(p, N(2)); await put(p, N(3), '마법사'); await p.evaluate(() => W.open()); await p.go('save'); await p.file('#sc-bundle-file', { simcoreBundle: 1, name: '배포 봇', lorebook: [sim(N(4))] }); await p.until(() => /한 번 더/.test(document.getElementById('sc-bundle-report').textContent)); await p.click('#sc-bundle-apply'); await p.until(() => /교체 완료/.test(document.getElementById('sc-bundle-report').textContent));
    const got = await all(), of = (kind) => Object.keys(got).filter((k) => k.startsWith(`sim:${kind}-backup:`)), old = (kind) => of(kind).filter((k) => raw[k]), odd = await p.evaluate((k) => W.store.get(k) === W.odd, `sim:profile-backup:A:${T0 + 2}`);
    ck('★ 번들 · 스키마 · 프로필 — 남아 있던 날것도 줄고, 풀면 글자까지 같다', got[`sim:schema-backup:A:${T0}`][0] && got[`sim:schema-backup:A:${T0 + 2}`][0] && got[`sim:bundle-backup:A:${T0 + 2}`][0] && got[`sim:profile-backup:A:${T0}`][0] && Object.keys(raw).every((k) => !got[k] || k.endsWith(`profile-backup:A:${T0 + 2}`) || got[k][1] === raw[k]), J(Object.entries(got).map(([k, v]) => [k, v[0]])));
    ck('★ 하나를 못 줄여도 그것은 날것 그대로, 새 백업과 나머지는 멀쩡하다', ['schema', 'bundle', 'profile'].every((x) => got[`sim:${x}-backup:A:${T0 + 1}`][0] === false && got[of(x).at(-1)][0] && !raw[of(x).at(-1)]), J(Object.entries(got).map(([k, v]) => [k, v[0]])));
    ck('★ 줄였다 편 것이 원문과 다르면 손대지 않는다', odd && !got[`sim:profile-backup:A:${T0 + 2}`][0], ''); ck('때와 순서는 그대로다', J([old('schema'), old('bundle'), old('profile')].map((x) => x.map((k) => Number(k.split(':').pop()) - T0))) === '[[0,1,2],[1,2],[0,1,2]]', J(Object.keys(got)));
    await p.go('work'); await p.click('#sc-uninstall'); await p.nap(100); await put(p, N(4)); const n = Object.keys(await all()).length; await p.evaluate(() => { W.failSet = null; }); await p.click('#sc-uninstall'); await p.nap(150); const end = await all(), k1 = `sim:schema-backup:A:${T0 + 1}`;
    ck('바로 앞과 같아서 새로 안 쌓을 때도 남은 날것은 줄인다', Object.keys(end).length === n && end[k1][0] && end[k1][1] === raw[k1], J(Object.entries(end).map(([k, v]) => [k, v[0]]))); await p.close();
  });

  // [교체 되돌리기] — 번들 뒤에 만든 것까지 묻지 않고 지우고, 두 번 눌리면 두 단계를 갔다
  part('교체 되돌리기', async () => {
    const B1 = { simcoreBundle: 1, name: '배포 봇', lorebook: [sim(S('배포 봇', [V('fans', 1)])), lore('도시', 'v1')] }, B2 = { ...B1, lorebook: [B1.lorebook[0], lore('도시', 'v2')] };
    const p = await open([char('A', '가', { globalLore: [sim(S('내 봇', [V('mana', 1)])), lore('마을', '내 글')] })], { args: { aux_model_mode: 'lua' } }); await p.go('work'); await p.click('#sc-luabridge'); await p.nap(60);
    const names = () => p.evaluate(() => W.lore().join()), bake = () => p.evaluate(() => JSON.stringify(W.chars[0].triggerscript)), give = async (b) => { await p.go('save'); await p.file('#sc-bundle-file', b); await p.until(() => /한 번 더/.test(document.getElementById('sc-bundle-report').textContent)); await p.click('#sc-bundle-apply'); await p.until(() => /교체 완료/.test(document.getElementById('sc-bundle-report').textContent)); };
    await give(B1); await p.evaluate(() => { W.chars[0].globalLore.push({ comment: '내 설정', key: '내', content: '2주 동안 쓴 글', mode: 'normal' }); }); await put(p, S('판', [V('fans', 1), V('z', 1)]), '마법사'); const mine = await names();
    await p.click('#sc-bundle-revert'); await p.click('#sc-bundle-revert'); await p.nap(150); const t = await p.see('#sc-bundle-report');
    ck('★ 한 번 눌러서는(더블클릭도) 안 되돌린다 — 언제 무엇을 넣기 전인지, 무엇이 바뀌는지 보인다', await names() === mine && /배포 봇/.test(t) && /넣기 전/.test(t) && /로어북 2개/.test(t) && /보관/.test(t), t);
    await rows(p, '#sc-bundle-report').first().dblclick(); await p.nap(500); ck('★ 고르면 되돌린다 — 두 번 눌러도 한 단계', await names() === '⚙simcore,마을' && /교체 전 상태로 복구/.test(await p.see('#sc-bundle-report')), J([await names(), await p.see('#sc-bundle-report')]));
    ck('★ 루아 브리지도 되돌린 스키마로 다시 굽는다', /mana/.test(await bake()) && !/fans/.test(await bake()), (await bake()).length);
    await p.click('#sc-bundle-revert'); await p.nap(150); const t2 = await p.see('#sc-bundle-report'); await rows(p, '#sc-bundle-report').first().click(); await p.nap(500);
    ck('★ 되돌리기 전 상태도 목록에 있어 다시 돌아온다 — 2주 동안 쓴 글과 새 프로필까지', /되돌리기 전/.test(t2) && await names() === mine && await p.evaluate(() => W.chars[0].globalLore.some((l) => l.content === '2주 동안 쓴 글')), J([t2, await names()]));
    await give(B2); await give(B1); await give(B2); ck('백업은 셋까지', await p.evaluate(() => W.keys('sim:bundle-backup:A:').length) === 3, ''); await p.close();
  });

  // 전체 번들 — 정규식이 없는 봇을 내보내면 빈 목록이 실려 가서, 받는 카드의 정규식을 전부 지웠다. 깨진 번들은 "실패"라 해 놓고 한 번 더 누르면 들어갔다
  part('번들의 정규식 · 깨진 번들', async () => {
    const RX = ['에셋 표시', '내 말풍선'].map((c) => ({ comment: c, in: 'a', out: 'b', type: 'editdisplay' })), mine = () => open([char('B', '받는 카드', { globalLore: [sim(S('내 봇', [V('mp', 1)])), lore('마을', '내 글')], customscript: RX })]);
    const a = await open([char('A', '제작자', { globalLore: [sim(S('배포 봇', [V('hp', 1)])), lore('도시', 'v1')] })]); await a.go('save'); await a.click('#sc-bundle-export'); await a.nap(100); const [dl] = await Promise.all([a.waitForEvent('download'), a.click('[data-bexp="whole"]')]), file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); await a.nap(80);
    const said = await a.see('#sc-bundle-report'); ck('★ 정규식이 없으면 빈 목록을 싣지 않고, 그렇다고 말한다', !('regex' in file) && file.lorebook.length === 2 && /내보내기 완료/.test(said) && /정규식 0개.*안 건드/.test(said), J([Object.keys(file), said])); await a.close();
    const rx = (p) => p.evaluate(() => W.chars[0].customscript.map((r) => r.comment).join()), show = async (p, d) => { await p.file('#sc-bundle-file', d); await p.nap(150); return p.see('#sc-bundle-report'); };
    const p = await mine(); await p.go('save'); const t = await show(p, file); await p.click('#sc-bundle-apply'); await p.until(() => /교체 완료/.test(document.getElementById('sc-bundle-report').textContent));
    ck('★ 받는 카드의 정규식은 그대로 — 요약도 그렇게 말한다', await rx(p) === '에셋 표시,내 말풍선' && /정규식은 그대로/.test(t) && !/정규식이 교체/.test(t), J([await rx(p), t]));
    const old = await show(p, { ...file, regex: [] }), add = await (async () => { const q = await mine(); await q.go('save'); const x = await show(q, { ...file, regexAdd: [{ comment: '푸터 지우기', in: 'z', out: '' }] }); await q.close(); return x; })();
    ck('★ 빈 목록이 실린 옛 파일은 무엇이 지워지는지, 덧붙이는 파일은 덧붙인다고 적는다', /이 카드의 정규식 2개가 지워져요/.test(old) && /정규식 1개를 덧붙/.test(add) && !/정규식이 교체/.test(add), J([old, add])); await p.close();
    const q = await mine(), now = () => q.evaluate(() => JSON.stringify([W.lore(), W.chars[0].customscript])), v0 = await now(), bad = []; await q.go('save');
    for (const [name, x, re] of [['로어북에 null', { lorebook: [sim(S('x', [V('a')])), null] }, /로어북의 2번째/], ['로어북이 글자들', { lorebook: ['abc', 'def'] }, /로어북의 1번째/], ['정규식에 글자', { regex: ['abc'] }, /정규식의 1번째/], ['덧붙일 정규식에 null', { regexAdd: [RX[0], null] }, /정규식의 2번째/]]) {
      const s1 = await show(q, { simcoreBundle: 1, name: 'x', lorebook: [sim(S('x', [V('a')]))], ...x }); await q.click('#sc-bundle-apply'); await q.nap(250); if (!re.test(s1) || await now() !== v0) bad.push([name, s1, await now() === v0]); }
    ck('★ 항목이 깨진 번들 — 몇 번째가 틀렸는지 말하고, 한 번 더 눌러도 안 들어간다', !bad.length, J(bad));
    await q.evaluate(() => { const g = Risuai.getCharacter; Risuai.getCharacter = async () => { await new Promise((r) => setTimeout(r, 250)); return g(); }; }); await q.file('#sc-bundle-file', file); await q.nap(60); await q.click('#sc-bundle-apply'); await q.nap(1500);
    ck('★ 요약이 뜨기 전에 누른 것은 넣지 않는다', await now() === v0, await q.see('#sc-bundle-report')); await q.close();
  });

  // 공개 저장소 응답만 흉내 낸다. 패널의 확인·적용·복구는 실제 플러그인, 결과는 리수에 저장한 카드에서 확인한다.
  part('GitHub 번들', async () => {
    const url = 'https://raw.githubusercontent.com/creator/repo/main/bot.json', id = 'b_test';
    const info = (rev) => ({ id, rev, url }), card = (key, rev) => char(key, '봇', { globalLore: [sim(S('봇', [V('hp', 1)], rev ? { meta: { name: '봇', bundleUpdate: info(rev) } } : {})), lore('마을', '옛 판')] });
    const update = { simcoreBundle: 1, id, rev: 2, name: '봇', note: '장터 추가 <em>새 소식</em>', lorebook: [sim(S('봇', [V('hp', 2)])), lore('장터', '새 판')] };
    const report = '#sc-gh-report', ready = (p) => p.until(() => { const b = document.getElementById('sc-gh-apply'); return b && b.getClientRects().length && !b.disabled; });
    const offered = async (p) => await p.isVisible('#sc-gh-apply') && await p.isEnabled('#sc-gh-apply');
    const setup = async (rev) => {
      const p = await open([card('A', rev), card('B', rev)], { show: false });
      await p.route('**/*', (r) => r.abort());
      await p.evaluate(async (bundle) => {
        W.gets = [];
        Risuai.nativeFetch = async (url, init = {}) => {
          W.gets.push([String(url), init.method || 'GET', !!init.body]);
          if (W.delay) await new Promise((r) => { W.release = r; });
          return new Response(JSON.stringify(bundle), { status: 200, headers: { 'Content-Type': 'text/plain' } });
        };
        await W.open();
      }, update);
      await p.go('save');
      return p;
    };
    const untouched = (p) => p.evaluate(() => W.chars.every((c, i) => W.schema(i).vars[0].init === 1 && W.lore(i).includes('마을')) && !W.keys('sim:bundle-backup:').length);
    const p = await setup();
    try {
      await p.evaluate(async () => { await W.turn('첫날', { hp: 7 }); await W.open(); });
      await p.go('save');
      const hp = await p.evaluate(() => W.st().vars.hp);
      ck('GitHub — 처음엔 주소가 비고 요청하지 않는다', !(await p.inputValue('#sc-gh-url')) && !await p.evaluate(() => W.gets.length) && !await offered(p));
      await p.fill('#sc-gh-url', url);
      await p.click('#sc-gh-check'); await ready(p);
      const calls = await p.evaluate(() => W.gets), t = await p.see(report);
      ck('GitHub — 확인은 GET 한 번, 변경 내용은 글자로만, 카드·백업은 아직 그대로', calls.length === 1 && calls[0][0].split('?')[0] === url && calls[0][1] === 'GET' && !calls[0][2] && t.includes('장터 추가') && !await p.locator(report + ' em').count() && await untouched(p), J([calls, t]));
      await p.setViewportSize({ width: 360, height: 800 });
      const spill = await p.evaluate(() => ['sc-gh-url', 'sc-gh-report', 'sc-gh-check', 'sc-gh-apply'].filter((id) => {
        const el = document.getElementById(id), r = el.getBoundingClientRect();
        return !r.width || r.left < -1 || r.right > innerWidth + 1 || (id === 'sc-gh-report' && el.scrollWidth > el.clientWidth + 1);
      }));
      ck('GitHub — 360px에서 확인과 적용, 긴 주소와 안내문이 화면 안에 있다', !spill.length, J(spill));
      await p.setViewportSize({ width: 1280, height: 900 });
      await p.click('#sc-gh-apply');
      await p.until(() => W.schema().meta.bundleUpdate?.rev === 2 && /완료|적용했|업데이트했|✓/.test(document.getElementById('sc-gh-report').textContent));
      const saved = await p.evaluate(() => [W.schema().meta.bundleUpdate, W.lore(), W.keys('sim:bundle-backup:A:').length, W.chat().message.length, W.st().vars.hp, W.gets.length]);
      ck('GitHub — 확인한 파일을 다시 받지 않고 주소와 판을 기록, 백업·진행 유지', saved[0].id === id && saved[0].url === url && saved[1].includes('장터') && hp > 1 && J(saved.slice(2)) === J([1, 2, hp, 1]), J(saved));
      await p.click('#sc-gh-check'); await p.until(() => /최신|같은 판|같은 버전/.test(document.getElementById('sc-gh-report').textContent));
      ck('GitHub — 같은 판은 다시 적용할 수 없다', !await offered(p) && await p.evaluate(() => W.keys('sim:bundle-backup:A:').length === 1), await p.see(report));
      await p.click('#sc-bundle-revert'); await p.click('#sc-bundle-report [data-brevert]');
      await p.until(() => W.lore().includes('마을') && !W.schema().meta.bundleUpdate && /복구/.test(document.getElementById('sc-bundle-report').textContent));
      ck('GitHub — 기존 되돌리기로 옛 로어북과 스키마 복구', await p.evaluate((before) => W.schema().vars[0].init === 1 && !W.lore().includes('장터') && W.st().vars.hp === before, hp));
    } finally { await p.close(); }

    // 제작자가 만든 것을 새 채팅의 파일 설치와 GitHub 적용 양쪽에서 그대로 읽는다.
    const producer = await setup();
    try {
      await producer.fill('#sc-gh-url', 'https://github.com/creator/repo/blob/main/bot.json');
      await producer.click('#sc-gh-card summary');
      await producer.fill('#sc-gh-note', '가게 확장');
      const take = async () => {
        const pending = producer.waitForEvent('download');
        await producer.click('#sc-gh-export');
        const download = await pending;
        ck('GitHub — 경로의 파일명으로 내보냄', download.suggestedFilename() === 'bot.json');
        return JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
      };
      const first = await take(), next = await take(), base = b => JSON.parse(b.lorebook.find(l => l.comment === '⚙simcore').content);
      ck('GitHub — 내보내기는 업로드·카드 수정 없이 ID를 지키고 버전을 올린다', first.id && first.id === next.id && first.rev === 1 && next.rev === 2 &&
        base(first).meta.bundleUpdate.url === url && base(next).meta.bundleUpdate.rev === 2 && next.note === '가게 확장' &&
        await producer.evaluate(() => !W.gets.length && !W.schema().meta.bundleUpdate));
      const reader = await setup();
      try {
        await reader.file('#sc-bundle-file', first);
        await reader.until(() => document.getElementById('sc-bundle-report').textContent.includes('60초'));
        await reader.click('#sc-bundle-apply');
        await reader.until(u => document.getElementById('sc-gh-url').value === u, url);
        await reader.evaluate(b => { Risuai.nativeFetch = async () => new Response(JSON.stringify(b)); }, next);
        await reader.click('#sc-gh-check'); await ready(reader);
        ck('GitHub — 파일로 첫 설치하면 다음 배포 주소·버전을 안다', /r1.*r2/.test(await reader.see(report)));
        await reader.click('#sc-gh-cancel');
        ck('GitHub — 취소하면 확인한 파일을 버리고 카드가 그대로다', !await offered(reader) && await reader.evaluate(() => W.schema().meta.bundleUpdate.rev === 1));
        await reader.click('#sc-gh-check'); await ready(reader);
        await reader.fill('#sc-gh-url', url.replace('bot.json', 'other.json'));
        ck('GitHub — 주소를 바꾸면 지난 제안을 적용할 수 없다', !await offered(reader));
        await reader.click('#sc-gh-check');
        await reader.until(() => !document.getElementById('sc-gh-check').disabled);
        ck('GitHub — 다른 출처로 바꿀 때는 직접 파일을 확인하게 한다', !await offered(reader) && (await reader.see(report)).includes('번들 넣기'));
      } finally { await reader.close(); }
    } finally { await producer.close(); }
    const locked = await setup(1);
    try {
      const attempt = async () => {
        await locked.click('#sc-gh-check'); await ready(locked); await locked.click('#sc-gh-apply');
        await locked.until(() => !document.getElementById('sc-gh-check').disabled);
      };
      await locked.evaluate(() => { W.failSet = k => k.startsWith('sim:bundle-backup:'); });
      await attempt();
      ck('GitHub — 백업이 안 되면 교체하지 않는다', await untouched(locked) && /백업/.test(await locked.see(report)));
      await locked.evaluate(() => { W.failSet = null; W.dropSet = true; });
      await attempt();
      ck('GitHub — 호스트가 쓰기를 무시하면 설치 기록을 올리지 않는다', await locked.evaluate(() => W.schema().meta.bundleUpdate.rev === 1 && !W.keys('sim:bundle-base:').length) && /실패/.test(await locked.see(report)));
      await locked.evaluate(() => { W.dropSet = false; });
      await locked.click('#sc-gh-check'); await ready(locked);
      await locked.evaluate(() => { W.chars[0].globalLore[1].content = '직접 편집'; });
      await locked.click('#sc-gh-apply');
      await locked.until(() => !document.getElementById('sc-gh-check').disabled);
      ck('GitHub — 확인 뒤 바뀐 로어북 보존', await locked.evaluate(() => W.chars[0].globalLore[1].content === '직접 편집' && W.schema().meta.bundleUpdate.rev === 1));
    } finally { await locked.close(); }
    for (const timing of ['응답 전', '적용 전']) {
      const q = await setup(1);
      try {
        await q.until((u) => document.getElementById('sc-gh-url').value === u, url);
        ck('GitHub — 등록한 카드도 열기만 하면 요청하지 않는다', !await q.evaluate(() => W.gets.length));
        if (timing === '응답 전') await q.evaluate(() => { W.delay = true; });
        await q.click('#sc-gh-check');
        if (timing === '응답 전') {
          await q.until(() => !!W.release);
          await q.evaluate(() => { W.sel = 1; W.release(); });
        } else {
          await ready(q);
          await q.evaluate(() => { W.sel = 1; document.getElementById('sc-gh-apply').click(); });
        }
        await q.nap(450);
        ck('GitHub — ' + timing + ' 같은 이름의 다른 캐릭터로 바꾸면 두 카드 모두 그대로', await untouched(q) && !await offered(q), await q.see(report));
      } finally { await q.close(); }
    }
  });

  // 프로필 되돌리기 — 만들기는 안 적혀서, 방금 만든 것을 물리려다 다른 프로필의 앞 수정이 사라졌다
  part('프로필 되돌리기', async () => {
    const base = S('봇', [V('hp', 1)]), more = (...ids) => S('봇', [V('hp', 1), ...ids.map((x) => V(x, 1))]), body = (p, n) => p.evaluate((x) => W.chars[0].globalLore.find((l) => l.comment === '⚙simcore:' + x)?.content ?? null, n);
    const p = await open([char('A', '가', { globalLore: [sim(base)] })]); await put(p, more('a'), '마법사'); await put(p, more('a', 'mana'), '마법사'); await p.evaluate(() => W.open()); await p.go('work');
    await p.locator('#sc-profile-manage input').first().fill('실수로'); await p.locator('#sc-profile-manage button', { hasText: '지금 작업본을 새 프로필로' }).click(); await p.nap(200);
    const undo = () => p.locator('#sc-profile-manage button', { hasText: '되돌리기' }), was = await body(p, '마법사'); await undo().click(); await p.nap(120); await undo().click(); await p.nap(120); const t = await p.see('#sc-profile-report');
    ck('★ 목록에 만들기도 적혀 있고, 여는 것만으로는 안 바뀐다', /실수로.*만들기 전.*마법사.*고치기 전/.test(t) && await body(p, '마법사') === was && await body(p, '실수로') !== null, t);
    await rows(p, '#sc-profile-report').first().dblclick(); await p.nap(250); ck('★ 방금 만든 것만 물린다', await body(p, '실수로') === null && await body(p, '마법사') === was, J([await body(p, '실수로'), await body(p, '마법사')]));
    await undo().click(); await p.nap(120); await p.locator('#sc-profile-report button', { hasText: '이때로' }).nth(1).click(); await p.nap(250); const now = await body(p, '마법사'); await undo().click(); await p.nap(120); const t2 = await p.see('#sc-profile-report'); await rows(p, '#sc-profile-report').first().click(); await p.nap(250);
    ck('★ 고친 것을 물렸다가 다시 돌아온다', !/mana/.test(now) && /되돌리기 전/.test(t2) && await body(p, '마법사') === was, J([now, t2, await body(p, '마법사')])); await p.close();
  });

  // 적용 안 한 작업본을 말없이 버리던 단추들 · 다른 캐릭터에 적용
  part('적용 안 한 작업본', async () => {
    const mk = () => open([char('A', '가', { globalLore: [sim(S('내 봇', [V('hp', 1)]))] }), char('B', '나', { globalLore: [sim(S('나 봇', [V('mp', 1)]))] })], { store: { 'sim:schema-backup:A:1700000000000': J(S('옛 봇', [V('hp', 1)])), 'sim:bundle-backup:A:1700000000000': J({ lorebook: [sim(S('옛 봇', [V('hp', 1)]))], regex: [], bases: {} }) } });
    const draft = async (p) => { await p.floor('deep'); await p.ed('+ 변수 추가').first().click(); await p.nap(260); }, warn = async (p) => { await p.nap(280); return p.evaluate(() => document.getElementById('sc-work-warn').textContent); };
    { const p = await mk(); await draft(p); await p.go('work'); await p.selectOption('#sc-template', { index: 2 }); await p.click('#sc-new'); const a = await warn(p), l = await p.see('#sc-new'); await p.click('#sc-new'); const b2 = await warn(p);
      ck('★ 템플릿 열기 — 작업본이 있으면 한 번 더 묻는다', /'내 봇' · 변수 2개/.test(a) && /한 번 더/.test(l) && !/'내 봇' · 변수 2개/.test(b2), J([a.slice(0, 200), l])); await p.close(); }
    { const p = await mk(); await draft(p); await p.go('work'); await p.click('#sc-schema-restore'); await p.nap(120); await rows(p, '#sc-schema-report').first().click(); const a = await warn(p); await rows(p, '#sc-schema-report').count(); await p.locator('#sc-schema-report button', { hasText: '한 번 더' }).click(); const b2 = await warn(p);
      ck('★ 백업 복원 — 작업본이 있으면 한 번 더 묻는다', /'내 봇' · 변수 2개/.test(a) && /작업본 '옛 봇'/.test(b2), J([a.slice(0, 200), b2.slice(0, 200)]));
      await p.go('save'); await draft(p); await p.go('save'); await p.click('#sc-bundle-revert'); await p.nap(120); await rows(p, '#sc-bundle-report').first().click(); await p.nap(200); const c = await p.evaluate(() => W.schema().meta.name); await p.locator('#sc-bundle-report button', { hasText: '한 번 더' }).click(); await p.nap(400);
      ck('★ 교체 되돌리기 — 작업본이 있으면 한 번 더 묻는다', c === '내 봇' && await p.evaluate(() => W.schema().meta.name) === '옛 봇', J([c, await p.evaluate(() => W.schema().meta.name)])); await p.close(); }
    { const p = await mk(); await draft(p); await p.evaluate(() => { W.sel = 1; }); await p.go('work'); await p.click('#sc-install'); await p.nap(200);   // 패널이 뜬 채 캐릭터가 바뀐 경우
      ck('★ 앞 봇의 작업본은 다른 봇에 안 들어간다', await p.evaluate(() => W.schema(1).meta.name) === '나 봇' && /다른 캐릭터/.test(await p.see('#sc-schema-report')), await p.see('#sc-schema-report')); await p.close(); }
  });

  // 리스바드 1.2.0 — 캐릭터 · 채팅에 쓰려면 허락이 있어야 한다. 거부면 안 써졌는데 "✓ 설치 완료"라고 했다 (2026-12-27 유저: 스키마 적용이 안 된다)
  part('쓰기 권한', async () => {
    const mk = (args) => open([char('A', '가', { globalLore: [sim(S('내 봇', [V('hp', 1)]))] })], { args }), rep = (p) => p.see('#sc-schema-report'), vars = (p) => p.evaluate(() => W.schema()?.vars.length ?? 0);
    const draft = async (p) => { await p.floor('deep'); await p.ed('+ 변수 추가').first().click(); await p.nap(260); await p.go('work'); };
    { const p = await mk({ perm: {} }); ck('★ 새 리스바드 — 켤 때 미리 묻는다', J(await p.evaluate(() => W.asked)).includes('dbWrite'), J(await p.evaluate(() => W.asked)));
      await draft(p); await p.click('#sc-install'); await p.nap(300); ck('허락하면 적용된다', await vars(p) === 2 && /✓ 설치 완료/.test(await rep(p)), await rep(p)); await p.close(); }
    { const p = await mk({ perm: {}, answer: false }); await draft(p); await p.click('#sc-install'); await p.nap(300); const t = await rep(p);
      ck('★ 거부 — 됐다고 하지 않고 푸는 길을 말한다', await vars(p) === 1 && !/✓/.test(t) && /데이터베이스 편집/.test(t) && /방패/.test(t), t);
      ck('거부 — 안 바뀐 것의 백업을 쌓지 않는다', !(await p.evaluate(() => W.keys('sim:schema-backup:'))).length); ck('★ 패널 맨 위에 까닭이 늘 보인다', /데이터베이스 편집/.test(await p.see('#sc-status')), await p.see('#sc-status'));
      await p.click('#sc-uninstall'); await p.nap(200); ck('거부 — [제거]도 안 됐다고 말한다', await vars(p) === 1 && /데이터베이스 편집/.test(await rep(p)), await rep(p));
      await p.evaluate(() => { W.perm.dbWrite = true; }); await p.click('#sc-install'); await p.nap(300); ck('★ 풀고 다시 누르면 적용되고 알림이 사라진다', await vars(p) === 2 && /✓ 설치 완료/.test(await rep(p)) && !/데이터베이스 편집/.test(await p.see('#sc-status')), J([await rep(p), await p.see('#sc-status')])); await p.close(); }
    { const p = await mk({}); ck('옛 리수 — 모르는 권한을 묻지 않는다', !(await p.evaluate(() => W.asked)).length); await draft(p); await p.evaluate(() => { W.dropSet = true; }); await p.click('#sc-install'); await p.nap(1700); const t = await rep(p);
      ck('★ 다른 까닭으로 안 써져도 됐다고 하지 않는다', await vars(p) === 1 && !/✓/.test(t) && /안 바뀌/.test(t), t); await p.evaluate(() => { W.dropSet = false; }); await p.click('#sc-install'); await p.nap(300); ck('옛 리수 — 전처럼 적용된다', await vars(p) === 2 && /✓ 설치 완료/.test(await rep(p)), await rep(p)); await p.close(); }
    { const p = await mk({ perm: {}, answer: false }); await p.go('save'); const b = { simcoreBundle: 1, name: '새 번들', lorebook: [sim(S('새 봇', [V('mp', 1)]))], regex: [] }; await p.file('#sc-bundle-file', b); await p.nap(150); await p.click('#sc-bundle-apply'); await p.nap(300);
      const r = await p.see('#sc-bundle-report'); ck('거부 — 번들 넣기도 막힌 까닭을 말한다', /데이터베이스 편집/.test(r) && await p.evaluate(() => W.schema().meta.name) === '내 봇', r); await p.close(); }
  });

  await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.shift()(); }));
  ck('크롬 — 스크립트 오류 없음', !errors.length, errors.slice(0, 4).join(' | '));
  await b.close();
}
sessionPart().catch((e) => ck('세이브 순서 시험이 끝까지 돈다', false, e.stack)).then(() => Promise.all([bridgePart().catch((e) => ck('다리 시험이 끝까지 돈다', false, e.stack)), browserPart()])).catch((e) => ck('크롬 시험이 끝까지 돈다', false, e.stack)).finally(() => { console.log(`[test-review12-admin] ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
