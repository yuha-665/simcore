const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.32.0 🏘️ 자라는 마을 — updater.allow[].values · vn.bg.places의 [{ word, when }] · vn.bg.fallback · items[].inject · tabs[].panel: 'map'
// 계획: docs/plans/2026-12-22-세층-5단계-밀브룩.md. 태블릿 안의 지도를 진짜 크롬에서 누르는 것은 test-tablet.js
const src = require('fs').readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), party = SC.require('party'), vn = SC.require('vn'), tablet = SC.require('tablet'), { mapView } = SC.require('map');
const { validateSchema } = SC.require('validate');
const J = JSON.stringify, clone = (o) => JSON.parse(J(o));
let bad = 0, n = 0;
const ck = (name, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.message]; } n++; if (!r[0]) bad++; console.log(r[0] ? 'PASS' : 'FAIL', name, r[0] ? '' : '→ ' + (r[1] ?? '')); };

const BOT = {
  simcore: '0.1', meta: { name: 'village' }, time: { start: '2187-04-02 07:00', advance: 'explicit', calendar: 'gregorian', expose: ['hour'] },
  vars: [{ id: 'gold', label: '돈', type: 'int', init: 500, min: 0, max: 9999, format: '{v}cr' }, { id: 'lv', label: '자연', type: 'int', init: 0, min: 0, max: 3 },
    { id: 'loc', label: '장소', type: 'enum', enum: ['집', '언덕', '호수'], init: '집' }, { id: 'sky', label: '날씨', type: 'enum', enum: ['맑음', '비'], init: '맑음' },
    { id: 'go', label: '나들이', type: 'enum', enum: ['비움', '언덕', '호수'], init: '비움' }],
  derived: [{ id: 'gain', label: '수익', expr: 'lv * 10' }],
  actions: [{ id: 'nap', label: '쉰다', mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold' }] }],
  map: { label: '마을', locVar: 'loc', places: [{ name: '집', x: 20, y: 50 }, { name: '언덕', x: 50, y: 20 }, { name: '호수', x: 70, y: 70, known: 'lv >= 1' }] },
  party: { nav: 'apps', empty: '비움', unique: false, points: 'gold', tabs: [
    { id: 'town', label: '마을', items: [{ var: 'lv', label: '자연', max: 3, cost: '100 + lv * 50', note: '매주 {gain}cr → {gain + 10}cr', inject: '[투자] 자연 구역이 {lv}단계가 됐다 — 매주 {gain}cr.' }] },
    { id: 'trip', label: '나들이', view: 'board', slots: [{ var: 'go', label: '쉬는 날' }], choices: { 호수: { when: 'lv >= 1', lock: '자연 1단계부터' } } },
    { id: 'map', label: '지도', panel: 'map' }] },
  promptState: { template: '돈 {gold} · 장소 {loc}' },
  updater: { allow: [{ id: 'loc', values: { 호수: 'lv >= 1' } }] },
  vn: { on: true, bg: { pattern: 'bg.{place}.{time}.{weather}', places: { 집: 'home', 언덕: [{ word: 'hill_late', when: 'lv >= 3' }, { word: 'hill_mid', when: 'lv >= 2' }, { word: 'hill', when: 'true' }], 호수: 'lake' },
    times: [{ word: 'day', when: 'hour < 17' }, { word: 'night', when: 'true' }], weatherVar: 'sky', weather: { 맑음: 'clear', 비: 'rain' }, fallback: { time: ['day'], weather: ['clear'] } } },
};
const fresh = (v = {}, s = BOT) => { const st = engine.initState(s); st.meta.setupDone = true; Object.assign(st.vars, v); return st; };
const errs = (mut) => { const s = clone(BOT); mut(s); return validateSchema(s).errors.map((e) => `${e.path} ${e.msg}`).join(' | '); };
const ask = (st, s = BOT, o) => String(J(engine.buildAuxPrompt(s, st, '호수로 갔다.', '호수 가자', '', o)));
const out = (st, changes, s = BOT) => engine.outputPhase(s, engine.sendPhase(s, st, {}).state, changes, {}, { rng: () => 0.5 });

ck('검증 — 오류 0', () => { const v = validateSchema(BOT); return [!v.errors.length, J(v.errors)]; });
ck('검증 — 틀린 칸을 잡는다', () => {
  const g = [errs((s) => { s.updater.allow[0].values.바다 = 'true'; }), errs((s) => { s.updater.allow[0].values.호수 = 'nope > 1'; }), errs((s) => { s.updater.allow.push({ id: 'gold', maxGain: 1, maxLoss: 1, values: { a: 'true' } }); }),
    errs((s) => { s.vn.bg.places.언덕[0].when = 'nope'; }), errs((s) => { s.vn.bg.places.언덕 = [{ when: 'true' }]; }), errs((s) => { s.vn.bg.fallback = { place: ['x'] }; }),
    errs((s) => { delete s.map; delete s.vn; }), errs((s) => { s.party.tabs[0].items[0].inject = '{nope}'; }), errs((s) => { s.party.tabs[0].items[0].note = '{nope}'; })];
  const want = ['values.바다', 'values.호수', 'values', 'places.언덕[0].when', 'places.언덕[0]', 'fallback', '.panel', '.inject', '.note'];
  return [want.every((w, i) => g[i].includes(w)), J(g.map((x, i) => (x.includes(want[i]) ? 'ok' : x)))];
});
ck('값마다 여닫기 — 닫힌 값은 요청에 안 나가고, 보내와도 안 받는다', () => {
  const p = ask(fresh()), r = out(fresh(), { loc: '호수' });
  return [p.includes('집 | 언덕') && !p.includes('언덕 | 호수') && r.state.vars.loc === '집', J([r.state.vars.loc, (p.match(/다음 중 하나로만:[^—\\]*/) || [])[0]])];
});
ck('값마다 여닫기 — 조건이 되면 열리고, 지금 값은 닫혀 있어도 목록에 남는다', () => {
  const p = ask(fresh({ lv: 1 })), r = out(fresh({ lv: 1 }), { loc: '호수' }), here = ask(fresh({ loc: '호수' }));
  return [p.includes('언덕 | 호수') && r.state.vars.loc === '호수' && here.includes('언덕 | 호수'), r.state.vars.loc];
});
ck('값마다 여닫기 — 브리지 템플릿은 전부 싣고, 안 적은 봇은 그대로', () => {
  const s = clone(BOT); delete s.updater.allow[0].values;
  return [ask(fresh(), BOT, { allowAll: true }).includes('언덕 | 호수') && ask(fresh({}, s), s).includes('언덕 | 호수') && out(fresh({}, s), { loc: '호수' }, s).state.vars.loc === '호수', ''];
});
const cfg = vn.vnConfig(BOT), words = (st) => vn.stateScene(BOT, cfg, st, { makeLookup: engine.makeLookup, mapView }).words;
ck('배경 낱말 — 같은 장소가 상태에 따라 다른 그림', () => { const g = [0, 1, 2, 3].map((lv) => words(fresh({ loc: '언덕', lv })).place); return [J(g) === J(['hill', 'hill', 'hill_mid', 'hill_late']), J(g)]; });
ck('배경 대신 찾기 — 맑은 밤이 먼저, 없으면 낮, 장소만 남은 이름은 맨 끝 · 제 그림이 있으면 그것', () => {
  const c = vn.bgCandidates(cfg.bg.pattern, { place: 'lake', time: 'night', weather: 'rain' }, cfg.bg.fallback), pick = (...have) => vn.pickBg(c, new Set(have));
  const g = [pick('bg.lake.day.clear'), pick('bg.lake.day.clear', 'bg.lake.night.clear'), pick('bg.lake', 'bg.lake.day.clear'), pick('bg.lake.night.rain', 'bg.lake.night.clear'), pick('bg.lake'), pick('bg.dock.day.clear')];
  return [J(g) === J(['bg.lake.day.clear', 'bg.lake.night.clear', 'bg.lake.day.clear', 'bg.lake.night.rain', 'bg.lake', null]) && c.length === new Set(c).size, J(g)];
});
ck('배경 대신 찾기 — 안 적은 봇은 후보가 예전 그대로', () => {
  const w = { place: 'dock', time: 'night', weather: 'rain' }, s = clone(BOT); delete s.vn.bg.fallback;
  return [J(vn.bgCandidates('bg.{place}.{time}.{weather}', w)) === J(['bg.dock.night.rain', 'bg.dock.night', 'bg.dock']) && !('fallback' in vn.vnConfig(s).bg), ''];
});
const html = (st, tab) => tablet.renderTabletHtml(party.partyView(BOT, st), { tab });
ck('올리기 — 설명은 지금 값으로, 산 뒤의 글은 올린 뒤의 값으로 [한 일] 한 줄', () => {
  const st = fresh(), h = html(st, 'town'), r = party.applyUpgrade(BOT, st, 'lv');
  Object.assign(st.vars, r.changes); engine.noteDeed(st, r.deed); engine.noteDeed(st, r.deed);
  const p = String(engine.sendPhase(BOT, st, {}).promptBlock), l = p.split('\n').filter((x) => x.startsWith('[한 일]'));
  return [h.includes('매주 0cr → 10cr') && r.changes.gold === 400 && r.deed.includes('1단계가 됐다 — 매주 10cr') && l.length === 1 && l[0].split('1단계').length === 2 && !p.includes('[이벤트]'), J([r, l])];
});
ck('칸이 하나뿐인 격자 — 누르지 않아도 후보가 펴져 있고 잠긴 것은 까닭이 보인다', () => { const h = html(fresh(), 'trip'); return [h.includes('data-sct-pick="go|언덕"') && h.includes('자연 1단계부터') && !party.applyPartyPick(BOT, fresh(), 'go', '호수').ok, '']; });
ck('지도 앱 — 끼울 자리가 생기고, 어댑터는 따로 있던 단추를 뺀다', () => [html(fresh(), 'map').includes('data-sct-mount="map"') && src.includes("if (mp && !inTablet('map'))") && src.includes("if (sc && !inTablet('schedule'))"), '']);
console.log(`\n${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
