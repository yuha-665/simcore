const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.52.0 🧱 칸 표 (core/fields.js) — 규격서 · 편집기 · 모르는 칸 경고가 여기서 나온다. 설계: docs/design-기초공사.md §4
// 감시: 봇을 Proxy로 감싸 엔진에 넣고, 엔진이 읽은 칸을 받아 적어 표와 맞춘다. 칸을 새로 넣고 표를 잊으면 여기서 걸린다.
//   ① 엔진이 읽는데 표에 없는 칸 ② 봇들이 쓰는데 표에 없는 칸 ③ 표에 있는데 아무도 안 읽는 칸 ④ 표에 있는데 '전부 쓴 봇'에 없는 칸
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
const CORE = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')), ADAPTER = fs.readFileSync(__P('../adapter/risu-plugin.js'), 'utf8');
(0, eval)(CORE + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, Q = SC.require, F = Q('fields'), { FIELDS, ROOTS } = F, E = Q('engine'), { validateSchema } = Q('validate'), { TEMPLATES } = Q('templates');
const catalog = Object.values(require('./fixtures/catalog-full.js'));
const BOTS = require('./fixtures/fields-full.js');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o));
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.stack.split('\n').slice(0, 3).join(' ')]; } R.push([!!r[0], n, r[1] ?? '']); };
const read = (p) => JSON.parse(fs.readFileSync(__P('..', p), 'utf8'));
const MINE = { 바이오로이드: read('바이오로이드/바이오로이드-스키마.json'), 베리디아: read('베리디아/영지-변수상태창-신안.json'), 얼헌: read('얼헌/헌터-신안.json'), 아틀리에: read('아틀리에/공방-아틀리에.json'), 조퇴악녀: read('조퇴악녀/조퇴악녀-스키마.json') };

// ── 표의 자리로 걷는 Proxy. 칸을 읽을 때마다 '절.칸'을 적는다. 표에 없는 칸도 적힌다(절.?칸) ──
let log = null;
const NEST = { obj: 1, rows: 1, members: 1, map: 1, words: 1 };
const field = (sec, k) => FIELDS[sec].f.find((c) => c.k === k);
const spy = (o, sec) => (o == null || typeof o !== 'object' || Array.isArray(o) ? o : new Proxy(o, { get(t, k) {
  const v = Reflect.get(t, k);
  if (typeof k === 'symbol' || typeof v === 'function' || k === 'toJSON') return v;
  const c = field(sec, k);
  if (log && (c || !FIELDS[sec].open)) log.add(`${sec}.${c ? '' : '?'}${k}`);
  return c && NEST[c.kind] ? inside(v, c) : v;
} }));
const inside = (v, c) => {
  if (v == null || typeof v !== 'object') return v;
  if (c.kind === 'obj' || (c.single && !Array.isArray(v))) return spy(v, c.of);
  if (Array.isArray(v)) return v.map((x) => spy(x, c.of));
  return Object.fromEntries(Object.entries(v).map(([n, x]) => [n, c.kind === 'words' ? (Array.isArray(x) ? x.map((y) => spy(y, c.of)) : x) : spy(x, c.of)]));
};
const spied = (s) => { const w = { ...clone(s) }; for (const r of ROOTS) if (w[r]) w[r] = Array.isArray(w[r]) ? w[r].map(x => spy(x, r)) : spy(w[r], r); return w; };

// 검사기와 화면을 한 바퀴 — 한 곳이 던져도 나머지는 돈다(던진 것은 따로 본다)
const thrown = [];
function tour(bot) {
  const s = spied(bot), go = (n, fn) => { try { return fn(); } catch (e) { thrown.push(`${n}: ${e.message}`); } };
  const keep = F.unknownFields; F.unknownFields = () => [];   // 표로 걷는 일 자체는 '읽었다'가 아니다
  try { go('검사', () => validateSchema(s)); } finally { F.unknownFields = keep; }
  let st = go('시작', () => { const x = E.initState(s); x.meta.setupDone = true; return x; });
  st = go('보냄', () => E.sendPhase(s, st, { rng: () => 0.5 }).state) || st;
  go('보조', () => E.buildAuxPrompt(s, st, '앤이 웃었다.', '안녕', ''));
  st = go('받음', () => E.outputPhase(s, st, {}, {}, { rng: () => 0.5 }).state) || st;
  const lk = E.makeLookup(s, st.vars), A = Q('assets'), acts = (s.actions || []).map((a) => ({ id: a.id, label: a.label }));
  go('편성표', () => { const P = Q('party'); P.partyButtonSpec(s); P.partyFabSpecs(s); const v = P.partyView(s, st, { actionStates: acts }); if (v?.home) for (const t of [null, ...v.tabs]) Q('tablet').renderTabletHtml(v, { tab: t?.id }); });
  go('올리기', () => { for (const it of Q('party').allItems(s)) Q('party').applyUpgrade(s, clone(st), it.var); });
  go('일정', () => { const S = Q('schedule'); S.scheduleButtonSpec(s); E.crewPanel(s, st); const cfg = S.scheduleConfig(s); if (cfg) S.panelModel(cfg, {}, st.vars, '월', ['월', '화', '수', '목', '금', '토', '일'], false); });
  go('무대', () => { const V = Q('vn'), c = V.vnConfig(s); if (!c) return; V.vnCss(c, 3); const w = V.stateScene(s, c, st, { makeLookup: E.makeLookup, mapView: Q('map').mapView }); V.bgCandidates(c.bg.pattern, w.words, c.bg.fallback); Q('bgm').tuneOf(c.bgm, lk); });
  go('게임 방법', () => Q('start').guideText(s, lk, (t) => String(E.renderTemplate(t, lk))));
  go('상태창', () => { const D = Q('render'); D.statusCssParts(s); D.renderStatusHtml(s, st, null, acts, { start: true, opens: [] }); D.renderStatusHtml(s, st, null, acts, {}); });
  go('방송', () => { const M = Q('stream'); M.auxSpec(s, st); M.refreshPrompt(s, st, {}); M.mainLine(s, st); M.panelView(s, st); });
  go('톡방', () => { const M = Q('messenger'); M.appView(s, st); M.auxSpec(s, st, () => 0); M.mainLine(s, st); for (const r of st.msgr?.rooms || []) M.interactionPrompt(s, st, r.id, '안녕', {}); });
  go('에셋', () => { A.mainInjectionText(s, lk); A.auxImageSpec(s, lk); A.resolveImage(s, { who: 'ann', face: 'sad' }, new Set(['ann.sad']), lk); });
  go('달력', () => { const C = Q('calendar'), v = C.calView(s, st, {}); if (v) Q('calview').calHtml(v, C.yearView(s, st)); C.pickDay(s, st, 0, { year: 2026, month: 4, dom: 9 }); });
  go('시간', () => Q('time').timeConfig(s));
}
log = new Set();
for (const b of [BOTS.MAIN, BOTS.PLAIN, BOTS.LIVE, BOTS.FEAT, ...Object.values(MINE), ...catalog]) tour(b);
for (const by of ['aux', 'aux_flow']) { const s = clone(BOTS.MAIN); s.assets.by = by; s.messenger.medium = 'letter'; tour(s); }
const seen = log; log = null;

ck('전부 쓴 봇 넷 — 검사 오류 0 · 경고 0', () => { const v = Object.values(BOTS).map((b) => validateSchema(clone(b))); return [v.every((x) => !x.errors.length && !x.warnings.length), J(v.map((x) => [x.errors, x.warnings]))]; });
ck('① 엔진이 읽는 칸은 모두 표에 있다', () => { const miss = [...seen].filter((x) => x.includes('.?')); return [!miss.length, miss.join(' ')]; });
ck('③ 표의 칸은 모두 누군가 읽는다', () => {
  const dead = [];
  for (const [sec, S] of Object.entries(FIELDS)) for (const c of S.f) if (!c.inner && !c.edit && !seen.has(`${sec}.${c.k}`)) {
    // 어댑터만 읽는 칸 — 최상위 절의 것만, 이름이 그 절과 함께 어댑터에 나와야 한다
    const hit = ROOTS.includes(sec) && new RegExp(`${sec}\\??\\.${c.k}\\b`).test(ADAPTER);
    if (!hit) dead.push(`${sec}.${c.k}`);
  }
  return [!dead.length, dead.join(' ')];
});
ck('④ 표의 칸은 모두 전부 쓴 봇에 있다', () => {
  const used = new Set(); for (const b of [...Object.values(BOTS), ...Object.values(MINE), ...catalog]) F.walk(b, (sec, o) => Object.keys(o).forEach((k) => used.add(`${sec}.${k}`)));
  const miss = Object.entries(FIELDS).flatMap(([sec, S]) => S.f.filter((c) => !c.inner && !used.has(`${sec}.${c.k}`)).map((c) => `${sec}.${c.k}`)); return [!miss.length, miss.join(' ')];
});
ck('② 우리 봇 다섯과 내장 템플릿 — 모르는 칸 0', () => {
  const all = { ...MINE, ...Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, t.schema])) };
  const bad = Object.entries(all).flatMap(([n, s]) => F.unknownFields(s).map((u) => `${n} ${u.path}.${u.key}`)); return [!bad.length && Object.keys(all).length > 18, bad.slice(0, 8).join(' ')];
});
ck('엔진을 도는 동안 던진 곳이 없다', () => [!thrown.length, [...new Set(thrown)].join(' | ')]);

ck('표의 모양 — 이름이 겹치지 않고, 딸린 절이 있고, 화면 이름이 있다', () => {
  const KINDS = 'json text tpl area html css icon num bool expr calc pick var action tab room asset weekday names tpls vars actions weekdays range nums obj rows map dict dictNames members words effects'.split(' '), bad = [];
  for (const [sec, S] of Object.entries(FIELDS)) { const ks = S.f.map((c) => c.k); if (new Set(ks).size !== ks.length) bad.push(sec + ' 겹침'); if (!S.title) bad.push(sec + ' 제목');
    for (const c of S.f) { const at = `${sec}.${c.k}`; if (!KINDS.includes(c.kind)) bad.push(`${at} ${c.kind}`); if (!c.label) bad.push(`${at} 이름`); if (NEST[c.kind] && !FIELDS[c.of]) bad.push(`${at} → ${c.of}`); if (c.kind === 'pick' && !(Array.isArray(c.of) && c.of.every((x) => x.length === 2))) bad.push(`${at} 고를 것`); if (c.kind === 'var' && !Array.isArray(c.of)) bad.push(`${at} 변수 형`); } }
  const used = new Set([...ROOTS, ...Object.values(FIELDS).flatMap((S) => S.f.filter((c) => NEST[c.kind]).map((c) => c.of))]);
  for (const s of Object.keys(FIELDS)) if (!used.has(s)) bad.push(s + ' 아무도 안 가리킴');
  return [!bad.length, bad.join(' ')];
});
const unk = (mut) => { const s = clone(BOTS.MAIN); mut(s); return validateSchema(s).warnings.filter((w) => w.msg.includes('알 수 없는 칸')).map((w) => `${w.path} ${/'([^']+)'/.exec(w.msg)[1]}`); };
ck('모르는 칸 — 깊은 자리까지 어디인지 알려 준다', () => {
  const got = unk((s) => { s.party.home.todo[0].title = 'x'; s.party.tabs[0].actionInfo.sell.desc = 'x'; s.messenger.people.앤.mood = 'x'; s.vn.bg.places.마당[0].img = 'x'; s.schedule.crew[0].name = 'x'; s.stream.send.give.currency = 'x'; s.messenger.rooms[0].members[0].role = 'x'; });
  const want = ['$.party.home.todo[0] title', '$.party.tabs[0].actionInfo.sell desc', '$.stream.send.give currency', '$.messenger.rooms[0].members[0] role', '$.messenger.people.앤 mood', '$.schedule.crew[0] name', '$.vn.bg.places.마당[0] img'];
  return [J([...got].sort()) === J([...want].sort()), J(got)];
});
ck('밑줄로 시작하는 메모 칸 · 상태창의 다른 칸은 조용하다', () => { const got = unk((s) => { s.party._note = 'x'; s.vn.bg._todo = 'x'; s.statusUI.theme = 'clean'; }); return [!got.length, J(got)]; });
ck('이름이 열쇠인 자리의 이름은 칸으로 안 센다', () => { const got = unk((s) => { s.party.tabs[2].choices.비움 = { note: '-' }; s.vn.names.zoe = '조이'; s.vn.fx.sound.se_x = ['sad']; }); return [!got.length, J(got)]; });
ck('꺼 둔 절도 칸 이름은 본다', () => { const s = clone(BOTS.PLAIN); s.vn = { on: false, stage: 60 }; return [F.unknownFields(s).map((u) => u.key).join() === 'stage', J(F.unknownFields(s))]; });
ck('형이 틀린 자리에서 던지지 않는다', () => {
  const junk = [null, 'x', 3, [], [null, 'x', 3], { a: null, b: 'x', c: [null] }], bad = [];
  for (const r of ROOTS) for (const c of FIELDS[r].f) for (const v of junk) { try { F.unknownFields({ [r]: { [c.k]: v } }); F.unknownFields({ [r]: v }); } catch (e) { bad.push(`${r}.${c.k} ${e.message}`); } }
  F.unknownFields(null); F.unknownFields({}); return [!bad.length, bad.slice(0, 4).join(' ')];
});

let bad = 0;
for (const [ok, n, d] of R) { if (!ok) { bad++; console.log('  ✗ ' + n + '\n      ' + d); } else console.log('  ✓ ' + n); }
console.log(`[test-fields] ${R.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
