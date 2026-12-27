// 💞 관계 단계 (v1.67.0) — 사람마다의 친밀도를 이름 붙은 단계로. 규칙 · 하루 상한 · 둘만의 장면 · 검증. 그림은 bondview.js. 설계: docs/design-바이오로이드-인연.md
//
//   · **옵트인** — bonds.on === true이고 단계가 둘 이상, 사람이 하나라도 있을 때만. 안 적은 봇은 상태도 프롬프트도 한 글자도 안 바뀐다.
//   · 값과 단계는 봇의 변수다. 보조 AI는 값만 올리고(하루 perDay까지), 단계는 시스템만 올린다 — 가득 찬 뒤 유저가 단추를 누르고, 그 장면의 답이 다 왔을 때.
//   · 단계는 안 내려간다. 값은 그 단계 안에서만 오르내린다.
//
// 스키마:
//   bonds: { on, label?, icon?, top?(100), perDay?, ready?(식), guide?(글 — [사이] 머리말), scene?(글 — 사람이 따로 안 적었을 때), sound?, mark?(VN 무대의 머리 위 아이콘, 기본 켬),
//     stages: [{ name, note?, opens?, manner?, first?(먼저 오는 톡 몇 배) }],
//     people: [{ id, name, value(변수), stage(변수 — 0부터), when?, ready?(식 — 이 사람을 만날 수 있는 때), img?, x?, y?, manners?: [단계마다의 태도], scenes?: [다음 단계로 가는 장면 — 0번이 첫 단계에서 둘째로] }] }
//   글에서: {name} 사람 · {from} 지금 단계 · {to} 다음 단계 (scene · scenes만)
//   읽을 이름: bond_<id> = 지금 단계의 이름 · bond_ready = 할 이야기가 있는 사람들 · bond_ask = 다음 입력에 만날 사람(vars에 산다)
//   state.bonds = { day: { k: 날, n: { id: 오늘 AI가 올린 합 } }, go?: id(이번 답이 그 장면) }

const { evaluate, truthy } = require('./expr');
const { timeConfig, EPOCH_KEY, MIN_PER_DAY } = require('./time');

const ASK_KEY = 'bond_ask', READY_KEY = 'bond_ready', TOP = 100;
const CAPS = { STAGES: 9, PEOPLE: 60, TEXT: 400 };
const GUIDE = '지금 유저와의 사이다. 말투와 거리를 여기에 맞춘다. 단계 이름과 숫자는 이야기에 쓰지 않는다.';
const SCENE = '둘만 남은 자리에서, 그동안 못 한 이야기를 꺼낸다.';

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const text = (x, d = '') => (filled(x) ? x.trim() : d);
const posInt = (x, d) => (Number.isInteger(x) && x > 0 ? x : d);
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다

/** 설정 — 꺼져 있거나 쓸 수 없으면 null */
function bondConfig(schema) {
  const s = schema?.bonds;
  if (!isObj(s) || s.on !== true || !Array.isArray(s.stages) || !Array.isArray(s.people)) return null;
  const stages = s.stages.filter((x) => isObj(x) && filled(x.name)).map((x) => ({ name: x.name.trim(), note: text(x.note), opens: text(x.opens), manner: text(x.manner), first: typeof x.first === 'number' && x.first >= 0 ? x.first : 1 }));
  if (stages.length < 2) return null;
  const seen = new Set(), people = [], list = (l) => (Array.isArray(l) ? l.map((x) => text(x)) : []);
  for (const p of s.people) {
    if (!isObj(p) || !filled(p.id) || !filled(p.value) || !filled(p.stage) || seen.has(p.id)) continue;
    seen.add(p.id);
    people.push({ id: p.id, name: text(p.name, p.id), value: p.value, stage: p.stage, when: text(p.when, null), ready: text(p.ready, null), img: text(p.img), x: Number(p.x ?? 50), y: Number(p.y ?? 22), manners: list(p.manners), scenes: list(p.scenes) });
  }
  if (!people.length) return null;
  return { label: text(s.label, '관계'), icon: text(s.icon, '💞'), top: posInt(s.top, TOP), perDay: posInt(s.perDay, null), ready: text(s.ready, null), guide: text(s.guide, GUIDE), scene: text(s.scene, SCENE), sound: s.sound !== false, mark: s.mark !== false, stages, people };
}

/** 켠 봇에만 자리를 만든다 */
function ensureBonds(schema, state) {
  if (!bondConfig(schema)) return;
  if (typeof state.vars[ASK_KEY] !== 'string') state.vars[ASK_KEY] = '';
  const B = isObj(state.bonds) ? state.bonds : (state.bonds = {});
  if (!isObj(B.day) || !isObj(B.day.n)) B.day = { k: null, n: {} };
}

const yes = (src, look) => { if (!src) return true; try { return truthy(evaluate(src, look, null)); } catch { return false; } };
const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
const lastOf = (cfg) => cfg.stages.length - 1;
const atOf = (cfg, p, vars) => Math.max(0, Math.min(lastOf(cfg), Math.floor(num(vars?.[p.stage]))));
/** 가득 차서 다음 단계로 갈 수 있나 — 마지막 단계면 더 갈 곳이 없다 */
const full = (cfg, p, vars) => atOf(cfg, p, vars) < lastOf(cfg) && num(vars?.[p.value]) >= cfg.top;
/** 지금 그 장면을 할 수 있나 */
const canGo = (cfg, p, vars, look) => full(cfg, p, vars) && yes(p.when, look) && yes(cfg.ready, look) && yes(p.ready, look);

/** 식과 글에서 읽는 이름 — bond_ask는 vars에 살아 조회기가 먼저 잡는다 */
const exposedNames = (schema) => { const cfg = bondConfig(schema); return cfg ? [...cfg.people.map((p) => `bond_${p.id}`), READY_KEY, ASK_KEY] : []; };
function lookName(schema, vars, look, name) {
  const cfg = bondConfig(schema);
  if (!cfg) return undefined;
  if (name === ASK_KEY) return '';   // 아직 자리를 안 만든 새 채팅 — 첫 화면의 태블릿이 읽는다
  if (name === READY_KEY) return cfg.people.filter((p) => full(cfg, p, vars) && yes(p.when, look)).map((p) => p.name).join(' · ');
  const p = cfg.people.find((x) => `bond_${x.id}` === name);
  return p ? cfg.stages[atOf(cfg, p, vars)].name : undefined;
}

// ── 하루 상한 ── 보조 AI가 올린 것만 센다. 선물 · 사건의 효과는 그대로

const dayKey = (schema, vars) => { const t = timeConfig(schema); return t ? Math.floor((num(vars?.[EPOCH_KEY]) || t.startEpoch) / MIN_PER_DAY) : null; };
/** 오늘 이 변수를 더 올릴 수 있는 만큼. 이 표의 값이 아니면 Infinity */
function room(schema, state, varId) {
  const cfg = state.bonds ? bondConfig(schema) : null, p = cfg?.perDay ? cfg.people.find((x) => x.value === varId) : null;
  if (!p) return Infinity;
  const k = dayKey(schema, state.vars), D = state.bonds.day;
  if (k == null) return Infinity;
  return Math.max(0, cfg.perDay - (D.k === k ? num(D.n[p.id]) : 0));
}
function noteGain(schema, state, varId, by) {
  const cfg = state.bonds && by > 0 ? bondConfig(schema) : null, p = cfg?.perDay ? cfg.people.find((x) => x.value === varId) : null, k = p ? dayKey(schema, state.vars) : null;
  if (k == null) return;
  if (state.bonds.day.k !== k) state.bonds.day = { k, n: {} };
  state.bonds.day.n[p.id] = num(state.bonds.day.n[p.id]) + by;
}

// ── 둘만의 장면 ──

/** 걸거나 푼다. 다른 사람을 누르면 그 사람으로 바뀐다 → { armed, blocked?, name } — 상태는 제자리에서 */
function askBond(schema, state, id) {
  const cfg = bondConfig(schema), p = cfg?.people.find((x) => x.id === id);
  if (!p) return { armed: false, blocked: '그 사람이 없어요' };
  if (state.vars[ASK_KEY] === p.name) { state.vars[ASK_KEY] = ''; return { armed: false, name: p.name }; }
  if (!canGo(cfg, p, state.vars, E().makeLookup(schema, state.vars))) return { armed: false, name: p.name, blocked: full(cfg, p, state.vars) ? '지금은 만날 수 없어요' : '아직 마음이 다 차지 않았어요' };
  state.vars[ASK_KEY] = p.name;
  return { armed: true, name: p.name };
}

const say = (t, p, from, to, rt) => rt(String(t).replace(/\{(name|from|to)\}/g, (_, k) => ({ name: p.name, from, to }[k]))).slice(0, CAPS.TEXT * 2);

/** 전송 단계 — 걸어 둔 장면을 이번 답의 지시로. 그새 못 하게 됐으면 말없이 푼다. 돌려주는 것 = 메인에게 갈 줄 또는 '' */
function beginScene(schema, state, rt = (x) => x) {
  const cfg = state.bonds ? bondConfig(schema) : null;
  if (!cfg) return '';
  delete state.bonds.go;
  const who = state.vars[ASK_KEY];
  if (!who) return '';
  state.vars[ASK_KEY] = '';
  const p = cfg.people.find((x) => x.name === who);
  if (!p || !canGo(cfg, p, state.vars, E().makeLookup(schema, state.vars))) return '';
  state.bonds.go = p.id;
  const at = atOf(cfg, p, state.vars), from = cfg.stages[at].name, to = cfg.stages[at + 1].name;
  return `[둘만의 장면] 이번 답은 ${p.name}의 이야기다. ${say(p.scenes[at] || cfg.scene, p, from, to, rt)} 유저가 방금 한 말에서 자연스럽게 이어 가고, 장면이 끝날 때 두 사람 사이는 '${from}'에서 '${to}'로 깊어져 있다. 단계 이름은 말하지 않고 말투와 거리로 보여 준다. 유저의 말과 속마음은 대신 쓰지 않는다.`;
}

/** 응답 단계 — 장면의 답이 다 왔다. 단계를 올리고 카드에 적을 것을 돌려준다(없으면 null) */
function endScene(schema, state, changeLog = []) {
  const id = state.bonds?.go, cfg = id ? bondConfig(schema) : null;
  if (!id) return null;
  delete state.bonds.go;
  const p = cfg?.people.find((x) => x.id === id);
  if (!p) return null;
  const at = atOf(cfg, p, state.vars);
  if (at >= lastOf(cfg)) return null;
  const was = state.vars[p.value];
  state.vars[p.stage] = at + 1; state.vars[p.value] = 0;
  changeLog.push({ id: p.stage, from: at, to: at + 1, source: 'bond' }, { id: p.value, from: was, to: 0, source: 'bond' });
  return cardOf(cfg, p, at + 1);
}
/** 카드 한 장 — 결과 종이와 같은 통로로 나간다(paperview.js의 look 'bond') */
function cardOf(cfg, p, to) {
  const s = cfg.stages[to], last = to === lastOf(cfg);
  return { id: `bond_${p.id}`, look: 'bond', icon: cfg.icon, title: p.name, bond: [cfg.stages[to - 1].name, s.name, to, cfg.stages.length], ...(s.opens ? { note: s.opens } : {}), ...(last ? { badge: 1 } : {}), ...(p.img ? { photo: { people: [[p.img, p.x, p.y]] } } : {}) };
}

/** 메인에게 갈 [사이] 블록 — 함께 있는 사람마다 한 줄 */
function tieLines(schema, state, rt = (x) => x, look = null) {
  const cfg = state.bonds ? bondConfig(schema) : null;
  if (!cfg) return '';
  const lk = look || E().makeLookup(schema, state.vars), out = [];
  for (const p of cfg.people) {
    if (!yes(p.when, lk)) continue;
    const at = atOf(cfg, p, state.vars), how = p.manners[at] || cfg.stages[at].manner || cfg.stages[at].note;
    out.push(`- ${p.name}(${cfg.stages[at].name})${how ? `: ${rt(how).replace(/[.。]$/, '')}.` : ''}${full(cfg, p, state.vars) && state.bonds.go !== p.id ? ' 요즘 할 이야기가 있는 듯 말을 꺼내려다 만다.' : ''}`);
  }
  return out.length ? `[사이] ${rt(cfg.guide)}\n${out.join('\n')}` : '';
}
/** 톡 답장에 붙는 한마디 — 그 이름의 사람이 표에 없으면 '' */
function tieOf(schema, state, name, rt = (x) => x) {
  const cfg = state?.bonds ? bondConfig(schema) : null, p = cfg?.people.find((x) => x.name === name);
  if (!p) return '';
  const at = atOf(cfg, p, state.vars), how = p.manners[at] || cfg.stages[at].manner || cfg.stages[at].note;
  return `${cfg.stages[at].name}${how ? ` — ${rt(how)}` : ''}`;
}
/** 그 사람이 먼저 톡을 보낼 확률의 배수 */
function firstTimes(schema, state, name) { const cfg = state?.bonds ? bondConfig(schema) : null, p = cfg?.people.find((x) => x.name === name); return p ? cfg.stages[atOf(cfg, p, state.vars)].first : 1; }

/**
 * 무대의 머리 위 아이콘 (v1.68.0) — { icon, people: [{ k(표의 몇째), id, name, head(머리 끝 — 그림의 위에서 %), on(지금 할 이야기가 있다), set(다음 말에 하기로 걸어 뒀다) }] }. 끈 봇이면 null.
 * 켜지지 않은 사람도 돌려준다 — 태블릿에서 선물로 가득 차면 어댑터가 그 자리에서 켠다. 마지막 단계인 사람은 더 부를 일이 없다.
 */
function bondMarks(schema, state) {
  const cfg = state?.bonds ? bondConfig(schema) : null;
  if (!cfg?.mark) return null;
  const vars = state.vars, look = E().makeLookup(schema, vars);
  const people = cfg.people.map((p, k) => ({ k, id: p.id, name: p.name, head: Math.max(0, Math.min(60, p.y - 20.5)), set: vars[ASK_KEY] === p.name, on: state.bonds.go !== p.id && (vars[ASK_KEY] === p.name || canGo(cfg, p, vars, look)), at: atOf(cfg, p, vars) })).filter((x) => x.at < lastOf(cfg));
  return people.length ? { icon: cfg.icon, people } : null;
}

/** 앱에 보일 것 */
function bondView(schema, state) {
  const cfg = bondConfig(schema);
  if (!cfg) return null;
  const vars = state?.vars || {}, look = E().makeLookup(schema, vars), k = dayKey(schema, vars), D = state?.bonds?.day;
  const people = cfg.people.filter((p) => yes(p.when, look)).map((p) => {
    const at = atOf(cfg, p, vars), last = at === lastOf(cfg), v = Math.max(0, Math.min(cfg.top, num(vars[p.value])));
    return { id: p.id, name: p.name, img: p.img, x: p.x, y: p.y, at, stage: cfg.stages[at], next: last ? null : cfg.stages[at + 1], last, v, full: full(cfg, p, vars), can: canGo(cfg, p, vars, look), asked: vars[ASK_KEY] === p.name, today: cfg.perDay && k != null ? { n: D?.k === k ? num(D.n?.[p.id]) : 0, of: cfg.perDay } : null };
  });
  return { cfg, people };
}

// ── 검증 · 변수 쓰임 ─────────────────────────────────────────

function validateBonds(schema, { allIds, varById, declared, err, warn, checkExpr, checkTemplateRefs }) {
  const s = schema.bonds, P = '$.bonds';
  if (s == null) return;
  if (!isObj(s)) { err(P, '관계 단계(bonds)는 객체여야 해요'); return; }
  if (typeof s.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  for (const k of ['label', 'icon']) if (s[k] != null && typeof s[k] !== 'string') err(`${P}.${k}`, '문자열이어야 해요');
  if (s.mark != null && typeof s.mark !== 'boolean') err(`${P}.mark`, 'mark는 true/false — VN 무대의 인물 머리 위 아이콘');
  for (const k of ['top', 'perDay']) if (s[k] != null && !(Number.isInteger(s[k]) && s[k] > 0)) err(`${P}.${k}`, `${k}는 1 이상의 정수예요`);
  if (s.sound != null && typeof s.sound !== 'boolean') err(`${P}.sound`, 'sound는 true/false예요');
  const expr = (x, at) => { if (x == null) return; if (!filled(x)) err(at, '표현식 문자열이어야 해요'); else checkExpr(x, at, allIds, err, { allowRand: false }); };
  const tpl = (x, at, own = false) => { if (x == null) return; if (typeof x !== 'string') err(at, '문자열이어야 해요'); else checkTemplateRefs(own ? x.replace(/\{(name|from|to)\}/g, '') : x, at, allIds, err); };
  expr(s.ready, `${P}.ready`); tpl(s.guide, `${P}.guide`); tpl(s.scene, `${P}.scene`, true);
  if (s.perDay != null && !timeConfig(schema)) warn(`${P}.perDay`, '하루 상한(perDay)은 시간 체계(time)가 켜져 있어야 세요 — 지금은 안 막아요');
  const top = posInt(s.top, TOP), nStage = Array.isArray(s.stages) ? s.stages.length : 0;
  if (!Array.isArray(s.stages)) err(`${P}.stages`, 'stages는 단계의 배열이에요 — [{ name: "낯섦" }, …]');
  else {
    if (s.on === true && nStage < 2) err(`${P}.stages`, '단계는 둘 이상이어야 해요');
    if (nStage > CAPS.STAGES) err(`${P}.stages`, `단계는 ${CAPS.STAGES}개까지예요`);
    s.stages.forEach((x, i) => {
      const at = `${P}.stages[${i}]`;
      if (!isObj(x)) { err(at, '단계는 { name, note, opens, manner } 객체예요'); return; }
      if (!filled(x.name)) err(`${at}.name`, '단계마다 이름(name)이 필요해요');
      for (const k of ['note', 'opens']) if (x[k] != null && typeof x[k] !== 'string') err(`${at}.${k}`, '문자열이어야 해요');
      tpl(x.manner, `${at}.manner`);
      if (x.first != null && !(typeof x.first === 'number' && x.first >= 0)) err(`${at}.first`, 'first는 0 이상의 숫자예요 — 먼저 오는 톡이 몇 배로 느는지');
    });
  }
  if (!Array.isArray(s.people)) { err(`${P}.people`, 'people은 사람의 배열이에요'); return; }
  if (s.on === true && !s.people.length) warn(`${P}.people`, '사람이 하나도 없어요');
  if (s.people.length > CAPS.PEOPLE) err(`${P}.people`, `사람은 ${CAPS.PEOPLE}명까지예요`);
  const allow = new Map((schema.updater?.allow || []).filter(isObj).map((a) => [a.id, a])), ids = new Set(), names = new Set();
  if (s.on === true) for (const n of exposedNames(schema)) if (declared.has(n)) err(P, `'${n}'는 관계 단계가 쓰는 이름이에요 — 변수나 파생의 id를 바꾸세요`);
  s.people.forEach((p, i) => {
    const at = `${P}.people[${i}]`;
    if (!isObj(p)) { err(at, '사람은 { id, name, value, stage } 객체예요'); return; }
    if (!filled(p.id) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(p.id)) err(`${at}.id`, 'id는 영문 · 숫자 · 밑줄이에요 — {bond_<id>}로 읽어요');
    else if (['ask', 'ready'].includes(p.id)) err(`${at}.id`, `'${p.id}'는 시스템이 쓰는 이름이에요`);
    else if (ids.has(p.id)) err(`${at}.id`, `같은 id '${p.id}'가 둘이에요`); else ids.add(p.id);
    if (!filled(p.name)) err(`${at}.name`, '이름(name)이 필요해요'); else if (names.has(p.name)) err(`${at}.name`, `'${p.name}'이 둘이에요 — 이름으로 알아보니 달라야 해요`); else names.add(p.name);
    const v = varById[p.value], g = varById[p.stage];
    if (!v || !['int', 'float'].includes(v.type)) err(`${at}.value`, `value는 숫자 변수여야 해요${p.value ? ` ('${p.value}')` : ''}`);
    else {
      if (v.max != null && v.max < top) err(`${at}.value`, `'${p.value}'의 최대(${v.max})가 채울 값(${top})보다 작아요 — 영영 다음 단계로 못 가요`);
      if (v.min == null || v.min < 0) warn(`${at}.value`, `'${p.value}'에 min: 0을 적어 두세요 — 값은 그 단계 안에서만 줄어요`);
    }
    if (!g || g.type !== 'int') err(`${at}.stage`, `stage는 정수 변수여야 해요${p.stage ? ` ('${p.stage}')` : ''} — 0이 첫 단계예요`);
    else {
      if (nStage > 1 && g.max != null && g.max < nStage - 1) err(`${at}.stage`, `'${p.stage}'의 최대(${g.max})가 마지막 단계(${nStage - 1})보다 작아요`);
      if (allow.has(p.stage)) warn(`${at}.stage`, `'${p.stage}'는 updater.allow에서 빼세요 — 단계는 장면을 거쳐 시스템이 올려요`);
    }
    if (p.value && p.value === p.stage) err(at, 'value와 stage는 다른 변수여야 해요');
    expr(p.when, `${at}.when`); expr(p.ready, `${at}.ready`);
    if (p.img != null && typeof p.img !== 'string') err(`${at}.img`, '그림은 카드에 넣은 이름이에요');
    for (const k of ['x', 'y']) if (p[k] != null && !(typeof p[k] === 'number' && p[k] >= 0 && p[k] <= 100)) err(`${at}.${k}`, `${k}는 0~100 — 두 눈 사이의 자리예요`);
    for (const [k, n, own] of [['manners', nStage, false], ['scenes', nStage - 1, true]]) {
      if (p[k] == null) continue;
      if (!Array.isArray(p[k])) { err(`${at}.${k}`, `${k}는 글의 배열이에요`); continue; }
      if (nStage > 1 && p[k].length > n) warn(`${at}.${k}`, `${k}는 ${n}개까지 읽어요 — ${k === 'scenes' ? '다음 단계로 가는 장면이라 단계보다 하나 적어요' : '단계마다 하나예요'}`);
      p[k].forEach((x, j) => tpl(x, `${at}.${k}[${j}]`, own));
    }
  });
  if (s.on === true && schema.party?.nav === 'apps' && Array.isArray(schema.party.tabs) && !schema.party.tabs.some((t) => t?.panel === 'bonds')) warn(P, "태블릿에 관계 앱이 없어요 — party.tabs에 { id, label, icon, panel: 'bonds' }를 두면 거기로 들어가요. 없으면 단추가 따로 서요");
}

/** 식 · 글 · 변수를 쓰는 자리를 차례로 부른다 — 편집기의 변수 쓰임 · 삭제 막기 */
function bondRefs(S, { ex, tpl, set }) {
  if (!isObj(S)) return;
  const list = (l, at) => { for (const x of Array.isArray(l) ? l : []) if (typeof x === 'string') tpl(x.replace(/\{(name|from|to)\}/g, ''), at); };
  ex(S.ready, '장면을 할 수 있는 때'); tpl(S.guide, '머리말'); list([S.scene], '장면');
  for (const g of Array.isArray(S.stages) ? S.stages : []) if (isObj(g)) tpl(g.manner, g.name || '단계');
  for (const p of Array.isArray(S.people) ? S.people : []) if (isObj(p)) { const at = p.name || p.id || '사람'; set(p.value, at); set(p.stage, at); ex(p.when, at); ex(p.ready, at); list(p.manners, at); list(p.scenes, at); }
}

module.exports = { ASK_KEY, READY_KEY, TOP, CAPS, GUIDE, SCENE, bondConfig, ensureBonds, exposedNames, lookName, room, noteGain, askBond, beginScene, endScene, cardOf, tieLines, tieOf, firstTimes, bondMarks, bondView, validateBonds, bondRefs };
