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
  const IN = (t) => `<span class="sim-vn-inline">${t}</span>`;
  const DV = (t) => `<div class="sim-vn-inline">${t}</div>`;
  const cut = (text, packs = [AZ], o = {}) => vn.extractCuts(text, packs, { anchor: null, assetSet: SET, ...o });
  const names = (r) => r.cuts.map((c) => (c.kind === 'img' ? c.name : c.kind));
  const T = (n) => `<img="${n}">`;

  // 이름 → 칸
  eq('② routeTag: 칸 순서대로', vn.routeTag(AZ, 'azki.nude.acting_coy'), { who: 'azki', wear: 'nude', emo: 'acting_coy' });
  eq('② routeTag: 구분자가 값 안에도 있는 팩 (긴 값 먼저)', [vn.routeTag(SP, 'Lim Seol-hee underwear joy'), vn.routeTag(SP, 'Lim joy')],
    [{ who: 'Lim Seol-hee', wear: 'underwear', emo: 'joy' }, { who: 'Lim', emo: 'joy' }]);
  eq('② routeTag: 이 팩의 인물이 아니면 null', [vn.routeTag(AZ, 'bob.nude.smile'), vn.routeTag(AZ, 'map')], [null, null]);
  eq('② routeTag: 인물 칸이 없는 팩은 아는 값이 하나는 있어야', [vn.routeTag(NOZ, 'happy'), vn.routeTag(NOZ, 'map')], [{ emo: 'happy' }, null]);

  // 태그 알아보기
  eq('② 태그: 줄 안의 태그 — 표식은 태그 앞, 태그는 감싸 남긴다', cut(`그녀가 ${T('azki.nude.smile')} 웃었다.`),
    { text: `그녀가 ${M(0)}${IN(T('azki.nude.smile'))} 웃었다.`, cuts: [{ kind: 'img', pack: 'azki', who: 'azki', name: 'azki.nude.smile' }] });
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
  eq('② 이름: 사다리도 못 건지면 컷은 되고 이름은 null', names(cut(`가 ${T('rin.nude.sad')} 나`)), [null]);
  eq('② 이름: 이름을 못 읽는 환경이면 쓴 그대로', names(cut(`가 ${T('rin.nude.sad')} 나`, [AZ], { assetSet: null })), ['rin.nude.sad']);

  // 줄 모양 — 태그만 있는 줄은 블록으로 떼고, 표식은 다음 글 앞에
  eq('② aux: 맨 앞 1장', cut(`${T('azki.nude.smile')}\n\n첫 문단.\n\n둘째.`).text, `${DV(T('azki.nude.smile'))}\n\n${M(0)}첫 문단.\n\n둘째.`);
  {
    const r = cut(`하나.\n\n${T('azki.nude.smile')}\n\n둘.\n\n${T('mina.coat.sad')}\n\n셋.\n\n${T('azki.nude.sad')}`);
    eq('② aux_flow: 표식이 다음 문단 맨 앞 · 마지막 태그는 그 자리', r.text,
      `하나.\n\n${DV(T('azki.nude.smile'))}\n\n${M(0)}둘.\n\n${DV(T('mina.coat.sad'))}\n\n${M(1)}셋.\n\n${DV(T('azki.nude.sad'))}\n\n${M(2)}`);
    eq('② aux_flow: 컷 셋', names(r), ['azki.nude.smile', 'mina.coat.sad', 'azki.nude.sad']);
  }
  eq('② main: 대사 바로 윗줄 태그 — 빈 줄 없이도 블록으로 뗀다', cut(`${T('azki.nude.smile')}\n"안녕."\n그녀가 웃었다.`).text,
    `${DV(T('azki.nude.smile'))}\n\n${M(0)}"안녕."\n그녀가 웃었다.`);
  eq('② main: 문단 가운데 줄 태그', cut(`글.\n${T('azki.nude.smile')}\n"안녕."`).text, `글.\n\n${DV(T('azki.nude.smile'))}\n\n${M(0)}"안녕."`);
  eq('② main: 한 줄에 태그 둘 · 연달아 두 줄', cut(`${T('azki.nude.smile')}${T('mina.coat.sad')}\n${T('azki.nude.sad')}\n글.`).text,
    `${DV(T('azki.nude.smile'))}${DV(T('mina.coat.sad'))}\n\n${DV(T('azki.nude.sad'))}\n\n${M(0)}${M(1)}${M(2)}글.`);
  eq('② 마크다운: 제목 · 인용 · 목록은 기호 뒤에 표식', ['# 제목', '> 인용', '- 목록', '1. 하나'].map((l) => cut(`${T('azki.nude.smile')}\n\n${l}`).text.split('\n\n')[1]),
    [`# ${M(0)}제목`, `> ${M(0)}인용`, `- ${M(0)}목록`, `1. ${M(0)}하나`]);
  eq('② 마크다운: 가로줄 · 코드 · HTML 블록 · 표는 건드리지 않고 표식만 앞에', ['---', '* * *', '```js', '<div>상자</div>', '| a | b |'].map((l) => cut(`${T('azki.nude.smile')}\n\n${l}`).text.split('\n\n').slice(1)),
    ['---', '* * *', '```js', '<div>상자</div>', '| a | b |'].map((l) => [M(0), l]));
  eq('② 마크다운: 강조로 시작하는 글은 보통 글', cut(`${T('azki.nude.smile')}\n\n*웃는다.* 안녕`).text.split('\n\n')[1], `${M(0)}*웃는다.* 안녕`);

  // 배경 컷
  const mv = (t, anchor) => cut(t, [AZ], { anchor });
  eq('② 배경 컷: 인용이 든 문단 끝에 표식', mv(`${T('azki.nude.smile')}\n\n하나.\n\n부두에 닿았다. 바람이 분다.\n\n셋.`, '부두에 닿았다'),
    { text: `${DV(T('azki.nude.smile'))}\n\n${M(0)}하나.\n\n부두에 닿았다. 바람이 분다.${M(1)}\n\n셋.`, cuts: [{ kind: 'img', pack: 'azki', who: 'azki', name: 'azki.nude.smile' }, { kind: 'move' }] });
  eq('② 배경 컷: 못 찾으면 없음', names(mv('하나.\n\n둘.', '본문에 없는 인용문')), []);
  eq('② 배경 컷: 마지막 문단이면 본문 끝', mv(`가 ${T('azki.nude.smile')} 나.\n\n부두다.`, '부두다').text.endsWith(`부두다.${M(1)}`), true);
  {
    const r = mv('하나.\n\n부두에 닿았다.\n\n셋.', '부두에 닿았다');
    eq('② 배경 컷이 첫 컷이면 시작 층을 앞에 둔다 (새 장소가 처음부터 보이지 않게)', r, { text: `하나.\n\n부두에 닿았다.${M(1)}\n\n셋.`, cuts: [{ kind: 'start' }, { kind: 'move' }] });
  }
  eq('② 배경 컷 뒤의 그림 컷 — 번호는 본문 순서', mv(`부두에 닿았다.\n\n${T('azki.nude.sad')}\n\n끝.`, '부두에 닿았다').text, `부두에 닿았다.${M(1)}\n\n${DV(T('azki.nude.sad'))}\n\n${M(2)}끝.`);

  // 무대 모델
  const im = (who, name) => ({ kind: 'img', pack: 'azki', who, name });
  const base = { n: 5, picks: new Map(), startBg: 'S', endBg: 'E', startPlace: '숙소', endPlace: '부두', prevChars: ['old'] };
  const st = (cuts, o = {}) => vn.stageLayers(cuts, { ...base, ...o });
  const chars = (cuts, o) => st(cuts, o).map((l) => l.chars.map((c) => `${c.pos}:${c.name}`).join(' '));
  eq('② 무대: 한 명 → 가운데, 둘 → 왼쪽 · 오른쪽 (먼저 나온 사람이 왼쪽)', chars([im('a', 'a1'), im('b', 'b1'), im('a', 'a2')]), ['c:a1', 'l:a1 r:b1', 'l:a2 r:b1']);
  eq('② 무대: 셋째는 가장 오래 안 나온 사람 자리', chars([im('a', 'a1'), im('b', 'b1'), im('a', 'a2'), im('c', 'c1')])[3], 'l:a2 r:c1');
  eq('② 무대: 이름이 null인 컷은 직전 인물 유지', chars([im('a', null), im('a', 'a1'), im('b', null)]), ['', 'c:a1', 'c:a1']);
  eq('② 무대: 컷 0개 → 층 하나, 앞 메시지의 인물', st([]), [{ bg: 'S', place: '숙소', chars: [{ name: 'old', pos: 'c' }] }]);
  eq('② 무대: 배경 컷만 있으면 앞 인물이 이어진다', chars([{ kind: 'start' }, { kind: 'move' }], { prevChars: ['p', 'q'] }), ['l:p r:q', 'l:p r:q']);
  eq('② 무대: 배경 컷 앞은 시작, 뒤는 끝', st([im('a', 'a1'), { kind: 'move' }, im('a', 'a2')]).map((l) => `${l.bg}/${l.place}`), ['S/숙소', 'E/부두', 'E/부두']);
  eq('② 무대: 배경 컷이 없으면 끝까지 시작 배경', st([im('a', 'a1'), im('a', 'a2')]).map((l) => l.bg), ['S', 'S']);
  eq('② 무대: 시작 상태가 없으면 전부 끝 배경', st([im('a', 'a1'), { kind: 'move' }], { startBg: null, startPlace: null }).map((l) => `${l.bg}/${l.place}`), ['E/부두', 'E/부두']);
  eq('② 무대: 시작 장소는 아는데 그림만 없으면 무늬 바탕 (끝 배경을 미리 안 보인다)', st([im('a', 'a1'), { kind: 'move' }], { startBg: null }).map((l) => l.bg), [null, 'E']);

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
      if (c === '{') { stack.push(head.trim()); head = ''; d++; max = Math.max(max, d); if (d > 1 && !/^@(supports|keyframes)/.test(stack[0])) bad = true; }
      else if (c === '}') { stack.pop(); d--; head = ''; if (d < 0) bad = true; } else if (c === ';') head = ''; else head += c;
    }
    return { d, max, bad }; };
  eq('③ CSS: 괄호 짝이 맞고 @supports · @keyframes 말고는 중첩이 없다', nest(css), { d: 0, max: 2, bad: false });
  ck('③ CSS: 한 줄 · {자리} 없음 · 따옴표 안 괄호 없음', !css.includes('\n') && !/\{[a-z0-9_]*\}/i.test(css) && !/"[^"]*[{}][^"]*"/.test(css.replace(/""/g, '')) && !css.includes('</'), '');
  const scope = (s) => /\.sim-vn-frame\{timeline-scope:([^}]*)\}/.exec(s)[1];
  const other = vn.vnCss(vn.vnConfig({ vn: { on: true, stagePct: 40, layout: 'center' } }), 9);
  ck('③ CSS: timeline-scope 글자는 늘 같다 (대사창 + 표식 60개)', scope(css) === scope(other) && scope(css) === ['--simvng', ...Array.from({ length: 60 }, (_, i) => `--simvn${i}`)].join(','), scope(css).slice(0, 60));
  const layerRules = (s) => s.match(/\.sim-vn-l-\d+\{animation:[^}]*\}/g) || [];
  eq('③ CSS: 층 규칙은 컷 수 − 1개, 60에서 멈춘다', [layerRules(css).length, layerRules(vn.vnCss(cfg, 1)).length, layerRules(vn.vnCss(cfg, 99)).length], [2, 0, 59]);
  eq('③ CSS: 층 규칙 글자', layerRules(css)[1],
    '.sim-vn-l-2{animation:simvn-in linear both,simvn-hold linear both;animation-timeline:--simvn2,--simvng;animation-range:cover 55% cover 70%,0px 40px}');
  ck('③ CSS: 컷 수가 달라도 나머지 글자는 같다 (메시지끼리 서로 안 덮는다)', (() => {
    const strip = (s) => s.replace(/\.sim-vn-l-\d+\{animation:[^}]*\}/g, '').replace(/\.sim-vn-s-\d+\{view[^}]*\}/g, '');
    return strip(vn.vnCss(cfg, 1)) === strip(vn.vnCss(cfg, 9)); })(), '');
  ck('③ CSS: 키프레임 둘', (css.match(/@keyframes simvn-(in|hold)\{/g) || []).length === 2, '');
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
  eq('③ HTML: 본문 · 닫는 부분 · 상태창 · 단추 칸이 빈 줄로 떨어진 제 블록', [tail[0], tail.slice(-3)[0], tail.slice(-3)[1]], ['<div class="sim-vn-inline"><img="azki.smile"></div>', '</div></div>', STATUS]);
  ck('③ HTML: 단추 칸이 틀을 닫는다 (이름은 글자로)', /^<div class="sim-vn-btns">.*sim-hitvn-btn-0.*🗺️ 지도.*sim-hitvn-btn-1.*상점 &lt;b&gt;.*<\/div><\/div>$/.test(tail[tail.length - 1]), tail[tail.length - 1]);
  ck('③ HTML: <div>의 짝이 맞다', (r.html.match(/<div/g) || []).length === (r.html.match(/<\/div>/g) || []).length, '');
  const L = [...open.matchAll(/<div class="sim-vn-layer sim-vn-l-(\d+)" style="([^"]*)">(.*?)<\/div>/g)];
  eq('③ 층: 배경 · 인물 · 장소 이름', L.map((m) => [m[1], m[2], m[3]]), [
    ['0', 'background-image:url({{raw::bg.quarters}})', '<img class="sim-vn-ch sim-vn-ch-c" src="{{raw::azki.smile}}" alt=""><span class="sim-vn-place">숙소</span>'],
    ['1', 'background-image:url({{raw::bg.dock.day}})', '<img class="sim-vn-ch sim-vn-ch-c" src="{{raw::azki.smile}}" alt=""><span class="sim-vn-place">부두</span>'],
    ['2', 'background-image:url({{raw::bg.dock.day}})', '<img class="sim-vn-ch sim-vn-ch-c" src="{{raw::azki.sad}}" alt=""><span class="sim-vn-place">부두</span>']]);
  eq('③ lastChars: 마지막 층의 인물 이름', [r.lastChars, vn.renderVnMessage('글', ctx()).lastChars, vn.renderVnMessage('글', ctx({ prevChars: [] })).lastChars], [['azki.sad'], ['mina.sad'], []]);
  const cls = (o, body = BODY) => /^<div class="([^"]*)"/.exec(vn.renderVnMessage(body, ctx(o)).html)[1].split(' ');
  eq('③ 틀 클래스: 기본', cls({}), ['sim-vn-frame', 'sim-vn-n-7', 'sim-vn-multi', 'sim-vn-fsok']);
  eq('③ 틀 클래스: 컷 하나 · 권한 없음 · 상태창 없음 · 단추 없음 · 상태창 위', cls({ fsOk: false, statusHtml: '', buttons: [], statusTop: true }, '글'), ['sim-vn-frame', 'sim-vn-n-7', 'sim-vn-nost', 'sim-vn-nobt', 'sim-vn-stop']);
  ck('③ [⛶]는 sim-vn-fsok일 때만 보인다', /\.sim-vn-fs\{[^}]*display:none/.test(css) && /\.sim-vn-fsok \.sim-vn-fs\{display:/.test(css) && open.includes('sim-hitvn-fs'), '');
  const f = vn.renderVnMessage(BODY, ctx({ fs: { pin: { left: 10, top: 20.5, width: 800, height: 600 }, hidden: true, center: true } })).html;
  ck('③ 전체화면: 고정 스타일과 클래스', f.startsWith('<div class="sim-vn-frame sim-vn-n-7 sim-vn-multi sim-vn-fsok sim-vn-full sim-vn-hidebox sim-vn-center" style="position:fixed;left:10px;top:20.5px;width:800px;height:600px;z-index:40;margin:0;border-radius:0">'), f.slice(0, 260));
  ck('③ 고정이 없으면 틀에 style이 없다', /^<div class="[^"]*">/.test(r.html), '');
  const bare = vn.renderVnMessage(BODY, ctx({ assetSet: new Set(['azki.smile']), startPlace: '"><script>', startWords: { place: '', time: '', weather: '' } })).html;
  ck('③ 배경 그림이 없으면 무늬 바탕 · 장소 이름은 글자로', /sim-vn-l-0" style="background-image:linear-gradient\(/.test(bare) && !bare.includes('<script') && bare.includes('&lt;script&gt;'), '');
  ck('③ 그림 이름에서 위험한 글자를 뺀다', !/raw::[^}]*["<>()]/.test(vn.renderVnMessage('글', ctx({ prevChars: ['a"><b>(x)'] })).html), '');
  ck('③ 시작 상태가 없으면(null) 끝 상태 하나로', /sim-vn-l-0" style="background-image:url\(\{\{raw::bg\.dock\.day\}\}\)/.test(vn.renderVnMessage(BODY, ctx({ startWords: null, startPlace: null })).html), '');
  ck('③ 컷이 60을 넘으면 층은 60까지 (안 바뀌는 층이 위를 덮지 않게)', (vn.renderVnMessage(Array.from({ length: 65 }, (_, i) => `글${i} <img="azki.${i % 2 ? 'sad' : 'smile'}"> 끝`).join('\n\n'), ctx()).html.match(/class="sim-vn-layer/g) || []).length === 60, '');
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
  eq('④ 경고: hour를 노출하지 않음', mut((s) => { s.time.expose = ['minute']; s.vn.bg.times = [{ word: 'day', when: '1' }]; }), ['W $.vn.bg.pattern']);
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
  const area = src.slice(src.indexOf('const areaLabel = (path)'));
  ck("④ 편집기 areaLabel: $.vn → '에셋 팩' 탭", /startsWith\('\$\.vn'\)\) return '에셋 팩'/.test(area.slice(0, area.indexOf("return '작업본';"))), '');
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
  ck('⑤ 보조 지시: 루아 브리지 굽기에는 없다', !E.buildAuxPrompt(VNBOT, E.initState(VNBOT), '서사', '', null, { allowAll: true }).includes('move_at'), '');
  eq('⑤ 끈 봇의 프롬프트 = 절이 없는 봇의 프롬프트', pr(mut((s) => { s.vn.on = false; })), pr(mut((s) => { delete s.vn; })));
  ck('⑤ 내장 템플릿 16종: 보조 지시에 없다', Object.values(TPL).every((t) => !E.buildAuxPrompt(t.schema, E.initState(t.schema), '서사.', '', null).includes('move_at')), '');

  const pa = (v) => E.parseAuxResponse(JSON.stringify({ changes: {}, move_at: v })).moveAt;
  eq('⑤ 읽기: 앞뒤 공백을 뗀다', pa('  사무실 문을 열자  '), '사무실 문을 열자');
  eq('⑤ 읽기: 숫자 · 빈 글 · null → null', [pa(3), pa('  '), pa(null)], [null, null, null]);
  eq('⑤ 읽기: 80자에서 자른다', pa('가'.repeat(81)).length, 80);
  eq('⑤ 읽기: move_at만 온 응답도 알아듣는다 · changes 안에 넣어 온 것도', [E.parseAuxResponse('{"move_at":"부두에 닿았다"}')?.moveAt, E.parseAuxResponse('{"changes":{"loc":"부두","move_at":"부두에 닿았다"}}')], ['부두에 닿았다', { ...E.parseAuxResponse('{"changes":{"loc":"부두"}}'), moveAt: '부두에 닿았다' }]);

  const out = (s, changes, moveAt) => E.outputPhase(s, E.initState(s), changes, {}, { rng: () => 0.5, moveAt }).state;
  eq('⑤ 정산: 장소가 바뀌고 인용이 있으면 적는다', out(VNBOT, { loc: '부두' }, '부두에 닿았다').meta.vnMove, { anchor: '부두에 닿았다' });
  eq('⑤ 정산: 장소가 그대로거나 인용이 없으면 null', [out(VNBOT, { hp: -1 }, '부두에 닿았다').meta.vnMove, out(VNBOT, { loc: '부두' }, null).meta.vnMove, out(VNBOT, { loc: '숙소' }, 'x').meta.vnMove], [null, null, null]);
  ck('⑤ 정산: 끈 봇에는 자리도 안 생긴다', !('vnMove' in out(mut((s) => { s.vn.on = false; }), { loc: '부두' }, '부두에 닿았다').meta), '');
  {
    const next = E.outputPhase(VNBOT, out(VNBOT, { loc: '부두' }, '부두에 닿았다'), {}, {}, { rng: () => 0.5 }).state;
    eq('⑤ 정산: 다음 턴에 지난 인용이 남지 않는다', next.meta.vnMove, null);
  }
  ck('⑤ session이 넘긴다', /moveAt: parsed\.moveAt \?\? null/.test(src), '');
}

let p = 0, f = 0;
for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
