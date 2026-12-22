// VN 무대 (v1.29.0) — 심코어 마커가 붙은 응답 하나를 VN 화면(무대 + 대사창)으로 그린다.
//
// 원칙
//   · **옵트인** — vn.on === true 일 때만. 절이 없거나 꺼진 봇은 한 글자도 안 바뀐다.
//   · **화면 전용** — 상태를 바꾸지 않고, 저장된 메시지도 고치지 않는다.
//   · 배경 이름은 상태에서 짓는다 (장소 · 시간대 · 날씨 낱말). 모델이 그림 이름을 짓지 않는다 —
//     줄인 이름은 리수의 비슷한 이름 찾기가 엉뚱한 그림으로 바꿔 끼운다.
// 설계: docs/design-VN-무대.md §9 · 계획: docs/plans/2026-12-22-VN-무대.md

const { evaluate, truthy } = require('./expr');

const VN_LAYOUTS = ['right', 'center'];   // 전체화면 배치 — UI 1(기둥 오른쪽) · UI 2(기둥 가운데)
const VN_MAX_CUTS = 60;                   // CSS가 바꾸는 컷 상한 (timeline-scope 글자가 고정이라 끝이 있다)
const VN_HOLD_PX = 40;                    // 맨 위 예외 — 대사창을 이만큼 내리는 동안 둘째 그림으로 넘어간다
const VN_DEFAULTS = Object.freeze({
  stagePct: 60, layout: 'right', sideW: 28, statusPct: 34, buttonsPct: 15, figPct: 100,
  bg: Object.freeze({ pattern: 'bg.{place}.{time}.{weather}' }),
});
const RANGES = { stagePct: [25, 85], sideW: [18, 50], statusPct: [0, 50], buttonsPct: [0, 30], figPct: [60, 150] };
const STEP_RE = /\{(place|time|weather)\}/g;

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const inRange = (k, v) => typeof v === 'number' && v >= RANGES[k][0] && v <= RANGES[k][1];
/** 이름 꼴이 쓸 수 있는 글인가 — 아는 자리만 있고 괄호가 남지 않는다 */
const patternOk = (p) => filled(p) && !/[{}]/.test(p.replace(STEP_RE, ''));
/** 낱말 표에서 찾기 — 표가 물려받은 이름(constructor 등)은 낱말이 아니다 */
const wordIn = (table, key) => (isObj(table) && Object.prototype.hasOwnProperty.call(table, key) && filled(table[key]) ? table[key].trim() : '');

/** 설정 — 꺼져 있으면 null. 범위 밖 값은 기본값으로 읽는다 (검증이 오류로 잡지만 화면은 깨지지 않게) */
function vnConfig(schema) {
  const v = schema?.vn;
  if (!isObj(v) || v.on !== true) return null;
  const b = isObj(v.bg) ? v.bg : {};
  const out = { layout: VN_LAYOUTS.includes(v.layout) ? v.layout : VN_DEFAULTS.layout };
  for (const k of Object.keys(RANGES)) out[k] = inRange(k, v[k]) ? v[k] : VN_DEFAULTS[k];
  return {
    stagePct: out.stagePct, layout: out.layout, sideW: out.sideW,
    statusPct: out.statusPct, buttonsPct: out.buttonsPct, figPct: out.figPct,
    bg: {
      pattern: patternOk(b.pattern) ? b.pattern.trim() : VN_DEFAULTS.bg.pattern,
      places: isObj(b.places) ? { ...b.places } : {},
      times: Array.isArray(b.times) ? b.times.filter((t) => isObj(t) && filled(t.word) && filled(t.when)).map((t) => ({ word: t.word.trim(), when: t.when })) : [],
      placeVar: filled(b.placeVar) ? b.placeVar : null,
      weatherVar: filled(b.weatherVar) ? b.weatherVar : null,
      weather: isObj(b.weather) && Object.keys(b.weather).length ? { ...b.weather } : null,
    },
  };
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
  const v = schema?.vn;
  if (v == null) return;
  const P = '$.vn';
  if (!isObj(v)) { err(P, 'VN 무대(vn)는 객체여야 해요'); return; }
  if (typeof v.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    if (v[k] != null && !inRange(k, v[k])) err(`${P}.${k}`, `${k}는 ${lo}~${hi} 숫자예요`);
  }
  if (v.layout != null && !VN_LAYOUTS.includes(v.layout)) err(`${P}.layout`, `배치는 ${VN_LAYOUTS.join(' · ')} 중 하나예요`);
  const on = v.on === true;
  if (on && packCount === 0) warn(P, '에셋 팩이 없어요 — 인물 없이 배경만 나와요');

  if (v.bg != null && !isObj(v.bg)) { err(`${P}.bg`, '배경(bg)은 객체여야 해요'); return; }
  const b = v.bg || {};
  const B = `${P}.bg`;
  const pattern = b.pattern ?? VN_DEFAULTS.bg.pattern;
  if (!patternOk(pattern)) err(`${B}.pattern`, '배경 이름 꼴에는 {place} · {time} · {weather} 자리만 쓸 수 있어요');
  else if (on) {
    if (pattern.includes('{place}') && !mapNames && !filled(b.placeVar)) warn(`${B}.pattern`, '{place}를 읽을 곳이 없어요 — 지도나 장소 변수(placeVar)가 있어야 배경이 나와요');
    if (pattern.includes('{time}') && !hasHour) warn(`${B}.pattern`, '{time}을 쓰려면 시간 체계의 노출 이름(time.expose)에 hour가 있어야 해요');
  }
  const table = (k, name) => {
    if (b[k] == null) return;
    if (!isObj(b[k])) { err(`${B}.${k}`, `${name}는 { "이름": "낱말" } 객체여야 해요`); return; }
    for (const [key, w] of Object.entries(b[k])) {
      if (!filled(w)) err(`${B}.${k}.${key}`, `'${key}'의 낱말이 비었어요 — 그림 이름에 들어갈 글자예요`);
      else if (k === 'places' && on && mapNames && !mapNames.has(key)) warn(`${B}.${k}.${key}`, `'${key}'는 지도의 장소 · 구역 이름에 없어요`);
    }
  };
  table('places', '장소 낱말 표');
  table('weather', '날씨 낱말 표');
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

/** 상태 → 배경 낱말 셋. 못 정한 단계는 빈 글 — 이름이 거기서 잘린다 */
function bgWords(cfg, { placeName, lookup, weatherValue }) {
  const b = cfg.bg;
  const band = b.times.find((t) => {
    try { return truthy(evaluate(t.when, lookup)); } catch (e) { return false; }   // 식 오류 = 거짓
  });
  const w = String(weatherValue ?? '').trim();
  return {
    place: wordIn(b.places, String(placeName ?? '').trim()),
    time: band ? band.word : '',
    weather: b.weather ? wordIn(b.weather, w) : w.toLowerCase(),
  };
}

/** 이름 후보 — 다 채운 이름부터 끝 단계를 하나씩 뗀 것까지. 빈 단계를 만나면 그 뒤는 버린다 */
function bgCandidates(pattern, words) {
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

module.exports = {
  VN_DEFAULTS, VN_MAX_CUTS, VN_HOLD_PX, VN_LAYOUTS,
  vnConfig, placeVarOf, validateVn, bgWords, bgCandidates, pickBg,
};
