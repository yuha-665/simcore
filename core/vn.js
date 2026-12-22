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

// 표식을 줄머리에 넣으면 마크다운이 깨지는 줄 — 제목 · 인용 · 목록은 기호 뒤에 넣고, 나머지는 표식을 따로 앞 문단에 둔다
const MD_PREFIX_RE = /^\s{0,3}(?:(?:>\s?|#{1,6}\s+|[-*+]\s+|\d{1,9}[.)]\s+))+/;
const MD_SOLID_RE = /^\s{0,3}(?:([-*_])[ \t]*(?:\1[ \t]*){2,}$|```|~~~|\||<!--|<\/?(?!(?:m?img|span|b|i|em|strong|q|font|u|s|small|br|ruby|mark|a|code|sub|sup)\b)[a-z])/i;
const markOf = (i) => `<span class="sim-vn-m sim-vn-s-${i}"></span>`;

/**
 * 본문에서 컷을 뽑고 표식 · 감싸개를 넣은 글을 돌려준다. 컷 번호 = 본문에 나온 순서 = 무대 층 번호.
 *   · 태그만 있는 줄 → 블록(<div>)으로 떼고 표식은 다음 글 맨 앞에. 봇 정규식이 태그를 <div> 상자로 바꿔도 감싸개 안에 남는다
 *     (<p> 안의 <span>이면 브라우저가 <div>에서 문단을 닫아 감싸개 밖으로 나온다).
 *   · 글 속 태그 → 제자리에서 <span>으로.
 *   · 배경 컷 → 인용(anchor)이 든 문단 끝. 이게 첫 컷이면 시작 층({kind:'start'}, 표식 없음)을 앞에 둔다 —
 *     층 0은 처음부터 보이므로 그냥 두면 새 장소가 미리 보인다.
 */
function extractCuts(text, packs, { anchor, assetSet }) {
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
    if (hits.length && h.start < hits[hits.length - 1].end) continue;
    const cut = cutOf(h.cands, assetSet);
    if (cut) hits.push({ ...h, cut });
  }
  const at = findAnchor(text, anchor);
  if (!hits.length && at < 0) return { text, cuts: [] };
  let moveEnd = -1;
  if (at >= 0) {
    const gap = /\n[ \t]*\n/.exec(text.slice(at));
    moveEnd = text.slice(0, gap ? at + gap.index : text.length).trimEnd().length;
  }

  const cuts = [], out = [];
  let pending = '', gapDue = false, pos = 0;
  const push = (line) => { if (gapDue && line.trim()) out.push(''); gapDue = false; out.push(line); };
  const block = (html) => { if (out.length && out[out.length - 1].trim()) out.push(''); gapDue = false; out.push(html); gapDue = true; };
  const add = (cut) => { cuts.push(cut); return markOf(cuts.length - 1); };
  for (const line of text.split('\n')) {
    const from = pos, to = pos + line.length;
    pos = to + 1;
    const mine = hits.filter((h) => h.start >= from && h.end <= to);
    let rest = '', done = from;
    for (const h of mine) { rest += text.slice(done, h.start); done = h.end; }
    rest += text.slice(done, to);
    const moveHere = moveEnd > from && moveEnd <= to;
    const addMove = () => { if (!cuts.length) cuts.push({ kind: 'start' }); return add({ kind: 'move' }); };
    if (mine.length && !rest.trim()) {
      for (const h of mine) pending += add(h.cut);
      block(mine.map((h) => `<div class="sim-vn-inline">${text.slice(h.start, h.end)}</div>`).join(''));
      if (moveHere) pending += addMove();
      continue;
    }
    if (!line.trim()) { push(line); continue; }
    let body = '';
    done = from;
    for (const h of mine) {
      body += text.slice(done, h.start) + add(h.cut) + `<span class="sim-vn-inline">${text.slice(h.start, h.end)}</span>`;
      done = h.end;
    }
    body += text.slice(done, to);
    if (pending) {
      if (MD_SOLID_RE.test(line)) block(pending);
      else {
        const n = (MD_PREFIX_RE.exec(line) || [''])[0].length;
        body = body.slice(0, n) + pending + body.slice(n);
      }
      pending = '';
    }
    if (moveHere) body += addMove();
    push(body);
  }
  if (pending) block(pending);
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

module.exports = {
  VN_DEFAULTS, VN_MAX_CUTS, VN_HOLD_PX, VN_LAYOUTS,
  vnConfig, placeVarOf, validateVn, bgWords, bgCandidates, pickBg,
  tagPatterns, routeTag, extractCuts, seedOf, vnPick, stageLayers,
};
