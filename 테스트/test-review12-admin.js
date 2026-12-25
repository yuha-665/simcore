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
  window.addEventListener('unhandledrejection', (e) => { (W.rejected ||= []).push(String(e.reason && e.reason.message)); });
  window.Risuai = { getCharacter: async () => clone(cur()), setCharacter: async (c) => { W.chars[W.sel] = clone(c); }, getCurrentCharacterIndex: async () => W.sel, getCurrentChatIndex: async () => cur()?.chatPage || 0,
    getChatFromIndex: async (a, b) => clone(W.chars[a]?.chats?.[b]) ?? null, setChatToIndex: async (a, b, c) => { if (W.chars[a]?.chats[b]) W.chars[a].chats[b] = clone(c); },
    pluginStorage: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { if (W.failSet && W.failSet(k)) throw new Error('저장 실패(시험)'); store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, keys: async () => [...store.keys()] },
    addRisuReplacer: async (k, f) => { W.rep[k] = f; }, addRisuScriptHandler: async (k, f) => { W.han[k] = f; }, registerButton: async (o, f) => { W.btn.push([o, f]); }, registerSetting: async (n, f) => { W.open = f; }, unregisterUIPart: nil,
    showContainer: async () => { W.shown = true; }, hideContainer: async () => { W.shown = false; }, alert: async (t) => { W.alerts.push([t, W.shown]); }, getArgument: async (k) => args[k] ?? (k === 'aux_model_mode' ? 'aux' : ''),
    runLLMModel: async (r) => { W.calls++; try { return { type: 'success', result: await (W.llm ? W.llm(r) : '{"changes":{},"reasons":{}}') }; } catch (e) { return { type: 'fail', result: e.message }; } },
    getRootDocument: nil, requestPluginPermission: async () => false, getDatabase: nil, onUnload: nil, setChatPanel: nil, registerBodyIntercepter: nil, readImage: nil, sendChat: nil, nativeFetch: async () => { throw new Error('없음'); } };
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
  const errors = [];
  async function open(chars, { store = {}, args = {}, show = true } = {}) {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); p.setDefaultTimeout(4000); p.on('pageerror', (e) => errors.push(e.message));
    await p.setContent('<!DOCTYPE html><html><body></body></html>'); await p.evaluate(mockRisu, [chars, store, args]);
    await p.addScriptTag({ content: SRC }); await p.waitForFunction(() => window.W && !!W.open && !!W.han.output);
    if (show) await p.evaluate(() => W.open());
    return Object.assign(p, { nap: (ms = 60) => p.waitForTimeout(ms), go: (x) => p.click(`#sc-root .sc-maintab[data-page="${x}"]`), floor: (x) => p.click(`#sc-root .sc-maintab[data-floor="${x}"]`),
      see: async (sel) => ((await p.textContent(sel)) || '').replace(/\s+/g, ' ').trim(), file: (sel, o) => p.setInputFiles(sel, { name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : J(o)) }),
      ed: (t) => p.locator('#sc-editor button:visible', { hasText: t }), until: (f, a) => p.waitForFunction(f, a) });
  }
  const part = async (name, fn) => { try { await fn(); } catch (e) { ck(`${name} — 끝까지 돈다`, false, e.message.split('\n')[0]); } };
  const openChat = async (p) => { await p.floor('top'); const x = p.locator('.sce-first-install-close:visible'); if (await x.count()) await x.click(); await p.ed('대화').first().click(); await p.nap(); };
  const say = async (p, text, btn = /^보내기$/) => { await p.locator('#sc-editor textarea.sce-chat-input:visible').first().fill(text); await p.ed(btn).last().click(); };

  await part('모양이 틀린 스키마', async () => {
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
      ck('★ 정리해서 반영 — 틀린 모양은 다시 시키고, 고친 것은 [반영]이 눌린다', await p.evaluate(() => W.calls) === 2 && /아직 반영하지 않은 변경/.test(await p.see('#sc-work-warn')) && !errors.length, J([await p.evaluate(() => W.calls), errors.splice(0)])); await p.close();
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

  ck('크롬 — 스크립트 오류 없음', !errors.length, errors.slice(0, 4).join(' | '));
  await b.close();
}
browserPart().catch((e) => ck('크롬 시험이 끝까지 돈다', false, e.stack)).finally(() => { console.log(`[test-review12-admin] ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
