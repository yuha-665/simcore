// VN 무대 (v1.29.0) — 심코어 마커가 붙은 응답 하나를 VN 화면(무대 + 대사창)으로 그린다.
//
// 원칙
//   · **옵트인** — vn.on === true 일 때만. 절이 없거나 꺼진 봇은 한 글자도 안 바뀐다.
//   · **화면 전용** — 상태를 바꾸지 않고, 저장된 메시지도 고치지 않는다.
//   · 배경 이름은 상태에서 짓는다 (장소 · 시간대 · 날씨 낱말). 모델이 그림 이름을 짓지 않는다 —
//     줄인 이름은 리수의 비슷한 이름 찾기가 엉뚱한 그림으로 바꿔 끼운다.
// 설계: docs/design-VN-무대.md §9 · 계획: docs/plans/2026-12-22-VN-무대.md

const { evaluate, truthy } = require('./expr');
const letterMod = require('./letters');   // 💌 손편지 (v1.73.0)
const bgmMod = require('./bgm');   // 배경음악 (v1.46.0)
const { exitPlan, narration, TURN_RE } = require('./exits');
const { findAnchor, packChars, resolveInPack, stripImgExt } = require('./assets');
const { timeConfig, EPOCH_KEY, MIN_PER_DAY } = require('./time');

const VN_READS = ['scroll', 'click'];     // 전체화면에서 읽는 법 — 스크롤 · 눌러서 한 묶음씩 (v1.35.0)
const VN_LAYOUTS = ['right', 'center'];   // 전체화면 배치 — UI 1(기둥 오른쪽) · UI 2(기둥 가운데)
const VN_MAX_CUTS = 60;                   // CSS가 바꾸는 컷 상한 (timeline-scope 글자가 고정이라 끝이 있다)
const VN_HOLD_PX = 40;                    // 맨 위 예외 — 짧은 글도 이만큼은 내릴 수 있고, 그 반을 내리기 전에는 첫 그림만 보인다
const VN_SKIES = ['rain', 'snow', 'heat', 'storm', 'blizzard'];   // 날씨 효과 — 비 · 눈 · 무더위 (v1.37.0) · 폭우 · 눈보라 (v1.72.0)
const VN_DEFAULTS = Object.freeze({
  stagePct: 60, layout: 'right', sideW: 28, statusPct: 34, buttonsPct: 15, figPct: 100,
  bg: Object.freeze({ pattern: 'bg.{place}.{time}.{weather}' }),
});
const VN_MOODS = ['pop', 'shake', 'close', 'sink'];   // 표정 효과 — 톡 튀기 · 흔들기 · 다가오기 · 가라앉기 (v1.39.0)
const VN_POWER = [0.3, 2];                 // 움직임 세기 (vn.fx.power)
const VN_RANGES = { stagePct: [25, 85], sideW: [18, 50], statusPct: [0, 60], buttonsPct: [0, 30], figPct: [60, 150] };
const VN_MAX_MOVES = 12;                  // 한 글의 동선 — 하루를 넘긴 글은 저녁부터 이튿날 아침까지 여덟 곳을 다 채우곤 했다 (v1.77.1)
const STEP_RE = /\{(place|time|weather)\}/g;

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const inRange = (k, v) => typeof v === 'number' && v >= VN_RANGES[k][0] && v <= VN_RANGES[k][1];
/** 이름 꼴이 쓸 수 있는 글인가 — 아는 자리만 있고 괄호가 남지 않는다 */
const patternOk = (p) => filled(p) && !/[{}]/.test(p.replace(STEP_RE, ''));
/** 낱말 표에서 찾기 — 표가 물려받은 이름(constructor 등)은 낱말이 아니다 */
const wordIn = (table, key) => (isObj(table) && Object.prototype.hasOwnProperty.call(table, key) && filled(table[key]) ? table[key].trim() : '');

/** 장소 낱말 — 글 하나, 또는 상태에 따라 다른 낱말 [{ word, when }] (v1.32.0, 처음 참인 줄) */
const placeWord = (table, key, lookup) => {
  const list = isObj(table) && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
  return Array.isArray(list) ? bandOf(list, lookup)?.word.trim() ?? '' : wordIn(table, key);
};
/** [{ word, when }]에서 처음 참인 줄. 식 오류 = 거짓 */
const bandOf = (list, lookup) => list.find((t) => {
  if (!isObj(t) || !filled(t.word) || !filled(t.when)) return false;
  try { return truthy(evaluate(t.when, lookup)); } catch (e) { return false; }
});

/** 설정 — 꺼져 있으면 null. 범위 밖 값은 기본값으로 읽는다 (검증이 오류로 잡지만 화면은 깨지지 않게) */
function vnConfig(schema) {
  const v = schema?.vn;
  if (!isObj(v) || v.on !== true) return null;
  const b = isObj(v.bg) ? v.bg : {};
  const out = { layout: VN_LAYOUTS.includes(v.layout) ? v.layout : VN_DEFAULTS.layout };
  const read = VN_READS.includes(v.read) ? v.read : 'scroll';
  for (const k of Object.keys(VN_RANGES)) out[k] = inRange(k, v[k]) ? v[k] : VN_DEFAULTS[k];
  return {
    stagePct: out.stagePct, layout: out.layout, sideW: out.sideW,
    statusPct: out.statusPct, buttonsPct: out.buttonsPct, figPct: out.figPct,
    // render.layoutCss와 같은 상한을 쓴다. 조건으로 숨거나 한 탭에 묶이는 그룹까지 세야 공용 CSS가 모든 턴을 덮는다.
    ...(schema.statusUI?.layout === 'tabs' && Array.isArray(schema.statusUI.groups) ? { statusTabs: schema.statusUI.groups.length } : {}),
    bg: {
      pattern: patternOk(b.pattern) ? b.pattern.trim() : VN_DEFAULTS.bg.pattern,
      places: isObj(b.places) ? { ...b.places } : {},
      times: Array.isArray(b.times) ? b.times.filter((t) => isObj(t) && filled(t.word) && filled(t.when)).map((t) => ({ word: t.word.trim(), when: t.when })) : [],
      placeVar: filled(b.placeVar) ? b.placeVar : null,
      weatherVar: filled(b.weatherVar) ? b.weatherVar : null,
      weather: isObj(b.weather) && Object.keys(b.weather).length ? { ...b.weather } : null,
      ...(isObj(b.fallback) ? { fallback: Object.fromEntries(['time', 'weather'].map((k) => [k, Array.isArray(b.fallback[k]) ? b.fallback[k].filter(filled).map((x) => x.trim()) : []])) } : {}),
    },
    ...(read !== 'scroll' ? { read } : {}), ...(isObj(v.fx) ? { fx: fxConfig(v.fx) } : {}), ...(bgmMod.tuneList(v.bgm).length ? { bgm: bgmMod.tuneList(v.bgm) } : {}),
    ...(require('./papers').hasLetters(schema) ? { letters: true } : {}),   // 손편지 (v1.73.0)
    ...(v.leave === false ? { leave: false } : {}),   // 떠난 사람 내려보내기 (v1.69.0) — 기본 켬
    ...(filled(v.css) ? { css: v.css } : {}), ...(isObj(v.names) ? { names: { ...v.names } } : {}),
    ...(Array.isArray(v.actions) ? { actions: v.actions.filter(filled) } : {}),
    ...(isObj(schema.stream) && schema.stream.on === true ? { cast: true, ...(filled(schema.stream.css) ? { castCss: schema.stream.css } : {}), ...(isObj(schema.stream.fx) ? { castFx: require('./castfx').fxConfig(schema.stream) } : {}) } : {}), ...(require('./achieve').achConfig(schema)?.sound || require('./papers').paperConfig(schema)?.sound ? { achSound: true } : {}), ...(require('./bond').bondConfig(schema)?.mark ? { ties: true } : {}), ...(asksOf(schema) ? { ask: true } : {}),   // 라이브 방송 (v1.42.0) · 업적 소리 (v1.63.0 — 켜고 끄는 단추를 세우려고)
  };
}

/** 갈림길이 있는 봇인가 (v1.71.0) — 없으면 대사창의 선택지 자리도 CSS도 안 싣는다 */
const asksOf = (schema) => [...(schema.rules?.events || []), ...(schema.rules?.randomEvents?.table || [])].some((e) => Array.isArray(e?.choices) && e.choices.length) || !!require('./choice').liveConfig(schema);

/** 움직임 (v1.37.0, vn.fx) — 켠 것만. 없는 봇은 가만히 선 그림 그대로다 */
const powerOk = (p) => typeof p === 'number' && p >= VN_POWER[0] && p <= VN_POWER[1];
function fxConfig(x) {
  return {
    breathe: x.breathe === true, enter: x.enter === true, drift: x.drift === true, power: powerOk(x.power) ? x.power : 1,
    sky: Array.isArray(x.sky) ? x.sky.filter((r) => isObj(r) && VN_SKIES.includes(r.fx) && filled(r.when)).map((r) => ({ fx: r.fx, when: r.when })) : [],
    indoor: Array.isArray(x.indoor) ? x.indoor.filter(filled).map((n) => n.trim()) : [],
    ...(isObj(x.mood) ? { mood: Object.fromEntries(VN_MOODS.map((k) => [k, Array.isArray(x.mood[k]) ? x.mood[k].filter(filled).map((n) => n.trim()) : []])) } : {}),
    ...(soundList(x.sound).length ? { sound: soundList(x.sound) } : {}),
  };
}
/** 표정 소리 (v1.43.0, vn.fx.sound) — { 소리 에셋 이름: [표정 …] } → [{ name, of }]. 적은 순서가 먼저다 */
const soundName = (n) => filled(n) && !/[{}()<>"'\\|:\r\n]/.test(n);
function soundList(x) {
  return isObj(x) ? Object.entries(x).filter(([n, l]) => soundName(n) && Array.isArray(l)).map(([n, l]) => ({ name: n.trim(), of: l.filter(filled).map((v) => v.trim()) })).filter((r) => r.of.length) : [];
}
/** 봇에 적은 소리 이름 → 카드에 있는 이름 그대로, 없으면 null. 리수는 이름에 확장자를 붙여 두기도 한다(se_pop.mp3) — 실존 대조 Set은 그림 확장자만 떼므로 여기서 맞춘다 (v1.43.1) */
const soundFile = (name, have) => { const b = String(name).replace(/\.mp3$/i, ''); return [name, b, `${b}.mp3`, `${b}.MP3`].find((n) => have?.has(n)) || null; };
/** 그림 이름 → 그 표정의 소리(카드에 있는 이름). 카드에 그 소리가 있을 때만(have) */
function soundOf(cfg, pack, name, have) {
  const list = cfg.fx?.sound, vals = list && pack ? Object.values(routeTag(pack, name) || {}) : [];
  for (const r of vals.length ? list : []) { const f = r.of.some((v) => vals.includes(v)) && soundFile(r.name, have); if (f) return f; }
  return null;
}
/** 그림 이름 → 표정 효과. 그 팩의 칸 값 가운데 하나라도 표(fx.mood)에 있으면 그 효과 — 모델에게 새로 시키는 것이 없다 */
function moodOf(cfg, pack, name) {
  const m = cfg.fx?.mood, vals = m && pack ? Object.values(routeTag(pack, name) || {}) : [];
  return vals.length ? VN_MOODS.find((k) => m[k].some((v) => vals.includes(v))) || null : null;
}
/** 이 상태에서 무대에 내릴 날씨 — 처음 참인 줄. 실내 장소면 없다 */
function skyFx(cfg, place, lookup) {
  if (!cfg.fx || cfg.fx.indoor.includes(String(place ?? '').trim())) return '';
  return bandOf(cfg.fx.sky.map((r) => ({ word: r.fx, when: r.when })), lookup)?.word || '';
}

/** 장소를 읽는 변수 — 따로 적은 것(지도 없는 봇) 먼저, 없으면 지도의 위치 변수 */
function placeVarOf(schema) {
  const own = schema?.vn?.bg?.placeVar;
  if (filled(own)) return own;
  const loc = schema?.map?.locVar;
  return filled(loc) ? loc : null;
}

/**
 * 검증 — 경로 `$.vn…`. 꺼 둔 절도 모양은 보되 경고는 켠 봇에만 낸다.
 * exprIds = 식에서 읽히는 이름 전부(변수 · 파생 · 노출). mapNames = 지도 장소 · 구역 이름 Set, 지도가 없으면 null.
 */
function validateVn(schema, { varsById, exprIds, mapNames, hasHour, packCount, err, warn, checkExpr }) {
  // 상태창 단추 칸들 (v1.49.0) — 늘 도는 자리를 빌린다. AI 규격서가 validate.js를 통째로 실어 128KB에 닿아 있다(test-aischema)
  const ui = schema?.statusUI;
  if (ui?.start != null && typeof ui.start !== 'boolean') err('$.statusUI.start', 'start는 true/false — 새 채팅의 인사말 밑에 상태창');
  if (ui?.panels != null && typeof ui.panels !== 'boolean') err('$.statusUI.panels', 'panels는 true/false — 상태창에 게임 패널 단추');
  if (ui?.hidePanelActions != null && typeof ui.hidePanelActions !== 'boolean') err('$.statusUI.hidePanelActions', 'hidePanelActions는 true/false — 태블릿 · 편성표에 있는 단추를 상태창에서 빼기');
  const v = schema?.vn;
  if (v == null) return;
  const P = '$.vn';
  if (!isObj(v)) { err(P, 'VN 무대(vn)는 객체여야 해요'); return; }
  if (typeof v.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  for (const [k, [lo, hi]] of Object.entries(VN_RANGES)) {
    if (v[k] != null && !inRange(k, v[k])) err(`${P}.${k}`, `${k}는 ${lo}~${hi} 숫자예요`);
  }
  if (v.layout != null && !VN_LAYOUTS.includes(v.layout)) err(`${P}.layout`, `배치는 ${VN_LAYOUTS.join(' · ')} 중 하나예요`);
  if (v.read != null && !VN_READS.includes(v.read)) err(`${P}.read`, `읽는 법은 ${VN_READS.join(' · ')} 중 하나예요`);
  if (v.leave != null && typeof v.leave !== 'boolean') err(`${P}.leave`, 'leave는 true/false — 떠난 사람을 무대에서 내려보내기');
  if (v.css != null && typeof v.css !== 'string') err(`${P}.css`, 'css는 문자열이에요 (.sim-vn-frame 안쪽만 꾸며요)');
  if (v.names != null && (!isObj(v.names) || Object.values(v.names).some((x) => typeof x !== 'string'))) err(`${P}.names`, 'names는 { "그림 이름의 인물 낱말": "보일 이름" }이에요');
  if (v.actions != null) {
    const ids = new Set((schema.actions || []).map((a) => a?.id));
    if (!Array.isArray(v.actions)) err(`${P}.actions`, 'actions는 액션 id 배열이에요 (전체화면 단추 칸)');
    else v.actions.forEach((id, i) => { if (!ids.has(id)) err(`${P}.actions[${i}]`, `'${id}'는 없는 액션 id예요`); });
  }
  const on = v.on === true;
  if (v.bgm != null) bgmMod.validateTunes(v.bgm, `${P}.bgm`, { exprIds, packIds: on ? new Set((schema.assets?.packs || []).map((p) => p?.id)) : null, err, warn, checkExpr });   // 배경음악 (v1.46.0)
  if (v.fx != null) validateFx(v.fx, `${P}.fx`, { exprIds, mapNames: on ? mapNames : null, slotVals: on ? new Set((schema.assets?.packs || []).flatMap((p) => (p?.slots || []).flatMap((s) => s?.values || []))) : null, err, warn, checkExpr });
  if (on && packCount === 0) warn(P, '에셋 팩이 없어요 — 인물 없이 배경만 나와요');

  if (v.bg != null && !isObj(v.bg)) { err(`${P}.bg`, '배경(bg)은 객체여야 해요'); return; }
  const b = v.bg || {};
  const B = `${P}.bg`;
  const pattern = b.pattern ?? VN_DEFAULTS.bg.pattern;
  if (!patternOk(pattern)) err(`${B}.pattern`, '배경 이름 꼴에는 {place} · {time} · {weather} 자리만 쓸 수 있어요');
  else if (on) {
    if (pattern.includes('{place}') && !mapNames && !filled(b.placeVar)) warn(`${B}.pattern`, '{place}를 읽을 곳이 없어요 — 지도나 장소 변수(placeVar)가 있어야 배경이 나와요');
    const rows = Array.isArray(b.times) ? b.times : [];   // 시각을 안 읽는 낱말뿐이면(낮 그림만 있는 봇) 시계가 없어도 된다 (v1.56.0)
    if (pattern.includes('{time}') && !hasHour && !(rows.length && rows.every((r) => !/\bhour\b/.test(String(r?.when ?? 'hour'))))) warn(`${B}.pattern`, '{time}을 쓰려면 시간 체계의 노출 이름(time.expose)에 hour가 있어야 해요');
  }
  const table = (k, name) => {
    if (b[k] == null) return;
    if (!isObj(b[k])) { err(`${B}.${k}`, `${name}는 { "이름": "낱말" } 객체여야 해요`); return; }
    for (const [key, w] of Object.entries(b[k])) {
      if (k === 'places' && Array.isArray(w)) {   // 상태마다 다른 그림 (v1.32.0)
        w.forEach((t, i) => {
          const p = `${B}.places.${key}[${i}]`;
          if (!isObj(t) || !filled(t.word)) err(p, '상태마다 다른 낱말은 [{ word, when }] 이에요');
          else checkExpr(t.when, `${p}.when`, exprIds, err, { allowRand: false });
        });
        if (on && mapNames && !mapNames.has(key)) warn(`${B}.${k}.${key}`, `'${key}'는 지도의 장소 · 구역 이름에 없어요`);
      } else if (!filled(w)) err(`${B}.${k}.${key}`, `'${key}'의 낱말이 비었어요 — 그림 이름에 들어갈 글자예요`);
      else if (k === 'places' && on && mapNames && !mapNames.has(key)) warn(`${B}.${k}.${key}`, `'${key}'는 지도의 장소 · 구역 이름에 없어요`);
    }
  };
  table('places', '장소 낱말 표');
  table('weather', '날씨 낱말 표');
  if (b.fallback != null && (!isObj(b.fallback) || Object.entries(b.fallback).some(([k, x]) => !['time', 'weather'].includes(k) || !Array.isArray(x) || x.some((w) => !filled(w))))) err(`${B}.fallback`, 'fallback은 { "time": ["day"], "weather": ["clear"] } — 그림이 없을 때 대신 찾을 낱말이에요');
  if (b.times != null) {
    if (!Array.isArray(b.times)) err(`${B}.times`, '시간대 띠는 [{ word, when }] 배열이어야 해요');
    else b.times.forEach((t, i) => {
      const p = `${B}.times[${i}]`;
      if (!isObj(t)) { err(p, '시간대 띠는 { word, when } 객체여야 해요'); return; }
      if (!filled(t.word)) err(`${p}.word`, '시간대 낱말(word)이 필요해요');
      checkExpr(t.when, `${p}.when`, exprIds, err, { allowRand: false });
    });
  }
  for (const [k, name] of [['placeVar', '장소 변수'], ['weatherVar', '날씨 변수']]) {
    if (b[k] == null) continue;
    if (typeof b[k] !== 'string' || !exprIds.has(b[k])) err(`${B}.${k}`, `${name} '${b[k]}'가 없어요`);
    else if (varsById?.[b[k]]?.type === 'list') err(`${B}.${k}`, `${name}는 값 하나여야 해요 (list는 안 돼요)`);
  }
}

function validateFx(x, P, { exprIds, mapNames, slotVals, err, warn, checkExpr }) {
  if (!isObj(x)) { err(P, '움직임(fx)은 { breathe, enter, drift, power, sky, indoor, mood, sound } 객체예요'); return; }
  if (x.sound != null) {
    if (!isObj(x.sound)) err(`${P}.sound`, '표정 소리(sound)는 { "소리 에셋 이름": [표정 이름, …] } 객체예요');
    else for (const [n, list] of Object.entries(x.sound)) {
      if (!soundName(n)) err(`${P}.sound.${n}`, '소리 이름은 카드 추가 에셋에 넣은 이름 그대로예요 — 괄호 · 따옴표 · 콜론은 못 써요');
      else if (!Array.isArray(list) || list.some((v) => !filled(v))) err(`${P}.sound.${n}`, `${n}은 이 소리를 낼 표정 이름(에셋 팩의 칸 값) 배열이에요`);
      else if (slotVals?.size) list.forEach((v, i) => { if (!slotVals.has(v.trim())) warn(`${P}.sound.${n}[${i}]`, `'${v}'는 에셋 팩의 칸 값에 없어요`); });
    }
  }
  if (x.mood != null) {
    if (!isObj(x.mood)) err(`${P}.mood`, `표정 효과(mood)는 { ${VN_MOODS.join(', ')} } 객체예요 — 값은 표정 이름 배열`);
    else for (const [k, list] of Object.entries(x.mood)) {
      if (!VN_MOODS.includes(k)) err(`${P}.mood.${k}`, `표정 효과는 ${VN_MOODS.join(' · ')} 넷이에요`);
      else if (!Array.isArray(list) || list.some((n) => !filled(n))) err(`${P}.mood.${k}`, `${k}는 표정 이름(에셋 팩의 칸 값) 배열이에요`);
      else if (slotVals?.size) list.forEach((n, i) => { if (!slotVals.has(n.trim())) warn(`${P}.mood.${k}[${i}]`, `'${n}'는 에셋 팩의 칸 값에 없어요`); });
    }
  }
  for (const k of ['breathe', 'enter', 'drift']) if (x[k] != null && typeof x[k] !== 'boolean') err(`${P}.${k}`, `${k}는 true/false예요`);
  if (x.power != null && !powerOk(x.power)) err(`${P}.power`, `움직임 세기(power)는 ${VN_POWER.join('~')} 숫자예요 (1 = 보통)`);
  if (x.sky != null) {
    if (!Array.isArray(x.sky)) err(`${P}.sky`, `날씨 효과(sky)는 [{ fx: "${VN_SKIES.join(' | ')}", when }] 배열이에요`);
    else x.sky.forEach((r, i) => {
      if (!isObj(r) || !VN_SKIES.includes(r.fx)) { err(`${P}.sky[${i}].fx`, `날씨 효과는 ${VN_SKIES.join(' · ')} 중 하나예요`); return; }
      checkExpr(r.when, `${P}.sky[${i}].when`, exprIds, err, { allowRand: false });
    });
  }
  if (x.indoor != null) {
    if (!Array.isArray(x.indoor) || x.indoor.some((n) => !filled(n))) err(`${P}.indoor`, 'indoor는 비와 눈이 안 내릴 장소 이름 배열이에요');
    else if (mapNames) x.indoor.forEach((n, i) => { if (!mapNames.has(n.trim())) warn(`${P}.indoor[${i}]`, `'${n}'는 지도의 장소 · 구역 이름에 없어요`); });
  }
}

/** 상태 → 배경 낱말 셋. 못 정한 단계는 빈 글 — 이름이 거기서 잘린다 */
function bgWords(cfg, { placeName, lookup, weatherValue }) {
  const b = cfg.bg;
  const band = bandOf(b.times, lookup);
  const w = String(weatherValue ?? '').trim();
  return {
    place: placeWord(b.places, String(placeName ?? '').trim(), lookup),
    time: band ? band.word : '',
    weather: b.weather ? wordIn(b.weather, w) : w.toLowerCase(),
  };
}

/** 상태 하나 → { place: 장소 이름, words: 배경 낱말 }. 지도가 있으면 지도가 푼 이름(별칭 · 품은 이름)을 쓴다 */
function stateScene(schema, cfg, state, { makeLookup, mapView }) {
  const lookup = makeLookup(schema, state.vars);
  const read = (id) => { try { return id ? lookup(id) : null; } catch (e) { return null; } };
  let place = String(read(placeVarOf(schema)) ?? '').trim();
  if (isObj(schema.map)) place = mapView(schema, state, makeLookup)?.here?.name ?? place;
  return { place, words: bgWords(cfg, { placeName: place, lookup, weatherValue: read(cfg.bg.weatherVar) }), ...(cfg.fx ? { sky: skyFx(cfg, place, lookup) } : {}), ...(cfg.bgm ? { tune: bgmMod.tuneOf(cfg.bgm, lookup) } : {}) };
}

// ── 단추가 먼저 옮긴 턴 (v1.77.1) ── [하루 마감] 같은 단추는 답을 쓰기 전에 장소와 시계를 옮긴다. 글은 대개 옮기기 전의 장면에서 시작하니,
// 전송 단계가 그 앞을 적어 두고(meta.vnFrom) 보조에게 시작 장소를 묻는다. 하루를 넘긴 글은 이튿날 아침이 오기 전까지 전날의 시간과 날씨로 그린다.
const DAWN = 300, NIGHT = 22 * 60;   // 하루가 바뀌는 때(새벽 5시) · 잠드는 때(밤 10시)
const dayOf = (e) => Math.floor((e - DAWN) / MIN_PER_DAY) * MIN_PER_DAY + DAWN;
/** 새벽을 지나며 세 시간 넘게 건너뛰었나 — 자정을 몇 분 넘긴 대화나 낮에 몇 시간 일한 것은 아니다 */
const sleptOver = (a, b) => typeof a === 'number' && typeof b === 'number' && b - a >= 180 && dayOf(b) > dayOf(a);
/** 전송 전 → 후 — 장소가 바뀌었거나 하루를 넘겼으면 { place, slept?: 그때 시계 }, 아니면 null */
function leftBehind(schema, before, after, makeLookup) {
  const pv = vnConfig(schema) && placeVarOf(schema);
  if (!pv || after.meta?.ffRan?.days > 0) return null;   // ⏩ 빨리 가기는 도착한 날부터 쓴다
  const at = (s) => { try { return String(makeLookup(schema, s.vars)(pv) ?? ''); } catch { return ''; } }, place = at(before), slept = sleptOver(before.vars[EPOCH_KEY], after.vars[EPOCH_KEY]);
  return place && (slept || place !== at(after)) ? { place, ...(slept ? { slept: before.vars[EPOCH_KEY] } : {}) } : null;
}
/** 그릴 때 쓰는 같은 것 → { leftAt: 누르기 전 시계, slept: 하루를 넘겼으면 그 시계, skipped: ⏩로 건너뛰었나 } */
function leftClock(left, sent) {
  const at = left?.vars[EPOCH_KEY] ?? null, skipped = sent?.meta?.ffRan?.days > 0;
  return { leftAt: at, skipped, slept: !skipped && sleptOver(at, sent?.vars[EPOCH_KEY]) ? at : null };
}
/** 장소와 시계만 바꾼 사본 — 이름을 무대 지시로 풀지 않는다 */
const stateAt = (schema, state, place, epoch = null) => ({ ...state, vars: { ...state.vars, [placeVarOf(schema)]: place, ...(epoch != null ? { [EPOCH_KEY]: epoch } : {}) } });

/** 동선 줄마다 전날의 시계 { at } — 시각이 아침으로 되돌아간 줄부터 { over }, 시각이 없으면 {} */
function eveTimes(rows, left) {
  let t = left, over = false;
  return rows.map((r) => {
    if (over) return { over };
    if (!r?.time) return {};
    const [h, m] = r.time.split(':').map(Number), at = dayOf(left) + ((h * 60 + m - DAWN + MIN_PER_DAY) % MIN_PER_DAY);
    if (at >= t - 30) return { at: (t = Math.max(t, at)) };
    return (over = h < 12) ? { over } : {};
  });
}

const DATE_RE = /^[\s#*_>~\[(《【-]*(?:이튿날|다음\s?날|날이\s?(?:밝|새)|(?:\d{1,4}년\s*)?\d{1,2}월\s*\d{1,2}일[^.!?\n]{0,12}(?:아침|새벽|오전)|(?:the\s+)?next\s+(?:day|morning))/i;
const WAKE_RE = /이튿날|다음\s?날|(?<!내일\s?|다음\s?날\s?)(?:아침|새벽)|동이\s?트|날이\s?(?:밝|새)|눈을\s?(?:떴|뜨)|잠에서\s?깨|morning|woke/i;
/**
 * 하루를 넘긴 글에서 이튿날이 시작되는 줄의 자리 — 글이 처음부터 이튿날이면 -1, 모르면 null.
 * 구분선 바로 뒤의 글이 아침을 말하거나, 문단이 날짜와 아침으로 시작하면 거기다. 둘 다 없으면 동선의 시각이 되돌아가는 사이의 구분선.
 */
function dawnLine(text, lines, left) {
  if (/⟦(?:무대|stage)[ \t]*[:：]/i.test(text)) return null;   // 직접 쓴 무대 지시가 우선이다
  let pos = 0, fence = null, told = false, turn = null, near = 0, opens = false, strong = null, weak = null;   // opens = 첫 줄이 날짜와 아침이다 — 뒤에 또 나오면 첫 줄은 전날의 날짜였다
  const turns = [];
  for (const line of text.split('\n')) {
    const from = pos, f = FENCE_RE.exec(line);
    pos += line.length + 1;
    if (fence || f) { if (!fence) fence = f[1]; else if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null; continue; }
    if (TURN_RE.test(line)) { if (told) { turn = from; near = 3; turns.push(from); } continue; }
    const said = narration(line).trim();
    if (!/[가-힣A-Za-z]/.test(line.replace(/<[^<>]*>/g, ''))) continue;
    if (strong == null && DATE_RE.test(said)) { if (told) strong = near ? turn : from; else opens = true; }
    else if (weak == null && near && WAKE_RE.test(said.slice(0, 80))) weak = turn;
    told = true;
    if (near) near--;
  }
  if (strong != null || opens || weak != null) return strong ?? (opens ? -1 : weak);
  const at = [...(lines || [])].sort((a, b) => a[0] - b[0]), k = eveTimes(at.map((x) => x[1]), left).findIndex((x) => x.over);
  return k < 0 ? null : turns.filter((x) => x < at[k][0] && (!k || x > at[k - 1][0])).pop() ?? null;
}

// ── 무대 지시 (v1.38.0) ── 글에 적은 한 줄 `⟦무대: 호수 공원 | 눈 | 22시⟧`부터 무대가 그 장면이 된다. **화면에만 듣는다** — 상태는 안 바꾸고,
// 모델에게 보낼 때는 뺀다(dropCues). 배경 · 날씨를 진행 없이 구경할 때, 정해 둔 장면을 쓸 때. 모델에게 가르치지 않는다 — 장소는 상태가 정한다.
const CUE_RE = /^[ \t]*⟦(?:무대|stage)[ \t]*[:：][ \t]*([^⟦⟧\n]*[^⟦⟧\s])[ \t]*⟧[ \t]*$/i;
const CUE_HOURS = { 새벽: 6, 아침: 8, 낮: 12, 저녁: 18, 밤: 22 };
const dropCues = (t) => (typeof t === 'string' && t.includes('⟦') ? t.replace(/^[ \t]*⟦(?:무대|stage)[ \t]*[:：][^⟦⟧\n]*⟧[ \t]*\n?/gim, '').replace(/⟦(?:무대|stage)[ \t]*[:：][^⟦⟧\n]*⟧[ \t]?/gi, '') : t);
/** 지시에서 퇴장을 떼어 낸다 (v1.69.0) — `초텐쨩 퇴장` · `퇴장 초텐쨩` · `모두 퇴장` → { spec: 나머지, out: [이름…] | null } */
const OUT_RE = /^(?:퇴장\s*[:：]?\s*(\S.*)|(\S.*?)\s*퇴장)$/;
function cueOuts(spec) {
  const parts = String(spec).split('|').map((x) => x.trim()).filter(Boolean), out = parts.map((t) => OUT_RE.exec(t)).filter(Boolean).flatMap((m) => (m[1] || m[2]).split(/[,，·]/)).map((x) => x.trim()).filter(Boolean);
  return { spec: parts.filter((t) => !OUT_RE.test(t)).join(' | '), out: out.length ? out : null };
}
/** 지시 하나를 얹은 상태 (사본) — 칸은 |로 나눈다: 장소 · 날씨 값 · 22시(22:30, 밤) · 변수=값. 안 적은 것은 그대로 */
function cueState(schema, cfg, state, spec) {
  const vars = { ...state.vars }, byId = new Map((schema.vars || []).map((v) => [v?.id, v]));
  const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
  const wv = byId.get(cfg.bg.weatherVar), pv = byId.get(placeVarOf(schema)), tc = timeConfig(schema);
  for (const t of cueOuts(spec).spec.split('|').map((x) => x.trim()).filter(Boolean)) {
    const set = /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(t), clock = /^(\d{1,2})(?::(\d{2})|\s*시)$/.exec(t);
    if (set) {
      const v = byId.get(set[1]), n = Number(set[2]);
      if (v) vars[v.id] = v.type === 'bool' ? /^(true|1|참)$/.test(set[2]) : typeof v.init === 'number' && isFinite(n) ? n : set[2];
    } else if (clock || own(CUE_HOURS, t)) {
      const h = clock ? Number(clock[1]) % 24 : CUE_HOURS[t], e = vars[EPOCH_KEY] ?? tc?.startEpoch;
      if (tc) vars[EPOCH_KEY] = Math.floor(e / MIN_PER_DAY) * MIN_PER_DAY + h * 60 + Number(clock?.[2] || 0);
    } else if (wv && (own(cfg.bg.weather, t) || (wv.enum || []).includes(t))) vars[wv.id] = t;
    else if (pv) vars[pv.id] = t;
  }
  return { ...state, vars };
}

/**
 * 이름 후보 — 다 채운 이름부터 끝 단계를 하나씩 뗀 것까지. 빈 단계를 만나면 그 뒤는 버린다.
 * fallback(v1.32.0) = 그림이 없을 때 대신 찾을 시간 · 날씨 낱말. 날씨를 먼저 바꿔 보고 그다음 시간 — 비 오는 밤이면 맑은 밤, 그다음 낮.
 * 장소만 남은 이름(bg.dock)은 늘 맨 끝이다.
 */
function bgCandidates(pattern, words, fallback = null) {
  if (!fallback || !words?.place) return plainCandidates(pattern, words);
  const all = [], last = plainCandidates(pattern, { place: words.place });
  for (const time of [words.time, ...(fallback.time || [])]) for (const weather of [words.weather, ...(fallback.weather || [])]) all.push(...plainCandidates(pattern, { place: words.place, time, weather }));
  return [...new Set([...all.filter((n) => !last.includes(n)), ...last])];
}
function plainCandidates(pattern, words) {
  const steps = [...pattern.matchAll(STEP_RE)];
  if (!steps.length) return [pattern];
  const out = [];
  let name = '', last = 0;
  for (const m of steps) {
    const w = words[m[1]];
    if (!w) return out;
    name += pattern.slice(last, m.index) + w;
    last = m.index + m[0].length;
    out.unshift(name);
  }
  out[0] += pattern.slice(last);   // 꼬리 글은 다 채운 이름에만
  return out;
}

/** 실물에 있는 첫 후보. assetSet이 null(이름을 못 읽는 환경)이면 첫 후보를 믿는다 */
function pickBg(candidates, assetSet) {
  if (!assetSet) return candidates[0] ?? null;
  return candidates.find((n) => assetSet.has(n)) ?? null;
}

/** 장소 이름 하나 → 지금 시간 · 날씨에 맞는 그 장소의 배경 그림 이름 (v1.34.0, 지도의 placeBg). VN이 꺼졌거나 그림이 없으면 null */
function placeBgName(schema, state, placeName, { set, picks }, makeLookup) {
  const cfg = vnConfig(schema);
  if (!cfg) return null;
  const lookup = makeLookup(schema, state.vars);
  let weatherValue = null;
  try { weatherValue = cfg.bg.weatherVar ? lookup(cfg.bg.weatherVar) : null; } catch (e) { /* 날씨 없이 찾는다 */ }
  const name = pickBg(bgCandidates(cfg.bg.pattern, bgWords(cfg, { placeName, lookup, weatherValue }), cfg.bg.fallback), set);
  return name == null ? null : picks?.get(name)?.[0] ?? name;
}

// ── 컷 뽑기 ──────────────────────────────────────────────────
// 컷 = 본문의 팩 태그 하나, 또는 장소가 바뀐 자리 하나. 저장된 글은 안 고친다 — 화면 출력에만 표식을 넣는다.
// 태그는 지우지 않고 감싸 남긴다: 스크롤 애니메이션이 없는 브라우저는 CSS가 무대를 감추고 이 글 속 그림을 보인다.

const TOKEN_RE = /\{([a-zA-Z0-9_]+)\}/g;
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tidy = (s) => String(s).replace(/\s+/g, ' ').trim();   // 이름의 연속 공백 — 어댑터 display 훅의 정규화와 같다

/** 팩 format → 태그 정규식. keys = 잡은 자리 이름(name 또는 칸 id). `<img=` 꼴은 `<mimg=`도 받는다 */
function tagPatterns(packs) {
  const out = [];
  for (const pack of packs || []) {
    const f = String(pack.format || '');
    const toks = [...f.matchAll(TOKEN_RE)];
    if (!toks.length) continue;
    let body = '', last = 0;
    for (const t of toks) {
      const end = t.index + t[0].length;
      body += escRe(f.slice(last, t.index)) + (end < f.length ? '([^"<>{}\\n]+?)' : '([^"<>{}\\s]+)');
      last = end;
    }
    body += escRe(f.slice(last));
    out.push({ re: new RegExp(body.replace(/^<img=/, '<m?img='), 'g'), keys: toks.map((t) => t[1]), pack });
  }
  return out;
}

/** 칸이 받는 값 — who 칸은 팩 인물 전부 */
const slotValues = (pack, s) => (s.id === 'who' ? packChars(pack) : s.values || []);
const knownValue = (pack, s, v) => slotValues(pack, s).find((x) => String(x).toLowerCase() === v.toLowerCase());

/**
 * 이름을 팩 칸에 맞춘다 → { choice, cost } 또는 null. cost 0 = 모든 칸이 아는 값.
 * 값 안에 구분자가 들어 있을 수 있어(sep=' ', 'Lim Seol-hee') 쪼개지 않고 아는 값부터 맞춰 본다.
 * 모르는 값(1) · 빠진 필수 칸(2)은 봐주되 — 실물에 맞추는 건 폴백 사다리 몫 — 인물은 아는 이름이어야 한다.
 */
function matchName(pack, name) {
  const slots = pack.slots || [];
  const sep = pack.sep ?? '_';
  let best = null;
  const walk = (i, rest, picked, cost, known) => {
    if (best && cost >= best.cost) return;
    if (i === slots.length) {
      if (rest == null && known) best = { cost, picked };
      return;
    }
    const s = slots[i];
    if (rest != null) {
      for (const v of slotValues(pack, s)) {
        const t = String(v);
        if (!t || rest.slice(0, t.length).toLowerCase() !== t.toLowerCase()) continue;
        const after = rest.slice(t.length);
        if (after === '') walk(i + 1, null, [...picked, [s.id, v]], cost, true);
        else if (after.startsWith(sep)) walk(i + 1, after.slice(sep.length), [...picked, [s.id, v]], cost, true);
      }
      if (s.id !== 'who') {   // 모르는 값 — 구분자 하나까지, 또는 남은 전부
        const at = sep ? rest.indexOf(sep) : -1;
        if (at > 0) walk(i + 1, rest.slice(at + sep.length), [...picked, [s.id, rest.slice(0, at)]], cost + 1, known);
        if (rest) walk(i + 1, null, [...picked, [s.id, rest]], cost + 1, known);
      }
    }
    if (s.id !== 'who') walk(i + 1, rest, picked, cost + (s.optional ? 0 : 2), known);
  };
  walk(0, tidy(name), [], 0, false);
  return best && { choice: Object.fromEntries(best.picked), cost: best.cost };
}

function routeTag(pack, name) {
  return matchName(pack, name)?.choice ?? null;
}

/** 태그 하나 → 컷 (맞는 팩이 없으면 null). 후보 팩은 칸이 잘 맞는 순서 — 앞 팩의 사다리가 뒷 팩의 선택을 삼키지 않게 */
function cutOf(cands, assetSet) {
  const fits = [];
  for (const { pack, keys, groups } of cands) {
    const at = keys.indexOf('name');
    if (at >= 0) {
      const m = matchName(pack, groups[at]);
      if (m) fits.push({ pack, ...m });
      continue;
    }
    // 칸 자리로 쓴 format (`<char-noz emotion="{emo}">`) — 태그 모양 자체가 이 팩의 것이다
    const choice = {};
    let cost = 0, ok = true;
    for (const s of pack.slots || []) {
      const k = keys.indexOf(s.id);
      if (k < 0) { if (s.id === 'who') ok = false; else if (!s.optional) cost += 2; continue; }
      const v = tidy(groups[k]);
      const kv = knownValue(pack, s, v);
      if (kv == null) { if (s.id === 'who') ok = false; cost++; }
      choice[s.id] = kv ?? v;
    }
    if (ok) fits.push({ pack, choice, cost });
  }
  if (!fits.length) return null;
  fits.sort((a, b) => a.cost - b.cost);
  let hit = fits[0], name = null;
  for (const f of fits) {
    const r = resolveInPack(f.pack, f.choice, assetSet);
    if (r) { hit = f; name = r.name; break; }
  }
  return { kind: 'img', pack: hit.pack.id, who: hit.choice.who ?? packChars(hit.pack)[0] ?? hit.pack.id, name };
}

const markOf = (i) => `<span class="sim-vn-m sim-vn-s-${i}"></span>`;
const cutBlock = (marks) => (marks ? `<div class="sim-vn-cut">${marks}</div>` : '');
const FENCE_RE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const BOX_RE = /<(\/?)(div|table|section|article|aside|details|blockquote|center|ul|ol)\b[^<>]*>/gi;
/** 떼어 내면 깨지는 줄 — HTML 블록 · 표 */
const SOLID_RE = /^\s{0,3}(?:\||<!--|<\/?(?!(?:m?img|span|b|i|em|strong|q|font|u|s|small|br|ruby|mark|a|code|sub|sup)\b)[a-z])/i;

/**
 * 본문이 틀을 깨지 않게 다듬는다. 안 닫힌 <div> 하나면 틀을 닫는 </div>가 그걸 닫는 데 쓰여 상태창이 대사창 자리로 들어온다 —
 * 생성 중인 글은 상자를 다 쓸 때까지 늘 그렇다. 안 닫힌 것(<div> · <table> · 코드 울타리 · 주석 · <style>)은 닫고, 남는 닫기는 뺀다.
 */
function balanceHtml(text) {
  // 여는 줄에 `가 또 있으면 울타리가 아니다(v1.59.0) — 한 줄 ```글```을 울타리로 보면 글 끝에 닫는 줄을 붙여, 그 뒤의 상태창과 단추가 코드가 됐다
  const RE = /(^|\n)( {0,3})(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})[^\n]*|`[^`\n]+`|<!--[\s\S]*?(-->|$)|<(style|script|textarea)\b[^>]*>[\s\S]*?(<\/\5\s*>|$)|<(\/?)(div|table)\b[^<>]*>/gi;
  let out = '', last = 0, m, fence = '';
  const open = [];
  while ((m = RE.exec(text))) {
    if (m[3]) {   // 코드 울타리 — 닫는 줄까지 통째로 건너뛴다
      const end = new RegExp(`\\n {0,3}${m[3][0]}{${m[3].length},}[ \\t]*(?=\\n|$)`, 'g');
      end.lastIndex = m.index + m[0].length;
      const e = end.exec(text);
      if (!e) { fence = `\n${m[3]}`; break; }
      RE.lastIndex = e.index + e[0].length;
    } else if (m[8]) {
      const tag = m[8].toLowerCase();
      if (!m[7]) { open.push(tag); continue; }
      const at = open.lastIndexOf(tag), wall = tag === 'div' ? open.lastIndexOf('table') : -1;   // 표 안에서 표 밖의 상자는 못 닫는다
      if (at > wall) open.length = at;
      else { out += text.slice(last, m.index); last = m.index + m[0].length; }
    } else if (m[0].startsWith('<!--') && !m[4]) fence = '-->';
    else if (m[5] && !m[6]) fence = `</${m[5]}>`;
  }
  out += text.slice(last);
  if (!fence) out = out.replace(/<(?=\/?[a-z][^<>]*$)(?![^<>]*\s[<>=]\s)/i, (lt, i, all) => (/^<\/?[a-z][\w-]*(?:\s+[\w-]+\s*(?:=|$)|\/?$)/i.test(all.slice(i)) ? '&lt;' : lt));   // 쓰다 만 태그
  return out + fence + (open.length ? '\n\n' + open.reverse().map((t) => `</${t}>`).join('') : '');
}

// 저장된 인용은 차례대로 한 번씩만 쓴다. 한 줄에 도착지가 여럿이면 그릴 글에서만 줄을 나눈다.
// 그림 · 퇴장 · 클릭 읽기가 모두 이 글의 같은 위치를 쓴다. 직접 넣은 무대 지시가 우선이다.
function moveLines(text, moves) {
  if (!Array.isArray(moves) || !moves.length || moves.length > VN_MAX_MOVES || /⟦(?:무대|stage)[ \t]*[:：]/i.test(text)) return null;
  const lines = new Map(), parts = [];
  let cursor = 0, last = 0;
  for (const row of moves) {
    if (typeof row?.anchor !== 'string' || !row.anchor.trim() || typeof row.place !== 'string') return null;
    // 공백 차이만 허용하고, 이전 인용의 끝에서 검색을 재개한다. 앞부분만 맞거나 겹치는 인용은 쓰지 않는다.
    const re = new RegExp(escRe(row.anchor.trim()).replace(/\s+/g, '\\s+'), 'g');
    re.lastIndex = cursor;
    const hit = re.exec(text);
    if (!hit) return null;
    const pos = hit.index, start = text.lastIndexOf('\n', pos - 1) + 1;
    const before = text.slice(start, pos);
    if (/<[^<>]*$/.test(before)) return null;   // 태그 속성은 본문이 아니다
    // 직전 문장은 이전 배경에 남긴다. 한 문장에서 또 이동하면 다음 도착 구절 앞을 쓴다.
    let cut = start;
    for (const m of before.matchAll(/[.!?…。！？]["'”’」』)）]*[ \t]+/g)) cut = start + m.index + m[0].length;
    if (cut < cursor) cut = pos;
    if (cut > start) {
      const prefix = text.slice(start, cut);
      // 그림 태그는 통째로 남긴다. 서식이나 코드 안에 블록을 끼워 넣지 않는다.
      const plain = prefix.replace(/<m?img\b[^<>]*>|(\*{1,3}|_{1,3}|~~|\x60{1,2})[^*_\x60~]+?\1/gi, '');
      if (SOLID_RE.test(prefix) || /[<>\x60*_\[\]~]/.test(plain)) {
        if (start < cursor) return null;
        cut = start;   // 첫 이동이면 기존처럼 줄 앞에 둔다
      } else {
        parts.push(text.slice(last, cut));
        last = cut;
      }
    }
    lines.set(cut + parts.length, row);
    cursor = re.lastIndex;
  }
  return { lines, text: parts.length ? [...parts, text.slice(last)].join('\n') : text };
}

/**
 * 이 글에서 누가 언제 내려가나 (v1.69.0) → { pics: Map(그림 번호 → 사람들), turns: Map(구분선 · 지시 줄의 자리 → 사람들), move: 장소 이동에서 내려갈 사람들 | null, swap: 새 장소로 바뀌는 구분선의 자리 | null }.
 * to = 글이 시작하기 전에 이미 옮겨 간 장소(단추로 떠난 턴). 모델은 떠나는 장면부터 쓰곤 한다 — 첫 구분선 앞의 서술에는 그 장소가 없고 바로 뒤에는 있으면, 그 구분선이 도착한 자리다.
 */
function exitsOf(text, hits, moveEnd, names, { here = [], live = false, max = 2, to = null }, moves) {
  let bare = text;   // 그림 태그 자리는 빈칸으로 — 자리는 그대로
  for (const h of hits) bare = bare.slice(0, h.start) + ' '.repeat(h.end - h.start) + bare.slice(h.end);
  const people = [...new Set([...here, ...hits.map((h) => h.cut.who)])].map((w) => [w, String(names?.[w] || w)]).filter(([, n]) => n), events = [], at = [];
  const put = (e, x) => { events.push(e); at.push(x); };
  let pos = 0, fence = null, k = 0, swap = null, past = false, near = false;   // past = 첫 구분선을 지났다, near = 바로 다음 장면이다
  for (const line of bare.split('\n')) {
    const from = pos, end = pos + line.length, f = FENCE_RE.exec(line);
    pos = end + 1;
    if (fence || f) { if (!fence) fence = f[1]; else if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null; continue; }
    if (TURN_RE.test(line) || CUE_RE.test(line)) {
      put({ k: 'turn' }, { line: from });
      near = !past; past = true;
      if (swap == null && near && to) swap = { line: from };
      continue;
    }
    if (moves?.has(from)) put({ k: 'turn' }, { line: from });
    const said = narration(line);
    if (said.trim() || line.trim()) put({ k: 'say', of: people.filter(([, n]) => said.includes(n)).map(([w]) => w) }, {});
    if (to && said.includes(to)) { if (!past) to = null; else if (near && swap) swap.ok = true; }
    for (; k < hits.length && hits[k].start <= end; k++) if (hits[k].start >= from) put({ k: 'img', who: hits[k].cut.who }, { pic: k });
    if (moveEnd > from && moveEnd <= end) put({ k: 'turn' }, { move: true });
  }
  const plan = exitPlan(events, { max, here, live }), res = { pics: new Map(), turns: new Map(), move: null, swap: swap?.ok ? swap.line : null };
  for (const [i, who] of plan) { const x = at[i]; if (x.pic != null) res.pics.set(x.pic, who); else if (x.move) res.move = who; else res.turns.set(x.line, who); }
  return res;
}

/**
 * 본문에서 컷을 뽑고 표식 · 감싸개를 넣은 글을 돌려준다. 컷 번호 = 본문에 나온 순서 = 무대 층 번호.
 *   · 태그는 그 줄 앞의 제 블록(<div>)으로 떼어 감싼다. 봇 정규식이 태그를 <div> · <table>로 바꿔도 감싸개 안에 남는다
 *     (<p> 안이면 브라우저가 거기서 문단을 닫아 감싸개 밖으로 나오고, 무대와 글 속에 두 번 보인다).
 *   · 표식은 높이 0인 제 블록 — 다음 줄을 한 글자도 안 바꾸니 마크다운도, 줄 단위 봇 정규식도 그대로다. 글 뒤에 온 태그의 표식만 제자리.
 *   · 모델이 쓴 상자(<div>…) · 표 안에서는 줄을 쪼개지 않고 제자리에 넣는다. 코드 울타리 안은 글자라 안 건드린다.
 *   · 배경 컷 → 인용(anchor)이 든 문단 뒤. 이게 첫 컷이면 시작 층({kind:'start'}, 표식 없음)을 앞에 둔다 —
 *     층 0은 처음부터 보이므로 그냥 두면 새 장소가 미리 보인다.
 *   · 첫 컷이 움직이거나 소리 나는 표정(wake)이고 앞에 서술이 있으면 여는 층({kind:'lead'}, 표식 없음)을 앞에 둔다 (v1.50.2) — 그림은 서술부터 서 있되,
 *     동작과 소리는 그 대사에 닿았을 때. 층 하나로 두면 스크롤이 대사에 닿아도 '그림이 바뀐 순간'이 없어 조용히 지나간다.
 *   · 장면이 바뀌는 줄(구분선)에서 내려갈 사람이 있으면 사람만 내려가는 컷({kind:'leave'}, v1.69.0) — 바로 뒤가 그림이면 그 그림과 한 장면. 컷의 out = 그때 내려가는 사람들.
 *   · 실물에 못 맞춘 그림과 상한을 넘은 그림은 컷이 아니다 — 글 속 그림으로 남는다(무대에도 글에도 없는 그림이 안 생기게).
 *   · slept = 하루를 넘긴 턴의, 단추를 누르기 전 시계 (v1.77.1). 이튿날이 시작되는 자리의 컷에 dawn이 붙는다. 돌려주는 dawn이 -1이면 글이 처음부터 이튿날이다.
 */
function extractCuts(source, packs, { anchor, assetSet, names, wake, exits = null, sceneMoves = null, slept = null }) {
  const route = moveLines(source, sceneMoves), text = route?.text ?? source, moves = route?.lines;
  const dawn = slept == null ? null : dawnLine(text, moves, slept), splits = dawn != null && dawn >= 0;
  if (splits && exits) exits = { ...exits, to: null };   // 배경은 아침이 오는 자리에서 바뀐다
  const byStart = new Map();
  for (const { re, keys, pack } of tagPatterns(packs)) {
    for (const m of text.matchAll(re)) {
      const cur = byStart.get(m.index);
      const cand = { pack, keys, groups: m.slice(1) };
      if (!cur) byStart.set(m.index, { start: m.index, end: m.index + m[0].length, cands: [cand] });
      else if (cur.end === m.index + m[0].length) cur.cands.push(cand);
    }
  }
  const hits = [];
  for (const h of [...byStart.values()].sort((a, b) => a.start - b.start)) {
    if (hits.length === VN_MAX_CUTS - 2) break;   // 시작 층과 배경 컷 몫
    if (hits.length && h.start < hits[hits.length - 1].end) continue;
    const cut = cutOf(h.cands, assetSet);
    if (cut && cut.name != null) hits.push({ ...h, cut });
  }
  const at = moves ? -1 : findAnchor(text, anchor);
  if (!moves && !hits.length && at < 0 && !splits && !/⟦(?:무대|stage)/i.test(text) && !exits?.here?.length) return { text, cuts: [], ...(slept != null ? { dawn } : {}) };
  let moveEnd = -1;
  if (at >= 0) {
    const gap = /\n[ \t]*\n/.exec(text.slice(at));
    moveEnd = text.slice(0, gap ? at + gap.index : text.length).trimEnd().length;
  }

  const plan = exits ? exitsOf(text, hits, moveEnd, names, exits, moves) : null;   // 떠난 사람 (v1.69.0)
  hits.forEach((h, k) => { const who = plan?.pics.get(k); if (who) h.cut = { ...h.cut, out: who }; });

  const cuts = [], out = [];
  let turn = null;   // 장면이 바뀌는 줄을 지났다 — 바로 다음이 그림이면 그 그림과, 글이면 사람만 내려가는 컷으로
  let gapDue = false, pos = 0, depth = 0, fence = null, moveDue = false, cue = null;
  const push = (line) => { if (gapDue && line.trim()) out.push(''); gapDue = false; out.push(line); };
  const block = (html) => { if (out.length && out[out.length - 1].trim()) out.push(''); gapDue = false; out.push(html); gapDue = true; };
  const add = (cut) => { cuts.push(cut); return markOf(cuts.length - 1); };
  /** 새 장면이 글 뒤에서 시작하면 그 앞은 시작 층 — 층 0은 처음부터 보이므로 그냥 두면 새 장소가 미리 보인다 */
  const lead = () => { if (!cuts.length && out.some((l) => l.trim())) cuts.push({ kind: 'start' }); };
  const flushCue = () => { if (cue == null) return; lead(); const c = cue; cue = null; block(cutBlock(add({ kind: c.cue == null && !c.atPlace ? 'leave' : 'move', ...c }))); };
  const flushTurn = () => { if (!turn) return; lead(); const t = turn; turn = null; block(cutBlock(add({ kind: 'leave', ...t }))); };
  const whoIs = (n) => (/^(?:모두|전부|다)$/.test(n) ? ['*'] : [n, ...Object.keys(names || {}).filter((k) => names[k] === n)]);
  const cueOf = (said, from) => { const c = cueOuts(said), who = [...(c.out || []).flatMap(whoIs), ...(plan?.turns.get(from) || [])]; return { ...(!c.out ? { cue: said } : c.spec ? { cue: c.spec } : {}), ...(who.length ? { out: who } : {}) }; };
  const joined = (cut, x) => ({ ...cut, ...x, ...(cut.out && x.out ? { out: [...cut.out, ...x.out] } : {}) });
  const inline = (h) => `<div class="sim-vn-inline">${text.slice(h.start, h.end)}</div>`;
  for (const line of text.split('\n')) {
    const from = pos, to = pos + line.length;
    pos = to + 1;
    if (moveEnd > from && moveEnd <= to) moveDue = true;
    const f = FENCE_RE.exec(line);
    const arrived = moves?.has(from);
    if (arrived && (fence || f || depth || SOLID_RE.test(line) || cuts.length >= VN_MAX_CUTS - 2)) {
      return extractCuts(source, packs, { anchor, assetSet, names, wake, exits, slept });
    }
    if (fence || f) {
      flushCue(); flushTurn();
      push(line);
      if (!fence) fence = f[1];
      else if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null;
      if (fence) continue;
    } else {
      const room = depth === 0 && cuts.length < VN_MAX_CUTS - 2, divider = TURN_RE.test(line);
      if (arrived) {
        const woke = dawn === from || (turn?.dawn && !turn.out);
        if (turn && !turn.out && !turn.swap) turn = null;   // 아침의 첫 줄이 곧 도착이면 한 장면이다
        flushTurn();
        const row = moves.get(from);
        cue = { atPlace: row.place, row, ...(woke ? { dawn: true } : {}), out: plan?.turns.get(from) };
      } else if (dawn === from && !divider && room && !SOLID_RE.test(line)) turn = { ...turn, dawn: true };
      if (cue != null && !line.trim()) continue;
      const said = room ? CUE_RE.exec(line)?.[1] : null;
      if (said) { flushCue(); flushTurn(); cue = cueOf(said, from); continue; }   // 무대 지시 — 다음 줄이 그림이면 그 그림과 한 장면
      const mine = hits.filter((h) => h.start >= from && h.end <= to);
      const boxed = depth > 0 || SOLID_RE.test(line);
      if (cue != null && line.trim()) {
        if (mine.length && !boxed && !text.slice(from, mine[0].start).trim()) { lead(); mine[0].cut = joined(mine[0].cut, cue); cue = null; } else flushCue();
      }
      if (turn && line.trim()) {
        if (mine.length && !boxed && !text.slice(from, mine[0].start).trim()) { lead(); mine[0].cut = joined(mine[0].cut, turn); turn = null; } else flushTurn();
      }
      const gone = plan?.turns.get(from), flip = plan?.swap === from, woke = divider && dawn === from;
      if (!arrived && depth === 0 && cuts.length < VN_MAX_CUTS - 2 && (gone || flip || woke)) turn = { ...(gone ? { out: gone } : {}), ...(flip ? { swap: true } : {}), ...(woke ? { dawn: true } : {}) };
      for (const m of line.matchAll(BOX_RE)) depth = Math.max(0, depth + (m[1] ? -1 : 1));
      if (!mine.length) push(line);
      else {
        if (!cuts.length && wake?.(mine[0].cut) && (out.some((l) => l.trim()) || text.slice(from, mine[0].start).trim())) cuts.push({ ...mine[0].cut, kind: 'lead' });
        // 문단 끝에 붙은 태그 (v1.50.1) — 바로 다음 글이 대사면 그 대사의 그림이다. 따로 적은 것처럼 문단 밑으로 내린다. 안 내리면 간격(sim-vn-cut)도 이름표도 안 붙는다
        let tail = mine.length;
        if (!boxed && /^\s*["“”「『]/.test(text.slice(mine[mine.length - 1].end)) && !text.slice(mine[mine.length - 1].end, to).trim()) {
          while (tail > 0 && !text.slice(mine[tail - 1].end, tail < mine.length ? mine[tail].start : to).trim()) tail--;
          if (!text.slice(from, mine[tail]?.start ?? to).trim()) tail = mine.length;   // 태그뿐인 줄은 원래 길로
        }
        const under = mine.splice(tail);
        let head = '', body = '', done = from;
        for (const h of mine) {
          body += text.slice(done, h.start);
          done = h.end;
          if (boxed) body += add(h.cut) + inline(h);
          else if (body.trim()) body += add(h.cut); else head += add(h.cut);
        }
        body += text.slice(done, under.length ? under[0].start : to);
        if (!boxed && mine.length) {
          // 이름표 (v1.31.0, vn.names) — 그림 바로 뒤가 대사일 때만. 혼잣말 없는 장면 그림에 이름이 붙지 않게
          const last = mine[mine.length - 1], who = names?.[last.cut.who];
          const tag = head && who && /^\s*(?:<p>(?:<span[^<>]*>)?)?\s*["“”「『]/.test(text.slice(last.end)) ? `<div class="sim-vn-who">${esc(who)}</div>` : '';
          block(cutBlock(head) + tag + mine.map(inline).join(''));
          if (head) body = body.trimStart();
        }
        if (body.trim()) push(under.length ? body.trimEnd() : body);
        if (under.length) {
          const marks = under.map((h) => add(h.cut)).join(''), who = names?.[under[under.length - 1].cut.who];
          block(cutBlock(marks) + (who ? `<div class="sim-vn-who">${esc(who)}</div>` : '') + under.map(inline).join(''));
        }
      }
    }
    if (moveDue) {
      moveDue = false;
      if (!cuts.length) cuts.push({ kind: 'start' });
      const mark = cutBlock(add({ kind: 'move', ...(plan?.move ? { out: plan.move } : {}) }));
      if (depth > 0) out[out.length - 1] += mark; else block(mark);
    }
  }
  flushCue();
  if (moves && cuts.length > VN_MAX_CUTS) return extractCuts(source, packs, { anchor, assetSet, names, wake, exits, slept });
  return { text: out.join('\n'), cuts, ...(slept != null ? { dawn } : {}) };
}

// ── 무대 모델 ────────────────────────────────────────────────

/** 컷 자리마다 고정된 씨앗 (FNV-1a 32비트) — 다시 그려도 같은 그림이 나온다 */
function seedOf(n, i, base) {
  let h = 0x811c9dc5;
  for (const ch of `${n}:${i}:${base}`) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return h;
}

/** 번호 무리에서 한 장 — 바로 앞과 같은 장이면 다음 칸. 무리가 아니면 이름 그대로 */
function vnPick(base, picks, seed, prev) {
  if (!picks || !picks.length) return base;
  const k = seed % picks.length;
  return picks[k] === prev && picks.length > 1 ? picks[(k + 1) % picks.length] : picks[k];
}

/**
 * 컷 목록 → 층 목록 (층 i = 컷 i의 완성 화면). 뒤 층이 앞 층을 덮으므로 층마다 배경 · 인물을 다 싣는다.
 * 번호 그림은 바뀔 때만 새로 고른다 — 인물은 그 사람의 컷에서만, 배경은 장소가 바뀔 때만(컷마다 고르면 같은 자리에서 배경이 흔들린다).
 * 인물의 mv = 이 층이 켜질 때의 움직임: 새로 선 사람은 'in'(등장), 있던 사람의 그림이 바뀌면 'nod'(까딱), 그대로면 없음 (v1.37.0).
 * act = 그 그림의 표정 효과(컷의 act, v1.39.0). 튀기 · 흔들기는 그 층에서만, 다가오기 · 가라앉기는 그림이 그대로인 뒤 층에도 자세가 남는다(keep). dim = 화면이 어두워지는 층(가라앉은 사람의 차례).
 * max = 한 번에 서는 사람(라이브 방송이면 3, v1.42.0), stays(who) = 자리를 안 내주는 사람(방송 진행자).
 * prevChars = 앞 VN 메시지의 마지막 인물들(이름, 또는 { who, name }). 이 글에 그림 컷이 하나도 없을 때(생성 중 등) 이어 보인다.
 * 컷의 out(v1.69.0) = 그 컷에서 내려가는 사람들('*' = 모두). 남은 사람은 제자리를 지킨다 — 오른쪽 사람은 오른쪽(solo: 배치에 따라 가운데로), 그 순간 옮겨 서는 사람이 slip.
 */
const POSES = ['close', 'sink'];   // 그 표정이 떠 있는 동안 남는 자세
function stageLayers(cuts, { n, picks, startBg, endBg, startPlace, endPlace, startSky, endSky, startTune, endTune, prevChars, max = 2, stays = null, named = false }) {
  const pick = (i, base, prev) => (base == null ? null : vnPick(base, picks?.get(base), seedOf(n, i, base), prev));
  const start = startBg == null && startPlace == null ? { bg: endBg, place: endPlace, sky: endSky, tune: endTune } : { bg: startBg, place: startPlace, sky: startSky, tune: startTune };
  const under = (x) => ({ ...(x.sky ? { sky: x.sky } : {}), ...(x.tune ? { tune: x.tune } : {}) });
  let scene = { bg: pick(0, start.bg, null), place: start.place ?? null, ...under(start) };
  let bgBase = start.bg;
  const seats = [];   // { who, name, last, k } — 자리 k: 0 = 왼쪽, 1 = 오른쪽, 2 = 가운데(셋일 때)
  const free = () => { let k = 0; while (seats.some((s) => s.k === k)) k++; return k; };
  if (!cuts.some((c) => c.kind === 'img')) for (const p of (prevChars || []).slice(0, max)) seats.push({ who: null, is: p?.who, name: p?.name ?? p, last: -1, k: free() });
  let before = null, dim = false;   // 앞 층의 { 사람: 그림 }
  return (cuts.length ? cuts : [{ kind: 'start' }]).map((c, i) => {
    if (c.kind === 'move' || c.scene) {
      const to = c.scene || { bg: endBg, place: endPlace, sky: endSky, tune: endTune };   // scene = 무대 지시가 정한 장면
      scene = { bg: to.bg === bgBase ? scene.bg : pick(i, to.bg, null), place: to.place ?? null, ...under(to) };
      bgBase = to.bg;
    }
    let gone = false;
    for (const s of c.out ? [...seats] : []) if (c.out.includes('*') || c.out.includes(s.who ?? s.is ?? s.name)) { seats.splice(seats.indexOf(s), 1); gone = true; if (s.act === 'sink') dim = false; }
    if (c.kind === 'lead') seats.push({ who: c.who, name: pick(i, c.name, null), last: i, k: free(), lead: true });   // 여는 층 — 다음 층과 같은 그림, 아직 가만히 (v1.50.2)
    let se = null;   // 이 층이 켜질 때 한 번 나는 표정 소리 (v1.43.0) — 같은 표정이 이어지면 없다
    if (c.kind === 'img' && c.name != null) {
      let seat = seats.find((s) => s.who === c.who);
      if (!seat) {
        seat = { who: c.who, name: null, last: i, k: free() };
        if (seats.length < max) seats.push(seat);
        else {   // 가장 오래 조용한 사람과 바뀐다
          const go = seats.map((s, k) => k).filter((k) => !stays || !stays(seats[k].who));
          const at = (go.length ? go : seats.map((s, k) => k)).reduce((a, k) => (seats[k].last < seats[a].last ? k : a));
          seat.k = seats[at].k; seats[at] = seat;
        }
      }
      const same = seat.base === c.name && seat.act !== undefined;   // 같은 표정이 이어진다 — 다시 하지 않는다
      if (!seat.lead) seat.name = pick(i, c.name, seat.name);
      seat.last = i;
      Object.assign(seat, { lead: false, base: c.name, act: same ? seat.act : c.act || null, at: same ? seat.at : i });
      dim = seat.act === 'sink';
      if (!same && c.se) se = c.se;
    }
    const lone = seats.length === 1, pos = (s) => (!lone ? ['l', 'r', 'c'][s.k] : s.k === 1 ? 'r' : 'c');
    const now = new Map(seats.map((s) => [s.who ?? s.name, s.name]));
    const mvOf = (s) => { const had = before?.get(s.who ?? s.name); return !before || had === s.name ? {} : { mv: had === undefined ? 'in' : 'nod' }; };
    const actOf = (s) => (!s.act || (s.at !== i && !POSES.includes(s.act)) ? {} : { act: s.act, ...(s.at !== i ? { keep: true } : {}) });
    const chars = [...seats].sort((a, b) => a.k - b.k).map((s) => ({ name: s.name, pos: pos(s), ...(lone && s.k === 1 ? { solo: true } : {}), ...(lone && gone && before?.has(s.who ?? s.name) ? { slip: true } : {}), ...((stays || named) && s.who ? { who: s.who } : {}), ...mvOf(s), ...actOf(s) }));   // who는 방송에서만 — 연출이 누구의 얼굴인지 안다 (v1.62.0)
    before = now;
    return { ...scene, chars, ...(dim ? { dim } : {}), ...(se ? { se } : {}) };
  });
}

// ── CSS ──────────────────────────────────────────────────────
// 리수의 두 규칙에 맞춘다:
//   · css-tools가 하나라도 못 읽으면 <style>을 통째로 버린다 → 한 줄, 중첩 없음, `{자리}` 없음.
//   · 메시지 CSS가 화면 전체에 걸린다 → 메시지마다 다른 값을 같은 선택자에 주지 않는다. 메시지마다 다른 것은 틀의 클래스로 가르고,
//     컷 번호 규칙은 번호만으로 글자가 정해진다. timeline-scope 목록도 늘 60개다.
// 그림 바꾸기: 컷 i의 표식이 대사창 위에서 42%를 지나면 층 i가 켜진다(뒤 층이 앞 층을 덮는다). 권한도 플러그인 JS도 필요 없다.
//   스크롤은 스위치만 넣는다 (v1.37.0) — 층의 --simvn-on(0 · 1)과 --simvn-see를 바꾸고, 떠오르는 모양은 안쪽(.sim-vn-scene)이 시간으로 돈다.
//   스크롤 자리에 묶어 두면 휠이 선 데서 그림이 반쯤 겹친 채 멈추고, 등장 같은 움직임이 안 보인다. 켜진 층이 덮으면 0.5초 뒤 앞 층은 쉰다(see: hidden).

const PAGE_H = 28;  // 클릭으로 읽을 때 대사창 높이(%)
const TAB_H = 28;   // UI 2에서 기둥 위에 붙는 손잡이 탭 높이(px)
const NARROW_W = 640, NARROW_TOP = 76;   // 좁은 화면(폰)의 경계와, 맨 위 줄(장소 · 단추 묶음 · 손잡이)이 차지하는 높이(px)
const SCOPE_RULE = `.sim-vn-frame{timeline-scope:--simvng,--simvnz,${Array.from({ length: VN_MAX_CUTS }, (_, i) => `--simvn${i}`).join(',')}}`;
const PILL = 'padding:4px 12px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff;font-size:12px;line-height:1.5;cursor:pointer;user-select:none';
const GLASS = 'background:rgba(14,16,24,.86);backdrop-filter:blur(3px)';
const LINE = '1px solid rgba(255,255,255,.14)';
const MOVE = 'transition:transform .35s ease,opacity .35s ease';
const SLIDE = 'translate .6s cubic-bezier(.2,.8,.3,1),transform .9s cubic-bezier(.3,.6,.3,1)';
const FILL = 'position:absolute;top:0;left:0;right:0;bottom:0';

const BASE_RULES = [
  '.sim-vn-frame{position:relative;display:flex;flex-direction:column;margin:0 0 6px}',
  '.sim-vn-stop .sim-status{order:-1;margin:0 0 8px}',
  '.sim-vn-screen{display:flex;flex-direction:column;height:min(76vh,860px);border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
  '.sim-vn-box{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 12px;background:#15181e;border-top:1px solid rgba(255,255,255,.08)}',
  `.sim-vn-layers{${FILL};isolation:isolate}`,   // 층끼리만 위아래를 다툰다 — 물러난 층(z-index:-1)이 화면 바탕색 밑으로 깔리면 바뀌는 동안 어두워진다
  `.sim-vn-layer{${FILL};--simvn-on:0;--simvn-see:hidden}`,
  '.sim-vn-l-0{--simvn-on:1;--simvn-see:visible}',
  `.sim-vn-scene{${FILL};opacity:var(--simvn-on);visibility:var(--simvn-see);transition:opacity .45s ease,visibility .5s linear}`,   // visibility는 켜질 땐 바로, 꺼질 땐 끝에 바뀐다
  `.sim-vn-bg{${FILL};background-size:cover;background-position:center}`,
  `.sim-vn-ch{position:absolute;bottom:0;height:92%;width:auto;max-width:none;margin:0;transform:translateX(-50%);transition:${SLIDE}}`,
  '.sim-vn-ch-c{left:50%}', '.sim-vn-ch-l{left:30%}', '.sim-vn-ch-r{left:70%}',
  // 옆 사람이 내려가고 혼자 남았다 (v1.69.0) — 그림은 있던 자리에서 떠올라, 옆이 사라진 뒤 가운데로 걸어온다. 처음부터 가운데서 떠오르면 바뀌는 동안 둘로 보인다
  `.sim-vn-slip{--simvn-slip:calc(1 - var(--simvn-on));transition:left .55s ease .3s,${SLIDE}}`,
  '.sim-vn-ch-c.sim-vn-slip{left:calc(50% - var(--simvn-slip,0) * 20%)}', '.sim-vn-ch-r.sim-vn-solo{left:calc(50% + var(--simvn-slip,0) * 20%)}',
  '.sim-vn-place{position:absolute;left:10px;top:8px;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.5);color:#fff;font-size:12px}',
  '.sim-vn-m{display:inline-block;width:0;height:1em;vertical-align:top}',
  '.sim-vn-cut{position:relative;margin:0}',   // 높이 0 — 표식은 띄워 두어 문단 사이가 안 벌어진다
  '.sim-vn-cut .sim-vn-m{position:absolute;top:0;left:0}',
  // overflow를 자르는 상자 안의 표식은 그 상자를 스크롤 기준으로 잡아 그림이 안 바뀐다. clip은 똑같이 자르면서 스크롤 상자가 안 된다
  '.sim-vn-box :is(div,section,article,aside,details,td):has(.sim-vn-m):not([style*="auto"]):not([style*="scroll"]){overflow:clip !important}',
  '.sim-vn-top{position:absolute;top:0;left:0;width:0;height:0}',
  // 왼쪽 위 단추 묶음 (v1.51.0) — 메시지 안에서는 [⛶ 전체화면] 하나. 전체화면에서는 한 줄(최소화 | 설정)이고, [설정]을 누르면(sim-vn-menuon) 같은 상자가 아래로 펼쳐진다
  '.sim-vn-menu{position:absolute;left:10px;top:36px;z-index:3}', `.sim-vn-fs{display:none;${PILL}}`,
  '.sim-vn-fsok .sim-vn-fs{display:block}', '.sim-vn-gear,.sim-vn-mlist{display:none}',
  '.sim-vn-hide{display:none}',
  '.sim-vn-pgbar,.sim-vn-gap{display:none}',
  '.sim-vn-btns{display:none}',
  '.sim-vn-off{display:none}',
];

/** 전체화면 단추 칸에 있는 액션은 상태창에서 뺀다 — 같은 단추가 위아래로 둘이 되지 않게 (유저 2026-12-23) */
function ownActions(F, ids) {
  // 게임 패널 단추(sim-open, v1.49.0)도 단추 칸에 있으니 같이 뺀다
  const mine = [...(ids || []).filter((x) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(x)).map((x) => `.sim-hitact-${x}`), '.sim-open'].join(',');
  return [`${F}:not(.sim-vn-nobt) .sim-status :is(${mine}){display:none}`, `${F}:not(.sim-vn-nobt) .sim-status .sim-actions:not(:has(.sim-action:not(${mine}))){display:none}`];
}

/** 클릭으로 읽기 — 틀에 sim-vn-paged가 붙었을 때. 묶음 하나(sim-vn-at)와 층 하나(sim-vn-lon)만 보인다. 그림은 스크롤이 아니라 시간으로 바뀐다 */
function pagedRules(F, C, W, side) {
  const P = `${F}.sim-vn-paged`, now = `${P} .sim-vn-pg.sim-vn-at`, body = `${now}>:not(.sim-vn-cut):not(.sim-vn-who):not(.sim-vn-inline)`;
  return [
    `${P} .sim-vn-read .sim-vn-on{display:none}`, `${P} .sim-vn-read .sim-vn-off{display:inline}`,
    `${P} .sim-vn-box{cursor:pointer;user-select:none;scroll-padding:14px 0;padding-bottom:44px}`, `${P} .sim-vn-stage{cursor:pointer;user-select:none;background:none}`,
    `${P} .sim-vn-box::after{display:none}`, `${P} .sim-vn-box .sim-vn-top{height:0}`,
    `${P} .sim-vn-pg{display:none}`, `${now}{display:block}`,
    `${now}>.sim-vn-gap+p{margin-top:.3rem}`, `${now}>p:has(+.sim-vn-gap){margin-bottom:0}`,   // 하나씩 볼 때는 위아래에 이웃이 없다
    // 한 묶음은 짧다 — 대사창을 아래쪽에 낮게 깔고 그 위로는 배경이 보인다. 상태창이 길면 그 밑까지만
    `${P} .sim-vn-box{top:max(var(--simvn-fit,var(--simvn-top)),calc(100% - var(--simvn-bot) - max(230px,${PAGE_H}%)));font-size:1.08em}`, `${C}.sim-vn-paged .sim-vn-box{top:max(calc(${TAB_H}px + var(--simvn-fit,var(--simvn-top))),calc(100% - var(--simvn-bot) - max(230px,${PAGE_H}%)))}`,
    // 새 그림은 앞 그림 위로 떠오르고, 앞 그림은 다 덮인 뒤에 사라진다 — 바뀌는 동안 어두워지지 않게
    `${P} .sim-vn-layer{animation:none;z-index:-1;--simvn-on:0;--simvn-see:hidden}`, `${P} .sim-vn-layer.sim-vn-lon{z-index:0;--simvn-on:1;--simvn-see:visible}`,
    `${P} .sim-vn-layer:not(.sim-vn-lon) .sim-vn-scene{transition:opacity 0s linear .5s,visibility .5s linear}`, `${P} .sim-vn-layer:not(.sim-vn-lon) .sim-vn-ch{transition:left .35s ease,translate 0s linear .5s,transform 0s linear .5s}`,
    `${P} .sim-vn-layer:not(.sim-vn-lon) .sim-vn-slip{transition:left 0s linear .5s,translate 0s linear .5s,transform 0s linear .5s}`,
    // 글은 전광판처럼 점으로 먼저 켜지고 뒤따라 글자로 찬다 — 점 무늬(가운데 층)는 앞서 가는 빛(셋째 층) 안에서만 보인다
    `${body}{mask-image:linear-gradient(177deg,#000 49%,transparent 51%),radial-gradient(circle,#000 38%,transparent 55%),linear-gradient(177deg,#000 49%,transparent 51%);mask-size:100% calc(260% + 80px),3px 3px,100% calc(260% + 80px);mask-repeat:no-repeat,repeat,no-repeat;mask-composite:add,intersect;animation:simvn-type 400ms linear both}`,
    ...Array.from({ length: VN_TYPE_MAX - 1 }, (_, i) => `${P} .sim-vn-t-${i + 2}.sim-vn-at>:not(.sim-vn-cut):not(.sim-vn-who):not(.sim-vn-inline){animation-duration:${(i + 2) * VN_TYPE_STEP}ms}`),
    `${P} .sim-vn-pg.sim-vn-done.sim-vn-at>:not(.sim-vn-cut):not(.sim-vn-who):not(.sim-vn-inline){animation:none;mask-image:none}`,
    `${P} .sim-vn-pgbar{position:absolute;z-index:3;right:0;bottom:var(--simvn-bot);display:flex;align-items:center;gap:10px;height:40px;padding:0 16px;color:#dfe7f5;font-size:13px;user-select:none;${MOVE}}`,
    `${C}.sim-vn-paged .sim-vn-pgbar{right:${side}%}`, `${P}.sim-vn-hidebox .sim-vn-pgbar{opacity:0;pointer-events:none}`,
    `${P} .sim-vn-back{padding:4px 12px;border-radius:7px;background:rgba(255,255,255,.12);cursor:pointer}`,
    `${P} .sim-vn-more{animation:simvn-more .9s ease-in-out infinite alternate}`, `${P}.sim-vn-last .sim-vn-more{visibility:hidden}`,
    `@media (prefers-reduced-motion:reduce){${body}{animation:none!important;mask-image:none!important}${P} .sim-vn-scene{transition:none!important}${P} .sim-vn-more{animation:none}}`,
  ];
}

/**
 * 선택지 (v1.71.0, 유저 요청) — 전체화면에서 글을 끝까지 읽으면 미연시처럼 무대 아래에 뜬다. 상태창 안의 것은 전체화면에서 감춘다(작아서 안 보이고, 다 읽기 전에 먼저 보인다).
 * 자리가 둘이다: 무대 아래(asks) — 눌러서 읽을 때와 기둥이 오른쪽일 때. 글 끝(askt) — 스크롤로 읽는데 글이 무대를 덮는 배치(가운데 기둥 · 좁은 화면). 거기서는 띄우면 읽던 글을 가린다.
 * 안 보일 때는 화면 밖으로 치운다 — 투명하기만 하면 자리는 남아서, 어댑터가 좌표로 찾다가 안 보이는 것을 누른다.
 */
const ASK_GAP = 14;
function askRules(cfg) {
  const F = '.sim-vn-frame.sim-vn-full', C = `${F}.sim-vn-center`, P = `${F}.sim-vn-paged`, L = `${F}.sim-vn-live`, W = cfg.sideW, S = '.sim-vn-asks', T = '.sim-vn-askt', off = '200vh';
  const over = `calc(var(--simvn-bot) + max(230px,${PAGE_H}%) + ${ASK_GAP}px)`, wide = `max(${W}%,min(92%,620px))`;
  return [
    `${S},${T}{display:none;color-scheme:only dark;--simvn-ask:1}`,
    `${F} ${S}{position:absolute;z-index:4;left:0;bottom:4%;width:${100 - W}%;max-height:72%;box-sizing:border-box;padding:0 4%;display:flex;justify-content:center;pointer-events:none}`, `${L} ${S}{width:100%;bottom:60px}`,
    `${C} ${S}{left:50%;width:${wide};margin-left:calc(${wide} / -2);padding:0;bottom:${over};max-height:calc(100% - ${over} - 12px)}`,
    `${S}:empty,${T}:empty,${F}.sim-vn-hidebox ${S},${P}:not(.sim-vn-last) ${S},${C}:not(.sim-vn-paged) ${S}{display:none}`, `${C}:not(.sim-vn-paged) ${T}:not(:empty){display:block;margin-top:18px}`,
    '.sim-vn-fin{height:1px}',
    `.sim-vn-aq{pointer-events:auto;box-sizing:border-box;width:100%;max-width:680px;max-height:100%;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:9px;padding:13px 14px;border:${LINE};border-radius:14px;background:rgba(10,12,18,.9);backdrop-filter:blur(5px);box-shadow:0 14px 40px rgba(0,0,0,.45);color:#f2f4fb;font-size:15px;line-height:1.45;text-align:left;user-select:none;cursor:default}`,
    `${S}>.sim-vn-aq{opacity:var(--simvn-ask);transform:translateY(calc((1 - var(--simvn-ask)) * ${off}));transition:opacity .3s ease}`, `${T}>.sim-vn-aq{max-width:none;background:rgba(255,255,255,.05);backdrop-filter:none;box-shadow:none}`,
    '.sim-vn-aqh{display:flex;flex-direction:column;gap:3px;padding:0 4px 3px;font-size:13.5px;line-height:1.55;color:#cfd6e8}', '.sim-vn-aqh b{color:#ffdf9e;font-size:13px;letter-spacing:.04em}', '.sim-vn-aqf{padding:1px 4px 0;font-size:12.5px;line-height:1.45;color:#b4bfd8}',
    '.sim-vn-aqi{position:relative;display:flex;align-items:center;gap:13px;min-height:46px;box-sizing:border-box;padding:8px 16px 8px 12px;border:1px solid rgba(255,255,255,.2);border-radius:10px;background:rgba(255,255,255,.07);cursor:pointer;transition:background .15s ease,border-color .15s ease,transform .15s ease}',
    '.sim-vn-aqi.sim-hit:hover{filter:none;transform:translateX(5px);border-color:#ffdf9e;background:rgba(255,206,107,.16)}',
    '.sim-vn-aqn{flex:none;display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:rgba(255,255,255,.12);color:#cfd6e8;font-size:12.5px;font-weight:700}',
    '.sim-vn-aql{flex:1;min-width:0;display:flex;flex-direction:column;overflow-wrap:anywhere}', '.sim-vn-aql>span{font-weight:700}', '.sim-vn-aql small{font-size:12.5px;line-height:1.45;color:#b4bfd8}', '.sim-vn-aqt{display:inline-block;margin-left:8px;padding:0 7px;border:1px solid rgba(255,255,255,.28);border-radius:8px;font-size:12px;font-style:normal;font-weight:400;white-space:nowrap}',
    '.sim-vn-aqi.sim-vn-aqon.sim-vn-aqon{cursor:default;border-color:#ffb84d;background:rgba(255,184,77,.2);box-shadow:inset 0 0 0 1px #ffb84d}', '.sim-vn-aqon .sim-vn-aqn{background:#ffb84d;color:#22160a}', '.sim-vn-aqi.sim-vn-aqno{opacity:.45;cursor:default}',
    // 언제 뜨나 — 눌러서 읽기: 마지막 쪽의 글이 다 켜진 뒤(켜지는 중에 눌러 마저 켜면 바로). 스크롤: 글 끝(fin)이 대사창에 들어오면. 스크롤이 없는 짧은 글은 처음부터
    `${P} ${S}{animation:simvn-ask .4s cubic-bezier(.2,.8,.3,1) both}`, ...Array.from({ length: VN_TYPE_MAX - 1 }, (_, i) => `${P} .sim-vn-td-${i + 2}{animation-delay:${(i + 2) * VN_TYPE_STEP + 100}ms}`), `${P}:has(.sim-vn-at.sim-vn-done) ${S}{animation-name:simvn-ask2;animation-delay:0s}`,
    ...['simvn-ask', 'simvn-ask2'].map((k) => `@keyframes ${k}{0%{opacity:0;transform:translateY(${off})}1%{opacity:0;transform:translateY(16px)}100%{opacity:1;transform:none}}`), '@keyframes simvn-askoff{from,to{--simvn-ask:0}}',
    `@supports (animation-timeline: --x){${F} .sim-status .sim-choices{display:none}.sim-vn-fin{view-timeline-name:--simvnz}${F}:not(.sim-vn-paged) ${S}{animation:simvn-askoff linear backwards;animation-timeline:--simvnz;animation-range:cover 0% cover 1%}}`,
    `@media (max-width:${NARROW_W}px){${[
      `${F}${F.slice(13)}:not(.sim-vn-live) ${S}{left:0;width:100%;margin-left:0;padding:0 12px;bottom:${over};max-height:calc(100% - ${over} - ${NARROW_TOP + 6}px)}`,
      `${F}:not(.sim-vn-paged):not(.sim-vn-live) ${S}{display:none}`, `${F}:not(.sim-vn-paged):not(.sim-vn-live) ${T}:not(:empty){display:block;margin-top:18px}`, '.sim-vn-aq{gap:7px;padding:10px;font-size:14.5px}', '.sim-vn-aqi{padding:7px 10px;gap:10px}'].join('')}}`,
    '@media (prefers-reduced-motion:reduce){.sim-vn-frame .sim-vn-asks{animation-duration:.01s!important}.sim-vn-frame .sim-vn-aqi{transition:none}}',
  ];
}

/**
 * 좁은 화면 (v1.54.0) — 폭의 28%짜리 기둥은 폰에서 118px라 한 줄에 네 글자였다. 640px 아래에서는 배치를 고른 것과 상관없이 한 벌:
 * 맨 위 줄에 단추 묶음과 손잡이, 그 밑에 상태창 · 인물 · 대사창 · 단추가 화면 폭을 다 쓴다. 라이브 방송은 제 배치가 있다.
 * 클래스를 겹쳐 적은 것은 가운데 배치 · 클릭으로 읽기의 규칙(클래스 넷)을 이기려는 것이다.
 */
function narrowRules(cfg) {
  const N = '.sim-vn-frame.sim-vn-full.sim-vn-full.sim-vn-full' + (cfg.cast ? ':not(.sim-vn-live)' : ''), T = NARROW_TOP;
  const under = `calc(${T}px + var(--simvn-fit,var(--simvn-top)))`, wide = 'left:0;right:0;width:100%';
  const low = (min, pct) => `max(${under},calc(100% - var(--simvn-bot) - max(${min}px,${pct}%)))`;
  return `@media (max-width:${NARROW_W}px){${[
    `${N} .sim-status,${N} .sim-vn-stage::after{top:${T}px;${wide}}`,
    `${N} .sim-vn-box{top:${low(230, 44)};${wide};padding-left:18px;padding-right:18px;border-left:0;border-right:0;border-top:${LINE}}`,
    `${N}.sim-vn-paged .sim-vn-box{top:${low(230, PAGE_H)}}`,
    `${N} .sim-vn-btns{${wide};padding:8px 10px}`, `${N}.sim-vn-paged .sim-vn-pgbar{right:0}`,
    `${N} .sim-vn-ch-c{left:50%}`, `${N} .sim-vn-ch-l{left:28%}`, `${N} .sim-vn-ch-r{left:72%}`,
    `${N} .sim-vn-ch-c.sim-vn-slip{left:calc(50% - var(--simvn-slip,0) * 22%)}`, `${N} .sim-vn-ch-r.sim-vn-solo{left:calc(50% + var(--simvn-slip,0) * 22%)}`,
    `${N} .sim-vn-hide,${N}.sim-vn-hidebox .sim-vn-hide{top:36px;right:10px;left:auto;height:32px;box-sizing:border-box;transform:none;writing-mode:horizontal-tb;padding:0 14px;border:${LINE};border-radius:9px}`,
  ].join('')}}`;
}

/** 전체화면 — 틀에 sim-vn-full이 붙었을 때. 기본이 UI 1(기둥 오른쪽), sim-vn-center면 UI 2(기둥 가운데) */
function fullRules(cfg) {
  const F = '.sim-vn-frame.sim-vn-full', C = `${F}.sim-vn-center`;
  const W = cfg.sideW, side = (100 - W) / 2;
  const at = (x) => `calc((100% - ${W}%) * ${x})`;
  const hidden = (sel, move) => `${sel}{transform:${move};opacity:0;pointer-events:none}`;
  const column = (root) => ['.sim-status', '.sim-vn-box', '.sim-vn-btns', '.sim-vn-stage::after'].map((q) => `${root}.sim-vn-hidebox ${q}`).join(',');
  const fig = cfg.figPct > 100 ? `height:${cfg.figPct}%;top:2%;bottom:auto` : `height:${cfg.figPct}%`;   // 칸보다 크면 머리를 위에 붙이고 아래를 자른다
  return [
    `.sim-vn-frame{--simvn-top:${cfg.statusPct}%;--simvn-bot:${cfg.buttonsPct}%}`,
    '.sim-vn-nost{--simvn-top:0%}', '.sim-vn-nobt{--simvn-bot:0%}',
    `${F}{overflow:hidden;background:#101318}`,
    `${F} .sim-vn-screen{position:absolute;top:0;left:0;right:0;bottom:0;height:auto;border-radius:0;box-shadow:none}`,
    `${F} .sim-vn-stage{position:absolute;top:0;left:0;right:0;bottom:0;flex:none}`,
    `${F} .sim-vn-ch{${fig};transition:left .35s ease,${SLIDE}}`,
    `${F} .sim-vn-ch-c{left:${at(0.5)}}`, `${F} .sim-vn-ch-l{left:${at(0.28)}}`, `${F} .sim-vn-ch-r{left:${at(0.72)}}`,
    // 혼자 남은 사람 — 가운데 기둥(UI 2)에서는 제 칸에 그대로 선다. 글을 가로질러 건너가지 않게
    `${F} .sim-vn-slip{transition:left .55s ease .3s,${SLIDE}}`, `${F} .sim-vn-ch-c.sim-vn-slip{left:calc((100% - ${W}%) * (.5 - var(--simvn-slip,0) * .22))}`, `${F} .sim-vn-ch-r.sim-vn-solo{left:calc((100% - ${W}%) * (.5 + var(--simvn-slip,0) * .22))}`,
    `${C} .sim-vn-ch-c,${C} .sim-vn-ch-l,${C} .sim-vn-ch-c.sim-vn-slip{left:${side / 2}%}`, `${C} .sim-vn-ch-r,${C} .sim-vn-ch-r.sim-vn-solo{left:${100 - side / 2}%}`,
    `${F}.sim-vn-hidebox .sim-vn-ch-c,${F}.sim-vn-hidebox .sim-vn-ch-c.sim-vn-slip,${F}.sim-vn-hidebox .sim-vn-ch-r.sim-vn-solo{left:50%}`, `${F}.sim-vn-hidebox .sim-vn-ch-l{left:28%}`, `${F}.sim-vn-hidebox .sim-vn-ch-r:not(.sim-vn-solo){left:72%}`,
    // 기둥 셋 — 상태창 칸 · 대사창 · 단추 칸. 상태창 바탕(::after)은 따로 깐다: 테마 바탕이 비쳐서 그림 위에서 글이 안 읽힌다
    `${F} .sim-vn-stage::after{content:"";position:absolute;z-index:1;top:0;right:0;left:auto;width:${W}%;height:var(--simvn-fit,var(--simvn-top));${GLASS};${MOVE}}`,
    `${F} .sim-status{position:absolute;z-index:1;top:0;right:0;left:auto;width:${W}%;height:auto;max-height:var(--simvn-top);max-width:100%;overflow-y:auto;margin:0;border-radius:0;box-sizing:border-box;${MOVE}}`,
    // 상태창 칸은 내용만큼만 (v1.35.0) — 탭을 바꿀 때 대사창이 오르내리지 않게 모든 탭을 겹쳐 두고 가장 긴 탭의 높이로 선다. 대사창 자리(--simvn-fit)는 어댑터가 잰다
    `${F} .sim-panels{display:grid}`, `${F} .sim-panels>.sim-panel{display:block;grid-area:1/1;visibility:hidden}`,
    ...Array.from({ length: cfg.statusTabs || 0 }, (_, i) => `${F} .sim-tabin-${i}:checked~.sim-panels>.sim-panel-${i}{visibility:visible}`),
    ...ownActions(F, cfg.actions),
    ...(cfg.statusPct ? [] : [`${F} .sim-status{display:none}`]),
    `${F} .sim-vn-box{position:absolute;top:var(--simvn-fit,var(--simvn-top));bottom:var(--simvn-bot);right:0;left:auto;width:${W}%;margin:0;flex:none;box-sizing:border-box;padding:14px 22px 16px;background:rgba(10,12,18,.78);backdrop-filter:blur(3px);border:0;border-left:${LINE};${MOVE}}`,
    `${F} .sim-vn-btns{position:absolute;z-index:1;bottom:0;right:0;left:auto;width:${W}%;height:var(--simvn-bot);display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:minmax(34px,1fr);gap:8px;overflow-y:auto;box-sizing:border-box;margin:0;padding:10px 14px;border:${LINE};${GLASS};${MOVE}}`,
    `${F}.sim-vn-nobt .sim-vn-btns{display:none}`,
    '.sim-vn-pb.sim-vn-armed::before{content:"✓";margin-right:5px}',
    '.sim-vn-pb.sim-vn-armed{background:rgba(255,206,107,.2);border-color:#ffce6b;color:#ffe2a8}',   // 눌렸다는 것이 색으로도 보이게 (v1.49.0)
    '.sim-vn-pb.sim-vn-new::after{content:"";flex:none;width:9px;height:9px;margin-left:7px;border-radius:50%;background:#ff9aa8}',   // 안 읽은 톡 (v1.41.0)
    '.sim-vn-pb{display:flex;align-items:center;justify-content:center;min-width:0;text-align:center;overflow-wrap:anywhere;border-radius:8px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);color:#e8e8f0;font-size:13px;line-height:1.25;cursor:pointer;user-select:none}',
    `${C} .sim-status,${C} .sim-vn-stage::after{top:${TAB_H}px;right:auto;left:${side}%}`,
    `${C} .sim-vn-box{top:calc(${TAB_H}px + var(--simvn-fit,var(--simvn-top)));right:auto;left:${side}%;border-right:${LINE}}`,
    `${C} .sim-vn-btns{right:auto;left:${side}%}`,
    hidden(column(F), 'translateX(calc(100% + 24px))'),
    hidden(column(C), 'translateY(110vh)'),   // 셋이 같은 거리를 내려간다 — 맨 위 칸은 제 높이만큼으론 칸 밖으로 안 빠진다
    // 손잡이 — UI 1은 기둥 왼쪽 가장자리(대사창 높이 가운데), UI 2는 기둥 위 탭. 기둥을 숨기면 칸 끝에 남는다
    `${F} .sim-vn-hide{position:absolute;z-index:3;display:flex;align-items:center;justify-content:center;top:calc((var(--simvn-fit,var(--simvn-top)) + 100% - var(--simvn-bot)) / 2);right:${W}%;transform:translateY(-50%);writing-mode:vertical-rl;padding:16px 7px;border:${LINE};border-right:0;border-radius:10px 0 0 10px;background:rgba(10,12,18,.84);color:#fff;font-size:12px;line-height:1.25;cursor:pointer;user-select:none;transition:right .35s ease,top .35s ease,transform .35s ease}`,
    `${F}.sim-vn-hidebox .sim-vn-hide{right:0}`,
    `${C} .sim-vn-hide{top:0;right:auto;left:50%;height:${TAB_H}px;box-sizing:border-box;transform:translateX(-50%);writing-mode:horizontal-tb;padding:0 18px;border:${LINE};border-bottom:0;border-radius:10px 10px 0 0}`,
    `${C}.sim-vn-hidebox .sim-vn-hide{top:100%;right:auto;transform:translate(-50%,-100%)}`,
    `${F} .sim-vn-menu{overflow:hidden;border-radius:9px;border:${LINE};background:rgba(8,11,20,.74);color:#fff;font-size:12px;line-height:1.5;user-select:none}`,
    `${F} .sim-vn-mbar{display:flex}`, `${F} .sim-vn-mbar>span{display:block;flex:1 0 auto;padding:6px 12px;border-radius:0;background:none;text-align:center;cursor:pointer}`, `${F} .sim-vn-mbar>.sim-vn-gear{border-left:${LINE}}`,
    `${F}.sim-vn-menuon .sim-vn-mbar>.sim-vn-gear{background:rgba(255,255,255,.16)}`, `${F}.sim-vn-menuon .sim-vn-gear .sim-vn-on{display:none}`, `${F}.sim-vn-menuon .sim-vn-gear .sim-vn-off{display:inline}`,
    `${F}.sim-vn-menuon .sim-vn-mlist{display:block}`, `${F} .sim-vn-mlist>span{display:block;padding:7px 12px;border-top:${LINE};cursor:pointer}`, `${F}:not(.sim-vn-redoon) .sim-vn-mlist>.sim-vn-redo{display:none}`,   // ↻ 리롤 (v1.60.0) — 리수의 단추를 찾았을 때만
    // 켜고 끄는 이름표 — 글자를 고쳐 쓰지 않고 클래스로 가른다
    `${F} .sim-vn-fs .sim-vn-on{display:none}`, `${F} .sim-vn-fs .sim-vn-off{display:inline}`,
    // 스크롤로 읽을 때 그림이 바뀌는 자리 앞의 틈 (v1.36.1) — 대사가 연달아 나오면 휠 한 칸에 그림 둘이 지나갔다. 연출 · 효과음이 붙으면 한꺼번에 터진다.
    // 다음 그림은 표식이 위에서 42%에 닿을 때 켜진다(cover 58%) — 그때 앞 대사의 끝이 한 줄쯤만 남게 절반에서 두 줄을 뺀다. 첫 묶음과 눌러서 읽기에는 없다
    `${F}:not(.sim-vn-paged) .sim-vn-pg~.sim-vn-pg .sim-vn-cut{margin-top:clamp(0px,calc(50cqh - 66px),260px)}`, `${F} .sim-vn-box .sim-vn-pg .sim-vn-cut+.sim-vn-cut{margin-top:0}`,
    ...pagedRules(F, C, W, side),
    `${F}.sim-vn-hidebox .sim-vn-hide .sim-vn-on{display:none}`, `${F}.sim-vn-hidebox .sim-vn-hide .sim-vn-off{display:inline}`,
    narrowRules(cfg),
  ];
}

const BREATH = 'simvn-breathe var(--simvn-bd,3.6s) ease-in-out var(--simvn-bl,0s) infinite alternate';
/**
 * 표정 효과 (v1.39.0). 한 번짜리(튀기 · 흔들기)는 층이 켜지는 순간 @container style()이 애니메이션을 새로 건다 — 0.25초 기다렸다 하니, 스크롤로 지나친 그림은 그 전에 덮여 안 보인다.
 * 다시 그릴 때 이미 서 있던 층(sim-vn-was)은 되풀이하지 않는다. 숨쉬기는 같은 줄에 같이 적어 끊기지 않게 한다. 자세(다가오기 · 가라앉기)는 켜짐 값을 따라가고, 이어지는 층(sim-vn-keep)은 처음부터 그 자세다.
 * 소리가 딸린 그림(sim-vn-rg-k)은 전체화면에서 기다린다 (v1.44.0, 유저 실기 — 그림이 먼저 움직이면 소리가 안 나는 줄 안다): 어댑터가 소리를 틀고 sim-vn-go를 붙이면 그때 움직인다.
 * 다가오기는 인물이 화면보다 작게 서 있으면(figPct < 100) 발을 붙이고 화면에 꼭 찰 때까지만 커진다 — 잘리는 데가 없다. 꽉 차 있으면 예전처럼 얼굴 쪽으로 커지며 아래를 자른다.
 */
function moodRules(fx, num, figPct) {
  const m = fx.mood, p = fx.power;
  if (!m || !VN_MOODS.some((k) => m[k].length)) return [];
  const once = (k, sec, ease) => `@container style(--simvn-on:1){.sim-vn-layer:not(.sim-vn-was) .sim-vn-do-${k}{animation:${fx.breathe ? `${BREATH},` : ''}simvn-${k} ${sec}s ${ease} var(--simvn-wait,.25s)}}`;
  const sq = (x, y) => `scale(${num(1 + (x - 1) * p)},${num(1 + (y - 1) * p)})`;
  const X = 'translateX(-50%)', on = 'var(--simvn-on)', P = 'var(--simvn-pose)';
  const loud = '.sim-vn-frame.sim-vn-full .sim-vn-layer[class*="sim-vn-rg-"]', held = `${loud}:not(.sim-vn-go):not(.sim-vn-was)`;
  // 가장자리만 번지게 — 가운데 글은 그대로 밝다 (v1.44.0, 유저: 화면 전체가 어두워지면 채팅을 읽기 나쁘다)
  const ink = (x) => `rgba(8,14,40,${num(Math.min(0.85, x * p))})`, rim = (deg, a, b) => `linear-gradient(${deg}deg,${ink(0.62)},${ink(0.26)} ${a}%,transparent ${b}%,transparent ${100 - b}%,${ink(0.26)} ${100 - a}%,${ink(0.62)})`;
  return [
    ...(m.close.length || m.sink.length ? [`.sim-vn-do-close,.sim-vn-do-sink{--simvn-pose:${on}}`, '.sim-vn-do-close.sim-vn-keep,.sim-vn-do-sink.sim-vn-keep{--simvn-pose:1}'] : []),
    ...(m.pop.length ? [once('pop', 0.6, 'ease-in-out'), '.sim-vn-do-pop{transform-origin:50% 100%}',   // 발은 붙이고 몸만 늘인다 — 통째로 띄우면 그림의 잘린 아랫단이 드러난다
      `@keyframes simvn-pop{0%{transform:${X}}18%{transform:${X} ${sq(1.012, 0.98)}}48%{transform:${X} ${sq(0.985, 1.05)}}76%{transform:${X} ${sq(1.005, 0.99)}}100%{transform:${X}}}`] : []),
    ...(m.shake.length ? [once('shake', 0.5, 'linear'), `@keyframes simvn-shake{${[0, -1, 1, -0.8, 0.8, -0.4, 0.4, 0].map((x, k) => `${num(k / 7 * 100)}%{transform:translateX(${num(-50 + x * 1.5 * p)}%)}`).join('')}}`] : []),
    ...(m.close.length ? (figPct < 100
      ? [`.sim-vn-ch{height:${Math.min(92, figPct)}%}`, `.sim-vn-do-close{transform-origin:50% 100%;transform:${X} scale(calc(1 + ${P} * ${num((100 / figPct - 1) * Math.min(1, p))}))}`]
      : [`.sim-vn-do-close{transform-origin:50% 18%;transform:${X} translateY(calc(${P} * ${num(4 * p)}%)) scale(calc(1 + ${P} * ${num(0.28 * p)}))}`]) : []),
    ...(m.sink.length ? [`.sim-vn-do-sink{transform:${X} translateY(calc(${P} * ${num(3 * p)}%)) rotate(calc(${P} * ${num(-1.2 * p)}deg))}`,
      `.sim-vn-dim{${FILL};pointer-events:none;background:${rim(90, 5, 16)},${rim(180, 7, 20)};opacity:${on};transition:opacity .9s ease}`] : []),
    ...(fx.sound ? [`${loud}.sim-vn-go{--simvn-wait:0s}`, `${held} :is(.sim-vn-do-pop,.sim-vn-do-shake){animation:${fx.breathe ? BREATH : 'none'}}`,
      `${held} :is(.sim-vn-do-close,.sim-vn-do-sink):not(.sim-vn-keep){--simvn-pose:0}`, `${held} .sim-vn-dim{opacity:0}`] : []),
  ];
}

/**
 * 움직임 (v1.37.0) — 켠 것만 싣는다. 매 프레임 다시 칠하지 않게 전부 transform · opacity 쪽(scale · translate)만 움직인다.
 * 숨 · 배경 흐르기는 모든 층이 같은 박자로 돈다 — 그림이 바뀌어도 자세가 안 튄다. 등장은 켜고 끄는 값(--simvn-on)을 따라간다.
 * 날씨 층은 color-scheme: only light — 브라우저의 자동 다크 모드(크롬 계열)가 그릴 때 밝은 무늬를 뒤집어 눈송이가 검게 나왔다(v1.38.1, 실기).
 *   색을 color로 주는 것으로는 못 막는다. 확장 프로그램(글자색은 밝게 둔다)에는 그쪽이 듣는다 — 둘 다 둔다.
 */
function fxRules(fx, figPct) {
  if (!fx) return [];
  const p = fx.power, num = (x) => String(Math.round(x * 1000) / 1000), away = '(1 - var(--simvn-on))';
  const has = (k) => fx.sky.some((r) => r.fx === k), dots = (list) => list.join(',');
  const drop = (h, x, y, w = 1) => `radial-gradient(${w}px ${h}px at ${x}% ${y}%,currentColor,transparent)`;
  const flake = (r, x, y) => `radial-gradient(circle at ${x}% ${y}%,currentColor ${r}px,transparent ${num(r + 1)}px)`;
  const tile = (sel, w, h, list, op, name, sec) => [`${sel}{background-image:${dots(list)};background-size:${w}px ${h}px;opacity:${op};animation:${name} ${sec}s linear infinite}`];
  const gust = (r, x, y) => `radial-gradient(${num(r * 2.1)}px ${num(r)}px at ${x}% ${y}%,currentColor 45%,transparent)`;   // 바람에 눌린 눈송이
  const R = '.sim-vn-sky-rain', S = '.sim-vn-sky-snow', W = '.sim-vn-sky-storm', B = '.sim-vn-sky-blizzard';
  return [
    ...(fx.breathe ? [`.sim-vn-ch{transform-origin:50% 100%;animation:${BREATH}}`, '.sim-vn-ch-r{--simvn-bd:4.2s;--simvn-bl:-1.7s}',
      `@keyframes simvn-breathe{from{scale:1 1}to{scale:1 ${num(1 + 0.012 * p)}}}`] : []),
    ...(fx.drift ? ['.sim-vn-bg{transform-origin:50% 60%;animation:simvn-drift 24s ease-in-out infinite alternate}', `@keyframes simvn-drift{from{scale:1}to{scale:${num(1 + 0.06 * p)}}}`] : []),
    ...(fx.enter ? [`.sim-vn-in{translate:calc(${away} * ${num(-8 * p)}%) 0}`, `.sim-vn-ch-r.sim-vn-in{translate:calc(${away} * ${num(8 * p)}%) 0}`, `.sim-vn-nod{translate:0 calc(${away} * ${num(1.4 * p)}%)}`] : []),
    ...moodRules(fx, num, figPct),
    ...(fx.sky.length ? [`.sim-vn-sky{${FILL};overflow:hidden;pointer-events:none;color-scheme:only light}`] : []),
    ...(has('rain') ? [`${R}{background:rgba(20,34,70,.16);color:#d3e2ff}`, `${R}::before,${R}::after{content:"";position:absolute;top:-30%;left:-20%;right:-20%;bottom:-30%}`,
      ...tile(`${R}::before`, 150, 240, [drop(44, 14, 24), drop(34, 48, 70), drop(40, 82, 40)], 0.55, 'simvn-rain', 0.34),
      ...tile(`${R}::after`, 110, 180, [drop(26, 22, 60), drop(22, 56, 20), drop(28, 88, 78)], 0.32, 'simvn-rain2', 0.38),
      '@keyframes simvn-rain{from{transform:rotate(9deg) translateY(-240px)}to{transform:rotate(9deg) translateY(0)}}', '@keyframes simvn-rain2{from{transform:rotate(9deg) translateY(-180px)}to{transform:rotate(9deg) translateY(0)}}'] : []),
    ...(has('snow') ? [`${S}{color:#f4f8ff}`, `${S}::before,${S}::after{content:"";position:absolute;top:-530px;left:-24px;right:-24px;bottom:0}`,   // 무늬를 크게, 자리를 흩뜨려야 바둑판으로 안 보인다
      ...tile(`${S}::before`, 430, 520, [flake(3, 11, 17), flake(2.1, 37, 6), flake(3.4, 71, 28), flake(2.4, 91, 49), flake(1.9, 24, 43), flake(2.8, 52, 61), flake(2, 6, 72), flake(3.2, 33, 88), flake(2.3, 79, 81), flake(1.8, 63, 95)], 0.9, 'simvn-sway 5s ease-in-out infinite alternate,simvn-snow', 11),
      ...tile(`${S}::after`, 310, 390, [flake(1.4, 8, 12), flake(1.1, 29, 33), flake(1.6, 57, 8), flake(1.2, 83, 21), flake(1.5, 44, 52), flake(1.1, 95, 58), flake(1.3, 16, 67), flake(1.6, 68, 74), flake(1.2, 36, 91), flake(1.4, 88, 94)], 0.7, 'simvn-sway 7s ease-in-out infinite alternate-reverse,simvn-snow2', 13),
      '@keyframes simvn-snow{from{transform:translateY(0)}to{transform:translateY(520px)}}', '@keyframes simvn-snow2{from{transform:translateY(0)}to{transform:translateY(390px)}}', '@keyframes simvn-sway{from{translate:-16px 0}to{translate:16px 0}}'] : []),
    ...(has('heat') ? ['.sim-vn-sky-heat{background:radial-gradient(120% 80% at 50% 0%,rgba(255,196,84,.42),rgba(255,140,60,.12) 60%,transparent);animation:simvn-heat 3.2s ease-in-out infinite alternate}', '@keyframes simvn-heat{from{opacity:.55}to{opacity:1}}'] : []),
    // 폭우 (v1.72.0) — 굵고 비스듬한 비 두 겹과 옅은 번개. 번개는 드물고 옅게(빛에 예민한 사람) — 여섯 판에 한 번쯤, 화면 위쪽만 잠깐 밝아진다
    ...(has('storm') ? [`${W}{background:rgba(10,20,50,.3);color:#dbe7ff}`, `${W}::before,${W}::after{content:"";position:absolute;top:-40%;left:-30%;right:-30%;bottom:-40%}`,
      ...tile(`${W}::before`, 130, 260, [drop(74, 12, 20, 1.5), drop(58, 40, 66, 1.5), drop(66, 66, 34, 1.5), drop(52, 90, 82, 1.5)], 0.6, 'simvn-storm', 0.24),
      ...tile(`${W}::after`, 90, 190, [drop(40, 18, 56), drop(34, 48, 16), drop(44, 74, 84), drop(30, 94, 40)], 0.4, 'simvn-storm2', 0.27),
      `${W} i{${FILL};background:radial-gradient(90% 70% at 68% -8%,#e4edff,rgba(190,208,255,.5) 38%,transparent 78%);opacity:0;animation:simvn-flash 11s linear infinite}`,
      '@keyframes simvn-storm{from{transform:rotate(17deg) translateY(-260px)}to{transform:rotate(17deg) translateY(0)}}', '@keyframes simvn-storm2{from{transform:rotate(17deg) translateY(-190px)}to{transform:rotate(17deg) translateY(0)}}',
      '@keyframes simvn-flash{0%{opacity:0}62%{opacity:0}62.6%{opacity:.46}63.6%{opacity:.1}64.6%{opacity:.3}68%{opacity:0}100%{opacity:0}}'] : []),
    // 눈보라 (v1.72.0) — 바람에 날리는 눈 두 겹과 뿌연 안개. 무늬 한 칸씩 비스듬히 흘러 이음매가 안 보인다
    ...(has('blizzard') ? [`${B}{background:rgba(214,226,244,.14);color:#f6f9ff}`, `${B}::before,${B}::after{content:"";position:absolute;top:-330px;left:0;right:-440px;bottom:0}`,
      ...tile(`${B}::before`, 420, 320, [gust(4, 9, 14), gust(2.8, 27, 44), gust(4.6, 48, 11), gust(3.2, 63, 58), gust(2.6, 81, 27), gust(4.2, 91, 77), gust(3, 17, 84), gust(3.6, 39, 71), gust(2.7, 72, 90), gust(3.1, 55, 33), gust(2.8, 6, 62), gust(3.4, 70, 9)], 0.95, 'simvn-gale', 1.7),
      ...tile(`${B}::after`, 210, 170, [gust(1.9, 8, 22), gust(1.5, 24, 64), gust(2.1, 41, 13), gust(1.6, 58, 47), gust(2, 76, 80), gust(1.5, 90, 30), gust(1.9, 33, 88), gust(1.6, 66, 9), gust(1.7, 14, 42), gust(1.9, 85, 58)], 0.8, 'simvn-gale2', 1.25),
      `${B} i{${FILL};background:linear-gradient(100deg,rgba(236,243,255,.34),rgba(236,243,255,.08) 45%,rgba(236,243,255,.3));opacity:.5;animation:simvn-haze 5.5s ease-in-out infinite alternate}`,
      '@keyframes simvn-gale{from{transform:translate(0,0)}to{transform:translate(-420px,320px)}}', '@keyframes simvn-gale2{from{transform:translate(0,0)}to{transform:translate(-210px,170px)}}', '@keyframes simvn-haze{from{opacity:.4}to{opacity:.95}}'] : []),
    '@media (prefers-reduced-motion:reduce){.sim-vn-frame .sim-vn-ch,.sim-vn-frame .sim-vn-bg{animation:none!important;translate:none!important;transition:none!important}.sim-vn-frame .sim-vn-sky{display:none}}',
  ];
}

/** 표정 소리 (v1.43.0) — 소리 자리는 안 보이고, 켜고 끄는 단추는 전체화면의 [설정] 안에 */
const soundRules = () => ['.sim-vn-ses{display:none}',
  '.sim-vn-mute .sim-vn-snd .sim-vn-on{display:none}', '.sim-vn-mute .sim-vn-snd .sim-vn-off{display:inline}'];
/** 배경음악 단추 (v1.46.0) — 누를 때마다 보통 → 작게 → 꺼짐 → 크게. 지금 단계는 틀의 클래스로 가른다(보통이면 없다) */
const VN_LEVELS = { mid: '보통', low: '작게', off: '꺼짐', high: '크게' };
const musicRules = () => ['.sim-vn-mv{display:none}',
  '.sim-vn-frame:not(.sim-vn-mu-low):not(.sim-vn-mu-off):not(.sim-vn-mu-high) .sim-vn-mv-mid,.sim-vn-mu-low .sim-vn-mv-low,.sim-vn-mu-off .sim-vn-mv-off,.sim-vn-mu-high .sim-vn-mv-high{display:inline}'];

/** 봇이 꾸민 VN 틀 (v1.31.0, vn.css) — .sim-vn-frame 안으로 가두고 한 줄로. 리수가 <style>을 버리지 않게 꺾쇠는 뺀다 */
function skinCss(cfg) {
  return [cfg.css, cfg.castCss].filter(Boolean).map((css) => require('./render').scopeCss(css, '.sim-vn-frame').replace(/</g, '').replace(/\s*\n\s*/g, ' ')).join('');
}

/** 이 봇의 규칙들 — 하나하나 괄호 짝이 맞는 덩이다. 이 사이에서만 나눠 실을 수 있다. aired = 방송 규칙도 싣나(vnStyles) */
function vnRules(cfg, nCuts, aired = true) {
  const m = Math.min(nCuts, VN_MAX_CUTS);
  const move = [
    SCOPE_RULE,
    '.sim-vn-inline{display:none}',
    '.sim-vn-box{container-type:size;scroll-timeline-name:--simvng}',
    // 끝 컷도 판정 구간까지 올라오게 끝에 빈칸. 글이 짧아도 맨 위 예외(40px)를 지날 만큼은 내릴 수 있게
    // 맨 위 자를 늘인다 (폭이 0이면 스크롤 넓이에 안 들어간다)
    '.sim-vn-multi .sim-vn-box::after{content:"";display:block;height:66cqh}',
    `.sim-vn-multi .sim-vn-top{width:1px;height:calc(100% + ${VN_HOLD_PX * 2}px)}`,
  ];
  for (let i = 0; i < m; i++) move.push(`.sim-vn-s-${i}{view-timeline-name:--simvn${i}}`);
  // 층의 스위치 — 제 표식이 지나면 켜고(on), 다음 표식이 지나면 쉬고(gone), 맨 위에서는 첫 그림만(head · top). 뒤에 적은 것이 이긴다.
  // 다음 표식이 없는 끝 층의 gone은 아무 일도 안 한다. 글자는 번호만으로 정해진다 — 메시지마다 컷 수가 달라도 서로 안 덮게
  const here = 'cover 58% cover 58.1%', top = `0px ${VN_HOLD_PX / 2}px`;
  for (let i = 0; m > 1 && i < m; i++) {
    const A = [i && ['simvn-on linear forwards', `--simvn${i}`, here], i < VN_MAX_CUTS - 1 && ['simvn-gone linear forwards', `--simvn${i + 1}`, here], [`simvn-${i ? 'head' : 'top'} linear backwards`, '--simvng', top]].filter(Boolean);
    move.push(`.sim-vn-l-${i}{animation:${A.map((a) => a[0]).join()};animation-timeline:${A.map((a) => a[1]).join()};animation-range:${A.map((a) => a[2]).join()}}`);
  }
  // 스크롤 애니메이션이 없는 브라우저 — 무대를 감추고 지금처럼 글 사이 그림으로
  const still = [
    '.sim-vn-stage{display:none}',
    '.sim-vn-screen{height:auto;background:none;box-shadow:none}',
    '.sim-vn-box{overflow:visible;padding:0;background:none;border:0}',
  ];
  return [
    ...BASE_RULES, `.sim-vn-stage{position:relative;flex:0 0 ${cfg.stagePct}%;overflow:hidden;background:#101318}`, ...fullRules(cfg),
    `@supports (animation-timeline: --x) {${move.join('')}}`,
    `@supports not (animation-timeline: --x) {${still.join('')}}`,
    '@keyframes simvn-type{from{mask-position:0 100%,0 0,0 100%}70%{mask-position:0 30%,0 0,0 0}to{mask-position:0 0,0 0,0 0}}',
    '@keyframes simvn-more{from{transform:translateY(-2px)}to{transform:translateY(3px)}}',
    '@keyframes simvn-on{from,to{--simvn-on:1;--simvn-see:visible}}', '@keyframes simvn-gone{from,to{--simvn-see:hidden}}',
    '@keyframes simvn-head{from,to{--simvn-on:0;--simvn-see:hidden}}', '@keyframes simvn-top{from,to{--simvn-see:visible}}',
    ...fxRules(cfg.fx, cfg.figPct), ...(cfg.fx?.sound || cfg.castFx?.sound || cfg.achSound ? soundRules() : []), ...(cfg.bgm ? musicRules() : []),
    ...(cfg.cast && aired ? require('./streamview').castRules(cfg) : []),   // 라이브 방송 (v1.42.0) — 쓰는 봇만
    ...(cfg.ties ? tieRules(cfg) : []),   // 머리 위 아이콘 (v1.68.0) — 관계 단계를 켠 봇만
    ...(cfg.ask ? askRules(cfg) : []),   // 선택지 (v1.71.0) — 갈림길이 있는 봇만
    ...(cfg.names ? ['.sim-vn-who{display:inline-block;margin:8px 0 2px;padding:1px 12px;border-radius:12px;background:rgba(255,255,255,.14);font-weight:700;font-size:.92em}'] : []),
  ];
}
const vnCss = (cfg, nCuts) => vnRules(cfg, nCuts).join('') + skinCss(cfg);

const VN_STYLE_MAX = 8000;
/**
 * 메시지에 싣는 <style>들 (v1.59.0). 리수는 <style> 한 덩이를 통째로 해석하는데 길수록 제곱으로 느려진다(4.5만 자 22ms, 여섯으로 나누면 9ms — 메시지마다). 그래서 규칙 사이에서 나눈다.
 * 제작자 CSS는 따로 싣는다: 하나라도 못 읽으면 그 <style>을 통째로 버리므로, 한 덩이면 제작자의 오타가 우리 틀까지 지운다.
 * aired = 이 채팅에서 방송을 한 적이 있나. 없으면 방송 규칙(전체의 1/3)만 뺀다. 메시지의 CSS는 서로 덮으므로 나머지는 한 글자도 달라지면 안 된다 —
 * 방송 규칙은 선택자가 더 세서, 든 글과 안 든 글이 섞여도 모양이 같다(test-vn-style이 크롬에서 견준다).
 */
function vnStyles(cfg, nCuts, aired = true) {
  return [...packed(vnRules(cfg, nCuts, aired)), skinCss(aired ? cfg : { ...cfg, castCss: '' })].filter(Boolean).map((x) => `<style>${x}</style>`).join('');
}
/** 규칙들을 8천 자 안팎의 덩이로 */
function packed(rules) {
  const parts = [''];
  for (const r of rules) {
    if (parts.at(-1) && parts.at(-1).length + r.length > VN_STYLE_MAX) parts.push('');
    parts[parts.length - 1] += r;
  }
  return parts;
}

// ── 묶음 (v1.35.0) ───────────────────────────────────────────
// 클릭으로 읽기(vn.read: 'click')의 한 화면 = 이름표 + 대사, 또는 서술 한 문단. 본문의 덩이마다 감싸개를 둘러 두고, 전체화면에서 하나씩만 보인다.
// 스크롤로 읽을 때는 감싸개가 아무 일도 안 한다 — 그래서 켜고 끄는 데 다시 그릴 필요가 없다.

const VN_TYPE_STEP = 200, VN_TYPE_MAX = 12;   // 글이 켜지는 시간 = 단계 × 200ms (클래스로 싣는다 — 메시지 style의 변수는 리수가 거를 수 있다)
/** 글자 수 → 켜지는 단계 (2~12) */
const typeStep = (chars) => Math.max(2, Math.min(VN_TYPE_MAX, Math.ceil(chars * 18 / VN_TYPE_STEP)));
const OWN_BLOCK_RE = /^<div class="sim-vn-(?:cut|who|inline)">/;
/** 구분선 — 장식 부호(와 안 보이는 글자)만인 줄. 말줄임표 · 물음표 · 느낌표 · 따옴표 · 물결 · 하트가 들면 누가 한 말이다 (v1.59.0) */
const RULE_RE = /^[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufe0e\ufe0f\-‐-―−⸺⸻－*＊_＿=+#|/\\<>^·•‧∙⋅・※⁂⁎⁑★☆♠♢-♤♦♧❖\u2190-\u21ff\u2500-\u25ff\u2722-\u274b]*$/;
const MEDIA_RE = /<(?:m?img|video|table|iframe|audio)\b/i;
const plainOf = (s) => s.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|<[^<>]*>/gi, ' ').replace(/\s+/g, ' ').trim();
const unclosed = (s) => ['style', 'script', 'textarea'].some((k) => (s.match(new RegExp(`<${k}\\b`, 'gi')) || []).length > (s.match(new RegExp(`</${k}\\s*>`, 'gi')) || []).length)
  || (s.match(/<!--/g) || []).length > (s.match(/-->/g) || []).length;

/**
 * extractCuts가 낸 글 → { text, pages: [{ layer, step }] }. 덩이 = 빈 줄로 갈린 것. 우리가 넣은 표식 · 이름표와 구분선, 카드에 없는 그림뿐인 덩이는 다음 글에 붙는다.
 * 코드 울타리 · 모델이 쓴 상자 · 표 안에서는 가르지 않는다. layer = 그 묶음에서 보일 무대 층. hasAsset = 그 이름의 그림이 카드에 있나.
 * more = 아직 나오는 중인 글 (v1.59.0) — 끝에 그림만 먼저 왔으면 그 그림의 말도 곧 온다. 앞 사람의 말에 다음 사람의 그림이 떴다 돌아가지 않게 층에 안 세고 late로 따로 준다(정말 그림으로 끝난 글이면 어댑터가 조금 뒤 켠다).
 */
function wrapPages(text, hasAsset = () => true, more = false) {
  const blocks = [];
  let cur = [], fence = null, depth = 0;
  const cut = () => { if (cur.length) blocks.push(cur.join('\n')); cur = []; };
  for (const line of String(text).split('\n')) {
    const f = FENCE_RE.exec(line);
    if (fence) { cur.push(line); if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null; continue; }
    if (f) { fence = f[1]; cur.push(line); continue; }
    if (!line.trim() && depth === 0 && !unclosed(cur.join('\n'))) { cut(); continue; }
    cur.push(line);
    for (const m of line.matchAll(BOX_RE)) depth = Math.max(0, depth + (m[1] ? -1 : 1));
  }
  cut();
  const groups = [];
  let lead = [];
  const quiet = (b) => OWN_BLOCK_RE.test(b) || (RULE_RE.test(plainOf(b).replace(/&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|shy);/gi, '')) && !MEDIA_RE.test(b.replace(/<m?img\s*=\s*"([^"]*)"[^<>]*>/gi, (tag, name) => (hasAsset(name.trim()) ? tag : ''))));
  for (const b of blocks) {
    lead.push(b);
    if (quiet(b)) continue;
    groups.push(lead); lead = [];
  }
  const tail = groups.length ? lead : [];
  if (lead.length) { if (groups.length) groups[groups.length - 1].push(...lead); else groups.push(lead); }
  let layer = 0;
  const markIn = (list) => Number([...list.join('\n').matchAll(/sim-vn-s-(\d+)/g)].pop()?.[1] ?? layer);
  const pages = groups.map((g) => {
    layer = markIn(more ? g.filter((b) => !tail.includes(b)) : g);
    return { layer, step: typeStep(plainOf(g.filter((b) => !OWN_BLOCK_RE.test(b)).join(' ')).length) };
  });
  return { pages, groups, late: more && tail.length ? markIn(tail) : layer };
}

/**
 * 읽던 자리를 알아보는 지문 (v1.59.0) → { head, keys }. keys[k] = 0 … k-1번 묶음의 글자(FNV-1a), head = 글 첫머리 24자. 표식 · 그림 태그 · 빈칸은 뺀다 — 뒤가 자라거나 꼬리가 바뀌어도 앞의 지문은 그대로다.
 * 글을 통째로 들고 있지 않아도 "읽던 쪽까지 그대로인가"를 견줄 수 있다.
 */
function pageKeys(groups) {
  const said = groups.map((g) => plainOf(g.filter((b) => !OWN_BLOCK_RE.test(b)).join('\n')).replace(/\s+/g, ''));
  let h = 0x811c9dc5;
  return { head: said.join('').slice(0, 24), keys: [h, ...said.map((t) => { for (const ch of t) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0; return h; })] };
}

// ── 쪽지 (v1.57.2) ───────────────────────────────────────────
// 글 앞뒤에 붙는, 읽으라고 쓴 것이 아닌 상자 — 추론 모델의 <Thoughts>(리수가 글 앞에 붙인다)와 프롬프트 · 모듈이 시키는 <dm-memo> 같은 것.
// 리수와 정규식은 우리 **뒤에서** 그것을 접거나 지운다. 그 전에 한 쪽을 내주면 눌러 읽기에 빈 대사창이 뜨고(유저 채팅이 글 끝마다 그랬다, 2026-12-25),
// 생각은 빈 줄마다 쪼개져 대사가 된다. 상자 이름은 쓰는 사람마다 달라서 "HTML에 없는 이름"으로 알아본다.
const HTML_NAMES = new Set(('a abbr acronym address article aside audio b bdi bdo big blockquote br button canvas caption center cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed '
  + 'fieldset figcaption figure font footer form h1 h2 h3 h4 h5 h6 header hr i iframe img input ins kbd label legend li link main map mark math menu meter nav nobr noscript object ol optgroup option output p param picture pre '
  + 'progress q rp rt ruby s samp script section select small source span strike strong style sub summary sup svg table tbody td template textarea tfoot th thead time title tr track tt u ul var video wbr').split(' '));
const lettersOf = (s) => (plainOf(s).match(/[\p{L}\p{N}]/gu) || []).length;
const ownTag = (name) => !HTML_NAMES.has(name.toLowerCase());
const atLineStart = (text, i) => !/\S/.test(text.slice(text.lastIndexOf('\n', i - 1) + 1, i));
/** 그 이름의 여닫는 표식들 — [{ at, end, close }]. 이름은 [\w:-]뿐이라 그대로 식에 넣는다 */
const tagsOf = (text, name) => [...text.matchAll(new RegExp(`<(/?)${name}(?=[\\s>])[^<>]*>`, 'gi'))].filter((m) => !m[0].endsWith('/>')).map((m) => ({ at: m.index, end: m.index + m[0].length, close: !!m[1] }));
const boxEnd = (text, from, name) => { let d = 1; for (const t of tagsOf(text, name)) if (t.at >= from) { d += t.close ? -1 : 1; if (!d) return t.end; } return -1; };
const boxStart = (text, closeAt, name) => { const open = []; for (const t of tagsOf(text, name)) { if (t.at >= closeAt) break; if (t.close) open.pop(); else open.push(t.at); } return open.length ? open[open.length - 1] : -1; };

/**
 * 글 → { think, head, text, tail }. think = 틀 위로 뺄 생각, head · tail = 첫 쪽과 끝 쪽에 얹을 쪽지.
 * 글 가운데의 상자, 그림이 든 상자, 본문을 통째로 감싼 상자는 쪽지가 아니다 — 건드리지 않는다.
 */
function splitNotes(src, hasCut = () => false) {
  let text = String(src);
  const think = [], head = [], tail = [], T = /<(thoughts?|think(?:ing)?|reasoning)(?:\s[^<>]*)?>/gi;
  for (let m; (m = T.exec(text));) {
    if (!atLineStart(text, m.index)) continue;
    const end = boxEnd(text, T.lastIndex, m[1]);
    if (end < 0 && hasCut(text.slice(m.index))) break;   // 닫는 것을 잊은 채 본문이 이어진 글 — 생각으로 보면 본문이 사라진다
    think.push(text.slice(m.index, end < 0 ? text.length : end).trimEnd());
    text = text.slice(0, m.index) + (end < 0 ? '' : text.slice(end)); T.lastIndex = m.index;
  }
  // 그림이 나머지 글에 있으면 길어도 쪽지다(계획을 길게 적는 프롬프트). 그림이 어디에도 없으면 짧은 쪽이 쪽지다
  const whole = text, all = lettersOf(text), isNote = (b, rest) => !hasCut(b) && (hasCut(rest) || lettersOf(b) * 2 < all);
  for (let m; (m = /^\s*<([a-z][\w:-]*)(?:\s[^<>]*?)?(\/?)>/i.exec(text)) && ownTag(m[1]);) {
    const end = m[2] ? m[0].length : boxEnd(text, m[0].length, m[1]);
    if (end < 0 || !isNote(text.slice(0, end), text.slice(end))) break;
    head.push(text.slice(0, end).trim()); text = text.slice(end);
  }
  if (!head.some(lettersOf)) { head.length = 0; text = whole; }   // 글자 없는 표식(번역 단추 자리)뿐이면 원래 자리에 둔다
  const front = text;
  for (let m; (m = /<(\/?)([a-z][\w:-]*)(?:\s[^<>]*?)?(\/?)>\s*$/i.exec(text)) && ownTag(m[2]) && (m[1] || m[3]);) {
    const from = m[1] ? boxStart(text, m.index, m[2]) : m.index;
    if (from < 0 || !atLineStart(text, from) || !isNote(text.slice(from), text.slice(0, from))) break;
    tail.unshift(text.slice(from).trim()); text = text.slice(0, from);
  }
  if (!tail.some(lettersOf)) { tail.length = 0; text = front; }
  // 쓰다 끊긴 쪽지는 닫아 준다 — 숨기는 정규식은 흔히 "닫는 표식이나 글 끝까지"라서, 안 닫으면 뒤에 붙는 상태창과 단추까지 지운다
  const cut = [...text.matchAll(/(?:^|\n)[ \t]*<([a-z][\w:-]*)>[ \t]*(?=\n|$)/gi)].filter((m) => ownTag(m[1]) && boxEnd(text, m.index + m[0].length, m[1]) < 0).pop();
  if (cut && isNote(text.slice(cut.index), text.slice(0, cut.index))) { tail.unshift(`${text.slice(cut.index).trim()}\n</${cut[1]}>`); text = text.slice(0, cut.index); }
  if (!lettersOf(text) && (head.length || tail.length)) return { think: think.join('\n\n'), head: '', text: whole.trim(), tail: '' };   // 쪽지뿐인 글
  return { think: think.join('\n\n'), head: head.join('\n\n'), text: text.trim(), tail: tail.join('\n\n') };
}

// ── 조립 ─────────────────────────────────────────────────────

const esc = (s) => String(s ?? '').replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/&#60;/g, '&lt;').replace(/&#62;/g, '&gt;').replace(/&#38;/g, '&amp;');
const assetUrl = (name) => `{{raw::${String(name).replace(/[{}()<>"'\\|\r\n]/g, '').trim()}}}`;   // 리수가 display 뒤에 주소로 바꾼다
const hueOf = (s) => { let h = 0; for (const ch of String(s ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; };

/** 전체화면 고정 — 훅 출력과 어댑터가 같은 글자를 쓴다. z-index는 리수 메뉴 · 권한창(50~)보다 아래 */
const vnPinStyle = (p) => `position:fixed;left:${p.left}px;top:${p.top}px;width:${p.width}px;height:${p.height}px;z-index:40;margin:0;border-radius:0${p.fit > 0 ? `;--simvn-fit:${p.fit}px` : ''}`;

/** 소리 자리 (v1.43.0) — 층의 클래스 sim-vn-rg-k가 k번 소리를 가리킨다. 트는 것도, 튼 뒤 그림을 움직이게 하는 것(sim-vn-go)도 어댑터 몫 */
const posCls = (c) => `sim-vn-ch-${c.pos}${c.solo ? ' sim-vn-solo' : ''}${c.slip ? ' sim-vn-slip' : ''}`;
const ringCls = (layer, ses) => (layer.se ? ` sim-vn-rg-${ses.indexOf(layer.se)}` : '');
function layerHtml(layer, i, on, was, live, ses = [], go = false, gen = '', tie = null) {
  const h = hueOf(layer.place);
  const bg = layer.bg ? `url(${assetUrl(layer.bg)})` : `linear-gradient(160deg,hsl(${h},45%,34%),hsl(${(h + 50) % 360},40%,13%))`;
  const chars = layer.chars.map((c) => `<img class="sim-vn-ch ${posCls(c)}${c.mv ? ` sim-vn-${c.mv}` : ''}${c.act ? ` sim-vn-do-${c.act}${c.keep ? ' sim-vn-keep' : ''}` : ''}" src="${assetUrl(c.name)}" alt="">`).join('');
  const sky = VN_SKIES.includes(layer.sky) ? `<div class="sim-vn-sky sim-vn-sky-${layer.sky}">${['storm', 'blizzard'].includes(layer.sky) ? '<i></i>' : ''}</div>` : '';   // <i> = 번개 · 안개
  return `<div class="${on ? 'sim-vn-lon ' : ''}sim-vn-layer sim-vn-l-${i}${was ? ' sim-vn-was' : ''}${go ? ' sim-vn-go' : ''}${gen}${live && layer.chars.length > 1 ? ` sim-vn-k${layer.chars.length}` : ''}${ringCls(layer, ses)}${layer.song >= 0 ? ` sim-vn-tu-${layer.song}` : ''}"><div class="sim-vn-scene"><div class="sim-vn-bg" style="background-image:${bg}"></div>${chars}${layer.dim ? '<div class="sim-vn-dim"></div>' : ''}${sky}${tie ? layer.chars.map(tie).join('') : ''}${layer.place ? `<span class="sim-vn-place">${esc(layer.place)}</span>` : ''}</div></div>`;
}

/**
 * 층마다 배경음악 번호(song) (v1.46.0). 곡을 바꾸는 그림(vn.bgm의 packs)이 나오면 거기부터 메시지 끝까지 그 곡이다 — 그림마다 곡이 오가지 않게.
 * 앞 글이 그 곡으로 끝났고(wasHot) 이 글에도 그런 그림이 있으면 처음부터. 자리를 옮기면 풀린다. 반환: 그 곡으로 끝났나
 */
function songs(cfg, cuts, layers, ctx) {
  const hotAt = cuts.map((c) => c.kind === 'img' && c.name != null && bgmMod.isHot(cfg.bgm, c.pack, Object.values(routeTag(ctx.packs.find((p) => p.id === c.pack) || {}, c.name) || {})));
  let hot = !!ctx.wasHot && hotAt.some(Boolean), place = layers[0]?.place;
  layers.forEach((l, i) => {
    if (hotAt[i]) { hot = true; place = l.place; } else if (hot && l.place !== place) hot = false;
    l.song = l.tune ? (hot && l.tune.hot >= 0 ? l.tune.hot : l.tune.base) : -1;
  });
  return hot;
}

/**
 * 머리 위 아이콘 (v1.68.0, bonds) — 할 이야기가 있는 사람 위에. 자리는 그 사람의 그림과 같은 왼쪽 · 같은 높이의 빈 칸이고, 아이콘은 그 칸의 머리 끝에 선다.
 * marks = bond.bondMarks. 안 켜진 사람 것도 싣는다(켜고 끄는 것은 클래스 — 어댑터가 제자리에서 바꾼다).
 */
function tieMark(marks, whoOf) {
  const of = new Map(marks.people.flatMap((p) => [[p.id, p], [p.name, p]]));   // 그림 태그의 이름표가 표의 이름이나 id와 같으면 그 사람이다
  return (c) => {
    const p = of.get(whoOf(c));
    return p ? `<span class="sim-vn-bm ${posCls(c)} sim-vn-bk-${p.k}${p.on ? ' sim-vn-bon' : ''}${p.set ? ' sim-vn-bset' : ''}"><span class="sim-vn-bi sim-hit sim-hitvn-bond-${p.k}" style="top:${p.head.toFixed(1)}%"><span class="sim-vn-bh">${esc(marks.icon)}</span><span class="sim-vn-bt"><span>${esc(p.name)} · 할 이야기가 있어요</span><span>${esc(p.name)} · 다음 말에 둘만의 장면</span></span></span></span>` : '';
  };
}
/** 머리 위 아이콘의 모양 — 올려 두면 0.6초 동안 분홍이 차오르고, 다 차면 어댑터가 앱을 연다. 물러난 층의 것은 자리도 없앤다(안 그러면 안 보이는 것이 눌린다) */
function tieRules(cfg) {
  const F = '.sim-vn-frame.sim-vn-full', box = (h) => (h > 100 ? `height:${h}%;top:2%;bottom:auto` : `height:${h}%`), over = (h) => (h > 95 ? 'translate(-50%,6px)' : 'translate(-50%,-88%)');
  return [
    '.sim-vn-bm{position:absolute;bottom:0;height:92%;width:0;z-index:2;transition:left .35s ease}', `${F} .sim-vn-bm{${box(cfg.figPct)}}`,
    '.sim-vn-bi{display:none;position:absolute;left:0;width:38px;height:38px;align-items:center;justify-content:center;border-radius:50%;transform:translate(-50%,-74%);cursor:pointer;user-select:none;color-scheme:only dark;color:#fff}',
    `${F} .sim-vn-bi{width:48px;height:48px;transform:${over(cfg.figPct)}}`,
    '@container style(--simvn-see:visible){.sim-vn-bon>.sim-vn-bi{display:flex}}', '.sim-vn-paged .sim-vn-lon .sim-vn-bon>.sim-vn-bi{display:flex}',
    '.sim-vn-bh{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%;overflow:hidden;box-sizing:border-box;border:2px solid #ff9cc3;border-radius:50%;background:rgba(34,14,34,.86);box-shadow:0 0 14px rgba(255,120,170,.65);font-size:19px;line-height:1;animation:simvn-tie 1.9s ease-in-out infinite}',
    `${F} .sim-vn-bh{font-size:24px}`,
    '.sim-vn-bh::before{content:"";position:absolute;z-index:-1;top:0;left:0;right:0;bottom:0;background:#ff6f9f;transform:translateY(100%);transition:transform .15s ease-out}', '.sim-vn-bh{isolation:isolate}',
    '.sim-vn-bi:hover .sim-vn-bh{animation-play-state:paused}', '.sim-vn-bi:hover .sim-vn-bh::before{transform:none;transition:transform .6s linear}', '.sim-vn-bset .sim-vn-bh::before{transform:none}', '.sim-vn-bset .sim-vn-bh{border-color:#ffe2a8;animation:none}',
    '.sim-vn-bt{position:absolute;left:calc(100% + 8px);top:50%;transform:translateY(-50%);padding:5px 11px;border-radius:8px;background:rgba(34,14,34,.92);color:#ffe3ee;font-size:12.5px;line-height:1.4;white-space:nowrap;opacity:0;visibility:hidden;transition:opacity .15s ease;pointer-events:none}',
    '.sim-vn-ch-r .sim-vn-bt{left:auto;right:calc(100% + 8px)}', '.sim-vn-bi:hover .sim-vn-bt{opacity:1;visibility:visible}', '.sim-vn-bt>span+span{display:none}', '.sim-vn-bset .sim-vn-bt>span{display:none}', '.sim-vn-bset .sim-vn-bt>span+span{display:inline}',
    '@keyframes simvn-tie{0%,100%{transform:none}50%{transform:translateY(-5px) scale(1.06)}}', '@media (prefers-reduced-motion:reduce){.sim-vn-frame .sim-vn-bh{animation:none}}',
  ];
}

/** 카드의 mp3로 갈아 끼운 연출 소리 (v1.62.0) — [[열쇠, 주소]] */
const castSounds = (fx, have) => (fx.sound ? Object.entries(fx.sounds).map(([k, n]) => [k, soundFile(n, have)]).filter(([, f]) => f).map(([k, f]) => [k, assetUrl(f)]) : []);
/** 후원 연출이 쓸 무대 (v1.62.0) — r번 묶음에 서 있는 사람들(왼쪽부터) · 무대 한 벌의 HTML · 배경. 그 묶음에 아무도 없으면 가까운 앞뒤에서 */
function sceneFor(cfg, layers, pages, ctx, assetSet) {
  const fx = cfg.castFx, { eyesOf } = require('./castfx'), memo = new Map();
  const near = (k) => [k, ...Array.from({ length: layers.length }, (_, i) => [k + i + 1, k - i - 1]).flat()].find((i) => layers[i]?.chars.length) ?? k;
  /** 팩이 칸마다 아는 낱말로 읽히나 — routeTag는 모르는 낱말(calm.2)도 받아 주므로 그것만으로는 번호를 못 가른다 */
  const knows = (n) => ctx.packs.some((p) => { const v = routeTag(p, n); return !!v && (p.slots || []).every((s) => v[s.id] == null || (s.values || []).includes(v[s.id])); });
  const person = (c) => {   // 번호가 붙은 그림(…smile.2)은 떼고 읽는다
    const plain = c.name.replace(/[._-]\d+$/, ''), base = plain !== c.name && !knows(c.name) && ctx.packs.some((p) => routeTag(p, plain)) ? plain : c.name, packs = ctx.packs.filter((p) => routeTag(p, base)), vals = packs.length ? routeTag(packs[0], base) : {}, who = c.who || Object.values(vals)[0] || c.name, name = cfg.names?.[who] || who;
    const glad = smileOf(packs, base, c.name, fx, assetSet, ctx.picks, ctx.n);
    return { pos: c.pos, who: name, src: assetUrl(c.name), ...(glad && glad !== c.name ? { smile: assetUrl(glad) } : {}), eye: eyesOf(fx, glad, glad?.replace(/[._-]\d+$/, ''), c.name, plain, who, name) };
  };
  return (r) => {
    const k = near(Math.min(pages[r]?.layer ?? 0, VN_MAX_CUTS - 1));
    if (!memo.has(k)) {
      const l = layers[k] || { chars: [] }, order = { l: 0, c: 1, r: 2 }, chars = [...l.chars].sort((a, b) => order[a.pos] - order[b.pos]), h = hueOf(l.place);
      memo.set(k, { people: chars.map(person), html: layerHtml({ ...l, chars: l.chars.map((c) => ({ name: c.name, pos: c.pos })), place: null, se: null, song: -1 }, 99, false, false, true),
        bg: `background-image:${l.bg ? `url(${assetUrl(l.bg)})` : `linear-gradient(160deg,hsl(${h},45%,34%),hsl(${(h + 50) % 360},40%,13%))`}` });
    }
    return memo.get(k);
  };
}
/**
 * 같은 사람의 웃는 그림 — 이름에서 표정 칸의 낱말만 바꿔 카드에 있는 것을 찾는다. 번호가 여럿이면 눈 자리를 찍어 둔 것 가운데서 글마다 돌아가며. 없으면 null.
 * packs = 이 이름을 읽는 팩들(표정이 없는 팩의 그림이면 표정 팩이 대신 답한다), shown = 지금 서 있는 그림(번호까지)
 */
function smileOf(packs, name, shown, fx, have, picks, n = 0) {
  for (const w of fx.smile) for (const pack of packs) for (const slot of pack.slots || []) {
    const now = routeTag(pack, name)[slot.id];
    if (!now || !(slot.values || []).includes(w)) continue;
    const at = name.toLowerCase().lastIndexOf(String(now).toLowerCase()), to = now === w ? name : name.slice(0, at) + w + name.slice(at + now.length);
    const many = picks?.get(to), own = many?.filter((x) => fx.faces.some((f) => f.who === x)) || [];
    if (now === w) return own.length && !own.includes(shown) ? own[seedOf(n, 0, to) % own.length] : null;   // 이미 웃는다 — 눈 자리를 모르는 번호면 아는 번호로
    if (many?.length) return own.length ? own[seedOf(n, 0, to) % own.length] : many[0];
    if (!have || have.has(to)) return to;
  }
  return null;
}

/** 서술에서 그 장소를 가리키는 첫 자리 — 이름이나, 다른 장소와 겹치지 않는 그 이름의 낱말(‘언덕 전망대’의 전망대). 갈 곳으로 부른 것(숙소로 · 숙소까지)은 빼고, 없으면 -1 */
function pointsAt(said, name, places) {
  const words = [name, ...name.split(/\s+/).filter((w) => w !== name && w.length > 1 && !places.some((p) => p !== name && p.includes(w)))];
  const hits = words.map((w) => said.search(new RegExp('(?<![가-힣\\w])' + escRe(w) + '(?!으로|로|까지|행|[ \\t]*쪽)'))).filter((i) => i >= 0);
  return hits.length ? Math.min(...hits) : -1;
}
/**
 * 단추가 먼저 옮긴 턴의 첫 장면이 옮긴 곳(here)인가 — 보조가 시작 장소를 안 적은 글에서만 쓴다 (v1.77.1).
 * 어느 쪽도 안 가리키면 아니다: 실제 채팅에서 단추로 시작한 16턴 가운데 옮긴 곳에서 시작한 글은 없었고, 직전 장소의 이름은 안 적는 때가 많았다.
 */
function startsHere(said, left, here, places) {
  const h = pointsAt(said, here, places), l = pointsAt(said, left, places);
  return h >= 0 && (l < 0 || h < l);
}

/**
 * 마커를 뗀 본문 → VN 틀 HTML. ctx 항목은 계획 "정한 것 — renderVnMessage".
 * 틀은 빈 줄로 뗀 블록들이다: 여는 부분 · 본문 · 대사창 닫기 · 상태창 · 단추 칸. 본문과 상태창은 지금 채팅에서처럼 마크다운을 탄다
 * (글자형 상태창의 줄바꿈이 마크다운 몫이라, 닫는 부분에 붙이면 한 줄로 뭉친다).
 */
function renderVnMessage(content, ctx) {
  const { cfg, n, assetSet, picks } = ctx, cast = cfg.cast && ctx.cast ? ctx.cast : null;   // cast = 라이브 방송 { live, chat, drip, tools, post } (v1.42.0)
  const loud = !!cfg.fx?.sound?.some((r) => soundFile(r.name, assetSet)) || !!(cast && cfg.castFx?.sound) || !!cfg.achSound;   // 카드에 소리가 하나라도 있나 (v1.43.0). 방송 연출의 소리는 카드에 없어도 난다
  const packOf = (c) => ctx.packs.find((p) => p.id === c.pack), act = (c) => (cfg.fx?.mood ? moodOf(cfg, packOf(c), c.name) : null), se = (c) => (loud ? soundOf(cfg, packOf(c), c.name, assetSet) : null);
  const tagRes = tagPatterns(ctx.packs).map((p) => p.re), raw = require('./outside').openReply(String(content).replace(/\r\n/g, '\n')), note = splitNotes((cfg.letters ? letterMod.dress(raw, cfg.names) : raw).trim(), (s) => tagRes.some((re) => s.search(re) >= 0));   // 쪽지 (v1.57.2)
  // 떠난 사람 (v1.69.0) — 방송은 다 같이 앉아 있는 자리라 안 내린다. left = 앞 글이 끝난 장면: 단추로 떠난 턴이면 이 글의 시작과 장소가 다르다
  const whoIn = (name) => { for (const n of [name, name.replace(/[._-]\d+$/, '')]) { const v = ctx.packs.map((p) => routeTag(p, n)).find(Boolean); if (v) return Object.values(v)[0]; } return name; };
  const left = ctx.left && ctx.startWords && ctx.left.place && ctx.startPlace && ctx.left.place !== ctx.startPlace ? ctx.left : null;
  const prevChars = left && cfg.leave !== false ? [] : (ctx.prevChars || []).map((name) => ({ who: whoIn(name), name }));
  const exits = cast || cfg.leave === false ? null : { here: prevChars.map((p) => p.who), live: !!ctx.more, to: left && !ctx.moveAnchor && !ctx.sceneMoves?.length ? ctx.startPlace : null };
  const body = extractCuts(balanceHtml(note.text), ctx.packs, { anchor: ctx.moveAnchor, sceneMoves: ctx.placeScene ? ctx.sceneMoves : null, assetSet, names: cfg.names, wake: (c) => !!(act(c) || se(c)), exits, slept: ctx.left && ctx.placeScene ? ctx.slept ?? null : null });
  body.text = dropCues(body.text);   // 컷이 못 된 지시(줄 가운데 · 상한 뒤)는 글에서 걷는다
  for (const c of body.cuts) if (c.kind === 'img') { if (cfg.fx?.mood) c.act = act(c); if (loud) c.se = se(c); }
  const bgOf = (words) => (words ? pickBg(bgCandidates(cfg.bg.pattern, words, cfg.bg.fallback), assetSet) : null);
  const cues = body.cuts.filter((c) => c.cue), scenes = cues.length && ctx.cueScenes ? ctx.cueScenes(cues.map((c) => c.cue)) : [];
  cues.forEach((c, i) => { if (scenes[i]) c.scene = { bg: bgOf(scenes[i].words), place: scenes[i].place, sky: scenes[i].sky, tune: scenes[i].tune }; });
  // AI가 보낸 이름은 무대 지시문으로 해석하지 않는다. 장소만 바꾼 사본을 조회하고 마지막 컷은 실제 정산 상태를 쓴다.
  const here = { words: ctx.startWords, place: ctx.startPlace, sky: ctx.startSky, tune: ctx.startTune }, done = { words: ctx.endWords, place: ctx.endPlace, sky: ctx.endSky, tune: ctx.endTune };
  const setScene = (c, sc) => { c.scene = { bg: bgOf(sc.words), place: sc.place, sky: sc.sky, tune: sc.tune }; };
  const stops = body.cuts.filter((c) => c.atPlace), splits = body.cuts.some((c) => c.dawn);
  // 하루를 넘긴 글 (v1.77.1) — 아침이 오기 전의 장면은 전날의 시계와 하늘로. 아침이 어디인지 글로도 시각으로도 모르면 나누지 않는다
  const clock = ctx.slept != null && ctx.left && body.dawn !== -1 ? eveTimes(stops.map((c) => c.row), ctx.slept) : [];
  const eve = splits || clock.some((x) => x.at || x.over);
  {
    let night = eve, t = ctx.slept;
    const steps = body.cuts.filter((c) => c.atPlace || c.dawn || (c.kind === 'move' && !c.cue)), ends = (i) => { const next = steps[i + 1]; return !next || next.dawn || (!splits && clock[stops.indexOf(next)]?.over); };
    steps.forEach((c, i) => {
      const k = stops.indexOf(c), place = c.atPlace || (c.kind === 'move' && !c.dawn ? ctx.endPlace : null);
      if (c.dawn || (!splits && clock[k]?.over)) night = false;
      if (!place) setScene(c, stops.some((x) => body.cuts.indexOf(x) > body.cuts.indexOf(c)) || ctx.endPlace !== ctx.startPlace ? here : done);
      else if (night) {
        // 적힌 시각이 없으면 앞 장면의 시각 그대로, 단추가 데려다 놓은 곳에서 밤이 끝나면 잠자리에 든 때다
        t = Math.max(t, clock[k]?.at ?? (ends(i) && place === ctx.startPlace ? dayOf(ctx.slept) + NIGHT - DAWN : t));
        setScene(c, ctx.placeScene(place, t));
      } else if (c.atPlace) setScene(c, k === stops.length - 1 ? done : ctx.placeScene(place));
    });
  }
  const swap = body.cuts.find((c) => c.swap);
  const first = swap ? left : openingOf();
  if (swap && !swap.scene) setScene(swap, here);
  /** 첫 장면 — 단추가 먼저 옮긴 턴은 보조가 적은 시작 장소, 없으면 첫 도착 전 서술로 가린다. 그 뒤로 장면이 안 바뀌는 글은 옮긴 곳 그대로 둔다 */
  function openingOf() {
    const typing = !!ctx.more && ctx.slept != null;   // 쓰는 중 — 아침이 아직 안 왔을 뿐이다
    if (!ctx.left || !ctx.placeScene || body.dawn === -1 || !(stops.length || splits || typing || (ctx.sceneStart && body.cuts.some((c) => c.kind === 'move')))) return here;
    const before = (place) => (place === ctx.left.place ? ctx.left : ctx.placeScene(place, ctx.leftAt ?? null));
    if (ctx.sceneStart) return ctx.sceneStart === ctx.startPlace && !eve ? here : before(ctx.sceneStart);
    if (!left) return eve || typing ? ctx.left : here;
    const said = narration(stops.length ? note.text.slice(0, Math.max(0, findAnchor(note.text, ctx.sceneMoves[0].anchor))) : note.text.split('\n').find((l) => /[가-힣A-Za-z]/.test(narration(l))) || '');
    if (ctx.skipped ? pointsAt(said, left.place, Object.keys(cfg.bg.places)) < 0 : startsHere(said, left.place, ctx.startPlace, Object.keys(cfg.bg.places))) return eve ? before(ctx.startPlace) : here;
    return left;
  }
  const layers = stageLayers(body.cuts, {
    n, picks, startBg: bgOf(first.words), endBg: bgOf(ctx.endWords),
    startPlace: first.words ? first.place ?? '' : null, endPlace: ctx.endPlace, startSky: first.sky, endSky: ctx.endSky, startTune: first.tune, endTune: ctx.endTune, prevChars, named: !!ctx.ties,
    ...(cast ? { max: 3, stays: (who) => !!cast.live.host && (who === cast.live.host || cfg.names?.[who] === cast.live.host) } : {}),
  });
  const music = !!cfg.bgm?.some((r) => soundFile(r.name, assetSet)), hot = cfg.bgm ? songs(cfg, body.cuts, layers, ctx) : false;
  const acting = layers.some((l) => l.chars.some((c) => c.act));
  const ses = [...new Set(layers.slice(0, VN_MAX_CUTS).map((l) => l.se).filter(Boolean))];
  const buttons = ctx.buttons || [];
  // 묶음 (v1.35.0) — at = 이 글에서 지금 보는 묶음 { i, age(ms) }. 다시 그려져도 읽던 자리, 켜지던 글도 켜지던 데서
  const { pages, groups, late } = wrapPages(body.text, (name) => !assetSet || assetSet.has(name) || assetSet.has(stripImgExt(name)), !!ctx.more);
  // 그 묶음의 그림이 켜질 때 하는 것 (v1.59.0) — fx = 동작 · 소리의 이름(없으면 빈 글), se = 소리가 딸렸나
  const fxOf = (k) => { const l = layers[k], act = l ? l.chars.filter((c) => c.act && !c.keep).map((c) => c.name) : []; return { layer: k, se: !!l?.se, fx: l?.se || act.length ? `${k}:${act}:${l.se || ''}` : '' }; };
  pages.forEach((p, i) => Object.assign(p, fxOf(p.layer), i === pages.length - 1 && late !== p.layer ? { late: fxOf(late) } : {}));
  // 💌 손편지 (v1.73.0) — 한 통이 한 쪽. 눌러 읽는 전체화면에서는 무대 위에 봉투가 열리고, 그 쪽의 글은 감춘다
  const mail = cfg.letters ? groups.map((g, i) => ({ i, html: g.map((b) => letterMod.overlay(b, i)).join('') })).filter((x) => x.html) : [];
  for (const m of mail) pages[m.i].step = 9;   // 봉투가 열리고 편지지가 올라오기까지 1.65초 — 그 뒤에는 다시 그려도 멈춘 그림
  const idle = !!note.think && !pages.length, fs = idle ? null : ctx.fs;   // 아직 생각뿐인 글 — 읽을 것이 올 때까지 전체화면의 앞 글을 밀어내지 않는다 (v1.59.0)
  // 자리를 함수로 주면 묶음이 갈린 뒤에 묻는다 (v1.59.0) — { i, age, fresh, moving(동작이 아직 도는 중), go(소리를 튼 층), gen(자리를 처음으로 돌린 횟수) }
  const seat = (typeof ctx.at === 'function' ? ctx.at({ pages, idle, ...pageKeys(groups) }) : ctx.at) || {}, fresh = seat.fresh ?? !!ctx.fresh, moving = seat.moving ?? fresh;
  if (note.head) groups[0].unshift(balanceHtml(note.head));   // 접히거나 지워져도 빈 쪽이 안 남는 자리
  if (note.tail) groups[groups.length - 1].push(balanceHtml(note.tail));
  const last = Math.max(0, pages.length - 1), at = Math.max(0, Math.min(last, seat.i || 0)), age = Math.max(0, seat.age || 0);
  const typed = pages[at] && age >= pages[at].step * VN_TYPE_STEP;
  // 묶음마다 상자를 씌우면 문단이 모두 상자의 첫 · 마지막 자식이 된다 — 리수(p:first-child)와 테마(p:last-child)가 그 여백을 줄여 문단 사이가 붙는다(v1.35.0).
  // 안 보이는 칸을 앞뒤에 끼워 상자가 없을 때와 같은 자리로 둔다. 글 전체의 마지막 문단은 원래 마지막 자식이다
  const gap = '<div class="sim-vn-gap"></div>';
  // 자리를 처음으로 돌린 글은 묶음 · 층의 클래스와 쪽수를 전부 새 글자로 (v1.59.0) — 리수는 앞에 그린 HTML과 달라진 것만 옮겨서, 넘기며 화면에서 고친 것이 옛 쪽인 채로 남는다
  const gen = seat.gen ? ` sim-vn-g${seat.gen % 10}` : '';
  const pageHtml = groups.map((g, i) => `<div class="sim-vn-pg sim-vn-pg-${i} sim-vn-t-${pages[i].step} sim-vn-pl-${pages[i].layer}${mail.some((m) => m.i === i) ? ' sim-vn-lp' : ''}${gen}${i === at ? ` sim-vn-at${typed ? ' sim-vn-done' : ''}` : ''}">${gap}\n\n${(mail.length ? g.map(letterMod.sealed) : g).join('\n\n')}\n\n${i < last ? gap : ''}</div>`).join('\n\n');
  const lit = Math.min(pages[at]?.layer ?? 0, VN_MAX_CUTS - 1);
  const whoOf = (c) => { const who = c.who || whoIn(c.name); return cfg.names?.[who] || who; };
  const tie = ctx.ties && !cast ? tieMark(ctx.ties, whoOf) : null;
  const air = cast ? require('./streamview').castParts(cast, { tools: cast.tools, post: cast.post, pages: Math.max(1, pages.length), at, fresh, ...(cfg.castFx ? { fx: cfg.castFx, scene: sceneFor(cfg, layers, pages, ctx, assetSet), sounds: castSounds(cfg.castFx, assetSet) } : {}) }) : null;
  // 🧾 결과 종이 (v1.64.0) · 🏅 업적 (v1.63.0) — 마지막 글에만. 번호는 라이브 연출 뒤에 이어 매긴다. 결과가 먼저, 업적이 나중
  const notes = ctx.papers ? require('./paperview').popsHtml(ctx.papers.pops, { pages: Math.max(1, pages.length), at, fresh, from: air?.shows?.length || 0, before: air?.shows || [], done: ctx.papers.done, playing: ctx.papers.playing, pic: (name) => (!assetSet || assetSet.has(name) ? assetUrl(name) : '') }) : null;
  const feats = ctx.ach ? require('./achview').popsHtml(ctx.ach.pops, { pages: Math.max(1, pages.length), at, fresh, from: (air?.shows?.length || 0) + (notes?.shows.length || 0), before: [...(air?.shows || []), ...(notes?.shows || [])], done: ctx.ach.done, playing: ctx.ach.playing, wall: ctx.ach.wall, sounds: Object.entries(ctx.ach.pops.cfg.sounds).map(([k, s]) => [k === 'big' ? 'achb' : 'achs', soundFile(s, assetSet)]).filter(([, f]) => f).map(([k, f]) => [k, assetUrl(f)]) }) : null;
  const styled = (rules) => packed(rules).map((x) => `<style>${x}</style>`).join(''), shows = [...(air?.shows || []), ...(notes?.shows || []), ...(feats?.shows || [])];
  const cls = ['sim-vn-frame', `sim-vn-n-${n}`,
    layers.length > 1 && 'sim-vn-multi', !ctx.statusHtml && 'sim-vn-nost', !buttons.length && 'sim-vn-nobt', ctx.statusTop && 'sim-vn-stop', ctx.fsOk && 'sim-vn-fsok',
    idle && 'sim-vn-wait', air && 'sim-vn-live', fs && 'sim-vn-full', !air && fs?.hidden && 'sim-vn-hidebox', !air && fs?.center && 'sim-vn-center', fs?.paged && 'sim-vn-paged', fs?.menu && 'sim-vn-menuon', fs?.redo && 'sim-vn-redoon', loud && fs?.mute && 'sim-vn-mute', music && fs?.level && fs.level !== 'mid' && `sim-vn-mu-${fs.level}`, at === last && 'sim-vn-last'].filter(Boolean).join(' ');
  const pin = fs?.pin ? ` style="${vnPinStyle(fs.pin)}"` : '';
  const asks = cfg.ask && typeof ctx.ask === 'string';   // 선택지 자리 (v1.71.0) — 마지막 글에만. 걸린 것이 없으면 빈 채로 두고, 생기면 어댑터가 제자리에서 채운다
  const twin = (on, off) => `<span class="sim-vn-on">${on}</span><span class="sim-vn-off">${off}</span>`;
  const html = [
    note.think,
    `<div class="${cls}"${pin}><div class="sim-vn-screen"><div class="sim-vn-stage"><div class="sim-vn-layers">${layers.slice(0, VN_MAX_CUTS).map((l, i) => layerHtml(l, i, i === lit, acting && i === lit && !moving, !!air, ses, i === lit && seat.go === i, gen, tie)).join('')}</div>${air ? air.stage : ''}`
      + (loud ? `<span class="sim-vn-ses">${ses.map((s, k) => `<audio class="sim-vn-se-${k}" preload="none" src="${assetUrl(s)}"></audio>`).join('')}<span class="sim-vn-ring"></span><span class="sim-vn-hush"></span></span>` : '')
      + `<div class="sim-vn-menu"><div class="sim-vn-mbar"><span class="sim-vn-fs sim-hit sim-hitvn-fs">${twin('⛶ 전체화면', '▭ 최소화')}</span><span class="sim-vn-gear sim-hit sim-hitvn-menu">⚙ 설정 ${twin('▾', '▴')}</span></div>`
      + `<div class="sim-vn-mlist"><span class="sim-vn-swap sim-hit sim-hitvn-swap">⇄ 배치</span><span class="sim-vn-read sim-hit sim-hitvn-read">${twin('👆 눌러서 읽기', '☰ 스크롤로 읽기')}</span>`
      + (loud ? `<span class="sim-vn-snd sim-hit sim-hitvn-snd">${twin('🔊 소리 켜짐', '🔇 소리 꺼짐')}</span>` : '')
      + (music ? `<span class="sim-vn-bgm sim-hit sim-hitvn-bgm">🎵 음악 ${Object.entries(VN_LEVELS).map(([k, t]) => `<span class="sim-vn-mv sim-vn-mv-${k}">${t}</span>`).join('')}</span>` : '')
      + '<span class="sim-vn-redo sim-hit sim-hitvn-redo">↻ 리롤</span></div></div>'
      + `<div class="sim-vn-pgbar"><span class="sim-vn-back sim-hit sim-hitvn-back">◀</span><span class="sim-vn-pgno">${at + 1} / ${last + 1}${' '.repeat((seat.gen || 0) % 10)}</span><span class="sim-vn-more">▼</span></div>`
      + `<span class="sim-vn-hide sim-hit sim-hitvn-hide">${twin('숨기기', '대화창')}</span>`
      + (asks ? `<div class="sim-vn-asks sim-vn-td-${pages[last]?.step ?? 2}">${ctx.ask}</div>` : '')
      + `</div>${air ? air.chat : ''}${air?.fx || ''}${ctx.lean ? '' : vnStyles(cfg, layers.length, !!cast || ctx.aired !== false)}${air?.shows ? styled(require('./castfx').showRules()) : ''}${notes ? notes.html + styled(require('./paperview').messageRules({ day: ctx.papers.pops.list.some((d) => d.look === 'day'), bond: ctx.papers.pops.list.some((d) => d.look === 'bond'), photo: ctx.papers.pops.list.some((d) => d.look === 'photo'), stagePct: cfg.stagePct })) : ''}${feats ? feats.html + styled(require('./achview').messageRules({ stagePct: cfg.stagePct, sideW: cfg.sideW })) : ''}${/cfx-late/.test((notes?.html || '') + (feats?.html || '')) ? styled(require('./streamview').lateRules()) : ''}${mail.length ? `<div class="ltr-fxs">${mail.map((m) => m.html).join('')}</div>${styled([...letterMod.sheetRules(), ...letterMod.overRules(), ...letterMod.scrollRules(), ...letterMod.pageRules(mail.map((m) => m.i))])}` : ''}<div class="sim-vn-box"><span class="sim-vn-top"></span>`,
    pageHtml,
    asks && `<div class="sim-vn-fin"></div><div class="sim-vn-askt">${ctx.ask}</div>`,
    '</div></div>',
    ctx.statusHtml,
    `<div class="sim-vn-btns">${air && buttons.length ? air.buttons : ''}${buttons.map((b, k) => `<span class="sim-vn-pb${b.armed ? ' sim-vn-armed' : ''}${b.news ? ' sim-vn-new' : ''} sim-hit sim-hitvn-btn-${k}">${esc(`${b.icon || ''} ${b.label || ''}`.trim())}</span>`).join('')}</div></div>`,
  ].filter(Boolean).join('\n\n');
  return { html, pages, hot, ...(air?.shows || notes || feats ? { shows } : {}), lastChars: layers[layers.length - 1].chars.map((c) => c.name) };
}

module.exports = {
  askHtml: (...a) => require('./render').askHtml(...a), VN_LEVELS, dropCues, cueState, VN_DEFAULTS, VN_RANGES, VN_POWER, VN_SKIES, VN_MOODS, moodOf, soundOf, soundFile, skyFx, VN_MAX_CUTS, VN_HOLD_PX, VN_LAYOUTS,
  VN_MAX_MOVES, leftBehind, leftClock, stateAt, placeBgName, vnConfig, placeVarOf, validateVn, bgWords, stateScene, bgCandidates, pickBg,
  tagPatterns, routeTag, balanceHtml, extractCuts, seedOf, vnPick, stageLayers,
  vnCss, vnStyles, vnPinStyle, renderVnMessage, wrapPages, splitNotes, VN_READS, VN_TYPE_STEP,
};
