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

  // 움직임 (v1.37.0)
  const FX = { breathe: true, enter: true, drift: false, power: 1.5, sky: [{ fx: 'rain', when: 'weather == "비"' }, { fx: 'snow', when: '1' }], indoor: ['숙소'] };
  eq('① 움직임: 정상이면 오류 · 경고 0', run({ ...GOOD, fx: FX }), { E: [], W: [] });
  for (const [n, fx, path] of [
    ['객체 아님', true, '$.vn.fx'], ['breathe가 글자', { breathe: '1' }, '$.vn.fx.breathe'], ['power 3', { power: 3 }, '$.vn.fx.power'],
    ['sky가 배열 아님', { sky: {} }, '$.vn.fx.sky'], ['sky 모르는 날씨', { sky: [{ fx: 'fog', when: '1' }] }, '$.vn.fx.sky[0].fx'],
    ['sky 식 없음', { sky: [{ fx: 'rain' }] }, '$.vn.fx.sky[0].when'], ['sky 모르는 변수', { sky: [{ fx: 'rain', when: 'nope' }] }, '$.vn.fx.sky[0].when'],
    ['indoor가 글', { indoor: '숙소' }, '$.vn.fx.indoor'],
    ['mood가 배열', { mood: [] }, '$.vn.fx.mood'], ['mood 모르는 효과', { mood: { spin: ['joy'] } }, '$.vn.fx.mood.spin'], ['mood 값이 글', { mood: { pop: 'joy' } }, '$.vn.fx.mood.pop'],
  ]) eq(`① 움직임 검증 오류: ${n}`, run({ ...GOOD, fx }), { E: [path], W: [] });
  eq('① 움직임 검증 경고: 지도에 없는 실내 장소', run({ ...GOOD, fx: { indoor: ['달기지'] } }), { E: [], W: ['$.vn.fx.indoor[0]'] });
  eq('① 움직임 설정: 켠 것만 · 세기는 범위 밖이면 1 · 없으면 칸도 없다', [vn.vnConfig({ vn: { on: true, fx: { breathe: true, enter: 'x', power: 9 } } }).fx, 'fx' in vn.vnConfig({ vn: { on: true } })],
    [{ breathe: true, enter: false, drift: false, power: 1, sky: [], indoor: [] }, false]);
  eq('① 표정 효과 설정: 네 가지, 안 적은 것은 빈 목록', vn.vnConfig({ vn: { on: true, fx: { mood: { pop: ['joy', ' sad '], spin: ['x'] } } } }).fx.mood, { pop: ['joy', 'sad'], shake: [], close: [], sink: [] });
  {
    const c = vn.vnConfig({ vn: { ...GOOD, fx: FX } }), look = (w) => (id) => (id === 'weather' ? w : undefined);
    eq('① 날씨 효과: 처음 참인 줄 · 실내면 없음 · 움직임이 없는 봇이면 없음', [vn.skyFx(c, '부두', look('비')), vn.skyFx(c, '부두', look('맑음')), vn.skyFx(c, '숙소', look('비')), vn.skyFx(vn.vnConfig({ vn: GOOD }), '부두', look('비'))], ['rain', 'snow', '', '']);
  }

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

// ── ② 컷 · 무대 모델 · 번호 고르기 (작업 3) ──
if (vn && vn.extractCuts) {
  const AZ = { id: 'azki', sep: '.', format: '<img="{name}">', slots: [
    { id: 'who', values: ['azki', 'mina', 'rin'] }, { id: 'wear', values: ['nude', 'coat'] },
    { id: 'emo', values: ['smile', 'sad', 'acting_coy', 'default'], fallback: 'default' }] };
  const NOZ = { id: 'noz', sep: '-', chars: ['Nozomi'], format: '<char-noz emotion="{emo}">', slots: [{ id: 'emo', values: ['happy', 'sad'] }] };
  const SP = { id: 'sp', sep: ' ', format: '<img="{name}">', slots: [
    { id: 'who', values: ['Lim Seol-hee', 'Lim'] }, { id: 'wear', values: ['underwear'], optional: true }, { id: 'emo', values: ['default', 'joy'] }] };
  const SET = new Set(['azki.nude.smile', 'azki.nude.sad', 'azki.coat.smile', 'azki.nude.default', 'mina.coat.sad', 'rin.coat.smile']);
  const M = (i) => `<span class="sim-vn-m sim-vn-s-${i}"></span>`;
  const C = (...i) => `<div class="sim-vn-cut">${i.map(M).join('')}</div>`;   // 줄 앞 표식 — 높이 0인 제 블록
  const DV = (t) => `<div class="sim-vn-inline">${t}</div>`;
  const cut = (text, packs = [AZ], o = {}) => vn.extractCuts(text, packs, { anchor: null, assetSet: SET, ...o });
  const names = (r) => r.cuts.map((c) => (c.kind === 'img' ? c.name : c.kind));
  const T = (n) => `<img="${n}">`;

  // 한 응답의 동선은 문장에 맞춰 나눈다. 원문 · 그림 순서와 클릭해서 읽을 때의 층도 함께 본다.
  {
    const sceneMoves = [
      { place: '부두', anchor: '부두에 도착했다' }, { place: '창고', anchor: '창고에서 짐을 찾고' },
      { place: '숙소', anchor: '숙소로 돌아왔다' },
    ];
    const prose = '문을 열었다. 한참 걸어 부두에 도착했다. 창고에서  짐을 찾고 숙소로 돌아왔다.';
    const r = cut(prose, [], { sceneMoves });
    eq('② 하루 마감 한 줄의 세 장소와 출발지', r.cuts.map((c) => c.atPlace || c.kind), ['start', '부두', '창고', '숙소']);
    const pages = vn.wrapPages(r.text);
    eq('② 클릭 읽기도 도착 문장과 같은 문장 안의 다음 이동을 구분', pages.pages.map((p) => p.layer), [0, 1, 2, 3]);
    eq('② 각 장면의 글자가 남고 첫 도착은 문장 시작부터', pages.groups.map((g) => g.at(-1).trim()),
      ['문을 열었다.', '한참 걸어 부두에 도착했다.', '창고에서  짐을 찾고', '숙소로 돌아왔다.']);
    const pic = T('azki.coat.smile');
    const withPic = cut(pic + ' 부두에 도착했다. 창고에서 짐을 찾고 숙소로 돌아왔다.', [AZ], { sceneMoves, exits: {} });
    eq('② 첫 그림과 같은 줄에 이동이 이어져도 컷 순서 유지', withPic.cuts.map((c) => [c.kind, c.atPlace]), [['img', '부두'], ['move', '창고'], ['move', '숙소']]);
    eq('② 그림은 한 번만 남는다', withPic.text.split(pic).length, 2);
    const marked = '**일지**를 덮고 ' + prose;
    eq('② 닫힌 강조 표시 뒤의 이동도 유지', cut(marked, [], { sceneMoves }).cuts.map((c) => c.atPlace || c.kind), ['start', '부두', '창고', '숙소']);
    const separate = '*비가 온다. 부두에 도착했다.*\n\n창고에서 짐을 찾고\n\n숙소로 돌아왔다.';
    eq('② 강조 안에서 자를 수 없으면 기존 줄 단위 이동 유지', cut(separate, [], { sceneMoves }).cuts.map((c) => c.atPlace), ['부두', '창고', '숙소']);
    const broken = prose.replace('숙소로 돌아왔다.', '\n~~~\n숙소로 돌아왔다.\n~~~');
    eq('② 앞 문장을 나눈 뒤 뒷부분이 코드면 가상 줄바꿈도 취소', cut(broken, [], { sceneMoves }), { text: broken, cuts: [] });
    const again = [sceneMoves[0], sceneMoves[2], sceneMoves[0]];
    eq('② 같은 인용으로 다시 방문해도 한 번씩만 읽는다', cut('부두에 도착했다. 숙소로 돌아왔다. 부두에 도착했다.', [], { sceneMoves: again }).cuts.map((c) => c.atPlace), ['부두', '숙소', '부두']);
    for (const [name, src] of [['인용 누락', prose.replace('짐을', '옷을')], ['표 안', '<table><tr><td>' + prose + '</td></tr></table>'],
      ['코드 울타리', '~~~\n' + prose + '\n~~~'], ['태그 속성', '부두에 도착했다. <span title="창고에서 짐을 찾고">숙소로 돌아왔다.</span>']]) {
      eq('② 동선 전체를 안전하게 그릴 수 없으면 원문 보존 · ' + name, cut(src, [], { sceneMoves }), { text: src, cuts: [] });
    }
    eq('② 한 인용의 꼬리를 다음 인용의 머리로 재사용하지 않는다', cut(prose, [], { sceneMoves: [sceneMoves[0], { place: '창고', anchor: '도착했다. 창고에서' }] }).cuts, []);
  }

  // 이름 → 칸
  eq('② routeTag: 칸 순서대로', vn.routeTag(AZ, 'azki.nude.acting_coy'), { who: 'azki', wear: 'nude', emo: 'acting_coy' });
  eq('② routeTag: 구분자가 값 안에도 있는 팩 (긴 값 먼저)', [vn.routeTag(SP, 'Lim Seol-hee underwear joy'), vn.routeTag(SP, 'Lim joy')],
    [{ who: 'Lim Seol-hee', wear: 'underwear', emo: 'joy' }, { who: 'Lim', emo: 'joy' }]);
  eq('② routeTag: 이 팩의 인물이 아니면 null', [vn.routeTag(AZ, 'bob.nude.smile'), vn.routeTag(AZ, 'map')], [null, null]);
  eq('② routeTag: 인물 칸이 없는 팩은 아는 값이 하나는 있어야', [vn.routeTag(NOZ, 'happy'), vn.routeTag(NOZ, 'map')], [{ emo: 'happy' }, null]);

  // 태그 알아보기
  eq('② 태그: 글 가운데 태그 — 표식은 제자리, 태그는 줄 앞 블록으로 떼어 감싼다', cut(`그녀가 ${T('azki.nude.smile')} 웃었다.`),
    { text: `${DV(T('azki.nude.smile'))}

그녀가 ${M(0)} 웃었다.`, cuts: [{ kind: 'img', pack: 'azki', who: 'azki', name: 'azki.nude.smile' }] });
  eq('② 태그: <mimg=>도 받는다', names(cut('가 <mimg="azki.nude.sad"> 나')), ['azki.nude.sad']);
  eq('② 태그: 사용자 format {{img::…}}', names(cut('가 {{img::azki.nude.sad}} 나', [{ ...AZ, format: '{{img::{name}}}' }])), ['azki.nude.sad']);
  eq('② 태그: 칸 자리로 쓴 format', cut('가 <char-noz emotion="happy"> 나', [NOZ], { assetSet: new Set(['happy']) }).cuts, [{ kind: 'img', pack: 'noz', who: 'Nozomi', name: 'happy' }]);
  eq('② 태그: 이름의 연속 공백은 한 칸으로', names(cut('가 <img="Lim Seol-hee   joy"> 나', [SP], { assetSet: null })), ['Lim Seol-hee joy']);
  eq('② 태그: 어느 팩에도 안 맞으면 컷이 아니고 글이 그대로', cut(`가 ${T('world_map')} 나\n\n${T('bob.x')}\n\n다`), { text: `가 ${T('world_map')} 나\n\n${T('bob.x')}\n\n다`, cuts: [] });
  eq('② 태그: 0개', cut('그냥 글.\n\n둘째.'), { text: '그냥 글.\n\n둘째.', cuts: [] });
  eq('② 태그: 팩이 없어도 안 깨진다', cut('글', []), { text: '글', cuts: [] });
  eq('② 태그: 구조가 맞는 팩이 먼저 (앞 팩의 사다리가 삼키지 않는다)', cut(`가 ${T('azki.kiss')} 나`,
    [AZ, { id: 'act', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['azki'] }, { id: 'act', values: ['kiss'] }] }],
    { assetSet: new Set([...SET, 'azki.kiss']) }).cuts, [{ kind: 'img', pack: 'act', who: 'azki', name: 'azki.kiss' }]);

  // 이름 맞추기 — 사다리
  eq('② 이름: 틀린 이름은 사다리로 (smilee → 폴백 default)', names(cut(`가 ${T('azki.nude.smilee')} 나`)), ['azki.nude.default']);
  eq('② 이름: 사다리도 못 건지면 컷이 아니다 — 글 속 그림을 그대로 둔다 (지금보다 덜 보이지 않게)', cut(`가 ${T('rin.nude.sad')} 나`), { text: `가 ${T('rin.nude.sad')} 나`, cuts: [] });
  eq('② 이름: 이름을 못 읽는 환경이면 쓴 그대로', names(cut(`가 ${T('rin.nude.sad')} 나`, [AZ], { assetSet: null })), ['rin.nude.sad']);

  // 줄 모양 — 태그만 있는 줄은 블록으로 떼고, 표식은 다음 글 앞에
  eq('② aux: 맨 앞 1장', cut(`${T('azki.nude.smile')}\n\n첫 문단.\n\n둘째.`).text, `${C(0)}${DV(T('azki.nude.smile'))}\n\n첫 문단.\n\n둘째.`);
  {
    const r = cut(`하나.\n\n${T('azki.nude.smile')}\n\n둘.\n\n${T('mina.coat.sad')}\n\n셋.\n\n${T('azki.nude.sad')}`);
    eq('② aux_flow: 문단 사이마다 표식 + 그림 블록', r.text,
      `하나.\n\n${C(0)}${DV(T('azki.nude.smile'))}\n\n둘.\n\n${C(1)}${DV(T('mina.coat.sad'))}\n\n셋.\n\n${C(2)}${DV(T('azki.nude.sad'))}`);
    eq('② aux_flow: 컷 셋', names(r), ['azki.nude.smile', 'mina.coat.sad', 'azki.nude.sad']);
  }
  eq('② main: 대사 바로 윗줄 태그 — 빈 줄 없이도 블록으로 뗀다', cut(`${T('azki.nude.smile')}\n"안녕."\n그녀가 웃었다.`).text,
    `${C(0)}${DV(T('azki.nude.smile'))}\n\n"안녕."\n그녀가 웃었다.`);
  eq('② main: 문단 가운데 줄 태그', cut(`글.\n${T('azki.nude.smile')}\n"안녕."`).text, `글.\n\n${C(0)}${DV(T('azki.nude.smile'))}\n\n"안녕."`);
  eq('② main: 한 줄에 태그 둘 · 연달아 두 줄', cut(`${T('azki.nude.smile')}${T('mina.coat.sad')}\n${T('azki.nude.sad')}\n글.`).text,
    `${C(0, 1)}${DV(T('azki.nude.smile'))}${DV(T('mina.coat.sad'))}\n\n${C(2)}${DV(T('azki.nude.sad'))}\n\n글.`);
  eq('② main: 대사와 같은 줄의 태그 — 앞이면 줄 앞 블록으로, 뒤면 표식만 제자리에', [cut(`${T('azki.nude.smile')} "안녕."`).text, cut(`"안녕." ${T('azki.nude.smile')}`).text],
    [`${C(0)}${DV(T('azki.nude.smile'))}\n\n"안녕."`, `${DV(T('azki.nude.smile'))}\n\n"안녕." ${M(0)}`]);
  eq('② 마크다운: 태그 다음 줄은 어떤 꼴이든 한 글자도 안 바뀐다 (봇의 줄 단위 정규식도 그대로 맞는다)',
    ['# 제목', '> 인용', '- 목록', '---', '```js\nx\n```', '<div>상자</div>', '| a | b |', '*웃는다.* 안녕', '"대사"'].filter((l) => cut(`${T('azki.nude.smile')}\n\n${l}`).text !== `${C(0)}${DV(T('azki.nude.smile'))}\n\n${l}`), []);
  {
    const code = `가.\n\n\`\`\`\n${T('azki.nude.smile')}\n\`\`\`\n\n나.`;
    eq('② 코드 울타리 안의 태그는 컷이 아니다', cut(code), { text: code, cuts: [] });
  }
  eq('② 상자 안의 태그: 상자를 쪼개지 않고 제자리에서', cut(`<div class="phone">\n${T('azki.nude.smile')}\n글\n</div>\n\n끝`).text, `<div class="phone">\n${M(0)}${DV(T('azki.nude.smile'))}\n글\n</div>\n\n끝`);
  eq('② 60컷 뒤의 태그는 글 속 그림으로 남는다', (() => { const r = cut(Array.from({ length: 70 }, (_, i) => T(i % 2 ? 'azki.nude.sad' : 'azki.nude.smile') + '\n\n글' + i).join('\n\n')); return [r.cuts.length <= 60, (r.text.match(/sim-vn-inline/g) || []).length === r.cuts.length]; })(), [true, true]);

  // 배경 컷
  const mv = (t, anchor) => cut(t, [AZ], { anchor });
  eq('② 배경 컷: 인용이 든 문단 끝에 표식', mv(`${T('azki.nude.smile')}\n\n하나.\n\n부두에 닿았다. 바람이 분다.\n\n셋.`, '부두에 닿았다'),
    { text: `${C(0)}${DV(T('azki.nude.smile'))}\n\n하나.\n\n부두에 닿았다. 바람이 분다.\n\n${C(1)}\n\n셋.`, cuts: [{ kind: 'img', pack: 'azki', who: 'azki', name: 'azki.nude.smile' }, { kind: 'move' }] });
  eq('② 배경 컷: 못 찾으면 없음', names(mv('하나.\n\n둘.', '본문에 없는 인용문')), []);
  eq('② 배경 컷: 마지막 문단이면 본문 끝', mv(`가 ${T('azki.nude.smile')} 나.\n\n부두다.`, '부두다').text.endsWith(`부두다.\n\n${C(1)}`), true);
  {
    const r = mv('하나.\n\n부두에 닿았다.\n\n셋.', '부두에 닿았다');
    eq('② 배경 컷이 첫 컷이면 시작 층을 앞에 둔다 (새 장소가 처음부터 보이지 않게)', r, { text: `하나.\n\n부두에 닿았다.\n\n${C(1)}\n\n셋.`, cuts: [{ kind: 'start' }, { kind: 'move' }] });
  }
  eq('② 배경 컷 뒤의 그림 컷 — 번호는 본문 순서', mv(`부두에 닿았다.\n\n${T('azki.nude.sad')}\n\n끝.`, '부두에 닿았다').text, `부두에 닿았다.\n\n${C(1)}\n\n${C(2)}${DV(T('azki.nude.sad'))}\n\n끝.`);
  eq('② 배경 컷: 인용이 코드 울타리 안이면 울타리가 닫힌 뒤에', mv('```\n📍 부두 창고 | 22:00\n\n맑음\n```\n본문.', '부두 창고 | 22:00').text, `\`\`\`\n📍 부두 창고 | 22:00\n\n맑음\n\`\`\`\n\n${C(1)}\n\n본문.`);
  eq('② 배경 컷: 표 · 상자 뒤에는 제 블록으로', [mv('| 부두 창고 | 밤 |\n\n본문.', '부두 창고').text, mv('<div class="a">\n부두 창고\n</div>\n\n본문.', '부두 창고').text], [`| 부두 창고 | 밤 |\n\n${C(1)}\n\n본문.`, `<div class="a">\n부두 창고\n</div>\n\n${C(1)}\n\n본문.`]);

  // 무대 지시 (v1.38.0) — 글에 적은 ⟦무대: …⟧ 한 줄. 화면에만 듣는다
  const cue = (t, o = {}) => cut(t, [AZ], o);
  eq('② 무대 지시: 줄이 사라지고 그 자리에 배경 컷', cue(`하나.\n\n⟦무대: 호수 공원 | 눈 | 22시⟧\n\n둘.`), { text: `하나.\n\n${C(1)}\n\n둘.`, cuts: [{ kind: 'start' }, { kind: 'move', cue: '호수 공원 | 눈 | 22시' }] });
  eq('② 무대 지시: 바로 뒤의 인물과 한 장면 — 맨 앞이면 그것이 첫 화면이다', cue(`⟦무대: 밭 | 비⟧\n\n${T('azki.nude.smile')} "안녕."\n\n글.`).cuts, [{ kind: 'img', pack: 'azki', who: 'azki', name: 'azki.nude.smile', cue: '밭 | 비' }]);
  eq('② 무대 지시: 글 뒤에서도 한 장면, 사이에 글이 있으면 따로', [`하나.\n\n⟦무대: 밭⟧\n${T('azki.nude.smile')}\n\n둘.`, `⟦무대: 밭⟧\n\n하나.\n\n${T('azki.nude.smile')}\n\n둘.`, '하나.\n\n⟦무대: 밭⟧'].map((t) => cue(t).cuts.map((c) => [c.kind, c.cue, c.name].filter(Boolean).join(':'))), [['start', 'img:밭:azki.nude.smile'], ['move:밭', 'img:azki.nude.smile'], ['start', 'move:밭']]);
  eq('② 무대 지시: 줄 가운데 · 울타리 안 · 빈 지시는 컷이 아니다', [cue('가 ⟦무대: 밭⟧ 나').cuts, cue('```\n⟦무대: 밭⟧\n```').cuts, cue('⟦무대: ⟧\n\n글').cuts], [[], [], []]);
  eq('② 무대 지시: 걷어 내기 (모델에게 보낼 때 · VN이 아닐 때)', [vn.dropCues('하나.\n\n⟦무대: 밭 | 비⟧\n둘 ⟦stage: x⟧ 셋'), vn.dropCues('그냥 ⟦simcore:3⟧')], ['하나.\n\n둘 셋', '그냥 ⟦simcore:3⟧']);

  // 본문이 틀을 깨지 않게 — 안 닫힌 것은 닫고 남는 닫기는 뺀다
  const B = vn.balanceHtml || ((x) => x);
  eq('② 안 닫힌 상자 · 표는 닫는다', [B('<div class="p">글'), B('<div><table><tr><td>글')], ['<div class="p">글\n\n</div>', '<div><table><tr><td>글\n\n</table></div>']);
  eq('② 남는 닫기는 뺀다 · 짝이 맞으면 그대로', [B('글</div> 뒤'), B('<div>가</div><table></table>')], ['글 뒤', '<div>가</div><table></table>']);
  eq('② 쓰다 만 태그 · 울타리 · 주석 (생성 중)', [B('글 <div class="pho'), B('```\n코드 <div>'), B('글 <!-- 메모')], ['글 &lt;div class="pho', '```\n코드 <div>\n```', '글 <!-- 메모-->']);
  eq('② 울타리 · 백틱 안의 <div>는 글자다', [B('```\n<div>\n```\n뒤'), B('`<div>` 뒤')], ['```\n<div>\n```\n뒤', '`<div>` 뒤']);
  eq('② 부등호가 든 보통 글은 그대로', B('3 < 5, <3 그리고 a<b 끝'), '3 < 5, <3 그리고 a<b 끝');

  // 무대 모델
  const im = (who, name) => ({ kind: 'img', pack: 'azki', who, name });
  const base = { n: 5, picks: new Map(), startBg: 'S', endBg: 'E', startPlace: '숙소', endPlace: '부두', prevChars: ['old'] };
  const st = (cuts, o = {}) => vn.stageLayers(cuts, { ...base, ...o });
  const chars = (cuts, o) => st(cuts, o).map((l) => l.chars.map((c) => `${c.pos}:${c.name}`).join(' '));
  {   // 여는 층 (v1.50.2) — 서술로 여는 글의 첫 그림이 움직이거나 소리 나는 표정이면, 그림은 처음부터 · 동작과 소리는 그 대사에서
    const wake = (c) => /smile/.test(c.name), W = (t, o = {}) => cut(t, [AZ], { wake, ...o }), kinds = (r) => r.cuts.map((c) => c.kind), SM = T('azki.nude.smile'), SD = T('azki.nude.sad');
    eq('② 여는 층: 앞에 서술이 있을 때만, 번호는 1부터', [W(`하나.\n\n${SM}\n\n둘.`), kinds(W(`${SM}\n\n둘.`)), kinds(W(`하나.\n\n${SD}\n\n둘.\n\n${SM}`))], [{ text: `하나.\n\n${C(1)}${DV(SM)}\n\n둘.`, cuts: [{ kind: 'lead', pack: 'azki', who: 'azki', name: 'azki.nude.smile' }, { kind: 'img', pack: 'azki', who: 'azki', name: 'azki.nude.smile' }] }, ['img'], ['img', 'img']]);
    eq('② 여는 층: 문단 끝 · 줄 가운데 태그도, 시작 층이 있으면 겹치지 않는다', [kinds(W(`하나. ${SM}\n\n"둘."`)), kinds(W(`하나 ${SM} 둘`)), kinds(W(`부두에 닿았다.\n\n${SM}\n\n끝.`, { anchor: '부두에 닿았다' })), kinds(W(`⟦무대: 밭⟧\n${SM}\n\n글.`))], [['lead', 'img'], ['lead', 'img'], ['start', 'move', 'img'], ['img']]);
    const on = { kind: 'img', pack: 'azki', who: 'a', name: 'a1', act: 'pop', se: 's' }, l = st([{ ...on, kind: 'lead' }, on, im('b', 'b1')], { picks: new Map([['a1', ['a1.1', 'a1.2', 'a1.3']]]) });
    eq('② 여는 층: 같은 그림이 가만히 서 있다가 제 층에서 움직인다 — 번호 그림도 안 바뀐다', [l[0].chars.length, l[0].chars[0].act, l[0].se, l[1].chars[0].name === l[0].chars[0].name, l[1].chars[0].act, l[1].chars[0].mv, l[1].se, l[2].chars[0].act], [1, undefined, undefined, true, 'pop', undefined, 's', undefined]);
  }
  eq('② 무대: 한 명 → 가운데, 둘 → 왼쪽 · 오른쪽 (먼저 나온 사람이 왼쪽)', chars([im('a', 'a1'), im('b', 'b1'), im('a', 'a2')]), ['c:a1', 'l:a1 r:b1', 'l:a2 r:b1']);
  eq('② 무대: 셋째는 가장 오래 안 나온 사람 자리', chars([im('a', 'a1'), im('b', 'b1'), im('a', 'a2'), im('c', 'c1')])[3], 'l:a2 r:c1');
  eq('② 무대: 이름이 null인 컷은 직전 인물 유지', chars([im('a', null), im('a', 'a1'), im('b', null)]), ['', 'c:a1', 'c:a1']);
  eq('② 무대: 컷 0개 → 층 하나, 앞 메시지의 인물', st([]), [{ bg: 'S', place: '숙소', chars: [{ name: 'old', pos: 'c' }] }]);
  eq('② 무대: 배경 컷만 있으면 앞 인물이 이어진다', chars([{ kind: 'start' }, { kind: 'move' }], { prevChars: ['p', 'q'] }), ['l:p r:q', 'l:p r:q']);
  eq('② 무대: 배경 컷 앞은 시작, 뒤는 끝', st([im('a', 'a1'), { kind: 'move' }, im('a', 'a2')]).map((l) => `${l.bg}/${l.place}`), ['S/숙소', 'E/부두', 'E/부두']);
  eq('② 무대: 배경 컷이 없으면 끝까지 시작 배경', st([im('a', 'a1'), im('a', 'a2')]).map((l) => l.bg), ['S', 'S']);
  eq('② 무대: 시작 상태가 없으면 전부 끝 배경', st([im('a', 'a1'), { kind: 'move' }], { startBg: null, startPlace: null }).map((l) => `${l.bg}/${l.place}`), ['E/부두', 'E/부두']);
  eq('② 무대: 시작 장소는 아는데 그림만 없으면 무늬 바탕 (끝 배경을 미리 안 보인다)', st([im('a', 'a1'), { kind: 'move' }], { startBg: null }).map((l) => l.bg), [null, 'E']);

  // 움직임 (v1.37.0) — 새로 선 사람은 등장(in), 있던 사람의 표정이 바뀌면 까딱(nod), 그대로면 가만히. 첫 화면은 움직이지 않는다
  const mvs = (cuts, o) => st(cuts, o).map((l) => l.chars.map((c) => c.mv || '-').join(' '));
  eq('② 움직임: 새 사람은 등장, 표정만 바뀌면 까딱, 그대로면 가만히', mvs([im('a', 'a1'), im('a', 'a2'), im('b', 'b1'), im('b', 'b1'), im('c', 'c1')]), ['-', 'nod', '- in', '- -', 'in -']);
  // 표정 효과 (v1.39.0) — act는 그 표정이 나온 층에서만. 다가오기 · 가라앉기는 그 그림이 떠 있는 동안 자세가 남는다(keep). 어두워지는 것은 그 사람의 차례에만
  const acts = (cuts) => st(cuts).map((l) => l.chars.map((c) => (c.act || '-') + (c.keep ? '=' : '')).join(' ') + (l.dim ? ' 어둠' : ''));
  const am = (who, name, act) => ({ ...im(who, name), act });
  eq('② 표정 효과: 튀기는 한 번, 자세는 남는다', acts([am('a', 'a1', 'pop'), im('b', 'b1'), am('a', 'a2', 'close'), im('b', 'b2'), im('a', 'a3')]), ['pop', '- -', 'close -', 'close= -', '- -']);
  eq('② 표정 효과: 가라앉기는 화면도 어두워지고, 남이 말하면 밝아진다', acts([am('a', 'a1', 'sink'), { kind: 'move' }, im('b', 'b1')]), ['sink 어둠', 'sink= 어둠', 'sink= -']);
  eq('② 표정 효과: 같은 그림이 또 나오면 다시 하지 않는다', [acts([am('a', 'a1', 'close'), am('a', 'a1', 'close')]), acts([am('a', 'a1', 'pop'), am('a', 'a1', 'pop'), am('a', 'a2', 'pop')])], [['close', 'close='], ['pop', '-', 'pop']]);
  eq('② 날씨: 이동 앞뒤로 다르게 (밖 → 실내)', st([im('a', 'a1'), { kind: 'move' }], { startSky: 'rain', endSky: '' }).map((l) => l.sky || '-'), ['rain', '-']);
  eq('② 무대 지시: 제 장면으로 바뀌고, 뒤의 이동은 다시 끝 상태로', st([{ kind: 'move', cue: 'x', scene: { bg: 'L', place: '호수', sky: 'snow' } }, { ...im('a', 'a1'), cue: 'y', scene: { bg: 'M', place: '산' } }, { kind: 'move' }]).map((l) => `${l.bg}/${l.place}/${l.sky || '-'}/${l.chars.map((c) => c.name)}`), ['L/호수/snow/', 'M/산/-/a1', 'E/부두/-/a1']);
  eq('② 날씨: 시작 상태가 없으면 끝 상태 것', st([im('a', 'a1')], { startBg: null, startPlace: null, startSky: '', endSky: 'snow' }).map((l) => l.sky), ['snow']);

  // 번호 고르기
  eq('② vnPick: 씨앗으로 고르고, 앞과 같으면 다음 칸', [vn.vnPick('x', ['x.1', 'x.2', 'x.3'], 4, null), vn.vnPick('x', ['x.1', 'x.2', 'x.3'], 4, 'x.2'), vn.vnPick('x', ['x.1', 'x.2', 'x.3'], 5, 'x.3')], ['x.2', 'x.3', 'x.1']);
  eq('② vnPick: 1장이면 그 장, 무리가 아니면 이름 그대로', [vn.vnPick('x', ['x.1'], 9, 'x.1'), vn.vnPick('x', undefined, 9, null)], ['x.1', 'x']);
  const seeds = [vn.seedOf(1, 0, 'x'), vn.seedOf(2, 0, 'x'), vn.seedOf(1, 1, 'x'), vn.seedOf(1, 0, 'y')];
  ck('② seedOf: N · 컷 · 이름이 다르면 다르고, 같으면 같다 (32비트 양수)', new Set(seeds).size === 4 && vn.seedOf(1, 0, 'x') === seeds[0] && seeds.every((s) => Number.isInteger(s) && s >= 0 && s < 2 ** 32), J(seeds));
  {
    const picks = new Map([['a1', ['a1.1', 'a1.2', 'a1.3']], ['S', ['S.1', 'S.2', 'S.3']]]);
    const ls = st([im('a', 'a1'), im('a', 'a1'), im('b', 'b1'), im('a', 'a1')], { picks });
    const a = ls.map((l) => l.chars[0].name);
    ck('② 번호: 같은 표정이 이어지면 다른 장', a[0] !== a[1] && a.every((x) => picks.get('a1').includes(x)), J(a));
    ck('② 번호: 남이 말하는 컷에선 내 그림이 안 바뀐다', a[1] === a[2] && a[2] !== a[3], J(a));
    ck('② 번호: 배경은 장소가 그대로면 한 장으로 간다', new Set(ls.map((l) => l.bg)).size === 1 && picks.get('S').includes(ls[0].bg), J(ls.map((l) => l.bg)));
    const same = st([im('a', 'a1'), { kind: 'move' }], { picks, startBg: null, startPlace: null, endBg: 'S' }).map((l) => l.bg);
    ck('② 번호: 배경 컷이어도 그림 이름이 같으면 장을 안 바꾼다', same[0] === same[1] && picks.get('S').includes(same[0]), J(same));
    eq('② 번호: 다시 그려도 같다', st([im('a', 'a1'), im('a', 'a1'), im('b', 'b1'), im('a', 'a1')], { picks }), ls);
  }
} else ck('② extractCuts가 있다', false, '작업 3 아직');

// ── ③ CSS · 틀 HTML · 조립 (작업 4) ──
if (vn && vn.renderVnMessage) {
  const cfg = vn.vnConfig({ vn: { on: true } });
  const css = vn.vnCss(cfg, 3);
  // 괄호를 세며 중첩을 본다 — 리수의 css-tools는 하나라도 못 읽으면 <style>을 통째로 버린다
  const nest = (s) => { let d = 0, max = 0, bad = false, head = '', stack = [];
    for (const c of s) {
      if (c === '{') { stack.push(head.trim()); head = ''; d++; max = Math.max(max, d); if (d > 1 && !/^@(supports|keyframes|media|container)/.test(stack[0])) bad = true; }
      else if (c === '}') { stack.pop(); d--; head = ''; if (d < 0) bad = true; } else if (c === ';') head = ''; else head += c;
    }
    return { d, max, bad }; };
  eq('③ CSS: 괄호 짝이 맞고 @supports · @keyframes · @media 말고는 중첩이 없다', nest(css), { d: 0, max: 2, bad: false });
  ck('③ CSS: 한 줄 · {자리} 없음 · 따옴표 안 괄호 없음', !css.includes('\n') && !/\{[a-z0-9_]*\}/i.test(css) && !/"[^"]*[{}][^"]*"/.test(css.replace(/"[^"{}]*"/g, '')) && !css.includes('</'), '');
  const scope = (s) => /\.sim-vn-frame\{timeline-scope:([^}]*)\}/.exec(s)[1];
  const other = vn.vnCss(vn.vnConfig({ vn: { on: true, stagePct: 40, layout: 'center' } }), 9);
  ck('③ CSS: timeline-scope 글자는 늘 같다 (대사창 + 글 끝 + 표식 60개)', scope(css) === scope(other) && scope(css) === ['--simvng', '--simvnz', ...Array.from({ length: 60 }, (_, i) => `--simvn${i}`)].join(','), scope(css).slice(0, 60));
  const layerRules = (s) => s.match(/\.sim-vn-l-\d+\{animation:[^}]*\}/g) || [];
  eq('③ CSS: 층 규칙은 컷마다 하나, 60에서 멈춘다. 컷이 하나면 없다', [layerRules(css).length, layerRules(vn.vnCss(cfg, 1)).length, layerRules(vn.vnCss(cfg, 99)).length], [3, 0, 60]);
  eq('③ CSS: 층 규칙 글자 — 첫 층은 다음 그림이 덮으면 쉬고, 나머지는 켜졌다가 쉰다. 맨 위에서는 첫 그림만', layerRules(css), [
    '.sim-vn-l-0{animation:simvn-gone linear forwards,simvn-top linear backwards;animation-timeline:--simvn1,--simvng;animation-range:cover 58% cover 58.1%,0px 20px}',
    '.sim-vn-l-1{animation:simvn-on linear forwards,simvn-gone linear forwards,simvn-head linear backwards;animation-timeline:--simvn1,--simvn2,--simvng;animation-range:cover 58% cover 58.1%,cover 58% cover 58.1%,0px 20px}',
    '.sim-vn-l-2{animation:simvn-on linear forwards,simvn-gone linear forwards,simvn-head linear backwards;animation-timeline:--simvn2,--simvn3,--simvng;animation-range:cover 58% cover 58.1%,cover 58% cover 58.1%,0px 20px}']);
  eq('③ CSS: 층 규칙은 번호만으로 정해진다 — 컷 수가 다른 메시지가 서로 안 덮게', layerRules(vn.vnCss(cfg, 60)).slice(0, 3), layerRules(css));
  ck('③ CSS: 컷 수가 달라도 나머지 글자는 같다 (메시지끼리 서로 안 덮는다)', (() => {
    const strip = (s) => s.replace(/\.sim-vn-l-\d+\{animation:[^}]*\}/g, '').replace(/\.sim-vn-s-\d+\{view[^}]*\}/g, '');
    return strip(vn.vnCss(cfg, 1)) === strip(vn.vnCss(cfg, 9)); })(), '');
  eq('③ CSS: 켜고 끄는 키프레임은 값만 바꾼다 (바뀌는 모양은 시간이 정한다)', css.match(/@keyframes simvn-(?:on|gone|head|top)\{.*?\}\}/g), [
    '@keyframes simvn-on{from,to{--simvn-on:1;--simvn-see:visible}}', '@keyframes simvn-gone{from,to{--simvn-see:hidden}}',
    '@keyframes simvn-head{from,to{--simvn-on:0;--simvn-see:hidden}}', '@keyframes simvn-top{from,to{--simvn-see:visible}}']);
  {
    const all = vn.vnCss(vn.vnConfig({ vn: { on: true, fx: { breathe: true, enter: true, drift: true, power: 2, sky: [{ fx: 'rain', when: '1' }] } } }), 3);
    ck('③ 움직임 CSS: 안 적은 봇에는 한 글자도 없다', !/simvn-(breathe|drift|rain|snow|heat)|sim-vn-(in|nod|sky)\b/.test(css), '');
    ck('③ 움직임 CSS: 괄호 짝 · 한 줄 · {자리} 없음', (() => { const n = nest(all); return n.d === 0 && !n.bad && !all.includes('\n') && !/\{[a-z0-9_]*\}/i.test(all); })(), '');
    ck('③ 움직임 CSS: 세기가 들어간다 (숨 1.2% · 배경 6% · 등장 8%의 두 배)', /simvn-breathe\{from\{scale:1 1\}to\{scale:1 1\.024\}\}/.test(all) && /simvn-drift\{from\{scale:1\}to\{scale:1\.12\}\}/.test(all) && /\* -16%/.test(all), '');
    {   // 폭우 · 눈보라 (v1.72.0)
      const only = (fx) => vn.vnCss(vn.vnConfig({ vn: { on: true, fx: { sky: [{ fx, when: '1' }] } } }), 3), st = only('storm'), bz = only('blizzard');
      ck('③ 폭우 · 눈보라: 쓰는 것만 싣는다', st.includes('.sim-vn-sky-storm') && !/sky-(rain|snow|blizzard)/.test(st) && bz.includes('.sim-vn-sky-blizzard') && !/sky-(rain|snow|storm)/.test(bz) && !all.includes('sky-storm'), '');
      // 번개는 눈부시지 않게 — 여덟 초에 한 번 안쪽, 한 번에 두 번까지만 번쩍이고 반 넘게 밝아지지 않는다(빛에 예민한 사람)
      const k = /@keyframes simvn-flash\{((?:[^{}]*\{[^}]*\})+)\}/.exec(st), sec = Number(/animation:simvn-flash ([\d.]+)s/.exec(st)?.[1]), op = k ? [...k[1].matchAll(/opacity:([\d.]+)/g)].map((m) => Number(m[1])) : [];
      const peaks = op.filter((x, i) => x > (op[i - 1] ?? 0) && x >= (op[i + 1] ?? 0)).length;
      ck('③ 폭우: 번개는 드물고 옅다', sec >= 8 && peaks > 0 && peaks <= 2 && Math.max(...op) <= 0.5, J([sec, op, peaks]));
    }
    ck('③ 움직임 CSS: 쓰는 날씨만 싣고, 매 프레임 다시 칠하는 background-position은 안 움직인다', all.includes('.sim-vn-sky-rain') && !all.includes('.sim-vn-sky-snow') && !/@keyframes simvn-rain\{[^@]*background/.test(all), '');
    ck('③ 움직임 CSS: 움직임을 줄인 기기에서는 다 멈춘다', /@media \(prefers-reduced-motion:reduce\)\{[^@]*\.sim-vn-ch[^@]*animation:none/.test(all), '');
    const mood = vn.vnCss(vn.vnConfig({ vn: { on: true, fx: { breathe: true, power: 0.5, mood: { pop: ['a'], close: ['b'] } } } }), 3);
    ck('③ 표정 효과 CSS: 쓰는 것만 · 세기 · 괄호', mood.includes('@keyframes simvn-pop') && !mood.includes('simvn-shake') && !mood.includes('sim-vn-dim') && /\* \.14/.test(mood.replace(/0\.14/g, '.14')) && nest(mood).d === 0 && !nest(mood).bad, mood.match(/@container[^}]*\}[^}]*\}/)?.[0]);
    const one = vn.vnCss(vn.vnConfig({ vn: { on: true, fx: { breathe: true } } }), 3);
    ck('③ 움직임 CSS: 켠 것만 싣는다', one.includes('simvn-breathe') && !one.includes('simvn-drift') && !/\.sim-vn-in\{/.test(one), '');
  }
  const no = /@supports not \(animation-timeline: --x\) \{((?:[^{}]*\{[^{}]*\})*)\}/.exec(css)?.[1] || '';
  ck('③ CSS: 못 쓰는 브라우저 — 무대를 감추고 글을 편다', /\.sim-vn-stage\{display:none\}/.test(no) && /\.sim-vn-screen\{[^}]*height:auto/.test(no) && /\.sim-vn-box\{[^}]*overflow:visible/.test(no), no);
  ck('③ CSS: 상태창 칸은 세로로 스크롤, 가로로 안 자른다 (금지 #16)', /\.sim-vn-frame\.sim-vn-full \.sim-status\{[^}]*overflow-y:auto[^}]*max-width:100%|\.sim-vn-frame\.sim-vn-full \.sim-status\{[^}]*max-width:100%[^}]*overflow-y:auto/.test(css), '');
  ck('③ CSS: 설정 값이 들어간다', /flex:0 0 40%/.test(other) && /width:28%/.test(css) && /--simvn-top:34%;--simvn-bot:15%/.test(css), '');

  // 조립
  const PACK = { id: 'azki', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['azki', 'mina'] }, { id: 'emo', values: ['smile', 'sad'] }] };
  const STATUS = '<div class="sim-status" id="simst-7"><b>체력</b> 80</div><style>.a{color:red}</style><style>.b{color:red}</style>';
  const ctx = (o = {}) => ({
    cfg, packs: [PACK], n: 7, assetSet: new Set(['azki.smile', 'azki.sad', 'mina.sad', 'bg.quarters', 'bg.dock.day']), picks: new Map(),
    startWords: { place: 'quarters', time: 'day', weather: '' }, endWords: { place: 'dock', time: 'day', weather: '' }, startPlace: '숙소', endPlace: '부두',
    moveAnchor: null, prevChars: ['mina.sad'], statusHtml: STATUS, statusTop: false, buttons: [{ label: '지도', icon: '🗺️' }, { label: '상점 <b>', icon: '' }], fsOk: true, fs: null, ...o,
  });
  const BODY = '<img="azki.smile">\n\n"안녕."\n\n부두에 닿았다.\n\n<img="azki.sad">\n\n끝.';
  const r = vn.renderVnMessage(BODY, ctx({ moveAnchor: '부두에 닿았다' }));
  const [open, ...tail] = r.html.split('\n\n');
  ck('③ HTML: 여는 부분은 한 블록 — <div>로 시작하고 빈 줄이 없다', open.startsWith('<div class="sim-vn-frame') && open.endsWith('<span class="sim-vn-top"></span>') && open.includes('<div class="sim-vn-box">'), open.slice(-80));
  eq('③ HTML: 본문 · 닫는 부분 · 상태창 · 단추 칸이 빈 줄로 떨어진 제 블록', [tail[1], tail.slice(-3)[0], tail.slice(-3)[1]], ['<div class="sim-vn-cut"><span class="sim-vn-m sim-vn-s-0"></span></div><div class="sim-vn-inline"><img="azki.smile"></div>', '</div></div>', STATUS]);
  ck('③ HTML: 단추 칸이 틀을 닫는다 (이름은 글자로)', /^<div class="sim-vn-btns">.*sim-hitvn-btn-0.*🗺️ 지도.*sim-hitvn-btn-1.*상점 &lt;b&gt;.*<\/div><\/div>$/.test(tail[tail.length - 1]), tail[tail.length - 1]);
  ck('③ HTML: <div>의 짝이 맞다', (r.html.match(/<div/g) || []).length === (r.html.match(/<\/div>/g) || []).length, '');
  const layersOf = (h) => [...h.matchAll(/<div class="(?:sim-vn-lon )?sim-vn-layer sim-vn-l-(\d+)(?: sim-vn-was)?"><div class="sim-vn-scene"><div class="sim-vn-bg" style="([^"]*)"><\/div>(.*?)<\/div><\/div>(?=<div class="(?:sim-vn-lon )?sim-vn-layer|<\/div><div class="sim-vn-menu)/g)].map((m) => [m[1], m[2], m[3]]);
  eq('③ 층: 배경 · 인물 · 장소 이름', layersOf(open), [
    ['0', 'background-image:url({{raw::bg.quarters}})', '<img class="sim-vn-ch sim-vn-ch-c" src="{{raw::azki.smile}}" alt=""><span class="sim-vn-place">숙소</span>'],
    ['1', 'background-image:url({{raw::bg.dock.day}})', '<img class="sim-vn-ch sim-vn-ch-c" src="{{raw::azki.smile}}" alt=""><span class="sim-vn-place">부두</span>'],
    ['2', 'background-image:url({{raw::bg.dock.day}})', '<img class="sim-vn-ch sim-vn-ch-c sim-vn-nod" src="{{raw::azki.sad}}" alt=""><span class="sim-vn-place">부두</span>']]);
  {
    const fxCfg = vn.vnConfig({ vn: { on: true, fx: { enter: true, sky: [{ fx: 'rain', when: '1' }] } } });
    const got = layersOf(vn.renderVnMessage(`${BODY.replace('azki.sad', 'mina.sad')}\n\n<img="azki.smile">`, ctx({ cfg: fxCfg, startSky: '', endSky: 'rain', moveAnchor: '부두에 닿았다' })).html).map((l) => l[2]);
    ck('③ 층: 날씨는 그 장소의 층에만, 인물 앞 · 장소 이름 뒤', !got[0].includes('sim-vn-sky') && got.slice(1).every((x) => /alt=""><div class="sim-vn-sky sim-vn-sky-rain"><\/div><span class="sim-vn-place">/.test(x)), J(got));
    const mo = vn.vnConfig({ vn: { on: true, fx: { mood: { sink: ['sad'], pop: ['smile'] } } } }), mh = (o) => vn.renderVnMessage(BODY, ctx({ cfg: mo, moveAnchor: '부두에 닿았다', ...o })).html, ml = (o) => layersOf(mh(o)).map((l) => l[2]);
    ck('③ 표정 효과: 이름의 표정 칸으로 고른다', / sim-vn-do-pop"/.test(ml()[0]) && !/sim-vn-do/.test(ml()[1]) && /sim-vn-do-sink"/.test(ml()[2]) && ml()[2].includes('<div class="sim-vn-dim"></div>'), J(ml()));
    eq('③ 표정 효과: 다시 그릴 때 이미 서 있던 층은 되풀이하지 않는다 — 막 온 글만 한 번', [mh(), mh({ fresh: true })].map((h) => /sim-vn-was/.test(h.slice(0, h.indexOf('<style')))), [true, false]);
    ck('③ 층: 새 사람은 등장 표시', /sim-vn-ch-r sim-vn-in"/.test(got[2]) && !/sim-vn-in/.test(got[0] + got[1]), J(got));
  }
  eq('③ lastChars: 마지막 층의 인물 이름', [r.lastChars, vn.renderVnMessage('글', ctx()).lastChars, vn.renderVnMessage('글', ctx({ prevChars: [] })).lastChars], [['azki.sad'], ['mina.sad'], []]);
  const cls = (o, body = BODY) => /^<div class="([^"]*)"/.exec(vn.renderVnMessage(body, ctx(o)).html)[1].split(' ');
  eq('③ 틀 클래스: 기본', cls({}), ['sim-vn-frame', 'sim-vn-n-7', 'sim-vn-multi', 'sim-vn-fsok']);
  eq('③ 틀 클래스: 컷 하나 · 권한 없음 · 상태창 없음 · 단추 없음 · 상태창 위', cls({ fsOk: false, statusHtml: '', buttons: [], statusTop: true }, '글'), ['sim-vn-frame', 'sim-vn-n-7', 'sim-vn-nost', 'sim-vn-nobt', 'sim-vn-stop', 'sim-vn-last']);
  ck('③ [⛶]는 sim-vn-fsok일 때만 보인다', /\.sim-vn-fs\{[^}]*display:none/.test(css) && /\.sim-vn-fsok \.sim-vn-fs\{display:/.test(css) && open.includes('sim-hitvn-fs'), '');
  const f = vn.renderVnMessage(BODY, ctx({ fs: { pin: { left: 10, top: 20.5, width: 800, height: 600 }, hidden: true, center: true } })).html;
  ck('③ 전체화면: 고정 스타일과 클래스', f.startsWith('<div class="sim-vn-frame sim-vn-n-7 sim-vn-multi sim-vn-fsok sim-vn-full sim-vn-hidebox sim-vn-center" style="position:fixed;left:10px;top:20.5px;width:800px;height:600px;z-index:40;margin:0;border-radius:0">'), f.slice(0, 260));
  ck('③ 고정이 없으면 틀에 style이 없다', /^<div class="[^"]*">/.test(r.html), '');
  const bare = vn.renderVnMessage(BODY, ctx({ assetSet: new Set(['azki.smile']), startPlace: '"><script>', startWords: { place: '', time: '', weather: '' } })).html;
  ck('③ 배경 그림이 없으면 무늬 바탕 · 장소 이름은 글자로', /sim-vn-l-0"><div class="sim-vn-scene"><div class="sim-vn-bg" style="background-image:linear-gradient\(/.test(bare) && !bare.includes('<script') && bare.includes('&lt;script&gt;'), '');
  ck('③ 그림 이름에서 위험한 글자를 뺀다', !/raw::[^}]*["<>()]/.test(vn.renderVnMessage('글', ctx({ prevChars: ['a"><b>(x)'] })).html), '');
  ck('③ 시작 상태가 없으면(null) 끝 상태 하나로', /sim-vn-l-0"><div class="sim-vn-scene"><div class="sim-vn-bg" style="background-image:url\(\{\{raw::bg\.dock\.day\}\}\)/.test(vn.renderVnMessage(BODY, ctx({ startWords: null, startPlace: null })).html), '');
  ck('③ 컷이 60을 넘으면 층은 60까지 (안 바뀌는 층이 위를 덮지 않게)', (vn.renderVnMessage(Array.from({ length: 65 }, (_, i) => `글${i} <img="azki.${i % 2 ? 'sad' : 'smile'}"> 끝`).join('\n\n'), ctx()).html.match(/class="sim-vn-layer/g) || []).length <= 60, '');
  ck('③ 안 닫힌 <div>가 있어도 틀의 짝이 맞다', (() => { const h = vn.renderVnMessage('<div class="phone">쓰다 만', ctx()).html; return (h.match(/<div/g) || []).length === (h.match(/<\/div>/g) || []).length; })(), '');
  ck('③ 윈도우 줄바꿈도 문단으로 읽는다', vn.renderVnMessage('부두에 닿았다.\r\n\r\n끝.', ctx({ moveAnchor: '부두에 닿았다' })).html.includes('sim-vn-s-1"></span></div>\n\n끝.'), '');
} else ck('③ renderVnMessage가 있다', false, '작업 4 아직');

// ── ④ 검증 배선 · 기능 지도 · 이름표 (작업 5) ──
const VAL = SC.require('validate');
const TPL = SC.require('templates').TEMPLATES;
const readJson = (p) => JSON.parse(fs.readFileSync(__P(p), 'utf8'));
/** 지도 + 시간 + 에셋 팩이 있는 VN 봇 (④~⑧이 같이 쓴다) */
const VNBOT = {
  simcore: '0.1', meta: { name: 'vn-test' },
  time: { start: '2026-05-20 15:00', advance: 'explicit', expose: ['hour', 'minute'] },
  vars: [
    { id: 'loc', label: '위치', type: 'enum', init: '숙소', enum: ['숙소', '부두'] },
    { id: 'weather', label: '날씨', type: 'enum', init: '맑음', enum: ['맑음', '비'] },
    { id: 'hp', label: '체력', type: 'int', init: 80, min: 0, max: 100 },
  ],
  updater: { mode: 'aux', allow: [{ id: 'loc' }, { id: 'weather' }, { id: 'hp', maxDelta: 10 }] },
  map: { locVar: 'loc', places: [{ name: '숙소', x: 20, y: 20 }, { name: '부두', x: 70, y: 70 }] },
  assets: { by: 'main', packs: [{ id: 'azki', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['azki', 'mina'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  statusUI: { mode: 'template', template: '<div>체력 {hp}</div>' },
  vn: { on: true, bg: { places: { 숙소: 'quarters', 부두: 'dock' }, times: [{ word: 'day', when: 'hour >= 7 and hour < 18' }, { word: 'night', when: '1' }], weatherVar: 'weather', weather: { 맑음: 'clear', 비: 'rain' } } },
};
const cloneJ = (o) => JSON.parse(JSON.stringify(o));
{
  const vnIssues = (s) => { const r = VAL.validateSchema(s); return [...r.errors.map((e) => 'E ' + e.path), ...r.warnings.map((w) => 'W ' + w.path)].filter((x) => x.includes('$.vn')); };
  const all = VAL.validateSchema(VNBOT);
  eq('④ VN 봇: 오류 0 · VN 경고 0', [all.errors, vnIssues(VNBOT)], [[], []]);
  const mut = (fn) => { const s = cloneJ(VNBOT); fn(s); return vnIssues(s); };
  eq('④ 오류 경로: 숫자 범위', mut((s) => { s.vn.stagePct = 5; }), ['E $.vn.stagePct']);
  eq('④ 오류 경로: 시간대 식 · 없는 날씨 변수', mut((s) => { s.vn.bg.times[0].when = 'nope > 1'; s.vn.bg.weatherVar = 'x'; }), ['E $.vn.bg.times[0].when', 'E $.vn.bg.weatherVar']);
  eq('④ 경고: 지도에 없는 장소', mut((s) => { s.vn.bg.places.달 = 'moon'; }), ['W $.vn.bg.places.달']);
  eq('④ 지도의 구역 · 다른 장의 장소도 안다', mut((s) => { s.map.zones = [{ label: '항구 구역', x: 1, y: 1, w: 9, h: 9 }]; s.map.sheets = [{ id: 'b1', label: '지하', places: [{ name: '창고', x: 5, y: 5 }] }]; s.vn.bg.places['항구 구역'] = 'port'; s.vn.bg.places.창고 = 'cellar'; }), []);
  eq('④ 경고: hour를 노출하지 않음', mut((s) => { s.time.expose = ['minute']; delete s.vn.bg.times; }), ['W $.vn.bg.pattern']);
  eq('④ 시각을 안 읽는 낱말뿐이면 경고 없음 (v1.56.0 — 낮 그림만 있는 봇)', mut((s) => { s.time.expose = ['minute']; s.vn.bg.times = [{ word: 'day', when: '1' }]; }), []);
  eq('④ 경고: 에셋 팩 없음', mut((s) => { delete s.assets; }), ['W $.vn']);
  eq('④ activeSections: 켰을 때만', [VAL.activeSections({ vn: { on: true } }), VAL.activeSections({ vn: { on: false } }), VAL.activeSections({})], [['VN 무대'], [], []]);
  eq('④ 변수 없이 VN만 있는 봇도 통과', VAL.validateSchema({ simcore: '0.1', meta: { name: 'x' }, vars: [], vn: { on: true, bg: { pattern: 'bg.room' } } }).errors, []);
  const noisy = Object.entries(TPL).filter(([, t]) => vnIssues(t.schema).length).map(([k]) => k);
  ck('④ 내장 템플릿 16종: VN 관련 오류 · 경고 없음', Object.keys(TPL).length === 16 && !noisy.length, noisy.join(', '));
  for (const f of ['../베리디아/베리디아-번들.json', '../얼헌 개조용/배포용/simcore-bundle-얼터헌터.json']) {
    const e = readJson(f).lorebook.map((l) => { try { const o = JSON.parse(l.content); return o && o.simcore ? o : null; } catch (x) { return null; } }).find(Boolean);
    ck(`④ 리포 봇: VN 관련 오류 · 경고 없음 (${f.split('/').pop()})`, !!e && !vnIssues(e).length, e ? J(vnIssues(e)) : '스키마를 못 찾음');
  }
  eq('④ 패치 힌트', SC.require('patch').UNSUPPORTED_HINT.vn, '[에셋 관리자]');
  ck('④ 번들 이름표', src.includes("['vn', 'VN 무대']"), '');
  ck('④ 조각 내보내기: VN 배경 그림 안내', src.includes('🖼 VN 무대 배경 그림') && /built\.data\.schema\.vn/.test(src), '');
  const blankSrc = src.slice(src.indexOf('function schemaIsBlank(s) {')); const body = blankSrc.slice(0, blankSrc.indexOf('\n}\n') + 2);
  const blank = (0, eval)(`(${body})`);
  eq('④ schemaIsBlank: VN만 있어도 빈 봇이 아니다', [blank({ vn: { on: true } }), blank({}), blank({ vn: { on: false } })], [false, true, true]);
  ck("④ 편집기 이름표: $.vn → '에셋 팩' 층", src.includes("['vn', 'assets']") && src.includes("tab === 'assets' ? '에셋 팩'"), '');
}

// ── ⑤ 엔진 — move_at (작업 6) ──
{
  const E = SC.require('engine');
  const LINE = 'also include "move_at"';
  const pr = (s) => E.buildAuxPrompt(s, E.initState(s), '서사.', '유저 글', null);
  const mut = (fn) => { const s = cloneJ(VNBOT); fn(s); return s; };
  ck('⑤ 보조 지시: VN + 장소 변수 + {place}면 한 줄', pr(VNBOT).split(LINE).length === 2 && pr(VNBOT).includes('(you change "loc")') && pr(VNBOT).includes('copied EXACTLY from the paragraph where the new place begins'), pr(VNBOT).slice(-500));
  ck('⑤ 보조 지시: 지도 없이 placeVar로도', pr(mut((s) => { delete s.map; s.vn.bg.placeVar = 'loc'; })).includes(LINE), '');
  for (const [n, fn] of [['VN 끔', (s) => { s.vn.on = false; }], ['VN 없음', (s) => { delete s.vn; }], ['장소 변수 없음', (s) => { delete s.map; }], ['{place}가 없는 이름 꼴', (s) => { s.vn.bg.pattern = 'bg.{time}'; }]]) {
    ck(`⑤ 보조 지시: ${n} → 없음`, !pr(mut(fn)).includes('move_at'), '');
  }
  ck('⑤ 보조 지시: 보조가 못 바꾸는 장소면 없음', !pr(mut((s) => { s.updater.allow = s.updater.allow.filter((a) => a.id !== 'loc'); })).includes('move_at'), '');
  ck('⑤ 보조 지시: 루아 브리지 굽기에는 없다', !E.buildAuxPrompt(VNBOT, E.initState(VNBOT), '서사', '', null, { allowAll: true }).includes('move_at'), '');
  eq('⑤ 끈 봇의 프롬프트 = 절이 없는 봇의 프롬프트', pr(mut((s) => { s.vn.on = false; })), pr(mut((s) => { delete s.vn; })));
  ck('⑤ 내장 템플릿 16종: 보조 지시에 없다', Object.values(TPL).every((t) => !E.buildAuxPrompt(t.schema, E.initState(t.schema), '서사.', '', null).includes('move_at')), '');

  const pa = (v) => E.parseAuxResponse(JSON.stringify({ changes: {}, move_at: v })).moveAt;
  eq('⑤ 읽기: 앞뒤 공백을 뗀다', pa('  사무실 문을 열자  '), '사무실 문을 열자');
  eq('⑤ 읽기: 숫자 · 빈 글 · null → null', [pa(3), pa('  '), pa(null)], [null, null, null]);
  eq('⑤ 읽기: 80자에서 자른다', pa('가'.repeat(81)).length, 80);
  eq('⑤ 읽기: move_at만 온 응답도 알아듣는다', E.parseAuxResponse('{"move_at":"부두에 닿았다"}')?.moveAt, '부두에 닿았다');
  eq('⑤ 읽기: changes 안의 것은 건드리지 않는다 (그 이름의 변수가 있는 봇)', E.parseAuxResponse('{"changes":{"move_at":3,"hp":1}}').changes, { move_at: 3, hp: 1 });

  const out = (s, changes, moveAt) => E.outputPhase(s, E.initState(s), changes, {}, { rng: () => 0.5, moveAt }).state;
  eq('⑤ 정산: 장소가 바뀌고 인용이 있으면 적는다', out(VNBOT, { loc: '부두' }, '부두에 닿았다').meta.vnMove, { anchor: '부두에 닿았다' });
  eq('⑤ 정산: changes 안에 넣어 온 인용도 받는다 (VN 봇만)', out(VNBOT, { loc: '부두', move_at: ' 부두에 닿았다 ' }, null).meta.vnMove, { anchor: '부두에 닿았다' });
  eq('⑤ 정산: 장소가 그대로거나 인용이 없으면 null', [out(VNBOT, { hp: -1 }, '부두에 닿았다').meta.vnMove, out(VNBOT, { loc: '부두' }, null).meta.vnMove, out(VNBOT, { loc: '숙소' }, 'x').meta.vnMove], [null, null, null]);
  ck('⑤ 정산: 끈 봇에는 자리도 안 생긴다', !('vnMove' in out(mut((s) => { s.vn.on = false; }), { loc: '부두' }, '부두에 닿았다').meta), '');
  {
    const next = E.outputPhase(VNBOT, out(VNBOT, { loc: '부두' }, '부두에 닿았다'), {}, {}, { rng: () => 0.5 }).state;
    eq('⑤ 정산: 다음 턴에 지난 인용이 남지 않는다', next.meta.vnMove, null);
  }
  ck('⑤ session이 넘긴다', /moveAt: parsed\.moveAt \?\? null/.test(src), '');
}

// ── ⑤-2 지연 보조 응답의 move_at (작업 7) ──
{
  const E = SC.require('engine');
  const st = E.outputPhase(VNBOT, E.initState(VNBOT), {}, {}, { rng: () => 0.5 }).state;
  const late = (ch, moveAt) => E.applyChangesToState(VNBOT, st, ch, {}, null, null, null, null, { moveAt }).state.meta.vnMove;
  eq('⑤ 지연 응답: 장소가 바뀌면 인용을 적고, 아니면 그대로', [late({ loc: '부두' }, '부두에 닿았다'), late({ hp: -1 }, '부두에 닿았다')], [{ anchor: '부두에 닿았다' }, null]);
  ck('⑤ 어댑터 지연 경로가 넘긴다', /dayPassed: parsed\.dayPassed, moveAt: parsed\.moveAt, sceneStart: parsed\.sceneStart \}/.test(src), '');
}

// ── ⑥ 어댑터 — VN 표시 (작업 7) · ⑦ 전체화면 (작업 8) ──
const cutSrc = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); return i >= 0 && j > i ? src.slice(i, j) : ''; };
const SHOW_SRC = cutSrc('// ── VN 표시 ──', '// ── VN 표시 끝 ──');
const FULL_SRC = cutSrc('// ── VN 전체화면 ──', '// ── VN 전체화면 끝 ──');
const ASYNC = [];
const later = (name, fn) => ASYNC.push(Promise.resolve().then(fn).catch((e) => ck(name + ' — 오류', false, e.stack || String(e))));
ck('⑥ VN 표시 구간이 번들에 있다', !!SHOW_SRC, ''); ck('⑦ VN 전체화면 구간이 번들에 있다', !!FULL_SRC, '');

/** 두 구간을 가짜 바깥과 함께 세운다 — 구간이 부르는 바깥 이름은 여기 적은 것뿐이어야 한다(금지 #8) */
function rig(o = {}) {
  const E = SC.require('engine');
  const w = {
    schema: cloneJ(VNBOT), histStates: new Map(), lastOutIndex: 5, hitState: 'on', hitDoc: null, currentChaId: 'c1', turnBusy: false, loads: [], opened: [], store: {}, kv: {}, assetReads: 0, utils: [],
    names: ['azki.smile', 'azki.sad', 'mina.sad', 'bg.quarters.day.clear', 'bg.dock.day.clear'], specs: [{ key: 'map', kind: 'map', tab: null, label: '지도', icon: '🗺️' }, { key: 'shop_a', kind: 'shop', tab: 'a', label: '상점', icon: '🛒' }], ...o,
  };
  w.state = (vars = {}, meta = {}) => { const s = E.initState(w.schema); Object.assign(s.vars, vars); Object.assign(s.meta, meta); return s; };
  w.session = { current: w.state(), store: { load: async (ph, i) => { w.loads.push(ph + ':' + i); const v = w.store[ph + ':' + i]; return v ? cloneJ(v) : null; } } };
  w.env = {
    achBorn: null, engine: E, mapMod: SC.require('map'), vnMod: vn, assetsMod: SC.require('assets'), modulePackState: { moduleAssetNames: [] },
    schemaForState: () => w.oldSchema || w.schema, histFetch: async () => {}, utilButtonSpecs: () => w.specs,
    getAssetSources: async () => { w.assetReads++; return { sources: w.names.length ? [{ label: '캐릭터', names: w.names }] : [] }; },
    collectAssetNames: null, MARKER_RE: /⟦simcore:(\d+)⟧/g, stripMarkers: (t) => t.replace(/⟦simcore:\d+⟧/g, '').trimEnd(),
    syncUtilButtons: async () => { w.utils.push(!!w.api.fs()?.up); },
    openGamePanel: async (k, t) => { w.opened.push([k, t]); }, console: { log: (...a) => { w.log = (w.log || '') + a.join(' ') + '\n'; } },
    Risuai: { pluginStorage: { getItem: async (k) => w.kv[k] ?? null, setItem: async (k, v) => { w.kv[k] = v; } } },
    safeCall: async (ob, m, p) => (typeof ob[m] === 'function' ? ob[m]() : ob[p]),
  };
  const live = ['schema', 'session', 'histStates', 'lastOutIndex', 'hitState', 'hitDoc', 'currentChaId', 'turnBusy'];   // 어댑터에서 let인 것 — 늘 지금 값을 읽는다
  const scope = new Proxy({}, { has: (t, k) => k !== 'vnFs' && k !== 'vnCache' && (live.includes(k) || k in w.env), get: (t, k) => (live.includes(k) ? w[k] : w.env[k]) });
  w.api = new Function('scope', `with (scope) { let vnFs = null; let vnCache = null; ${SHOW_SRC}\n${FULL_SRC}
    return { vnFree, vnRender, vnFsOn, vnFsOff, vnSync, vnOnHit, vnRevealFs, vnStateText, vnHitRoot, vnForgetStart, ageAssets: () => { vnMem().assetsAt = 0; }, fs: () => vnFs, setFs: (v) => { vnFs = v; } }; }`)(scope);
  w.draw = (text, n) => w.api.vnRender(`${text}\n\n⟦simcore:${n}⟧`, (i) => `<div class="sim-status" id="simst-${i}">상태${i}</div>`);
  return w;
}
const bgsOf = (html) => [...html.matchAll(/class="sim-vn-bg" style="background-image:([^"]*)"/g)].map((m) => /raw::([^}]*)/.exec(m[1])?.[1] ?? '무늬');
const T2 = (n) => `<img="azki.${n}">`;

if (SHOW_SRC && FULL_SRC) {
  later('⑥ 왕복 동선', async () => {
    const w = rig(), E = SC.require('engine'), s = w.schema, st = w.state();
    const text = '숙소에서 준비했다.\n\n부두에 내려 화물을 받았다.\n\n숙소로 돌아와 짐을 풀었다.';
    const moves = [{ place: '부두', anchor: '부두에 내려 화물을 받았다' }, { place: '숙소', anchor: '숙소로 돌아와 짐을 풀었다' }];
    const raw = J({ changes: {}, scene_moves: moves }), parsed = E.parseAuxResponse(raw);
    const run = (q, p, x = st) => E.outputPhase(q, x, p.changes, {}, { rng: () => 0.5, sceneMoves: p.sceneMoves, moveAt: p.moveAt }).state;
    ck('왕복도 같은 보조 호출에 묻는다', E.buildAuxPrompt(s, st, text).includes('scene_moves'));
    eq('왕복 경로 읽기', parsed.sceneMoves, moves);
    const after = run(s, parsed);
    eq('왕복은 상태 그대로, 이동은 보존', [after.vars.loc, after.meta.vnMove?.moves], ['숙소', moves]);
    const late = E.applyChangesToState(s, run(s, { changes: {} }), {}, {}, text, null, null, null, { sceneMoves: moves }).state;
    eq('지연 응답도 왕복 보존', late.meta.vnMove?.moves, moves);
    eq('다음 응답에는 지난 동선이 없다', run(s, { changes: {} }, after).meta.vnMove, null);
    w.store['send:4'] = st;
    w.session.current = after;
    const q = 'bg.quarters.day.clear', d = 'bg.dock.day.clear';
    eq('왕복 동선은 숙소 → 부두 → 숙소', bgsOf(await w.draw(text, 5)), [q, d, q]);
    eq('하루 마감처럼 한 줄에 압축한 왕복도 저장된 동선으로 표시', bgsOf(await w.draw(text.replace(/\n+/g, ' '), 5)), [q, d, q]);
    eq('인용이 사라진 글은 엉뚱한 장소에서 끝나지 않는다', bgsOf(await w.draw(text.replace('숙소로 돌아와 짐을 풀었다', '끝.'), 5)), [q]);
    eq('직접 쓴 무대 지시 우선', bgsOf(await w.draw('⟦무대: 부두⟧\n' + text, 5)), [d]);
    eq('생성 중인 새 답에 지난 경로를 붙이지 않는다', bgsOf(await w.draw(text, 7)), [q]);
    const locked = cloneJ(s); locked.updater.allow[0].values = { 부두: 'false' };
    eq('닫힌 장소는 배경으로도 안 보인다', run(locked, parsed).meta.vnMove, null);
    locked.updater.allow[0] = { id: 'loc', when: 'false' };
    eq('잠긴 장소 변수는 동선도 닫힌다', run(locked, parsed).meta.vnMove, null);
    const bad = E.parseAuxResponse(J({ changes: {}, scene_moves: [{ place: 'hp=1', anchor: '부두에 내려' }, null, moves[1]] }));
    eq('장소에 변수 명령을 넣어도 무시', run(s, bad).meta.vnMove, null);
    eq('경로만으로 최종 장소를 덮지 않는다', run(s, { changes: {}, sceneMoves: moves.slice(0, 1) }).vars.loc, '숙소');
  });
  later('⑥ 단추가 먼저 옮긴 응답', async () => {
    const E = SC.require('engine'), w = rig();
    w.schema.vars[0].enum.push('부엌');
    w.schema.map.places.push({ name: '부엌', x: 10, y: 50 });
    w.schema.vn.bg.places.부엌 = 'kitchen';
    w.names.push('bg.kitchen.day.clear');
    w.store['pre:4'] = w.state();
    const sent = w.store['send:4'] = w.state({ loc: '부두' });
    const text = '숙소 문을 나섰다.\n\n부엌으로 가 아침을 먹었다.\n\n부두에 도착해 짐을 실었다.';
    const moves = [{ place: '부엌', anchor: '부엌으로 가 아침을 먹었다' }, { place: '부두', anchor: '부두에 도착해 짐을 실었다' }];
    const after = (changes, opts) => E.outputPhase(w.schema, sent, changes, {}, { rng: () => 0.5, ...opts }).state;
    w.session.current = after({}, { sceneMoves: moves });
    const q = 'bg.quarters.day.clear', d = 'bg.dock.day.clear', k = 'bg.kitchen.day.clear';
    eq('단추로 출발한 턴도 서사에 남은 출발지부터 표시', bgsOf(await w.draw(text, 5)), [q, k, d]);
    eq('첫 서술이 새 장소를 가리키면 거기서 시작한다', bgsOf(await w.draw(text.replace('숙소 문을 나섰다.', '부두에 바람이 불었다.'), 5)), [d, k, d]);
    eq('새 장소로 가는 길은 아직 거기가 아니다', bgsOf(await w.draw(text.replace('숙소 문을 나섰다.', '부두로 갈 채비를 했다.'), 5)), [q, k, d]);
    eq('동선을 changes 안에 넣은 보조도 받는다', after({ scene_moves: moves }).meta.vnMove?.moves, moves);
    const final = { place: '숙소', anchor: '숙소로 돌아가 쉬었다' };
    w.session.current = after({ loc: '숙소' }, { sceneMoves: [moves[0], final], moveAt: final.anchor });
    eq('편도 다중 이동은 단일 이동을 중복하지 않는다', bgsOf(await w.draw('부두에서 하역을 마쳤다.\n\n부엌으로 가 아침을 먹었다.\n\n숙소로 돌아가 쉬었다.', 5)), [d, k, q]);
    eq('중간 인용이 없으면 단일 이동으로 표시', bgsOf(await w.draw('하역을 마쳤다.\n\n숙소로 돌아가 쉬었다.\n\n잘 시간이다.', 5)), [d, q]);
    eq('역순 인용은 엉뚱한 곳을 열지 않는다', bgsOf(await w.draw('숙소로 돌아가 쉬었다.\n\n부엌으로 가 아침을 먹었다.', 5)), [d, q]);
  });
  later('⑥ 나들이 뒤 하루 마감의 첫 장면', async () => {
    const w = rig(), E = SC.require('engine');
    const place = '언덕 전망대';
    w.schema.vars[0].enum.push(place);
    w.schema.map.places.push({ name: place, x: 70, y: 20 });
    w.schema.vn.bg.places[place] = 'overlook';
    const hill = 'bg.overlook.day.rain', home = 'bg.quarters.day.clear', dock = 'bg.dock.day.clear';
    w.names.push(hill);
    w.store['pre:4'] = w.state({ loc: place, weather: '비' });
    const sent = w.store['send:4'] = w.state({ loc: '숙소' });
    const moves = [{ place: '부두', anchor: '부두에 차를 세웠다' }, { place: '숙소', anchor: '숙소로 돌아왔다' }];
    w.session.current = E.outputPhase(w.schema, sent, {}, {}, { rng: () => 0.5, sceneMoves: moves }).state;
    const draw = async (lead) => bgsOf(await w.draw(lead + '\n\n부두에 차를 세웠다.\n\n숙소로 돌아왔다.', 5));
    const away = [hill, dock, home], here = [home, dock, home];
    eq('하루 마감 전 언덕의 하늘로 시작해 첫 도착부터 기존 동선', await draw('난간 너머 언덕 아래 마을이 보였다.'), away);
    eq('전망대라는 뒷말만 있어도 직전 장소에서 출발', await draw('“이제 갈까?”\n\n전망대에서 내려왔다.'), away);
    eq('제 이름으로 시작해도 종전과 같다', await draw('언덕 전망대에 바람이 불었다.'), away);
    eq('어느 곳도 가리키지 않으면 직전 장소에서 출발', await draw('두 사람은 황톳길로 천천히 걸음을 옮겼다.'), away);
    eq('새 장소는 갈 곳으로만 나온다', await draw('숙소로 돌아갈 시간이었다.'), away);
    eq('이미 숙소에 있는 도입은 유지', await draw('숙소에서 언덕 아래 경치를 떠올렸다.'), here);
    eq('첫 배경을 고를 때 전송과 정산 장소를 바꾸지 않는다', [sent.vars.loc, w.session.current.vars.loc], ['숙소', '숙소']);
  });
  later('⑥ 시작 장소와 하루 넘김 (v1.76.3)', async () => {
    const E = SC.require('engine'), KEY = 'time_epoch', bg = (p, t, w) => `bg.${p}.${t}.${w}`;
    const make = () => {
      const w = rig(), s = w.schema;
      for (const [n, k] of [['부엌', 'kitchen'], ['마을 중심가', 'town']]) { s.vars[0].enum.push(n); s.map.places.push({ name: n, x: 10, y: 50 }); s.vn.bg.places[n] = k; }
      s.actions = [
        { id: 'sleep', label: '하루 마감', effects: [{ set: 'loc', expr: '"숙소"' }, { set: 'weather', expr: '"비"' }, { set: 'skip_min', expr: '(24 - hour) * 60 - minute + 420' }] },
        { id: 'work', label: '같이 일하기', effects: [{ set: 'loc', expr: '"부두"' }, { set: 'skip_min', expr: '60' }] },
      ];
      s.vars.push({ id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 9999 });
      w.names = ['quarters', 'dock', 'kitchen', 'town'].flatMap((p) => ['day', 'night'].flatMap((t) => ['clear', 'rain'].map((x) => bg(p, t, x))));
      w.press = (act, vars = {}) => { const pre = w.state(vars); if (act) pre.meta.armed = { [act]: true }; w.store['pre:4'] = pre; w.store['send:4'] = E.sendPhase(s, pre, { rng: () => 0.5 }).state; return w.store['send:4']; };
      w.answer = (o = {}, ch = {}) => (w.session.current = E.outputPhase(s, w.store['send:4'], ch, {}, { rng: () => 0.5, ...o }).state);
      return w;
    };
    const w = make(), s = w.schema, V = { loc: '마을 중심가' };
    // 엔진 — 단추 누르기 전을 적어 둔다
    const sent = w.press('sleep', V);
    eq('단추가 장소와 날을 옮기면 그 앞을 적어 둔다', sent.meta.vnFrom, { place: '마을 중심가', slept: w.store['pre:4'].vars[KEY] });
    eq('한 시간 일한 것은 하루를 넘긴 것이 아니다', make().press('work', V).meta.vnFrom, { place: '마을 중심가' });
    eq('아무 단추도 안 누른 턴 · 끈 봇에는 안 생긴다', ['vnFrom' in make().press(null, V).meta, (() => { const q = make(); q.schema.vn.on = false; return 'vnFrom' in q.press('sleep', V).meta; })()], [false, false]);
    const ask = (st) => E.buildAuxPrompt(s, st, '서사.', '유저 글', null), plain = ask(w.state(V));
    ck('그 턴에만 시작 장소를 묻는다', ask(sent).includes('"scene_start"') && ask(sent).includes('마을 중심가 → 숙소') && !plain.includes('scene_start'), ask(sent).slice(-900));
    ck('하루를 넘긴 턴에만 장면의 시각을 묻는다', ask(sent).includes('"time"') && !ask(make().press('work', V)).includes('"time"') && !plain.includes('"time"'), '');
    const moves = [{ place: '부엌', anchor: '부엌에서 저녁을 먹었다' }, { place: '숙소', anchor: '숙소로 돌아와 불을 껐다' }, { place: '부엌', anchor: '부엌으로 가 물을 끓였다' }, { place: '숙소', anchor: '숙소 문을 다시 열었다' }];
    const timed = moves.map((m, i) => ({ ...m, time: ['19:10', '23:00', '07:20', '07:40'][i] }));
    eq('읽기: scene_start', [E.parseAuxResponse(J({ changes: {}, scene_start: ' 부엌 ' })).sceneStart, E.parseAuxResponse(J({ changes: {}, scene_start: { place: '부엌' } })).sceneStart, E.parseAuxResponse(J({ changes: {}, scene_start: 3 })).sceneStart], ['부엌', '부엌', null]);
    eq('정산: 시작 장소와 시각을 동선에', w.answer({ sceneMoves: timed, sceneStart: '마을 중심가' }).meta.vnMove, { start: '마을 중심가', moves: timed });
    eq('정산: changes 안에 넣어 와도', w.answer({ sceneMoves: moves }, { scene_start: '부엌' }).meta.vnMove?.start, '부엌');
    eq('정산: 모르는 장소 · 안 물은 턴의 것은 버린다', [w.answer({ sceneMoves: moves, sceneStart: '달' }).meta.vnMove?.start ?? null, E.outputPhase(s, w.state(V), {}, {}, { rng: () => 0.5, sceneStart: '부엌' }).state.meta.vnMove], [null, null]);
    eq('정산: 첫 도착이 단추가 옮긴 곳이어도 남는다', w.answer({ sceneMoves: [moves[1]], sceneStart: '마을 중심가' }).meta.vnMove?.moves, [moves[1]]);
    eq('정산: 이상한 시각은 뺀다', w.answer({ sceneMoves: [{ ...moves[1], time: '밤' }] }).meta.vnMove?.moves, [moves[1]]);
    { const late = make(); late.press('sleep', V); const a = late.answer(); eq('지연 응답도 시작 장소를 남긴다', E.applyChangesToState(late.schema, a, {}, {}, null, null, null, null, { sceneMoves: moves, sceneStart: '마을 중심가' }).state.meta.vnMove, { start: '마을 중심가', moves }); }
    { const q = make(); q.schema.updater.allow[0].values = { '마을 중심가': 'false' }; q.press('sleep', V); eq('닫힌 곳이라도 방금 있던 곳이면 시작 장소로 받는다', q.answer({ sceneMoves: moves, sceneStart: '마을 중심가' }).meta.vnMove?.start, '마을 중심가'); }
    // 화면
    const day = '두 사람은 황톳길로 걸음을 옮겼다.\n\n부엌에서 저녁을 먹었다.\n\n숙소로 돌아와 불을 껐다.\n\n***\n\n이튿날 아침, 빗소리에 눈을 떴다.\n\n부엌으로 가 물을 끓였다.\n\n숙소 문을 다시 열었다.';
    const wet = [bg('quarters', 'day', 'rain'), bg('kitchen', 'day', 'rain'), bg('quarters', 'day', 'rain')], show = async (t, n = 5) => bgsOf(await w.draw(t, n));
    w.answer({ sceneMoves: timed, sceneStart: '마을 중심가' });
    eq('★ 잠들기 전은 전날의 시간과 날씨, 아침부터 오늘', await show(day), [bg('town', 'day', 'clear'), bg('kitchen', 'night', 'clear'), bg('quarters', 'night', 'clear'), ...wet]);
    w.answer({ sceneMoves: moves });
    eq('★ 보조가 시작과 시각을 안 적은 글 — 직전 장소에서 시작하고, 잠든 곳은 밤', await show(day), [bg('town', 'day', 'clear'), bg('kitchen', 'day', 'clear'), bg('quarters', 'night', 'clear'), ...wet]);
    w.answer({ sceneMoves: timed, sceneStart: '부엌' });
    eq('직전도 새 장소도 아닌 곳에서 시작', (await show(day.replace('두 사람은 황톳길로 걸음을 옮겼다.\n\n부엌에서 저녁을 먹었다.', '상을 치웠다.\n\n부엌에서 저녁을 먹었다.')))[0], bg('kitchen', 'day', 'clear'));
    w.answer({ sceneMoves: timed, sceneStart: '마을 중심가' });
    eq('구분선이 없으면 시각이 아침으로 돌아간 자리부터 오늘', await show(day.replace('***\n\n이튿날 아침, 빗소리에 눈을 떴다.\n\n', '')), [bg('town', 'day', 'clear'), bg('kitchen', 'night', 'clear'), bg('quarters', 'night', 'clear'), ...wet.slice(1)]);
    eq('구분선 없이 날짜로 시작하는 문단도 아침', await show(day.replace('***\n\n이튿날 아침', '2026년 5월 21일 목요일 아침')), [bg('town', 'day', 'clear'), bg('kitchen', 'night', 'clear'), bg('quarters', 'night', 'clear'), ...wet]);
    eq('낮의 구분선은 아침이 아니다', (await show(day.replace('부엌에서 저녁을', '***\n\n부엌에서 저녁을'))).length, 6);
    w.answer();
    eq('동선이 없어도 아침 구분선에서 오늘로', await show(day), [bg('town', 'day', 'clear'), bg('quarters', 'day', 'rain')]);
    eq('첫 줄부터 아침인 글은 처음부터 오늘', await show('이튿날 아침, 빗소리에 눈을 떴다.\n\n***\n\n한참 뒤였다.'), [bg('quarters', 'day', 'rain')]);
    eq('전날의 날짜로 시작하는 글은 이튿날 글이 아니다', await show('2026년 5월 20일 수요일 오전, 황톳길을 걸었다.\n\n***\n\n2026년 5월 21일 목요일 아침, 비가 왔다.'), [bg('town', 'day', 'clear'), bg('quarters', 'day', 'rain')]);
    eq('아침이 어디인지 모르면 종전대로', await show('황톳길을 걸었다.\n\n불을 껐다.'), [bg('quarters', 'day', 'rain')]);
    eq('직접 쓴 무대 지시가 있으면 끼어들지 않는다', (await show('⟦무대: 부두⟧\n' + day)).slice(0, 2), [bg('dock', 'day', 'rain')]);
    w.store['pre:6'] = w.store['pre:4']; w.store['send:6'] = w.store['send:4']; w.session.current = w.store['send:4']; w.turnBusy = true;
    eq('쓰는 중에도 직전 장소에서 시작하고, 아침이 오면 바뀐다', [await show('황톳길을 걸었다.', 7), await show('황톳길을 걸었다.\n\n***\n\n이튿날 아침, 비가 왔다.', 7)], [[bg('town', 'day', 'clear')], [bg('town', 'day', 'clear'), bg('quarters', 'day', 'rain')]]);
    w.turnBusy = false;
    { const q = make(); q.press('sleep', { loc: '숙소' }); q.answer(); eq('장소가 그대로여도 밤과 아침을 가른다', bgsOf(await q.draw('이불을 폈다.\n\n***\n\n이튿날 아침, 비가 왔다.', 5)), [bg('quarters', 'day', 'clear'), bg('quarters', 'day', 'rain')]); }
    { const q = make(); q.press('sleep', V); q.store['send:4'].meta.ffRan = { days: 2 }; delete q.store['send:4'].meta.vnFrom; q.answer({ sceneMoves: moves.slice(2) }); eq('⏩ 빨리 가기로 건너뛴 글은 도착한 아침부터', (await q.draw('빗소리에 눈을 떴다.\n\n부엌으로 가 물을 끓였다.\n\n숙소 문을 다시 열었다.', 5)) && bgsOf(await q.draw('빗소리에 눈을 떴다.\n\n부엌으로 가 물을 끓였다.\n\n숙소 문을 다시 열었다.', 5)), wet); }
    eq('화면만 바꾼다 — 상태의 장소와 날씨는 그대로', [w.session.current.vars.loc, w.session.current.vars.weather], ['숙소', '비']);
  });
  later('⑥ 마지막 메시지', async () => {
    const w = rig(); w.store['send:4'] = w.state();
    const h = await w.draw(T2('smile') + '\n\n안녕.', 5);
    ck('⑥ 마지막 메시지: 틀 · 상태창이 틀 안 · 마커는 없다', h && h.startsWith('<div class="sim-vn-frame sim-vn-n-5') && h.includes('상태5') && h.endsWith('</div></div>') && !h.includes('⟦'), String(h).slice(0, 200) + (w.log || ''));
    eq('⑥ 배경: 지도 장소 · 시각 · 날씨로 지은 이름', bgsOf(h), ['bg.quarters.day.clear']);
    ck('⑥ 이름표 = 지도의 지금 자리', h.includes('<span class="sim-vn-place">숙소</span>'), '');
    ck('⑥ 단추 칸 = 게임 패널 단추 목록', h.includes('🗺️ 지도') && h.includes('🛒 상점'), '');
    ck('⑥ 클릭 조작이 켜졌을 때만 [⛶]', h.includes('sim-vn-fsok"') || / sim-vn-fsok[ "]/.test(h.slice(0, 200)), h.slice(0, 120));
    w.hitState = 'denied';
    ck('⑥ 권한이 없으면 [⛶]가 안 보인다', !/ sim-vn-fsok[ "]/.test((await w.draw('글', 5)).slice(0, 200)), '');
  });
  later('⑥ 장소 이동', async () => {
    const w = rig(); w.store['send:4'] = w.state(); w.session.current = w.state({ loc: '부두' }, { vnMove: { anchor: '부두에 닿았다' } });
    const text = T2('smile') + '\n\n가자.\n\n부두에 닿았다.\n\n' + T2('sad') + '\n\n바람.';
    eq('⑥ 장소가 바뀐 자리부터 새 배경', bgsOf(await w.draw(text, 5)), ['bg.quarters.day.clear', 'bg.dock.day.clear', 'bg.dock.day.clear']);
    w.session.current.meta.vnMove = null;
    eq('⑥ 인용이 없으면 그 메시지는 시작 장소 그대로', bgsOf(await w.draw(text, 5)), ['bg.quarters.day.clear', 'bg.quarters.day.clear']);
    w.session.current.meta.vnMove = { anchor: '부두에 닿았다' }; w.store['send:6'] = w.state();
    eq('⑥ 아직 정산 전인 새 번호엔 지난 턴의 인용을 안 쓴다', bgsOf(await w.draw(text, 7)), ['bg.quarters.day.clear', 'bg.quarters.day.clear']);
  });
  later('⑥ 무대 지시', async () => {
    const schema = cloneJ(VNBOT); schema.vn.fx = { enter: true, sky: [{ fx: 'rain', when: 'weather == "비" and hp > 50' }], indoor: ['숙소'] };
    const w = rig({ schema }); w.names.push('bg.dock.day.rain', 'bg.dock.night.rain', 'bg.quarters.night.clear'); w.store['send:4'] = w.state(); const before = J(w.session.current);
    const h = String(await w.draw(T2('smile') + '\n\n하나.\n\n⟦무대: 부두 | 비⟧\n\n둘.\n\n⟦무대: 22:30⟧\n\n셋.\n\n⟦무대: hp=10⟧\n\n넷.\n\n⟦무대: 숙소 | 맑음 | 밤⟧\n\n다섯.', 5));
    eq('⑥ 무대 지시: 적은 것만 바뀌고 나머지는 앞 지시를 잇는다', bgsOf(h), ['bg.quarters.day.clear', 'bg.dock.day.rain', 'bg.dock.night.rain', 'bg.dock.night.rain', 'bg.quarters.night.clear']);
    eq('⑥ 무대 지시: 날씨 효과도 그 장면의 값으로', h.split('<div class="sim-vn-scene">').slice(1).map((x) => x.includes('sim-vn-sky-rain"')), [false, true, true, false, false]);
    ck('⑥ 무대 지시: 상태는 안 바뀌고 글에 남지 않는다', J(w.session.current) === before && !h.includes('⟦'), '');
  });
  ck('⑥ 무대 지시: 모델에게 보낼 때 뺀다', /m\.content = vnMod\.dropCues\(m\.content\);[^\n]*\n[^\n]*m\.content = stripMarkers\(m\.content\)/.test(src), '');
  later('⑥ 날씨 효과', async () => {
    const schema = cloneJ(VNBOT); schema.vn.fx = { enter: true, sky: [{ fx: 'rain', when: 'weather == "비"' }], indoor: ['숙소'] };
    const w = rig({ schema }); w.store['send:4'] = w.state({ weather: '비' }); w.session.current = w.state({ loc: '부두', weather: '비' }, { vnMove: { anchor: '부두에 닿았다' } });
    const h = await w.draw(T2('smile') + '\n\n가자.\n\n부두에 닿았다.\n\n' + T2('sad') + '\n\n바람.', 5);
    eq('⑥ 비 오는 날: 숙소 안에는 안 내리고, 부두로 나간 자리부터 내린다', String(h).split('<div class="sim-vn-scene">').slice(1).map((x) => x.includes('sim-vn-sky-rain"')), [false, true, true]);
  });
  later('⑥ 시작 상태', async () => {
    const w = rig(); w.store['pre:4'] = w.state(); w.session.current = w.state({ loc: '부두' });
    eq('⑥ send가 없으면 pre로', bgsOf(await w.draw('글', 5)), ['bg.quarters.day.clear']);
    const w1 = rig(); w1.store['out:3'] = w1.state(); w1.session.current = w1.state({ loc: '부두' });
    eq('⑥ pre도 없으면 앞 메시지의 끝 상태로 (메시지를 지워 시간선이 다시 선 채팅)', bgsOf(await w1.draw('글', 5)), ['bg.quarters.day.clear']);
    const w2 = rig(); w2.session.current = w2.state({ loc: '부두' });
    eq('⑥ 둘 다 없으면 끝 배경 하나', bgsOf(await w2.draw('글', 5)), ['bg.dock.day.clear']);
    await w2.draw('글', 5); await w2.draw('글자가 더 늘었다', 5);
    eq('⑥ 다시 그려도 저장소 · 에셋 목록을 다시 안 읽는다', [w2.loads.length, w2.assetReads], [3, 1]);
    w.store['send:4'] = w.state({ weather: '비' }); w.names.push('bg.quarters.day.rain'); w.api.vnForgetStart(4); w.api.ageAssets();
    await w.draw('글', 5); await new Promise((r) => setTimeout(r, 0));
    eq('⑥ 리롤로 시작 상태가 새로 저장되면 다시 읽고, 오래된 에셋 목록은 뒤에서 새로 읽는다', bgsOf(await w.draw('글', 5)), ['bg.quarters.day.rain']);
    const w3 = rig(); w3.env.getAssetSources = async () => { w3.histStates = new Map(); return { sources: [] }; };
    eq('⑥ 기다리는 사이 채팅이 바뀌면 안 그린다', await w3.draw('글', 5), null);
  });
  later('⑥ 지난 메시지', async () => {
    const w = rig(); w.histStates.set(3, w.state({ loc: '부두', weather: '비' })); w.names.push('bg.dock.day.rain', 'bg.pier');
    eq('⑥ 지난 메시지는 그때 상태로', bgsOf(await w.draw('글', 3)), ['bg.dock.day.rain']);
    w.oldSchema = cloneJ(VNBOT); w.oldSchema.vn.bg.places.부두 = 'pier';
    eq('⑥ 지난 메시지는 그때 판으로', bgsOf(await w.draw('글', 3)), ['bg.pier']);
  });
  later('⑥ 인물 잇기', async () => {
    const w = rig(); w.histStates.set(3, w.state());
    await w.draw(T2('sad') + '\n\n글', 3);
    ck('⑥ 컷이 없는 글은 앞 메시지의 마지막 인물을 잇는다', (await w.draw('생성 중인 글', 5)).includes('raw::azki.sad'), '');
    ck('⑥ 뒤 메시지의 인물은 안 끌어온다', !(await w.draw('글', 3)).includes('raw::azki'), '');
    w.histStates = new Map();
    ck('⑥ 채팅이 바뀌면(캐시가 새로 서면) 인물도 잊는다', !(await w.draw('글', 5)).includes('raw::azki'), '');
  });
  later('⑥ 단추로 떠난 턴 (v1.69.0)', async () => {   // 떠나기를 누르면 답을 쓰기 전에 장소가 바뀐다 — 글은 떠나는 장면부터 시작하곤 한다
    const w = rig(), sea = w.state({ loc: '부두' }), text = `문 앞.\n\n${T2('smile')}\n\n"다녀와."\n\n***\n\n부두에는 바람이 불었다.\n\n${T2('mina').replace('azki.mina', 'mina.sad')}\n\n"춥다."`;
    w.histStates.set(1, w.state({ loc: '부두' })); w.store['pre:4'] = w.state(); w.store['send:4'] = sea; w.session.current = sea;   // 메모리에는 더 옛날 글뿐이다(새로 고친 직후) — 저장된 '보내기 직전'을 본다
    const h = await w.draw(text, 5), who = String(h).split('<div class="sim-vn-scene">').slice(1).map((x) => (/raw::(azki|mina)\./.exec(x) || [])[1] || '-');
    eq('⑥ 배경은 구분선에서 바뀌고, 배웅한 사람은 거기서 내려간다', [bgsOf(h), who], [['bg.quarters.day.clear', 'bg.dock.day.clear', 'bg.dock.day.clear'], ['azki', '-', 'mina']]);
    w.histStates.set(3, w.state()); await w.draw(`${T2('smile')}\n\n글`, 3);
    ck('⑥ 쓰기 시작한 글에 앞 장소의 사람이 안 서 있다', !(await w.draw('쓰는 중', 5)).includes('raw::azki'), '');
    w.store['send:4'] = w.state(); w.session.current = w.state(); w.api.vnForgetStart(4);
    ck('⑥ 장소가 그대로면 앞 사람을 잇는다', (await w.draw('쓰는 중', 5)).includes('raw::azki'), '');
    await w.draw(`${T2('smile')}\n\n"잘 자."\n\n***\n\n아무도 없었다.`, 5); w.lastOutIndex = 7; w.histStates.set(5, w.state());
    ck('⑥ 다 내려간 글 다음에는 그 앞 글에서 데려오지도 않는다', !(await w.draw('쓰는 중', 7)).includes('raw::azki'), '');
  });
  later('⑥ 번호 그림', async () => {
    const w = rig({ names: ['azki.smile.1', 'azki.smile.2', 'azki.sad'] });
    ck('⑥ 번호 무리는 번호 붙은 이름으로', /raw::azki\.smile\.[12]\}/.test(await w.draw(T2('smile') + '\n\n글', 5)), '');
  });
  later('⑥ VN이 아닌 것', async () => {
    const w = rig(); const off = rig({ schema: { ...cloneJ(VNBOT), vn: undefined } });
    eq('⑥ VN 없는 봇 · 마커 없는 글 → null', [await off.draw('글', 5), await w.api.vnRender('마커 없는 글', () => '')], [null, null]);
    eq('⑥ VN 없는 봇은 저장소 · 에셋을 안 읽는다', [off.loads.length, off.assetReads], [0, 0]);
    const boom = rig(); boom.env.getAssetSources = async () => { throw new Error('막힘'); };
    ck('⑥ 에셋을 못 읽어도 그린다 (이름을 믿는다)', (await boom.draw(T2('smile') + '\n\n글', 5) || '').includes('raw::azki.smile'), boom.log || '');
    const nomap = cloneJ(VNBOT); delete nomap.map; nomap.vn.bg.placeVar = 'loc';
    eq('⑥ 지도 없는 봇: 장소 변수로', bgsOf(await rig({ schema: nomap }).draw('글', 5)), ['bg.quarters.day.clear']);
  });
  {
    const hook = src.slice(src.indexOf("addRisuScriptHandler('display'"));
    const at = (t) => hook.indexOf(t);
    ck('⑥ 훅: renderFor 뒤 · position 분기 앞에서 부른다', at('const renderFor') > 0 && at('await vnRender(content, renderFor, thin)') > at('const renderFor') && at("position === 'top'") > at('await vnRender(content, renderFor, thin)'), '');
    ck('⑥ syncUtilButtons가 utilButtonSpecs를 부른다', /const specs = vnHasButtons\(\) \? \[\] : utilButtonSpecs\(\);/.test(src), '');
    ck('⑥ 새 전송이 저장되면 시작 상태 캐시를 버린다', /vnForgetStart\(index\)/.test(src), '');
  }

  // ── ⑦ ──
  const D = SC.require('render').decodeHitClass;
  eq('⑦ 적중 클래스', ['x-risu-sim-vn-pb x-risu-sim-hit x-risu-sim-hitvn-btn-3', 'sim-hitvn-fs', 'x-risu-sim-hitvn-hide', 'sim-hit sim-hitvn-swap'].map(D),
    [{ kind: 'vn', op: 'btn', idx: 3 }, { kind: 'vn', op: 'fs' }, { kind: 'vn', op: 'hide' }, { kind: 'vn', op: 'swap' }]);

  /** 가짜 채팅 화면: 채팅 상자 370~2470 × 0~1300, 입력창 칸 1220~, 틀은 고정되면 스타일대로(+갇힘) 놓인다 */
  function screen(w, ns, opt = {}) {
    const d = { frames: [], panels: opt.panels || [], trap: opt.trap || { x: 0, y: 0 }, writes: 0 };
    const R4 = (l, t, wd, h) => ({ left: l, top: t, width: wd, height: h, right: l + wd, bottom: t + h });
    const arr = (xs) => ({ length: async () => xs.length, at: async (i) => xs[i] });
    const el = (cls, rect, kids = []) => ({ cls: new Set(cls.split(' ')), style: '', kids,
      getClassName: async function () { return [...this.cls].join(' '); }, addClass: async function (c) { d.writes++; this.cls.add(c); }, removeClass: async function (c) { d.writes++; this.cls.delete(c); },
      setStyleAttribute: async function (v) { d.writes++; this.style = v; }, getBoundingClientRect: async function () { return typeof rect === 'function' ? rect(this) : rect; },
      querySelector: async function (q) { return this.find(q)[0] ?? null; }, querySelectorAll: async function (q) { return arr(this.find(q)); }, getParent: async function () { return this.parent ?? null; },
      find(q) { const out = []; const hit = (e) => { const m = /class\*="([^"]+)"/.exec(q); return m ? [...e.cls].some((c) => c.includes(m[1])) : q === '[data-plugin-chat-panel]' ? !!e.panel : q.startsWith('.') ? e.cls.has(q.slice(1)) : false; };
        const go = (e) => { for (const k of e.kids) { if (hit(k)) out.push(k); go(k); } }; go(this); return out; } });
    d.add = (n) => { const f = el('x-risu-sim-vn-frame x-risu-sim-vn-n-' + n, (e) => {
      if (/display:none/.test(e.style)) return R4(0, 0, 0, 0);
      const m = /left:([-\d.]+)px;top:([-\d.]+)px;width:([\d.]+)px;height:([\d.]+)px/.exec(e.style);
      return m ? R4(+m[1] + d.trap.x, +m[2] + d.trap.y, +m[3], +m[4]) : R4(400, 100, 1000, 700); },
      [el('x-risu-sim-vn-stage', R4(370, 0, 2100, 1220)), el('x-risu-sim-status', R4(1900, 0, 570, 400)), el('x-risu-sim-vn-box', R4(1900, 400, 570, 600)), el('x-risu-sim-vn-btns', R4(1900, 1000, 570, 220))]); f.n = n; d.frames.push(f); chat.kids.push(f); return f; };
    const ta = el('text-input-area', R4(400, 1240, 900, 40)); const inBox = el('sticky', R4(370, 1220, 2100, 80), [ta]); ta.parent = inBox;
    const chat = el('default-chat-screen', R4(370, 0, 2100, 1300), [inBox]); inBox.parent = chat;
    d.setPanels = (tops) => { chat.kids = chat.kids.filter((k) => !k.panel); for (const t of tops) { const p = el('panel', R4(370, t, 2100, 60)); p.panel = true; chat.kids.push(p); } };
    d.setPanels(d.panels); d.chat = chat;
    const root = el('root', R4(0, 0, 2560, 1300), [chat]); w.hitDoc = root; ns.forEach(d.add); return d;
  }
  const pinOf = (f) => { const m = /left:([-\d.]+)px;top:([-\d.]+)px;width:([\d.]+)px;height:([\d.]+)px;z-index:(\d+)/.exec(f.style); return m ? m.slice(1).map(Number) : f.style; };
  const has = (f, c) => f.cls.has('x-risu-' + c) || f.cls.has(c);
  const clean = (d) => d.frames.every((f) => f.style === '' && !['sim-vn-full', 'sim-vn-hidebox', 'sim-vn-center'].some((c) => has(f, c)));

  later('⑦ 켜기', async () => {
    const w = rig(); const d = screen(w, [3, 5]);
    await w.api.vnSync();
    ck('⑦ 누르기 전엔 메인 화면에 아무것도 안 쓴다', d.writes === 0, String(d.writes));
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    eq('⑦ [⛶] → 가장 큰 번호의 틀을 입력창 위까지 고정', [pinOf(d.frames[1]), has(d.frames[1], 'sim-vn-full')], [[370, 0, 2100, 1220, 40], true]);
    ck('⑦ 지난 VN 메시지는 숨긴다', d.frames[0].style === 'display:none', d.frames[0].style);
    d.setPanels([1150]); await w.api.vnSync(); eq('⑦ 조작줄이 생기면 그 위까지', pinOf(d.frames[1])[3], 1150);
    d.setPanels([1150, 1080]); await w.api.vnSync(); eq('⑦ 패널이 둘이면 더 위', pinOf(d.frames[1])[3], 1080);
    d.setPanels([1500, -300]); await w.api.vnSync(); eq('⑦ 화면 밖 패널은 무시', pinOf(d.frames[1])[3], 1220);
    const f7 = d.add(7); await w.api.vnSync();
    eq('⑦ 새 메시지가 오면 옮겨 간다', [pinOf(f7), d.frames[1].style, has(f7, 'sim-vn-full')], [[370, 0, 2100, 1220, 40], 'display:none', true]);
    const html = await w.draw('글', 8);
    ck('⑦ 다시 그려지는 틀은 고정된 채로 나온다', /sim-vn-full/.test(html.slice(0, 200)) && html.includes('position:fixed;left:370px;top:0px;width:2100px;height:1220px;z-index:40'), html.slice(0, 260));
    ck('⑦ 지난 메시지는 고정 없이 나온다', !/sim-vn-full/.test((await w.draw('글', 3)).slice(0, 200)), '');
    ck('⑦ 진단 줄', /전체화면 켜짐\(7번 메시지/.test(w.api.vnStateText()), w.api.vnStateText());
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    ck('⑦ [▭] → 스타일 · 숨김 · 클래스가 하나도 안 남는다', clean(d) && w.api.fs() === null, d.frames.map((f) => f.style + '|' + [...f.cls]).join(' / '));
    const n = d.writes; await new Promise((r) => setTimeout(r, 450));
    ck('⑦ 끈 뒤 순찰이 멈춘다', d.writes === n, '');
  });
  later('⑦ 심코어 버튼 떼기', async () => {   // v1.35.1 — 리수 화면에 띄운 우리 버튼은 전체화면 동안 뗀다
    const w = rig(); const d = screen(w, [3, 5]);
    await w.api.vnSync(); eq('⑦ 전체화면이 아니면 버튼을 안 건드린다', w.utils, []);
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' }); eq('⑦ 틀이 서면 버튼을 맞춘다 (한 번)', w.utils, [true]);
    await w.api.vnSync(); await w.api.vnSync(); eq('⑦ 순찰마다 부르지 않는다', w.utils, [true]);
    const kids = d.chat.kids; d.chat.kids = kids.filter((k) => k.n == null);
    await w.api.vnSync(); eq('⑦ 틀이 잠깐 없는 것(다시 그리는 중)은 넘긴다', w.utils, [true]);
    for (let i = 0; i < 5; i++) await w.api.vnSync();
    eq('⑦ 틀이 사라진 채면(글을 지웠다) 버튼을 돌려준다', w.utils, [true, false]);
    d.chat.kids = kids; await w.api.vnSync(); eq('⑦ 틀이 다시 서면 또 뗀다', w.utils, [true, false, true]);
    const off = w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    eq('⑦ [▭] → 걷는 답을 기다리지 않고 바로 돌려준다', w.utils, [true, false, true, false]); await off;
    eq('⑦ 다 걷은 뒤에도 그대로', [w.utils.length, w.api.fs()], [4, null]);
  });
  later('⑦ 갇힘 보정', async () => {
    const w = rig(); const d = screen(w, [5], { trap: { x: 443, y: 0 } });
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    const r = await d.frames[0].getBoundingClientRect();
    eq('⑦ 조상에 갇혀 443px 밀리면 그만큼 메운다', [r.left, r.top, r.width], [370, 0, 2100]);
    ck('⑦ 다시 그려지는 틀에도 보정이 실린다', (await w.draw('글', 5)).includes('left:-73px'), '');
    const n = d.writes; await w.api.vnSync(); ck('⑦ 제자리면 다시 안 쓴다', d.writes === n, String(d.writes - n));
    await w.api.vnFsOff();
  });
  later('⑦ 손잡이 · 배치 · 단추', async () => {
    const w = rig(); const d = screen(w, [5]); await w.draw('글', 5);
    await w.api.vnOnHit({ kind: 'vn', op: 'hide' }); ck('⑦ 전체화면이 아니면 손잡이는 아무 일 없다', d.writes === 0, '');
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    await w.api.vnOnHit({ kind: 'vn', op: 'hide' }); ck('⑦ 손잡이 → 기둥 숨기기', has(d.frames[0], 'sim-vn-hidebox'), '');
    await w.api.vnOnHit({ kind: 'vn', op: 'hide' }); ck('⑦ 다시 → 꺼내기', !has(d.frames[0], 'sim-vn-hidebox'), '');
    await w.api.vnOnHit({ kind: 'vn', op: 'swap' }); eq('⑦ [⇄] → UI 2, 캐릭터별로 기억', [has(d.frames[0], 'sim-vn-center'), w.kv['sim:vn-layout:c1']], [true, 'center']);
    w.specs = [{ key: 'x', kind: 'x', tab: null, label: 'x', icon: '' }];   // 그린 뒤 목록이 바뀌어도 그려진 단추가 여는 것은 그대로
    await w.api.vnOnHit({ kind: 'vn', op: 'btn', idx: 1 }); eq('⑦ 단추 k → 그 게임 패널', w.opened, [['shop', 'a']]);
    await w.api.vnOnHit({ kind: 'vn', op: 'btn', idx: 9 }); eq('⑦ 없는 단추는 무시', w.opened.length, 1);
    await w.api.vnFsOff(); ck('⑦ 끄면 배치 클래스도 걷힌다', clean(d), '');
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' }); ck('⑦ 다시 켜면 고른 배치로', has(d.frames[0], 'sim-vn-center'), ''); await w.api.vnFsOff();
  });
  later('⑦ 클릭 자리', async () => {
    const w = rig(); const d = screen(w, [3, 5]);
    ck('⑦ 전체화면이 아니면 화면 전체에서 찾는다', await w.api.vnHitRoot(2000, 100) === w.hitDoc, '');
    await w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    const k = d.frames[1].kids; const roots = [];
    for (const [x, y] of [[2000, 100], [2000, 700], [2000, 1100], [800, 100], [800, 1280]]) roots.push(await w.api.vnHitRoot(x, y));
    ck('⑦ 전체화면: 상태창 칸 · 대사창(없음) · 단추 칸 · 무대 · 칸 밖(전체)', roots[0] === k[1] && roots[1] === null && roots[2] === k[3] && roots[3] === k[0] && roots[4] === w.hitDoc, roots.map((r) => (r ? [...r.cls].join('.') : r)).join(' / '));
    await w.api.vnFsOff();
  });
  {   // 문단 끝에 붙은 태그 (v1.50.1, 유저 실기 2026-12-24) — 바로 다음이 대사면 그 대사의 그림이다. 전엔 간격도 이름표도 빠졌다
    const PK = [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann'] }, { id: 'emo', values: ['a', 'b', 'c'] }] }], X = (t) => vn.extractCuts(t, PK, { names: { ann: '앤' } }), T = (e) => `<img="ann.${e}">`, html = (t) => X(t).text;
    const own = html(`문단 하나.\n\n${T('a')}\n\n"대사."\n\n문단 둘.`), tail = html(`문단 하나. ${T('a')}\n\n"대사."\n\n문단 둘.`);
    eq('⑦ 문단 끝의 태그 + 다음 대사 = 따로 적은 태그와 똑같다', tail, own);
    ck('⑦ 이름표와 표식 상자가 대사 앞에', /문단 하나\.\n\n<div class="sim-vn-cut">.*<div class="sim-vn-who">앤<\/div>.*\n\n"대사\."/.test(tail), tail);
    const two = html(`앞 ${T('a')} 가운데 ${T('b')} ${T('c')}\n\n“대사.”`);
    ck('⑦ 끝에 붙은 것만 옮긴다 · 차례는 그대로', X(`앞 ${T('a')} 가운데 ${T('b')} ${T('c')}\n\n“대사.”`).cuts.map((c) => c.name).join() === 'ann.a,ann.b,ann.c' && /앞 <span[^>]*sim-vn-s-0[^>]*><\/span> 가운데\n\n<div class="sim-vn-cut"><span[^>]*sim-vn-s-1[^>]*><\/span><span[^>]*sim-vn-s-2/.test(two), two);
    const stay = [`문단 하나. ${T('a')}\n\n문단 둘.`, `문단 하나. ${T('a')}`, `- 목록 ${T('a')}\n\n"대사."`].map(html);
    ck('⑦ 다음이 대사가 아니거나 글이 끝나면 예전 그대로', stay.slice(0, 2).every((h) => /^(?:<div class="sim-vn-inline">.*<\/div>\n\n)?문단 하나\. <span/.test(h) && !h.includes('sim-vn-cut') && !h.includes('sim-vn-who')), J(stay));
  }
  {   // 묶음 (v1.35.0) — 유저가 고른 단위: 이름표 + 대사 하나, 서술 한 문단 하나
    const W = (s) => vn.wrapPages(s), first = (s) => W(s).groups.map((g) => g.join(' ⏎ ')), S = (i) => `<div class="sim-vn-cut"><span class="sim-vn-m sim-vn-s-${i}"></span></div>`, A = '<div class="sim-vn-who">아즈키</div>';
    eq('⑦ 묶음: 이름표와 대사가 하나, 서술은 문단마다', first(`${S(0)}${A}\n\n"대사."\n\n서술 하나.\n\n서술 둘.`), [`${S(0)}${A} ⏎ "대사."`, '서술 하나.', '서술 둘.']);
    eq('⑦ 묶음: 그림은 그 묶음의 마지막 표식, 없으면 앞 그대로', W(`글.\n\n${S(0)}\n\n"가."\n\n나.\n\n${S(1)}\n\n${S(2)}\n\n다.`).pages.map((p) => p.layer), [0, 0, 0, 2]);
    eq('⑦ 묶음: 글 뒤에 남은 표식 · 구분선은 앞 묶음에, 사이의 구분선은 다음 글에', first(`가.\n\n---\n\n나.\n\n${S(1)}`), ['가.', `--- ⏎ 나. ⏎ ${S(1)}`]);
    eq('⑦ 묶음: 코드 울타리 · 상자 · 스타일 안의 빈 줄에서 안 가른다', first('```\n가\n\n나\n```\n\n<div class="x">\n\n다\n\n라\n\n</div>\n\n<style>\n.a{}\n\n.b{}\n</style>\n\n마').length, 3);
    eq('⑦ 묶음: 켜지는 시간은 글 길이대로, 끝이 있다', [W('짧다').pages[0].step, W('가'.repeat(60)).pages[0].step, W('가'.repeat(900)).pages[0].step], [2, 6, 12]);
    eq('⑦ 묶음: 빈 글', [W('').pages, W(S(0)).pages.length], [[], 1]);
    const long = '<img="azki.smile">\n\n"가."\n\n나.\n\n<img="azki.sad">\n\n다.', R = (at) => vn.renderVnMessage(long, { cfg: vn.vnConfig({ vn: { on: true } }), packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['azki'] }, { id: 'emo', values: ['smile', 'sad'] }] }], n: 7, assetSet: null, picks: new Map(), startWords: null, endWords: null, prevChars: [], statusHtml: '', buttons: [{ label: 'x', armed: true }], fsOk: true, at, fs: { pin: { left: 0, top: 0, width: 9, height: 9, fit: 120.5 }, paged: true } }).html;
    const at = (h) => [/sim-vn-pg-(\d+)[^"]* sim-vn-at( sim-vn-done)?"/.exec(h)?.slice(1).join(''), /sim-vn-lon sim-vn-layer sim-vn-l-(\d+)/.exec(h)?.[1], /sim-vn-pgno">([^<]*)/.exec(h)?.[1], / sim-vn-last"/.test(h)];
    eq('⑦ 다시 그려도 읽던 묶음 · 그림 · 쪽수', [at(R()), at(R({ i: 2, age: 0 })), at(R({ i: 1, age: 9999 })), at(R({ i: 99, age: 0 }))], [['0', '0', '1 / 3', false], ['2', '1', '3 / 3', true], ['1 sim-vn-done', '0', '2 / 3', false], ['2', '1', '3 / 3', true]]);
    ck('⑦ 켜진 액션 단추의 ✓ · 상태창 높이 · 클릭으로 읽기 클래스', R().includes('sim-vn-pb sim-vn-armed ') && R().includes(';--simvn-fit:120.5px"') && R().slice(0, 200).includes('sim-vn-paged'), R().slice(0, 300));
    const css = vn.vnCss(vn.vnConfig({ vn: { on: true, actions: ['sleep', 'x"y'] } }), 2);
    ck('⑦ 단추 칸에 있는 액션은 전체화면 상태창에서 뺀다 (이상한 id는 거른다)', css.includes('.sim-status :is(.sim-hitact-sleep,.sim-open){display:none}') && !css.includes('x"y') && !vn.vnCss(vn.vnConfig({ vn: { on: true } }), 2).includes('sim-hitact-'), '');
    eq('⑦ 읽는 법 — 기본은 스크롤, 모르는 값도', [vn.vnConfig({ vn: { on: true } }).read, vn.vnConfig({ vn: { on: true, read: 'click' } }).read, vn.vnConfig({ vn: { on: true, read: '?' } }).read], [undefined, 'click', undefined]);
  }
  later('⑦ 끊긴 답', async () => {   // 2026-12-22 실기 — 리수의 답이 한 번 안 오면 순찰 · [▭]까지 멈췄다
    const w = rig(); const d = screen(w, [5]); await w.api.vnOnHit({ kind: 'vn', op: 'fs' });
    const f = d.frames[0], real = f.getBoundingClientRect; let cut = true;
    f.getBoundingClientRect = function () { if (cut) { cut = false; return new Promise(() => {}); } return real.call(this); };
    const t0 = Date.now(); await new Promise((r) => setTimeout(r, 250)); await w.api.vnFsOff();
    ck('⑦ 답 하나가 끊겨도 [▭]가 3초 남짓이면 걷는다', !cut && clean(d) && w.api.fs() === null && Date.now() - t0 < 4000, String(Date.now() - t0));
    let freed = 0; const el = { release: () => { freed++; return Promise.reject(new Error('놓기 없음')); } };
    w.api.vnFree([el, null, {}, el]); ck('⑦ 다 쓴 요소 놓기 — 놓기가 없거나 실패해도 조용하다', freed === 2, String(freed));
  });
  later('⑦ 늦게 들어온 고정', async () => {
    const w = rig(); const d = screen(w, [5]); await w.api.vnOnHit({ kind: 'vn', op: 'fs' }); await w.api.vnFsOff();
    d.frames[0].style = 'position:fixed;left:370px;top:0px;width:2100px;height:1220px;z-index:40'; d.frames[0].cls.add('x-risu-sim-vn-full');   // 걷기 전에 만든 HTML이 이제야 화면에
    await new Promise((r) => setTimeout(r, 900));
    ck('⑦ 걷은 뒤 늦게 들어온 고정 틀도 한 번 더 걷는다', clean(d), d.frames[0].style);
  });
  later('⑦ 권한 · 걷기', async () => {
    const w = rig(); const d = screen(w, [5]); const p = w.api.vnOnHit({ kind: 'vn', op: 'fs' }); const q = w.api.vnFsOff(); await Promise.all([p, q]); await w.api.vnFsOff();
    ck('⑦ 켜는 도중에 걷어도 고정이 안 남는다', clean(d) && w.api.fs() === null, d.frames[0].style);
    await w.api.vnRevealFs(); ck('⑦ 나중에 권한이 켜지면 [⛶]를 보인다', has(d.frames[0], 'sim-vn-fsok'), '');
    const off = rig({ schema: { ...cloneJ(VNBOT), vn: undefined } }); const d2 = screen(off, [5]); await off.api.vnRevealFs(); ck('⑦ VN 없는 봇은 안 건드린다', d2.writes === 0, '');
    const no = rig({ hitState: 'denied' }); ck('⑦ 진단: 권한 없음', /권한 없음/.test(no.api.vnStateText()), no.api.vnStateText());
  });
  ck('⑦ 이 구간은 확인창을 안 띄운다', !/Risuai\.alert|alertConfirm|confirm\(/.test(SHOW_SRC + FULL_SRC), '');
  ck('⑦ 세션이 바뀌면 걷는다 (전송마다가 아니라)', /if \(session !== was\) await vnFsOff\(\)/.test(src), '');
  ck('⑦ 언로드 · 제거에서 걷는다', /onUnload\(\(\) => \{\s*const vnOff = vnFsOff\(true\);[\s\S]*?return Promise\.all\(\[vnOff, /.test(src) && src.slice(src.indexOf("getElementById('sc-uninstall').onclick"), src.indexOf("getElementById('sc-uninstall').onclick") + 2600).includes('vnFsOff()'), '');
  ck('⑦ 클릭 조작이 켜진 직후 [⛶]를 보인다', /hitState = 'on';[\s\S]{0,300}vnRevealFs\(\)/.test(src), '');
  ck("⑦ 클릭 처리에 'vn' 갈래 · 찾는 자리", /hit\.kind === 'vn'\) await act\(\(\) => vnOnHit\(hit\)/.test(src) && src.includes('await vnHitRoot(ev.clientX, ev.clientY, used)'), '');
  ck('⑦ 진단 자리', src.includes('id="sc-vnstate"') && src.includes("getElementById('sc-vnstate')"), '');
}

// ── ⑧ 편집기 — 🎬 VN 무대 카드 (작업 9) ── 진짜 편집기를 가짜 DOM에 (DOM은 test-editortabs의 것)
{
  const et = fs.readFileSync(__P('test-editortabs.js'), 'utf8');
  const { makeDom, findAll } = new Function(et.slice(et.indexOf('function makeDom()'), et.indexOf('// ── 실험대 스키마')) + '\nreturn { makeDom, findAll };')();
  global.document = makeDom();
  global.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => f(), setTimeout, clearTimeout };
  const { createSchemaEditor } = SC.require('editor');
  const open = (schema) => {
    const box = document.createElement('div');
    const ed = createSchemaEditor(box, schema, { onChange: () => {}, ai: { getAssetNames: async () => ['azki.smile', 'bg.quarters.day'], getAssetSources: async () => ({ sources: [{ label: '캐릭터', names: ['azki.smile', 'bg.quarters.day'] }] }) } });
    const card = () => findAll(box, (e) => (e.className || '').split(' ').includes('sce-vn-card'))[0];
    const at = (id) => findAll(card(), (e) => e.attrs['data-vn'] === id);
    const input = (id, i = 0) => { const e = at(id)[i]; return !e ? null : /INPUT|SELECT/.test(e.tagName) ? e : findAll(e, (x) => /INPUT|SELECT/.test(x.tagName))[0]; };
    const set = (id, v, i = 0) => { const e = input(id, i); if (typeof v === 'boolean') e.checked = v; else e.value = v; e.onchange(); };
    return { ed, box, card, at, input, set, vn: () => ed.getSchema().vn, press: (id, i = 0) => at(id)[i].onclick({ preventDefault() {} }) };
  };
  const bare = cloneJ(VNBOT); delete bare.vn;
  const e = open(bare);
  ck('⑧ 에셋 관리자에 카드가 있다', !!e.card(), '');
  if (e.card()) {
    ck('⑧ 꺼져 있으면 켜기 칸만', e.at('on').length === 1 && !e.at('layout').length, '');
    e.set('on', true);
    eq('⑧ 켜기 → {on:true}만 (기본값은 안 쓴다)', e.vn(), { on: true });
    e.set('layout', 'center'); eq('⑧ 배치 UI 2', e.vn(), { on: true, layout: 'center' });
    e.set('layout', 'right'); eq('⑧ 기본 배치로 돌리면 키를 뺀다', e.vn(), { on: true });
    e.set('stagePct', '45'); e.set('sideW', '99'); eq('⑧ 숫자 칸: 범위 안으로', e.vn(), { on: true, stagePct: 45, sideW: 50 });
    e.set('stagePct', ''); e.set('sideW', ''); eq('⑧ 비우면 기본값(키를 뺀다)', e.vn(), { on: true });
    // 움직임 (v1.37.0)
    e.set('fx-breathe', true); e.set('fx-enter', true); eq('⑧ 움직임: 켠 것만 적는다', e.vn(), { on: true, fx: { breathe: true, enter: true } });
    e.set('fx-power', '1.6'); eq('⑧ 움직임: 세기', e.vn().fx.power, 1.6); e.set('fx-power', '1'); ck('⑧ 움직임: 보통 세기는 안 적는다', !('power' in e.vn().fx), J(e.vn()));
    e.press('fx-sky-add'); e.set('fx-sky-when', 'weather == "비"'); e.press('fx-sky-add'); e.set('fx-sky-fx', 'blizzard', 1); e.set('fx-sky-fx', 'snow', 1); e.set('fx-sky-when', 'weather == "눈"', 1);
    eq('⑧ 움직임: 날씨 효과 줄', e.vn().fx.sky, [{ fx: 'rain', when: 'weather == "비"' }, { fx: 'snow', when: 'weather == "눈"' }]);
    e.input('fx-indoor-new').value = '숙소'; e.press('fx-indoor-add'); eq('⑧ 움직임: 실내 장소', e.vn().fx.indoor, ['숙소']);
    eq('⑧ 움직임: 검증을 통과한다', VAL.validateSchema(e.ed.getSchema()).errors, []);
    e.set('fx-mood-pop', 'smile, sad ,, smile'); e.set('fx-mood-sink', 'sad'); e.set('fx-mood-pop', 'smile'); eq('⑧ 표정 효과: 쉼표로 적는다', e.vn().fx.mood, { pop: ['smile'], sink: ['sad'] });
    e.press('fx-sound-add'); e.set('fx-sound-name', 'se_joy'); e.set('fx-sound-of', 'smile, sad ,, smile'); eq('⑧ 표정 소리: 이름과 표정을 적는다', e.vn().fx.sound, { se_joy: ['smile', 'sad'] });
    e.press('fx-sound-del'); ck('⑧ 표정 소리: 다 지우면 칸째 없앤다', !('sound' in e.vn().fx), J(e.vn().fx));
    e.set('fx-mood-pop', ''); e.set('fx-mood-sink', ''); ck('⑧ 표정 효과: 비우면 칸째 없앤다', !('mood' in e.vn().fx), J(e.vn().fx));
    e.press('fx-indoor-del'); e.press('fx-sky-del', 1); e.press('fx-sky-del', 0); e.set('fx-breathe', false); e.set('fx-enter', false); eq('⑧ 움직임: 다 지우면 칸째 없앤다', e.vn(), { on: true });
    // 장소 표
    ck('⑧ 지도가 있으면 장소 변수 칸이 없다', !e.at('placeVar').length, '');
    eq('⑧ 장소 이름은 지도에서 고른다', findAll(e.at('place-new-key')[0], (x) => x.tagName === 'OPTION').map((o) => o.attrs.value), ['숙소', '부두']);
    e.input('place-new-key').value = '숙소'; e.input('place-new-word').value = 'quarters'; e.press('place-add');
    e.input('place-new-key').value = '부두'; e.input('place-new-word').value = 'dock'; e.press('place-add');
    eq('⑧ 장소 줄 더하기', e.vn(), { on: true, bg: { places: { 숙소: 'quarters', 부두: 'dock' } } });
    e.set('place-word', 'port', 1); eq('⑧ 낱말 고치기', e.vn().bg.places, { 숙소: 'quarters', 부두: 'port' });
    e.press('place-del', 1); eq('⑧ 장소 줄 지우기', e.vn().bg.places, { 숙소: 'quarters' });
    // 시간대
    e.press('time-preset'); const T = e.vn().bg.times; const L = (h) => vn.bgWords(vn.vnConfig({ vn: e.vn() }), { placeName: '', lookup: () => h, weatherValue: null }).time;
    eq('⑧ 시간대 기본 넷 — 하루를 빈틈없이 덮는다', [T.length, ...[4, 5, 7, 16, 17, 20, 23].map(L)], [4, 'night', 'dawn', 'day', 'day', 'evening', 'night', 'night']);
    e.press('time-del', 0); e.set('time-word', 'noon', 0); eq('⑧ 시간대 지우기 · 고치기', e.vn().bg.times.map((t) => t.word), ['noon', 'evening', 'night']);
    e.press('time-add'); eq('⑧ 시간대 더하기', e.vn().bg.times.length, 4); e.press('time-del', 3);
    // 날씨
    e.set('weatherVar', 'weather'); e.input('weather-new-key').value = '맑음'; e.input('weather-new-word').value = 'clear'; e.press('weather-add');
    eq('⑧ 날씨 변수 · 낱말', [e.vn().bg.weatherVar, e.vn().bg.weather], ['weather', { 맑음: 'clear' }]);
    eq('⑧ 고친 스키마가 검증을 통과한다', VAL.validateSchema(e.ed.getSchema()).errors, []);
    ck('⑧ 지금 배경: 지은 이름을 보인다', e.at('now')[0].textContent.includes('bg.quarters.noon.clear'), e.at('now')[0].textContent);
    e.set('pattern', 'bg.{place}.{season}'); ck('⑧ 검증 오류가 카드에 뜬다', /배경 이름 꼴/.test(e.at('issues')[0]?.textContent || ''), '');
    e.set('pattern', ''); ck('⑧ 이름 꼴을 비우면 기본으로', !('pattern' in e.vn().bg) && !e.at('issues').length, J(e.vn()));
    e.set('on', false); eq('⑧ 끄면 설정은 남긴다', [e.vn().on, e.vn().bg.places], [false, { 숙소: 'quarters' }]);
    const e2 = open(bare); e2.set('on', true); e2.set('on', false); eq('⑧ 아무것도 안 고치고 끄면 절째 없앤다', e2.vn(), undefined);
    const nomap = cloneJ(bare); delete nomap.map; const e3 = open(nomap); e3.set('on', true); e3.set('placeVar', 'loc');
    eq('⑧ 지도 없는 봇: 장소 변수를 고른다', e3.vn(), { on: true, bg: { placeVar: 'loc' } });
    e3.set('placeVar', ''); eq('⑧ 빈 bg는 남기지 않는다', e3.vn(), { on: true });
  }
}

Promise.all(ASYNC).then(() => {
  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
});
