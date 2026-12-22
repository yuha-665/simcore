// VN 무대 (v1.29.0) — 심코어 마커가 붙은 응답 하나를 VN 화면(무대 + 대사창)으로 그린다.
//
// 원칙
//   · **옵트인** — vn.on === true 일 때만. 절이 없거나 꺼진 봇은 한 글자도 안 바뀐다.
//   · **화면 전용** — 상태를 바꾸지 않고, 저장된 메시지도 고치지 않는다.
//   · 배경 이름은 상태에서 짓는다 (장소 · 시간대 · 날씨 낱말). 모델이 그림 이름을 짓지 않는다 —
//     줄인 이름은 리수의 비슷한 이름 찾기가 엉뚱한 그림으로 바꿔 끼운다.
// 설계: docs/design-VN-무대.md §9 · 계획: docs/plans/2026-12-22-VN-무대.md

const { evaluate, truthy } = require('./expr');
const { findAnchor, packChars, resolveInPack } = require('./assets');

const VN_READS = ['scroll', 'click'];     // 전체화면에서 읽는 법 — 스크롤 · 눌러서 한 묶음씩 (v1.35.0)
const VN_LAYOUTS = ['right', 'center'];   // 전체화면 배치 — UI 1(기둥 오른쪽) · UI 2(기둥 가운데)
const VN_MAX_CUTS = 60;                   // CSS가 바꾸는 컷 상한 (timeline-scope 글자가 고정이라 끝이 있다)
const VN_HOLD_PX = 40;                    // 맨 위 예외 — 대사창을 이만큼 내리는 동안 둘째 그림으로 넘어간다
const VN_DEFAULTS = Object.freeze({
  stagePct: 60, layout: 'right', sideW: 28, statusPct: 34, buttonsPct: 15, figPct: 100,
  bg: Object.freeze({ pattern: 'bg.{place}.{time}.{weather}' }),
});
const VN_RANGES = { stagePct: [25, 85], sideW: [18, 50], statusPct: [0, 60], buttonsPct: [0, 30], figPct: [60, 150] };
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
    bg: {
      pattern: patternOk(b.pattern) ? b.pattern.trim() : VN_DEFAULTS.bg.pattern,
      places: isObj(b.places) ? { ...b.places } : {},
      times: Array.isArray(b.times) ? b.times.filter((t) => isObj(t) && filled(t.word) && filled(t.when)).map((t) => ({ word: t.word.trim(), when: t.when })) : [],
      placeVar: filled(b.placeVar) ? b.placeVar : null,
      weatherVar: filled(b.weatherVar) ? b.weatherVar : null,
      weather: isObj(b.weather) && Object.keys(b.weather).length ? { ...b.weather } : null,
      ...(isObj(b.fallback) ? { fallback: Object.fromEntries(['time', 'weather'].map((k) => [k, Array.isArray(b.fallback[k]) ? b.fallback[k].filter(filled).map((x) => x.trim()) : []])) } : {}),
    },
    ...(read !== 'scroll' ? { read } : {}),
    ...(filled(v.css) ? { css: v.css } : {}), ...(isObj(v.names) ? { names: { ...v.names } } : {}),
    ...(Array.isArray(v.actions) ? { actions: v.actions.filter(filled) } : {}),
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
  for (const [k, [lo, hi]] of Object.entries(VN_RANGES)) {
    if (v[k] != null && !inRange(k, v[k])) err(`${P}.${k}`, `${k}는 ${lo}~${hi} 숫자예요`);
  }
  if (v.layout != null && !VN_LAYOUTS.includes(v.layout)) err(`${P}.layout`, `배치는 ${VN_LAYOUTS.join(' · ')} 중 하나예요`);
  if (v.read != null && !VN_READS.includes(v.read)) err(`${P}.read`, `읽는 법은 ${VN_READS.join(' · ')} 중 하나예요`);
  if (v.css != null && typeof v.css !== 'string') err(`${P}.css`, 'css는 문자열이에요 (.sim-vn-frame 안쪽만 꾸며요)');
  if (v.names != null && (!isObj(v.names) || Object.values(v.names).some((x) => typeof x !== 'string'))) err(`${P}.names`, 'names는 { "그림 이름의 인물 낱말": "보일 이름" }이에요');
  if (v.actions != null) {
    const ids = new Set((schema.actions || []).map((a) => a?.id));
    if (!Array.isArray(v.actions)) err(`${P}.actions`, 'actions는 액션 id 배열이에요 (전체화면 단추 칸)');
    else v.actions.forEach((id, i) => { if (!ids.has(id)) err(`${P}.actions[${i}]`, `'${id}'는 없는 액션 id예요`); });
  }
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
  return { place, words: bgWords(cfg, { placeName: place, lookup, weatherValue: read(cfg.bg.weatherVar) }) };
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
  const RE = /(^|\n)( {0,3})(`{3,}|~{3,})[^\n]*|`[^`\n]+`|<!--[\s\S]*?(-->|$)|<(style|script|textarea)\b[^>]*>[\s\S]*?(<\/\5\s*>|$)|<(\/?)(div|table)\b[^<>]*>/gi;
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

/**
 * 본문에서 컷을 뽑고 표식 · 감싸개를 넣은 글을 돌려준다. 컷 번호 = 본문에 나온 순서 = 무대 층 번호.
 *   · 태그는 그 줄 앞의 제 블록(<div>)으로 떼어 감싼다. 봇 정규식이 태그를 <div> · <table>로 바꿔도 감싸개 안에 남는다
 *     (<p> 안이면 브라우저가 거기서 문단을 닫아 감싸개 밖으로 나오고, 무대와 글 속에 두 번 보인다).
 *   · 표식은 높이 0인 제 블록 — 다음 줄을 한 글자도 안 바꾸니 마크다운도, 줄 단위 봇 정규식도 그대로다. 글 뒤에 온 태그의 표식만 제자리.
 *   · 모델이 쓴 상자(<div>…) · 표 안에서는 줄을 쪼개지 않고 제자리에 넣는다. 코드 울타리 안은 글자라 안 건드린다.
 *   · 배경 컷 → 인용(anchor)이 든 문단 뒤. 이게 첫 컷이면 시작 층({kind:'start'}, 표식 없음)을 앞에 둔다 —
 *     층 0은 처음부터 보이므로 그냥 두면 새 장소가 미리 보인다.
 *   · 실물에 못 맞춘 그림과 상한을 넘은 그림은 컷이 아니다 — 글 속 그림으로 남는다(무대에도 글에도 없는 그림이 안 생기게).
 */
function extractCuts(text, packs, { anchor, assetSet, names }) {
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
  const at = findAnchor(text, anchor);
  if (!hits.length && at < 0) return { text, cuts: [] };
  let moveEnd = -1;
  if (at >= 0) {
    const gap = /\n[ \t]*\n/.exec(text.slice(at));
    moveEnd = text.slice(0, gap ? at + gap.index : text.length).trimEnd().length;
  }

  const cuts = [], out = [];
  let gapDue = false, pos = 0, depth = 0, fence = null, moveDue = false;
  const push = (line) => { if (gapDue && line.trim()) out.push(''); gapDue = false; out.push(line); };
  const block = (html) => { if (out.length && out[out.length - 1].trim()) out.push(''); gapDue = false; out.push(html); gapDue = true; };
  const add = (cut) => { cuts.push(cut); return markOf(cuts.length - 1); };
  const inline = (h) => `<div class="sim-vn-inline">${text.slice(h.start, h.end)}</div>`;
  for (const line of text.split('\n')) {
    const from = pos, to = pos + line.length;
    pos = to + 1;
    if (moveEnd > from && moveEnd <= to) moveDue = true;
    const f = FENCE_RE.exec(line);
    if (fence || f) {
      push(line);
      if (!fence) fence = f[1];
      else if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null;
      if (fence) continue;
    } else {
      const mine = hits.filter((h) => h.start >= from && h.end <= to);
      const boxed = depth > 0 || SOLID_RE.test(line);
      for (const m of line.matchAll(BOX_RE)) depth = Math.max(0, depth + (m[1] ? -1 : 1));
      if (!mine.length) push(line);
      else {
        let head = '', body = '', done = from;
        for (const h of mine) {
          body += text.slice(done, h.start);
          done = h.end;
          if (boxed) body += add(h.cut) + inline(h);
          else if (body.trim()) body += add(h.cut); else head += add(h.cut);
        }
        body += text.slice(done, to);
        if (!boxed) {
          // 이름표 (v1.31.0, vn.names) — 그림 바로 뒤가 대사일 때만. 혼잣말 없는 장면 그림에 이름이 붙지 않게
          const last = mine[mine.length - 1], who = names?.[last.cut.who];
          const tag = head && who && /^\s*["“”「『]/.test(text.slice(last.end)) ? `<div class="sim-vn-who">${esc(who)}</div>` : '';
          block(cutBlock(head) + tag + mine.map(inline).join(''));
          if (head) body = body.trimStart();
        }
        if (body.trim()) push(body);
      }
    }
    if (moveDue) {
      moveDue = false;
      if (!cuts.length) cuts.push({ kind: 'start' });
      const mark = cutBlock(add({ kind: 'move' }));
      if (depth > 0) out[out.length - 1] += mark; else block(mark);
    }
  }
  return { text: out.join('\n'), cuts };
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
 * prevChars = 앞 VN 메시지의 마지막 인물 이름들. 이 글에 그림 컷이 하나도 없을 때(생성 중 등) 이어 보인다.
 */
function stageLayers(cuts, { n, picks, startBg, endBg, startPlace, endPlace, prevChars }) {
  const pick = (i, base, prev) => (base == null ? null : vnPick(base, picks?.get(base), seedOf(n, i, base), prev));
  const start = startBg == null && startPlace == null ? { bg: endBg, place: endPlace } : { bg: startBg, place: startPlace };
  let scene = { bg: pick(0, start.bg, null), place: start.place ?? null };
  let bgBase = start.bg;
  const seats = [];   // 자리 0 = 왼쪽, 1 = 오른쪽 — { who, name, last }
  if (!cuts.some((c) => c.kind === 'img')) for (const name of (prevChars || []).slice(0, 2)) seats.push({ who: null, name, last: -1 });
  return (cuts.length ? cuts : [{ kind: 'start' }]).map((c, i) => {
    if (c.kind === 'move') {
      scene = { bg: endBg === bgBase ? scene.bg : pick(i, endBg, null), place: endPlace ?? null };
      bgBase = endBg;
    }
    else if (c.kind === 'img' && c.name != null) {
      let seat = seats.find((s) => s.who === c.who);
      if (!seat) {
        seat = { who: c.who, name: null, last: i };
        if (seats.length < 2) seats.push(seat);
        else seats[seats[0].last <= seats[1].last ? 0 : 1] = seat;
      }
      seat.name = pick(i, c.name, seat.name);
      seat.last = i;
    }
    const pos = seats.length > 1 ? ['l', 'r'] : ['c'];
    return { ...scene, chars: seats.map((s, k) => ({ name: s.name, pos: pos[k] })) };
  });
}

// ── CSS ──────────────────────────────────────────────────────
// 리수의 두 규칙에 맞춘다:
//   · css-tools가 하나라도 못 읽으면 <style>을 통째로 버린다 → 한 줄, 중첩 없음, `{자리}` 없음.
//   · 메시지 CSS가 화면 전체에 걸린다 → 메시지마다 다른 값을 같은 선택자에 주지 않는다. 메시지마다 다른 것은 틀의 클래스로 가르고,
//     컷 번호 규칙은 번호만으로 글자가 정해진다. timeline-scope 목록도 늘 60개다.
// 그림 바꾸기: 컷 i의 표식이 대사창 위쪽 30~45%를 지나는 동안 층 i가 나타난다(뒤 층이 앞 층을 덮는다). 권한도 플러그인 JS도 필요 없다.

const PAGE_H = 28;  // 클릭으로 읽을 때 대사창 높이(%)
const TAB_H = 28;   // UI 2에서 기둥 위에 붙는 손잡이 탭 높이(px)
const SCOPE_RULE = `.sim-vn-frame{timeline-scope:--simvng,${Array.from({ length: VN_MAX_CUTS }, (_, i) => `--simvn${i}`).join(',')}}`;
const PILL = 'padding:4px 12px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff;font-size:12px;line-height:1.5;cursor:pointer;user-select:none';
const GLASS = 'background:rgba(14,16,24,.86);backdrop-filter:blur(3px)';
const LINE = '1px solid rgba(255,255,255,.14)';
const MOVE = 'transition:transform .35s ease,opacity .35s ease';

const BASE_RULES = [
  '.sim-vn-frame{position:relative;display:flex;flex-direction:column;margin:0 0 6px}',
  '.sim-vn-stop .sim-status{order:-1;margin:0 0 8px}',
  '.sim-vn-screen{display:flex;flex-direction:column;height:min(76vh,860px);border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
  '.sim-vn-box{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 12px;background:#15181e;border-top:1px solid rgba(255,255,255,.08)}',
  '.sim-vn-layer{position:absolute;top:0;left:0;right:0;bottom:0;opacity:0;background-size:cover;background-position:center}',
  '.sim-vn-l-0{opacity:1}',
  '.sim-vn-ch{position:absolute;bottom:0;height:92%;width:auto;max-width:none;margin:0;transform:translateX(-50%)}',
  '.sim-vn-ch-c{left:50%}', '.sim-vn-ch-l{left:30%}', '.sim-vn-ch-r{left:70%}',
  '.sim-vn-place{position:absolute;left:10px;top:8px;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.5);color:#fff;font-size:12px}',
  '.sim-vn-m{display:inline-block;width:0;height:1em;vertical-align:top}',
  '.sim-vn-cut{position:relative;margin:0}',   // 높이 0 — 표식은 띄워 두어 문단 사이가 안 벌어진다
  '.sim-vn-cut .sim-vn-m{position:absolute;top:0;left:0}',
  // overflow를 자르는 상자 안의 표식은 그 상자를 스크롤 기준으로 잡아 그림이 안 바뀐다. clip은 똑같이 자르면서 스크롤 상자가 안 된다
  '.sim-vn-box :is(div,section,article,aside,details,td):has(.sim-vn-m):not([style*="auto"]):not([style*="scroll"]){overflow:clip !important}',
  '.sim-vn-top{position:absolute;top:0;left:0;width:0;height:0}',
  `.sim-vn-fs{position:absolute;left:10px;top:36px;z-index:3;display:none;${PILL}}`,
  '.sim-vn-fsok .sim-vn-fs{display:block}',
  `.sim-vn-swap{position:absolute;left:10px;top:66px;z-index:3;display:none;${PILL}}`,
  '.sim-vn-hide{display:none}',
  '.sim-vn-read,.sim-vn-pgbar,.sim-vn-gap{display:none}',
  '.sim-vn-btns{display:none}',
  '.sim-vn-off{display:none}',
];

/** 전체화면 단추 칸에 있는 액션은 상태창에서 뺀다 — 같은 단추가 위아래로 둘이 되지 않게 (유저 2026-12-23) */
function ownActions(F, ids) {
  if (!ids?.length) return [];
  const mine = ids.filter((x) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(x)).map((x) => `.sim-hitact-${x}`).join(',');
  return mine ? [`${F}:not(.sim-vn-nobt) .sim-status :is(${mine}){display:none}`, `${F}:not(.sim-vn-nobt) .sim-status .sim-actions:not(:has(.sim-action:not(${mine}))){display:none}`] : [];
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
    `${P} .sim-vn-layer{animation:none;opacity:0;z-index:-1;transition:opacity 0s linear .5s}`, `${P} .sim-vn-layer.sim-vn-lon{opacity:1;z-index:0;transition:opacity .45s ease}`,
    // 글은 전광판처럼 점으로 먼저 켜지고 뒤따라 글자로 찬다 — 점 무늬(가운데 층)는 앞서 가는 빛(셋째 층) 안에서만 보인다
    `${body}{mask-image:linear-gradient(177deg,#000 49%,transparent 51%),radial-gradient(circle,#000 38%,transparent 55%),linear-gradient(177deg,#000 49%,transparent 51%);mask-size:100% calc(260% + 80px),3px 3px,100% calc(260% + 80px);mask-repeat:no-repeat,repeat,no-repeat;mask-composite:add,intersect;animation:simvn-type 400ms linear both}`,
    ...Array.from({ length: VN_TYPE_MAX - 1 }, (_, i) => `${P} .sim-vn-t-${i + 2}.sim-vn-at>:not(.sim-vn-cut):not(.sim-vn-who):not(.sim-vn-inline){animation-duration:${(i + 2) * VN_TYPE_STEP}ms}`),
    `${P} .sim-vn-pg.sim-vn-done.sim-vn-at>:not(.sim-vn-cut):not(.sim-vn-who):not(.sim-vn-inline){animation:none;mask-image:none}`,
    `${P} .sim-vn-pgbar{position:absolute;z-index:3;right:0;bottom:var(--simvn-bot);display:flex;align-items:center;gap:10px;height:40px;padding:0 16px;color:#dfe7f5;font-size:13px;user-select:none;${MOVE}}`,
    `${C}.sim-vn-paged .sim-vn-pgbar{right:${side}%}`, `${P}.sim-vn-hidebox .sim-vn-pgbar{opacity:0;pointer-events:none}`,
    `${P} .sim-vn-back{padding:4px 12px;border-radius:7px;background:rgba(255,255,255,.12);cursor:pointer}`,
    `${P} .sim-vn-more{animation:simvn-more .9s ease-in-out infinite alternate}`, `${P}.sim-vn-last .sim-vn-more{visibility:hidden}`,
    `@media (prefers-reduced-motion:reduce){${body}{animation:none!important;mask-image:none!important}${P} .sim-vn-layer.sim-vn-lon{transition:none}${P} .sim-vn-more{animation:none}}`,
  ];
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
    `${F} .sim-vn-ch{${fig};transition:left .35s ease}`,
    `${F} .sim-vn-ch-c{left:${at(0.5)}}`, `${F} .sim-vn-ch-l{left:${at(0.28)}}`, `${F} .sim-vn-ch-r{left:${at(0.72)}}`,
    `${C} .sim-vn-ch-c,${C} .sim-vn-ch-l{left:${side / 2}%}`, `${C} .sim-vn-ch-r{left:${100 - side / 2}%}`,
    `${F}.sim-vn-hidebox .sim-vn-ch-c{left:50%}`, `${F}.sim-vn-hidebox .sim-vn-ch-l{left:28%}`, `${F}.sim-vn-hidebox .sim-vn-ch-r{left:72%}`,
    // 기둥 셋 — 상태창 칸 · 대사창 · 단추 칸. 상태창 바탕(::after)은 따로 깐다: 테마 바탕이 비쳐서 그림 위에서 글이 안 읽힌다
    `${F} .sim-vn-stage::after{content:"";position:absolute;z-index:1;top:0;right:0;left:auto;width:${W}%;height:var(--simvn-fit,var(--simvn-top));${GLASS};${MOVE}}`,
    `${F} .sim-status{position:absolute;z-index:1;top:0;right:0;left:auto;width:${W}%;height:auto;max-height:var(--simvn-top);max-width:100%;overflow-y:auto;margin:0;border-radius:0;box-sizing:border-box;${MOVE}}`,
    // 상태창 칸은 내용만큼만 (v1.35.0) — 탭을 바꿀 때 대사창이 오르내리지 않게 모든 탭을 겹쳐 두고 가장 긴 탭의 높이로 선다. 대사창 자리(--simvn-fit)는 어댑터가 잰다
    `${F} .sim-panels{display:grid}`, `${F} .sim-panels>.sim-panel{display:block;grid-area:1/1;visibility:hidden}`,
    ...Array.from({ length: 16 }, (_, i) => `${F} .sim-tabin-${i}:checked~.sim-panels>.sim-panel-${i}{visibility:visible}`),
    ...ownActions(F, cfg.actions),
    ...(cfg.statusPct ? [] : [`${F} .sim-status{display:none}`]),
    `${F} .sim-vn-box{position:absolute;top:var(--simvn-fit,var(--simvn-top));bottom:var(--simvn-bot);right:0;left:auto;width:${W}%;margin:0;flex:none;box-sizing:border-box;padding:14px 22px 16px;background:rgba(10,12,18,.78);backdrop-filter:blur(3px);border:0;border-left:${LINE};${MOVE}}`,
    `${F} .sim-vn-btns{position:absolute;z-index:1;bottom:0;right:0;left:auto;width:${W}%;height:var(--simvn-bot);display:grid;grid-template-columns:repeat(3,1fr);grid-auto-rows:minmax(34px,1fr);gap:8px;overflow-y:auto;box-sizing:border-box;margin:0;padding:10px 14px;border:${LINE};${GLASS};${MOVE}}`,
    `${F}.sim-vn-nobt .sim-vn-btns{display:none}`,
    '.sim-vn-pb.sim-vn-armed::before{content:"✓";margin-right:5px}',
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
    `${F} .sim-vn-swap{display:block}`,
    // 켜고 끄는 이름표 — 글자를 고쳐 쓰지 않고 클래스로 가른다
    `${F} .sim-vn-fs .sim-vn-on{display:none}`, `${F} .sim-vn-fs .sim-vn-off{display:inline}`,
    `${F} .sim-vn-read{position:absolute;left:10px;top:96px;z-index:3;display:block;${PILL}}`,
    // 스크롤로 읽을 때 그림이 바뀌는 자리 앞의 틈 (v1.36.1) — 대사가 연달아 나오면 휠 한 칸에 그림 둘이 지나갔다. 연출 · 효과음이 붙으면 한꺼번에 터진다.
    // 다음 그림은 표식이 위에서 45%에 닿을 때 떠오른다(cover 55%) — 그때 앞 대사의 끝이 한 줄쯤만 남게 절반에서 두 줄을 뺀다. 첫 묶음과 눌러서 읽기에는 없다
    `${F}:not(.sim-vn-paged) .sim-vn-pg~.sim-vn-pg .sim-vn-cut{margin-top:clamp(0px,calc(50cqh - 66px),260px)}`, `${F} .sim-vn-box .sim-vn-pg .sim-vn-cut+.sim-vn-cut{margin-top:0}`,
    ...pagedRules(F, C, W, side),
    `${F}.sim-vn-hidebox .sim-vn-hide .sim-vn-on{display:none}`, `${F}.sim-vn-hidebox .sim-vn-hide .sim-vn-off{display:inline}`,
  ];
}

/** 봇이 꾸민 VN 틀 (v1.31.0, vn.css) — .sim-vn-frame 안으로 가두고 한 줄로. 리수가 <style>을 버리지 않게 꺾쇠는 뺀다 */
function skinCss(cfg) {
  const own = (cfg.names ? '.sim-vn-who{display:inline-block;margin:8px 0 2px;padding:1px 12px;border-radius:12px;background:rgba(255,255,255,.14);font-weight:700;font-size:.92em}' : '');
  return own + (cfg.css ? require('./render').scopeCss(cfg.css, '.sim-vn-frame').replace(/</g, '').replace(/\s*\n\s*/g, ' ') : '');
}

function vnCss(cfg, nCuts) {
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
  for (let i = 1; i < m; i++) {
    move.push(`.sim-vn-l-${i}{animation:simvn-in linear both,simvn-hold linear both;animation-timeline:--simvn${i},--simvng;animation-range:cover 55% cover 70%,0px ${VN_HOLD_PX}px}`);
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
    '@keyframes simvn-in{from{opacity:0}to{opacity:1}}',
    '@keyframes simvn-hold{from{filter:opacity(0)}to{filter:opacity(1)}}',   // 맨 위 예외 — 위 투명도와 곱해진다
    skinCss(cfg),
  ].join('');
}

// ── 묶음 (v1.35.0) ───────────────────────────────────────────
// 클릭으로 읽기(vn.read: 'click')의 한 화면 = 이름표 + 대사, 또는 서술 한 문단. 본문의 덩이마다 감싸개를 둘러 두고, 전체화면에서 하나씩만 보인다.
// 스크롤로 읽을 때는 감싸개가 아무 일도 안 한다 — 그래서 켜고 끄는 데 다시 그릴 필요가 없다.

const VN_TYPE_STEP = 200, VN_TYPE_MAX = 12;   // 글이 켜지는 시간 = 단계 × 200ms (클래스로 싣는다 — 메시지 style의 변수는 리수가 거를 수 있다)
/** 글자 수 → 켜지는 단계 (2~12) */
const typeStep = (chars) => Math.max(2, Math.min(VN_TYPE_MAX, Math.ceil(chars * 18 / VN_TYPE_STEP)));
const OWN_BLOCK_RE = /^<div class="sim-vn-(?:cut|who|inline)">/;
const plainOf = (s) => s.replace(/<(style|script)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|<[^<>]*>/gi, ' ').replace(/\s+/g, ' ').trim();
const unclosed = (s) => ['style', 'script', 'textarea'].some((k) => (s.match(new RegExp(`<${k}\\b`, 'gi')) || []).length > (s.match(new RegExp(`</${k}\\s*>`, 'gi')) || []).length)
  || (s.match(/<!--/g) || []).length > (s.match(/-->/g) || []).length;

/**
 * extractCuts가 낸 글 → { text, pages: [{ layer, step }] }. 덩이 = 빈 줄로 갈린 것. 우리가 넣은 표식 · 이름표와 글자 없는 줄(구분선)은 다음 글에 붙는다.
 * 코드 울타리 · 모델이 쓴 상자 · 표 안에서는 가르지 않는다. layer = 그 묶음에서 보일 무대 층.
 */
function wrapPages(text) {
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
  for (const b of blocks) {
    lead.push(b);
    if (OWN_BLOCK_RE.test(b) || !/[\p{L}\p{N}]/u.test(plainOf(b))) { if (!/<(?:m?img|video|table|iframe|audio)\b/i.test(b) || OWN_BLOCK_RE.test(b)) continue; }
    groups.push(lead); lead = [];
  }
  if (lead.length) { if (groups.length) groups[groups.length - 1].push(...lead); else groups.push(lead); }
  let layer = 0;
  const pages = groups.map((g) => {
    const all = g.join('\n');
    for (const m of all.matchAll(/sim-vn-s-(\d+)/g)) layer = Number(m[1]);
    return { layer, step: typeStep(plainOf(g.filter((b) => !OWN_BLOCK_RE.test(b)).join(' ')).length) };
  });
  return { pages, groups };
}

// ── 조립 ─────────────────────────────────────────────────────

const esc = (s) => String(s ?? '').replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/&#60;/g, '&lt;').replace(/&#62;/g, '&gt;').replace(/&#38;/g, '&amp;');
const assetUrl = (name) => `{{raw::${String(name).replace(/[{}()<>"'\\|\r\n]/g, '').trim()}}}`;   // 리수가 display 뒤에 주소로 바꾼다
const hueOf = (s) => { let h = 0; for (const ch of String(s ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; };

/** 전체화면 고정 — 훅 출력과 어댑터가 같은 글자를 쓴다. z-index는 리수 메뉴 · 권한창(50~)보다 아래 */
const vnPinStyle = (p) => `position:fixed;left:${p.left}px;top:${p.top}px;width:${p.width}px;height:${p.height}px;z-index:40;margin:0;border-radius:0${p.fit > 0 ? `;--simvn-fit:${p.fit}px` : ''}`;

function layerHtml(layer, i, on) {
  const h = hueOf(layer.place);
  const bg = layer.bg ? `url(${assetUrl(layer.bg)})` : `linear-gradient(160deg,hsl(${h},45%,34%),hsl(${(h + 50) % 360},40%,13%))`;
  const chars = layer.chars.map((c) => `<img class="sim-vn-ch sim-vn-ch-${c.pos}" src="${assetUrl(c.name)}" alt="">`).join('');
  return `<div class="${on ? 'sim-vn-lon ' : ''}sim-vn-layer sim-vn-l-${i}" style="background-image:${bg}">${chars}${layer.place ? `<span class="sim-vn-place">${esc(layer.place)}</span>` : ''}</div>`;
}

/**
 * 마커를 뗀 본문 → VN 틀 HTML. ctx 항목은 계획 "정한 것 — renderVnMessage".
 * 틀은 빈 줄로 뗀 블록들이다: 여는 부분 · 본문 · 대사창 닫기 · 상태창 · 단추 칸. 본문과 상태창은 지금 채팅에서처럼 마크다운을 탄다
 * (글자형 상태창의 줄바꿈이 마크다운 몫이라, 닫는 부분에 붙이면 한 줄로 뭉친다).
 */
function renderVnMessage(content, ctx) {
  const { cfg, n, assetSet, picks, fs } = ctx;
  const body = extractCuts(balanceHtml(String(content).replace(/\r\n/g, '\n').trim()), ctx.packs, { anchor: ctx.moveAnchor, assetSet, names: cfg.names });
  const bgOf = (words) => (words ? pickBg(bgCandidates(cfg.bg.pattern, words, cfg.bg.fallback), assetSet) : null);
  const layers = stageLayers(body.cuts, {
    n, picks, startBg: bgOf(ctx.startWords), endBg: bgOf(ctx.endWords),
    startPlace: ctx.startWords ? ctx.startPlace ?? '' : null, endPlace: ctx.endPlace, prevChars: ctx.prevChars,
  });
  const buttons = ctx.buttons || [];
  // 묶음 (v1.35.0) — at = 이 글에서 지금 보는 묶음 { i, age(ms) }. 다시 그려져도 읽던 자리, 켜지던 글도 켜지던 데서
  const { pages, groups } = wrapPages(body.text);
  const last = Math.max(0, pages.length - 1), at = Math.max(0, Math.min(last, ctx.at?.i || 0)), age = Math.max(0, ctx.at?.age || 0);
  const typed = pages[at] && age >= pages[at].step * VN_TYPE_STEP;
  // 묶음마다 상자를 씌우면 문단이 모두 상자의 첫 · 마지막 자식이 된다 — 리수(p:first-child)와 테마(p:last-child)가 그 여백을 줄여 문단 사이가 붙는다(v1.35.0).
  // 안 보이는 칸을 앞뒤에 끼워 상자가 없을 때와 같은 자리로 둔다. 글 전체의 마지막 문단은 원래 마지막 자식이다
  const gap = '<div class="sim-vn-gap"></div>';
  const pageHtml = groups.map((g, i) => `<div class="sim-vn-pg sim-vn-pg-${i} sim-vn-t-${pages[i].step} sim-vn-pl-${pages[i].layer}${i === at ? ` sim-vn-at${typed ? ' sim-vn-done' : ''}` : ''}">${gap}\n\n${g.join('\n\n')}\n\n${i < last ? gap : ''}</div>`).join('\n\n');
  const lit = Math.min(pages[at]?.layer ?? 0, VN_MAX_CUTS - 1);
  const cls = ['sim-vn-frame', `sim-vn-n-${n}`,
    layers.length > 1 && 'sim-vn-multi', !ctx.statusHtml && 'sim-vn-nost', !buttons.length && 'sim-vn-nobt', ctx.statusTop && 'sim-vn-stop', ctx.fsOk && 'sim-vn-fsok',
    fs && 'sim-vn-full', fs?.hidden && 'sim-vn-hidebox', fs?.center && 'sim-vn-center', fs?.paged && 'sim-vn-paged', at === last && 'sim-vn-last'].filter(Boolean).join(' ');
  const pin = fs?.pin ? ` style="${vnPinStyle(fs.pin)}"` : '';
  const twin = (on, off) => `<span class="sim-vn-on">${on}</span><span class="sim-vn-off">${off}</span>`;
  const html = [
    `<div class="${cls}"${pin}><div class="sim-vn-screen"><div class="sim-vn-stage">${layers.slice(0, VN_MAX_CUTS).map((l, i) => layerHtml(l, i, i === lit)).join('')}`
      + `<span class="sim-vn-fs sim-hit sim-hitvn-fs">${twin('⛶ 전체화면', '▭ 최소화')}</span>`
      + '<span class="sim-vn-swap sim-hit sim-hitvn-swap">⇄ 배치</span>'
      + `<span class="sim-vn-read sim-hit sim-hitvn-read">${twin('👆 눌러서 읽기', '☰ 스크롤로 읽기')}</span>`
      + `<div class="sim-vn-pgbar"><span class="sim-vn-back sim-hit sim-hitvn-back">◀</span><span class="sim-vn-pgno">${at + 1} / ${last + 1}</span><span class="sim-vn-more">▼</span></div>`
      + `<span class="sim-vn-hide sim-hit sim-hitvn-hide">${twin('숨기기', '대화창')}</span>`
      + `</div><style>${vnCss(cfg, layers.length)}</style><div class="sim-vn-box"><span class="sim-vn-top"></span>`,
    pageHtml,
    '</div></div>',
    ctx.statusHtml,
    `<div class="sim-vn-btns">${buttons.map((b, k) => `<span class="sim-vn-pb${b.armed ? ' sim-vn-armed' : ''} sim-hit sim-hitvn-btn-${k}">${esc(`${b.icon || ''} ${b.label || ''}`.trim())}</span>`).join('')}</div></div>`,
  ].filter(Boolean).join('\n\n');
  return { html, pages, lastChars: layers[layers.length - 1].chars.map((c) => c.name) };
}

module.exports = {
  VN_DEFAULTS, VN_RANGES, VN_MAX_CUTS, VN_HOLD_PX, VN_LAYOUTS,
  placeBgName, vnConfig, placeVarOf, validateVn, bgWords, stateScene, bgCandidates, pickBg,
  tagPatterns, routeTag, balanceHtml, extractCuts, seedOf, vnPick, stageLayers,
  vnCss, vnPinStyle, renderVnMessage, wrapPages, VN_READS, VN_TYPE_STEP,
};
