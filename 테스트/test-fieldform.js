const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.53.0 🧱 편집기 칸 (core/fieldform.js) — 표(core/fields.js)의 칸이 편집기에서 정말 고쳐지는가. 설계: docs/design-기초공사.md §8
//   ① 보기만 해서는 스키마가 한 글자도 안 바뀐다(탭을 다 열고 접힌 줄을 다 펴도) ② 모든 칸을 하나씩 건드려 본다 — 표에 있는데 못 고치는 칸이 있으면 실패
//   ③ 비우면 칸째 빠지고, 다 비운 절은 절째 빠진다 ④ 시작 화면 짜기 · 톡방 · 방송 · 배정 단추
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, Q = SC.require, F = Q('fields'), { FIELDS } = F, ED = Q('editor'), { validateSchema } = Q('validate'), { TEMPLATES } = Q('templates'), E = Q('engine');
const BOTS = require('./fixtures/fields-full.js');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o)), read = (p) => JSON.parse(fs.readFileSync(__P('..', p), 'utf8'));
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.stack.split('\n').slice(0, 4).join(' ')]; } R.push([!!r[0], n, r[1] ?? '']); };
{ const t = fs.readFileSync(__P('test-editortabs.js'), 'utf8'), a = t.indexOf('function makeDom'), b = t.indexOf('// 트리 안에서 조건에', a); global.document = new Function(t.slice(a, b) + '\nreturn makeDom;')()(); }
global.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => f(), setTimeout, clearTimeout };
global.requestAnimationFrame = (f) => f(); global.confirm = () => true;

const all = (root, pred, out = []) => { for (const c of root.children || []) { if (pred(c)) out.push(c); all(c, pred, out); } return out; };
const mount = (s, floor, ai) => { const c = document.createElement('div'); const ed = ED.createSchemaEditor(c, clone(s), { onChange: () => {}, floor, ai }); return { c, ed }; };
const J2 = JSON.stringify;
const LABEL = { shop:'상점', board:'보드', quest:'의뢰판', scenario:'시나리오', secrets:'비밀', fronts:'무대 뒤', sheets:'시트', party: '편성표', msgr: '메신저', calendar: '달력', status: '상태창', actions: '액션', vars: '변수', ai: 'AI 설정', time: '시간', rules: '규칙·이벤트', map: '지도', ach: '업적', papers: '결과창', bonds: '관계', gazette: '신문', arcade: '놀이판' };
const go = (m, tab) => { if (tab === 'assets') return; const b = all(m.c, (e) => e.tagName === 'BUTTON' && e.className.includes('sce-tab') && e.textContent === LABEL[tab])[0]; if (!b) throw new Error('탭 없음 ' + tab); b.onclick({}); };
/** 접힌 줄을 전부 편다 — 펴면 또 접힌 줄이 나오므로 더 없을 때까지 */
const unfold = (m) => { const did = new Set(); for (let i = 0; i < 12; i++) { const d = all(m.c, (e) => e.tagName === 'DETAILS' && e.ontoggle && !did.has(e)); if (!d.length) break; for (const e of d) { did.add(e); e.open = true; e.ontoggle(); } } };
const view = (s, tab) => { const m = mount(s, tab === 'assets' ? 'assets' : 'deep'); go(m, tab); unfold(m); return m; };
const TABS = ['party', 'msgr', 'calendar', 'status', 'actions', 'vars', 'ai', 'time', 'assets', 'ach', 'papers', 'bonds', 'gazette', 'arcade'];

ck('① 보기만 해서는 한 글자도 안 바뀐다 — 바이오로이드 · 전부 쓴 봇 · 템플릿 · 다른 봇', () => {
  const bots = { 바이오: read('바이오로이드/바이오로이드-스키마.json'), 전부: BOTS.MAIN, 줄임: BOTS.PLAIN, 베리디아: read('베리디아/영지-변수상태창-신안.json'), 아틀리에: read('아틀리에/공방-아틀리에.json'), fleet: TEMPLATES.fleet.schema, rpg: TEMPLATES.rpg.schema }, bad = [];
  for (const [n, s] of Object.entries(bots)) { const base = J(mount(s, 'deep').ed.getSchema());   // 여는 순간의 정돈(normalize)은 예전부터 있던 것 — 그 뒤로 안 바뀌는지 본다
    const m = mount(s, 'deep'); for (const t of TABS.filter((x) => x !== 'assets')) { if (n === '바이오' && (t === 'actions' || t === 'vars')) continue; go(m, t); unfold(m); if (J(m.ed.getSchema()) !== base) { bad.push(`${n}/${t}`); break; } }
    const a = mount(s, 'assets'); unfold(a); if (J(a.ed.getSchema()) !== base) bad.push(`${n}/assets`); }
  return [!bad.length, bad.join(' ')];
});
ck('① 여는 순간의 정돈도 신기능 절은 안 건드린다', () => { const s = read('바이오로이드/바이오로이드-스키마.json'), g = mount(s, 'deep').ed.getSchema(), bad = [...F.ROOTS, 'actions', 'vars', 'messenger'].filter((k) => J(g[k]) !== J(s[k])); return [!bad.length, bad.join(' ')]; });

// ② 칸을 하나씩 건드려 어느 칸이 바뀌는지 받아 적는다
const leafs = (s) => { const o = {}; F.walk(s, (sec, x, path) => { for (const c of FIELDS[sec].f) o[`${sec}.${c.k}@${path}`] = J(x[c.k]) ?? ''; });
  (s.actions || []).forEach((a, i) => { for (const k of ['instant', 'dayClose']) o[`actions.${k}@${i}`] = J(a[k]) ?? ''; }); (s.vars || []).forEach((v, i) => { o[`vars.quiet@${i}`] = J(v.quiet) ?? ''; }); (s.updater?.allow || []).forEach((a, i) => { o[`updater.allow.values@${i}`] = J(a.values) ?? ''; }); return o; };
const touched = new Map(), thrown = [];
function fuzz(bot, tab, nth = 0) {   // nth — 편성표 탭에서 몇 번째 탭(앱)을 골라 볼까
  const m = view(bot, tab), base = m.ed.getSchema(), b0 = leafs(base), ctl = () => all(m.c, (e) => (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) && typeof e.onchange === 'function') || (e.tagName === 'BUTTON' && /-del$/.test(e.attrs?.['data-vn'] ?? '')));
  if (nth) { all(m.c, (e) => e.tagName === 'BUTTON' && e.className.includes('sce-party-formation-tab'))[nth].onclick({}); unfold(m); }
  const n = ctl().length;
  for (let i = 0; i < n; i++) {
    const el = ctl()[i]; if (!el) break;
    try {
      if (el.tagName === 'BUTTON') { el.onclick({}); } else if (el.attrs?.type === 'checkbox') { if (el.disabled) continue; el.checked = !el.checked; }
      else if (el.tagName === 'SELECT') { const o = all(el, (x) => x.tagName === 'OPTION').map((x) => x.attrs.value ?? x.value).filter((x) => x !== el.value); if (!o.length) continue; el.value = o.find((x) => x !== '') ?? o[0]; }
      else if (el.attrs?.['data-json']) el.value = J([{ set: 'coin', expr: '7' }]);
      else if (el.tagName !== 'BUTTON') el.value = el.attrs?.type === 'number' ? String((Number(el.value) || 0) + 1) : `${el.value || ''}7`;
      el.onchange?.();
    } catch (e) { thrown.push(`${tab}#${i} ${e.message}`); }
    const now = leafs(m.ed.getSchema()); for (const k of new Set([...Object.keys(b0), ...Object.keys(now)])) if ((b0[k] ?? '') !== (now[k] ?? '')) { const f = k.split('@')[0]; if (!touched.has(f)) touched.set(f, tab); }
    m.ed.setSchema(base);
  }
  return n;
}
const FIX = clone(BOTS.MAIN); FIX.vars.find((v) => v.id === 'spent').quiet = true; FIX.updater.allow.push({ id: 'place', values: { 마당: 'week > 1' } });
FIX.party.tabs[2].slots[0].keep = false; FIX.party.tabs[2].slots[0].choices = { 정식: { note: '배부르다', when: 'week > 1', lock: '아직', group: '밖' } };
let count = 0; for (const t of TABS) count += fuzz(FIX, t); for (const n of [2, 3]) count += fuzz(FIX, 'party', n); for (const t of ['party', 'msgr', 'calendar']) count += fuzz(BOTS.PLAIN, t);
const catalog = require('./fixtures/catalog-full.js');
ck('달력의 날짜와 요일을 함께 쓴 경우에도 열어 보기만 하면 둘 다 남는다', () => {
  const m = view(catalog.many, 'calendar'), marks = m.ed.getSchema().calendar.marks;
  return [J(marks) === J(catalog.many.calendar.marks), J(marks)];
});
for (const tab of new Set(Object.values(FIELDS).map(x => x.tab).filter(Boolean))) count += fuzz(catalog.many, tab);
for (const tab of ['shop', 'status']) count += fuzz(catalog.single, tab);
count += fuzz(BOTS.LIVE, 'assets');   // 후원을 표에서 뽑는 방송 (v1.62.0)
count += fuzz(BOTS.FEAT, 'ach');   // 업적 (v1.63.0)
count += fuzz(BOTS.FEAT, 'papers');   // 결과 종이 (v1.64.0)
count += fuzz(BOTS.FEAT, 'bonds');   // 관계 단계 (v1.67.0)
count += fuzz(BOTS.FEAT, 'gazette') + fuzz(BOTS.LIVE, 'gazette');   // 주간 신문 (v1.74.0) — 요일로 내는 것과 값으로 내는 것
count += fuzz(BOTS.FEAT, 'arcade');   // 놀이판 (v1.79.0)
count += fuzz(BOTS.FEAT, 'calendar');   // 한 해의 날 (v1.65.0)
ck('② 표의 칸은 모두 편집기에서 고칠 수 있다', () => {
  const miss = Object.entries(FIELDS).flatMap(([sec, S]) => S.f.filter((c) => !c.inner).map((c) => `${sec}.${c.k}`)).concat('actions.instant', 'actions.dayClose', 'vars.quiet', 'updater.allow.values').filter((f) => !touched.has(f));
  return [!miss.length && count > 300, `${count}번 · 못 고침: ${miss.join(' ')}`];
});
ck('② 건드리는 동안 던진 곳이 없다', () => [!thrown.length, thrown.slice(0, 5).join(' | ')]);

// ③ 비우기
const cellOf = (m, f, n = 0) => all(m.c, (e) => e.attrs?.['data-field'] === f)[n], inputOf = (el) => all(el, (x) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(x.tagName))[0];
const type = (m, f, v, n) => { const el = inputOf(cellOf(m, f, n)); if (el.attrs?.type === 'checkbox') el.checked = v; else el.value = v; el.onchange(); };
ck('③ 환전을 한 객체로 편집해도 배열로 바뀌지 않고, 시세 JSON을 잘못 쓰면 전 값을 지킨다', () => {
  const m = view(catalog.single, 'shop');
  type(m, 'shop.exchange.rate', '42');
  // 간이 DOM은 parentNode만 채운다. 실제 브라우저처럼 경고를 붙일 부모를 연결한다.
  const price = inputOf(cellOf(m, 'shop.priceMul'));
  price.parentElement = price.parentNode;
  type(m, 'shop.priceMul', '{');
  const shop = m.ed.getSchema().shop;
  return [price.attrs['aria-invalid'] === 'true' && shop.exchange.rate === 42 && shop.exchange.var === 'coin' && J(shop.priceMul) === J(catalog.single.shop.priceMul), J(shop)];
});
ck('③ 비우면 칸째 빠지고, 다 비운 절은 절째 빠진다', () => {
  const s = clone(BOTS.MAIN); s.party.home = { right: '{gold}원' }; s.vn.bg = { fallback: { time: ['day'] }, placeVar: 'place' }; let m = view(s, 'party'); type(m, 'party.home.right', '');
  const a = 'home' in m.ed.getSchema().party; m = view(s, 'assets'); type(m, 'vn.fallback.time', ''); const b = J(m.ed.getSchema().vn.bg);
  return [!a && b === J({ placeVar: 'place' }), J([a, b])];
});
ck('③ 없던 절은 처음 적을 때 생긴다', () => { const s = clone(BOTS.MAIN); delete s.party.home; const m = view(s, 'party'), before = 'home' in m.ed.getSchema().party; type(m, 'party.home.right', '{gold}'); return [!before && J(m.ed.getSchema().party.home) === J({ right: '{gold}' }), J(m.ed.getSchema().party.home)]; });
const btn = (m, t, n = 0) => { const b = all(m.c, (e) => e.tagName === 'BUTTON' && e.textContent.trim() === t)[n]; if (!b) throw new Error('단추 없음: ' + t); return b; };
const ok = (s) => validateSchema(clone(s)).errors.map((e) => `${e.path} ${e.msg}`);

ck('④ 할 일 · 앱 더하기 — 더하자마자 검사 오류가 안 난다', () => { const m = view(BOTS.MAIN, 'party'); btn(m, '+ 할 일 더하기').onclick({}); btn(m, '+ 앱 추가').onclick({}); const s = m.ed.getSchema(), e = ok(s); return [!e.length && s.party.home.todo.length === 2 && s.party.tabs.length === 7 && !('slots' in s.party.tabs[6]), e.join(' | ')]; });
ck('④ 액션 — 판정이나 하루 닫기가 있으면 [바로 처리]가 잠기고 까닭이 보인다', () => { const m = view(BOTS.MAIN, 'actions'), box = all(m.c, (e) => e.attrs?.['data-field'] === 'actions.instant'), day = BOTS.MAIN.actions.findIndex((a) => a.dayClose); return [box[day].children[0].disabled === true && !box[0].children[0].disabled && m.c.textContent.includes('하루 닫기와(과)는 같이 못 써요'), '']; });
ck('④ 액션 — 끼어들기를 더하고 지운다. 즉시 액션에는 칸이 없다 (v1.68.0)', () => { const m = view(BOTS.MAIN, 'actions'), secs = () => all(m.c, (e) => /sce-action-detours/.test(e.className || e.attrs?.class || '')), adds = all(m.c, (e) => e.textContent === '+ 끼어들기 더하기' && e.onclick), day = BOTS.MAIN.actions.findIndex((a) => a.dayClose), n = secs().length; adds[BOTS.MAIN.actions.slice(0, day).filter((a) => a.instant !== true).length].onclick({}); const s = m.ed.getSchema(), e = ok(s); return [!e.length && n === BOTS.MAIN.actions.filter((a) => a.instant !== true).length && m.c.textContent.includes('끼어들기 1') && s.actions[day].detours.length === 2, J2([n, adds.length, s.actions[day].detours, e])]; });
ck('④ 톡방 만들기 — 방 둘과 태블릿 앱이 같이 생기고 오류가 없다', () => { const s = clone(BOTS.MAIN); delete s.messenger; s.party.tabs = s.party.tabs.filter((t) => t.panel !== 'messenger'); const m = view(s, 'msgr'); btn(m, '톡방 만들기').onclick({}); const g = m.ed.getSchema(), e = ok(g); return [!e.length && g.messenger.rooms.length === 2 && g.party.tabs.some((t) => t.panel === 'messenger'), e.join(' | ')]; });
ck('④ 방송 켜기 → 켜고 끄는 단추 만들기 — 변수와 즉시 액션 둘이 생기고 오류가 없다', () => { const s = clone(BOTS.MAIN); delete s.stream; s.party.tabs = s.party.tabs.filter((t) => t.panel !== 'stream'); s.actions = s.actions.filter((a) => a.id !== 'live_end'); s.vars = s.vars.filter((v) => v.id !== 'live_on'); s.vn.bgm = [{ name: 'bgm_day' }]; s.messenger.people = {};
  const m = view(s, 'assets'), c = cellOf(m, 'stream.on') || all(m.c, (e) => e.attrs?.['data-field'] === 'stream.on')[0]; c.children[0].checked = true; c.children[0].onchange(); btn(m, '켜고 끄는 단추 만들기').onclick({}); const g = m.ed.getSchema(), e = ok(g); return [!e.length && g.stream.when === 'live_on' && g.actions.filter((a) => /^live_/.test(a.id)).every((a) => a.instant) && J(g.stream.actions) === '["live_end"]', e.join(' | ') + J(g.stream)]; });
ck('④ 배정 방식 — 적은 것이 있으면 잠기고, 비어 있으면 바꿀 수 있다', () => { const a = view(BOTS.MAIN, 'calendar'), sel = (m) => all(m.c, (e) => e.tagName === 'SELECT' && all(e, (o) => o.tagName === 'OPTION' && o.attrs.value === 'crew').length)[0]; const s = clone(BOTS.PLAIN); s.schedule = { days: {}, settleDay: '일' }; const b = view(s, 'calendar'), x = sel(b); x.value = 'crew'; x.onchange(); const g = b.ed.getSchema().schedule; return [sel(a).disabled === true && !('days' in g) && g.crew.length === 1, J(g)]; });
ck('④ 시작 화면 짜기 — 고르면 돌아가는 화면이 되고, 시작 전에만 눌린다', () => {
  const s = clone(BOTS.MAIN); delete s.statusUI.startTemplate; delete s.statusUI.startText; s.actions.find((a) => a.id === 'easy').when = undefined; s.actions.find((a) => a.id === 'easy').effects = [{ set: 'level_pick', expr: '"쉬움"' }]; delete s.actions.find((a) => a.id === 'easy').when;
  const m = view(s, 'status'), pick = all(m.c, (e) => e.tagName === 'SELECT' && all(e, (o) => o.tagName === 'OPTION' && o.textContent === '단추 더하기…').length)[0]; pick.value = 'easy'; pick.onchange(); btn(m, '시작 전에만 눌리게 하기').onclick({}); btn(m, '이 모양으로 만들기').onclick({});
  const g = m.ed.getSchema(), e = ok(g), w = validateSchema(clone(g)).warnings.filter((x) => /startTemplate/.test(x.path)); let st = E.initState(g); st.meta.setupDone = true; const D = Q('render'), html = (x) => D.renderStatusHtml(g, x, null, [], { start: true, opens: [] }), off = /sim-hitact-easy on\b/.test(html(st)); st = E.runInstant(g, st, 'easy').state; const on = /sim-hitact-easy on\b/.test(html(st));
  st = E.outputPhase(g, E.sendPhase(g, st, { rng: () => 0.5 }).state, {}, {}, { rng: () => 0.5 }).state; const late = E.runInstant(g, st, 'easy');
  return [!e.length && !w.length && !off && on && !!late.blocked && g.statusUI.startText === '시작' && html(st).includes('sim-hitstart-guide'), J([e, w, off, on, late.blocked])];
});
ck('④ 있던 시작 화면을 바꿀 때는 한 번 더 묻는다', () => { const m = view(BOTS.MAIN, 'status'), was = BOTS.MAIN.statusUI.startTemplate; btn(m, '이 모양으로 다시 만들기').onclick({}); const a = m.ed.getSchema().statusUI.startTemplate === was; btn(m, '정말 바꾸기 — 지금 화면이 지워져요').onclick({}); return [a && m.ed.getSchema().statusUI.startTemplate !== was, '']; });

// 진단 (§7) — 정상 설계를 나무라지 않는가가 먼저다
const D = Q('diagnose').diagnose, TAGS = ['시작 뒤에도 눌리는 시작 단추', '태블릿 여는 곳', '까닭 없는 잠금'], found = (s) => D(clone(s), { turns: 5, runs: 1 }).findings.filter((f) => TAGS.includes(f.tag)).map((f) => f.tag);
ck('⑤ 진단 셋 — 바이오로이드 · 전부 쓴 봇 · 우유 가게 예제 · 템플릿 전부에서 조용하다', () => {
  const S = Q('spec'), lay = (a, b) => { for (const [k, v] of Object.entries(b)) { if (Array.isArray(v) && Array.isArray(a[k])) a[k] = [...a[k], ...clone(v)]; else if (v && typeof v === 'object' && !Array.isArray(v) && a[k]) lay(a[k], v); else a[k] = clone(v); } return a; };
  const shop = ['time', 'schedule', 'close', 'tablet', 'assets', 'vn', 'start', 'rooms'].reduce((s, id) => lay(s, S.SPEC[id].example), clone(S.BASE));
  const all2 = { 바이오: read('바이오로이드/바이오로이드-스키마.json'), 전부: BOTS.MAIN, 가게: shop, ...Object.fromEntries(Object.entries(TEMPLATES).filter(([k]) => k !== 'idol').map(([k, t]) => [k, t.schema])) }, bad = Object.entries(all2).map(([n, s]) => [n, found(s)]).filter(([, f]) => f.length);
  return [!bad.length, J(bad)];
});
ck('⑤ 진단 셋 — 빠뜨리면 짚는다', () => { const s = clone(BOTS.MAIN); s.actions.find((a) => a.id === 'easy').when = 'not started'; s.statusUI.panels = false; delete s.party.tabs[2].choices.정식.lock; const f = found(s); return [J(f) === J(TAGS), J(f)]; });

ck('📰 신문 탭 — 켜면 월요일로 시작하고, 앱을 한 번에 두고, 그 자리에서 미리 펼쳐 본다', () => {
  const bare = clone(BOTS.MAIN); delete bare.gazette; const m = view(bare, 'gazette'), box = all(m.c, (e) => e.tagName === 'INPUT' && e.attrs?.type === 'checkbox' && /주간 신문 켜기/.test(e.parentNode?.textContent || ''))[0] || all(m.c, (e) => e.tagName === 'INPUT' && e.attrs?.type === 'checkbox')[0];
  box.checked = true; box.onchange(); const on = m.ed.getSchema().gazette, put = all(m.c, (e) => e.tagName === 'BUTTON' && e.textContent === '태블릿에 신문 앱 두기')[0]; put.onclick({}); const tabs = m.ed.getSchema().party.tabs;
  const f = view(BOTS.FEAT, 'gazette'), stage = () => all(f.c, (e) => /sce-gz-stage/.test(e.className || ''))[0]; all(f.c, (e) => e.tagName === 'BUTTON' && e.textContent === '펼치기 · 접기')[0].onclick({}); const h = String(stage().innerHTML); all(f.c, (e) => e.tagName === 'BUTTON' && e.textContent === '펼치기 · 접기')[0].onclick({});
  return [on.on === true && on.day === '월' && tabs.at(-1).panel === 'gazette' && h.includes('주간 우유골') && h.includes('.sce-gz-stage .gz-p{') && !h.includes('#sc-game') && stage().hidden === true, J([on, tabs.at(-1), h.slice(0, 120)])];
});

let bad = 0;
for (const [okk, n, d] of R) { if (!okk) { bad++; console.log('  ✗ ' + n + '\n      ' + String(d).slice(0, 1500)); } else console.log('  ✓ ' + n); }
console.log(`[test-fieldform] ${R.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
