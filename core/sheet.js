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
// 예약 이름(__proto__·constructor·prototype)은 마커도 이름도 아니다 — 이름이 객체 열쇠가 되므로 Object.prototype을 건드린다
// (최종 검토 실측: 배포 봇 마커 하나로 setSlot·sanitizeUpdate가 ({}).칸 을 바꿨다. checkpoint SLOT_RE와 같은 막기)
const SHEET_MARKER_RE = /⟦시트:(?!(?:__proto__|constructor|prototype)⟧)([^\s⟧:\n](?:[^⟧:\n]{0,22}[^\s⟧:\n])?)⟧/g;
const SHEET_ID_RE = /^(?!(?:__proto__|constructor|prototype)$)[^\s⟧:\n](?:[^⟧:\n]{0,22}[^\s⟧:\n])?$/;
// 칸 이름 — 1~12자, :·줄바꿈 없이(렌더가 "- 칸: 글" 꼴이라), 앞뒤 공백 없이. 안쪽 공백은 된다("가진 것")
const SLOT_ID_RE = /^(?!(?:__proto__|constructor|prototype)$)[^\s:\n](?:[^:\n]{0,10}[^\s:\n])?$/;

const LIMITS = {
  idMax: 24, slotIdMax: 12, slotsMin: 2, slotsMax: 8, slotMaxMin: 40, slotMaxMax: 300, items: 8,
  everyMax: 500, minGapMax: 200, noteChars: 60, notesMax: 20, convChars: 24000, waitMs: 45000,
  sourceChars: 6000,   // 원본 한 부분의 상한 — 세계관까지 든 카드 설명이 갱신마다 통째로 가지 않게 (마커 쪽을 남긴다)
  callMs: 120000,      // 갱신 호출 한 번의 상한 — 보조가 답하지 않아도(hang) 패널이 영영 잠기지 않게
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
// 자기 속성만 읽는다 — toString·constructor 같은 이름을 바로 읽으면 물려받은 함수가 나온다
const own = (o, k) => (o != null && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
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
  const it = own(cfg && cfg.items, id);
  return (it && it.slots) || (cfg && cfg.slots) || DEFAULT_SLOTS;
}

function keepOnRewind(cfg, id) {
  const it = own(cfg && cfg.items, id);
  return !!(it && it.keepOnRewind === true);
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

/**
 * 지금 칸 보기 (편집기 [시트] 탭 — 실기 2026-11-29) — { [시트]: { slots: [{ id, text }], turn, why } }.
 * 칸은 renderDelta와 같은 것만(틀 순서·빈 칸과 틀 밖 칸 뺌·한 줄) — 다음 턴 프롬프트에 붙는 그대로다. 갱신 기록만 있는 시트도 나온다(빈 목록)
 */
function slotView(state, cfg) {
  const out = {};
  const sh = state && isObj(state.sheets) ? state.sheets : null;
  if (!cfg || !sh) return out;
  const ids = [...Object.keys(isObj(sh.slots) ? sh.slots : {}), ...Object.keys(isObj(sh.last) ? sh.last : {})];
  for (const id of ids) {
    if (Object.prototype.hasOwnProperty.call(out, id)) continue;
    const cur = own(sh.slots, id);
    const slots = [];
    for (const s of frameFor(cfg, id)) {
      const v = isObj(cur) ? own(cur, s.id) : undefined;
      if (typeof v === 'string' && v.trim()) slots.push({ id: s.id, text: oneLine(v) });
    }
    const last = own(sh.last, id);
    out[id] = { slots, turn: isObj(last) && Number.isInteger(last.turn) ? last.turn : null, why: isObj(last) && typeof last.why === 'string' ? last.why : '' };
  }
  return out;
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
 * 짝 없는 {{(오타)는 두 글자만 글자로 두고 그 뒤를 계속 훑는다 — 전엔 남은 글을 통째로 내보내 뒤의 조건 블록이 샜다(최종 검토).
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
    if (end < 0) { if (depth === 0) out += text.slice(i, k + 2); i = k + 2; continue; }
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

/**
 * 갱신 호출에 실을 원본 한 부분 — CBS를 먼저 다듬고(조건 블록이 자르기에 걸려 반쪽으로 새지 않게) 그 시트 마커 쪽 max자만, 마커는 뗀다.
 * 마커는 보통 인물 부분 끝에 달리므로 앞쪽을 남기고, 앞이 모자라면 마커 뒤 글로 채운다. 잘린 쪽엔 '…'.
 * 마커가 조건 블록 안이라 다듬기에서 빠졌으면 끝쪽을 남긴다.
 */
function sourceText(raw, id, names = {}, max = LIMITS.sourceChars) {
  const t = trimCbs(typeof raw === 'string' ? raw : '', names).text;
  let pos = t.length;
  let len = 0;
  for (const m of t.matchAll(freshRe())) if (m[1] === id) { pos = m.index; len = m[0].length; break; }
  const before = Math.min(pos, max);
  const a = pos - before;
  const z = Math.min(t.length, pos + len + Math.max(0, max - before));
  const body = stripSheetMarkers(t.slice(a, z)).trim();
  return (a > 0 ? '…' : '') + body + (z < t.length ? '…' : '');
}

// ── 상태 ────────────────────────────────────────────────────
// state.sheets = { slots, prev, last, seen, notes, lastTurn, cut } — 스냅샷에 통째로 실려 리롤·삭제·분기·세이브가 따라온다.
// meta.sheetQueue = [{ ids|null, why }] (명령·효과) · meta.sheetDue = { ids, why[], explicit, turn } (응답 단계가 세우고 어댑터가 집행)

/** 설정이 있으면 state.sheets를 붙인다(빠진 칸은 채운다). 처음 붙을 때 lastTurn = 지금 턴 — 중간에 켠 채팅이 바로 갱신되지 않게 */
function ensureSheets(schema, state) {
  if (!state || !sheetsConfig(schema)) return;
  const turn = Number.isInteger(state.meta && state.meta.turn) ? state.meta.turn : 0;
  const sh = isObj(state.sheets) ? state.sheets : (state.sheets = {});
  for (const k of ['slots', 'prev', 'last', 'seen']) if (!isObj(sh[k])) sh[k] = {};
  if (!Array.isArray(sh.notes)) sh.notes = [];
  if (!Number.isInteger(sh.lastTurn)) sh.lastTurn = turn;
  if (!Number.isInteger(sh.cut)) sh.cut = -1;
}

// 효과 출처(applySets의 source) → 패널에 보일 이유
const WHY_LABEL = { event: '이벤트', random: '랜덤 사건', scenario: '막 전환', fight: '교전 승리', choice: '갈림길', check: '판정', action: '액션' };
function whyOf(source) {
  const k = String(source ?? '').split(':')[0];
  return WHY_LABEL[k] || (source ? String(source) : '효과');
}

function isSheetEffect(rule) {
  return isObj(rule) && rule.sheet !== undefined;
}

/** 효과 { sheet } → 갱신 요청 줄. 시트 기능이 꺼진 봇(state.sheets 없음)에선 아무것도 안 한다 */
function queueSheet(state, rule, source) {
  if (!state || !state.meta || !isObj(state.sheets)) return;
  const v = rule.sheet;
  const ids = v === true ? null : (Array.isArray(v) ? v.filter((id) => typeof id === 'string' && SHEET_ID_RE.test(id)) : []);
  if (ids !== null && !ids.length) return;
  (state.meta.sheetQueue = Array.isArray(state.meta.sheetQueue) ? state.meta.sheetQueue : []).push({ ids, why: whyOf(source) });
}

/** 이번 프롬프트에 실린 시트 — 전송 단계가 적는다 */
function noteSeen(state, ids, turn) {
  if (!state || !isObj(state.sheets) || !Array.isArray(ids)) return;
  for (const id of ids) if (typeof id === 'string' && SHEET_ID_RE.test(id)) state.sheets.seen[id] = turn;
}

/** 보조가 얹어 보낸 메모 { 이름: 한 줄 } — 허용 이름(이번 턴에 본 시트)만, 60자, 20줄 상한(오래된 것부터 빠진다) */
function addNotes(state, notes, turn, allowedIds) {
  if (!state || !isObj(state.sheets) || !isObj(notes)) return;
  const allow = new Set(Array.isArray(allowedIds) ? allowedIds : []);
  for (const [id, text] of Object.entries(notes)) {
    if (!allow.has(id) || typeof text !== 'string') continue;
    const t = Array.from(oneLine(text)).slice(0, LIMITS.noteChars).join('');
    if (t) state.sheets.notes.push({ turn, id, text: t });
  }
  const over = state.sheets.notes.length - LIMITS.notesMax;
  if (over > 0) state.sheets.notes.splice(0, over);
}

/**
 * 갱신 시점 판정 (응답 단계 8.97). 명령·효과 요청(큐)이 있으면 explicit, N턴·일단락은 자동(minGap 적용).
 * 대상 = 명시 이름 ∪ (이름 없는 요청·자동이면) 지난 갱신 뒤로 프롬프트에 실린 시트. 대상이 비면 null.
 * 되감은 턴(meta.sheetRewound)은 판정 없이 깃발만 지운다. 결과는 meta.sheetDue에 두고 큐는 비운다.
 */
function resolveDue(schema, state, { moment = false } = {}) {
  if (!state || !state.meta) return null;
  const m = state.meta;
  const queue = Array.isArray(m.sheetQueue) ? m.sheetQueue : [];
  delete m.sheetQueue;
  delete m.sheetDue;
  if (m.sheetRewound) { delete m.sheetRewound; return null; }
  const cfg = sheetsConfig(schema);
  const sh = state.sheets;
  if (!cfg || !isObj(sh)) return null;
  const T = m.turn;
  const ids = [];
  const why = [];
  const add = (id) => { if (!ids.includes(id)) ids.push(id); };
  let explicit = false;
  let wantSeen = false;
  for (const q of queue) {
    if (!isObj(q)) continue;
    explicit = true;
    if (q.why && !why.includes(q.why)) why.push(q.why);
    if (Array.isArray(q.ids)) q.ids.forEach(add);
    else wantSeen = true;
  }
  const since = T - (Number.isInteger(sh.lastTurn) ? sh.lastTurn : T);
  if (cfg.every > 0 && since >= Math.max(cfg.every, cfg.minGap)) { wantSeen = true; why.push(`${cfg.every}턴마다`); }
  if (cfg.moment && moment && since >= cfg.minGap) { wantSeen = true; why.push('일단락'); }
  if (wantSeen) {
    for (const [id, t] of Object.entries(sh.seen || {})) {
      const lt = isObj(sh.last[id]) && Number.isInteger(sh.last[id].turn) ? sh.last[id].turn : -1;
      if (Number.isInteger(t) && t > lt) add(id);
    }
  }
  if (!ids.length) return null;
  // 시도가 간격을 쓴다 — 성공(applyUpdate)만 lastTurn을 밀면 갱신이 실패·늦을 때 N턴 뒤 매 턴 다시 돌았다(설계 "자동 재시도 없음", 최종 검토)
  sh.lastTurn = T;
  m.sheetDue = { ids, why, explicit, turn: T };
  return m.sheetDue;
}

// ── 보조 얹힘 (매 턴 보조 호출에 한 줄 — 추가 호출 0) ───────────────

/** 이번 턴 보조에게 물을 것 — 이번 턴에 실린 시트가 있고 메모·일단락 중 하나라도 켜졌을 때. 보조는 시트 본문을 안 본다 */
function auxAsk(schema, state) {
  const cfg = sheetsConfig(schema);
  if (!cfg || (!cfg.notes && !cfg.moment) || !state || !state.meta || !isObj(state.sheets)) return null;
  const T = state.meta.turn;
  const ids = Object.keys(state.sheets.seen || {}).filter((id) => state.sheets.seen[id] === T);
  return ids.length ? { ids, notes: cfg.notes, moment: cfg.moment } : null;
}

/** 보조 출력 예산에 더할 몫(토큰) — 메모 한 줄당 45, 일단락 15 */
function auxBudget(schema, state) {
  const a = auxAsk(schema, state);
  return a ? (a.notes ? a.ids.length * 45 : 0) + (a.moment ? 15 : 0) : 0;
}

// ── 갱신 호출 (어댑터가 응답 뒤에 따로 한 번 — 보조 모델) ──────────────
// 유저 아이디어 "심코어에 박아 둔 OOC"가 기본 지침이다. 문구는 실제 모델 답으로 다듬는다(금지 #18 끝 단락).
// 틀은 부탁이 아니라 코드가 쥔다 — 대상·칸 이름·상한은 sanitizeUpdate가 거른다.

const DEFAULT_GUIDE = [
  "1. 원본 시트는 고치지 않는다. '지금 달라진 점' 칸만 쓴다. 바뀐 칸만 보내고 안 바뀐 칸은 뺀다.",
  '2. 대화에서 분명히 일어난 변화만 적는다. 한 번의 친절은 관계 변화가 아니다. 대화에 없는 것은 지어내지 않는다.',
  '3. 사건 기록이 아니라 지금 상태를 적는다 — 대사 인용·날짜·경위는 빼고 결과만 ("3일째 시장에서 다쳤다" ✗ → "왼팔 붕대, 회복 중" ○ / "비밀을 털어놓았다" ✗ → "주인공이 그 비밀을 안다" ○).',
  '4. 원본과 달라진 것만 적는다. 원본에 그 항목이 있으면 "원본 → 지금", 없으면 지금 상태만 쓴다. 원본과 같은 것("여전히 ~")은 적지 않는다.',
  '5. 다 나았거나 원래대로 돌아간 것은 그 칸을 ""로 비운다 (예: 상처가 아물면 몸 칸은 "").',
  '6. 칸 상한 안에서. 넘치면 덜 중요한 것을 덜어낸다.',
  '7. 원본의 비밀처럼 이야기에서 아직 드러나지 않은 것은 드러난 것처럼 쓰지 않는다.',
].join('\n');

/**
 * 갱신 프롬프트. targets = [{ id, frame, original, current, notes }] — original은 CBS를 다듬고 마커를 뗀 원본,
 * current는 지금 칸, notes는 그 시트의 메모. 비밀·상태 블록·지시문은 받지 않는다(인자에 없다 — 보조는 비밀을 모른다).
 */
function buildUpdatePrompt({ cfg, targets, conversation, names = {} }) {
  // 주인공 이름을 모르면(페르소나 시트가 없어 db를 안 읽은 봇) "= 주인공"이라 쓰지 않고 대화에서 찾게 한다 — 원본의 {{user}}는 '주인공'으로 바뀌어 있다
  const who = [names.user ? `주인공(유저) = ${names.user}` : "주인공(유저)의 이름은 대화에서 찾는다 (원본의 '주인공'이 그 사람)", names.char ? `이 봇 = ${names.char}` : null].filter(Boolean).join(' · ');
  const L = [
    "너는 롤플레이 채팅의 캐릭터 시트 관리자다. 아래 시트마다 '지금 달라진 점' 칸만 고쳐 JSON으로 돌려준다.",
    who || null,
    '',
    '## 갱신 지침',
    DEFAULT_GUIDE,
  ];
  if (cfg && cfg.guide && cfg.guide.trim()) L.push('', '## 이 봇의 갱신 지침', cfg.guide.trim());
  for (const t of targets || []) {
    L.push('', `## 시트: ${t.id}`, '### 원본 (고치지 않는다)', String(t.original || '').trim() || '(원본 글 없음)');
    const cur = renderDelta(t.current, t.frame).split('\n').slice(1).join('\n');
    L.push("### 지금 '달라진 점' 칸", cur || '(아직 없음)');
    L.push('### 틀 — 칸 이름 · 무엇 · 글자 상한', ...(t.frame || []).map((s) => `- ${s.id} · ${s.desc || '-'} · ${s.max}자`));
    const notes = (t.notes || []).filter((n) => n && n.text);
    if (notes.length) L.push('### 지난 갱신 뒤 메모 (보조가 턴마다 적은 것)', ...notes.map((n) => `- ${n.text}`));
  }
  L.push('', '## 지난 갱신 뒤 대화', String(conversation || '').trim() || '(대화 없음)');
  const ex = (targets && targets[0] && targets[0].id) || '이름';
  const s0 = (targets && targets[0] && targets[0].frame && targets[0].frame[0] && targets[0].frame[0].id) || '칸';
  L.push('', '## 출력 — JSON만, 다른 글 금지',
    `{"sheets": {"${ex}": {"${s0}": "(바뀐 칸의 새 글)"}}}`,
    '- 바뀐 칸만 넣는다. 뺀 칸은 그대로 둔다. "" = 그 칸을 비운다(원본과 같아졌을 때).',
    '- 바뀐 게 없으면 {"sheets": {}}');
  return L.filter((x) => x !== null).join('\n');
}

/** 갱신 호출 출력 예산(토큰) — 대상 시트 칸 상한 합 / 1.6 + 봉투 120 */
function updateBudget(cfg, targets) {
  let sum = 0;
  for (const t of targets || []) for (const s of (t.frame || frameFor(cfg, t.id))) sum += Number(s.max) || 0;
  return Math.ceil(sum / 1.6) + 120;
}

/**
 * 응답 정제 — obj는 engine.extractJsonObject(text, 'sheets')의 결과. 대상 밖 시트·틀 밖 칸·글자 아닌 값은 버리고(dropped),
 * 상한을 넘으면 잘라 넣는다(trimmed). "" = 비움. 칸 글은 한 줄로.
 */
function sanitizeUpdate(obj, targets) {
  const out = { updates: {}, dropped: [], trimmed: [] };
  const src = isObj(obj) ? obj.sheets : null;
  if (!isObj(src)) return out;
  const byId = new Map((targets || []).filter((t) => t && SHEET_ID_RE.test(t.id)).map((t) => [t.id, t]));
  for (const [id, slots] of Object.entries(src)) {
    const t = byId.get(id);
    if (!t || !isObj(slots)) { out.dropped.push(id); continue; }
    const frame = new Map((t.frame || []).filter((s) => s && SLOT_ID_RE.test(s.id)).map((s) => [s.id, s]));
    for (const [slot, v] of Object.entries(slots)) {
      const def = frame.get(slot);
      if (!def || typeof v !== 'string') { out.dropped.push(`${id}.${slot}`); continue; }
      let text = oneLine(v);
      const chars = Array.from(text);
      if (chars.length > def.max) { text = chars.slice(0, def.max).join(''); out.trimmed.push(`${id}.${slot}`); }
      (own(out.updates, id) || (out.updates[id] = {}))[slot] = text;
    }
  }
  return out;
}

/**
 * 갱신 적용. prev[id] = 이번에 바뀐 칸의 옛 값만(비어 있던 칸은 null — 스냅샷 크기), 바뀐 칸이 없으면 prev를 안 건드린다.
 * last[id]는 대상 전부, 대상 시트의 메모 소비, lastTurn = turn. 반환: 바뀐 칸 [{ id, slot, from, to }] ('' = 빈 칸)
 */
function applyUpdate(state, ids, updates, { turn, outIndex, why } = {}) {
  const changed = [];
  if (!state || !isObj(state.sheets)) return changed;
  const sh = state.sheets;
  for (const id of ids || []) {
    if (typeof id !== 'string' || !SHEET_ID_RE.test(id)) continue;
    const cur = isObj(own(sh.slots, id)) ? sh.slots[id] : {};
    const upd = isObj(own(updates, id)) ? updates[id] : {};
    const prev = {};
    for (const [slot, to] of Object.entries(upd)) {
      if (!SLOT_ID_RE.test(slot) || typeof to !== 'string') continue;
      const from = typeof own(cur, slot) === 'string' ? cur[slot] : '';
      if (from === to) continue;
      prev[slot] = from === '' ? null : from;
      if (to === '') delete cur[slot]; else cur[slot] = to;
      changed.push({ id, slot, from, to });
    }
    if (Object.keys(prev).length) sh.prev[id] = prev;
    if (Object.keys(cur).length) sh.slots[id] = cur; else delete sh.slots[id];
    sh.last[id] = { turn, outIndex, why: why || '' };
  }
  const idSet = new Set(ids || []);
  sh.notes = (sh.notes || []).filter((n) => !idSet.has(n.id));
  if (Number.isInteger(turn)) sh.lastTurn = turn;
  return changed;
}

/** 마지막 갱신 되돌리기 (한 단계) — prev의 칸만 돌린다(null = 지움) */
function undoLast(state, id) {
  if (!state || !isObj(state.sheets) || typeof id !== 'string' || !SHEET_ID_RE.test(id) || !isObj(own(state.sheets.prev, id))) return false;
  const sh = state.sheets;
  const cur = isObj(own(sh.slots, id)) ? sh.slots[id] : {};
  for (const [slot, v] of Object.entries(sh.prev[id])) {
    if (v === null) delete cur[slot]; else cur[slot] = v;
  }
  if (Object.keys(cur).length) sh.slots[id] = cur; else delete sh.slots[id];
  delete sh.prev[id];
  return true;
}

/** 패널에서 손으로 고치기 — 틀 안의 칸만, 상한 자르기, 빈 글 = 지움. 바뀌었으면 true */
function setSlot(state, id, slot, text, frame) {
  if (!state || !isObj(state.sheets) || typeof id !== 'string' || !SHEET_ID_RE.test(id)) return false;
  if (typeof slot !== 'string' || !SLOT_ID_RE.test(slot)) return false;
  const def = (frame || []).find((s) => s && s.id === slot);
  if (!def) return false;
  const v = Array.from(oneLine(text ?? '')).slice(0, def.max).join('');
  const sh = state.sheets;
  const cur = isObj(own(sh.slots, id)) ? sh.slots[id] : {};
  const before = typeof own(cur, slot) === 'string' ? cur[slot] : '';
  if (before === v) return false;
  if (v === '') delete cur[slot]; else cur[slot] = v;
  if (Object.keys(cur).length) sh.slots[id] = cur; else delete sh.slots[id];
  return true;
}

/**
 * 갱신에 실을 대화 — msgs[fromIndex..toIndex]({ role, data }), 머리 "유저:"/"{charName}:", 심코어 마커는 뗀다.
 * 최신부터 maxChars까지 담고 시간순으로 되돌린다. 한 메시지가 상한보다 길면 끝부분만.
 */
function conversationText(msgs, { fromIndex = 0, toIndex, maxChars = LIMITS.convChars, charName = '캐릭터' } = {}) {
  const arr = Array.isArray(msgs) ? msgs : [];
  const lo = Math.max(0, fromIndex | 0);
  const hi = Math.min(arr.length - 1, Number.isInteger(toIndex) ? toIndex : arr.length - 1);
  const SEP = '\n\n';
  const picked = [];
  let used = 0;
  for (let i = hi; i >= lo; i--) {
    const m = arr[i];
    if (!m || typeof m.data !== 'string') continue;
    // 심코어 마커와 이미지 태그는 보조에게 안 보낸다 (매 턴 보조·브리지와 같은 규약 — v1.14.6)
    const body = stripSheetMarkers(m.data.replace(/⟦simcore:[^⟧\n]*⟧/g, '').replace(/<m?img="[^"]*">/g, '')).trim();
    if (!body) continue;
    let line = `${m.role === 'user' ? '유저' : charName}: ${body}`;
    const room = maxChars - used - (picked.length ? SEP.length : 0);
    if (line.length > room) {
      if (picked.length) break;
      line = '…' + line.slice(-(maxChars - 1));
    }
    picked.push(line);
    used += line.length + (picked.length > 1 ? SEP.length : 0);
  }
  return picked.reverse().join(SEP);
}

// ── 되감기 짝 (체크포인트) ─────────────────────────────────
// 칸은 "글로 된 변수"라 vars처럼 되감긴다 — 회귀물에서 NPC는 그때로, keepOnRewind 시트(회귀자)는 지금 칸을 들고 간다.
// 지워진 시간선의 메모·되돌리기·요청은 버리고, 다음 갱신의 대화는 되감은 응답 뒤부터(cutPending → session이 cut으로).

/** 체크포인트 저장 칸에 담을 칸 사본 — 시트 없는 봇은 null(칸에 키를 안 만든다) */
function checkpointCopy(state) {
  return state && isObj(state.sheets) ? JSON.parse(JSON.stringify(state.sheets.slots || {})) : null;
}

/** 되감기 — saved가 없으면(옛 칸) 칸은 그대로 두고 나머지만 정리한다 */
function checkpointRestore(schema, state, saved) {
  if (!state || !isObj(state.sheets)) return;
  const sh = state.sheets;
  const cfg = sheetsConfig(schema);
  if (isObj(saved)) {
    const next = JSON.parse(JSON.stringify(saved));
    if (cfg) {
      for (const id of Object.keys(next)) if (keepOnRewind(cfg, id)) delete next[id];
      for (const id of Object.keys(sh.slots || {})) if (keepOnRewind(cfg, id)) next[id] = sh.slots[id];
    }
    sh.slots = next;
  }
  sh.prev = {};
  sh.notes = [];
  if (state.meta) {
    sh.lastTurn = state.meta.turn;
    delete state.meta.sheetQueue;
    delete state.meta.sheetDue;
    state.meta.sheetRewound = true;
  }
  sh.cutPending = true;
}

module.exports = {
  SHEET_MARKER_RE, SHEET_ID_RE, SLOT_ID_RE, LIMITS, DEFAULT_SLOTS, SHEET_HEAD, DEFAULT_GUIDE,
  sheetsConfig, frameFor, keepOnRewind, validateSheets, validateSheetEffect,
  findMarkers, hasSheetMarker, replaceMarkers, stripSheetMarkers, renderDelta, slotView, trimCbs, sourceText,
  ensureSheets, whyOf, isSheetEffect, queueSheet, noteSeen, addNotes, resolveDue, auxAsk, auxBudget,
  buildUpdatePrompt, updateBudget, sanitizeUpdate, applyUpdate, undoLast, setSlot, conversationText,
  checkpointCopy, checkpointRestore, own,
};
