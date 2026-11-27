// 동적 시트 (schema.sheets) — 마크한 시트에 채팅마다 "지금 달라진 점" 칸을 붙인다 (v1.27.0, 유저 제안 2026-11-27)
// 설계 docs/design-동적-시트.md · 계획 docs/plans/2026-11-27-동적-시트.md
//
// 카드 설명·카드 로어북·채팅 로어북·페르소나에 `⟦시트:이름⟧` 한 줄을 붙이면 그 시트가 된다(마크가 곧 허가).
// 원본은 AI가 다시 쓰지 않는다 — 깎일 글을 다시 쓰게 하지 않는 것이 "시트가 망가지는 문제"의 답이다(설계 §3.2 안 2).
// 칸은 심코어 상태(state.sheets)에 살아 리롤·삭제·분기·세이브·되감기를 변수와 같이 따라가고, 보낼 때 마커 자리에 끼워진다.
// 이 판의 심코어는 리수 데이터(카드·로어북·페르소나)에 한 글자도 안 쓴다.
//
// 순수 모듈 — require 없음 (engine·validate·checkpoint·어댑터가 이것을 부른다).

// 마커 — 이름 1~24자, ⟧·:·줄바꿈 없이, 앞뒤 공백 없이. 판정·치환·제거가 이 정규식 하나를 같이 쓴다
// (risu-facts "구조를 부분 문자열로 판정하지 마라" — 있다고 보는데 못 지우는 구멍을 안 만든다)
const SHEET_MARKER_RE = /⟦시트:([^\s⟧:\n](?:[^⟧:\n]{0,22}[^\s⟧:\n])?)⟧/g;
const SHEET_ID_RE = /^[^\s⟧:\n](?:[^⟧:\n]{0,22}[^\s⟧:\n])?$/;
// 칸 이름 — 1~12자, :·줄바꿈 없이(렌더가 "- 칸: 글" 꼴이라), 앞뒤 공백 없이. 안쪽 공백은 된다("가진 것")
const SLOT_ID_RE = /^[^\s:\n](?:[^:\n]{0,10}[^\s:\n])?$/;

const LIMITS = {
  idMax: 24, slotIdMax: 12, slotsMin: 2, slotsMax: 8, slotMaxMin: 40, slotMaxMax: 300, items: 8,
  everyMax: 500, minGapMax: 200, noteChars: 60, notesMax: 20, convChars: 24000, waitMs: 45000,
};
const DEFAULT_MIN_GAP = 5;
const DEFAULT_SLOT_MAX = 150;

// 기본 틀 (설계 §7 — 유저 아이디어의 "예시용 시트")
const DEFAULT_SLOTS = [
  { id: '관계', desc: '주인공·주요 인물과의 사이', max: 200 },
  { id: '몸', desc: '다친 곳·몸과 겉모습에 남은 것', max: 150 },
  { id: '마음', desc: '지금의 감정·태도·결심', max: 200 },
  { id: '가진 것', desc: '얻거나 잃은 중요한 물건·능력·지위', max: 150 },
  { id: '알게 된 것', desc: '이야기 속에서 새로 알게 된 사실', max: 150 },
];

const SHEET_HEAD = '[지금 달라진 점 — 원본과 다르면 이쪽이 맞다]';

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const cloneSlots = (a) => a.map((s) => ({ ...s }));
const intIn = (x, lo, hi, def) => (Number.isInteger(x) ? Math.min(hi, Math.max(lo, x)) : def);
const freshRe = () => new RegExp(SHEET_MARKER_RE.source, 'g');
const oneLine = (s) => String(s).replace(/\s*\n\s*/g, ' ').trim();

// ── 설정 ────────────────────────────────────────────────────

/** 틀 정규화 — 쓸 수 있는 칸만. 하나도 없으면 null(기본 틀로). 검증이 따로 경계를 잡는다 */
function normSlots(arr) {
  if (!Array.isArray(arr)) return null;
  const seen = new Set();
  const out = [];
  for (const s of arr) {
    if (!isObj(s) || typeof s.id !== 'string' || !SLOT_ID_RE.test(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({ id: s.id, desc: typeof s.desc === 'string' ? s.desc : '', max: intIn(s.max, LIMITS.slotMaxMin, LIMITS.slotMaxMax, DEFAULT_SLOT_MAX) });
  }
  return out.length ? out : null;
}

/** 설정 정규화 — 없거나 객체가 아니면 null, 나머지는 기본값으로 채운 사본 */
function sheetsConfig(schema) {
  const s = isObj(schema) ? schema.sheets : null;
  if (!isObj(s)) return null;
  const items = {};
  for (const it of Array.isArray(s.items) ? s.items : []) {
    if (!isObj(it) || typeof it.id !== 'string' || !SHEET_ID_RE.test(it.id)) continue;
    items[it.id] = { slots: normSlots(it.slots), keepOnRewind: it.keepOnRewind === true };
  }
  return {
    slots: normSlots(s.slots) ?? cloneSlots(DEFAULT_SLOTS),
    items,
    guide: typeof s.guide === 'string' ? s.guide : '',
    every: intIn(s.every, 0, LIMITS.everyMax, 0),
    minGap: intIn(s.minGap, 0, LIMITS.minGapMax, DEFAULT_MIN_GAP),
    command: s.command !== false,
    moment: s.moment === true,
    notes: s.notes !== false,
  };
}

/** 이 시트의 틀 — 시트별 덮어쓰기가 있으면 그것, 아니면 기본 틀 */
function frameFor(cfg, id) {
  return (cfg && cfg.items && cfg.items[id] && cfg.items[id].slots) || (cfg && cfg.slots) || DEFAULT_SLOTS;
}

function keepOnRewind(cfg, id) {
  return !!(cfg && cfg.items && cfg.items[id] && cfg.items[id].keepOnRewind === true);
}

// ── 검증 ────────────────────────────────────────────────────

function checkSlots(arr, p, err) {
  if (!Array.isArray(arr)) { err(p, '칸 목록은 배열이어야 함'); return; }
  if (arr.length < LIMITS.slotsMin || arr.length > LIMITS.slotsMax) err(p, `칸은 시트당 ${LIMITS.slotsMin}~${LIMITS.slotsMax}개 (현재 ${arr.length})`);
  const ids = new Set();
  arr.forEach((sl, i) => {
    const q = `${p}[${i}]`;
    if (!isObj(sl)) { err(q, '칸은 { id, desc, max } 객체여야 함'); return; }
    if (typeof sl.id !== 'string' || !SLOT_ID_RE.test(sl.id)) err(q + '.id', `칸 이름은 1~${LIMITS.slotIdMax}자, :·줄바꿈 없이, 앞뒤 공백 없이 (현재: '${sl.id}')`);
    else if (ids.has(sl.id)) err(q + '.id', `칸 이름 '${sl.id}'이 두 번 나옴`);
    else ids.add(sl.id);
    if (sl.desc !== undefined && typeof sl.desc !== 'string') err(q + '.desc', 'desc(칸 설명)는 글자여야 함');
    if (!Number.isInteger(sl.max) || sl.max < LIMITS.slotMaxMin || sl.max > LIMITS.slotMaxMax) {
      err(q + '.max', `max(글자 상한)는 ${LIMITS.slotMaxMin}~${LIMITS.slotMaxMax} 정수 (현재: ${sl.max})`);
    }
  });
}

function checkInt(x, lo, hi, p, name, err) {
  if (x !== undefined && (!Number.isInteger(x) || x < lo || x > hi)) err(p, `${name}는 ${lo}~${hi} 정수 (현재: ${x})`);
}

/** sheets 절 검증 — 경로는 $.sheets… */
function validateSheets(schema, { err, warn = () => {} } = {}) {
  if (!isObj(schema) || schema.sheets === undefined) return;
  const s = schema.sheets;
  const P = '$.sheets';
  if (!isObj(s)) { err(P, 'sheets는 객체여야 함 (켜기만 하려면 {})'); return; }
  if (s.slots !== undefined) checkSlots(s.slots, P + '.slots', err);
  if (s.items !== undefined) {
    if (!Array.isArray(s.items)) err(P + '.items', 'items(시트별 덮어쓰기)는 배열이어야 함');
    else {
      if (s.items.length > LIMITS.items) err(P + '.items', `시트별 덮어쓰기는 ${LIMITS.items}개까지 (현재 ${s.items.length})`);
      const seen = new Set();
      s.items.forEach((it, i) => {
        const p = `${P}.items[${i}]`;
        if (!isObj(it)) { err(p, '항목은 { id, slots?, keepOnRewind? } 객체여야 함'); return; }
        if (typeof it.id !== 'string' || !SHEET_ID_RE.test(it.id)) err(p + '.id', `시트 이름은 1~${LIMITS.idMax}자, ⟧·:·줄바꿈 없이, 앞뒤 공백 없이 (현재: '${it.id}')`);
        else if (seen.has(it.id)) err(p + '.id', `시트 이름 '${it.id}'이 두 번 나옴`);
        else seen.add(it.id);
        if (it.slots !== undefined) checkSlots(it.slots, p + '.slots', err);
        if (it.keepOnRewind !== undefined && typeof it.keepOnRewind !== 'boolean') err(p + '.keepOnRewind', 'keepOnRewind는 true/false');
      });
    }
  }
  if (s.guide !== undefined && typeof s.guide !== 'string') err(P + '.guide', 'guide(갱신 지침 덧붙임)는 글자여야 함');
  checkInt(s.every, 0, LIMITS.everyMax, P + '.every', 'every(N턴마다 — 0이면 끔)', err);
  checkInt(s.minGap, 0, LIMITS.minGapMax, P + '.minGap', 'minGap(자동 갱신 최소 간격)', err);
  for (const k of ['command', 'moment', 'notes']) {
    if (s[k] !== undefined && typeof s[k] !== 'boolean') err(`${P}.${k}`, `${k}는 true/false`);
  }
  void warn;
}

/** 효과 { sheet: true | [시트 이름] } 검증 */
function validateSheetEffect(rule, p, { err } = {}) {
  if (['set', 'list', 'checkpoint', 'front', 'gauge', 'sample'].some((k) => rule[k] !== undefined)) {
    err(p, 'sheet 효과에 다른 효과(set/list/checkpoint/front/gauge/sample)를 같이 쓸 수 없음 — 효과를 두 줄로 나누세요');
  }
  const v = rule.sheet;
  if (v === true) return;
  if (!Array.isArray(v)) { err(p + '.sheet', 'sheet는 true(지금 프롬프트에 실린 시트 전부) 또는 시트 이름 배열'); return; }
  if (v.length < 1 || v.length > LIMITS.items) err(p + '.sheet', `시트 이름은 1~${LIMITS.items}개 (현재 ${v.length})`);
  v.forEach((id, i) => {
    if (typeof id !== 'string' || !SHEET_ID_RE.test(id)) err(`${p}.sheet[${i}]`, `시트 이름은 1~${LIMITS.idMax}자, ⟧·:·줄바꿈 없이, 앞뒤 공백 없이 (현재: '${id}')`);
  });
}

// ── 마커 ────────────────────────────────────────────────────

/** 글 속 시트 이름들 — 나온 순서, 중복 없음 */
function findMarkers(text) {
  if (typeof text !== 'string' || !text.includes('⟦시트:')) return [];
  const out = [];
  for (const m of text.matchAll(freshRe())) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

function hasSheetMarker(text) {
  return typeof text === 'string' && new RegExp(SHEET_MARKER_RE.source).test(text);
}

/**
 * 마커를 render(id)의 글로 바꾼다. 빈 글로 바꿔 그 줄이 비면 줄째 지우고, 줄 안의 마커를 지우면 끝 공백도 정리한다.
 * 글자가 아니거나 마커가 없으면 그대로 돌려준다.
 */
function replaceMarkers(text, render) {
  if (typeof text !== 'string' || !text.includes('⟦시트:')) return text;
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.includes('⟦시트:')) { out.push(line); continue; }
    let touched = false;
    const next = line.replace(freshRe(), (_, id) => {
      touched = true;
      const r = render(id);
      return typeof r === 'string' ? r : '';
    });
    if (!touched) { out.push(line); continue; }
    if (!next.trim()) continue;
    out.push(next.replace(/[ \t]+(\r?)$/, '$1'));
  }
  return out.join('\n');
}

function stripSheetMarkers(text) {
  return replaceMarkers(text, () => '');
}

// ── 렌더 ────────────────────────────────────────────────────

/** 칸 → 프롬프트에 끼울 글. 틀 순서, 빈 칸·틀 밖 칸은 뺀다. 다 비면 '' */
function renderDelta(slots, frame) {
  if (!isObj(slots) || !Array.isArray(frame)) return '';
  const lines = [];
  for (const s of frame) {
    const v = slots[s.id];
    if (typeof v === 'string' && v.trim()) lines.push(`- ${s.id}: ${oneLine(v)}`);
  }
  return lines.length ? [SHEET_HEAD, ...lines].join('\n') : '';
}

// ── CBS 다듬기 ──────────────────────────────────────────────
// 저장된 원문은 CBS를 거치기 전 글이라 {{#if…}}로 가린 글(메인이 못 본 글)까지 들어 있다. 그대로 보내면 보조가 그걸 칸에 적고,
// 칸은 매 턴 메인에 실리니 가린 글이 샌다(설계 §6, design-비밀 "모르는 건 말할 수 없다"). 조건 블록은 통째로 뺀다.

/** text[i]가 '{{'일 때 짝 맞는 '}}' 바로 뒤 위치 (안쪽 {{…}} 중첩을 센다). 못 찾으면 -1 */
function macroEnd(text, i) {
  let depth = 0;
  for (let j = i; j < text.length - 1; j++) {
    if (text[j] === '{' && text[j + 1] === '{') { depth++; j++; continue; }
    if (text[j] === '}' && text[j + 1] === '}') {
      depth--; j++;
      if (depth === 0) return j + 1;
    }
  }
  return -1;
}

/**
 * {{#…}} ~ 짝 맞는 {{/…}}(중첩)를 통째로 빼고, 짝 없는 여는 꼴은 끝까지 뺀다(unclosed — 가린 글이 새는 쪽으로 틀리지 않게).
 * {{// 주석}}도 뺀다. {{user}}·{{char}}(대소문자 무관)는 names의 이름으로(없으면 그대로), 나머지 매크로는 그대로 둔다.
 * @returns {{ text: string, blocks: number, unclosed: boolean }} blocks = 뺀 바깥 블록 수
 */
function trimCbs(raw, names = {}) {
  const text = typeof raw === 'string' ? raw : '';
  let out = '';
  let i = 0;
  let depth = 0;
  let blocks = 0;
  while (i < text.length) {
    const k = text.indexOf('{{', i);
    if (k < 0) { if (depth === 0) out += text.slice(i); break; }
    const end = macroEnd(text, k);
    if (end < 0) { if (depth === 0) out += text.slice(i); break; }
    if (depth === 0) out += text.slice(i, k);
    const inner = text.slice(k + 2, end - 2).trim();
    if (inner.startsWith('#')) {
      if (depth === 0) blocks++;
      depth++;
    } else if (inner.startsWith('//')) {
      // 주석 — 메인도 못 본다
    } else if (inner.startsWith('/')) {
      if (depth > 0) depth--;
    } else if (depth === 0) {
      const low = inner.toLowerCase();
      if (low === 'user' && names.user) out += names.user;
      else if (low === 'char' && names.char) out += names.char;
      else out += text.slice(k, end);
    }
    i = end;
  }
  return { text: out, blocks, unclosed: depth > 0 };
}

module.exports = {
  SHEET_MARKER_RE, SHEET_ID_RE, SLOT_ID_RE, LIMITS, DEFAULT_SLOTS, SHEET_HEAD,
  sheetsConfig, frameFor, keepOnRewind, validateSheets, validateSheetEffect,
  findMarkers, hasSheetMarker, replaceMarkers, stripSheetMarkers, renderDelta, trimCbs,
};
