// 스키마를 실제로 N턴 굴려 "문법은 맞지만 게임이 안 되는" 문제를 찾는다.
// 검증기(validate)는 형태만 본다. 여기서 보는 건 도달 가능성·균형·죽은 콘텐츠다.
//
// 순수 함수라 DOM이 필요 없다 — 편집기·테스트·플레이그라운드 어디서든 같은 결과가 나온다.

// 보조 갈림길 태그 전부 — 한 벌(객체)·여러 벌(배열, v1.13.0) 공용
const liveTags = (schema) => (Array.isArray(schema.liveChoices) ? schema.liveChoices : [schema.liveChoices]).flatMap((L) => L?.tags || []);
const engine = require('./engine');
const { validateSchema } = require('./validate');
const { seededRng } = require('./rng');
const { timeConfig, MIN_PER_DAY, EPOCH_KEY, SKIP_DAY, SKIP_MIN, TURN_MIN_KEY } = require('./time');
const { scenarioConfig } = require('./scenario');
const { secretsConfig, secKey } = require('./secret'); // 비밀 (v1.10.0) — 영영 안 열리는 단계 진단
const { evaluate, truthy, referencedVars, parse, evalAst } = require('./expr');
const choiceMod = require('./choice'); // 놀이 판 갈림길 고르기 — 타임아웃이 고를 자리(fallbackIndex)를 빼고 고른다 (v1.13.1)

const ID_TOKEN = /[a-zA-Z_][a-zA-Z0-9_]*/g;
// 수치 문턱은 AST로 읽는다 (v1.14.16, 아래 bottleneck) — 전엔 `id op 숫자` 정규식이라 중첩 or·not·좌변 산술·우변 식·==를 못 봤다.

/** 검증 오류 경로 → 그 문제를 고칠 탭 */
function tabOfPath(path) {
  const p = String(path || '');
  if (/^\$\.(vars|derived)\b/.test(p)) return 'vars';
  if (/^\$\.(rules|directives)\b/.test(p)) return 'rules';
  if (/^\$\.actions\b/.test(p)) return 'actions';
  if (/^\$\.(statusUI|promptState)\b/.test(p)) return 'status';
  if (/^\$\.setup\.presets\b/.test(p)) return 'presets';
  return null;
}

/** 붕괴 판정에 쓸 변수 고르기 — 스키마가 패배 조건을 선언하지 않으므로 관례로 찾는다 */
// 낱말 단위로 본다 (v1.59.0) — discovered(알아냈다) · recovered(나았다)의 over를 패배로 읽어 "이길 방법이 없습니다"라고 했다
const LOSE_WORD = /^(?:lost|lose|collapsed?|dead|died|over|failed|fail|failure|ruin|ruined|defeat|defeated|gameover)$/;
function pickLoseVar(schema) {
  const words = (id) => String(id).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split('_');
  const b = schema.vars.find((v) => v.type === 'bool' && words(v.id).some((w) => LOSE_WORD.test(w)));
  return b ? b.id : null;
}

/** 톡의 첫 답장(people{}.onTalk)이 바꾸는 값 */
const talkVars = (schema) => Object.values(schema.messenger?.people || {}).flatMap((p) => (Array.isArray(p?.onTalk) ? p.onTalk : []).map((f) => f?.set)).filter(Boolean);
/** 방송의 후원이 바꾸는 값 — 시청자 후원의 효과 · 내가 낸 후원이 쌓이는 곳과 그 효과 */
const castVars = (schema) => { const S = require('./stream').streamConfig(schema), g = S?.send?.give; return [...(S?.gift?.effects || []), ...(g?.effects || [])].map((f) => f?.set).concat(g?.into).filter(Boolean); };
const BY_HAND = ['톡', '방송', '방송에 낸 돈', '지도', '관계'];   // 유저가 눌러야 움직인다 — 시뮬은 못 누른다

/** 그 변수를 바꾸는 주체들 (onTurn/이벤트/랜덤/액션/AI/최초설정) */
function writerMap(schema) {
  const w = {};
  const add = (id, who) => { if (id) (w[id] = w[id] || new Set()).add(who); };
  // 효과 한 줄의 쓰기 대상 — set/list + 추첨(into·leader, v1.18.0)
  const effTargets = (f) => (f && typeof f === 'object' ? [f.set ?? f.list, ...require('./sample').effectTargets(f)].filter(Boolean) : []);
  // expire만 있는 정리 규칙은 쓰기 자리가 아니다 (v1.14.11 — 빼기만 하고 keepOverdue면 아무것도 안 바꾼다)
  for (const r of (schema.rules?.onTurn || [])) { if (r && r.list && r.add == null && r.remove == null) continue; for (const _w of effTargets(r)) add(_w, 'onTurn'); }
  for (const e of (schema.rules?.events || [])) for (const f of (e.effects || [])) for (const _w of effTargets(f)) add(_w, '이벤트');
  for (const e of (schema.rules?.randomEvents?.table || [])) for (const f of (e.effects || [])) for (const _w of effTargets(f)) add(_w, '랜덤');
  for (const a of (schema.actions || [])) for (const f of [...(a.effects || []), ...(Array.isArray(a.detours) ? a.detours : []).flatMap((d) => d?.effects || [])]) for (const _w of effTargets(f)) add(_w, '액션');
  for (const c of (schema.checks || [])) for (const g of (c.grades || [])) for (const f of (g.effects || [])) for (const _w of effTargets(f)) add(_w, '판정');
  for (const e of [...(schema.rules?.events || []), ...(schema.rules?.randomEvents?.table || [])])
    for (const c of (e.choices || [])) for (const f of (c.effects || [])) for (const _w of effTargets(f)) add(_w, '선택');
  // 보조 갈림길(v1.8.0) — 태그의 효과가 곧 선택지의 효과다
  // 보조 갈림길은 보조 AI가 항목을 써야만 걸린다 — 시뮬 밖 (v1.14.11, 전엔 '선택'으로 섞여 '안 움직임' 오탐)
  for (const t of liveTags(schema)) for (const f of (t?.effects || [])) for (const _w of effTargets(f)) add(_w, '보조선택');
  for (const a of (schema.updater?.allow || [])) add(a.id, 'AI');
  // 채팅 명령(v.cmd) — 유저가 /수위 0 처럼 직접 바꾼다. 시뮬은 못 움직이지만 "바꾸는 곳이 없다"는 거짓이다
  // (v1.13.1 — 베리디아 nsfw_on이 🔴 고정 변수로 오탐. 편성표·달력과 같은 이유로 쓰기 경로에 넣는다)
  for (const v of (schema.vars || [])) if (v && v.cmd) add(v.id, '명령');
  // 최초설정 범위 (v1.14.11): 목록이 없으면 엔진은 **모든 변수**를 허용한다 (engine setupPhase)
  if (schema.setup?.ai?.enabled && !Array.isArray(schema.setup.ai.vars)) for (const v of (schema.vars || [])) add(v.id, '최초설정');
  for (const id of (schema.setup?.ai?.vars || [])) add(id, '최초설정');
  for (const p of (schema.setup?.presets || [])) for (const id of Object.keys(p.set || {})) add(id, '새 시작');
  // 편성표(v0.55) — 슬롯 변수는 유저가 팝업에서 바꾼다. 시뮬은 못 움직이지만
  // "바꾸는 곳이 없다"는 말은 거짓이므로 고정 변수·안 움직임 오탐에서 뺀다.
  // (v0.56부터 탭 구조 — 평면 목록은 party 모듈이 한 곳에서 정의한다)
  for (const s of require('./party').allSlots(schema)) add(s.var, '편성');
  // 달력(v0.61) — 일정 목록은 유저가 팝업에서 등록한다. 시뮬은 못 움직이지만 죽은 변수가 아니다
  if (schema.calendar?.list) add(schema.calendar.list, '달력');
  // 주간 일정(v1.28.0) — 요일 칸은 유저가 📅 패널에서 고른다 (v1.29.1, 전엔 여섯 칸이 🔴 고정 변수로)
  const sched = require('./schedule').scheduleConfig(schema);
  for (const id of [...Object.values(sched?.days || {}), ...(sched?.crew || []).flatMap((m) => [m.job, m.rest])]) if (id) add(id, '일정');
  // 시나리오(v0.92) — 막 전환의 onEnter도 어엿한 쓰기 경로다. 빠지면 전환 효과만 받는
  // 변수가 "고정 변수"로 오탐된다
  for (const a of (scenarioConfig(schema)?.acts || []))
    for (const f of (a.onEnter || [])) for (const _w of effTargets(f)) add(_w, '시나리오');
  // 업그레이드(v0.58) — 항목 레벨과 포인트 소비도 팝업 몫이다
  for (const t of require('./party').partyTabs(schema)) {
    for (const it of t.items) { add(it.var, '편성'); if (t.points) add(t.points, '편성'); add(it.tally, '편성'); }
  }
  // 톡의 첫 답장 · 방송 후원 (v1.58.1) — 유저가 말을 걸고 후원해야 움직인다. 빠져 있어 '고정 변수'라고 했다
  for (const id of talkVars(schema)) add(id, '톡');
  for (const id of castVars(schema)) add(id, '방송');
  add(require('./stream').streamConfig(schema)?.send?.give?.var, '방송에 낸 돈');
  for (const p of require('./bond').bondConfig(schema)?.people || []) { add(p.stage, '관계'); add(p.value, '관계'); }   // 둘만의 장면이 단계를 올리고 값을 비운다 (v1.67.0)
  if (schema.map?.addPlace === true) add(schema.map.listVar, '지도');   // 플레이어가 장소를 적는 목록 (v1.59.0)
  // 의뢰판(v1.7.9) — [수락]이 목록에 줄을 넣고, 수락·취소 효과(accept/cancel)가 값을 움직인다. 패널 버튼이라 시뮬은 못 누른다
  // (v1.13.2 — 베리디아 청원함의 pet_n이 "바꾸는 곳: onTurn"만 보여 🟡 안 움직임으로)
  const qb = schema.questBoard;
  if (qb && typeof qb === 'object' && !Array.isArray(qb)) {
    if (qb.listVar) add(qb.listVar, '의뢰판');
    for (const f of [...(Array.isArray(qb.accept) ? qb.accept : []), ...(Array.isArray(qb.cancel) ? qb.cancel : [])]) add(f?.set, '의뢰판');
  }
  // 지도 발자취(v1.23.0) — 정산이 위치 변수를 보고 들른 곳 이름을 적는다
  if (schema.map && typeof schema.map === 'object' && schema.map.seenVar) add(schema.map.seenVar, '지도');
  // 무대 뒤 단계 효과·전투 결착 효과·상점 거래 (v1.14.11 — 빠져 있어 '고정 변수' 오탐)
  for (const f of (require('./front').frontsConfig(schema) || [])) for (const st of (f.stages || [])) for (const e of (st.effects || [])) for (const _w of effTargets(e)) add(_w, '무대 뒤');
  for (const c of (schema.checks || [])) for (const e of (c.fight?.win?.effects || [])) for (const _w of effTargets(e)) add(_w, '판정');
  for (const sh of require('./shop').shopConfigs(schema)) {
    add(sh.currency, '상점'); add(sh.buyTo, '상점'); add(sh.sellFrom, '상점');
    for (const ex of (Array.isArray(sh.exchange) ? sh.exchange : [])) add(ex?.var, '상점');
  }
  return w;
}

/**
 * 보조 AI(updater.allow)가 이 값을 **그 방향으로** 밀 수 있는가.
 *
 * 시뮬레이션에는 보조 AI가 없다. 그래서 AI가 움직이는 값에 걸린 문턱은 시작값 근처에서 멈춘
 * 채로 관측되고, 진단은 그걸 "죽은 이벤트, 문턱을 내리세요"라고 신고한다 — 그대로 따르면
 * 실제 플레이에서 관계가 폭주한다.
 *
 * 셋을 같이 본다.
 *   **방향** — `maxGain: 0`(시설 게이지는 깎이기만)처럼 한쪽만 열린 값이 흔하다.
 *              깎이기만 하는 값의 `>= 45`는 AI도 못 만든다.
 *   **범위** — 선언한 상·하한 밖의 문턱(상한 100인 값의 `> 100`)은 누가 밀어도 안 닿는다.
 *   **사거리** — 한 턴에 미는 한도가 선언돼 있으면 판 길이만큼 곱해 본다. `coal >= 99999`는
 *              maxDelta 60으로 25턴을 다 써도 1500이라, AI가 있어도 영영 못 가는 진짜 죽은 조건이다.
 */
function inRange(schema, id, op, need) {
  const x = schema.vars.find((v) => v.id === id);
  if (!x) return true;
  if (op === '>=') return x.max == null || need <= x.max;
  if (op === '>') return x.max == null || need < x.max;
  if (op === '<=') return x.min == null || need >= x.min;
  if (op === '<') return x.min == null || need > x.min;
  return true;
}

function aiGated(schema, b, turns, ctx = null) {
  if (!b) return false;
  const allow = schema.updater?.allow || [];
  // 좌변이 식이면(gold + silver >= 100) 그 안의 변수 하나라도 AI 몫이면 AI가 미는 값이다 (v1.14.16, b.ids)
  const ids = Array.isArray(b.ids) && b.ids.length ? b.ids : [b.id];
  const a = allow.find((x) => ids.includes(x.id));
  if (!a) {
    // 파생 투과 (v1.14.11) — 문턱 변수가 AI 변수들의 파생(rel_top = max(rel_n, …))이면 AI가 움직이는 것이다
    for (const id of ids) {
      const d = (schema.derived || []).find((x) => x.id === id);
      if (!d) continue;
      let refs = [];
      try { refs = referencedVars(d.expr).filter((vid) => schema.vars.some((v) => v.id === vid)); } catch { refs = []; }
      if (refs.length && refs.every((vid) => allow.some((x) => x.id === vid))) return true;
    }
    return false;
  }
  // 게이트 (v1.14.11) — 액션 잠금은 그 액션이 한 번이라도 쓸 수 있어야, 조건 잠금은 조건이 한 번이라도 참이어야 AI가 움직인다.
  // 전엔 allow에 있기만 하면 면책해 잠긴 변수 뒤의 죽은 콘텐츠가 숨었다
  if (ctx) {
    if (a.whenArmed && ![].concat(a.whenArmed).some((id) => ctx.everAvail[id])) return false;
    if (typeof a.when === 'string' && a.when.trim()
        && !ctx.states.some((vars) => { try { return truthy(evaluate(a.when, engine.makeLookup(schema, vars), null)); } catch { return false; } })) return false;
  }
  const up = b.op === '>=' || b.op === '>';
  const cap = (up ? a.maxGain : a.maxLoss) ?? a.maxDelta;
  if (cap === 0) return false;
  if (!inRange(schema, a.id, b.op, b.need)) return false;
  if (typeof cap === 'number' && isFinite(cap) && Math.abs(b.need - b.got) > Math.abs(cap) * turns) return false;
  return true;
}

/**
 * `when`이 이 변수 **하나 때문에** 막혀 있는가 — 그 값만 뒤집으면 참이 되는가.
 *
 * 이름이 조건에 나오는지만 보면 `not flag`(막지 않음)와 `flag`(막음)를 구분하지 못한다.
 * 래치 짝에서는 위기 쪽이 `not 경보`, 회복 쪽이 `경보`라 같은 이름을 정반대로 쓰므로,
 * 문자열로 판단하면 위기 이벤트까지 "경보에 막혔다"고 오인한다. 그래서 실제로 굴려서 본다.
 */
function blockedBy(when, states, schema, v) {
  if (!when) return false;
  for (const vars of states) {
    let look;
    try { look = engine.makeLookup(schema, vars); } catch (e) { continue; }
    let cur;
    try { cur = look(v.id); } catch (e) { continue; }
    let other;
    if (typeof cur === 'boolean') other = !cur;
    else if (v.type === 'enum') other = (v.enum || []).find((x) => x !== cur);
    else continue;
    if (other === undefined || other === cur) continue;
    try {
      if (truthy(evaluate(when, look, null))) continue;                    // 이미 참이면 막힌 게 아니다
      if (truthy(evaluate(when, (n) => (n === v.id ? other : look(n)), null))) return true;
    } catch (e) { continue; }
  }
  return false;
}

// ── 수치 병목 (v1.14.16 — AST) ──────────────────────────────
// 조건식을 파서로 읽어 부정 정규형(not을 안으로)으로 편 뒤, and는 '가장 안 닿은 항', or는 '가장 가까운 갈래'로 접는다.
// 전엔 `id op 숫자` 정규식과 깊이 0의 ` or ` 쪼개기라 (a >= 60 or b >= 60) and c >= 10 같은 중첩, not (hp < 10), gold + silver >= 100,
// gold >= cost * 2, dom == 1을 못 읽거나 틀리게 읽었다(점검 영역 9 보류). 좌변이 변수 하나·우변이 숫자면 관측 범위(obs)로 빠르게, 그 밖의
// 비교는 표본 상태(ctx.states)에서 양변을 평가해 가장 가까웠던 순간을 쓴다. 문자열 비교(enum)는 여기 몫이 아니다(gatedBySetting).
const CMP_OPS = new Set(['<', '<=', '>', '>=', '==', '!=']);
const FLIP_OP = { '<': '>=', '<=': '>', '>': '<=', '>=': '<', '==': '!=', '!=': '==' };
const REACHED = Symbol('reached');
function astText(n) {
  const wrap = (x) => (x.t === 'bin' || x.t === 'ternary' ? `(${astText(x)})` : astText(x));
  switch (n?.t) {
    case 'num': return String(n.v);
    case 'str': return JSON.stringify(n.v);
    case 'var': return n.name;
    case 'un': return n.op === 'not' ? `not ${wrap(n.e)}` : `-${wrap(n.e)}`;
    case 'call': return `${n.fn}(${n.args.map(astText).join(', ')})`;
    case 'ternary': return `${wrap(n.c)} ? ${wrap(n.a)} : ${wrap(n.b)}`;
    case 'bin': return `${wrap(n.l)} ${n.op} ${wrap(n.r)}`;
  }
  return '?';
}
function astVars(n, out = new Set()) {
  if (!n) return out;
  if (n.t === 'var') out.add(n.name);
  if (n.t === 'bin') { astVars(n.l, out); astVars(n.r, out); }
  if (n.t === 'un') astVars(n.e, out);
  if (n.t === 'ternary') { astVars(n.c, out); astVars(n.a, out); astVars(n.b, out); }
  if (n.t === 'call') n.args.forEach((a) => astVars(a, out));
  return out;
}
/** 부정 정규형 — { kind: 'and'|'or', items } | { kind: 'cmp', op, l, r } | { kind: 'other' } */
function normalizeCond(n, neg = false) {
  if (n.t === 'bin' && (n.op === 'and' || n.op === 'or')) {
    const kind = (n.op === 'and') !== neg ? 'and' : 'or';     // not (a and b) = (not a) or (not b)
    const items = [normalizeCond(n.l, neg), normalizeCond(n.r, neg)].flatMap((it) => (it.kind === kind ? it.items : [it]));
    return { kind, items };
  }
  if (n.t === 'un' && n.op === 'not') return normalizeCond(n.e, !neg);
  if (n.t === 'bin' && CMP_OPS.has(n.op)) return { kind: 'cmp', op: neg ? FLIP_OP[n.op] : n.op, l: n.l, r: n.r };
  return { kind: 'other' };                                    // bool 플래그·함수 결과 — 설정 게이트(gatedBySetting) 몫
}
const cmpOk = (op, l, r) => (op === '>=' ? l >= r : op === '>' ? l > r : op === '<=' ? l <= r : op === '<' ? l < r : op === '==' ? l === r : l !== r);
const pctOf = (op, got, need) => ((op === '>=' || op === '>') ? (need === 0 ? 0 : Math.max(0, Math.round((got / need) * 100))) : null);
/** 비교 잎 하나 — REACHED(닿은 적 있음) | null(정보 없음) | { id, ids, op, need, got, pct } */
function cmpLeaf(leaf, obs, ctx) {
  const { op, l, r } = leaf;
  if (op === '!=') return null;                                // 거의 늘 닿는다 — 병목으로 셀 정보가 없다
  const id = l.t === 'var' ? l.name : astText(l);
  const ids = [...astVars(l)];
  if (l.t === 'var' && r.t === 'num' && op !== '==') {         // 빠른 길 — 관측 범위
    const o = obs?.[l.name];
    if (!o || !isFinite(o.max)) return null;
    const need = r.v;
    const got = (op === '>=' || op === '>') ? o.max : o.min;
    return cmpOk(op, got, need) ? REACHED : { id, ids, op, need, got, pct: pctOf(op, got, need) };
  }
  if (!ctx || !ctx.schema || !Array.isArray(ctx.states) || !ctx.states.length) return null;
  let best = null;
  for (const vars of ctx.states) {
    let look; try { look = engine.makeLookup(ctx.schema, vars); } catch { continue; }
    let lv, rv; try { lv = evalAst(l, { lookup: look, rng: null }); rv = evalAst(r, { lookup: look, rng: null }); } catch { continue; }
    if (typeof lv !== 'number' || typeof rv !== 'number' || !isFinite(lv) || !isFinite(rv)) continue; // 문자열 비교는 설정 게이트 몫
    if (cmpOk(op, lv, rv)) return REACHED;
    const gap = (op === '>=' || op === '>') ? rv - lv : (op === '<=' || op === '<') ? lv - rv : Math.abs(lv - rv);
    if (!best || gap < best.gap) best = { gap, got: lv, need: rv };
  }
  if (!best) return null;
  return { id, ids, op, need: best.need, got: best.got, pct: pctOf(op, best.got, best.need) };
}
function foldCond(t, obs, ctx) {
  if (t.kind === 'cmp') return cmpLeaf(t, obs, ctx);
  if (t.kind === 'other') return null;
  if (t.kind === 'and') {
    let worst = null;
    for (const it of t.items) {
      const r = foldCond(it, obs, ctx);
      if (!r || r === REACHED) continue;
      if (!worst || (r.pct != null && worst.pct != null && r.pct < worst.pct) || (worst.pct == null && r.pct != null)) worst = r;
    }
    return worst;                                              // null = 안 닿은 수치 항이 없다(닿았거나 정보 없음)
  }
  let best = null;                                             // or — 갈래 하나가 닿았거나 정보가 없으면 병목이 아니다
  for (const it of t.items) {
    const r = foldCond(it, obs, ctx);
    if (!r || r === REACHED) return null;
    if (!best || (r.pct != null && (best.pct == null || r.pct > best.pct))) best = r;
  }
  if (best) best = { ...best, ofBranches: t.items.length };
  return best;
}
/**
 * 조건이 왜 안 걸렸는지 수치로 설명한다. `wealth >= 2000`인데 관측 최고가 1833이면 "92%까지만 도달".
 * and로 묶인 항은 전부 만족해야 하므로 **가장 안 닿은 항**이 병목, or로 갈린 갈래는 하나만 되면 되므로 **가장 가까운 갈래**가 병목
 * (8인 봇의 `a >= 60 or b >= 60 or …`에서 제일 먼 사람을 짚던 실측 사고, v0.45). 반환: null(병목 아님) | { id, ids, op, need, got, pct, ofBranches? }
 * @param ctx { schema, states } — 좌변 산술·우변 식·==를 표본 상태로 재려면 필요. 없으면 변수-숫자 비교만 본다.
 */
function bottleneck(when, obs, ctx = null) {
  if (!when || typeof when !== 'string' || !when.trim()) return null;
  let ast; try { ast = parse(when); } catch { return null; }
  const r = foldCond(normalizeCond(ast), obs || {}, ctx);
  return r && r !== REACHED ? r : null;
}

/**
 * 수치 조건이 **둘 이상** 있고 그 전부가 한 번씩은 만족된 적이 있는가.
 * 참이면 못 여는 이유가 문턱이 아니라 **타이밍**이다 — 자금이 찼을 땐 이름값이 모자라고
 * 이름값이 찼을 땐 자금을 다 쓴, 같은 시점에 안 겹치는 흐름. 하나뿐이면 그냥 못 닿은 것이다.
 */
function numericTermsAllReached(when, obs, ctx = null) {
  if (!when || typeof when !== 'string' || !when.trim()) return false;
  let ast; try { ast = parse(when); } catch { return false; }
  const leaves = [];
  (function walk(t) { if (t.kind === 'cmp') leaves.push(t); else if (t.items) t.items.forEach(walk); })(normalizeCond(ast));
  let n = 0;
  for (const leaf of leaves) {
    const r = cmpLeaf(leaf, obs || {}, ctx);
    if (r == null) continue;
    if (r !== REACHED) return false;
    n++;
  }
  return n >= 2;
}

/** 이 조건이 "한 번도 안 바뀐 enum/설정값"에 갇혀 있는가 (죽은 게 아니라 다른 설정에서만 뜨는 것) */
/**
 * @param selfSets 이 이벤트가 스스로 세우는 값들. 반드시 빼야 한다 —
 *   규격서가 가르치는 '임계 돌파' 패턴(`when: "... and not collapsed"` + `effects: collapsed = 1`)에서,
 *   이벤트가 안 뜨면 그 플래그도 안 움직인다. 그걸 근거로 "이 플래그 때문에 안 뜬다"고 하면
 *   원인과 결과가 뒤집힌 채 순환한다. 그 플래그는 false로 시작하므로 막고 있는 게 아니다.
 */
function gatedBySetting(when, schema, writers, moved, selfSets = null, states = null, skip = null) {
  if (!when) return null;
  for (const v of schema.vars) {
    if (v.type !== 'enum' && v.type !== 'bool') continue;
    if (moved.has(v.id)) continue;                       // 실제로 값이 변했다면 게이트가 아니다
    if (skip && skip.has(v.id)) continue;                // 안 뜬 이벤트 뒤의 값 — 설정이 아니라 연쇄 (v1.13.4)
    if (selfSets && selfSets.has(v.id)) continue;        // 자기가 세우는 플래그는 자기를 막지 못한다
    if (!new RegExp(`\\b${v.id}\\b`).test(when)) continue;
    // 극성 — 이름이 조건에 있다고 다 게이트가 아니다. `not unit_over`처럼 **시작값이 이미
    // 조건을 만족시키는** 항은 이 변수가 막는 게 아니라 다른 항이 막는 것이다. 값을 뒤집어
    // 조건이 참이 되는지 관측 상태로 재 본다 (실측: 비너스 정점 이벤트가 활동 중단을 뒤집어
    // 쓴 채로 "바꿀 수단이 없다"고 신고됐다 — 진짜 원인은 순위 쪽 항이었다).
    if (states && !blockedBy(when, states, schema, v)) continue;
    const who = writers[v.id] || new Set();
    const byPlayer = [...who].some((s) => s === '액션' || s === '새 시작' || s === '최초설정' || BY_HAND.includes(s));
    // 보조 AI가 세우는 값이면 "바꿀 수단이 없다"는 말은 사실이 아니다 — 시뮬에 AI가 없을 뿐이다.
    return { id: v.id, label: v.label ?? v.id, init: v.init, byPlayer, byAI: who.has('AI') };
  }
  return null;
}

/**
 * @param schema 검증을 통과한 스키마
 * @param opts { turns=60, runs=6, actionImpact=true }
 * @returns { ran, findings:[{sev,tag,text}], stats }
 */
function diagnose(schema, opts = {}) {
  const turns = Math.max(5, opts.turns ?? 60);
  const runs = Math.max(1, opts.runs ?? 6);
  const findings = [];
  // tab: 이 문제를 고칠 탭. 진단 결과를 그 탭의 AI 수정 요청에 그대로 실어 보내는 데 쓴다.
  const add = (sev, tag, text, tab = null) => findings.push({ sev, tag, text, tab });
  const stats = { turns, runs };

  // ── 0. 형태 검증부터 ──
  const v = validateSchema(schema);
  for (const e of v.errors) add('high', '검증', `${e.path} — ${e.msg}`, tabOfPath(e.path));
  for (const w of v.warnings) add('mid', '검증', `${w.path} — ${w.msg}`, tabOfPath(w.path));
  if (!v.ok) return { ran: false, findings, stats };

  // 에셋만 쓰는 봇 — 굴릴 상태가 없다. 여기서 멈추지 않으면 "패배 변수를 못 찾았다",
  // "시작 프리셋이 없다" 같은, 이 봇에는 있을 수도 없는 것들을 나무라게 된다
  // (v0.52 원칙 — 도구가 좋은 설계를 벌주면 아무도 그 설계를 안 쓴다).
  if (!schema.vars.length) return { ran: false, findings, stats };

  const ACT = schema.actions || [];
  const EV = schema.rules?.events || [];
  const RND = schema.rules?.randomEvents?.table || [];
  const allEv = [...EV, ...RND];
  const writers = writerMap(schema);
  // 편성 게이트 (v0.56) — 조건이 편성 슬롯 변수를 보는 액션("기함을 정해야 출격")은
  // 편성이 유저 팝업 몫이라 시뮬에서는 영영 안 열린다. 그걸 "못 쓰는 액션"으로 신고하거나,
  // 그 액션 뒤에 있는 소비 경로를 못 보고 "단조 자원"이라 하면 정상 설계에 경고를 내는 것이다
  // (v0.52 원칙 — 그런 도구는 아무도 안 쓴다).
  const partySlotIds = new Set(require('./party').allSlots(schema).map((s) => s.var));
  // 'deployed'(편성 가상 목록, v0.59)를 보는 조건도 같은 이유로 시뮬에서는 늘 미편성이다
  // 팝업으로만 움직이는 값 (v0.83.3) — 업그레이드 항목이 **유일한** 출처인 변수와 편성 슬롯.
  // ⚠ '유일한'이 핵심이다. 포인트 변수(자금 등)는 items의 비용으로도 빠지지만 액션·이벤트가
  //   숱하게 움직이므로 여기 넣으면 `funds >= N` 조건이 전부 "편성 담당"으로 둔갑해
  //   진짜 결함이 조용해진다. 다른 데서 한 번이라도 움직이면 팝업 전용이 아니다.
  const varIds = new Set((schema.vars || []).map((x) => x.id));
  const derivedIds = new Set((schema.derived || []).map((x) => x.id));
  const partyOnly = new Set(partySlotIds);
  for (const t of require('./party').partyTabs(schema)) {
    for (const it of t.items) {
      // '새 시작'(프리셋·최초설정)은 시작값을 정할 뿐 판이 도는 동안 올려 주는 경로가 아니다 —
      // 시뮬은 여전히 팝업 없이는 이 값을 못 올린다. 런타임에 움직이는 출처만 따진다.
      const w = writers[it.var];
      if (!w || [...w].every((x) => x === '편성' || x === '새 시작')) partyOnly.add(it.var);
    }
  }
  // 파생을 타고 넘어간다 — 레슨으로만 오르는 능력치의 합(u_pow 같은)에 문턱을 걸면
  // 이름이 달라졌을 뿐 여전히 팝업 뒤다. 항이 **전부** 팝업 전용일 때만 물려받는다.
  for (let pass = 0; pass < 4; pass++) {
    for (const d of schema.derived || []) {
      if (partyOnly.has(d.id)) continue;
      const refs = String(d.expr ?? '').match(ID_TOKEN) || [];
      const vars = refs.filter((n) => varIds.has(n) || derivedIds.has(n));
      if (vars.length && vars.every((n) => partyOnly.has(n))) partyOnly.add(d.id);
    }
  }
  // 'deployed'(편성 가상 목록, v0.59)를 보는 조건도 같은 이유로 시뮬에서는 늘 미편성이다
  const partyGated = (a) => !!a.when && (String(a.when).match(ID_TOKEN) || []).some((n) =>
    partyOnly.has(n) || (schema.party != null && n === 'deployed'));
  const partyGatedWriters = new Set(); // 편성 게이트 액션·이벤트가 움직이는 변수 — 단조·눌어붙음 측정 불가
  for (const a of [...ACT, ...allEv]) if (partyGated(a)) for (const f of (a.effects || [])) partyGatedWriters.add(f.set ?? f.list);
  // 업그레이드(v0.58) — 포인트 소비·레벨 상승이 팝업 클릭 뒤에 있어 같은 이유로 잴 수 없다
  for (const t of require('./party').partyTabs(schema)) {
    for (const it of t.items) { partyGatedWriters.add(it.var); if (t.points) partyGatedWriters.add(t.points); if (it.tally) partyGatedWriters.add(it.tally); }
  }
  for (const [id, who] of Object.entries(writers)) if (BY_HAND.some((k) => who.has(k))) partyGatedWriters.add(id);   // 톡 · 후원도 같은 까닭 (v1.58.1)
  // 편성 전용 쓰기 (v0.84) — in-play 쓰기 자리가 **전부** 편성 게이트 뒤인 변수는 '안 움직임'도
  // 잴 수 없다 (시뮬은 편성을 못 한다). partyGatedWriters(어느 한 자리라도 편성 뒤)와 달리
  // 편성 밖 자리가 하나라도 있으면 빠진다 — 그 자리가 안 걸린 건 진짜 결함일 수 있어서다.
  // 판정 등급 효과는 그 판정을 여는 액션의 문을 물려받는다
  // (실측: 비너스 배틀 — stand ≥ 1 게이트 액션의 판정만이 v_rank를 쓰는데 '안 움직임' mid가 떴다).
  const partyOnlyWriters = (() => {
    const partySites = new Set(), openSites = new Set();
    const ckOpen = new Map();  // checkId → 편성 밖에서도 굴릴 수 있는가
    for (const a of ACT) {
      const open = !partyGated(a);
      if (a.check) ckOpen.set(a.check, (ckOpen.get(a.check) || false) || open);
      for (const f of (a.effects || [])) (open ? openSites : partySites).add(f.set ?? f.list);
    }
    for (const e of allEv) {
      const open = !partyGated(e);
      for (const f of (e.effects || [])) (open ? openSites : partySites).add(f.set ?? f.list);
      for (const c of (e.choices || [])) for (const f of (c.effects || [])) (open ? openSites : partySites).add(f.set ?? f.list);
    }
    for (const t of liveTags(schema)) for (const f of (t?.effects || [])) openSites.add(f.set ?? f.list); // 보조 갈림길(v1.8.0)은 편성표 게이트 밖
    for (const c of (schema.checks || [])) {
      const open = ckOpen.has(c.id) ? ckOpen.get(c.id) : true; // 아무 액션도 안 여는 판정은 열림으로 친다(보수적)
      for (const g of (c.grades || [])) for (const f of (g.effects || [])) (open ? openSites : partySites).add(f.set ?? f.list);
    }
    for (const r of (schema.rules?.onTurn || [])) { if (r.set) openSites.add(r.set); if (r.list) openSites.add(r.list); }
    return new Set([...partySites].filter((id) => !openSites.has(id)));
  })();

  // ── 편성표 정적 검사 (v0.60) — 팝업 경제의 죽은 경로 ─────────
  // 편성·찍기는 유저 클릭 뒤에 있어 시뮬 관측이 안 된다. 그래서 "측정 불가"로 빼는 게
  // v0.52 원칙인데, 그 반대급부로 **정말 죽은 경로**도 침묵하게 된다 — 수입 없는 포인트,
  // 영입 경로 없는 잠금, 영영 안 열리는 탭은 시뮬 없이 정적으로 판별 가능하니 여기서 잡는다.
  {
    const partyMod = require('./party');
    const allowIds = new Set((schema.updater?.allow || []).map((a) => a.id));
    const varById = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
    // 이 변수를 움직일 수 있는 곳이 있나 — '편성'(팝업 소비·잠금)과 방송에 낸 돈은 수입/영입 경로로 안 친다
    const canMove = (id) => allowIds.has(id) || [...(writers[id] || [])].some((w) => w !== '편성' && w !== '방송에 낸 돈');
    const initVars = Object.fromEntries((schema.vars || []).map((v) => [v.id, v.init]));
    for (const t of partyMod.partyTabs(schema)) {
      // ① 못 버는 포인트 — 비용 있는 업그레이드가 있는데 포인트 수입 경로가 전무
      const costly = t.items.some((it) => typeof it.cost === 'string' || (typeof it.cost === 'number' && it.cost > 0));
      if (costly && t.points && !canMove(t.points)) {
        add('mid', '못 버는 포인트', `'${t.label}' 탭의 업그레이드는 '${t.points}'(으)로 찍는데, 이 변수를 올려 주는 곳이 `
          + '없습니다 (이벤트·액션·onTurn 어디에도 없고 AI 허용 목록에도 없음). 시작 포인트를 다 쓰면 끝인 스킬트리입니다 — '
          + '지급 이벤트(레벨업 등)를 만들거나 updater.allow에 넣으세요.', 'rules');
      }
      // ② 영입 경로 없음 — roster 잠금 후보가 있는데 그 목록에 이름을 넣어 주는 곳이 전무
      if (t.roster && !canMove(t.roster)) {
        const init = Array.isArray(varById[t.roster]?.init) ? varById[t.roster].init : [];
        const locked = [...new Set(t.slots.flatMap((s) => (varById[s.var]?.enum || [])
          .filter((nm) => nm !== (schema.party?.empty ?? null) && !partyMod.rosterHas(init, nm))))];
        if (locked.length) {
          add('mid', '영입 경로 없음', `'${t.label}' 탭의 후보 ${locked.slice(0, 4).join('·')}${locked.length > 4 ? ` 외 ${locked.length - 4}명` : ''}은(는) `
            + `보유 목록('${t.roster}')에 없어 잠겨 있는데, 이 목록에 이름을 넣는 곳이 없습니다 (list 효과도 AI 허용도 없음) — `
            + '영입이 영영 불가능합니다. 영입 이벤트를 만들거나 목록을 updater.allow에 넣으세요.', 'rules');
        }
      }
      // ③ 열리지 않는 탭 — when이 처음부터 거짓 + 조건 속 값을 아무도 못 움직임.
      //    deployed·슬롯 변수·팝업이 움직이는 값(찍은 레벨 등)이 끼어 있으면 편성 게이트 = 정상.
      if (t.when) {
        let refs = null;
        try { refs = referencedVars(t.when); } catch { /* 깨진 식은 검증 몫 */ }
        if (refs && !refs.some((n) => n === 'deployed' || partySlotIds.has(n) || partyGatedWriters.has(n))) {
          const movable = refs.some((n) => canMove(n) || !varById[n]); // 모르는 이름(파생·시간)은 움직인다고 본다
          if (!movable) {
            let vis = true;
            try { vis = truthy(evaluate(t.when, engine.makeLookup(schema, initVars), null)); } catch { /* */ }
            if (!vis) {
              add('mid', '열리지 않는 탭', `'${t.label}' 탭의 표시 조건(\`${t.when}\`)이 시작부터 거짓인데, `
                + '조건 속 변수를 움직이는 곳이 없습니다 — 이 탭은 영영 안 보입니다. 조건 변수를 올릴 경로를 주거나 조건을 빼세요.', 'party');
            }
          }
        }
      }
    }
  }
  // ── 신기능 정적 검사 (v1.53.0) — 바이오로이드를 만들며 배운 것 (docs/design-기초공사.md §7). 화면은 유저 클릭 뒤라 시뮬이 못 본다 ──
  {
    // 식이 읽는 이름 — 파생은 속까지
    const deep = (src, seen = new Set()) => {
      let refs = []; try { refs = referencedVars(String(src)); } catch { /* 깨진 식은 검증 몫 */ }
      for (const r of refs) if (!seen.has(r)) { seen.add(r); const d = (schema.derived || []).find((x) => x && x.id === r); if (d?.expr) deep(d.expr, seen); }
      return seen;
    };
    const ui = schema.statusUI || {}, P = schema.party;
    if (ui.start === true && typeof ui.startTemplate === 'string' && schema.time) {
      const DAY = ['elapsed', 'date', 'dom', 'month', 'year'];
      const late = [...new Set([...ui.startTemplate.matchAll(/sim-hitact-([A-Za-z_]\w*)/g)].map((m) => m[1]))].map((id) => ACT.find((a) => a.id === id)).filter((a) => a && !DAY.some((d) => deep(a.when || '').has(d)));
      if (late.length) add('mid', '시작 뒤에도 눌리는 시작 단추', `시작 화면의 ${late.slice(0, 4).map((a) => `'${a.label || a.id}'`).join(' · ')}${late.length > 4 ? ` 외 ${late.length - 4}개` : ''}의 조건에 첫날인지(elapsed == 0)가 없어요 — `
        + '하던 채팅에는 새 변수가 꺼진 채 들어와서, 한참 진행한 판에서도 처음 설정을 다시 고를 수 있어요. 조건에 날짜를 같이 넣으세요 (예: elapsed == 0 and not started).', 'actions');
      if (P?.nav === 'apps' && ui.panels !== true) add('low', '태블릿 여는 곳', '시작 화면이 있는데 상태창의 패널 단추(statusUI.panels)가 꺼져 있어요 — 처음 하는 사람은 화면 오른쪽 위의 아이콘을 못 찾는 일이 많아요.', 'start');
    }
    if (P?.nav === 'apps') {
      const mute = [];
      for (const t of Array.isArray(P.tabs) ? P.tabs : []) {
        for (const m of [t?.choices, ...(t?.slots || []).map((x) => x?.choices)]) for (const [n, c] of Object.entries(m || {})) if (c?.when != null && !c.lock) mute.push(n);
        for (const it of t?.items || []) if (it?.requires != null && !it.requiresLabel) mute.push(it.label || it.var);
      }
      if (mute.length) add('low', '까닭 없는 잠금', `태블릿에서 잠기는데 왜 잠겼는지 안 적힌 것이 ${mute.length}개 있어요 (${[...new Set(mute)].slice(0, 5).join(' · ')}) — 후보는 lock, 물건은 requiresLabel에 언제 열리는지 한 줄을 적어 주세요.`, 'party');
    }
  }

  const loseVar = pickLoseVar(schema);
  stats.loseVar = loseVar;

  // 한 효과 묶음 안에서 세웠다가 **같은 묶음에서 시작값으로 되돌리는** 계산용 임시 변수.
  // (맨션봇 `pay_tmp`: 여덟 집을 도는 수금 액션이 min(미납, 소지금)을 담았다가 마지막에 0으로.)
  // 턴이 끝난 뒤의 스냅샷에는 되돌린 값만 남으므로 '안 움직임'이 원리적으로 오탐이다.
  // 매 턴 정산(onTurn)도 한 묶음이다 (v1.13.1 — 베리디아 lack_*: 정산 구간 중 곳간이 빈 날 수를 세어 쓰고 끝에 0으로).
  const SCRATCH = new Set();
  for (const g of [
    schema.rules?.onTurn || [],
    ...(schema.rules?.events || []).map((e) => e.effects || []),
    ...(schema.rules?.randomEvents?.table || []).map((e) => e.effects || []),
    ...(schema.actions || []).flatMap((a) => [a.effects || [], ...(Array.isArray(a.detours) ? a.detours : []).map((d) => d?.effects || [])]),
  ]) {
    const count = {}, last = {};
    for (const f of g) { if (!f.set) continue; count[f.set] = (count[f.set] || 0) + 1; last[f.set] = f; }
    for (const [id, n] of Object.entries(count)) {
      if (n < 2 || last[id].expr == null) continue;
      const x = schema.vars.find((y) => y.id === id);
      if (x && String(last[id].expr).trim() === JSON.stringify(x.init)) SCRATCH.add(id);
    }
  }
  stats.scratchVars = SCRATCH.size;

  // ── 1. 아무도 안 바꾸는 변수 ──
  const frozen = schema.vars.filter((x) => !writers[x.id]);
  for (const x of frozen) {
    add('high', '고정 변수',
      `'${x.id}'(${x.label ?? ''})를 바꾸는 곳이 하나도 없습니다 — 시작값 ${JSON.stringify(x.init)}에서 영원히 고정됩니다. `
      + '계산으로 정해지는 값이면 파생 변수로 빼고, 아니면 규칙·액션·새 시작 중 한 곳에서 set 하세요.', 'vars');
  }
  const frozenIds = new Set(frozen.map((x) => x.id));
  for (const d of (schema.derived || [])) {
    const refs = [...new Set(String(d.expr).match(ID_TOKEN) || [])].filter((n) => schema.vars.some((x) => x.id === n));
    if (refs.length && refs.every((n) => frozenIds.has(n))) {
      add('mid', '고정 변수', `파생 '${d.id}'는 고정 변수(${refs.join(', ')})만 참조합니다 — 값이 절대 변하지 않습니다.`, 'vars');
    }
  }

  // 시간 체계(explicit) 봇 — 시뮬에는 보조 AI가 없어 skip_day가 영영 0이고, 그대로 두면
  // 월세(dom == 1)·계절 이벤트가 전부 "죽은 이벤트"로 오탐된다 (설계 문서의 가장 중요한 함정).
  // 그래서 진단은 **턴마다 하루**가 지난다고 가정하고 굴린다.
  const TCFG = timeConfig(schema);
  const DC_ACTION = engine.dayCloseAction(schema); // 하루 닫기 버튼 (v1.14.11 — 있으면 매 턴 '서사가 하루를 넘긴 것'으로 대리 정산)
  const HAS_SKIP_DAY = schema.vars.some((v) => v.id === SKIP_DAY);
  let gateCtx = null; // aiGated가 보는 게이트 문맥 (v1.14.11) — 판을 다 굴린 뒤 채운다
  if (TCFG && TCFG.advance === 'explicit') {
    stats.timeAssumed = '1일/턴';
    add('low', '시간 가정',
      '시간 진행이 명시적(explicit)이라 시뮬레이션에서는 시간이 저절로 안 흐릅니다 — '
      + '이 진단은 턴마다 하루가 지난다고 가정하고 굴렸습니다(하루 닫기 버튼이 있으면 매 턴 그 정산을, 없으면 skip_day=1을 실어). 실제 플레이 속도가 다르면 '
      + '날짜 조건 이벤트의 발동 시점도 그만큼 다릅니다.', null);
  }

  // ── 2. 실제로 굴린다 ──
  const obs = {};                          // id → {min,max}  (vars + derived 전부)
  const SCN = scenarioConfig(schema);
  const trackIds = [...schema.vars.map((x) => x.id), ...(schema.derived || []).map((d) => d.id),
    ...(TCFG ? TCFG.expose : []),
    // 시나리오 노출 — scn_turns를 관측해야 그걸 읽는 조건의 병목(bottleneck)을 짚을 수 있다
    ...(SCN ? ['scn_turns'] : []),
    // 비밀 노출 (v1.10.0) — sec_<id>(열린 최고 단계)를 관측해야 "마지막 단계가 열렸나"를 판마다 읽을 수 있다
    ...(secretsConfig(schema) || []).map((s) => secKey(s.id))];
  const note = (id, n) => {
    if (typeof n !== 'number' || !isFinite(n)) return;
    const o = obs[id] || (obs[id] = { min: Infinity, max: -Infinity });
    if (n < o.min) o.min = n;
    if (n > o.max) o.max = n;
  };
  const moved = new Set();                 // 값이 한 번이라도 변한 변수

  // 패배 변수를 실제로 세우는 이벤트들 — 붕괴 원인을 이름으로 돌려주기 위해 미리 뽑아 둔다
  const loseSetters = new Set(loseVar
    ? allEv.filter((e) => (e.effects || []).some((f) => f.set === loseVar)).map((e) => e.id) : []);

  // once 오남용 관측 — once 이벤트가 발동한 뒤 조건이 풀렸다가 **다시 참이 되면**(재교차)
  // 그건 일회성 전개가 아니라 반복 상태 알림이다. 두 번째부터 조용히 눌린다 (실측: 맨션봇
  // 시설 위기 — once라 재고장이 침묵). 계속 참인 채로 머무는 건 정상(달성 이정표)이라 안 센다.
  const ONCE_EVS = allEv.filter((e) => e.once && e.when);
  const onceRecross = {};                  // id → 재교차 관측 횟수 (기준 판 전체 합산)

  /**
   * @param opts.preset 이 프리셋을 적용하고 시작한다 (난이도 비교용)
   * @param opts.quiet  관측 범위(obs)와 '값이 움직였다'(moved) 집계에 넣지 않는다.
   *   프리셋 판과 두 배로 늘린 판은 기준 판이 아니다. 여기서 본 값을 섞으면
   *   "그 조건은 60턴 안에 안 온다"는 진단이 조용히 틀어진다.
   */
  function sim(seed, policy, nTurns = turns, opts = {}) {
    let st = engine.initState(schema);
    if (opts.preset) {
      const p = engine.applyPreset(schema, st, opts.preset);
      if (p.applied) st = p.state;
    }
    const start = { ...st.vars };
    const fired = {}, everAvail = {};
    const onceSeen = {};                 // once 재교차 추적 — 판마다 새로 (직전 참/거짓 상태)
    let lost = null, lostBy = null, lostAt = null;
    const hist = [{ ...st.vars }];
    for (let i = 0; i < nTurns; i++) {
      let avail = [];
      try { avail = ACT.filter((a) => engine.actionAvailability(schema, st, a).ok); } catch (e) { /* 조건 평가 실패는 무시 */ }
      for (const a of avail) everAvail[a.id] = true;
      const pick = policy ? policy(avail, st, i, seed) : null;
      // 누르는 즉시 처리하는 액션 (v1.59.0) — 전엔 한 번도 안 눌려, 그 버튼만이 움직이는 값과 거기 걸린 사건을 "안 움직임" · "죽은 이벤트"라고 했다
      if (pick?.instant === true) { const t = engine.runInstant(schema, st, pick.id); if (t.done) st = t.state; }
      else if (pick) { const t = engine.toggleAction(schema, st, pick.id); if (!t.blocked) st = t.state; } // 끄는 토글도 받는다 (v1.14.11 — hold가 영영 무장이던 것)
      // 갈림길 (v1.13.1) — 놀이 판(policy 있음)은 사람처럼 고른다: 걸린 갈림길의 열린 선택지 중 시드로 하나.
      // 전엔 아무 판도 안 골라 타임아웃(맨 끝 = "외면한다")만 났다 — 허가·수락 같은 앞 선택지로만 열리는 상태가
      // 시뮬에 영영 안 와서, 그 뒤에 달린 액션·이벤트가 전부 "못 쓴다·죽었다"로 오탐됐다 (베리디아 길드 허가).
      // 방치 판(policy 없음)은 그대로 안 고른다 — 방치가 곧 타임아웃이다. 기록만 하고 집행은 전송 단계(/선택과 같은 길).
      // ⚠ 놀이 판도 **절반만** 고른다(시드 끝자리 짝수). 전부 고르게 했더니 "안 고르면 최악"으로만 가는 길(회귀·몸 소모)이
      //   시뮬에서 사라져 반대쪽 오탐이 났다(조퇴악녀 loop 안 움직임, 좀비 함정 액션). 두 갈래를 다 남겨 합집합으로 본다.
      if (policy && opts.pickChoices !== false && /[02468]$/.test(String(seed))
          && st.meta?.pendingChoice && st.meta.pendingChoicePick == null) {
        const ev = engine.pendingChoiceEvent(schema, st);
        const open = (ev?.choices || []).map((c, k) => k).filter((k) => engine.pickChoice(schema, st, k).ok);
        // 타임아웃이 고를 자리(맨 끝 · 섞인 보조 갈림길은 worst 태그)는 안 고르는 판이 이미 맡는다 — 여기선 그 나머지에서.
        // 동전 던지기로 두면 고르는 판 둘이 다 "거절"을 뽑아 앞 선택지 길이 또 안 열렸다 (test-diag 허가 갈림길)
        const fb = choiceMod.fallbackIndex(ev, open);
        const pool = open.length > 1 ? open.filter((k) => k !== fb) : open;
        if (pool.length) {
          const r = seededRng(seed, i, 'choice')();
          st.meta.pendingChoicePick = pool[Math.min(pool.length - 1, Math.floor(r * pool.length))];
        }
      }
      st = engine.sendPhase(schema, st, { rng: seededRng(seed, i, 'send') }).state;
      // 하루/턴 가정 (v1.14.11) — 전엔 outputPhase **뒤에** epoch만 올려 turn_min이 늘 0이었다: 게이지 랜덤 사건(perDay)·무대 뒤 시계가
      // 진단에서 영영 안 움직여 베리디아에서 '죽은 이벤트' 59건이 났다. 이제 응답 단계 **전에** 하루를 싣는다 — 하루 닫기 버튼이 있는
      // 봇은 서사가 하루를 넘긴 것으로(dayPassed → 대리 정산이 효과·시간을 돌린다), 없으면 skip_day=1을 넣어 consumeTimeSkips가 소비한다.
      // 전송 단계가 이미 시간을 굳힌 턴(액션 핀·버튼)이면 더 싣지 않는다 — 이중 진행 방지
      let dayPassed = false;
      if (TCFG && TCFG.advance === 'explicit' && !((Number(st.vars[TURN_MIN_KEY]) || 0) > 0)) {
        if (DC_ACTION) { if (!st.meta?.firedThisSend?.[DC_ACTION.id]) dayPassed = true; }
        else if (HAS_SKIP_DAY) st.vars[SKIP_DAY] = Math.max(1, Number(st.vars[SKIP_DAY]) || 0);
      }
      const o = engine.outputPhase(schema, st, {}, {}, { rng: seededRng(seed, i, 'out'), dayPassed });
      st = o.state;
      // 하루 닫기도 skip_day도 없는 명시적 봇 — 옛 방식대로 날짜만 올린다 (turn_min은 못 채운다)
      if (TCFG && TCFG.advance === 'explicit' && !DC_ACTION && !HAS_SKIP_DAY) {
        st.vars[EPOCH_KEY] = (typeof st.vars[EPOCH_KEY] === 'number' ? st.vars[EPOCH_KEY] : TCFG.startEpoch) + MIN_PER_DAY;
      }
      // 되감기 = 패배 (v1.14.11) — 회귀물 봇은 게임오버가 dead 플래그가 아니라 checkpoint load다. 전엔 "아무것도 안 해도 전부 생존"
      if (lost === null && o.changeLog.some((c) => c.source?.startsWith('checkpoint:') && String(c.to).startsWith('되감기 ('))) {
        lost = i + 1;
        lostBy = o.firedEvents.find((id) => loseSetters.has(id)) ?? o.firedEvents[0] ?? '되감기';
        lostAt = [];
      }
      // once 재교차 관측 — 발동 후 조건이 거짓→참으로 다시 넘어오는 순간을 센다 (기준 판만)
      if (!opts.quiet && ONCE_EVS.length) {
        const look = engine.makeLookup(schema, st.vars);
        for (const ev of ONCE_EVS) {
          if (!st.meta.firedOnce[ev.id]) continue;
          let t = false;
          try { t = truthy(evaluate(ev.when, look, null)); } catch (e) { continue; }
          if (ev.id in onceSeen) {
            if (!onceSeen[ev.id] && t) onceRecross[ev.id] = (onceRecross[ev.id] || 0) + 1;
          }
          onceSeen[ev.id] = t; // 첫 관측(발동 직후)은 기준선만 기록 — 이어지는 참은 정상
        }
      }
      for (const id of o.firedEvents) fired[id] = (fired[id] || 0) + 1;
      if (!opts.quiet) {
        const look = engine.makeLookup(schema, st.vars);
        for (const id of trackIds) {
          let n; try { n = look(id); } catch (e) { continue; }
          note(id, n);
          if (id in start && JSON.stringify(st.vars[id]) !== JSON.stringify(start[id])) moved.add(id);
        }
      }
      hist.push({ ...st.vars });
      if (lost === null && loseVar && st.vars[loseVar]) {
        lost = i + 1;
        lostBy = o.firedEvents.find((id) => loseSetters.has(id)) ?? null;
        // 붕괴 순간에 바닥까지 간 자원 — "무엇이 떨어져서 죽었나".
        // 처음부터 min이던 값(습격까지 0, 부상자 0 같은 대기 카운터)은 고갈이 아니라 평상시다.
        lostAt = schema.vars
          .filter((x) => (x.type === 'int' || x.type === 'float')
            && x.min != null && x.init !== x.min && st.vars[x.id] <= x.min)
          .map((x) => x.label ?? x.id);
      }
    }
    return { st, fired, everAvail, hist, lost, lostBy, lostAt };
  }

  // 정책 전환 버튼(효과가 enum/bool만 바꾸는 것 — 노동력 배분, 난방 출력 같은 것)은
  // 매 턴 눌러 대면 플레이가 아니라 고장이다. 배분을 하루걸러 통째로 뒤집는 영지는 굶어 죽는다.
  // 그대로 두면 "액션을 쓸수록 빨리 죽는다"가 뜨는데, 그건 액션 탓이 아니라 자동 플레이어 탓이다.
  // 국면 전환은 가끔 하는 것이므로 5턴에 한 번만 후보에 넣는다.
  const NUMERIC_IDS = new Set(schema.vars.filter((x) => x.type !== 'enum' && x.type !== 'bool').map((x) => x.id));
  const isPolicySwitch = (a) => (a.effects || []).length > 0
    && (a.effects || []).every((f) => (f.set ?? f.list) != null && !NUMERIC_IDS.has(f.set ?? f.list)); // {gauge}·{front}·{checkpoint}만 있는 액션은 정책 전환이 아니다 (v1.14.11)
  const POLICY_IDS = new Set(ACT.filter(isPolicySwitch).map((a) => a.id));
  const randomPolicy = (av, st, i, seed) => {
    const pool = (i % 5 === 0) ? av : av.filter((a) => !POLICY_IDS.has(a.id));
    const use = pool.length ? pool : av;
    return use.length ? use[Math.floor(seededRng(seed, i, 'pick')() * use.length)] : null;
  };
  let idle, play;
  try {
    idle = Array.from({ length: runs }, (_, k) => sim(`idle${k}`, null));
    play = ACT.length ? Array.from({ length: runs }, (_, k) => sim(`play${k}`, randomPolicy)) : idle;
  } catch (e) {
    add('high', '실행', `시뮬레이션이 중단됐습니다 — ${e.message}`);
    return { ran: false, findings, stats };
  }

  const survOf = (rs) => rs.filter((r) => r.lost === null).length;
  const lifeOf = (rs) => rs.reduce((s, r) => s + (r.lost ?? turns), 0) / rs.length;
  stats.idleSurvive = survOf(idle);
  stats.playSurvive = survOf(play);
  stats.idleLife = lifeOf(idle);
  stats.playLife = lifeOf(play);

  // 수명 하나로는 "천장에 닿았다"는 것밖에 못 본다. 시드마다 딴판인 게 정상인 봇에서
  // 정말 봐야 할 건 결과가 갈리는 폭과, 무엇 때문에 무너지는지의 분포다.
  {
    const lives = play.map((r) => r.lost ?? turns);
    const m = lives.reduce((s, x) => s + x, 0) / lives.length;
    stats.playSpread = Math.sqrt(lives.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, lives.length - 1));
    stats.playRange = [Math.min(...lives), Math.max(...lives)];

    // 원인을 두 가지로 묶어 보고 더 잘게 갈리는 쪽을 쓴다.
    // 패배 이벤트가 하나뿐인 봇(멘탈 0 = 은퇴 같은)에서는 이벤트 이름이 아무것도 말해주지 않는다.
    // 그럴 땐 "그 순간 무엇이 바닥이었나"가 진짜 원인이다.
    const dead = [...idle, ...play].filter((r) => r.lost !== null);
    const tally = (keyOf) => {
      const c = {};
      for (const r of dead) { const k = keyOf(r); c[k] = (c[k] || 0) + 1; }
      return Object.entries(c).sort((a, b) => b[1] - a[1]);
    };
    const byEvent = tally((r) => (r.lostBy
      ? (allEv.find((e) => e.id === r.lostBy)?.notify?.slice(0, 30) ?? r.lostBy) : '원인 불명'));
    const byDrain = tally((r) => (r.lostAt?.length ? `${r.lostAt.slice(0, 2).join('·')} 바닥` : '원인 불명'));
    stats.lossCauses = byDrain.length > byEvent.length ? byDrain : byEvent;

    const evIdSet = new Set(allEv.map((e) => e.id));
    const everFiredAll = new Set([...idle, ...play].flatMap((r) => Object.keys(r.fired).filter((id) => evIdSet.has(id)))); // 막·비밀·무대 뒤 id는 뺀다 (v1.14.11)
    stats.eventCoverage = allEv.length ? [everFiredAll.size, allEv.length] : null;

    // 한 원인이 8할이면 나머지 위협은 장식이다.
    // 단, 애초에 패배 경로를 하나만 만든 봇(멘탈 0 = 은퇴)은 정상 설계이므로 건드리지 않는다 —
    // "다른 위협이 판을 못 끝낸다"는 말은 다른 위협이 있을 때만 성립한다.
    const totalLosses = stats.lossCauses.reduce((s, [, n]) => s + n, 0);
    if (loseSetters.size >= 2 && totalLosses >= 4 && stats.lossCauses[0][1] / totalLosses >= 0.8) {
      add('low', '붕괴 편중',
        `무너지는 이유가 사실상 하나뿐입니다 — "${stats.lossCauses[0][0]}"가 ${stats.lossCauses[0][1]}/${totalLosses}. `
        + '다른 위협들은 실제로는 판을 끝내지 못하고 있습니다.');
    }
    if (stats.eventCoverage && stats.eventCoverage[0] / stats.eventCoverage[1] < 0.6) {
      add('low', '이벤트 커버리지',
        `이벤트 ${stats.eventCoverage[1]}개 중 ${stats.eventCoverage[0]}개만 실제로 떴습니다 `
        + `(${Math.round(stats.eventCoverage[0] / stats.eventCoverage[1] * 100)}%). 나머지는 플레이어가 볼 일이 거의 없습니다.`);
    }
  }

  if (loseVar) {
    if (stats.playSurvive === 0 && ACT.length) {
      add('high', '난이도', `액션을 눌러도 ${runs}시드 전부 붕괴했습니다 (평균 ${stats.playLife.toFixed(0)}턴). `
        + '플레이어가 이길 방법이 없습니다 — 자원 생산을 늘리거나 위협을 낮추세요.');
    } else if (stats.idleSurvive === runs && stats.playSurvive === runs) {
      add('mid', '난이도', '아무것도 안 해도 전부 생존합니다 — 긴장이 없습니다. 매 턴 소모나 위협을 키우세요.');
    }
    if (ACT.length && stats.playLife < stats.idleLife - turns * 0.05) {
      add('mid', '난이도', `액션을 쓸수록 더 빨리 죽습니다 (방치 ${stats.idleLife.toFixed(0)}턴 → 플레이 ${stats.playLife.toFixed(0)}턴). `
        + '아래 액션별 기여도에서 🔴 표시된 것들을 보세요.');
    }
  } else {
    add('low', '난이도', '패배를 나타내는 bool 변수를 찾지 못해 생존율을 재지 못했습니다 (예: collapsed, colony_lost).'
      + ((schema.setup?.presets || []).length >= 2
        ? ' 프리셋 난이도도 같은 이유로 못 쟀습니다 — 판이 끝나는 조건이 있어야 "어느 쪽이 더 어려운지"를 잴 수 있습니다.' : ''));
  }

  // ── 2.4 프리셋이 정말 난이도인가 ──
  // 라벨에 '어려움'이라고 써 놓고 실제로는 더 오래 사는 판이 흔하다. 시작값을 여러 개 동시에
  // 미는 순간 사람 머리로는 합이 안 잡히기 때문이다. 이름이 아니라 실제 수명으로 줄을 세운다.
  {
    const PRESETS = schema.setup?.presets || [];
    stats.presetCount = PRESETS.length;

    // (a) 시뮬레이션 없이 잡히는 것 — 시작값이 완전히 같은 두 프리셋.
    //     ⚠ "어떤 프리셋에만 있는 키"는 결함이 아니다. 안 적은 칸은 기본 시작값으로 간다는 뜻이고,
    //     기준선 프리셋을 `set: {}`로 두거나 '폐허'에서만 환자 수를 세우는 건 멀쩡한 설계다.
    //     그걸 구멍이라고 신고하면 규격서가 권하는 형태를 규격서가 나무라는 꼴이 된다.
    //     시작값 차이가 진짜 의미 있는지는 아래에서 실제로 굴려서 잰다.
    if (PRESETS.length >= 2) {
      const seen = new Map();
      const dups = [];
      for (const p of PRESETS) {
        const key = JSON.stringify(Object.entries(p.set || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
        if (seen.has(key)) dups.push([seen.get(key), p.label ?? p.id]);
        else seen.set(key, p.label ?? p.id);
      }
      if (dups.length) {
        add('mid', '프리셋 중복',
          dups.map(([a, b]) => `'${a}'와 '${b}'`).join(', ')
          + '가 시작값이 한 글자도 다르지 않습니다 — 이름만 둘이고 판은 하나입니다.', 'presets');
      }
    }

    // (b) 실제로 굴려 본다. 시드를 프리셋 전체에 재사용하는 게 핵심 —
    //     같은 난수를 맞고 시작값만 다르게 하지 않으면 시드 운이 차이를 통째로 덮는다.
    if (loseVar && PRESETS.length >= 2) {
      const probe = PRESETS.slice(0, 6);
      if (probe.length < PRESETS.length) {
        add('low', '시작 프리셋', `프리셋이 ${PRESETS.length}개라 앞 6개만 굴려 봤습니다 `
          + `(${PRESETS.slice(6).map((p) => `'${p.label ?? p.id}'`).join(', ')}는 확인하지 않았습니다).`, null);
      }
      const measure = (policy, tag) => probe.map((p) => {
        const lives = Array.from({ length: runs }, (_, k) =>
          sim(`preset${tag}${k}`, policy, turns, { preset: p.id, quiet: true }))
          .map((r) => r.lost ?? turns);
        const m = lives.reduce((s, x) => s + x, 0) / lives.length;
        const sd = Math.sqrt(lives.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, lives.length - 1));
        return {
          id: p.id, label: p.label ?? p.id, life: m,
          ci: lives.length > 1 ? 1.96 * sd / Math.sqrt(lives.length) : Infinity,
          survive: lives.filter((x) => x >= turns).length,
        };
      });
      try {
        stats.presetMode = 'play';
        stats.presetLives = measure(ACT.length ? randomPolicy : null, 'p');
        // 아무 프리셋으로도 안 죽으면 수명이 전부 최대치로 붙어 비교가 성립하지 않는다.
        // 그럴 땐 방치 기준으로 다시 잰다 — "손 놓고 있었을 때 얼마나 버티는 시작인가"도
        // 어엿한 난이도이고, 이쪽에서는 갈리는 봇이 많다.
        if (ACT.length && stats.presetLives.every((r) => r.survive === runs)) {
          const idleLives = measure(null, 'i');
          if (idleLives.some((r) => r.survive < runs)) {
            stats.presetLives = idleLives;
            stats.presetMode = 'idle';
          }
        }
      } catch (e) { stats.presetLives = null; }
      const MODE = stats.presetMode === 'idle' ? '방치했을 때 기준' : '액션을 쓰며 놀았을 때 기준';

      const L = stats.presetLives;
      if (L && L.length >= 2) {
        // 라벨에서 의도한 난이도 순서를 읽는다. 이름을 안 붙였으면 순서를 따질 근거가 없으므로 넘어간다.
        const RANK = [
          [/악몽|지옥|파멸|불가능|nightmare|impossible|extreme/i, 4],
          [/어려|하드|hard|혹독|가혹|고난|험난|극한/i, 3],
          [/보통|노멀|normal|표준|기본|standard/i, 2],
          [/쉬|이지|easy|입문|평화|관대|여유|casual|무난/i, 1],
        ];
        const rankOf = (s) => (RANK.find(([re]) => re.test(String(s)))?.[1]) ?? 0;
        const ranked = L.map((r) => ({ ...r, rank: rankOf(r.label) })).filter((r) => r.rank);
        const flips = [];
        for (const a of ranked) for (const b of ranked) {
          if (a.rank >= b.rank) continue;            // a가 더 쉬운 쪽이어야 한다
          const gap = b.life - a.life;               // 어려운 쪽이 더 오래 버티면 역전
          if (gap > a.ci + b.ci && gap >= 1) flips.push([a, b, gap]);
        }
        if (flips.length) {
          add('mid', '난이도 역전',
            flips.map(([a, b, gap]) => `'${b.label}'(${b.life.toFixed(0)}턴)이 '${a.label}'(${a.life.toFixed(0)}턴)보다 `
              + `${gap.toFixed(0)}턴 더 오래 버팁니다`).join(', ')
            + ` — 이름과 실제가 뒤집혔습니다 (${MODE}, ${runs}시드 짝비교). `
            + '시작값을 여러 개 동시에 밀면 합이 반대로 나오는 일이 흔합니다. '
            + '어려운 쪽의 비축·완충을 더 깎거나, 쉬운 쪽에 준 페널티를 되돌리세요.', 'presets');
        }

        // 전부 끝까지 살아남는 판에서는 수명이 전부 최대치라 비교 자체가 성립하지 않는다.
        // 그건 프리셋 탓이 아니라 판이 안 끝나는 탓이고, 이미 위에서 '난이도'로 신고했다.
        const anyLoss = L.some((r) => r.survive < runs);
        const hi = L.reduce((a, b) => (a.life >= b.life ? a : b));
        const lo = L.reduce((a, b) => (a.life <= b.life ? a : b));
        if (anyLoss && hi.life - lo.life <= Math.max(hi.ci, lo.ci, 1)) {
          add('mid', '프리셋 무의미',
            `프리셋 ${L.length}개의 수명이 사실상 같습니다 — ${MODE} (`
            + L.map((r) => `${r.label} ${r.life.toFixed(0)}턴±${r.ci === Infinity ? '?' : r.ci.toFixed(1)}`).join(' / ')
            + '). 이름만 다르고 판은 같습니다 — 한 축만 조금 밀어서는 차이가 안 납니다. '
            + '비축(자원 시작량)·완충(게이지 여유)·국면(enum/bool을 나쁜 쪽으로 시작) 중 최소 두 축을 함께 미세요.', 'presets');
        }
      }
    }

    if (!PRESETS.length && !schema.setup?.ai?.enabled) {
      add('low', '시작 프리셋',
        '시작 프리셋이 없습니다 — 모든 플레이어가 똑같은 시작값으로 시작합니다. '
        + '난이도나 배경을 2~3개 만들어 두면 새 채팅 시작 시 패널에서 골라 누를 수 있습니다.', 'presets');
    }
  }

  // ── 2.5 판을 두 배로 늘려 한 번 더 굴려 본다 ──
  // 굶주림·전멸·부 2900 같은 조건은 60턴 안에 갈 일이 없다. 그런데 진단은 그걸
  // "죽은 이벤트"라고 부르며 결함처럼 신고했다 — 같은 봇이 60턴에선 5건, 120턴에선 0건.
  // 판이 짧아서 안 닿은 것과 영영 못 닿는 것은 전혀 다른 얘기이므로 구분해서 말해야 한다.
  // 시드는 적게(2개), 대신 판을 길게. 미발동 항목이 있을 때만 돌린다.
  const longTurns = turns * 2;
  let firedLong = null, availLong = null;
  const probeLong = () => {
    if (firedLong) return;
    firedLong = new Set(); availLong = new Set();
    try {
      const rs = [sim('long0', null, longTurns, { quiet: true }),
        // long2 = 갈림길을 고르는 판 (v1.14.16) — 놀이 판은 짝수 시드만 고르므로 long1(홀수)만으론 선택지 뒤의 길이 긴 판에서 영영 안 보였다
        ...(ACT.length ? [sim('long1', randomPolicy, longTurns, { quiet: true }), sim('long2', randomPolicy, longTurns, { quiet: true })] : [])];
      for (const r of rs) {
        for (const id of Object.keys(r.fired)) firedLong.add(id);
        for (const id of Object.keys(r.everAvail)) availLong.add(id);
      }
    } catch (e) { /* 길게 굴리다 터지면 그냥 확인 없이 간다 */ }
  };
  // 짧은 판에서 못 본 것을 긴 판에서는 봤는가
  const onlyLonger = (id, kind) => {
    probeLong();
    return kind === 'action' ? availLong.has(id) : firedLong.has(id);
  };
  const laterNote = `${turns}턴 안에는 여기까지 가지 않을 뿐이고, ${longTurns}턴으로 늘리면 실제로 뜹니다 — `
    + '판이 짧아서지 결함이 아닙니다. 이 봇의 후반부까지 보려면 진단 턴 수를 올리세요.';

  // 시뮬이 실제로 굴릴 수 있는 쓰기 자리 — 6. 수치의 움직임이 먼저 쓰던 것을 3. 죽은 이벤트도 쓴다 (v1.13.2 옮겨 세는 값)
  const IN_PLAY = new Set(['onTurn', '이벤트', '랜덤', '액션', '판정', '선택']);
  const simCanMove = (id) => [...(writers[id] || [])].some((who) => IN_PLAY.has(who));
  // 옮겨 세는 값 (v1.13.2) — 시뮬이 쓰는 자리가 onTurn의 식뿐이고, 그 식이 읽는 변수가 전부 이 판에서 안 움직였고,
  // 그중 하나라도 시뮬 밖(보조 AI·명령·의뢰판·편성·달력)이 움직이는 값이면 — 이 값의 정지는 입력의 정지를 옮겨 적은 것이다.
  // 베리디아 pet_n = count(petitions): 맡은 청원은 청원함 버튼과 보조만 넣고 뺀다. 결함이 아니라 잴 수 없는 것.
  // 목록 규칙(expire 등)이 섞이거나 파생·이벤트가 끼면 판단하지 않는다 (좁게 — 진짜 결함을 덮지 않게).
  const OUTSIDE = new Set(['AI', '명령', '의뢰판', '편성', '달력', '일정', ...BY_HAND]);
  const isStill = (id) => new Set([...idle, ...play].flatMap((r) => r.hist.map((h) => JSON.stringify(h[id])))).size === 1;
  const followsOutside = (id) => {
    const w = [...(writers[id] || [])].filter((who) => IN_PLAY.has(who));
    if (!w.length || w.some((who) => who !== 'onTurn')) return false;
    const rules = (schema.rules?.onTurn || []).filter((r) => r && (r.set === id || r.list === id));
    if (!rules.length || rules.some((r) => !r.set || typeof r.expr !== 'string')) return false;
    const refs = new Set();
    for (const r of rules) {
      let got;
      try { got = referencedVars(r.expr); } catch { return false; }
      for (const n of got) if (n !== id) refs.add(n);
    }
    if (!refs.size) return false;
    for (const n of refs) if (!varIds.has(n) || !isStill(n)) return false;
    return [...refs].some((n) => [...(writers[n] || [])].some((who) => OUTSIDE.has(who)));
  };

  // ── 3. 죽은 이벤트 ──
  const everFired = new Set([...idle, ...play].flatMap((r) => Object.keys(r.fired)));
  // 안 뜬 이벤트**만이** 세우는 값 — 그 값에 걸린 것들은 별개의 문제가 아니라 같은 문제의 그림자다.
  // 래치 짝을 제대로 만든 봇일수록 손해를 본다: 위기가 안 뜨면 → 경보가 안 켜지고 → 회복도 안 뜨고
  // → 경보 변수도 '안 움직임'. 하나짜리 원인이 지적 셋이 된다 (실측: 맨션봇 시설 4종 = 12건).
  // aiGated 게이트 문맥 (v1.14.11) — 쓸 수 있었던 액션·지나온 상태 표본
  // 극성·게이트 판정은 **궤적 표본**으로 (v1.14.16) — 전엔 판 끝 상태만 봐서, 판 중간에만 막던 플래그(위기 뒤 경보처럼 끝엔
  // 풀려 있는 것)를 못 짚고 '죽은 이벤트'로 떨어뜨렸다. 5턴마다 한 표본 — blockedBy가 변수×표본만큼 돌아 너무 촘촘하면 느리다
  const polStates = [...idle, ...play].flatMap((r) => r.hist.filter((_, k) => k % 5 === 0));
  gateCtx = { everAvail: Object.assign({}, ...[...idle, ...play].map((r) => r.everAvail)), states: polStates };
  // 병목 문맥 (v1.14.16) — 좌변 산술·우변 식·== 비교를 전 궤적에서 잰다 (변수-숫자 비교는 obs로 빠르게)
  const bnCtx = { schema, states: [...idle, ...play].flatMap((r) => r.hist) };
  const bnVar = (b, pred) => (b ? (Array.isArray(b.ids) && b.ids.length ? b.ids : [b.id]).find(pred) : undefined);
  const whereOf = (b) => `\`${b.id} ${b.op} ${b.need}\` 인데 관측 ${b.op === '>=' || b.op === '>' ? '최고' : b.op === '==' ? '가장 가까운 값' : '최저'} ${b.got}`
    + (b.pct != null ? ` (${b.pct}%)` : '') + (b.ofBranches ? ` — ${b.ofBranches}갈래(or) 중 가장 가까운 것` : '');
  // 시간 체계가 주는 이름 (v1.14.16) — hour >= 20 같은 시각·요일 문턱은 턴마다 하루(같은 시각)로 굴리는 진단이 못 맞춘다. 문턱을 내리라는 처방은 틀렸다
  const TIME_NAMES = new Set([...(TCFG ? TCFG.expose : []), 'turn_min', 'turn_hour', 'turn_day']);
  // 랜덤 표 후보 (v1.14.16) — 후보에 올랐는데 뽑히지 않은 사건은 죽은 게 아니라 추첨에서 밀린 것이다(게이지는 한 번에 하나만 터뜨린다)
  const RANDOM_IDS = new Set((schema.rules?.randomEvents?.table || []).map((e) => e?.id).filter(Boolean));
  const randomEligible = (e) => !e.when || polStates.some((vars) => { try { return truthy(evaluate(e.when, engine.makeLookup(schema, vars), null)); } catch { return false; } });
  // v1.13.4 — 이벤트 효과만이 아니라 **그 이벤트의 갈림길 효과·랜덤 이벤트 효과**, 그리고 **한 번도 안 열린 버튼**의 효과도
  // 같은 그늘이다 (베리디아 혼담: 청혼(랜덤·보조 문턱)이 안 뜨면 → 받아들임(선택)이 세우는 배필·혼례일이 안 서고 → 혼례 여덟이 🟡,
  // 혼례 전에만 열리는 💔 파기 버튼이 🔴). 쓰는 곳이 전부 이벤트 계열(+ 안 열린 버튼)이고 그게 다 안 떴을 때만 — 매 턴 처리·보조·
  // 명령·편성 같은 다른 길이 하나라도 있으면 아니다. 보조 갈림길(liveChoices) 태그가 쓰는 값은 발동 기록이 없어 빼 둔다.
  const everAvailAct = new Set([...idle, ...play].flatMap((r) => Object.keys(r.everAvail || {})));
  const setsVar = (fx, id) => (fx || []).some((f) => (f.set ?? f.list) === id);
  // 연쇄 문구에 "그 값을 세우는" 이벤트로 이름을 댈 것 — 시작값으로 되돌리기만 하는 효과(혼례가 혼례일을 0으로)는 뺀다
  const startOf = (id) => schema.vars.find((x) => x.id === id)?.init;
  const raises = (fx, id) => (fx || []).some((f) => (f.set ?? f.list) === id
    && !(f.set && [String(startOf(id)), JSON.stringify(startOf(id))].includes(String(f.expr).trim())));
  const raisersOf = (id, exceptId = null) => allEv.filter((o) => o.id !== exceptId
    && (raises(o.effects, id) || (o.choices || []).some((c) => raises(c.effects, id))));
  const liveWritten = new Set(liveTags(schema).flatMap((t) => (t?.effects || []).map((f) => f.set ?? f.list)));
  const EV_WRITERS = new Set(['이벤트', '랜덤', '선택']);
  const deadOnlyVars = new Set(schema.vars.filter((x) => {
    const w = writers[x.id];
    if (!w || liveWritten.has(x.id)) return false;
    if (![...w].some((s) => EV_WRITERS.has(s)) || [...w].some((s) => !EV_WRITERS.has(s) && s !== '액션')) return false;
    const setters = allEv.filter((o) => setsVar(o.effects, x.id) || (o.choices || []).some((c) => setsVar(c.effects, x.id)));
    const acts = ACT.filter((a) => setsVar(a.effects, x.id));
    return setters.length > 0 && setters.every((o) => !everFired.has(o.id)) && acts.every((a) => !everAvailAct.has(a.id));
  }).map((x) => x.id));
  if (RANDOM_IDS.size && ![...RANDOM_IDS].some((id) => everFired.has(id))) {
    add('mid', '랜덤 표 정지', `랜덤 이벤트 ${RANDOM_IDS.size}개가 ${turns}턴 × ${idle.length + play.length}판에서 한 번도 안 떴습니다 — 발동률(chancePerTurn)이나 `
      + '사건 게이지 속도(perDay·perTurn), 후보 조건(when)을 보세요. 아래 \'랜덤 후보\'들은 이 하나의 그림자입니다.', 'rules');
  }
  stats.deadEvents = 0;
  for (const e of allEv) {
    if (everFired.has(e.id)) continue;
    stats.deadEvents++;
    // 랜덤 표의 후보였던 사건 (v1.14.16) — 조건이 참인 순간이 있었는데 추첨에서 밀렸을 뿐이다. 전엔 '죽은 이벤트, 문턱을 내리세요'로
    if (RANDOM_IDS.has(e.id) && randomEligible(e)) {
      stats.deadEvents--;
      stats.randomUnpicked = (stats.randomUnpicked ?? 0) + 1;
      add('low', '랜덤 후보', `'${e.id}'는 후보에 올랐지만 ${turns}턴 안에 뽑히지 않았습니다 (weight ${e.weight ?? 1})`
        + (e.when ? ` — 조건 \`${e.when}\`은 참인 순간이 있었습니다` : '') + '. 랜덤 표의 다른 사건이 뽑혔을 뿐 결함이 아닙니다 — '
        + '더 자주 보이게 하려면 weight를 올리거나 표를 줄이세요.', null);
      continue;
    }
    const selfSets = new Set((e.effects || []).map((f) => f.set ?? f.list).filter(Boolean));
    // 안 뜬 이벤트 뒤의 값은 "설정"이 아니다 — 아래 연쇄가 받는다 (v1.13.4)
    const gate = gatedBySetting(e.when, schema, writers, moved, selfSets, polStates, deadOnlyVars);
    if (gate) {
      const excused = gate.byPlayer || gate.byAI;
      add(excused ? 'low' : 'mid', '설정 의존',
        `'${e.id}'는 ${gate.label}이(가) ${JSON.stringify(gate.init)}인 동안 뜨지 않습니다`
        + (gate.byPlayer ? ' (다른 설정에서는 뜹니다 — 정상)'
          : gate.byAI ? ' — 이 값은 보조 AI가 서사를 보고 세웁니다. 시뮬레이션에는 AI가 없어 '
            + '영영 시작값인 것이고, 결함이 아닙니다.'
            : ' — 그런데 그 값을 바꿀 수단이 없습니다.'), excused ? null : 'vars');
      continue;
    }
    // 안 뜬 이벤트가 세워 줘야 하는 플래그에 막혀 있다 — 원인은 그쪽 하나다.
    // 플래그(bool·enum)는 뒤집어 보고(blockedBy), 숫자는 문턱의 병목이 곧 그 값이면 같은 사정이다 (v1.13.3 — 베리디아 주교:
    // 예고 이벤트만이 bishop_at(오는 날)을 세우니, 예고가 안 뜬 판에선 판단 셋이 `bishop_at > 0`에 막혀 "죽은 이벤트"로)
    const b = bottleneck(e.when, obs, bnCtx);
    const flagVia = schema.vars.find((x) => deadOnlyVars.has(x.id) && blockedBy(e.when, polStates, schema, x));
    const bDead = bnVar(b, (id) => deadOnlyVars.has(id));
    const via = flagVia || (bDead ? schema.vars.find((x) => x.id === bDead) : null);
    if (via) {
      stats.deadEvents--;
      stats.cascadeEvents = (stats.cascadeEvents ?? 0) + 1;
      const src = raisersOf(via.id, e.id);   // 갈림길로 세우는 것도, 되돌리기만 하는 건 빼고 (v1.13.4)
      add('low', '연쇄', `'${e.id}'는 ${via.label ?? via.id}이(가) ${flagVia ? '켜져야' : `\`${b.op} ${b.need}\`이 돼야`} 뜨는데, 그 값을 세우는 `
        + `${src.length ? `이벤트(${src.slice(0, 4).map((o) => `'${o.id}'`).join(', ')}${src.length > 4 ? ' …' : ''})가` : '이벤트가'} 안 떴습니다 — `
        + '따로 고칠 것이 아니라 그쪽 하나가 원인입니다.', null);
      continue;
    }
    const where = b
      ? whereOf(b)
      : `조건: ${e.when ?? '(없음)'}`;
    if (onlyLonger(e.id, 'event')) {
      stats.deadEvents--;                        // 죽은 게 아니라 아직 안 온 것
      stats.lateEvents = (stats.lateEvents ?? 0) + 1;
      add('low', '후반부 이벤트', `'${e.id}'는 ${turns}턴 안에 안 떴습니다 — ${where}. ${laterNote}`, null);
      continue;
    }
    // notify 없는 이벤트는 규격서가 가르치는 "값 자르기" — 범위를 벗어난 값을 되돌리는 안전장치다.
    // 이건 안 뜨는 게 성공이다. 뜬다는 건 다른 규칙이 말도 안 되는 값을 만들었다는 뜻이니까.
    // 우리가 쓰라고 가르친 패턴을 우리가 결함으로 신고하면 안 된다.
    if (!e.notify) {
      stats.deadEvents--;
      stats.guardEvents = (stats.guardEvents ?? 0) + 1;
      add('low', '안전장치', `'${e.id}'는 한 번도 안 떴습니다 — ${where}. `
        + '통지문(notify)이 없는 걸로 보아 값을 되돌리는 안전장치입니다. '
        + '이런 건 안 뜨는 게 정상입니다 (뜬다면 다른 규칙이 범위 밖 값을 만들었다는 뜻). 고치지 마세요.', null);
      continue;
    }
    // 문턱에 걸린 값을 보조 AI가 그 방향으로 밀 수 있는가 — 그렇다면 관측 범위가 증거가 못 된다.
    // 편성 게이트 이벤트 (v0.59) — 조건이 편성 슬롯/deployed를 본다 ("아린이 전열에 있으면").
    // 편성은 유저 팝업 몫이라 시뮬은 늘 미편성 — 죽은 이벤트가 아니다 (액션 쪽과 같은 원칙).
    if (partyGated(e)) {
      stats.deadEvents--;
      stats.partyGatedEvs = (stats.partyGatedEvs ?? 0) + 1;
      add('low', '편성 담당 이벤트', `'${e.id}' 미발동 — 조건이 편성(슬롯 또는 deployed)을 봅니다. `
        + '편성은 유저가 팝업에서 하는 것이라 시뮬레이션에서는 늘 미편성입니다 — **문턱을 내리지 마세요.** '
        + '실제로 뜨는지는 채팅에서 편성한 뒤 확인하세요.', null);
      continue;
    }
    // 편성 문 뒤의 판정만이 미는 값에 걸린 이벤트 (v0.84) — 비너스 정점처럼 "편성해야 여는
    // 액션 → 그 판정 → 그 값 → 이 이벤트"로 이어지는 사슬. 시뮬은 첫 문을 제대로 못 여니
    // 여기까지 영영 안 온다 — 죽은 게 아니라 측정 밖이다. (bottleneck은 ==를 못 읽으므로
    // b에 기대지 않고 조건의 이름을 직접 훑는다 — partyGated와 같은 방식)
    const poVar = (String(e.when ?? '').match(ID_TOKEN) || []).find((n) => partyOnlyWriters.has(n));
    if (poVar) {
      stats.deadEvents--;
      stats.partyGatedEvs = (stats.partyGatedEvs ?? 0) + 1;
      add('low', '편성 담당 문턱', `'${e.id}' 미발동 — ${where}. 다만 '${poVar}'을(를) 움직이는 자리가 전부 `
        + '편성 게이트 액션(과 그 판정) 뒤라, 편성을 유저처럼 못 하는 시뮬레이션에서는 여기까지 못 갑니다 — '
        + '**문턱을 내리지 마세요.** 실제로 뜨는지는 채팅에서 편성하고 굴려 보세요.', null);
      continue;
    }
    // 시간 조건 (v1.14.16) — hour >= 20·weekday == 6처럼 시간 체계가 주는 값에 걸린 문턱. 진단은 턴마다 하루(같은 시각)라 못 맞춘다
    const tnE = TCFG ? bnVar(b, (id) => TIME_NAMES.has(id)) : undefined;
    if (tnE) {
      stats.deadEvents--;
      stats.timeGated = (stats.timeGated ?? 0) + 1;
      add('low', '시간 조건', `'${e.id}' 미발동 — ${where}. 다만 '${tnE}'은(는) 시간 체계가 주는 값이라, 턴마다 하루(같은 시각)로 굴리는 `
        + '이 진단에서는 시각·요일 조건을 못 맞출 수 있습니다 — **문턱을 내리지 마세요.** 실제 플레이에서 시간이 그 자리에 오면 뜹니다.', null);
      continue;
    }
    // 안전장치·후반부 판정 뒤에 둔다: 그쪽이 더 구체적인 설명이고, 여기서 가로채면 안 된다.
    if (aiGated(schema, b, turns, gateCtx)) {
      stats.deadEvents--;
      stats.aiGated = (stats.aiGated ?? 0) + 1;
      add('low', 'AI 담당 문턱', `'${e.id}' 미발동 — ${where}. 다만 '${b.id}'은(는) 보조 AI가 `
        + '서사에 따라 움직이는 값이라, AI 없이 굴리는 이 진단에서는 시작값 근처에 머뭅니다 — '
        + '**문턱을 내리지 마세요.** 실제 플레이에서 정말 안 뜨는지는 채팅을 몇 턴 돌려서 보세요.', null);
      continue;
    }
    // 옮겨 세는 값에 걸린 문턱 (v1.13.2) — 조건의 값이 시뮬 밖(보조 AI·명령·패널 버튼)이 움직이는 값을 옮겨 센 것이라
    // 시뮬에선 영영 시작값이다 (베리디아 pet_done: pet_kept > 0 — 청원을 맡는 건 청원함 [수락]). 6.과 같은 판정.
    const bOut = bnVar(b, (id) => followsOutside(id));
    if (bOut) {
      stats.deadEvents--;
      stats.aiGated = (stats.aiGated ?? 0) + 1;
      add('low', 'AI 담당 문턱', `'${e.id}' 미발동 — ${where}. 다만 '${bOut}'은(는) 보조 AI·명령·패널 버튼이 움직이는 값을 `
        + '옮겨 세는 값이라, 그걸 누르지 않는 이 진단에서는 시작값에 머뭅니다 — **문턱을 내리지 마세요.** '
        + '실제로 뜨는지는 채팅에서 그 패널을 써 보고 확인하세요.', null);
      continue;
    }
    add('mid', '죽은 이벤트', `'${e.id}' 미발동 — ${where}`
      + (b ? '. 문턱을 내리거나 그 값을 올릴 경로를 주세요.' : ''), 'rules');
  }

  // ── 3.5 시나리오 막 (v0.92) — 척추가 실제로 걷는가 ──
  // 죽은 이벤트와 같은 기계인데 관심사가 둘이다: ① 영영 안 열리는 막 (은닉이 무덤이 됨)
  // ② 너무 빨리 다 열리는 막 (페이스 붕괴 — 루아 자율주행의 "세 턴 만에 기승전결" 재현).
  // 막은 선형 사슬이라 **첫 닫힌 막 하나만** 신고한다 — 뒤는 전부 같은 문제의 그림자다.
  if (SCN && SCN.acts.length >= 2) {
    const allRuns = [...idle, ...play];
    stats.scnActs = SCN.acts.length;
    // 판마다 hist의 scn_idx로 도달·페이스를 읽는다 (fired의 'scenario:막id'와 같은 정보지만
    // 페이스는 "몇 턴에 열렸나"가 필요해서 스냅샷 쪽을 본다)
    let maxReach = 0;
    const lastOpenTurns = [];              // 마지막 막이 열린 턴 (열린 판만)
    for (const r of allRuns) {
      let m = 0;
      r.hist.forEach((v, t) => {
        const x = Number(v.scn_idx) || 0;
        if (x > m) m = x;
        if (x >= SCN.acts.length - 1 && !lastOpenTurns.some((e2) => e2.run === r)) {
          lastOpenTurns.push({ run: r, turn: t });
        }
      });
      if (m > maxReach) maxReach = m;
    }
    stats.scnReached = maxReach + 1;

    if (maxReach < SCN.acts.length - 1) {
      // ① 닫힌 막 — 변명 사다리는 죽은 이벤트와 같은 순서: 게이트 → 긴 판 → AI 문턱 → 진짜 결함
      const act = SCN.acts[maxReach + 1];
      const rest = SCN.acts.length - 2 - maxReach; // 이 막 뒤에 같이 잠긴 막 수
      const restNote = rest > 0 ? ` (그 뒤 ${rest}개 막도 함께 잠겨 있습니다 — 원인은 이쪽 하나)` : '';
      const aname = act.label || act.id;
      const b = bottleneck(act.unlock, obs, bnCtx);
      const where = b
        ? whereOf(b)
        : `해금 조건: ${act.unlock ?? '(없음)'}`;
      const gate = gatedBySetting(act.unlock, schema, writers, moved, null, polStates);
      if (gate && (gate.byPlayer || gate.byAI)) {
        add('low', '설정 의존', `'${aname}' 막은 ${gate.label}이(가) ${JSON.stringify(gate.init)}인 동안 안 열립니다`
          + (gate.byPlayer ? ' (다른 설정에서는 열립니다 — 정상)'
            : ' — 이 값은 보조 AI가 서사를 보고 세웁니다. 시뮬레이션에는 AI가 없어 영영 시작값인 것이고, 결함이 아닙니다.')
          + restNote, null);
      } else if (onlyLonger(`scenario:${act.id}`, 'event')) {
        add('low', '후반부 막', `'${aname}' 막은 ${turns}턴 안에 안 열렸습니다 — ${where}. ${laterNote}${restNote}`, null);
      } else if (aiGated(schema, b, turns, gateCtx)) {
        add('low', 'AI 담당 문턱', `'${aname}' 막 미해금 — ${where}. 다만 '${b.id}'은(는) 보조 AI가 서사에 따라 `
          + '움직이는 값이라, AI 없이 굴리는 이 진단에서는 시작값 근처에 머뭅니다 — **문턱을 내리지 마세요.** '
          + `실제로 열리는지는 채팅을 몇 턴 돌려서 보세요.${restNote}`, null);
      } else {
        add('high', '닫힌 막', `'${aname}' 막이 영영 안 열립니다 — ${where}. `
          + '해금 조건이 읽는 값을 올릴 경로(이벤트·판정·액션)를 주거나 문턱을 내리세요. '
          + `이 막부터의 이야기·내막(secret)은 플레이어가 영영 못 봅니다.${restNote}`, 'scenario');
      }
    } else if (lastOpenTurns.length) {
      // ② 페이스 — 마지막 막이 너무 일찍 열리면 척추가 무너진 것. minTurns 총합이 바닥을
      // 깔아 주므로, 그 바닥의 존재 자체는 페이스 손잡이가 작동한다는 뜻이다 — 관측 턴으로만 판단.
      const avgOpen = lastOpenTurns.reduce((s, e2) => s + e2.turn, 0) / lastOpenTurns.length;
      stats.scnLastOpenAvg = Math.round(avgOpen * 10) / 10;
      const floor = Math.max(5, Math.round(turns * 0.25));
      if (avgOpen <= floor && lastOpenTurns.length >= allRuns.length / 2) {
        add('mid', '이야기 페이스', `마지막 막까지 평균 ${stats.scnLastOpenAvg}턴 만에 전부 열립니다 (${turns}턴 판 기준) — `
          + '기승전결이 초반에 소진되면 남은 판 내내 절정 이후를 맴돕니다. '
          + '막의 minTurns(최소 체류)를 올리거나 해금 문턱을 높여 이야기 속도를 잡으세요.', 'scenario');
      }
    }
  }

  // ── 3.5 닫힌 비밀 (v1.10.0) — 마지막 단계가 판 안에 한 번도 안 열린 비밀. 은닉 설계라 결함의 값이 크다:
  // 그 단계의 내용은 플레이어가 영영 못 본다. 변명 사다리는 닫힌 막과 같다 (설정 게이트 → 긴 판 → AI 문턱 → 진짜 결함).
  // 단계는 누적 사다리라 **첫 안 열린 단계 하나만** 짚는다 — 뒤는 같은 문제의 그림자다.
  for (const s of (secretsConfig(schema) || [])) {
    const last = s.tiers.length - 1;
    if (last < 1) continue;                                   // 단계 하나(=복선뿐)면 열릴 것이 없다
    const o = obs[secKey(s.id)];
    const reached = o && isFinite(o.max) ? o.max : -1;
    if (reached >= last) continue;
    const next = reached + 1;
    const tier = s.tiers[next];
    const name = s.label || s.about || s.id;
    const rest = last - next;
    const restNote = rest > 0 ? ` (그 뒤 ${rest}개 단계도 함께 잠겨 있습니다 — 원인은 이쪽 하나)` : '';
    const b = bottleneck(tier.when, obs, bnCtx);
    const where = b
      ? whereOf(b)
      : `여는 조건: ${tier.when || '(없음)'}`;
    const gate = gatedBySetting(tier.when, schema, writers, moved, null, polStates);
    if (gate && (gate.byPlayer || gate.byAI)) {
      add('low', '설정 의존', `비밀 '${name}'의 ${next + 1}단계는 ${gate.label}이(가) ${JSON.stringify(gate.init)}인 동안 안 열립니다`
        + (gate.byPlayer ? ' (다른 설정에서는 열립니다 — 정상)'
          : ' — 이 값은 보조 AI가 서사를 보고 세웁니다. 시뮬레이션에는 AI가 없어 영영 시작값인 것이고, 결함이 아닐 수 있습니다')
        + restNote, null);
    } else if (onlyLonger(`secret:${s.id}:${next}`, 'event')) {
      add('low', '후반부 비밀', `비밀 '${name}'의 ${next + 1}단계는 ${turns}턴 안에 안 열렸습니다 — ${where}. ${laterNote}${restNote}`, null);
    } else if (aiGated(schema, b, turns, gateCtx)) {
      add('low', 'AI 담당 문턱', `비밀 '${name}'의 ${next + 1}단계 미공개 — ${where}. 다만 '${b.id}'은(는) 보조 AI가 서사에 따라 `
        + '움직이는 값이라, AI 없이 굴리는 이 진단에서는 시작값 근처에 머뭅니다 — **문턱을 내리지 마세요.** '
        + `실제로 열리는지는 채팅을 몇 턴 돌려서 보세요.${restNote}`, null);
    } else {
      add('mid', '닫힌 비밀', `비밀 '${name}'의 ${next + 1}단계가 영영 안 열립니다 — ${where}. `
        + '여는 조건이 읽는 값을 올릴 경로(이벤트·판정·액션)를 주거나 문턱을 내리세요. '
        + `이 단계부터의 내용은 플레이어가 영영 못 봅니다.${restNote}`, 'secrets');
    }
  }

  // ── 4. 도배되는 이벤트 ──
  for (const e of EV) {
    if (e.once) continue;
    const avg = idle.reduce((s, r) => s + (r.fired[e.id] || 0), 0) / runs;
    if (avg > turns * 0.5) {
      add('mid', '도배', `'${e.id}'이 평균 ${avg.toFixed(0)}/${turns}턴 발동합니다 — `
        + '효과가 조건을 해소하지 못해 매 턴 반복됩니다. 효과에서 조건 변수를 되돌리거나 `once: true`를 쓰세요.', 'rules');
    }
  }

  // ── 4.5 once에 눌린 재발 ──
  // 발동 후 조건이 풀렸다가 다시 참이 된 once 이벤트 — 반복 상황인데 두 번째부터 침묵한다.
  // "계속 참"(달성 이정표)은 안 세므로 survived·ready류 정상 설계는 안 걸린다.
  for (const [id, n] of Object.entries(onceRecross)) {
    add('mid', 'once 재발 눌림',
      `'${id}'는 once인데, 발동한 뒤 조건이 풀렸다가 다시 참이 되는 것이 ${n}회 관측됐습니다 — `
      + '두 번째부터는 아무 알림 없이 눌립니다. 반복될 수 있는 상태 알림이면 once 대신 '
      + '경보 플래그 래치 짝(터질 때 플래그 켬 · 회복 이벤트가 끔)을 쓰세요.', 'rules');
  }

  // ── 5. 액션 ──
  if (ACT.length) {
    const everAvail = new Set([...idle, ...play].flatMap((r) => Object.keys(r.everAvail)));
    for (const a of ACT) {
      if (everAvail.has(a.id)) continue;
      const b = bottleneck(a.when, obs, bnCtx);
      const where = b
        ? whereOf(b)
        : `조건: ${a.when ?? '(없음)'}`;
      if (onlyLonger(a.id, 'action')) {
        stats.lateActions = (stats.lateActions ?? 0) + 1;
        add('low', '후반부 액션',
          `'${a.label ?? a.id}'는 ${turns}턴 안에 열리지 않았습니다 — ${where}. ${laterNote}`, null);
        continue;
      }
      if (partyGated(a)) {
        stats.partyGatedActs = (stats.partyGatedActs ?? 0) + 1;
        add('low', '편성 담당 문턱', `'${a.label ?? a.id}'가 한 번도 안 열렸습니다 — 조건이 편성(슬롯 또는 deployed)을 봅니다. `
          + '편성은 유저가 팝업에서 하는 것이라 시뮬레이션에서는 늘 미편성입니다 — **여는 조건을 낮추지 마세요.** '
          + '실제로 열리는지는 채팅에서 편성한 뒤 확인하세요.', null);
        continue;
      }
      const tnA = TCFG ? bnVar(b, (id) => TIME_NAMES.has(id)) : undefined;
      if (tnA) {   // 영업 시간 같은 시각 조건 (v1.14.16)
        stats.timeGated = (stats.timeGated ?? 0) + 1;
        add('low', '시간 조건', `'${a.label ?? a.id}'가 한 번도 안 열렸습니다 — ${where}. 다만 '${tnA}'은(는) 시간 체계가 주는 값이라, `
          + '턴마다 하루(같은 시각)로 굴리는 이 진단에서는 시각·요일 조건을 못 맞출 수 있습니다 — **여는 조건을 낮추지 마세요.**', null);
        continue;
      }
      if (aiGated(schema, b, turns, gateCtx)) {
        stats.aiGated = (stats.aiGated ?? 0) + 1;
        add('low', 'AI 담당 문턱', `'${a.label ?? a.id}'가 한 번도 안 열렸습니다 — ${where}. `
          + `다만 '${b.id}'은(는) 보조 AI가 서사에 따라 움직이는 값이라, AI 없이 굴리는 이 진단에서는 `
          + '시작값 근처에 머뭅니다 — **여는 조건을 낮추지 마세요.**', null);
        continue;
      }
      // 보조 AI·유저가 세우는 플래그(enum·bool)에 막힌 버튼 (v1.26.5) — 이벤트의 '설정 의존'과 같은 판정이다.
      //   위 aiGated는 숫자 문턱만 본다. 베리디아 🧭 집중 답사(`explore_dir != "없음"`)는 탐사 방향을 보조가 서사를 보고 정해서
      //   AI 없는 시뮬에선 늘 "없음"인데 🔴 못 쓰는 액션으로 나왔다. 아무도 못 바꾸는 플래그면 아래로 흘려 그대로 🔴.
      const gateA = gatedBySetting(a.when, schema, writers, moved, null, polStates, deadOnlyVars);
      if (gateA && (gateA.byPlayer || gateA.byAI)) {
        stats.settingGatedActs = (stats.settingGatedActs ?? 0) + 1;
        add('low', '설정 의존', `'${a.label ?? a.id}'는 ${gateA.label}이(가) ${JSON.stringify(gateA.init)}인 동안 안 열립니다`
          + (gateA.byPlayer ? ' (다른 설정에서는 열립니다 — 정상)'
            : ' — 이 값은 보조 AI가 서사를 보고 세웁니다. 시뮬레이션에는 AI가 없어 영영 시작값인 것이고, 결함이 아닙니다 — '
              + '**여는 조건을 낮추지 마세요.**'), null);
        continue;
      }
      // 보조 AI나 유저가 채우는 목록에 막힌 버튼 (v1.59.0) — 가방에 회복약이 있어야 열리는 [회복약 사용]. AI가 없는 시뮬에서는 가방이 늘 비어 있다
      let bagId = null;
      try { bagId = referencedVars(String(a.when)).find((id) => schema.vars.some((v) => v.id === id && v.type === 'list') && [...(writers[id] || [])].some((w) => w === 'AI' || BY_HAND.includes(w))); } catch { /* 문법 오류는 검증이 말한다 */ }
      if (bagId) {
        stats.aiGated = (stats.aiGated ?? 0) + 1;
        add('low', 'AI 담당 목록', `'${a.label ?? a.id}'가 한 번도 안 열렸습니다 — ${where}. 다만 '${bagId}'은(는) 보조 AI나 유저가 채우는 목록이라, AI 없이 굴리는 이 진단에서는 비어 있습니다 — **여는 조건을 낮추지 마세요.**`, null);
        continue;
      }
      // 안 뜬 이벤트만이 세우는 값에 막힌 버튼 (v1.13.4) — 이벤트 쪽의 연쇄와 같다: 원인은 그 이벤트 하나
      //   (베리디아 💔 혼약 파기: 혼례일은 청혼을 받아들여야 선다 — 청혼이 안 뜬 판에선 🔴 못 쓰는 액션으로)
      const bDeadA = bnVar(b, (id) => deadOnlyVars.has(id));
      const actVia = (bDeadA ? schema.vars.find((x) => x.id === bDeadA) : null)
        || schema.vars.find((x) => deadOnlyVars.has(x.id) && blockedBy(a.when, polStates, schema, x));
      if (actVia) {
        stats.cascadeActions = (stats.cascadeActions ?? 0) + 1;
        const src = raisersOf(actVia.id);
        add('low', '연쇄', `'${a.label ?? a.id}'는 ${actVia.label ?? actVia.id}이(가) 서야 열리는데, 그 값을 세우는 `
          + `${src.length ? `이벤트(${src.slice(0, 4).map((o) => `'${o.id}'`).join(', ')}${src.length > 4 ? ' …' : ''})가` : '이벤트가'} 안 떴습니다 — `
          + '따로 고칠 것이 아니라 그쪽이 원인입니다.', null);
        continue;
      }
      // 조건 하나하나는 닿았는데 **동시에** 안 맞은 경우 (v0.83.3) — "못 쓰는 액션"이 아니다.
      // 자금이 찼을 땐 이름값이 모자라고 이름값이 찼을 땐 자금을 다 썼다는 식의 흐름 문제라,
      // 문턱을 내리라는 처방이 엉뚱하다. 실측으로 두 번 밟았다(시민회관·케이블 음악방송).
      if (!b && numericTermsAllReached(a.when, obs, bnCtx)) {
        add('mid', '조건 동시 불충족',
          `'${a.label ?? a.id}'는 조건이 하나하나는 만족된 적이 있는데 **동시에** 맞은 적이 없습니다 — `
          + `${a.when}. 서로 배타적인 조건이거나, 한쪽이 차면 다른 쪽이 비는 흐름입니다. `
          + '문턱을 내리기 전에 그 자원들이 같은 시점에 찰 수 있는 판인지 보세요.', 'actions');
        continue;
      }
      add('high', '못 쓰는 액션',
        `'${a.label ?? a.id}'를 한 번도 쓸 수 없었습니다 — ${where}`, 'actions');
    }

    if (opts.actionImpact !== false && loseVar && ACT.length > 1) {
      // 기여도는 "그 액션만 계속 쓰기 vs 방치"로 재면 안 된다.
      // 한 버튼만 누르는 건 플레이 방식 자체를 왜곡해서, 방치가 강한 봇에서는
      // 멀쩡한 액션도 전부 함정으로 나오고 숫자가 ±20턴씩 튄다.
      // → 대신 "이 버튼이 있을 때 vs 이 버튼만 빼고 나머지는 그대로일 때"를 잰다.
      //   그게 '이 버튼이 있어서 이득인가'라는 질문에 실제로 답하는 방식이다.
      // 두 판을 나란히 돌린다. 나머지 액션은 양쪽 다 똑같이 쓰고, 이 버튼의 유무만 다르다.
      //   [있음] 쓸 수 있으면 이 버튼을 쓰고, 못 쓰면 나머지 중 하나
      //   [없음] 이 버튼은 아예 없고 나머지 중 하나
      // 순수 leave-one-out은 이 버튼이 1/N 확률로만 눌려 신호가 묻힌다. 이렇게 하면
      // 주변 플레이는 현실적으로 유지하면서 이 버튼의 영향만 또렷해진다.
      const rest = (av, a, seed, i) => {
        const ok = av.filter((x) => x.id !== a.id);
        return ok.length ? ok[Math.floor(seededRng(seed, i, 'pick')() * ok.length)] : null;
      };
      // 정책 전환 액션(효과가 enum/bool만 바꾸는 것)은 이 방식으로 평가할 수 없다.
      // 가치가 전적으로 "언제 누르냐"에 달려 있는데 자동 플레이어는 그 판단을 못 한다.
      // 넣어 두면 멀쩡한 작업 배분 버튼이 전부 함정으로 신고된다.

      // 지속 정책(hold)은 한 번 켜면 계속 켜져 있다. 그런데도 매 턴 그 버튼을 다시 고르면
      // [있음] 판이 "40턴 내내 이 버튼만 누르고 다른 액션은 하나도 안 쓴 판"이 되어,
      // 멀쩡한 hold 액션이 전부 함정으로 신고된다. 무장된 뒤로는 평소처럼 놀게 둔다.
      const onPick = (a) => (av, st, i, seed) => {
        if ((a.mode || 'oneshot') === 'hold' && st.meta?.armed?.[a.id]) return rest(av, a, seed, i);
        return av.find((x) => x.id === a.id) || rest(av, a, seed, i);
      };

      // 시드 운이 그대로 숫자로 새어 나온다. 실측하면 6시드일 때 95% 신뢰구간이 ±7턴쯤이라,
      // "10턴 손해"라는 지적이 사실은 시드 운인 경우가 흔했다. 두 가지로 막는다.
      //   ① 이 측정만 시드를 더 쓴다 (다른 진단은 6시드로 충분하다).
      //   ② 짝지은 차이의 신뢰구간을 같이 내고, 구간이 0쪽으로 걸치면 지적하지 않는다.
      // 두 판이 같은 시드(`on${k}`)를 쓰는 건 공통 난수(paired) 기법이다 — 시드 운이
      // 양쪽에서 상쇄돼 분산이 최대 9배까지 줄어든다. 이건 예전부터 이렇게 돌고 있었다.
      const impactRuns = Math.max(runs, opts.impactRuns ?? 12);
      const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
      const ci95 = (xs) => {
        if (xs.length < 2) return Infinity;
        const m = mean(xs);
        const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
        return 1.96 * sd / Math.sqrt(xs.length);
      };

      const impact = [];
      // 시간 예산 (v1.14.11) — 액션 수의 제곱으로 자라 아이돌 템플릿이 2분 동안 편집기를 멈췄다. 예산을 넘기면 나머지는 건너뛰고 표시한다
      const impactT0 = Date.now();
      const impactBudget = opts.impactBudgetMs ?? 8000;
      const impactSkipped = [];
      for (const a of ACT) {
        if (ACT.length < 2) break;
        if (isPolicySwitch(a)) continue;
        if (Date.now() - impactT0 > impactBudget) { impactSkipped.push(a.label ?? a.id); continue; }
        let paired;
        try {
          paired = Array.from({ length: impactRuns }, (_, k) => {
            const seed = `on${k}`;
            // 짝비교는 갈림길을 안 고른다 (v1.13.1) — 무작위 고르기가 끼면 버튼의 몫과 고른 운이 섞여 좀비 '뒤진다'가
            // 함정으로 오탐됐다. 버튼 하나의 기여만 재는 자리라 예전 기준(타임아웃)을 그대로 쓴다.
            const on = sim(seed, onPick(a), turns, { pickChoices: false, quiet: true });
            const off = sim(seed, (av, st, i, s) => rest(av, a, s, i), turns, { pickChoices: false, quiet: true });
            return (on.lost ?? turns) - (off.lost ?? turns);
          });
        } catch (e) { impactSkipped.push((a.label ?? a.id) + ' (오류)'); continue; }
        impact.push({ id: a.id, label: a.label ?? a.id, delta: mean(paired), ci: ci95(paired),
          n: impactRuns, exempt: !!a.impactExempt });
      }
      impact.sort((p, q) => q.delta - p.delta);
      stats.actionImpact = impact;
      stats.impactRuns = impactRuns;
      if (impactSkipped.length) stats.impactSkipped = impactSkipped;
      // 전부 끝까지 살아남으면 두 판의 수명이 똑같이 `turns`라 차이가 0으로 깔린다.
      // 표가 전부 "구분 안 됨"으로 나오는 게 액션 탓이 아니라 판이 짧아서라는 걸 알려야 한다.
      stats.impactSaturated = stats.playSurvive === runs
        && impact.length > 0 && impact.every((it) => Math.abs(it.delta) <= it.ci);
      stats.actionSkipped = ACT.filter(isPolicySwitch).map((a) => a.label ?? a.id);
      // 짧은 판에서 시드 편차를 함정으로 오인하지 않도록 최소 3턴 + 판 길이의 8%를 넘어야 지적한다.
      const trapLine = Math.max(3, turns * 0.08);
      for (const it of impact) {
        // 의도적으로 대가를 치르게 만든 버튼(장기 적출 같은)은 수명으로 재면 영영 🔴다.
        // 스키마에서 `impactExempt: true`를 달아 두면 표에는 남기되 지적은 하지 않는다.
        if (it.exempt) continue;
        // 신뢰구간의 낙관적인 끝(delta + ci)까지 손해여야 지적한다.
        // 이 한 줄이 "고쳐도 다음 진단에 또 뜨는" 유령 지적의 대부분을 없앤다.
        if (it.delta + it.ci < -trapLine) {
          add('mid', '함정 액션',
            `'${it.label}'를 빼면 오히려 ${(-it.delta).toFixed(1)}턴(±${it.ci.toFixed(1)}) 더 오래 삽니다 — `
            + '이 버튼은 있는 것 자체가 손해입니다. 반대급부를 줄이거나, 이득을 키우거나, 쓸 조건을 좁히세요. '
            + '일부러 대가를 치르게 만든 버튼이면 스키마에 `impactExempt: true`를 달아 이 지적을 끄세요.', 'actions');
        }
      }
    }
  }

  // ── 6. 수치의 움직임 ──
  // 시뮬레이션에는 보조 AI가 없다. 그래서 AI(updater.allow)나 최초설정만이 건드리는 값은
  // 여기서 절대 안 움직이는 게 당연하다 — 그걸 결함으로 신고하면, 서술을 AI에게 맡긴 봇일수록
  // 보고서가 오탐으로 뒤덮인다(실측: 33건 중 20건). 안 움직이는 게 아니라 잴 수가 없는 것이다.
  // ⚠ '새 시작'(시작 프리셋)도 여기서 빼야 한다. 최초설정과 똑같이 **시작값만** 정하는 곳이지
  // 플레이 중에 값을 움직이는 곳이 아니다. 남겨 두면 프리셋에서 한 번 정하고 그 뒤로는 AI만
  // 만지는 값(장소·장비·능력치)이 전부 "안 움직임"으로 신고된다 — 실측 6개 템플릿 12개 변수.
  // 시뮬레이션이 실제로 굴릴 수 있는 건 매 턴 처리·이벤트·랜덤·액션뿐이다. (IN_PLAY·simCanMove·followsOutside는 3. 앞에 있다)
  let aiOnlyStill = 0, cascadeStill = 0, partyGatedStill = 0;
  for (const x of schema.vars) {
    if (frozenIds.has(x.id)) continue;
    // 시간 진행 입구는 엔진이 매 턴 소비 후 0으로 되돌리는 우편함 — 관측 시점엔 늘 0이라
    // "안 움직임"이 원리적으로 오탐이다. 실제 배선은 시간 흐름(날짜 이벤트)으로 이미 검증된다.
    if (TCFG && (x.id === SKIP_DAY || x.id === SKIP_MIN)) continue;
    // 효과 안에서 세웠다 되돌리는 계산용 임시 변수도 같은 이유로 잴 수 없다.
    if (SCRATCH.has(x.id)) { aiOnlyStill++; continue; }
    const series = [...idle, ...play].flatMap((r) => r.hist.map((h) => h[x.id]));
    if (new Set(series.map((s) => JSON.stringify(s))).size === 1) {
      if (!simCanMove(x.id)) { aiOnlyStill++; continue; }
      if (followsOutside(x.id)) { aiOnlyStill++; continue; }
      // 안 뜬 이벤트만이 세우는 플래그 — 원인은 그 이벤트 쪽이고 이미 3번에서 말했다.
      if (deadOnlyVars.has(x.id)) { cascadeStill++; continue; }
      // 쓰는 자리가 전부 편성 게이트 뒤 — 시뮬은 편성을 못 하니 시작값인 게 당연하다 (v0.84)
      if (partyOnlyWriters.has(x.id)) { partyGatedStill++; continue; }
      const w = [...(writers[x.id] || [])];
      const aiToo = w.includes('AI');
      add(aiToo ? 'low' : 'mid', '안 움직임', `'${x.id}'가 ${turns}턴 내내 ${JSON.stringify(x.init)}에서 안 변했습니다 — `
        + `바꾸는 곳(${w.join(', ')})의 조건이 한 번도 안 걸렸습니다.`
        + (aiToo ? ' 다만 보조 AI도 이 값을 바꾸는데 시뮬레이션에는 AI가 없으니, 실제 플레이에서는 움직일 수 있습니다.' : ''),
      aiToo ? null : (w.every((who) => who === '액션') ? 'actions' : 'rules'));
      continue;
    }
    if (!simCanMove(x.id)) continue; // 아래 단조 검사도 마찬가지 이유로 성립하지 않는다
    if (x.type !== 'int' && x.type !== 'float') continue;
    if (/^(day|turn|week|month|year|round)$/i.test(x.id)) continue;
    // 소비/보급 한쪽이 편성 게이트 액션 뒤에 있는 자원(연료·탄약) — 시뮬은 편성을 못 하니
    // 그 방향이 관측에서 통째로 빠진다. "경로가 없다"는 말이 거짓이므로 재지 않는다.
    if (partyGatedWriters.has(x.id) || partyOnlyWriters.has(x.id)) { partyGatedStill++; continue; }
    let down = true, up = true;
    for (const r of [...idle, ...play]) {
      for (let i = 1; i < r.hist.length; i++) {
        if (r.hist[i][x.id] > r.hist[i - 1][x.id]) down = false;
        if (r.hist[i][x.id] < r.hist[i - 1][x.id]) up = false;
      }
    }
    if (down) add('mid', '단조 자원', `'${x.id}'(${x.label ?? ''})가 줄기만 합니다 — 늘리는 경로가 없어 반드시 바닥납니다.`, 'rules');
    else if (up) add('low', '단조 자원', `'${x.id}'(${x.label ?? ''})가 늘기만 합니다 — 줄어드는 경로가 없어 무한히 커집니다.`, 'rules');
    // 끝에 어디 있느냐보다 "판의 대부분을 그 끝에서 보내느냐"가 문제다.
    // 시작값이 곧 하한인 자원(포로 0 등)이 매번 지적으로 뜨면 고쳐도 안 사라지는 잡음이 된다.
    const all = [...idle, ...play].flatMap((r) => r.hist.map((h) => h[x.id]));
    const frac = (n) => all.filter((v2) => v2 === n).length / all.length;
    if (x.max != null && frac(x.max) > 0.8) {
      add('low', '눌어붙음', `'${x.id}'가 판의 ${Math.round(frac(x.max) * 100)}%를 최대치 ${x.max}에서 보냅니다 — 그 구간에서 수치가 의미를 잃습니다.`, 'rules');
    }
    if (x.min != null && x.init !== x.min && frac(x.min) > 0.8) {
      add('low', '눌어붙음', `'${x.id}'가 판의 ${Math.round(frac(x.min) * 100)}%를 최소치 ${x.min}에서 보냅니다 — 그 구간에서 수치가 의미를 잃습니다.`, 'rules');
    }
  }
  // 건너뛴 걸 말하지 않으면 "전부 확인했다"로 읽힌다.
  stats.aiOnlyVars = aiOnlyStill;
  if (aiOnlyStill) {
    add('low', '측정 불가',
      `변수 ${aiOnlyStill}개는 보조 AI·최초설정·시작 프리셋만 값을 정하거나, 효과 안에서만 쓰이거나, 그런 값을 옮겨 세는 항목이라 `
      + '이 진단으로는 움직임을 잴 수 없습니다 (시뮬레이션에는 AI가 없습니다). '
      + '결함이라는 뜻이 아니라 확인 대상이 아니라는 뜻입니다 — '
      + '실제로 갱신되는지는 채팅을 몇 턴 돌려서 눈으로 보세요.', null);
  }
  stats.cascadeVars = cascadeStill;
  if (cascadeStill) {
    add('low', '연쇄', `변수 ${cascadeStill}개는 위에서 '안 떴다'고 신고한 이벤트만이 세우는 값이라 `
      + '함께 안 움직였습니다 — 따로 고칠 것이 아니라 그 이벤트가 뜨면 같이 풀립니다.', null);
  }
  stats.partyGatedVars = partyGatedStill;
  if (partyGatedStill) {
    add('low', '측정 불가', `변수 ${partyGatedStill}개는 소비/보급의 한쪽이 편성 게이트 액션(출격 등) 뒤에 있어 `
      + '단조·눌어붙음을 재지 않았습니다 — 편성은 유저 몫이라 시뮬레이션에서는 그 경로가 안 열립니다. '
      + '실제 흐름은 채팅에서 편성·출격을 몇 번 굴려 확인하세요.', null);
  }

  // ── 7. 시작값 = 조건 경계 ──
  const initOf = Object.fromEntries(schema.vars.map((x) => [x.id, x.init]));
  const scan = (when, where, tab) => {
    if (!when || typeof when !== 'string') return;
    // AST로 (v1.14.16) — `id op 숫자` 잎만 본다. not 아래의 비교는 정규형이 뒤집어 준다(not (x <= 0) = x > 0도 같은 함정)
    let leaves = [];
    try { (function walk(t) { if (t.kind === 'cmp') leaves.push(t); else if (t.items) t.items.forEach(walk); })(normalizeCond(parse(when))); } catch { return; }
    for (const leaf of leaves) {
      if (leaf.l.t !== 'var' || leaf.r.t !== 'num') continue;
      const id = leaf.l.name, op = leaf.op, n = leaf.r.v;
      if (typeof initOf[id] !== 'number' || initOf[id] !== n) continue;
      if ((op !== '<' && op !== '>')) continue;                 // <= / >= 는 경계에서 참이라 함정이 아니다
      // 바꾸는 곳이 있으면 "첫 턴에만 거짓"일 뿐이다. `prisoners > 0`에 시작값 0처럼
      // 지극히 정상적인 설계가 매번 지적으로 뜨면, 고쳐도 사라지지 않는 잡음이 된다.
      if ((writers[id]?.size ?? 0) > 0) continue;
      add('high', '경계값',
        `${where}: \`${id} ${op} ${n}\` 인데 시작값이 정확히 ${n}이고 아무도 그 값을 바꾸지 않습니다 — 영영 거짓입니다.`, tab);
    }
  };
  for (const e of EV) scan(e.when, `이벤트 '${e.id}'`, 'rules');
  for (const e of RND) scan(e.when, `랜덤 '${e.id}'`, 'rules');
  for (const a of ACT) scan(a.when, `액션 '${a.id}'`, 'actions');
  for (const d of (schema.directives || [])) scan(d.when, `지시문 '${d.id}'`, 'rules');

  // ── 8. 상태창 노출 ──
  // 그룹은 { items:[{var}] } 형태다. 옛 { vars:[id] } 형태도 함께 받아 준다.
  // ⚠ 템플릿 모드면 그룹은 **그려지지 않는다** (render.js — 템플릿이 있으면 그룹 분기를 아예 안 돈다).
  // 그런데도 그룹을 '보이는 것'으로 세면, 제작자가 상태창 탭에 칸을 추가하고 화면엔 안 나오는데
  // 진단만 조용한 상황이 된다 — 거짓 안심이 가장 오래 헤매게 만든다 (v1.7.4 실기 제보).
  const uiD = schema.statusUI || {};
  const tplDrawn = uiD.mode === 'template'
    && ((typeof uiD.template === 'string' && uiD.template.trim())
      || (uiD.templates || []).some((t) => t && t.template));
  const groupIds = (uiD.groups || []).flatMap((g) => [
    ...(g.items || []).map((it) => (typeof it === 'string' ? it : it?.var)),
    ...(g.vars || []),
  ]).filter(Boolean);
  const shown = new Set(tplDrawn ? [] : groupIds);
  // ⚠ 훑는 건 **템플릿 본문만**이다. statusUI를 통째로 JSON으로 굳혀 훑으면 `{"var":"trait"}` 같은
  // 구조 자체가 자리표시자처럼 잡혀, 그룹에만 있는 변수가 템플릿에 있는 것으로 둔갑한다 (v1.7.4).
  const tmpl = [
    typeof uiD.template === 'string' ? uiD.template : '',
    ...(uiD.templates || []).map((t) => (t && typeof t.template === 'string' ? t.template : '')),
    schema.promptState?.template ?? '',
  ].join('\n');
  // 자리표시자는 `{id}` 한 형태가 아니다 — `{id:tags}`(목록 칩)도, `{hp < 30 ? 'x' : 'y'}`(조건식)도
  // 같은 노출이다. `{id}`만 세면 목록 칩으로 잘 보여주고 있는 변수를 "안 보인다"고 신고한다.
  // 렌더러(engine.renderTemplate)와 같은 문법으로 훑고, 그 안의 이름을 전부 노출로 친다.
  const inTmpl = new Set();
  for (const m of tmpl.matchAll(/\{([^{}]+)\}/g)) {
    const t = m[1].trim().match(/^(.*?):(tags)(?::(.+))?$/) || m[1].trim().match(/^(.+?)\s*:\s*([가-힣]+\/[가-힣]+)$/);   // {who:이/가} (v1.70.0)
    for (const id of ((t ? t[1] : m[1]).match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [])) inTmpl.add(id);
  }
  // 시간 진행 입구는 엔진이 소비 후 0으로 되돌리는 우편함이라 상태창에 늘 0으로만 뜬다 —
  // "안 보인다"가 아니라 보일 값이 아니다 ('안 움직임' 면제와 같은 이유).
  const hidden = schema.vars.filter((x) => !shown.has(x.id) && !inTmpl.has(x.id)
    && !(TCFG && (x.id === SKIP_DAY || x.id === SKIP_MIN)));
  if (hidden.length) {
    add('low', '표시 안 됨', `상태창에 안 보이는 변수 ${hidden.length}개: ${hidden.map((x) => x.id).join(', ')} — `
      + '내부용이면 정상이고, 플레이어가 알아야 할 값이면 상태창 탭에서 추가하세요.', 'status');
  }
  // 템플릿 모드인데 그룹에 항목이 남아 있다 — 그 칸은 편집기에만 있고 화면엔 없다.
  if (tplDrawn && groupIds.length) {
    const ghost = [...new Set(groupIds)].filter((id) => !inTmpl.has(id));
    if (ghost.length) {
      add('mid', '표시 안 됨',
        `커스텀 템플릿을 쓰는 상태창인데 표시 그룹에 ${ghost.length}개가 남아 있습니다: ${ghost.join(', ')} — `
        + '템플릿 모드에선 그룹이 그려지지 않아 이 값들은 화면에 안 나옵니다. '
        + '템플릿 HTML 안에 `{변수id}`로 넣으세요 (👁 결과 → 🎨 꾸미기 → [배치까지]에 맡길 수 있습니다).', 'status');
    }
  }

  stats.high = findings.filter((f) => f.sev === 'high').length;
  stats.mid = findings.filter((f) => f.sev === 'mid').length;
  stats.low = findings.filter((f) => f.sev === 'low').length;
  return { ran: true, findings, stats };
}

/** 지적 하나를 회차 사이에서 같은 것으로 알아보기 위한 열쇠 (수치는 매번 달라지므로 뺀다) */
function findingKey(f) {
  const id = /'([^']+)'/.exec(f.text);
  return `${f.tag}|${id ? id[1] : f.text.replace(/\d+/g, '#').slice(0, 30)}`; // 수치가 바뀌어도 같은 지적 (v1.14.11)
}

/**
 * 두 진단 결과를 비교한다.
 * "고쳐도 비슷하게 나온다"는 느낌의 정체를 밝혀 준다 — 실제로 뭐가 사라지고 뭐가 남았는지.
 */
function compareDiagnoses(prev, curr) {
  if (!prev?.ran || !curr?.ran) return null;
  const pk = new Set(prev.findings.map(findingKey));
  const ck = new Set(curr.findings.map(findingKey));
  const fixed = prev.findings.filter((f) => !ck.has(findingKey(f)));
  const fresh = curr.findings.filter((f) => !pk.has(findingKey(f)));
  const stayed = curr.findings.filter((f) => pk.has(findingKey(f)));
  const d = (k) => (curr.stats[k] ?? 0) - (prev.stats[k] ?? 0);
  return {
    fixed, fresh, stayed,
    delta: { high: d('high'), mid: d('mid'), low: d('low'), deadEvents: d('deadEvents') },
    survive: prev.stats.loseVar && curr.stats.loseVar
      ? { idle: [prev.stats.idleSurvive, curr.stats.idleSurvive],
        play: [prev.stats.playSurvive, curr.stats.playSurvive],
        idleLife: [prev.stats.idleLife, curr.stats.idleLife],
        playLife: [prev.stats.playLife, curr.stats.playLife] }
      : null,
  };
}

module.exports = { diagnose, writerMap, bottleneck, pickLoseVar, findingKey, compareDiagnoses };
