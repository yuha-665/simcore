// AI 왕복 패치 — 부분 수정 가져오기의 엔진 코어 (설계: docs/design-ai-왕복-패치.md)
//
// 통 교체 가져오기의 "일부 수정 불가"를 푸는 병합 계층. 세 가지 약속:
// - add/update/remove 선언 분리 — 같은 id의 조용한 덮어쓰기(upsert)는 없다.
//   add가 기존 id와 겹치면 **정지**하고 사용자 선택(교체/개명/건너뛰기)을 기다린다.
//   공홈 새 챗에서 "딴거 만들어줘" → AI가 이전 패치를 모르고 같은 id를 재생성하는
//   패턴이 1급 사고라서, AI의 협조가 아니라 구조로 막는다.
// - 적용은 원자적 — 일부만 들어가면 참조 무결성이 깨진다(이벤트는 들어갔는데 그
//   변수는 거부된 상태). 병합 후 validateSchema 통과까지가 적용 조건이고, 실패하면
//   원본 스키마는 한 글자도 안 바뀐다.
// - 개명은 패치 전체에 파급 — add 항목을 개명하면 그 id를 참조하는 패치 안의 다른
//   식·효과 대상·지시문 자리표시자도 함께 바뀐다. 안 그러면 개명이 곧 참조 파손이다.

const { renameVar } = require('./expr');
const { validateSchema } = require('./validate');

const ID_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

// 병합 대상 섹션. ns가 같으면 id를 한 이름 공간으로 본다 —
// idspace: 변수·파생·판정은 검증이 서로 겹침을 금지한다 / events: 이벤트·랜덤 이벤트 공유.
// statusUI·onTurn(무id)·setup·meta는 병합 미지원 — 기존 통 교체 경로를 쓴다.
const SECTIONS = {
  vars:         { label: '변수',        ns: 'idspace' },
  derived:      { label: '파생 변수',   ns: 'idspace' },
  checks:       { label: '판정',        ns: 'idspace' },
  events:       { label: '이벤트',      ns: 'events' },
  randomEvents: { label: '랜덤 이벤트', ns: 'events' },
  directives:   { label: '지시문',      ns: 'directives' },
  actions:      { label: '액션',        ns: 'actions' },
  allow:        { label: 'AI 허용 변수', ns: 'allow', noRename: true },
};
const SECTION_KEYS = Object.keys(SECTIONS);
// 패치 병합 미지원 섹션과 그 자리 (v1.14.9 — 전엔 assets·party·liveChoices·secrets 등 실재 섹션 열둘이 "알 수 없는 섹션"으로 떨어져
// 다이제스트의 "패치로 못 다룹니다"와 말이 엇갈렸다)
const UNSUPPORTED_HINT = {
  statusUI: '[상태창] 탭', onTurn: '[규칙·이벤트] 탭 첫 절(매 턴 정산)', setup: '[새 시작] 탭', meta: '[상태창] 탭 제목 칸·📌 작업 지침',
  promptState: '[AI 설정] 탭', suggest: '[AI 설정] 탭', simcore: '(버전 표식 — 손대지 않음)', time: '[시간] 탭',
  checkpoint: '[시나리오] 탭 되감기 카드 또는 JSON 관리자', fronts: '[무대 뒤] 탭', assets: '[에셋 관리자]', party: '[편성표] 탭',
  calendar: '[달력] 탭', board: '[보드] 탭', messenger: '[메신저] 탭', shop: '[상점] 탭', shops: '[상점] 탭', questBoard: '[의뢰판] 탭', map: '[지도] 탭',
  liveChoices: '[규칙·이벤트] 탭 보조 갈림길 절', scenario: '[시나리오] 탭', secrets: '[비밀] 탭', rerollStableRng: '[규칙·이벤트] 탭',
  pools: '[변수] 탭 🎲 후보 풀 (v1.18.0)', sheets: '[시트] 탭', schedule: '[달력] 탭', vn: '[에셋 관리자]', stream: '[에셋 관리자]', achievements: '[업적] 탭', papers: '[결과창] 탭', bonds: '[관계] 탭', gazette: '[신문] 탭',
};
const UNSUPPORTED = new Set(Object.keys(UNSUPPORTED_HINT));

function getList(schema, key) {
  switch (key) {
    case 'vars': return schema.vars;
    case 'derived': return schema.derived;
    case 'checks': return schema.checks;
    case 'events': return schema.rules && schema.rules.events;
    case 'randomEvents': return schema.rules && schema.rules.randomEvents && schema.rules.randomEvents.table;
    case 'directives': return schema.directives;
    case 'actions': return schema.actions;
    case 'allow': return schema.updater && schema.updater.allow;
  }
}

function setList(schema, key, arr) {
  switch (key) {
    case 'vars': schema.vars = arr; break;
    case 'derived': schema.derived = arr; break;
    case 'checks': schema.checks = arr; break;
    case 'events': (schema.rules = schema.rules || {}).events = arr; break;
    case 'randomEvents': {
      const rules = schema.rules = schema.rules || {};
      // chancePerTurn 없이 표만 생기면 검증이 잡는다 — 여기서 0으로 메꾸면 조용히 죽은 표가 된다
      (rules.randomEvents = rules.randomEvents || {}).table = arr; break;
    }
    case 'directives': schema.directives = arr; break;
    case 'actions': schema.actions = arr; break;
    case 'allow': (schema.updater = schema.updater || {}).allow = arr; break;
  }
}

// ── 1. 패치 파싱 ────────────────────────────────────────────

/** AI가 준 원문(코드펜스 허용)이나 객체를 정규화된 패치로. {ok, patch?, errors[]} */
function parsePatch(raw) {
  const errors = [];
  const err = (msg) => errors.push(msg);

  let obj = raw;
  if (typeof raw === 'string') {
    const s = raw.trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i); // ```JSON 펜스도 (v1.14.9)
    try { obj = JSON.parse(fence ? fence[1] : s); }
    catch (e) { return { ok: false, errors: [`패치 JSON 파싱 실패: ${e.message}`] }; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj))
    return { ok: false, errors: ['패치는 JSON 객체여야 함'] };
  if (obj.patchVersion != null && obj.patchVersion !== 1)
    return { ok: false, errors: [`지원하지 않는 patchVersion: ${obj.patchVersion} (지원: 1)`] };

  for (const k of Object.keys(obj)) {
    if (!['patchVersion', 'add', 'update', 'remove', 'randomEventsChance', 'note', 'asks'].includes(k))
      err(`패치 최상위에는 add/update/remove만 옵니다 — '${k}'는 알 수 없음`
        + (SECTION_KEYS.includes(k) ? ` (새 항목이면 add 안에, 기존 수정이면 update 안에 넣으세요)` : ''));
  }

  const patch = { add: {}, update: {}, remove: {} };
  // 패치로 못 넣는 일의 안내 (v1.21.0) — 변경 계획 상자에 그대로 보인다. 병합과는 무관한 말이라 계획·적용은 이 칸을 안 읽는다
  if (typeof obj.note === 'string' && obj.note.trim()) patch.note = obj.note.trim().slice(0, 800);
  // 패치로 못 고치는 기능을 그 기능의 AI에게 맡길 일 (v1.57.0) — note처럼 계획·적용은 안 읽는다. 거르기는 편집기 sanitizeAsks
  if (Array.isArray(obj.asks) && obj.asks.length) patch.asks = obj.asks.slice(0, 8);
  // 랜덤 이벤트 발동률 — 섹션이 아니라 randomEvents의 설정값이다. 첫 랜덤 이벤트를
  // 패치로 추가할 때 이게 없으면 병합 결과가 검증(0~1 필요)에서 무조건 죽으므로 받아준다.
  const takeChance = (v, where) => {
    if (v == null) return;
    // 숫자 또는 식 (v0.89.1) — 식의 문법·변수 검사는 병합 후 validateSchema가 맡는다
    const okNum = typeof v === 'number' && v >= 0 && v <= 1;
    const okExpr = typeof v === 'string' && v.trim();
    if (!okNum && !okExpr) { err(`${where}: randomEvents 발동률은 0~1 숫자 또는 식이어야 함 (현재: ${JSON.stringify(v)})`); return; }
    patch.randomEventsChance = v;
  };
  takeChance(obj.randomEventsChance, 'randomEventsChance');
  for (const op of ['add', 'update']) {
    const m = normalizeSectionMap(obj[op], op, err, takeChance);
    for (const [key, entries] of Object.entries(m)) {
      const seen = new Set();
      const list = [];
      entries.forEach((e, i) => {
        if (!e || typeof e !== 'object' || Array.isArray(e)) { err(`${op}.${key}[${i}]: 항목은 객체여야 함`); return; }
        if (typeof e.id !== 'string' || !e.id) { err(`${op}.${key}[${i}]: id 필요`); return; }
        if (seen.has(e.id)) { err(`${op}.${key}: '${e.id}'가 패치 안에서 중복`); return; }
        // 목록 자리에 하나만 온 것 (v1.59.0, AI가 자주 낸다) — 그대로 두면 개명·참조 정리가 도중에 던진다
        for (const o of [e, ...['choices', 'grades'].flatMap((k) => (Array.isArray(e[k]) ? e[k] : []))]) for (const k of ['effects', 'choices', 'grades']) {
          if (o && o[k] != null && !Array.isArray(o[k])) { err(`${op}.${key} '${e.id}': ${k}는 목록이어야 함 — 하나뿐이어도 [ ]로 감싸세요`); return; }
        }
        seen.add(e.id);
        list.push(e);
      });
      if (list.length) patch[op][key] = list;
    }
  }
  {
    const m = normalizeSectionMap(obj.remove, 'remove', err);
    for (const [key, entries] of Object.entries(m)) {
      const ids = [];
      entries.forEach((e, i) => {
        const id = typeof e === 'string' ? e : (e && typeof e === 'object' ? e.id : null);
        if (typeof id !== 'string' || !id) { err(`remove.${key}[${i}]: id 문자열 필요`); return; }
        if (!ids.includes(id)) ids.push(id);
      });
      if (ids.length) patch.remove[key] = ids;
    }
  }

  if (errors.length) return { ok: false, errors };
  if (!Object.keys(patch.add).length && !Object.keys(patch.update).length && !Object.keys(patch.remove).length
      && patch.randomEventsChance == null)
    return { ok: false, errors: ['패치에 적용할 작업이 없음 (add/update/remove 전부 비어 있음)'] };
  return { ok: true, patch };
}

// 섹션 표기는 평평한 키가 기본이되, AI가 스키마 모양(rules.events 등)을 따라 해도 받아준다.
// takeChance: rules.randomEvents.chancePerTurn이 실려 오면 조용히 버리지 않고 패치에 담는다
// — 안 담으면 "AI가 올바르게 보냈는데 우리가 버려서 검증 실패"라는 최악의 경로가 생긴다.
function normalizeSectionMap(rawOp, opName, err, takeChance) {
  const out = {};
  if (rawOp == null) return out;
  if (typeof rawOp !== 'object' || Array.isArray(rawOp)) { err(`${opName}은 {섹션: [...]} 객체여야 함`); return out; }
  const put = (key, val, label) => {
    if (val == null) return;
    if (!Array.isArray(val)) { err(`${opName}.${label}: 배열이어야 함`); return; }
    out[key] = (out[key] || []).concat(val);
  };
  for (const [k, v] of Object.entries(rawOp)) {
    if (k === 'rules' && v && typeof v === 'object') {
      put('events', v.events, 'rules.events');
      const re = v.randomEvents;
      put('randomEvents', Array.isArray(re) ? re : (re && re.table), 'rules.randomEvents.table');
      if (re && !Array.isArray(re) && takeChance) takeChance(re.chancePerTurn, `${opName}.rules.randomEvents.chancePerTurn`);
      // 사건 게이지(v1.14.0)는 패치 병합 미지원 — 조용히 버리면 "보냈는데 안 켜졌다"가 된다. 알려서 통 교체·편집기로 보낸다
      if (re && !Array.isArray(re) && re.gauge != null) err(`${opName}.rules.randomEvents.gauge: 사건 게이지는 패치로 못 옮깁니다 — 편집기 [규칙·이벤트] 탭의 발동 방식에서 켜거나 통 교체 경로를 쓰세요`);
      if (re && !Array.isArray(re) && (re.streams != null || re.gap != null)) err(`${opName}.rules.randomEvents.streams: 사건 줄기는 패치로 못 옮깁니다 — 편집기 [규칙·이벤트] 탭의 [+ 사건 줄기]나 통 교체 경로를 쓰세요`);
      for (const rk of Object.keys(v)) {
        if (rk === 'onTurn') err(`${opName}.rules.onTurn: onTurn은 id가 없어 패치 병합 미지원 — 통 교체 경로를 쓰세요`);
        else if (!['events', 'randomEvents'].includes(rk)) err(`${opName}.rules.${rk}: 알 수 없는 섹션`);
      }
    } else if (k === 'randomEventsChance') {
      if (takeChance) takeChance(v, `${opName}.randomEventsChance`);
    } else if (k === 'updater' && v && typeof v === 'object') {
      put('allow', v.allow, 'updater.allow');
      for (const uk of Object.keys(v)) if (uk !== 'allow') err(`${opName}.updater.${uk}: 패치 병합 미지원 — [AI 설정] 탭에서 고치세요`); // 전엔 guide·contextTurns가 조용히 사라졌다 (v1.14.9)
    } else if (SECTION_KEYS.includes(k)) {
      put(k, v, k);
    } else if (UNSUPPORTED.has(k)) {
      err(`${opName}.${k}: 이 섹션은 패치 병합 미지원 — ${UNSUPPORTED_HINT[k]}에서 고치거나 탭 단위 가져오기를 쓰세요`);
    } else {
      err(`${opName}.${k}: 알 수 없는 섹션 (가능: ${SECTION_KEYS.join(', ')})`);
    }
  }
  return out;
}

// ── 2. 계획 (충돌·헛짚음 감지) ──────────────────────────────

/**
 * 병합 계획. 스키마는 안 건드린다.
 * @returns { ops[], conflicts[], errors[], warnings[], summary }
 *   conflicts[]: { key: 'events:bandit_raid', section, id, existing, incoming,
 *                  options: ['replace'|'rename'|'skip'], reason }
 */
// ── 🔒 보호 (v1.9.13) ──────────────────────────────────────
// 커뮤니티 제보: "바이브 코딩이 기억력 한계로 기존 작업을 날리는 경우가 왕왕 있다 — 절대 건드리지 말 것을 유저가 체크하는
// 기능". 항목의 keep:true. 패치는 그 항목의 update/remove/add(교체)를 건너뛰고 경고로 알린다(원자성은 그대로 — 나머지는 적용).
// 통짜 교체(restoreKept)는 원본 항목을 그대로 되살린다. 변수가 보호되면 그 allow 항목도 같이 보호된다.
function isKept(schema, key, id) {
  const list = getList(schema, key) || [];
  const e = list.find((x) => x && x.id === id);
  if (e && e.keep === true) return true;
  if (key === 'allow') return (schema.vars || []).some((v) => v && v.id === id && v.keep === true);
  return false;
}
function keptEntries(schema) {
  const out = [];
  for (const key of SECTION_KEYS) {
    for (const e of (getList(schema, key) || [])) if (e && e.id != null && isKept(schema, key, e.id)) out.push({ section: key, id: e.id });
  }
  return out;
}
/**
 * 통짜 교체 뒤 보호 항목 되살리기 — next의 같은 id를 원본 전문으로 되돌리고(reverted), 없으면 붙인다(restored).
 * 순서는 next 것을 따른다 (되살린 것은 끝에). 반환 { schema, restored: ['vars:hp'], reverted: ['actions:work'] }
 */
function restoreKept(prev, next) {
  const merged = JSON.parse(JSON.stringify(next));
  const restored = [], reverted = [];
  for (const { section, id } of keptEntries(prev)) {
    const orig = (getList(prev, section) || []).find((e) => e && e.id === id);
    const list = (getList(merged, section) || []).slice();
    const idx = list.findIndex((e) => e && e.id === id);
    if (idx >= 0) {
      if (JSON.stringify(list[idx]) !== JSON.stringify(orig)) { list[idx] = JSON.parse(JSON.stringify(orig)); reverted.push(section + ':' + id); }
    } else { list.push(JSON.parse(JSON.stringify(orig))); restored.push(section + ':' + id); }
    setList(merged, section, list);
  }
  return { schema: merged, restored, reverted };
}

// 지시문 when 누락 (v1.9.15) — 커뮤니티 제보(2026-09-13, 에렌샤): 대화형 어시스턴트가 지시문을 when 없이 보내
// 검증(표현식 필요)에서 통째로 거부돼 "검증 실패, 실질 적용이 안 된다". 규격에 필수를 못박고, 그래도 빠지면
// 항상 참(true)으로 채워 적용은 되게 한다 — 지시문은 "조건 없음 = 항상 켜짐"이 자연스러운 뜻이라 이벤트와 달리 안전.
// 이벤트·랜덤은 when 없음이 "매 턴 발동"이라 채우지 않는다(검증이 막는다). 원본 항목은 안 건드리고 사본을 만든다.
function fillDirectiveWhen(section, e, op, warn) {
  if (section !== 'directives' || !e || typeof e !== 'object') return e;
  if (typeof e.when === 'string' && e.when.trim()) return e;
  warn(`${op}.directives '${e.id}': 조건(when) 없음 → 항상 켜짐("true")으로 채움 — 조건을 두려면 편집기에서 고치세요`);
  return { ...e, when: 'true' };
}

// update 병합 (v1.9.17) — 커뮤니티 제보(에렌샤): "패치 적용 때 삭제·변경 확인 항목이 모두 오류". update가 항목 전문
// 교체라 AI가 바꿀 필드만 보내면 when·type·min·group이 사라져 항목마다 검증 오류가 났다(v1.9.15 when 누락도 같은 뿌리).
// 이제 기존 항목 위에 보낸 필드만 덮는다. 필드를 없애려면 null(id는 못 없앰). 배열·객체 필드(effects·choices·grades·
// mentions·fight…)는 깊이 섞지 않고 통째로 바뀐다 — 부분 병합은 "effects 세 개 중 하나만"을 뜻할 수 없어서.
function mergeUpdate(cur, e) {
  if (!cur || typeof cur !== 'object' || !e || typeof e !== 'object') return e;
  const out = { ...cur };
  for (const [k, v] of Object.entries(e)) {
    if (v === null) { if (k !== 'id') delete out[k]; }
    else out[k] = v;
  }
  out.id = cur.id;
  return out;
}

function planPatch(schema, patch) {
  const errors = [], warnings = [], ops = [], conflicts = [], protectedOps = [];
  const guard = (key, id, op) => {
    if (!isKept(schema, key, id)) return false;
    protectedOps.push({ section: key, id, op });
    warnings.push(`🔒 보호된 항목 ${SECTIONS[key].label} '${id}' — ${op === 'add' ? 'add(교체)' : op} 건너뜀 (풀려면 편집기에서 🔒 해제)`);
    return true;
  };
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);

  // 섹션별 기존 id → 항목, ns별 id → 섹션
  const existing = {}, nsOwner = {};
  for (const key of SECTION_KEYS) {
    existing[key] = new Map();
    for (const e of (getList(schema, key) || [])) {
      if (e && e.id != null) {
        existing[key].set(e.id, e);
        const ns = SECTIONS[key].ns;
        (nsOwner[ns] = nsOwner[ns] || new Map()).set(e.id, key);
      }
    }
  }

  // 한 패치가 같은 id를 두 작업으로 다루면 순서 의미가 생겨버린다 — 금지
  const opOf = new Map(); // `${ns}:${id}` → `${op} ${section}`
  const claim = (ns, id, op, key) => {
    const k = `${ns}:${id}`;
    if (opOf.has(k)) { err(`'${id}'를 ${opOf.get(k)}와 ${op}.${key}가 같이 다룸 — 한 패치에서 한 번만`); return false; }
    opOf.set(k, `${op}.${key}`);
    return true;
  };

  for (const [key, entries] of Object.entries(patch.add || {})) {
    const ns = SECTIONS[key].ns;
    for (const e of entries) {
      if (!claim(ns, e.id, 'add', key)) continue;
      if (!ID_RE.test(e.id)) { err(`add.${key}: 잘못된 id '${e.id}' (영문자/숫자/_, 영문자 시작)`); continue; }
      const owner = nsOwner[ns] && nsOwner[ns].get(e.id);
      if (owner && guard(owner, e.id, 'add')) continue;   // 🔒 보호 항목과 같은 id의 add — 교체가 되니 건너뛴다
      if (owner === key) {
        conflicts.push({
          key: `${key}:${e.id}`, section: key, id: e.id,
          existing: existing[key].get(e.id), incoming: e,
          options: SECTIONS[key].noRename ? ['replace', 'skip'] : ['replace', 'rename', 'skip'],
          reason: `${SECTIONS[key].label} '${e.id}'가 이미 있음`,
        });
      } else if (owner) {
        // 같은 이름 공간의 다른 종류와 충돌 — 교체는 성립하지 않는다 (변수를 파생으로 바꿀 수 없음)
        conflicts.push({
          key: `${key}:${e.id}`, section: key, id: e.id,
          existing: existing[owner].get(e.id), incoming: e,
          options: ['rename', 'skip'],
          reason: `'${e.id}'는 ${SECTIONS[owner].label} 이름과 겹침 — 교체 불가, 개명하거나 건너뛰세요`,
        });
      }
      ops.push({ op: 'add', section: key, id: e.id, entry: fillDirectiveWhen(key, e, 'add', warn) });
    }
  }

  for (const [key, entries] of Object.entries(patch.update || {})) {
    const ns = SECTIONS[key].ns;
    for (const e of entries) {
      if (!claim(ns, e.id, 'update', key)) continue;
      const cur = existing[key].get(e.id);
      if (!cur) { err(`update.${key}: '${e.id}'가 스키마에 없음 — AI가 없는 항목을 고치려 함 (add로 의도했다면 add로)`); continue; }
      if (guard(key, e.id, 'update')) continue;
      if (key === 'vars' && e.type && cur.type && e.type !== cur.type)
        warn(`update.vars '${e.id}': 타입 변경 ${cur.type}→${e.type} — 진행 중인 채팅의 저장값과 충돌할 수 있음`);
      ops.push({ op: 'update', section: key, id: e.id, entry: fillDirectiveWhen(key, mergeUpdate(cur, e), 'update', warn), previous: cur });
    }
  }

  for (const [key, ids] of Object.entries(patch.remove || {})) {
    const ns = SECTIONS[key].ns;
    for (const id of ids) {
      if (!claim(ns, id, 'remove', key)) continue;
      if (!existing[key].has(id)) { warn(`remove.${key}: '${id}'는 원래 없음 — 무시됨`); continue; }
      if (guard(key, id, 'remove')) continue;
      ops.push({ op: 'remove', section: key, id, previous: existing[key].get(id) });
    }
  }

  // 첫 랜덤 이벤트인데 발동률이 없으면 병합 결과가 검증에서 무조건 죽는다 — 여기서 먼저, 해법과 함께
  const reNow = schema.rules && schema.rules.randomEvents;
  // "처음"의 기준 (v1.14.9): 표가 비고 게이지도 없고 발동률이 0·없음 — 편집기 normalize가 빈 표를 미리 채워 두어 전엔 가드가 죽어 있었다
  const reFresh = !reNow || (!(reNow.table || []).length && !reNow.gauge && !(typeof reNow.chancePerTurn === 'string' || Number(reNow.chancePerTurn) > 0));
  if (((patch.add || {}).randomEvents || []).length && reFresh && patch.randomEventsChance == null)
    err('이 스키마엔 랜덤 이벤트가 처음이라 발동률이 없음 — 패치 최상위에 "randomEventsChance": 0.1 처럼 턴당 발동률(0~1)을 함께 주세요');

  const count = (op) => ops.filter((o) => o.op === op).length;
  return {
    ops, conflicts, errors, warnings, protected: protectedOps,
    summary: { add: count('add'), update: count('update'), remove: count('remove'), conflicts: conflicts.length, protected: protectedOps.length },
  };
}

// ── 3. 개명 파급 (패치 내부) ────────────────────────────────

// 섹션별 식(expr) 필드 자리 — 검증기가 아는 자리와 같은 목록.
// 새 필드가 생기면 여기도 늘려야 한다 (안 늘리면 개명이 그 자리만 빼먹는다).
/** {id}·{id:형식} 자리표시자 개명 — 정확 일치 (v1.14.14: 전엔 지시문의 {id}만 봐서 {id:fmt}·통지문·inject가 빠졌다) */
function renamePlaceholders(text, from, to) {
  if (typeof text !== 'string') return text;
  return text.replace(new RegExp('\\{' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[:}])', 'g'), '{' + to);
}

function renameEffects(effects, from, to) {
  for (const r of (effects || [])) {
    if (!r || typeof r !== 'object') continue;
    if (r.set === from) r.set = to;
    if (r.list === from) r.list = to;
    if (typeof r.expr === 'string') r.expr = renameVar(r.expr, from, to);
    if (typeof r.expire === 'string') r.expire = renameVar(r.expire, from, to);
    if (r.front !== undefined && typeof r.add === 'string') r.add = renameVar(r.add, from, to); // 무대 뒤 개입 { front, add: 식 } (v1.14.14)
    if (typeof r.gauge === 'string') r.gauge = renameVar(r.gauge, from, to);                     // 사건 게이지 개입 { gauge: 식 }
    if (r.sample !== undefined) {   // 추첨 (v1.18.0) — 목록 변수 참조 셋 + n 식 (sample이 풀 id면 변수 이름과 안 겹친다 — 검증이 막는다)
      for (const k of ['sample', 'into', 'leader', 'exclude']) if (r[k] === from) r[k] = to;
      if (typeof r.n === 'string') r.n = renameVar(r.n, from, to);
    }
  }
}

function renameVarRefsInEntry(section, e, from, to) {
  if (typeof e.when === 'string') e.when = renameVar(e.when, from, to);
  renameEffects(e.effects, from, to);
  // 산문 자리표시자 — 통지문·inject·징조·지시문 본문 (v1.14.14: 지시문 밖에도 {id}가 산다)
  for (const k of ['notify', 'inject', 'omen', 'text']) if (typeof e[k] === 'string') e[k] = renamePlaceholders(e[k], from, to);
  switch (section) {
    case 'derived':
      if (typeof e.expr === 'string') e.expr = renameVar(e.expr, from, to);
      break;
    case 'events': case 'randomEvents':
      for (const c of (e.choices || [])) {
        if (!c || typeof c !== 'object') continue;
        if (typeof c.when === 'string') c.when = renameVar(c.when, from, to);
        renameEffects(c.effects, from, to);
        for (const k of ['label', 'inject']) if (typeof c[k] === 'string') c[k] = renamePlaceholders(c[k], from, to);   // 선택지 이름에도 {변수} (v1.70.0)
      }
      break;
    case 'actions':   // 끼어들기 (v1.68.0)
      for (const d of (Array.isArray(e.detours) ? e.detours : [])) {
        if (!d || typeof d !== 'object') continue;
        if (typeof d.when === 'string') d.when = renameVar(d.when, from, to);
        renameEffects(d.effects, from, to);
        if (typeof d.inject === 'string') d.inject = renamePlaceholders(d.inject, from, to);
      }
      break;
    case 'checks':
      if (typeof e.roll === 'string') e.roll = renameVar(e.roll, from, to);
      if (typeof e.mod === 'string') e.mod = renameVar(e.mod, from, to);
      if (typeof e.vs === 'string') e.vs = renameVar(e.vs, from, to);
      for (const g of (e.grades || [])) {
        if (!g || typeof g !== 'object') continue;
        if (typeof g.when === 'string') g.when = renameVar(g.when, from, to);
        renameEffects(g.effects, from, to);
        if (typeof g.inject === 'string') g.inject = renamePlaceholders(g.inject, from, to);
      }
      // 전투 안무 (v1.14.14) — 게이지 식·상대 글·승리 효과·패배 조건
      if (e.fight && typeof e.fight === 'object') {
        const f = e.fight;
        if (typeof f.gauge === 'string') f.gauge = renameVar(f.gauge, from, to);
        if (typeof f.foe === 'string') f.foe = renamePlaceholders(f.foe, from, to);
        if (f.win && typeof f.win === 'object') { renameEffects(f.win.effects, from, to); if (typeof f.win.inject === 'string') f.win.inject = renamePlaceholders(f.win.inject, from, to); }
        if (f.lose && typeof f.lose === 'object') { if (typeof f.lose.when === 'string') f.lose.when = renameVar(f.lose.when, from, to); if (typeof f.lose.inject === 'string') f.lose.inject = renamePlaceholders(f.lose.inject, from, to); }
      }
      break;
  }
}

/** 패치 안에서 id 개명 — 항목 자신 + 종류에 맞는 참조 자리 전부. 패치를 직접 바꾼다. */
function renameInPatch(patch, section, from, to) {
  const kind = SECTIONS[section].ns;
  for (const op of ['add', 'update']) {
    for (const [key, entries] of Object.entries(patch[op] || {})) {
      for (const e of entries) {
        if (key === section && e.id === from) e.id = to;
        if (kind === 'idspace' && section !== 'checks') {
          // 변수/파생 개명 → 모든 식·효과 대상·자리표시자에 파급
          renameVarRefsInEntry(key, e, from, to);
          if (key === 'allow' && e.id === from) e.id = to;
        } else if (section === 'checks') {
          // 판정 개명 → 이벤트·액션의 check + 갈림길 선택지의 check + 전투 안무의 반격 판정(fight.reply) (v1.14.14)
          if (e.check === from) e.check = to;
          for (const c of (Array.isArray(e.choices) ? e.choices : [])) if (c && c.check === from) c.check = to;
          if (e.fight && typeof e.fight === 'object' && e.fight.reply === from) e.fight.reply = to;
        } else if (section === 'actions') {
          // 액션 개명 → AI 허용 변수의 액션 잠금(whenArmed) (v1.14.14). 시간 고정표(time.pins[].action)는 패치 밖 — 검증이 잡는다
          if (key === 'allow' && e.whenArmed === from) e.whenArmed = to;
        }
        // 이벤트·지시문 id는 다른 항목이 참조하지 않는다
      }
    }
  }
  for (const [key, ids] of Object.entries(patch.remove || {})) {
    if (key === section) patch.remove[key] = ids.map((id) => (id === from ? to : id));
  }
}

/** 이름 공간에서 안 겹치는 id 제안 — raid_alert → raid_alert2, raid_alert3 … */
function suggestFreeId(schema, patch, section, base) {
  const taken = new Set();
  const ns = SECTIONS[section].ns;
  for (const key of SECTION_KEYS) {
    if (SECTIONS[key].ns !== ns) continue;
    for (const e of (getList(schema, key) || [])) if (e && e.id) taken.add(e.id);
    for (const op of ['add', 'update'])
      for (const e of ((patch[op] || {})[key] || [])) if (e && e.id) taken.add(e.id);
  }
  for (let n = 2; ; n++) {
    const cand = `${base}${n}`;
    if (!taken.has(cand)) return cand;
  }
}

// ── 4. 적용 (원자적) ────────────────────────────────────────

/**
 * 충돌 해소안까지 받아 병합. 성공 시에만 새 스키마 반환 — 원본은 절대 안 바뀐다.
 * @param resolutions { 'events:bandit_raid': 'replace' | 'skip' | { rename: 'bandit_raid2' } }
 * @param opts { purge?: (schema, ids) => { schema, notes[], blockers[] } } — 지운 변수의 참조 정리기 (v1.20.1, 편집기가 planVarPurge로 준다)
 * @returns { ok, schema?, errors[], warnings[], applied?, purgeBlocked? }
 */
function applyPatch(schema, patch0, resolutions = {}, opts = {}) {
  // 던지지 않는다 (v1.59.0) — [반영] 단추가 결과의 errors만 보므로, 던지면 눌러도 아무 일이 없는 단추가 된다
  try { return mergePatch(schema, patch0, resolutions, opts); }
  catch (e) { return { ok: false, errors: [`패치를 합치다 멈춤 — 아무것도 적용되지 않음 (${e.message})`], warnings: [] }; }
}
function mergePatch(schema, patch0, resolutions, opts) {
  // 개명이 패치를 바꾸므로 사본으로 작업 — 호출자의 패치도 원본 유지
  const patch = JSON.parse(JSON.stringify(patch0));
  let plan = planPatch(schema, patch);
  if (plan.errors.length) return { ok: false, errors: plan.errors, warnings: plan.warnings };

  // 충돌 해소: 개명 먼저 반영하고 다시 계획 — 개명 뒤에도 겹치면 그건 새 충돌이다
  const decided = new Map();
  for (const c of plan.conflicts) {
    const r = resolutions[c.key];
    if (r == null) return { ok: false, errors: [`충돌 미해결: ${c.reason} (${c.key}) — 교체/개명/건너뛰기를 정해야 적용됩니다`], warnings: plan.warnings };
    const mode = typeof r === 'string' ? r : 'rename';
    if (!c.options.includes(mode))
      return { ok: false, errors: [`충돌 ${c.key}: '${mode}'는 선택지에 없음 (가능: ${c.options.join('/')})`], warnings: plan.warnings };
    if (mode === 'rename') {
      const to = typeof r === 'object' && r.rename ? r.rename : null;
      if (!to || !ID_RE.test(to)) return { ok: false, errors: [`충돌 ${c.key}: 개명할 새 id가 잘못됨 ('${to}')`], warnings: plan.warnings };
      renameInPatch(patch, c.section, c.id, to);
      decided.set(`${c.section}:${to}`, 'renamed');
    } else {
      decided.set(c.key, mode);
    }
  }
  plan = planPatch(schema, patch);
  if (plan.errors.length) return { ok: false, errors: plan.errors, warnings: plan.warnings };
  const unresolved = plan.conflicts.filter((c) => {
    const d = decided.get(c.key);
    return !(d === 'replace' || d === 'skip');
  });
  if (unresolved.length)
    return { ok: false, errors: unresolved.map((c) => `충돌 미해결: ${c.reason} (${c.key})${decided.has(c.key) ? '' : ' — 개명한 id가 또 겹친 것일 수 있음'}`), warnings: plan.warnings };

  // 병합 — 깊은 사본에만 쓴다
  let merged = JSON.parse(JSON.stringify(schema));
  const applied = { added: [], updated: [], removed: [], skipped: [], purged: [], warnings: plan.warnings,
    protected: plan.protected.map((p) => `${p.section}:${p.id} (${p.op})`) };   // 🔒 건너뛴 것 (v1.9.13)
  const gone = [];   // 지운 변수·파생 id — 참조 정리 대상 (v1.20.1)
  for (const o of plan.ops) {
    const list = (getList(merged, o.section) || []).slice();
    const idx = list.findIndex((e) => e && e.id === o.id);
    if (o.op === 'add') {
      const d = decided.get(`${o.section}:${o.id}`);
      if (d === 'skip') { applied.skipped.push(`${o.section}:${o.id}`); continue; }
      if (idx >= 0) { list[idx] = o.entry; applied.updated.push(`${o.section}:${o.id} (교체)`); }
      else { list.push(o.entry); applied.added.push(`${o.section}:${o.id}`); }
    } else if (o.op === 'update') {
      list[idx] = o.entry;
      applied.updated.push(`${o.section}:${o.id}`);
    } else {
      list.splice(idx, 1);
      applied.removed.push(`${o.section}:${o.id}`);
      if (o.section === 'vars' || o.section === 'derived') gone.push(o.id);
    }
    setList(merged, o.section, list);
  }

  // 랜덤 이벤트 발동률 — 섹션 밖 설정값이라 ops와 별도로 얹는다
  if (patch.randomEventsChance != null) {
    const rules = merged.rules = merged.rules || {};
    const re = rules.randomEvents = rules.randomEvents || {};
    re.chancePerTurn = patch.randomEventsChance;
    if (!Array.isArray(re.table)) re.table = [];
    applied.updated.push(`randomEvents 발동률 → ${patch.randomEventsChance}`);
  }

  // 지운 변수의 참조 정리 (v1.20.1) — 커뮤니티 제보: 💬 대화로 변수를 지우면 "$.promptState.template: 템플릿의 알 수 없는 변수"로
  // 아무것도 안 들어갔다. 상태 요약(promptState)·상태창·새 시작은 패치로 못 고치는 자리라 AI가 같이 지울 길이 없고, 그 {id} 하나가
  // 아래 관문에서 '새 오류'가 되어 패치 전체를 거부했다. 호출자가 정리기를 주면(편집기 = [변수] 탭 🧹 정리하고 지우기와 같은 planVarPurge)
  // 병합본에서 그 참조를 걷는다. 정리기가 못 걷는 정체성 참조(시나리오 해금 등)와 🔒 보호 항목을 건드려야 하는 경우는 통째로 거부.
  if (gone.length && opts && typeof opts.purge === 'function') {
    const pr = opts.purge(merged, gone) || {};
    const stop = (head, list) => ({ ok: false, purgeBlocked: true, warnings: plan.warnings, errors: [head, ...list] });
    if (pr.blockers && pr.blockers.length) return stop('지운 변수를 쓰는 자리 중 자동으로 못 걷는 곳이 있어 아무것도 적용되지 않음', pr.blockers);
    if (pr.schema) {
      const keptHit = [];
      for (const key of SECTION_KEYS) {
        const after = new Map((getList(pr.schema, key) || []).filter((e) => e && e.id != null).map((e) => [e.id, e]));
        for (const e of (getList(merged, key) || [])) {
          if (!e || e.id == null || !isKept(merged, key, e.id)) continue;
          const a = after.get(e.id);
          if (!a || JSON.stringify(a) !== JSON.stringify(e)) keptHit.push(`🔒 ${SECTIONS[key].label} '${e.id}'가 지운 변수를 씀 — 보호를 풀거나 그 항목을 먼저 고치세요`);
        }
      }
      if (keptHit.length) return stop('지운 변수를 🔒 보호된 항목이 쓰고 있어 아무것도 적용되지 않음', keptHit);
      merged = pr.schema;
      applied.purged = Array.isArray(pr.notes) ? pr.notes : [];
    }
  }

  // 원자성의 마지막 관문 — 병합이 **새 오류**를 만들면 아무것도 적용하지 않는다. 작업본에 이미 있던 오류(패치 불가 섹션의 오타 등)는
  // 이 패치의 잘못이 아니니 막지 않는다 (v1.14.9 — 전엔 "오류 0"이 조건이라 기존 오류 하나가 무관한 패치를 전부 거부했고,
  // 사용자는 AI 패치가 틀린 줄 알았다). 🎨 배치 적용의 증분 규율과 같다
  const before = new Set(validateSchema(schema).errors.map((e) => e.path + '|' + e.msg));
  const v = validateSchema(merged);
  const fresh = v.errors.filter((e) => !before.has(e.path + '|' + e.msg));
  if (fresh.length) {
    return {
      ok: false, warnings: plan.warnings,
      errors: ['병합 결과가 검증에 실패 — 아무것도 적용되지 않음',
        ...fresh.map((e) => `${e.path}: ${e.msg}`)],
    };
  }
  applied.warnings = plan.warnings.concat(v.warnings.map((w) => `${w.path}: ${w.msg}`));
  if (v.errors.length) applied.warnings.push(`작업본에 원래 있던 오류 ${v.errors.length}건은 그대로입니다 (이 패치와 무관) — 라이브 검증 보고를 보세요`);
  return { ok: true, schema: merged, errors: [], warnings: applied.warnings, applied };
}

// ── 작업본 비교 (v1.9.21) — 커뮤니티 제보(에렌샤): "공개 뒤엔 '0.1→0.2 사이 뭐가 바뀌었나' 패치 로그를 묻게 된다.
// 가져오기를 덮어쓰지 말고 지금 작업본과 비교해 차이만 AI가 읽으면 딸칵 패치 노트 초안". id 있는 섹션은 항목 단위
// (추가/삭제/바뀐 필드), 나머지 최상위 영역(statusUI·promptState·onTurn·setup·meta·time·…)은 통째 비교해 이름만 든다.
const DIFF_AREAS = [
  ['meta', (s) => s?.meta, '이름·설명(meta)'], ['promptState', (s) => s?.promptState, '메인 프롬프트(promptState)'],
  ['statusUI', (s) => s?.statusUI, '상태창(statusUI)'], ['onTurn', (s) => s?.rules?.onTurn, '매 턴 정산(onTurn)'],
  ['randomEventsChance', (s) => s?.rules?.randomEvents?.chancePerTurn, '랜덤 이벤트 발동률'],
  ['randomEventsGauge', (s) => s?.rules?.randomEvents?.gauge, '사건 게이지'], ['randomEventsStreams', (s) => { const r = s?.rules?.randomEvents; return r?.streams == null && r?.gap == null ? undefined : { streams: r.streams, gap: r.gap }; }, '사건 줄기'],
  ['setup', (s) => s?.setup, '새 시작(setup)'], ['updater', (s) => { const u = { ...(s?.updater || {}) }; delete u.allow; return u; }, '보조 AI 설정(updater, allow 제외)'],
  ['time', (s) => s?.time, '시간(time)'], ['calendar', (s) => s?.calendar, '달력'], ['party', (s) => s?.party, '편성표'],
  ['scenario', (s) => s?.scenario, '시나리오'], ['board', (s) => s?.board, '게시판'], ['shop', (s) => s?.shop, '상점'],
  ['messenger', (s) => s?.messenger, '메신저'], ['questBoard', (s) => s?.questBoard, '의뢰판'], ['map', (s) => s?.map, '지도'], ['assets', (s) => s?.assets, '에셋'],
  ['secrets', (s) => s?.secrets, '비밀'], ['shops', (s) => s?.shops, '상점(여러)'], ['liveChoices', (s) => s?.liveChoices, '보조 갈림길'],
  ['rerollStableRng', (s) => s?.rerollStableRng, '리롤 안정'], // (v1.14.9 — 전엔 비밀만 바뀐 판이 "같습니다"로 나왔다)
  ['suggest', (s) => s?.suggest, '행동 제안'],
  ['checkpoint', (s) => s?.checkpoint, '되감기(checkpoint)'],
  ['fronts', (s) => s?.fronts, '무대 뒤(fronts)'],
  ['pools', (s) => s?.pools, '후보 풀(pools)'],
  ['stream', (s) => s?.stream, '라이브 방송(stream)'], ['achievements', (s) => s?.achievements, '업적(achievements)'], ['papers', (s) => s?.papers, '결과 종이(papers)'], ['bonds', (s) => s?.bonds, '관계 단계(bonds)'], ['gazette', (s) => s?.gazette, '주간 신문(gazette)'],
  ['schedule', (s) => s?.schedule, '주간 일정(schedule)'], ['vn', (s) => s?.vn, 'VN 무대(vn)'], ['sheets', (s) => s?.sheets, '시트(sheets)'],   // (v1.58.1 — 셋만 바뀐 판이 "같습니다"로 나왔다)
];
const DIFF_TOLD = new Set([...DIFF_AREAS.map(([k]) => k), ...SECTION_KEYS, 'rules', 'simcore']);
const nameOfEntry = (e) => (e && (e.label ?? e.notify ?? e.text ?? e.title)) || '';
function diffSchemas(a, b) {
  const J = (x) => JSON.stringify(x ?? null);
  const out = { added: [], removed: [], changed: [], areas: [], same: true };
  for (const key of SECTION_KEYS) {
    const la = (getList(a, key) || []).filter((e) => e && e.id != null), lb = (getList(b, key) || []).filter((e) => e && e.id != null);
    const ma = new Map(la.map((e) => [e.id, e])), mb = new Map(lb.map((e) => [e.id, e]));
    for (const [id, e] of mb) if (!ma.has(id)) out.added.push({ section: key, id, name: nameOfEntry(e) });
    for (const [id, e] of ma) if (!mb.has(id)) out.removed.push({ section: key, id, name: nameOfEntry(e) });
    for (const [id, ea] of ma) {
      const eb = mb.get(id);
      if (!eb || J(ea) === J(eb)) continue;
      const fields = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].filter((k) => J(ea[k]) !== J(eb[k])).sort();
      out.changed.push({ section: key, id, name: nameOfEntry(eb) || nameOfEntry(ea), fields,
        before: Object.fromEntries(fields.map((k) => [k, ea[k]])), after: Object.fromEntries(fields.map((k) => [k, eb[k]])) });
    }
  }
  for (const [key, pick, label] of DIFF_AREAS) if (J(pick(a)) !== J(pick(b))) out.areas.push({ key, label });
  // 위 목록에 아직 없는 절 — 이름표는 없어도 바뀐 것은 말한다 (v1.58.1)
  for (const key of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) if (!DIFF_TOLD.has(key) && J(a?.[key]) !== J(b?.[key])) out.areas.push({ key, label: key });
  out.same = !out.added.length && !out.removed.length && !out.changed.length && !out.areas.length;
  return out;
}
/** 비교 결과를 사람·AI가 읽는 줄글로 — UI 목록과 패치 노트 프롬프트가 같은 글을 쓴다 */
function diffText(d, { before = '이전 판', after = '새 판', values = true } = {}) {
  if (d.same) return `${before}과 ${after}이 같습니다 — 바뀐 것이 없습니다.`;
  const L = (s) => (SECTIONS[s] ? SECTIONS[s].label : s);
  const nm = (x) => x.name ? `${x.id}(${String(x.name).slice(0, 30)})` : x.id;
  const V = (v) => { const s = JSON.stringify(v); return s === undefined ? '(없음)' : s.length > 80 ? s.slice(0, 79) + '…' : s; };
  const lines = [`## ${before} → ${after} 비교`];
  if (d.added.length) lines.push('', `### 추가 ${d.added.length}건`, ...d.added.map((x) => `- ${L(x.section)} ${nm(x)}`));
  if (d.removed.length) lines.push('', `### 삭제 ${d.removed.length}건`, ...d.removed.map((x) => `- ${L(x.section)} ${nm(x)}`));
  if (d.changed.length) lines.push('', `### 변경 ${d.changed.length}건`, ...d.changed.map((x) => `- ${L(x.section)} ${nm(x)} — ${x.fields.join(', ')}`
    + (values ? x.fields.map((k) => `\n    · ${k}: ${V(x.before[k])} → ${V(x.after[k])}`).join('') : '')));
  if (d.areas.length) lines.push('', `### 통째로 바뀐 영역 ${d.areas.length}곳`, ...d.areas.map((x) => `- ${x.label}`));
  return lines.join('\n');
}
/** 패치 노트 초안 요청문 — 어시스턴트 초안 칸·복사 위젯이 같은 글을 쓴다 */
function patchNotePrompt(d, opts = {}) {
  return ['아래는 이 봇의 심코어 작업본 두 판을 기계적으로 비교한 결과입니다. 이걸 바탕으로 **플레이어에게 보여줄 패치 노트 초안**을 써 주세요.',
    '- 항목 id가 아니라 플레이어가 겪는 변화로 풀어 쓰고, 비슷한 변경은 한 줄로 묶으세요. 내부 정리(이름만 바뀐 것, 그룹·설명 문구)는 "기타"로 짧게.',
    '- 이전 판을 이어 하는 사람에게 영향이 있는 변경(변수 삭제·타입 변경·시작값)은 따로 ⚠로 표시하세요.',
    '- 패치 JSON은 붙이지 마세요 — 이번 요청은 글만입니다.', '', diffText(d, { ...opts, values: true })].join('\n');
}

module.exports = {
  diffSchemas, diffText, patchNotePrompt, DIFF_AREAS, mergeUpdate, parsePatch, planPatch, applyPatch, renameInPatch, suggestFreeId, SECTIONS, UNSUPPORTED_HINT, isKept, keptEntries, restoreKept };
