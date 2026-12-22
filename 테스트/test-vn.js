const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.29.0 🎬 VN 무대 (vn)
//
// 설계: docs/design-VN-무대.md §9 · 계획: docs/plans/2026-12-22-VN-무대.md
// 심코어 마커가 붙은 응답 하나를 VN 화면(무대 + 대사창)으로 그린다. 옵트인 — vn.on === true 일 때만.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const J = JSON.stringify;
const eq = (n, got, want) => ck(n, J(got) === J(want), `받음 ${J(got)} · 기대 ${J(want)}`);

let vn = null;
try { vn = SC.require('vn'); } catch (e) { ck('vn 모듈이 번들에 있다', false, e.message); }

// ── ① 설정 · 검증 · 배경 이름 (작업 2) ──
if (vn) {
  // 설정 — 옵트인
  for (const [n, s] of [['vn 없음', {}], ['빈 vn', { vn: {} }], ['on:false', { vn: { on: false } }], ["on:'true'", { vn: { on: 'true' } }],
    ['vn이 배열', { vn: [] }], ['schema null', null]]) eq(`① vnConfig: ${n} → null`, vn.vnConfig(s), null);
  eq('① vnConfig: on만 켜면 기본값 전부', vn.vnConfig({ vn: { on: true } }), {
    stagePct: 60, layout: 'right', sideW: 28, statusPct: 34, buttonsPct: 15, figPct: 100,
    bg: { pattern: 'bg.{place}.{time}.{weather}', places: {}, times: [], placeVar: null, weatherVar: null, weather: null },
  });
  const cfgOf = (x) => vn.vnConfig({ vn: { on: true, ...x } });
  eq('① vnConfig: 범위 밖 숫자는 기본값', [cfgOf({ stagePct: 5 }).stagePct, cfgOf({ sideW: 51 }).sideW, cfgOf({ figPct: '120' }).figPct], [60, 28, 100]);
  eq('① vnConfig: 범위 끝 값은 그대로 (0 = 칸 없음)', [cfgOf({ stagePct: 25 }).stagePct, cfgOf({ stagePct: 85 }).stagePct, cfgOf({ statusPct: 0 }).statusPct, cfgOf({ buttonsPct: 0 }).buttonsPct], [25, 85, 0, 0]);
  eq('① vnConfig: 배치', [cfgOf({ layout: 'center' }).layout, cfgOf({ layout: 'left' }).layout], ['center', 'right']);
  eq('① vnConfig: 깨진 bg도 기본값으로', cfgOf({ bg: 'x' }).bg.pattern, 'bg.{place}.{time}.{weather}');
  {
    const s = { vn: { on: true, bg: { places: { 부두: 'dock' } } } };
    const c = vn.vnConfig(s); c.bg.places.부두 = 'x'; c.stagePct = 1;
    ck('① vnConfig: 돌려준 값을 고쳐도 스키마 · 다음 설정은 그대로', s.vn.bg.places.부두 === 'dock' && vn.vnConfig(s).stagePct === 60, J(s));
  }
  eq('① 상수', [vn.VN_MAX_CUTS, vn.VN_HOLD_PX, vn.VN_LAYOUTS], [60, 40, ['right', 'center']]);

  // 장소 변수
  eq('① placeVarOf: bg.placeVar > map.locVar > null', [
    vn.placeVarOf({ map: { locVar: 'loc' }, vn: { on: true, bg: { placeVar: 'here' } } }),
    vn.placeVarOf({ map: { locVar: 'loc' }, vn: { on: true } }), vn.placeVarOf({ vn: { on: true } })], ['here', 'loc', null]);

  // 검증
  const checkExpr = (s, path, ids, err, { allowRand }) => {   // validate.js와 같은 계약 (배선은 ④에서 진짜로)
    const E = SC.require('expr');
    if (typeof s !== 'string' || !s.trim()) { err(path, '표현식 필요'); return; }
    try {
      E.compile(s);
      for (const n of E.referencedVars(s)) if (!ids.has(n)) err(path, `알 수 없는 변수 '${n}'`);
      if (!allowRand && /\brand\s*\(/.test(s)) err(path, 'rand 불가');
    } catch (e) { err(path, e.message); }
  };
  const VARS = { loc: { id: 'loc', type: 'text' }, weather: { id: 'weather', type: 'enum' }, bag: { id: 'bag', type: 'list' } };
  const run = (v, over = {}) => {
    const E = [], W = [];
    vn.validateVn({ vn: v }, {
      varsById: VARS, exprIds: new Set(['loc', 'weather', 'bag', 'sky', 'hour']), mapNames: new Set(['부두', '숙소']), hasHour: true, packCount: 1,
      err: (p) => E.push(p), warn: (p) => W.push(p), checkExpr, ...over,
    });
    return { E, W };
  };
  const GOOD = {
    on: true, stagePct: 60, layout: 'right', sideW: 28, statusPct: 34, buttonsPct: 15, figPct: 100,
    bg: {
      pattern: 'bg.{place}.{time}.{weather}', places: { 부두: 'dock', 숙소: 'quarters' },
      times: [{ word: 'dawn', when: 'hour >= 5 and hour < 7' }, { word: 'day', when: 'hour >= 7 and hour < 17' }, { word: 'night', when: '1' }],
      weatherVar: 'weather', weather: { 맑음: 'clear', 비: 'rain' },
    },
  };
  const bg = (x) => ({ ...GOOD, bg: { ...GOOD.bg, ...x } });
  eq('① 검증: 정상 스키마는 오류 · 경고 0', run(GOOD), { E: [], W: [] });
  eq('① 검증: vn이 없으면 아무것도 안 본다', run(undefined, { packCount: 0 }), { E: [], W: [] });
  for (const [n, v, path] of [
    ['vn이 객체 아님', 'x', '$.vn'], ['vn이 배열', [], '$.vn'], ['on이 boolean 아님', { ...GOOD, on: 'true' }, '$.vn.on'],
    ['on이 없음', { ...GOOD, on: undefined }, '$.vn.on'],
    ['stagePct 24', { ...GOOD, stagePct: 24 }, '$.vn.stagePct'], ['stagePct 글자', { ...GOOD, stagePct: '60' }, '$.vn.stagePct'],
    ['sideW 51', { ...GOOD, sideW: 51 }, '$.vn.sideW'], ['statusPct -1', { ...GOOD, statusPct: -1 }, '$.vn.statusPct'],
    ['buttonsPct 31', { ...GOOD, buttonsPct: 31 }, '$.vn.buttonsPct'], ['figPct 151', { ...GOOD, figPct: 151 }, '$.vn.figPct'],
    ['layout 모름', { ...GOOD, layout: 'left' }, '$.vn.layout'],
    ['bg가 객체 아님', { ...GOOD, bg: 'x' }, '$.vn.bg'],
    ['pattern 모르는 자리', bg({ pattern: 'bg.{place}.{season}' }), '$.vn.bg.pattern'],
    ['pattern 안 닫힌 괄호', bg({ pattern: 'bg.{place' }), '$.vn.bg.pattern'], ['pattern 빈 글', bg({ pattern: ' ' }), '$.vn.bg.pattern'],
    ['places가 객체 아님', bg({ places: [] }), '$.vn.bg.places'], ['places 낱말이 빈 글', bg({ places: { 부두: '' } }), '$.vn.bg.places.부두'],
    ['times가 배열 아님', bg({ times: {} }), '$.vn.bg.times'], ['times 낱말 없음', bg({ times: [{ when: '1' }] }), '$.vn.bg.times[0].word'],
    ['times 식 문법', bg({ times: [{ word: 'day', when: 'hour >=' }] }), '$.vn.bg.times[0].when'],
    ['times 식 없음', bg({ times: [{ word: 'day' }] }), '$.vn.bg.times[0].when'],
    ['times 모르는 변수', bg({ times: [{ word: 'day', when: 'nope' }] }), '$.vn.bg.times[0].when'],
    ['times rand', bg({ times: [{ word: 'day', when: 'rand(0,1)' }] }), '$.vn.bg.times[0].when'],
    ['weatherVar 없는 변수', bg({ weatherVar: 'nope' }), '$.vn.bg.weatherVar'], ['weatherVar가 list', bg({ weatherVar: 'bag' }), '$.vn.bg.weatherVar'],
    ['placeVar 없는 변수', bg({ placeVar: 'nope' }), '$.vn.bg.placeVar'], ['weather 낱말이 숫자', bg({ weather: { 비: 3 } }), '$.vn.bg.weather.비'],
  ]) eq(`① 검증 오류: ${n}`, run(v), { E: [path], W: [] });
  eq('① 검증: 파생 변수(vars에 없고 식에서 읽히는 이름)도 날씨 변수로 된다', run(bg({ weatherVar: 'sky' })), { E: [], W: [] });
  for (const [n, v, over, path] of [
    ['{time}인데 hour가 노출 안 됨', GOOD, { hasHour: false }, '$.vn.bg.pattern'],
    ['{place}인데 지도도 placeVar도 없음', GOOD, { mapNames: null }, '$.vn.bg.pattern'],
    ['places 열쇠가 지도에 없음', bg({ places: { 부두: 'dock', 달기지: 'moon' } }), {}, '$.vn.bg.places.달기지'],
    ['에셋 팩 0개', GOOD, { packCount: 0 }, '$.vn'],
  ]) eq(`① 검증 경고: ${n}`, run(v, over), { E: [], W: [path] });
  eq('① 검증: 지도 없이 placeVar만 있으면 경고 없음', run(bg({ placeVar: 'loc' }), { mapNames: null }), { E: [], W: [] });
  eq('① 검증: 꺼 둔 vn은 경고하지 않는다', run({ ...GOOD, on: false }, { packCount: 0, hasHour: false, mapNames: null }), { E: [], W: [] });

  // 배경 낱말
  const cfg = vn.vnConfig({ vn: GOOD });
  const words = (placeName, hour, weatherValue, c = cfg) => vn.bgWords(c, { placeName, lookup: (id) => (id === 'hour' ? hour : undefined), weatherValue });
  eq('① bgWords: 표에 있는 장소 · 첫 참 시간대(새벽) · 날씨', words('부두', 6, '비'), { place: 'dock', time: 'dawn', weather: 'rain' });
  eq('① bgWords: 12시 → day, 22시 → 마지막 띠', [words('부두', 12, '비').time, words('부두', 22, '비').time], ['day', 'night']);
  eq('① bgWords: 표에 없는 장소 · 날씨 → 빈 값', words('달기지', 12, '눈보라'), { place: '', time: 'day', weather: '' });
  eq("① bgWords: 물려받은 이름('constructor')을 표 낱말로 읽지 않는다", words('constructor', 12, 'constructor'), { place: '', time: 'day', weather: '' });
  eq('① bgWords: 빈 재료(null)에도 안 깨진다', words(null, undefined, null), { place: '', time: 'night', weather: '' });
  const broken = cfgOf({ bg: { times: [{ word: 'a', when: 'hour >=' }, { word: 'b', when: 'nope' }, { word: 'c', when: 'rand(1,1)' }, { word: 'ok', when: 'hour > 1' }] } });
  eq('① bgWords: 식이 오류인 띠는 건너뛴다', words('', 12, null, broken).time, 'ok');
  eq('① bgWords: 날씨 표가 없으면 값을 소문자로', words('', 12, ' Rain ', broken).weather, 'rain');

  // 이름 후보
  const P = 'bg.{place}.{time}.{weather}';
  eq('① bgCandidates: 끝 단계부터 뗀다', vn.bgCandidates(P, { place: 'dock', time: 'night', weather: 'rain' }), ['bg.dock.night.rain', 'bg.dock.night', 'bg.dock']);
  eq('① bgCandidates: 빈 단계에서 자른다 (뒤 단계도 버린다)', vn.bgCandidates(P, { place: 'dock', time: '', weather: 'rain' }), ['bg.dock']);
  eq('① bgCandidates: 장소가 비면 후보 없음', vn.bgCandidates(P, { place: '', time: 'night', weather: 'rain' }), []);
  eq('① bgCandidates: 다른 구분자 · 꼬리 글', vn.bgCandidates('{place}_{time}_bg', { place: 'dock', time: 'day', weather: '' }), ['dock_day_bg', 'dock']);
  eq('① bgCandidates: 자리 없는 이름은 그 이름 하나', vn.bgCandidates('bg.room', { place: '', time: '', weather: '' }), ['bg.room']);

  // 고르기
  const C = ['bg.dock.night.rain', 'bg.dock.night', 'bg.dock'];
  eq('① pickBg: 실물에 있는 첫 후보', [vn.pickBg(C, new Set(['bg.dock'])), vn.pickBg(C, new Set(['bg.dock', 'bg.dock.night']))], ['bg.dock', 'bg.dock.night']);
  eq('① pickBg: 이름을 못 읽으면(null) 첫 후보', [vn.pickBg(C, null), vn.pickBg([], null)], ['bg.dock.night.rain', null]);
  eq('① pickBg: 하나도 없으면 null', vn.pickBg(C, new Set(['x'])), null);
}

let p = 0, f = 0;
for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
